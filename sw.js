// Service Worker: מאפשר לפתוח את האפליקציה גם בלי אינטרנט.
// קבצי האפליקציה: קודם מהרשת (תמיד הגרסה החדשה), ואם אין רשת – מהזיכרון.
// ספריות בתיקיית vendor (Firebase, hebcal, גופן): מהזיכרון, כי הן לא משתנות.
//   אם מחליפים ספרייה ב-vendor, מעלים את המספר ב-LIBS כדי שהטלפונים יורידו אותה מחדש.
// האפליקציה לא טוענת שום קובץ מאתר אחר; רק Firebase (כניסה ונתונים) מדבר עם שרתי גוגל,
// והנתונים נשמרים במכשיר על ידי Firebase עצמו, לא כאן.

const CACHE = 'app-v2';
const LIBS = 'libs-v2';
const PRECACHE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/favicon.png'];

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
  if (url.pathname.includes('/vendor/')) e.respondWith(cacheFirst(req));
  else e.respondWith(networkFirst(req, url));
});

async function networkFirst(req, url) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) {
      // שומרים רק את הגרסה האחרונה של כל קובץ (בלי ?v= ישנים)
      if (url.searchParams.has('v')) {
        for (const old of await cache.keys()) {
          const o = new URL(old.url);
          if (o.pathname === url.pathname && o.search !== url.search) cache.delete(old);
        }
      }
      cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    const hit = await cache.match(req) || (req.mode === 'navigate' ? await cache.match('./') : null);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(LIBS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
