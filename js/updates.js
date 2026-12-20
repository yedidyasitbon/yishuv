// מסך ״עדכונים״: מה קרה לאחרונה בצוות
import { icons } from './icons.js';
import { esc, avatar, toast } from './ui.js';
import { state, subscribe, memberById } from './store.js';
import { db, doc, getDoc } from './firebase.js';
import { parseKey, fmtDayMonth, today } from './hebrew.js';
import { ACTIVITY_LABELS, seenAt, markSeen, isForMe } from './activity.js';
import { openEventDetails } from './event-ui.js';
import { openTaskDetails } from './task-ui.js';

let filter = sessionStorage.getItem('updates.filter') || 'all';

const KIND = {
  event_new: 'ev', event_edit: 'ev', event_delete: 'del', event_cancel_one: 'del',
  task_new: 'task', task_assigned: 'task', task_done: 'done', task_delete: 'del', comment: 'comment', topic_new: 'topic'
};
const ICON = { topic: icons.topics, ev: icons.calendar, task: icons.tasks, done: icons.tasks, del: icons.close, comment: icons.bell };

function dayTitle(d) {
  const diff = Math.round((today() - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  if (diff === 0) return 'היום';
  if (diff === 1) return 'אתמול';
  return d.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
}
const timeOf = (d) => d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });

function item(a, prevSeen) {
  const m = memberById(a.actor) || { displayName: 'חבר לשעבר', color: '#98a2b3' };
  const kind = KIND[a.type] || 'ev';
  const fresh = a.actor !== state.me?.id && a.at.getTime() > prevSeen;
  const clickable = a.targetId && a.type !== 'event_delete' && a.type !== 'task_delete';
  const forMe = isForMe(a);
  const label = a.type === 'comment'
    ? (a.targetType === 'task' ? 'תגובה במשימה' : 'תגובה באירוע')
    : ACTIVITY_LABELS[a.type] || 'עדכון';
  return `
    <div class="upd ${fresh ? 'fresh' : ''} ${clickable ? 'clickable' : ''}"
      ${clickable ? `data-type="${esc(a.targetType)}" data-id="${esc(a.targetId)}" role="button" tabindex="0"` : ''}>
      <div class="upd-av">${avatar(m)}<span class="upd-kind k-${kind}">${ICON[kind]}</span></div>
      <div class="grow">
        <div class="upd-head"><b>${esc(m.displayName)}</b> <span class="muted">· ${esc(label)}</span>
          ${forMe ? '<span class="badge primary">בשבילך</span>' : ''}</div>
        <div class="upd-title ${kind === 'del' ? 'struck' : ''}">${esc(a.title || '')}${
          a.date ? ` <span class="muted small">(${esc(fmtDayMonth(parseKey(a.date)))})</span>` : ''}</div>
        ${a.text ? `<div class="upd-text">״${esc(a.text)}״</div>` : ''}
      </div>
      <div class="upd-time muted small">${esc(timeOf(a.at))}</div>
    </div>`;
}

async function openTarget(type, id) {
  if (type === 'topic') { location.hash = '#/topics'; return; }
  if (type === 'task') {
    if (state.tasks.some((t) => t.id === id)) openTaskDetails(id);
    else toast('המשימה כבר לא קיימת', 'info');
    return;
  }
  let ev = state.events.get(id);
  if (!ev) {
    // אירוע שלא נטען (רחוק מהתאריכים שמוצגים בלוח)
    try {
      const snap = await getDoc(doc(db, 'events', id));
      if (snap.exists()) ev = { id: snap.id, ...snap.data() };
    } catch (e) { console.error(e); }
  }
  if (ev) openEventDetails(ev);
  else toast('האירוע כבר לא קיים', 'info');
}

export function mount(container, { setTitle }) {
  setTitle('עדכונים');
  // מה שהיה חדש כשנכנסתי נשאר מודגש עד שיוצאים מהמסך
  const prevSeen = seenAt();

  const render = () => {
    let list = state.activity;
    if (filter === 'mine') list = list.filter(isForMe);
    let html = '';
    let lastDay = '';
    for (const a of list) {
      const day = dayTitle(a.at);
      if (day !== lastDay) {
        if (lastDay) html += '</div>';
        html += `<div class="section-head"><h2>${esc(day)}</h2></div><div class="card upd-list">`;
        lastDay = day;
      }
      html += item(a, prevSeen);
    }
    if (lastDay) html += '</div>';

    container.innerHTML = `
      <div class="cal-toolbar">
        <div class="segmented cal-views">
          <button data-filter="all" class="${filter === 'all' ? 'active' : ''}">הכל</button>
          <button data-filter="mine" class="${filter === 'mine' ? 'active' : ''}">בשבילי</button>
        </div>
      </div>
      ${html || `<div class="card"><div class="empty">${filter === 'mine'
        ? 'אין עדכונים שקשורים אליך. כאן יופיעו משימות שקיבלת ותגובות על דברים שיצרת.'
        : 'עוד אין עדכונים. כאן יופיע כל מה שקורה בצוות: אירועים, משימות ותגובות.'}</div></div>`}
      ${list.length ? '<p class="muted small center">מוצגים 60 העדכונים האחרונים.</p>' : ''}`;
    // כל מה שמוצג כרגע נחשב ״נקרא״
    if (state.activity.some((a) => a.actor !== state.me?.id && a.at.getTime() > seenAt())) markSeen();
  };

  container.addEventListener('click', (e) => {
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; sessionStorage.setItem('updates.filter', filter); render(); return; }
    const it = e.target.closest('.upd.clickable');
    if (it) openTarget(it.dataset.type, it.dataset.id);
  });
  container.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.upd.clickable')) e.target.click();
  });

  const unsub = subscribe(render);
  render();
  return () => { unsub(); markSeen(); };
}
