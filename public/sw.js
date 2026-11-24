/*
 * 인터넷이 끊겨도 앱이 열리게 하는 서비스 워커.
 * 화면 주소(문서)는 먼저 인터넷에서 받아 보고 안 되면 저장해 둔 것을 쓴다.
 * 스크립트·스타일·그림은 저장해 둔 것을 먼저 쓰고 뒤에서 새것으로 바꿔 둔다.
 * 자료(고객·예약)는 여기와 상관없이 브라우저 저장소에 있다.
 */
const CACHE = 'groomer-desk-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/icon.svg'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  // 화면 이동: 어느 주소든 앱 첫 화면 문서 하나로 연다.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('/', copy));
          return response;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fresh = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fresh;
    }),
  );
});
