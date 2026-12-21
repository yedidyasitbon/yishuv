// נושאים לדיון: כל חבר מעלה נושא, ואפשר לשייך אותו למפגש (מופע מסוים של אירוע)
import {
  db, collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, serverTimestamp
} from './firebase.js';
import { state, notify, isAdmin } from './store.js';
import { dateKey, addDays, today } from './hebrew.js';
import { occurrences } from './events.js';
import { logActivity } from './activity.js';

// צוות קטן = מעט נושאים, אז טוענים את כולם ומאזינים לשינויים
let unsub = null;
let retry = null;
export function startTopics() {
  // מתחילים מחדש בלי לרוקן את מה שמוצג
  clearTimeout(retry);
  unsub?.();
  unsub = onSnapshot(collection(db, 'topics'), (snap) => {
    state.topics = snap.docs.map((d) => {
      const x = d.data({ serverTimestamps: 'estimate' });
      return { id: d.id, ...x, at: x.createdAt?.toDate?.() || new Date() };
    });
    state.topicsLoaded = true;
    notify();
  }, (e) => {
    console.error('topics', e);
    unsub = null;
    retry = setTimeout(() => { if (state.me) startTopics(); }, 8000);
  });
}
export function stopTopics() {
  clearTimeout(retry);
  retry = null;
  unsub?.();
  unsub = null;
  state.topics = [];
  state.topicsLoaded = false;
}

// ===== חישובים =====
export const isDiscussed = (t) => t.status === 'discussed';
export const canDeleteTopic = (t) => isAdmin() || t.createdBy === state.me?.id;
const byCreated = (a, b) => a.at - b.at;

// מפגש = מופע של אירוע ביום מסוים
export const meetingKey = (eventId, date) => `${eventId}|${date}`;

// נושאים של מפגש מסוים, לפי סדר ההעלאה
export const topicsForMeeting = (eventId, date) =>
  state.topics.filter((t) => t.eventId === eventId && t.eventDate === date).sort(byCreated);

// אירוע שהוא מפגש של הצוות: מסוג ״ישיבה״, או שכתוב בשם ״צוות מוביל״
export const isTeamMeeting = (ev) => ev.category === 'meeting' || /צוות מוביל/.test(ev.title || '');

// מפגש של הצוות המוביל עצמו (לא של ועדה)
export const isLeadMeeting = (ev) => /צוות מוביל/.test(ev.title || '');

/** המפגש הקרוב של הצוות המוביל (ואם אין – המפגש הקרוב בכלל) */
export function nextLeadMeeting() {
  const list = upcomingMeetings();
  return list.find((o) => isLeadMeeting(o.event)) || list[0] || null;
}

/** המפגשים הקרובים (מהיום עד 60 יום קדימה), לפי תאריך: [{ event, date, start }] */
export function upcomingMeetings(days = 60) {
  const from = dateKey(today());
  const to = dateKey(addDays(today(), days));
  const out = [];
  for (const ev of state.events.values()) {
    if (!isTeamMeeting(ev)) continue;
    for (const o of occurrences(ev, from, to)) if (o.dayIndex === 0) out.push(o);
  }
  return out.sort((a, b) => (a.date + (a.event.startTime || '')).localeCompare(b.date + (b.event.startTime || '')));
}

// ===== כתיבה =====
export async function saveTopic(id, data) {
  const payload = { ...data, updatedAt: serverTimestamp() };
  if (id) {
    await updateDoc(doc(db, 'topics', id), payload);
    return id;
  }
  const ref = await addDoc(collection(db, 'topics'), {
    status: 'open', discussedAt: null,
    ...payload, createdBy: state.me.id, createdAt: serverTimestamp()
  });
  logActivity({ type: 'topic_new', targetType: 'topic', targetId: ref.id, title: data.title, date: data.eventDate });
  return ref.id;
}

export function setDiscussed(topic, discussed) {
  return updateDoc(doc(db, 'topics', topic.id), {
    status: discussed ? 'discussed' : 'open',
    discussedAt: discussed ? serverTimestamp() : null,
    updatedAt: serverTimestamp()
  });
}

export function deleteTopic(id) {
  return deleteDoc(doc(db, 'topics', id));
}
