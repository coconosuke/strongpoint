// 手に持った弾倉・挿弾子・ベルトと弾の形（弾倉をまとめる動作。viewmodel.js）
//  座標: 口の真ん中が原点、口の向きが +Y（体は -Y へ伸びる）、弾の先の向きが +Z、左が +X
import { MeshBuilder, hex } from './build.js';
import { LAYER } from './textures.js';
import { gunModel } from './guns.js';
import { WEAPONS } from '../engine/data/weapons.js';

// 弾の大きさ（m）: 全長・薬莢の半径・薬莢の長さ・弾頭の半径（肩の細い小銃弾は s: 首の太さ）
const RIFLE = (L, r, cl, b) => ({ L, r, cl, b, s: 1 }), PISTOL = (L, r, cl, b) => ({ L, r, cl, b, s: 0 });
export const ROUND = {
  '556': RIFLE(0.057, 0.0048, 0.0375, 0.0029), '545': RIFLE(0.057, 0.005, 0.033, 0.0029), '762x39': RIFLE(0.056, 0.0056, 0.031, 0.004), '762x51': RIFLE(0.071, 0.006, 0.043, 0.004),
  '46': RIFLE(0.0385, 0.004, 0.024, 0.0024), '57': RIFLE(0.0405, 0.004, 0.0235, 0.0029),
  '9mm': PISTOL(0.0297, 0.005, 0.0192, 0.0045), '9x18': PISTOL(0.025, 0.005, 0.018, 0.0046), '45': PISTOL(0.0325, 0.006, 0.0228, 0.0057), '50ae': PISTOL(0.041, 0.0069, 0.0326, 0.0064),
  '12g': { L: 0.06, r: 0.0102, cl: 0.06, b: 0.0102, shot: 1 },
};
const BRASS = hex('#a67c36'), COPPER = hex('#a5603a'), HULL = hex('#8c2a22'), STEEL = hex('#5b5f55');
// 弾 1 発を足す: 真ん中 c、先の向き f（B はこまごとに作り直す腕の形でも、弾倉の形でもよい）。lo: 何発も並べる時（ベルト・挿弾子）の粗い形
export function addRound(B, cal, c, f, lo = false) {
  const q = ROUND[cal] || ROUND['556'], at = (d) => [c[0] + f[0] * (d - q.L / 2), c[1] + f[1] * (d - q.L / 2), c[2] + f[2] * (d - q.L / 2)];
  if (q.shot) { B.tube(at(0), at(0.016), q.r * 1.06, q.r * 1.06, 8, LAYER.metal, BRASS, { caps: true }); B.tube(at(0.016), at(q.L), q.r, q.r, 8, LAYER.rubber, HULL, { caps: true }); return; }
  const col = cal === '545' || cal === '762x39' ? STEEL : BRASS;
  if (lo) { B.tube(at(0), at(q.cl), q.r, q.r * 0.94, 6, LAYER.metal, col, { caps: true }); B.tube(at(q.cl), at(q.L), q.b * 1.1, q.b * 0.2, 6, LAYER.metal, COPPER); return; }
  B.tube(at(0), at(q.cl), q.r, q.r * (q.s ? 0.94 : 1), 8, LAYER.metal, col, { caps: true });
  if (q.s) { B.tube(at(q.cl), at(q.cl + 0.004), q.r * 0.94, q.b * 1.12, 8, LAYER.metal, col); B.tube(at(q.cl + 0.004), at(q.cl + 0.008), q.b * 1.12, q.b * 1.12, 8, LAYER.metal, col, { caps: true }); B.tube(at(q.cl + 0.008), at(q.L * 0.86), q.b, q.b * 0.72, 7, LAYER.metal, COPPER); B.tube(at(q.L * 0.86), at(q.L), q.b * 0.72, q.b * 0.16, 7, LAYER.metal, COPPER, { caps: true }); }
  else { B.tube(at(q.cl), at(q.L * 0.86), q.b, q.b * 0.86, 8, LAYER.metal, COPPER); B.tube(at(q.L * 0.86), at(q.L), q.b * 0.86, q.b * 0.42, 8, LAYER.metal, COPPER, { caps: true }); }
}

const cache = new Map();
// 銃の弾倉を、手に持つ形にする。{ B 形, kind: 'mag' 箱や筒・'belt' ベルトの袋・'clip' 挿弾子, len 口から底まで, d 口の前後の厚み, w 左右の幅, mw 口の左右の幅, ext 胴が口より太い物（ドラム・袋）の胴の半分の幅, cal, two 弾が左右交互か }
//  形は銃に付いている弾倉と同じ（延長・ドラムの付属品も）。2 本つなぎの弾倉は 1 本ずつ持つ。拳銃は握りの中に隠れている所も作る
export function handMag(wid, att) {
  const W = WEAPONS[wid], kindA = att && (att.mag === 'ext' || att.mag === 'drum') ? att.mag : 'std', key = wid + '|' + kindA + '|' + ((att && att.finish) || '');
  let h = cache.get(key); if (h) return h;
  const g = gunModel(wid, { ...(att || {}), mag: kindA }), P = g.pts, B = new MeshBuilder(); B.defL = LAYER.rubber;
  h = { key, B, kind: 'mag', len: 0.18, d: 0.06, w: 0.024, cal: W.cal, two: true };
  if (!P.mag) {
    // 挿弾子（SKS）: 弾の底をくわえる細い板。弾は残りの数だけ、こまごとに並べる
    h.kind = 'clip'; h.pitch = 0.0114; h.len = (W.mag || 10) * h.pitch; h.d = 0.056; h.w = 0.012; h.two = false;
    B.box(-0.0062, -h.len - 0.003, -0.031, 0.0062, 0.003, -0.0285, LAYER.metal, hex('#6a6d68')); B.box(-0.0062, -h.len - 0.003, -0.0285, -0.0052, 0.003, -0.0235, LAYER.metal, hex('#6a6d68')); B.box(0.0052, -h.len - 0.003, -0.0285, 0.0062, 0.003, -0.0235, LAYER.metal, hex('#6a6d68'));
  } else if (P.pistol) {
    // 拳銃: 鉄の筒と、底の板（底は銃の握りの下に見えている所と同じ色）
    const big = W.cal === '50ae', one = W.mag <= 8, ext = kindA === 'ext' ? 0.026 : 0; h.w = one ? 0.015 : 0.022; h.d = big ? 0.042 : 0.034; h.len = (big ? 0.128 : 0.118) + ext; h.two = !one;
    B.bbox(-h.w / 2, -h.len + 0.012, -h.d / 2, h.w / 2, -0.002, h.d / 2, 0.003, LAYER.metal, hex('#3a3d3f')); B.bbox(-h.w / 2 - 0.002, -h.len, -h.d / 2 - 0.003, h.w / 2 + 0.002, -h.len + 0.013, h.d / 2 + 0.005, 0.002, LAYER.rubber, hex('#17181a'));
    B.box(-h.w / 2 - 0.0004, -0.03, -h.d / 2 + 0.004, h.w / 2 + 0.0004, -0.012, -h.d / 2 + 0.0095, LAYER.metal, hex('#22262a')); // 弾が見える穴の列
  } else {
    // 銃の座標の弾倉の大きさ
    const b = bounds(g.mag); let m;
    if (W.model === 'p90') { m = axes([0, 0, -1], [1, 0, 0], [0, (b[1] + b[4]) / 2, b[2]]); h.len = b[5] - b[2]; h.d = b[3] - b[0]; h.w = b[4] - b[1]; h.two = false; }
    else if (W.mdl && W.mdl.bizon) { m = axes([0, 0, -1], [0, 1, 0], [0, (b[1] + b[4]) / 2, b[2]]); h.len = b[5] - b[2]; h.d = b[4] - b[1]; h.w = b[3] - b[0]; h.two = false; }
    else {
      // 口の所（上から 2cm）の前後の真ん中を原点へ
      let z0 = 1e9, z1 = -1e9, x1 = 0; const v = g.mag.v; for (let i = 0; i < g.mag.n; i++) if (v[i * 15 + 1] > b[4] - 0.02) { z0 = Math.min(z0, v[i * 15 + 2]); z1 = Math.max(z1, v[i * 15 + 2]); x1 = Math.max(x1, v[i * 15]); }
      m = axes([0, 1, 0], [0, 0, 1], [0, b[4], (z0 + z1) / 2]); h.len = b[4] - b[1]; h.d = z1 - z0; h.w = b[3] - b[0]; h.mw = x1 * 2; h.two = W.cat !== 'shotgun'; h.ext = W.belt || kindA === 'drum' || (W.mdl && W.mdl.rpk) ? (b[5] - b[2]) / 2 : 0;
      if (W.belt) h.kind = 'belt';
    }
    B.xf = m; P.mag(B); B.xf = null;
    if (m[4] === 1 && !h.ext) ribs(B, h);
  }
  // 手に持つと黒いままでは手袋と見分けにくいので、暗い所だけ少し明るく
  for (let i = 0; i < B.n; i++) for (let k = 9; k < 12; k++) B.v[i * 15 + k] = B.v[i * 15 + k] * 0.8 + 0.045;
  h.B = B; cache.set(key, h); return h;
}
// 箱の弾倉の側面の縦の線（反った形に沿わせる）: 手に持った時に、弾倉だと分かるように
function ribs(B, h) {
  const N = 8, P = []; for (let k = 0; k <= N; k++) P.push({ y: -0.028 - (h.len - 0.04) * k / N, a: 1e9, b: -1e9 });
  for (let t = 0; t < B.i.length; t += 3) for (let e = 0; e < 3; e++) {
    const p = B.i[t + e] * 15, q = B.i[t + (e + 1) % 3] * 15, y0 = B.v[p + 1], y1 = B.v[q + 1];
    for (const s of P) if ((y0 - s.y) * (y1 - s.y) < 0) { const z = B.v[p + 2] + (B.v[q + 2] - B.v[p + 2]) * (s.y - y0) / (y1 - y0); if (z < s.a) s.a = z; if (z > s.b) s.b = z; }
  }
  const col = [B.v[9] * 1.25 + 0.035, B.v[10] * 1.25 + 0.035, B.v[11] * 1.25 + 0.035], L = P.filter(s => s.b > s.a);
  for (const x of [h.w / 2 + 0.0011, -h.w / 2 - 0.0011]) for (const k of [0.3, 0.7]) for (let i = 0; i + 1 < L.length; i++) B.tube([x, L[i].y, L[i].a + (L[i].b - L[i].a) * k], [x, L[i + 1].y, L[i + 1].a + (L[i + 1].b - L[i + 1].a) * k], 0.0017, 0.0017, 6, LAYER.rubber, col, { caps: i === 0 || i + 2 === L.length });
}
// 形の端（銃の座標）
function bounds(M) { const o = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < M.n; i++) for (let k = 0; k < 3; k++) { const q = M.v[i * 15 + k]; if (q < o[k]) o[k] = q; if (q > o[3 + k]) o[3 + k] = q; } return o; }
// 銃の座標 → 手の弾倉の座標の変換（3x4）: up = 口の向き（→ +Y）、fr = 弾の先の向き（→ +Z）、c = 口の真ん中（→ 原点）。どれも銃の座標
function axes(up, fr, c) {
  const X = [up[1] * fr[2] - up[2] * fr[1], up[2] * fr[0] - up[0] * fr[2], up[0] * fr[1] - up[1] * fr[0]], d = (a) => -(a[0] * c[0] + a[1] * c[1] + a[2] * c[2]);
  return [X[0], up[0], fr[0], X[1], up[1], fr[1], X[2], up[2], fr[2], d(X), d(up), d(fr)];
}
