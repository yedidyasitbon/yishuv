// גישה לנתונים ב-Firestore: האזנה בזמן אמת ופעולות כתיבה
import {
  db, doc, collection, query, orderBy, onSnapshot,
  setDoc, updateDoc, deleteDoc, addDoc, writeBatch, serverTimestamp
} from './firebase.js';
import { state, notify, isAdmin } from './store.js';
import { stopEventsData } from './events.js';

const byHebrewName = (a, b) => (a.displayName || '').localeCompare(b.displayName || '', 'he');

// ===== האזנות בזמן אמת לנתוני הצוות =====
let unsubs = [];
let unsubRequests = null;

export function startTeamData() {
  stopTeamData();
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

  unsubs.push(onSnapshot(collection(db, 'locations'), (snap) => {
    state.locations = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'));
    notify();
  }, (e) => console.error('locations', e)));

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
  Object.assign(state, { members: [], membersById: new Map(), committees: [], locations: [], accessRequests: [] });
}

// ===== חברי צוות (מסמך לכל חבר, לפי uid) =====
export function updateMember(uid, fields) {
  return updateDoc(doc(db, 'members', uid), fields);
}

export function deleteMember(uid) {
  return deleteDoc(doc(db, 'members', uid));
}

export async function approveRequest(request, { displayName, color, role, committeeId }) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'members', request.id), {
    email: request.email, displayName, color, role, committeeId: committeeId || null,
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

// ===== מקומות קבועים =====
export function addLocation({ name }) {
  return addDoc(collection(db, 'locations'), { name, createdAt: serverTimestamp() });
}
export function updateLocation(id, fields) {
  return updateDoc(doc(db, 'locations', id), fields);
}
export function deleteLocation(id) {
  return deleteDoc(doc(db, 'locations', id));
}
