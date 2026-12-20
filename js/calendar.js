// לוח השנה: תצוגות חודש, שבוע ויום, עם תאריך עברי ולועזי, חגים, פרשות ואירועים
import { icons } from './icons.js';
import { esc } from './ui.js';
import { getPref } from './prefs.js';
import { state, subscribe, committeeById } from './store.js';
import {
  dateKey, parseKey, addDays, startOfWeek, today, sameDay,
  fmtMonthYear, fmtDayLong, fmtDayMonth, WEEKDAYS_SHORT, WEEKDAYS_LONG,
  hebDay, hebShort, hebFull, hebRange, holidaysOn, HDate, hebMonthOf, gregRange, fmtGregShort
} from './hebrew.js';
import {
  ensureEventsRange, occurrencesByDay, occTimes, timeLabel, eventColor, CATEGORIES
} from './events.js';
import { openEventEditor, openEventDetails } from './event-ui.js';
import { tasksByDay, isOverdue } from './task-data.js';
import { openTaskDetails } from './task-ui.js';

const VIEWS = [['month', 'חודש'], ['week', 'שבוע'], ['day', 'יום']];

// המיקום בלוח נשמר בין מעברי מסכים
let view = sessionStorage.getItem('cal.view') || 'month';
let cursor = sessionStorage.getItem('cal.date') ? parseKey(sessionStorage.getItem('cal.date')) : today();
let committeeFilter = sessionStorage.getItem('cal.committee') || '';

function save() {
  sessionStorage.setItem('cal.view', view);
  sessionStorage.setItem('cal.date', dateKey(cursor));
  sessionStorage.setItem('cal.committee', committeeFilter);
}

// ===== פריטים ביום =====
function holidayItems(d) {
  const showHolidays = getPref('showHolidays');
  const showParasha = getPref('showParasha');
  return holidaysOn(d).filter((h) => (h.kind === 'parasha' ? showParasha : showHolidays));
}

const holidayChip = (item) => `<div class="chip chip-${item.kind}" title="${esc(item.title)}">${esc(item.title)}</div>`;

function eventChip(o, { withTime = true } = {}) {
  const t = occTimes(o);
  const ev = o.event;
  const time = withTime && !t.allDay && o.dayIndex === 0 ? `<span class="t">${esc(ev.startTime)}</span> ` : '';
  return `<div class="chip ev" style="--c:${esc(eventColor(ev))}"
    data-event="${esc(ev.id)}" data-date="${o.date}" title="${esc(ev.title)}">${time}${esc(ev.title)}</div>`;
}

// כרטיס אירוע לתצוגת שבוע/יום
function eventCard(o) {
  const ev = o.event;
  const com = committeeById(ev.committeeId);
  return `<div class="ev-card" style="--c:${esc(eventColor(ev))}"
      data-event="${esc(ev.id)}" data-date="${o.date}">
    <div class="ev-time">${esc(timeLabel(o))}</div>
    <div class="grow">
      <div class="title">${esc(ev.title)}</div>
      <div class="sub">${[com?.name, CATEGORIES[ev.category]].filter(Boolean).map(esc).join(' · ')}</div>
    </div>
  </div>`;
}

function loadRange(from, to) {
  ensureEventsRange(from, to);
  return occurrencesByDay(dateKey(from), dateKey(to),
    (ev) => !committeeFilter || ev.committeeId === committeeFilter);
}

// משימות פתוחות לפי תאריך יעד (אפשר להסתיר בהגדרות)
function loadTasks(from, to) {
  if (!getPref('showTasksOnCalendar')) return new Map();
  return tasksByDay(dateKey(from), dateKey(to), (t) => !committeeFilter || t.committeeId === committeeFilter);
}

const taskChip = (t) => `<div class="chip task ${isOverdue(t) ? 'late' : ''}" data-task="${esc(t.id)}" title="משימה: ${esc(t.title)}">☐ ${esc(t.title)}</div>`;
const taskCard = (t) => `<div class="task-card ${isOverdue(t) ? 'late' : ''}" data-task="${esc(t.id)}">
    <span class="task-box"></span><div class="grow"><div class="title">${esc(t.title)}</div><div class="sub">משימה · עד היום הזה</div></div>
  </div>`;

// ===== תצוגת חודש (לפי החודש העברי) =====
function renderMonth() {
  const hm = hebMonthOf(cursor);
  const { first, last } = hm;
  const start = startOfWeek(first);
  const weeks = Math.ceil((first.getDay() + HDate.daysInMonth(hm.m, hm.y)) / 7);
  const end = addDays(start, weeks * 7 - 1);
  const occ = loadRange(start, end);
  const tasks = loadTasks(start, end);
  const t = today();

  let cells = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i);
    const hd = new HDate(d);
    const inMonth = hd.getMonth() === hm.m;
    const hol = holidayItems(d);
    const parasha = hol.filter((x) => x.kind === 'parasha');
    const holidays = hol.filter((x) => x.kind !== 'parasha');
    const events = occ.get(dateKey(d)) || [];
    // אירועים קודם, אחר כך חגים; עד 3 תגיות במשבצת
    const chips = [...events.map((o) => eventChip(o)), ...(tasks.get(dateKey(d)) || []).map(taskChip), ...holidays.map(holidayChip)];
    // היום הלועזי קטן; ב-1 לחודש לועזי (או במשבצת הראשונה) גם שם החודש
    const gregLabel = d.getDate() === 1 || i === 0 ? fmtGregShort(d) : String(d.getDate());
    cells += `
      <div class="cal-cell ${inMonth ? '' : 'out'} ${d.getDay() === 6 ? 'shabbat' : ''} ${sameDay(d, t) ? 'today' : ''}"
           data-day="${dateKey(d)}" role="button" tabindex="0" aria-label="${esc(fmtDayLong(d))}, ${esc(hebFull(d))}">
        <div class="cal-dates">
          <span class="hnum">${esc(hd.getDate() === 1 && !inMonth ? hebShort(d) : hebDay(d))}</span>
          <span class="gsub">${esc(gregLabel)}</span>
        </div>
        <div class="cal-items">
          ${chips.slice(0, 3).join('')}
          ${chips.length > 3 ? `<div class="more">+${chips.length - 3}</div>` : ''}
          ${parasha.length ? `<div class="parasha">${esc(parasha[0].title.replace('פרשת ', ''))}</div>` : ''}
        </div>
      </div>`;
  }

  return {
    title: hm.name,
    sub: gregRange(first, last),
    html: `
      <div class="cal-month">
        <div class="cal-weekdays">${WEEKDAYS_SHORT.map((w, i) => `<div class="${i === 6 ? 'shabbat' : ''}">${w}</div>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
      </div>`
  };
}

// ===== תצוגת שבוע =====
function renderWeek() {
  const start = startOfWeek(cursor);
  const end = addDays(start, 6);
  const occ = loadRange(start, end);
  const tasks = loadTasks(start, end);
  const t = today();
  let rows = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    const events = occ.get(dateKey(d)) || [];
    const hol = holidayItems(d);
    rows += `
      <div class="week-row ${sameDay(d, t) ? 'today' : ''} ${i === 6 ? 'shabbat' : ''}" data-day="${dateKey(d)}" role="button" tabindex="0">
        <div class="week-date">
          <div class="wd">${WEEKDAYS_LONG[i]}</div>
          <div class="num">${esc(hebDay(d))}</div>
          <div class="heb">${esc(fmtGregShort(d))}</div>
        </div>
        <div class="week-items">
          ${hol.map(holidayChip).join('')}
          ${events.map(eventCard).join('')}
          ${(tasks.get(dateKey(d)) || []).map(taskCard).join('')}
          ${!hol.length && !events.length && !tasks.get(dateKey(d)) ? '<div class="muted small">—</div>' : ''}
        </div>
      </div>`;
  }
  const greg = start.getMonth() === end.getMonth()
    ? `${start.getDate()}–${fmtDayMonth(end)} ${end.getFullYear()}`
    : `${fmtDayMonth(start)} – ${fmtDayMonth(end)} ${end.getFullYear()}`;
  return { title: `${hebShort(start)} – ${hebShort(end)}`, sub: greg, html: `<div class="card week-list">${rows}</div>` };
}

// ===== תצוגת יום =====
function renderDay() {
  const d = cursor;
  const occ = loadRange(d, d);
  const events = occ.get(dateKey(d)) || [];
  const dayTasks = loadTasks(d, d).get(dateKey(d)) || [];
  const hol = holidayItems(d);
  return {
    title: `יום ${WEEKDAYS_LONG[d.getDay()]}, ${hebShort(d)}`,
    sub: fmtDayLong(d),
    html: `
      <div class="card card-pad day-card">
        <div class="day-head">
          <div class="day-num">${esc(hebDay(d))}</div>
          <div>
            <div class="title">${esc(hebFull(d))}</div>
            <div class="muted">${esc(fmtDayLong(d))}</div>
          </div>
        </div>
        ${hol.length ? `<div class="day-items">${hol.map(holidayChip).join('')}</div>` : ''}
      </div>
      <div class="section-head" style="margin-top:20px">
        <h2>אירועים (${events.length})</h2>
        <button class="btn btn-sm btn-outline" data-add="${dateKey(d)}">${icons.plus}<span>הוספה</span></button>
      </div>
      <div class="card day-events">
        ${events.map(eventCard).join('') || '<div class="empty">אין אירועים ביום הזה.</div>'}
      </div>
      ${dayTasks.length ? `
      <div class="section-head" style="margin-top:20px"><h2>משימות שצריך לסיים עד היום (${dayTasks.length})</h2></div>
      <div class="card day-events">${dayTasks.map(taskCard).join('')}</div>` : ''}`
  };
}

// ===== הרכבה וניווט =====
export function mount(container, { setTitle, actions }) {
  actions.innerHTML = `
    <button class="icon-btn" data-nav="-1" aria-label="הקודם">${icons.chevronRight}</button>
    <button class="btn btn-sm btn-ghost" data-nav="0">היום</button>
    <button class="icon-btn" data-nav="1" aria-label="הבא">${icons.chevron}</button>`;

  const fab = document.createElement('button');
  fab.className = 'fab';
  fab.setAttribute('aria-label', 'אירוע חדש');
  fab.innerHTML = icons.plus;
  fab.addEventListener('click', () => {
    // בתצוגת החודש הנוכחי: ברירת המחדל היא היום; אחרת התאריך שמוצג
    const t = today();
    const thisMonth = hebMonthOf(cursor).name === hebMonthOf(t).name;
    openEventEditor({ date: view === 'month' && thisMonth ? t : cursor });
  });
  document.body.append(fab);

  const render = () => {
    save();
    if (committeeFilter && !committeeById(committeeFilter)) committeeFilter = '';
    const r = view === 'month' ? renderMonth() : view === 'week' ? renderWeek() : renderDay();
    setTitle(r.title, r.sub);
    container.innerHTML = `
      <div class="cal-toolbar">
        <div class="segmented cal-views">
          ${VIEWS.map(([v, l]) => `<button data-view="${v}" class="${v === view ? 'active' : ''}">${l}</button>`).join('')}
        </div>
        ${state.committees.length ? `
        <select class="cal-filter" aria-label="סינון לפי ועדה">
          <option value="">כל הוועדות</option>
          ${state.committees.map((c) => `<option value="${esc(c.id)}" ${c.id === committeeFilter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>` : ''}
      </div>
      ${r.html}`;
  };

  const move = (dir) => {
    if (dir === 0) cursor = today();
    // חודש עברי קודם/הבא: מהיום הראשון של החודש, יום אחורה או 30 יום קדימה
    else if (view === 'month') cursor = hebMonthOf(addDays(hebMonthOf(cursor).first, dir > 0 ? 30 : -1)).first;
    else if (view === 'week') cursor = addDays(cursor, 7 * dir);
    else cursor = addDays(cursor, dir);
    render();
  };

  const onActions = (e) => {
    const b = e.target.closest('[data-nav]');
    if (b) move(Number(b.dataset.nav));
  };
  actions.addEventListener('click', onActions);

  container.addEventListener('change', (e) => {
    if (e.target.matches('.cal-filter')) { committeeFilter = e.target.value; render(); }
  });

  container.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v) { view = v.dataset.view; render(); return; }
    const add = e.target.closest('[data-add]');
    if (add) { openEventEditor({ date: parseKey(add.dataset.add) }); return; }
    // לחיצה על אירוע פותחת את הפרטים (בחודש בנייד התגיות קטנות, אז לחיצה שם פותחת את היום)
    const evEl = e.target.closest('[data-event]');
    const taskEl = e.target.closest('[data-task]');
    const narrowMonth = view === 'month' && window.innerWidth < 700;
    if (taskEl && !narrowMonth) { openTaskDetails(taskEl.dataset.task); return; }
    if (evEl && !narrowMonth) {
      const ev = state.events.get(evEl.dataset.event);
      if (ev) openEventDetails(ev, evEl.dataset.date);
      return;
    }
    const cell = e.target.closest('[data-day]');
    if (cell) { cursor = parseKey(cell.dataset.day); view = 'day'; render(); }
  });
  container.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('[data-day]')) e.target.click();
  });

  // החלקה בנייד: ימינה = הבא, שמאלה = הקודם (כיוון הקריאה בעברית)
  let touch = null;
  const onStart = (e) => { touch = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onEnd = (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 50) move(dx > 0 ? 1 : -1);
  };
  container.addEventListener('touchstart', onStart, { passive: true });
  container.addEventListener('touchend', onEnd, { passive: true });

  // כל שינוי בנתונים (אירוע חדש של מישהו אחר, ועדה ששונתה) מצייר מחדש
  const unsub = subscribe(render);
  render();
  return () => {
    unsub();
    fab.remove();
    actions.removeEventListener('click', onActions);
    actions.innerHTML = '';
  };
}
