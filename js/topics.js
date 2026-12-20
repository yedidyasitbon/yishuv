// מסך ״נושאים״: נושאים לדיון, מסודרים לפי המפגש שהם שויכו אליו
import { icons } from './icons.js';
import { esc } from './ui.js';
import { state, subscribe } from './store.js';
import { dateKey, addDays, today } from './hebrew.js';
import { ensureEventsRange } from './events.js';
import { isDiscussed, upcomingMeetings, meetingKey } from './topic-data.js';
import { topicRow, openTopicEditor, meetingLabel, toggleDiscussed } from './topic-ui.js';

let view = sessionStorage.getItem('topics.view') || 'open';

const list = (items, empty, opts) =>
  `<div class="card task-list">${items.map((t) => topicRow(t, opts)).join('') || `<div class="empty">${empty}</div>`}</div>`;

function render(container) {
  sessionStorage.setItem('topics.view', view);
  let content;
  if (!state.topicsLoaded) {
    content = '<div class="empty">טוען…</div>';
  } else if (view === 'open') {
    const open = state.topics.filter((t) => !isDiscussed(t)).sort((a, b) => a.at - b.at);
    const t0 = dateKey(today());
    // מפגש לכל מי שיש לו נושאים פתוחים, ותמיד גם המפגש הקרוב
    const meetings = new Map();
    const next = upcomingMeetings()[0];
    if (next) meetings.set(meetingKey(next.event.id, next.date),
      { eventId: next.event.id, date: next.date, title: next.event.title, time: next.event.startTime, items: [] });
    for (const t of open) {
      if (!t.eventId) continue;
      const k = meetingKey(t.eventId, t.eventDate);
      if (!meetings.has(k)) {
        const ev = state.events.get(t.eventId);
        meetings.set(k, { eventId: t.eventId, date: t.eventDate, title: ev?.title || t.eventTitle,
          time: ev?.startTime, items: [] });
      }
      meetings.get(k).items.push(t);
    }
    const sections = [...meetings.values()].sort((a, b) => (a.date || '').localeCompare(b.date || '')).map((m) => {
      const past = m.date < t0;
      const isNext = next && m.eventId === next.event.id && m.date === next.date;
      return `
      <section class="section">
        <div class="section-head meeting-head">
          <h2>${isNext ? '<span class="badge primary">המפגש הקרוב</span> ' : ''}${esc(meetingLabel(m.title, m.date, m.time))}
            ${past ? '<span class="badge danger">עבר, נשארו נושאים פתוחים</span>' : ''}</h2>
          <button class="icon-btn sm" data-add-meeting="${esc(meetingKey(m.eventId, m.date))}"
            data-title="${esc(m.title || '')}" aria-label="נושא חדש למפגש הזה">${icons.plus}</button>
        </div>
        ${list(m.items, 'עוד אין נושאים למפגש הזה. לוחצים ״+״ כדי להוסיף.')}
      </section>`;
    });
    const loose = open.filter((t) => !t.eventId);
    sections.push(`
      <section class="section">
        <div class="section-head"><h2>עוד לא שויכו למפגש (${loose.length})</h2></div>
        ${list(loose, 'אין.')}
      </section>`);
    if (!next) {
      sections.unshift(`<div class="card card-pad muted small">אין מפגש של הצוות בלוח בחודשיים הקרובים.
        מפגש הוא אירוע מסוג ״ישיבה״, או אירוע ששמו כולל ״צוות מוביל״.</div>`);
    }
    content = sections.join('');
  } else {
    const done = state.topics.filter(isDiscussed)
      .sort((a, b) => (b.discussedAt?.toMillis?.() || 0) - (a.discussedAt?.toMillis?.() || 0));
    content = list(done, 'עוד לא סומנו נושאים שדיברו עליהם.', { showMeeting: true });
  }

  container.innerHTML = `
    <div class="cal-toolbar">
      <div class="segmented cal-views">
        <button data-view="open" class="${view === 'open' ? 'active' : ''}">לדיון</button>
        <button data-view="done" class="${view === 'done' ? 'active' : ''}">דיברנו עליהם</button>
      </div>
    </div>
    ${content}`;
}

export function mount(container, { setTitle }) {
  setTitle('נושאים לדיון');
  // צריך את האירועים של החודשיים הקרובים כדי למצוא את המפגשים
  ensureEventsRange(today(), addDays(today(), 60));

  const fab = document.createElement('button');
  fab.className = 'fab';
  fab.setAttribute('aria-label', 'נושא חדש');
  fab.innerHTML = icons.plus;
  fab.addEventListener('click', () => openTopicEditor());
  document.body.append(fab);

  container.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v) { view = v.dataset.view; render(container); return; }
    const add = e.target.closest('[data-add-meeting]');
    if (add) {
      const [eventId, date] = add.dataset.addMeeting.split('|');
      openTopicEditor({ meeting: { eventId, date, title: add.dataset.title } });
      return;
    }
    const tg = e.target.closest('[data-discussed]');
    if (tg) { toggleDiscussed(tg.dataset.discussed); return; }
    const row = e.target.closest('[data-topic]');
    const topic = row && state.topics.find((t) => t.id === row.dataset.topic);
    if (topic) openTopicEditor({ topic });
  });

  const unsub = subscribe(() => render(container));
  render(container);
  return () => { unsub(); fab.remove(); };
}
