// 문제 한 개의 기록 시트: 상태, 오답 원인, 풀이의 길
import * as db from "./db.js";
import { esc, nodeChip } from "./curr.js";
import { $, $$, h, sheet, ask, nodePicker, toast, fmtDate } from "./ui.js";
import { cleanCrop } from "./pdf.js";

export const STATUS = [["todo", "안 풀었음"], ["right", "맞음"], ["wrong", "틀림"], ["again", "다시 볼 것"]];
export const CAUSES = ["개념을 몰랐음", "아이디어가 안 떠오름", "조건을 놓침", "계산 실수", "문제를 잘못 읽음", "시간 부족"];
export const statusName = Object.fromEntries(STATUS);

export const changed = () => document.dispatchEvent(new CustomEvent("data-changed"));

// 길 사전: 문제들의 단계 + 직접 적은 길을 목표별로 모은다
export async function collectGoals() {
  const [probs, routes] = await Promise.all([db.all("problems"), db.all("routes")]);
  const G = new Map();
  const slot = (goal, route) => {
    const g = goal.trim(), r = route.trim() || "(길 미기록)";
    if (!G.has(g)) G.set(g, new Map());
    const m = G.get(g);
    if (!m.has(r)) m.set(r, { problems: [], manual: [], nodes: new Set(), cues: [] });
    return m.get(r);
  };
  for (const p of probs) for (const s of p.steps || []) {
    if (!s.goal?.trim()) continue;
    const x = slot(s.goal, s.route || "");
    if (!x.problems.includes(p)) x.problems.push(p);
    (s.nodes || []).forEach(n => x.nodes.add(n));
    if (s.cue?.trim()) x.cues.push({ cue: s.cue.trim(), p });
  }
  for (const r of routes) {
    if (!r.goal?.trim()) continue;
    const x = slot(r.goal, r.route || "");
    x.manual.push(r);
    (r.nodes || []).forEach(n => x.nodes.add(n));
  }
  return G;
}

export function newProblem(bookId, page, rect) {
  return { id: db.uid(), bookId, page, rect, label: "", status: "todo", idea: "", steps: [{ goal: "", route: "", cue: "", nodes: [] }], stuck: "", cause: [], memo: "", attempts: [], thumb: "", created: Date.now(), updated: Date.now() };
}

// 시트 열기. ctx.recapture(): 현재 필기를 포함해 그림을 다시 찍는 함수(보기 화면에서만), ctx.goto(): 원문으로 이동
export async function openProblem(p, ctx = {}) {
  const book = await db.get("books", p.bookId);
  const G = await collectGoals();
  let saveT;
  const save = (now) => {
    clearTimeout(saveT);
    const run = async () => { p.updated = Date.now(); await db.put("problems", p); changed(); };
    if (now) return run(); saveT = setTimeout(run, 400);
  };

  const body = h(`<div class="prob">
    <div class="pimg">${p.thumb ? `<img alt="문제 그림" src="${p.thumb}">` : '<div class="mute">그림 없음</div>'}</div>
    <div class="row wrap gap">
      ${ctx.recapture ? '<button class="btn ghost sm" data-a="recap">필기 포함해 다시 찍기</button>' : ""}
      ${ctx.goto ? '<button class="btn ghost sm" data-a="goto">원문 페이지로</button>' : ""}
      <span class="mute small">${esc(book?.name || "문제집 없음")} · ${p.page}쪽</span>
    </div>
    <label class="fld"><span>문제 번호·이름</span><input name="label" value="${esc(p.label)}" placeholder="예: 12번, 예제 3"></label>
    <div class="fld"><span>결과</span><div class="seg" data-k="status">${STATUS.map(([k, v]) => `<button data-v="${k}" aria-pressed="${p.status === k}">${v}</button>`).join("")}</div></div>
    <div class="fld cause" ${p.status === "wrong" || p.status === "again" ? "" : "hidden"}><span>왜 틀렸나 (여러 개 가능)</span><div class="seg multi" data-k="cause">${CAUSES.map(c => `<button data-v="${esc(c)}" aria-pressed="${p.cause.includes(c)}">${esc(c)}</button>`).join("")}</div></div>

    <div class="row wrap gap sechead"><h3 class="sec">풀이의 길</h3><button class="btn ghost sm" data-a="ai">✨ Claude에게 계통도 묻기</button></div>
    <p class="hint">구해야 하는 것에서 거꾸로 적어 보세요. "무엇을 구하려면 → 어떤 길로"를 한 줄씩 쌓으면, 같은 목표를 가진 다른 문제들과 길 사전에서 모입니다.</p>
    <label class="fld"><span>결정적 아이디어 (한 줄)</span><textarea name="idea" rows="2" placeholder="예: 넓이를 두 변과 끼인각으로 바꾸면 각만 구하면 된다">${esc(p.idea)}</textarea></label>
    <ol class="steps"></ol>
    <button class="btn ghost sm addstep">+ 단계 추가</button>
    <label class="fld"><span>막혔던 곳과 뚫은 생각</span><textarea name="stuck" rows="2" placeholder="예: 높이를 직접 못 구해서 막힘 → 각을 알면 높이 = b·sinC">${esc(p.stuck)}</textarea></label>
    <label class="fld"><span>메모</span><textarea name="memo" rows="2">${esc(p.memo)}</textarea></label>

    <h3 class="sec">다시 풀기 기록</h3>
    <div class="row wrap gap att"></div>
    <div class="row gap"><button class="btn ghost sm" data-a="att-ok">오늘 다시 풀어 맞음</button><button class="btn ghost sm" data-a="att-no">오늘 다시 풀어 틀림</button></div>
    <div class="row end top"><button class="btn danger ghost sm" data-a="del">이 문제 기록 지우기</button></div>
    <datalist id="dl-goals">${[...G.keys()].map(g => `<option value="${esc(g)}">`).join("")}</datalist>
  </div>`);

  const stepsEl = $(".steps", body);
  const drawSteps = () => {
    stepsEl.innerHTML = "";
    p.steps.forEach((s, i) => {
      const routes = G.get(s.goal.trim()) ? [...G.get(s.goal.trim()).keys()] : [];
      const li = h(`<li class="step">
        <div class="sgrid">
          <label><span>구할 것</span><input data-f="goal" list="dl-goals" value="${esc(s.goal)}" placeholder="예: 삼각형 넓이"></label>
          <span class="arrow" aria-hidden="true">←</span>
          <label><span>이렇게 (길)</span><input data-f="route" list="dl-r${i}" value="${esc(s.route)}" placeholder="예: ½·a·b·sinC"></label>
          <datalist id="dl-r${i}">${routes.map(r => `<option value="${esc(r)}">`).join("")}</datalist>
        </div>
        <label class="cue"><span>실마리: 문제의 어떤 조건을 보고 이 길을 골랐나</span><input data-f="cue" value="${esc(s.cue || "")}" placeholder="예: 두 변의 길이와 끼인각이 주어짐"></label>
        <div class="pk"></div>
        <div class="row end gap"><button class="ib" data-up aria-label="위로">↑</button><button class="ib" data-rm aria-label="단계 지우기">✕</button></div>
      </li>`);
      $(".pk", li).append(nodePicker(s.nodes, v => { s.nodes = v; save(); }, "쓴 개념 (계통도에서 찾기)"));
      $$("input[data-f]", li).forEach(inp => inp.oninput = () => { s[inp.dataset.f] = inp.value; save(); });
      $("input[data-f=goal]", li).onchange = () => {
        const rs = G.get(s.goal.trim()) ? [...G.get(s.goal.trim()).keys()] : [];
        $(`#dl-r${i}`, li).innerHTML = rs.map(r => `<option value="${esc(r)}">`).join("");
      };
      $("[data-up]", li).onclick = () => { if (i > 0) { [p.steps[i - 1], p.steps[i]] = [p.steps[i], p.steps[i - 1]]; save(); drawSteps(); } };
      $("[data-rm]", li).onclick = () => { p.steps.splice(i, 1); save(); drawSteps(); };
      stepsEl.append(li);
    });
  };
  drawSteps();
  $(".addstep", body).onclick = () => { p.steps.push({ goal: "", route: "", cue: "", nodes: [] }); drawSteps(); $$(".step input[data-f=goal]", body).pop().focus(); };

  const drawAtt = () => { $(".att", body).innerHTML = p.attempts.length ? p.attempts.map(a => `<span class="att-i ${a.ok ? "ok" : "no"}">${fmtDate(a.at)} ${a.ok ? "○" : "✕"}</span>`).join("") : '<span class="mute small">아직 없음</span>'; };
  drawAtt();

  $$("input[name],textarea[name]", body).forEach(el => el.oninput = () => { p[el.name] = el.value; save(); });
  $$(".seg", body).forEach(seg => seg.onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    const k = seg.dataset.k;
    if (seg.classList.contains("multi")) {
      const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", on);
      p[k] = on ? [...p[k], b.dataset.v] : p[k].filter(x => x !== b.dataset.v);
    } else {
      $$("button", seg).forEach(x => x.setAttribute("aria-pressed", x === b)); p[k] = b.dataset.v;
      $(".cause", body).hidden = !(p.status === "wrong" || p.status === "again");
    }
    save();
  });

  const s = sheet(p.label ? `문제 ${p.label}` : "문제 기록", body, { wide: true, onClose: () => { save(true); ctx.onClose?.(); } });
  body.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "recap") { p.thumb = await ctx.recapture(); $(".pimg", body).innerHTML = `<img alt="문제 그림" src="${p.thumb}">`; save(); toast("다시 찍었습니다"); }
    if (a === "goto") { s.close(); ctx.goto(); }
    if (a === "ai") {
      const ai = await import("./ai.js");
      if (!ai.getKey()) return ai.keySheet(() => { if (ai.getKey()) toast("다시 눌러 물어보세요"); });
      const btn = e.target.closest("button"); btn.disabled = true; btn.textContent = "Claude가 보는 중… (10~40초)";
      try {
        let img = ""; try { img = await cleanCrop(p.bookId, p.page, p.rect); } catch (err) {}
        img = img || p.thumb; if (!img) throw new Error("문제 그림이 없습니다");
        const note = [p.label && "문제: " + p.label, book?.name && "문제집: " + book.name, p.idea && "내가 적은 아이디어: " + p.idea].filter(Boolean).join(" / ");
        const r = await ai.askNodes(img, note);
        ai.resultSheet(r, pick => {
          const used = new Set(p.steps.flatMap(x => x.nodes || []));
          const blank = x => !x.goal && !x.route && !x.cue && !(x.nodes || []).length;
          if (pick.steps.length) {
            p.steps = [...p.steps.filter(x => !blank(x)), ...pick.steps.map(x => ({ goal: x.goal, route: x.route, cue: "", nodes: [...x.nodes] }))];
            p.steps.forEach(x => x.nodes.forEach(id => used.add(id)));
          }
          const rest = pick.nodes.filter(id => !used.has(id));
          if (rest.length) {
            const first = p.steps[0];
            if (first && blank(first)) first.nodes = rest; else p.steps.push({ goal: "", route: "", cue: "Claude가 연결한 개념", nodes: rest });
          }
          if (!p.steps.length) p.steps.push({ goal: "", route: "", cue: "", nodes: [] });
          if (pick.idea) { p.idea = p.idea ? p.idea + " / " + pick.idea : pick.idea; $("textarea[name=idea]", body).value = p.idea; }
          drawSteps(); save(true); toast("풀이의 길에 넣었습니다");
        });
      } catch (err) { toast(ai.errText(err)); }
      btn.disabled = false; btn.textContent = "✨ Claude에게 계통도 묻기";
    }
    if (a === "att-ok" || a === "att-no") { p.attempts.push({ at: Date.now(), ok: a === "att-ok" }); if (a === "att-ok" && p.status === "wrong") { /* 상태는 사용자가 정하게 둔다 */ } drawAtt(); save(); }
    if (a === "del") { if (await ask("이 문제의 기록(풀이의 길 포함)을 지웁니다. PDF와 필기는 그대로 남습니다.", "지우기", true)) { clearTimeout(saveT); await db.del("problems", p.id); changed(); s.el.remove(); ctx.onClose?.(); toast("지웠습니다"); } }
  });
  return s;
}

// 카드(오답노트·계통도·길 사전에서 공용)
export function probCard(p, book) {
  const st = p.status;
  return `<button class="pcard" data-pid="${p.id}">
    <div class="pc-img">${p.thumb ? `<img alt="" src="${p.thumb}" loading="lazy">` : ""}</div>
    <div class="pc-meta"><b>${esc(p.label || p.page + "쪽 문제")}</b><span class="st st-${st}">${statusName[st]}</span></div>
    <div class="pc-sub">${esc(book?.name || "")}</div>
    ${p.idea ? `<div class="pc-idea">${esc(p.idea)}</div>` : ""}
    ${(p.cause || []).length ? `<div class="pc-cause">${p.cause.map(esc).join(" · ")}</div>` : ""}
  </button>`;
}
export { nodeChip };
