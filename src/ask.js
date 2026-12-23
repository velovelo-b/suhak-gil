// Claude에게 계통도 묻기: 질문 글·답 형식·결과 고르기 (API 키 방식과 채팅 방식이 함께 씀)
import { nodes, by, sName, aName, esc, nodeChip } from "./curr.js";
import { $, $$, h, sheet, toast } from "./ui.js";
import { canSend, sendFiles, download } from "./files.js";

const CATALOG = nodes.map(n => `${n.id} | ${sName[n.s]} | ${aName[n.a]} | ${n.t} | 선행: ${n.p.join(",") || "-"}`).join("\n");
export const GUIDE = `당신은 한국 2022 개정 수학과 교육과정에 밝은 수학 교사의 연구 조수입니다. 교사가 문제 그림을 보내면, 그 문제를 풀 때 실제로 쓰는 개념을 아래 '계통도 개념 목록'에서 골라 연결합니다.

규칙
- 개념은 반드시 목록의 id로만 고릅니다. 목록에 없는 id를 만들지 마세요.
- role "핵심": 이 문제를 푸는 데 직접 쓰는 개념(보통 1~4개). role "선행": 핵심 개념을 쓰려면 이미 알고 있어야 하는, 학생이 막히기 쉬운 아래 단계 개념(0~4개).
- why: 그 개념이 이 문제의 어느 대목에서 왜 필요한지 한 문장.
- idea: 이 문제가 풀릴 수밖에 없게 만드는 결정적 아이디어 한 줄.
- steps: 구해야 하는 것에서 거꾸로, "무엇을 구하려면(goal) ← 어떤 길로(route)"를 2~5줄. 각 줄에 쓰인 개념 id를 nodes에.
- 그림이 흐리거나 문제가 잘려 판단이 어려우면 summary에 그렇다고 쓰고, 확실한 것만 고릅니다.
- 모든 글은 한국어로, 교사가 수업 연구 노트에 바로 옮길 수 있게 짧게 씁니다.

계통도 개념 목록 (id | 학년·과목 | 영역 | 개념 | 선행 개념 id)
${CATALOG}`;
export const SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary", "nodes", "idea", "steps"],
  properties: {
    summary: { type: "string" },
    nodes: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "role", "why"], properties: { id: { type: "string" }, role: { type: "string", enum: ["핵심", "선행"] }, why: { type: "string" } } } },
    idea: { type: "string" },
    steps: { type: "array", items: { type: "object", additionalProperties: false, required: ["goal", "route", "nodes"], properties: { goal: { type: "string" }, route: { type: "string" }, nodes: { type: "array", items: { type: "string" } } } } }
  }
};

// 받은 답 정리: 목록에 없는 id는 버림
export function normalize(out) {
  if (!out || typeof out !== "object" || !Array.isArray(out.nodes)) throw new Error("답에서 개념 목록을 찾지 못했습니다");
  return {
    summary: String(out.summary || ""), idea: String(out.idea || ""),
    nodes: out.nodes.filter(n => n && by[n.id]).map(n => ({ id: n.id, role: n.role === "선행" ? "선행" : "핵심", why: String(n.why || "") })),
    steps: (Array.isArray(out.steps) ? out.steps : []).map(x => ({ goal: String(x.goal || ""), route: String(x.route || ""), nodes: (x.nodes || []).filter(id => by[id]) }))
  };
}

// 채팅 답 붙여 넣기: 코드 블록이나 앞뒤 말이 섞여 있어도 JSON 부분만 꺼냄
export function parsePasted(text) {
  const t = String(text || "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  let body = fence ? fence[1] : t;
  const a = body.indexOf("{"), b = body.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("붙여 넣은 글에서 { } 형식의 답을 찾지 못했습니다");
  return normalize(JSON.parse(body.slice(a, b + 1)));
}

// 채팅에 그대로 붙여 넣을 질문 전체
export function chatPrompt(note) {
  return `${GUIDE}

---
함께 보낸 그림의 문제에 계통도 개념을 연결해 주세요.${note ? "\n교사 메모: " + note : ""}

답은 설명 없이 아래 형식의 JSON 하나만, \`\`\`json 코드 블록 하나에 담아 주세요.
{"summary": "문제 한 줄 요약", "nodes": [{"id": "목록의 id", "role": "핵심 또는 선행", "why": "한 문장"}], "idea": "결정적 아이디어 한 줄", "steps": [{"goal": "구할 것", "route": "길", "nodes": ["id"]}]}`;
}

// 결과를 보여 주고, 고른 것만 풀이의 길에 넣는다
// 고른 제안을 문제 기록(p)에 넣기: 빈 단계는 바꾸고, 남은 개념은 첫 빈 단계나 새 단계에
export function applyPick(p, pick) {
  p.steps = p.steps || [];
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
  if (pick.idea) p.idea = p.idea ? p.idea + " / " + pick.idea : pick.idea;
  return p;
}

export function resultSheet(r, apply, { title = "Claude의 계통도 연결", onDone, skip = false, retry } = {}) {
  const body = h(`<div class="aires">
    ${r.summary ? `<p class="mute">${esc(r.summary)}</p>` : ""}
    <h3 class="sec">연결할 개념</h3>
    <div class="ainodes">${r.nodes.map((n, i) => `<label class="ain"><input type="checkbox" data-i="${i}" ${n.role === "핵심" ? "checked" : ""}><span class="tag">${n.role}</span>${nodeChip(n.id)}<span class="small">${esc(n.why)}</span></label>`).join("") || '<p class="mute">목록에서 맞는 개념을 찾지 못했습니다.</p>'}</div>
    ${r.idea ? `<h3 class="sec">결정적 아이디어 제안</h3><label class="ain"><input type="checkbox" data-k="idea"><span>${esc(r.idea)}</span></label>` : ""}
    ${r.steps.length ? `<h3 class="sec">풀이의 길 제안</h3><label class="ain"><input type="checkbox" data-k="steps"><ol>${r.steps.map(s => `<li><b>${esc(s.goal)}</b> ← ${esc(s.route)}<div>${s.nodes.map(id => nodeChip(id)).join("")}</div></li>`).join("")}</ol></label>` : ""}
    <p class="mute small">Claude의 제안입니다. 맞는지 보고 고른 것만 넣으세요. 넣은 뒤에도 기록 창에서 고칠 수 있습니다.</p>
    ${r.model ? `<p class="mute small">답한 모델: ${r.model === "opus" ? "Opus 5.6" : "Sonnet 5.6"}</p>` : ""}
    <div class="row end gap">${retry && r.model !== "opus" ? '<button class="btn ghost" data-a="retry">Opus로 다시 묻기</button>' : ""}${skip ? '<button class="btn ghost" data-a="skip">이 문제 건너뛰기</button>' : ""}<button class="btn pri" data-a="apply">고른 것 넣기</button></div></div>`);
  const s = sheet(title, body, { wide: true, onClose: onDone });
  if (skip) $("[data-a=skip]", body).onclick = () => s.close();
  if (retry && r.model !== "opus") $("[data-a=retry]", body).onclick = async e => {
    const b = e.target; b.disabled = true; b.textContent = "Opus가 보는 중… (10~40초)";
    try { const r2 = await retry(); s.close(); resultSheet(r2, apply, { title, onDone, skip, retry }); }
    catch (err) { toast(err?.userText || err?.message || String(err)); b.disabled = false; b.textContent = "Opus로 다시 묻기"; }
  };
  $("[data-a=apply]", body).onclick = () => {
    const picked = $$("input[data-i]", body).filter(x => x.checked).map(x => r.nodes[+x.dataset.i].id);
    apply({ nodes: picked, idea: $("input[data-k=idea]", body)?.checked ? r.idea : "", steps: $("input[data-k=steps]", body)?.checked ? r.steps : [] });
    s.close();
  };
}

// API 키 없이: 그림과 질문을 Claude 채팅으로 넘기고, 받은 답을 붙여 넣는다
const toBlob = async (dataUrl, type) => {
  const img = new Image(); img.src = dataUrl; await img.decode();
  const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0);
  return new Promise(r => c.toBlob(r, type, .92));
};

export function chatSheet(img, note, { onResult, viaApi, onQueue }) {
  const prompt = chatPrompt(note);
  const canShare = canSend([new File(["x"], "a.jpg", { type: "image/jpeg" })]);
  const body = h(`<div class="chatask">
    ${viaApi ? '<div class="row gap apirow"><button class="btn pri" data-a="api">API 키로 바로 묻기 (Sonnet)</button><span class="mute small">또는 아래처럼 Claude 채팅으로 (추가 요금 없음)</span></div>' : ""}
    ${onQueue ? '<div class="row gap apirow"><button class="btn pri" data-a="queue">모아 두기</button><span class="mute small">여러 문제를 모았다가 나중에 Claude 채팅에서 한꺼번에 묻습니다. (문제집 화면 → Claude에게 모아 묻기)</span></div>' : ""}
    <h3 class="sec">① 지금 이 문제만: 그림과 질문을 Claude로</h3>
    ${canShare ? `<p class="small">공유 메뉴에서 <b>Claude</b> 앱을 고르면 그림과 질문이 함께 넘어갑니다. 질문 글이 빠지면 아래 <b>질문 복사</b>로 붙여 넣으세요.</p>
    <div class="row wrap gap"><button class="btn pri" data-a="share">공유로 Claude에 보내기</button></div>` : ""}
    <p class="small">${canShare ? "공유가 안 되면: " : ""}<b>Claude 열기</b> → 새 채팅에 <b>그림 복사</b>한 것 붙여 넣기 → <b>질문 복사</b>한 것 붙여 넣기 → 보내기.</p>
    <div class="row wrap gap"><a class="btn ghost sm" href="https://claude.ai/new" target="_blank" rel="noopener">Claude 열기</a><button class="btn ghost sm" data-a="img">그림 복사</button><button class="btn ghost sm" data-a="txt">질문 복사</button><button class="btn ghost sm" data-a="save">그림 저장</button></div>
    <img class="chatimg" alt="보낼 문제 그림" src="${img}">
    <h3 class="sec">② Claude의 답을 여기에</h3>
    <p class="small">Claude 답의 코드 블록(또는 답 전체)을 복사해 붙여 넣으세요.</p>
    <textarea rows="5" placeholder='{"summary": ..., "nodes": [...] }'></textarea>
    <div class="row end gap"><button class="btn ghost sm" data-a="paste">클립보드에서 붙여넣기</button><button class="btn pri" data-a="read">답 읽기</button></div>
  </div>`);
  const s = sheet("Claude에게 계통도 묻기", body, { wide: true });
  const ta = $("textarea", body);
  body.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    try {
      if (a === "queue") { await onQueue(); s.close(); return; }
      if (a === "share") {
        const f = new File([await toBlob(img, "image/jpeg")], "문제.jpg", { type: "image/jpeg" });
        try { await navigator.clipboard.writeText(prompt); } catch (e) {}
        await sendFiles([f], "문제", prompt);
      }
      if (a === "txt") { await navigator.clipboard.writeText(prompt); toast("질문을 복사했습니다. Claude 채팅에 붙여 넣으세요"); }
      if (a === "img") { await navigator.clipboard.write([new ClipboardItem({ "image/png": toBlob(img, "image/png") })]); toast("그림을 복사했습니다"); }
      if (a === "save") download(new File([await toBlob(img, "image/jpeg")], "문제.jpg", { type: "image/jpeg" }));
      if (a === "paste") { ta.value = await navigator.clipboard.readText(); }
      if (a === "read") { const r = parsePasted(ta.value); s.close(); onResult(r); }
      if (a === "api") {
        const btn = e.target.closest("button"); btn.disabled = true; btn.textContent = "Claude가 보는 중… (10~40초)";
        try { const r = await viaApi(); s.close(); onResult(r); } finally { btn.disabled = false; btn.textContent = "API 키로 바로 묻기 (Sonnet)"; }
      }
    } catch (err) {
      if (err?.name === "AbortError") return; // 공유 취소
      if (a === "img") return toast("이 기기에서는 그림 복사가 안 됩니다. '그림 저장'이나 '공유'를 쓰세요");
      if (a === "txt" || a === "paste") return toast("클립보드를 쓸 수 없습니다. 직접 길게 눌러 복사·붙여넣기 하세요");
      toast(err?.userText || err?.message || String(err));
    }
  });
}
