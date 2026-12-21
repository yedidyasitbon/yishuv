// "הוסף ליומן שלי": יוצר קובץ יומן (‎.ics) שנפתח ביומן ברירת המחדל של המכשיר
// (באייפון – יומן של אפל, באנדרואיד – בדרך כלל יומן גוגל).
import { occurrences } from './events.js';
import { committeeById } from './store.js';
import { dateKey, parseKey, addDays } from './hebrew.js';

const TZ = 'Asia/Jerusalem';
// שעון ישראל: קיץ מיום שישי שלפני יום ראשון האחרון של מרץ, חורף מיום ראשון האחרון של אוקטובר
const VTIMEZONE = [
  'BEGIN:VTIMEZONE', `TZID:${TZ}`,
  'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0300', 'TZNAME:IDT', 'DTSTART:19700327T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=23,24,25,26,27,28,29;BYDAY=FR', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0200', 'TZNAME:IST', 'DTSTART:19701025T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD',
  'END:VTIMEZONE'
];

const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const ymd = (key) => key.replace(/-/g, '');
const hm = (t) => (t || '00:00').replace(':', '') + '00';
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

// שורות ארוכות מקופלות לפי התקן (עד 75 בתים בשורה)
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; len = 0; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

function vevent(ev, startKey, { uid, rrule, exdates } = {}) {
  const com = committeeById(ev.committeeId);
  const desc = [ev.description, com && `ועדה: ${com.name}`].filter(Boolean).join('\n\n');
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid || `${ev.id}-${startKey}`}@tzevet-movil`,
    `DTSTAMP:${stamp()}`
  ];
  if (ev.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${ymd(startKey)}`, `DTEND;VALUE=DATE:${ymd(dateKey(addDays(parseKey(startKey), 1)))}`);
  } else {
    lines.push(`DTSTART;TZID=${TZ}:${ymd(startKey)}T${hm(ev.startTime)}`, `DTEND;TZID=${TZ}:${ymd(startKey)}T${hm(ev.endTime)}`);
  }
  if (rrule) lines.push(`RRULE:${rrule}`);
  for (const k of exdates || []) {
    lines.push(ev.allDay ? `EXDATE;VALUE=DATE:${ymd(k)}` : `EXDATE;TZID=${TZ}:${ymd(k)}T${hm(ev.startTime)}`);
  }
  lines.push(`SUMMARY:${esc(ev.title)}`);
  if (desc) lines.push(`DESCRIPTION:${esc(desc)}`);
  lines.push('END:VEVENT');
  return lines;
}

/**
 * קובץ יומן לאירוע. אירוע חוזר נכנס כסדרה (כל שבוע / כל חודש),
 * ואירוע שנתי לפי התאריך העברי – כעשרה מופעים נפרדים, כי ביומנים אין חזרה לפי לוח עברי.
 * startKey: המופע שממנו מתחילים (בסדרה – המופע הראשון של האירוע).
 */
export function buildIcs(ev, startKey) {
  const type = ev.recurrence?.type || 'none';
  const until = ev.recurrence?.until;
  let events;
  if (type === 'weekly' || type === 'monthly') {
    let rrule = `FREQ=${type === 'weekly' ? 'WEEKLY' : 'MONTHLY'}`;
    if (until) rrule += `;UNTIL=${ymd(until)}T235959Z`;
    events = vevent(ev, ev.date, { uid: ev.id, rrule, exdates: ev.exceptions });
  } else if (type === 'hebrewYearly') {
    const to = dateKey(addDays(parseKey(startKey), 366 * 10));
    events = occurrences(ev, startKey, to).filter((o) => o.dayIndex === 0)
      .flatMap((o) => vevent(ev, o.start));
  } else {
    events = vevent(ev, startKey);
  }
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//tzevet-movil//HE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...VTIMEZONE, ...events, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const fileName = (ev) => `${(ev.title || 'event').replace(/[\\/:*?"<>|]/g, '').slice(0, 40) || 'event'}.ics`;

/**
 * פותח את הקובץ ביומן של המכשיר.
 * method (זמני, לבדיקה באייפון): share | page | data | download
 */
export function addToMyCalendar(ev, startKey, method = 'download') {
  const ics = buildIcs(ev, startKey);
  if (method === 'share') {
    const file = new File([ics], fileName(ev), { type: 'text/calendar' });
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file] }).catch(() => {});
      return;
    }
    method = 'download';
  }
  if (method === 'page') {
    // דף באתר שפותח את הקובץ בתוך ספארי
    window.open(new URL('cal.html', location.href).href.split('#')[0] + '#' + encodeURIComponent(ics), '_blank');
    return;
  }
  if (method === 'data') {
    window.open('data:text/calendar;charset=utf-8,' + encodeURIComponent(ics), '_blank');
    return;
  }
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(ev);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// באייפון: בינתיים מציעים כמה דרכים, כדי לבדוק איזו עובדת
export function openAddToCalendar(ev, startKey, openModal) {
  if (!isIOS()) { addToMyCalendar(ev, startKey); return; }
  const opts = [['share', 'דרך 1 – שיתוף'], ['page', 'דרך 2 – דף בספארי'], ['data', 'דרך 3 – פתיחה ישירה'], ['download', 'דרך 4 – הורדת קובץ']];
  const body = document.createElement('div');
  body.innerHTML = `<p style="margin-top:0">בדיקה זמנית: נסה כל דרך ותגיד איזו פתחה את היומן. אם נפתח מסך לבן – סגור אותו ב־X.</p>
    <div style="display:grid;gap:8px">${opts.map(([k, l]) => `<button type="button" class="btn btn-outline" data-m="${k}">${l}</button>`).join('')}</div>`;
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (b) addToMyCalendar(ev, startKey, b.dataset.m);
  });
  openModal({ title: 'הוספה ליומן', body, actions: [{ label: 'סגירה', kind: 'ghost' }] });
}
