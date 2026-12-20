// לוח השנה: תצוגות חודש, שבוע ויום, עם תאריך עברי ולועזי, חגים ופרשות
import { icons } from './icons.js';
import { esc } from './ui.js';
import { getPref } from './prefs.js';
import {
  dateKey, parseKey, addDays, startOfWeek, today, sameDay,
  fmtMonthYear, fmtDayLong, fmtDayMonth, WEEKDAYS_SHORT, WEEKDAYS_LONG,
  hebDay, hebShort, hebFull, hebRange, holidaysOn, HDate
} from './hebrew.js';

const VIEWS = [['month', 'חודש'], ['week', 'שבוע'], ['day', 'יום']];

// המיקום בלוח נשמר בין מעברי מסכים (ובכתובת, כדי שכפתור ״חזרה״ יעבוד)
let view = sessionStorage.getItem('cal.view') || 'month';
let cursor = sessionStorage.getItem('cal.date') ? parseKey(sessionStorage.getItem('cal.date')) : today();

function save() {
  sessionStorage.setItem('cal.view', view);
  sessionStorage.setItem('cal.date', dateKey(cursor));
}

// ===== פריטים ביום (בשלב 3 יתווספו כאן אירועים, ובשלב 4 משימות) =====
function dayItems(d) {
  const showHolidays = getPref('showHolidays');
  const showParasha = getPref('showParasha');
  return holidaysOn(d).filter((h) => (h.kind === 'parasha' ? showParasha : showHolidays));
}

const chip = (item) => `<div class="chip chip-${item.kind}" title="${esc(item.title)}">${esc(item.title)}</div>`;

// ===== תצוגת חודש =====
function renderMonth() {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const start = startOfWeek(first);
  const weeks = Math.ceil((first.getDay() + last.getDate()) / 7);
  const t = today();

  let cells = '';
  for (let i = 0; i < weeks * 7; i++) {
    const d = addDays(start, i);
    const inMonth = d.getMonth() === cursor.getMonth();
    const hd = new HDate(d);
    const items = dayItems(d);
    const parasha = items.filter((x) => x.kind === 'parasha');
    const rest = items.filter((x) => x.kind !== 'parasha');
    const shown = rest.slice(0, 3);
    // היום הראשון בחודש העברי, או המשבצת הראשונה: מציגים גם את שם החודש
    const hebLabel = hd.getDate() === 1 || i === 0 ? hebShort(d) : hebDay(d);
    cells += `
      <button class="cal-cell ${inMonth ? '' : 'out'} ${d.getDay() === 6 ? 'shabbat' : ''} ${sameDay(d, t) ? 'today' : ''}"
              data-date="${dateKey(d)}" aria-label="${esc(fmtDayLong(d))}, ${esc(hebFull(d))}">
        <div class="cal-dates">
          <span class="greg">${d.getDate()}</span>
          <span class="heb heb-short">${esc(hebLabel)}</span>
          <span class="heb heb-long">${esc(hebShort(d))}</span>
        </div>
        <div class="cal-items">
          ${shown.map(chip).join('')}
          ${rest.length > shown.length ? `<div class="more">+${rest.length - shown.length}</div>` : ''}
          ${parasha.length ? `<div class="parasha">${esc(parasha[0].title.replace('פרשת ', ''))}</div>` : ''}
        </div>
      </button>`;
  }

  return {
    title: fmtMonthYear(cursor),
    sub: hebRange(first, last),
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
  const t = today();
  let rows = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    const items = dayItems(d);
    rows += `
      <button class="week-row ${sameDay(d, t) ? 'today' : ''} ${i === 6 ? 'shabbat' : ''}" data-date="${dateKey(d)}">
        <div class="week-date">
          <div class="wd">${WEEKDAYS_LONG[i]}</div>
          <div class="num">${d.getDate()}</div>
          <div class="heb">${esc(hebShort(d))}</div>
        </div>
        <div class="week-items">
          ${items.map(chip).join('') || '<div class="muted small">—</div>'}
        </div>
      </button>`;
  }
  const title = start.getMonth() === end.getMonth()
    ? `${start.getDate()}–${fmtDayMonth(end)} ${end.getFullYear()}`
    : `${fmtDayMonth(start)} – ${fmtDayMonth(end)} ${end.getFullYear()}`;
  return { title, sub: hebRange(start, end), html: `<div class="card week-list">${rows}</div>` };
}

// ===== תצוגת יום =====
function renderDay() {
  const d = cursor;
  const items = dayItems(d);
  return {
    title: fmtDayLong(d).replace(/ \d{4}$/, ''),
    sub: hebFull(d),
    html: `
      <div class="card card-pad day-card ${d.getDay() === 6 ? 'shabbat' : ''}">
        <div class="day-head">
          <div class="day-num">${d.getDate()}</div>
          <div>
            <div class="title">${esc(fmtDayLong(d))}</div>
            <div class="muted">${esc(hebFull(d))}</div>
          </div>
        </div>
        ${items.length ? `<div class="day-items">${items.map(chip).join('')}</div>` : ''}
      </div>
      <div class="section-head" style="margin-top:20px"><h2>אירועים</h2></div>
      <div class="card"><div class="empty">אין אירועים ביום הזה.</div></div>`
  };
}

// ===== הרכבה וניווט =====
export function mount(container, { setTitle, actions }) {
  actions.innerHTML = `
    <button class="icon-btn" data-nav="-1" aria-label="הקודם">${icons.chevronRight}</button>
    <button class="btn btn-sm btn-ghost" data-nav="0">היום</button>
    <button class="icon-btn" data-nav="1" aria-label="הבא">${icons.chevron}</button>`;

  const render = () => {
    save();
    const r = view === 'month' ? renderMonth() : view === 'week' ? renderWeek() : renderDay();
    setTitle(r.title, r.sub);
    container.innerHTML = `
      <div class="segmented cal-views">
        ${VIEWS.map(([v, l]) => `<button data-view="${v}" class="${v === view ? 'active' : ''}">${l}</button>`).join('')}
      </div>
      ${r.html}`;
  };

  const move = (dir) => {
    if (dir === 0) cursor = today();
    else if (view === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1);
    else if (view === 'week') cursor = addDays(cursor, 7 * dir);
    else cursor = addDays(cursor, dir);
    render();
  };

  const onActions = (e) => {
    const b = e.target.closest('[data-nav]');
    if (b) move(Number(b.dataset.nav));
  };
  actions.addEventListener('click', onActions);

  container.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v) {
      view = v.dataset.view;
      // מעבר לחודש מתוך יום/שבוע: נשארים בחודש של התאריך הנבחר
      render();
      return;
    }
    const cell = e.target.closest('[data-date]');
    if (cell) {
      cursor = parseKey(cell.dataset.date);
      view = 'day';
      render();
    }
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

  render();
  return () => {
    actions.removeEventListener('click', onActions);
    actions.innerHTML = '';
  };
}
