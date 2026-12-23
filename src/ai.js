// Claude 연결: 문제 그림을 보고 계통도 개념을 찾아 준다.
// 사용자가 직접 넣은 API 키로 이 기기에서 바로 Anthropic API를 부른다(서버 없음).
import Anthropic from "@anthropic-ai/sdk";
import { nodes, by, sName, aName, esc, nodeChip } from "./curr.js";
import { $, $$, h, sheet, toast } from "./ui.js";

const KEY = "claude-api-key";
const MODEL = "claude-opus-5-6";
export const getKey = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
const setKey = k => { try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); } catch (e) {} };
const client = () => new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });

// 계통도 개념 목록(매번 같아서 캐시됨)
const CATALOG = nodes.map(n => `${n.id} | ${sName[n.s]} | ${aName[n.a]} | ${n.t} | 선행: ${n.p.join(",") || "-"}`).join("\n");
const SYSTEM = [
  {
    type: "text",
    text: `당신은 한국 2022 개정 수학과 교육과정에 밝은 수학 교사의 연구 조수입니다. 교사가 문제 그림을 보내면, 그 문제를 풀 때 실제로 쓰는 개념을 아래 '계통도 개념 목록'에서 골라 연결합니다.

규칙
- 개념은 반드시 목록의 id로만 고릅니다. 목록에 없는 id를 만들지 마세요.
- role "핵심": 이 문제를 푸는 데 직접 쓰는 개념(보통 1~4개). role "선행": 핵심 개념을 쓰려면 이미 알고 있어야 하는, 학생이 막히기 쉬운 아래 단계 개념(0~4개).
- why: 그 개념이 이 문제의 어느 대목에서 왜 필요한지 한 문장.
- idea: 이 문제가 풀릴 수밖에 없게 만드는 결정적 아이디어 한 줄.
- steps: 구해야 하는 것에서 거꾸로, "무엇을 구하려면(goal) ← 어떤 길로(route)"를 2~5줄. 각 줄에 쓰인 개념 id를 nodes에.
- 그림이 흐리거나 문제가 잘려 판단이 어려우면 summary에 그렇다고 쓰고, 확실한 것만 고릅니다.
- 모든 글은 한국어로, 교사가 수업 연구 노트에 바로 옮길 수 있게 짧게 씁니다.

계통도 개념 목록 (id | 학년·과목 | 영역 | 개념 | 선행 개념 id)
${CATALOG}`,
    cache_control: { type: "ephemeral" }
  }
];
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["summary", "nodes", "idea", "steps"],
  properties: {
    summary: { type: "string" },
    nodes: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "role", "why"], properties: { id: { type: "string" }, role: { type: "string", enum: ["핵심", "선행"] }, why: { type: "string" } } } },
    idea: { type: "string" },
    steps: { type: "array", items: { type: "object", additionalProperties: false, required: ["goal", "route", "nodes"], properties: { goal: { type: "string" }, route: { type: "string" }, nodes: { type: "array", items: { type: "string" } } } } }
  }
};

export async function askNodes(imageDataUrl, note) {
  const [head, data] = imageDataUrl.split(",");
  const media = /image\/png/.test(head) ? "image/png" : "image/jpeg";
  const res = await client().beta.messages.create({
    model: MODEL, max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: media, data } },
      { type: "text", text: `이 문제에 계통도 개념을 연결해 주세요.${note ? "\n교사 메모: " + note : ""}` }
    ] }]
  });
  if (res.stop_reason === "refusal") throw new Error("Claude가 이 요청에 답하지 않았습니다");
  if (res.stop_reason === "schema_enforcement_failed") throw new Error("답의 형식이 맞지 않았습니다. 한 번 더 눌러 보세요");
  if (res.stop_reason === "max_tokens") throw new Error("답이 너무 길어 잘렸습니다. 한 번 더 눌러 보세요");
  const text = res.content.filter(b => b.type === "text").map(b => b.text).join("");
  const out = JSON.parse(text);
  // 목록에 없는 id는 버림
  out.nodes = (out.nodes || []).filter(n => by[n.id]);
  out.steps = (out.steps || []).map(s => ({ ...s, nodes: (s.nodes || []).filter(id => by[id]) }));
  return out;
}

export function errText(e) {
  if (e instanceof Anthropic.AuthenticationError) return "API 키가 맞지 않습니다. 문제집 화면의 'Claude 연결'에서 키를 확인하세요";
  if (e instanceof Anthropic.PermissionDeniedError) return "이 키로는 쓸 수 없습니다(권한·결제 설정을 확인하세요)";
  if (e instanceof Anthropic.RateLimitError) return "잠깐 너무 많이 물었습니다. 조금 뒤 다시 눌러 보세요";
  if (e instanceof Anthropic.APIConnectionError) return "인터넷에 연결되어 있지 않습니다";
  if (e instanceof Anthropic.APIError) return `Claude 오류(${e.status}): ${e.message}`;
  return e?.message || String(e);
}

// 키 넣는 창
export function keySheet(onDone) {
  const has = !!getKey();
  const body = h(`<div class="aikey">
    <p>문제 기록 창의 <b>Claude에게 계통도 묻기</b>를 쓰려면 Anthropic API 키가 필요합니다.</p>
    <ul class="small">
      <li>키는 <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Claude Console</a>(claude.ai와 다른 개발자용 계정)에서 만들고, 요금은 <b>Claude 구독과 따로</b> 쓴 만큼 냅니다. 한 문제에 대략 100원 안팎입니다(문제 크기에 따라 다름).</li>
      <li>물어볼 때 <b>문제 그림과 메모가 Anthropic으로 보내집니다.</b></li>
      <li>키는 <b>이 기기 안에만</b> 저장되고 백업 파일에도 들어가지 않습니다. 기기마다 따로 넣어야 합니다.</li>
    </ul>
    <label class="fld"><span>API 키</span><input type="password" autocomplete="off" placeholder="${has ? "저장된 키가 있습니다(바꾸려면 새로 입력)" : "sk-ant-..."}"></label>
    <div class="row end gap">${has ? '<button class="btn ghost" data-a="del">키 지우기</button>' : ""}<button class="btn pri" data-a="save">저장하고 확인</button></div>
  </div>`);
  const s = sheet("Claude 연결", body);
  body.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    if (a === "del") { setKey(""); toast("키를 지웠습니다"); s.close(); onDone?.(); return; }
    const v = $("input", body).value.trim(); if (!v) return toast("키를 넣어 주세요");
    const prev = getKey(); setKey(v);
    const btn = e.target.closest("button"); btn.disabled = true; btn.textContent = "확인 중…";
    try { await client().models.retrieve(MODEL); toast("연결됐습니다"); s.close(); onDone?.(); }
    catch (err) { setKey(prev); toast(errText(err)); btn.disabled = false; btn.textContent = "저장하고 확인"; }
  });
}

// 결과를 보여 주고, 고른 것만 풀이의 길에 넣는다
export function resultSheet(r, apply) {
  const body = h(`<div class="aires">
    ${r.summary ? `<p class="mute">${esc(r.summary)}</p>` : ""}
    <h3 class="sec">연결할 개념</h3>
    <div class="ainodes">${r.nodes.map((n, i) => `<label class="ain"><input type="checkbox" data-i="${i}" ${n.role === "핵심" ? "checked" : ""}><span class="tag">${n.role}</span>${nodeChip(n.id)}<span class="small">${esc(n.why)}</span></label>`).join("") || '<p class="mute">목록에서 맞는 개념을 찾지 못했습니다.</p>'}</div>
    ${r.idea ? `<h3 class="sec">결정적 아이디어 제안</h3><label class="ain"><input type="checkbox" data-k="idea"><span>${esc(r.idea)}</span></label>` : ""}
    ${r.steps.length ? `<h3 class="sec">풀이의 길 제안</h3><label class="ain"><input type="checkbox" data-k="steps"><ol>${r.steps.map(s => `<li><b>${esc(s.goal)}</b> ← ${esc(s.route)}<div>${s.nodes.map(id => nodeChip(id)).join("")}</div></li>`).join("")}</ol></label>` : ""}
    <p class="mute small">Claude의 제안입니다. 맞는지 보고 고른 것만 넣으세요. 넣은 뒤에도 기록 창에서 고칠 수 있습니다.</p>
    <div class="row end"><button class="btn pri" data-a="apply">고른 것 넣기</button></div></div>`);
  const s = sheet("Claude의 계통도 연결", body, { wide: true });
  $("[data-a=apply]", body).onclick = () => {
    const picked = $$("input[data-i]", body).filter(x => x.checked).map(x => r.nodes[+x.dataset.i].id);
    apply({ nodes: picked, idea: $("input[data-k=idea]", body)?.checked ? r.idea : "", steps: $("input[data-k=steps]", body)?.checked ? r.steps : [] });
    s.close();
  };
}
