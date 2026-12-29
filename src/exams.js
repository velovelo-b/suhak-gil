// 모의고사 책장: 고1~고3 수학 학력평가·모의평가·수능 목록.
// 문제지 PDF는 저작권 때문에 앱에 싣지 않는다. 공식 사이트로 가는 길만 두고, 받은 PDF를 넣으면 어느 시험인지 알아보고 제자리에 꽂는다.
import * as db from "./db.js";
import { esc } from "./curr.js";
import { $, h, toast, ask, sheet } from "./ui.js";
import { changed } from "./problem.js";
import { addPdf } from "./addpdf.js";
import { kind } from "./update.js";

// [시험 이름의 월, 주관, 실제 시행 월(다를 때만)]. 2026-12-29 EBSi·평가원 기출문제 목록에서 확인
const G12 = { 2026: [[3, "서울"], [6, "부산"], [9, "인천"], [10, "경기"]], 2025: [[3, "서울"], [6, "부산"], [9, "인천"], [10, "경기"]], 2024: [[3, "서울"], [6, "부산"], [9, "인천"], [10, "경기"]],
  2023: [[3, "서울"], [6, "부산"], [9, "인천"], [11, "경기", 12]], 2022: [[3, "서울"], [6, "부산"], [9, "인천", 8], [11, "경기"]], 2021: [[3, "서울"], [6, "부산"], [9, "인천"], [11, "경기"]] };
const g3 = (apr, sep) => [[3, "서울"], apr, [6, "평가원"], [7, "인천"], sep || [9, "평가원"], [10, "서울"], [11, "수능"]];
const G3 = { 2026: g3([5, "경기"]), 2025: g3([5, "경기"]), 2024: g3([4, "경기", 5]), 2023: g3([4, "경기", 5]), 2022: g3([4, "경기"], [9, "평가원", 8]), 2021: g3([4, "경기"]) };
const p2 = n => String(n).padStart(2, "0");
const make = (g, y, [m, by, held]) => ({ id: `g${g}-${y}-${p2(m)}`, g, y, m, by, held: held || m });
export const CATALOG = [1, 2].flatMap(g => Object.entries(G12).flatMap(([y, l]) => l.map(e => make(g, +y, e)))).concat(Object.entries(G3).flatMap(([y, l]) => l.map(e => make(3, +y, e))));

// 목록에 없는(더 오래된) 시험도 PDF를 넣으면 책장에 생기도록 id만으로 되살린다
export const byExamId = id => CATALOG.find(e => e.id === id) || (([, g, y, m]) => make(+g, +y, [+m, +g === 3 && +m === 11 ? "수능" : ""]))(id.match(/^g(\d)-(\d{4})-(\d\d)$/));
const kice = e => e.by === "평가원" || e.by === "수능";
export const label = e => e.by === "수능" ? "수능" : `${e.m}월 ${kice(e) ? "모의평가" : "학력평가"}`;
export const title = e => e.by === "수능" ? `${e.y + 1}학년도 수능 수학` : `${e.y}년 고${e.g} ${label(e)} 수학`;

// 첫 쪽 글자에서 시험 알아보기. 못 알아보면 null
export function recognize(text) {
  const t = text.replace(/\s+/g, "");
  if (/제[1345]교시/.test(t) && !/제2교시/.test(t)) return null;   // 수학은 2교시
  let g, y, m, r;
  if ((r = t.match(/(20\d\d)학년도(\d{1,2})월고([123])전국연합학력평가/))) [y, m, g] = [+r[1], +r[2], +r[3]];
  else if ((r = t.match(/(20\d\d)학년도대학수학능력시험(?:(\d{1,2})월모의평가)?/))) [y, m, g] = [r[1] - 1, +(r[2] || 11), 3];
  else return null;
  if (m < 1 || m > 12) return null;
  const e = CATALOG.find(c => c.g === g && c.y === y && (c.m === m || c.held === m));
  return { id: e ? e.id : `g${g}-${y}-${p2(m)}`, part: /문제지/.test(t) ? "q" : /해설|정답/.test(t) ? "a" : "q" };
}

const EBSI = g => `https://www.ebsi.co.kr/ebs/xip/xipc/previousPaperList.ebs?targetCd=D${g}00`;
const enc = encodeURIComponent;
const KICE = e => `https://www.suneung.re.kr/boardCnts/list.do?m=0403&s=suneung&searchType=S&C01=${e.y + 1}&` + (e.by === "수능" ? `boardID=1500234&C02=${enc("수학")}` : `boardID=1500236&C02=${enc(e.m + "월")}&C03=${enc("수학")}`);
const go = url => { if (kind() === "android") location.href = url; else window.open(url, "_blank", "noopener"); };

export async function renderExams(box, { open }) {
  const redraw = () => renderExams(box, { open });
  const [books, probs] = await Promise.all([db.all("books"), db.all("problems")]);
  const mine = books.filter(b => b.exam);
  const g = +localStorage.getItem("examGrade") || 1;
  const find = (id, part) => mine.filter(b => b.exam.id === id && b.exam.part === part).sort((a, b) => b.added - a.added)[0];
  const list = CATALOG.concat([...new Set(mine.map(b => b.exam.id))].filter(id => !CATALOG.some(e => e.id === id)).map(byExamId)).filter(e => e.g === g).sort((a, b) => b.y - a.y || a.m - b.m);
  const tile = e => {
    const q = find(e.id, "q"), a = find(e.id, "a"), ps = q ? probs.filter(p => p.bookId === q.id) : [], w = ps.filter(p => p.status === "wrong" || p.status === "again").length;
    return `<article class="exam${q ? " has" : ""}" data-exam="${e.id}"><button class="eopen" data-x="${q ? "open" : "get"}"><b>${esc(label(e))}</b>
      <span class="mute small">${esc(e.by === "수능" ? `${e.y + 1}학년도` : e.by)}${e.held !== e.m ? ` · ${e.held}월 시행` : ""}</span>
      <span class="est">${q ? `풀기${ps.length ? ` · 기록 ${ps.length}` : ""}${w ? ` · <b>오답 ${w}</b>` : ""}` : "PDF 받기"}</span></button>
      ${a ? `<button class="btn ghost sm" data-x="ans">해설</button>` : ""}${q || a ? `<button class="ib" data-x="get" aria-label="${esc(title(e))} 파일 관리">⋯</button>` : ""}</article>`;
  };
  box.innerHTML = `<div class="seg" role="group" aria-label="학년">${[1, 2, 3].map(n => `<button data-g="${n}" aria-pressed="${n === g}">고${n}</button>`).join("")}</div>
    <p class="mute small">문제지는 저작권 때문에 앱에 들어 있지 않습니다. 시험을 누르면 공식 사이트로 가는 길이 나오고, 받은 PDF를 넣으면 제자리에 꽂힙니다.</p>
    ${[...new Set(list.map(e => e.y))].map(y => `<section class="eyear"><h3>${y}년</h3><div class="exams">${list.filter(e => e.y === y).map(tile).join("")}</div></section>`).join("")}`;
  box.onclick = async ev => {
    const gb = ev.target.closest("[data-g]"); if (gb) { localStorage.setItem("examGrade", gb.dataset.g); return redraw(); }
    const x = ev.target.closest("[data-x]")?.dataset.x; if (!x) return;
    const e = byExamId(ev.target.closest("[data-exam]").dataset.exam), q = find(e.id, "q"), a = find(e.id, "a");
    if (x === "open" || x === "ans") { const b = x === "open" ? q : a; b.opened = Date.now(); await db.put("books", b); return open(b.id); }
    getSheet(e, q, a, redraw);
  };
}

function getSheet(e, q, a, redraw) {
  const part = (b, p, name) => `<div class="epart"><b>${name}</b>${b ? `<span class="mute small">${b.pages}쪽 넣음</span><button class="btn ghost sm" data-del="${p}">지우기</button>` : `<label class="btn ghost sm">PDF 넣기<input type="file" accept="application/pdf,.pdf" data-part="${p}" hidden></label>`}</div>`;
  const s = sheet(title(e), `<ol class="esteps"><li>${kice(e) ? `<button class="btn pri" data-go="kice">평가원에서 받기</button><p class="mute small">로그인 없이 문제지와 정답표를 받을 수 있습니다. 해설은 EBSi에 있습니다.</p><button class="btn ghost sm" data-go="ebsi">EBSi 열기(해설)</button>` : `<button class="btn pri" data-go="ebsi">EBSi에서 받기</button>`}
      <p class="mute small">EBSi는 로그인이 필요합니다. 시행 연도 <b>${e.y}</b>, 시행 월 <b>${e.held}월</b>, ${e.g === 3 ? "수학 선택과목" : "<b>수학</b>"}을 고르고 검색한 뒤 '문제'와 '해설'을 받으세요.</p></li>
    <li>받은 PDF를 여기에 넣습니다.${part(q, "q", "문제")}${part(a, "a", "해설·정답")}</li></ol>`);
  s.el.classList.add("small");
  s.el.addEventListener("click", async ev => {
    const to = ev.target.closest("[data-go]")?.dataset.go; if (to) return go(to === "kice" ? KICE(e) : EBSI(e.g));
    const d = ev.target.closest("[data-del]")?.dataset.del; if (!d) return;
    const b = d === "q" ? q : a, n = (await db.all("problems")).filter(p => p.bookId === b.id).length;
    if (!await ask(`"${b.name}"을(를) 지웁니다. PDF, 필기${n ? `, 문제 기록 ${n}개(풀이의 길 포함)` : ""}가 함께 사라지고 되돌릴 수 없습니다.`, "지우기", true)) return;
    await db.removeBook(b.id); changed(); s.close(); redraw();
  });
  s.el.addEventListener("change", async ev => {
    const p = ev.target.dataset.part, f = ev.target.files?.[0]; if (!p || !f) return;
    toast(`${f.name} 넣는 중…`);
    try {
      const b = await addPdf(f, { id: e.id, part: p });
      toast(b.exam.id === e.id ? "넣었습니다" : `이 PDF는 ${b.name}이어서 그 자리에 넣었습니다`);
      db.persist(); changed(); s.close(); redraw();
    } catch (err) { toast("열 수 없는 PDF입니다: " + f.name); }
  });
}
