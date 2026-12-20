// משימות: טעינה בזמן אמת, חישובים ופעולות כתיבה
import {
  db, collection, doc, onSnapshot, getDocs, writeBatch,
  addDoc, updateDoc, serverTimestamp
} from './firebase.js';
import { state, notify, isAdmin } from './store.js';
import { dateKey, today } from './hebrew.js';
import { logActivity } from './activity.js';

export const PRIORITY = { high: 'דחוף', normal: 'רגיל', low: 'נמוך' };
export const TASK_STATUS = { open: 'פתוחה', doing: 'בטיפול', done: 'הושלמה' };

// צוות קטן = מעט משימות, אז טוענים את כולן פעם אחת ומאזינים לשינויים
let unsub = null;
let retry = null;
export function startTasks() {
  // מתחילים מחדש בלי לרוקן את מה שמוצג
  clearTimeout(retry);
  unsub?.();
  unsub = onSnapshot(collection(db, 'tasks'), (snap) => {
    state.tasks = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
    state.tasksLoaded = true;
    notify();
  }, (e) => {
    // למשל רגע אחרי שאושרה הצטרפות: מנסים שוב בעוד כמה שניות
    console.error('tasks', e);
    unsub = null;
    retry = setTimeout(() => { if (state.me) startTasks(); }, 8000);
  });
}
export function stopTasks() {
  clearTimeout(retry);
  retry = null;
  unsub?.();
  unsub = null;
  state.tasks = [];
  state.tasksLoaded = false;
}

// ===== חישובים =====
export const isDone = (t) => t.status === 'done';
export const isOverdue = (t) => !isDone(t) && !!t.dueDate && t.dueDate < dateKey(today());
export const isMine = (t) => (t.assignees || []).includes(state.me?.id);
// משימה שמחכה למישהו שעוד לא הצטרף לאפליקציה (שם בלבד). תשויך אליו כשיאושר.
export const isPending = (t) => !!t.pendingFor && !(t.assignees || []).length;
export const isGeneral = (t) => !(t.assignees || []).length && !t.pendingFor;
export function pendingNames() {
  const names = new Map();
  for (const t of state.tasks) if (isPending(t)) names.set(t.pendingFor, (names.get(t.pendingFor) || 0) + 1);
  return [...names.entries()].sort((a, b) => a[0].localeCompare(b[0], 'he'));
}
// מנחש לאיזה שם ממתין מתאים מי שנרשם (שם מלא, או שם פרטי/משפחה)
export function guessPending(name) {
  const norm = (s) => String(s || '').replace(/[׳'״"\-]/g, '').trim().replace(/\s+/g, ' ');
  const n = norm(name);
  if (!n) return '';
  const names = pendingNames().map(([p]) => p);
  const exact = names.find((p) => norm(p) === n);
  if (exact) return exact;
  const words = n.split(' ');
  const hits = names.filter((p) => norm(p).split(' ').some((w) => words.includes(w)));
  return hits.length === 1 ? hits[0] : '';
}
export const checklistProgress = (t) => {
  const items = t.checklist || [];
  return { done: items.filter((i) => i.done).length, total: items.length };
};
// מי יכול לשנות: מי שיצר, אדמין, אחראי, או כל אחד אם המשימה כללית (בלי אחראים)
export const canUpdate = (t) =>
  isAdmin() || t.createdBy === state.me?.id || !(t.assignees || []).length || isMine(t);
export const canDelete = (t) => isAdmin() || t.createdBy === state.me?.id;

const PRIORITY_ORDER = { high: 0, normal: 1, low: 2 };
// סדר: לא הושלמו קודם; אחר כך לפי תאריך יעד (בלי תאריך בסוף); אחר כך דחיפות
export function sortTasks(list) {
  return [...list].sort((a, b) =>
    (isDone(a) - isDone(b))
    || (a.dueDate || '9999').localeCompare(b.dueDate || '9999')
    || (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1)
    || (a.title || '').localeCompare(b.title || '', 'he'));
}

export const tasksForEvent = (eventId) => sortTasks(state.tasks.filter((t) => t.eventId === eventId));

// משימות פתוחות לפי תאריך יעד, להצגה בלוח השנה
export function tasksByDay(fromKey, toKey, filter = () => true) {
  const map = new Map();
  for (const t of state.tasks) {
    if (isDone(t) || !t.dueDate || t.dueDate < fromKey || t.dueDate > toKey || !filter(t)) continue;
    if (!map.has(t.dueDate)) map.set(t.dueDate, []);
    map.get(t.dueDate).push(t);
  }
  return map;
}

// ===== כתיבה =====
export async function saveTask(id, data) {
  const payload = { ...data, updatedAt: serverTimestamp() };
  if (id) {
    const before = state.tasks.find((t) => t.id === id);
    await updateDoc(doc(db, 'tasks', id), payload);
    // מי שנוסף עכשיו כאחראי מקבל עדכון
    const added = (data.assignees || []).filter((u) => !(before?.assignees || []).includes(u));
    if (data.assignees && added.length) {
      logActivity({ type: 'task_assigned', targetType: 'task', targetId: id, title: data.title || before?.title,
        date: data.dueDate ?? before?.dueDate, forUids: added, owner: before?.createdBy });
    }
    return id;
  }
  const ref = await addDoc(collection(db, 'tasks'), {
    status: 'open', checklist: [], doneAt: null,
    ...payload, createdBy: state.me.id, createdAt: serverTimestamp()
  });
  logActivity({ type: 'task_new', targetType: 'task', targetId: ref.id, title: data.title, date: data.dueDate,
    forUids: data.assignees });
  return ref.id;
}

export async function setStatus(task, status) {
  await updateDoc(doc(db, 'tasks', task.id), {
    status, doneAt: status === 'done' ? serverTimestamp() : null, updatedAt: serverTimestamp()
  });
  if (status === 'done') {
    logActivity({ type: 'task_done', targetType: 'task', targetId: task.id, title: task.title,
      forUids: task.assignees, owner: task.createdBy });
  }
}

export function setChecklist(task, checklist) {
  return updateDoc(doc(db, 'tasks', task.id), { checklist, updatedAt: serverTimestamp() });
}

// מוחק את המשימה יחד עם התגובות שלה
export async function deleteTask(id) {
  const task = state.tasks.find((t) => t.id === id);
  const comments = await getDocs(collection(db, 'tasks', id, 'comments'));
  const batch = writeBatch(db);
  comments.forEach((c) => batch.delete(c.ref));
  batch.delete(doc(db, 'tasks', id));
  await batch.commit();
  logActivity({ type: 'task_delete', targetType: 'task', targetId: null, title: task?.title, forUids: task?.assignees, owner: task?.createdBy });
}

export const newItemId = () => Math.random().toString(36).slice(2, 10);
