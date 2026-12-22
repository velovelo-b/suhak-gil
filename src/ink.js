// 펜 종류(잉크펜·샤프)와 '멈추면 도형으로 바꾸기'
import { getStroke } from "perfect-freehand";

export const PENS = {
  ink: { name: "잉크펜", size: 1.25, thinning: .32, smoothing: .1, streamline: 0, taper: 0, alpha: 1, ema: .8, easing: t => Math.sin(t * Math.PI / 2) },
  pencil: { name: "샤프", size: .95, thinning: .1, smoothing: .1, streamline: 0, taper: 0, alpha: .86, ema: .8, easing: t => t }
};
// 예전 획(종류 표시가 없는 것)은 그때 모양 그대로
const OLD = { size: 1.9, thinning: .62, smoothing: .62, streamline: .42, taper: 0, alpha: 1 };

// 잉크펜 느낌 후보: 사용자가 써 보고 고름. 획마다 고른 느낌(s.v)을 저장해 나중에 바꿔도 예전 글씨는 그대로
export const FEELS = {
  raw: { name: "쓴 그대로", note: "펜이 지나간 자리 그대로, 필압 따라 굵기가 조금 변함", size: 1.25, thinning: .32, smoothing: .1, streamline: 0, taper: 0, ema: .8 },
  even: { name: "고른 굵기", note: "누르는 힘과 상관없이 굵기가 거의 일정한 볼펜·메모 앱 펜", size: 1.15, thinning: .06, smoothing: .15, streamline: 0, taper: 0, ema: 1 },
  fountain: { name: "만년필", note: "세게 누르면 굵고 살살 쓰면 가늘게, 끝이 살짝 빠짐", size: 1.55, thinning: .62, smoothing: .15, streamline: .03, taper: .7, ema: .7 },
  smooth: { name: "살짝 매끈하게", note: "작은 떨림을 다듬어 곡선이 부드럽게(쓴 것과 아주 조금 다름)", size: 1.25, thinning: .3, smoothing: .45, streamline: .22, taper: .3, ema: .5 }
};
export const penOf = s => s.k === "ink" ? { ...PENS.ink, ...(FEELS[s.v] || FEELS.raw) } : (s.k && PENS[s.k]) || OLD;

// 획 외곽선 (px 단위 점들, 마지막인지)
export function strokeOutline(s, pts, W, last) {
  const P = penOf(s), size = s.w * W / 1000 * P.size;
  return getStroke(pts, {
    size, thinning: s.shape ? 0 : (s.sim ? P.thinning * .7 : P.thinning), smoothing: P.smoothing,
    streamline: s.shape ? 0 : P.streamline, simulatePressure: !!s.sim && !s.shape, last, easing: P.easing,
    start: { taper: 0, cap: true }, end: { taper: last && !s.shape && P.taper ? size * P.taper : 0, cap: true }
  });
}

// 필압 흔들림 줄이기
export const smoothPressure = (s, raw) => { const P = penOf(s), prev = s.p.length ? s.p[s.p.length - 1] : raw; return P.ema ? prev + (raw - prev) * P.ema : raw; };

// ---------- 도형 알아보기 ----------
const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function pathLen(p) { let l = 0; for (let i = 1; i < p.length; i++) l += D(p[i - 1], p[i]); return l; }
function resample(p, n) {
  const L = pathLen(p), step = L / (n - 1), out = [p[0]]; let acc = 0;
  for (let i = 1; i < p.length && out.length < n - 1; i++) {
    let a = p[i - 1], b = p[i], d = D(a, b);
    while (acc + d >= step && out.length < n - 1) { const t = (step - acc) / d; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(a); d = D(a, b); acc = 0; }
    acc += d;
  }
  out.push(p[p.length - 1]); return out;
}
function circle3(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-6) return null;
  const s = q => q[0] * q[0] + q[1] * q[1];
  const x = (s(a) * (b[1] - c[1]) + s(b) * (c[1] - a[1]) + s(c) * (a[1] - b[1])) / d, y = (s(a) * (c[0] - b[0]) + s(b) * (a[0] - c[0]) + s(c) * (b[0] - a[0])) / d;
  return [x, y, D([x, y], a)];
}
const snapAngle = (a, b) => {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), q = Math.round(ang / (Math.PI / 4)) * Math.PI / 4, L = D(a, b);
  return Math.abs(ang - q) < 7 * Math.PI / 180 ? [a[0] + Math.cos(q) * L, a[1] + Math.sin(q) * L] : b;
};

// p: [[x,y],...] 화면 px. 돌려주는 값: { kind, pts }
export function recognize(p) {
  if (p.length < 4) return null;
  const L = pathLen(p); if (L < 24) return null;
  const a = p[0], z = p[p.length - 1], d = D(a, z);
  let xs = p.map(q => q[0]), ys = p.map(q => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), bw = x1 - x0, bh = y1 - y0;
  // 직선
  if (d / L > .85) {
    const dev = Math.max(...p.map(q => Math.abs((z[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (z[1] - a[1])) / (d || 1)));
    if (dev < Math.max(7, d * .1)) return { kind: "line", pts: [a, snapAngle(a, z)] };
  }
  // 닫힌 모양: 원·타원
  if (d < Math.max(bw, bh) * .3 && L > 60) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; let rx = bw / 2, ry = bh / 2;
    const err = p.reduce((s, q) => s + Math.abs(Math.hypot((q[0] - cx) / rx, (q[1] - cy) / ry) - 1), 0) / p.length;
    if (err < .16) {
      let kind = "ellipse";
      if (rx / ry > .82 && rx / ry < 1.22) { rx = ry = (rx + ry) / 2; kind = "circle"; }
      const n = 96, a0 = Math.atan2((a[1] - cy) / ry, (a[0] - cx) / rx), pts = [];
      for (let i = 0; i <= n; i++) { const t = a0 + i / n * Math.PI * 2; pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]); }
      return { kind, pts };
    }
  }
  // 원호
  const r = resample(p, 40), m = r[20], c = circle3(a, m, z);
  if (c && c[2] < L * 3) {
    const err = r.reduce((s, q) => s + Math.abs(D(q, c) - c[2]), 0) / r.length / Math.max(d, 1);
    if (err < .025) {
      let t0 = Math.atan2(a[1] - c[1], a[0] - c[0]), t1 = Math.atan2(z[1] - c[1], z[0] - c[0]), tm = Math.atan2(m[1] - c[1], m[0] - c[0]);
      const norm = t => { while (t < t0) t += 2 * Math.PI; while (t >= t0 + 2 * Math.PI) t -= 2 * Math.PI; return t; };
      t1 = norm(t1); tm = norm(tm); if (tm > t1) t1 -= 2 * Math.PI; // 가운데 점을 지나는 쪽으로
      const n = Math.max(16, Math.round(Math.abs(t1 - t0) * 24)), pts = [];
      for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n; pts.push([c[0] + Math.cos(t) * c[2], c[1] + Math.sin(t) * c[2]]); }
      return { kind: "arc", pts };
    }
  }
  // 그 밖의 곡선: 고르게 다시 찍고 매끄럽게
  let q = resample(p, Math.max(12, Math.min(80, Math.round(L / 10))));
  for (let k = 0; k < 4; k++) q = q.map((v, i) => i === 0 || i === q.length - 1 ? v : [(q[i - 1][0] + 2 * v[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * v[1] + q[i + 1][1]) / 4]);
  return { kind: "curve", pts: q };
}
export const SHAPE_NAME = { line: "직선", circle: "원", ellipse: "타원", arc: "원호", curve: "매끄러운 곡선" };


