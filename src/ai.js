// Claude 연결: 문제 그림을 보고 계통도 개념을 찾아 준다.
// 사용자가 직접 넣은 API 키로 이 기기에서 바로 Anthropic API를 부른다(서버 없음).
import Anthropic from "@anthropic-ai/sdk";
import { $, h, sheet, toast } from "./ui.js";
import { GUIDE, SCHEMA, normalize } from "./ask.js";
export { resultSheet } from "./ask.js";

const KEY = "claude-api-key";
// 기본은 Sonnet 5.6(교과서 10문제 비교에서 Opus와 차이가 거의 없었음), 아쉬우면 Opus 5.6으로 다시 묻기
export const MODELS = { sonnet: "claude-sonnet-5-6", opus: "claude-opus-5-6" };
const MODEL = MODELS.sonnet;
export const getKey = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
const setKey = k => { try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); } catch (e) {} };
const client = () => new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });

const SYSTEM = [{ type: "text", text: GUIDE, cache_control: { type: "ephemeral" } }];

export async function askNodes(imageDataUrl, note, which = "sonnet") {
  const [head, data] = imageDataUrl.split(",");
  const media = /image\/png/.test(head) ? "image/png" : "image/jpeg";
  const res = await client().beta.messages.create({
    model: MODELS[which] || MODEL, max_tokens: 16000,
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
  return { ...normalize(JSON.parse(text)), model: which };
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
    <p><b>선택 사항입니다.</b> 키가 없어도 문제 기록 창의 <b>Claude에게 계통도 묻기</b>에서 Claude 채팅(구독)으로 물어볼 수 있습니다. 키를 넣으면 채팅을 거치지 않고 앱 안에서 바로 답을 받습니다.</p>
    <ul class="small">
      <li>키는 <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Claude Console</a>(claude.ai와 다른 개발자용 계정)에서 만들고, 요금은 <b>Claude 구독과 따로</b> 쓴 만큼 냅니다. 기본은 <b>Sonnet 5.6</b>으로 묻고, 답이 아쉬우면 결과 창에서 <b>Opus로 다시 묻기</b>를 누를 수 있습니다. 어림값(직접 재 본 값 아님): Sonnet은 한 문제에 30~60원쯤, Opus는 그 두 배쯤입니다. 처음 한 번은 계통도 목록을 보내느라 조금 더 들고, 문제 크기와 답 길이에 따라 달라집니다. 실제 쓴 금액은 Console의 Usage에서 볼 수 있습니다.</li>
      <li>물어볼 때 <b>문제 그림과 메모가 Anthropic으로 보내집니다.</b></li>
      <li>키는 <b>이 기기 안에만</b> 저장되고 백업 파일에도 들어가지 않습니다. 기기마다 따로 넣어야 합니다.</li>
    </ul>
    <details class="how"><summary class="small"><b>키 만들고 넣는 순서</b></summary><ol class="small">
      <li><a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Claude Console</a>에 가입하거나 로그인합니다(claude.ai 구독 계정과 따로입니다).</li>
      <li>Settings → Billing에서 크레딧을 조금(예: 5달러) 충전합니다.</li>
      <li>Settings → API Keys → <b>Create Key</b>로 키를 만들고 복사합니다. 키는 이때 한 번만 보입니다.</li>
      <li>아래 칸에 붙여 넣고 <b>저장하고 확인</b>을 누릅니다. 그 뒤 문제 기록 창 → ✨ Claude에게 계통도 묻기 → <b>API 키로 바로 묻기</b>.</li>
      <li>키가 새어 나갔다고 생각되면 Console에서 그 키를 지우고 새로 만드세요.</li></ol></details>
    <label class="fld"><span>API 키</span><input type="password" autocomplete="off" placeholder="${has ? "저장된 키가 있습니다(바꾸려면 새로 입력)" : "sk-ant-..."}"></label>
    <div class="row end gap">${has ? '<button class="btn ghost" data-a="del">키 지우기</button>' : ""}<button class="btn pri" data-a="save">저장하고 확인</button></div>
  </div>`);
  const s = sheet("Claude API 키(선택)", body);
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

