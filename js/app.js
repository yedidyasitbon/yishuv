// נקודת הכניסה: בודק הגדרות, מטפל בהתחברות, ומנווט בין המסכים
import { firebaseConfig, appConfig } from './firebase-config.js';
import { icons } from './icons.js';
import { esc, toast, errorText } from './ui.js';
import { state, notify, subscribe, isAdmin, loadSnapshot, clearSnapshot } from './store.js';
import { applyTheme } from './prefs.js';

const root = document.getElementById('app');
let auth; // המודול נטען רק אחרי שווידאנו שיש הגדרות
let data;
let shellMounted = false;
let sessionStarted = false;
let cleanupView = null;
let currentRoute = null;
let unsubShell = null;
document.title = appConfig.name;
applyTheme();

// התקנה כאפליקציה: Service Worker (עבודה בלי אינטרנט) ושמירת ״הצעת ההתקנה״ של כרום לאנדרואיד
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('sw', e)));
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.installPrompt = e;
  notify();
});
window.addEventListener('appinstalled', () => { window.installPrompt = null; notify(); });

const configured = firebaseConfig.apiKey && !firebaseConfig.apiKey.includes('REPLACE');
if (!configured) {
  renderCenter(`
    <div class="logo">${icons.settings}</div>
    <h1>כמעט מוכן</h1>
    <p>צריך להדביק את הגדרות ה-Firebase בקובץ <bdi dir="ltr"><b>js/firebase-config.js</b></bdi>.
    ההוראות המלאות נמצאות בקובץ README.</p>`);
} else {
  start();
}

// ===== מסכים במרכז =====
function renderCenter(inner) {
  shellMounted = false;
  root.innerHTML = `<div class="screen-center"><div class="auth-card">${inner}</div></div>`;
}


async function start() {
  // נכנסו כבר בעבר במכשיר הזה? מציגים מיד את הנתונים האחרונים, בלי לחכות לשרת
  await null; // ממתינים שכל הקובץ ייטען (רשימת המסכים מוגדרת בהמשך)
  if (loadSnapshot()) { mountShell(); notify(); }
  [auth, data] = await Promise.all([import('./auth.js'), import('./db.js')]);
  auth.watchAuth(handleAuth);
}

function handleAuth(s) {
  if (s.status === 'member') {
    state.user = s.user;
    state.me = s.member;
    if (!sessionStarted) {
      sessionStarted = true;
      auth.markSignedIn(s.user);
      data.startTeamData();
    }
    data.syncAdminData();
    if (!shellMounted) mountShell();
    notify();
    return;
  }

  // כל מצב אחר: יוצאים מהאפליקציה (ומוחקים את הנתונים השמורים במכשיר)
  clearSnapshot();
  if (sessionStarted || state.me) {
    data.stopTeamData();
    sessionStarted = false;
  }
  cleanupView?.();
  cleanupView = null;
  state.user = s.user || null;
  state.me = null;

  if (s.status === 'signedOut') renderLogin();
  else if (s.status === 'pending') renderPending(s.user);
  else if (s.status === 'disabled') renderDisabled(s.user);
  else renderError(s.error);
}

function renderLogin(mode = 'login') {
  const signup = mode === 'signup';
  renderCenter(`
    <img class="brand-logo" src="icons/icon-192.png" alt="${esc(appConfig.name)}" width="96" height="96">
    <h1>${esc(appConfig.name)}</h1>
    <p>${signup ? 'הרשמה ראשונה: אחרי ההרשמה מנהל הצוות יאשר אותך.' : 'לוח שנה ומשימות משותפים לצוות'}</p>
    <form class="form" id="auth-form" novalidate style="text-align:start">
      ${signup ? `<label class="field"><span>שם מלא</span>
        <input name="name" autocomplete="name" maxlength="40" required placeholder="למשל: דנה כהן"></label>` : ''}
      <label class="field"><span>מייל</span>
        <input name="email" type="email" dir="ltr" autocomplete="email" required placeholder="name@example.com"></label>
      <label class="field"><span>סיסמה${signup ? ' (לפחות 6 תווים)' : ''}</span>
        <input name="password" type="password" dir="ltr" autocomplete="${signup ? 'new-password' : 'current-password'}" required minlength="6"></label>
      <button class="btn btn-primary" type="submit">${signup ? 'הרשמה' : 'כניסה'}</button>
    </form>
    <div class="stack" style="margin-top:12px">
      ${signup
        ? '<button class="btn btn-ghost" data-mode="login">כבר יש לי חשבון, לכניסה</button>'
        : `<button class="btn btn-ghost" data-mode="signup">פעם ראשונה כאן? להרשמה</button>
           <button class="btn btn-ghost btn-sm" id="forgot-btn">שכחתי סיסמה</button>`}
    </div>`);

  const form = root.querySelector('#auth-form');
  root.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => renderLogin(b.dataset.mode)));

  root.querySelector('#forgot-btn')?.addEventListener('click', async () => {
    const emailInput = form.elements.namedItem('email');
    const email = emailInput.value.trim();
    if (!email) { toast('כתוב קודם את המייל שלך בשדה המייל', 'error'); emailInput.focus(); return; }
    try {
      await auth.resetPassword(email);
      toast('אם המייל רשום, נשלח אליו קישור לבחירת סיסמה חדשה. כדאי לבדוק גם בספאם.', 'success', 7000);
    } catch (err) {
      toast(errorText(err), 'error', 6000);
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    // קוראים את השדות דרך form.elements: ל-form.name יש משמעות אחרת (שם הטופס עצמו)
    const field = (n) => form.elements.namedItem(n);
    const name = field('name')?.value.trim() || '';
    const email = field('email').value.trim();
    const password = field('password').value;
    if (signup && !name) return toast('צריך למלא שם', 'error');
    if (!email || !password) return toast('צריך למלא מייל וסיסמה', 'error');
    btn.disabled = true;
    try {
      if (signup) await auth.signup(name, email, password);
      else await auth.login(email, password);
    } catch (err) {
      console.error(err);
      toast(errorText(err), 'error', 6000);
      btn.disabled = false;
    }
  });
}

function userLine(user) {
  return `<div class="user-line">מחובר כ-<span class="ltr">${esc(user.email)}</span></div>`;
}

function renderPending(user) {
  renderCenter(`
    <div class="logo">${icons.clock}</div>
    <h1>הבקשה נשלחה</h1>
    <p>מנהל הצוות צריך לאשר את הכניסה שלך. ברגע שיאשר, האפליקציה תיפתח כאן לבד. אין צורך לרענן.</p>
    <div class="stack">
      <button class="btn btn-ghost" id="logout-btn">${icons.logout}<span>יציאה</span></button>
    </div>
    ${userLine(user)}`);
  root.querySelector('#logout-btn').addEventListener('click', () => auth.logout());
}

function renderDisabled(user) {
  renderCenter(`
    <div class="logo">${icons.close}</div>
    <h1>הגישה הושבתה</h1>
    <p>החשבון שלך כבר לא פעיל בצוות. אם זו טעות, פנה למנהל הצוות.</p>
    <div class="stack"><button class="btn btn-ghost" id="logout-btn">${icons.logout}<span>התנתקות</span></button></div>
    ${userLine(user)}`);
  root.querySelector('#logout-btn').addEventListener('click', () => auth.logout());
}

function renderError(error) {
  console.error(error);
  const hint = error?.code === 'permission-denied'
    ? 'נראה שכללי האבטחה עוד לא פורסמו ב-Firebase, או שהם לא מעודכנים. ראו README.'
    : errorText(error);
  renderCenter(`
    <div class="logo">${icons.close}</div>
    <h1>לא הצלחנו להתחבר</h1>
    <p>${esc(hint)}</p>
    <div class="stack">
      <button class="btn btn-primary" onclick="location.reload()">נסה שוב</button>
      <button class="btn btn-ghost" id="logout-btn">התנתקות</button>
    </div>`);
  root.querySelector('#logout-btn').addEventListener('click', () => auth.logout());
}

// ===== מעטפת האפליקציה וניתוב =====
const routes = {
  calendar: { label: 'לוח שנה', icon: icons.calendar, load: () => import('./calendar.js') },
  tasks: { label: 'משימות', icon: icons.tasks, load: () => import('./tasks.js') },
  topics: { label: 'נושאים', icon: icons.topics, load: () => import('./topics.js') },
  updates: { label: 'עדכונים', icon: icons.bell, load: () => import('./updates.js') },
  settings: { label: 'הגדרות', icon: icons.settings, load: () => import('./settings.js') }
};
function mountShell() {
  shellMounted = true;
  root.innerHTML = `
    <div class="shell">
      <nav class="nav" aria-label="ניווט ראשי">
        <div class="nav-brand"><img src="icons/logo-96.png" alt="" width="32" height="32">${esc(appConfig.name)}</div>
        ${Object.entries(routes).map(([key, r]) => `
          <a href="#/${key}" data-route="${key}">${r.icon}<span>${r.label}</span>
            <span class="nav-badge" data-badge="${key}" hidden></span></a>`).join('')}
      </nav>
      <main class="main">
        <div class="offline-banner" id="offline-banner" hidden>אין חיבור לאינטרנט. שינויים יישמרו וישלחו כשהחיבור יחזור.</div>
        <header class="topbar">
          <div class="title-wrap"><h1 id="page-title"></h1><div class="page-sub" id="page-sub" hidden></div></div>
          <div class="topbar-actions" id="topbar-actions"></div>
        </header>
        <div class="view" id="view"></div>
      </main>
    </div>`;

  unsubShell?.();
  unsubShell = subscribe(updateBadges);
  window.removeEventListener('hashchange', route);
  window.addEventListener('hashchange', route);
  updateOnline();
  route();
}

function setBadge(key, n) {
  const badge = root.querySelector(`[data-badge="${key}"]`);
  if (!badge) return;
  badge.hidden = !n;
  badge.textContent = n > 9 ? '9+' : n;
}
function updateBadges() {
  setBadge('settings', isAdmin() ? state.accessRequests.length : 0);
  // עדכונים שעוד לא ראיתי (של אחרים), כשאני לא במסך העדכונים
  const seen = Number(localStorage.getItem('updates.seen') || 0);
  const unread = currentRoute === 'updates' ? 0
    : (state.activity || []).filter((a) => a.actor !== state.me?.id && a.at.getTime() > seen).length;
  setBadge('updates', unread);
}

function updateOnline() {
  const banner = document.getElementById('offline-banner');
  if (banner) banner.hidden = navigator.onLine;
}
window.addEventListener('online', updateOnline);
window.addEventListener('offline', updateOnline);

async function route() {
  if (!shellMounted) return;
  const key = (location.hash.match(/^#\/(\w+)/) || [])[1];
  if (!routes[key]) {
    location.replace('#/calendar');
    return;
  }
  if (key === currentRoute && cleanupView) return;
  currentRoute = key;
  updateBadges();

  root.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === key));
  cleanupView?.();
  cleanupView = null;

  const view = document.getElementById('view');
  const actions = document.getElementById('topbar-actions');
  view.innerHTML = '';
  actions.innerHTML = '';
  setTitle(routes[key].label);

  try {
    const mod = await routes[key].load();
    if (currentRoute !== key) return; // המשתמש כבר עבר מסך
    cleanupView = mod.mount(view, { setTitle, actions }) || (() => {});
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="placeholder">שגיאה בטעינת המסך: ${esc(e.message)}</div>`;
  }
}

function setTitle(text, sub = '') {
  const h = document.getElementById('page-title');
  const s = document.getElementById('page-sub');
  if (h) h.textContent = text;
  if (s) { s.textContent = sub; s.hidden = !sub; }
}

// מצב ניפוי באגים מהקונסולה
window.__app = { state };
