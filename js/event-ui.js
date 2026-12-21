// חלונות של אירוע: טופס יצירה/עריכה ומסך פרטים עם תגובות
import { icons } from './icons.js';
import { esc, el, toast, openModal, confirmDialog } from './ui.js';
import { state, subscribe, committeeById, memberById } from './store.js';
import {
  HDate, dateKey, parseKey, addDays, fmtDayLong, hebFull
} from './hebrew.js';
import {
  CATEGORIES, RECURRENCE, findConflicts, saveEvent, deleteEvent, cancelOccurrence,
  occurrences, timeLabel, recurrenceLabel, eventColor, canEdit, spanOf
} from './events.js';
import { commentsBlock } from './comments.js';
import { openAddToCalendar } from './ics.js';
import { tasksForEvent } from './task-data.js';
import { openTaskEditor, openTaskDetails, switchModal } from './task-ui.js';
import { taskRow, toggleDone } from './tasks.js';
import { topicsForMeeting, isTeamMeeting } from './topic-data.js';
import { topicRow, openTopicEditor, toggleDiscussed } from './topic-ui.js';

const opt = (value, label, selected) =>
  `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;

// ===== טופס אירוע =====
export function openEventEditor({ event = null, date = null } = {}) {
  const ev = event || {};
  const isNew = !event;
  const startDate = ev.date || dateKey(date || new Date());
  const rec = ev.recurrence || { type: 'none' };
  const me = state.me;

  const body = el(`<form class="form event-form" novalidate>
    <label class="field"><span>כותרת</span>
      <input name="title" maxlength="80" value="${esc(ev.title || '')}" placeholder="למשל: ערב שירה בציבור"></label>

    <div class="row-2">
      <label class="field"><span>ועדה</span>
        <select name="committeeId">
          ${opt('', 'ללא ועדה', !(ev.committeeId ?? me.committeeId))}
          ${state.committees.map((c) => opt(c.id, c.name, c.id === (isNew ? me.committeeId : ev.committeeId))).join('')}
        </select></label>
      <label class="field"><span>סוג</span>
        <select name="category">
          ${Object.entries(CATEGORIES).map(([k, l]) => opt(k, l, k === (ev.category || 'community'))).join('')}
        </select></label>
    </div>

    <label class="field"><span>תאריך</span>
      <input type="date" name="date" value="${esc(startDate)}"></label>

    <div class="row-2">
      <label class="field"><span>שעת התחלה</span><input type="time" name="startTime" value="${esc(ev.startTime || '19:00')}"></label>
      <label class="field"><span>שעת סיום</span><input type="time" name="endTime" value="${esc(ev.endTime || '20:00')}"></label>
    </div>

    <label class="field"><span>תיאור</span>
      <textarea name="description" maxlength="2000" placeholder="פרטים, מה להביא, איש קשר...">${esc(ev.description || '')}</textarea></label>

    <div class="row-2">
      <label class="field"><span>חוזר</span>
        <select name="recurrence">
          ${Object.entries(RECURRENCE).map(([k, l]) => opt(k, l, k === rec.type)).join('')}
        </select></label>
      <label class="field" data-show="until" ${rec.type === 'none' ? 'hidden' : ''}><span>עד תאריך (לא חובה)</span>
        <input type="date" name="until" value="${esc(rec.until || '')}"></label>
    </div>
  </form>`);

  const f = body.elements;
  const $ = (sel) => body.querySelector(sel);
  // שדות שמופיעים לפי בחירות אחרות
  const toggle = (name, show) => { $(`[data-show="${name}"]`).hidden = !show; };
  f.namedItem('recurrence').addEventListener('change', (e) => toggle('until', e.target.value !== 'none'));

  const collect = () => {
    const v = (n) => f.namedItem(n).value.trim();
    const data = {
      title: v('title'),
      committeeId: v('committeeId') || null,
      category: v('category'),
      date: v('date'),
      endDate: null,
      allDay: false,
      startTime: v('startTime') || '19:00',
      endTime: v('endTime') || '20:00',
      description: v('description'),
      recurrence: { type: v('recurrence'), until: v('recurrence') !== 'none' && v('until') ? v('until') : null }
    };
    if (data.endTime <= data.startTime) throw new Error('שעת הסיום צריכה להיות אחרי שעת ההתחלה');
    if (data.recurrence.type === 'hebrewYearly') {
      const hd = new HDate(parseKey(data.date));
      data.recurrence.hebDay = hd.getDate();
      data.recurrence.hebMonth = hd.getMonth();
    }
    if (!data.title) throw new Error('צריך למלא כותרת');
    if (!data.date) throw new Error('צריך לבחור תאריך');
    return data;
  };

  openModal({
    title: isNew ? 'אירוע חדש' : 'עריכת אירוע',
    body,
    actions: [
      { label: 'ביטול', kind: 'ghost' },
      {
        label: 'שמירה', kind: 'primary', onClick: async () => {
          let data;
          try { data = collect(); } catch (e) { toast(e.message, 'error'); return false; }
          const conflicts = await findConflicts({ ...data, exceptions: ev.exceptions || [] }, ev.id);
          if (conflicts.length && !(await confirmConflicts(conflicts))) return false;
          const id = await saveEvent(ev.id, data);
          if (isNew) {
            toast('האירוע נוסף', 'success', 8000, {
              label: 'הוסף ליומן שלי',
              onClick: () => openAddToCalendar({ ...data, id, exceptions: [] }, data.date, openModal)
            });
          } else toast('נשמר', 'success');
        }
      }
    ]
  });
}

function confirmConflicts(conflicts) {
  const rows = conflicts.map((c) => {
    const o = c.other;
    const com = committeeById(o.event.committeeId);
    return `<div class="conflict">
      <span class="dot" style="background:${esc(eventColor(o.event))}"></span>
      <div class="grow">
        <div class="title">${esc(o.event.title)}${com ? ` <span class="muted">· ${esc(com.name)}</span>` : ''}</div>
        <div class="sub">${esc(fmtDayLong(parseKey(c.date)))} · <bdi dir="ltr">${esc(timeLabel(o))}</bdi></div>
      </div>
    </div>`;
  }).join('');
  return openModal({
    title: 'יש אירוע באותו זמן',
    body: `<p style="margin-top:0">באותו זמן כבר קבוע:</p><div class="conflicts">${rows}</div>
      <p class="muted small">אפשר לשמור בכל זאת, למשל אם החפיפה מתוכננת.</p>`,
    actions: [
      { label: 'חזרה לעריכה', kind: 'ghost', value: false },
      { label: 'לשמור בכל זאת', kind: 'primary', onClick: () => true }
    ]
  }).then((v) => v === true);
}

// ===== פרטי אירוע =====
export function openEventDetails(event, occDate) {
  const ev = event;
  const date = occDate || ev.date;
  const occ = occurrences(ev, date, date)[0] || { event: ev, date, start: ev.date, dayIndex: 0, span: spanOf(ev) };
  const startKey = occ.start;
  const com = committeeById(ev.committeeId);
  const creator = memberById(ev.createdBy);
  const recurring = (ev.recurrence?.type || 'none') !== 'none';
  const span = spanOf(ev);
  const endKey = span ? dateKey(addDays(parseKey(startKey), span)) : null;

  const body = el(`<div class="event-details">
    <div class="ev-head" style="--c:${esc(eventColor(ev))}">
      <div class="ev-tags">
        ${com ? `<span class="badge" style="background:color-mix(in srgb, ${esc(com.color)} 18%, transparent);color:var(--text)">${esc(com.name)}</span>` : ''}
        <span class="badge">${esc(CATEGORIES[ev.category] || '')}</span>
      </div>
      <h3>${esc(ev.title)}</h3>
    </div>
    <div class="ev-rows">
      <div class="ev-row">${icons.calendar}<div>
        <div>${esc(hebFull(parseKey(startKey)))}${endKey ? ` – ${esc(hebFull(parseKey(endKey)))}` : ''}</div>
        <div class="muted small">${esc(fmtDayLong(parseKey(startKey)))}${endKey ? ` – ${esc(fmtDayLong(parseKey(endKey)))}` : ''}</div>
      </div></div>
      <div class="ev-row">${icons.clock}<div>${ev.allDay ? 'כל היום' : `<bdi dir="ltr">${esc(ev.startTime)}–${esc(ev.endTime)}</bdi>`}</div></div>
      ${recurring ? `<div class="ev-row">${icons.repeat}<div>${esc(recurrenceLabel(ev))}</div></div>` : ''}
      ${ev.description ? `<div class="ev-desc">${esc(ev.description)}</div>` : ''}
      <button type="button" class="btn btn-outline add-cal" data-add-cal>${icons.calendar}<span>הוסף ליומן שלי</span></button>
      <div class="muted small">נוצר על ידי ${esc(creator?.displayName || 'חבר לשעבר')}</div>
    </div>
  </div>`);

  body.querySelector('[data-add-cal]').addEventListener('click', () => openAddToCalendar(ev, startKey, openModal));

  // משימות שקשורות לאירוע (למשל: להזמין כיבוד, לשלוח הודעה לישוב)
  const tasksEl = el(`<div class="ev-tasks">
      <div class="section-head"><h2>משימות לאירוע</h2>
        <button type="button" class="btn btn-sm btn-outline" data-new-task>${icons.plus}<span>משימה</span></button></div>
      <div class="ev-task-list"></div>
    </div>`);
  const renderTasks = () => {
    const list = tasksForEvent(ev.id);
    tasksEl.querySelector('.ev-task-list').innerHTML = list.length
      ? `<div class="card task-list">${list.map(taskRow).join('')}</div>`
      : '<div class="muted small">אין משימות. אפשר להוסיף משימות הכנה ולשייך אחראים.</div>';
  };
  renderTasks();

  // נושאים לדיון במפגש הזה (באירוע חוזר: רק של המופע הזה)
  const topicsEl = el(`<div class="ev-tasks ev-topics">
      <div class="section-head"><h2>נושאים לדיון</h2>
        <button type="button" class="btn btn-sm btn-outline" data-new-topic>${icons.plus}<span>נושא</span></button></div>
      <div class="ev-topic-list"></div>
    </div>`);
  const renderTopics = () => {
    const list = topicsForMeeting(ev.id, startKey);
    topicsEl.querySelector('.ev-topic-list').innerHTML = list.length
      ? `<div class="card task-list">${list.map((t) => topicRow(t)).join('')}</div>`
      : '<div class="muted small">אין נושאים. כל אחד יכול להוסיף נושא שרוצה לדבר עליו.</div>';
  };
  renderTopics();
  topicsEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-new-topic]')) {
      switchModal(() => openTopicEditor({ meeting: { eventId: ev.id, date: startKey, title: ev.title } }));
      return;
    }
    const tg = e.target.closest('[data-discussed]');
    if (tg) { toggleDiscussed(tg.dataset.discussed); return; }
    const row = e.target.closest('[data-topic]');
    const topic = row && state.topics.find((t) => t.id === row.dataset.topic);
    if (topic) switchModal(() => openTopicEditor({ topic }));
  });

  const unsubTasks = subscribe(() => { renderTasks(); renderTopics(); });
  tasksEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-new-task]')) {
      switchModal(() => openTaskEditor({ eventId: ev.id, date: parseKey(startKey), committeeId: ev.committeeId || null }));
      return;
    }
    const tg = e.target.closest('[data-toggle]');
    if (tg) { toggleDone(tg.dataset.toggle); return; }
    const row = e.target.closest('[data-task]');
    if (row) switchModal(() => openTaskDetails(row.dataset.task));
  });
  // במפגש הנושאים באים קודם
  if (isTeamMeeting(ev)) body.append(topicsEl, tasksEl); else body.append(tasksEl, topicsEl);

  const comments = commentsBlock(['events', ev.id], { activity: () => ({ title: ev.title, owner: ev.createdBy }) });
  body.append(comments.el);

  const actions = [
    { label: 'שיתוף', kind: 'ghost', onClick: () => { shareEvent(ev, startKey); return false; } }
  ];
  if (canEdit(ev)) {
    actions.push(
      { label: 'מחיקה', kind: 'danger', onClick: () => deleteFlow(ev, startKey, recurring) },
      'spacer',
      { label: 'עריכה', kind: 'primary', onClick: () => { setTimeout(() => openEventEditor({ event: ev }), 160); } }
    );
  }

  openModal({ title: 'פרטי אירוע', body, actions }).then(() => { comments.stop(); unsubTasks(); });
}

async function deleteFlow(ev, startKey, recurring) {
  if (!recurring) {
    if (!(await confirmDialog(`למחוק את ״${ev.title}״?`, { okLabel: 'מחיקה', danger: true }))) return false;
    await deleteEvent(ev.id);
    toast('האירוע נמחק', 'success');
    return true;
  }
  const choice = await openModal({
    title: 'מחיקת אירוע חוזר',
    body: `<p style="margin:0">״${esc(ev.title)}״ הוא אירוע חוזר. מה למחוק?</p>`,
    actions: [
      { label: 'ביטול', kind: 'ghost', value: null },
      'spacer',
      { label: 'רק את המופע הזה', kind: 'outline', onClick: () => 'one' },
      { label: 'את כל הסדרה', kind: 'danger', onClick: () => 'all' }
    ]
  });
  if (choice === 'one') {
    await cancelOccurrence(ev.id, startKey);
    toast('המופע בוטל', 'success');
    return true;
  }
  if (choice === 'all') {
    await deleteEvent(ev.id);
    toast('הסדרה נמחקה', 'success');
    return true;
  }
  return false;
}

async function shareEvent(ev, startKey) {
  const d = parseKey(startKey);
  const com = committeeById(ev.committeeId);
  const lines = [
    `📅 ${ev.title}`,
    `${fmtDayLong(d)} · ${hebFull(d)}`,
    ev.allDay ? 'כל היום' : `🕖 ${ev.startTime}–${ev.endTime}`,
    com && `(${com.name})`,
    ev.description
  ].filter(Boolean);
  const text = lines.join('\n');
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
