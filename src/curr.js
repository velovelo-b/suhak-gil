import DATA from "./data.json";
export { DATA };
export const ST = [["e12","초1~2","1~2학년군"],["e34","초3~4","3~4학년군"],["e56","초5~6","5~6학년군"],["m1","중1","1~3학년군"],["m2","중2","1~3학년군"],["m3","중3","1~3학년군"],["h1","공통수학1","고1 공통"],["h2","공통수학2","고1 공통"],["al","대수","일반 선택"],["c1","미적분Ⅰ","일반 선택"],["ps","확률과 통계","일반 선택"],["c2","미적분Ⅱ","진로 선택"],["geo","기하","진로 선택"]];
export const AR = [["N","수와 연산"],["R","변화와 관계"],["G","도형과 측정"],["D","자료와 가능성"],["L","집합·명제·증명"]];
export const nodes = DATA.nodes;
export const by = {}, kids = {};
nodes.forEach(n => { by[n.id] = n; kids[n.id] = []; });
nodes.forEach(n => n.p.forEach(p => kids[p].push(n.id)));
export const sIdx = Object.fromEntries(ST.map((s, i) => [s[0], i]));
export const aName = Object.fromEntries(AR);
export const sName = Object.fromEntries(ST.map(s => [s[0], s[1]]));
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 개념 칩(계통도 노드)
export const nodeChip = (id, extra = "") => {
  const n = by[id];
  if (!n) return "";
  return `<span class="nchip" style="--c:var(--${n.a})" data-node="${esc(id)}">${esc(n.t)}<small>${esc(sName[n.s])}</small>${extra}</span>`;
};

// 개념 검색: 이름, 성취기준 문장
export function searchNodes(q, limit = 12) {
  q = q.trim();
  if (!q) return [];
  const parts = q.split(/\s+/);
  const score = n => {
    let s = 0;
    for (const p of parts) {
      if (n.t.includes(p)) s += 3;
      else if (n.c.some(c => (DATA.std[c] || "").includes(p))) s += 1;
      else return 0;
    }
    return s;
  };
  return nodes.map(n => [n, score(n)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1] || sIdx[a[0].s] - sIdx[b[0].s]).slice(0, limit).map(x => x[0]);
}
