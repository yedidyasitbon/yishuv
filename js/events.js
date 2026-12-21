// אירועים: טעינה בזמן אמת, חישוב מופעים של אירועים חוזרים, ובדיקת חפיפות
import {
  db, collection, doc, query, where, onSnapshot, getDocs, writeBatch,
  addDoc, updateDoc, serverTimestamp, arrayUnion
} from './firebase.js';
import { state, notify, isAdmin, committeeById, memberById } from './store.js';
import { logActivity } from './activity.js';
import { HDate, months, dateKey, parseKey, addDays, hebDay, hebMonthName } from './hebrew.js';

export const CATEGORIES = {
  meeting: 'ישיבה',
  community: 'אירוע קהילתי',
  maintenance: 'תחזוקה',
  other: 'אחר'
};
export const RECURRENCE = {
  none: 'לא חוזר',
  weekly: 'כל שבוע',
  biweekly: 'כל שבועיים',
  monthly: 'כל חודש',
  hebrewYearly: 'כל שנה, לפי התאריך העברי'
};

// ===== טעינה בזמן אמת =====
// נטענים רק אירועים בטווח התאריכים שמוצג (ועוד מרווח), וכל האירועים החוזרים.
// כך נשארים הרבה מתחת למכסה החינמית של Firebase.
const windowEvents = new Map();
const recurringEvents = new Map();
let win = null;
let unsubWindow = null;
let unsubRecurring = null;

function rebuild() {
  state.events = new Map([...windowEvents, ...recurringEvents]);
  notify();
}
const toEvent = (d) => ({ id: d.id, ...d.data() });

export function ensureEventsRange(from, to) {
  if (!unsubRecurring) {
    unsubRecurring = onSnapshot(query(collection(db, 'events'), where('recurring', '==', true)), (snap) => {
      recurringEvents.clear();
      snap.forEach((d) => recurringEvents.set(d.id, toEvent(d)));
      rebuild();
    }, (e) => console.error('recurring events', e));
  }
  if (win && from >= win.from && to <= win.to) return;
  win = { from: addDays(from, -45), to: addDays(to, 45) };
  unsubWindow?.();
  // מתחילים חודש לפני הטווח, כדי לתפוס גם אירועים של כמה ימים שהתחילו קודם
  unsubWindow = onSnapshot(query(collection(db, 'events'),
    where('date', '>=', dateKey(addDays(win.from, -31))),
    where('date', '<=', dateKey(win.to))), (snap) => {
    windowEvents.clear();
    snap.forEach((d) => windowEvents.set(d.id, toEvent(d)));
    rebuild();
  }, (e) => console.error('events', e));
}

export function stopEventsData() {
  unsubWindow?.();
  unsubRecurring?.();
  unsubWindow = unsubRecurring = null;
  win = null;
  windowEvents.clear();
  recurringEvents.clear();
  state.events = new Map();
}

// ===== מופעים =====
const DAY = 86400000;
const diffDays = (aKey, bKey) => Math.round((parseKey(bKey) - parseKey(aKey)) / DAY);
export const spanOf = (ev) => (ev.endDate && ev.endDate > ev.date ? diffDays(ev.date, ev.endDate) : 0);

/**
 * כל המופעים של אירוע בין שני תאריכים (כולל).
 * מחזיר [{ event, date, start, dayIndex, span }] – יום לכל מופע (אירוע של כמה ימים מופיע בכל אחד מהם).
 */
export function occurrences(ev, fromKey, toKey) {
  const out = [];
  const span = spanOf(ev);
  const exceptions = new Set(ev.exceptions || []);
  const type = ev.recurrence?.type || 'none';
  const until = ev.recurrence?.until || '9999-12-31';
  const from = parseKey(fromKey);
  const to = parseKey(toKey);
  const first = parseKey(ev.date);
  const lookback = addDays(from, -span);

  const push = (startKey) => {
    if (exceptions.has(startKey)) return;
    const start = parseKey(startKey);
    for (let i = 0; i <= span; i++) {
      const k = dateKey(addDays(start, i));
      if (k >= fromKey && k <= toKey) out.push({ event: ev, date: k, start: startKey, dayIndex: i, span });
    }
  };

  if (type === 'none') {
    push(ev.date);
  } else if (type === 'weekly' || type === 'biweekly') {
    const step = type === 'weekly' ? 7 : 14;
    let d = first;
    if (d < lookback) d = addDays(first, Math.floor((lookback - first) / (step * DAY)) * step);
    for (; d <= to; d = addDays(d, step)) {
      const k = dateKey(d);
      if (k > until) break;
      push(k);
    }
  } else if (type === 'monthly') {
    const day = first.getDate();
    let y = first.getFullYear();
    let m = first.getMonth();
    if (lookback > first) { y = lookback.getFullYear(); m = lookback.getMonth(); }
    for (let guard = 0; guard < 600; guard++, m++) {
      if (new Date(y, m, 1) > to) break;
      const d = new Date(y, m, day);
      if (d.getDate() !== day) continue; // חודש בלי היום הזה (למשל 31)
      const k = dateKey(d);
      if (k > until) break;
      if (k >= ev.date) push(k);
    }
  } else if (type === 'hebrewYearly') {
    const h0 = new HDate(first);
    const hDay = ev.recurrence.hebDay ?? h0.getDate();
    const hMonth = ev.recurrence.hebMonth ?? h0.getMonth();
    const wasLeap = HDate.isLeapYear(h0.getFullYear());
    const y0 = Math.max(h0.getFullYear(), new HDate(lookback).getFullYear() - 1);
    const y1 = new HDate(to).getFullYear();
    for (let y = y0; y <= y1; y++) {
      let m = hMonth;
      const leap = HDate.isLeapYear(y);
      if (m === months.ADAR_II && !leap) m = months.ADAR_I;          // אדר ב׳ בשנה רגילה → אדר
      else if (m === months.ADAR_I && !wasLeap && leap) m = months.ADAR_II; // אדר רגיל בשנה מעוברת → אדר ב׳
      const d = Math.min(hDay, HDate.daysInMonth(m, y));
      const k = dateKey(new HDate(d, m, y).greg());
      if (k < ev.date) continue;
      if (k > until) break;
      push(k);
    }
  }
  return out;
}

// שעות של מופע ביום מסוים (אירוע של כמה ימים: ימי האמצע הם יום שלם)
export function occTimes(o) {
  const ev = o.event;
  if (ev.allDay) return { start: '00:00', end: '24:00', allDay: true };
  const start = o.dayIndex === 0 ? ev.startTime : '00:00';
  const end = o.dayIndex === o.span ? ev.endTime : '24:00';
  return { start, end, allDay: start === '00:00' && end === '24:00' };
}

export function occurrencesByDay(fromKey, toKey, filter = () => true) {
  const map = new Map();
  for (const ev of state.events.values()) {
    if (!filter(ev)) continue;
    for (const o of occurrences(ev, fromKey, toKey)) {
      if (!map.has(o.date)) map.set(o.date, []);
      map.get(o.date).push(o);
    }
  }
  map.forEach((list) => list.sort((a, b) => {
    const ta = occTimes(a); const tb = occTimes(b);
    if (ta.allDay !== tb.allDay) return ta.allDay ? -1 : 1;
    return ta.start.localeCompare(tb.start) || a.event.title.localeCompare(b.event.title, 'he');
  }));
  return map;
}

// ===== תיאורים =====
export const eventColor = (ev) =>
  committeeById(ev.committeeId)?.color || memberById(ev.createdBy)?.color || '#64748b';

export function timeLabel(o) {
  const t = occTimes(o);
  if (t.allDay) return 'כל היום';
  return `${t.start === '00:00' ? '' : t.start}–${t.end === '24:00' ? '' : t.end}`;
}


export function recurrenceLabel(ev) {
  const r = ev.recurrence || { type: 'none' };
  if (r.type === 'none') return '';
  let s = RECURRENCE[r.type];
  if (r.type === 'hebrewYearly') {
    const h = new HDate(parseKey(ev.date));
    s = `כל שנה ב־${hebDay(parseKey(ev.date))} ב${hebMonthName(h)}`;
  }
  if (r.until) s += `, עד ${parseKey(r.until).toLocaleDateString('he-IL')}`;
  return s;
}

export const canEdit = (ev) => isAdmin() || ev.createdBy === state.me?.id;

// ===== בדיקת חפיפות =====
const overlaps = (a, b) => {
  const ta = occTimes(a); const tb = occTimes(b);
  return ta.start < tb.end && tb.start < ta.end;
};

/**
 * מחפש אירועים אחרים שחופפים בזמן לאירוע (בשנה הקרובה, אם הוא חוזר).
 * מחזיר עד 6 חפיפות: [{ date, other (מופע) }]
 */
export async function findConflicts(draft, excludeId) {
  const fromKey = draft.date;
  const horizon = (draft.recurrence?.type || 'none') === 'none' ? spanOf(draft) : 365;
  const toKey = dateKey(addDays(parseKey(draft.date), horizon));
  const mine = occurrences(draft, fromKey, toKey);
  if (!mine.length) return [];

  const candidates = new Map(recurringEvents);
  const snap = await getDocs(query(collection(db, 'events'),
    where('date', '>=', dateKey(addDays(parseKey(fromKey), -31))),
    where('date', '<=', toKey)));
  snap.forEach((d) => candidates.set(d.id, toEvent(d)));
  candidates.delete(excludeId);

  const byDay = new Map();
  for (const ev of candidates.values()) {
    for (const o of occurrences(ev, fromKey, toKey)) {
      if (!byDay.has(o.date)) byDay.set(o.date, []);
      byDay.get(o.date).push(o);
    }
  }
  const found = [];
  const seen = new Set();
  for (const m of mine) {
    for (const o of byDay.get(m.date) || []) {
      const key = `${o.event.id}|${m.date}`;
      if (seen.has(key) || !overlaps(m, o)) continue;
      seen.add(key);
      found.push({ date: m.date, other: o });
    }
  }
  found.sort((a, b) => a.date.localeCompare(b.date));
  return found.slice(0, 6);
}

// ===== שמירה =====
export async function saveEvent(id, data) {
  const payload = { ...data, recurring: (data.recurrence?.type || 'none') !== 'none', updatedAt: serverTimestamp() };
  if (id) {
    await updateDoc(doc(db, 'events', id), payload);
    logActivity({ type: 'event_edit', targetType: 'event', targetId: id, title: data.title, date: data.date,
      owner: state.events.get(id)?.createdBy });
    return id;
  }
  const ref = await addDoc(collection(db, 'events'), {
    ...payload, exceptions: [], createdBy: state.me.id, createdAt: serverTimestamp()
  });
  logActivity({ type: 'event_new', targetType: 'event', targetId: ref.id, title: data.title, date: data.date });
  return ref.id;
}

// מוחק את האירוע יחד עם התגובות שלו
export async function deleteEvent(id) {
  const ev = state.events.get(id);
  const comments = await getDocs(collection(db, 'events', id, 'comments'));
  const batch = writeBatch(db);
  comments.forEach((c) => batch.delete(c.ref));
  batch.delete(doc(db, 'events', id));
  await batch.commit();
  logActivity({ type: 'event_delete', targetType: 'event', targetId: null, title: ev?.title, date: ev?.date, owner: ev?.createdBy });
}

// ביטול מופע אחד של אירוע חוזר
export async function cancelOccurrence(id, startKey) {
  await updateDoc(doc(db, 'events', id), { exceptions: arrayUnion(startKey), updatedAt: serverTimestamp() });
  const ev = state.events.get(id);
  logActivity({ type: 'event_cancel_one', targetType: 'event', targetId: id, title: ev?.title, date: startKey, owner: ev?.createdBy });
}
