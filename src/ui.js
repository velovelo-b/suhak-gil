import { esc, nodeChip, searchNodes, sName } from "./curr.js";

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const h = html => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };

let toastT;
export function toast(msg) {
  let t = $("#toast");
  if (!t) { t = h('<div id="toast" role="status"></div>'); document.body.append(t); }
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200);
}

// 화면 오른쪽(좁으면 아래)에서 올라오는 시트
export function sheet(title, body, { wide = false, onClose } = {}) {
  const el = h(`<div class="scrim"><section class="sheet${wide ? " wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <header><h2>${esc(title)}</h2><button class="ib close" aria-label="닫기">✕</button></header><div class="sbody"></div></section></div>`);
  const sb = $(".sbody", el);
  if (typeof body === "string") sb.innerHTML = body; else sb.append(body);
  const close = () => { el.remove(); removeEventListener("keydown", key); onClose?.(); };
  const key = e => { if (e.key === "Escape") close(); };
  $(".close", el).onclick = close;
  el.addEventListener("pointerdown", e => { if (e.target === el) el.dataset.down = 1; });
  el.addEventListener("click", e => { if (e.target === el && el.dataset.down) close(); delete el.dataset.down; });
  addEventListener("keydown", key);
  document.body.append(el);
  return { el, body: sb, close };
}

export function ask(msg, yes = "확인", danger = false) {
  return new Promise(res => {
    const s = sheet("확인", `<p class="askm">${esc(msg)}</p><div class="row end"><button class="btn ghost no">취소</button><button class="btn ${danger ? "danger" : "pri"} yes">${esc(yes)}</button></div>`, { onClose: () => res(false) });
    s.el.classList.add("small");
    $(".no", s.el).onclick = () => s.close();
    $(".yes", s.el).onclick = () => { res(true); s.el.remove(); };
  });
}

// 계통도 개념 고르기: 선택된 칩 + 검색창 + 후보
export function nodePicker(selected, onChange, placeholder = "개념 찾기 (예: 넓이, 코사인)") {
  const el = h(`<div class="picker"><div class="sel"></div><input type="search" placeholder="${esc(placeholder)}" aria-label="계통도 개념 찾기"><div class="cands"></div></div>`);
  const sel = $(".sel", el), inp = $("input", el), cands = $(".cands", el);
  const draw = () => { sel.innerHTML = selected.map(id => nodeChip(id, '<b class="x" aria-label="빼기">×</b>')).join(""); };
  sel.onclick = e => { const c = e.target.closest("[data-node]"); if (!c) return; const i = selected.indexOf(c.dataset.node); if (i >= 0) { selected.splice(i, 1); draw(); onChange(selected); } };
  inp.oninput = () => {
    const r = searchNodes(inp.value, 8).filter(n => !selected.includes(n.id));
    cands.innerHTML = r.map(n => `<button class="cand" data-id="${n.id}" style="--c:var(--${n.a})">${esc(n.t)} <small>${esc(sName[n.s])}</small></button>`).join("") || (inp.value.trim() ? '<span class="mute small">맞는 개념이 없습니다</span>' : "");
  };
  cands.onclick = e => { const b = e.target.closest("[data-id]"); if (!b) return; selected.push(b.dataset.id); inp.value = ""; cands.innerHTML = ""; draw(); onChange(selected); inp.focus(); };
  draw();
  return el;
}

export const fmtDate = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
