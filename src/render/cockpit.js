// 運転席の一人称で見える車内（0.1.162）。自分が運転している 1 台だけに使う（ほかの人・ほかの車の描き方は変えない）
//  寸法と決まりは war/drvseat.js。四輪は車の中の座標、潜望鏡の車（戦車・装甲車）は、座った目が原点の座標
import { MeshBuilder, hex } from './build.js';
import { LAYER } from './textures.js';
import { DRV, winOf, WRIST } from '../war/drvseat.js';

const D = Math.PI / 180;
const C = {
  dark: hex('#1d1f1e'), pad: hex('#262827'), metal: hex('#5b5e5f'), worn: hex('#8b8d88'), face: hex('#0f1110'), tick: hex('#d9d6c4'), red: hex('#a3241c'), amber: hex('#c98a25'), green: hex('#4f8f4a'),
  cloth: hex('#4a4a3c'), web: hex('#3a3934'), od: hex('#414a33'), paper: hex('#c9c3ac'), rubber: hex('#151617'), glass: hex('#8fa0a8'),
};
const P = LAYER.plain, M = LAYER.metal, PT = LAYER.paint, RB = LAYER.rubber, FB = LAYER.fabric;
// ao: その面に届く空の光（1 で外と同じ）。車内は暗く、窓のそばほど明るい
const bx = (B, x0, y0, z0, x1, y1, z1, col, layer = PT, r = 0.008, ao = 0.7, o = {}) => B.bbox(x0, y0, z0, x1, y1, z1, r, layer, col, { aoBottom: ao * (o.g ?? 0.8), aoTop: ao, ...o });
// 向きをつけて置く（c 中心・yaw 左 +・tilt 手前の面が上を向く +）
// （計器の面は -z。pitch を + にすると、面が上＝運転手の目の側を向く）
const at = (c, yaw = 0, tilt = 0) => { const pitch = -tilt, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch); return [cy, 0, -sy, -sy * sp, cp, -cy * sp, sy * cp, sp, cy * cp, c[0], c[1], c[2]]; };
const withXf = (B, m, f) => { const k = B.xf; B.xf = m; f(); B.xf = k; };

// 4 点の面。並びは、法線の側から見て反時計回りに、ここでそろえる
function face(B, a, b, c, d, n, u, layer, col, ao = [1, 1, 1, 1]) {
  const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const k = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2];
  if (k >= 0) B.quad(a, b, c, d, n, u, layer, col, ao); else B.quad(d, c, b, a, n, [u[6], u[7], u[4], u[5], u[2], u[3], u[0], u[1]], layer, col, [ao[3], ao[2], ao[1], ao[0]]);
}
const UV1 = [0, 0, 1, 0, 1, 1, 0, 1];

// ---- 計器: 前（-z）を運転手へ向けた丸い計器。r 半径。目盛りは下左から下右まで 270 度。針は別の形（needle）
function gauge(B, r, o = {}) {
  const n = 20;
  B.tube([0, 0, 0.012], [0, 0, -0.004], r * 1.14, r * 1.12, n, P, C.dark, { caps: false });
  const ring = []; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; ring.push([Math.cos(a) * r * 1.07, Math.sin(a) * r * 1.07, -0.004]); }
  B.sweep(ring, r * 0.075, 5, M, C.worn, { closed: true, up: [0, 0, 1] });
  const disc = []; for (let k = 0; k < n; k++) { const a = -k / n * Math.PI * 2; disc.push([Math.cos(a) * r, Math.sin(a) * r, 0]); }
  B.emit = 0.1; B.poly(disc, [0, 0, -1], P, C.face); B.emit = 0.55;
  const N = o.n || 10, zone = o.red ?? 2;
  for (let k = 0; k <= N; k++) {
    const a = (225 - 270 * k / N) * D, c = -Math.cos(a), s = Math.sin(a), big = k % 2 === 0, r0 = r * (big ? 0.72 : 0.82), r1 = r * 0.93, w = r * (big ? 0.035 : 0.022), col = k > N - zone ? C.red : C.tick;
    face(B, [c * r0 + s * w, s * r0 - c * w, -0.0012], [c * r0 - s * w, s * r0 + c * w, -0.0012], [c * r1 - s * w, s * r1 + c * w, -0.0012], [c * r1 + s * w, s * r1 - c * w, -0.0012], [0, 0, -1], UV1, P, col);
  }
  B.emit = 0;
}
// 針（+y が先。計器の面のすぐ手前）
export function needleMesh(B) {
  B.emit = 0.7;
  B.box(-0.03, -0.18, -0.012, 0.03, 0.86, -0.004, P, hex('#e0562c'));
  B.emit = 0; B.tube([0, 0, -0.002], [0, 0, -0.03], 0.13, 0.11, 10, P, C.dark, { caps: true });
}
// 針の角度（画面で時計回り +）: 0〜1 → 左下から右下へ
export const needleAng = (k) => (-135 + 270 * Math.max(0, Math.min(1, k))) * D;

// 小さなつまみ・灯り・ねじ
const knob = (B, x, y, z, r = 0.011, col = C.dark) => B.tube([x, y, z + 0.004], [x, y, z - 0.016], r, r * 0.86, 8, P, col, { caps: true });
const lamp = (B, x, y, z, col, on = 0.6) => { B.tube([x, y, z + 0.004], [x, y, z - 0.004], 0.0085, 0.0085, 8, M, C.metal); B.emit = on; B.tube([x, y, z - 0.002], [x, y, z - 0.009], 0.006, 0.0045, 8, P, col, { caps: true }); B.emit = 0; };
const toggle = (B, x, y, z) => { B.tube([x, y, z + 0.004], [x, y, z - 0.005], 0.0095, 0.0095, 8, M, C.metal, { caps: true }); B.tube([x, y, z - 0.003], [x, y + 0.012, z - 0.021], 0.0038, 0.0046, 6, M, C.worn, { caps: true }); };
const bolts = (B, L, r = 0.008) => { for (const [a, n] of L) B.tube(a, [a[0] + n[0] * 0.006, a[1] + n[1] * 0.006, a[2] + n[2] * 0.006], r, r * 0.9, 6, M, C.metal, { caps: true }); };
const cable = (B, pts, r = 0.007, col = C.rubber) => B.sweep(pts, r, 6, RB, col, { caps: true });

// ---- 座席（背・座面・頭当て）
function seat(B, x, y, z, col = C.cloth, o = {}) {
  bx(B, x - 0.24, y + 0.3, z - 0.2, x + 0.24, y + 0.43, z + 0.3, col, FB, 0.035, 0.5);
  bx(B, x - 0.24, y + 0.4, z - 0.34, x + 0.24, y + 1.02, z - 0.22, col, FB, 0.04, 0.6);
  bx(B, x - 0.15, y + 1.03, z - 0.33, x + 0.15, y + 1.22, z - 0.24, col, FB, 0.03, 0.7);
  for (const s of [1, -1]) B.tube([x + s * 0.09, y + 0.98, z - 0.285], [x + s * 0.09, y + 1.08, z - 0.285], 0.008, 0.008, 6, M, C.metal);
  bx(B, x - 0.2, y + 0.02, z - 0.16, x + 0.2, y + 0.3, z + 0.24, C.dark, P, 0.01, 0.35);
  if (!o.bare) B.sweep([[x + 0.2, y + 1.0, z - 0.2], [x + 0.13, y + 0.85, z - 0.205], [x - 0.12, y + 0.47, z - 0.18]], 0.022, 6, LAYER.nylon, C.web, { flat: 0.8, up: [0, 0, 1] });
}

// ---- 四輪の運転席（LUV・AMV）。g: 目の高さに合わせた寸法
//  sill 前の窓の下の縁の高さ・sz その奥行き・roof 屋根の内側・wx 内壁の x・floor 床・zf/zr 前後の席・hz 前の窓の上の桟の z・dash 計器台の手前の面 z
function cab4(B, g) {
  const { sill, sz, roof, wx, floor, zf, zr, hz, dz } = g, T = g.trim, W = g.wall;
  // 床・中央の出っ張り（変速機の上。軍用の四輪は広い）・足もとの奥の壁
  bx(B, -wx, floor - 0.03, g.zb, wx, floor, sz + 0.05, C.dark, RB, 0.005, 0.3);
  bx(B, -0.25, floor, zr - 0.3, 0.25, floor + g.tun, dz + 0.06, W, PT, 0.05, 0.55, { g: 0.5 });
  bx(B, -wx, floor, sz - 0.02, wx, sill - 0.05, sz + 0.05, C.dark, P, 0.005, 0.25);
  // 踏み板 3 つ（右からアクセル・ブレーキ・足置き）
  for (const [x, w, y] of [[0.39, 0.028, 0.09], [0.5, 0.036, 0.12], [0.69, 0.045, 0.06]]) { B.tube([x, floor + y + 0.12, sz - 0.02], [x, floor + y + 0.02, sz - 0.13], 0.008, 0.008, 6, M, C.metal); bx(B, x - w, floor + y - 0.03, sz - 0.17, x + w, floor + y + 0.05, sz - 0.145, C.rubber, RB, 0.004, 0.35); }
  // 計器台: 上の面は前の窓の下まで。手前は、膝の上へ張り出した箱と、厚い縁
  bx(B, -wx + 0.01, sill - 0.2, dz, wx - 0.01, sill - 0.015, sz + 0.02, C.pad, P, 0.025, 0.85, { g: 0.55 });
  bx(B, -wx + 0.03, sill - 0.025, dz + 0.02, wx - 0.03, sill + 0.004, sz - 0.03, C.dark, RB, 0.012, 0.95);
  for (const x of [-0.72, -0.34, 0.24, 0.78]) { bx(B, x - 0.09, sill + 0.002, sz - 0.1, x + 0.09, sill + 0.007, sz - 0.06, C.rubber, P, 0.002, 0.9); for (let k = 0; k < 4; k++) bx(B, x - 0.075 + k * 0.042, sill + 0.006, sz - 0.096, x - 0.06 + k * 0.042, sill + 0.009, sz - 0.064, C.metal, P, 0.001, 0.8); }
  // 計器の箱: ハンドルの向こう。少し上を向いた面に、速さ・回転・小さい 2 つ・灯りとスイッチ
  withXf(B, at(g.clus, 0, g.clusP), () => {
    bx(B, -0.235, -0.07, 0, 0.235, 0.062, 0.09, C.dark, P, 0.014, 0.9);
    bx(B, -0.245, 0.055, -0.03, 0.245, 0.07, 0.09, C.pad, RB, 0.007, 1); // ひさし
    withXf(B, mul(at(g.clus, 0, g.clusP), at([0.066, -0.002, -0.004])), () => gauge(B, 0.047, { n: 10 }));
    withXf(B, mul(at(g.clus, 0, g.clusP), at([-0.05, -0.002, -0.004])), () => gauge(B, 0.047, { n: 8 }));
    withXf(B, mul(at(g.clus, 0, g.clusP), at([-0.135, 0.018, -0.004])), () => gauge(B, 0.024, { n: 4, red: 1 }));
    withXf(B, mul(at(g.clus, 0, g.clusP), at([-0.195, 0.018, -0.004])), () => gauge(B, 0.024, { n: 4, red: 1 }));
    B.xf = at(g.clus, 0, g.clusP);
    toggle(B, 0.15, 0.022, -0.002); toggle(B, 0.18, 0.022, -0.002); toggle(B, 0.21, 0.022, -0.002); toggle(B, 0.165, -0.028, -0.002); knob(B, 0.205, -0.028, -0.002, 0.013);
    lamp(B, -0.135, -0.038, -0.002, C.green); lamp(B, -0.165, -0.038, -0.002, C.amber, 0.15); lamp(B, -0.195, -0.038, -0.002, C.red, 0.12);
  });
  // ハンドルの柱と、方向指示のてこ
  const w = g.wheel, N = [0, -0.507, 0.862];
  B.tube([w[0] + N[0] * 0.05, w[1] + N[1] * 0.05, w[2] + N[2] * 0.05], [w[0], w[1] + N[1] * 0.3, w[2] + N[2] * 0.3], 0.036, 0.042, 10, P, C.dark);
  B.tube([w[0] + 0.03, w[1] - 0.05, w[2] + 0.09], [w[0] + 0.17, w[1] - 0.02, w[2] + 0.075], 0.006, 0.008, 6, M, C.metal, { caps: true });
  // 真ん中: 無線機（前の面につまみと窓）・その下に送風のつまみ・変速と駆動の 2 本のてこ・手で引くブレーキ
  const ry = floor + g.tun;
  bx(B, -0.19, sill - 0.19, dz - 0.05, 0.16, sill - 0.045, dz + 0.1, C.od, M, 0.008, 0.85);
  withXf(B, at([-0.015, sill - 0.115, dz - 0.052]), () => { B.emit = 0.35; B.box(-0.06, 0.006, -0.003, 0.05, 0.045, 0.004, P, hex('#567a4c')); B.emit = 0; for (const x of [-0.13, 0.09, 0.13]) knob(B, x, 0.022, 0, 0.015); for (let k = 0; k < 6; k++) bx(B, -0.13 + k * 0.045, -0.045, -0.008, -0.1 + k * 0.045, -0.018, 0.004, k === 0 ? C.amber : C.dark, P, 0.003, 0.8); });
  cable(B, [[-0.15, sill - 0.14, dz - 0.06], [-0.19, sill - 0.3, dz - 0.12], [-0.12, ry + 0.06, dz - 0.16], [-0.02, ry + 0.02, dz - 0.2]], 0.006);
  for (const [x, z, h, l] of [[0.16, zf + 0.2, 0.2, 0.03], [0.06, zf + 0.14, 0.15, 0.0]]) { B.tube([x, ry - 0.01, z], [x + l, ry + h, z - 0.05], 0.008, 0.007, 7, M, C.metal); B.tube([x + l, ry + h - 0.01, z - 0.05], [x + l * 1.15, ry + h + 0.045, z - 0.062], 0.019, 0.016, 8, P, C.dark, { caps: true }); B.tube([x, ry - 0.005, z], [x, ry + 0.03, z], 0.034, 0.016, 10, RB, C.rubber); }
  bx(B, -0.17, ry, zf - 0.32, 0.17, ry + 0.16, zf + 0.02, C.od, M, 0.012, 0.6); // 弾と地図の箱
  bx(B, -0.13, ry + 0.16, zf - 0.28, 0.1, ry + 0.168, zf - 0.04, C.paper, P, 0.002, 0.9);
  // 助手席の前: つかまる棒・物入れ
  B.sweep([[-0.28, sill - 0.05, dz - 0.005], [-0.28, sill - 0.05, dz - 0.05], [-0.72, sill - 0.05, dz - 0.05], [-0.72, sill - 0.05, dz - 0.005]], 0.011, 7, M, C.worn);
  bx(B, -0.78, sill - 0.18, dz - 0.004, -0.26, sill - 0.09, dz + 0.01, C.dark, P, 0.006, 0.7);
  // 席
  seat(B, 0.5, floor + 0.02, zf - 0.12, C.cloth); seat(B, -0.5, floor + 0.02, zf, C.cloth); // 運転席は少し後ろ（振り向いた目が、頭当てに入らない）
  seat(B, 0.5, floor + 0.02, zr, C.cloth); seat(B, -0.5, floor + 0.02, zr, C.cloth);
  // 扉の内側: 内張り・ひじ掛け・取っ手・かんぬき・物入れ
  for (const s of [1, -1]) {
    const x0 = s * wx, x1 = s * (wx - 0.035);
    for (const [z0, z1] of g.doors) {
      bx(B, x0, floor + 0.02, z0 + 0.03, x1, g.side - 0.02, z1 - 0.03, W, PT, 0.012, 0.75, { g: 0.5 });
      bx(B, x1, g.side - 0.16, z0 + 0.1, s * (wx - 0.1), g.side - 0.11, z1 - 0.12, C.pad, RB, 0.016, 0.8);
      bx(B, x1, floor + 0.12, z0 + 0.12, s * (wx - 0.08), floor + 0.34, z1 - 0.16, C.dark, P, 0.01, 0.45);
      const zh = z1 - 0.2; B.tube([s * (wx - 0.04), g.side - 0.05, zh], [s * (wx - 0.07), g.side - 0.05, zh], 0.012, 0.012, 7, M, C.metal); B.tube([s * (wx - 0.066), g.side - 0.05, zh + 0.01], [s * (wx - 0.066), g.side - 0.075, zh - 0.13], 0.009, 0.011, 7, M, C.worn, { caps: true });
      bolts(B, [[[x1, g.side - 0.05, z0 + 0.08], [-s, 0, 0]], [[x1, floor + 0.42, z0 + 0.08], [-s, 0, 0]], [[x1, floor + 0.42, z1 - 0.08], [-s, 0, 0]]]);
    }
    for (const [z0, z1, y0, y1, zt] of g.side4) frame4(B, s, wx, z0, z1, y0, y1, zt ?? z1, T);
    // 屋根の取っ手・屋根と壁の境の桟
    for (const z of [zf + 0.05, zr + 0.05]) B.sweep([[s * (wx - 0.1), roof - 0.005, z - 0.11], [s * (wx - 0.1), roof - 0.045, z - 0.1], [s * (wx - 0.1), roof - 0.045, z + 0.1], [s * (wx - 0.1), roof - 0.005, z + 0.11]], 0.009, 6, RB, C.dark);
  }
  // 屋根の内側: 桟・灯り・日よけ（上げてある）・前の窓の上の桟
  bx(B, -wx, roof, g.zb, wx, roof + 0.02, hz + 0.02, W, PT, 0.004, 0.6);
  for (const z of [zf + 0.18, zf - 0.28, zr]) bx(B, -wx + 0.02, roof - 0.022, z - 0.025, wx - 0.02, roof + 0.004, z + 0.025, T, PT, 0.007, 0.6);
  bx(B, -0.06, roof - 0.045, zf - 0.13, 0.06, roof - 0.018, zf - 0.03, C.dark, P, 0.008, 0.7); B.emit = 0.3; B.box(-0.04, roof - 0.047, zf - 0.115, 0.04, roof - 0.044, zf - 0.045, P, hex('#d8d3bd')); B.emit = 0;
  bx(B, -wx + 0.02, roof - g.head, hz - 0.03, wx - 0.02, roof + 0.004, hz + 0.05, T, PT, 0.012, 0.85);
  for (const s of [1, -1]) withXf(B, at([s * 0.5, roof - 0.026, hz - 0.15], 0, -0.1), () => { bx(B, -0.2, -0.007, -0.085, 0.2, 0.007, 0.085, C.pad, FB, 0.006, 0.7); B.tube([-0.2, 0.002, 0.088], [0.2, 0.002, 0.088], 0.006, 0.006, 6, M, C.metal); });
  // 後ろの壁
  for (const [x0, x1, y0, y1] of [[-wx, wx, floor, g.rw[2]], [-wx, wx, g.rw[3], roof], [-wx, g.rw[0], g.rw[2], g.rw[3]], [g.rw[1], wx, g.rw[2], g.rw[3]]]) bx(B, x0, y0, g.zb, x1, y1, g.zb + 0.035, W, PT, 0.005, 0.5);
  B.cyl(-0.34, zr + 0.32, floor, floor + 0.36, 0.055, 0.055, 10, M, C.red); B.tube([-0.34, floor + 0.36, zr + 0.32], [-0.34, floor + 0.42, zr + 0.32], 0.018, 0.014, 7, M, C.dark, { caps: true });
  // 前の窓の内側の枠（厚いガラスの縁のゴム）と真ん中の柱
  const wt = g.wt; // 前の窓の上の縁 [y, z]
  for (const s of [1, -1]) { const x0 = s * 0.035, x1 = s * (wx - 0.015); for (const [a, b] of [[[x0, sill + 0.006, sz - 0.02], [x1, sill + 0.006, sz - 0.02]], [[x0, wt[0], wt[1] - 0.02], [x1, wt[0], wt[1] - 0.02]], [[x0, sill, sz - 0.02], [x0, wt[0], wt[1] - 0.02]], [[x1, sill, sz - 0.02], [x1, wt[0], wt[1] - 0.02]]]) B.tube(a, b, 0.014, 0.014, 6, RB, C.rubber); }
}
// 横の窓の内側の枠（四角い額。zt は上の縁の前の端: 前の柱が寝ている窓）
function frame4(B, s, wx, z0, z1, y0, y1, zt, col) {
  const x = s * (wx - 0.008), p = [[x, y0, z0], [x, y0, z1], [x, y1, zt], [x, y1, z0]];
  for (let k = 0; k < 4; k++) B.tube(p[k], p[(k + 1) % 4], 0.017, 0.017, 6, RB, C.rubber);
  for (const q of p) B.tube([q[0] - s * 0.012, q[1], q[2]], [q[0] + s * 0.012, q[1], q[2]], 0.017, 0.017, 7, RB, C.rubber, { caps: true });
}
function mul(a, b) { // 12 個の行列の積 a×b（b の形を a の中へ）
  const o = new Array(12);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2] + (c === 3 ? a[9 + r] : 0);
  return o;
}

// 四輪の寸法。計器の箱の面の中心 clus と傾き clusP は、計器の針の場所にも使う
export const CAB = {
  humvee: { sill: 1.3, sz: 0.79, roof: 1.835, wx: 1.035, floor: 0.38, zf: 0.1, zr: -0.84, zb: -1.33, hz: 0.66, dz: 0.66, tun: 0.66, head: 0.055, side: 1.31, wall: hex('#8d8160'), trim: hex('#77694a'), wheel: [0.5, 1.275, 0.5],
    clus: [0.5, 1.312, 0.668], clusP: 0.42, wt: [1.81, 0.7], doors: [[-0.36, 0.62], [-1.3, -0.44]], side4: [[-0.29, 0.77, 1.325, 1.82, 0.69], [-1.21, -0.45, 1.325, 1.82]], rw: [-0.7, 0.7, 1.4, 1.75] },
  tigr: { sill: 1.47, sz: 0.93, roof: 2.035, wx: 1.075, floor: 0.57, zf: 0.12, zr: -0.84, zb: -1.45, hz: 0.58, dz: 0.7, tun: 0.64, head: 0.055, side: 1.57, wall: hex('#6c7462'), trim: hex('#535b46'), wheel: [0.5, 1.46, 0.52],
    clus: [0.5, 1.497, 0.7], clusP: 0.42, wt: [2.0, 0.645], doors: [[-0.14, 0.82], [-1.18, -0.2]], side4: [[0.12, 0.72, 1.58, 1.9], [-1.0, -0.2, 1.58, 1.9]], rw: [0, 0, 1.8, 1.8] },
};
export const cabin4 = (B, type) => cab4(B, CAB[type.startsWith('tigr') ? 'tigr' : 'humvee']);

// ---- 握った手（手袋）。握る軸が x・手首が -z・手の甲が +y。s: -1 左手（親指は -x）・1 右手（親指は +x）。r0 握る物の太さ
export function gripHand(B, r0, s, glove, sleeve) {
  const g = glove, d = g.map(v => v * 0.62), P2 = (a, r, x) => [x, Math.sin(a * D) * r, Math.cos(a * D) * r];
  // 手のひら・手の甲: 握る物の手前から上に当てる
  B.xf = at([0, r0 + 0.012, -0.034], 0, -0.2); B.bbox(-0.041, -0.014, -0.036, 0.041, 0.013, 0.04, 0.012, RB, g, { aoBottom: 0.6, aoTop: 1 }); B.xf = null;
  B.sweep([[0, 0.002, -WRIST - 0.012], [0, r0 * 0.5 + 0.006, -0.062], [0, r0 + 0.01, -0.03]], [0.031, 0.034, 0.03], 10, RB, g, { flat: 0.3, up: [1, 0, 0] });
  // 4 本の指: 甲から前へ回って、下から戻る
  for (let i = 0; i < 4; i++) {
    const x = s * (0.03 - i * 0.0198), R = r0 + 0.0098, len = [0, -6, -2, 10][i], S = [150, 98, 44, -14, -58 + len].map((a, k) => P2(a, R + (k === 0 ? 0.006 : k === 1 ? 0.004 : 0), x * (1 - k * 0.012)));
    B.sweep(S, [0.0112, 0.0114, 0.0104, 0.0096, 0.0086], 8, RB, i % 2 ? [g[0] * 0.9, g[1] * 0.9, g[2] * 0.9] : g, { caps: true });
    for (const k of [1, 2]) { const q = S[k], n = [0, q[1], q[2]], l = Math.hypot(n[1], n[2]); B.tube([x - 0.0088, q[1] + n[1] / l * 0.0045, q[2] + n[2] / l * 0.0045], [x + 0.0088, q[1] + n[1] / l * 0.0045, q[2] + n[2] / l * 0.0045], 0.0092, 0.0092, 6, RB, d, { caps: true }); }
  }
  // 親指: 手前の下から回って、軸に沿って先へ
  B.sweep([P2(196, r0 + 0.02, s * 0.02), P2(214, r0 + 0.017, s * 0.045), P2(238, r0 + 0.0125, s * 0.064), P2(262, r0 + 0.011, s * 0.078)], [0.0155, 0.014, 0.0122, 0.0098], 8, RB, g, { caps: true });
  // 手首の帯と、前腕の袖とつながる丸い袖口（どの向きの前腕とも、すき間ができない）
  B.tube([0, 0.002, -WRIST + 0.014], [0, 0.001, -WRIST - 0.008], 0.0335, 0.036, 12, LAYER.nylon, d, { caps: true });
  B.sweep([[0, 0, -WRIST + 0.002], [0, 0, -WRIST - 0.006], [0, -0.001, -WRIST - 0.02], [0, -0.002, -WRIST - 0.034], [0, -0.002, -WRIST - 0.044]], [0.034, 0.037, 0.0385, 0.034, 0.02], 12, LAYER.cloth, sleeve, { caps: true });
}

// ---- 潜望鏡の車（目が原点）
// 窓 1 つ: 出口のガラスのまわりの箱。窓の縁から奥の壁は、目からの線に沿って開く（頭を動かすと、奥の壁が見えて深さが分かる）
function peri(B, w, d, o) {
  const hw = Math.tan(w.w * 0.5 * D) * d, hh = Math.tan(w.h * 0.5 * D) * d, az = w.az * D, T = 0.11, k = (d + T) / d * 1.015;
  const X = at([0, 0, 0], az), top = hh + (o.slim ? 0.032 : 0.04), bot = -hh - (o.slim ? 0.028 : 0.042), sx = hw + 0.024, z0 = d, z1 = d + 0.006, c = o.col; // 板は薄い（厚いと、窓の角度が狭くなる）
  withXf(B, X, () => {
    // 箱の前の面（4 枚）: 窓のそばは明るく、外へ行くほど暗い
    bx(B, -sx, hh, z0, sx, top, z1, c, M, 0.005, 0.62); bx(B, -sx, bot, z0, sx, -hh, z1, c, M, 0.005, 0.5);
    for (const s of [1, -1]) bx(B, s * hw, -hh, z0, s * sx, hh, z1, c, M, 0.004, 0.55);
    // 縁のゴムと、すれて光る金属の線
    const e = 0.0055, p = [[-hw - e, -hh - e, z0 - 0.002], [hw + e, -hh - e, z0 - 0.002], [hw + e, hh + e, z0 - 0.002], [-hw - e, hh + e, z0 - 0.002]];
    for (let q = 0; q < 4; q++) B.tube(p[q], p[(q + 1) % 4], e, e, 6, RB, C.rubber, { caps: true });
    for (const s of [1, -1]) { bolts(B, [[[s * (sx - 0.011), top - 0.012, z0], [0, 0, -1]], [[s * (sx - 0.011), bot + 0.012, z0], [0, 0, -1]]], 0.0058); }
    // 奥の壁（入口へ続く筒。黒い）
    const a = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], n = [[0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, 0, 0]];
    for (let q = 0; q < 4; q++) { const A = a[q], E = a[(q + 1) % 4]; face(B, [A[0], A[1], d], [E[0], E[1], d], [E[0] * k, E[1] * k, d + T], [A[0] * k, A[1] * k, d + T], n[q], UV1, P, hex('#2b302d'), [0.75, 0.75, 0.3, 0.3]); }
    // 額を当てるゴムと、角度を変えるつまみ
    B.sweep([[-hw * 0.84, top - 0.012, z0 + 0.006], [-hw * 0.78, top - 0.01, z0 - 0.01], [hw * 0.78, top - 0.01, z0 - 0.01], [hw * 0.84, top - 0.012, z0 + 0.006]], [0.008, 0.0125, 0.0125, 0.008], 9, RB, C.rubber, { caps: true });
    for (const s of [1, -1]) B.tube([s * (sx + 0.001), (top + bot) * 0.5 - 0.005, z0 + 0.03], [s * (sx + 0.014), (top + bot) * 0.5 - 0.005, z0 + 0.03], 0.012, 0.011, 8, P, C.dark, { caps: true });
  });
  return { top, bot, sx };
}
// 窓の間と上下をふさぐ、ハッチの内側の輪（半径 R の筒。az0〜az1。y0〜y1）
function shell(B, R, a0, a1, y0, y1, col, ao0, ao1, n = 6) {
  for (let k = 0; k < n; k++) {
    const p = (a) => [Math.sin(a) * R, Math.cos(a) * R], A = p((a0 + (a1 - a0) * k / n) * D), E = p((a0 + (a1 - a0) * (k + 1) / n) * D), m = (a0 + (a1 - a0) * (k + 0.5) / n) * D, nn = [-Math.sin(m), 0, -Math.cos(m)];
    face(B, [A[0], y0, A[1]], [E[0], y0, E[1]], [E[0], y1, E[1]], [A[0], y1, A[1]], nn, [k * 0.3, 0, k * 0.3 + 0.3, 0, k * 0.3 + 0.3, 0.3, k * 0.3, 0.3], PT, col, [ao0, ao0, ao1, ao1]);
  }
}
// 平たい板（見える面は、法線 n の側）
const plate = (B, a, b, c, d, n, col, layer = PT, ao = [0.5, 0.5, 0.5, 0.5]) => face(B, a, b, c, d, n, UV1, layer, col, ao);

// 戦車・装甲車の車内の共通: 天井・前の斜めの装甲の内側・左右の壁・床・窓の箱。wall 塗りの色・half 左右の壁までの距離 [左, 右]・fy 床・fz 奥
//  奥 B と手前 F を分けて作る: 奥を描き、窓の所だけ深さを消してから、手前を描く（窓の中に、奥の壁が映らない）
function hullIn(B, F, W, d, o) {
  const top = o.top, { half: [L, R], fy, fz, wall, dark } = o;
  let ring = null;
  const S = [...W].sort((a, b) => b.az - a.az);
  for (const w of S) { const q = peri(F, w, d, { col: o.box, slim: w.h > 20 }); ring = ring || q; }
  // 窓の間のふさぎ（少し奥の輪）と、横の続き
  const Rr = d + 0.045, hb = ring.bot + 0.006;
  let prev = o.az;
  for (const w of S) { const e = w.az + w.w / 2 + 1.5; if (prev > e) shell(F, Rr, prev, e, hb, top, wall, 0.3, 0.5, 5); prev = w.az - w.w / 2 - 1.5; }
  if (prev > -o.az) shell(F, Rr, prev, -o.az, hb, top, wall, 0.3, 0.5, 5);
  // 箱の上のすき間（天井まで）と、天井
  shell(F, Rr + 0.004, o.az, -o.az, ring.top - 0.008, top, wall, 0.45, 0.5, 14);
  plate(B, [L, top, -0.9], [L, top, fz], [-R, top, fz], [-R, top, -0.9], [0, -1, 0], wall, PT, [0.35, 0.45, 0.45, 0.35]);
  // 窓の箱の下: 奥へ斜めに下がる装甲の内側。左右の壁・床・後ろ
  const y1 = ring.bot, z1 = o.z1, y2 = fy + 0.12; // 始まりは、箱の下の縁ごしに見える線より上（すき間が見えない）
  plate(B, [L, y2, fz], [-R, y2, fz], [-R, y1, z1], [L, y1, z1], [0, 0.35, -0.94], wall, PT, [0.3, 0.3, 0.5, 0.5]);
  plate(B, [L, fy, fz], [-R, fy, fz], [-R, y2, fz], [L, y2, fz], [0, 0, -1], dark, PT, [0.2, 0.2, 0.25, 0.25]);
  plate(B, [L, fy, -0.9], [L, fy, fz], [L, top, fz], [L, top, -0.9], [-1, 0, 0], wall, PT, [0.22, 0.3, 0.5, 0.35]);
  plate(B, [-R, fy, fz], [-R, fy, -0.9], [-R, top, -0.9], [-R, top, fz], [1, 0, 0], wall, PT, [0.3, 0.22, 0.35, 0.5]);
  plate(B, [L, fy, fz], [L, fy, -0.9], [-R, fy, -0.9], [-R, fy, fz], [0, 1, 0], dark, M, [0.25, 0.2, 0.2, 0.25]);
  plate(B, [-R, fy, -0.9], [L, fy, -0.9], [L, top, -0.9], [-R, top, -0.9], [0, 0, 1], dark, PT, [0.15, 0.15, 0.25, 0.25]);
  // 横の壁: 車内通話の箱・灯り・つかまる棒・かけてある布のかばん（大きく横を向いた時に見える）
  for (const [s, w] of [[1, L], [-1, R]]) {
    if (w > 1) continue;
    const x = s * w, q = (d0) => s * (w - d0);
    bx(B, x, -0.2, -0.06, q(0.05), -0.05, 0.1, C.od, M, 0.01, 0.5); for (let k = 0; k < 3; k++) B.tube([q(0.048), -0.085 - k * 0.04, 0.06], [q(0.064), -0.085 - k * 0.04, 0.06], 0.012, 0.0105, 8, P, C.dark, { caps: true });
    B.emit = 0.5; B.tube([q(0.049), -0.08, 0.0], [q(0.056), -0.08, 0.0], 0.006, 0.005, 7, P, s > 0 ? hex('#8fe08a') : C.amber, { caps: true }); B.emit = 0;
    cable(B, [[q(0.03), -0.05, 0.02], [q(0.025), 0.03, 0.0], [q(0.02), 0.08, -0.06], [q(0.02), 0.085, -0.4]], 0.0065); cable(B, [[q(0.045), -0.19, 0.04], [q(0.09), -0.3, 0.06], [q(0.08), -0.38, 0.0], [q(0.05), -0.42, -0.1]], 0.006);
    B.sweep([[q(0.004), -0.02, 0.17], [q(0.05), -0.03, 0.17], [q(0.05), -0.17, 0.17], [q(0.004), -0.18, 0.17]], 0.0085, 7, M, C.worn);
    bx(B, x, -0.62, -0.18, q(0.1), -0.34, 0.14, C.cloth, FB, 0.03, 0.35); bx(B, q(0.1), -0.47, -0.19, q(0.108), -0.335, 0.15, C.web, LAYER.nylon, 0.004, 0.4);
    bolts(B, [-0.3, 0.3, 0.5].flatMap(z => [0.05, -0.28].map(y => [[x, y, z], [-s, 0, 0]])), 0.0085);
  }
  return Math.min(0, (ring.bot + 0.0705) * 0.55); // 計器盤を下げる量
}
// 計器の板（c 中心・yaw・pitch）: 計器・灯り・スイッチ
function panel(B, c, yaw, pitch, w, h, col, draw) {
  const m = at(c, yaw, pitch);
  withXf(B, m, () => { bx(B, -w / 2, -h / 2, 0, w / 2, h / 2, 0.05, col, M, 0.008, 0.7); bolts(B, [[[w / 2 - 0.012, h / 2 - 0.012, 0], [0, 0, -1]], [[-w / 2 + 0.012, h / 2 - 0.012, 0], [0, 0, -1]], [[w / 2 - 0.012, -h / 2 + 0.012, 0], [0, 0, -1]], [[-w / 2 + 0.012, -h / 2 + 0.012, 0], [0, 0, -1]]], 0.0055); draw(m); });
  return m;
}
const gaugeAt = (B, m, x, y, r, o) => { const k = B.xf; B.xf = mul(m, at([x, y, -0.005])); gauge(B, r, o); B.xf = k; };

// 針を付ける計器の場所（車種ごと）: m 12 個の行列・r 半径。k: 0 速さ・1 回転
export const DIALS = {};
export const dialKey = (type, alt) => type.replace(/_.*/, '') + (alt || '');
const dial = (type, k, m, x, y, r) => { (DIALS[type] || (DIALS[type] = [])).push({ k, m: mul(m, at([x, y, -0.006])), r }); };
for (const [t, g] of Object.entries(CAB)) { const m = at(g.clus, 0, g.clusP); dial(t, 0, m, 0.066, -0.002, 0.047); dial(t, 1, m, -0.05, -0.002, 0.047); }

const WHITE = hex('#a9b0a4'), SEA = hex('#9fb0a2'), GREY = hex('#8c928a'), BLACK = hex('#232625');
// M1: 寝た姿勢。ハッチの内側に潜望鏡 3 つ・胸の前に横の棒のハンドル（真ん中に変速のつまみと灯り）・左に表示盤・右に主計器盤
function inM1(B, F, W, d, key) {
  const dy = hullIn(B, F, W, d, { top: 0.132, half: [0.5, 0.5], fy: -0.85, fz: 1.3, z1: 0.6, az: 112, wall: WHITE, dark: hex('#4b504b'), box: BLACK });
  // ハッチのふちの厚いゴムと、上げ下げのハンドル
  const ring = []; for (let k = 0; k <= 16; k++) { const a = (120 - 240 * k / 16) * D; ring.push([Math.sin(a) * 0.37, 0.121, Math.cos(a) * 0.37]); } F.sweep(ring, 0.014, 6, RB, C.rubber);
  B.tube([-0.33, 0.125, 0.13], [-0.33, 0.02, 0.14], 0.011, 0.011, 7, M, C.metal); B.tube([-0.33, 0.02, 0.14], [-0.25, 0.005, 0.1], 0.011, 0.013, 7, M, C.worn, { caps: true });
  // ハンドルの柱: 奥の床から胸の前へ
  B.tube([0, -0.3, 0.5], [0, -0.62, 1.12], 0.034, 0.045, 10, M, C.dark); bx(B, -0.06, -0.69, 1.02, 0.06, -0.55, 1.24, C.dark, M, 0.01, 0.35);
  // 左: 表示盤（画面 1 つ・押しボタン）。右: 主計器盤（速さ・回転・灯り・スイッチ）
  panel(B, [0.34, -0.2 + dy, 0.46], 36 * D, 0.28, 0.2, 0.15, C.dark, () => { B.emit = 0.5; B.box(-0.07, -0.035, -0.004, 0.07, 0.055, 0.004, P, hex('#2f5a38')); B.emit = 0.9; for (let k = 0; k < 3; k++) B.box(-0.058, 0.032 - k * 0.022, -0.006, [0.04, 0.012, 0.028][k], 0.037 - k * 0.022, -0.002, P, hex('#8fe08a')); B.emit = 0; for (let k = 0; k < 5; k++) bx(B, -0.066 + k * 0.029, -0.061, -0.007, -0.046 + k * 0.029, -0.046, 0.002, C.metal, P, 0.002, 0.8); });
  const r = panel(B, [-0.34, -0.205 + dy, 0.46], -36 * D, 0.28, 0.22, 0.17, C.dark, (m) => { gaugeAt(B, m, 0.05, 0.02, 0.043, { n: 10 }); gaugeAt(B, m, -0.05, 0.02, 0.043, { n: 8 }); for (let k = 0; k < 4; k++) lamp(B, 0.075 - k * 0.026, -0.05, 0, [C.green, C.amber, C.amber, C.red][k], k ? 0.12 : 0.6); toggle(B, -0.045, -0.052, 0); toggle(B, -0.08, -0.052, 0); });
  if (!DIALS[key]) { dial(key, 0, r, 0.05, 0.02, 0.043); dial(key, 1, r, -0.05, 0.02, 0.043); }
  // 左右の壁: 消火の取っ手・配線・燃料槽の壁の骨
  for (const s of [1, -1]) { for (const z of [0.1, 0.62]) bx(B, s * 0.5, -0.8, z - 0.02, s * 0.475, 0.11, z + 0.02, WHITE, PT, 0.006, 0.45); cable(B, [[s * 0.49, 0.03, -0.4], [s * 0.485, 0.02, 0.2], [s * 0.46, -0.05, 0.5], [s * 0.42, -0.14, 0.52]], 0.008); }
  B.tube([0.47, -0.02, 0.34], [0.43, -0.02, 0.34], 0.006, 0.006, 6, M, C.metal); B.tube([0.43, -0.05, 0.34], [0.43, 0.01, 0.34], 0.011, 0.011, 8, P, C.red, { caps: true });
}
// T-90: 横に広い潜望鏡が 1 つ。左右の床から 2 本のてこ・右に主計器盤と変速の箱・左に方向を示す計器
function inT90(B, F, W, d, key) {
  const dy = hullIn(B, F, W, d, { top: 0.132, half: [0.46, 0.46], fy: -0.88, fz: 1.25, z1: 0.56, az: 112, wall: SEA, dark: hex('#3f4641'), box: hex('#2f3a33') });
  const r = panel(B, [-0.33, -0.2 + dy, 0.4], -38 * D, 0.26, 0.23, 0.18, hex('#39423b'), (m) => { gaugeAt(B, m, 0.056, 0.03, 0.043, { n: 10 }); gaugeAt(B, m, -0.05, 0.03, 0.043, { n: 8 }); gaugeAt(B, m, 0.075, -0.052, 0.022, { n: 4, red: 1 }); gaugeAt(B, m, 0.022, -0.052, 0.022, { n: 4, red: 1 }); for (let k = 0; k < 3; k++) toggle(B, -0.025 - k * 0.032, -0.05, 0); });
  if (!DIALS[key]) { dial(key, 0, r, 0.056, 0.03, 0.043); dial(key, 1, r, -0.05, 0.03, 0.043); }
  panel(B, [0.33, -0.21 + dy, 0.4], 38 * D, 0.26, 0.19, 0.15, hex('#39423b'), (m) => { gaugeAt(B, m, 0.035, 0.012, 0.044, { n: 12, red: 0 }); for (let k = 0; k < 3; k++) lamp(B, -0.05, 0.045 - k * 0.032, 0, [C.green, C.amber, C.red][k], k ? 0.12 : 0.6); knob(B, 0.06, -0.053, 0, 0.011); });
  // 変速のてこの箱（右）と、上の空気の管
  bx(B, -0.44, -0.62, 0.28, -0.34, -0.42, 0.56, hex('#39423b'), M, 0.012, 0.5); B.tube([-0.39, -0.43, 0.44], [-0.37, -0.31, 0.4], 0.009, 0.009, 7, M, C.metal); B.tube([-0.37, -0.32, 0.402], [-0.368, -0.26, 0.39], 0.019, 0.017, 9, P, C.dark, { caps: true });
  for (const s of [1, -1]) { cable(B, [[s * 0.45, 0.07, -0.5], [s * 0.445, 0.065, 0.15], [s * 0.4, 0.02, 0.4], [s * 0.37, -0.1, 0.44]], 0.01, hex('#3b4740')); B.tube([s * 0.44, -0.12, 0.05], [s * 0.44, -0.12, 0.3], 0.045, 0.045, 12, M, s > 0 ? hex('#4b5a50') : hex('#5d4b3a'), { caps: true }); }
  // ハッチの巻き上げの取っ手
  B.tube([0.2, 0.125, 0.02], [0.2, 0.05, 0.03], 0.01, 0.01, 7, M, C.metal); B.tube([0.2, 0.05, 0.03], [0.27, 0.045, 0.02], 0.01, 0.012, 7, M, C.worn, { caps: true });
}
// 装輪の装甲車: ハンドル・ハンドルの向こうに計器の箱・左に壁、右に機関室（LAV）または助手の側（BTR）
function inAPC(B, F, W, d, key, type) {
  const lav = type === 'lav25', wall = lav ? WHITE : SEA, box = lav ? BLACK : hex('#2f3a33'), pc = lav ? C.dark : hex('#39423b');
  const dy = hullIn(B, F, W, d, { top: 0.132, half: lav ? [0.48, 0.42] : [0.55, 1.5], fy: -1.0, fz: 1.1, z1: 0.66, az: 118, wall, dark: hex('#454a45'), box });
  const w = DRV[type].ctl.c, N = [0, -0.507, 0.862];
  B.tube([0, w[1] + N[1] * 0.05, w[2] + N[2] * 0.05], [0, w[1] + N[1] * 0.42, w[2] + N[2] * 0.42], 0.034, 0.042, 10, P, C.dark);
  B.tube([0.03, w[1] - 0.05, w[2] + 0.09], [0.17, w[1] - 0.02, w[2] + 0.075], 0.006, 0.008, 6, M, C.metal, { caps: true });
  // 計器の箱: ハンドルの右上（輪に隠れない）。左は灯りとスイッチ
  const r = panel(B, [-0.33, -0.215 + dy, 0.42], -38 * D, 0.28, 0.23, 0.16, pc, (m) => { gaugeAt(B, m, 0.055, 0.016, 0.044, { n: 10 }); gaugeAt(B, m, -0.05, 0.016, 0.044, { n: 8 }); for (let k = 0; k < 4; k++) lamp(B, 0.07 - k * 0.026, -0.056, 0, [C.green, C.amber, C.amber, C.red][k], k ? 0.12 : 0.6); toggle(B, -0.05, -0.054, 0); toggle(B, -0.08, -0.054, 0); });
  if (!DIALS[key]) { dial(key, 0, r, 0.055, 0.016, 0.044); dial(key, 1, r, -0.05, 0.016, 0.044); }
  panel(B, [0.345, -0.205 + dy, 0.38], 42 * D, 0.28, 0.19, 0.14, pc, (m) => { gaugeAt(B, m, 0.055, 0.022, 0.026, { n: 4, red: 1 }); gaugeAt(B, m, -0.008, 0.022, 0.026, { n: 4, red: 1 }); for (let k = 0; k < 4; k++) toggle(B, 0.062 - k * 0.038, -0.04, 0); knob(B, -0.065, 0.022, 0, 0.014); });
  if (lav) { // 右はエンジンの隔壁: ふた・ねじ・熱よけ
    bx(B, -0.42, -0.9, 0.0, -0.395, -0.14, 0.8, hex('#7d857c'), PT, 0.01, 0.45); for (let k = 0; k < 5; k++) bx(B, -0.397, -0.5 + k * 0.05, 0.12, -0.388, -0.475 + k * 0.05, 0.5, C.dark, M, 0.003, 0.5);
  } else { // 右は助手の席: 席・足もと・助手の前の窓のふた（閉じている）
    seat(B, -1.08, -1.25, 0.02, C.cloth); bx(B, -1.34, -0.17, 0.4, -0.84, 0.06, 0.44, hex('#7f8d80'), M, 0.014, 0.55); bolts(B, [[[-1.3, 0.03, 0.4], [0, 0, -1]], [[-0.88, 0.03, 0.4], [0, 0, -1]], [[-1.3, -0.14, 0.4], [0, 0, -1]], [[-0.88, -0.14, 0.4], [0, 0, -1]]], 0.011); bx(B, -0.66, -0.9, 0.15, -0.5, -0.42, 0.7, hex('#6b776c'), PT, 0.02, 0.4);
  }
  for (const s of [1, -1]) { const x = s > 0 ? (lav ? 0.47 : 0.54) : (lav ? -0.41 : -1.49); cable(B, [[x, 0.07, -0.5], [x - s * 0.005, 0.06, 0.1], [x - s * 0.05, -0.02, 0.36], [x - s * 0.1, -0.12, 0.42]], 0.009); }
  bx(B, 0.3, -0.72, -0.1, lav ? 0.47 : 0.54, -0.46, 0.22, C.od, M, 0.014, 0.4);
}
export const COCKPIT = { m1: inM1, t90: inT90, lav25: (B, F, W, d, k) => inAPC(B, F, W, d, k, 'lav25'), btr82: (B, F, W, d, k) => inAPC(B, F, W, d, k, 'btr82') };
// 窓の穴（出口のガラスの所。深さを消すのに使う）
export function holes(B, W, d) { for (const w of W) { const a = w.az * D, hw = Math.tan(w.w * 0.5 * D) * d, hh = Math.tan(w.h * 0.5 * D) * d; withXf(B, at([0, 0, 0], a), () => face(B, [-hw, -hh, d], [hw, -hh, d], [hw, hh, d], [-hw, hh, d], [0, 0, -1], UV1, P, C.face)); } }

// 横の棒のハンドル（M1。真ん中が原点・回る軸は y）: 左右の握り・真ん中の箱（変速のつまみ・灯り）
export function tbarMesh(B, K) {
  const g = K.grip;
  B.sweep([[g * 0.42, -0.006, 0.02], [0, -0.01, 0.03], [-g * 0.42, -0.006, 0.02]], 0.017, 8, M, C.dark);
  for (const s of [1, -1]) { B.tube([s * (g - 0.062), 0, 0], [s * g * 0.42, -0.006, 0.02], 0.015, 0.016, 8, M, C.dark); B.tube([s * (g - 0.062), 0, 0], [s * (g + 0.06), 0, 0], K.tube, K.tube, 12, RB, C.rubber, { caps: true }); for (let k = 0; k < 7; k++) { const x = s * (g - 0.05 + k * 0.0165); B.tube([x - 0.002, 0, 0], [x + 0.002, 0, 0], K.tube + 0.0016, K.tube + 0.0016, 12, RB, C.dark); } }
  withXf(B, at([0, 0.012, 0.022], 0, 0.62), () => { bx(B, -0.07, -0.03, -0.012, 0.07, 0.034, 0.045, C.dark, P, 0.01, 0.9); B.emit = 0.5; for (let k = 0; k < 5; k++) B.box(-0.05 + k * 0.023, 0.014, -0.014, -0.038 + k * 0.023, 0.021, -0.011, P, k === 1 ? hex('#9be58f') : hex('#5f6560')); B.emit = 0; knob(B, 0, -0.008, -0.012, 0.016); });
}
const QPOD = [0, -0.045, 0.012]; // バギーの計器の場所（棒の真ん中から）
// バギーの横の棒（自分が乗っている時。真ん中が原点・回る軸は y）: 立ち上がりの柱・パッド・小さい計器・左右のてこと鏡のない軍用の形
export function quadBarMesh(B, K) {
  const g = K.grip, S = (s) => [[s * (g + 0.06), 0, -0.02], [s * (g - 0.07), 0, -0.004], [s * 0.15, -0.03, 0.03], [s * 0.075, -0.075, 0.035], [0, -0.078, 0.035]];
  for (const s of [1, -1]) {
    B.sweep(S(s), 0.0125, 8, M, C.dark);
    B.tube([s * (g - 0.066), 0, -0.004], [s * (g + 0.066), 0, -0.02], K.tube, K.tube, 12, RB, C.rubber, { caps: true });
    B.tube([s * (g + 0.066), 0, -0.02], [s * (g + 0.074), 0, -0.021], K.tube + 0.004, K.tube + 0.004, 12, RB, C.dark, { caps: true });
    bx(B, s * (g - 0.1), -0.02, -0.026, s * (g - 0.068), 0.022, 0.024, C.dark, P, 0.008, 1); // スイッチの箱
    B.sweep([[s * (g - 0.085), 0.0, 0.02], [s * (g - 0.06), 0.004, 0.056], [s * (g + 0.06), -0.004, 0.05]], [0.008, 0.007, 0.0085], 7, M, C.worn, { caps: true }); // てこ
    cable(B, [[s * (g - 0.08), 0.012, 0.03], [s * 0.15, 0.03, 0.1], [s * 0.06, -0.05, 0.11], [s * 0.03, -0.2, 0.07]], 0.0055);
  }
  for (const s of [1, -1]) B.tube([s * 0.045, -0.085, 0.036], [s * 0.035, -0.2, 0.02], 0.014, 0.016, 8, M, C.metal);
  bx(B, -0.05, -0.1, 0.012, 0.05, -0.062, 0.06, C.metal, M, 0.008, 1); // 留め具
  withXf(B, at(QPOD, 0, 0.72), () => { bx(B, -0.06, -0.05, 0.002, 0.06, 0.05, 0.05, C.dark, P, 0.016, 1); });
  withXf(B, at(QPOD, 0, 0.72), () => gauge(B, 0.042, { n: 10 }));
}
DIALS.quad = [{ k: 0, m: at(QPOD, 0, 0.72), r: 0.042, turn: true }];
// てこ（T-90。握りの真ん中が原点・+y が上。支点は 62cm 下）
export function leverMesh(B, K) {
  B.tube([0, -0.62, 0], [0, -0.06, 0], 0.014, 0.012, 8, M, C.worn);
  B.tube([0, -0.062, 0], [0, 0.066, 0], K.tube, K.tube, 12, RB, C.rubber, { caps: true }); for (let k = 0; k < 7; k++) { const y = -0.052 + k * 0.0172; B.tube([0, y - 0.002, 0], [0, y + 0.002, 0], K.tube + 0.0016, K.tube + 0.0016, 12, RB, C.dark); }
  B.tube([0, 0.064, 0], [0, 0.075, 0], 0.012, 0.01, 8, P, C.red, { caps: true });
}
export { MeshBuilder, winOf };
