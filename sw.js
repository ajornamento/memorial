// 오프라인 사용: 처음 접속할 때 모두 받아 두고, 이후에는 저장본을 먼저 보여 주며 뒤에서 갱신한다.
importScripts('js/content/score-sizes.js', 'js/content/score-sizes-book.js', 'js/content/score-sizes-litany.js', 'js/content/satb-sizes.js');

const CACHE = 'yeondo-v40';
const FILES = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/content/score-sizes.js',
  'js/content/score-sizes-book.js',
  'js/content/score-sizes-litany.js',
  'js/content/satb-sizes.js',
  'js/content/book.js',
  'js/content/yeondo.js',
  'js/content/parts.js',
  'js/content/bible.js',
  'js/content/saints.js',
  'manifest.webmanifest',
  'img/icon-180.png',
  'img/icon-192.png',
  'img/icon-512.png',
  'img/qr.svg',
  ...Object.keys(self.SCORE_SIZES).map((id) => `img/score/${id}.png`),
  ...Object.entries(self.SATB).flatMap(([n, pages]) => pages.map((_, i) => `img/satb/${n}-${i + 1}.webp`)),
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  const cache = caches.open(CACHE);
  const fresh = fetch(request).then(async (response) => {
    if (response.ok) await (await cache).put(request, response.clone());
    return response;
  });
  event.waitUntil(fresh.catch(() => {}));
  event.respondWith(cache.then((c) => c.match(request, { ignoreSearch: true })).then((hit) => hit || fresh));
});
