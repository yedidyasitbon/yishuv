// גיבוי ידני (לאדמין): מוריד קובץ JSON עם כל הנתונים
import { db, collection, getDocs, Timestamp } from './firebase.js';
import { dateKey, today } from './hebrew.js';

// תאריכים של Firebase הופכים לטקסט קריא
const clean = (v) => {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)]));
  return v;
};

async function readAll(path, withComments = false) {
  const snap = await getDocs(collection(db, ...path));
  return Promise.all(snap.docs.map(async (d) => {
    const item = { id: d.id, ...clean(d.data()) };
    if (withComments) {
      const c = await getDocs(collection(db, ...path, d.id, 'comments'));
      item.comments = c.docs.map((x) => ({ id: x.id, ...clean(x.data()) }));
    }
    return item;
  }));
}

export async function downloadBackup() {
  const [members, committees, events, tasks, activity, accessRequests, topics] = await Promise.all([
    readAll(['members']), readAll(['committees']), readAll(['events'], true),
    readAll(['tasks'], true), readAll(['activity']), readAll(['accessRequests']), readAll(['topics'])
  ]);
  const data = {
    exportedAt: new Date().toISOString(),
    members, committees, events, tasks, topics, activity, accessRequests
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `backup-${dateKey(today())}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return { events: events.length, tasks: tasks.length, members: members.length };
}
