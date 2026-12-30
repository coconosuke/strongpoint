// 大規模戦の拠点の旗: 竿と、持ち主の色の布。地面に範囲の輪
// 色は見る人から見て 味方 青・敵 赤・中立 白
import { MeshBuilder, hex } from './build.js';
import { LAYER } from './textures.js';
import { makeWorldMesh, drawMesh, delMesh } from './renderer.js';
import { TC } from '../ui/teamcol.js';
import { pavingNear, pavingCount } from '../war/render.js';
import { heightAt, cellOfXZ, groundAt, rampH } from '../war/world.js';

const POLE_H = 9;
// 旗の布の色は味方・敵の色の設定（teamcol.js）から（画面の色 → 布の色: だいたい 2.2 乗）。12-10: 既定は水色と橙
const fcol = (h) => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2) * 0.95);
export const FLAG_COL = { [-1]: [0.85, 0.85, 0.82], 0: fcol(TC.ally), 1: fcol(TC.enemy) };
function syncFlagCols() { FLAG_COL[0] = fcol(TC.ally); FLAG_COL[1] = fcol(TC.enemy); }
const rel = (o, my) => o < 0 ? -1 : o === my ? 0 : 1;

export class WarFlags {
  constructor(r) {
    this.r = r; this.gl = r.gl;
    const P = new MeshBuilder();
    P.cyl(0, 0, -0.2, POLE_H, 0.07, 0.05, 8, LAYER.metal, hex('#b9bcbf'), { capT: true });
    P.cyl(0, 0, POLE_H, POLE_H + 0.18, 0.12, 0.0, 8, LAYER.metal, hex('#d0d2d4'), { capT: false });
    // 根もとのコンクリートの台
    P.box(-0.45, -0.3, -0.45, 0.45, 0.18, 0.45, LAYER.concrete, hex('#8f8d88'));
    this.pole = makeWorldMesh(this.gl, P);
    // 布（白。色はシェーダーの uTint）: 少し波打つ4枚
    const C = new MeshBuilder();
    const w = 2.2, h = 1.35;
    for (let k = 0; k < 4; k++) {
      const x0 = 0.06 + w * k / 4, x1 = 0.06 + w * (k + 1) / 4, z0 = Math.sin(k * 1.3) * 0.12, z1 = Math.sin((k + 1) * 1.3) * 0.12;
      const n = [-(z1 - z0), 0, x1 - x0], l = Math.hypot(n[0], n[2]) || 1;
      C.quad([x0, -h, z0], [x1, -h, z1], [x1, 0, z1], [x0, 0, z0], [n[0] / l, 0, n[2] / l], [0, 0, 1, 0, 1, 1, 0, 1], LAYER.cloth, hex('#e8e8e4'));
      C.quad([x1, -h, z1], [x0, -h, z0], [x0, 0, z0], [x1, 0, z1], [-n[0] / l, 0, -n[2] / l], [0, 0, 1, 0, 1, 1, 0, 1], LAYER.cloth, hex('#e8e8e4'));
    }
    this.cloth = makeWorldMesh(this.gl, C);
    // 地面の輪（半径1の輪。拡大して使う）
    const R = new MeshBuilder();
    const seg = 48;
    for (let k = 0; k < seg; k++) {
      const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, r0 = 0.985, r1 = 1.0;
      R.quad([Math.cos(a0) * r0, 0, Math.sin(a0) * r0], [Math.cos(a0) * r1, 0, Math.sin(a0) * r1], [Math.cos(a1) * r1, 0, Math.sin(a1) * r1], [Math.cos(a1) * r0, 0, Math.sin(a1) * r0], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 1], LAYER.plain, [1, 1, 1]);
    }
    this.ring = makeWorldMesh(this.gl, R);
    // 集合地点の形（この作品の物: 低い箱・取っ手・短いアンテナ・上に小さな灯り）
    const Q = new MeshBuilder();
    Q.box(-0.3, 0, -0.2, 0.3, 0.42, 0.2, LAYER.metal, hex('#4a5236'));
    Q.box(-0.32, 0.42, -0.22, 0.32, 0.47, 0.22, LAYER.metal, hex('#3b4229'));
    Q.box(-0.12, 0.47, -0.03, 0.12, 0.52, 0.03, LAYER.rubber, hex('#1f2219'));
    Q.box(0.2, 0.1, -0.205, 0.27, 0.32, -0.2, LAYER.metal, hex('#2a2e22'));
    Q.cyl(0.22, 0.12, 0.47, 1.15, 0.012, 0.008, 6, LAYER.metal, hex('#1c1d1a'), { capT: true });
    this.rallyBody = makeWorldMesh(this.gl, Q);
    const Lm = new MeshBuilder();
    Lm.box(-0.05, 0.47, 0.06, 0.05, 0.55, 0.14, LAYER.metal, hex('#ffffff'));
    this.rallyLamp = makeWorldMesh(this.gl, Lm);
    // 落ちた弾倉（大規模戦）: 小銃の弾倉の大きさ（長さ 18cm・幅 6.5cm・厚み 3cm）を横に寝かせる。底の板と、口に見える弾（真鍮）。
    // 空の弾倉は弾なし（mag0）
    const mkMag = (full) => {
      const Mg = new MeshBuilder();
      Mg.box(-0.033, 0, -0.09, 0.033, 0.03, 0.07, LAYER.metal, hex('#3a3b35'));
      Mg.box(-0.031, 0.002, 0.07, 0.031, 0.028, 0.088, LAYER.metal, hex('#4a4b44')); // 曲がった先
      Mg.box(-0.036, -0.002, -0.1, 0.036, 0.032, -0.09, LAYER.rubber, hex('#1e1f1c'));  // 底の板
      Mg.box(-0.025, 0.006, 0.088, 0.025, 0.024, 0.094, LAYER.metal, hex(full ? '#c9a14a' : '#2a2b27')); // 口（弾）
      return makeWorldMesh(this.gl, Mg);
    };
    this.magMesh = mkMag(true); this.mag0Mesh = mkMag(false);
    // 弾薬箱（この作品の形: 緑の箱・ふたの帯・取っ手。小さいのは縮める）
    const Ab = new MeshBuilder();
    Ab.box(-0.26, 0, -0.16, 0.26, 0.3, 0.16, LAYER.metal, hex('#4b5a34'));
    Ab.box(-0.27, 0.3, -0.17, 0.27, 0.34, 0.17, LAYER.metal, hex('#3d4a2b'));
    Ab.box(-0.08, 0.34, -0.025, 0.08, 0.37, 0.025, LAYER.rubber, hex('#1e2118'));
    Ab.box(-0.265, 0.12, -0.05, -0.255, 0.2, 0.05, LAYER.metal, hex('#d8c9a0'));
    Ab.box(0.255, 0.12, -0.05, 0.265, 0.2, 0.05, LAYER.metal, hex('#d8c9a0'));
    this.ammoMesh = makeWorldMesh(this.gl, Ab);
    // 置く医療キット（この作品の形: 角の丸い暗い緑の箱、ふたの上と前後に白い板と赤い十字）
    const Kb = new MeshBuilder();
    Kb.box(-0.22, 0, -0.15, 0.22, 0.2, 0.15, LAYER.plain, hex('#4a5038'));
    Kb.box(-0.23, 0.2, -0.16, 0.23, 0.245, 0.16, LAYER.plain, hex('#3d432e'));
    Kb.box(-0.06, 0.245, -0.012, 0.06, 0.275, 0.012, LAYER.rubber, hex('#1c1e18'));
    Kb.box(-0.1, 0.245, 0.035, 0.1, 0.2465, 0.145, LAYER.paint, hex('#d9d4c8'));
    Kb.box(-0.0135, 0.2465, 0.045, 0.0135, 0.248, 0.135, LAYER.paint, hex('#a3241c')); Kb.box(-0.045, 0.2465, 0.0765, 0.045, 0.248, 0.1035, LAYER.paint, hex('#a3241c'));
    for (const s of [1, -1]) {
      const z = s * 0.15, a = Math.min(z, z + s * 0.0015), b = Math.max(z, z + s * 0.0015), c = Math.min(z + s * 0.0015, z + s * 0.003), d = Math.max(z + s * 0.0015, z + s * 0.003);
      Kb.box(-0.08, 0.03, a, 0.08, 0.17, b, LAYER.paint, hex('#d9d4c8'));
      Kb.box(-0.016, 0.045, c, 0.016, 0.155, d, LAYER.paint, hex('#a3241c')); Kb.box(-0.055, 0.084, c, 0.055, 0.116, d, LAYER.paint, hex('#a3241c'));
    }
    this.kitMesh = makeWorldMesh(this.gl, Kb);
    // 対人地雷（平たい丸）とクレイモア（前へ反った箱と細い脚）。この作品の形
    const Ap = new MeshBuilder();
    Ap.cyl(0, 0, 0, 0.045, 0.09, 0.08, 10, LAYER.metal, hex('#4a4d38'));
    Ap.cyl(0, 0, 0.045, 0.06, 0.025, 0.025, 8, LAYER.metal, hex('#2c2e26'));
    this.apMesh = makeWorldMesh(this.gl, Ap);
    const Cl = new MeshBuilder();
    Cl.box(-0.11, 0.06, -0.02, 0.11, 0.15, 0.02, LAYER.plain, hex('#55593d'));
    Cl.box(-0.08, 0.15, -0.01, 0.08, 0.16, 0.01, LAYER.plain, hex('#3f4230'));
    for (const x of [-0.08, 0.08]) { Cl.box(x - 0.006, 0, -0.03, x + 0.006, 0.06, -0.018, LAYER.metal, hex('#2a2b26')); Cl.box(x - 0.006, 0, 0.018, x + 0.006, 0.06, 0.03, LAYER.metal, hex('#2a2b26')); }
    this.clayMesh = makeWorldMesh(this.gl, Cl);
    // 対戦車地雷（直径 0.32m・高さ 0.1m の丸い鋼の缶。上に圧力の板と持ち手。この作品の形）
    const At = new MeshBuilder();
    At.cyl(0, 0, 0, 0.075, 0.16, 0.155, 14, LAYER.metal, hex('#525a3e'));
    At.cyl(0, 0, 0.075, 0.1, 0.075, 0.07, 12, LAYER.metal, hex('#3e4430'));
    At.box(-0.012, 0.075, 0.12, 0.012, 0.09, 0.17, LAYER.metal, hex('#2c2e26'));
    this.atMesh = makeWorldMesh(this.gl, At);
    this.M = new Float32Array(16);
    this.flags = [];
    this.wind = 0;
    this._off = [r.hook('opaque', (rr, f) => this.draw(f))];
  }
  dispose() {
    for (const f of this._off) f(); this._off = [];
    const gl = this.gl;
    for (const k of ['pole', 'cloth', 'ring', 'rallyBody', 'rallyLamp', 'magMesh', 'mag0Mesh', 'ammoMesh', 'kitMesh', 'apMesh', 'clayMesh', 'atMesh']) { try { delMesh(gl, this[k]); } catch (e) { /* 消えている */ } this[k] = null; }
  }
  set(flags, ww, myTeam = 0) { this.flags = flags; this.ww = ww; this.my = myTeam; }
  draw(f) {
    this._drawRallies(f);
    if (!this.flags.length) return;
    syncFlagCols();
    const r = this.r, gl = this.gl, P = r.P.world, M = this.M;
    r._bindLight(P, f);
    gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
    if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, 1);
    this.wind += f.dt || 0.016;
    for (const fl of this.flags) {
      const y = fl.y;
      if (Math.hypot(fl.x - r.camPos[0], fl.z - r.camPos[2]) > (r.viewDist || 900)) continue;
      M.fill(0); M[0] = M[5] = M[10] = M[15] = 1; M[12] = fl.x; M[13] = y; M[14] = fl.z;
      gl.uniformMatrix4fv(P.u.uModel, false, M);
      gl.uniform3f(P.u.uTint, 1, 1, 1);
      drawMesh(gl, this.pole);
      // 布: 高さは進み具合（持ち主の側に寄るほど上）。色は持ち主、中立なら進んでいる側の色を薄く
      // 見る人のチームから見た向き（味方の側へ進む = +）
      const pr = (fl.prog || 0) * (this.my === 1 ? -1 : 1), own = rel(fl.owner, this.my);
      const k = own >= 0 ? Math.abs(pr) : Math.abs(pr);
      const col = own >= 0 ? FLAG_COL[own] : pr > 0.02 ? mix(FLAG_COL[-1], FLAG_COL[0], 0.5) : pr < -0.02 ? mix(FLAG_COL[-1], FLAG_COL[1], 0.5) : FLAG_COL[-1];
      const yy = y + 1.6 + (POLE_H - 1.7) * (own >= 0 ? k : Math.max(0.15, k));
      const sw = Math.sin(this.wind * 1.7 + fl.x) * 0.35;
      const c = Math.cos(sw), s = Math.sin(sw);
      M[0] = c; M[2] = -s; M[8] = s; M[10] = c; M[12] = fl.x; M[13] = yy; M[14] = fl.z;
      gl.uniformMatrix4fv(P.u.uModel, false, M);
      gl.uniform3f(P.u.uTint, col[0], col[1], col[2]);
      gl.disable(gl.CULL_FACE);
      drawMesh(gl, this.cloth);
      gl.enable(gl.CULL_FACE);
      // 地面の輪（地形に沿わないので少し浮かせる）
      M.fill(0); M[0] = fl.r; M[5] = 1; M[10] = fl.r; M[15] = 1; M[12] = fl.x; M[13] = y + 0.25; M[14] = fl.z;
      gl.uniformMatrix4fv(P.u.uModel, false, M);
      const rc = own >= 0 ? FLAG_COL[own] : FLAG_COL[-1];
      gl.uniform3f(P.u.uTint, rc[0] * 0.8, rc[1] * 0.8, rc[2] * 0.8);
      drawMesh(gl, this.ring);
    }
    M.fill(0); M[0] = M[5] = M[10] = M[15] = 1;
    gl.uniformMatrix4fv(P.u.uModel, false, M);
    gl.uniform3f(P.u.uTint, 1, 1, 1);
    if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, -1);
  }
}
// 集合地点: 味方の物は緑の灯り（点滅）、敵の物は赤
WarFlags.prototype._drawRallies = function (f) {
  const D = this.S && this.S.mdrops;
  if (D && D.length) this._drawMags(f, D);
  const A = this.S && this.S.ammo;
  if (A && A.length) this._drawMags(f, A, true);
  const Mi = this.S && this.S.mines;
  if (Mi && Mi.length) this._drawMines(f, Mi);
  const L = this.S && this.S.rallies;
  if (!L || !L.length) return;
  const r = this.r, gl = this.gl, P = r.P.world, M = this.M;
  r._bindLight(P, f);
  gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
  if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, 1);
  const blink = (performance.now() % 1200) < 600;
  for (const q of L) {
    if (q.hp <= 0 || Math.hypot(q.x - r.camPos[0], q.z - r.camPos[2]) > 250) continue;
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw);
    M.fill(0); M[0] = c; M[2] = -s; M[5] = 1; M[8] = s; M[10] = c; M[15] = 1; M[12] = q.x; M[13] = q.y; M[14] = q.z;
    gl.uniformMatrix4fv(P.u.uModel, false, M);
    gl.uniform3f(P.u.uTint, 1, 1, 1);
    drawMesh(gl, this.rallyBody);
    const mine = q.team === this.my, k = blink ? 1.6 : 0.5;
    gl.uniform3f(P.u.uTint, mine ? 0.35 * k : 1.0 * k, mine ? 1.0 * k : 0.25 * k, mine ? 0.4 * k : 0.2 * k);
    drawMesh(gl, this.rallyLamp);
  }
  M.fill(0); M[0] = M[5] = M[10] = M[15] = 1;
  gl.uniformMatrix4fv(P.u.uModel, false, M);
  gl.uniform3f(P.u.uTint, 1, 1, 1);
  if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, -1);
};
// 坂に置いた箱・地雷は、地面の傾きに沿わせる（真ん中の高さは地面と同じ。平らなままだと、山側の半分が土の中に見える）。床・階段・車の上では平ら。k: 大きさ
function lean(M, W, q, k) {
  if (!W || !(Math.abs(heightAt(W, q.x, q.z) - q.y) < 0.03)) return;
  const gx = (heightAt(W, q.x + 0.25, q.z) - heightAt(W, q.x - 0.25, q.z)) * 2, gz = (heightAt(W, q.x, q.z + 0.25) - heightAt(W, q.x, q.z - 0.25)) * 2;
  const l = 1 / Math.hypot(gx, 1, gz), ux = -gx * l, uy = l, uz = -gz * l, fx = Math.sin(q.yaw), fz = Math.cos(q.yaw), up = gx * fx + gz * fz, m = 1 / Math.hypot(1, up), zx = fx * m, zy = up * m, zz = fz * m;
  M[0] = (uy * zz - uz * zy) * k; M[1] = (uz * zx - ux * zz) * k; M[2] = (ux * zy - uy * zx) * k; M[4] = ux * k; M[5] = uy * k; M[6] = uz * k; M[8] = zx * k; M[9] = zy * k; M[10] = zz * k;
}
// 地形の三角形をまたぐ場合も底板の四隅が埋まらないようにする。
export function restMag(M, W, q) {
  if (!W) return;
  lean(M, W, q, 1);
  const faces=pavingNear(W,q.x,q.z);
  // 底板の周囲・中央で、路面の継ぎ目と段鼻も拾う。階上の床には吸い付けない。
  for (const u of [-.036,0,.036]) for (const v of [-.1,-.05,0,.05,.094]) {
    const x=q.x+u*M[0]+v*M[8], z=q.z+u*M[2]+v*M[10];
    let h=groundAt(W,x,z,q.y);
    for (const i of W.cellRamp[cellOfXZ(W,x,z)] || []) {
      const r=W.ramps[i];
      if (r.dead || r.smooth || r.kind==='bridge' || r.kind==='roof' ||
          x<r.x0 || x>r.x1 || z<r.z0 || z>r.z1) continue;
      const g=rampH(r,x,z), rise=r.y1-r.y0;
      if (Math.abs(g-q.y)>.32 || rise<=0) continue;
      const step=rise/Math.max(2,Math.round(rise/.25));
      h=Math.max(h,r.y0+Math.min(rise,(1+Math.floor((g-r.y0)/step))*step)+.012);
    }
    for (const a of faces) {
      const dx=x-a[0], dz=z-a[2], bx=a[3]-a[0], bz=a[5]-a[2], cx=a[6]-a[0], cz=a[8]-a[2];
      const det=bx*cz-bz*cx;
      if (Math.abs(det)<1e-8) continue;
      const b=(dx*cz-dz*cx)/det, c=(dz*bx-dx*bz)/det;
      if (b>=-1e-5 && c>=-1e-5 && b+c<=1.00001) h=Math.max(h,a[1]+b*(a[4]-a[1])+c*(a[7]-a[1]));
    }
    M[13]=Math.max(M[13],h-u*M[1]-v*M[9]+.008);
  }
}
const resting=new WeakMap();
WarFlags.prototype._drawMags = function (f, D, box) {
  const r = this.r, gl = this.gl, P = r.P.world, M = this.M;
  r._bindLight(P, f);
  gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
  if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, 1);
  gl.uniform3f(P.u.uTint, 1, 1, 1);
  const S = this.S;
  for (const q of D) {
    if (Math.hypot(q.x - r.camPos[0], q.z - r.camPos[2]) > (box ? 150 : 40)) continue;
    // 落ちる途中（手の高さから。回りながら）
    let y = q.y + 0.005, roll = 0;
    if (!box && q.y0 != null && S) { const t = Math.max(0, (S.t - q.t) * S.dt), h = (q.y0 - q.y) - 4.9 * t * t; if (h > 0) { y += h; roll = (1 - h / (q.y0 - q.y)) * 2.2; } }
    const k = box && !q.big && !q.kit ? 0.72 : 1, c = Math.cos(q.yaw) * k, s = Math.sin(q.yaw) * k;
    M.fill(0); M[0] = c; M[2] = -s; M[5] = k; M[8] = s; M[10] = c; M[15] = 1; M[12] = q.x; M[13] = y; M[14] = q.z;
    if (box && q.onVeh == null) lean(M, this.ww, q, k);
    if (!box && y === q.y + .005) {
      const saved=resting.get(q), count=pavingCount(this.ww);
      if (saved && saved.count===count && saved.y===q.y) M.set(saved.matrix);
      else {
        restMag(M,this.ww,q);
        resting.set(q,{count,y:q.y,matrix:M.slice()});
      }
    }
    if (roll) { const cr = Math.cos(roll), sr = Math.sin(roll); for (let i = 0; i < 3; i++) { const a = M[4 + i], b = M[8 + i]; M[4 + i] = cr * a + sr * b; M[8 + i] = -sr * a + cr * b; } }
    gl.uniformMatrix4fv(P.u.uModel, false, M);
    drawMesh(gl, box ? (q.kit ? this.kitMesh : this.ammoMesh) : q.n > 0 ? this.magMesh : this.mag0Mesh);
  }
  M.fill(0); M[0] = M[5] = M[10] = M[15] = 1;
  gl.uniformMatrix4fv(P.u.uModel, false, M);
  if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, -1);
};
// 対人地雷・クレイモア（向き yaw。近くだけ）
WarFlags.prototype._drawMines = function (f, L) {
  const r = this.r, gl = this.gl, P = r.P.world, M = this.M;
  r._bindLight(P, f);
  gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
  if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, 1);
  gl.uniform3f(P.u.uTint, 1, 1, 1);
  for (const q of L) {
    if (Math.hypot(q.x - r.camPos[0], q.z - r.camPos[2]) > 60) continue;
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw);
    M.fill(0); M[0] = c; M[2] = -s; M[5] = 1; M[8] = s; M[10] = c; M[15] = 1; M[12] = q.x; M[13] = q.y + 0.005; M[14] = q.z;
    if (q.onVeh == null) lean(M, this.ww, q, 1);
    gl.uniformMatrix4fv(P.u.uModel, false, M);
    drawMesh(gl, q.kind === 'clay' ? this.clayMesh : q.kind === 'atmine' ? this.atMesh : this.apMesh);
  }
  M.fill(0); M[0] = M[5] = M[10] = M[15] = 1;
  gl.uniformMatrix4fv(P.u.uModel, false, M);
  if (P.u.uRoomOverride) gl.uniform1f(P.u.uRoomOverride, -1);
};
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
