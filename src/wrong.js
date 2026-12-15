// 오답노트
import * as db from "./db.js";
import { esc, by, nodeChip } from "./curr.js";
import { $, $$, h, sheet, toast, fmtDate } from "./ui.js";
import { CAUSES, openProblem, probCard, changed } from "./problem.js";
import { cleanCrop } from "./pdf.js";
import * as rv from "./review.js";

const F = { st: "wrongish", cause: "", book: "", node: "" };

export async function renderWrong(root, { gotoProblem }) {
  const [probs, books] = await Promise.all([db.all("problems"), db.all("books")]);
  const R = await rv.today(probs);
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
    ${reviewPanel(R, bk)}
    <div class="stats">${statLine(probs)}</div>
    <div class="cards">${list.length ? list.map(p => `<div class="cwrap">${probCard(p, bk[p.bookId])}<div class="cfoot"><span class="mute small">${p.attempts?.length ? "마지막 " + fmtDate(lastAt(p)) + (p.attempts.at(-1).ok ? " ○" : " ✕") : "다시 푼 적 없음"}${p.rv ? ` · 다음 복습 ${p.rv.due <= R.day ? "<b>오늘</b>" : rv.dayLabel(p.rv.due)}` : ""}</span><button class="btn ghost sm" data-retry="${p.id}">다시 풀기</button></div></div>`).join("")
      : '<div class="empty"><b>해당하는 문제가 없습니다</b><p>문제집에서 문제를 상자로 지정하고 결과를 <em>틀림</em>이나 <em>다시 볼 것</em>으로 두면 여기에 모입니다.</p></div>'}</div>
  </div>`);
  root.append(el);
  const rerender = () => { rv.badge(); return renderWrong(root, { gotoProblem }); };
  // 오늘의 복습: 안 푼 문제를 차례로
  const runReview = () => {
    const next = R.list.find(p => !R.done[p.id]);
    if (!next) return rerender();
    const n = R.list.filter(p => R.done[p.id]).length + 1;
    retry(next, rerender, { step: `오늘의 복습 ${n}/${R.list.length}`, onGraded: g => { R.done[next.id] = g; }, next: runReview });
  };
  $(".seg", el).onclick = e => { const b = e.target.closest("button"); if (b) { F.st = b.dataset.v; rerender(); } };
  $$("select", el).forEach(s => s.onchange = () => { F[s.dataset.k] = s.value; rerender(); });
  el.addEventListener("click", e => {
    const ra = e.target.closest("[data-rv]")?.dataset.rv;
    if (ra === "start") return runReview();
    if (ra === "more") return rv.addMore(probs, 3).then(k => { toast(k ? `${k}문제를 더 넣었습니다` : "더 넣을 오답이 없습니다"); rerender(); });
    if (ra === "set") return settings(rerender);
    if (ra === "one") return retry(probs.find(p => p.id === e.target.closest("[data-pid]").dataset.pid), rerender);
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
async function retry(p, done, opt = {}) {
  const body = h(`<div class="retry"><div class="rimg"><div class="loading">원본 문제 불러오는 중…</div></div>
    <div class="rpad"><canvas></canvas><div class="rtools"><button class="btn ghost sm" data-a="clear">연습장 비우기</button><span class="mute small">펜이나 손가락으로 풀어 보세요. 연습장 필기는 저장되지 않습니다.</span></div></div>
    <details class="rhint"><summary>막히면: 내가 적어 둔 풀이의 길 보기</summary>
      ${p.idea ? `<p><b>결정적 아이디어</b> ${esc(p.idea)}</p>` : ""}
      <ol>${(p.steps || []).filter(s => s.goal || s.route).map(s => `<li><b>${esc(s.goal)}</b> ← ${esc(s.route)}${s.cue ? `<br><span class="mute small">실마리: ${esc(s.cue)}</span>` : ""}<div>${(s.nodes || []).map(n => nodeChip(n)).join("")}</div></li>`).join("")}</ol>
      ${p.stuck ? `<p><b>막혔던 곳</b> ${esc(p.stuck)}</p>` : ""}
    </details>
    <div class="row end gap grades"><button class="btn ghost" data-a="no">틀림</button><button class="btn ghost" data-a="hard">헷갈렸지만 맞음</button><button class="btn pri" data-a="ok">확실히 맞음</button></div></div>`);
  let going = false;
  const s = sheet(`${opt.step || "다시 풀기"} · ${p.label || p.page + "쪽"}`, body, { wide: true, onClose: () => { if (!going) done(); } });
  cleanCrop(p.bookId, p.page, p.rect).then(u => { $(".rimg", body).innerHTML = u ? `<img alt="원본 문제" src="${u}">` : (p.thumb ? `<img alt="문제" src="${p.thumb}">` : "원본 PDF가 없습니다"); }).catch(() => { $(".rimg", body).innerHTML = p.thumb ? `<img alt="문제" src="${p.thumb}">` : ""; });
  const c = $("canvas", body);
  requestAnimationFrame(() => pad(c));
  body.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "clear") pad(c);
    if (a === "ok" || a === "no" || a === "hard") {
      const msg = await rv.grade(p, a); changed(); toast(msg);
      opt.onGraded?.(a);
      if (opt.next) { going = true; s.close(); opt.next(); } else s.close();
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

function reviewPanel(R, bk) {
  const doneN = R.list.filter(p => R.done[p.id]).length, all = R.list.length;
  const mark = { no: "✕", hard: "△", ok: "○" };
  const head = `<div class="rvh"><div><h2>오늘의 복습</h2><span class="mute small">${rv.PRESETS[R.cfg.preset].name} 간격 ${rv.PRESETS[R.cfg.preset].iv.join("·")}일 · 하루 ${R.cfg.perDay}문제</span></div><button class="ib" data-rv="set" aria-label="복습 설정">⚙</button></div>`;
  if (!all) return `<section class="review">${head}<p class="rvempty">오늘 복습할 문제가 없습니다.${R.nextDay ? ` 다음 복습은 <b>${rv.dayLabel(R.nextDay)}</b>, ${R.nextCount}문제.` : " 오답이 생기면 다음 날부터 나옵니다."}</p>${R.upcoming.length ? '<div class="row"><button class="btn ghost sm" data-rv="more">미리 3문제 풀기</button></div>' : ""}</section>`;
  return `<section class="review">${head}
    <div class="rvbar"><i style="width:${doneN / all * 100}%"></i></div>
    <div class="rvlist">${R.list.map(p => `<button class="rvi${R.done[p.id] ? " done" : ""}" data-rv="one" data-pid="${p.id}">${p.thumb ? `<img alt="" src="${p.thumb}">` : `<span class="rvt">${esc(p.label || p.page + "쪽")}</span>`}<em>${R.done[p.id] ? mark[R.done[p.id]] : rv.PRESETS[R.cfg.preset].iv[p.rv?.box || 0] + "일 간격"}</em></button>`).join("")}</div>
    <div class="row gap">${doneN < all ? `<button class="btn pri" data-rv="start">${doneN ? "이어서 풀기" : "시작하기"} (${all - doneN}문제 남음)</button>` : '<b class="rvok">오늘 복습 끝!</b>'}${doneN === all && (R.left || R.upcoming.length) ? '<button class="btn ghost sm" data-rv="more">3문제 더</button>' : ""}${R.left ? `<span class="mute small">밀린 복습 ${R.left}문제가 더 있습니다</span>` : ""}</div>
  </section>`;
}

async function settings(done) {
  const c = await rv.getCfg();
  const body = h(`<div class="rvset">
    <div class="fld"><span>하루에 풀 문제 수</span><div class="seg" data-k="perDay">${[3, 5, 7, 10].map(n => `<button data-v="${n}" aria-pressed="${c.perDay === n}">${n}문제</button>`).join("")}</div></div>
    <div class="fld"><span>복습 간격 (맞힐 때마다 다음 간격으로, 틀리면 처음부터)</span><div class="seg col" data-k="preset">${Object.entries(rv.PRESETS).map(([k, v]) => `<button data-v="${k}" aria-pressed="${c.preset === k}"><b>${v.name}</b> ${v.iv.join(" → ")}일 <small>${v.note}</small></button>`).join("")}</div></div>
    <div class="fld"><span>단원 섞기</span><div class="seg" data-k="mix"><button data-v="1" aria-pressed="${c.mix}">섞기</button><button data-v="0" aria-pressed="${!c.mix}">섞지 않기</button></div></div>
    <p class="mute small">마지막 간격에서도 맞히면 '맞음'으로 옮겨져 오답노트를 졸업합니다. 바꾼 설정은 오늘 세트를 새로 고릅니다(이미 푼 기록은 그대로).</p>
    <div class="row end"><button class="btn pri" data-a="save">저장</button></div></div>`);
  const s = sheet("복습 설정", body, { onClose: done });
  body.addEventListener("click", async e => {
    const b = e.target.closest(".seg button");
    if (b) { const seg = b.parentElement, k = seg.dataset.k; $$("button", seg).forEach(x => x.setAttribute("aria-pressed", x === b)); c[k] = k === "perDay" ? +b.dataset.v : k === "mix" ? b.dataset.v === "1" : b.dataset.v; }
    if (e.target.closest("[data-a=save]")) { await rv.setCfg(c); toast("복습 설정을 저장했습니다"); s.close(); }
  });
}
