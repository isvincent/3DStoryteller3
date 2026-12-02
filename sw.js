/**
 * 暖光書影院 PWA Service Worker (sw.js)
 * 支援離線快取 App Shell、10 本書逐字稿與 SRT 字幕、圖示與前端函式庫，
 * 並針對大型 MP4 影音串流保留原生 HTTP 206 Range 請求相容性。
 */
const CACHE_NAME = 'heartlight-cinema-v1.0.2';

const BOOKS = [
  '人間失格', '仙靈傳奇', '傾城之戀', '原子習慣', '挪威的森林',
  '海邊的房間', '異鄉人', '臺北人', '被討厭的勇氣', '解憂雜貨店'
];

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/books-archive.js',
  './js/books-data.js',
  './js/srt-parser.js',
  './js/audio-engine.js',
  './js/cinema-scene.js',
  './js/app.js',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  ...BOOKS.map((b) => encodeURI(`./${b}_字幕.srt`)),
  ...BOOKS.map((b) => encodeURI(`./${b}_逐字稿.txt`))
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 讓瀏覽器原生處理 MP4 視訊串流與 HTTP Range 分段請求，確保時間軸拖曳順暢不中斷
  if (req.headers.has('range') || decodeURIComponent(url.pathname).endsWith('.mp4')) {
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200 && (url.origin === self.location.origin || url.hostname.includes('jsdelivr.net') || url.hostname.includes('googleapis.com') || url.hostname.includes('gstatic.com'))) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(() => cached);

      return cached || fetchPromise;
    })
  );
});
