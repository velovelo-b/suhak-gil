// PDF 보기 + 펜 필기 + 문제 영역 지정
import { pdfjs, opts as pdfOpts, base } from "./pdf.js";
import { pickFeel } from "./feel.js";
import { PENS, FEELS, penOf, strokeOutline, drawPen, smoothPressure, recognize, SHAPE_NAME } from "./ink.js";
import { ACTIONS } from "./actions.js";
import * as db from "./db.js";
import { esc } from "./curr.js";
import { $, $$, h, toast, sheet } from "./ui.js";
import { newProblem, openProblem, statusName, changed } from "./problem.js";


const COLORS = ["#1b1f24", "#d0202e", "#1d5fd1", "#138a4a"];
const HL = ["#ffe14d", "#7dd8ff", "#ff9ecb"];
const prefs = (() => { try { return JSON.parse(localStorage.getItem("viewer-prefs")) || {}; } catch (e) { return {}; } })();
const savePrefs = () => { try { localStorage.setItem("viewer-prefs", JSON.stringify(prefs)); } catch (e) {} };
prefs.tool ??= "pen"; if (prefs.tool === "box") prefs.tool = "pen"; prefs.color ??= COLORS[0]; prefs.hl ??= HL[0]; prefs.size ??= 2; prefs.penOnly ??= true; prefs.pen ??= "ink"; prefs.snap ??= true; prefs.feel ??= "raw"; prefs.erase ??= "stroke";

export async function openViewer(root, bookId, { page: startPage, onBack, focusProblem } = {}) {
  const book = await db.get("books", bookId);
  const file = await db.get("files", bookId);
  if (!book || !file) { toast("PDF를 찾을 수 없습니다"); onBack(); return; }

  root.innerHTML = "";
  const el = h(`<div class="viewer">
    <div class="vbar" role="toolbar" aria-label="필기 도구">
      <button class="ib" data-a="back" aria-label="문제집 목록">‹</button>
      <b class="vtitle">${esc(book.name)}</b>
      <div class="tools">
        <button class="tool" data-t="hand" title="손: 넘기기"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V5.5a1.5 1.5 0 013 0V11"/><path d="M11 10.5V4a1.5 1.5 0 013 0v6.5"/><path d="M14 10.5V5.5a1.5 1.5 0 013 0V12"/><path d="M17 12V8.5a1.5 1.5 0 013 0v5.5a7 7 0 01-7 7h-1.2a6 6 0 01-4.6-2.2L4 14.6a1.6 1.6 0 012.4-2.1L8 14"/></svg><span>넘기기</span></button>
        <button class="tool" data-t="pen" title="펜"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 4.5l4 4L9 19l-5 1 1-5z"/><path d="M13.5 6.5l4 4"/><circle cx="5.2" cy="18.8" r="1.6" class="tc" fill="currentColor" stroke="none"/></svg><span>펜</span></button>
        <button class="tool" data-t="hl" title="형광펜"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="18.5" width="11" height="3" rx="1" class="tc" fill="currentColor" stroke="none" opacity=".75"/><path d="M14.5 3.5l5 5-7 7h-3l-1-1v-3z"/><path d="M9.5 12.5l-3 3 2 2 3-3"/></svg><span>형광펜</span></button>
        <button class="tool" data-t="eraser" title="지우개"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 19.5L3.9 14.9a1.8 1.8 0 010-2.6l8.4-8.4a1.8 1.8 0 012.6 0l4.6 4.6a1.8 1.8 0 010 2.6L11 19.5z"/><path d="M8.5 19.5h11"/><path class="tcf" d="M4.4 15.4l3.9-3.9 4.2 4.2-3.9 3.8z" fill="currentColor" stroke="none"/></svg><span>지우개</span></button>
        <button class="tool box" data-t="box" title="문제 영역을 끌어서 지정"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="1.5" stroke-dasharray="3 2.4"/></svg><span>문제 지정</span></button>
      </div>
      <div class="swatches"></div>
      <div class="sizes">${[1, 2, 4].map(s => `<button class="sz" data-s="${s}" aria-label="굵기 ${s}"><i style="width:${s * 3 + 2}px;height:${s * 3 + 2}px"></i></button>`).join("")}</div>
      <div class="pens">${Object.entries(PENS).map(([k, v]) => `<button class="pk" data-k="${k}">${v.name}</button>`).join("")}<button class="pk feel" data-a="feel" title="잉크펜 느낌을 써 보고 고르기"></button><button class="pk snap" data-a="snap" title="펜을 떼지 않고 잠깐 멈추면 직선·원·곡선으로 바꿉니다">멈추면 보정</button></div>
      <div class="ers" role="group" aria-label="지우개 방식"><button class="pk" data-e="stroke" title="닿은 획을 통째로 지웁니다"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 15c3-6 6 2 9-4s5 1 9-3"/><path d="M15 15l5 5M20 15l-5 5" stroke-width="2"/></svg>획 지우기</button><button class="pk" data-e="part" title="지우개가 닿는 부분만 지웁니다"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 15c1.5-3 3-3 4-2"/><path d="M16 9c2-2 3-1 5-3"/><circle cx="11.5" cy="12" r="4" stroke-dasharray="2 2"/></svg>닿는 부분만</button></div>
      <button class="ib" data-a="undo" aria-label="되돌리기">↶</button><button class="ib" data-a="redo" aria-label="다시 하기">↷</button>
      <button class="chipb" data-a="penonly" title="켜면 손가락은 넘기기, 펜으로만 씁니다">펜으로만 쓰기</button>
      <span class="sp"></span>
      <button class="ib" data-a="zo" aria-label="축소">－</button><button class="ib" data-a="zi" aria-label="확대">＋</button>
      <label class="pnum"><input type="number" min="1" max="${book.pages}" aria-label="쪽 이동"> / ${book.pages}</label>
      <button class="chipb" data-a="list">문제 목록</button>
    </div>
    <div class="pages" tabindex="-1"><div class="pin"></div></div>
  </div>`);
  root.append(el);
  const pages = $(".pages", el), pin = $(".pin", el), pnum = $(".pnum input", el);

  // 문서 열기
  const loading = h('<div class="loading">PDF 여는 중…</div>'); pin.append(loading);
  let pdf;
  try {
    const data = new Uint8Array(await file.blob.arrayBuffer());
    const task = pdfjs.getDocument({ data, ...pdfOpts });
    task.onProgress = p => { if (p.total) loading.textContent = `PDF 여는 중… ${Math.round(p.loaded / p.total * 100)}%`; };
    pdf = await task.promise;
  } catch (e) { loading.textContent = "PDF를 열지 못했습니다: " + e.message; return; }
  loading.remove();

  const N = pdf.numPages;
  const sizes = [];   // 각 쪽 PDF 크기(pt)
  const first = await pdf.getPage(1);
  { const v = first.getViewport({ scale: 1 }); for (let i = 0; i < N; i++) sizes.push([v.width, v.height]); }
  let zoom = 1;
  const P = [];       // 쪽별 상태 {el, pdfC, inkC, liveC, boxes, W, H, rendered, task, strokes}
  const inkData = {};
  for (const r of await db.all("ink")) if (r.key.startsWith(bookId + ":")) inkData[+r.key.split(":")[1]] = r.strokes;
  let problems = (await db.all("problems")).filter(p => p.bookId === bookId);

  const fitW = () => Math.min(pages.clientWidth - 24, 1100);
  function layout() {
    const fw = fitW();
    pin.style.width = Math.max(fw * zoom, 10) + 24 + "px";
    for (let i = 0; i < N; i++) {
      let pg = P[i];
      if (!pg) {
        const e = h(`<div class="pg" data-p="${i + 1}"><canvas class="pdfc"></canvas><canvas class="inkc"></canvas><canvas class="livec"></canvas><div class="boxes"></div><span class="pgn">${i + 1}</span></div>`);
        pin.append(e);
        pg = P[i] = { el: e, pdfC: $(".pdfc", e), inkC: $(".inkc", e), liveC: $(".livec", e), boxes: $(".boxes", e), strokes: inkData[i + 1] || [], rendered: 0 };
      }
      const [w, hh] = sizes[i];
      pg.W = fw * zoom; pg.H = pg.W * hh / w;
      pg.el.style.width = pg.W + "px"; pg.el.style.height = pg.H + "px";
      pg.rendered = 0;
      for (const c of [pg.pdfC, pg.inkC, pg.liveC]) { c.style.width = pg.W + "px"; c.style.height = pg.H + "px"; }
      drawBoxes(i);
    }
    io && P.forEach(pg => { io.unobserve(pg.el); io.observe(pg.el); });
  }
  const dpr = () => Math.min(devicePixelRatio || 1, 2.5);

  async function render(i) {
    const pg = P[i]; if (pg.rendered === zoom) return; pg.rendered = zoom;
    const page = await pdf.getPage(i + 1);
    const [w0, h0] = [page.view[2] - page.view[0], page.view[3] - page.view[1]];
    if (Math.abs(w0 - sizes[i][0]) > 1 || Math.abs(h0 - sizes[i][1]) > 1) { sizes[i] = [w0, h0]; pg.H = pg.W * h0 / w0; pg.el.style.height = pg.H + "px"; pg.inkC.style.height = pg.liveC.style.height = pg.H + "px"; }
    let s = dpr(); if (pg.W * s > 4000) s = 4000 / pg.W;
    const vp = page.getViewport({ scale: pg.W / w0 * s });
    const c = document.createElement("canvas"); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    pg.task?.cancel();
    pg.task = page.render({ canvasContext: c.getContext("2d"), viewport: vp });
    try { await pg.task.promise; } catch (e) { return; }
    pg.pdfC.replaceWith(c); c.className = "pdfc"; c.style.width = pg.W + "px"; c.style.height = pg.H + "px"; pg.pdfC = c;
    sizeInk(pg); redrawInk(pg);
  }
  function unrender(i) { const pg = P[i]; if (!pg.rendered) return; pg.task?.cancel(); pg.rendered = 0; pg.pdfC.width = pg.pdfC.height = 0; pg.inkC.width = pg.inkC.height = 0; }
  function sizeInk(pg) { const s = dpr(); for (const c of [pg.inkC, pg.liveC]) { c.width = Math.round(pg.W * s); c.height = Math.round(pg.H * s); } }

  const io = new IntersectionObserver(es => es.forEach(e => {
    const i = +e.target.dataset.p - 1;
    if (e.isIntersecting) render(i); else unrender(i);
  }), { root: pages, rootMargin: "120% 0px" });

  // ---------- 필기 ----------
  // 필기 그리기: 점들을 매끄러운 곡선 외곽선으로 만들어 채운다(필압·속도 반영)
  function outline(s, W, extra) {
    const pts = [];
    for (let j = 0; j < s.p.length; j += 3) pts.push([s.p[j] * W, s.p[j + 1] * W, s.p[j + 2] || .5]);
    if (extra) for (const q of extra) pts.push([q[0] * W, q[1] * W, q[2] || .5]);
    return strokeOutline(s, pts, W, !extra);
  }
  function fillOutline(ctx, o) {
    const n = o.length; if (n < 3) return;
    ctx.beginPath(); ctx.moveTo((o[0][0] + o[1][0]) / 2, (o[0][1] + o[1][1]) / 2);
    for (let i = 1; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
    ctx.closePath(); ctx.fill();
  }
  function drawStroke(ctx, s, W, k, extra) {
    const pts = s.p; if (pts.length < 3) return;
    ctx.save(); ctx.scale(k, k); ctx.lineCap = ctx.lineJoin = "round";
    const lw = s.w * W / 1000;
    if (s.t === "er") {
      ctx.globalCompositeOperation = "destination-out"; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(pts[0] * W, pts[1] * W);
      if (pts.length === 3) { ctx.arc(pts[0] * W, pts[1] * W, lw / 2, 0, Math.PI * 2); ctx.fill(); }
      else { for (let j = 3; j < pts.length; j += 3) ctx.lineTo(pts[j] * W, pts[j + 1] * W); ctx.stroke(); }
    } else if (s.t === "hl") {
      ctx.globalAlpha = .38; ctx.globalCompositeOperation = "multiply"; ctx.strokeStyle = s.c; ctx.lineWidth = lw; ctx.lineCap = "butt";
      const P = []; for (let j = 0; j < pts.length; j += 3) P.push([pts[j] * W, pts[j + 1] * W]);
      ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
      for (let i = 1; i < P.length - 1; i++) ctx.quadraticCurveTo(P[i][0], P[i][1], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
      if (P.length > 1) ctx.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
      ctx.stroke();
    } else {
      ctx.fillStyle = s.c; ctx.globalAlpha = penOf(s).alpha;
      if (s.k) {
        // 잉크펜·샤프: 중심선을 둥근 선으로(가장자리 울퉁불퉁·흰 틈 없음)
        ctx.strokeStyle = s.c;
        const pts = [];
        for (let j = 0; j < s.p.length; j += 3) pts.push([s.p[j] * W, s.p[j + 1] * W, s.p[j + 2] || .5]);
        if (extra) for (const q of extra) pts.push([q[0] * W, q[1] * W, q[2] || .5]);
        drawPen(ctx, s, pts, W, !extra);
      } else fillOutline(ctx, outline(s, W, extra)); // 예전 획은 그때 모양대로
    }
    ctx.restore();
  }
  function redrawInk(pg) {
    if (!pg.inkC.width) return;
    const ctx = pg.inkC.getContext("2d"), k = pg.inkC.width / pg.W;
    ctx.clearRect(0, 0, pg.inkC.width, pg.inkC.height);
    pg.strokes.forEach(s => drawStroke(ctx, s, pg.W, k));
  }
  const saveInkT = {};
  function saveInk(i) { clearTimeout(saveInkT[i]); saveInkT[i] = setTimeout(() => db.put("ink", { key: bookId + ":" + (i + 1), strokes: P[i].strokes }), 500); }
  const undoS = [], redoS = [];
  function commit(i, prev) { undoS.push({ i, prev }); if (undoS.length > 200) undoS.shift(); redoS.length = 0; saveInk(i); }
  function undo(st = undoS, other = redoS) {
    const a = st.pop(); if (!a) return;
    const pg = P[a.i]; other.push({ i: a.i, prev: pg.strokes }); pg.strokes = a.prev; redrawInk(pg); saveInk(a.i);
  }

  // 도구 표시
  function drawBar() {
    $$(".tool", el).forEach(b => b.setAttribute("aria-pressed", b.dataset.t === prefs.tool));
    const list = prefs.tool === "hl" ? HL : COLORS, cur = prefs.tool === "hl" ? prefs.hl : prefs.color;
    $(".swatches", el).innerHTML = list.map(c => `<button class="sw" data-c="${c}" aria-pressed="${c === cur}" style="--sw:${c}" aria-label="색"></button>`).join("");
    $(".swatches", el).hidden = $(".sizes", el).hidden = !(prefs.tool === "pen" || prefs.tool === "hl");
    $$(".sz", el).forEach(b => b.setAttribute("aria-pressed", +b.dataset.s === prefs.size));
    $(".pens", el).hidden = !(prefs.tool === "pen" || prefs.tool === "hl");
    $(".ers", el).hidden = prefs.tool !== "eraser";
    $$(".pk[data-e]", el).forEach(b => b.setAttribute("aria-pressed", b.dataset.e === prefs.erase));
    // 도구 그림에 지금 색을 보여 줌
    $("[data-t=pen]", el).style.setProperty("--tc", prefs.color); $("[data-t=hl]", el).style.setProperty("--tc", prefs.hl);
    $$(".pk[data-k]", el).forEach(b => { b.setAttribute("aria-pressed", b.dataset.k === prefs.pen); b.hidden = prefs.tool !== "pen"; });
    $("[data-a=snap]", el).setAttribute("aria-pressed", prefs.snap);
    const fb = $("[data-a=feel]", el); fb.hidden = !(prefs.tool === "pen" && prefs.pen === "ink"); fb.textContent = "느낌: " + (FEELS[prefs.feel] || FEELS.raw).name + " ▾";
    $("[data-a=penonly]", el).setAttribute("aria-pressed", prefs.penOnly);
    pages.dataset.tool = prefs.tool;
    pages.style.touchAction = prefs.tool === "hand" ? "pan-x pan-y" : "none";
  }
  drawBar();

  // 포인터
  const ptrs = new Map(); let act = null, pinch = null, vel = null;
  const cap = e => { try { pages.setPointerCapture(e.pointerId); } catch (err) {} };
  const pageAt = (x, y) => { for (const pg of P) { const r = pg.el.getBoundingClientRect(); if (y >= r.top && y <= r.bottom && x >= r.left && x <= r.right) return pg; } return null; };
  const local = (pg, e) => { const r = pg.el.getBoundingClientRect(); return [(e.clientX - r.left) / pg.W, (e.clientY - r.top) / pg.W]; };

  // ---------- 손날 무시(팜 리젝션) ----------
  // 펜이 화면에 닿아 있는 동안과 뗀 직후 잠깐은 손가락·손날 터치를 모두 무시한다.
  // (예전에는 손날이 닿으면 쓰던 획이 끊기거나, 화면이 밀리거나, 손날 위치로 선이 튀거나, 두 손가락 확대로 착각했음)
  let penDown = null, penUpAt = -1e9, penNearAt = -1e9;
  const palm = new Set();
  const drop = e => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  pages.addEventListener("pointerdown", e => {
    if (e.pointerType === "pen") {
      penDown = e.pointerId;
      // 손날이 먼저 닿아 있었다면 그 터치로 하던 일(넘기기·확대·길게 누르기)을 멈추고 무시 목록에 넣음
      for (const id of [...ptrs.keys()]) if (id !== e.pointerId) { palm.add(id); ptrs.delete(id); }
      if (pinch) { pin.style.transform = ""; pinch = null; }
      if (act && act.kind === "pan") { pages.scrollLeft = act.l; pages.scrollTop = act.t; act = null; vel = null; } // 손날이 밀어 둔 화면도 되돌림
      lpCancel();
      return;
    }
    // 펜이 닿아 있거나, 뗀 지 0.6초 안이거나, 펜이 화면 위에 떠 있으면(S펜 호버) 그 터치는 손날로 봄
    const now = performance.now();
    if (e.pointerType === "touch" && (penDown != null || now - penUpAt < 600 || now - penNearAt < 600)) { palm.add(e.pointerId); drop(e); }
  }, true);
  for (const type of ["pointermove", "pointerup", "pointercancel"]) pages.addEventListener(type, e => {
    if (palm.has(e.pointerId)) { if (type !== "pointermove") palm.delete(e.pointerId); drop(e); return; }
    if (e.pointerType === "pen" && type === "pointermove" && !e.buttons) penNearAt = performance.now();
    if (e.pointerType === "pen" && type !== "pointermove" && e.pointerId === penDown) { penDown = null; penUpAt = performance.now(); }
  }, true);

  pages.addEventListener("pointerdown", e => {
    if (prefs.tool === "hand" && e.pointerType !== "mouse") return;
    if (e.target.closest(".bchip")) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const touch = e.pointerType === "touch";
    if (ptrs.size === 2 && [...ptrs.keys()].length === 2 && touch) {
      // 두 손가락: 쓰던 획 취소하고 확대·이동
      if (act?.kind === "draw") { const pg = act.pg; pg.liveC.getContext("2d").clearRect(0, 0, pg.liveC.width, pg.liveC.height); }
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, sl: pages.scrollLeft, st: pages.scrollTop, scale: 1 };
      act = null; return;
    }
    if (prefs.tool === "hand" || (touch && prefs.penOnly && prefs.tool !== "box")) {
      act = { kind: "pan", x: e.clientX, y: e.clientY, l: pages.scrollLeft, t: pages.scrollTop, hist: [] }; vel = null;
      cap(e); return;
    }
    const pg = pageAt(e.clientX, e.clientY); if (!pg) return;
    cap(e);
    e.preventDefault();
    const i = P.indexOf(pg), [x, y] = local(pg, e);
    if (prefs.tool === "box") { act = { kind: "box", pg, i, x0: x, y0: y, x, y }; return; }
    if (prefs.tool === "eraser" && prefs.erase === "part") {
      // 닿는 부분만: 지운 자리를 '지우개 획'으로 저장(남은 획의 점·굵기는 그대로 둠)
      act = { kind: "perase", pg, i, prev: pg.strokes, s: { t: "er", w: 22 * 1000 / pg.W, p: [x, y, 0] } };
      eraseDraw(act, 0); return;
    }
    if (prefs.tool === "eraser") { act = { kind: "erase", pg, i, prev: pg.strokes, hit: false }; erase(pg, x, y); return; }
    const hl = prefs.tool === "hl";
    act = { kind: "draw", pg, i, s: { t: hl ? "hl" : "pen", ...(hl ? {} : { k: prefs.pen, ...(prefs.pen === "ink" ? { v: prefs.feel } : {}) }), c: hl ? prefs.hl : prefs.color, w: hl ? prefs.size * 7 + 6 : prefs.size * 1.6 + .6, p: [x, y, e.pointerType === "pen" ? (e.pressure || .5) : .5], ...(e.pointerType === "pen" ? {} : { sim: 1 }) } };
    holdArm(e);
    liveDraw();
  });
  pages.addEventListener("pointerdown", e => { if (act && act.id == null) act.id = e.pointerId; });
  pages.addEventListener("pointermove", e => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      pinch.scale = Math.min(4 / pinch.z, Math.max(.4 / pinch.z, d / pinch.d));
      const r = pages.getBoundingClientRect();
      pin.style.transformOrigin = `${pinch.cx - r.left + pages.scrollLeft}px ${pinch.cy - r.top + pages.scrollTop}px`;
      pin.style.transform = `translate(${cx - pinch.cx}px,${cy - pinch.cy}px) scale(${pinch.scale})`;
      pinch.ncx = cx; pinch.ncy = cy; return;
    }
    if (!act) return;
    if (act.id != null && e.pointerId !== act.id) return; // 다른 손가락·손날의 움직임은 쓰던 획에 넣지 않음
    if (act.kind === "pan") {
      pages.scrollLeft = act.l - (e.clientX - act.x); pages.scrollTop = act.t - (e.clientY - act.y);
      act.hist.push([e.timeStamp, e.clientX, e.clientY]); if (act.hist.length > 5) act.hist.shift(); return;
    }
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const pg = act.pg;
    for (const ev of evs.length ? evs : [e]) {
      let [x, y] = local(pg, ev);
      if (act.kind === "draw") {
        if (act.snapped) { if (act.snapped === "line") { const p = act.s.p; p[3] = x; p[4] = y; } continue; }
        const p = act.s.p, n = p.length;
        // 같은 자리에 겹친 점만 건너뜀(0.25px 안)
        if (Math.hypot(x - p[n - 3], y - p[n - 2]) * pg.W < .25) continue;
        p.push(x, y, act.s.sim ? .5 : smoothPressure(act.s, ev.pressure || .5));
      }
      else if (act.kind === "erase") erase(pg, x, y);
      else if (act.kind === "perase") { const p = act.s.p, n = p.length; if (Math.hypot(x - p[n - 3], y - p[n - 2]) * pg.W < 1) continue; p.push(x, y, 0); eraseDraw(act, p.length / 3 - 2); }
      else if (act.kind === "box") { act.x = x; act.y = y; }
    }
    if (act.kind === "draw") {
      if (!act.snapped && Math.hypot(e.clientX - act.hold.x, e.clientY - act.hold.y) > 4) holdArm(e);
      if (act.snapped) act.pred = []; else
      // 예측 점으로 펜 끝과 선 사이의 지연을 줄인다(그리기에만 쓰고 저장하지 않음)
      act.pred = (e.getPredictedEvents ? e.getPredictedEvents() : []).slice(0, 2).map(ev => { const [x, y] = local(pg, ev); return [x, y, act.s.sim ? .5 : (ev.pressure || .5)]; });
      liveDraw();
    }
    if (act.kind === "box") boxDraw();
  });
  const end = async e => {
    ptrs.delete(e.pointerId);
    if (pinch) {
      if (ptrs.size < 2) {
        const sc = pinch.scale, r = pages.getBoundingClientRect();
        const fx = pinch.cx - r.left, fy = pinch.cy - r.top;
        const cx = (pinch.sl + fx) / pinch.z, cy = (pinch.st + fy) / pinch.z;
        pin.style.transform = ""; setZoom(pinch.z * sc, false);
        pages.scrollLeft = cx * zoom - fx - ((pinch.ncx ?? pinch.cx) - pinch.cx); pages.scrollTop = cy * zoom - fy - ((pinch.ncy ?? pinch.cy) - pinch.cy);
        pinch = null;
      }
      return;
    }
    if (!act || (act.id != null && e.pointerId !== act.id)) return; // 다른 포인터가 떨어져도 쓰던 획은 계속
    const a = act; act = null;
    if (a.kind === "pan") {
      const h0 = a.hist[0], h1 = a.hist[a.hist.length - 1];
      if (h0 && h1 && h1[0] - h0[0] > 0 && e.timeStamp - h1[0] < 60) { const cap = v => Math.max(-4, Math.min(4, v)); vel = { vx: cap((h1[1] - h0[1]) / Math.max(8, h1[0] - h0[0])), vy: cap((h1[2] - h0[2]) / Math.max(8, h1[0] - h0[0])) }; glide(); }
      return;
    }
    if (a.kind === "draw") {
      clearTimeout(a.hold?.t);
      cancelAnimationFrame(liveReq); liveReq = 0;
      const prev = a.pg.strokes; a.pg.strokes = [...prev, a.s];
      if (a.pg.inkC.width) drawStroke(a.pg.inkC.getContext("2d"), a.s, a.pg.W, a.pg.inkC.width / a.pg.W); else redrawInk(a.pg);
      a.pg.liveC.getContext("2d").clearRect(0, 0, a.pg.liveC.width, a.pg.liveC.height); a.dirty = null; commit(a.i, prev);
    }
    if (a.kind === "erase" && a.hit) commit(a.i, a.prev);
    if (a.kind === "perase") { if (a.prev.length) { a.pg.strokes = [...a.prev, a.s]; commit(a.i, a.prev); } }
    if (a.kind === "box") {
      a.pg.liveC.getContext("2d").clearRect(0, 0, a.pg.liveC.width, a.pg.liveC.height);
      const x = Math.min(a.x0, a.x), y = Math.min(a.y0, a.y), w = Math.abs(a.x - a.x0), hh = Math.abs(a.y - a.y0);
      if (w < .03 || hh < .02) { toast("문제 영역을 끌어서 상자로 지정하세요"); return; }
      const p = newProblem(bookId, a.i + 1, [x, y, w, hh]);
      p.label = String(problems.filter(q => q.bookId === bookId).length + 1) + "번";
      p.thumb = await capture(a.i, p.rect);
      const pb = pendingBox; pendingBox = null;
      if (pb?.status) p.status = pb.status;
      await db.put("problems", p); problems.push(p); changed(); drawBoxes(a.i);
      prefs.tool = prefs.lastDraw || "pen"; drawBar();
      openP(p);
    }
  };
  pages.addEventListener("pointerup", end);
  pages.addEventListener("pointercancel", e => { if (act && act.id != null && e.pointerId !== act.id) { ptrs.delete(e.pointerId); return; } if (act?.kind === "draw") act.pg.liveC.getContext("2d").clearRect(0, 0, act.pg.liveC.width, act.pg.liveC.height); if (act?.kind !== "pan") act = null; end(e); });
  // ---------- 길게 누르기 메뉴 ----------
  let lp = null, pendingBox = null;
  const lpCancel = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  pages.addEventListener("pointerdown", e => {
    if (e.pointerType === "pen" || e.button > 0 || e.target.closest(".bchip")) return;
    lpCancel();
    if (Math.max(e.width || 0, e.height || 0) > 40) return; // 손바닥처럼 넓게 닿은 터치는 메뉴를 띄우지 않음
    if (ptrs.size > 1) return;
    const x = e.clientX, y = e.clientY;
    lp = { x, y, id: e.pointerId, t: setTimeout(() => { lp = null; longPress(x, y); }, 550) };
  }, true);
  pages.addEventListener("pointermove", e => { if (lp && e.pointerId === lp.id && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) lpCancel(); }, true);
  for (const ev of ["pointerup", "pointercancel"]) pages.addEventListener(ev, e => { if (lp && e.pointerId === lp.id) lpCancel(); }, true);
  pages.addEventListener("scroll", lpCancel, { passive: true });
  // 오른쪽 클릭(마우스)만 메뉴를 엶. 안드로이드는 펜·손을 꾹 누르고 있으면 이 이벤트를 보내서, 쓰다 멈춘 펜에 메뉴가 뜨던 문제가 있었음
  pages.addEventListener("contextmenu", e => { e.preventDefault(); if (!e.pointerType || e.pointerType === "mouse") { lpCancel(); longPress(e.clientX, e.clientY); } });
  function longPress(cx, cy) {
    // 누르는 동안 그려진 점·이동은 취소
    if (act?.kind === "draw") { const c = act.pg.liveC; c.getContext("2d").clearRect(0, 0, c.width, c.height); }
    act = null; ptrs.clear(); vel = null;
    const pg = pageAt(cx, cy); if (!pg) return;
    const i = P.indexOf(pg), [x, y] = local(pg, { clientX: cx, clientY: cy });
    const problem = problems.filter(q => q.page === i + 1).find(q => x >= q.rect[0] && x <= q.rect[0] + q.rect[2] && y >= q.rect[1] && y <= q.rect[1] + q.rect[3]) || null;
    const ctx = { problem, page: i + 1, point: [x, y], book, api };
    const list = ACTIONS.filter(a => !a.when || a.when(ctx));
    if (!list.length) return;
    navigator.vibrate?.(10);
    $(".lpmenu")?.remove();
    const m = h(`<div class="lpmenu" role="menu"><div class="lphead">${problem ? esc(problem.label || "문제") + " · " + (i + 1) + "쪽" : (i + 1) + "쪽"}</div>${list.map((a, k) => `<button role="menuitem" data-k="${k}"><span>${a.icon || ""}</span>${esc(typeof a.label === "function" ? a.label(ctx) : a.label)}</button>`).join("")}</div>`);
    document.body.append(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, cx - r.width / 2)) + "px";
    m.style.top = (cy + 16 + r.height < innerHeight - 8 ? cy + 16 : Math.max(8, cy - r.height - 16)) + "px";
    const close = () => { m.remove(); removeEventListener("pointerdown", outside, true); removeEventListener("keydown", esck); };
    const outside = ev => { if (!m.contains(ev.target)) { close(); ev.stopPropagation(); ev.preventDefault(); } };
    const esck = ev => { if (ev.key === "Escape") close(); };
    setTimeout(() => { addEventListener("pointerdown", outside, true); addEventListener("keydown", esck); }, 0);
    m.onclick = async ev => { const b = ev.target.closest("[data-k]"); if (!b) return; close(); try { await list[+b.dataset.k].run(ctx); } catch (err) { toast("실행하지 못했습니다: " + err.message); } };
  }
  const api = {
    capture: p => capture(p.page - 1, p.rect),
    save: async p => { p.updated = Date.now(); await db.put("problems", p); changed(); drawBoxes(p.page - 1); },
    openProblem: p => openP(p),
    startBox: (o = {}) => { pendingBox = o; prefs.tool = "box"; drawBar(); if (o.toast) toast(o.toast); },
    refresh: () => P.forEach((_, i) => drawBoxes(i)),
    toast,
    bookmarkPage: async page => {
      const bm = book.bookmarks || (book.bookmarks = []);
      const k = bm.findIndex(b => b.page === page);
      if (k >= 0) bm.splice(k, 1); else bm.push({ page, at: Date.now() });
      await db.put("books", book); toast(k >= 0 ? "책갈피를 뺐습니다" : page + "쪽에 책갈피를 꽂았습니다"); drawMarks();
    }
  };
  function drawMarks() { P.forEach((pg, i) => pg.el.classList.toggle("marked", (book.bookmarks || []).some(b => b.page === i + 1))); }

  // iOS: 펜 획이 길게 누르기 메뉴·스크롤로 넘어가지 않게
  pages.addEventListener("touchstart", e => { if (prefs.tool !== "hand" && e.touches[0]?.touchType === "stylus") e.preventDefault(); }, { passive: false });
  function glide() {
    if (!vel) return;
    pages.scrollLeft -= vel.vx * 16; pages.scrollTop -= vel.vy * 16;
    vel.vx *= .94; vel.vy *= .94;
    if (Math.hypot(vel.vx, vel.vy) > .02) requestAnimationFrame(glide); else vel = null;
  }

  // 펜을 떼지 않고 잠깐 멈추면 도형으로
  function holdArm(e) {
    if (!act || act.kind !== "draw") return;
    clearTimeout(act.hold?.t);
    act.hold = { x: e.clientX, y: e.clientY, t: prefs.snap ? setTimeout(holdFire, 550) : 0 };
  }
  function holdFire() {
    if (!act || act.kind !== "draw" || act.snapped) return;
    const s = act.s, W = act.pg.W, pts = [];
    for (let j = 0; j < s.p.length; j += 3) pts.push([s.p[j] * W, s.p[j + 1] * W]);
    const r = recognize(pts); if (!r) return;
    const prs = s.p.filter((v, j) => j % 3 === 2).sort((a, b) => a - b), pr = s.sim ? .5 : (prs[Math.floor(prs.length / 2)] || .5);
    s.p = r.pts.flatMap(q => [q[0] / W, q[1] / W, pr]); s.shape = r.kind; act.snapped = r.kind; act.pred = [];
    liveDraw(); toast(SHAPE_NAME[r.kind] + (r.kind === "line" ? "으로 바꿨습니다. 펜을 움직이면 끝점이 따라옵니다" : "으로 바꿨습니다"));
  }

  // 화면 새로 그리기 한 번(프레임)에 한 번만 그린다
  let liveReq = 0;
  function liveDraw() {
    if (liveReq) return;
    liveReq = requestAnimationFrame(() => {
      liveReq = 0;
      if (!act || act.kind !== "draw") return;
      const pg = act.pg, c = pg.liveC, ctx = c.getContext("2d"), k = c.width / pg.W, p = act.s.p;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
      for (let j = 0; j < p.length; j += 3) add(p[j], p[j + 1]);
      for (const q of act.pred || []) add(q[0], q[1]);
      const pad = act.s.w * 3 / 1000 + 4 / pg.W;
      const r = [Math.floor((x0 - pad) * pg.W * k), Math.floor((y0 - pad) * pg.W * k), Math.ceil((x1 + pad) * pg.W * k), Math.ceil((y1 + pad) * pg.W * k)];
      const d = act.dirty || r;
      ctx.clearRect(Math.min(d[0], r[0]), Math.min(d[1], r[1]), Math.max(d[2], r[2]) - Math.min(d[0], r[0]), Math.max(d[3], r[3]) - Math.min(d[1], r[1]));
      act.dirty = r;
      drawStroke(ctx, act.s, pg.W, k, act.pred || []);
    });
  }
  function boxDraw() {
    const pg = act.pg, c = pg.liveC, ctx = c.getContext("2d"), k = c.width / pg.W, W = pg.W;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.save(); ctx.scale(k, k); ctx.strokeStyle = "#1d5fd1"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.fillStyle = "rgba(29,95,209,.08)";
    const x = Math.min(act.x0, act.x) * W, y = Math.min(act.y0, act.y) * W, w = Math.abs(act.x - act.x0) * W, hh = Math.abs(act.y - act.y0) * W;
    ctx.fillRect(x, y, w, hh); ctx.strokeRect(x, y, w, hh); ctx.restore();
  }
  // 닿는 부분만 지우기: 쓰는 동안 잉크 층에서 바로 지움(from번째 점부터)
  function eraseDraw(a, from) {
    const pg = a.pg; if (!pg.inkC.width) return;
    const ctx = pg.inkC.getContext("2d"), k = pg.inkC.width / pg.W, W = pg.W, p = a.s.p, lw = a.s.w * W / 1000;
    ctx.save(); ctx.scale(k, k); ctx.globalCompositeOperation = "destination-out"; ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = lw;
    ctx.beginPath();
    if (p.length === 3 || from < 0) { ctx.arc(p[0] * W, p[1] * W, lw / 2, 0, Math.PI * 2); ctx.fill(); }
    else { const j = from * 3; ctx.moveTo(p[j] * W, p[j + 1] * W); for (let q = j + 3; q < p.length; q += 3) ctx.lineTo(p[q] * W, p[q + 1] * W); ctx.stroke(); }
    ctx.restore();
  }
  function erase(pg, x, y) {
    const r = 12 / pg.W;
    const keep = pg.strokes.filter(s => { if (s.t === "er") return true; for (let j = 0; j < s.p.length; j += 3) if (Math.hypot(s.p[j] - x, s.p[j + 1] - y) < r + s.w / 2000) return false; return true; });
    if (keep.length !== pg.strokes.length) { pg.strokes = keep; act.hit = true; redrawInk(pg); }
  }

  // 문제 상자
  function drawBoxes(i) {
    const pg = P[i]; if (!pg) return;
    pg.boxes.innerHTML = problems.filter(p => p.page === i + 1).map(p => {
      const [x, y, w, hh] = p.rect.map(v => v * pg.W);
      return `<div class="pbox pb-${p.status}" style="left:${x}px;top:${y}px;width:${w}px;height:${hh}px"><button class="bchip" data-pid="${p.id}">${p.bookmark ? "★ " : ""}${esc(p.label || "문제")} · ${statusName[p.status]}</button></div>`;
    }).join("");
  }
  pin.addEventListener("click", e => { const b = e.target.closest(".bchip"); if (b) openP(problems.find(p => p.id === b.dataset.pid)); });

  async function capture(i, rect) {
    const pg = P[i];
    if (pg.rendered !== zoom || !pg.pdfC.width) { pg.rendered = 0; await render(i); }
    const k = pg.pdfC.width / pg.W, [x, y, w, hh] = rect.map(v => v * pg.W * k);
    const out = document.createElement("canvas"), s = Math.min(1, 1000 / w);
    out.width = Math.round(w * s); out.height = Math.round(hh * s);
    const ctx = out.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(pg.pdfC, x, y, w, hh, 0, 0, out.width, out.height);
    if (pg.inkC.width) { const k2 = pg.inkC.width / pg.W, [a, b, c, d] = rect.map(v => v * pg.W * k2); ctx.drawImage(pg.inkC, a, b, c, d, 0, 0, out.width, out.height); }
    return out.toDataURL("image/jpeg", .85);
  }
  function openP(p) {
    if (!p) return;
    openProblem(p, {
      recapture: () => capture(p.page - 1, p.rect),
      onClose: async () => { problems = (await db.all("problems")).filter(q => q.bookId === bookId); P.forEach((_, i) => drawBoxes(i)); }
    });
  }

  // 확대
  function setZoom(z, keep = true) {
    z = Math.min(4, Math.max(.4, z));
    const ratioY = pages.scrollTop / Math.max(1, pin.scrollHeight), ratioX = pages.scrollLeft / Math.max(1, pin.scrollWidth);
    zoom = z; layout();
    if (keep) { pages.scrollTop = ratioY * pin.scrollHeight; pages.scrollLeft = ratioX * pin.scrollWidth; }
  }
  pages.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * .003)); }, { passive: false });

  // 현재 쪽
  let lastT;
  const curPage = () => { const mid = pages.getBoundingClientRect().top + pages.clientHeight / 3; for (const pg of P) { const r = pg.el.getBoundingClientRect(); if (r.bottom > mid) return P.indexOf(pg) + 1; } return N; };
  pages.addEventListener("scroll", () => {
    const c = curPage(); if (document.activeElement !== pnum) pnum.value = c;
    clearTimeout(lastT); lastT = setTimeout(() => { book.lastPage = c; db.put("books", book); }, 800);
  }, { passive: true });
  const goPage = n => { const pg = P[Math.min(N, Math.max(1, n)) - 1]; pages.scrollTop = pg.el.offsetTop - 8; };
  pnum.onchange = () => goPage(+pnum.value);

  el.querySelector(".vbar").addEventListener("click", e => {
    const t = e.target.closest("[data-t]")?.dataset.t;
    if (t) { prefs.tool = t; if (t === "pen" || t === "hl") prefs.lastDraw = t; if (t !== "box") savePrefs(); drawBar(); if (t === "box") toast("문제를 상자로 끌어서 지정하세요"); return; }
    const c = e.target.closest("[data-c]")?.dataset.c;
    if (c) { if (prefs.tool === "hl") prefs.hl = c; else prefs.color = c; savePrefs(); drawBar(); return; }
    const pk = e.target.closest(".pk[data-k]")?.dataset.k;
    if (pk) { prefs.pen = pk; savePrefs(); drawBar(); return; }
    const em = e.target.closest(".pk[data-e]")?.dataset.e;
    if (em) { prefs.erase = em; savePrefs(); drawBar(); toast(em === "part" ? "지우개가 닿는 부분만 지웁니다" : "닿은 획을 통째로 지웁니다"); return; }
    const s = e.target.closest("[data-s]")?.dataset.s;
    if (s) { prefs.size = +s; savePrefs(); drawBar(); return; }
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "back") { cleanup(); onBack(); }
    if (a === "undo") undo();
    if (a === "redo") undo(redoS, undoS);
    if (a === "feel") { pickFeel(prefs.feel, { w: prefs.size * 1.6 + .6, c: prefs.color }, v => { prefs.feel = v; savePrefs(); drawBar(); toast(FEELS[v].name + " 느낌으로 씁니다"); }); }
    if (a === "snap") { prefs.snap = !prefs.snap; savePrefs(); drawBar(); toast(prefs.snap ? "펜을 떼지 않고 잠깐 멈추면 직선·원·곡선으로 바꿉니다" : "도형 보정을 껐습니다"); }
    if (a === "penonly") { prefs.penOnly = !prefs.penOnly; savePrefs(); drawBar(); toast(prefs.penOnly ? "펜으로만 씁니다. 손가락은 넘기기" : "손가락으로도 씁니다. 두 손가락으로 넘기기"); }
    if (a === "zi") setZoom(zoom * 1.25);
    if (a === "zo") setZoom(zoom / 1.25);
    if (a === "list") listSheet();
  });
  function listSheet() {
    const list = problems.slice().sort((a, b) => a.page - b.page || a.rect[1] - b.rect[1]);
    const marks = [...(book.bookmarks || []).map(b => ({ page: b.page, html: `<button data-page="${b.page}"><b>🔖 ${b.page}쪽</b></button>` })), ...list.filter(p => p.bookmark).map(p => ({ page: p.page, html: `<button data-pid="${p.id}"><b>★ ${esc(p.label || "문제")}</b><span>${p.page}쪽</span></button>` }))].sort((a, b) => a.page - b.page);
    const s = sheet("이 문제집의 문제", (marks.length ? `<h3 class="sec" style="margin-top:8px">책갈피</h3><ul class="plist">${marks.map(m => `<li>${m.html}</li>`).join("")}</ul><h3 class="sec">문제</h3>` : "") + (list.length ? `<ul class="plist">${list.map(p => `<li><button data-pid="${p.id}"><b>${esc(p.label || "문제")}</b><span>${p.page}쪽</span><span class="st st-${p.status}">${statusName[p.status]}</span><span class="mute">${esc(p.idea || "")}</span></button></li>`).join("")}</ul>` : '<p class="mute">아직 지정한 문제가 없습니다. 문제 위나 빈 곳을 길게 누르면 메뉴가 뜹니다. 도구줄의 ▭ 문제 지정을 누르고 문제를 상자로 감싸세요.</p>'));
    s.body.onclick = e => { const pb = e.target.closest("[data-page]"); if (pb) { s.close(); goPage(+pb.dataset.page); return; } const b = e.target.closest("[data-pid]"); if (!b) return; const p = problems.find(q => q.id === b.dataset.pid); s.close(); goPage(p.page); setTimeout(() => openP(p), 250); };
  }
  const key = e => {
    if (!document.body.contains(el) || e.target.matches("input,textarea")) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? undo(redoS, undoS) : undo(); }
  };
  addEventListener("keydown", key);
  const ro = new ResizeObserver(() => { if (Math.abs(fitW() * zoom - (P[0]?.W || 0)) > 2) setZoom(zoom); });
  function cleanup() { removeEventListener("keydown", key); ro.disconnect(); io.disconnect(); pdf.destroy(); }

  layout(); drawMarks(); ro.observe(pages);
  const start = focusProblem ? focusProblem.page : startPage || book.lastPage || 1;
  requestAnimationFrame(() => { goPage(start); pnum.value = start; if (focusProblem) setTimeout(() => openP(problems.find(p => p.id === focusProblem.id)), 300); });
  return cleanup;
}
