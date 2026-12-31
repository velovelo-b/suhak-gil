// 문제집(PDF) 목록
import * as db from "./db.js";
import { esc } from "./curr.js";
import { $, h, toast, ask, sheet } from "./ui.js";
import { changed } from "./problem.js";
import * as upd from "./update.js";
import { addPdf } from "./addpdf.js";
import { renderExams } from "./exams.js";

export async function renderLibrary(root, { open }) {
  const [all, probs] = await Promise.all([db.all("books"), db.all("problems")]);
  const books = all.filter(b => !b.exam), view = localStorage.getItem("libView") === "exams" ? "exams" : "books";
  books.sort((a, b) => (b.opened || b.added) - (a.opened || a.added));
  const cnt = id => { const ps = probs.filter(p => p.bookId === id); return [ps.length, ps.filter(p => p.status === "wrong" || p.status === "again").length]; };
  const qn = ((await db.get("meta", "askQueue"))?.ids || []).filter(id => probs.some(p => p.id === id)).length;
  root.innerHTML = "";
  const el = h(`<div class="lib page">
    <header class="phead"><div><h1>문제집</h1><p class="lede">PDF를 넣고, 펜으로 풀고, 문제를 상자로 감싸 기록합니다. 모든 내용은 이 기기 안에만 저장됩니다.</p></div>
      <label class="btn pri big">PDF 넣기<input type="file" accept="application/pdf,.pdf" multiple hidden></label></header>
    <div class="seg lview" role="group" aria-label="보기"><button data-v="books" aria-pressed="${view === "books"}">내 문제집</button><button data-v="exams" aria-pressed="${view === "exams"}">모의고사</button></div>
    <div class="examv"${view === "exams" ? "" : " hidden"}></div>
    <div class="books"${view === "books" ? "" : " hidden"}>${books.length ? books.map(b => { const [n, w] = cnt(b.id); return `<article class="book" data-id="${b.id}">
        <button class="bopen" data-a="open"><span class="spine"></span><span class="bname">${esc(b.name)}</span>
        <span class="bmeta">${b.pages}쪽 · 기록한 문제 ${n}개${w ? ` · <b>오답 ${w}</b>` : ""}${b.lastPage > 1 ? ` · ${b.lastPage}쪽까지 봄` : ""}</span></button>
        <div class="bact"><button class="ib" data-a="ren" aria-label="이름 바꾸기">✎</button><button class="ib" data-a="del" aria-label="지우기">🗑</button></div></article>`; }).join("")
      : `<div class="empty"><b>아직 문제집이 없습니다</b><p>오른쪽 위 <em>PDF 넣기</em>로 학습지, 기출, 교재 PDF를 넣어 보세요. 큰 교과서 PDF(수백 MB)는 태블릿 메모리를 많이 써서 느릴 수 있으니, 필요한 단원만 나눈 PDF가 좋습니다.</p></div>`}</div>
    <section class="backup"><h3>백업</h3><p class="mute small upd">앱 판: ${__BUILD__} <button class="btn ghost sm" data-a="upd">업데이트 확인</button></p><p class="mute small">앱을 지우거나 기기를 바꾸면 기록이 사라집니다. 가끔 백업 파일을 만들어 두세요.</p>
      <div class="row wrap gap"><button class="btn ghost sm" data-a="batch">Claude에게 모아 묻기${qn ? ` (${qn})` : ""}</button><button class="btn ghost sm" data-a="claude">Claude API 키(선택)${localStorage.getItem("claude-api-key") ? " ✓" : ""}</button><button class="btn ghost sm" data-a="exp">기록만 백업</button><button class="btn ghost sm" data-a="expall">PDF까지 백업</button><label class="btn ghost sm">백업 불러오기<input type="file" accept=".json,application/json" hidden class="imp"></label></div></section>
  </div>`);
  root.append(el);

  if (view === "exams") await renderExams($(".examv", el), { open });
  $(".lview", el).onclick = e => { const v = e.target.closest("[data-v]")?.dataset.v; if (v) { localStorage.setItem("libView", v); renderLibrary(root, { open }); } };

  $(".phead input[type=file]", el).onchange = async e => {
    let exam = null, plain = 0;
    for (const f of e.target.files) {
      toast(`${f.name} 넣는 중…`);
      try { const b = await addPdf(f); if (b.exam) exam = b; else plain++; } catch (err) { toast("열 수 없는 PDF입니다: " + f.name); }
    }
    // 모의고사로 알아본 PDF는 '모의고사' 책장으로 가므로 그 자리를 보여 준다
    if (exam) { toast(`모의고사 책장에 넣었습니다: ${exam.name}`); if (!plain) { localStorage.setItem("libView", "exams"); localStorage.setItem("examGrade", exam.exam.id[1]); } }
    else if (plain) localStorage.setItem("libView", "books");
    db.persist(); changed(); renderLibrary(root, { open });
  };
  $(".imp", el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { await db.importAll(f); toast("백업을 불러왔습니다"); changed(); renderLibrary(root, { open }); } catch (err) { toast("불러오지 못했습니다: " + err.message); }
  };
  el.addEventListener("click", async e => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
    const id = e.target.closest(".book")?.dataset.id, b = books.find(x => x.id === id);
    if (a === "batch") return (await import("./batch.js")).batchSheet(() => renderLibrary(root, { open }));
    if (a === "claude") return (await import("./ai.js")).keySheet(() => renderLibrary(root, { open }));
    if (a === "upd") {
      const btn = e.target.closest("button"); btn.disabled = true; btn.textContent = "확인 중…";
      try {
        const r = await upd.check();
        if (r.live) {
          const s = sheet("새 판이 있습니다", `<p class="askm">지금 판 ${esc(__BUILD__)} → 새 판 <b>${esc(r.live)}</b></p><p class="mute small">설치 없이 바로 바꿀 수 있습니다. 기록은 그대로 남습니다. 지금 적용하지 않아도 다음에 앱을 열 때 저절로 적용됩니다.</p><div class="row end gap"><button class="btn ghost no">나중에</button><button class="btn pri yes">지금 적용</button></div>`);
          s.el.classList.add("small");
          $(".no", s.el).onclick = () => s.close();
          $(".yes", s.el).onclick = () => r.apply();
        } else if (r.newer) {
          const s = sheet("새 판이 있습니다", `<p class="askm">지금 판 ${esc(__BUILD__)} → 새 판 <b>${esc(r.newer)}</b></p><p class="mute small">${upd.kind() === "android" ? "설치 파일(APK)을 받은 뒤 알림이나 다운로드 폴더에서 눌러 설치하세요. 기존 기록은 그대로 남습니다." : "설치 파일을 받아 실행하면 기존 앱 위에 덮어 설치됩니다. 기록은 그대로 남습니다."}</p><div class="row end gap"><button class="btn ghost no">나중에</button><button class="btn pri yes">설치 파일 받기</button></div>`);
          s.el.classList.add("small");
          $(".no", s.el).onclick = () => s.close();
          $(".yes", s.el).onclick = () => { upd.download(r.url); s.close(); };
        } else toast(r.msg);
      } catch (err) { toast("인터넷에 연결되어 있지 않거나 확인할 수 없습니다"); }
      btn.disabled = false; btn.textContent = "업데이트 확인";
      return;
    }
    if (a === "open") { b.opened = Date.now(); db.put("books", b); open(id); }
    if (a === "ren") {
      const s = sheet("이름 바꾸기", `<label class="fld"><span>문제집 이름</span><input value="${esc(b.name)}"></label><div class="row end"><button class="btn pri">저장</button></div>`);
      s.el.classList.add("small"); const inp = $("input", s.el); inp.focus(); inp.select();
      $(".btn", s.el).onclick = async () => { b.name = inp.value.trim() || b.name; await db.put("books", b); s.close(); renderLibrary(root, { open }); };
    }
    if (a === "del") {
      const [n] = cnt(id);
      if (!await ask(`"${b.name}"을(를) 지웁니다. PDF, 필기${n ? `, 문제 기록 ${n}개(풀이의 길 포함)` : ""}가 함께 사라지고 되돌릴 수 없습니다.`, "지우기", true)) return;
      await db.removeBook(id);
      changed(); renderLibrary(root, { open });
    }
    if (a === "exp" || a === "expall") {
      toast("백업 파일 만드는 중…");
      const blob = await db.exportAll(a === "expall");
      const name = `수학의길-백업-${new Date().toLocaleDateString("sv")}.json`;
      const file = new File([blob], name, { type: "application/json" });
      try { await (await import("./files.js")).sendFiles([file], name); } catch (err) { toast("내보내지 못했습니다: " + (err?.message || err)); }
    }
  });
}
