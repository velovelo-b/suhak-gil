// Claude에게 모아 묻기: 물어볼 문제를 모아 두었다가 묶음 파일(문제 그림 PDF + 질문 글)로 만들어
// 드라이브 같은 곳에 저장 → Claude 채팅에 한 번에 올려 묻고 → 받은 답 묶음을 붙여 넣으면 문제마다 연결.
import * as db from "./db.js";
import { esc } from "./curr.js";
import { $, $$, h, sheet, toast } from "./ui.js";
import { cleanCrop } from "./pdf.js";
import { GUIDE, normalize, resultSheet, applyPick } from "./ask.js";
import { canSend, sendFiles, download } from "./files.js";

const MAX = 20; // 한 묶음에 넣는 문제 수(답이 너무 길어지지 않게)
const changed = () => document.dispatchEvent(new CustomEvent("data-changed"));

async function queue() { return (await db.get("meta", "askQueue"))?.ids || []; }
async function setQueue(ids) { await db.put("meta", { key: "askQueue", ids: [...new Set(ids)] }); }
export async function enqueue(id) { const q = await queue(); if (!q.includes(id)) q.push(id); await setQueue(q); return q.length; }
export async function unqueue(id) { const q = await queue(); if (q.includes(id)) await setQueue(q.filter(x => x !== id)); }
async function bundles() { return (await db.get("meta", "askBundles"))?.list || []; }

// ---- 묶음 파일 만들기 ----
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("그림을 읽지 못했습니다")); i.src = src; });

// 쪽마다 위에 큰 번호(A1…)와 문제 이름을 그린 JPEG
async function pageJpeg(q, title, src) {
  const img = await loadImg(src);
  const W = Math.max(900, Math.min(1400, img.naturalWidth)), sc = W / img.naturalWidth, ih = Math.round(img.naturalHeight * sc), top = 90;
  const c = document.createElement("canvas"); c.width = W + 40; c.height = ih + top + 30;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#111"; x.font = "bold 46px sans-serif"; x.textBaseline = "middle"; x.fillText(q, 20, 45);
  const qw = x.measureText(q).width;
  x.font = "26px sans-serif"; x.fillStyle = "#555"; x.fillText(title.slice(0, 60), 40 + qw, 47);
  x.fillStyle = "#ccc"; x.fillRect(20, top - 8, W, 2);
  x.drawImage(img, 20, top, W, ih);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .9));
  return { w: c.width, h: c.height, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

// 그림만 담는 아주 작은 PDF 만들기(쪽마다 JPEG 하나)
function makePdf(pages) {
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const add = d => { const b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n`); body(); add("\nendobj\n"); };
  add("%PDF-1.4\n%\xC0\xC1\n");
  const n = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, () => add("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => add(`<< /Type /Pages /Count ${n} /Kids [${kids}] >>`));
  pages.forEach((p, i) => {
    const pn = 3 + i * 3, w = (p.w * .5).toFixed(2), hh = (p.h * .5).toFixed(2), cs = `q ${w} 0 0 ${hh} 0 0 cm /Im0 Do Q`;
    obj(pn, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${hh}] /Resources << /XObject << /Im0 ${pn + 1} 0 R >> >> /Contents ${pn + 2} 0 R >>`));
    obj(pn + 1, () => { add(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`); add(p.bytes); add("\nendstream"); });
    obj(pn + 2, () => add(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
  });
  const xref = len, total = 3 + n * 3;
  add(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) add(String(offs[i]).padStart(10, "0") + " 00000 n \n");
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

function batchPrompt(code, items) {
  return `${GUIDE}

---
첨부한 PDF '문제묶음-${code}.pdf'에는 문제가 ${items.length}개 있습니다. 각 쪽 맨 위에 큰 글씨로 번호(${items.map(x => x.q).join(", ")})가 적혀 있습니다.
문제마다 하나씩, 위 규칙대로 계통도 개념을 연결해 주세요. 그림이 잘 안 보이는 문제는 nodes를 비우고 summary에 그 이유를 적으세요.

답은 설명 없이 아래 형식의 JSON 하나만, \`\`\`json 코드 블록 하나에 담아 주세요. bundle 값은 그대로 "${code}"로 적습니다.
{"bundle": "${code}", "answers": [{"q": "A1", "summary": "문제 한 줄 요약", "nodes": [{"id": "목록의 id", "role": "핵심 또는 선행", "why": "한 문장"}], "idea": "결정적 아이디어 한 줄", "steps": [{"goal": "구할 것", "route": "길", "nodes": ["id"]}]}]}`;
}

async function buildBundle(probs) {
  const books = await db.all("books"), bn = id => books.find(b => b.id === id)?.name || "";
  const d = new Date(), z = n => String(n).padStart(2, "0");
  const code = `${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
  const items = [], pages = [];
  for (const p of probs) {
    let img = ""; try { img = await cleanCrop(p.bookId, p.page, p.rect); } catch (e) {}
    img = img || p.thumb; if (!img) continue;
    const q = "A" + (items.length + 1);
    pages.push(await pageJpeg(q, [bn(p.bookId), p.page && p.page + "쪽", p.label].filter(Boolean).join(" · "), img));
    items.push({ q, pid: p.id });
  }
  if (!items.length) throw new Error("그림이 있는 문제가 없습니다");
  const list = [{ code, at: Date.now(), items }, ...(await bundles()).filter(b => b.code !== code)].slice(0, 10);
  await db.put("meta", { key: "askBundles", list });
  const text = batchPrompt(code, items);
  return { code, items, pdf: new File([makePdf(pages)], `문제묶음-${code}.pdf`, { type: "application/pdf" }), txt: new File(["\ufeff" + text], `질문-${code}.txt`, { type: "text/plain" }), text };
}


// ---- 답 묶음 읽기 ----
export function parseBatch(text) {
  const t = String(text || "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fence ? fence[1] : t, a = body.indexOf("{"), b = body.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("붙여 넣은 글에서 { } 형식의 답을 찾지 못했습니다");
  const out = JSON.parse(body.slice(a, b + 1));
  if (!Array.isArray(out.answers)) throw new Error("답 묶음(answers)이 없습니다. 묶음으로 물어본 답을 붙여 넣으세요");
  return { bundle: String(out.bundle || ""), answers: out.answers.map(x => ({ q: String(x.q || "").toUpperCase().trim(), r: normalize(x) })) };
}

async function matchAnswers(text) {
  const { bundle, answers } = parseBatch(text);
  const list = await bundles(), bd = list.find(b => b.code === bundle) || (bundle ? null : list[0]);
  if (!bd) throw new Error(`묶음 ${bundle}을(를) 이 기기에서 찾지 못했습니다. 묶음을 만든 기기에서 붙여 넣으세요`);
  const out = [];
  for (const a of answers) {
    const it = bd.items.find(x => x.q === a.q); if (!it) continue;
    const p = await db.get("problems", it.pid); if (p) out.push({ ...a, p });
  }
  if (!out.length) throw new Error("답의 번호와 맞는 문제를 찾지 못했습니다");
  return { code: bd.code, out };
}

async function applyOne(p, pick) { applyPick(p, pick); p.updated = Date.now(); await db.put("problems", p); await unqueue(p.id); changed(); }

// ---- 창 ----
export async function batchSheet(onDone) {
  const [ids, probs, books] = await Promise.all([queue(), db.all("problems"), db.all("books")]);
  const qs = ids.map(id => probs.find(p => p.id === id)).filter(Boolean);
  const bn = id => books.find(b => b.id === id)?.name || "";
  const canShare = canSend([new File(["x"], "a.pdf", { type: "application/pdf" })]);
  const body = h(`<div class="batch chatask">
    <h3 class="sec">① 모아 둔 문제 (${qs.length})</h3>
    ${qs.length ? `<p class="small mute">문제 기록 창 → ✨ Claude에게 계통도 묻기 → <b>모아 두기</b>로 더 넣을 수 있습니다. 한 묶음에 ${MAX}문제까지 들어갑니다.</p>
      <div class="bq">${qs.map(p => `<div class="bqi" data-id="${p.id}">${p.thumb ? `<img src="${p.thumb}" alt="">` : ""}<span class="small">${esc([bn(p.bookId), p.page && p.page + "쪽", p.label].filter(Boolean).join(" · "))}</span><button class="ib" data-a="rm" aria-label="빼기">✕</button></div>`).join("")}</div>
      <div class="row wrap gap"><button class="btn pri" data-a="make">묶음 파일 만들기</button></div>
      <div class="made"></div>`
    : '<p class="small mute">아직 모아 둔 문제가 없습니다. 문제 기록 창 → ✨ Claude에게 계통도 묻기 → <b>모아 두기</b>를 누르세요.</p>'}
    <details class="how"><summary class="small"><b>Claude 채팅에서 묻는 법</b></summary><ol class="small">
      <li>묶음 파일 두 개(<b>문제묶음.pdf</b>, <b>질문.txt</b>)를 구글 드라이브(또는 파일 앱)에 저장해 둡니다.</li>
      <li>Claude 앱이나 claude.ai에서 새 채팅 → <b>+ → 파일 올리기</b>(사진·파일)로 두 파일을 고릅니다. 드라이브는 파일 고르는 창에서 고를 수 있습니다.</li>
      <li>"질문.txt대로 답해 주세요"라고 보냅니다.</li>
      <li>답의 코드 블록을 복사해 아래 ②에 붙여 넣습니다.</li></ol>
      <p class="small mute">Claude의 'Google Drive 연결'로 파일을 불러오면 글자만 읽고 그림은 못 봅니다. 꼭 <b>파일 올리기</b>로 첨부하세요.</p></details>
    <h3 class="sec">② Claude의 답 묶음 붙여 넣기</h3>
    <textarea rows="5" placeholder='{"bundle": "...", "answers": [...] }'></textarea>
    <div class="row end wrap gap"><label class="btn ghost sm">답 파일 열기<input type="file" accept=".txt,.json,text/plain,application/json" hidden class="ansf"></label><button class="btn ghost sm" data-a="paste">클립보드에서 붙여넣기</button><button class="btn pri" data-a="read">답 읽기</button></div>
    <div class="got"></div>
  </div>`);
  const s = sheet("Claude에게 모아 묻기", body, { wide: true, onClose: onDone });
  const ta = $("textarea", body);
  let made = null, got = null;
  $(".ansf", body).onchange = async e => { const f = e.target.files[0]; if (f) ta.value = await f.text(); };

  const showGot = () => {
    $(".got", body).innerHTML = `<p class="small">묶음 ${esc(got.code)}: <b>${got.out.length}문제</b>의 답을 찾았습니다.</p>
      <div class="row wrap gap"><button class="btn pri" data-a="each">하나씩 보며 넣기</button><button class="btn ghost" data-a="core">핵심 개념만 한꺼번에 넣기</button></div>`;
  };
  const each = i => {
    if (i >= got.out.length) { toast("모두 살펴보았습니다"); s.close(); return; }
    const { r, p, q } = got.out[i];
    resultSheet(r, pick => applyOne(p, pick).then(() => toast(`${q} 넣었습니다`)), { title: `Claude의 계통도 연결 ${i + 1}/${got.out.length} · ${q}${p.label ? " " + p.label : ""}`, skip: true, onDone: () => setTimeout(() => each(i + 1), 50) });
  };

  body.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    const btn = e.target.closest("button");
    try {
      if (a === "rm") { const it = e.target.closest(".bqi"); await unqueue(it.dataset.id); it.remove(); }
      if (a === "make") {
        btn.disabled = true; btn.textContent = "만드는 중…";
        const now = (await queue()).map(id => probs.find(p => p.id === id)).filter(Boolean).slice(0, MAX);
        try { made = await buildBundle(now); } finally { btn.disabled = false; btn.textContent = "묶음 파일 다시 만들기"; }
        $(".made", body).innerHTML = `<p class="small">묶음 <b>${esc(made.code)}</b> (${made.items.length}문제)을 만들었습니다. 드라이브나 파일 앱에 저장하세요.</p>
          <div class="row wrap gap">${canShare ? '<button class="btn pri" data-a="share">공유 → 드라이브에 저장</button>' : ""}<button class="btn ghost sm" data-a="dl">파일로 받기</button><button class="btn ghost sm" data-a="txt">질문 복사</button><a class="btn ghost sm" href="https://claude.ai/new" target="_blank" rel="noopener">Claude 열기</a></div>`;
      }
      if (a === "share") await sendFiles([made.pdf, made.txt], "문제묶음 " + made.code);
      if (a === "dl") { download(made.pdf); setTimeout(() => download(made.txt), 400); }
      if (a === "txt") { await navigator.clipboard.writeText(made.text); toast("질문을 복사했습니다"); }
      if (a === "paste") ta.value = await navigator.clipboard.readText();
      if (a === "read") { got = await matchAnswers(ta.value); showGot(); }
      if (a === "each") each(0);
      if (a === "core") {
        for (const { r, p } of got.out) await applyOne(p, { nodes: r.nodes.filter(n => n.role === "핵심").map(n => n.id), idea: "", steps: [] });
        toast(`${got.out.length}문제에 핵심 개념을 넣었습니다`); s.close();
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (a === "txt" || a === "paste") return toast("클립보드를 쓸 수 없습니다. 직접 길게 눌러 복사·붙여넣기 하세요");
      if (a === "share") return toast("공유가 안 됩니다. '파일로 받기'를 쓰세요");
      toast(err?.message || String(err));
    }
  });
}
