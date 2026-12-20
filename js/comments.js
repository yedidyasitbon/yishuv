// שרשור תגובות בזמן אמת: משותף לאירועים ולמשימות
import {
  db, collection, doc, query, orderBy, onSnapshot, addDoc, deleteDoc, serverTimestamp
} from './firebase.js';
import { state, isAdmin, memberById } from './store.js';
import { esc, el, avatar, toast, errorText, confirmDialog } from './ui.js';
import { logActivity } from './activity.js';

export function relTime(date) {
  if (!date) return 'עכשיו';
  const now = new Date();
  const hm = date.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(now.toDateString()) - new Date(date.toDateString())) / 86400000);
  if (days === 0) return `היום ${hm}`;
  if (days === 1) return `אתמול ${hm}`;
  return `${date.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })} ${hm}`;
}

/**
 * parentPath: למשל ['events', eventId]. activity(): פרטים ליומן העדכונים { title, owner, forUids }.
 * מחזיר { el, stop } – יש לקרוא ל-stop כשסוגרים את החלון.
 */
export function commentsBlock(parentPath, { activity } = {}) {
  const root = el(`
    <div class="comments">
      <div class="section-head"><h2>תגובות</h2></div>
      <div class="comment-list"><div class="muted small">טוען…</div></div>
      <form class="comment-form">
        <textarea name="comment" rows="1" maxlength="2000" placeholder="כתוב תגובה…"></textarea>
        <button class="btn btn-primary btn-sm" type="submit">שליחה</button>
      </form>
    </div>`);
  const list = root.querySelector('.comment-list');
  const form = root.querySelector('form');
  const input = form.elements.namedItem('comment');
  const col = collection(db, ...parentPath, 'comments');

  const render = (c) => {
    const m = memberById(c.author) || { displayName: 'חבר לשעבר' };
    const mine = c.author === state.me?.id;
    return `
      <div class="comment">
        ${avatar(m)}
        <div class="grow">
          <div class="comment-head">
            <b>${esc(m.displayName)}</b>
            <span class="muted small">${esc(relTime(c.createdAt?.toDate?.()))}</span>
            ${mine || isAdmin() ? `<button type="button" class="link-btn" data-del="${esc(c.id)}">מחיקה</button>` : ''}
          </div>
          <div class="comment-text">${esc(c.text)}</div>
        </div>
      </div>`;
  };

  const stop = onSnapshot(query(col, orderBy('createdAt')), (snap) => {
    list.innerHTML = snap.empty
      ? '<div class="muted small">עוד אין תגובות.</div>'
      : snap.docs.map((d) => render({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })).join('');
    list.scrollTop = list.scrollHeight;
  }, (e) => { list.innerHTML = `<div class="muted small">${esc(errorText(e))}</div>`; });

  // תיבת הטקסט גדלה עם הטקסט
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 140) + 'px';
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await addDoc(col, { text, author: state.me.id, createdAt: serverTimestamp() });
      input.value = '';
      input.style.height = 'auto';
      const info = activity?.() || {};
      logActivity({ type: 'comment', targetType: parentPath[0] === 'tasks' ? 'task' : 'event', targetId: parentPath[1],
        title: info.title, owner: info.owner, forUids: info.forUids, text });
    } catch (err) {
      toast(errorText(err), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    if (!(await confirmDialog('למחוק את התגובה?', { okLabel: 'מחיקה', danger: true }))) return;
    try { await deleteDoc(doc(col, b.dataset.del)); } catch (err) { toast(errorText(err), 'error'); }
  });

  return { el: root, stop };
}
