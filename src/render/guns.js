// 銃の見た目（ローポリの実銃）。ローカル: X=左、Y=上、Z=前（銃口）。原点は引き金の上の銃身の軸。
// 部品: 本体・弾倉（リロードで動く）・前の握り（ポンプ）。照準の高さと目の位置（ADS）、手の位置、銃口の位置も返す。
import { MeshBuilder, hex, mulc, cross, nrm } from './build.js';
import { LAYER } from './textures.js';
import { WEAPONS } from '../engine/data/weapons.js';

const K = {
  blk: hex('#2d2f34'), dg: hex('#3b3e44'), mg: hex('#565a61'), steel: hex('#6c7178'), fde: hex('#a08766'), wood: hex('#6b4529'), woodL: hex('#8a5a34'),
  od: hex('#47502f'), grn: hex('#2a2f28'), orange: hex('#d46224'), yel: hex('#d8b62a'), plum: hex('#4a2a22'), smoke: hex('#4a4640'), tan: hex('#b39a72'), brass: hex('#b08a3e'),
};

// 面取りの幅: 部品の一番細い所の2割（0.6〜4mm）。小さな部品ほど細かく、縁に光が乗る
const bev = (a, b, c) => Math.max(0.0006, Math.min(0.004, Math.min(a, b, c) * 0.2));
// 向きのある箱（中心 c、軸 u v w、半分の長さ）。面取りつき
function obox(B, c, u, v, w, hu, hv, hw, layer, col) {
  const prev = B.xf;
  B.xf = compose(prev, [u[0], u[1], u[2], v[0], v[1], v[2], w[0], w[1], w[2], c[0], c[1], c[2]]);
  B.bbox(-hu, -hv, -hw, hu, hv, hw, bev(hu * 2, hv * 2, hw * 2), layer, col);
  B.xf = prev;
}
// 変換を重ねる（P のあとに L）。どちらも [X列, Y列, Z列, 移動] の12個
function compose(P, L) {
  if (!P) return L;
  const r = (x, y, z) => [P[0] * x + P[3] * y + P[6] * z, P[1] * x + P[4] * y + P[7] * z, P[2] * x + P[5] * y + P[8] * z];
  const a = r(L[0], L[1], L[2]), b = r(L[3], L[4], L[5]), c = r(L[6], L[7], L[8]), t = r(L[9], L[10], L[11]);
  return [a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], t[0] + P[9], t[1] + P[10], t[2] + P[11]];
}
// 一部の形だけずらす・伸ばす（銃床を縮める、長い弾倉）
function withXf(B, m, fn) { const prev = B.xf; B.xf = compose(prev, m); fn(); B.xf = prev; }
const T = (dx, dy, dz) => [1, 0, 0, 0, 1, 0, 0, 0, 1, dx, dy, dz];
const SY = (k, y0) => [1, 0, 0, 0, k, 0, 0, 0, 1, 0, y0 * (1 - k), 0];
// 銃床: 縮める（前へ）・重い（後ろへ少し、当て物を厚く）・たたむ（描かない。fold があれば横にたたんだ形）
function stk(B, o, fn0, fold0) {
  const st = o.stock || 'std';
  // 銃床は樹脂（書いていない部品）
  const poly = (f) => () => { const sv = B.defL; B.defL = LAYER.rubber; try { f(); } finally { B.defL = sv; } };
  const fn = poly(fn0), fold = fold0 ? poly(fold0) : null;
  if (st === 'fold') { if (fold) fold(); return; }
  if (st === 'short') return withXf(B, T(0, 0, 0.065), fn);
  if (st === 'heavy') return withXf(B, T(0, 0, -0.012), fn);
  fn();
}
// 本体が樹脂の銃（受け・握り・覆いが強化樹脂。銃身・遊底など金属は層を書いてある）
const POLY_BODY = new Set(['g36', 'ump', 'mp7', 'p90', 'aug', 'tavor', 'vector', 'mp9', 'evo', 'ksg', 'usp', 'fiveseven', 'glock']);
// 傾いた握り: 上の点 (y0,z0) から下の点 (y1,z1) へ、厚さ x、前後 d
function grip(B, y0, z0, y1, z1, hx, hd, col, layer = LAYER.rubber) {
  const c = [0, (y0 + y1) / 2, (z0 + z1) / 2];
  let v = nrm([0, y0 - y1, z0 - z1]);
  const L = Math.hypot(y0 - y1, z0 - z1) / 2;
  const u = [1, 0, 0], w = cross(u, v);
  obox(B, c, u, v, w, hx, L, hd, layer, col);
}
// 層（12-11 11:10「艶感かなりいい塩梅…一部の銃の金属部分でないところも金属のような見た目」）: 書いていない部品は B.defL（樹脂の銃の本体・銃床・弾倉は
//  LAYER.rubber＝樹脂のにぶい照り）、なければ塗装（LAYER.paint）
const bx = (B, x0, y0, z0, x1, y1, z1, col, layer) => { layer = layer ?? B.defL ?? LAYER.paint; const a = Math.min(x0, x1), b = Math.min(y0, y1), c = Math.min(z0, z1), d = Math.max(x0, x1), e = Math.max(y0, y1), g = Math.max(z0, z1); B.bbox(a, b, c, d, e, g, bev(d - a, e - b, g - c), layer, col); };
const sbx = (B, hx, y0, z0, y1, z1, col, layer) => bx(B, -hx, y0, z0, hx, y1, z1, col, layer);
// 色（仕上げ）を変えている間も、銃身などの筒は元の暗い色のまま
let FINACT = null;
const K0 = { blk: K.blk, dg: K.dg, fde: K.fde };
const tz = (B, z0, z1, r, y, col, seg = 8, r1, x = 0) => {
  if (FINACT && (col === FINACT[0] || col === FINACT[1])) col = col === FINACT[0] ? K0.blk : K0.dg;
  B.tube([x, y, z0], [x, y, z1], r, r1 ?? r, seg, LAYER.metal, col, { caps: true });
};
// 照門（のぞき穴の輪）: 照準の線 y を中心に、まわりの枠だけ
// 照準器を載せたときは、レールの上の照門はたたむ（照準器の窓に重ならないように）
let OPTIC = false;
function peep(B, y, z, col = K.blk, base) {
  if (OPTIC && base != null) { bx(B, -0.0075, base, z - 0.009, 0.0075, base + 0.0055, z + 0.009, col); return; }
  const h = 0.0105, t = 0.0028, d = 0.006;
  bx(B, h, y - h, z - d, h - t, y + h, z + d, col); bx(B, -h, y - h, z - d, -h + t, y + h, z + d, col);
  bx(B, -h, y + h - t, z - d, h, y + h, z + d, col); bx(B, -h, y - h, z - d, h, y - h + t, z + d, col);
  if (base != null) bx(B, -0.006, base, z - d, 0.006, y - h, z + d, col);
}
// 照門（切り欠き）: 2本の柱のすき間から見る（拳銃など）
// 拳銃の夜光の点（12-04 12:15「ハンドガンのサイトにドットが表示されないものがある」）: 照星に 1 つ・照門に 2 つ（3 点の照準。
//  夜は薄く光るトリチウムの点。拳銃の素の照準のときだけ。PDOT）
let PDOT = false;
const DOTC = [0.86, 0.95, 0.82];
function dot(B, x, y, z) { B.emit = 1.25; B.box(x - 0.0013, y - 0.0013, z - 0.0006, x + 0.0013, y + 0.0013, z, LAYER.plain, DOTC); B.emit = 0; }
function notch(B, y, z, col = K.blk, base) {
  const g = 0.0032, w = 0.0085, d = 0.005;
  bx(B, g, base ?? y - 0.007, z - d, w, y + 0.0015, z + d, col); bx(B, -g, base ?? y - 0.007, z - d, -w, y + 0.0015, z + d, col);
  if (PDOT) { dot(B, (g + w) / 2, y - 0.0025, z - d); dot(B, -(g + w) / 2, y - 0.0025, z - d); }
}
// 照星（細い柱）: 先が照準の線
function post(B, y, z, col = K.blk, base) {
  if (OPTIC && base != null) {
    bx(B, -0.0016, base, z - 0.003, 0.0016, base + 0.002, z + (y - base), col);
    return;
  }
  bx(B, -0.0016, base ?? y - 0.014, z - 0.003, 0.0016, y + 0.0004, z + 0.003, col);
  if (PDOT) { bx(B, -0.0021, y - 0.0045, z - 0.0032, 0.0021, y - 0.0005, z - 0.0026, col); dot(B, 0, y - 0.0025, z - 0.0032); }
}

// 曲がった弾倉（上 z0..z1、y0 から下へ、段ごとに前へ）
function curvedMag(B, z0, z1, y0, len, curve, hx, col, segs = 3) {
  const h = len / segs;
  for (let s = 0; s < segs; s++) {
    const a = s / segs, b = (s + 1) / segs;
    const off0 = curve * a * a, off1 = curve * b * b;
    const ya = y0 - h * s, yb = y0 - h * (s + 1);
    // 前後の幅が下へ少し広がる
    const c = [0, (ya + yb) / 2, (z0 + z1) / 2 + (off0 + off1) / 2];
    const v = nrm([0, ya - yb, off0 - off1]);
    const u = [1, 0, 0], w = cross(u, v);
    obox(B, c, u, v, w, hx, Math.hypot(ya - yb, off1 - off0) / 2 + 0.001, (z1 - z0) / 2 * (1 + a * 0.08), B.defL ?? LAYER.paint, col);
  }
}

// ドラム弾倉: 差し込み口の下に短い首、その下に横向きの丸い筒（軸は左右）。twin は2つ並べる（D-60 のような形）
function drumMag(M, well, r, hw, col, twin) {
  const y = well[1], z = well[2];
  sbx(M, 0.012, y - 0.04, z - 0.022, y + 0.004, z + 0.024, col);
  const cy = y - 0.04 - r * 0.8;
  if (twin) for (const sx of [1, -1]) M.tube([sx * 0.003, cy, z], [sx * (0.003 + hw * 2), cy, z], r, r, 14, LAYER.paint, col, { caps: true });
  else M.tube([-hw, cy, z], [hw, cy, z], r, r, 14, LAYER.paint, col, { caps: true });
}

// ---- 型ごとの形
const MODELS = {
  ar15(B, P, o) {
    const mdl = o.mdl || {}, bl = mdl.barrel || 0.26;
    const rc = o.fde ? K.fde : K.blk;
    sbx(B, 0.0125, -0.055, -0.13, 0.0, 0.06, K.dg);                 // 下の機関部
    sbx(B, 0.016, -0.078, 0.0, 0.0, 0.085, K.dg);                   // 弾倉の差し込み口
    sbx(B, 0.014, 0.0, -0.13, 0.042, 0.12, K.dg);                   // 上の機関部
    sbx(B, 0.011, 0.042, -0.125, 0.052, 0.12, K.blk);               // レール
    sbx(B, 0.006, 0.026, -0.152, 0.04, -0.13, K.blk);               // 槓桿
    bx(B, -0.0145, 0.008, -0.03, -0.0148, 0.03, 0.06, K.blk);       // 排莢口
    const hg = mdl.rail === 'hk' ? 0.25 : mdl.rail === 'mcx' ? 0.2 : 0.23, hz = 0.12;
    sbx(B, mdl.rail === 'mcx' ? 0.02 : 0.023, -0.032, hz, 0.04, hz + hg, rc, LAYER.metal);      // ハンドガード
    sbx(B, 0.011, 0.04, hz, 0.052, hz + hg, K.blk);                 // 上のレール
    tz(B, hz + hg, 0.12 + bl, 0.009, 0.006, K.dg);                  // 銃身
    tz(B, 0.12 + bl, 0.12 + bl + 0.045, 0.012, 0.006, K.blk, 6);    // 消炎器
    sbx(B, 0.005, 0.052, hz + hg - 0.025, 0.056, hz + hg - 0.012, K.blk); post(B, 0.064, hz + hg - 0.018, K.blk, 0.056); // 照星
    peep(B, 0.064, -0.1, K.blk, 0.052);                              // 照門
    // 銃床（VR-9 は折りたたみの骨組み。たたむと機関部の横に）
    if (mdl.stock === 'mcx') stk(B, o, () => { sbx(B, 0.006, -0.01, -0.33, 0.026, -0.13, K.blk); sbx(B, 0.018, -0.07, -0.345, 0.032, -0.325, K.dg); }, () => { bx(B, -0.016, -0.01, -0.12, -0.022, 0.026, 0.06, K.blk); });
    else {
      tz(B, -0.13, -0.3, 0.015, 0.012, K.blk);                        // バッファーチューブ
      stk(B, o, () => {
        if (mdl.stock === 'hk') { sbx(B, 0.02, -0.06, -0.33, 0.035, -0.22, K.blk); sbx(B, 0.022, -0.065, -0.345, 0.04, -0.325, K.dg); }
        else { sbx(B, 0.019, -0.055, -0.33, 0.032, -0.21, K.blk); sbx(B, 0.021, -0.072, -0.345, 0.036, -0.325, K.dg); }
        if (o.stock === 'heavy') sbx(B, 0.023, -0.08, -0.36, 0.04, -0.345, hex('#1d1e20'), LAYER.rubber);
      });
    }
    grip(B, -0.05, -0.06, -0.15, -0.1, 0.014, 0.018, K.blk);
    sbx(B, 0.004, -0.078, -0.05, -0.072, 0.005, K.blk);             // 用心金
    P.boreY = 0.006; P.sightY = 0.064; P.eyeZ = -0.24; P.muzzle = 0.12 + bl + 0.045; P.railZ = [-0.1, 0.1]; P.rail2 = [hz + 0.05, hz + hg - 0.03]; P.foreY = -0.032;
    P.gripR = [0, -0.1, -0.08]; P.gripL = [0, -0.04, hz + hg * 0.6]; P.magWell = [0, -0.08, 0.04];
    P.mag = mdl.mag762 ? (M) => sbx(M, 0.0145, -0.075, 0.0, -0.235, 0.088, K.blk) : (M) => curvedMag(M, 0.003, 0.08, -0.075, 0.17, 0.035, 0.012, o.fde ? K.fde : K.blk);
  },
  // M249（軽機関銃）: 箱型の機関部と上ぶた（上にレール）、長い銃身と放熱の覆い、持ち手、たたんだ二脚、下に 100 発の箱
  m249(B, P, o) {
    const d = K.dg, b = K.blk;
    sbx(B, 0.024, -0.05, -0.14, 0.05, 0.12, d, LAYER.metal);        // 機関部
    sbx(B, 0.022, 0.05, -0.12, 0.068, 0.1, b);                      // 上ぶた
    sbx(B, 0.011, 0.068, -0.1, 0.076, 0.08, b);                     // 上のレール
    sbx(B, 0.026, -0.034, 0.12, 0.03, 0.3, b, LAYER.rubber);        // 前の覆い（ハンドガード）
    tz(B, 0.3, 0.54, 0.0105, 0.008, d);                             // 銃身
    tz(B, 0.3, 0.42, 0.016, 0.008, b, 8);                           // 放熱の覆い
    tz(B, 0.54, 0.585, 0.014, 0.008, b, 6);                         // 消炎器
    tz(B, 0.3, 0.47, 0.007, -0.022, d);                             // ガスの筒
    // 光学照準の窓に照星のように映り込む持ち手を側面へ倒す。
    if (OPTIC) {
      bx(B, 0, 0.025, 0.2, 0.07, 0.035, 0.23, b);
      bx(B, 0.06, 0.024, 0.16, 0.07, 0.036, 0.27, b);
    } else {
      sbx(B, 0.005, 0.03, 0.2, 0.1, 0.23, b); sbx(B, 0.006, 0.09, 0.16, 0.1, 0.27, b);
    }
    sbx(B, 0.004, 0.02, 0.52, 0.05, 0.535, b); post(B, 0.06, 0.528, b, 0.05);        // 照星
    peep(B, 0.084, -0.08, b, 0.076);
    for (const sx of [1, -1]) bx(B, sx * 0.004, -0.03, 0.36, sx * 0.012, -0.016, 0.5, b); // たたんだ二脚
    tz(B, -0.14, -0.26, 0.016, 0.0, b);
    stk(B, o, () => { sbx(B, 0.02, -0.065, -0.38, 0.03, -0.22, b, LAYER.rubber); sbx(B, 0.022, -0.075, -0.39, 0.035, -0.37, d); });
    grip(B, -0.05, -0.06, -0.15, -0.1, 0.015, 0.019, b);
    sbx(B, 0.004, -0.078, -0.05, -0.072, 0.0, b);                    // 用心金
    P.boreY = 0.008; P.sightY = 0.084; P.eyeZ = -0.25; P.muzzle = 0.585; P.railZ = [-0.08, 0.06]; P.railY = 0.076; P.rail2 = [0.15, 0.28]; P.foreY = -0.034;
    P.gripR = [0, -0.1, -0.08]; P.gripL = [0, -0.034, 0.22]; P.magWell = [0, -0.05, 0.0];
    // 100 発の箱（機関部の下・左寄り）
    P.mag = (M) => { sbx(M, 0.034, -0.17, -0.04, -0.05, 0.08, hex('#3a3f2c'), LAYER.rubber); sbx(M, 0.036, -0.172, -0.042, -0.164, 0.082, b); };
  },
  g36(B, P, o) {
    const c = K.grn;
    sbx(B, 0.022, -0.045, -0.12, 0.035, 0.18, c, LAYER.rubber);
    sbx(B, 0.016, 0.035, -0.08, 0.075, 0.12, c, LAYER.rubber);      // 持ち手と照準
    peep(B, 0.088, -0.06, c, 0.075); post(B, 0.088, 0.1, c, 0.075);
    sbx(B, 0.024, -0.04, 0.12, 0.03, 0.3, c, LAYER.rubber);         // ハンドガード
    tz(B, 0.3, 0.36, 0.009, 0.0, K.dg); tz(B, 0.36, 0.39, 0.012, 0.0, K.blk, 6);
    // 骨組みの折りたたみ銃床
    stk(B, o, () => { sbx(B, 0.014, 0.0, -0.32, 0.03, -0.12, c, LAYER.rubber); sbx(B, 0.014, -0.07, -0.33, 0.03, -0.3, c, LAYER.rubber); sbx(B, 0.012, -0.07, -0.3, -0.05, -0.15, c, LAYER.rubber); },
      () => { bx(B, -0.022, -0.04, -0.12, -0.034, 0.03, 0.08, c, LAYER.rubber); });
    grip(B, -0.045, -0.04, -0.14, -0.08, 0.015, 0.019, c);
    P.sightY = 0.088; P.eyeZ = -0.22; P.muzzle = 0.39; P.railZ = [-0.06, 0.1]; P.rail2 = [0.16, 0.28]; P.foreY = -0.04; P.railY = 0.075;
    P.gripR = [0, -0.09, -0.06]; P.gripL = [0, -0.045, 0.22]; P.magWell = [0, -0.06, 0.06];
    P.mag = (M) => curvedMag(M, 0.025, 0.1, -0.045, 0.17, 0.04, 0.013, K.smoke);
  },
  scar(B, P, o) {
    const f = K.fde, hv = !!(o.mdl && o.mdl.heavy);
    sbx(B, 0.023, 0.0, -0.15, 0.05, 0.26, f, LAYER.metal);          // 上の機関部（長い）
    sbx(B, 0.011, 0.05, -0.14, 0.06, 0.25, K.blk);
    sbx(B, 0.018, -0.06, -0.12, 0.0, 0.08, f, LAYER.rubber);
    sbx(B, 0.016, -0.08, 0.0, 0.0, 0.085, f, LAYER.rubber);
    const L = hv ? 0.04 : 0;
    tz(B, 0.26, 0.34 + L, 0.0095 + (hv ? 0.0015 : 0), 0.012, K.dg); tz(B, 0.34 + L, 0.385 + L, 0.013, 0.012, K.blk, 6);
    stk(B, o, () => { sbx(B, 0.02, -0.05, -0.38, 0.045, -0.16, f, LAYER.rubber); sbx(B, 0.018, 0.045, -0.33, 0.06, -0.22, f, LAYER.rubber); }, () => { bx(B, -0.022, -0.04, -0.15, -0.034, 0.03, 0.08, f, LAYER.rubber); });
    grip(B, -0.05, -0.06, -0.15, -0.1, 0.014, 0.018, K.blk);
    post(B, 0.072, 0.238, K.blk, 0.06); peep(B, 0.072, -0.12, K.blk, 0.06);
    P.boreY = 0.012; P.sightY = 0.072; P.eyeZ = -0.25; P.muzzle = 0.385 + L; P.railZ = [-0.1, 0.12]; P.railY = 0.06; P.rail2 = [0.14, 0.24]; P.foreY = 0.0;
    P.gripR = [0, -0.1, -0.08]; P.gripL = [0, 0.0, 0.2]; P.magWell = [0, -0.08, 0.04];
    P.mag = hv ? (M) => sbx(M, 0.0145, -0.08, 0.0, -0.235, 0.085, K.blk) : (M) => curvedMag(M, 0.003, 0.08, -0.08, 0.16, 0.035, 0.012, K.blk);
  },
  fal(B, P, o) {
    sbx(B, 0.02, -0.035, -0.12, 0.05, 0.15, K.dg, LAYER.metal);
    sbx(B, 0.011, 0.05, -0.1, 0.06, 0.12, K.blk);
    sbx(B, 0.026, -0.04, 0.15, 0.03, 0.32, K.blk, LAYER.rubber);
    tz(B, 0.32, 0.42, 0.011, 0.01, K.dg); tz(B, 0.42, 0.47, 0.015, 0.01, K.blk, 6);
    stk(B, o, () => sbx(B, 0.02, -0.06, -0.36, 0.035, -0.12, K.blk, LAYER.rubber), () => { bx(B, -0.022, -0.035, -0.12, -0.03, 0.03, 0.1, K.blk, LAYER.rubber); });
    grip(B, -0.035, -0.06, -0.14, -0.1, 0.015, 0.019, K.blk);
    post(B, 0.066, 0.308, K.blk, 0.05); peep(B, 0.066, -0.09, K.blk, 0.05);
    P.boreY = 0.01; P.sightY = 0.066; P.eyeZ = -0.25; P.muzzle = 0.47; P.railZ = [-0.08, 0.1]; P.railY = 0.06; P.rail2 = [0.18, 0.3]; P.foreY = -0.04;
    P.gripR = [0, -0.095, -0.08]; P.gripL = [0, -0.045, 0.24]; P.magWell = [0, -0.05, 0.04];
    P.mag = (M) => sbx(M, 0.013, -0.04, 0.0, -0.2, 0.075, K.dg);
  },
  mp5(B, P, o) {
    const sd = o.mdl && o.mdl.sd, kk = o.mdl && o.mdl.k;
    if (kk) {
      // RS-9K PDW: 短い機関部、前の縦の握り、折りたたみの銃床
      sbx(B, 0.018, -0.02, -0.12, 0.04, 0.08, K.blk, LAYER.metal);
      tz(B, 0.06, 0.15, 0.012, 0.036, K.blk);
      sbx(B, 0.016, -0.065, -0.07, -0.02, 0.02, K.blk, LAYER.rubber);
      grip(B, -0.05, -0.065, -0.14, -0.09, 0.015, 0.018, K.blk);
      sbx(B, 0.013, -0.115, 0.07, -0.02, 0.095, K.blk, LAYER.rubber);
      tz(B, 0.08, 0.16, 0.011, 0.0, K.dg);
      post(B, 0.06, 0.13, K.blk, 0.044); sbx(B, 0.005, 0.036, 0.12, 0.044, 0.14, K.blk);
      peep(B, 0.06, -0.09, K.blk, 0.04);
      stk(B, o, () => { sbx(B, 0.005, -0.02, -0.33, 0.012, -0.12, K.blk); sbx(B, 0.017, -0.065, -0.34, 0.025, -0.32, K.blk, LAYER.rubber); }, () => { bx(B, -0.02, -0.02, -0.11, -0.025, 0.01, 0.06, K.blk); });
      P.sightY = 0.06; P.eyeZ = -0.21; P.muzzle = 0.16; P.railZ = [-0.08, 0.05]; P.railY = 0.04; P.rail2 = null; P.foreY = -0.045;
      P.gripR = [0, -0.1, -0.1]; P.gripL = [0, -0.085, 0.083]; P.magWell = [0, -0.03, 0.03];
      P.mag = (M) => curvedMag(M, 0.0, 0.055, -0.02, 0.17, 0.055, 0.011, K.blk);
      return;
    }
    sbx(B, 0.018, -0.02, -0.15, 0.04, 0.12, K.blk, LAYER.metal);
    tz(B, 0.08, 0.27, 0.012, 0.036, K.blk);                         // 槓桿の筒
    sbx(B, 0.016, -0.065, -0.08, -0.02, 0.02, K.blk, LAYER.rubber); // 引き金の部分
    grip(B, -0.05, -0.065, -0.14, -0.09, 0.015, 0.018, K.blk);
    if (sd) { tz(B, 0.06, 0.38, 0.025, 0.0, K.dg, 10); post(B, 0.06, 0.3, K.blk, 0.025); }
    else {
      sbx(B, 0.025, -0.045, 0.1, 0.022, 0.25, K.blk, LAYER.rubber); // ハンドガード
      tz(B, 0.25, 0.31, 0.011, 0.0, K.dg);
      B.tube([0, 0.06, 0.265], [0, 0.06, 0.285], 0.016, 0.016, 8, LAYER.metal, K.blk, { caps: false }); // 前の照星の輪
      post(B, 0.06, 0.275, K.blk, 0.044); sbx(B, 0.005, 0.036, 0.262, 0.044, 0.288, K.blk);
    }
    peep(B, 0.06, -0.098, K.blk, 0.04);                              // ドラムの照門
    stk(B, o, () => sbx(B, 0.019, -0.06, -0.36, 0.03, -0.15, K.blk, LAYER.rubber));  // 固定の銃床
    P.sightY = 0.06; P.eyeZ = -0.22; P.muzzle = sd ? 0.38 : 0.31; P.railZ = [-0.08, 0.08]; P.railY = 0.04; P.rail2 = [0.12, 0.22]; P.foreY = -0.045;
    P.gripR = [0, -0.1, -0.1]; P.gripL = [0, -0.05, sd ? 0.2 : 0.18]; P.magWell = [0, -0.03, 0.06];
    P.mag = (M) => curvedMag(M, 0.03, 0.085, -0.02, 0.17, 0.055, 0.011, K.blk);
  },
  ump(B, P, o) {
    sbx(B, 0.025, -0.05, -0.13, 0.04, 0.2, K.blk, LAYER.rubber);
    sbx(B, 0.011, 0.04, -0.12, 0.05, 0.12, K.blk);
    tz(B, 0.2, 0.27, 0.011, 0.0, K.dg);
    stk(B, o, () => { sbx(B, 0.012, -0.03, -0.35, 0.03, -0.13, K.blk, LAYER.rubber); sbx(B, 0.013, -0.075, -0.36, 0.03, -0.33, K.blk, LAYER.rubber); });
    grip(B, -0.05, -0.08, -0.15, -0.11, 0.015, 0.019, K.blk);
    post(B, 0.062, 0.188, K.blk, 0.05); peep(B, 0.062, -0.092, K.blk, 0.05);
    P.sightY = 0.062; P.eyeZ = -0.22; P.muzzle = 0.27; P.railZ = [-0.1, 0.1]; P.railY = 0.05; P.rail2 = [0.12, 0.19]; P.foreY = -0.05;
    P.gripR = [0, -0.11, -0.11]; P.gripL = [0, -0.055, 0.15]; P.magWell = [0, -0.05, 0.04];
    P.mag = (M) => sbx(M, 0.013, -0.05, 0.005, -0.2, 0.07, K.blk);
  },
  mpx(B, P, o) {
    sbx(B, 0.013, -0.05, -0.1, 0.0, 0.05, K.dg);
    sbx(B, 0.014, 0.0, -0.1, 0.04, 0.1, K.dg);
    sbx(B, 0.011, 0.04, -0.095, 0.05, 0.22, K.blk);
    sbx(B, 0.021, -0.028, 0.1, 0.04, 0.22, K.blk, LAYER.metal);
    tz(B, 0.22, 0.27, 0.01, 0.006, K.dg); tz(B, 0.27, 0.3, 0.012, 0.006, K.blk, 6);
    stk(B, o, () => { tz(B, -0.1, -0.24, 0.012, 0.01, K.blk); sbx(B, 0.018, -0.05, -0.3, 0.03, -0.2, K.blk); });
    post(B, 0.064, 0.2, K.blk, 0.05); peep(B, 0.064, -0.08, K.blk, 0.05);
    grip(B, -0.05, -0.04, -0.15, -0.08, 0.014, 0.018, K.blk);
    P.boreY = 0.006; P.sightY = 0.064; P.eyeZ = -0.22; P.muzzle = 0.3; P.railZ = [-0.08, 0.1]; P.rail2 = [0.12, 0.2]; P.foreY = -0.028;
    P.gripR = [0, -0.1, -0.06]; P.gripL = [0, -0.035, 0.17]; P.magWell = [0, -0.06, 0.03];
    P.mag = (M) => curvedMag(M, 0.008, 0.055, -0.05, 0.16, 0.012, 0.01, K.blk, 2);
  },
  mp7(B, P, o) {
    sbx(B, 0.022, -0.045, -0.08, 0.045, 0.12, K.blk, LAYER.rubber);
    sbx(B, 0.011, 0.045, -0.07, 0.055, 0.1, K.blk);
    tz(B, 0.12, 0.18, 0.01, 0.0, K.dg);
    sbx(B, 0.014, -0.11, 0.06, -0.045, 0.085, K.blk, LAYER.rubber);  // 折りたたみの前の握り
    stk(B, o, () => { sbx(B, 0.006, -0.01, -0.26, 0.01, -0.08, K.dg); sbx(B, 0.02, -0.06, -0.27, 0.02, -0.25, K.blk, LAYER.rubber); });
    grip(B, -0.045, -0.02, -0.15, -0.045, 0.016, 0.02, K.blk);
    post(B, 0.064, 0.09, K.blk, 0.055); peep(B, 0.064, -0.058, K.blk, 0.055);
    P.sightY = 0.064; P.eyeZ = -0.2; P.muzzle = 0.18; P.railZ = [-0.06, 0.08]; P.railY = 0.055; P.rail2 = [0.03, 0.1]; P.foreY = -0.045;
    P.gripR = [0, -0.095, -0.035]; P.gripL = [0, -0.09, 0.075]; P.magWell = [0, -0.12, -0.04];
    P.mag = (M) => { grip(M, -0.07, -0.025, -0.2, -0.055, 0.012, 0.014, K.blk); };
    P.noMagWellFront = true;
  },
  m4super(B, P, o) {
    sbx(B, 0.02, -0.04, -0.12, 0.045, 0.12, K.blk, LAYER.metal);
    tz(B, 0.12, 0.42, 0.013, -0.018, K.blk);                        // 筒の弾倉
    tz(B, 0.12, 0.47, 0.011, 0.02, K.dg);                           // 銃身
    sbx(B, 0.022, -0.045, 0.12, 0.01, 0.3, K.blk, LAYER.rubber);    // 先台
    sbx(B, 0.011, 0.045, -0.1, 0.055, 0.1, K.blk);
    peep(B, 0.062, -0.1, K.blk, 0.045); post(B, 0.062, 0.448, K.blk, 0.032);
    stk(B, o, () => { tz(B, -0.12, -0.3, 0.014, 0.0, K.blk); sbx(B, 0.02, -0.07, -0.36, 0.03, -0.28, K.blk); });
    grip(B, -0.04, -0.06, -0.14, -0.1, 0.015, 0.019, K.blk);
    P.sightY = 0.062; P.eyeZ = -0.24; P.muzzle = 0.47; P.railZ = [-0.08, 0.08]; P.railY = 0.055; P.rail2 = null; P.foreY = -0.045;
    P.gripR = [0, -0.095, -0.08]; P.gripL = [0, -0.05, 0.22]; P.magWell = [0, -0.04, 0.05]; P.tube = true; P.tubeMag = [-0.018, 0.42, 0.013]; P.boreY = 0.02;
  },
  r870(B, P, o) {
    const m = o.mdl || {};
    const L = m.long ? 0.06 : 0;
    const furn = m.orange ? K.orange : (m.black ? K.blk : K.dg);
    sbx(B, 0.019, -0.035, -0.11, 0.04, 0.12, m.orange ? K.dg : K.mg, LAYER.metal);
    tz(B, 0.12, 0.37 + L, 0.012, -0.014, K.blk);
    tz(B, 0.12, 0.43 + L, 0.011, 0.018, K.dg);
    sbx(B, 0.004, 0.03, 0.4 + L, 0.045, 0.415 + L, K.blk);
    if (m.spas) {
      // DS-12: 穴の開いた放熱の覆いと、金属の折りたたみ銃床（上へたたむ）
      B.tube([0, 0.018, 0.13], [0, 0.018, 0.4], 0.018, 0.018, 8, LAYER.metal, K.dg, { caps: false });
      grip(B, -0.035, -0.06, -0.14, -0.1, 0.016, 0.02, K.blk);
      stk(B, o, () => { bx(B, 0.012, -0.02, -0.38, 0.016, 0.02, -0.12, K.dg); bx(B, -0.012, -0.02, -0.38, -0.016, 0.02, -0.12, K.dg); sbx(B, 0.016, -0.08, -0.39, 0.03, -0.37, K.dg); });
    } else {
      stk(B, o, () => sbx(B, 0.02, -0.065, -0.36, 0.035, -0.12, furn, LAYER.rubber));
      grip(B, -0.035, -0.06, -0.13, -0.09, 0.015, 0.019, furn);
    }
    P.sightY = 0.046; P.eyeZ = -0.25; P.muzzle = 0.43 + L; P.railZ = [-0.08, 0.06]; P.railY = 0.04; P.rail2 = null; P.foreY = -0.035;
    P.gripR = [0, -0.085, -0.08]; P.gripL = [0, -0.035, 0.22]; P.magWell = [0, -0.035, 0.05]; P.tube = true; P.tubeMag = [-0.014, 0.37 + L, 0.012]; P.boreY = 0.018;
    P.pump = (M) => { sbx(M, 0.021, -0.037, 0.15, 0.008, 0.29, furn, LAYER.rubber); };
    P.pumpZ = 0.08;
  },
  // ボルトアクションの狙撃銃（AT308）: 丸い機関部・骨組みの銃床（頬当てを高く）・太い銃身・たたんだ二脚・箱弾倉。
  // ボルト（後ろの覆いと右の槓桿）は別の部品で、撃つたびに右手で起こして引き、押して倒す（P.bolt）
  bolt(B, P, o) {
    const c = K.blk;
    tz(B, -0.13, 0.11, 0.0178, 0.002, K.dg, 12);                     // 機関部（丸い）
    bx(B, -0.0165, -0.002, -0.07, -0.0182, 0.012, -0.015, hex('#121316')); // 排莢口（右）
    sbx(B, 0.011, 0.018, -0.135, 0.03, 0.125, c);                      // 上のレール（スコープ）
    sbx(B, 0.024, -0.058, -0.12, -0.004, 0.12, c, LAYER.metal);       // 銃床の骨組み（機関部の下）
    sbx(B, 0.02, -0.07, -0.005, -0.04, 0.088, c, LAYER.metal);        // 弾倉の差し込み口
    sbx(B, 0.025, -0.034, 0.12, 0.024, 0.4, c, LAYER.metal);          // 先台（銃身に触れない筒）
    sbx(B, 0.011, 0.024, 0.12, 0.032, 0.3, c);                        // 先台の上のレール
    for (const sx of [1, -1]) for (const z of [0.17, 0.23, 0.29, 0.35]) bx(B, sx * 0.0252, -0.018, z, sx * 0.0256, 0.008, z + 0.035, hex('#17181b')); // 横の穴
    tz(B, 0.11, 0.625, 0.0128, 0, K.dg, 10, 0.0105);                  // 太い銃身（先へ細く）
    tz(B, 0.625, 0.64, 0.0112, 0, K.blk, 8);                          // ねじの覆い
    // 二脚（たたんで銃身の下へ）
    sbx(B, 0.014, -0.048, 0.355, -0.032, 0.395, c, LAYER.metal);
    for (const sx of [1, -1]) bx(B, sx * 0.003, -0.05, 0.38, sx * 0.0135, -0.04, 0.58, K.dg, LAYER.metal);
    // 握りと用心金・引き金
    grip(B, -0.052, -0.058, -0.155, -0.1, 0.015, 0.02, c);
    sbx(B, 0.004, -0.083, -0.07, -0.077, 0.004, c);
    sbx(B, 0.0025, -0.072, -0.045, -0.058, -0.039, K.steel);
    // 銃床: 骨組みの背と、高い頬当て、床尾（ゴム）、下の支え
    sbx(B, 0.016, -0.036, -0.4, -0.006, -0.12, c, LAYER.metal);
    sbx(B, 0.019, -0.006, -0.36, 0.036, -0.2, c, LAYER.rubber);
    sbx(B, 0.021, -0.125, -0.428, 0.04, -0.4, hex('#1d1e20'), LAYER.rubber);
    grip(B, -0.036, -0.24, -0.118, -0.4, 0.012, 0.011, c);
    P.boreY = 0; P.sightY = 0.07; P.eyeZ = -0.27; P.muzzle = 0.64; P.railZ = [-0.12, 0.12]; P.railY = 0.03; P.rail2 = [0.16, 0.36]; P.foreY = -0.034;
    P.gripR = [0, -0.1, -0.1]; P.gripL = [0, -0.046, 0.27]; P.magWell = [0, -0.065, 0.04];
    P.mag = (M) => sbx(M, 0.0155, -0.068, 0.006, -0.128, 0.08, c);
    // ボルト（動く部品）: 後ろの覆いと、右へ出た槓桿・先の丸い握り
    P.pump = (M) => {
      tz(M, -0.168, -0.13, 0.0135, 0.002, c, 10);
      const u = nrm([-1, -0.62, -0.18]), v = nrm(cross([0, 0, 1], u)), w = cross(u, v);
      obox(M, [-0.032, -0.006, -0.088], u, v, w, 0.019, 0.0035, 0.0035, LAYER.metal, K.steel);
      M.tube([-0.05, -0.016, -0.093], [-0.061, -0.023, -0.096], 0.0068, 0.0068, 8, LAYER.metal, c, { caps: true });
    };
    P.pumpZ = 0.085; P.bolt = true; P.boltPt = [-0.056, -0.02, -0.095];
  },
  pepper(B, P, o) {
    sbx(B, 0.022, -0.04, -0.12, 0.04, 0.16, K.blk, LAYER.rubber);
    sbx(B, 0.02, -0.03, 0.16, 0.025, 0.24, K.yel, LAYER.rubber);
    tz(B, 0.24, 0.34, 0.012, 0.0, K.blk);
    sbx(B, 0.011, 0.04, -0.1, 0.05, 0.12, K.blk);
    sbx(B, 0.016, -0.06, -0.34, 0.03, -0.12, K.blk, LAYER.rubber);
    grip(B, -0.04, -0.06, -0.14, -0.1, 0.015, 0.019, K.blk);
    P.sightY = 0.064; P.eyeZ = -0.22; P.muzzle = 0.34; P.railZ = [-0.08, 0.1]; P.railY = 0.05; P.rail2 = null; P.foreY = -0.03;
    P.gripR = [0, -0.095, -0.08]; P.gripL = [0, -0.035, 0.2]; P.magWell = [0, -0.05, 0.04];
    P.mag = (M) => sbx(M, 0.014, -0.04, 0.0, -0.15, 0.06, K.yel);
  },
  glock(B, P, o) {
    const m = o.mdl || {}, sh = m.short ? 0.015 : 0, c = m.coyote ? hex('#8c7556') : K.blk, fr = m.coyote ? hex('#9c8463') : K.dg;
    sbx(B, 0.0125, 0.0, -0.085, 0.031, 0.105 - sh, c, LAYER.metal);      // スライド
    sbx(B, 0.013, -0.021, -0.065, 0.0, 0.1 - sh, fr, LAYER.rubber);    // フレーム
    grip(B, -0.015, -0.05, -0.125 + sh * 0.6, -0.075, 0.0145, 0.022, fr);
    sbx(B, 0.004, -0.045, -0.02, -0.04, 0.035, fr);
    post(B, 0.035, 0.094 - sh, K.blk, 0.031); notch(B, 0.035, -0.075, K.blk, 0.031);
    if (o.mdl && o.mdl.comp) for (const z of [0.07, 0.085]) sbx(B, 0.006, 0.03, z, 0.0315, z + 0.006, hex('#555'));
    P.boreY = 0.016; P.sightY = 0.035; P.eyeZ = -0.42; P.muzzle = 0.105 - sh; P.railZ = null; P.rail2 = [0.03, 0.09 - sh]; P.foreY = -0.021; P.pistol = true;
    P.gripR = [0, -0.07, -0.065]; P.gripL = [0.02, -0.075, -0.055]; P.magWell = [0, -0.13 + sh * 0.6, -0.08];
    P.mag = (M) => grip(M, -0.08, -0.06, -0.135 + sh * 0.6, -0.08, 0.011, 0.018, K.blk);
    P.slide = true;
  },
  m1911(B, P, o) {
    const m = o.mdl || {};
    const sc = m.tan ? K.tan : K.steel;
    sbx(B, 0.012, 0.0, -0.09, 0.03, 0.125, sc, LAYER.metal);
    sbx(B, 0.0125, -0.02, -0.07, 0.0, 0.11, sc, LAYER.metal);
    grip(B, -0.012, -0.06, -0.125, -0.085, 0.0145, 0.02, m.tan ? K.tan : K.woodL, m.tan ? LAYER.rubber : LAYER.wood);
    sbx(B, 0.004, -0.045, -0.02, -0.04, 0.03, sc);
    post(B, 0.034, 0.118, K.blk, 0.03); notch(B, 0.034, -0.08, K.blk, 0.03);
    sbx(B, 0.004, 0.012, -0.1, 0.03, -0.088, K.blk); // 撃鉄
    P.boreY = 0.015; P.sightY = 0.034; P.eyeZ = -0.42; P.muzzle = 0.125; P.railZ = null; P.rail2 = m.rail ? [0.03, 0.1] : null; P.foreY = -0.02; P.pistol = true;
    P.gripR = [0, -0.07, -0.075]; P.gripL = [0.02, -0.075, -0.065]; P.magWell = [0, -0.13, -0.09];
    P.mag = (M) => grip(M, -0.085, -0.075, -0.132, -0.09, 0.01, 0.016, K.blk);
    P.slide = true;
  },
  makarov(B, P, o) {
    sbx(B, 0.0115, 0.0, -0.075, 0.028, 0.09, K.dg, LAYER.metal);
    sbx(B, 0.012, -0.018, -0.06, 0.0, 0.085, K.dg, LAYER.metal);
    grip(B, -0.012, -0.05, -0.11, -0.07, 0.0135, 0.019, hex('#3a2a22'));
    sbx(B, 0.004, -0.04, -0.02, -0.036, 0.025, K.dg);
    post(B, 0.032, 0.085, K.dg, 0.028); notch(B, 0.032, -0.07, K.dg, 0.028);
    P.sightY = 0.032; P.eyeZ = -0.42; P.muzzle = 0.09; P.railZ = null; P.rail2 = null; P.foreY = -0.018; P.pistol = true;
    P.gripR = [0, -0.065, -0.06]; P.gripL = [0.02, -0.07, -0.05]; P.magWell = [0, -0.115, -0.075];
    P.mag = (M) => grip(M, -0.075, -0.06, -0.118, -0.075, 0.01, 0.015, K.blk);
    P.slide = true;
  },
  usp(B, P, o) {
    sbx(B, 0.0135, 0.0, -0.09, 0.032, 0.11, K.blk, LAYER.metal);
    sbx(B, 0.014, -0.023, -0.07, 0.0, 0.105, K.dg, LAYER.rubber);
    grip(B, -0.015, -0.06, -0.13, -0.085, 0.015, 0.022, K.dg);
    sbx(B, 0.004, -0.046, -0.02, -0.041, 0.035, K.dg);
    post(B, 0.036, 0.103, K.blk, 0.032); notch(B, 0.036, -0.08, K.blk, 0.032);
    P.boreY = 0.016; P.sightY = 0.036; P.eyeZ = -0.42; P.muzzle = 0.11; P.railZ = null; P.rail2 = [0.03, 0.09]; P.foreY = -0.023; P.pistol = true;
    P.gripR = [0, -0.072, -0.075]; P.gripL = [0.02, -0.077, -0.065]; P.magWell = [0, -0.13, -0.09];
    P.mag = (M) => grip(M, -0.085, -0.07, -0.138, -0.09, 0.011, 0.018, K.blk);
    P.slide = true;
  },
  fiveseven(B, P, o) {
    sbx(B, 0.0115, 0.0, -0.085, 0.03, 0.12, K.blk, LAYER.metal);
    sbx(B, 0.012, -0.022, -0.065, 0.0, 0.115, K.dg, LAYER.rubber);
    grip(B, -0.015, -0.055, -0.135, -0.085, 0.014, 0.024, K.dg);
    sbx(B, 0.004, -0.046, -0.02, -0.041, 0.04, K.dg);
    post(B, 0.034, 0.113, K.blk, 0.03); notch(B, 0.034, -0.075, K.blk, 0.03);
    P.boreY = 0.015; P.sightY = 0.034; P.eyeZ = -0.42; P.muzzle = 0.12; P.railZ = null; P.rail2 = [0.03, 0.1]; P.foreY = -0.022; P.pistol = true;
    P.gripR = [0, -0.072, -0.07]; P.gripL = [0.02, -0.077, -0.06]; P.magWell = [0, -0.14, -0.09];
    P.mag = (M) => grip(M, -0.09, -0.07, -0.142, -0.088, 0.01, 0.02, K.blk);
    P.slide = true;
  },
  python(B, P, o) {
    sbx(B, 0.012, -0.01, 0.0, 0.026, 0.155, K.steel, LAYER.metal); // 銃身と下の張り出し
    sbx(B, 0.005, 0.026, 0.0, 0.032, 0.15, K.steel);                // 上のリブ
    tz(B, -0.035, 0.012, 0.021, -0.002, K.steel, 7);                // 回転弾倉
    sbx(B, 0.011, -0.03, -0.06, 0.03, -0.035, K.steel, LAYER.metal);
    grip(B, -0.02, -0.065, -0.12, -0.09, 0.015, 0.02, K.woodL, LAYER.wood);
    sbx(B, 0.004, 0.018, -0.075, 0.034, -0.06, K.steel);
    post(B, 0.038, 0.145, K.steel, 0.032); notch(B, 0.038, -0.05, K.blk, 0.03);
    P.sightY = 0.038; P.eyeZ = -0.42; P.muzzle = 0.155; P.railZ = null; P.rail2 = null; P.foreY = -0.01; P.pistol = true;
    P.gripR = [0, -0.07, -0.08]; P.gripL = [0.02, -0.075, -0.07]; P.magWell = [0, -0.002, -0.012]; P.revolver = true;
  },
  taser(B, P, o) {
    sbx(B, 0.016, -0.01, -0.04, 0.035, 0.1, K.yel, LAYER.rubber);
    sbx(B, 0.018, -0.015, 0.1, 0.035, 0.15, K.blk, LAYER.rubber);
    grip(B, -0.01, -0.03, -0.11, -0.06, 0.015, 0.02, K.blk);
    P.sightY = 0.042; P.eyeZ = -0.42; P.muzzle = 0.15; P.railZ = null; P.rail2 = null; P.foreY = -0.01; P.pistol = true;
    P.gripR = [0, -0.06, -0.045]; P.gripL = [0.02, -0.065, -0.035]; P.magWell = [0, 0.01, 0.13];
  },
  ak(B, P, o) {
    const m = o.mdl || {};
    const poly = m.saiga || m.bizon, wood = m.short ? K.plum : m.vz ? hex('#9a6b3c') : poly ? K.blk : K.wood;
    const longB = m.rpk ? 0.12 : 0;
    sbx(B, 0.018, -0.035, -0.14, 0.03, 0.12, K.dg, LAYER.metal);
    B.tube([0, 0.03, -0.14], [0, 0.03, 0.12], 0.018, 0.018, 7, LAYER.metal, K.dg, { caps: true }); // 上の蓋
    let muz;
    if (m.short || m.bizon) {
      sbx(B, 0.023, -0.035, 0.12, 0.012, 0.2, wood, poly ? LAYER.rubber : LAYER.wood);
      tz(B, 0.2, 0.24, 0.01, 0.0, K.dg); tz(B, 0.24, 0.3, 0.017, 0.0, K.blk, 8); muz = 0.3;
      notch(B, 0.062, 0.13, K.blk, 0.042); post(B, 0.062, 0.235, K.dg, 0.02);
      stk(B, o, () => { sbx(B, 0.006, -0.02, -0.38, 0.015, -0.14, K.dg); sbx(B, 0.016, -0.065, -0.39, 0.015, -0.37, K.dg); }, () => { bx(B, -0.02, -0.03, -0.12, -0.026, 0.012, 0.1, K.dg); }); // 骨組みの銃床
    } else {
      sbx(B, 0.024, -0.04, 0.12, 0.012, 0.3, wood, poly ? LAYER.rubber : LAYER.wood);
      sbx(B, 0.016, 0.015, 0.12, 0.045, 0.27, wood, poly ? LAYER.rubber : LAYER.wood);
      tz(B, 0.3, 0.47 + longB, m.rpk ? 0.011 : 0.009, 0.0, K.dg);
      sbx(B, 0.008, 0.0, 0.42 + longB, 0.048, 0.44 + longB, K.dg); post(B, 0.062, 0.43 + longB, K.dg, 0.048); // 照星の台
      if (m.saiga) { sbx(B, 0.016, -0.012, 0.47, 0.012, 0.52, K.blk); muz = 0.52; } // 散弾の太い銃口
      else { B.tube([0, 0.0, 0.47 + longB], [0, 0.0, 0.5 + longB], 0.012, 0.012, 6, LAYER.metal, K.blk, { caps: true }); muz = 0.5 + longB; }
      if (m.rpk) { for (const sx of [1, -1]) bx(B, sx * 0.004, -0.02, 0.32, sx * 0.008, -0.004, 0.46, K.dg); } // たたんだ二脚
      // 銃床（木・樹脂。細くなる）
      stk(B, o, () => grip(B, 0.01, -0.15, -0.06, -0.42, 0.021, 0.03, wood, poly ? LAYER.rubber : LAYER.wood));
      notch(B, 0.062, 0.05, K.dg, 0.04);
    }
    grip(B, -0.035, -0.055, -0.13, -0.09, 0.015, 0.019, poly ? K.blk : wood, poly ? LAYER.rubber : LAYER.wood);
    sbx(B, 0.004, -0.055, -0.04, -0.05, 0.01, K.dg);
    P.sightY = 0.062; P.eyeZ = -0.26; P.muzzle = muz; P.railZ = m.vz ? [-0.06, 0.08] : null; P.railY = 0.048; P.rail2 = null; P.foreY = -0.04;
    P.gripR = [0, -0.09, -0.075]; P.gripL = [0, -0.045, m.short || m.bizon ? 0.16 : 0.22]; P.magWell = [0, -0.04, 0.08];
    if (m.bizon) P.mag = (M) => { M.tube([0, -0.065, 0.06], [0, -0.065, 0.3], 0.03, 0.03, 10, LAYER.rubber, K.blk, { caps: true }); }; // らせんの筒の弾倉
    else if (m.saiga) P.mag = (M) => sbx(M, 0.017, -0.035, 0.05, -0.17, 0.13, K.blk);
    else if (m.rpk) P.mag = (M) => drumMag(M, P.magWell, 0.072, 0.034, K.dg);
    else P.mag = (M) => curvedMag(M, 0.045, 0.125, -0.035, 0.2, 0.07, 0.013, m.short ? K.plum : m.vz ? K.dg : hex('#5a3a2a'), 3);
    P.sideMount = !m.vz;
  },
  g3(B, P, o) {
    const c = K.grn;
    sbx(B, 0.02, -0.03, -0.15, 0.04, 0.15, c, LAYER.metal);
    tz(B, 0.15, 0.5, 0.013, 0.038, c);
    sbx(B, 0.025, -0.04, 0.15, 0.025, 0.4, c, LAYER.rubber);
    tz(B, 0.4, 0.6, 0.0095, 0.0, K.dg); tz(B, 0.6, 0.65, 0.014, 0.0, K.blk, 6);
    stk(B, o, () => sbx(B, 0.02, -0.07, -0.46, 0.035, -0.15, c, LAYER.rubber));
    grip(B, -0.03, -0.06, -0.13, -0.1, 0.015, 0.019, c);
    peep(B, 0.064, -0.11, K.blk, 0.04); B.tube([0, 0.064, 0.48], [0, 0.064, 0.5], 0.015, 0.015, 8, LAYER.metal, K.blk, { caps: false }); post(B, 0.064, 0.49, K.blk, 0.045);
    P.sightY = 0.064; P.eyeZ = -0.28; P.muzzle = 0.65; P.railZ = [-0.1, 0.1]; P.railY = 0.05; P.rail2 = [0.2, 0.36]; P.foreY = -0.04;
    P.gripR = [0, -0.09, -0.08]; P.gripL = [0, -0.045, 0.28]; P.magWell = [0, -0.035, 0.06];
    P.mag = (M) => sbx(M, 0.014, -0.03, 0.02, -0.2, 0.1, K.blk);
  },
  uzi(B, P, o) {
    sbx(B, 0.022, -0.03, -0.12, 0.04, 0.17, K.dg, LAYER.metal);
    tz(B, 0.17, 0.22, 0.011, 0.0, K.dg);
    grip(B, -0.03, -0.0, -0.13, -0.02, 0.017, 0.024, K.blk);
    sbx(B, 0.005, -0.012, -0.36, 0.005, -0.12, K.dg); sbx(B, 0.016, -0.06, -0.37, 0.005, -0.355, K.dg);
    post(B, 0.054, 0.148, K.dg, 0.04); notch(B, 0.054, -0.092, K.dg, 0.04);
    P.sightY = 0.054; P.eyeZ = -0.24; P.muzzle = 0.22; P.railZ = null; P.rail2 = null; P.foreY = -0.03;
    P.gripR = [0, -0.08, -0.01]; P.gripL = [0, -0.035, 0.12]; P.magWell = [0, -0.12, -0.02];
    P.mag = (M) => grip(M, -0.06, -0.008, -0.22, -0.03, 0.012, 0.016, K.dg);
  },
  tec9(B, P, o) {
    sbx(B, 0.016, -0.02, -0.06, 0.03, 0.05, K.blk, LAYER.metal);
    B.tube([0, 0.008, 0.05], [0, 0.008, 0.2], 0.019, 0.019, 8, LAYER.metal, K.blk, { caps: true });
    grip(B, -0.02, -0.05, -0.11, -0.07, 0.015, 0.02, K.blk);
    post(B, 0.034, 0.195, K.blk, 0.027); notch(B, 0.034, -0.05, K.blk, 0.03);
    P.sightY = 0.034; P.eyeZ = -0.4; P.muzzle = 0.2; P.railZ = null; P.rail2 = null; P.foreY = -0.02; P.pistol = true;
    P.gripR = [0, -0.07, -0.06]; P.gripL = [0.01, -0.08, 0.035]; P.magWell = [0, -0.05, 0.035];
    P.mag = (M) => sbx(M, 0.011, -0.02, 0.02, -0.21, 0.05, K.blk);
  },
  mac10(B, P, o) {
    sbx(B, 0.022, -0.03, -0.1, 0.05, 0.12, K.dg, LAYER.metal);
    tz(B, 0.12, 0.16, 0.012, 0.0, K.dg);
    grip(B, -0.03, -0.02, -0.12, -0.03, 0.017, 0.022, K.dg);
    sbx(B, 0.005, -0.005, -0.25, 0.006, -0.1, K.dg);
    P.sightY = 0.062; P.eyeZ = -0.3; P.muzzle = 0.16; P.railZ = null; P.rail2 = null; P.foreY = -0.03;
    P.gripR = [0, -0.07, -0.025]; P.gripL = [0, -0.035, 0.1]; P.magWell = [0, -0.12, -0.03];
    P.mag = (M) => grip(M, -0.08, -0.025, -0.24, -0.04, 0.013, 0.018, K.dg);
  },
  p90(B, P, o) {
    const c = hex('#2a2c2a');
    sbx(B, 0.03, -0.06, -0.3, 0.06, 0.2, c, LAYER.rubber);
    sbx(B, 0.028, -0.1, -0.12, -0.06, -0.02, c, LAYER.rubber);     // 親指の穴の握り
    sbx(B, 0.026, -0.1, 0.02, -0.06, 0.12, c, LAYER.rubber);
    tz(B, 0.2, 0.25, 0.012, 0.0, K.dg);
    sbx(B, 0.016, 0.06, 0.0, 0.07, 0.08, K.blk); peep(B, 0.095, 0.04, K.blk, 0.07); // 照準の輪
    P.sightY = 0.095; P.eyeZ = -0.12; P.muzzle = 0.25; P.railZ = null; P.rail2 = null; P.foreY = -0.06; P.bullpup = true;
    P.gripR = [0, -0.085, -0.07]; P.gripL = [0, -0.085, 0.07]; P.magWell = [0, 0.065, -0.05];
    P.mag = (M) => sbx(M, 0.024, 0.06, -0.22, 0.085, 0.0, K.smoke);
  },
  // ---- 増やした銃
  aug(B, P, o) {
    const c = hex('#4f5a40');
    sbx(B, 0.028, -0.07, -0.42, 0.035, 0.03, c, LAYER.rubber);               // 体（銃床と一体）
    sbx(B, 0.03, -0.08, -0.445, 0.04, -0.42, K.blk, LAYER.rubber);           // 床尾
    sbx(B, 0.019, 0.035, -0.3, 0.062, 0.15, K.blk, LAYER.metal);             // 上の機関部
    sbx(B, 0.011, 0.062, -0.26, 0.07, 0.1, K.blk);                           // レール
    tz(B, 0.15, 0.43, 0.011, 0.012, K.dg); tz(B, 0.43, 0.47, 0.014, 0.012, K.blk, 6);
    sbx(B, 0.016, -0.1, -0.06, -0.02, 0.08, c, LAYER.rubber);                // 手を包む用心金
    grip(B, -0.04, -0.03, -0.13, -0.06, 0.015, 0.019, c);
    sbx(B, 0.013, -0.12, 0.085, -0.02, 0.115, c, LAYER.rubber);              // 前の縦の握り（一体）
    peep(B, 0.088, -0.2, K.blk, 0.07); post(B, 0.088, 0.09, K.blk, 0.07);
    P.boreY = 0.012; P.sightY = 0.088; P.eyeZ = -0.32; P.muzzle = 0.47; P.railZ = [-0.22, 0.05]; P.railY = 0.07; P.rail2 = null; P.foreY = -0.02; P.bullpup = true;
    P.gripR = [0, -0.1, -0.05]; P.gripL = [0, -0.1, 0.1]; P.magWell = [0, -0.07, -0.13];
    P.mag = (M) => curvedMag(M, -0.17, -0.1, -0.065, 0.16, 0.03, 0.012, K.smoke);
  },
  tavor(B, P, o) {
    const c = K.blk;
    sbx(B, 0.026, -0.07, -0.38, 0.04, 0.05, c, LAYER.rubber);
    sbx(B, 0.028, -0.08, -0.4, 0.045, -0.38, K.dg, LAYER.rubber);
    sbx(B, 0.011, 0.04, -0.32, 0.052, 0.21, K.blk);                          // 長いレール
    sbx(B, 0.022, -0.035, 0.05, 0.04, 0.22, c, LAYER.rubber);                // ハンドガード
    tz(B, 0.22, 0.34, 0.01, 0.006, K.dg); tz(B, 0.34, 0.38, 0.013, 0.006, K.blk, 6);
    sbx(B, 0.016, -0.1, -0.02, -0.05, 0.08, c, LAYER.rubber);
    grip(B, -0.05, 0.0, -0.14, -0.035, 0.015, 0.02, c);
    peep(B, 0.072, -0.25, K.blk, 0.052); post(B, 0.072, 0.19, K.blk, 0.052);
    P.boreY = 0.006; P.sightY = 0.072; P.eyeZ = -0.32; P.muzzle = 0.38; P.railZ = [-0.26, 0.1]; P.railY = 0.052; P.rail2 = [0.08, 0.2]; P.foreY = -0.035; P.bullpup = true;
    P.gripR = [0, -0.1, -0.02]; P.gripL = [0, -0.035, 0.15]; P.magWell = [0, -0.065, -0.125];
    P.mag = (M) => curvedMag(M, -0.16, -0.09, -0.06, 0.16, 0.025, 0.012, K.blk);
  },
  vector(B, P, o) {
    const c = K.blk;
    sbx(B, 0.02, 0.0, -0.13, 0.04, 0.16, c, LAYER.rubber);                    // 上の機関部
    sbx(B, 0.022, -0.1, 0.02, 0.0, 0.16, c, LAYER.rubber);                    // 前の下（ボルトが下へ逃げる箱）
    sbx(B, 0.018, -0.03, -0.12, 0.0, 0.02, c, LAYER.rubber);
    sbx(B, 0.011, 0.04, -0.12, 0.05, 0.15, K.blk);
    tz(B, 0.16, 0.24, 0.011, 0.012, K.dg); tz(B, 0.24, 0.27, 0.013, 0.012, K.blk, 6);
    grip(B, -0.03, -0.02, -0.13, -0.05, 0.014, 0.018, K.blk);
    sbx(B, 0.004, -0.05, -0.04, -0.045, 0.02, K.blk);
    stk(B, o, () => { sbx(B, 0.006, -0.02, -0.33, 0.012, -0.13, K.blk); sbx(B, 0.016, -0.07, -0.34, 0.03, -0.32, K.blk, LAYER.rubber); }, () => { bx(B, -0.02, -0.02, -0.12, -0.026, 0.02, 0.06, K.blk); });
    peep(B, 0.072, -0.1, K.blk, 0.05); post(B, 0.072, 0.13, K.blk, 0.05);
    P.boreY = 0.012; P.sightY = 0.072; P.eyeZ = -0.22; P.muzzle = 0.27; P.railZ = [-0.1, 0.1]; P.railY = 0.05; P.rail2 = [0.17, 0.23]; P.foreY = -0.012;
    P.gripR = [0, -0.095, -0.06]; P.gripL = [0, -0.11, 0.1]; P.magWell = [0, -0.1, 0.105];
    P.mag = (M) => sbx(M, 0.013, -0.1, 0.085, -0.25, 0.13, K.blk);
  },
  mp9(B, P, o) {
    const c = K.blk;
    sbx(B, 0.018, -0.03, -0.1, 0.035, 0.12, c, LAYER.rubber);
    sbx(B, 0.011, 0.035, -0.09, 0.045, 0.11, K.blk);
    tz(B, 0.12, 0.17, 0.01, 0.0, K.dg);
    grip(B, -0.03, 0.0, -0.13, -0.02, 0.015, 0.02, c);                        // 握り（中に弾倉）
    sbx(B, 0.012, -0.105, 0.07, -0.03, 0.095, c, LAYER.rubber);               // 前の縦の握り
    sbx(B, 0.004, -0.06, -0.01, -0.055, 0.06, c);
    stk(B, o, () => { sbx(B, 0.006, -0.01, -0.3, 0.008, -0.1, K.blk); sbx(B, 0.016, -0.06, -0.31, 0.025, -0.29, K.blk, LAYER.rubber); }, () => { bx(B, -0.018, -0.02, -0.09, -0.024, 0.01, 0.08, K.blk); });
    peep(B, 0.065, -0.08, K.blk, 0.045); post(B, 0.065, 0.1, K.blk, 0.045);
    P.sightY = 0.065; P.eyeZ = -0.2; P.muzzle = 0.17; P.railZ = [-0.08, 0.1]; P.railY = 0.045; P.rail2 = null; P.foreY = -0.03;
    P.gripR = [0, -0.08, -0.01]; P.gripL = [0, -0.08, 0.083]; P.magWell = [0, -0.12, -0.02];
    P.mag = (M) => grip(M, -0.06, -0.008, -0.2, -0.03, 0.011, 0.015, K.blk);
  },
  evo(B, P, o) {
    const c = K.blk;
    sbx(B, 0.02, -0.035, -0.12, 0.04, 0.16, c, LAYER.rubber);
    sbx(B, 0.022, -0.04, 0.16, 0.035, 0.26, c, LAYER.rubber);
    sbx(B, 0.011, 0.04, -0.11, 0.05, 0.25, K.blk);
    tz(B, 0.26, 0.3, 0.01, 0.0, K.dg);
    grip(B, -0.045, -0.05, -0.14, -0.085, 0.015, 0.019, c);
    stk(B, o, () => { sbx(B, 0.006, -0.03, -0.33, 0.02, -0.12, K.blk); sbx(B, 0.016, -0.07, -0.34, 0.025, -0.32, K.blk, LAYER.rubber); }, () => { bx(B, -0.02, -0.03, -0.11, -0.026, 0.02, 0.08, K.blk); });
    peep(B, 0.072, -0.08, K.blk, 0.05); post(B, 0.072, 0.23, K.blk, 0.05);
    P.sightY = 0.072; P.eyeZ = -0.22; P.muzzle = 0.3; P.railZ = [-0.1, 0.12]; P.railY = 0.05; P.rail2 = [0.17, 0.25]; P.foreY = -0.04;
    P.gripR = [0, -0.1, -0.08]; P.gripL = [0, -0.045, 0.21]; P.magWell = [0, -0.04, 0.045];
    P.mag = (M) => curvedMag(M, 0.02, 0.07, -0.04, 0.17, 0.02, 0.011, K.smoke, 2);
  },
  ksg(B, P, o) {
    const c = K.blk;
    sbx(B, 0.03, -0.08, -0.4, 0.045, 0.04, c, LAYER.rubber);
    for (const sx of [1, -1]) tz(B, 0.04, 0.36, 0.015, -0.03, K.dg, 8, undefined, sx * 0.016); // 2本の筒の弾倉
    tz(B, 0.04, 0.42, 0.012, 0.012, K.dg);
    sbx(B, 0.011, 0.045, -0.3, 0.056, 0.12, K.blk);
    grip(B, -0.045, -0.03, -0.14, -0.07, 0.015, 0.02, c);
    sbx(B, 0.016, -0.09, -0.06, -0.045, 0.02, c, LAYER.rubber);
    peep(B, 0.08, -0.25, K.blk, 0.056); post(B, 0.08, 0.09, K.blk, 0.056);
    P.sightY = 0.08; P.eyeZ = -0.32; P.muzzle = 0.42; P.railZ = [-0.25, 0.06]; P.railY = 0.056; P.rail2 = [0.16, 0.26]; P.foreY = -0.065; P.bullpup = true;
    P.gripR = [0, -0.095, -0.04]; P.gripL = [0, -0.07, 0.2]; P.magWell = [0, -0.03, 0.1]; P.tube = true; P.boreY = 0.012;
    P.pump = (M) => { sbx(M, 0.034, -0.065, 0.15, -0.0, 0.27, c, LAYER.rubber); for (let z = 0.165; z < 0.26; z += 0.022) sbx(M, 0.0345, -0.06, z, -0.005, z + 0.008, K.dg, LAYER.rubber); };
    P.pumpZ = 0.08;
  },
  m92(B, P, o) {
    sbx(B, 0.012, 0.0, -0.09, 0.022, 0.12, K.blk, LAYER.metal);              // スライド（上が開いている）
    tz(B, 0.02, 0.125, 0.0075, 0.022, K.steel, 8);                           // 見えている銃身
    sbx(B, 0.0125, -0.022, -0.07, 0.0, 0.115, K.blk, LAYER.metal);
    grip(B, -0.012, -0.06, -0.13, -0.085, 0.0145, 0.022, K.dg);
    sbx(B, 0.004, -0.046, -0.025, -0.04, 0.035, K.blk);
    post(B, 0.033, 0.112, K.blk, 0.024); notch(B, 0.033, -0.08, K.blk, 0.024);
    P.boreY = 0.016; P.sightY = 0.033; P.eyeZ = -0.42; P.muzzle = 0.125; P.railZ = null; P.rail2 = [0.03, 0.1]; P.foreY = -0.022; P.pistol = true;
    P.gripR = [0, -0.07, -0.07]; P.gripL = [0.02, -0.075, -0.06]; P.magWell = [0, -0.13, -0.085];
    P.mag = (M) => grip(M, -0.08, -0.07, -0.135, -0.09, 0.011, 0.018, K.blk);
    P.slide = true;
  },
  deagle(B, P, o) {
    const st = K.steel;
    sbx(B, 0.0155, 0.0, -0.1, 0.034, 0.08, st, LAYER.metal);
    sbx(B, 0.013, 0.0, 0.08, 0.036, 0.175, st, LAYER.metal);                 // 三角の銃身
    sbx(B, 0.006, 0.036, -0.05, 0.042, 0.17, st);
    sbx(B, 0.015, -0.025, -0.08, 0.0, 0.14, st, LAYER.metal);
    grip(B, -0.015, -0.065, -0.14, -0.1, 0.017, 0.025, K.blk);
    sbx(B, 0.0045, -0.052, -0.03, -0.046, 0.04, st);
    post(B, 0.046, 0.165, K.blk, 0.042); notch(B, 0.046, -0.09, K.blk, 0.042);
    P.sightY = 0.046; P.eyeZ = -0.42; P.muzzle = 0.175; P.railZ = null; P.rail2 = null; P.foreY = -0.025; P.pistol = true;
    P.gripR = [0, -0.08, -0.085]; P.gripL = [0.022, -0.085, -0.075]; P.magWell = [0, -0.15, -0.1];
    P.mag = (M) => grip(M, -0.095, -0.085, -0.15, -0.105, 0.012, 0.02, K.blk);
    P.slide = true;
  },
  sks(B, P, o) {
    const wd = K.wood;
    sbx(B, 0.017, -0.02, -0.14, 0.03, 0.12, K.dg, LAYER.metal);
    B.tube([0, 0.03, -0.14], [0, 0.03, 0.1], 0.016, 0.016, 7, LAYER.metal, K.dg, { caps: true });
    sbx(B, 0.024, -0.05, -0.05, 0.015, 0.36, wd, LAYER.wood);
    sbx(B, 0.015, 0.015, 0.14, 0.04, 0.3, wd, LAYER.wood);
    tz(B, 0.12, 0.38, 0.009, 0.03, K.dg);
    tz(B, 0.12, 0.56, 0.009, 0.0, K.dg);
    sbx(B, 0.013, -0.09, 0.0, -0.03, 0.08, K.dg, LAYER.metal);              // 固定の弾倉
    stk(B, o, () => grip(B, -0.02, -0.06, -0.08, -0.42, 0.021, 0.035, wd, LAYER.wood));
    sbx(B, 0.004, -0.06, -0.06, -0.055, 0.0, K.dg);
    post(B, 0.06, 0.53, K.dg, 0.03); notch(B, 0.06, 0.08, K.dg, 0.04);
    P.sightY = 0.06; P.eyeZ = -0.27; P.muzzle = 0.56; P.railZ = null; P.rail2 = null; P.foreY = -0.05;
    P.gripR = [0, -0.08, -0.07]; P.gripL = [0, -0.05, 0.25]; P.magWell = [0, 0.04, 0.0];
  },
  mini14(B, P, o) {
    const wd = K.woodL;
    sbx(B, 0.016, -0.015, -0.13, 0.032, 0.1, K.steel, LAYER.metal);
    sbx(B, 0.023, -0.05, -0.04, 0.012, 0.32, wd, LAYER.wood);
    sbx(B, 0.014, 0.012, 0.12, 0.032, 0.28, wd, LAYER.wood);
    tz(B, 0.1, 0.5, 0.009, 0.0, K.steel);
    sbx(B, 0.012, -0.015, 0.3, 0.0135, 0.33, K.steel); // 上は木の上の面（0.012）より少し上（面を重ねない）
    stk(B, o, () => grip(B, -0.02, -0.06, -0.06, -0.4, 0.02, 0.034, wd, LAYER.wood));
    sbx(B, 0.004, -0.06, -0.05, -0.055, 0.005, K.steel);
    peep(B, 0.055, -0.1, K.steel, 0.032); post(B, 0.055, 0.48, K.steel, 0.012);
    P.sightY = 0.055; P.eyeZ = -0.26; P.muzzle = 0.5; P.railZ = null; P.rail2 = null; P.foreY = -0.05;
    P.gripR = [0, -0.08, -0.06]; P.gripL = [0, -0.05, 0.24]; P.magWell = [0, -0.05, 0.045];
    P.mag = (M) => sbx(M, 0.012, -0.05, 0.02, -0.17, 0.07, K.blk);
  },
  skorpion(B, P, o) {
    sbx(B, 0.014, -0.02, -0.11, 0.02, 0.08, K.dg, LAYER.metal);
    tz(B, 0.08, 0.13, 0.008, 0.0, K.dg);
    grip(B, -0.02, -0.04, -0.1, -0.06, 0.013, 0.018, hex('#4a2a1f'), LAYER.wood);
    sbx(B, 0.004, -0.045, -0.03, -0.04, 0.0, K.dg);
    stk(B, o, () => { for (const sx of [1, -1]) bx(B, sx * 0.011, 0.02, -0.11, sx * 0.014, 0.026, 0.06, K.dg); }); // 上にたたんだ針金の銃床
    post(B, 0.034, 0.07, K.dg, 0.02); notch(B, 0.034, -0.09, K.dg, 0.02);
    P.sightY = 0.034; P.eyeZ = -0.3; P.muzzle = 0.13; P.railZ = null; P.rail2 = null; P.foreY = -0.02;
    P.gripR = [0, -0.065, -0.07]; P.gripL = [0, -0.06, 0.03]; P.magWell = [0, -0.02, 0.03];
    P.mag = (M) => curvedMag(M, 0.015, 0.045, -0.02, 0.13, 0.04, 0.009, K.dg, 2);
  },
  sawedoff(B, P, o) {
    for (const sx of [1, -1]) B.tube([sx * 0.0115, 0.0, 0.0], [sx * 0.0115, 0.0, 0.3], 0.0115, 0.0115, 8, LAYER.metal, K.dg, { caps: true });
    sbx(B, 0.022, -0.02, -0.07, 0.015, 0.005, K.dg, LAYER.metal);
    sbx(B, 0.02, -0.03, 0.02, -0.01, 0.15, K.woodL, LAYER.wood);
    grip(B, -0.015, -0.07, -0.11, -0.12, 0.016, 0.022, K.woodL, LAYER.wood);
    P.sightY = 0.018; P.eyeZ = -0.3; P.muzzle = 0.3; P.railZ = null; P.rail2 = null; P.foreY = -0.03;
    P.gripR = [0, -0.07, -0.09]; P.gripL = [0, -0.035, 0.1]; P.magWell = [0, 0.0, 0.0]; P.breakAction = true;
  },
};

// ピストル用ドットサイト（スライドの後ろの上）。rmr: 四角い小窓、sro: 丸い大きな窓
function addPistolDot(B, P, kind = 'pdot') {
  const top = P.sightY - 0.005, z = -0.045;
  if (kind === 'pdotw') {
    sbx(B, 0.012, top, z - 0.024, top + 0.007, z + 0.022, K.blk);
    // 丸い窓の胴: 中の面と縁もある筒（12-03「デルタサイトの縁が透明で赤点が浮いているだけ」）
    B.tube([0, top + 0.021, z - 0.006], [0, top + 0.021, z + 0.01], 0.0148, 0.0148, 14, LAYER.metal, K.blk, { caps: false, inner: 0.0022 });
    sbx(B, 0.006, top + 0.004, z - 0.02, top + 0.009, z - 0.006, K.dg);
    P.sightY = top + 0.021; P.optic = { kind: 'pdotw', z, r: 0.012, y: top + 0.021 };
    return;
  }
  sbx(B, 0.011, top, z - 0.022, top + 0.006, z + 0.02, K.blk);
  for (const sx of [1, -1]) bx(B, sx * 0.0125, top + 0.004, z - 0.02, sx * 0.0095, top + 0.024, z + 0.016, K.blk);
  sbx(B, 0.0125, top + 0.02, z - 0.02, top + 0.025, z + 0.016, K.blk);
  sbx(B, 0.0095, top + 0.004, z + 0.012, top + 0.007, z + 0.016, K.dg);
  P.sightY = top + 0.015; P.optic = { kind: 'reddot', z, r: 0.008, y: top + 0.015 };
}
// アタッチメント
// バイポッドの脚の行列（11-27 16:35）: 銃の行列 M に、留め金（銃の座標の y,z）を通る横の軸のまわりの回転をかける。
//  k=0 たたむ（後ろへ寝る）〜 k=1 立てる（下へ。少し前へ開く）
export function bipodMatrix(M, out, k, pv) {
  const th = -1.72 * k, c = Math.cos(th), s = Math.sin(th), y0 = pv[0], z0 = pv[1];
  out.set(M);
  for (let i = 0; i < 3; i++) { const uy = M[4 + i], uz = M[8 + i]; out[4 + i] = uy * c + uz * s; out[8 + i] = -uy * s + uz * c; }
  const ty = y0 - (y0 * c - z0 * s), tz = z0 - (y0 * s + z0 * c);
  for (let i = 0; i < 3; i++) out[12 + i] = M[12 + i] + M[4 + i] * ty + M[8 + i] * tz;
  return out;
}
const SIGHT_SHAPE = { slip: 'prism2', p78: 'prism2', echo: 'lpvo', m125: 'prism4', tri4: 'prism4' };
function addSight(B, P, kind) {
  const ry = P.railY ?? 0.052, z0 = P.railZ ? P.railZ[0] : -0.05, z1 = P.railZ ? P.railZ[1] : 0.05;
  if (kind === 'side3') {
    // レールのない銃の左側から立ち上げる台と、左へ寄せた短いプリズム。
    const x = 0.012, y = ry + 0.032, z = -0.046, zb = z - 0.065, zf = z + 0.061;
    bx(B, 0.016, 0, z - 0.04, 0.026, 0.026, z + 0.04, K.dg);
    bx(B, 0.022, 0.018, z - 0.031, 0.029, y - 0.017, z + 0.031, K.blk);
    bx(B, x - 0.011, y - 0.023, z - 0.033, 0.029, y - 0.012, z + 0.033, K.blk);
    B.tube([x, y, zb], [x, y, zf], 0.016, 0.018, 12, LAYER.metal, K.blk, { caps: true });
    B.tube([x, y, zb], [x, y, zb + 0.014], 0.018, 0.018, 12, LAYER.metal, K.dg, { caps: false });
    P.sightY = y; P.eyeZ = zb - 0.065;
    P.optic = { kind, x, y, z, r: 0.014, scope: true, zb, rr: 0.016, zf, rf: 0.018 };
    return;
  }
  if (kind === 'prism3') {
    // プリズム: 短く角ばった胴（2 段）、前に太い対物、上に小さなドットの台
    const z = (z0 + z1) / 2, y = ry + 0.034, zb = z - 0.06, zf = z + 0.055, big = 1;
    sbx(B, 0.0125, ry, z - 0.04, ry + 0.016, z + 0.03, K.blk);
    sbx(B, 0.017 * big, y - 0.017, zb + 0.012, y + 0.017, z + 0.01, K.blk);
    B.tube([0, y, z + 0.01], [0, y, zf], 0.0175 * big, 0.0195 * big, 12, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, zb], [0, y, zb + 0.012], 0.0175, 0.0165, 12, LAYER.metal, K.blk, { caps: true });
    bx(B, -0.017 * big, y - 0.005, z - 0.02, -0.024, y + 0.005, z - 0.004, K.dg);
    P.sightY = y; P.eyeZ = zb - 0.06; P.optic = { kind, z, r: 0.014, y, scope: true, zb, rr: 0.016, zf, rf: 0.0195 * big };
    return;
  }
  if (kind === 'thermal') {
    // 熱の照準器: 四角い胴、前に丸いレンズ、後ろに目当て、上につまみ
    const z = (z0 + z1) / 2, y = ry + 0.04, zb = z - 0.085, zf = z + 0.07;
    sbx(B, 0.013, ry, z - 0.045, ry + 0.014, z + 0.04, K.blk);
    sbx(B, 0.024, y - 0.025, zb + 0.02, y + 0.024, zf - 0.02, K.dg);
    B.tube([0, y, zf - 0.02], [0, y, zf], 0.021, 0.021, 14, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, zb], [0, y, zb + 0.02], 0.016, 0.019, 12, LAYER.rubber, K.blk, { caps: true });
    for (const dz of [-0.02, 0.0]) B.tube([0.006, y + 0.024, z + dz], [0.006, y + 0.032, z + dz], 0.005, 0.005, 8, LAYER.metal, K.blk, { caps: true });
    P.sightY = y; P.eyeZ = zb - 0.06; P.optic = { kind, z, r: 0.015, y, scope: true, zb, rr: 0.017, zf, rf: 0.021 };
    return;
  }
  kind = SIGHT_SHAPE[kind] || kind;
  if (kind === 'reddot') {
    const z = (z0 + z1) / 2 - 0.01;
    sbx(B, 0.012, ry, z - 0.02, ry + 0.012, z + 0.03, K.blk);
    B.tube([0, ry + 0.03, z - 0.022], [0, ry + 0.03, z + 0.032], 0.018, 0.018, 12, LAYER.metal, K.blk, { caps: false, inner: 0.0022 });
    B.tube([0, ry + 0.03, z - 0.024], [0, ry + 0.03, z - 0.02], 0.0185, 0.0185, 12, LAYER.metal, K.dg, { caps: false, inner: 0.0026 });
    P.sightY = ry + 0.03; P.eyeZ = z - 0.2; P.optic = { kind, z, r: 0.016, y: ry + 0.03 };
  } else if (kind === 'srs') {
    // 開放型。低い台から外へ広がる左右の肩と、浅い弧を描く上縁。後ろに筒を置かない。
    const z = (z0 + z1) / 2 - 0.005, y = ry + 0.033;
    sbx(B, 0.015, ry, z - 0.03, ry + 0.011, z + 0.024, K.blk);
    sbx(B, 0.007, ry + 0.011, z - 0.025, ry + 0.014, z - 0.012, K.dg);
    bx(B, -0.0145, ry + 0.002, z - 0.012, -0.0182, ry + 0.008, z + 0.004, K.dg);
    const rim = [[13, 9], [21, 27], [22, 36], [19, 43], [12, 47], [5, 49], [0, 49.4]];
    for (const sign of [-1, 1]) for (let i = 1; i < rim.length; i++) {
      const [x0, y0] = rim[i - 1], [x1, y1] = rim[i];
      const u = nrm([sign * (x1 - x0), y1 - y0, 0]);
      const c = [sign * (x0 + x1) / 2000, ry + (y0 + y1) / 2000, z + 0.015];
      obox(B, c, u, [-u[1], u[0], 0], [0, 0, 1], Math.hypot(x1 - x0, y1 - y0) / 2000 + 0.00055,
        0.00125, 0.0025, LAYER.metal, K.blk);
    }
    P.sightY = y; P.eyeZ = z - 0.2; P.optic = { kind, z, r: 0.017, y };
  } else if (kind === 'holo') {
    const z = (z0 + z1) / 2;
    holoBody(B, ry, z);
    P.sightY = ry + 0.04; P.eyeZ = z - 0.2; P.optic = { kind, z, r: 0.017, y: ry + 0.04 };
  } else if (kind === 'prism2') {
    // 2倍のプリズムサイト（全長135mm）: 細い胴と一体の台、上に赤い光ファイバー、左にねじ
    const z = (z0 + z1) / 2, y = ry + 0.028, zb = z - 0.07, zf = z + 0.065;
    sbx(B, 0.0115, ry, z - 0.045, ry + 0.013, z + 0.035, K.blk);
    B.tube([0.0115, ry + 0.0065, z - 0.01], [0.0175, ry + 0.0065, z - 0.01], 0.0042, 0.0042, 8, LAYER.metal, K.dg, { caps: true });
    B.tube([0, y, zb + 0.015], [0, y, zf - 0.02], 0.0128, 0.0128, 12, LAYER.metal, K.blk, { caps: false });
    B.tube([0, y, zf - 0.02], [0, y, zf], 0.0128, 0.0146, 12, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, zb], [0, y, zb + 0.015], 0.0142, 0.0128, 12, LAYER.metal, K.blk, { caps: true });
    sbx(B, 0.0042, y + 0.0118, z - 0.04, y + 0.0165, z + 0.03, hex('#a8382a'));
    P.sightY = y; P.eyeZ = zb - 0.053; P.optic = { kind, z, r: 0.011, y, scope: true, zb, rr: 0.0118, zf, rf: 0.0146 };
  } else if (kind === 'mag3') {
    // ホロサイト（前）＋ 3倍ブースター（後ろ）。ブースターは 台の左の蝶番で横へ倒れる（別の部品 P.flip）
    const z = (z0 + z1) / 2, zh = z + 0.045, zm = z - 0.07, y = ry + 0.04;
    holoBody(B, ry, zh);
    sbx(B, 0.0145, ry, zm - 0.026, ry + 0.012, zm + 0.026, K.blk);                  // 台
    bx(B, 0.0145, ry + 0.004, zm - 0.02, 0.0215, ry + 0.015, zm + 0.02, K.blk);      // 蝶番（左）
    P.flip = (M) => {
      M.tube([0, y, zm - 0.05], [0, y, zm + 0.046], 0.0152, 0.0152, 12, LAYER.metal, K.blk, { caps: false });
      M.tube([0, y, zm - 0.062], [0, y, zm - 0.05], 0.0172, 0.0152, 12, LAYER.metal, K.blk, { caps: true });
      M.tube([0, y, zm + 0.046], [0, y, zm + 0.053], 0.0162, 0.0162, 12, LAYER.metal, K.dg, { caps: true });
      M.tube([0, y, zm - 0.013], [0, y, zm + 0.013], 0.0182, 0.0182, 12, LAYER.metal, K.blk, { caps: false }); // 輪
      bx(M, 0.004, ry + 0.012, zm - 0.012, 0.0195, y, zm + 0.012, K.blk);                                   // 輪から蝶番への腕
    };
    P.flipPivot = [0.0185, ry + 0.012];
    P.sightY = y; P.eyeZ = zh - 0.2; P.optic = { kind, z: zh, r: 0.017, y, scope: true, zb: zm - 0.062, rr: 0.0145 };
  } else if (kind === 'prism4') {
    // 4倍のプリズムサイト（全長150mm）: 角ばった後ろと太い対物レンズ、上に緑の光ファイバー、台（左に2つのねじ）
    const z = (z0 + z1) / 2, y = ry + 0.034, zb = z - 0.08, zf = z + 0.07;
    sbx(B, 0.0125, ry, z - 0.045, ry + 0.018, z + 0.035, K.blk);
    for (const dz of [-0.03, 0.02]) B.tube([0.0125, ry + 0.009, z + dz], [0.019, ry + 0.009, z + dz], 0.0045, 0.0045, 8, LAYER.metal, K.dg, { caps: true });
    sbx(B, 0.0158, y - 0.012, zb + 0.022, y + 0.0165, z + 0.02, K.blk);              // 後ろの角ばった胴
    B.tube([0, y, z + 0.02], [0, y, zf - 0.03], 0.0165, 0.0175, 12, LAYER.metal, K.blk, { caps: false });
    B.tube([0, y, zf - 0.03], [0, y, zf], 0.0175, 0.0215, 12, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, zb], [0, y, zb + 0.022], 0.0185, 0.016, 12, LAYER.metal, K.blk, { caps: true });
    sbx(B, 0.0042, y + 0.0165, z - 0.05, y + 0.022, z + 0.035, hex('#3e7a3a'));
    sbx(B, 0.006, y + 0.016, z - 0.012, y + 0.026, z + 0.004, K.dg);                // 上のつまみ
    bx(B, -0.0158, y - 0.006, z - 0.012, -0.025, y + 0.006, z + 0.004, K.dg);        // 右のつまみ
    P.sightY = y; P.eyeZ = zb - 0.038 - 0.04; P.optic = { kind: 'prism4', z, r: 0.014, y, scope: true, zb, rr: 0.0155, zf, rf: 0.0215 };
  } else if (kind === 'scope6') {
    // 6倍のプリズムサイト（全長229mm・1.1kg）: 太い48mmの対物レンズ、長い光ファイバー、大きな台（左にレバー2本）
    const z = (z0 + z1) / 2, y = ry + 0.043, zb = z - 0.105, zf = z + 0.124;
    sbx(B, 0.016, ry, z - 0.075, ry + 0.02, z + 0.045, K.blk);
    for (const dz of [-0.055, 0.02]) bx(B, 0.016, ry + 0.004, z + dz, 0.025, ry + 0.012, z + dz + 0.03, K.dg);
    sbx(B, 0.0185, y - 0.02, zb + 0.016, y + 0.019, z + 0.03, K.blk);
    B.tube([0, y, z + 0.03], [0, y, zf - 0.036], 0.019, 0.0285, 14, LAYER.metal, K.blk, { caps: false });
    B.tube([0, y, zf - 0.036], [0, y, zf], 0.0285, 0.0285, 14, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, zb], [0, y, zb + 0.016], 0.021, 0.0185, 12, LAYER.metal, K.blk, { caps: true });
    sbx(B, 0.0045, y + 0.019, z - 0.08, y + 0.025, z + 0.06, hex('#a8382a'));
    sbx(B, 0.0065, y + 0.019, z - 0.02, y + 0.03, z - 0.002, K.dg);
    bx(B, -0.0185, y - 0.008, z - 0.02, -0.028, y + 0.006, z - 0.002, K.dg);
    P.sightY = y; P.eyeZ = zb - 0.069; P.optic = { kind: 'scope6', z, r: 0.016, y, scope: true, zb, rr: 0.0175, zf, rf: 0.0285 };
  } else if (kind === 'lpvo') {
    // 1〜4倍の切り替えスコープ: 箱形の胴、丸い対物レンズ、上の倍率のレバー、一体の台（左にレバー）
    const z = (z0 + z1) / 2, y = ry + 0.04;
    sbx(B, 0.0135, ry, z - 0.05, ry + 0.014, z + 0.045, K.blk);
    bx(B, 0.0135, ry + 0.004, z - 0.03, 0.022, ry + 0.012, z + 0.005, K.dg);
    sbx(B, 0.022, ry + 0.014, z - 0.056, ry + 0.063, z + 0.046, K.blk);
    B.tube([0, y, z + 0.046], [0, y, z + 0.082], 0.0215, 0.0238, 14, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, z - 0.088], [0, y, z - 0.056], 0.0195, 0.019, 12, LAYER.metal, K.blk, { caps: true });
    bx(B, 0.003, ry + 0.063, z - 0.035, 0.021, ry + 0.068, z + 0.012, K.dg);          // 倍率のレバー
    B.tube([0.012, ry + 0.068, z + 0.01], [0.012, ry + 0.076, z + 0.01], 0.0055, 0.0055, 8, LAYER.metal, K.dg, { caps: true });
    B.tube([-0.022, y, z - 0.012], [-0.03, y, z - 0.012], 0.009, 0.009, 10, LAYER.metal, K.dg, { caps: true });
    P.sightY = y; P.eyeZ = z - 0.088 - 0.07; P.optic = { kind, z, r: 0.015, y, scope: true, zb: z - 0.088, rr: 0.0175, zf: z + 0.082, rf: 0.0238 };
  } else if (kind === 'lpvo8') {
    // 1-8 倍の可変スコープ（全長218mm・30mmの胴）: 片持ちの台に2つの輪、小さな対物、倍率の輪とつまみ、ふたつきのつまみ
    const z = (z0 + z1) / 2, y = ry + 0.04, zb = z - 0.108, zf = z + 0.11;
    sbx(B, 0.0125, ry, z - 0.045, ry + 0.012, z + 0.06, K.blk);
    for (const zr of [-0.035, 0.045]) { sbx(B, 0.0125, ry + 0.012, z + zr - 0.009, y - 0.01, z + zr + 0.009, K.blk); B.tube([0, y, z + zr - 0.009], [0, y, z + zr + 0.009], 0.0172, 0.0172, 12, LAYER.metal, K.blk, { caps: false }); }
    B.tube([0, y, z - 0.07], [0, y, zf - 0.025], 0.015, 0.015, 12, LAYER.metal, K.blk, { caps: false });
    B.tube([0, y, zf - 0.025], [0, y, zf], 0.015, 0.0168, 12, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, z - 0.086], [0, y, z - 0.07], 0.0185, 0.0185, 12, LAYER.metal, K.dg, { caps: false });   // 倍率の輪
    bx(B, -0.004, y + 0.017, z - 0.084, -0.016, y + 0.024, z - 0.074, K.dg);                              // 倍率のつまみ
    B.tube([0, y, zb], [0, y, z - 0.086], 0.0195, 0.0188, 12, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y + 0.012, z + 0.005], [0, y + 0.026, z + 0.005], 0.0105, 0.0105, 10, LAYER.metal, K.blk, { caps: true });
    B.tube([-0.012, y, z + 0.005], [-0.026, y, z + 0.005], 0.0105, 0.0105, 10, LAYER.metal, K.blk, { caps: true });
    B.tube([0.012, y, z + 0.005], [0.024, y, z + 0.005], 0.0118, 0.0118, 10, LAYER.metal, K.dg, { caps: true });
    P.sightY = y; P.eyeZ = zb - 0.09; P.optic = { kind, z, r: 0.013, y, scope: true, zb, rr: 0.0175, zf, rf: 0.0168 };
  } else if (kind === 'sniper' || kind === 'scope15' || kind === 'scope20' || kind === 'scope40') {
    // 3-12 倍の狙撃スコープ（34mmの胴・50mmの対物）: 2つの輪、太い対物、高い上のつまみ・右・左（距離）
    // 15・20・40 倍（11-27）: 同じ形で、倍率が高いほど長く、対物レンズが太い
    const L = { sniper: 1, scope15: 1.1, scope20: 1.18, scope40: 1.3 }[kind], O = { sniper: 1, scope15: 1.12, scope20: 1.22, scope40: 1.38 }[kind];
    const z = (z0 + z1) / 2, y = ry + 0.048 + 0.012 * (O - 1), zb = z - 0.17 * L, zf = z + 0.18 * L;
    for (const dz of [-0.06, 0.065]) { sbx(B, 0.0125, ry, z + dz - 0.012, ry + 0.032, z + dz + 0.012, K.blk); B.tube([0, y, z + dz - 0.01], [0, y, z + dz + 0.01], 0.0192, 0.0192, 12, LAYER.metal, K.blk, { caps: false }); }
    B.tube([0, y, z - 0.12 * L], [0, y, z + 0.1], 0.017, 0.017, 14, LAYER.metal, K.blk, { caps: false });
    B.tube([0, y, z + 0.1], [0, y, zf - 0.04], 0.017, 0.029 * O, 14, LAYER.metal, K.blk, { caps: false });
    B.tube([0, y, zf - 0.04], [0, y, zf], 0.029 * O, 0.029 * O, 14, LAYER.metal, K.blk, { caps: true });
    B.tube([0, y, z - 0.136 * L], [0, y, z - 0.12 * L], 0.0205, 0.0205, 12, LAYER.metal, K.dg, { caps: false });
    B.tube([0, y, zb], [0, y, z - 0.136 * L], 0.0215, 0.0205, 12, LAYER.metal, K.blk, { caps: true });
    const turretTop = y + 0.041;
    B.tube([0, y + 0.015, z], [0, turretTop, z], 0.0135, 0.0135, 12, LAYER.metal, K.dg, { caps: true });
    B.tube([-0.015, y, z], [-0.038, y, z], 0.013, 0.013, 12, LAYER.metal, K.dg, { caps: true });
    B.tube([0.015, y, z - 0.004], [0.034, y, z - 0.004], 0.0152, 0.0152, 12, LAYER.metal, K.dg, { caps: true });
    P.sightY = y; P.eyeZ = zb - 0.09; P.optic = { kind: 'sniper', turretTop, z, r: 0.017, y, scope: true, zb, rr: 0.0195, zf, rf: 0.029 * O };
  }
}
// ホロサイト: 台と窓の枠（左右の柱と屋根）。中は空いている
// ブースター（拡大鏡）: 左の蝶番で横へ倒れる筒（P.flip）。3倍・6倍（長く太い）。軸は前のドット・ホロと同じ高さ
function addBooster(B, P, kind, zm) {
  const ry = P.railY ?? 0.052, y = P.sightY, big = kind === 'b6x', L = big ? 0.075 : 0.05, R = big ? 0.0175 : 0.0152;
  sbx(B, 0.0145, ry, zm - 0.026, ry + 0.012, zm + 0.026, K.blk);
  bx(B, 0.0145, ry + 0.004, zm - 0.02, 0.0215, ry + 0.015, zm + 0.02, K.blk);
  P.flip = (M) => {
    M.tube([0, y, zm - L], [0, y, zm + 0.046], R, R, 12, LAYER.metal, K.blk, { caps: false });
    M.tube([0, y, zm - L - 0.012], [0, y, zm - L], R + 0.002, R, 12, LAYER.metal, K.blk, { caps: true });
    M.tube([0, y, zm + 0.046], [0, y, zm + 0.053], R + 0.001, R + 0.001, 12, LAYER.metal, K.dg, { caps: true });
    M.tube([0, y, zm - 0.013], [0, y, zm + 0.013], R + 0.003, R + 0.003, 12, LAYER.metal, K.blk, { caps: false });
    bx(M, 0.004, ry + 0.012, zm - 0.012, 0.0195, y, zm + 0.012, K.blk);
  };
  P.flipPivot = [0.0185, ry + 0.012];
  P.boost = { zb: zm - L - 0.012, rr: R - 0.002 };
}
// 横・上の照準器: 45° の台（右へ傾けて付ける。銃を左へ傾けると真上に来る）・上のドット。
//  P.cant.p = のぞく点（銃の座標）、P.cant.eye = 目の前後の位置
function addCant(B, P, kind) {
  const ry = P.railY ?? 0.052, z0 = P.railZ ? P.railZ[0] : -0.05, z1 = P.railZ ? P.railZ[1] : 0.05;
  const a = Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
  const tilt = (x, y, z) => B.setXf([c, s, 0, -s, c, 0, 0, 0, 1, x, y, z]);
  // 小さなドット（RMR に近い形）の窓: 台の上に左右の柱と上のひさし。のぞく所は窓の中（12-03「上につけるドットが、ドット以外
  //  真っ暗で見えない」: 前はドットの胴を中まで詰まった箱にしていて、のぞく点が箱の中にあった）
  const dotWin = (y0, z) => {
    sbx(B, 0.011, y0, z - 0.016, y0 + 0.004, z + 0.016, K.blk);                       // 台（電池・ボタン）
    sbx(B, 0.011, y0 + 0.004, z - 0.016, y0 + 0.006, z - 0.006, K.blk);               // 後ろの低い胴
    for (const sx of [1, -1]) bx(B, sx * 0.0088, y0 + 0.004, z - 0.006, sx * 0.0112, y0 + 0.021, z + 0.012, K.blk);  // 左右の柱
    sbx(B, 0.0112, y0 + 0.018, z - 0.004, y0 + 0.022, z + 0.012, K.blk);              // 上のひさし
    sbx(B, 0.0088, y0 + 0.004, z + 0.01, y0 + 0.0055, z + 0.012, K.dg);               // 窓の下の縁（前）
    return y0 + 0.0115;                                                                // 窓のまん中の高さ
  };
  if (kind === 'tDot') {
    // 倍率の照準器の上に小さなドット（独自）
    const o = P.optic, z = o.z;
    // 狙撃用の高い調整つまみより上に窓を載せ、土台を前後の脚で支える。
    const yt = Math.max(o.y + (o.rr || 0.016), o.turretTop || 0) + 0.002;
    if (o.turretTop) {
      for (const dz of [-0.019, 0.019]) sbx(B, 0.008, o.y + 0.014, z + dz - 0.004, yt, z + dz + 0.004, K.dg);
      sbx(B, 0.009, yt - 0.0015, z - 0.023, yt + 0.001, z + 0.023, K.blk);
    }
    const yc = dotWin(yt, z);
    P.cant = { p: [0, yc, z + 0.004], eye: z - 0.25 };
    return;
  }
  if (kind === 'cDot') {
    const z = z1 - 0.035;
    tilt(-0.012, ry, z);
    sbx(B, 0.008, -0.006, -0.02, 0.006, 0.02, K.blk);          // 45° の台
    const py = dotWin(0.006, 0);                                // ドットの窓
    B.setXf(null);
    P.cant = { p: [-0.012 - s * py, ry + c * py, z + 0.004], eye: z - 0.22 };
    return;
  }
  // 45° の折りたたみの金属の照準（前の柱と後ろの丸い穴）
  const zf = z1 - 0.012, zr = z0 + 0.014;
  tilt(-0.012, ry, zf);
  sbx(B, 0.006, 0, -0.008, 0.008, 0.008, K.blk); sbx(B, 0.0016, 0.008, -0.002, 0.024, 0.002, K.blk);
  B.setXf(null);
  tilt(-0.012, ry, zr);
  sbx(B, 0.006, 0, -0.008, 0.008, 0.008, K.blk);
  for (const sx of [1, -1]) bx(B, sx * 0.0035, 0.008, -0.002, sx * 0.0075, 0.026, 0.002, K.blk);
  bx(B, -0.0075, 0.008, -0.002, 0.0075, 0.012, 0.002, K.blk); bx(B, -0.0075, 0.022, -0.002, 0.0075, 0.026, 0.002, K.blk);
  B.setXf(null);
  const py = 0.017; P.cant = { p: [-0.012 - s * py, ry + c * py, zr], eye: zr - 0.09 };
}
function holoBody(B, ry, z) {
  sbx(B, 0.019, ry, z - 0.045, ry + 0.02, z + 0.04, K.blk);
  for (const sx of [1, -1]) bx(B, sx * 0.02, ry + 0.02, z - 0.045, sx * 0.0145, ry + 0.062, z + 0.04, K.blk);
  sbx(B, 0.02, ry + 0.056, z - 0.045, ry + 0.062, z + 0.04, K.blk);
  sbx(B, 0.0145, ry + 0.02, z + 0.034, ry + 0.024, z + 0.04, K.dg);
}
//  口径ごとの物（NT-4・DGN-308・SDN-6・VAMB-762）とタクティカルは穴の数の違う箱や筒、ベーシックは短い筒
function addMuzzle(B, P, kind, cat) {
  const z = P.muzzle, y = P.boreY ?? 0;
  if (kind === 'long') {
    const len = 0.11, r = 0.0095;
    B.tube([0, y, z - 0.01], [0, y, z + len], r, r * 0.95, 10, LAYER.metal, K.dg, { caps: true });
    P.muzzle = z + len;
    return;
  }
  if (kind === 'supp' || kind === 'suppL' || kind === 'psupp') {
    const ln = kind === 'suppL' ? 1.55 : 1;
    const len = (cat === 'pistol' ? 0.15 : cat === 'smg' ? 0.16 : 0.17) * ln, r = (cat === 'pistol' ? 0.016 : cat === 'smg' ? 0.018 : 0.02) * (kind === 'psupp' ? 1.15 : 1);
    B.tube([0, y, z - 0.02], [0, y, z + len], r, r, 10, LAYER.metal, K.dg, { caps: true });
    P.muzzle = z + len;
  } else if (kind === 'comp') {
    B.tube([0, y, z - 0.03], [0, y, z + 0.03], 0.013, 0.013, 8, LAYER.metal, K.blk, { caps: true });
    for (const dz of [-0.012, 0.008]) bx(B, -0.004, y + 0.0128, z + dz, 0.004, y + 0.0134, z + dz + 0.008, hex('#121316'));
    P.muzzle = z + 0.03;
  } else if (kind === 'brake') {
    // 四角い箱に横の穴。横のぶれを抑える
    sbx(B, 0.0135, y - 0.012, z - 0.012, y + 0.012, z + 0.052, K.blk, LAYER.metal);
    for (const dz of [0.004, 0.019, 0.034]) for (const sx of [1, -1]) bx(B, sx * 0.0136, y - 0.008, z + dz, sx * 0.014, y + 0.008, z + dz + 0.009, hex('#121316'));
    P.muzzle = z + 0.052;
  } else if (kind === 'flash') {
    // 鳥かご型（細い歯が5本）
    B.tube([0, y, z - 0.02], [0, y, z + 0.008], 0.0105, 0.0105, 8, LAYER.metal, K.blk, { caps: true });
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.3; const x = Math.cos(a) * 0.0092, yy = y + Math.sin(a) * 0.0092; bx(B, x - 0.0021, yy - 0.0021, z + 0.008, x + 0.0021, yy + 0.0021, z + 0.044, K.blk, LAYER.metal); }
    P.muzzle = z + 0.044;
  } else if (kind === 'choke') {
    // 散弾の絞り: 銃口の先に少し太い筒と、ぎざぎざの輪
    B.tube([0, y, z - 0.01], [0, y, z + 0.045], 0.0122, 0.0132, 10, LAYER.metal, K.mg, { caps: true });
    for (const dz of [0.012, 0.027]) B.tube([0, y, z + dz], [0, y, z + dz + 0.007], 0.0142, 0.0142, 10, LAYER.metal, K.dg);
    P.muzzle = z + 0.045;
  }
}
const GRIP_SHAPE = { vskel: 'vert', rk6: 'vert', vtac: 'vert', fab: 'vert', hera: 'vert', stabil: 'vert', b25: 'stubby', se5: 'angled', bcm: 'angled', magang: 'angled', shift: 'angled' };
function addGrip(B, P, kind) {
  kind = GRIP_SHAPE[kind] || kind;
  // 二脚（11-27）: 前の握りの先に留め金と、たたんだ2本の脚（銃身に沿って後ろへ）。下のレールがない銃（狙撃銃）は銃の前 6 割の所
  //  脚は別の部品（P.legs）: 立てる時に留め金のまわりで下へ回る（11-27 16:35「展開の描写」。bipodMatrix）。脚は先へ少し開く
  if (kind === 'bipod') {
    const z = P.rail2 ? P.rail2[1] - 0.02 : (P.muzzle ?? 0.5) * 0.6, y = P.foreY ?? -0.032;
    sbx(B, 0.014, y - 0.018, z - 0.016, y, z + 0.016, K.blk);
    B.tube([-0.016, y - 0.012, z], [0.016, y - 0.012, z], 0.005, 0.005, 8, LAYER.metal, K.dg, { caps: true }); // 軸
    P.legs = (M) => {
      for (const sx of [1, -1]) {
        M.tube([sx * 0.011, y - 0.014, z - 0.004], [sx * 0.028, y - 0.018, z - 0.15], 0.0048, 0.0042, 6, LAYER.metal, K.dg, { caps: true });
        M.tube([sx * 0.028, y - 0.018, z - 0.15], [sx * 0.033, y - 0.019, z - 0.2], 0.0036, 0.0034, 6, LAYER.metal, K.mg || K.dg, { caps: true }); // 伸びる脚の先
        M.tube([sx * 0.033, y - 0.019, z - 0.2], [sx * 0.034, y - 0.019, z - 0.212], 0.0058, 0.0058, 8, LAYER.rubber, K.blk, { caps: true });  // ゴムの足
      }
    };
    P.bipPivot = [y - 0.012, z];
    return;
  }
  if (!P.rail2 || kind === 'none') return;
  const z = P.rail2[0] + (P.rail2[1] - P.rail2[0]) * 0.45, y = P.foreY ?? -0.032;
  if (kind === 'vert') { sbx(B, 0.014, y - 0.095, z - 0.016, y, z + 0.016, K.blk, LAYER.rubber); P.gripL = [0, y - 0.06, z]; P.vgrip = true; }
  else if (kind === 'angled') { grip(B, y - 0.005, z - 0.03, y - 0.04, z + 0.05, 0.013, 0.012, K.blk); P.gripL = [0, y - 0.03, z + 0.01]; }
  else if (kind === 'stubby') { sbx(B, 0.0135, y - 0.052, z - 0.015, y, z + 0.015, K.blk, LAYER.rubber); for (const dy of [-0.018, -0.034]) sbx(B, 0.0138, y + dy - 0.003, z - 0.0152, y + dy, z + 0.0152, K.dg, LAYER.rubber); P.gripL = [0, y - 0.035, z]; P.vgrip = true; }
  else if (kind === 'handstop') { const z2 = P.rail2[1] - 0.008; grip(B, y + 0.002, z2 - 0.004, y - 0.026, z2 + 0.01, 0.011, 0.006, K.blk); P.gripL = [0, y - 0.01, z2 - 0.04]; }
}
// ライト・レーザー（横や下のレール）。lightPt: 光の出る所、laserPt: レーザーの出る所
const SIDE_SHAPE = { tacl: 'light', search: 'light', range: 'laser' };
function addSide(B, P, kind) {
  if (!kind || kind === 'none') return;
  kind = SIDE_SHAPE[kind] || kind;
  if (P.pistol) {
    if (!P.rail2) return;
    const z = (P.rail2[0] + P.rail2[1]) / 2, y = (P.foreY ?? -0.02) - 0.018;
    if (kind === 'light') { sbx(B, 0.013, y - 0.012, z - 0.03, y + 0.012, z + 0.03, K.blk, LAYER.rubber); P.lightPt = [0, y, z + 0.03]; }
    else if (kind === 'laser' || kind === 'green') { sbx(B, 0.011, y - 0.006, z - 0.024, y + 0.012, z + 0.022, K.blk, LAYER.rubber); B.tube([0, y + 0.002, z + 0.022], [0, y + 0.002, z + 0.025], 0.0035, 0.0035, 6, LAYER.metal, K.dg, { caps: true }); P.laserPt = [0, y + 0.002, z + 0.025]; }
    else { sbx(B, 0.0135, y - 0.018, z - 0.032, y + 0.012, z + 0.032, K.blk, LAYER.rubber); P.lightPt = [0, y - 0.001, z + 0.032]; P.laserPt = [0.0, y - 0.013, z + 0.033]; }
    return;
  }
  const z = P.rail2 ? P.rail2[1] - 0.04 : P.muzzle - (P.tube ? 0.09 : 0.12);
  const y = P.rail2 ? 0.005 : -0.01;
  if (kind === 'light' || kind === 'combo') {
    const x = -0.03;
    B.tube([x, y, z - 0.04], [x, y, z + 0.05], 0.013, 0.016, 8, LAYER.metal, K.blk, { caps: true });
    P.lightPt = [x, y, z + 0.05];
    if (kind === 'combo') {
      bx(B, -0.021, y + 0.012, z - 0.03, -0.039, y + 0.03, z + 0.032, K.blk, LAYER.rubber);
      B.tube([-0.03, y + 0.021, z + 0.032], [-0.03, y + 0.021, z + 0.036], 0.0035, 0.0035, 6, LAYER.metal, K.dg, { caps: true });
      P.laserPt = [-0.03, y + 0.021, z + 0.036];
    }
  } else if (kind === 'laser' || kind === 'green') {
    bx(B, 0.02, y - 0.009, z - 0.026, 0.034, y + 0.009, z + 0.03, K.blk, LAYER.rubber);
    B.tube([0.027, y, z + 0.03], [0.027, y, z + 0.034], 0.0035, 0.0035, 6, LAYER.metal, K.dg, { caps: true });
    P.laserPt = [0.027, y, z + 0.034];
  } else if (kind === 'ir') {
    // 赤外線の照準器（砂色の箱、2つの窓）
    bx(B, 0.019, y - 0.016, z - 0.042, 0.041, y + 0.015, z + 0.03, K.tan, LAYER.rubber);
    for (const dy of [-0.007, 0.007]) B.tube([0.03, y + dy, z + 0.03], [0.03, y + dy, z + 0.034], 0.0045, 0.0045, 6, LAYER.metal, K.blk, { caps: true });
    P.laserPt = [0.03, y + 0.007, z + 0.034];
  }
}
// 弾倉の違い: 長い（下へ伸ばす）・2本つなぎ（横に並べる）・ドラム
function magVariant(P, kind, W) {
  const base = P.mag, well = P.magWell;
  if (!kind || kind === 'std') return;
  if (kind === 'ext' && P.tubeMag) {
    // 筒の弾倉を延ばす（銃口の手前まで）と、銃身との留め具
    const [ty, tzE, tr] = P.tubeMag, by = P.boreY ?? 0;
    P.extTube = (B) => { tz(B, tzE - 0.005, tzE + 0.06, tr, ty, K0.blk); bx(B, -0.006, ty, tzE + 0.035, 0.006, by, tzE + 0.05, K0.dg); };
    return;
  }
  if (!base || !well) return;
  if (kind === 'ext') {
    if (P.pistol) P.mag = (M) => { withXf(M, T(0, -0.024, -0.006), () => base(M)); base(M); };
    else P.mag = (M) => withXf(M, SY(1.32, well[1]), () => base(M));
  } else if (kind === 'fast') {
    P.mag = (M) => {
      base(M); withXf(M, T(0.027, 0.003, 0), () => base(M));
      bx(M, -0.004, well[1] - 0.075, well[2] - 0.012, 0.031, well[1] - 0.058, well[2] + 0.03, K0.dg, LAYER.rubber);
    };
  } else if (kind === 'drum') {
    const shot = W && W.cat === 'shotgun';
    P.mag = (M) => drumMag(M, well, shot ? 0.068 : 0.05, shot ? 0.04 : 0.019, K0.blk, !shot);
  }
}

// 1丁の見た目を作る（キャッシュ）。wi: 持っている銃 {id, att}
const cache = new Map();
// ---- 特殊装備（手に持つ物）と防弾盾。座標は銃と同じ（X=左、Y=上、Z=前）
const LONG_MODELS = {
  // M320A1（単体・伸縮ストック付き）。40mmの太い銃身、横に開く薬室、前の握り
  m320(B, P) {
    tz(B, 0.02, 0.27, 0.024, 0, K.blk, 12);
    tz(B, 0.245, 0.27, 0.026, 0, K.dg, 12);
    B.tube([0, 0, 0.268], [0, 0, 0.2705], 0.019, 0.019, 12, LAYER.metal, hex('#0c0c0d'), { caps: true });
    bx(B, -0.032, -0.036, -0.095, 0.032, 0.03, 0.05, K.dg, LAYER.paint);
    bx(B, -0.011, 0.03, -0.085, 0.011, 0.041, 0.04, K.blk, LAYER.metal);
    for (let z = -0.075; z < 0.035; z += 0.016) bx(B, -0.012, 0.041, z, 0.012, 0.045, z + 0.008, K.blk, LAYER.metal);
    peep(B, 0.062, -0.07, K.blk, 0.045);
    bx(B, -0.007, 0.024, 0.19, 0.007, 0.04, 0.215, K.blk); post(B, 0.062, 0.205, K.blk, 0.04);
    grip(B, -0.03, -0.055, -0.13, -0.085, 0.016, 0.023, K.blk);
    bx(B, -0.005, -0.068, -0.045, 0.005, -0.062, 0.025, K.blk); bx(B, -0.005, -0.068, 0.019, 0.005, -0.034, 0.025, K.blk);
    bx(B, -0.026, -0.05, 0.06, 0.026, -0.02, 0.2, K.dg, LAYER.rubber);
    sbx(B, 0.014, -0.125, 0.115, -0.05, 0.15, K.blk, LAYER.rubber);
    tz(B, -0.3, -0.09, 0.007, -0.004, K.mg, 6); tz(B, -0.3, -0.09, 0.007, -0.042, K.mg, 6);
    bx(B, -0.022, -0.072, -0.325, 0.022, 0.022, -0.295, K.blk, LAYER.rubber);
    P.sightY = 0.062; P.eyeZ = -0.24; P.muzzle = 0.27; P.railZ = null; P.rail2 = null; P.foreY = -0.05; P.breakAction = true;
    P.gripR = [0, -0.095, -0.075]; P.gripL = [0, -0.1, 0.133]; P.magWell = [0, 0.0, 0.0];
  },
  // RPG-7（大規模戦の工兵。この作品の形）: 筒は照準の線の右下（照準器は筒の左上。本物も左側）。後ろは広がった噴射口、
  //  まん中に木の熱よけ、下に引き金の握りと前の握り。弾頭（PG-7V に似せた HEAT。太い胴と円すい）は別の形（pump。込めていない時は隠す）
  rpg(B, P) {
    const X = -0.042, col = hex('#3f4437'), wd = hex('#4a3626');
    tz(B, -0.4, 0.36, 0.021, 0, col, 12, undefined, X);
    B.tube([X, 0, -0.4], [X, 0, -0.56], 0.022, 0.037, 12, LAYER.metal, K.dg, { caps: true });
    B.tube([X, 0, -0.5605], [X, 0, -0.562], 0.03, 0.03, 12, LAYER.metal, hex('#111214'), { caps: true });
    B.tube([X, 0, -0.16], [X, 0, 0.04], 0.028, 0.028, 12, LAYER.wood, wd, { caps: true });
    for (const z of [-0.165, 0.035]) tz(B, z, z + 0.01, 0.03, 0, K.blk, 12, undefined, X);
    tz(B, 0.335, 0.362, 0.0245, 0, K.blk, 12, undefined, X);
    withXf(B, T(X, 0, 0), () => {
      grip(B, -0.02, -0.04, -0.115, -0.075, 0.014, 0.021, K.blk);
      grip(B, -0.02, 0.1, -0.1, 0.085, 0.013, 0.019, K.blk);
      bx(B, -0.004, -0.06, -0.035, 0.004, -0.055, 0.02, K.blk); bx(B, -0.004, -0.06, 0.016, 0.004, -0.028, 0.02, K.blk);
    });
    // 照準器（筒の左上）: 台は照準の線の右下に寄せ（狙う所の下をふさがない）、細い腕の先に照門と照星
    bx(B, -0.032, 0.0, -0.044, -0.012, 0.024, -0.02, K.blk);
    bx(B, -0.014, 0.024, -0.036, 0.011, 0.029, -0.028, K.blk);
    notch(B, 0.045, -0.032, K.blk, 0.029);
    bx(B, -0.032, 0.0, 0.205, -0.012, 0.022, 0.225, K.blk);
    bx(B, -0.014, 0.022, 0.211, 0.003, 0.026, 0.219, K.blk);
    post(B, 0.045, 0.215, K.blk, 0.026);
    // 弾頭
    const W = new MeshBuilder(), od = hex('#4a5136');
    //  尾（筒の中に入る所）: 込めてある間は筒に隠れ、手に持っている間だけ見える（0.1.161）
    W.tube([X, 0, 0.06], [X, 0, 0.3], 0.0175, 0.0175, 10, LAYER.plain, hex('#8a7a55'), { caps: true });
    W.tube([X, 0, 0.3], [X, 0, 0.43], 0.016, 0.016, 10, LAYER.metal, hex('#2b2d2a'), { caps: true });
    W.tube([X, 0, 0.43], [X, 0, 0.455], 0.03, 0.0425, 14, LAYER.paint, od, { caps: true });
    W.tube([X, 0, 0.455], [X, 0, 0.53], 0.0425, 0.0425, 14, LAYER.paint, od, { caps: true });
    W.tube([X, 0, 0.53], [X, 0, 0.7], 0.0425, 0.011, 14, LAYER.paint, od, { caps: true });
    W.tube([X, 0, 0.7], [X, 0, 0.745], 0.008, 0.005, 8, LAYER.metal, K.mg, { caps: true });
    P._pump = W;
    P.sightY = 0.045; P.eyeZ = -0.22; P.muzzle = 0.36; P.railZ = null; P.rail2 = null; P.rocket = true; P.rocketX = X;
    P.gripR = [X, -0.095, -0.065]; P.gripL = [X, -0.08, 0.09]; P.magWell = [X, 0, 0.4];
  },
  // オプティワンド: 握りと画面、伸びる棒、先で曲がるカメラ
  wand(B, P) {
    B.tube([0, -0.03, -0.09], [0, -0.03, 0.05], 0.017, 0.016, 10, LAYER.rubber, K.dg, { caps: true });
    for (let z = -0.08; z < 0.04; z += 0.025) B.tube([0, -0.03, z], [0, -0.03, z + 0.008], 0.0178, 0.0178, 10, LAYER.rubber, K.blk);
    bx(B, -0.012, -0.015, -0.03, 0.012, 0.03, 0.0, K.blk);
    // 画面（使う人の側を向く）
    B.xf = [1, 0, 0, 0, 0.94, -0.34, 0, 0.34, 0.94, 0, 0.075, -0.03];
    B.bbox(-0.058, -0.042, -0.012, 0.058, 0.042, 0.012, 0.004, LAYER.rubber, K.blk);
    B.bbox(-0.05, -0.034, -0.0135, 0.05, 0.034, -0.0115, 0.001, LAYER.plain, hex('#2a4a5c'));
    B.xf = null;
    B.tube([0, -0.03, 0.05], [0, -0.03, 0.22], 0.0075, 0.007, 8, LAYER.metal, K.steel, { caps: true });
    B.tube([0, -0.03, 0.22], [0, -0.03, 0.38], 0.0065, 0.006, 8, LAYER.metal, K.steel, { caps: true });
    B.tube([0, -0.03, 0.38], [0, -0.03, 0.52], 0.0055, 0.005, 8, LAYER.metal, K.mg, { caps: true });
    B.tube([0, -0.03, 0.52], [0, -0.05, 0.555], 0.006, 0.006, 8, LAYER.rubber, K.blk, { caps: true });
    B.tube([0, -0.05, 0.555], [0, -0.062, 0.575], 0.009, 0.009, 10, LAYER.metal, K.dg, { caps: true });
    B.tube([0, -0.0625, 0.5755], [0, -0.0635, 0.577], 0.006, 0.006, 10, LAYER.plain, hex('#9fd6ff'), { caps: true });
    P.sightY = 0.09; P.eyeZ = -0.34; P.muzzle = 0.57; P.railZ = null; P.rail2 = null; P.pistol = true; P.foreY = -0.03;
    P.gripR = [0, -0.035, -0.05]; P.gripL = [0.03, -0.03, 0.13]; P.magWell = [0, -0.03, 0.0];
  },
  // 破城槌: 太い鋼の筒、上に2つの取っ手、前に打つ面
  ram(B, P) {
    B.tube([0, 0, -0.3], [0, 0, 0.34], 0.056, 0.056, 14, LAYER.metal, hex('#2f3136'), { caps: true });
    bx(B, -0.066, -0.066, 0.34, 0.066, 0.066, 0.372, K.steel, LAYER.metal);
    bx(B, -0.05, -0.05, -0.325, 0.05, 0.05, -0.3, K.dg, LAYER.metal);
    for (const z0 of [-0.25, 0.07]) {
      tz(B, z0, z0 + 0.14, 0.012, 0.135, K.blk, 8);
      B.tube([0, 0.05, z0 + 0.005], [0, 0.135, z0 + 0.005], 0.011, 0.011, 8, LAYER.metal, K.dg, { caps: true });
      B.tube([0, 0.05, z0 + 0.135], [0, 0.135, z0 + 0.135], 0.011, 0.011, 8, LAYER.metal, K.dg, { caps: true });
      for (let z = z0 + 0.02; z < z0 + 0.13; z += 0.02) B.tube([0, 0.135, z], [0, 0.135, z + 0.01], 0.0135, 0.0135, 8, LAYER.rubber, K.blk);
    }
    bx(B, -0.0575, -0.012, -0.1, -0.055, 0.012, 0.25, hex('#c9a227'), LAYER.paint);
    bx(B, 0.055, -0.012, -0.1, 0.0575, 0.012, 0.25, hex('#c9a227'), LAYER.paint);
    P.sightY = 0.2; P.eyeZ = -0.45; P.muzzle = 0.37; P.railZ = null; P.rail2 = null; P.heavy = true;
    P.gripR = [0, 0.135, -0.18]; P.gripL = [0, 0.135, 0.14]; P.magWell = [0, 0, 0];
  },
  // ブリーチング用の散弾銃: 短い銃身、ピストルグリップ、銃口の歯（スタンドオフ）
  breacher(B, P) {
    bx(B, -0.022, -0.032, -0.11, 0.022, 0.022, 0.08, K.blk, LAYER.metal);
    tz(B, 0.08, 0.42, 0.0105, 0.006, K.dg, 10);
    tz(B, 0.06, 0.36, 0.011, -0.019, K.blk, 10);
    bx(B, -0.025, -0.042, 0.13, 0.025, 0.002, 0.28, K.blk, LAYER.rubber);
    for (let z = 0.145; z < 0.27; z += 0.02) bx(B, -0.0255, -0.035, z, 0.0255, -0.005, z + 0.008, K.dg, LAYER.rubber);
    B.tube([0, 0.006, 0.415], [0, 0.006, 0.46], 0.018, 0.018, 12, LAYER.metal, K.mg, { caps: true });
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; const x = Math.cos(a) * 0.015, y = 0.006 + Math.sin(a) * 0.015; bx(B, x - 0.004, y - 0.004, 0.46, x + 0.004, y + 0.004, 0.476, K.steel, LAYER.metal); }
    grip(B, -0.02, -0.09, -0.125, -0.135, 0.016, 0.023, K.blk);
    bx(B, -0.004, -0.05, -0.07, 0.004, -0.046, -0.02, K.blk); bx(B, -0.004, -0.05, -0.02, 0.004, -0.03, -0.016, K.blk);
    bx(B, -0.002, 0.016, 0.395, 0.002, 0.03, 0.405, K.brass, LAYER.metal);
    P.sightY = 0.03; P.eyeZ = -0.32; P.muzzle = 0.476; P.railZ = null; P.rail2 = null; P.foreY = -0.04;
    P.gripR = [0, -0.088, -0.105]; P.gripL = [0, -0.032, 0.2]; P.magWell = [0, -0.03, 0.05]; P.tube = true;
  },
};
export function longModel(kind) {
  const fn = LONG_MODELS[kind];
  if (!fn) return null;
  const key = 'long|' + kind;
  let g = cache.get(key);
  if (g) return g;
  const B = new MeshBuilder(), P = { sightY: 0.06, eyeZ: -0.25, muzzle: 0.3 };
  fn(B, P);
  g = { key, wid: null, long: kind, body: B, mag: null, pump: P._pump || null, pts: P, len: P.muzzle };
  delete P._pump;
  cache.set(key, g);
  return g;
}
// 防弾盾（中心が原点、前が +Z）。上にのぞき窓（穴）、前に白い帯、後ろに握り
export function shieldModel() {
  const key = 'shield';
  let g = cache.get(key);
  if (g) return g;
  const B = new MeshBuilder();
  const hw = 0.28, hh = 0.46, t = 0.012, c = hex('#33363b'), rim = hex('#1d1e21');
  const wx = 0.12, wy0 = 0.24, wy1 = 0.335;
  B.bbox(-hw, wy1, -t, hw, hh, t, 0.006, LAYER.paint, c);
  B.bbox(-hw, -hh, -t, hw, wy0, t, 0.006, LAYER.paint, c);
  B.bbox(wx, wy0, -t, hw, wy1, t, 0.004, LAYER.paint, c);
  B.bbox(-hw, wy0, -t, -wx, wy1, t, 0.004, LAYER.paint, c);
  // のぞき窓の枠と、縁のゴム
  B.bbox(-wx - 0.008, wy0 - 0.008, t - 0.002, wx + 0.008, wy0, t + 0.004, 0.002, LAYER.rubber, rim);
  B.bbox(-wx - 0.008, wy1, t - 0.002, wx + 0.008, wy1 + 0.008, t + 0.004, 0.002, LAYER.rubber, rim);
  B.bbox(-hw - 0.006, -hh - 0.006, -t - 0.004, hw + 0.006, -hh + 0.012, t + 0.004, 0.004, LAYER.rubber, rim);
  B.bbox(-hw - 0.006, hh - 0.012, -t - 0.004, hw + 0.006, hh + 0.006, t + 0.004, 0.004, LAYER.rubber, rim);
  B.bbox(-hw - 0.006, -hh, -t - 0.004, -hw + 0.012, hh, t + 0.004, 0.004, LAYER.rubber, rim);
  B.bbox(hw - 0.012, -hh, -t - 0.004, hw + 0.006, hh, t + 0.004, 0.004, LAYER.rubber, rim);
  // 前の白い帯（POLICE の表示の場所）と、ブロック状の文字
  B.bbox(-0.2, 0.06, t, 0.2, 0.135, t + 0.002, 0.001, LAYER.paint, hex('#e6e6e2'));
  for (let k = 0; k < 6; k++) { const x0 = -0.165 + k * 0.058; B.bbox(x0, 0.075, t + 0.002, x0 + 0.04, 0.12, t + 0.003, 0.0005, LAYER.paint, hex('#1b1c20')); }
  // 後ろの握りと腕の帯
  B.bbox(-0.02, -0.06, -t - 0.045, 0.02, 0.06, -t, 0.006, LAYER.rubber, rim);
  B.bbox(-0.09, -0.2, -t - 0.02, 0.09, -0.16, -t, 0.004, LAYER.nylon, hex('#26282b'));
  g = { key, body: B, pts: { hw, hh } };
  cache.set(key, g);
  return g;
}
// 仕上げの色: 黒い部品（blk）と灰色の部品（dg）、砂色の部品（fde）を置きかえる
const FINC = { fde: [hex('#7d6a4f'), hex('#9c8463')], od: [hex('#3f4630'), hex('#4c5438')], gry: [hex('#4d5054'), hex('#64686d')] };
export function gunModel(wid, att = {}) {
  const W = WEAPONS[wid];
  if (!W) return null;
  const side = att.side || (att.light ? 'light' : 'none');
  const key = wid + '|' + (att.sight || 'iron') + '|' + (att.boost || '') + '|' + (att.cant || '') + '|' + (att.muzzle || 'none') + '|' + (att.grip || 'none') + '|' + side + '|' + (att.mag || 'std') + '|' + (att.stock || 'std') + '|' + (att.finish || 'blk');
  let g = cache.get(key);
  if (g) return g;
  const B = new MeshBuilder(), P = { sightY: 0.06, eyeZ: -0.25, muzzle: 0.3 };
  const fn = MODELS[W.model] || MODELS.ar15;
  const fc = FINC[att.finish] || null;
  if (fc) { K.blk = fc[0]; K.dg = fc[1]; K.fde = fc[1]; FINACT = fc; }
  OPTIC = !!att.sight && !['iron', 'pdot', 'pdotw'].includes(att.sight);
  PDOT = W.cat === 'pistol' && (!att.sight || att.sight === 'iron');
  B.defL = POLY_BODY.has(W.model) ? LAYER.rubber : undefined;
  try { fn(B, P, { mdl: W.mdl || {}, fde: W.mdl && W.mdl.fde, stock: att.stock || 'std' }); }
  finally { K.blk = K0.blk; K.dg = K0.dg; K.fde = K0.fde; FINACT = null; OPTIC = false; PDOT = false; }
  if ((att.sight === 'pdot' || att.sight === 'pdotw') && P.pistol) addPistolDot(B, P, att.sight);
  else if (att.sight && att.sight !== 'iron' && att.sight !== 'pdot' && att.sight !== 'pdotw' && (P.railZ || P.pistol === undefined)) {
    // ブースター（11-27 16:22）: ドット・ホロを前へずらし、後ろに拡大鏡（横へ倒せる別の部品）
    const bst = att.boost && att.boost !== 'none' && P.railZ && ['reddot', 'srs', 'holo'].includes(att.sight), rz0 = P.railZ;
    if (bst) P.railZ = [rz0[0] + 0.09, rz0[1]];
    // MR-5/7の窓の右側に支え手が入り込まないよう、前床の下に手を添える。
    if (W.model === 'scar' && ['srs', 'reddot', 'holo', 'mag3'].includes(att.sight)) P.gripL[1] = -0.027;
    addSight(B, P, att.sight);
    if (bst) { P.railZ = rz0; addBooster(B, P, att.boost, (rz0[0] + rz0[1]) / 2 - 0.07); }
    if (att.cant && att.cant !== 'none' && P.optic && P.optic.scope) addCant(B, P, att.cant);
  }
  if (att.muzzle && att.muzzle !== 'none' && !W.integral) addMuzzle(B, P, att.muzzle, W.cat);
  if (att.grip === 'bipod') addGrip(B, P, 'bipod');
  else if (att.grip && att.grip !== 'none') {
    // 前の握りが動く銃（KSG）は、握りもポンプと一緒に動かす
    if (P.pump && P.rail2) { const pf = P.pump, k = att.grip; P.pump = (M) => { pf(M); addGrip(M, P, k); }; }
    else addGrip(B, P, att.grip);
  }
  addSide(B, P, side);
  magVariant(P, att.mag, W);
  if (P.extTube) P.extTube(B);
  let mag = null, pump = null, flip = null;
  B.defL = undefined;
  // 弾倉は樹脂（鉄の弾倉は層を書く）
  if (P.mag) { mag = new MeshBuilder(); mag.defL = LAYER.rubber; P.mag(mag); }
  if (P.pump) { pump = new MeshBuilder(); P.pump(pump); }
  if (P.flip) { flip = new MeshBuilder(); P.flip(flip); }
  let legs = null; if (P.legs) { legs = new MeshBuilder(); P.legs(legs); }
  g = { key, wid, body: B, mag, pump, flip, legs, pts: P, len: P.muzzle };
  cache.set(key, g);
  return g;
}
export const GUN_COLORS = K;
