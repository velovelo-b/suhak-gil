// 길 사전: "무엇을 구하려면 → 어떤 길들이 있나"를 문제 기록에서 모아 보여 준다
import * as db from "./db.js";
import { esc, by, nodeChip } from "./curr.js";
import { $, h, sheet, ask, nodePicker, toast } from "./ui.js";
import { collectGoals, openProblem, probCard, changed } from "./problem.js";

const SEED = [
  ["½ × 밑변 × 높이", ["e56_area2"], "높이를 알 때. 높이가 안 보이면 피타고라스 정리나 삼각비로 높이를 만든다."],
  ["½ab·sinC (두 변과 끼인각)", ["m3_trig", "al_law"], "중3 삼각비에서 처음 나온다. 끼인각이 둔각이면 sin(180°−C)를 쓴다."],
  ["세 변 → 코사인법칙으로 cosC → sinC → ½ab·sinC", ["al_law", "al_trigfn"], "세 변만 주어졌을 때 각을 만들어 내는 길."],
  ["넓이의 비: 높이가 같으면 밑변의 비, 닮음이면 닮음비의 제곱", ["m2_similar"], "넓이를 직접 구하지 않고 다른 넓이와 비교하는 길."],
  ["좌표: 꼭짓점 좌표로 넓이 (사다리꼴로 쪼개기·신발끈)", ["m1_coord"], "신발끈 공식은 교육과정 밖. 사다리꼴로 쪼개 빼는 방법은 교육과정 안."],
  ["벡터: ½√(|a|²|b|² − (a·b)²)", ["g_dot"], "내적으로 cos을 구하는 길과 같은 생각."]
];
export async function seed() {
  try {
    if (await db.get("meta", "seeded")) return;
    for (const [route, nodes, note] of SEED) await db.put("routes", { id: db.uid(), goal: "삼각형의 넓이", route, nodes, note: "예시 · " + note, created: Date.now() });
    await db.put("meta", { key: "seeded", at: Date.now() });
  } catch (e) {}
}

let sel = null, mode = "goals", q = "";
export async function renderPaths(root, { gotoProblem }) {
  const G = await collectGoals();
  const books = Object.fromEntries((await db.all("books")).map(b => [b.id, b]));
  const goals = [...G.entries()].map(([g, m]) => ({ g, m, nR: m.size, nP: new Set([...m.values()].flatMap(x => x.problems.map(p => p.id))).size }))
    .sort((a, b) => b.nP - a.nP || b.nR - a.nR || a.g.localeCompare(b.g, "ko"));
  if (!sel || !G.has(sel)) sel = goals[0]?.g || null;
  const probs = await db.all("problems");

  root.innerHTML = "";
  const el = h(`<div class="paths page">
    <header class="phead"><div><h1>풀이의 길</h1><p class="lede">문제마다 적은 "구할 것 ← 길"이 목표별로 모입니다. 같은 목표에 어떤 길들이 있는지, 어떤 조건(실마리)을 보면 그 길을 고르는지가 쌓입니다.</p></div>
      <div class="seg" data-k="mode"><button data-v="goals" aria-pressed="${mode === "goals"}">목표별 길</button><button data-v="ideas" aria-pressed="${mode === "ideas"}">결정적 아이디어 모음</button></div></header>
    <div class="pbody"></div></div>`);
  root.append(el);
  const pb = $(".pbody", el);
  const rerender = () => renderPaths(root, { gotoProblem });
  $(".seg", el).onclick = e => { const b = e.target.closest("button"); if (b) { mode = b.dataset.v; rerender(); } };

  if (mode === "ideas") {
    const list = probs.filter(p => p.idea?.trim()).sort((a, b) => b.updated - a.updated);
    pb.innerHTML = list.length ? `<ul class="ideas">${list.map(p => `<li><button data-pid="${p.id}"><span class="iq">${esc(p.idea)}</span><span class="mute small">${esc(books[p.bookId]?.name || "")} · ${esc(p.label || p.page + "쪽")}</span><span>${[...new Set((p.steps || []).flatMap(s => s.nodes || []))].map(n => nodeChip(n)).join("")}</span></button></li>`).join("")}</ul>`
      : '<div class="empty"><b>아직 적은 아이디어가 없습니다</b><p>문제 기록에서 "결정적 아이디어"를 한 줄 적으면 여기에 모입니다.</p></div>';
    pb.onclick = e => { const b = e.target.closest("[data-pid]"); if (b) { const p = probs.find(x => x.id === b.dataset.pid); openProblem(p, { goto: () => gotoProblem(p), onClose: rerender }); } };
    return;
  }

  pb.classList.add("two");
  pb.innerHTML = `<nav class="glist"><input type="search" placeholder="목표 찾기" value="${esc(q)}" aria-label="목표 찾기"><ul></ul><button class="btn ghost sm addgoal">+ 새 목표</button></nav><section class="gdetail"></section>`;
  const ul = $(".glist ul", pb), gd = $(".gdetail", pb);
  const drawList = () => {
    ul.innerHTML = goals.filter(x => !q || x.g.includes(q)).map(x => `<li><button data-g="${esc(x.g)}" aria-current="${x.g === sel}"><span>${esc(x.g)}</span><small>길 ${x.nR} · 문제 ${x.nP}</small></button></li>`).join("") || '<li class="mute small">목표가 없습니다</li>';
  };
  drawList();
  $(".glist input", pb).oninput = e => { q = e.target.value.trim(); drawList(); };
  ul.onclick = e => { const b = e.target.closest("[data-g]"); if (b) { sel = b.dataset.g; rerender(); } };
  $(".addgoal", pb).onclick = () => editRoute({ goal: "", route: "", note: "", nodes: [] }, rerender);

  if (!sel) { gd.innerHTML = '<div class="empty"><b>아직 길이 없습니다</b><p>문제 기록의 풀이의 길에 "구할 것"과 "길"을 적거나, 왼쪽 아래 <em>새 목표</em>로 직접 적어 보세요.</p></div>'; return; }
  const m = G.get(sel);
  const routes = [...m.entries()].sort((a, b) => b[1].problems.length - a[1].problems.length);
  gd.innerHTML = `<div class="ghead"><h2>${esc(sel)}</h2><span class="mute">을(를) 구하는 길 ${routes.length}가지</span><button class="btn ghost sm" data-a="add">+ 길 추가</button></div>
    ${routes.map(([r, x], i) => `<article class="route">
      <header><span class="rn">${i + 1}</span><h3>${esc(r)}</h3><span class="mute small">문제 ${x.problems.length}개</span></header>
      ${x.nodes.size ? `<div class="rnodes">${[...x.nodes].filter(n => by[n]).map(n => nodeChip(n)).join("")}</div>` : ""}
      ${x.manual.map(mr => `<div class="rnote">${esc(mr.note || "")}<button class="lnk" data-edit="${mr.id}">고치기</button></div>`).join("")}
      ${x.cues.length ? `<div class="cues"><b>이럴 때 이 길:</b><ul>${x.cues.map(c => `<li>${esc(c.cue)} <span class="mute small">(${esc(c.p.label || c.p.page + "쪽")})</span></li>`).join("")}</ul></div>` : ""}
      ${x.problems.length ? `<div class="cards mini">${x.problems.map(p => probCard(p, books[p.bookId])).join("")}</div>` : ""}
    </article>`).join("")}`;
  gd.onclick = e => {
    const c = e.target.closest(".pcard");
    if (c) { const p = probs.find(x => x.id === c.dataset.pid); return openProblem(p, { goto: () => gotoProblem(p), onClose: rerender }); }
    if (e.target.closest("[data-a=add]")) return editRoute({ goal: sel, route: "", note: "", nodes: [] }, rerender);
    const ed = e.target.closest("[data-edit]");
    if (ed) db.get("routes", ed.dataset.edit).then(r => editRoute(r, rerender));
  };
}

function editRoute(r, done) {
  const isNew = !r.id;
  const body = h(`<div class="form">
    <label class="fld"><span>구할 것 (목표)</span><input name="goal" value="${esc(r.goal)}" placeholder="예: 삼각형의 넓이, 이차방정식의 근, 최댓값"></label>
    <label class="fld"><span>길</span><input name="route" value="${esc(r.route)}" placeholder="예: ½ab·sinC"></label>
    <label class="fld"><span>언제 쓰나·주의할 점</span><textarea name="note" rows="3">${esc(r.note)}</textarea></label>
    <div class="fld"><span>이 길에 쓰는 개념</span><div class="pk"></div></div>
    <div class="row gap end">${isNew ? "" : '<button class="btn danger ghost" data-a="del">지우기</button>'}<button class="btn pri" data-a="save">저장</button></div></div>`);
  $(".pk", body).append(nodePicker(r.nodes = r.nodes || [], v => r.nodes = v));
  const s = sheet(isNew ? "길 적기" : "길 고치기", body);
  body.onclick = async e => {
    const a = e.target.closest("[data-a]")?.dataset.a;
    if (a === "save") {
      for (const k of ["goal", "route", "note"]) r[k] = $(`[name=${k}]`, body).value.trim();
      if (!r.goal) return toast("구할 것을 적어 주세요");
      r.id ||= db.uid(); r.created ||= Date.now(); sel = r.goal;
      await db.put("routes", r); changed(); s.close(); done();
    }
    if (a === "del" && await ask("이 길 메모를 지웁니다. 문제 기록은 그대로입니다.", "지우기", true)) { await db.del("routes", r.id); changed(); s.close(); done(); }
  };
}
