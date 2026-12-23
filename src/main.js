import "./style.css";
import * as db from "./db.js";
import { $, $$ } from "./ui.js";
import { renderMap } from "./map.js";
import { renderLibrary } from "./library.js";
import { openViewer } from "./viewer.js";
import { renderWrong } from "./wrong.js";
import { renderPaths, seed } from "./paths.js";
import { badge } from "./review.js";

const main = $("#main");
let tab = null, cleanup = null;
const TABS = ["map", "books", "wrong", "paths"];

function gotoProblem(p) { go("books", { book: p.bookId, focusProblem: p }); }

async function go(t, opt = {}) {
  cleanup?.(); cleanup = null;
  tab = t;
  $$(".tabbar button").forEach(b => b.setAttribute("aria-current", b.dataset.tab === t ? "page" : "false"));
  document.body.dataset.tab = t;
  const h = t === "books" && opt.book ? "" : t;
  try { if (location.hash.slice(1) !== h) history.replaceState(null, "", h ? "#" + h : location.pathname + location.search); } catch (e) {}
  if (t === "map") return renderMap(main, { gotoProblem, focus: opt.focus });
  if (t === "wrong") return renderWrong(main, { gotoProblem });
  if (t === "paths") return renderPaths(main, { gotoProblem });
  if (t === "books") {
    if (opt.book) {
      document.body.dataset.tab = "viewer";
      cleanup = await openViewer(main, opt.book, { focusProblem: opt.focusProblem, onBack: () => go("books") });
      return;
    }
    return renderLibrary(main, { open: id => go("books", { book: id }) });
  }
}

$(".tabbar").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) { $$(".scrim").forEach(s => s.remove()); go(b.dataset.tab); } });
// 기록 시트·카드의 개념 칩을 누르면 계통도에서 그 개념으로
document.addEventListener("click", e => {
  const c = e.target.closest(".nchip[data-node]");
  if (!c || c.closest(".picker") || c.closest(".mpanel") || c.closest(".aires")) return;
  $$(".scrim").forEach(s => s.remove());
  go("map", { focus: c.dataset.node });
});

// 홈 화면 앱(PWA)일 때 오프라인 저장. 네이티브 앱·미리보기 창에서는 건너뜀
if ("serviceWorker" in navigator && !window.Capacitor && (location.protocol === "https:" || location.hostname === "localhost") && window.top === window) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then(reg => {
    // 홈 화면 앱을 다시 띄울 때마다 새 판이 있는지 확인
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch(() => {});
  // 새 판이 올라오면 한 번 새로 고쳐 바로 반영
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !reloaded && !document.querySelector(".scrim")) { reloaded = true; location.reload(); } });
}

(async () => {
  try { await seed(); } catch (e) {}
  db.persist();
  const h = location.hash.slice(1);
  try { await go(TABS.includes(h) ? h : "books"); } finally { window.__booted = true; const r = document.getElementById("rescue"); if (r) r.remove(); }
  badge(); document.addEventListener("data-changed", () => setTimeout(badge, 300));
  // 날짜가 바뀐 뒤 다시 열면 오늘 세트를 새로
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") badge(); });
  // 새 판이 제대로 떴으니 옛 판 저장본 정리
  try { navigator.serviceWorker?.controller?.postMessage("cleanup"); } catch (e) {}
})();
