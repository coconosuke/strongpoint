// 乗り物の形と描き方（12-04）。この作品の形（実物の大きさ・つくりに合わせた箱と押し出し。ロゴ・記号なし）
//  LUV: 低く幅広い。平たいボンネット・ほぼ立った前の窓・4 枚の扉の窓・後ろは荷台（低い囲いと後ろ向きの腰かけ）
//  AMV: 背が高い箱。前へ下がるボンネット・寝た前の窓・小さい横の窓・縦の格子・丸い前照灯
//  車の向き: +z 前・+x 左・y は地面から（src/war/vehicles.js と同じ）。車輪は別の形で、回る・前は切れる
import { MeshBuilder, hex } from './build.js';
import { LAYER } from './textures.js';
import { makeWorldMesh, drawMesh, delMesh } from './renderer.js';
import { VEH, vehRot, SHIELD, GLASS as VGLASS, wheelOf, WHEEL_TURN, BAR } from '../war/vehicles.js';
import { DRV, gripFrame, winOf } from '../war/drvseat.js';
import { cabin4, COCKPIT, holes, DIALS, dialKey, gripHand, needleMesh, needleAng, tbarMesh, leverMesh, quadBarMesh } from './cockpit.js';

const GLASS = '#252c31', DARK = '#26282a', TIRE = '#1c1d1e', LAMP = '#e9e2c4', TAIL = '#8a1f18';

//  own: 自分が運転している車（0.1.162）。外の形は同じで、窓より下の中身を抜き、運転席の車内（cockpit.js）を入れる
function bodyHumvee(B, col, dk, own = false) {
  const P = hex(col), D = hex(dk), K = hex(DARK), G = hex(GLASS);
  // 下回り（枠）
  if (own) { B.box(-1.02, 0.6, 0.86, 1.02, 0.8, 2.42, LAYER.metal, K); B.box(-1.02, 0.6, -2.42, 1.02, 0.8, -1.4, LAYER.metal, K); } else
  B.box(-1.02, 0.6, -2.42, 1.02, 0.8, 2.42, LAYER.metal, K);
  // ボンネットと車室の下（横から見た形を押し出す）
  if (own) { B.prismX([[0.85, 0.78], [2.45, 0.78], [2.45, 1.02], [2.36, 1.12], [0.85, 1.24]], -1.1, 1.1, LAYER.paint, P, { bevel: 0.03 }); for (const sx of [1, -1]) B.box(sx * 1.04, 0.38, -1.38, sx * 1.1, 1.26, 0.86, LAYER.paint, P); } else
  B.prismX([[-1.38, 0.78], [2.45, 0.78], [2.45, 1.02], [2.36, 1.12], [0.85, 1.24], [-1.38, 1.26]], -1.1, 1.1, LAYER.paint, P, { bevel: 0.03 });
  // 車室の上: 窓は透けるガラス。後ろの壁と中（計器の台・ハンドル・席の背）
  if (own) { for (const [x0, x1, y0, y1] of [[-1.04, 1.04, 0.6, 1.4], [-1.04, 1.04, 1.75, 1.86], [-1.04, -0.7, 1.4, 1.75], [0.7, 1.04, 1.4, 1.75]]) B.box(x0, y0, -1.4, x1, y1, -1.33, LAYER.paint, P); } else
  B.box(-1.04, 1.26, -1.4, 1.04, 1.86, -1.33, LAYER.paint, P);
  B.box(-1.04, 1.8, 0.64, 1.04, 1.87, 0.82, LAYER.paint, P); // 前の窓の上の枠
  B.tube([0, 1.28, 0.81], [0, 1.83, 0.7], 0.03, 0.03, 6, LAYER.paint, P); // 前の窓の真ん中の柱（左右 2 枚のガラスの合わせ目）
  if (own) cabin4(B, 'humvee'); else interior(B, 0.12, -0.86, 1.26, 0.58, { roof: 1.84, wz: 0.7 });
  // 屋根
  B.bbox(-1.08, 1.84, -1.42, 1.08, 1.93, 0.88, 0.03, LAYER.paint, P);
  // 柱（前・真ん中・後ろ）と窓の枠
  for (const sx of [1, -1]) {
    const x0 = sx > 0 ? 1.03 : -1.065, x1 = sx > 0 ? 1.065 : -1.03;
    for (const [z0, z1] of [[0.64, 0.8], [-0.44, -0.3], [-1.38, -1.22]]) B.box(x0, 1.25, z0, x1, 1.85, z1, LAYER.paint, P);
    B.box(x0, 1.25, -1.38, x1, 1.32, 0.8, LAYER.paint, P);
    // 扉の合わせ目（細い暗い線）・取っ手
    const xs = sx > 0 ? 1.102 : -1.102, xs1 = sx > 0 ? 1.108 : -1.108;
    for (const z of [0.78, -0.37, -1.36]) B.box(Math.min(xs, xs1), 0.84, z - 0.008, Math.max(xs, xs1), 1.25, z + 0.008, LAYER.metal, K);
    for (const z of [0.2, -0.95]) B.box(Math.min(xs, xs1) - (sx > 0 ? 0 : 0.01), 1.08, z - 0.08, Math.max(xs, xs1) + (sx > 0 ? 0.01 : 0), 1.11, z + 0.08, LAYER.metal, K);
    // 車輪の囲い（暗い）
    for (const z of [1.65, -1.65]) B.box(sx > 0 ? 1.0 : -1.112, 0.6, z - 0.56, sx > 0 ? 1.112 : -1.0, 0.98, z + 0.56, LAYER.metal, hex('#1a1b1c'));
    // 鏡
    B.box(sx * 1.1 - 0.02, 1.36, 0.68, sx * 1.1 + 0.02, 1.4, 0.72, LAYER.metal, K);
    B.box(sx > 0 ? 1.12 : -1.26, 1.36, 0.66, sx > 0 ? 1.26 : -1.12, 1.56, 0.7, LAYER.metal, K);
    if (own) B.box(sx > 0 ? 1.13 : -1.25, 1.37, 0.655, sx > 0 ? 1.25 : -1.13, 1.55, 0.661, LAYER.metal, hex('#9fb0ba'));
  }
  // 荷台: 床・低い囲い・後ろの戸・腰かけ（背は車室の側）
  B.box(-1.0, 0.76, -2.4, 1.0, 0.806, -1.38, LAYER.metal, D); // 荷台の床（車台の上の面 0.8 より上: 面を重ねない）
  for (const sx of [1, -1]) B.bbox(sx > 0 ? 0.98 : -1.1, 0.78, -2.45, sx > 0 ? 1.1 : -0.98, 1.24, -1.38, 0.02, LAYER.paint, P);
  B.bbox(-1.0, 0.78, -2.45, 1.0, 1.18, -2.36, 0.02, LAYER.paint, P);
  B.box(-0.9, 0.8, -2.12, 0.9, 1.18, -1.76, LAYER.fabric, hex('#3b3a30'));
  B.box(-0.9, 1.18, -1.8, 0.9, 1.6, -1.72, LAYER.fabric, hex('#3b3a30'));
  // 前: 格子・前照灯・バンパー・けん引のかぎ
  B.box(-0.62, 0.82, 2.45, 0.62, 1.02, 2.47, LAYER.metal, K);
  for (let k = -5; k <= 5; k++) B.box(k * 0.1 - 0.015, 0.83, 2.465, k * 0.1 + 0.015, 1.01, 2.475, LAYER.metal, D);
  for (const sx of [1, -1]) B.box(sx * 0.82 - 0.09, 0.9, 2.44, sx * 0.82 + 0.09, 1.0, 2.47, LAYER.plain, hex(LAMP));
  B.box(-1.05, 0.56, 2.42, 1.05, 0.72, 2.6, LAYER.metal, K);
  for (const sx of [1, -1]) B.box(sx * 0.55 - 0.05, 0.6, 2.6, sx * 0.55 + 0.05, 0.7, 2.66, LAYER.metal, K);
  // ボンネットの点検口の線・空気の口
  B.box(-0.58, 1.215, 1.0, 0.58, 1.23, 2.1, LAYER.paint, D);
  // 後ろ: バンパー・尾灯
  B.box(-1.05, 0.58, -2.58, 1.05, 0.72, -2.42, LAYER.metal, K);
  for (const sx of [1, -1]) B.box(sx * 0.92 - 0.07, 0.95, -2.47, sx * 0.92 + 0.07, 1.08, -2.44, LAYER.plain, hex(TAIL));
  // 無線のアンテナ（後ろの角）
  B.tube([0.98, 1.24, -1.52], [0.98, 3.3, -1.62], 0.012, 0.006, 5, LAYER.metal, K);
}
function bodyTigr(B, col, dk, own = false) {
  const P = hex(col), D = hex(dk), K = hex(DARK), G = hex(GLASS);
  if (own) { B.box(-1.08, 0.64, 1.02, 1.08, 0.84, 2.62, LAYER.metal, K); B.box(-1.08, 0.64, -2.62, 1.08, 0.84, -1.52, LAYER.metal, K); } else
  B.box(-1.08, 0.64, -2.62, 1.08, 0.84, 2.62, LAYER.metal, K);
  if (own) { B.prismX([[1.0, 0.82], [2.65, 0.82], [2.65, 1.14], [2.48, 1.36], [1.0, 1.44]], -1.15, 1.15, LAYER.paint, P, { bevel: 0.05 }); for (const sx of [1, -1]) B.box(sx * 1.085, 0.57, -1.5, sx * 1.15, 1.46, 1.02, LAYER.paint, P); } else
  B.prismX([[-1.5, 0.82], [2.65, 0.82], [2.65, 1.14], [2.48, 1.36], [1.0, 1.44], [-1.5, 1.46]], -1.15, 1.15, LAYER.paint, P, { bevel: 0.05 });
  // 車室: 寝た前の窓。横は鉄板に小さい窓（窓の穴のまわりを板で組む。窓は透けるガラス glassTigr）
  for (const sx of [1, -1]) {
    const x0 = sx > 0 ? 1.08 : -1.12, x1 = sx > 0 ? 1.12 : -1.08;
    B.box(x0, 1.44, -1.5, x1, 1.58, 0.9, LAYER.paint, P);
    B.box(x0, 1.9, -1.5, x1, 2.06, 0.7, LAYER.paint, P);
    for (const [z0, z1] of [[-1.5, -1.0], [-0.2, 0.12], [0.72, 0.9]]) B.box(x0, 1.58, z0, x1, 1.9, z1, LAYER.paint, P);
    B.tube([sx * 1.08, 1.44, 0.96], [sx * 1.08, 2.05, 0.62], 0.045, 0.045, 6, LAYER.paint, P); // 前の窓の柱
  }
  B.box(-1.12, own ? 0.6 : 1.44, -1.52, 1.12, 2.06, -1.45, LAYER.paint, P);
  B.box(-1.1, 1.98, 0.56, 1.1, 2.06, 0.72, LAYER.paint, P);
  B.tube([0, 1.44, 0.965], [0, 2.04, 0.625], 0.035, 0.035, 6, LAYER.paint, P); // 前の窓の真ん中の柱（左右 2 枚）
  if (own) cabin4(B, 'tigr'); else interior(B, 0.16, -0.88, 1.46, 0.62, { roof: 2.04, wz: 0.63 });
  B.bbox(-1.14, 2.04, -1.54, 1.14, 2.15, 0.7, 0.04, LAYER.paint, P);
  for (const sx of [1, -1]) {
    const xa = sx > 0 ? 1.118 : -1.128, xb = sx > 0 ? 1.128 : -1.118;
    for (const z of [0.9, -0.08, -1.2]) B.box(Math.min(xa, xb) + (sx > 0 ? 0.03 : -0.02), 0.86, z - 0.008, Math.max(xa, xb) + (sx > 0 ? 0.03 : -0.02), 2.0, z + 0.008, LAYER.metal, K);
    for (const z of [1.7, -1.6]) B.box(sx > 0 ? 1.04 : -1.17, 0.62, z - 0.6, sx > 0 ? 1.17 : -1.04, 1.06, z + 0.6, LAYER.metal, hex('#1a1b1c'));
    B.box(sx > 0 ? 1.15 : -1.3, 1.5, 0.82, sx > 0 ? 1.3 : -1.15, 1.72, 0.86, LAYER.metal, K);
    if (own) B.box(sx > 0 ? 1.16 : -1.29, 1.51, 0.815, sx > 0 ? 1.29 : -1.16, 1.71, 0.821, LAYER.metal, hex('#9fb0ba'));
    // 横の踏み板
    B.box(sx > 0 ? 1.0 : -1.22, 0.7, -1.3, sx > 0 ? 1.22 : -1.0, 0.76, 0.95, LAYER.metal, K);
  }
  // 荷台
  B.box(-1.05, 0.8, -2.6, 1.05, 0.846, -1.5, LAYER.metal, D); // 荷台の床（車台の上の面 0.84 より上）
  for (const sx of [1, -1]) B.bbox(sx > 0 ? 1.03 : -1.15, 0.82, -2.65, sx > 0 ? 1.15 : -1.03, 1.3, -1.5, 0.02, LAYER.paint, P);
  B.bbox(-1.05, 0.82, -2.65, 1.05, 1.22, -2.56, 0.02, LAYER.paint, P);
  B.box(-0.92, 0.84, -2.27, 0.92, 1.22, -1.9, LAYER.fabric, hex('#35392c'));
  B.box(-0.92, 1.22, -1.94, 0.92, 1.66, -1.86, LAYER.fabric, hex('#35392c'));
  // 前: 縦の格子・丸い前照灯・高いバンパー
  B.box(-0.6, 0.9, 2.64, 0.6, 1.12, 2.66, LAYER.metal, K);
  for (let k = -6; k <= 6; k++) B.box(k * 0.09 - 0.02, 0.9, 2.66, k * 0.09 + 0.02, 1.12, 2.68, LAYER.metal, D);
  for (const sx of [1, -1]) { B.tube([sx * 0.86, 1.02, 2.6], [sx * 0.86, 1.02, 2.68], 0.09, 0.09, 10, LAYER.metal, K); B.tube([sx * 0.86, 1.02, 2.68], [sx * 0.86, 1.02, 2.69], 0.075, 0.075, 10, LAYER.plain, hex(LAMP)); }
  B.box(-1.12, 0.62, 2.6, 1.12, 0.8, 2.8, LAYER.metal, K);
  B.box(-0.7, 1.43, 1.2, 0.7, 1.46, 2.3, LAYER.paint, D);
  B.box(-1.1, 0.62, -2.78, 1.1, 0.78, -2.62, LAYER.metal, K);
  for (const sx of [1, -1]) B.box(sx * 0.98 - 0.07, 1.0, -2.67, sx * 0.98 + 0.07, 1.12, -2.64, LAYER.plain, hex(TAIL));
  B.tube([1.0, 2.15, -1.3], [1.0, 4.0, -1.4], 0.012, 0.006, 5, LAYER.metal, K);
}
// 車の中（窓から見える）: 計器の台・ハンドル（運転席の前）・4 つの席の背もたれ
//  zf/zr: 前と後ろの席の位置、yb: 窓の下の縁（中の床に見える面）、yIn: 席の床
// 車の中（12-04 15:38「乗り物の内装を細かくこだわる」。軍用の四輪の運転席の作り: 計器の箱と丸い計器、真ん中のスイッチの板、
//  席の間の箱（変速の台）と無線機、変速のレバー、席の背と上の詰め物、扉の内側のひじ掛け、屋根の取っ手、前の窓の上の鏡と日よけ、消火器）
//  zf・zr: 前・後ろの席の z、yb: 窓の下の縁（中の床に見える面）、yIn: 席の高さ、o.roof: 屋根の内側、o.wz: 前の窓の上の縁の z
function interior(B, zf, zr, yb, yIn, o = {}) {
  const K = hex('#2b2c2a'), S = hex('#3a3934'), D = hex('#1e1f1d'), OL = hex('#414a33'), F = hex('#d9d3bf'), M = hex('#5b5e5f');
  const roof = o.roof ?? yb + 0.58, wz = o.wz ?? zf + 0.6;
  // 計器の台（前の窓の下いっぱい）と、上の吹き出し口
  B.box(-0.98, yb, zf + 0.42, 0.98, yb + 0.12, zf + 0.68, LAYER.plain, K);
  B.box(-0.9, yb + 0.12, zf + 0.6, 0.9, yb + 0.125, zf + 0.66, LAYER.plain, D);
  // 運転する人の前: 計器の箱と丸い計器 4 つ（速さ・回転・燃料・水温）
  B.box(0.24, yb + 0.12, zf + 0.46, 0.76, yb + 0.26, zf + 0.6, LAYER.plain, K);
  for (const [x, y, r] of [[0.62, yb + 0.19, 0.045], [0.5, yb + 0.19, 0.045], [0.38, yb + 0.2, 0.03], [0.3, yb + 0.2, 0.03]]) {
    B.tube([x, y, zf + 0.455], [x, y, zf + 0.462], r, r, 12, LAYER.plain, F);
    B.tube([x, y, zf + 0.452], [x, y, zf + 0.456], r * 0.2, r * 0.2, 6, LAYER.plain, D);
  }
  // 真ん中のスイッチの板（小さなつまみの列）
  B.box(-0.16, yb + 0.02, zf + 0.415, 0.16, yb + 0.117, zf + 0.44, LAYER.plain, D); // 上は計器の台の上の面より下（面を重ねない）
  for (let k = 0; k < 5; k++) B.box(-0.13 + k * 0.06, yb + 0.06, zf + 0.402, -0.11 + k * 0.06, yb + 0.09, zf + 0.416, LAYER.metal, M);
  // ハンドルの柱（輪は別の形 steerWheel。切れに合わせて回る。12-04 03:43）
  const cx = 0.5, cy = yIn + 0.86, cz = zf + 0.4;
  B.tube([cx, cy - 0.02, cz + 0.03], [cx, cy - 0.18, cz + 0.25], 0.028, 0.028, 6, LAYER.metal, K);
  // 席の間の箱（変速の台）・その上の無線機（オリーブ色の箱とつまみ）・変速のレバー
  B.box(-0.15, yb - 0.02, zr + 0.25, 0.15, yb + 0.14, zf + 0.42, LAYER.plain, K);
  B.box(-0.14, yb + 0.14, zf - 0.12, 0.14, yb + 0.34, zf + 0.2, LAYER.metal, OL);
  for (const x of [-0.08, 0, 0.08]) B.tube([x, yb + 0.28, zf + 0.2], [x, yb + 0.28, zf + 0.225], 0.016, 0.016, 8, LAYER.plain, D);
  B.box(-0.12, yb + 0.17, zf + 0.198, 0.04, yb + 0.22, zf + 0.202, LAYER.plain, hex('#7fae6e'));
  B.tube([0.2, yb + 0.12, zf + 0.25], [0.22, yb + 0.36, zf + 0.2], 0.012, 0.012, 6, LAYER.metal, M);
  B.box(0.2, yb + 0.35, zf + 0.18, 0.25, yb + 0.4, zf + 0.23, LAYER.plain, D);
  // 席の背と上の詰め物（前・後ろ）
  for (const z of [zf, zr]) for (const sx of [1, -1]) {
    B.box(sx * 0.5 - 0.24, yb - 0.02, z - 0.3, sx * 0.5 + 0.24, yIn + 1.05, z - 0.2, LAYER.fabric, S);
    B.box(sx * 0.5 - 0.21, yIn + 0.92, z - 0.33, sx * 0.5 + 0.21, yIn + 1.03, z - 0.19, LAYER.fabric, hex('#45443d'));
  }
  // 扉の内側のひじ掛けと内張りの線
  for (const sx of [1, -1]) {
    B.box(sx > 0 ? 0.9 : -1.0, yb + 0.02, zr - 0.25, sx > 0 ? 1.0 : -0.9, yb + 0.08, zf + 0.35, LAYER.plain, K);
    // 屋根の取っ手（前と後ろ）
    for (const z of [zf, zr]) B.tube([sx * 0.88, roof - 0.06, z - 0.12], [sx * 0.88, roof - 0.06, z + 0.12], 0.012, 0.012, 6, LAYER.plain, D);
  }
  // 前の窓の上: 鏡と日よけ（運転席と助手席）
  B.box(-0.11, roof - 0.12, wz - 0.07, 0.11, roof - 0.06, wz - 0.05, LAYER.plain, D);
  B.box(-0.1, roof - 0.115, wz - 0.072, 0.1, roof - 0.065, wz - 0.071, LAYER.metal, hex('#8fa0a8'));
  for (const sx of [1, -1]) B.box(sx * 0.5 - 0.22, roof - 0.03, wz - 0.32, sx * 0.5 + 0.22, roof - 0.01, wz - 0.06, LAYER.plain, S);
  // 消火器（後ろの席の間の床。赤い筒）
  B.cyl(0, zr - 0.05, yb, yb + 0.34, 0.06, 0.06, 10, LAYER.metal, hex('#a3241c'));
}
// ハンドルの輪（輪の面の座標: x 横・y 上・z 手前向き。原点が真ん中）。12-05 12:08「まっすぐのオブジェクトをつなぎ合わせただけ…曲線のものを丁寧に」:
//  縁は 1 本の続いた輪（48 点の曲がった管。10 時と 2 時の握る所は少し太い）。真ん中は運転手から 4.5cm 奥（皿の形）で、3 本の腕（3 時・9 時・6 時）は
//  真ん中から奥を通って縁へ曲がりながら上がり、前後に平たく・縁との付け根は太くなじむ。真ん中のふたは縁を丸めた円盤。上の印は縁に巻いた帯
function steerWheel(B, r) {
  const K = hex('#232422'), M = hex('#4a4c4e'), Z = [0, 0, 1];
  const rim = [], rr = [];
  for (let k = 0; k < 48; k++) {
    const a = k / 48 * Math.PI * 2, bump = (c) => { const d = ((a - c + Math.PI) % (Math.PI * 2) - Math.PI) / 0.3; return Math.exp(-d * d); }, g = bump(Math.PI / 6) + bump(5 * Math.PI / 6);
    rim.push([Math.cos(a) * r, Math.sin(a) * r, 0]); rr.push(0.017 + 0.004 * g);
  }
  B.sweep(rim, rr, 10, LAYER.rubber, K, { closed: true, up: Z });
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const c = Math.cos(a), s = Math.sin(a), pts = [], rs = [];
    for (let k = 0; k <= 8; k++) { const u = k / 8, rad = 0.05 + (r - 0.012 - 0.05) * u, z = -0.045 + 0.045 * (1 - (1 - u) * (1 - u)); pts.push([c * rad, s * rad, z]); rs.push(0.016 - 0.005 * Math.sin(Math.PI * Math.min(1, u * 1.1)) + 0.006 * Math.max(0, (u - 0.8) / 0.2)); }
    B.sweep(pts, rs, 8, LAYER.metal, M, { up: Z, flat: 0.45 });
  }
  B.tube([0, 0, -0.085], [0, 0, -0.04], 0.058, 0.058, 16, LAYER.plain, K, { caps: true });
  const lip = []; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; lip.push([Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.04]); }
  B.sweep(lip, 0.008, 6, LAYER.plain, K, { closed: true, up: Z });
  const top = []; for (let k = 0; k <= 4; k++) { const a = Math.PI / 2 + (k / 4 - 0.5) * 0.12; top.push([Math.cos(a) * r, Math.sin(a) * r, 0]); }
  B.sweep(top, 0.0215, 10, LAYER.plain, hex('#8a7b52'), { up: Z }); // 上の印（真っすぐの位置）
}
// 窓のガラス（透ける。描くのは透明の段）: 当たりと同じ 1 枚ずつの窓（VEH の win）。ふつうは窓ごとに別の形（割れた窓だけ消す）で描くので、これは予備
const glassOf = (W) => (G) => { const C = hex('#9fb2bd'); for (const wn of W) G.quad(wn.p[0], wn.p[1], wn.p[2], wn.p[3], wn.n, [0, 0, 1, 0, 1, 1, 0, 1], LAYER.plain, C); };
const glassHumvee = (G) => glassOf(VEH.humvee.win)(G), glassTigr = (G) => glassOf(VEH.tigr.win)(G);
// 車輪（軸は x）: 溝のあるタイヤ・ホイール・ボルト（回って見える）
function wheel(B, r, wd, hubCol) {
  const T = hex(TIRE), H = hex(hubCol), seg = 18;
  B.tube([-wd / 2, 0, 0], [wd / 2, 0, 0], r, r, seg, LAYER.rubber, T);
  for (const sx of [1, -1]) {
    const x = sx * wd / 2, pts = [];
    for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; pts.push([x, Math.cos(a) * r, Math.sin(a) * r]); }
    B.poly(pts, [sx, 0, 0], LAYER.rubber, T);
    const hp = []; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; hp.push([x + sx * 0.012, Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55]); }
    B.poly(hp, [sx, 0, 0], LAYER.metal, H);
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, cy = Math.cos(a) * r * 0.34, cz = Math.sin(a) * r * 0.34; B.box(x + (sx > 0 ? 0.01 : -0.035), cy - 0.025, cz - 0.025, x + (sx > 0 ? 0.035 : -0.01), cy + 0.025, cz + 0.025, LAYER.metal, hex(DARK)); }
  }
  // 溝（タイヤの外に小さな山）
  for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); B.tube([-wd / 2 + 0.03, c * r, s * r], [wd / 2 - 0.03, c * r, s * r], 0.018, 0.018, 4, LAYER.rubber, T); }
}
// 屋根の銃座の輪（動かない所）: 輪と、開いたハッチのふた
function ring(B, T, col, dk) {
  const P = hex(col), K = hex(DARK);
  B.cyl(T.x, T.z, T.y - 0.02, T.y + 0.1, 0.62, 0.6, 20, LAYER.metal, P, { capT: false });
  B.cyl(T.x, T.z, T.y + 0.1, T.y + 0.13, 0.6, 0.55, 20, LAYER.metal, hex(dk), { capT: false });
  B.box(T.x - 0.34, T.y + 0.1, T.z - 0.98, T.x + 0.34, T.y + 0.14, T.z - 0.6, LAYER.paint, P); // 後ろへ開いたふた
  B.cyl(T.x, T.z, T.y - 0.02, T.y + 0.005, 0.56, 0.56, 16, LAYER.metal, K, { capT: true });
}
// 回る所（銃座の向き。輪の中心が原点）: 盾（3 枚）と銃を支える柱
function turretBody(B, col) {
  const P = hex(col), K = hex(DARK);
  for (const b of SHIELD) B.box(b[0], b[1], b[2], b[3], b[4], b[5], LAYER.metal, P);
  B.box(-0.1, 0.4, 0.6, 0.1, 0.535, 0.63, LAYER.metal, hex('#30343a')); // 盾ののぞき窓（暗い。上は盾の上の面より下）
  B.cyl(0, 0.5, 0.02, 0.42, 0.05, 0.05, 8, LAYER.metal, K);
  B.box(-0.12, 0.36, 0.38, 0.12, 0.42, 0.615, LAYER.metal, K); // 前は盾の前の面より奥（面を重ねない）
}
// 銃（軸が原点・前が +z）: 機関部・長い銃身・銃口・後ろの取っ手・左の弾の箱と帯
function mgun(B, len, brake) {
  const K = hex('#2a2c2e'), M = hex('#3c3f42'), A = hex('#4d5236');
  B.box(-0.08, -0.07, -0.25, 0.08, 0.09, 0.32, LAYER.metal, M);
  B.box(-0.06, 0.09, -0.2, 0.06, 0.12, 0.25, LAYER.metal, K);
  B.tube([0, 0.01, 0.32], [0, 0.01, len], 0.035, 0.03, 10, LAYER.metal, K);
  B.tube([0, 0.01, 0.32], [0, 0.01, 0.72], 0.055, 0.055, 10, LAYER.metal, M); // 銃身の付け根の覆い
  if (brake) B.box(-0.05, -0.04, len - 0.12, 0.05, 0.06, len + 0.02, LAYER.metal, K);
  else B.tube([0, 0.01, len - 0.1], [0, 0.01, len + 0.02], 0.045, 0.05, 10, LAYER.metal, K);
  for (const sx of [1, -1]) B.tube([sx * 0.06, 0, -0.25], [sx * 0.07, -0.02, -0.4], 0.018, 0.018, 6, LAYER.rubber, K);
  B.box(0.09, -0.16, -0.12, 0.26, 0.06, 0.16, LAYER.metal, A);
  B.box(0.04, 0.02, -0.06, 0.1, 0.04, 0.1, LAYER.metal, hex('#a8873f'));
}
// 四輪バギー: 細い枠・前後の泥よけ・またがる席・広いハンドル・前後の荷台
function bodyQuad(B, col, dk) {
  const P = hex(col), D = hex(dk), K = hex(DARK);
  B.box(-0.3, 0.26, -0.85, 0.3, 0.42, 0.85, LAYER.metal, K);
  B.bbox(-0.36, 0.42, -0.25, 0.36, 0.7, 0.55, 0.06, LAYER.paint, P);         // 燃料タンクと機関の覆い
  B.bbox(-0.2, 0.62, -0.75, 0.2, 0.76, 0.05, 0.05, LAYER.fabric, hex('#26272a')); // 席
  for (const sx of [1, -1]) {
    B.bbox(sx > 0 ? 0.3 : -0.6, 0.6, 0.38, sx > 0 ? 0.6 : -0.3, 0.68, 0.98, 0.03, LAYER.paint, P); // 前の泥よけ
    B.bbox(sx > 0 ? 0.3 : -0.6, 0.6, -0.98, sx > 0 ? 0.6 : -0.3, 0.68, -0.36, 0.03, LAYER.paint, P); // 後ろの泥よけ
    B.box(sx > 0 ? 0.2 : -0.42, 0.3, -0.1, sx > 0 ? 0.42 : -0.2, 0.34, 0.2, LAYER.metal, K); // 足台
  }
  // ハンドルの柱（横の棒と握りは別の形 quadBar。切れに合わせて回る。12-04 03:43）
  B.tube([0, 0.62, 0.5], [0, 1.02, 0.38], 0.025, 0.025, 6, LAYER.metal, K);
  // 前後の荷台（管の格子）
  for (const [z0, z1, y] of [[0.62, 1.0, 0.76], [-1.02, -0.62, 0.78]]) { B.box(-0.38, y, z0, 0.38, y + 0.03, z1, LAYER.metal, D); }
  B.box(-0.3, 0.58, 0.95, 0.3, 0.68, 1.02, LAYER.metal, K);
  for (const sx of [1, -1]) B.box(sx * 0.16 - 0.06, 0.6, 1.0, sx * 0.16 + 0.06, 0.66, 1.03, LAYER.plain, hex(LAMP));
}
// バギーのハンドル（柱の上 BAR.c が原点）: 横の棒・握り・真ん中の留め具。前輪と同じ角度で回る
function quadBar(B) {
  const K = hex(DARK);
  B.tube([0.34, 0, 0], [-0.34, 0, 0], 0.016, 0.016, 6, LAYER.metal, K);
  for (const sx of [1, -1]) B.tube([sx * 0.26, 0, 0], [sx * 0.36, 0, 0], 0.024, 0.024, 6, LAYER.rubber, hex('#151618'));
  B.box(-0.05, -0.03, -0.03, 0.05, 0.02, 0.03, LAYER.metal, K);
}
// 装甲車（8 輪）: 舟の形の車体（前が斜め）・車輪の囲い・後ろの扉・前照灯・アンテナ
//  hl: 半分の長さ、hw: 半分の幅、top: 屋根の高さ、door: 後ろの扉（LAV は 2 枚の観音開き、BTR は横の扉）
// 自車の兵員室からだけ使う内装。外装の中実の塊や砲塔底面を描かない。
// 座面・背・取手の位置は8席の並びから決め、目と背もたれの間に余白を残す。
export function apcCabin(B, D) {
  const w = D.W / 2 - .1, rear = -D.L / 2 + .14, roof = D.hull[0][4] - .07;
  const wall = hex('#acb9ac'), base = hex('#3f4b48'), trim = hex('#68736b'), pad = hex('#323c3b');
  const box = (x,y,z,X,Y,Z,c) => B.box(x,y,z,X,Y,Z,LAYER.paint,c);
  box(-w,.54,rear,w,.63,0,base);
  box(-w,roof,rear,w,roof+.05,0,wall);
  box(-w,.63,rear-.06,w,roof,rear,wall);
  box(-w,.63,0,w,roof,.06,trim);
  for (const side of [-1,1]) {
    const x = side*w;
    box(x-.04,.63,rear,x+.04,roof,0,wall);
    box(side*.42-.37,.68,rear,side*.42+.37,roof-.06,rear+.04,trim);
    box(side*.12-.04,1.14,rear+.04,side*.12+.04,1.34,rear+.09,base);
    B.tube([side*.54,roof-.09,rear+.12],[side*.54,roof-.09,-.09],.023,.023,8,LAYER.metal,base);
  }
  for(const {x,z} of D.seats.slice(1)) {
    const side = Math.sign(x), back = side*(w-.12);
    box(x-.24,.64,z-.29,x+.24,.85,z+.29,base);
    box(x-.24,.85,z-.28,x+.24,.94,z+.28,pad);
    box(back-.055,.94,z-.27,back+.055,1.43,z+.27,pad);
    box(back-.05,1.49,z-.23,back+.05,1.66,z+.23,base);
    box(back-.06,1.52,z-.19,back+.06,1.63,z+.19,hex('#78959b'));
    box(side*(w-.06)-.04,.63,z-.34,side*(w-.06)+.04,roof,z-.3,trim);
    if (side > 0) box(-.12,roof-.04,z-.11,.12,roof,z+.11,hex('#ffefc8'));
  }
}

function bodyAPC(B, col, dk, o) {
  const P = hex(col), D = hex(dk), K = hex(DARK), { hl, hw, top, nose } = o;
  B.box(-hw + 0.1, 0.5, -hl + 0.1, hw - 0.1, 0.62, hl - 0.4, LAYER.metal, K);
  B.prismX([[-hl, 0.58], [hl - 0.6, 0.58], [hl, 1.05], [hl - 0.2, 1.5], [nose, top], [-hl, top]], -hw, hw, LAYER.paint, P, { bevel: 0.08 });
  // 上の縁の傾き（車体の上の左右を少し内へ）
  for (const sx of [1, -1]) B.prismX([[-hl + 0.05, top - 0.35], [nose, top - 0.35], [nose - 0.1, top], [-hl + 0.05, top]], sx > 0 ? hw - 0.01 : -hw - 0.04, sx > 0 ? hw + 0.04 : -hw + 0.01, LAYER.paint, D);
  // 車輪の囲い（暗い）と、車体の横の線
  for (const lz of o.axles) for (const sx of [1, -1]) B.box(sx > 0 ? hw - 0.02 : -hw - 0.03, 0.52, lz - 0.62, sx > 0 ? hw + 0.03 : -hw + 0.02, 1.08, lz + 0.62, LAYER.metal, hex('#1a1b1c'));
  for (const sx of [1, -1]) B.box(sx > 0 ? hw : -hw - 0.025, 1.3, -hl + 0.2, sx > 0 ? hw + 0.025 : -hw, 1.34, hl - 0.8, LAYER.metal, D);
  // 後ろ: 扉（LAV は 2 枚・取っ手）、BTR は後ろは板（横に扉）
  if (o.rearDoors) { for (const sx of [1, -1]) { B.box(sx * 0.05, 0.75, -hl - 0.03, sx * 0.6, 1.8, -hl, LAYER.paint, D); B.box(sx * 0.42 - 0.05, 1.2, -hl - 0.06, sx * 0.42 + 0.05, 1.26, -hl - 0.03, LAYER.metal, K); } }
  else for (const sx of [1, -1]) B.box(sx > 0 ? hw : -hw - 0.03, 0.9, -0.2, sx > 0 ? hw + 0.03 : -hw, 1.75, 0.6, LAYER.paint, D);
  // 前: 前照灯・けん引のかぎ・運転席のハッチと覗き窓
  for (const sx of [1, -1]) { B.box(sx * (hw - 0.35) - 0.08, 1.12, hl - 0.12, sx * (hw - 0.35) + 0.08, 1.22, hl - 0.04, LAYER.plain, hex(LAMP)); B.box(sx * 0.6 - 0.05, 0.62, hl - 0.05, sx * 0.6 + 0.05, 0.74, hl + 0.08, LAYER.metal, K); }
  if (!o.own) B.cyl(0.55, nose - 0.25, top - 0.02, top + 0.07, 0.32, 0.3, 12, LAYER.metal, D);
  if (!o.own) B.box(0.3, top - 0.05, nose - 0.02, 0.8, top + 0.03, nose + 0.04, LAYER.plain, hex(GLASS));
  // 屋根の上の後ろのハッチ・アンテナ
  for (const sx of [1, -1]) B.box(sx * 0.55 - 0.35, top, -hl + 0.6, sx * 0.55 + 0.35, top + 0.05, -hl + 1.4, LAYER.paint, D);
  B.tube([hw - 0.25, top, -hl + 0.4], [hw - 0.25, top + 2.2, -hl + 0.3], 0.012, 0.006, 5, LAYER.metal, K);
  B.tube([-hw + 0.25, top, -hl + 0.4], [-hw + 0.25, top + 1.8, -hl + 0.3], 0.012, 0.006, 5, LAYER.metal, K);
}
// 装甲車の砲塔（回る所。輪の中心が原点）: 角ばった砲塔・発煙弾の筒・上のハッチ
function apcTurret(B, col, o) {
  const P = hex(col), D = hex(darkOf(col)), K = hex(DARK);
  B.prismX([[-0.55, 0], [0.75, 0], [0.95, 0.28], [0.6, 0.55], [-0.5, 0.55]], -o.tw, o.tw, LAYER.paint, P, { bevel: 0.04 });
  B.cyl(0.3, -0.15, 0.55, 0.62, 0.26, 0.24, 10, LAYER.metal, D);
  for (const sx of [1, -1]) for (let k = 0; k < 4; k++) { const z = 0.5 - k * 0.1; B.tube([sx * o.tw, 0.4, z], [sx * (o.tw + 0.16), 0.5, z + 0.05], 0.035, 0.035, 6, LAYER.metal, K); }
  B.box(-0.18, 0.2, 0.85, 0.18, 0.5, 1.0, LAYER.metal, D); // 砲の付け根の覆い
}
// 機関砲（軸が原点・前が +z）
function cannon(B, len, r) {
  const K = hex('#2c2e2f'), M = hex('#3b3e40');
  B.box(-0.12, -0.11, -0.1, 0.12, 0.11, 0.42, LAYER.metal, M);
  B.tube([0, 0, 0.42], [0, 0, len], r, r * 0.9, 10, LAYER.metal, K);
  B.tube([0, 0, len - 0.25], [0, 0, len + 0.02], r * 1.5, r * 1.5, 10, LAYER.metal, K);
  B.tube([0.16, -0.02, 0.2], [0.16, -0.02, 0.72], 0.02, 0.02, 6, LAYER.metal, K); // 同軸の機関銃
}
// 戦車: 低く幅の広い車体（前が斜め）・左右の履帯と横の覆い（転輪は覆いの下に半分見える）・後ろの機関の格子
function bodyTank(B, col, dk, o) {
  const P = hex(col), D = hex(dk), K = hex(DARK), T = hex('#202122');
  const { hl, hw, top } = o;
  // 履帯（上下の帯と前後の丸み）
  for (const sx of [1, -1]) {
    const x0 = sx > 0 ? hw - 0.62 : -hw, x1 = sx > 0 ? hw : -hw + 0.62;
    B.box(x0, 0.02, -hl + 0.45, x1, 0.14, hl - 0.45, LAYER.rubber, T);
    B.box(x0, 0.75, -hl + 0.2, x1, 0.86, hl - 0.1, LAYER.rubber, T);
    B.tube([x0, 0.44, hl - 0.3], [x1, 0.44, hl - 0.3], 0.4, 0.4, 10, LAYER.rubber, T);
    B.tube([x0, 0.44, -hl + 0.35], [x1, 0.44, -hl + 0.35], 0.4, 0.4, 10, LAYER.rubber, T);
    // 車体の横の壁（履帯の内側。転輪はこの外に並ぶ＝車輪の描き方で）
    B.box(sx > 0 ? x0 - 0.02 : x1 - 0.05, 0.2, -hl + 0.5, sx > 0 ? x0 + 0.05 : x1 + 0.02, 0.8, hl - 0.5, LAYER.metal, K);
    // 横の覆い（上の半分）
    B.box(sx > 0 ? hw - 0.02 : -hw - 0.03, 0.48, -hl + 0.6, sx > 0 ? hw + 0.03 : -hw + 0.02, 1.0, hl - 0.25, LAYER.paint, P);
    for (let k = 0; k < 7; k++) { const z = -hl + 0.9 + k * (2 * hl - 1.4) / 6; B.box(sx > 0 ? hw + 0.03 : -hw - 0.035, 0.5, z - 0.01, sx > 0 ? hw + 0.035 : -hw - 0.03, 0.98, z + 0.01, LAYER.metal, D); }
  }
  // 車体（横から見た形を押し出す。前は斜めの装甲）
  B.prismX([[-hl + 0.1, 0.45], [hl - 0.9, 0.45], [hl, 0.95], [hl - 0.25, 1.1], [hl - 1.6, top], [-hl + 0.1, top]], -hw + 0.6, hw - 0.6, LAYER.paint, P, { bevel: 0.05 });
  B.box(-hw + 0.02, 0.86, -hl + 0.2, hw - 0.02, top, hl - 1.2, LAYER.paint, P); // 履帯の上の棚
  // 後ろの機関の格子・運転手のハッチと覗き窓・前照灯
  for (let k = 0; k < 6; k++) B.box(-hw + 0.8, top - 0.005, -hl + 0.3 + k * 0.22, hw - 0.8, top + 0.01, -hl + 0.4 + k * 0.22, LAYER.metal, D);
  if (!o.own) B.cyl(0, hl - 1.25, top - 0.02, top + 0.06, 0.34, 0.32, 12, LAYER.metal, D);
  if (!o.own) B.box(-0.3, top - 0.03, hl - 1.62, 0.3, top + 0.03, hl - 1.55, LAYER.plain, hex(GLASS));
  for (const sx of [1, -1]) B.box(sx * (hw - 0.4) - 0.1, top - 0.12, hl - 0.95, sx * (hw - 0.4) + 0.1, top - 0.02, hl - 0.85, LAYER.plain, hex(LAMP));
}
// 戦車の砲塔（回る所。輪の中心が原点）: M1 は平たく角ばった形、T-90 は前が丸い。車長のハッチと上の機関銃・発煙弾の筒・後ろの荷かご
function tankTurret(B, col, o) {
  const P = hex(col), D = hex(darkOf(col)), K = hex(DARK);
  if (o.round) {
    B.cyl(0, -0.1, 0, 0.62, 1.35, 1.15, 16, LAYER.paint, P);
    B.prismX([[0.2, 0], [1.6, 0.05], [1.55, 0.4], [0.3, 0.62]], -0.95, 0.95, LAYER.paint, P);
  } else {
    B.prismX([[-2.1, 0], [1.25, 0], [1.75, 0.3], [1.3, 0.82], [-2.0, 0.82]], -1.25, 1.25, LAYER.paint, P, { bevel: 0.05 });
    B.box(-1.1, 0.05, -2.4, 1.1, 0.55, -2.1, LAYER.metal, D); // 後ろの荷かご
  }
  const tp = o.round ? 0.62 : 0.82;
  B.cyl(-0.55, -0.45, tp, tp + 0.22, 0.38, 0.34, 12, LAYER.metal, D); // 車長のハッチ
  // 上の機関銃の台（車長のハッチの横。銃は別の形 cmgMesh で、車長の向きへ回る）
  B.cyl(-1.04, -0.06, tp, tp + 0.07, 0.05, 0.04, 8, LAYER.metal, K);
  B.cyl(0.55, -0.3, tp, tp + 0.1, 0.26, 0.24, 10, LAYER.metal, D); // 砲手のハッチ
  B.box(0.3, tp, 0.5, 0.75, tp + 0.38, 0.95, LAYER.metal, D); // 砲手の照準の箱
  B.box(0.38, tp + 0.12, 0.95, 0.68, tp + 0.32, 0.97, LAYER.plain, hex(GLASS));
  for (const sx of [1, -1]) for (let k = 0; k < 4; k++) { const z = 0.9 - k * 0.12; B.tube([sx * 1.1, tp - 0.2, z], [sx * 1.32, tp - 0.08, z + 0.05], 0.045, 0.045, 6, LAYER.metal, K); }
  B.box(-0.35, 0.1, 1.2, 0.35, tp - 0.08, 1.75, LAYER.metal, D); // 砲の付け根の覆い
}
// 戦車の車長の機関銃（台の回る軸が原点。前が +z）: 機関部・銃身（先に消炎器）・握り・横の弾の箱・台の受け
function cmgMesh(B, C) {
  const K = hex('#2e3031'), M = hex('#3d4042'), A = hex('#4a5038'), L = C.len;
  B.box(-0.05, -0.02, -0.03, 0.05, 0.05, 0.05, LAYER.metal, K); // 受け
  B.box(-0.065, 0.04, -0.3, 0.065, 0.16, 0.3, LAYER.metal, M); // 機関部
  B.tube([0, 0.1, 0.3], [0, 0.1, L - 0.08], 0.03, 0.026, 8, LAYER.metal, K); // 銃身
  B.tube([0, 0.1, 0.36], [0, 0.1, 0.62], 0.045, 0.045, 8, LAYER.metal, M); // 銃身の覆い
  B.tube([0, 0.1, L - 0.08], [0, 0.1, L], 0.038, 0.038, 8, LAYER.metal, K); // 消炎器
  for (const sx of [1, -1]) B.tube([sx * 0.045, 0.1, -0.3], [sx * 0.045, 0.06, -0.4], 0.016, 0.016, 5, LAYER.metal, K); // 握り
  B.box(0.07, 0.02, -0.14, 0.2, 0.16, 0.1, LAYER.metal, A); // 弾の箱
}
// 戦車の主砲（軸が原点）: 長い砲身・排煙器のふくらみ・砲口
function tankGun(B, len, r) {
  const K = hex('#2e3031'), M = hex('#3d4042');
  B.box(-0.2, -0.18, -0.2, 0.2, 0.18, 0.3, LAYER.metal, M);
  B.tube([0, 0, 0.3], [0, 0, len], r * 1.25, r, 12, LAYER.metal, M);
  B.tube([0, 0, len * 0.48], [0, 0, len * 0.62], r * 1.7, r * 1.7, 12, LAYER.metal, M);
  B.tube([0, 0, len - 0.12], [0, 0, len + 0.03], r * 1.15, r * 1.15, 12, LAYER.metal, K);
  B.tube([0.24, 0.02, 0.2], [0.24, 0.02, 0.7], 0.025, 0.025, 6, LAYER.metal, K); // 同軸
}
const darkOf = (c) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.76).toString(16).padStart(2, '0')).join('');
const LOOK = {
  m1: { col: '#b0a07a', dk: '#8a7c5c', hub: '#4a4a46', wheelW: 0.5, tracked: true, body: (B, c, d, own) => bodyTank(B, c, d, { hl: 3.95, hw: 1.83, top: 1.5, own }), turret: (B, c) => tankTurret(B, c, { round: false }), gun: (B, T) => tankGun(B, T.len, 0.075) },
  t90: { col: '#5b6544', dk: '#465034', hub: '#3e403a', wheelW: 0.5, tracked: true, body: (B, c, d, own) => bodyTank(B, c, d, { hl: 3.45, hw: 1.89, top: 1.38, own }), turret: (B, c) => tankTurret(B, c, { round: true }), gun: (B, T) => tankGun(B, T.len, 0.085) },
  lav25: { col: '#9a8c64', dk: '#776b4b', hub: '#5f5a46', wheelW: 0.36, body: (B, c, d, own) => bodyAPC(B, c, d, { hl: 3.2, hw: 1.25, top: 2.02, nose: 1.7, axles: VEH.lav25.axles, rearDoors: true, own }), turret: (B, c) => apcTurret(B, c, { tw: 0.85 }), gun: (B, T) => cannon(B, T.len, 0.045) },
  btr82: { col: '#56603e', dk: '#424a30', hub: '#3d4330', wheelW: 0.38, body: (B, c, d, own) => bodyAPC(B, c, d, { hl: 3.8, hw: 1.45, top: 2.05, nose: 2.2, axles: VEH.btr82.axles, rearDoors: false, own }), turret: (B, c) => apcTurret(B, c, { tw: 0.8 }), gun: (B, T) => cannon(B, T.len, 0.05) },
  humvee: { col: '#a3946a', dk: '#7d714f', hub: '#6f6a52', body: bodyHumvee, glass: glassHumvee },
  tigr: { col: '#4f5b3b', dk: '#3c4630', hub: '#454d36', body: bodyTigr, glass: glassTigr },
  humvee_m2: { col: '#a3946a', dk: '#7d714f', hub: '#6f6a52', body: (B, c, d, own) => { bodyHumvee(B, c, d, own); ring(B, VEH.humvee_m2.turret, c, d); }, glass: glassHumvee },
  tigr_mg: { col: '#4f5b3b', dk: '#3c4630', hub: '#454d36', body: (B, c, d, own) => { bodyTigr(B, c, d, own); ring(B, VEH.tigr_mg.turret, c, d); }, glass: glassTigr },
  quad: { col: '#4b4f37', dk: '#34372a', hub: '#3a3d30', body: bodyQuad, wheelW: 0.24, bar: quadBar },
};

// 試験用: 自分の車の外の形・車内の形（頂点と三角形。独立試験 27 が、目と形の間の距離を測る）
export function ownShape(type, alt) {
  const L = LOOK[type], C = DRV[type], o = {}, B = new MeshBuilder(); L.body(B, L.col, L.dk, true); o.body = B;
  if (C.peri) { o.back = new MeshBuilder(); o.front = new MeshBuilder(); COCKPIT[type](o.back, o.front, winOf(type, alt), C.d, 'test'); }
  const K = o.ctl = new MeshBuilder(); if (C.ctl.k === 'wheel') steerWheel(K, C.ctl.r); else if (C.ctl.k === 'tbar') tbarMesh(K, C.ctl); else if (C.ctl.k === 'lever') leverMesh(K, C.ctl); else quadBarMesh(K, C.ctl);
  return o;
}
// 潜望鏡の車の車内と、その中の自分の体を描く深さの範囲（いちばん手前）
export const OWN_DEPTH = 0.05;
export class WarVehicles {
  constructor(r) {
    this.r = r; this.gl = r.gl;
    this.mesh = {};
    for (const [type, L] of Object.entries(LOOK)) {
      const D = VEH[type], B = new MeshBuilder(), W = new MeshBuilder();
      L.body(B, L.col, L.dk);
      wheel(W, D.wr, L.wheelW || 0.34, L.hub);
      this.mesh[type] = { body: makeWorldMesh(this.gl, B), wheel: makeWorldMesh(this.gl, W) };
      if (D.apc) { const C = new MeshBuilder(); apcCabin(C, D); this.mesh[type].cabin = makeWorldMesh(this.gl, C); }
      // 窓: 1 枚ずつ（割れた窓は描かない・ひびの濃さを窓ごとに。12-04 03:41）。形は war/vehicles.js の D.win
      // ハンドルの輪（車の中にハンドルがある車）
      if (D.win) { const Hb = new MeshBuilder(); steerWheel(Hb, wheelOf(D).r); this.mesh[type].swheel = makeWorldMesh(this.gl, Hb); }
      if (L.bar) { const Bb = new MeshBuilder(); L.bar(Bb); this.mesh[type].bar = makeWorldMesh(this.gl, Bb); }
      if (D.win) this.mesh[type].glassW = D.win.map(wn => { const Gb = new MeshBuilder(), C = hex('#9fb2bd'); Gb.quad(wn.p[0], wn.p[1], wn.p[2], wn.p[3], wn.n, [0, 0, 1, 0, 1, 1, 0, 1], LAYER.plain, C); return makeWorldMesh(this.gl, Gb); });
      else if (L.glass) { const Gb = new MeshBuilder(); L.glass(Gb); this.mesh[type].glass = makeWorldMesh(this.gl, Gb); }
      if (D.turret) {
        const Tb = new MeshBuilder(), Gm = new MeshBuilder();
        if (L.turret) { L.turret(Tb, L.col); L.gun(Gm, D.turret); } else { turretBody(Tb, L.col); mgun(Gm, D.turret.len, D.turret.gun === 'kord'); }
        this.mesh[type].turret = makeWorldMesh(this.gl, Tb); this.mesh[type].gun = makeWorldMesh(this.gl, Gm);
        if (D.cmg) { const Cb = new MeshBuilder(); cmgMesh(Cb, D.cmg); this.mesh[type].cmg = makeWorldMesh(this.gl, Cb); }
      }
    }
    this.M = new Float32Array(16); this.W = new Float32Array(16);
    this.list = [];
    this._off = [r.hook('first', (rr, f) => this.drawCockpit(f)), r.hook('opaque', (rr, f) => this.draw(f)), r.hook('shadow', (rr, pl) => this.drawShadow(pl)), r.hook('transparent', (rr, f) => this.drawGlass(f))];
  }
  // list: 描く車の様子（補間した位置）[{ type, x, y, z, yaw, pitch, roll, wheel, steer, dead }]
  //  drv: 自分が一人称で運転している車（app/drvview.js。{ id, type, C, peri, alt, K 操縦装置の今の形, dial 計器, hands 左右の手, glove, sleeve }）
  set(list, cabinId = null, opticId = null, drv = null) { this.opticId = opticId; this.cabinId = cabinId; this.drv = drv; this.list = list || []; }
  // 運転席の形。初めて座った時に作る（座っていない車の分は作らない）
  ready(type, alt, glove, sleeve) {
    const m = this.mesh[type], C = DRV[type], L = LOOK[type]; if (!m || !C) return null;
    const gl = this.gl, mk = (f) => { const B = new MeshBuilder(); f(B); return makeWorldMesh(gl, B); };
    if (!m.own && (C.peri || VEH[type].win)) m.own = mk(B => { L.body(B, L.col, L.dk, true); B.sortNear(C.eye); });
    if (C.peri) { const k = 'cock' + (alt || ''); if (!m[k]) { const W = winOf(type, alt), B = new MeshBuilder(), F = new MeshBuilder(); COCKPIT[type](B, F, W, C.d, dialKey(type, alt)); const H = new MeshBuilder(), O = [0, 0, 0]; holes(H, W, C.d); m[k] = { back: makeWorldMesh(gl, B.sortNear(O)), front: makeWorldMesh(gl, F.sortNear(O)), hole: makeWorldMesh(gl, H), pts: H.arrays() }; } }
    if (!this.ctl) this.ctl = { needle: mk(needleMesh), wheel: mk(B => steerWheel(B, 0.19)), tbar: mk(B => tbarMesh(B, DRV.m1.ctl)), lever: mk(B => leverMesh(B, DRV.t90.ctl)), bar: mk(B => quadBarMesh(B, DRV.quad.ctl)) };
    const key = C.ctl.tube + '|' + [...glove, ...sleeve].map(q => q.toFixed(3)).join();
    if (m.handK !== key) { for (const q of m.hand || []) delMesh(gl, q); m.hand = [-1, 1].map(s => mk(B => gripHand(B, C.ctl.tube, s, glove, sleeve))); m.handK = key; }
    return m;
  }
  dispose() {
    for (const f of this._off || []) f(); this._off = [];
    for (const m of Object.values(this.mesh)) { try { delMesh(this.gl, m.body); if (m.cabin) delMesh(this.gl, m.cabin); delMesh(this.gl, m.wheel); if (m.turret) { delMesh(this.gl, m.turret); delMesh(this.gl, m.gun); } if (m.cmg) delMesh(this.gl, m.cmg); if (m.glass) delMesh(this.gl, m.glass); for (const g of m.glassW || []) delMesh(this.gl, g); if (m.swheel) delMesh(this.gl, m.swheel); if (m.bar) delMesh(this.gl, m.bar); for (const q of [m.own, ...[m.cock, m.cockA, m.cockB].flatMap(c => c ? [c.back, c.front, c.hole] : []), ...(m.hand || [])]) if (q) delMesh(this.gl, q); } catch (e) { /* 消えている */ } }
    for (const q of Object.values(this.ctl || {})) { try { delMesh(this.gl, q); } catch (e) { /* 消えている */ } }
    this.mesh = {}; this.ctl = null; this.drv = null; this.list = [];
  }
  _mat(v) {
    const M = this.M, c0 = vehRot(v, 1, 0, 0), c1 = vehRot(v, 0, 1, 0), c2 = vehRot(v, 0, 0, 1);
    M[0] = c0[0]; M[1] = c0[1]; M[2] = c0[2]; M[3] = 0;
    M[4] = c1[0]; M[5] = c1[1]; M[6] = c1[2]; M[7] = 0;
    M[8] = c2[0]; M[9] = c2[1]; M[10] = c2[2]; M[11] = 0;
    M[12] = v.x; M[13] = v.y; M[14] = v.z; M[15] = 1;
    return M;
  }
  // 車輪の行列: 車の行列 × 位置 × 切れ角（前だけ、y 軸）× 回り（x 軸）
  _wheelMat(M, lx, ly, lz, steer, spin) {
    const W = this.W, cs = Math.cos(steer), ss = Math.sin(steer), cw = Math.cos(spin), sw = Math.sin(spin);
    // 車の中の向き: 軸 x' = (cs, 0, -ss)、y' = (ss*sw, cw, cs*sw)、z' = (ss*cw, -sw, cs*cw)
    const ax = [cs, 0, -ss], ay = [ss * sw, cw, cs * sw], az = [ss * cw, -sw, cs * cw];
    const col = (a, o) => { for (let i = 0; i < 3; i++) W[o + i] = M[i] * a[0] + M[4 + i] * a[1] + M[8 + i] * a[2]; };
    col(ax, 0); col(ay, 4); col(az, 8); W[3] = W[7] = W[11] = 0;
    for (let i = 0; i < 3; i++) W[12 + i] = M[i] * lx + M[4 + i] * ly + M[8 + i] * lz + M[12 + i];
    W[15] = 1;
    return W;
  }
  // 描く車（遠すぎる・画面の外の車は飛ばす。影の段は画面の外でも近ければ描く）
  _each(fn, shadow = false) {
    const r = this.r, F = r.camFwd, cp = r.camPos;
    for (const v of this.list) {
      if (!this.mesh[v.type]) continue;
      const dx = v.x - cp[0], dy = v.y + 1 - cp[1], dz = v.z - cp[2];
      if (Math.hypot(dx, dz) > Math.min(700, r.viewDist || 900)) continue;
      if (!shadow && F) {
        const R = VEH[v.type].L * 0.6 + 1.5, z = dx * F[0] + dy * F[1] + dz * F[2];
        if (z < -R) continue;
        // 横・縦の見える幅の外（球が入るかで、ゆるく）
        const hx = Math.hypot(F[0], F[2]) || 1, rx = F[2] / hx, rz = -F[0] / hx, x = dx * rx + dz * rz;
        if (Math.abs(x) > Math.max(0, z) * (r.camTanH || 2) + R * 1.6) continue;
      }
      fn(v);
    }
  }
  _drawOne(v, P, gl, tint) {
    // 光学窓には自車の外装を描かない。影・他車・外部視点では残す。
    const own = tint && this.drv && this.drv.id === v.id && this.mesh[v.type].own ? this.drv : null;
    if (tint && v.id === this.opticId && !(own && own.peri)) return;
    const D = VEH[v.type], m = this.mesh[v.type], M = this._mat(v);
    gl.uniformMatrix4fv(P.u.uModel, false, M);
    if (tint) { const k = v.dead ? 0.22 : 1; gl.uniform3f(P.u.uTint, k, k * 0.96, k * 0.92); if (P.u.uWet) gl.uniform2f(P.u.uWet, v.y + (v.wetH || 0), v.wetK || 0); }
    if (tint && m.cabin && this.cabinId === v.id) { drawMesh(gl, m.cabin); return; }
    drawMesh(gl, own ? m.own : m.body); // 自分の車: 潜望鏡の車は、ハッチのない外の形（窓の下の縁に、自分の車の前と泥よけが見える）
    if (own && own.peri) return; // 砲塔と砲身は描かない（砲身は、正面の道の先をふさぐ）。車輪・履帯は潜望鏡からは見えない
    if (D.turret && m.turret) {
      // 銃座: 車の行列 × 輪の中心 × 回り（y）。銃はさらに 軸 × 上下（x）
      const T = D.turret, ty = v.tYaw || 0, tp = v.tPitch || 0, cy = Math.cos(ty), sy = Math.sin(ty), cp = Math.cos(tp), sp = Math.sin(tp);
      const R = this.T || (this.T = new Float32Array(16)), Mt = this.U || (this.U = new Float32Array(16));
      const put = (O, cols, o) => { for (let k = 0; k < 3; k++) { const a = cols[k]; for (let i = 0; i < 3; i++) O[k * 4 + i] = M[i] * a[0] + M[4 + i] * a[1] + M[8 + i] * a[2]; O[k * 4 + 3] = 0; } for (let i = 0; i < 3; i++) O[12 + i] = M[i] * o[0] + M[4 + i] * o[1] + M[8 + i] * o[2] + M[12 + i]; O[15] = 1; return O; };
      gl.uniformMatrix4fv(P.u.uModel, false, put(R, [[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]], [T.x, T.y, T.z]));
      drawMesh(gl, m.turret);
      // 銃の向き: Ry(ty)·Rx(-tp) の列
      const gx = [cy, 0, -sy], gyv = [sy * -sp, cp, cy * -sp], gz = [sy * cp, sp, cy * cp];
      gl.uniformMatrix4fv(P.u.uModel, false, put(Mt, [gx, gyv, gz], [T.x + sy * T.gz, T.y + T.gy, T.z + cy * T.gz]));
      drawMesh(gl, m.gun);
      // 車長の機関銃: 台は砲塔の上（砲塔と回る）、銃は車長の向き（v.cYaw は車の向きから。誰もいない時は砲塔の向き）
      if (m.cmg && D.cmg) {
        const C = D.cmg, ay = v.cYaw ?? ty, ap = v.cPitch || 0, ca = Math.cos(ay), sa = Math.sin(ay), cq = Math.cos(ap), sq = Math.sin(ap);
        const W2 = this.V || (this.V = new Float32Array(16));
        gl.uniformMatrix4fv(P.u.uModel, false, put(W2, [[ca, 0, -sa], [sa * -sq, cq, ca * -sq], [sa * cq, sq, ca * cq]], [T.x + C.x * cy + C.z * sy, T.y + C.y, T.z - C.x * sy + C.z * cy]));
        drawMesh(gl, m.cmg);
      }
    }
    // ハンドル: 車の行列 × 真ん中 × 輪の面（u・w を切れの分だけ回す）
    if (own || (tint && this.drv && this.drv.id === v.id)) this._controls(this.drv, P, gl, M);
    else if (m.swheel) {
      const Wd = wheelOf(D), th = (v.steer || 0) * WHEEL_TURN, c = Math.cos(th), s = Math.sin(th);
      const wl = Math.hypot(Wd.w[1], Wd.w[2]), W = [0, Wd.w[1] / wl, Wd.w[2] / wl], U = [1, 0, 0], N = [0, -W[2], W[1]];
      const Uc = [U[0] * c + W[0] * s, U[1] * c + W[1] * s, U[2] * c + W[2] * s], Wc = [-U[0] * s + W[0] * c, -U[1] * s + W[1] * c, -U[2] * s + W[2] * c];
      const R = this.T || (this.T = new Float32Array(16));
      for (let k = 0; k < 3; k++) { const a = [Uc, Wc, N][k]; for (let i = 0; i < 3; i++) R[k * 4 + i] = M[i] * a[0] + M[4 + i] * a[1] + M[8 + i] * a[2]; R[k * 4 + 3] = 0; }
      for (let i = 0; i < 3; i++) R[12 + i] = M[i] * Wd.c[0] + M[4 + i] * Wd.c[1] + M[8 + i] * Wd.c[2] + M[12 + i]; R[15] = 1;
      gl.uniformMatrix4fv(P.u.uModel, false, R); drawMesh(gl, m.swheel);
    }
    const hw = D.tr / 2, hl = D.wb / 2, st = -(v.steer || 0) * D.steer * 0.8;
    // バギーのハンドル: 柱の上で、前輪と同じ角度だけ回る
    if (m.bar && !(tint && this.drv && this.drv.id === v.id)) { gl.uniformMatrix4fv(P.u.uModel, false, this._wheelMat(M, BAR.c[0], BAR.c[1], BAR.c[2], st, 0)); drawMesh(gl, m.bar); }
    // 車輪: 8 輪（装甲車）は前の 2 軸が切れる
    const W4 = D.tracked ? D.axles.flatMap(z => [[hw, z, 0], [-hw, z, 0]]) : D.axles ? D.axles.flatMap(z => [[hw, z, z > 0 ? st * (z / D.axles[0]) : 0], [-hw, z, z > 0 ? st * (z / D.axles[0]) : 0]]) : [[hw, hl, st], [-hw, hl, st], [hw, -hl, 0], [-hw, -hl, 0]];
    for (const [lx, lz, s] of W4) {
      gl.uniformMatrix4fv(P.u.uModel, false, this._wheelMat(M, lx, D.wr, lz, s, v.wheel || 0));
      drawMesh(gl, m.wheel);
    }
  }
  // 操縦装置・手・計器の針（M: 車の行列。潜望鏡の車は、目が原点の行列）
  _controls(d, P, gl, M) {
    const m = this.mesh[d.type], C = d.C, K = d.K, c = C.ctl.c, R = this.Q || (this.Q = new Float32Array(16));
    const put = (x, y, z, o, k = 1) => { for (let j = 0; j < 3; j++) { const a = j === 0 ? x : j === 1 ? y : z; for (let i = 0; i < 3; i++) R[j * 4 + i] = (M[i] * a[0] + M[4 + i] * a[1] + M[8 + i] * a[2]) * k; R[j * 4 + 3] = 0; } for (let i = 0; i < 3; i++) R[12 + i] = M[i] * o[0] + M[4 + i] * o[1] + M[8 + i] * o[2] + M[12 + i]; R[15] = 1; gl.uniformMatrix4fv(P.u.uModel, false, R); };
    const T = this.ctl; if (!T) return;
    if (C.ctl.k === 'wheel') {
      const W = C.ctl.w, cs = Math.cos(K.turn), sn = Math.sin(K.turn);
      put([cs, W[1] * sn, W[2] * sn], [-sn, W[1] * cs, W[2] * cs], [0, -W[2], W[1]], c); drawMesh(gl, T.wheel);
    } else if (C.ctl.k === 'tbar' || C.ctl.k === 'bar') { const cs = Math.cos(K.turn), sn = Math.sin(K.turn); put([cs, 0, -sn], [0, 1, 0], [sn, 0, cs], c); drawMesh(gl, T[C.ctl.k]); }
    else if (C.ctl.k === 'lever') for (const h of [K.L, K.R]) { put([1, 0, 0], h.a, [0, -h.a[2], h.a[1]], h.c); drawMesh(gl, T.lever); }
    if (d.hands && m.hand) for (let k = 0; k < 2; k++) { const h = d.hands[k], F = gripFrame(h, k ? 1 : -1); put(F.x, F.y, F.z, F.c); drawMesh(gl, m.hand[k]); }
    for (const q of DIALS[dialKey(d.type, d.alt)] || []) { let n = q.m; if (q.turn) { const cs = Math.cos(K.turn), sn = Math.sin(K.turn), w = (i) => [cs * n[i] + sn * n[i + 2], n[i + 1], -sn * n[i] + cs * n[i + 2]], o = w(9); n = [...w(0), ...w(3), ...w(6), o[0] + c[0], o[1] + c[1], o[2] + c[2]]; } // 棒に付いた計器
      const t = needleAng(d.dial[q.k]), a = Math.cos(t), b = Math.sin(t), v3 = (x, y) => [n[0] * x + n[3] * y, n[1] * x + n[4] * y, n[2] * x + n[5] * y]; put(v3(a, b), v3(-b, a), [n[6], n[7], n[8]], [n[9], n[10], n[11]], q.r); drawMesh(gl, T.needle); }
  }
  // 潜望鏡の車の車内: 世界より先に、いちばん手前の深さへ描く（近くの壁や草が車内へ入らない。車内に隠れる所の世界は描かなくてすむ）
  drawCockpit(f) {
    const d = this.drv; if (!d || d.hidden) return;
    const v = this.list.find(q => q.id === d.id), m = v && this.mesh[v.type], mesh = m && m['cock' + (d.alt || '')]; if (d.peri ? !mesh : !m) return;
    const r = this.r, gl = this.gl, P = d.peri ? r.P.inner : r.P.world;
    r._bindLight(P, f);
    gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
    if (!d.peri) { // じかに見る車: 自分の車を世界より先に描く（車内に隠れる所の世界は、色を計算しなくてすむ）
      if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, 1);
      this._drawOne(v, P, gl, true); this._firstId = v.id; this._unset(P); return;
    }
    const M = this._mat(v), e = d.C.eye, N = this.N || (this.N = new Float32Array(16)); N.set(M);
    for (let i = 0; i < 3; i++) N[12 + i] = M[i] * e[0] + M[4 + i] * e[1] + M[8 + i] * e[2] + M[12 + i];
    gl.uniformMatrix4fv(P.u.uModel, false, N);
    gl.depthRange(0, OWN_DEPTH); drawMesh(gl, mesh.back);
    gl.colorMask(false, false, false, false); gl.depthRange(1, 1); gl.depthFunc(gl.ALWAYS); drawMesh(gl, mesh.hole); // 窓の所の深さを、いちばん遠くへ戻す
    gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.depthRange(0, OWN_DEPTH); drawMesh(gl, mesh.front);
    this._controls(d, P, gl, N);
    gl.depthRange(0, 1);
    r.clip = this._openings(mesh.pts, N);
  }
  // 車の行列・色・濡れ・室内の印を、世界を描く時の値へ戻す
  _unset(P) {
    const gl = this.gl, I = this.M; I.fill(0); I[0] = I[5] = I[10] = I[15] = 1; gl.uniformMatrix4fv(P.u.uModel, false, I);
    gl.uniform3f(P.u.uTint, 1, 1, 1); if (P.u.uWet) gl.uniform2f(P.u.uWet, -1e4, 0); if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, -1);
  }
  // 窓（4 点ずつの面）が画面のどこに入るか: -1〜1 の四角 [x0, y0, x1, y1]。目の後ろの所は切る
  _openings(A, N) {
    const V = this.r.vp, o = [1, 1, -1, -1], S = A.v.length / (Math.max(...A.i) + 1), n = A.v.length / S;
    const clipPt = (k) => { const a = A.v, q = k * S, x = N[0] * a[q] + N[4] * a[q + 1] + N[8] * a[q + 2] + N[12], y = N[1] * a[q] + N[5] * a[q + 1] + N[9] * a[q + 2] + N[13], z = N[2] * a[q] + N[6] * a[q + 1] + N[10] * a[q + 2] + N[14]; return [V[0] * x + V[4] * y + V[8] * z + V[12], V[1] * x + V[5] * y + V[9] * z + V[13], V[3] * x + V[7] * y + V[11] * z + V[15]]; };
    const put = (x, y, w) => { o[0] = Math.min(o[0], x / w); o[1] = Math.min(o[1], y / w); o[2] = Math.max(o[2], x / w); o[3] = Math.max(o[3], y / w); }, E = 0.02;
    for (let k = 0; k < n; k += 4) { const P = [0, 1, 2, 3].map(j => clipPt(k + j)); for (let j = 0; j < 4; j++) { const a = P[j], b = P[(j + 1) % 4]; if (a[2] >= E) put(...a); if ((a[2] < E) !== (b[2] < E)) { const t = (E - a[2]) / (b[2] - a[2]); put(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, E); } } }
    for (let j = 0; j < 4; j++) o[j] = Math.max(-1, Math.min(1, o[j]));
    return o;
  }
  draw(f) {
    if (!this.list.length) return;
    const r = this.r, gl = this.gl, P = r.P.world;
    r._bindLight(P, f);
    gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
    if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, 1);
    const fid = this._firstId; this._firstId = null; this._each(v => { if (v.id !== fid) this._drawOne(v, P, gl, true); });
    gl.uniform3f(P.u.uTint, 1, 1, 1); if (P.u.uWet) gl.uniform2f(P.u.uWet, -1e4, 0);
    const I = this.M; I.fill(0); I[0] = I[5] = I[10] = I[15] = 1; gl.uniformMatrix4fv(P.u.uModel, false, I);
  }
  // 窓のガラス（透明の段。壊れた車は割れてない）
  drawGlass(f) {
    if (!this.list.length) return;
    const r = this.r, gl = this.gl, P = r.P.glass;
    r._bindLight(P, f);
    gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
    if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, 1);
    this._each(v => {
      const m = this.mesh[v.type]; if (v.dead || (!m.glass && !m.glassW)) return;
      gl.uniformMatrix4fv(P.u.uModel, false, this._mat(v));
      if (m.glass) { drawMesh(gl, m.glass); return; }
      const D = VEH[v.type];
      for (let i = 0; i < m.glassW.length; i++) {
        const k = v.gl ? v.gl[i] || 0 : 0; if (k >= VGLASS.hp) continue; // 割れた窓は無い
        if (P.u.uCrack) gl.uniform1f(P.u.uCrack, k / VGLASS.hp);
        // 当たった所のひび（窓の中の位置・強さ）と窓の大きさ
        if (P.u.uCrkN) {
          const L = k > 0 && v.gh && v.gh[i] ? v.gh[i] : null, n = L ? Math.min(8, L.length) : 0;
          if (n) { const A = this._crk || (this._crk = new Float32Array(32)); for (let q = 0; q < n; q++) { A[q * 4] = L[q][0]; A[q * 4 + 1] = L[q][1]; A[q * 4 + 2] = L[q][2]; A[q * 4 + 3] = ((i * 7 + q * 13) * 0.6180339) % 1; } gl.uniform4fv(P.u.uCrk, A); }
          gl.uniform1i(P.u.uCrkN, n);
          if (n && P.u.uCrS) { const W = D.win[i].p, len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); gl.uniform2f(P.u.uCrS, len(W[0], W[1]), len(W[0], W[3])); }
        }
        drawMesh(gl, m.glassW[i]);
      }
      if (P.u.uCrack) gl.uniform1f(P.u.uCrack, 0);
      if (P.u.uCrkN) gl.uniform1i(P.u.uCrkN, 0);
    });
    const I = this.M; I.fill(0); I[0] = I[5] = I[10] = I[15] = 1; gl.uniformMatrix4fv(P.u.uModel, false, I);
  }
  drawShadow() {
    if (!this.list.length) return;
    const r = this.r, gl = this.gl, P = r.P.shadow;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.uVP, false, r.shVP);
    this._each(v => { if (Math.hypot(v.x - r.camPos[0], v.z - r.camPos[2]) < 90) this._drawOne(v, P, gl, false); }, true);
    const I = this.M; I.fill(0); I[0] = I[5] = I[10] = I[15] = 1; gl.uniformMatrix4fv(P.u.uModel, false, I);
  }
}
