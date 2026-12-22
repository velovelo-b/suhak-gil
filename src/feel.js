// 잉크펜 느낌 고르기: 후보마다 연습 칸에 직접 써 보고 하나를 고른다
import { FEELS, strokeOutline } from "./ink.js";
import { $, $$, h, sheet } from "./ui.js";

export function pickFeel(cur, pen, onPick) {
  const body = h(`<div class="feels">
    <p class="mute small">칸마다 같은 글씨를 써 보고 마음에 드는 걸 고르세요. 고른 뒤에 쓰는 글씨부터 바뀌고, 이미 쓴 글씨는 그대로입니다.</p>
    <div class="fgrid">${Object.entries(FEELS).map(([k, v]) => `<section class="fcard${k === cur ? " on" : ""}" data-v="${k}">
      <header><b>${v.name}</b>${k === cur ? '<span class="tag">지금</span>' : ""}</header>
      <p class="mute small">${v.note}</p>
      <canvas class="fpad"></canvas>
      <div class="row end gap"><button class="btn ghost sm" data-a="clear">지우기</button><button class="btn pri sm" data-a="pick">이걸로</button></div>
    </section>`).join("")}</div>
    <div class="row end"><button class="btn ghost sm" data-a="clearall">모두 지우기</button></div></div>`);
  const s = sheet("잉크펜 느낌 고르기", body, { wide: true });
  const pads = $$(".fcard", body).map(card => pad(card, card.dataset.v, pen));
  requestAnimationFrame(() => pads.forEach(p => p.size()));
  body.addEventListener("click", e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    const card = e.target.closest(".fcard"), p = card && pads.find(x => x.card === card);
    if (a === "clear") p.clear();
    if (a === "clearall") pads.forEach(x => x.clear());
    if (a === "pick") { onPick(card.dataset.v); s.close(); }
  });
}

function pad(card, v, pen) {
  const c = $("canvas", card), ctx = c.getContext("2d"), strokes = [];
  let cur = null, req = 0, k = 1;
  const size = () => { const r = c.getBoundingClientRect(); k = Math.min(devicePixelRatio || 1, 3); c.width = r.width * k; c.height = r.height * k; draw(); };
  const draw = () => {
    req = 0; ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    // 공책 줄
    ctx.strokeStyle = "rgba(120,130,140,.18)"; ctx.lineWidth = 1;
    for (let y = 40; y < c.height / k; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width / k, y); ctx.stroke(); }
    ctx.fillStyle = pen.c;
    for (const st of cur ? [...strokes, cur] : strokes) {
      const o = strokeOutline(st, st.pts, 1000, st !== cur); if (o.length < 3) continue;
      ctx.beginPath(); ctx.moveTo((o[0][0] + o[1][0]) / 2, (o[0][1] + o[1][1]) / 2);
      for (let i = 1; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      ctx.closePath(); ctx.fill();
    }
  };
  const later = () => { if (!req) req = requestAnimationFrame(draw); };
  const at = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  c.addEventListener("pointerdown", e => {
    e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (err) {}
    const sim = e.pointerType !== "pen", [x, y] = at(e);
    cur = { k: "ink", v, w: pen.w, sim: sim ? 1 : undefined, p: [], pts: [[x, y, sim ? .5 : (e.pressure || .5)]] };
    later();
  });
  c.addEventListener("pointermove", e => {
    if (!cur) return;
    for (const ev of (e.getCoalescedEvents?.() || [e])) {
      const [x, y] = at(ev), last = cur.pts[cur.pts.length - 1], ema = FEELS[v].ema;
      const pr = cur.sim ? .5 : last[2] + ((ev.pressure || .5) - last[2]) * ema;
      if (Math.hypot(x - last[0], y - last[1]) >= .25) cur.pts.push([x, y, pr]);
    }
    later();
  });
  const up = () => { if (cur) { strokes.push(cur); cur = null; later(); } };
  c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
  return { card, size, clear: () => { strokes.length = 0; later(); } };
}
