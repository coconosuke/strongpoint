// 作業26（0.1.162）: 運転席の一人称の決まり（画面なし）。目の場所・頭の動き・操縦装置・車内との間
import { suite } from './lib.mjs';
import { VEH } from '../../src/war/vehicles.js';
import { DRV, DRV_WIN, controlOf, eyeShift, headState, headStep, wristOf, WRIST, winOf, seen } from '../../src/war/drvseat.js';
import { ownShape } from '../../src/render/vehicles.js';
const D = Math.PI / 180, f2 = (v) => v.toFixed(2);

// 点と三角形の間の距離
function dist(p, a, b, c) {
  const s = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], d = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], ab = s(b, a), ac = s(c, a), ap = s(p, a), d1 = d(ab, ap), d2 = d(ac, ap);
  const to = (q) => Math.hypot(...s(p, q)), mix = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
  if (d1 <= 0 && d2 <= 0) return to(a); const bp = s(p, b), d3 = d(ab, bp), d4 = d(ac, bp); if (d3 >= 0 && d4 <= d3) return to(b);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return to(mix(a, b, d1 / (d1 - d3))); const cp = s(p, c), d5 = d(ab, cp), d6 = d(ac, cp); if (d6 >= 0 && d5 <= d6) return to(c);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return to(mix(a, c, d2 / (d2 - d6))); const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return to(mix(b, c, (d4 - d3) / (d4 - d3 + d5 - d6)));
  const k = 1 / (va + vb + vc), v = vb * k, w = vc * k; return to([a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]);
}
const tris = (B, M = null) => { const { v, i } = B.arrays(), q = (k) => { const o = k * 15, p = [v[o], v[o + 1], v[o + 2]]; return M ? [0, 1, 2].map(r => M[r] * p[0] + M[3 + r] * p[1] + M[6 + r] * p[2] + M[9 + r]) : p; }, o = []; for (let k = 0; k < i.length; k += 3) o.push([q(i[k]), q(i[k + 1]), q(i[k + 2])]); return o; };

export default async function () {
  const { check, attempt, done } = suite('27', '運転席の一人称の決まり');
  const types = Object.entries(VEH).filter(([, V]) => V.seats.some(s => s.drive)).map(([t]) => t), peri = types.filter(t => DRV[t] && DRV[t].peri), open = types.filter(t => DRV[t] && !DRV[t].peri);
  await attempt('決まり', async () => {
    check('運転席のある車は 9 種。全部に、目・向ける範囲・操縦装置の決まりがある', types.length === 9 && types.every(t => DRV[t] && DRV[t].eye && DRV[t].yaw > 0 && DRV[t].ctl), types.join('・'));
    // 目の場所
    const E = types.map(t => { const V = VEH[t], C = DRV[t], s = V.seats.find(q => q.drive), y = C.eye[1] - (C.rise || 0), top = C.peri ? V.hull[0][4] : V.eyeMax ? V.hull[1][4] : 9; return { t, y, top, head: C.eye[1], dx: Math.abs(C.eye[0] - s.x), up: y - (s.y + 0.0) }; });
    check('座った目は、席の正面（左右のずれ 0）で、屋根・車体の上面より下にある（前は、戦車と装甲車は上面の 8cm 上）', E.every(e => e.dx < 0.001 && e.y < e.top - 0.05), E.map(e => `${e.t} 目 ${f2(e.y)}${e.top < 9 ? ' / 上面 ' + f2(e.top) : ''}`).join('・'));
    check('戦車と装甲車は、潜望鏡の頭が車体の上面から 5〜10cm 出ていて、外はそこから見える', peri.length === 4 && E.filter(e => DRV[e.t].peri).every(e => e.head > e.top + 0.05 && e.head < e.top + 0.1), E.filter(e => DRV[e.t].peri).map(e => `${e.t} ${f2(e.head)}`).join('・'));
    check('本人が決めた窓: 戦車と装甲車の 4 車種とも、折衷（B。縦 26 度）が標準', peri.length === 4 && peri.every(t => DRV_WIN[t] === 'B' && winOf(t) === DRV[t].win.B && winOf(t).every(w => w.h === 26)));
    const lim = types.map(t => `${t} ${Math.round(DRV[t].yaw / D)}°`); check('左右に向ける範囲は、車種ごとに 72〜135 度（前は、どの車も制限なしで、真後ろまで回った）', types.every(t => DRV[t].yaw >= 72 * D - 1e-9 && DRV[t].yaw <= 135 * D + 1e-9), lim.join('・'));
  });
  await attempt('見える広さ', async () => {
    const row = (t, a, p) => seen(t, a, VEH[t].L / 2, p), bad = [], txt = [];
    for (const t of peri) { const A = row(t, 'A', 0), B = row(t, 'B', 0), Ad = row(t, 'A', -0.3), Bd = row(t, 'B', -0.3), Au = row(t, 'A', 0.3); txt.push(`${t} A 上${A.up.toFixed(0)}° 下${A.lo.toFixed(0)}° 鼻先から${A.ground.toFixed(1)}m / B 上${B.up.toFixed(0)}° 下${B.lo.toFixed(0)}° ${B.ground.toFixed(1)}m / 見下ろすと A ${Ad.ground.toFixed(1)}m・B ${Bd.ground.toFixed(1)}m`); if (!(B.up - B.lo > A.up - A.lo + 8 && Ad.lo < A.lo - 4 && Au.up > A.up + 4 && B.up - B.lo < 32)) bad.push(t); }
    check('現実寄り（A）より折衷（B）が広い。A も、見下ろす・見上げると頭がずれて、窓の端まで見える。B の縦は、実物の潜望鏡で見える最大（約 32 度）を超えない', !bad.length, txt.join(' ｜ '));
  });
  await attempt('頭の動き', async () => {
    const run = (t, fps, f) => { const H = headState(), C = DRV[t]; let mx = [0, 0, 0]; const out = []; for (let i = 0; i < fps * 3; i++) { headStep(H, f(i / fps), 1 / fps, 1, C.box); mx = mx.map((m, k) => Math.max(m, Math.abs(H['xyz'[k]]))); if (i % (fps / 15) === fps / 15 - 1) out.push([H.x, H.y, H.z]); } return { mx, out }; };
    const jolt = (s) => ({ f: s < 0.3 ? 4 : s < 0.4 ? -40 : 0, s: 8 * Math.sin(s * 5), u: s > 1 && s < 1.08 ? 30 : s > 1.1 && s < 1.16 ? -40 : 0 });
    const R = types.map(t => { const a = run(t, 30, jolt), b = run(t, 60, jolt), c = run(t, 120, jolt), b0 = DRV[t].box; return { t, mx: c.mx, in: [a, b, c].every(q => q.mx.every((m, k) => m <= b0[k] * 0.62 + 1e-9)) }; });
    check('急な停止・横の力・段差を続けて受けても、頭は決めた箱の中にとどまる（30・60・120fps）', R.every(r => r.in), R.map(r => `${r.t} ${r.mx.map(m => (m * 1000).toFixed(0)).join('/')}mm`).join('・'));
    const soft = (s) => ({ f: 4 * Math.sin(s * 3), s: 5 * Math.sin(s * 2), u: 2 * Math.sin(s * 6) }), p = run('humvee', 30, soft).out, q = run('humvee', 120, soft).out, df = Math.max(...p.map((v, i) => Math.max(...v.map((x, k) => Math.abs(x - q[i][k])))));
    check('こまの速さが違っても、頭の動きは同じ（30fps と 120fps の差 3mm 以内）', df < 0.003, `${(df * 1000).toFixed(2)}mm`);
    const H = headState(); for (let i = 0; i < 60; i++) headStep(H, { f: 9, s: 6, u: 5 }, 1 / 60, 0, DRV.m1.box); check('設定「画面の揺れ」が 0 なら、頭は動かない', H.x === 0 && H.y === 0 && H.z === 0);
  });
  await attempt('めり込み', async () => {
    // 見られる向き × 揺れの端で、目から形までの距離。手前を切る面（8cm）の角は、いちばん広い画面（縦 66 度・横 2.2 倍）で 16cm 弱
    const txt = [], bad = [], cut = [];
    // 目から、手前を切る面（8cm。縦 62 度・横 2.2 倍の画面）の 9×5 の点までの間に、形があるか
    const hit = (e, d, q) => { const s = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], x = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], t = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], a = s(q[1], q[0]), b = s(q[2], q[0]), h = x(d, b), k = t(a, h); if (Math.abs(k) < 1e-12) return false; const r = s(e, q[0]), u = t(r, h) / k; if (u < 0 || u > 1) return false; const w = x(r, a), v = t(d, w) / k; if (v < 0 || u + v > 1) return false; const g = t(b, w) / k; return g > 0 && g < 1; };
    for (const t of types) for (const alt of DRV[t].peri ? ['A', 'B'] : ['']) {
      const C = DRV[t], S = ownShape(t, alt), K = controlOf(C, 0, 0, 0), c = C.ctl.c, W = C.ctl.w, off = C.peri ? [0, 0, 0] : C.eye, T = [];
      if (!C.peri && t !== 'quad') T.push(...tris(S.body)); if (t === 'quad') T.push(...tris(S.body));
      if (C.peri) T.push(...tris(S.back), ...tris(S.front));
      if (C.ctl.k === 'wheel') T.push(...tris(S.ctl, [1, 0, 0, 0, W[1], W[2], 0, -W[2], W[1], ...c])); else if (C.ctl.k === 'lever') for (const h of [K.L, K.R]) T.push(...tris(S.ctl, [1, 0, 0, 0, 1, 0, 0, 0, 1, ...h.c])); else T.push(...tris(S.ctl, [1, 0, 0, 0, 1, 0, 0, 0, 1, ...c]));
      let min = 9, where = '', nc = 0; const box = C.box;
      for (let y = -1; y <= 1.001; y += 0.25) for (const p of [C.pitch[0], 0, C.pitch[1]]) for (const k of [[0, 0, 0], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1], [1, 1, -1], [-1, 1, -1]]) {
        const H = { x: k[0] * box[0] * 0.62, y: k[1] * box[1] * 0.62, z: k[2] * box[2] * 0.62 }, o = eyeShift(C, y * C.yaw, p + C.gaze, H, 1), e = [0, 1, 2].map(i => off[i] + o[i]);
        for (const q of T) { if (Math.min(q[0][0], q[1][0], q[2][0]) > e[0] + min || Math.max(q[0][0], q[1][0], q[2][0]) < e[0] - min || Math.min(q[0][2], q[1][2], q[2][2]) > e[2] + min || Math.max(q[0][2], q[1][2], q[2][2]) < e[2] - min) continue; const d = dist(e, ...q); if (d < min) { min = d; where = `横${Math.round(y * C.yaw / D)}° 縦${Math.round(p / D)}°`; } }
        const N = T.filter(q => dist(e, ...q) < 0.17), yw = y * C.yaw, pt = p + C.gaze, F = [Math.sin(yw) * Math.cos(pt), Math.sin(pt), Math.cos(yw) * Math.cos(pt)], U = [-Math.sin(yw) * Math.sin(pt), Math.cos(pt), -Math.cos(yw) * Math.sin(pt)], X = [Math.cos(yw), 0, -Math.sin(yw)], tv = Math.tan(31 * D);
        if (N.length) for (let a = -4; a <= 4; a++) for (let b = -2; b <= 2; b++) { const d = [0, 1, 2].map(i => 0.08 * (F[i] + X[i] * a / 4 * tv * 2.2 + U[i] * b / 2 * tv)); for (const q of N) if (hit(e, d, q)) { nc++; break; } }
      }
      txt.push(`${t}${alt} ${(min * 100).toFixed(1)}cm（${where}）`); if (min < 0.09) bad.push(t + alt); if (nc) cut.push(`${t}${alt} ${nc}`);
    }
    check('どの向き・揺れの端でも、目と車内・操縦装置の間は 9cm 以上（手前を切る面 8cm より遠い）', !bad.length, txt.join('・'));
    check('画面の手前で切れて穴があく形がない（189 の向きと揺れ × 画面の 45 点）', !cut.length, cut.join('・'));
  });
  await attempt('操縦装置', async () => {
    const bad = [], txt = [];
    for (const t of types) { const C = DRV[t], c = C.ctl.c; let mv = 0, a0 = null; for (let s = -1; s <= 1.001; s += 0.1) for (const th of [-1, 0, 1]) { const K = controlOf(C, s, th, -s * VEH[t].steer * 0.8); for (const h of [K.L, K.R]) { if (C.ctl.k === 'wheel') { const r = Math.hypot(h.c[0] - c[0], h.c[1] - c[1], h.c[2] - c[2]); if (Math.abs(r - C.ctl.r) > 1e-4) bad.push(t); } const w = wristOf(h); if (Math.abs(Math.hypot(...w.map((v, i) => v - h.c[i])) - WRIST) > 1e-6) bad.push(t + '手首'); } if (!a0) a0 = K.L.c.slice(); mv = Math.max(mv, Math.hypot(...K.L.c.map((v, i) => v - a0[i]))); } txt.push(`${t} ${(mv * 100).toFixed(0)}cm`); if (mv < 0.05) bad.push(t + '動かない'); }
    check('ハンドル・横の棒・てこは切った分だけ動き、左右の手は、いつも握りの上にある', !bad.length, '左手の動く幅: ' + txt.join('・'));
  });
  return done();
}
