// 초1~고3 수학 계통도 (프로젝트의 계통도 페이지를 앱 안으로 옮김) + 개념별 문제·길·연구 노트
import * as db from "./db.js";
import { DATA, ST, AR, nodes, by, kids, sIdx, aName, sName, esc } from "./curr.js";
import { $, h, toast } from "./ui.js";
import { collectGoals, openProblem, probCard, changed } from "./problem.js";

const PF = /정당화|증명|추론/;
nodes.forEach(n => n.pf = n.c.some(c => PF.test(DATA.std[c] || "")));
const LABW = 96, COLW = 178, NW = 160, NH = 40, GAP = 8, PAD = 10;
const on = Object.fromEntries(AR.map(a => [a[0], true]));
let sel = "m2_pyth", zoom = innerWidth < 700 ? 0.6 : 0.85, scroll = null, pfOn = false;

export async function renderMap(root, { gotoProblem, focus } = {}) {
  if (focus) sel = focus;
  const [probs, books, notes, G] = await Promise.all([db.all("problems"), db.all("books"), db.all("notes"), collectGoals()]);
  const bk = Object.fromEntries(books.map(b => [b.id, b]));
  const noteBy = Object.fromEntries(notes.map(n => [n.id, n]));
  const useCnt = {};
  probs.forEach(p => new Set((p.steps || []).flatMap(s => s.nodes || [])).forEach(id => useCnt[id] = (useCnt[id] || 0) + 1));

  root.innerHTML = "";
  const el = h(`<div class="mapv">
    <div class="mtools" role="toolbar" aria-label="보기 설정">
      <span class="areas" style="display:contents"></span>
      <button class="chip" data-a="pf" aria-pressed="${pfOn}" title="성취기준에 정당화·증명·추론이 들어 있는 개념만 강조">∴ 증명·정당화</button>
      <span class="sp"></span>
      <input class="mq" type="search" placeholder="개념 찾기 (예: 넓이, 함수)" aria-label="개념 찾기">
      <button class="chip" data-a="zo" aria-label="축소">－</button><span class="zl">100%</span><button class="chip" data-a="zi" aria-label="확대">＋</button><button class="chip" data-a="fit">전체 보기</button>
    </div>
    <div class="legend"><span><i class="lg"></i>선행</span><span><i class="lg d"></i>후속</span><span>∴ 정당화·증명</span><span><i class="cntdot">3</i>그 개념을 쓴 문제 수</span><span>끌어서 이동 · 휠이나 두 손가락으로 확대</span></div>
    <div class="mwrap"><div class="map"><div class="canvas"></div></div><aside class="mpanel" aria-live="polite"></aside></div>
  </div>`);
  root.append(el);
  const cv = $(".canvas", el), map = $(".map", el), panel = $(".mpanel", el), zl = $(".zl", el);
  const closure = (id, next) => { const seen = new Set(), st = [...next(id)]; while (st.length) { const x = st.pop(); if (seen.has(x)) continue; seen.add(x); st.push(...next(x)); } return seen; };
  const pos = {};

  function build() {
    const lanes = AR.filter(a => on[a[0]]);
    let s = `<div class="head"><div class="corner" style="width:${LABW}px"></div>${ST.map(x => `<div class="col" style="width:${COLW}px">${esc(x[1])}<small>${esc(x[2])}</small></div>`).join("")}</div><div style="position:relative">`;
    let y = 0;
    for (const k in pos) delete pos[k];
    for (const [a, name] of lanes) {
      const cnt = ST.map(x => nodes.filter(n => n.s === x[0] && n.a === a).length), rows = Math.max(1, ...cnt), lh = rows * (NH + GAP) + PAD * 2 - GAP;
      s += `<div class="lane" style="--c:var(--${a});height:${lh}px"><div class="lab" style="width:${LABW}px"><span class="labt">${esc(name)}</span></div><div class="area" style="width:${ST.length * COLW}px">`;
      ST.forEach((x, ci) => nodes.filter(n => n.s === x[0] && n.a === a).forEach((n, ri) => {
        const nx = ci * COLW + (COLW - NW) / 2, ny = PAD + ri * (NH + GAP);
        pos[n.id] = { x: LABW + nx, y: y + ny };
        s += `<button class="node${n.pf ? " pf" : ""}" data-id="${n.id}" style="--c:var(--${a});left:${nx}px;top:${ny}px;width:${NW}px;height:${NH}px" title="${esc(n.t)}">${esc(n.t)}${useCnt[n.id] ? `<i class="cntdot">${useCnt[n.id]}</i>` : ""}</button>`;
      }));
      s += "</div></div>"; y += lh + 1;
    }
    s += `<svg class="edges" width="${LABW + ST.length * COLW}" height="${y}"></svg></div>`;
    cv.innerHTML = s; cv.style.width = (LABW + ST.length * COLW) + "px"; cv.style.zoom = zoom;
    cv.classList.toggle("pf-on", pfOn);
    paint();
  }
  function paint() {
    const A = sel ? closure(sel, i => by[i].p) : new Set(), Dd = sel ? closure(sel, i => kids[i]) : new Set();
    cv.classList.toggle("hl", !!sel);
    let p = "", top = "";
    nodes.forEach(n => n.p.forEach(q => {
      const a = pos[q], b = pos[n.id]; if (!a || !b) return;
      let cls = "";
      if (sel && A.has(q) && (A.has(n.id) || n.id === sel)) cls = "up";
      else if (sel && (q === sel || Dd.has(q)) && Dd.has(n.id)) cls = "down";
      let d;
      if (by[q].s === n.s) { const x = a.x - 2, x2 = b.x - 2; d = `M${x} ${a.y + NH / 2} C${x - 26} ${a.y + NH / 2} ${x2 - 26} ${b.y + NH / 2} ${x2} ${b.y + NH / 2}`; }
      else { const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, dx = Math.max(30, (x2 - x1) / 2.2); d = `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`; }
      if (cls) top += `<path class="${cls}" d="${d}"/>`; else p += `<path d="${d}"/>`;
    }));
    $("svg.edges", cv).innerHTML = p + top;
    cv.querySelectorAll(".node").forEach(e => { const id = e.dataset.id; e.classList.toggle("sel", id === sel); e.classList.toggle("anc", A.has(id)); e.classList.toggle("desc", Dd.has(id)); });
    renderPanel(A, Dd);
  }
  const btn = id => { const n = by[id]; return `<button data-go="${id}" style="--c:var(--${n.a})">${esc(n.t)} <small>${esc(sName[n.s])}</small></button>`; };
  function renderPanel(A, Dd) {
    if (!sel) { panel.innerHTML = '<h2>개념을 눌러 보세요</h2><p>개념을 누르면 성취기준, 앞뒤 개념, 그 개념을 쓴 문제와 풀이의 길, 내 연구 노트가 여기에 나옵니다.</p>'; return; }
    const n = by[sel], note = noteBy[sel] || { id: sel, def: "", path: "", proof: "" };
    const anc = [...A].sort((x, y) => sIdx[by[y].s] - sIdx[by[x].s]);
    const groups = []; anc.forEach(i => { const s = by[i].s; let g = groups.find(g => g[0] === s); if (!g) groups.push(g = [s, []]); g[1].push(by[i].t); });
    const used = probs.filter(p => (p.steps || []).some(s => (s.nodes || []).includes(sel)));
    const rts = []; for (const [g, m] of G) for (const [r, x] of m) if (x.nodes.has(sel)) rts.push([g, r]);
    panel.innerHTML = `<div class="meta" style="--c:var(--${n.a})"><span class="tag">${esc(aName[n.a])}</span><span>${esc(sName[n.s])}</span>${n.pf ? "<span>∴ 정당화·증명</span>" : ""}</div>
      <h2>${esc(n.t)}</h2>
      <h3>이 개념을 쓴 문제 ${used.length}개</h3>${used.length ? `<div class="cards mini">${used.map(p => probCard(p, bk[p.bookId])).join("")}</div>` : '<p class="mute small">문제 기록의 풀이의 길에서 이 개념을 고르면 여기에 모입니다.</p>'}
      ${rts.length ? `<h3>이 개념이 들어간 길</h3><ul class="rts">${rts.map(([g, r]) => `<li><b>${esc(g)}</b> ← ${esc(r)}</li>`).join("")}</ul>` : ""}
      <h3>내 연구 노트</h3>
      <label class="fld"><span>정확한 정의</span><textarea data-n="def" rows="3" placeholder="교과서·지도서의 정의를 정확히">${esc(note.def)}</textarea></label>
      <label class="fld"><span>풀이의 길 (이 개념이 문제를 여는 방식)</span><textarea data-n="path" rows="3">${esc(note.path)}</textarea></label>
      <label class="fld"><span>증명·정당화</span><textarea data-n="proof" rows="3">${esc(note.proof)}</textarea></label>
      <h3>성취기준</h3><ul class="std">${n.c.map(c => { const hh = DATA.hae[c]; return `<li><b>[${esc(c)}]</b>${esc(DATA.std[c])}${hh ? `<details><summary>성취기준 해설</summary>${hh.map(esc).join("<br>")}</details>` : ""}</li>`; }).join("")}</ul>
      <h3>바로 앞 개념 ${n.p.length}개</h3><div class="links">${n.p.map(btn).join("") || '<span class="mute small">출발점입니다</span>'}</div>
      <h3>바로 다음 개념 ${kids[sel].length}개</h3><div class="links">${kids[sel].map(btn).join("") || '<span class="mute small">이 지도에서는 끝점입니다</span>'}</div>
      <h3>거슬러 올라가면 (선행 ${A.size}개, 후속 ${Dd.size}개)</h3><ul class="chain">${groups.map(g => `<li><span>${esc(sName[g[0]])}</span><span>${g[1].map(esc).join(" · ")}</span></li>`).join("") || "<li><span></span><span>없음</span></li>"}</ul>`;
    let t;
    panel.querySelectorAll("textarea[data-n]").forEach(ta => ta.oninput = () => {
      note[ta.dataset.n] = ta.value; noteBy[sel] = note; clearTimeout(t);
      t = setTimeout(() => db.put("notes", { ...note, updated: Date.now() }), 400);
    });
  }
  function choose(id, doScroll) {
    sel = id; paint();
    if (doScroll && id && pos[id]) { const p = pos[id]; map.scrollTo({ left: Math.max(0, p.x * zoom - map.clientWidth / 2 + NW * zoom / 2), top: Math.max(0, p.y * zoom - map.clientHeight / 2 + 60), behavior: "smooth" }); }
  }
  cv.addEventListener("click", e => { const b = e.target.closest(".node"); if (b) choose(b.dataset.id === sel ? null : b.dataset.id, false); });
  panel.addEventListener("click", e => {
    const b = e.target.closest("[data-go]");
    if (b) { const id = b.dataset.go; if (!on[by[id].a]) { on[by[id].a] = true; chips(); build(); } return choose(id, true); }
    const c = e.target.closest(".pcard");
    if (c) { const p = probs.find(x => x.id === c.dataset.pid); openProblem(p, { goto: () => gotoProblem(p), onClose: () => { scroll = [map.scrollLeft, map.scrollTop]; renderMap(root, { gotoProblem }); } }); }
  });
  const chips = () => { $(".areas", el).innerHTML = AR.map(a => `<button class="chip" data-ar="${a[0]}" aria-pressed="${on[a[0]]}" style="--c:var(--${a[0]})"><i></i>${esc(a[1])}</button>`).join(""); };
  $(".mtools", el).addEventListener("click", e => {
    const ab = e.target.closest("[data-ar]");
    if (ab) { const a = ab.dataset.ar; on[a] = !on[a]; if (!Object.values(on).some(Boolean)) on[a] = true; if (sel && !on[by[sel].a]) sel = null; chips(); build(); return; }
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "pf") { pfOn = !pfOn; e.target.closest("button").setAttribute("aria-pressed", pfOn); cv.classList.toggle("pf-on", pfOn); }
    if (a === "zi") setZ(zoom * 1.2);
    if (a === "zo") setZ(zoom / 1.2);
    if (a === "fit") { const W = cv.offsetWidth, H = cv.offsetHeight; setZ(Math.min(map.clientWidth / W, map.clientHeight / H) * .98); map.scrollTo(0, 0); }
  });
  function setZ(z, mx, my) {
    z = Math.min(1.5, Math.max(.25, z)); if (mx == null) { mx = map.clientWidth / 2; my = map.clientHeight / 2; }
    const cx = (map.scrollLeft + mx) / zoom, cy = (map.scrollTop + my) / zoom;
    zoom = z; cv.style.zoom = zoom; zl.textContent = Math.round(zoom * 100) + "%";
    map.scrollLeft = cx * zoom - mx; map.scrollTop = cy * zoom - my;
  }
  const rel = e => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  map.addEventListener("wheel", e => { if (e.shiftKey) return; e.preventDefault(); const [mx, my] = rel(e); setZ(zoom * Math.exp(-e.deltaY * .0022), mx, my); }, { passive: false });
  let dg = null, moved = false;
  map.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse" || e.button !== 0) return; dg = { x: e.clientX, y: e.clientY, l: map.scrollLeft, t: map.scrollTop }; moved = false; });
  map.addEventListener("pointermove", e => { if (!dg) return; const dx = e.clientX - dg.x, dy = e.clientY - dg.y; if (!moved && Math.hypot(dx, dy) < 5) return; if (!moved) { moved = true; map.classList.add("drag"); } map.scrollLeft = dg.l - dx; map.scrollTop = dg.t - dy; });
  addEventListener("pointerup", () => { if (!dg) return; dg = null; map.classList.remove("drag"); });
  map.addEventListener("click", e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
  let pin = null;
  const td = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  map.addEventListener("touchstart", e => { if (e.touches.length === 2) { const r = map.getBoundingClientRect(); pin = { d: td(e.touches), z: zoom, mx: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, my: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top }; } }, { passive: true });
  map.addEventListener("touchmove", e => { if (pin && e.touches.length === 2) { e.preventDefault(); setZ(pin.z * td(e.touches) / pin.d, pin.mx, pin.my); } }, { passive: false });
  map.addEventListener("touchend", e => { if (e.touches.length < 2) pin = null; });
  $(".mq", el).addEventListener("input", e => {
    const v = e.target.value.trim(); cv.querySelectorAll(".hit").forEach(x => x.classList.remove("hit")); if (!v) return;
    const hits = nodes.filter(n => pos[n.id] && (n.t.includes(v) || n.c.some(c => (DATA.std[c] || "").includes(v) || c.includes(v))));
    hits.forEach(n => cv.querySelector(`[data-id="${n.id}"]`).classList.add("hit"));
    if (hits[0]) { const p = pos[hits[0].id]; map.scrollTo({ left: Math.max(0, p.x * zoom - 80), top: Math.max(0, p.y * zoom - 20) }); }
  });
  chips(); build(); zl.textContent = Math.round(zoom * 100) + "%";
  if (scroll) { map.scrollLeft = scroll[0]; map.scrollTop = scroll[1]; scroll = null; } else choose(sel, true);
}
