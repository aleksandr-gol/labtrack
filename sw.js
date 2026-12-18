/*
 * ЛабТрек — service worker: приложение открывается без сети и ставится на телефон.
 * Свои файлы: сначала из кэша, в фоне обновляем (stale-while-revalidate).
 * При смене версии кэша старый удаляется.
 */
var CACHE = 'labtrack-v3.0.0';
var SHELL = [
  './', 'index.html', 'labtrack-core.js', 'labtrack-accounts.js', 'labtrack-plus.js', 'labtrack-qr.js',
  'docs/design/tokens.css', 'docs/design/logo.svg', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('labtrack-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var own = url.origin === self.location.origin;
  var font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!own && !font) return;
  e.respondWith(caches.open(CACHE).then(function (cache) {
    var key = req.mode === 'navigate' ? 'index.html' : req;
    return cache.match(key, { ignoreSearch: req.mode === 'navigate' }).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) cache.put(key, res.clone());
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});

// Нажатие на напоминание открывает ЛабТрек на карточке лабы.
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var labId = (e.notification.data && e.notification.data.labId) || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if ('focus' in list[i]) {
        list[i].postMessage({ type: 'open-lab', labId: labId });
        return list[i].focus();
      }
    }
    return self.clients.openWindow('./#lab=' + encodeURIComponent(labId));
  }));
});
