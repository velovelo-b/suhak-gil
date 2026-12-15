// 오늘의 복습: 틀린 문제를 간격을 늘려 가며 다시 꺼내 준다 (간격 반복)
// 문제마다 p.rv = { box, due } — box는 몇 번째 간격인지, due는 다음 복습 날(로컬 날짜 번호)
import * as db from "./db.js";

export const PRESETS = {
  short: { name: "짧게", iv: [1, 2, 4, 7, 14], note: "시험이 가까울 때" },
  base: { name: "기본", iv: [1, 3, 7, 14, 30], note: "평소 추천" },
  long: { name: "길게", iv: [2, 5, 12, 25, 60], note: "문제가 많이 쌓였을 때" }
};
const DEF = { perDay: 5, preset: "base", mix: true };

export const dayNum = (t = Date.now()) => { const d = new Date(t); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5); };
export const dayLabel = n => { const d = new Date(n * 864e5); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
const wrongish = p => p.status === "wrong" || p.status === "again";

export async function getCfg() { return { ...DEF, ...((await db.get("meta", "reviewCfg"))?.v || {}) }; }
export async function setCfg(v) {
  await db.put("meta", { key: "reviewCfg", v });
  // 오늘 이미 푼 것은 남기고, 안 푼 것은 새 설정으로 다시 고름
  const rec = await db.get("meta", "reviewToday");
  if (rec) { rec.ids = rec.ids.filter(id => rec.done[id]); await db.put("meta", rec); }
}

// 오답 문제마다 일정 붙이기(처음이면 틀린 다음 날), 오답에서 빠진 문제는 일정 지우기
export async function sync(probs) {
  for (const p of probs) {
    if (wrongish(p) && !p.rv) { p.rv = { box: 0, due: dayNum(p.updated || p.created) + 1 }; await db.put("problems", p); }
    else if (!wrongish(p) && p.rv) { delete p.rv; await db.put("problems", p); }
  }
}

// 고르는 순서: 막 틀린 문제(낮은 단계) → 오래 밀린 문제 → '틀림'이 '다시 볼 것'보다 먼저
const score = (p, today) => p.rv.box * 100 - (today - p.rv.due) * 3 + (p.status === "again" ? 1 : 0);
const group = p => (p.steps || []).flatMap(s => s.nodes || [])[0] || p.bookId;

function pick(cands, n, mix, today) {
  const sorted = [...cands].sort((a, b) => score(a, today) - score(b, today));
  if (!mix) return sorted.slice(0, n);
  // 단원 섞기: 같은 개념(없으면 같은 문제집)끼리 몰리지 않게 돌아가며 하나씩
  const g = new Map();
  for (const p of sorted) { const k = group(p); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
  const out = [], lists = [...g.values()];
  while (out.length < n && lists.some(l => l.length)) for (const l of lists) { if (l.length && out.length < n) out.push(l.shift()); }
  return out;
}

// 오늘 세트는 하루 동안 고정(중간에 앱을 껐다 켜도 같은 문제)
export async function today(probs) {
  await sync(probs);
  const cfg = await getCfg(), t = dayNum();
  const byId = Object.fromEntries(probs.map(p => [p.id, p]));
  let rec = await db.get("meta", "reviewToday");
  if (!rec || rec.day !== t) rec = { key: "reviewToday", day: t, ids: [], done: {} };
  // 하루 문제 수에 못 미치면 밀린 복습으로 채움(새로 열 때, 오늘 처음 쓸 때)
  const room = cfg.perDay - rec.ids.filter(id => byId[id] && (rec.done[id] || wrongish(byId[id]))).length;
  const due = probs.filter(p => p.rv && p.rv.due <= t && !rec.ids.includes(p.id));
  if (room > 0 && due.length) rec.ids.push(...pick(due, room, cfg.mix, t).map(p => p.id));
  await db.put("meta", rec);
  const ids = rec.ids.filter(id => byId[id] && (rec.done[id] || wrongish(byId[id])));
  const left = probs.filter(p => p.rv && p.rv.due <= t && !rec.ids.includes(p.id)).length;
  const upcoming = probs.filter(p => p.rv && p.rv.due > t).sort((a, b) => a.rv.due - b.rv.due);
  const nextDay = upcoming[0]?.rv.due;
  return { cfg, day: t, list: ids.map(id => byId[id]), done: rec.done, left, nextDay, nextCount: upcoming.filter(p => p.rv.due === nextDay).length, upcoming };
}

// 오늘 세트에 더 넣기: 밀린 것 먼저, 없으면 다음 복습 날이 가까운 것
export async function addMore(probs, n = 3) {
  const cfg = await getCfg(), t = dayNum();
  const rec = await db.get("meta", "reviewToday");
  if (!rec || rec.day !== t) return;
  const rest = probs.filter(p => p.rv && !rec.ids.includes(p.id));
  const due = rest.filter(p => p.rv.due <= t), later = rest.filter(p => p.rv.due > t).sort((a, b) => a.rv.due - b.rv.due);
  const add = [...pick(due, n, cfg.mix, t), ...later].slice(0, n);
  rec.ids.push(...add.map(p => p.id));
  await db.put("meta", rec);
  return add.length;
}

// 결과 기록. g: "no" 틀림, "hard" 헷갈렸지만 맞음, "ok" 확실히 맞음
export async function grade(p, g) {
  const cfg = await getCfg(), iv = PRESETS[cfg.preset]?.iv || PRESETS.base.iv, t = dayNum();
  const rv = p.rv || { box: 0, due: t };
  let msg;
  p.attempts = [...(p.attempts || []), { at: Date.now(), ok: g !== "no", g }];
  if (g === "no") { p.status = "wrong"; p.rv = { box: 0, due: t + iv[0] }; msg = `처음 간격부터 다시: ${dayLabel(t + iv[0])}에 또 나옵니다`; }
  else if (g === "hard") { const d = Math.max(1, Math.round(iv[rv.box] / 2)); p.rv = { box: rv.box, due: t + d }; msg = `같은 단계 유지: ${dayLabel(t + d)}에 또 나옵니다`; }
  else if (rv.box >= iv.length - 1) { p.status = "right"; delete p.rv; msg = "마지막 간격까지 맞혀서 오답노트를 졸업했습니다"; }
  else { const b = rv.box + 1; p.rv = { box: b, due: t + iv[b] }; msg = `${b + 1}단계로: ${dayLabel(t + iv[b])}에 또 나옵니다`; }
  p.updated = Date.now();
  await db.put("problems", p);
  const rec = await db.get("meta", "reviewToday");
  if (rec && rec.day === t && rec.ids.includes(p.id)) { rec.done[p.id] = g; await db.put("meta", rec); }
  return msg;
}

// 탭에 오늘 남은 복습 수
export async function badge() {
  try {
    const r = await today(await db.all("problems"));
    const n = r.list.filter(p => !r.done[p.id]).length;
    const b = document.querySelector('.tabbar [data-tab="wrong"]');
    if (!b) return;
    let i = b.querySelector(".tbadge");
    if (!n) { i?.remove(); return; }
    if (!i) { i = document.createElement("i"); i.className = "tbadge"; b.append(i); }
    i.textContent = n;
  } catch (e) {}
}
