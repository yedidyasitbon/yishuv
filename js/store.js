// מצב משותף של האפליקציה. כל מסך יכול להירשם לשינויים.
export const state = {
  user: null,            // המשתמש המחובר (Firebase Auth)
  me: null,              // מסמך החבר שלי ב-members
  members: [],           // כל חברי הצוות, ממוינים לפי שם
  membersById: new Map(),     // uid → חבר
  committees: [],
  events: new Map(),      // אירועים שנטענו (לפי טווח התאריכים המוצג + כל החוזרים)
  tasks: [],             // כל המשימות (טוענים הכל: צוות קטן)
  tasksLoaded: false,
  topics: [],            // נושאים לדיון (טוענים הכל)
  topicsLoaded: false,
  activity: [],          // 60 הפעולות האחרונות (מסך עדכונים)
  accessRequests: []     // רק לאדמין
};

const subscribers = new Set();
export function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
export function notify() {
  subscribers.forEach((fn) => {
    try { fn(state); } catch (e) { console.error(e); }
  });
}

export const isAdmin = () => state.me?.role === 'admin';
export const memberById = (uid) => state.membersById.get(uid);
export const memberName = (uid) => state.membersById.get(uid)?.displayName || 'חבר לשעבר';
export const committeeById = (id) => state.committees.find((c) => c.id === id);
// הוועדות של חבר (אפשר כמה). תומך גם בשדה הישן committeeId.
export function memberCommittees(m) {
  const ids = Array.isArray(m?.committeeIds) ? m.committeeIds : (m?.committeeId ? [m.committeeId] : []);
  return ids.map(committeeById).filter(Boolean);
}
