// תאריכים עבריים, חגים ופרשות, בעזרת הספרייה @hebcal/core (נטענת מ-CDN בגרסה נעולה)
import {
  HDate, HebrewCalendar, Locale, gematriya, flags, months
} from '../vendor/hebcal/hebcal-core@6.17.1.js';

export { HDate, months, gematriya };

const HE = 'he-x-NoNikud';

// ===== עזרים לתאריכים לועזיים =====
export const pad = (n) => String(n).padStart(2, '0');
// מפתח יום בפורמט YYYY-MM-DD לפי השעון המקומי (בלי בעיות של אזורי זמן)
export const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const startOfWeek = (d) => addDays(d, -d.getDay()); // השבוע מתחיל ביום ראשון
export const sameDay = (a, b) => dateKey(a) === dateKey(b);
export const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };

const fmt = (opts) => new Intl.DateTimeFormat('he-IL', opts);
export const fmtMonthYear = (d) => fmt({ month: 'long', year: 'numeric' }).format(d);
export const fmtDayLong = (d) => fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
export const fmtDayMonth = (d) => fmt({ day: 'numeric', month: 'long' }).format(d);
export const WEEKDAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const WEEKDAYS_LONG = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// ===== תאריך עברי =====
export const hebMonthName = (hd) => Locale.gettext(hd.getMonthName(), HE);
export const hebYear = (hd) => gematriya(hd.getFullYear());
export const hebDay = (d) => gematriya(new HDate(d).getDate());           // ט׳
export function hebShort(d) {                                              // ט׳ טבת
  const hd = new HDate(d);
  return `${gematriya(hd.getDate())} ${hebMonthName(hd)}`;
}
export function hebFull(d) {                                               // ט׳ טבת תשפ״ז
  const hd = new HDate(d);
  return `${gematriya(hd.getDate())} ${hebMonthName(hd)} ${hebYear(hd)}`;
}

// טווח חודשים עבריים בין שני תאריכים: ״כסלו–טבת תשפ״ז״ או ״אלול תשפ״ו–תשרי תשפ״ז״
export function hebRange(from, to) {
  const a = new HDate(from);
  const b = new HDate(to);
  if (a.getFullYear() !== b.getFullYear()) {
    return `${hebMonthName(a)} ${hebYear(a)}–${hebMonthName(b)} ${hebYear(b)}`;
  }
  if (a.getMonth() === b.getMonth()) return `${hebMonthName(a)} ${hebYear(a)}`;
  return `${hebMonthName(a)}–${hebMonthName(b)} ${hebYear(b)}`;
}

// החודש העברי של תאריך: { m, y, first, last } (first/last = תאריכים לועזיים של היום הראשון והאחרון)
export function hebMonthOf(d) {
  const hd = new HDate(d);
  const m = hd.getMonth();
  const y = hd.getFullYear();
  return { m, y, first: new HDate(1, m, y).greg(), last: new HDate(HDate.daysInMonth(m, y), m, y).greg(), name: `${hebMonthName(hd)} ${hebYear(hd)}` };
}

// טווח לועזי: ״דצמבר 2026 – ינואר 2027״ או ״ינואר–פברואר 2027״
export function gregRange(from, to) {
  const mName = (d) => fmt({ month: 'long' }).format(d);
  if (from.getFullYear() !== to.getFullYear()) return `${fmtMonthYear(from)} – ${fmtMonthYear(to)}`;
  if (from.getMonth() === to.getMonth()) return fmtMonthYear(from);
  return `${mName(from)}–${mName(to)} ${to.getFullYear()}`;
}
export const fmtGregShort = (d) => fmt({ day: 'numeric', month: 'short' }).format(d); // 1 בינו׳

// ===== חגים, צומות, ראשי חודשים ופרשות =====
// סוגים: chag (חג), fast (צום), rc (ראש חודש), minor (מועד/חג קטן), modern (יום לאומי), parasha
const MODERN_KEEP = new Set(["Yom HaShoah", "Yom HaZikaron", "Yom HaAtzma'ut", "Yom Yerushalayim"]);
const MINOR_SKIP = new Set([
  'Chag HaBanot', 'Purim Katan', 'Shushan Purim Katan', 'Rosh Hashana LaBehemot',
  'Leil Selichot', 'Pesach Sheni'
]);

function classify(ev) {
  const f = ev.getFlags();
  const desc = ev.getDesc();
  if (f & flags.PARSHA_HASHAVUA) return 'parasha';
  if (f & flags.SPECIAL_SHABBAT) return 'parasha';
  if (f & flags.CHAG) return 'chag'; // כולל יום כיפור
  if (f & (flags.MAJOR_FAST | flags.MINOR_FAST)) return 'fast';
  if (f & flags.ROSH_CHODESH) return 'rc';
  if (f & flags.MODERN_HOLIDAY) return MODERN_KEEP.has(desc) ? 'modern' : null;
  if (f & (flags.CHOL_HAMOED | flags.MINOR_HOLIDAY)) return MINOR_SKIP.has(desc) ? null : 'minor';
  if (f & flags.EREV) return 'minor';
  return null;
}

function title(ev) {
  return ev.render(HE)
    .replace(/ \d{4}$/, ''); // ״ראש השנה 5787״ → ״ראש השנה״
}

const yearCache = new Map(); // שנה לועזית → Map(dateKey → [{kind, title}])
function holidaysForYear(year) {
  if (yearCache.has(year)) return yearCache.get(year);
  const map = new Map();
  const events = HebrewCalendar.calendar({
    start: new Date(year, 0, 1), end: new Date(year, 11, 31), il: true, sedrot: true
  });
  for (const ev of events) {
    const kind = classify(ev);
    if (!kind) continue;
    const key = dateKey(ev.getDate().greg());
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ kind, title: title(ev) });
  }
  // סדר קבוע בתוך יום: חג, צום, יום לאומי, ראש חודש, מועד, פרשה
  const order = { chag: 0, fast: 1, modern: 2, rc: 3, minor: 4, parasha: 5 };
  map.forEach((list) => list.sort((a, b) => order[a.kind] - order[b.kind]));
  yearCache.set(year, map);
  return map;
}

export function holidaysOn(d) {
  return holidaysForYear(d.getFullYear()).get(dateKey(d)) || [];
}
