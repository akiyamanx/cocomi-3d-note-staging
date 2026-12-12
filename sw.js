// COCOMI3D設計ノート（お試し）のサービスワーカー v0.7.0-stg
// 本番(/cocomi-3d-note/)・ほかの COCOMI アプリと同じオリジンなので、キャッシュ名は c3dnote-(stg-) で始まるものだけ扱う。
// 扱うのはこのフォルダ（登録 scope）の中の、同じオリジンの GET だけ。画面はネット優先、届かないときだけ控えを使う。保存データ(IndexedDB)には触らない。
const IS_STAGING = /^\/cocomi-3d-note-staging(\/|$)/.test((self.location && self.location.pathname) || '');
const VERSION = 'v0.7.0';
const CACHE_NAME = IS_STAGING ? 'c3dnote-stg-' + VERSION + '-stg' : 'c3dnote-' + VERSION;
const SCOPE_URL = new URL(self.registration ? self.registration.scope : './', self.location.href);
function ownCache(name) {
  if (IS_STAGING) return name.indexOf('c3dnote-stg-') === 0;
  return name.indexOf('c3dnote-') === 0 && name.indexOf('c3dnote-stg-') !== 0;
}
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './opening.css', './opening.js', './opening-scene.js', './opening-audio.js',
  './js/profile.js', './js/boot.js', './js/sources.js', './js/calc.js', './js/model3d.js', './js/model.js', './js/trial.js', './js/wizard.js', './js/ledger.js', './js/spec.js', './js/zipper.js',
  './js/db.js', './js/draw.js', './js/editor.js', './js/calcview.js', './js/goalview.js', './js/trialview.js', './js/ledgerview.js', './js/artview.js', './js/ghsync.js', './js/syncview.js', './js/model3dview.js', './js/app.js', './vendor/jszip.min.js',
  './js/viewer3d.js', './vendor/three/three-viewer.min.js',   // v0.7.0: 3Dビューアー（開いたときだけ読むが、ネットがなくても使えるように控えておく）
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-192.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
];

function shouldHandle(request) {
  if (!request || request.method !== 'GET') return false;
  try {
    const url = new URL(request.url);
    if (request.headers && request.headers.get && request.headers.get('Authorization')) return false;
    if (request.headers && request.headers.get && request.headers.get('range')) return false;
    if (url.origin !== self.location.origin) return false;
    if (url.pathname.indexOf(SCOPE_URL.pathname) !== 0) return false;
    return true;
  } catch (e) { return false; }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(ASSETS.map((path) => cache.add(new Request(path, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => ownCache(k) && k !== CACHE_NAME).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!shouldHandle(request)) return;
  event.respondWith((async () => {
    try {
      const fresh = await fetch(new Request(request, { cache: 'no-cache' }));
      if (fresh && fresh.ok) {
        const clone = fresh.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
      }
      return fresh;
    } catch (e) {
      const cached = await caches.open(CACHE_NAME).then((c) => c.match(request, { ignoreSearch: true }));
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const page = await caches.open(CACHE_NAME).then((c) => c.match('./index.html'));
        if (page) return page;
      }
      throw e;
    }
  })());
});
