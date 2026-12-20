// גישה לנתונים ב-Firestore: האזנה בזמן אמת ופעולות כתיבה
import {
  db, doc, collection, query, orderBy, onSnapshot,
  setDoc, updateDoc, deleteDoc, addDoc, writeBatch, serverTimestamp
} from './firebase.js';
import { state, notify, isAdmin } from './store.js';
import { stopEventsData } from './events.js';
import { startTasks, stopTasks } from './task-data.js';
import { startTopics, stopTopics } from './topic-data.js';
import { startActivity, stopActivity } from './activity.js';

const byHebrewName = (a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'he');

// ===== האזנות בזמן אמת לנתוני הצוות =====
let unsubs = [];
let unsubRequests = null;

export function startTeamData() {
  // בפעם הראשונה לא מנקים: אולי כבר מוצגים נתונים שמורים מהמכשיר
  if (unsubs.length) stopTeamData();
  unsubs.push(onSnapshot(collection(db, 'members'), (snap) => {
    state.members = snap.docs.map((d) => ({ id: d.id, uid: d.id, ...d.data() })).sort(byHebrewName);
    state.membersById = new Map(state.members.map((m) => [m.id, m]));
    notify();
  }, (e) => console.error('members', e)));

  unsubs.push(onSnapshot(collection(db, 'committees'), (snap) => {
    state.committees = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'));
    notify();
  }, (e) => console.error('committees', e)));

  startTasks();
  startTopics();
  startActivity();
  syncAdminData();
}

// בקשות הצטרפות: רק אדמין מאזין להן (ומתחיל/מפסיק אם התפקיד שלו משתנה)
export function syncAdminData() {
  if (isAdmin() && !unsubRequests) {
    unsubRequests = onSnapshot(query(collection(db, 'accessRequests'), orderBy('requestedAt', 'desc')), (snap) => {
      state.accessRequests = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      notify();
    }, (e) => console.error('accessRequests', e));
  } else if (!isAdmin() && unsubRequests) {
    unsubRequests();
    unsubRequests = null;
    state.accessRequests = [];
  }
}

export function stopTeamData() {
  unsubs.forEach((u) => u());
  unsubs = [];
  unsubRequests?.();
  unsubRequests = null;
  stopEventsData();
  stopTasks();
  stopTopics();
  stopActivity();
  Object.assign(state, { members: [], membersById: new Map(), committees: [], accessRequests: [] });
}

// ===== חברי צוות (מסמך לכל חבר, לפי uid) =====
export function updateMember(uid, fields) {
  return updateDoc(doc(db, 'members', uid), fields);
}

export function deleteMember(uid) {
  return deleteDoc(doc(db, 'members', uid));
}

export async function approveRequest(request, { displayName, color, role, committeeId, committeeIds, pendingName }) {
  const batch = writeBatch(db);
  assignPendingIn(batch, request.id, pendingName);
  batch.set(doc(db, 'members', request.id), {
    email: request.email, displayName, color, role, committeeId: committeeId || null, committeeIds: committeeIds || [],
    active: true, addedAt: serverTimestamp(), addedBy: state.me.id
  });
  batch.delete(doc(db, 'accessRequests', request.id));
  await batch.commit();
}

export function rejectRequest(request) {
  return deleteDoc(doc(db, 'accessRequests', request.id));
}

// ===== ועדות =====
export function addCommittee({ name, color }) {
  return addDoc(collection(db, 'committees'), { name, color, createdAt: serverTimestamp() });
}
export function updateCommittee(id, fields) {
  return updateDoc(doc(db, 'committees', id), fields);
}
export function deleteCommittee(id) {
  return deleteDoc(doc(db, 'committees', id));
}


// משימות שחיכו לשם מסוים עוברות לחבר (בתוך אותה פעולה)
function assignPendingIn(batch, uid, pendingName) {
  if (!pendingName) return 0;
  const tasks = state.tasks.filter((t) => t.pendingFor === pendingName && !(t.assignees || []).length);
  tasks.forEach((t) => batch.update(doc(db, 'tasks', t.id), {
    assignees: [uid], pendingFor: null, updatedAt: serverTimestamp()
  }));
  return tasks.length;
}
export async function assignPending(uid, pendingName) {
  const batch = writeBatch(db);
  const n = assignPendingIn(batch, uid, pendingName);
  if (n) await batch.commit();
  return n;
}
