// Service Worker: האפליקציה נפתחת מהר (מהזיכרון של המכשיר) ועובדת גם בלי אינטרנט.
// - קבצים עם ?v= (הקוד והעיצוב): לא משתנים אף פעם, כי כל עדכון מקבל מספר חדש.
//   לכן לוקחים אותם מהזיכרון מיד, ורק קובץ חדש יורד מהרשת.
// - ספריות בתיקיית vendor (Firebase, hebcal, גופן): גם מהזיכרון.
//   אם מחליפים ספרייה ב-vendor, מעלים את המספר ב-LIBS כדי שהטלפונים יורידו אותה מחדש.
// - הדף הראשי (index.html, שבו רשימת הגרסאות): קודם מהרשת, כדי לקבל עדכונים,
//   אבל מחכים לכל היותר 2.5 שניות. אם הרשת איטית, נפתחת הגרסה השמורה (והחדשה נשמרת לפעם הבאה).
// האפליקציה לא טוענת שום קובץ מאתר אחר; רק Firebase (כניסה ונתונים) מדבר עם שרתי גוגל.

const CACHE = 'app-v3';
const LIBS = 'libs-v3';
const PRECACHE = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/favicon.png', './icons/logo-96.png'];
const PAGE_TIMEOUT = 2500;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key !== CACHE && key !== LIBS) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // שרתי Firebase: לא נוגעים

  if (url.pathname.includes('/vendor/')) e.respondWith(fromCache(req, LIBS));
  else if (url.searchParams.has('v')) e.respondWith(fromCache(req, CACHE, url));
  else if (req.mode === 'navigate') e.respondWith(page(req, e));
  else e.respondWith(staleWhileRevalidate(req, e));
});

// מהזיכרון; אם אין – מהרשת ושומרים
async function fromCache(req, name, url) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    if (url) pruneOldVersions(cache, url);
    cache.put(req, res.clone());
  }
  return res;
}

// שומרים רק את הגרסה האחרונה של כל קובץ (בלי ?v= ישנים)
async function pruneOldVersions(cache, url) {
  for (const old of await cache.keys()) {
    const o = new URL(old.url);
    if (o.pathname === url.pathname && o.search !== url.search) cache.delete(old);
  }
}

// הדף הראשי: רשת עם הגבלת זמן, ואם לא הספיקה – מהזיכרון
async function page(req, e) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then((res) => {
    if (res.ok) cache.put('./', res.clone());
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  const cached = await cache.match('./');
  if (!cached) return network;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), PAGE_TIMEOUT));
  try {
    return (await Promise.race([network, timeout])) || cached;
  } catch {
    return cached;
  }
}

// שאר הקבצים (אייקונים, manifest): מיד מהזיכרון, ומעדכנים ברקע
async function staleWhileRevalidate(req, e) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const network = fetch(req).then((res) => {
    if (res.ok) cache.put(req, res.clone());
    return res;
  });
  if (hit) { e.waitUntil(network.catch(() => {})); return hit; }
  return network;
}
