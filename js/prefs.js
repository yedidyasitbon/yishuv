// הגדרות אישיות שנשמרות בכל מכשיר בנפרד
const DEFAULTS = {
  theme: 'system',        // system | light | dark
  showHolidays: true,
  showParasha: true,
  showTasksOnCalendar: true
};

export function getPref(key) {
  const raw = localStorage.getItem(key);
  if (raw === null) return DEFAULTS[key];
  if (typeof DEFAULTS[key] === 'boolean') return raw === 'true';
  return raw;
}
export function setPref(key, value) {
  localStorage.setItem(key, String(value));
  if (key === 'theme') applyTheme();
}

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() {
  const t = getPref('theme');
  const dark = t === 'dark' || (t === 'system' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#0f1115' : '#f5f6f8');
}
darkQuery.addEventListener('change', applyTheme);
