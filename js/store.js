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
  scheduleSnapshot();
}

// ===== תמונת מצב במכשיר =====
// בפתיחה, הבדיקה מול השרת של גוגל יכולה לקחת כמה שניות (ויותר באינטרנט מסונן).
// כדי לא לחכות, שומרים במכשיר את הנתונים האחרונים ומציגים אותם מיד, והם מתעדכנים כשהשרת עונה.
const SNAP = 'snap.v1';
let snapTimer = null;
function scheduleSnapshot() {
  if (!state.me || !state.tasksLoaded) return;
  clearTimeout(snapTimer);
  snapTimer = setTimeout(() => {
    if (!state.me) return;
    try {
      localStorage.setItem(SNAP, JSON.stringify({
        me: state.me, members: state.members, committees: state.committees,
        events: [...state.events.values()], tasks: state.tasks, topics: state.topics, activity: state.activity
      }));
    } catch (e) { console.warn('snapshot', e); }
  }, 1500);
}

/** טוען את תמונת המצב האחרונה לתוך state. מחזיר true אם הייתה. */
export function loadSnapshot() {
  try {
    const s = JSON.parse(localStorage.getItem(SNAP) || 'null');
    if (!s?.me) return false;
    const toDate = (x) => ({ ...x, at: new Date(x.at) });
    Object.assign(state, {
      me: s.me, members: s.members || [], committees: s.committees || [],
      membersById: new Map((s.members || []).map((m) => [m.id, m])),
      events: new Map((s.events || []).map((e) => [e.id, e])),
      tasks: s.tasks || [], tasksLoaded: true,
      topics: (s.topics || []).map(toDate), topicsLoaded: true,
      activity: (s.activity || []).map(toDate)
    });
    return true;
  } catch (e) {
    console.warn('snapshot', e);
    return false;
  }
}

export function clearSnapshot() {
  clearTimeout(snapTimer);
  localStorage.removeItem(SNAP);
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
