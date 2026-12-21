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

// חזרות שהיומנים יודעים לחשב לבד
const RRULE = { weekly: 'FREQ=WEEKLY', biweekly: 'FREQ=WEEKLY;INTERVAL=2', monthly: 'FREQ=MONTHLY' };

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
  if (RRULE[type]) {
    let rrule = RRULE[type];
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

const fileName = (ev) => `${(ev.title || 'event').replace(/[\\/:*?"<>|]/g, '').slice(0, 40) || 'event'}.ics`;

// מוריד קובץ יומן: באייפון נפתח חלון "אירוע" עם כפתור הוספה ללוח השנה,
// במחשב ובאנדרואיד הקובץ נפתח ביומן ברירת המחדל
export function addToMyCalendar(ev, startKey) {
  if (window.AndroidApp?.addEvent) { addInAndroidApp(ev, startKey); return; }
  const url = URL.createObjectURL(new Blob([buildIcs(ev, startKey)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(ev);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// באפליקציה לאנדרואיד: נפתח מסך "אירוע חדש" של היומן בטלפון, עם הפרטים
function addInAndroidApp(ev, startKey) {
  const type = ev.recurrence?.type || 'none';
  const series = !!RRULE[type];
  const day = series ? ev.date : startKey;
  const at = (t) => {
    const [y, m, d] = day.split('-').map(Number);
    const [h, mi] = (t || '00:00').split(':').map(Number);
    return new Date(y, m - 1, d, h, mi).getTime();
  };
  let rrule = '';
  if (series) {
    rrule = RRULE[type];
    if (ev.recurrence?.until) rrule += `;UNTIL=${ymd(ev.recurrence.until)}T235959Z`;
  }
  const com = committeeById(ev.committeeId);
  window.AndroidApp.addEvent(JSON.stringify({
    title: ev.title || '',
    description: [ev.description, com && `ועדה: ${com.name}`].filter(Boolean).join('\n\n'),
    begin: at(ev.startTime), end: at(ev.endTime), rrule
  }));
}
