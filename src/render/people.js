// 人の見た目: 骨17本（engine/pose.js と同じ）に部品を付けたローポリの体。頭身は実際の人に近く（約7.5頭身）。
// 部品は骨のローカル座標（Y=骨の向き）で作る。色は12色の色板（palette）で、服・装備を変える。
// 頂点: pos3 nrm3 uv2 layer1 pal1 joint1 ao1 = 12 floats
import { MeshBuilder, hex, mulc, mixc } from './build.js';
import { LAYER } from './textures.js';
import { BI, NBONE } from '../engine/pose.js';
import { sculptHead, sculptHair, FACES_M, FACES_F, faceKey } from './face.js';
const HAIR_SCULPT = false;

export const SV = 12;
// 12-11: 顔のために白目・黒目・唇を足した（16 色。shaders.js の uPal も 16）
export const PAL = { skin: 0, top: 1, sleeve: 2, bottom: 3, shoes: 4, hands: 5, hair: 6, gear: 7, helmet: 8, faceU: 9, faceL: 10, dark: 11, eyeW: 12, iris: 13, lips: 14 };
export const NPAL = 16;

// 部品を作るときの道具: col に [色板, 骨, 0] を入れておき、最後に並べ替える
class PartB extends MeshBuilder {
  constructor() { super(); this.joint = 0; this.pal = 0; }
  c(pal) { return [pal, this.joint, 0]; }
}

// ---- 体に沿う部品の道具（12-10 15:25「装備も浮いて隙間ができている…現実的にくっついているはずのもの同士には隙間は作らないで。
//  衣類や装備も体にぴったりついているかのような作りでリアリティがない」）: 胴の断面（輪の楕円）を高さで補い、板・帯をその面に沿わせる
//  （箱の板は胴の丸みの両端で 4cm 浮いていた）。服は布の厚み・折り返し・たるみを足す（襟・袖口・すそ・ひじとひざのしわ・ブーツへの裾の入れ込み）
const CHEST = (sw, fem) => [
  { y: 0.0, rx: 0.155, rz: 0.105, cz: 0.006 }, { y: 0.12, rx: 0.17 * sw, rz: 0.118, cz: fem ? 0.02 : 0.012 },
  { y: 0.22, rx: 0.19 * sw, rz: 0.12, cz: 0.008 }, { y: 0.29, rx: 0.2 * sw, rz: 0.105, cz: -0.005 }];
const SPINE = (hw) => [{ y: 0.07, rx: 0.155 * Math.max(hw, 1), rz: 0.1, cz: 0 }, { y: 0.16, rx: 0.15, rz: 0.1, cz: 0.004 }, { y: 0.235, rx: 0.155, rz: 0.105, cz: 0.006 }];
// 高さ y の断面（輪の間を直線で補う）
function secAt(R, y) {
  if (y <= R[0].y) return R[0];
  for (let i = 0; i + 1 < R.length; i++) if (y <= R[i + 1].y) { const a = R[i], b = R[i + 1], t = (y - a.y) / (b.y - a.y); return { y, rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t, cz: a.cz + (b.cz - a.cz) * t }; }
  return R[R.length - 1];
}
// 断面の楕円の前（sg 1）・後ろ（-1）の z（横 x の所）。楕円の外へ d だけ（法線の向き）
function ellPt(c, x, sg, d) {
  const t = Math.max(-0.999, Math.min(0.999, x / c.rx)), zz = c.rz * Math.sqrt(1 - t * t);
  const nx = x / (c.rx * c.rx), nz = sg * zz / (c.rz * c.rz), nl = Math.hypot(nx, nz) || 1;
  return [x + nx / nl * d, c.cz + sg * zz + nz / nl * d, nx / nl, nz / nl];
}
// 4 点の面（向き n の側から見て反時計回りに並べ直す）
function q4(B, a, b, c, d, n, layer, col) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const uv = [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]];
  if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] >= 0) B.quad(a, b, c, d, n, uv, layer, col); else B.quad(a, d, c, b, n, uv, layer, col);
}
// 胴に沿った板（前 sg 1・後ろ -1）: 横 ±hw、高さ ys（行の高さの列）、内の面は胴の面から gap 外、厚さ th。角は少し落とす
function shell(B, R, sg, hw, ys, gap, th, layer, col, n = 10) {
  if (LODB) { n = 4; ys = [ys[0], ys[Math.floor(ys.length / 2)], ys[ys.length - 1]]; }
  const P = (x, y, d) => { const c = secAt(R, y), e = ellPt(c, x, sg, d); return { p: [e[0], y, e[1]], n: [e[2], 0, e[3]] }; };
  const xs = []; for (let i = 0; i <= n; i++) xs.push(-hw + 2 * hw * i / n);
  // 外の面（行 × 列）
  for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i < n; i++) {
    const a = P(xs[i], ys[j], gap + th), b = P(xs[i + 1], ys[j], gap + th), c = P(xs[i + 1], ys[j + 1], gap + th), d = P(xs[i], ys[j + 1], gap + th);
    const nn = [(a.n[0] + c.n[0]) / 2, 0, (a.n[2] + c.n[2]) / 2];
    q4(B, a.p, b.p, c.p, d.p, nn, layer, col);
  }
  // 上と下の縁（内 → 外。角を少し落とす: 外の縁を 4mm 内へ）
  for (const [y, ny] of [[ys[ys.length - 1], 1], [ys[0], -1]]) for (let i = 0; i < n; i++) {
    const a = P(xs[i], y, gap), b = P(xs[i + 1], y, gap), c = P(xs[i + 1], y, gap + th), d = P(xs[i], y, gap + th);
    q4(B, a.p, b.p, c.p, d.p, [0, ny, 0], layer, col);
  }
  // 横の縁
  for (const [i, sx] of [[0, -1], [n, 1]]) for (let j = 0; j + 1 < ys.length; j++) {
    const a = P(xs[i], ys[j], gap), b = P(xs[i], ys[j + 1], gap), c = P(xs[i], ys[j + 1], gap + th), d = P(xs[i], ys[j], gap + th);
    const t = P(xs[i], ys[j], gap).n; q4(B, a.p, b.p, c.p, d.p, [sx * Math.abs(t[2]) || sx, 0, -sg * Math.abs(t[0]) * sx * 0], layer, col);
  }
}
// 球に近い輪の重ね（ひじ・ひざの関節のふくらみ: 曲げた時に上と下の部品の間が開かないように）
function ball(B, cx, cy, cz, r, seg, layer, col) {
  const R = []; for (let k = 0; k <= 4; k++) { const a = -Math.PI / 2 + Math.PI * k / 4; R.push({ y: cy + Math.sin(a) * r, rx: Math.max(0.004, Math.cos(a) * r), rz: Math.max(0.004, Math.cos(a) * r), cx, cz }); }
  B.loft(R, seg, layer, col, { capTop: true, capBot: true });
}

function bodyParts(B, o) {
  const fem = o.sex === 'f';
  const sw = fem ? 0.9 : 1, hw = fem ? 1.08 : 1; // 肩幅・腰幅の比
  const lt = LAYER.cloth, sk = LAYER.skin;
  // ---- 腰（pelvis: 原点=腰の中心、Y=上、Z=前、X=左）
  B.joint = BI.pelvis;
  B.loft([
    { y: -0.13, rx: 0.07 * hw, rz: 0.07, col: B.c(PAL.bottom) },
    { y: -0.09, rx: 0.15 * hw, rz: 0.1, col: B.c(PAL.bottom) },
    { y: -0.02, rx: 0.17 * hw, rz: 0.11, cz: -0.005, col: B.c(PAL.bottom) },
    { y: 0.05, rx: 0.165 * hw, rz: 0.105, col: B.c(PAL.dark) },
    { y: 0.075, rx: 0.16 * hw, rz: 0.1, col: B.c(PAL.top) },
  ], S(14), lt, B.c(PAL.bottom), { capBot: true });
  // 上着のすそ（腰の帯の上に布が重なって少し張り出す。下の縁は内へ折れて体に着く）
  B.loft([{ y: 0.052, rx: 0.163 * hw, rz: 0.103, col: B.c(PAL.top) }, { y: 0.062, rx: 0.171 * hw, rz: 0.111, col: B.c(PAL.top) }, { y: 0.1, rx: 0.164 * hw, rz: 0.106, col: B.c(PAL.top) }], S(14), lt, B.c(PAL.top));
  // ---- 腹（spine: P→S 0.23）
  B.joint = BI.spine;
  B.loft([
    { y: 0.07, rx: 0.155 * Math.max(hw, 1), rz: 0.1, col: B.c(PAL.top) },
    { y: 0.16, rx: 0.15, rz: 0.1, cz: 0.004, col: B.c(PAL.top) },
    { y: 0.235, rx: 0.155, rz: 0.105, cz: 0.006, col: B.c(PAL.top) },
  ], S(14), lt, B.c(PAL.top));
  // ---- 胸（chest: S→N 0.33）
  B.joint = BI.chest;
  B.loft([
    { y: 0.0, rx: 0.155, rz: 0.105, cz: 0.006, col: B.c(PAL.top) },
    { y: 0.12, rx: 0.17 * sw, rz: 0.118, cz: fem ? 0.02 : 0.012, col: B.c(PAL.top) },
    { y: 0.22, rx: 0.19 * sw, rz: 0.12, cz: 0.008, col: B.c(PAL.top) },
    { y: 0.29, rx: 0.2 * sw, rz: 0.105, cz: -0.005, col: B.c(PAL.top) },
    { y: 0.335, rx: 0.1 * sw, rz: 0.07, cz: -0.01, col: B.c(PAL.top) },
  ], S(14), lt, B.c(PAL.top), { capTop: true });
  // 襟（首のまわりに立った布。首とのすき間をふさぐ）
  B.loft([{ y: 0.31, rx: 0.092 * sw, rz: 0.074, cz: -0.008, col: B.c(PAL.top) }, { y: 0.345, rx: 0.072, rz: 0.066, cz: -0.004, col: B.c(PAL.top) }, { y: 0.365, rx: 0.066, rz: 0.062, cz: 0.0, col: B.c(PAL.top) }], S(12), lt, B.c(PAL.top));
  // 肩の丸み
  for (const sx of [1, -1]) B.loft([
    { y: 0.2, rx: 0.06, rz: 0.06, cx: sx * 0.165 * sw, col: B.c(PAL.top) },
    { y: 0.27, rx: 0.068, rz: 0.066, cx: sx * 0.175 * sw, col: B.c(PAL.top) },
    { y: 0.33, rx: 0.03, rz: 0.03, cx: sx * 0.17 * sw, col: B.c(PAL.top) },
  ], S(9), lt, B.c(PAL.top), { capTop: true });
  // ---- 首
  B.joint = BI.neck;
  B.cyl(0, 0.008, -0.02, 0.1, 0.056, 0.052, 8, sk, B.c(PAL.skin), { capT: false });
  // ---- 頭（neckTop が原点、Y=上、Z=顔の前、X=左）
  B.joint = BI.head;
  headMesh(B, o);
  // ---- 腕（上腕・前腕・手）
  for (const side of ['L', 'R']) {
    B.joint = BI['uarm' + side];
    //  袖: 肩の下でたるみ（少し太い）・ひじの上でしわの寄り（輪 2 つ）
    B.loft([
      { y: -0.02, rx: 0.056, rz: 0.058, col: B.c(PAL.top) },
      { y: 0.06, rx: 0.054, rz: 0.057, col: B.c(PAL.top) },
      { y: 0.12, rx: 0.05, rz: 0.053, col: B.c(PAL.top) },
      { y: 0.14, rx: 0.05, rz: 0.052, col: B.c(PAL.sleeve) },
      { y: 0.24, rx: 0.045, rz: 0.047, col: B.c(PAL.sleeve) },
      { y: 0.262, rx: 0.048, rz: 0.049, col: B.c(PAL.sleeve) },
      { y: 0.3, rx: 0.042, rz: 0.044, col: B.c(PAL.sleeve) },
    ], S(10), lt, B.c(PAL.top), { capBot: true });
    B.joint = BI['farm' + side];
    // ひじ（曲げても上腕と前腕の間が開かない）
    if (!LODB) ball(B, 0, 0, 0, 0.044, 10, lt, B.c(PAL.sleeve));
    //  前腕: 袖口は折り返して少し太く、その先は手袋（手首まで覆う）
    B.loft([
      { y: -0.01, rx: 0.043, rz: 0.044, col: B.c(PAL.sleeve) },
      { y: 0.1, rx: 0.042, rz: 0.04, col: B.c(PAL.sleeve) },
      { y: 0.2, rx: 0.034, rz: 0.031, col: B.c(PAL.sleeve) },
      { y: 0.212, rx: 0.037, rz: 0.034, col: B.c(PAL.sleeve) },
      { y: 0.232, rx: 0.036, rz: 0.033, col: B.c(PAL.sleeve) },
      { y: 0.236, rx: 0.031, rz: 0.028, col: B.c(PAL.hands) },
      { y: 0.265, rx: 0.029, rz: 0.025, col: B.c(PAL.hands) },
    ], S(10), lt, B.c(PAL.sleeve));
    B.joint = BI['hand' + side];
    // 手のひら＋指（握った形）: 厚さは X、指の並びは Z
    const sg = side === 'L' ? 1 : -1;
    B.box(-0.018, -0.005, -0.044, 0.018, 0.092, 0.044, LAYER.rubber, B.c(PAL.hands));
    B.box(sg > 0 ? -0.028 : -0.012, 0.082, -0.042, sg > 0 ? 0.012 : 0.028, 0.122, 0.042, LAYER.rubber, B.c(PAL.hands));
    B.box(sg * 0.012 - 0.012, 0.015, 0.03, sg * 0.012 + 0.012, 0.075, 0.058, LAYER.rubber, B.c(PAL.hands));
  }
  // ---- 脚（腿・すね・足）
  for (const side of ['L', 'R']) {
    B.joint = BI['thigh' + side];
    B.loft([
      { y: -0.04, rx: 0.088 * hw, rz: 0.09, col: B.c(PAL.bottom) },
      { y: 0.12, rx: 0.08 * hw, rz: 0.083, col: B.c(PAL.bottom) },
      { y: 0.3, rx: 0.066, rz: 0.068, col: B.c(PAL.bottom) },
      { y: 0.38, rx: 0.06, rz: 0.064, col: B.c(PAL.bottom) },
      { y: 0.45, rx: 0.056, rz: 0.06, col: B.c(PAL.bottom) },
    ], S(11), lt, B.c(PAL.bottom), { capBot: true });
    //  腿の横の物入れ（布の袋。内の面は腿の中: 浮かない）
    if (!LODB) { const sg = side === 'L' ? 1 : -1; B.bbox(sg > 0 ? 0.055 : -0.088, 0.13, -0.034, sg > 0 ? 0.088 : -0.055, 0.27, 0.04, 0.01, lt, B.c(PAL.bottom)); }
    B.joint = BI['shin' + side];
    // ひざ（曲げても腿とすねの間が開かない）
    if (!LODB) ball(B, 0, 0, -0.004, 0.057, 11, lt, B.c(PAL.bottom));
    //  すね: ブーツの上で裾を入れ込んだふくらみ
    B.loft([
      { y: -0.01, rx: 0.056, rz: 0.058, col: B.c(PAL.bottom) },
      { y: 0.12, rx: 0.056, rz: 0.06, cz: -0.006, col: B.c(PAL.bottom) },
      { y: 0.27, rx: 0.048, rz: 0.05, col: B.c(PAL.bottom) },
      { y: 0.33, rx: 0.051, rz: 0.053, col: B.c(PAL.bottom) },
      { y: 0.36, rx: 0.046, rz: 0.047, col: B.c(PAL.bottom) },
      { y: 0.365, rx: 0.05, rz: 0.05, col: B.c(PAL.shoes) },
      { y: 0.43, rx: 0.047, rz: 0.047, col: B.c(PAL.shoes) },
    ], S(10), lt, B.c(PAL.bottom));
    B.joint = BI['foot' + side];
    // 足: Y=つま先へ、Z=上。足首は床から0.075
    B.box(-0.048, -0.075, -0.075, 0.048, 0.19, 0.005, LAYER.rubber, B.c(PAL.shoes), { cols: [null, null, null, null, B.c(PAL.shoes), B.c(PAL.dark)] });
    B.box(-0.044, -0.06, 0.005, 0.044, 0.05, 0.05, LAYER.rubber, B.c(PAL.shoes));
  }
}

// 頭（12-11 02:35「キャラクターの顔をもっとリアル寄りに」）: face.js の彫った頭（顔の形の値 o.face）
function headMesh(B, o) { sculptHead(B, o, PAL, LODB); }

// 背嚢の肩ひも: 背嚢の上の前から肩の上を越えて胸の前へ下り（ベストがあれば板の上）、わきの下を通って背嚢の下へ戻る
function packStraps(B, o, top) {
  if (LODB) return;
  const fem = o.sex === 'f', sw = fem ? 0.9 : 1, R = CHEST(sw, fem), vest = (o.gear || []).includes('vest');
  const lift = vest ? 0.036 : 0.004;
  B.joint = BI.chest;
  for (const sx of [1, -1]) {
    //  （わきの下へ回る下の帯は腕と重なるので描かない: 実物も腕の内側に隠れる）
    const x = sx * 0.1, f1 = ellPt(secAt(R, 0.22), x, 1, lift), f2 = ellPt(secAt(R, 0.1), sx * 0.12, 1, lift);
    B.sweep([[x * 0.9, top - 0.01, -0.118], [x, 0.33, -0.07], [x, 0.352, -0.01], [x, 0.33, 0.055], [f1[0], 0.22, f1[1]], [f2[0], 0.1, f2[1]]], 0.019, 8, LAYER.nylon, B.c(PAL.dark), { up: [0, 0.5, 0.86], flat: 0.6 });
  }
}

// ---- 装備と服の部品
const PACKS = new Set(['backpack', 'packBig', 'packMed', 'packRpg']);
const GEAR = {
  // SWAT の防弾ベスト（プレートキャリア）とポーチ
  vest(B, o) {
    // 板の入った前後の板（胴の丸みに沿って曲がる。内の面は服から 3mm・厚さ 3cm）・脇の帯（腹巻き）は腹の面から 1.2cm・
    //  肩の帯は肩の上を前の板の上から後ろの板の上へ回る（平たい帯）・弾倉の袋は腹巻きの面に着く
    const fem = o.sex === 'f', sw = fem ? 0.9 : 1, hw = fem ? 1.08 : 1;
    const R = CHEST(sw, fem), g = () => B.c(PAL.gear);
    B.joint = BI.chest;
    shell(B, R, 1, 0.138, [0.0, 0.08, 0.16, 0.22, 0.27], 0.003, 0.03, LAYER.nylon, g());
    shell(B, R, -1, 0.142, [0.02, 0.1, 0.18, 0.24, 0.28], 0.003, 0.03, LAYER.nylon, g());
    for (const sx of [1, -1]) {
      const x = sx * 0.085, f = ellPt(secAt(R, 0.265), x, 1, 0.03), bk = ellPt(secAt(R, 0.275), x, -1, 0.03);
      if (!LODB) B.sweep([[x, 0.262, f[1] - 0.006], [x, 0.3, 0.085], [x, 0.338, 0.035], [x, 0.346, -0.02], [x, 0.335, -0.07], [x, 0.305, -0.11], [x, 0.272, bk[1] + 0.006]], 0.022, 8, LAYER.nylon, g(), { up: [0, 0.6, 0.8], flat: 0.62 });
    }
    B.joint = BI.spine;
    const sp = SPINE(hw).map(c => ({ y: c.y, rx: c.rx + 0.012, rz: c.rz + 0.014, cz: c.cz }));
    B.loft([{ ...sp[0], y: 0.055, col: g() }, { ...sp[1], col: g() }, { ...sp[2], col: g() }], S(14), LAYER.nylon, g()); // 腹巻き
    // 弾倉の袋（3つ）: 後ろの面は腹巻きの中、前へ 4.5cm
    const cb = secAt(sp, 0.14);
    for (const x of [-0.078, 0, 0.078]) { const z0 = ellPt(cb, x + (x > 0 ? 0.034 : x < 0 ? -0.034 : 0.034), 1, 0)[1] - 0.006; B.bbox(x - 0.034, 0.08, z0, x + 0.034, 0.205, z0 + 0.046, 0.008, LAYER.nylon, g()); }
    // 無線（左の脇）: 内の面は腹巻きの中
    { const e = ellPt(cb, -0.15, 1, 0); B.bbox(-0.205, 0.1, -0.05, -0.155, 0.205, 0.045, 0.008, LAYER.nylon, g()); void e; }
    B.joint = BI.chest;
    // 背中の板の取っ手（外の面に貼る）
    { const e = ellPt(secAt(R, 0.18), 0, -1, 0.033); B.box(-0.06, 0.2, e[1] - 0.012, 0.06, 0.24, e[1] + 0.002, LAYER.nylon, B.c(PAL.dark)); }
  },
  // 容疑者の防弾ベスト（簡素）
  vestSus(B, o) {
    B.joint = BI.chest;
    const g = B.c(PAL.gear);
    B.box(-0.15, 0.0, 0.098, 0.15, 0.25, 0.14, LAYER.nylon, g);
    B.box(-0.15, 0.02, -0.14, 0.15, 0.26, -0.098, LAYER.nylon, g);
    B.joint = BI.spine;
    B.loft([{ y: 0.08, rx: 0.168, rz: 0.118 }, { y: 0.22, rx: 0.168, rz: 0.12 }], S(10), LAYER.nylon, g);
  },
  belt(B, o) {
    B.joint = BI.pelvis;
    // 腰の帯: 腰の面から 5mm（前は 1cm 浮いていた）。前の留め具
    const hw = o.sex === 'f' ? 1.08 : 1;
    B.loft([{ y: 0.03, rx: 0.17 * hw, rz: 0.11, cz: -0.002 }, { y: 0.072, rx: 0.168 * hw, rz: 0.108 }], S(14), LAYER.nylon, B.c(PAL.dark));
    B.box(-0.025, 0.036, 0.1, 0.025, 0.066, 0.116, LAYER.metal, B.c(PAL.gear));
    B.joint = BI.thighR;
    B.box(-0.11, 0.04, -0.03, -0.07, 0.22, 0.07, LAYER.nylon, B.c(PAL.dark)); // 拳銃のホルスター（右腿の外側）
  },
  knees(B, o) {
    // ひざ当て: 丸みのある当て物（後ろはひざの面の中）と、ふくらはぎへ回る帯
    for (const s of ['L', 'R']) { B.joint = BI['shin' + s]; B.bbox(-0.046, -0.025, 0.03, 0.046, 0.075, 0.078, 0.014, LAYER.rubber, B.c(PAL.dark)); B.loft([{ y: 0.03, rx: 0.059, rz: 0.062, cz: -0.004 }, { y: 0.045, rx: 0.059, rz: 0.062, cz: -0.004 }], S(10), LAYER.nylon, B.c(PAL.dark)); }
  },
  helmet(B, o) {
    B.joint = BI.head;
    const h = B.c(PAL.helmet);
    //  内の縁（頭の面から鉢の縁まで）を閉じる: 下から見ても鉢と頭の間が透けない。鉢は 16 角でなめらかに
    B.loft([
      { y: 0.1, rx: 0.077, rz: 0.104, cz: 0.006 },
      { y: 0.104, rx: 0.088, rz: 0.115, cz: -0.005 },
      { y: 0.112, rx: 0.09, rz: 0.117, cz: -0.005 },
      { y: 0.16, rx: 0.089, rz: 0.115, cz: -0.004 },
      { y: 0.2, rx: 0.078, rz: 0.102, cz: -0.006 },
      { y: 0.228, rx: 0.058, rz: 0.077, cz: -0.009 },
      { y: 0.245, rx: 0.03, rz: 0.042, cz: -0.01 },
    ], S(16), LAYER.paint, h, { capTop: true, rot: Math.PI / 2 });
    // あごひも（耳の前から、あごの下へ）
    if (!LODB) for (const sx of [1, -1]) B.sweep([[sx * 0.079, 0.1, 0.02], [sx * 0.074, 0.05, 0.04], [sx * 0.05, 0.0, 0.06], [sx * 0.02, -0.03, 0.068], [0, -0.035, 0.07]], 0.006, 5, LAYER.nylon, B.c(PAL.dark), { up: [sx, 0, 0], flat: 0.5 });
    // 後ろの下がり
    B.box(-0.07, 0.06, -0.118, 0.07, 0.11, -0.085, LAYER.paint, h);
    // 耳の上のレール
    for (const sx of [1, -1]) B.box(sx * 0.088 - 0.006, 0.12, -0.04, sx * 0.088 + 0.006, 0.15, 0.06, LAYER.rubber, B.c(PAL.dark));
    // 暗視装置のマウント
    B.box(-0.022, 0.17, 0.105, 0.022, 0.21, 0.125, LAYER.rubber, B.c(PAL.dark));
  },
  nvg(B, o) {
    B.joint = BI.head;
    B.box(-0.045, 0.14, 0.12, 0.045, 0.19, 0.17, LAYER.rubber, B.c(PAL.dark));
    for (const sx of [1, -1]) B.tube([sx * 0.025, 0.155, 0.17], [sx * 0.025, 0.155, 0.2], 0.016, 0.017, 6, LAYER.rubber, B.c(PAL.dark), { caps: true });
  },
  gasmask(B, o) {
    B.joint = BI.head;
    B.box(-0.065, 0.02, 0.07, 0.065, 0.14, 0.115, LAYER.rubber, B.c(PAL.dark));
    B.tube([0, 0.05, 0.11], [0, 0.03, 0.15], 0.03, 0.032, 7, LAYER.rubber, B.c(PAL.dark), { caps: true });
    for (const sx of [1, -1]) B.tube([sx * 0.06, 0.04, 0.09], [sx * 0.085, 0.02, 0.12], 0.024, 0.028, 7, LAYER.rubber, B.c(PAL.dark), { caps: true });
  },
  goggles(B, o) {
    B.joint = BI.head;
    B.box(-0.075, 0.1, 0.085, 0.075, 0.135, 0.11, LAYER.rubber, B.c(PAL.dark));
  },
  facemask(B, o) {
    B.joint = BI.head;
    B.box(-0.07, -0.02, 0.07, 0.07, 0.1, 0.112, LAYER.paint, B.c(PAL.helmet));
  },
  cap(B, o) {
    B.joint = BI.head;
    B.loft([{ y: 0.13, rx: 0.081, rz: 0.108 }, { y: 0.19, rx: 0.074, rz: 0.1 }, { y: 0.225, rx: 0.03, rz: 0.04 }], S(10), LAYER.cloth, B.c(PAL.helmet), { capTop: true, rot: Math.PI / 2 });
    B.box(-0.07, 0.13, 0.08, 0.07, 0.142, 0.19, LAYER.cloth, B.c(PAL.helmet));
  },
  beanie(B, o) {
    B.joint = BI.head;
    B.loft([{ y: 0.115, rx: 0.081, rz: 0.108 }, { y: 0.18, rx: 0.078, rz: 0.104 }, { y: 0.23, rx: 0.045, rz: 0.06 }, { y: 0.24, rx: 0.01, rz: 0.01 }], S(10), LAYER.fabric, B.c(PAL.helmet), { capTop: true, rot: Math.PI / 2 });
  },
  hood(B, o) {
    B.joint = BI.chest;
    B.loft([{ y: 0.27, rx: 0.12, rz: 0.09, cz: -0.05 }, { y: 0.34, rx: 0.1, rz: 0.08, cz: -0.06 }], S(8), LAYER.cloth, B.c(PAL.top), { capTop: true });
  },
  hairShort(B, o) {
    B.joint = BI.head;
    // 頭に沿った髪の殻（face.js sculptHair）は見た目を作り直してから使う（12-11: 上がとがり、長い髪が頭巾のように見えた）
    if (!LODB && HAIR_SCULPT) { if (!(o.gear || []).includes('hairLong')) sculptHair(B, PAL, { sex: o.sex, long: false }); return; }
    B.loft([{ y: 0.12, rx: 0.079, rz: 0.107, cz: -0.004 }, { y: 0.18, rx: 0.074, rz: 0.1, cz: -0.008 }, { y: 0.215, rx: 0.052, rz: 0.075, cz: -0.012 }, { y: 0.229, rx: 0.02, rz: 0.03, cz: -0.012 }], S(10), LAYER.fabric, B.c(PAL.hair), { capTop: true, rot: Math.PI / 2 });
    B.box(-0.07, 0.05, -0.11, 0.07, 0.13, -0.08, LAYER.fabric, B.c(PAL.hair));
  },
  hairLong(B, o) {
    if (!LODB && HAIR_SCULPT) { B.joint = BI.head; sculptHair(B, PAL, { sex: o.sex, long: true }); return; }
    GEAR.hairShort(B, o);
    B.joint = BI.head;
    B.box(-0.075, -0.06, -0.115, 0.075, 0.13, -0.06, LAYER.fabric, B.c(PAL.hair));
    for (const sx of [1, -1]) B.box(sx * 0.075 - 0.012, 0.0, -0.08, sx * 0.075 + 0.012, 0.13, 0.03, LAYER.fabric, B.c(PAL.hair));
  },
  beard(B, o) {
    B.joint = BI.head;
    B.loft([{ y: -0.04, rx: 0.035, rz: 0.03, cz: 0.072 }, { y: 0.0, rx: 0.058, rz: 0.065, cz: 0.045 }, { y: 0.05, rx: 0.071, rz: 0.093, cz: 0.02 }], S(10), LAYER.fabric, B.c(PAL.hair), { capBot: true, rot: Math.PI / 2 });
  },
  backpack(B, o) {
    B.joint = BI.chest;
    B.bbox(-0.13, 0.0, -0.27, 0.13, 0.3, -0.112, 0.018, LAYER.nylon, B.c(PAL.gear)); packStraps(B, o, 0.3);
  },
  // 大規模戦の兵科の見た目
  //  援護: 大きい背嚢と上に巻いた毛布、衛生: 背嚢と両わきの袋、工兵: 背嚢にロケットの筒 2 本、偵察: つばの広い帽子。
  //  分隊長（兵科ではなく役職）: 背中の無線機とアンテナ。背嚢のある兵科は、無線機は背嚢の中で、アンテナだけが上に出る
  packBig(B, o) {
    B.joint = BI.chest;
    B.bbox(-0.15, -0.06, -0.31, 0.15, 0.3, -0.112, 0.02, LAYER.nylon, B.c(PAL.gear)); packStraps(B, o, 0.3);
    B.box(-0.14, 0.3, -0.27, 0.14, 0.37, -0.16, LAYER.fabric, B.c(PAL.dark));
    for (const sx of [1, -1]) B.box(sx * 0.15 - (sx > 0 ? 0 : 0.04), 0.0, -0.27, sx * 0.15 + (sx > 0 ? 0.04 : 0), 0.18, -0.17, LAYER.nylon, B.c(PAL.gear));
  },
  packMed(B, o) {
    B.joint = BI.chest;
    B.bbox(-0.12, 0.02, -0.25, 0.12, 0.28, -0.112, 0.018, LAYER.nylon, B.c(PAL.gear)); packStraps(B, o, 0.28);
    for (const sx of [1, -1]) B.box(sx > 0 ? 0.12 : -0.16, 0.04, -0.23, sx > 0 ? 0.16 : -0.12, 0.2, -0.15, LAYER.nylon, B.c(PAL.dark));
    B.box(-0.05, 0.12, -0.252, 0.05, 0.2, -0.248, LAYER.paint, B.c(PAL.helmet));
  },
  packRpg(B, o) {
    B.joint = BI.chest;
    B.bbox(-0.12, 0.0, -0.25, 0.12, 0.26, -0.112, 0.018, LAYER.nylon, B.c(PAL.gear)); packStraps(B, o, 0.26);
    for (const sx of [1, -1]) B.loft([{ y: 0.05, rx: 0.035, rz: 0.035, cx: sx * 0.07, cz: -0.29 }, { y: 0.42, rx: 0.035, rz: 0.035, cx: sx * 0.07, cz: -0.29 }], S(8), LAYER.paint, B.c(PAL.helmet), { capTop: true, capBot: true });
  },
  radio(B, o) {
    B.joint = BI.chest;
    if (!(o.gear || []).some(g => PACKS.has(g))) { B.bbox(-0.1, 0.05, -0.23, 0.1, 0.27, -0.112, 0.014, LAYER.nylon, B.c(PAL.gear)); packStraps(B, o, 0.27); }
    B.box(0.04, 0.27, -0.2, 0.07, 0.3, -0.17, LAYER.rubber, B.c(PAL.dark));
    B.box(0.045, 0.3, -0.195, 0.062, 0.64, -0.178, LAYER.rubber, B.c(PAL.dark));
  },
  boonie(B, o) {
    B.joint = BI.head;
    B.loft([{ y: 0.12, rx: 0.084, rz: 0.11 }, { y: 0.2, rx: 0.08, rz: 0.104 }, { y: 0.225, rx: 0.06, rz: 0.08 }], S(10), LAYER.cloth, B.c(PAL.helmet), { capTop: true, rot: Math.PI / 2 });
    B.loft([{ y: 0.128, rx: 0.155, rz: 0.175 }, { y: 0.14, rx: 0.088, rz: 0.114 }], S(12), LAYER.cloth, B.c(PAL.helmet), { capBot: true, rot: Math.PI / 2 });
  },
  jacket(B, o) {
    // 上着のすそ（腰まわり）
    B.joint = BI.pelvis;
    B.loft([{ y: 0.0, rx: 0.178, rz: 0.12 }, { y: 0.09, rx: 0.172, rz: 0.115 }], S(10), LAYER.cloth, B.c(PAL.top));
  },
  skirt(B, o) {
    B.joint = BI.pelvis;
    B.loft([{ y: -0.32, rx: 0.2, rz: 0.15, col: B.c(PAL.bottom) }, { y: -0.1, rx: 0.18, rz: 0.13, col: B.c(PAL.bottom) }, { y: 0.06, rx: 0.165, rz: 0.108, col: B.c(PAL.bottom) }], S(10), LAYER.cloth, B.c(PAL.bottom), { capBot: true });
  },
  apron(B, o) {
    B.joint = BI.spine;
    B.box(-0.13, -0.1, 0.105, 0.13, 0.22, 0.118, LAYER.cloth, B.c(PAL.gear));
    B.joint = BI.pelvis;
    B.box(-0.14, -0.3, 0.11, 0.14, 0.05, 0.125, LAYER.cloth, B.c(PAL.gear));
  },
};

// 遠くの人の形（lod 1）: 輪の角を半分ほどに・小さな物（ひじとひざのふくらみ・物入れ・あごひも・肩ひも）を省く。
//  近くの形は頂点が前の約 2.5 倍（1 人 4 千ほど）なので、遠い人（actors.js で 22m より先）はこちらで描く
let LODB = 0;
const S = (n) => LODB ? Math.max(6, Math.round(n * 0.55)) : n;
// 1人の見た目の種類から、体＋装備のメッシュを作る（キャッシュ）
const cache = new Map();
export function personMeshData(look, lod = 0) {
  const key = (look.sex || 'm') + '|' + (look.gear || []).join(',') + '|' + faceKey(look.face) + (lod ? '|L' : '');
  let d = cache.get(key);
  if (d) return { key, d };
  const B = new PartB();
  LODB = lod ? 1 : 0;
  bodyParts(B, look);
  for (const g of (look.gear || [])) if (GEAR[g]) GEAR[g](B, look);
  LODB = 0;
  // 並べ替え: MeshBuilder の頂点（15） → 人の頂点（12）
  const n = B.n, v = new Float32Array(n * SV);
  for (let k = 0; k < n; k++) {
    const s = k * 15, o = k * SV;
    v[o] = B.v[s]; v[o + 1] = B.v[s + 1]; v[o + 2] = B.v[s + 2];
    v[o + 3] = B.v[s + 3]; v[o + 4] = B.v[s + 4]; v[o + 5] = B.v[s + 5];
    v[o + 6] = B.v[s + 6] * 4; v[o + 7] = B.v[s + 7] * 4;
    v[o + 8] = B.v[s + 8];
    v[o + 9] = B.v[s + 9]; v[o + 10] = B.v[s + 10]; v[o + 11] = B.v[s + 12];
  }
  const idx = n > 65535 ? new Uint32Array(B.i) : new Uint16Array(B.i);
  d = { v, i: idx, n };
  cache.set(key, d);
  return { key, d };
}

// ---- 見た目の決め方（人の種類・乱数の種から）
const SKINS = ['#f1c9a8', '#e0ac85', '#c68e65', '#a86f4b', '#8a5a3b', '#6a4129', '#d9b38c', '#b88663'].map(hex);
const HAIRS = ['#1e1611', '#3a2a1e', '#5c4330', '#8a6a46', '#2a2522', '#b8a27a', '#6b6460', '#151313'].map(hex);
const TOPS = ['#2d3b4f', '#6b2b2b', '#3b4a33', '#7a7468', '#1f1f22', '#8a6a3a', '#5a5f66', '#c9c5bb', '#4a3a5c', '#2f5a5a', '#9a3d2e', '#d8d2c4'].map(hex);
const BOTTOMS = ['#2a3448', '#3d4a5e', '#1f2024', '#5e5546', '#6b6355', '#33302c', '#4a4f57'].map(hex);
const SHOES = ['#1b1b1d', '#3a2c22', '#e6e4dd', '#5a4a3a', '#2a2a30'].map(hex);
// 黒目の色（茶・こげ茶・はしばみ・緑・青・灰）
export const IRIS = ['#3b2516', '#22150d', '#5d4a2a', '#4a5a3a', '#3d5a78', '#5c6468'].map(hex);
export { SKINS, HAIRS };
function rnd(seed, k) { let h = (Math.imul(seed | 0, 0x9E3779B1) ^ Math.imul(k + 1, 0x85EBCA77)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; return (h >>> 0) / 4294967296; }
function pk(arr, seed, k) { return arr[Math.floor(rnd(seed, k) * arr.length)]; }

// kind: 'swat' | 'sus' | 'civ' | 'pvpRed' ...; o: { seed, armor, helmet, head, prof, team, sex, hostage }
export function lookFor(o) {
  const s = o.seed >>> 0;
  const pal = new Float32Array(NPAL * 3);
  const set = (slot, c) => { pal[slot * 3] = c[0]; pal[slot * 3 + 1] = c[1]; pal[slot * 3 + 2] = c[2]; };
  // 自分で作った顔（o.me: { skin, hair, eye, face, sex }）があればそれ。なければ種から
  const me = o.me || null;
  const skin = me && me.skin != null ? SKINS[me.skin % SKINS.length] : pk(SKINS, s, 1), hair = me && me.hair != null ? HAIRS[me.hair % HAIRS.length] : pk(HAIRS, s, 2);
  const sex = (me && me.sex) || o.sex || (o.kind === 'swat' ? (rnd(s, 3) < 0.12 ? 'f' : 'm') : rnd(s, 3) < (o.kind === 'civ' ? 0.45 : 0.15) ? 'f' : 'm');
  const gear = [];
  const face = me && me.face ? me.face : sex === 'f' ? FACES_F[Math.floor(rnd(s, 21) * FACES_F.length)] : FACES_M[Math.floor(rnd(s, 21) * FACES_M.length)];
  set(PAL.skin, skin); set(PAL.hair, hair); set(PAL.faceU, skin); set(PAL.faceL, skin); set(PAL.dark, hex('#1a1a1c'));
  set(PAL.eyeW, hex('#d8d3c9')); set(PAL.iris, me && me.eye != null ? IRIS[me.eye % IRIS.length] : pk(IRIS, s, 22));
  if (o.kind === 'swat') {
    // 紺の制服、黒の手袋、ベスト（陣営の色: 青）
    const uni = o.uniform ? hex(o.uniform) : hex('#232c3b');
    set(PAL.top, uni); set(PAL.sleeve, uni); set(PAL.bottom, mulc(uni, 0.92)); set(PAL.shoes, hex('#18181a')); set(PAL.hands, hex('#1c1d20'));
    set(PAL.gear, o.gearCol ? hex(o.gearCol) : hex('#2b3240')); set(PAL.helmet, o.helmetCol ? hex(o.helmetCol) : hex('#262b33'));
    if (o.armor !== 'none') gear.push('vest');
    gear.push('belt', 'knees');
    if (o.helmet !== 'none') gear.push('helmet'); else gear.push('hairShort');
    if (o.head === 'nvg') gear.push('nvg'); else if (o.head === 'gasmask') gear.push('gasmask'); else if (o.head === 'goggles') gear.push('goggles'); else if (o.head === 'facemask') gear.push('facemask');
    // 目出し帽（半分くらい）
    if (!o.war && o.head !== 'gasmask' && rnd(s, 9) < 0.45) { set(PAL.faceU, hex('#1d1e21')); set(PAL.faceL, hex('#1d1e21')); }
    if (o.war) { set(PAL.hands, mulc(hex(o.gearCol || '#3f4631'), 0.8)); set(PAL.shoes, hex('#2a241c')); }
    // 兵科の見た目（背嚢・帽子）と、分隊長の無線機
    if (o.war && o.cls) { const g = { support: 'packBig', medic: 'packMed', engineer: 'packRpg' }[o.cls]; if (g) gear.push(g); if (o.lead) gear.push('radio'); if (o.cls === 'recon') gear.push('boonie'); }
    if (sex === 'f' && o.helmet === 'none') gear.push('hairLong');
  } else if (o.kind === 'sus') {
    const top = pk(TOPS, s, 4), bot = pk(BOTTOMS, s, 5);
    set(PAL.top, top); set(PAL.bottom, bot); set(PAL.shoes, pk(SHOES, s, 6));
    const sleeve = rnd(s, 7);
    set(PAL.sleeve, sleeve < 0.4 ? skin : top); set(PAL.hands, rnd(s, 8) < 0.35 ? hex('#1c1c1e') : skin);
    set(PAL.gear, o.pro ? hex(rnd(s, 10) < 0.5 ? '#3b4030' : '#222326') : hex('#2a2b2e'));
    const hat = rnd(s, 11);
    set(PAL.helmet, pk(TOPS, s, 12));
    if (o.helmet && o.helmet !== 'none') { gear.push('helmet'); set(PAL.helmet, hex('#30352c')); }
    else if (hat < 0.2) gear.push('cap');
    else if (hat < 0.38) gear.push('beanie');
    else if (hat < 0.55) { set(PAL.faceU, hex('#151517')); set(PAL.faceL, hex('#151517')); gear.push('beanie'); set(PAL.helmet, hex('#151517')); } // 目出し帽
    else if (sex === 'f') gear.push('hairLong'); else if (rnd(s, 13) < 0.8) gear.push('hairShort');
    if (hat >= 0.55 && hat < 0.7) { set(PAL.faceL, pk([hex('#7a1a1a'), hex('#1a2a5a'), hex('#1a1a1a')], s, 14)); } // バンダナ
    if (sex === 'm' && rnd(s, 15) < 0.3 && hat >= 0.55) gear.push('beard');
    if (rnd(s, 16) < 0.35) gear.push('hood');
    if (rnd(s, 17) < 0.4) gear.push('jacket');
    if (o.armor && o.armor !== 'none') gear.push(o.pro ? 'vest' : 'vestSus');
    if (o.pro) gear.push('belt');
  } else {
    // 市民
    const top = pk(TOPS, s, 4), bot = pk(BOTTOMS, s, 5);
    set(PAL.top, top); set(PAL.bottom, bot); set(PAL.shoes, pk(SHOES, s, 6));
    set(PAL.sleeve, rnd(s, 7) < 0.5 ? skin : top); set(PAL.hands, skin);
    set(PAL.gear, hex('#d8d3c8')); set(PAL.helmet, pk(TOPS, s, 12));
    if (o.prof === 'elder') { set(PAL.hair, hex('#c9c6c0')); }
    if (sex === 'f') { gear.push('hairLong'); if (rnd(s, 18) < 0.4) gear.push('skirt'); }
    else if (rnd(s, 13) < 0.85) gear.push('hairShort');
    if (sex === 'm' && rnd(s, 15) < 0.25) gear.push('beard');
    if (o.prof === 'staff') { gear.push('apron'); set(PAL.gear, hex('#c9483a')); }
    if (rnd(s, 17) < 0.3) gear.push('jacket');
    if (o.prof !== 'staff' && rnd(s, 19) < 0.15) gear.push('cap');
  }
  // 唇: 肌に赤みを少し（目出し帽・バンダナの時はその色）
  const fl = [pal[PAL.faceL * 3], pal[PAL.faceL * 3 + 1], pal[PAL.faceL * 3 + 2]];
  set(PAL.lips, fl[0] === skin[0] && fl[1] === skin[1] && fl[2] === skin[2] ? mulc(mixc(skin, hex('#a8574e'), sex === 'f' ? 0.42 : 0.3), 0.94) : fl);
  return { sex, gear, pal, face };
}

// 骨の枠（pose.js の出力: 1本12個 = 原点3 + X3 + Y3 + Z3）→ 行列（列優先 mat4 × 17）
export function boneMatrices(bones, s, out) {
  for (let b = 0; b < NBONE; b++) {
    const o = b * 12, m = b * 16;
    out[m] = bones[o + 3] * s; out[m + 1] = bones[o + 4] * s; out[m + 2] = bones[o + 5] * s; out[m + 3] = 0;
    out[m + 4] = bones[o + 6] * s; out[m + 5] = bones[o + 7] * s; out[m + 6] = bones[o + 8] * s; out[m + 7] = 0;
    out[m + 8] = bones[o + 9] * s; out[m + 9] = bones[o + 10] * s; out[m + 10] = bones[o + 11] * s; out[m + 11] = 0;
    out[m + 12] = bones[o]; out[m + 13] = bones[o + 1]; out[m + 14] = bones[o + 2]; out[m + 15] = 1;
  }
  return out;
}
