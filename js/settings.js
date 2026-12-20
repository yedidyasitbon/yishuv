// מסך ההגדרות: פרופיל, תצוגה, וניהול חברים וועדות (לאדמין)
import { icons } from './icons.js';
import {
  esc, el, toast, openModal, confirmDialog, readForm, colorPicker, avatar, PALETTE
} from './ui.js';
import { state, subscribe, isAdmin, committeeById, memberCommittees } from './store.js';
import { getPref, setPref } from './prefs.js';
import { appConfig } from './firebase-config.js';
import {
  updateMember, deleteMember, approveRequest, rejectRequest,
  addCommittee, updateCommittee, deleteCommittee, assignPending
} from './db.js';
import { pendingNames, guessPending } from './task-data.js';
import { logout } from './auth.js';
import { downloadBackup } from './backup.js';

const ROLE_LABEL = { admin: 'אדמין', member: 'חבר צוות' };

export function mount(view) {
  const render = () => {
    view.innerHTML = '';
    view.append(build());
  };
  render();
  return subscribe(render);
}

function build() {
  const me = state.me;
  const admin = isAdmin();
  const myCommittees = memberCommittees(me);
  const theme = getPref('theme');

  const root = el(`<div>
    <section class="section">
      <div class="card">
        <button class="list-item" data-action="edit-profile">
          ${avatar(me, 'lg')}
          <div class="grow">
            <div class="title">${esc(me.displayName)}</div>
            <div class="sub ltr">${esc(me.email)}</div>
            <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap">
              <span class="badge ${me.role === 'admin' ? 'primary' : ''}">${ROLE_LABEL[me.role] || ROLE_LABEL.member}</span>
              ${myCommittees.map((c) => `<span class="badge">${esc(c.name)}</span>`).join('')}
            </div>
          </div>
          <span class="chev">${icons.chevron}</span>
        </button>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>תצוגה</h2></div>
      <div class="card card-pad">
        <div class="field">
          <span>ערכת צבעים</span>
          <div class="segmented" data-group="theme">
            ${[['system', 'לפי המכשיר'], ['light', 'בהיר'], ['dark', 'כהה']].map(([v, l]) =>
              `<button data-value="${v}" class="${theme === v ? 'active' : ''}">${l}</button>`).join('')}
          </div>
        </div>
        <div class="form" style="margin-top:16px;gap:12px">
          <label class="check"><input type="checkbox" data-pref="showHolidays" ${getPref('showHolidays') ? 'checked' : ''}>
            הצגת חגים, ראשי חודשים וצומות בלוח</label>
          <label class="check"><input type="checkbox" data-pref="showParasha" ${getPref('showParasha') ? 'checked' : ''}>
            הצגת פרשת השבוע</label>
          <label class="check"><input type="checkbox" data-pref="showTasksOnCalendar" ${getPref('showTasksOnCalendar') ? 'checked' : ''}>
            הצגת משימות פתוחות בלוח (ביום היעד שלהן)</label>
        </div>
      </div>
    </section>

    ${admin && state.accessRequests.length ? `
    <section class="section">
      <div class="section-head"><h2>בקשות הצטרפות (${state.accessRequests.length})</h2></div>
      <div class="card">
        ${state.accessRequests.map((r) => `
          <div class="list-item">
            ${avatar({ name: r.name })}
            <div class="grow">
              <div class="title">${esc(r.name || 'ללא שם')}</div>
              <div class="sub ltr">${esc(r.email)}</div>
            </div>
            <button class="btn btn-sm btn-primary" data-action="approve" data-id="${esc(r.id)}">אישור</button>
            <button class="btn btn-sm btn-ghost" data-action="reject" data-id="${esc(r.id)}">דחייה</button>
          </div>`).join('')}
      </div>
    </section>` : ''}

    <section class="section">
      <div class="section-head">
        <h2>חברי הצוות (${state.members.length})</h2>
        ${admin ? `
          <button class="btn btn-sm btn-outline" data-action="invite">${icons.share}<span>הזמנת חבר</span></button>` : ''}
      </div>
      <div class="card">
        ${state.members.map((m) => {
          const coms = memberCommittees(m).map((c) => esc(c.name)).join(', ');
          const tag = admin ? 'button' : 'div';
          return `
          <${tag} class="list-item" ${admin ? `data-action="edit-member" data-id="${esc(m.id)}"` : ''}>
            ${avatar(m)}
            <div class="grow">
              <div class="title">${esc(m.displayName)}</div>
              <div class="sub">${coms}${admin ? `${coms ? ' · ' : ''}<span class="ltr">${esc(m.email)}</span>` : ''}</div>
            </div>
            ${m.role === 'admin' ? '<span class="badge primary">אדמין</span>' : ''}
            ${m.active === false ? '<span class="badge danger">לא פעיל</span>' : ''}
            ${admin ? `<span class="chev">${icons.chevron}</span>` : ''}
          </${tag}>`;
        }).join('') || '<div class="empty">טוען…</div>'}
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2>ועדות (${state.committees.length})</h2>
        ${admin ? `<button class="btn btn-sm btn-outline" data-action="add-committee">${icons.plus}<span>הוספה</span></button>` : ''}
      </div>
      <div class="card">
        ${state.committees.map((c) => {
          const count = state.members.filter((m) => memberCommittees(m).includes(c)).length;
          const tag = admin ? 'button' : 'div';
          return `
          <${tag} class="list-item" ${admin ? `data-action="edit-committee" data-id="${esc(c.id)}"` : ''}>
            <span class="dot" style="background:${esc(c.color)}"></span>
            <div class="grow"><div class="title">${esc(c.name)}</div></div>
            <span class="muted small">${count ? (count === 1 ? 'רפרנט אחד' : `${count} רפרנטים`) : 'אין רפרנט'}</span>
            ${admin ? `<span class="chev">${icons.chevron}</span>` : ''}
          </${tag}>`;
        }).join('') || `<div class="empty">${admin ? 'עוד אין ועדות. הוסף את הוועדות של הישוב כדי לשייך אליהן אירועים.' : 'עוד לא הוגדרו ועדות.'}</div>`}
      </div>
    </section>

    ${installSection()}

    ${admin ? `
    <section class="section">
      <div class="section-head"><h2>גיבוי</h2></div>
      <div class="card card-pad">
        <p style="margin-top:0">מוריד קובץ עם כל הנתונים: חברים, ועדות, אירועים, משימות ותגובות. מומלץ פעם בחודש, ולשמור בדרייב או במייל.</p>
        <button class="btn btn-outline" data-action="backup">הורדת גיבוי</button>
      </div>
    </section>` : ''}

    <section class="section">
      <div class="card">
        <button class="list-item" data-action="logout">
          <span style="color:var(--danger);display:flex">${icons.logout}</span>
          <div class="grow title" style="color:var(--danger)">התנתקות</div>
        </button>
      </div>
      <p class="muted small" style="text-align:center;margin-top:16px">${esc(appConfig.name)} · גרסה 0.1</p>
    </section>
  </div>`);

  root.querySelectorAll('[data-group="theme"] button').forEach((b) => {
    b.addEventListener('click', () => {
      setPref('theme', b.dataset.value);
      root.querySelectorAll('[data-group="theme"] button').forEach((x) => x.classList.toggle('active', x === b));
    });
  });

  root.querySelectorAll('[data-pref]').forEach((input) => {
    input.addEventListener('change', () => setPref(input.dataset.pref, input.checked));
  });

  root.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const id = target.dataset.id;
    const actions = {
      'edit-profile': editProfile,
      'backup': async () => {
        target.disabled = true;
        try {
          const n = await downloadBackup();
          toast(`הגיבוי ירד: ${n.events} אירועים, ${n.tasks} משימות`, 'success');
        } catch (e) {
          console.error(e);
          toast('הגיבוי נכשל', 'error');
        } finally {
          target.disabled = false;
        }
      },
      'install': async () => {
        const p = window.installPrompt;
        if (!p) return;
        p.prompt();
        await p.userChoice;
        window.installPrompt = null;
      },
      'edit-member': () => memberDialog(state.membersById.get(id)),
      'approve': () => approveDialog(state.accessRequests.find((r) => r.id === id)),
      'reject': () => rejectDialog(state.accessRequests.find((r) => r.id === id)),
      'invite': shareInvite,
      'add-committee': () => committeeDialog(),
      'edit-committee': () => committeeDialog(state.committees.find((c) => c.id === id)),
      'logout': async () => { if (await confirmDialog('להתנתק מהאפליקציה?', { okLabel: 'התנתקות' })) logout(); }
    };
    actions[target.dataset.action]?.();
  });

  return root;
}

// ===== פרופיל אישי =====
function editProfile() {
  const me = state.me;
  openModal({
    title: 'הפרופיל שלי',
    body: `<div class="form">
      <label class="field"><span>שם תצוגה</span><input name="displayName" value="${esc(me.displayName)}" maxlength="40"></label>
      <div class="field"><span>הצבע שלי</span>${colorPicker('color', me.color)}
        <span class="hint">הצבע מזהה אותך במשימות ובעדכונים.</span></div>
    </div>`,
    actions: [
      { label: 'ביטול', kind: 'ghost' },
      {
        label: 'שמירה', kind: 'primary', onClick: async (body) => {
          const f = readForm(body);
          if (!f.displayName) { toast('צריך למלא שם', 'error'); return false; }
          await updateMember(me.id, { displayName: f.displayName, color: f.color });
          toast('נשמר', 'success');
        }
      }
    ]
  });
}

// ===== טופס חבר צוות (משותף להוספה, עריכה ואישור בקשה) =====
function nextFreeColor() {
  const used = new Set(state.members.map((m) => m.color));
  return PALETTE.find((c) => !used.has(c)) || PALETTE[state.members.length % PALETTE.length];
}

function memberForm(m = {}, { showActive = false } = {}) {
  return `<div class="form">
    <label class="field"><span>שם תצוגה</span>
      <input name="displayName" value="${esc(m.displayName || '')}" maxlength="40" placeholder="למשל: דנה כהן"></label>
    <label class="field"><span>מייל</span>
      <input type="email" dir="ltr" value="${esc(m.email || '')}" readonly></label>
    <div class="field"><span>צבע</span>${colorPicker('color', m.color || nextFreeColor())}</div>
    ${state.committees.length ? `<div class="field"><span>רפרנט של הוועדות</span>
      <div class="pick-list">
        ${(() => { const mine = new Set(memberCommittees(m).map((c) => c.id));
          return state.committees.map((c) => `<label class="pick"><input type="checkbox" name="com:${esc(c.id)}" ${mine.has(c.id) ? 'checked' : ''}>
            <span class="dot" style="background:${esc(c.color)}"></span>${esc(c.name)}</label>`).join(''); })()}
      </div>
      <span class="hint">כל אחד בצוות יכול להיות רפרנט של ועדה אחת או של כמה ועדות.</span></div>` : ''}
    <label class="field"><span>תפקיד</span>
      <select name="role">
        <option value="member" ${m.role !== 'admin' ? 'selected' : ''}>חבר צוות</option>
        <option value="admin" ${m.role === 'admin' ? 'selected' : ''}>אדמין (מנהל חברים, עורך ומוחק הכול)</option>
      </select></label>
    ${showActive ? `<label class="check"><input type="checkbox" name="active" ${m.active !== false ? 'checked' : ''}> פעיל (יכול להיכנס לאפליקציה)</label>` : ''}
  </div>`;
}

// הוועדות שסומנו בטופס. committeeId נשמר גם הוא (הראשונה) בשביל ברירת מחדל במשימות.
function committeeFields(f) {
  const committeeIds = state.committees.map((c) => c.id).filter((id) => f['com:' + id]);
  return { committeeIds, committeeId: committeeIds[0] || null };
}

const activeAdmins = () => state.members.filter((m) => m.role === 'admin' && m.active !== false);

function memberDialog(member) {
  if (!member) return;
  const isSelf = member.id === state.me.id;
  openModal({
    title: 'עריכת חבר צוות',
    body: memberForm(member, { showActive: true }) + pendingPicker(guessPending(member.displayName)),
    actions: [
      {
        label: 'מחיקה', kind: 'danger', onClick: async () => {
          if (isSelf) { toast('אי אפשר למחוק את עצמך', 'error'); return false; }
          const ok = await confirmDialog(
            `למחוק את ${member.displayName} מהצוות? הוא לא יוכל להיכנס יותר. אירועים ומשימות שיצר יישארו.`,
            { okLabel: 'מחיקה', danger: true });
          if (!ok) return false;
          await deleteMember(member.id);
          toast('נמחק', 'success');
        }
      },
      'spacer',
      { label: 'ביטול', kind: 'ghost' },
      {
        label: 'שמירה', kind: 'primary', onClick: async (body) => {
          const f = readForm(body);
          if (!f.displayName) { toast('צריך למלא שם', 'error'); return false; }
          {
            const losingAdmin = member.role === 'admin' && (f.role !== 'admin' || !f.active);
            if (losingAdmin && activeAdmins().length <= 1) {
              toast('חייב להישאר לפחות אדמין פעיל אחד', 'error');
              return false;
            }
            await updateMember(member.id, {
              displayName: f.displayName, color: f.color, role: f.role,
              ...committeeFields(f), active: f.active
            });
            const n = await assignPending(member.id, f.pendingName);
            toast(n ? `נשמר, ושויכו ${n} משימות` : 'נשמר', 'success');
          }
        }
      }
    ]
  });
}

function approveDialog(request) {
  if (!request) return;
  openModal({
    title: 'אישור הצטרפות',
    body: memberForm({ displayName: request.name, email: request.email }) + pendingPicker(guessPending(request.name)),
    actions: [
      { label: 'ביטול', kind: 'ghost' },
      {
        label: 'אישור והוספה', kind: 'primary', onClick: async (body) => {
          const f = readForm(body);
          if (!f.displayName) { toast('צריך למלא שם', 'error'); return false; }
          await approveRequest(request, { ...f, ...committeeFields(f) });
          toast(`${f.displayName} נוסף לצוות${f.pendingName ? ' וקיבל את המשימות שלו' : ''}`, 'success');
        }
      }
    ]
  });
}

async function rejectDialog(request) {
  if (!request) return;
  const ok = await confirmDialog(`לדחות את הבקשה של ${request.name || request.email}?`, { okLabel: 'דחייה', danger: true });
  if (ok) await rejectRequest(request);
}

// ===== הזמנה: קישור לאפליקציה לשליחה בוואטסאפ =====
async function shareInvite() {
  const url = location.origin + location.pathname;
  const text = `הוזמנת ל״${appConfig.name}״, לוח השנה והמשימות של הצוות.\n` +
    `נכנסים כאן: ${url}\n` +
    `לוחצים ״פעם ראשונה כאן? להרשמה״, ממלאים שם, מייל וסיסמה, ואני מאשר.`;
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

// ===== ועדות =====
function committeeDialog(committee) {
  const isNew = !committee;
  const usedColors = new Set(state.committees.map((c) => c.color));
  const color = committee?.color || PALETTE.find((c) => !usedColors.has(c)) || PALETTE[0];
  openModal({
    title: isNew ? 'ועדה חדשה' : 'עריכת ועדה',
    body: `<div class="form">
      <label class="field"><span>שם הוועדה</span>
        <input name="name" value="${esc(committee?.name || '')}" maxlength="40" placeholder="למשל: ועדת תרבות"></label>
      <div class="field"><span>צבע</span>${colorPicker('color', color)}
        <span class="hint">האירועים של הוועדה יופיעו בצבע הזה בלוח השנה.</span></div>
    </div>`,
    actions: [
      ...(!isNew ? [{
        label: 'מחיקה', kind: 'danger', onClick: async () => {
          const ok = await confirmDialog(
            `למחוק את ״${committee.name}״? אירועים וחברים שמשויכים אליה יישארו בלי ועדה.`,
            { okLabel: 'מחיקה', danger: true });
          if (!ok) return false;
          await deleteCommittee(committee.id);
          toast('נמחקה', 'success');
        }
      }, 'spacer'] : []),
      { label: 'ביטול', kind: 'ghost' },
      {
        label: 'שמירה', kind: 'primary', onClick: async (body) => {
          const f = readForm(body);
          if (!f.name) { toast('צריך למלא שם', 'error'); return false; }
          if (isNew) await addCommittee(f); else await updateCommittee(committee.id, f);
          toast('נשמר', 'success');
        }
      }
    ]
  });
}


// ===== התקנה כאפליקציה בטלפון =====
function installSection() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return '';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let body;
  if (window.installPrompt) {
    body = `<p style="margin-top:0">אפשר להתקין את האפליקציה, ואז היא תיפתח מאייקון במסך הבית, כמו כל אפליקציה.</p>
      <button class="btn btn-primary" data-action="install">התקנה</button>`;
  } else if (ios) {
    body = `<ol class="steps">
      <li>פותחים את האתר ב-<b>Safari</b>.</li>
      <li>לוחצים על כפתור השיתוף ${icons.share} בתחתית המסך.</li>
      <li>בוחרים <b>״הוספה למסך הבית״</b>, ואז <b>״הוסף״</b>.</li>
    </ol>`;
  } else {
    body = `<ol class="steps">
      <li>פותחים את האתר ב-<b>Chrome</b>.</li>
      <li>לוחצים על ⋮ (שלוש הנקודות) למעלה.</li>
      <li>בוחרים <b>״הוספה למסך הבית״</b> או <b>״התקנת אפליקציה״</b>.</li>
    </ol>`;
  }
  return `
    <section class="section">
      <div class="section-head"><h2>התקנה בטלפון</h2></div>
      <div class="card card-pad">${body}</div>
    </section>`;
}

// בחירת משימות שמחכות למישהו שעוד לא הצטרף (מופיע רק אם יש כאלה)
function pendingPicker(guess) {
  const names = pendingNames();
  if (!names.length) return '';
  return `<div class="form" style="margin-top:12px">
    <label class="field"><span>משימות שמחכות לו</span>
      <select name="pendingName">
        <option value="">בלי</option>
        ${names.map(([n, c]) => `<option value="${esc(n)}" ${n === guess ? 'selected' : ''}>${esc(n)} (${c} משימות)</option>`).join('')}
      </select></label>
    <span class="hint">המשימות שנרשמו על השם הזה יעברו אליו.</span>
  </div>`;
}
