// 効果: 着弾の粉じん・火花・木くず・ガラス・血、曳光弾、銃口の炎、薬莢、煙とガス、爆発、弾痕と血の跡
import { groundAt } from '../engine/world.js';
import { M } from '../engine/data/materials.js';

const FV = 11; // pos3 col4 uv4
const MAXP = 900, MAXD = 360;
const SH = { soft: 0, square: 1, ring: 2, hole: 3, streak: 4 };

export class FX {
  constructor(r) {
    this.r = r; this.gl = r.gl;
    const gl = this.gl;
    // 粒子
    this.p = []; this.free = [];
    // 弾痕・血の跡（輪のバッファ）
    this.dec = new Float32Array(MAXD * 4 * FV); this.decN = 0; this.decHead = 0; this.decDirty = true;
    this.verts = new Float32Array(MAXP * 4 * FV);
    this.idx = new Uint16Array(Math.max(MAXP, MAXD) * 6);
    for (let q = 0; q < Math.max(MAXP, MAXD); q++) { const b = q * 4, o = q * 6; this.idx[o] = b; this.idx[o + 1] = b + 1; this.idx[o + 2] = b + 2; this.idx[o + 3] = b; this.idx[o + 4] = b + 2; this.idx[o + 5] = b + 3; }
    const mk = (n) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, n * 4 * FV * 4, gl.DYNAMIC_DRAW);
      const st = FV * 4; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, st, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 28);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, vb };
    };
    this.pb = mk(MAXP); this.db = mk(MAXD);
    this.tracers = [];
    this.beams = []; // レーザー（このこまだけ）
    this.flashes = []; // 一瞬の光（銃口・爆発）: 動く光の一覧へ
    this.blood = true;
    this.amount = 1; this.shells = true; // エフェクトの量（設定）・薬莢
    this.seed = 1;
    this._off = [r.hook('transparent', (rr, f) => this.draw(f))];
  }
  dispose() {
    for (const f of this._off || []) f(); this._off = [];
    const gl = this.gl; if (gl) for (const b of [this.pb, this.db]) if (b) { try { gl.deleteVertexArray(b.vao); gl.deleteBuffer(b.vb); } catch (e) { /* なし */ } }
    this.pb = this.db = null; this.clear();
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  rs(a) { return (this.rnd() * 2 - 1) * a; }
  clear() { this.p.length = 0; this.decN = 0; this.decHead = 0; this.decDirty = true; this.tracers.length = 0; this.flashes.length = 0; }

  // 粒子1つ: {x,y,z, vx,vy,vz, life, t, s0, s1, c:[r,g,b,a], add, sh, g(重力), lit, drag, bounce}
  add(o) {
    // 量を減らす設定: 光る物（銃口の炎・火花）以外を間引く
    if (this.amount < 1 && !o.add && this.rnd() > this.amount) return o;
    // t が負: その分だけ遅れて出る（波紋を重ねる）
    if (this.p.length >= MAXP) this.p.shift(); o.t = o.t < 0 ? o.t : 0; this.p.push(o); return o;
  }

  // ---- 発生
  impact(x, y, z, nx, ny, nz, mat) {
    // 水面に当たった弾: しぶきだけ（弾痕は残らない）
    if (mat === M.WATER) { this.splash(x, y, z, 0.75); this.ripple(x, y, z, 0.45, 1); return; }
    const w = this.r.w0;
    const k = mat === M.METAL || mat === M.METALFURN || mat === M.CAR || mat === M.DOORMETAL || mat === M.REINF ? 'metal'
      : mat === M.WOOD || mat === M.DOORWOOD || mat === M.FURN || mat === M.BARRICADE ? 'wood'
        : mat === M.GLASS || mat === M.GLASSBROKEN ? 'glass' : mat === M.FABRIC ? 'fabric' : 'dust';
    const col = k === 'wood' ? [0.42, 0.3, 0.2] : k === 'fabric' ? [0.5, 0.48, 0.46] : mat === M.BRICK ? [0.5, 0.32, 0.25] : [0.62, 0.6, 0.57];
    if (k === 'metal') {
      for (let i = 0; i < 6; i++) this.add({ x, y, z, vx: nx * 2 + this.rs(2.5), vy: ny * 2 + this.rs(2.5) + 1, vz: nz * 2 + this.rs(2.5), life: 0.15 + this.rnd() * 0.2, s0: 0.012, s1: 0.004, c: [4, 2.2, 0.8, 1], add: true, sh: SH.streak, g: 6, stretch: 0.04 });
      this.add({ x: x + nx * 0.02, y: y + ny * 0.02, z: z + nz * 0.02, vx: nx * 0.3, vy: 0.2, vz: nz * 0.3, life: 0.5, s0: 0.05, s1: 0.18, c: [0.5, 0.5, 0.5, 0.35], sh: SH.soft, g: 0, lit: true, drag: 2 });
    } else if (k === 'glass') {
      for (let i = 0; i < 8; i++) this.add({ x, y, z, vx: this.rs(1.5) - nx, vy: this.rnd() * 1.5, vz: this.rs(1.5) - nz, life: 0.8, s0: 0.02, s1: 0.015, c: [0.7, 0.85, 0.9, 0.8], sh: SH.square, g: 9.8, lit: true, bounce: true });
    } else {
      // 粉じんのけむり＋かけら
      const n = Math.round((k === 'wood' ? 5 : 4) * Math.max(1, this.amount));
      for (let i = 0; i < n; i++) this.add({ x, y, z, vx: nx * (1.5 + this.rnd() * 2) + this.rs(1.2), vy: ny * 2 + this.rnd() * 1.6, vz: nz * (1.5 + this.rnd() * 2) + this.rs(1.2), life: 0.5 + this.rnd() * 0.4, s0: 0.012 + this.rnd() * 0.012, s1: 0.01, c: [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8, 1], sh: SH.square, g: 9.8, lit: true, bounce: true });
      for (let i = 0; i < 2; i++) this.add({ x: x + nx * 0.03, y: y + ny * 0.03, z: z + nz * 0.03, vx: nx * (0.4 + this.rnd() * 0.4) + this.rs(0.2), vy: 0.15 + this.rnd() * 0.2, vz: nz * (0.4 + this.rnd() * 0.4) + this.rs(0.2), life: 0.9 + this.rnd() * 0.5, s0: 0.06, s1: 0.32, c: [col[0], col[1], col[2], 0.42], sh: SH.soft, g: -0.05, lit: true, drag: 1.6 });
    }
    // 弾痕
    if (k !== 'glass' && k !== 'fabric') this.decal(x, y, z, nx, ny, nz, 0.022 + this.rnd() * 0.012, k === 'metal' ? [0.18, 0.18, 0.2, 0.95] : [0.1, 0.09, 0.08, 0.95], SH.hole, this.rnd() * 6.28);
  }
  // 乗り物がぶつかった・こすった（12-11 00:15「当たり方（速度や角度）と当たったオブジェクトの材質によって火花や埃、破片等のエフェクトを」）:
  //  k: 面へ向かう速さ（m/s）・s: こする速さ・(nx, nz): 面の外向き・(tx, tz): こする向き。材質ごと:
  //   鉄: 車体の鉄どうしの火花（こする向きへ流れる白橙の筋・跳ねて落ちる）と黒い鉄くず。強いと一瞬橙に照らす
  //   コンクリート・れんが: 火花は少なめ＋灰色の粉じんと欠け（れんがは赤茶）。木・柵・家具: 木っ端と木の粉。土のう・土: 土くれと茶色の土ぼこり
  //   木（幹）: 樹皮の木っ端と葉。ガラス: 破片。どれも強さ（k と s）で数が増える。軽さのため 1 回 40 粒まで
  vehImpact(x, y, z, nx, nz, tx, tz, k, s, mat, kind) {
    const I = Math.max(0, Math.min(1.6, (k - 2) / 9 + s / 22)); if (I <= 0.02) return;
    const metal = mat === M.METAL || mat === M.METALFURN || mat === M.CAR || mat === M.DOORMETAL;
    const hard = mat === M.CONCRETE || mat === M.REINF || mat === M.BRICK;
    const earth = mat === M.EARTH, tree = kind === 'tree';
    const wood = !tree && (mat === M.WOOD || mat === M.FURN || mat === M.FENCE || mat === M.DOORWOOD || mat === M.BARRICADE || mat === M.DRYWALL);
    const glass = mat === M.GLASS || mat === M.GLASSBROKEN;
    const sp = (a) => this.rs(a);
    // 火花（鉄・コンクリート）
    const nS = Math.min(40, Math.round((metal ? 26 : hard ? 12 : 0) * I));
    for (let i = 0; i < nS; i++) {
      const v = s * (0.35 + this.rnd() * 0.5) + 1.5 + this.rnd() * 2.5, up = 0.6 + this.rnd() * 2.8;
      this.add({ x: x + sp(0.15), y: y + sp(0.2), z: z + sp(0.15), vx: tx * v + nx * this.rnd() * 2.2 + sp(1), vy: up, vz: tz * v + nz * this.rnd() * 2.2 + sp(1), life: 0.18 + this.rnd() * 0.45, s0: 0.014, s1: 0.004, c: [11, 5.2, 1.5, 1], add: true, sh: SH.streak, g: 9.8, stretch: 0.05 + this.rnd() * 0.05, bounce: true });
    }
    if (metal && I > 0.5) this.flashes.push({ x: x + nx * 0.3, y: y + 0.2, z: z + nz * 0.3, r: 4 + 4 * I, col: [2.6 * I, 1.2 * I, 0.35 * I], t: 0.05 });
    // かけら・粉じんの色
    const col = metal ? [0.16, 0.16, 0.17] : mat === M.BRICK ? [0.5, 0.3, 0.23] : hard ? [0.6, 0.59, 0.56] : earth ? [0.42, 0.34, 0.24] : tree ? [0.3, 0.22, 0.15] : wood ? [0.55, 0.42, 0.28] : glass ? [0.72, 0.85, 0.9] : [0.55, 0.53, 0.5];
    const nD = Math.min(30, Math.round((metal ? 6 : hard ? 12 : earth ? 18 : wood || tree ? 16 : glass ? 18 : 8) * I));
    for (let i = 0; i < nD; i++) {
      const t = this.rnd(), out = 1 + this.rnd() * 2.5 * (0.5 + 0.5 * I);
      this.add({ x: x + sp(0.25), y: y + sp(0.3), z: z + sp(0.25), vx: nx * out + tx * s * 0.25 * this.rnd() + sp(1.2), vy: 0.5 + this.rnd() * 2.6 * I, vz: nz * out + tz * s * 0.25 * this.rnd() + sp(1.2), life: 0.9 + this.rnd() * 0.8, s0: (wood || tree ? 0.03 : earth ? 0.04 : 0.02) + t * 0.035, s1: 0.025, c: [col[0] * (0.85 + t * 0.3), col[1] * (0.85 + t * 0.3), col[2] * (0.85 + t * 0.3), glass ? 0.8 : 1], sh: SH.square, g: 9.8, lit: true, bounce: true });
    }
    // 葉（木の幹に当たった）
    if (tree) for (let i = 0; i < Math.min(18, Math.round(14 * I)); i++) this.add({ x: x + sp(1.2), y: y + 2.5 + this.rnd() * 3, z: z + sp(1.2), vx: sp(0.8), vy: -0.3 - this.rnd() * 0.4, vz: sp(0.8), life: 2.2 + this.rnd() * 1.5, s0: 0.05, s1: 0.05, c: [0.22, 0.3, 0.12, 1], sh: SH.square, g: 1.2, lit: true, drag: 1.2 });
    // 粉じん・土ぼこり（鉄は薄い煙だけ）
    const nP = Math.min(8, Math.round((metal ? 1 : earth ? 6 : hard ? 5 : wood || tree ? 3 : 2) * I + 0.4));
    const pc = metal ? [0.45, 0.45, 0.46] : [col[0] * 1.15, col[1] * 1.15, col[2] * 1.15];
    for (let i = 0; i < nP; i++) this.add({ x: x + nx * 0.2 + sp(0.4), y: y - 0.2 + this.rnd() * 0.6, z: z + nz * 0.2 + sp(0.4), vx: nx * (0.6 + this.rnd()) + tx * s * 0.08 + sp(0.4), vy: 0.25 + this.rnd() * 0.4, vz: nz * (0.6 + this.rnd()) + tz * s * 0.08 + sp(0.4), life: 1.4 + this.rnd() * 1.2, s0: 0.25, s1: 0.9 + 0.6 * I, c: [pc[0], pc[1], pc[2], metal ? 0.22 : 0.42], sh: SH.soft, g: -0.04, lit: true, drag: 1.4 });
  }
  // 水しぶき（川を歩く足・水面に当たった弾）: k 0.3〜1（強さ）。白っぽい滴が上へ跳ねて落ち、水面に薄い霧
  // 水面の波紋（12-11 05:19「人の動き、撃つ、爆発、建築物やアイテムを置くなどで波紋や水しぶきが起きるように」）: 広がりながら薄くなる輪。
  //  強さ k（大きさ・続く時間・濃さ）。n 本を少しずつ遅らせて（輪が重なって広がる）
  ripple(x, y, z, k = 1, n = 2) {
    for (let i = 0; i < n; i++) this.add({ x, y: y + 0.012, z, vx: 0, vy: 0, vz: 0, t: -i * 0.18 * Math.sqrt(k), life: 1.1 + 0.9 * k, s0: 0.06 + 0.05 * k, s1: 0.5 + 1.6 * k, c: [0.86, 0.9, 0.88, Math.min(0.5, 0.22 + 0.12 * k)], sh: SH.ring, flat: true, g: 0, lit: true });
  }
  // 水の中の爆発・大きな物が落ちた: 白い水柱と、まわりへ散るしぶき・霧・大きな波紋
  waterBlast(x, y, z, k = 1) {
    for (let i = 0; i < 14 * k; i++) this.add({ x: x + this.rs(0.4 * k), y, z: z + this.rs(0.4 * k), vx: this.rs(1.6 * k), vy: (4 + this.rnd() * 7) * Math.sqrt(k), vz: this.rs(1.6 * k), life: 0.9 + this.rnd() * 0.7, s0: 0.25 * k, s1: (0.9 + this.rnd()) * k, c: [0.86, 0.9, 0.9, 0.55], sh: SH.soft, g: 9.8, lit: true, drag: 0.6 });
    for (let i = 0; i < 24 * k; i++) this.add({ x, y, z, vx: this.rs(7 * k), vy: 2 + this.rnd() * 5 * k, vz: this.rs(7 * k), life: 0.7 + this.rnd() * 0.6, s0: 0.03, s1: 0.07, c: [0.82, 0.86, 0.86, 0.75], sh: SH.soft, g: 9.8, lit: true });
    this.add({ x, y: y + 0.6 * k, z, vx: 0, vy: 0.4, vz: 0, life: 2.2, s0: 1.2 * k, s1: 4 * k, c: [0.8, 0.84, 0.86, 0.28], sh: SH.soft, g: 0, lit: true, drag: 1 });
    this.ripple(x, y, z, 2.2 * k, 3);
  }
  splash(x, y, z, k = 1) {
    const n = Math.round(3 + 7 * k);
    for (let i = 0; i < n; i++) this.add({ x: x + this.rs(0.08 * k), y, z: z + this.rs(0.08 * k), vx: this.rs(1.1 * k), vy: (1.2 + this.rnd() * 2.2) * k, vz: this.rs(1.1 * k), life: 0.35 + this.rnd() * 0.3, s0: 0.014 + 0.01 * k, s1: 0.008, c: [0.72, 0.78, 0.76, 0.85], sh: SH.soft, g: 9.8, lit: true });
    this.add({ x, y: y + 0.03, z, vx: 0, vy: 0.15, vz: 0, life: 0.5 + 0.3 * k, s0: 0.06 * k, s1: 0.3 * k + 0.1, c: [0.78, 0.82, 0.8, 0.32], sh: SH.soft, g: 0, lit: true, drag: 2 });
  }
  bloodHit(x, y, z, dx, dy, dz, n = 1) {
    if (!this.blood) return;
    const m = Math.min(4, n);
    for (let i = 0; i < 4 + m * 2; i++) this.add({ x, y, z, vx: dx * (1 + this.rnd() * 2) + this.rs(0.8), vy: dy + this.rnd() * 1.2, vz: dz * (1 + this.rnd() * 2) + this.rs(0.8), life: 0.4 + this.rnd() * 0.3, s0: 0.02 + this.rnd() * 0.02, s1: 0.012, c: [0.35, 0.02, 0.02, 1], sh: SH.soft, g: 9.8, lit: true });
    this.add({ x, y, z, vx: dx * 0.6, vy: 0.1, vz: dz * 0.6, life: 0.35, s0: 0.08, s1: 0.25, c: [0.4, 0.03, 0.03, 0.45], sh: SH.soft, g: 0, lit: true, drag: 3 });
  }
  // 血の跡（後ろの壁や床）
  bloodSplat(x, y, z, nx, ny, nz, size) { if (this.blood) this.decal(x, y, z, nx, ny, nz, size, [0.22, 0.01, 0.01, 0.9], SH.soft, this.rnd() * 6.28); }
  muzzle(x, y, z, dx, dy, dz, scale = 1, supp = false) {
    if (supp) { this.add({ x: x + dx * 0.02, y: y + dy * 0.02, z: z + dz * 0.02, vx: dx * 0.4, vy: 0.1, vz: dz * 0.4, life: 0.25, s0: 0.03, s1: 0.1, c: [0.6, 0.6, 0.6, 0.25], sh: SH.soft, g: 0, lit: true, drag: 3 }); return; }
    this.add({ x: x + dx * 0.04, y: y + dy * 0.04, z: z + dz * 0.04, vx: 0, vy: 0, vz: 0, life: 0.045, s0: 0.09 * scale, s1: 0.12 * scale, c: [8, 5, 2, 1], add: true, sh: SH.soft });
    this.add({ x: x + dx * 0.1, y: y + dy * 0.1, z: z + dz * 0.1, vx: 0, vy: 0, vz: 0, life: 0.035, s0: 0.05 * scale, s1: 0.06 * scale, c: [10, 7, 3, 1], add: true, sh: SH.streak, dir: [dx, dy, dz], stretch: 0.16 * scale });
    this.add({ x: x + dx * 0.05, y: y + dy * 0.05, z: z + dz * 0.05, vx: dx * 0.6, vy: 0.15, vz: dz * 0.6, life: 0.5, s0: 0.04, s1: 0.2, c: [0.55, 0.55, 0.55, 0.28], sh: SH.soft, g: -0.1, lit: true, drag: 2.5 });
    this.flashes.push({ x: x + dx * 0.2, y: y + dy * 0.2, z: z + dz * 0.2, r: 5.5, col: [6.0, 3.6, 1.6], t: 0.05 });
  }
  // 修理の火（作業6.9）: 青白くまたたく点。直している所が遠くの敵からも見えるように、遠いほど大きく描く（200m 先で 5〜6 画素）
  weld(x, y, z, d) {
    const s = Math.max(0.07, d * 0.005) * (0.8 + this.rnd() * 0.5);
    this.add({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.13, s0: s, s1: s * 0.6, c: [5, 6.5, 9, 1], add: true, sh: SH.soft });
    if (d < 60) this.flashes.push({ x, y, z, r: 5, col: [1.6, 2.2, 3.2], t: 0.06 });
  }
  shell(x, y, z, vx, vy, vz, big) {
    if (!this.shells) return;
    this.add({ x, y, z, vx, vy, vz, life: 1.6, s0: big ? 0.016 : 0.011, s1: big ? 0.016 : 0.011, c: [0.75, 0.55, 0.22, 1], sh: SH.square, g: 9.8, lit: true, bounce: true, shell: true });
  }
  // レーザー: 細い光の線と、当たった所の点（毎こま入れ直す）
  beam(x0, y0, z0, x1, y1, z1, col, dot) { this.beams.push({ x0, y0, z0, x1, y1, z1, col, dot }); }
  tracer(x0, y0, z0, x1, y1, z1, col) { this.tracers.push({ x0, y0, z0, x1, y1, z1, col: col || [9, 5, 2], t: 0 }); }
  smoke(x, y, z, r, col = [0.75, 0.75, 0.75], a = 0.4, life = 3) {
    this.add({ x: x + this.rs(r * 0.4), y: y + this.rs(r * 0.2), z: z + this.rs(r * 0.4), vx: this.rs(0.15), vy: 0.08 + this.rnd() * 0.1, vz: this.rs(0.15), life: life * (0.7 + this.rnd() * 0.6), s0: r * 0.5, s1: r * 1.1, c: [col[0], col[1], col[2], a], sh: SH.soft, g: 0, lit: true, drag: 0.6 });
  }
  // 発煙弾の煙の粒（大きく濃い）。カメラが粒の中に入ったら描かない（画面いっぱいの粒を何枚も重ねると重い。中は画面の後処理で灰色にする）
  smokeWall(x, y, z, r, col, a, life) {
    this.add({ x: x + this.rs(r * 0.3), y: y + this.rs(r * 0.15), z: z + this.rs(r * 0.3), vx: this.rs(0.08), vy: 0.03 + this.rnd() * 0.05, vz: this.rs(0.08), life: life * (0.75 + this.rnd() * 0.5), s0: r * 0.7, s1: r * 1.05, c: [col[0], col[1], col[2], a], sh: SH.soft, g: 0, lit: true, drag: 0.8, cull: true });
  }
  // 目印の色煙（発煙筒。補給の降下地点）: 根もとは濃く細く、昇りながら風下へ流れて広がる（1 回に 1 粒。呼ぶ側が間をあけて続ける）
  signal(x, y, z, col = [0.34, 0.62, 0.32]) {
    this.add({ x: x + this.rs(0.08), y: y + 0.15, z: z + this.rs(0.08), vx: 0.35 + this.rs(0.15), vy: 1.1 + this.rnd() * 0.7, vz: 0.15 + this.rs(0.15), life: 6 + this.rnd() * 3, s0: 0.25, s1: 2.8 + this.rnd(), c: [col[0], col[1], col[2], 0.55], sh: SH.soft, g: -0.05, lit: true, drag: 0.35 });
  }
  // 燃える火（壊れた車など）: 上へ昇る明るい粒
  // 燃えている火（残骸・燃える車など。毎こま呼ばれる）は、まわりを照らす揺らぐ光にもなる（12-10 22:14「その他光源と光の発光と仕方」）。
  //  近い火（3m 以内）はひとつの光にまとめる（動く光の数を食わない）。橙の色・強さは 0.06 秒ごとにちらつく
  flame(x, y, z, r) {
    let lit = null; for (const f of this.flashes) if (f.fire && Math.abs(f.x - x) < 3 && Math.abs(f.z - z) < 3 && Math.abs(f.y - y) < 3) { lit = f; break; }
    if (!lit) { const k = 0.75 + 0.5 * this.rnd(); this.flashes.push({ x, y: y + 0.8, z, r: 7 + r * 5, col: [3.4 * k, 1.55 * k, 0.45 * k], t: 0.06, fire: true }); }
    else { lit.t = Math.max(lit.t, 0.04); if (this.rnd() < 0.2) { const k = 0.75 + 0.5 * this.rnd(); lit.col[0] = 3.4 * k; lit.col[1] = 1.55 * k; lit.col[2] = 0.45 * k; } }
    this.add({ x: x + this.rs(r * 0.5), y, z: z + this.rs(r * 0.5), vx: this.rs(0.25), vy: 1.1 + this.rnd() * 0.9, vz: this.rs(0.25), life: 0.4 + this.rnd() * 0.35, s0: r * 0.55, s1: r * 0.12, c: [9, 3.4, 0.8, 1], add: true, sh: SH.soft }); }
  explosion(x, y, z, r, kind) {
    const big = kind === 'c2' || kind === 'frame' || kind === 'frag' || kind === 'rpg' || kind === 'c4' || kind === 'bomb' || kind === 'crash' || kind === 'atmine';
    this.add({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.12, s0: r * 0.35, s1: r * 0.6, c: [20, 14, 8, 1], add: true, sh: SH.soft });
    if (big) for (let i = 0; i < 8; i++) this.add({ x, y, z, vx: this.rs(3), vy: this.rnd() * 3, vz: this.rs(3), life: 0.35, s0: 0.3, s1: 0.6, c: [6, 2.5, 0.8, 0.8], add: true, sh: SH.soft, drag: 4 });
    for (let i = 0; i < (big ? 12 : 5); i++) this.add({ x, y, z, vx: this.rs(4), vy: this.rnd() * 4, vz: this.rs(4), life: 0.8, s0: 0.03, s1: 0.02, c: [0.25, 0.22, 0.2, 1], sh: SH.square, g: 9.8, lit: true, bounce: true });
    for (let i = 0; i < (big ? 10 : 6); i++) this.smoke(x, y + 0.3, z, big ? 1.4 : 0.8, big ? [0.35, 0.33, 0.32] : [0.85, 0.85, 0.85], big ? 0.55 : 0.45, big ? 4 : 2.5);
    this.flashes.push({ x, y: y + 0.3, z, r: big ? 12 : 9, col: kind === 'flash' ? [60, 60, 60] : [40, 22, 8], t: kind === 'flash' ? 0.09 : 0.14 });
    if (big) this.decal(x, Math.floor((y + 0.2) / 3) * 3 + 0.01, z, 0, 1, 0, r * 0.25, [0.05, 0.05, 0.05, 0.85], SH.soft, this.rnd() * 6);
    // 戦車の榴弾（12-04 16:08「爆破、爆風をより作り込んで」）: 一瞬の大きな火の玉・地面を這って広がる土ぼこりの輪（衝撃波）・
    //  高く飛ぶ土の塊と石・黒い煙の柱（ゆっくり昇って長く残る）・大きな焦げ跡
    if (kind === 'he105' || kind === 'he125') {
      const R = kind === 'he125' ? 1.1 : 1;
      this.add({ x, y: y + 0.5, z, vx: 0, vy: 0, vz: 0, life: 0.18, s0: 2.4 * R, s1: 4.6 * R, c: [16, 7, 1.8, 1], add: true, sh: SH.soft });
      for (let i = 0; i < 6; i++) this.add({ x: x + this.rs(0.8), y: y + 0.6 + this.rnd(), z: z + this.rs(0.8), vx: this.rs(2), vy: 2 + this.rnd() * 3, vz: this.rs(2), life: 0.45, s0: 1.0, s1: 1.8, c: [8, 3, 0.7, 0.9], add: true, sh: SH.soft, drag: 3 });
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, v = 7 + this.rnd() * 3; this.add({ x, y: y + 0.25, z, vx: Math.cos(a) * v, vy: 0.3 + this.rnd() * 0.4, vz: Math.sin(a) * v, life: 1.4 + this.rnd() * 0.6, s0: 0.6, s1: 2.6, c: [0.5, 0.45, 0.38, 0.5], sh: SH.soft, lit: true, drag: 2.2 }); }
      for (let i = 0; i < 26; i++) this.add({ x, y: y + 0.2, z, vx: this.rs(7), vy: 4 + this.rnd() * 9, vz: this.rs(7), life: 1.6 + this.rnd() * 0.8, s0: 0.06 + this.rnd() * 0.08, s1: 0.05, c: [0.22, 0.19, 0.15, 1], sh: SH.square, g: 9.8, lit: true, bounce: true });
      // 土の噴き上げ（地面に落ちた砲弾は土を円すい形に高く吹き上げ、10m ほど上がって崩れ落ちる）
      for (let i = 0; i < 12; i++) { const a = this.rnd() * Math.PI * 2, s = 0.6 + this.rnd() * 1.6; this.add({ x: x + Math.cos(a) * 0.4, y: y + 0.4, z: z + Math.sin(a) * 0.4, vx: Math.cos(a) * s, vy: 10 + this.rnd() * 7, vz: Math.sin(a) * s, life: 2.2 + this.rnd() * 0.6, s0: 0.9 * R, s1: 2.2 * R, c: [0.3, 0.25, 0.19, 0.85], sh: SH.soft, lit: true, g: 7, drag: 0.6 }); }
      for (let i = 0; i < 14; i++) this.smoke(x + this.rs(1.6), y + 0.5 + this.rnd() * 3.5, z + this.rs(1.6), 2.2 + this.rnd() * 1.2, [0.2, 0.19, 0.18], 0.62, 7 + this.rnd() * 4);
      for (let i = 0; i < 6; i++) this.smoke(x + this.rs(1), y + 3 + this.rnd() * 3, z + this.rs(1), 2.6, [0.28, 0.26, 0.24], 0.45, 10 + this.rnd() * 4);
      this.flashes.push({ x, y: y + 0.6, z, r: 24 * R, col: [46, 24, 8], t: 0.2 });
      this.decal(x, Math.floor((y + 0.2) / 3) * 3 + 0.012, z, 0, 1, 0, 1.9 * R, [0.04, 0.035, 0.03, 0.9], SH.soft, this.rnd() * 6);
    }
    // 250kg 爆弾（12-10 20:30「爆撃のエフェクト、表現もリアルな描写で細部まで細かく描いて。ただ描写がチープにならない範囲で軽さも維持」）:
    //  一瞬の白い閃光 → 地面に押しつぶされた火の玉（横に広く、すぐ黒くなる）→ 地面を這って 30m 広がる土ぼこりの輪（衝撃波。空気の
    //  ゆがみの代わりに薄い白い輪が一瞬走る）→ 土と石を円すい形に 30m 吹き上げ、崩れ落ちる → 黒茶の煙の柱（ゆっくり昇り 25 秒残る）・
    //  大きな焦げ跡。粒は全部で 150 ほど（重ならない大きな粒で量を見せる）
    if (kind === 'bomb') {
      this.flashes.push({ x, y: y + 2, z, r: 60, col: [70, 46, 20], t: 0.28 });
      this.add({ x, y: y + 1, z, vx: 0, vy: 0, vz: 0, life: 0.08, s0: 6, s1: 9, c: [40, 34, 26, 1], add: true, sh: SH.soft });
      this.add({ x, y: y + 1.5, z, vx: 0, vy: 1, vz: 0, life: 0.45, s0: 5, s1: 9.5, c: [16, 6.5, 1.6, 1], add: true, sh: SH.soft });
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; this.add({ x: x + Math.cos(a) * 2, y: y + 1 + this.rnd() * 2, z: z + Math.sin(a) * 2, vx: Math.cos(a) * 9, vy: 1.5 + this.rnd() * 3, vz: Math.sin(a) * 9, life: 0.55 + this.rnd() * 0.2, s0: 2.6, s1: 3.6, c: [9, 3.4, 0.8, 0.95], add: true, sh: SH.soft, drag: 4 }); }
      // 衝撃波の輪（白く薄い・速い）と、地面を這う土ぼこりの輪
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; this.add({ x, y: y + 0.6, z, vx: Math.cos(a) * 40, vy: 0, vz: Math.sin(a) * 40, life: 0.32, s0: 1.2, s1: 3.2, c: [0.95, 0.93, 0.9, 0.22], sh: SH.soft, lit: true, drag: 3 }); }
      for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + this.rs(0.1), v = 12 + this.rnd() * 6; this.add({ x, y: y + 0.4, z, vx: Math.cos(a) * v, vy: 0.4 + this.rnd() * 0.8, vz: Math.sin(a) * v, life: 2.8 + this.rnd(), s0: 2, s1: 8.5, c: [0.52, 0.47, 0.4, 0.55], sh: SH.soft, lit: true, drag: 1.6 }); }
      // 土の噴き上げ（大きな塊が円すいに上がって崩れる）と石・土くれ
      for (let i = 0; i < 20; i++) { const a = this.rnd() * Math.PI * 2, sp = 1 + this.rnd() * 5; this.add({ x: x + Math.cos(a) * 1.5, y: y + 0.6, z: z + Math.sin(a) * 1.5, vx: Math.cos(a) * sp, vy: 18 + this.rnd() * 16, vz: Math.sin(a) * sp, life: 3.4 + this.rnd(), s0: 3.5, s1: 10, c: [0.34, 0.29, 0.23, 0.85], sh: SH.soft, lit: true, g: 7, drag: 0.5 }); }
      for (let i = 0; i < 36; i++) this.add({ x, y: y + 0.4, z, vx: this.rs(14), vy: 6 + this.rnd() * 18, vz: this.rs(14), life: 2.5 + this.rnd(), s0: 0.08 + this.rnd() * 0.16, s1: 0.07, c: [0.2, 0.17, 0.14, 1], sh: SH.square, g: 9.8, lit: true, bounce: true });
      // 煙の柱（下は黒く濃く、上は茶色がかって広がる。長く残る）
      for (let i = 0; i < 16; i++) this.smoke(x + this.rs(4), y + 1 + this.rnd() * 8, z + this.rs(4), 5.5 + this.rnd() * 2.5, [0.17, 0.16, 0.15], 0.7, 12 + this.rnd() * 6);
      for (let i = 0; i < 12; i++) { const h = 8 + this.rnd() * 22; this.add({ x: x + this.rs(4), y: y + h, z: z + this.rs(4), vx: this.rs(0.4), vy: 0.6 + this.rnd() * 0.6, vz: this.rs(0.4), life: 18 + this.rnd() * 8, s0: 6, s1: 16, c: [0.3, 0.27, 0.23, 0.5], sh: SH.soft, g: 0, lit: true, drag: 0.4 }); }
      this.decal(x, Math.floor((y + 0.2) / 3) * 3 + 0.014, z, 0, 1, 0, 4.2, [0.035, 0.03, 0.025, 0.92], SH.soft, this.rnd() * 6);
      return;
    }
    // 航空機の墜落: 燃料の火の玉（オレンジで長く）・黒い油煙・金属の破片
    if (kind === 'crash') {
      this.flashes.push({ x, y: y + 2, z, r: 45, col: [60, 30, 8], t: 0.4 });
      for (let i = 0; i < 12; i++) this.add({ x: x + this.rs(5), y: y + 1 + this.rnd() * 3, z: z + this.rs(5), vx: this.rs(4), vy: 3 + this.rnd() * 5, vz: this.rs(4), life: 0.9 + this.rnd() * 0.5, s0: 3, s1: 5, c: [10, 4, 0.9, 0.95], add: true, sh: SH.soft, drag: 1.5 });
      for (let i = 0; i < 30; i++) this.add({ x, y: y + 1, z, vx: this.rs(16), vy: 4 + this.rnd() * 12, vz: this.rs(16), life: 2.5, s0: 0.12 + this.rnd() * 0.25, s1: 0.1, c: [0.32, 0.33, 0.34, 1], sh: SH.square, g: 9.8, lit: true, bounce: true });
      for (let i = 0; i < 14; i++) this.smoke(x + this.rs(6), y + 1 + this.rnd() * 5, z + this.rs(6), 3.2 + this.rnd() * 1.5, [0.08, 0.075, 0.07], 0.75, 10 + this.rnd() * 6);
      this.decal(x, Math.floor((y + 0.2) / 3) * 3 + 0.014, z, 0, 1, 0, 6, [0.03, 0.028, 0.026, 0.9], SH.soft, this.rnd() * 6);
      return;
    }
    // RPG（HEAT）: 大きい火の玉と、巻き上がる土ぼこりの柱
    if (kind === 'rpg' || kind === 'c4') {
      this.add({ x, y: y + 0.4, z, vx: 0, vy: 0, vz: 0, life: 0.22, s0: 1.6, s1: 3.2, c: [14, 6, 1.6, 1], add: true, sh: SH.soft });
      for (let i = 0; i < 10; i++) this.smoke(x + this.rs(1.2), y + 0.4 + this.rnd() * 1.6, z + this.rs(1.2), 1.6 + this.rnd() * 0.8, [0.42, 0.38, 0.32], 0.6, 5 + this.rnd() * 2);
    }
  }
  glassBreak(x, y, z, along) {
    for (let i = 0; i < 18; i++) this.add({ x: x + this.rs(0.25), y: y + this.rnd() * 1.3, z: z + this.rs(0.25), vx: this.rs(1.4), vy: this.rnd() * 0.8, vz: this.rs(1.4), life: 1.2, s0: 0.03, s1: 0.02, c: [0.75, 0.88, 0.95, 0.85], sh: SH.square, g: 9.8, lit: true, bounce: true });
  }
  // 板の木っ端（バリケード）: big = 殴った・崩れた（細長い板切れが多く、木の粉）
  splinter(x, y, z, big, w0 = 0.5) {
    const n = big ? 22 : 5;
    for (let i = 0; i < n; i++) { const t = this.rnd(); this.add({ x: x + this.rs(w0), y: y + this.rs(big ? 0.35 : 0.06), z: z + this.rs(w0), vx: this.rs(big ? 2.6 : 1.4), vy: this.rnd() * (big ? 2.2 : 1.2), vz: this.rs(big ? 2.6 : 1.4), life: 1.6, s0: (big ? 0.05 : 0.025) + t * 0.05, s1: 0.03, c: [0.52 + t * 0.12, 0.38 + t * 0.08, 0.24, 1], sh: SH.square, g: 9.8, lit: true, bounce: true }); }
    for (let i = 0; i < (big ? 6 : 1); i++) this.smoke(x, y, z, big ? 0.6 : 0.25, [0.62, 0.52, 0.4], 0.4, big ? 2.2 : 1.2);
  }
  debris(x, y, z, col) {
    for (let i = 0; i < 14; i++) this.add({ x: x + this.rs(0.25), y: y + this.rs(0.3), z: z + this.rs(0.25), vx: this.rs(2), vy: this.rnd() * 2, vz: this.rs(2), life: 1.4, s0: 0.035 + this.rnd() * 0.04, s1: 0.03, c: [col[0], col[1], col[2], 1], sh: SH.square, g: 9.8, lit: true, bounce: true });
    for (let i = 0; i < 4; i++) this.smoke(x, y, z, 0.5, [col[0] * 1.2, col[1] * 1.2, col[2] * 1.2], 0.45, 1.8);
  }
  decal(x, y, z, nx, ny, nz, size, col, sh, rot) {
    // 面にそった四角（法線の少し手前）
    const up = Math.abs(ny) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ux = up[1] * nz - up[2] * ny, uy = up[2] * nx - up[0] * nz, uz = up[0] * ny - up[1] * nx;
    const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    let vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
    const c = Math.cos(rot), s = Math.sin(rot);
    const ax = (ux * c + vx * s) * size, ay = (uy * c + vy * s) * size, az = (uz * c + vz * s) * size;
    const bx = (vx * c - ux * s) * size, by = (vy * c - uy * s) * size, bz = (vz * c - uz * s) * size;
    const px = x + nx * 0.004, py = y + ny * 0.004, pz = z + nz * 0.004;
    const o = this.decHead * 4 * FV;
    const put = (k, X, Y, Z, u, v) => { const q = o + k * FV; this.dec[q] = X; this.dec[q + 1] = Y; this.dec[q + 2] = Z; this.dec[q + 3] = col[0]; this.dec[q + 4] = col[1]; this.dec[q + 5] = col[2]; this.dec[q + 6] = col[3]; this.dec[q + 7] = u; this.dec[q + 8] = v; this.dec[q + 9] = sh; this.dec[q + 10] = 1; };
    put(0, px - ax - bx, py - ay - by, pz - az - bz, -1, -1);
    put(1, px + ax - bx, py + ay - by, pz + az - bz, 1, -1);
    put(2, px + ax + bx, py + ay + by, pz + az + bz, 1, 1);
    put(3, px - ax + bx, py - ay + by, pz - az + bz, -1, 1);
    this.decHead = (this.decHead + 1) % MAXD; this.decN = Math.min(MAXD, this.decN + 1); this.decDirty = true;
  }

  // ---- 進める
  update(dt) {
    const w = this.r.w0, P = this.p;
    // 消えた粒は詰め直して捨てる（前は 1 つずつ splice していて、爆発のあと粒がいっせいに消える時に 1 こまが重かった）
    let j = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      q.t += dt;
      if (q.t >= q.life) continue;
      P[j++] = q;
      if (q.drag) { const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy *= k; q.vz *= k; }
      q.vy -= (q.g || 0) * dt;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.bounce && w) {
        const g = groundAt(w, q.x, q.z, q.y + 0.3);
        if (q.y < g + 0.005) { q.y = g + 0.005; if (q.vy < -0.5) { q.vy = -q.vy * 0.3; q.vx *= 0.5; q.vz *= 0.5; } else { q.vy = 0; q.vx *= 0.7; q.vz *= 0.7; } if (q.shell && !q.clink) { q.clink = true; if (this.onClink) this.onClink(q.x, q.y, q.z); } }
      }
    }
    P.length = j;
    for (let i = this.tracers.length - 1; i >= 0; i--) { this.tracers[i].t += dt; if (this.tracers[i].t > 0.03) this.tracers.splice(i, 1); }
    for (let i = this.flashes.length - 1; i >= 0; i--) { this.flashes[i].t -= dt; if (this.flashes[i].t <= 0) this.flashes.splice(i, 1); }
  }
  // 一瞬の光を動く光の一覧へ
  lights(out, roomsFor) {
    for (const f of this.flashes) out.push({ x: f.x, y: f.y, z: f.z, r: f.r, col: f.col, rooms: roomsFor(f.x, f.y, f.z, f.r) });
  }

  draw(f) {
    const r = this.r, gl = this.gl;
    const P = r.P.fx;
    r._bindLight(P, f);
    gl.uniformMatrix4fv(P.u.uVP, false, r.vp);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    // 弾痕・血の跡
    if (this.decN) {
      if (this.decDirty) { gl.bindBuffer(gl.ARRAY_BUFFER, this.db.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dec, 0, this.decN * 4 * FV); this.decDirty = false; }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
      gl.bindVertexArray(this.db.vao); gl.drawElements(gl.TRIANGLES, this.decN * 6, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    // 粒子（カメラ向きの四角）
    const cam = r.camPos, V = r.view;
    const rx = V[0], ry = V[4], rz = V[8], ux = V[1], uy = V[5], uz = V[9];
    const v = this.verts;
    let nA = 0;
    const put = (q, n) => {
      const a = 1 - q.t / q.life, s = q.s0 + (q.s1 - q.s0) * (q.t / q.life);
      const al = q.c[3] * (q.add ? a : Math.min(1, a * 1.5));
      let ax = rx * s, ay = ry * s, az = rz * s, bx = ux * s, by = uy * s, bz = uz * s;
      // 水面の波紋（12-11）: 水平に寝かせた輪
      if (q.flat) { ax = s; ay = 0; az = 0; bx = 0; by = 0; bz = s; }
      if (q.sh === SH.streak) {
        // 進む向きに伸ばす
        let dx = q.dir ? q.dir[0] : q.vx, dy = q.dir ? q.dir[1] : q.vy, dz = q.dir ? q.dir[2] : q.vz;
        const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
        const tx = q.x - cam[0], ty = q.y - cam[1], tz = q.z - cam[2];
        let px = dy * tz - dz * ty, py = dz * tx - dx * tz, pz = dx * ty - dy * tx; const pl = Math.hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
        const st = q.stretch || 0.05;
        ax = dx * st; ay = dy * st; az = dz * st; bx = px * s; by = py * s; bz = pz * s;
      }
      const o = n * 4 * FV;
      const w = (k, X, Y, Z, u, vv) => { const p = o + k * FV; v[p] = X; v[p + 1] = Y; v[p + 2] = Z; v[p + 3] = q.c[0]; v[p + 4] = q.c[1]; v[p + 5] = q.c[2]; v[p + 6] = al; v[p + 7] = u; v[p + 8] = vv; v[p + 9] = q.sh; v[p + 10] = q.lit ? 1 : 0; };
      w(0, q.x - ax - bx, q.y - ay - by, q.z - az - bz, -1, -1);
      w(1, q.x + ax - bx, q.y + ay - by, q.z + az - bz, 1, -1);
      w(2, q.x + ax + bx, q.y + ay + by, q.z + az + bz, 1, 1);
      w(3, q.x - ax + bx, q.y - ay + by, q.z - az + bz, -1, 1);
    };
    // 不透明に近いもの（アルファ）を先に、光るもの（加算）を後に
    // 煙の壁の粒: カメラが粒の中（大きさの1.3倍より近い）なら描かない
    const near = (q) => { if (!q.cull) return false; const s = q.s0 + (q.s1 - q.s0) * (q.t / q.life); return Math.hypot(q.x - cam[0], q.y - cam[1], q.z - cam[2]) < s * 1.3; };
    for (const q of this.p) if (!q.add && q.t >= 0 && !near(q)) put(q, nA++);
    let nB = nA;
    for (const q of this.p) if (q.add && q.t >= 0) put(q, nB++);
    // 曳光弾
    for (const t of this.tracers) {
      if (nB >= MAXP) break;
      const q = { x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, z: (t.z0 + t.z1) / 2, dir: [t.x1 - t.x0, t.y1 - t.y0, t.z1 - t.z0], t: 0, life: 1, s0: 0.012, s1: 0.012, c: [t.col[0], t.col[1], t.col[2], 1], sh: SH.streak, add: true, stretch: Math.hypot(t.x1 - t.x0, t.y1 - t.y0, t.z1 - t.z0) / 2 };
      put(q, nB++);
    }
    // レーザー（細い線は薄く、点は明るく）
    //  線: 同じ太さの1本だと、数 m 先で画素より細くなって消えたり、ちらついたりした → 区切って、どこも 1 画素より細くしない
    //  （太くした分だけ暗くして、見た目の明るさは同じ）。出る所から離れるほど薄く（空気のちりで光るのは手前ほど強い）
    //  点: 遠くても数画素は残す。面に半分埋まらないようカメラ側へ少し出し、まん中に白っぽい芯
    const pxK = 2 / (Math.max(0.2, r.proj[5] || 1.5) * Math.max(1, r.canvas ? r.canvas.height : 720));
    for (const b of this.beams) {
      if (nB >= MAXP - 12) break;
      const dx = b.x1 - b.x0, dy = b.y1 - b.y0, dz = b.z1 - b.z0, L = Math.hypot(dx, dy, dz);
      if (L > 0.05) {
        const n = Math.min(8, 1 + Math.floor(L / 3));
        for (let k = 0; k < n; k++) {
          const am = (k + 0.5) / n, mx = b.x0 + dx * am, my = b.y0 + dy * am, mz = b.z0 + dz * am;
          const d = Math.hypot(mx - cam[0], my - cam[1], mz - cam[2]);
          const hw = Math.max(0.0032, d * pxK * 0.6), kk = 0.24 * (0.0032 / hw) / (1 + am * L / 30);
          put({ x: mx, y: my, z: mz, dir: [dx, dy, dz], t: 0, life: 1, s0: hw, s1: hw, c: [b.col[0] * kk, b.col[1] * kk, b.col[2] * kk, 1], sh: SH.streak, add: true, stretch: L / (2 * n) }, nB++);
        }
      }
      if (b.dot) {
        let ex = cam[0] - b.x1, ey = cam[1] - b.y1, ez = cam[2] - b.z1;
        const d = Math.hypot(ex, ey, ez) || 1, back = Math.min(0.04, d * 0.02); ex /= d; ey /= d; ez /= d;
        const x = b.x1 + ex * back, y = b.y1 + ey * back, z = b.z1 + ez * back;
        const s0 = Math.max(0.012, d * 0.0035, d * pxK * 2.2);
        put({ x, y, z, t: 0, life: 1, s0, s1: s0, c: [b.col[0], b.col[1], b.col[2], 1], sh: SH.soft, add: true }, nB++);
        const m = Math.max(b.col[0], b.col[1], b.col[2]) * 0.18, s1 = s0 * 0.38;
        put({ x, y, z, t: 0, life: 1, s0: s1, s1, c: [b.col[0] * 0.25 + m, b.col[1] * 0.25 + m, b.col[2] * 0.25 + m, 1], sh: SH.soft, add: true }, nB++);
      }
    }
    this.beams.length = 0;
    if (nB) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pb.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, v, 0, nB * 4 * FV);
      gl.bindVertexArray(this.pb.vao);
      if (nA) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawElements(gl.TRIANGLES, nA * 6, gl.UNSIGNED_SHORT, 0); }
      if (nB > nA) { gl.blendFunc(gl.ONE, gl.ONE); gl.drawElements(gl.TRIANGLES, (nB - nA) * 6, gl.UNSIGNED_SHORT, nA * 12); }
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
}
