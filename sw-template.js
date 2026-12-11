// 오프라인용 서비스 워커: 앱 파일을 기기에 저장해 인터넷 없이도 열리게 한다
const V = "__VERSION__", FILES = __FILES__;
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then(r => r || fetch(e.request).catch(() => caches.match("./index.html"))));
});
