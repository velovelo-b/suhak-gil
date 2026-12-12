// 오프라인용 서비스 워커
// 화면(index.html)은 인터넷이 되면 늘 새로 받고, 안 되면 저장본을 쓴다.
// js·css 등은 저장본을 먼저 쓴다. 옛 판 저장본은 새 판 화면이 제대로 뜬 뒤에야 지운다
// (열려 있던 옛 화면이 자기 파일을 못 찾아 빈 화면이 되는 일을 막기 위해).
const V = "__VERSION__", FILES = __FILES__;
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("message", e => {
  if (e.data === "cleanup") e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  const any = r => caches.match(r, { ignoreSearch: true, ignoreVary: true });
  if (req.mode === "navigate") {
    e.respondWith(fetch(url.href, { cache: "no-store", credentials: "same-origin" })
      .then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put("./index.html", c)); } return r; })
      .catch(() => caches.open(V).then(c => c.match("./index.html")).then(r => r || any("./index.html"))));
    return;
  }
  e.respondWith(any(req).then(r => r || fetch(req)));
});
