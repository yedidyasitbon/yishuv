// רכיבי ממשק משותפים: חלונות, הודעות, בורר צבעים, אווטארים
import { icons } from './icons.js';

export const PALETTE = [
  '#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea', '#0891b2',
  '#db2777', '#4f46e5', '#65a30d', '#ea580c', '#0d9488', '#64748b'
];

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// ===== הודעות שגיאה בעברית =====
export function errorText(e) {
  const code = e?.code || '';
  const map = {
    'permission-denied': 'אין לך הרשאה לפעולה הזו.',
    'unavailable': 'אין חיבור לשרת. בדוק את החיבור לאינטרנט.',
    'auth/unauthorized-domain': 'הכתובת הזו לא מורשית ב-Firebase. צריך להוסיף אותה ב-Authentication → Settings → Authorized domains.',
    'auth/invalid-credential': 'המייל או הסיסמה לא נכונים.',
    'auth/wrong-password': 'המייל או הסיסמה לא נכונים.',
    'auth/user-not-found': 'המייל או הסיסמה לא נכונים.',
    'auth/invalid-email': 'כתובת המייל לא תקינה.',
    'auth/email-already-in-use': 'כבר יש חשבון עם המייל הזה. עבור ל״כניסה״, או לחץ ״שכחתי סיסמה״.',
    'auth/weak-password': 'הסיסמה קצרה מדי: צריך לפחות 6 תווים.',
    'auth/missing-password': 'צריך למלא סיסמה.',
    'auth/too-many-requests': 'יותר מדי ניסיונות. חכה כמה דקות ונסה שוב.',
    'auth/network-request-failed': 'אין חיבור לאינטרנט.',
    'auth/operation-not-allowed': 'כניסה עם מייל וסיסמה לא הופעלה ב-Firebase.',
    'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'ההגדרות בקובץ firebase-config.js לא נכונות.'
  };
  return map[code] || e?.message || 'משהו השתבש. נסה שוב.';
}
export const isSilentError = (e) =>
  ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e?.code);

// ===== הודעות קופצות =====
// action: { label, onClick } – כפתור בתוך ההודעה (למשל "הוסף ליומן שלי")
export function toast(message, type = 'info', ms = 3200, action = null) {
  const box = document.getElementById('toasts');
  const t = el(`<div class="toast ${type}"><span>${esc(message)}</span></div>`);
  if (action) {
    const b = el(`<button type="button" class="toast-action">${esc(action.label)}</button>`);
    b.addEventListener('click', () => { t.remove(); action.onClick(); });
    t.append(b);
  }
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

// ===== חלון =====
// actions: [{ label, kind: 'primary'|'ghost'|'danger'|'outline', onClick(body) }]
// onClick שמחזיר false משאיר את החלון פתוח. שגיאה נזרקת מוצגת כהודעה.
export function openModal({ title, body = '', actions = [] }) {
  return new Promise((resolve) => {
    const overlay = el(`
      <div class="modal-overlay">
        <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="modal-header">
            <h2>${esc(title)}</h2>
            <button class="icon-btn" data-close aria-label="סגירה">${icons.close}</button>
          </div>
          <div class="modal-body"></div>
          <div class="modal-actions"></div>
        </div>
      </div>`);
    const bodyEl = overlay.querySelector('.modal-body');
    const actionsEl = overlay.querySelector('.modal-actions');
    if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.append(body);

    let closed = false;
    const close = (value) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      overlay.classList.add('closing');
      setTimeout(() => overlay.remove(), 150);
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('[data-close]')) close(null);
    });

    for (const a of actions) {
      if (a === 'spacer') { actionsEl.append(el('<div class="spacer"></div>')); continue; }
      const b = el(`<button type="button" class="btn btn-${a.kind || 'ghost'}">${esc(a.label)}</button>`);
      b.addEventListener('click', async () => {
        if (!a.onClick) return close(a.value ?? null);
        b.disabled = true;
        try {
          const r = await a.onClick(bodyEl);
          if (r !== false) close(r ?? true);
        } catch (e) {
          console.error(e);
          toast(errorText(e), 'error');
        } finally {
          b.disabled = false;
        }
      });
      actionsEl.append(b);
    }
    if (!actions.length) actionsEl.remove();

    // Enter בשדה טקסט = לחיצה על הכפתור הראשי
    bodyEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
        e.preventDefault();
        actionsEl.querySelector('.btn-primary')?.click();
      }
    });

    document.body.append(overlay);
    setTimeout(() => bodyEl.querySelector('input:not([readonly]):not([type=radio]):not([type=checkbox])')?.focus(), 50);
  });
}

export function confirmDialog(message, { title = 'אישור', okLabel = 'אישור', danger = false } = {}) {
  return openModal({
    title,
    body: `<p style="margin:0">${esc(message)}</p>`,
    actions: [
      { label: 'ביטול', kind: 'ghost', value: false },
      { label: okLabel, kind: danger ? 'danger' : 'primary', onClick: () => true }
    ]
  }).then((v) => v === true);
}

// קורא את כל השדות בעלי name מתוך אלמנט
export function readForm(root) {
  const data = {};
  root.querySelectorAll('[name]').forEach((input) => {
    if (input.type === 'radio') { if (input.checked) data[input.name] = input.value; }
    else if (input.type === 'checkbox') data[input.name] = input.checked;
    else data[input.name] = input.value.trim();
  });
  return data;
}

// ===== בורר צבעים =====
export function colorPicker(name, selected) {
  const sel = selected || PALETTE[0];
  const colors = PALETTE.includes(sel) ? PALETTE : [sel, ...PALETTE];
  return `<div class="swatches" role="radiogroup">${colors.map((c) => `
    <label class="swatch" title="${c}">
      <input type="radio" name="${name}" value="${c}" ${c === sel ? 'checked' : ''}>
      <span style="background:${c}"></span>
    </label>`).join('')}</div>`;
}

// ===== אווטאר =====
export function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return (parts[0]?.[0] || '?') + (parts[1]?.[0] || '');
}
export function avatar(person, cls = '') {
  if (person?.photoURL && !person.color) {
    return `<div class="avatar ${cls}"><img src="${esc(person.photoURL)}" alt="" referrerpolicy="no-referrer"></div>`;
  }
  return `<div class="avatar ${cls}" style="background:${esc(person?.color || '#64748b')}">${esc(initials(person?.displayName || person?.name))}</div>`;
}
