// יומן פעילות: כל פעולה חשובה נרשמת כאן ומוצגת במסך ״עדכונים״
import {
  db, collection, query, orderBy, limit, onSnapshot, addDoc, serverTimestamp
} from './firebase.js';
import { state, notify } from './store.js';

export const ACTIVITY_LABELS = {
  event_new: 'אירוע חדש',
  event_edit: 'אירוע עודכן',
  event_delete: 'אירוע נמחק',
  event_cancel_one: 'מופע של אירוע בוטל',
  task_new: 'משימה חדשה',
  task_assigned: 'משימה שויכה',
  task_done: 'משימה הושלמה',
  task_delete: 'משימה נמחקה',
  topic_new: 'נושא חדש לדיון',
  comment: 'תגובה חדשה'
};

/**
 * רושם פעולה. לא עוצר את הפעולה עצמה אם הרישום נכשל.
 * a: { type, targetType: 'event'|'task', targetId, title, date?, text?, forUids?, owner? }
 */
export function logActivity(a) {
  if (!state.me) return;
  const entry = {
    type: a.type,
    actor: state.me.id,
    targetType: a.targetType,
    targetId: a.targetId || null,
    title: String(a.title || '').slice(0, 120),
    date: a.date || null,
    text: a.text ? String(a.text).slice(0, 200) : null,
    forUids: (a.forUids || []).filter((u) => u && u !== state.me.id).slice(0, 30),
    owner: a.owner || null,
    createdAt: serverTimestamp()
  };
  addDoc(collection(db, 'activity'), entry).catch((e) => console.warn('activity', e));
}

// ===== האזנה: 60 הפעולות האחרונות =====
let unsub = null;
let retry = null;
export function startActivity() {
  // מתחילים מחדש בלי לרוקן את מה שמוצג
  clearTimeout(retry);
  unsub?.();
  // בכניסה הראשונה במכשיר: לא מציגים את כל ההיסטוריה כ״חדש״
  if (!localStorage.getItem('updates.seen')) localStorage.setItem('updates.seen', String(Date.now()));
  unsub = onSnapshot(query(collection(db, 'activity'), orderBy('createdAt', 'desc'), limit(60)), (snap) => {
    state.activity = snap.docs.map((d) => {
      const x = d.data({ serverTimestamps: 'estimate' });
      return { id: d.id, ...x, at: x.createdAt?.toDate?.() || new Date() };
    });
    notify();
  }, (e) => {
    console.error('activity', e);
    unsub = null;
    retry = setTimeout(() => { if (state.me) startActivity(); }, 8000);
  });
}
export function stopActivity() {
  clearTimeout(retry);
  retry = null;
  unsub?.();
  unsub = null;
  state.activity = [];
}

// ===== מה עוד לא ראיתי =====
export const seenAt = () => Number(localStorage.getItem('updates.seen') || 0);
export function markSeen() {
  localStorage.setItem('updates.seen', String(Date.now()));
  notify();
}
export const isForMe = (a) =>
  (a.forUids || []).includes(state.me?.id) || (a.owner && a.owner === state.me?.id && a.actor !== state.me?.id);
export const unreadCount = () =>
  state.activity.filter((a) => a.actor !== state.me?.id && a.at.getTime() > seenAt()).length;
