// 오답노트
import * as db from "./db.js";
import { esc, by, nodeChip } from "./curr.js";
import { $, $$, h, sheet, toast, fmtDate } from "./ui.js";
import { CAUSES, openProblem, probCard, changed } from "./problem.js";
import { cleanCrop } from "./pdf.js";

const F = { st: "wrongish", cause: "", book: "", node: "" };

export async function renderWrong(root, { gotoProblem }) {
  const [probs, books] = await Promise.all([db.all("problems"), db.all("books")]);
  const bk = Object.fromEntries(books.map(b => [b.id, b]));
  const usedNodes = [...new Set(probs.flatMap(p => (p.steps || []).flatMap(s => s.nodes || [])))].filter(id => by[id]);
  const pass = p => (F.st === "all" || (F.st === "wrongish" ? (p.status === "wrong" || p.status === "again") : p.status === F.st))
    && (!F.cause || (p.cause || []).includes(F.cause)) && (!F.book || p.bookId === F.book)
    && (!F.node || (p.steps || []).some(s => (s.nodes || []).includes(F.node)));
  const lastAt = p => p.attempts?.length ? p.attempts[p.attempts.length - 1].at : 0;
  const list = probs.filter(pass).sort((a, b) => lastAt(a) - lastAt(b) || b.updated - a.updated);

  root.innerHTML = "";
  const el = h(`<div class="wrong page">
    <header class="phead"><div><h1>오답노트</h1><p class="lede">틀렸거나 다시 볼 문제가 모입니다. 오래 안 본 문제가 앞에 옵니다. <em>다시 풀기</em>는 필기를 지운 원본 문제를 꺼내 줍니다.</p></div></header>
    <div class="filters">
      <div class="seg" data-k="st">${[["wrongish", "틀림+다시 볼 것"], ["wrong", "틀림"], ["again", "다시 볼 것"], ["right", "맞음"], ["all", "전체"]].map(([k, v]) => `<button data-v="${k}" aria-pressed="${F.st === k}">${v}</button>`).join("")}</div>
      <select data-k="cause" aria-label="원인"><option value="">원인 전체</option>${CAUSES.map(c => `<option ${F.cause === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
      <select data-k="book" aria-label="문제집"><option value="">문제집 전체</option>${books.map(b => `<option value="${b.id}" ${F.book === b.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select>
      <select data-k="node" aria-label="개념"><option value="">개념 전체</option>${usedNodes.map(id => `<option value="${id}" ${F.node === id ? "selected" : ""}>${esc(by[id].t)}</option>`).join("")}</select>
    </div>
    <div class="stats">${statLine(probs)}</div>
    <div class="cards">${list.length ? list.map(p => `<div class="cwrap">${probCard(p, bk[p.bookId])}<div class="cfoot"><span class="mute small">${p.attempts?.length ? "마지막 " + fmtDate(lastAt(p)) + (p.attempts.at(-1).ok ? " ○" : " ✕") : "다시 푼 적 없음"}</span><button class="btn ghost sm" data-retry="${p.id}">다시 풀기</button></div></div>`).join("")
      : '<div class="empty"><b>해당하는 문제가 없습니다</b><p>문제집에서 문제를 상자로 지정하고 결과를 <em>틀림</em>이나 <em>다시 볼 것</em>으로 두면 여기에 모입니다.</p></div>'}</div>
  </div>`);
  root.append(el);
  const rerender = () => renderWrong(root, { gotoProblem });
  $(".seg", el).onclick = e => { const b = e.target.closest("button"); if (b) { F.st = b.dataset.v; rerender(); } };
  $$("select", el).forEach(s => s.onchange = () => { F[s.dataset.k] = s.value; rerender(); });
  el.addEventListener("click", e => {
    const r = e.target.closest("[data-retry]");
    if (r) return retry(probs.find(p => p.id === r.dataset.retry), rerender);
    const c = e.target.closest(".pcard");
    if (c) { const p = probs.find(x => x.id === c.dataset.pid); openProblem(p, { goto: () => gotoProblem(p), onClose: rerender }); }
  });
}

function statLine(probs) {
  const w = probs.filter(p => p.status === "wrong").length, a = probs.filter(p => p.status === "again").length;
  const cc = CAUSES.map(c => [c, probs.filter(p => (p.status === "wrong" || p.status === "again") && (p.cause || []).includes(c)).length]).filter(x => x[1]).sort((x, y) => y[1] - x[1]);
  const max = cc[0]?.[1] || 1;
  return `<div class="nums"><span><b>${w}</b> 틀림</span><span><b>${a}</b> 다시 볼 것</span><span><b>${probs.length}</b> 기록한 문제</span></div>` +
    (cc.length ? `<div class="bars" aria-label="오답 원인">${cc.map(([c, n]) => `<div class="bar"><span>${esc(c)}</span><i style="width:${n / max * 100}%"></i><b>${n}</b></div>`).join("")}</div>` : "");
}

// 다시 풀기: 깨끗한 원본 + 빈 연습장
async function retry(p, done) {
  const body = h(`<div class="retry"><div class="rimg"><div class="loading">원본 문제 불러오는 중…</div></div>
    <div class="rpad"><canvas></canvas><div class="rtools"><button class="btn ghost sm" data-a="clear">연습장 비우기</button><span class="mute small">펜이나 손가락으로 풀어 보세요. 연습장 필기는 저장되지 않습니다.</span></div></div>
    <details class="rhint"><summary>막히면: 내가 적어 둔 풀이의 길 보기</summary>
      ${p.idea ? `<p><b>결정적 아이디어</b> ${esc(p.idea)}</p>` : ""}
      <ol>${(p.steps || []).filter(s => s.goal || s.route).map(s => `<li><b>${esc(s.goal)}</b> ← ${esc(s.route)}${s.cue ? `<br><span class="mute small">실마리: ${esc(s.cue)}</span>` : ""}<div>${(s.nodes || []).map(n => nodeChip(n)).join("")}</div></li>`).join("")}</ol>
      ${p.stuck ? `<p><b>막혔던 곳</b> ${esc(p.stuck)}</p>` : ""}
    </details>
    <div class="row end gap"><button class="btn ghost" data-a="no">이번에도 틀림</button><button class="btn pri" data-a="ok">이번엔 맞음</button></div></div>`);
  const s = sheet(`다시 풀기 · ${p.label || ""}`, body, { wide: true, onClose: done });
  cleanCrop(p.bookId, p.page, p.rect).then(u => { $(".rimg", body).innerHTML = u ? `<img alt="원본 문제" src="${u}">` : (p.thumb ? `<img alt="문제" src="${p.thumb}">` : "원본 PDF가 없습니다"); }).catch(() => { $(".rimg", body).innerHTML = p.thumb ? `<img alt="문제" src="${p.thumb}">` : ""; });
  const c = $("canvas", body);
  requestAnimationFrame(() => pad(c));
  body.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "clear") pad(c);
    if (a === "ok" || a === "no") {
      p.attempts = [...(p.attempts || []), { at: Date.now(), ok: a === "ok" }];
      if (a === "ok" && p.attempts.slice(-2).every(x => x.ok) && p.attempts.length >= 2) { p.status = "right"; toast("두 번 연속 맞아서 맞음으로 옮겼습니다"); }
      else if (a === "no") p.status = "wrong";
      else toast("기록했습니다. 한 번 더 맞으면 오답노트에서 빠집니다");
      p.updated = Date.now(); await db.put("problems", p); changed(); s.close();
    }
  });
}
function pad(c) {
  const r = c.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2.5);
  c.width = r.width * k; c.height = r.height * k;
  const ctx = c.getContext("2d"); ctx.scale(k, k); ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = "#1b1f24";
  let last = null;
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); last = [e.offsetX, e.offsetY]; };
  c.onpointermove = e => {
    if (!last) return;
    for (const ev of (e.getCoalescedEvents?.() || [e])) {
      ctx.lineWidth = 1.2 + 2 * (ev.pressure || .5); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(ev.offsetX, ev.offsetY); ctx.stroke(); last = [ev.offsetX, ev.offsetY];
    }
  };
  c.onpointerup = c.onpointercancel = () => last = null;
}
