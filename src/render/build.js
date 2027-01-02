// 形を組み立てる道具（静的なメッシュ）。
// 頂点: pos3 nrm3 uv2 layer1 col3 ao1 room1 emit1 = 15 floats
// 面はすべて「法線の側から見て反時計回り」。背面は描かない（裏面カリング）。
export const WV = 15;

export class MeshBuilder {
  // 頂点は伸びる Float32Array に直接書く（11-26: 普通の配列へ 15 個ずつ push すると、町の塊1つで数十 ms と大きなゴミが出て、
  //  歩いて塊が切り替わるたび・壁が壊れるたびにカクついていた）。使っている長さは n * WV
  constructor() { this.v = new Float32Array(WV * 64); this.i = []; this.n = 0; this.room = 0; this.emit = 0; this.xf = null; }
  _grow(k) {
    const need = (this.n + k) * WV; if (need <= this.v.length) return;
    let cap = this.v.length * 2; while (cap < need) cap *= 2;
    const nv = new Float32Array(cap); nv.set(this.v.subarray(0, this.n * WV)); this.v = nv;
  }
  // 空にする（同じビルダーを使い回す時）
  reset() { this.n = 0; this.i.length = 0; return this; }
  // 頂点 t を写して、高さだけ dy ずらした頂点を足す（地形のすそ）
  dupVert(t, dy) {
    this._grow(1);
    const V = this.v, o = this.n * WV, s = t * WV;
    V.copyWithin(o, s, s + WV); V[o + 1] += dy;
    return this.n++;
  }
  // 変換（行列3x4: [ax,ay,az, bx,by,bz, cx,cy,cz, tx,ty,tz] = 列 X Y Z と移動）
  setXf(m) { this.xf = m; return this; }
  _p(x, y, z) {
    const m = this.xf; if (!m) return [x, y, z];
    return [m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11]];
  }
  _n(x, y, z) {
    const m = this.xf; if (!m) return [x, y, z];
    const a = m[0] * x + m[3] * y + m[6] * z, b = m[1] * x + m[4] * y + m[7] * z, c = m[2] * x + m[5] * y + m[8] * z;
    const l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l];
  }
  vert(p, n, u, v, layer, col, ao = 1) {
    if ((this.n + 1) * WV > this.v.length) this._grow(1);
    let px = p[0], py = p[1], pz = p[2], nx = n[0], ny = n[1], nz = n[2];
    const m = this.xf;
    if (m) {
      const x = px, y = py, z = pz;
      px = m[0] * x + m[3] * y + m[6] * z + m[9]; py = m[1] * x + m[4] * y + m[7] * z + m[10]; pz = m[2] * x + m[5] * y + m[8] * z + m[11];
      const a = m[0] * nx + m[3] * ny + m[6] * nz, b = m[1] * nx + m[4] * ny + m[7] * nz, c = m[2] * nx + m[5] * ny + m[8] * nz, l = Math.hypot(a, b, c) || 1;
      nx = a / l; ny = b / l; nz = c / l;
    }
    const V = this.v, o = this.n * WV;
    V[o] = px; V[o + 1] = py; V[o + 2] = pz; V[o + 3] = nx; V[o + 4] = ny; V[o + 5] = nz; V[o + 6] = u; V[o + 7] = v; V[o + 8] = layer;
    V[o + 9] = col[0]; V[o + 10] = col[1]; V[o + 11] = col[2]; V[o + 12] = ao; V[o + 13] = this.room; V[o + 14] = this.emit;
    return this.n++;
  }
  // 4点の面（法線の側から見て反時計回り: p0→p1→p2→p3）
  quad(p0, p1, p2, p3, n, uv, layer, col, ao) {
    const b = this.n;
    const A = ao || [1, 1, 1, 1];
    this.vert(p0, n, uv[0], uv[1], layer, col, A[0]);
    this.vert(p1, n, uv[2], uv[3], layer, col, A[1]);
    this.vert(p2, n, uv[4], uv[5], layer, col, A[2]);
    this.vert(p3, n, uv[6], uv[7], layer, col, A[3]);
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  tri(p0, p1, p2, n, layer, col, ao = 1) {
    const b = this.n;
    this.vert(p0, n, p0[0], p0[2], layer, col, ao); this.vert(p1, n, p1[0], p1[2], layer, col, ao); this.vert(p2, n, p2[0], p2[2], layer, col, ao);
    this.i.push(b, b + 1, b + 2);
  }
  // 軸にそった箱 [x0..x1, y0..y1, z0..z1]。faces: ビット(+x,-x,+y,-y,+z,-z)。uvは1mあたりs
  box(x0, y0, z0, x1, y1, z1, layer, col, o = {}) {
    // 逆向きの範囲（x0 > x1 など。左右を sx で裏返した部品で起きる）は並べ直す: そのままだと面が裏返り、
    //  外から見えない・隣の面と同じ平面で重なってちらつく（12-10 17:13）
    if (x0 > x1) { const t = x0; x0 = x1; x1 = t; } if (y0 > y1) { const t = y0; y0 = y1; y1 = t; } if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
    const f = o.faces ?? 63, s = o.uv ?? 1, ao0 = o.aoBottom ?? 1, ao1 = o.aoTop ?? 1;
    const cols = o.cols || null; // 面ごとの色
    const c = (k) => (cols && cols[k]) || col;
    const ab = [ao0, ao0, ao1, ao1];
    const ox = o.uo ? o.uo[0] : 0, oy = o.uo ? o.uo[1] : 0;
    if (f & 1) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [z1 * s + ox, y0 * s + oy, z0 * s + ox, y0 * s + oy, z0 * s + ox, y1 * s + oy, z1 * s + ox, y1 * s + oy].map((q, k) => k % 2 ? q : -q), layer, c(0), ab);
    if (f & 2) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [z0 * s + ox, y0 * s + oy, z1 * s + ox, y0 * s + oy, z1 * s + ox, y1 * s + oy, z0 * s + ox, y1 * s + oy], layer, c(1), ab);
    if (f & 4) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [x0 * s, z1 * s, x1 * s, z1 * s, x1 * s, z0 * s, x0 * s, z0 * s], layer, c(2), [ao1, ao1, ao1, ao1]);
    if (f & 8) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [x0 * s, z0 * s, x1 * s, z0 * s, x1 * s, z1 * s, x0 * s, z1 * s], layer, c(3), [ao0, ao0, ao0, ao0]);
    if (f & 16) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [x0 * s + ox, y0 * s + oy, x1 * s + ox, y0 * s + oy, x1 * s + ox, y1 * s + oy, x0 * s + ox, y1 * s + oy], layer, c(4), ab);
    if (f & 32) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [-x1 * s + ox, y0 * s + oy, -x0 * s + ox, y0 * s + oy, -x0 * s + ox, y1 * s + oy, -x1 * s + ox, y1 * s + oy], layer, c(5), ab);
  }
  // 角を落とした箱（面取り）。r = 面取りの幅。ローポリでも縁に光が乗って形が締まる
  // o: box と同じ（faces・uv・cols・aoBottom・aoTop）。faces で省いた面の縁と角は、両側とも省いたときだけ消す
  bbox(x0, y0, z0, x1, y1, z1, r, layer, col, o = {}) {
    if (x0 > x1) { const t = x0; x0 = x1; x1 = t; } if (y0 > y1) { const t = y0; y0 = y1; y1 = t; } if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    r = Math.min(r, dx * 0.45, dy * 0.45, dz * 0.45);
    if (!(r > 1e-4)) return this.box(x0, y0, z0, x1, y1, z1, layer, col, o);
    const f = o.faces ?? 63, s = o.uv ?? 1, cols = o.cols || null;
    const ao0 = o.aoBottom ?? 1, ao1 = o.aoTop ?? 1;
    // 面 a の、角 g（各軸の±）の点（a の軸は外の面、ほかの軸は面取りの内側）
    const P = (a, g) => [a === 0 ? (g[0] > 0 ? x1 : x0) : (g[0] > 0 ? x1 - r : x0 + r), a === 1 ? (g[1] > 0 ? y1 : y0) : (g[1] > 0 ? y1 - r : y0 + r), a === 2 ? (g[2] > 0 ? z1 : z0) : (g[2] > 0 ? z1 - r : z0 + r)];
    const bitOf = (a, sgn) => (a === 0 ? (sgn > 0 ? 1 : 2) : a === 1 ? (sgn > 0 ? 4 : 8) : (sgn > 0 ? 16 : 32));
    const faceCol = (a, sgn) => (cols && cols[a * 2 + (sgn > 0 ? 0 : 1)]) || col; // box と同じ並び: 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z
    const poly = (pts, n, c) => {
      // 法線の側から見て反時計回りにそろえる（逆なら並びを逆に書く）
      const A = pts[0], B1 = pts[1], C = pts[2];
      const e1x = B1[0] - A[0], e1y = B1[1] - A[1], e1z = B1[2] - A[2], e2x = C[0] - A[0], e2y = C[1] - A[1], e2z = C[2] - A[2];
      const rev = (e1y * e2z - e1z * e2y) * n[0] + (e1z * e2x - e1x * e2z) * n[1] + (e1x * e2y - e1y * e2x) * n[2] < 0;
      const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]), m = ay >= ax && ay >= az ? 1 : ax >= az ? 0 : 2;
      const b = this.n, L = pts.length;
      for (let q = 0; q < L; q++) {
        const p = pts[rev ? L - 1 - q : q];
        const u = m === 1 ? p[0] * s : m === 0 ? (n[0] > 0 ? -p[2] : p[2]) * s : (n[2] > 0 ? p[0] : -p[0]) * s, v = m === 1 ? p[2] * s : p[1] * s;
        this.vert(p, n, u, v, layer, c, ao0 + (ao1 - ao0) * ((p[1] - y0) / dy));
      }
      if (L === 4) this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); else this.i.push(b, b + 1, b + 2);
    };
    const g = [0, 0, 0], n = [0, 0, 0];
    // 6つの面（内側の四角）
    for (let a = 0; a < 3; a++) for (let sg = 1; sg >= -1; sg -= 2) {
      if (!(f & bitOf(a, sg))) continue;
      const u = (a + 1) % 3, v = (a + 2) % 3;
      g[a] = sg;
      g[u] = -1; g[v] = -1; const p0 = P(a, g); g[u] = 1; const p1 = P(a, g); g[v] = 1; const p2 = P(a, g); g[u] = -1; const p3 = P(a, g);
      n[0] = n[1] = n[2] = 0; n[a] = sg;
      poly([p0, p1, p2, p3], n, faceCol(a, sg));
    }
    // 12の縁（2つの面のあいだの斜めの帯）
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) for (let sa = 1; sa >= -1; sa -= 2) for (let sb = 1; sb >= -1; sb -= 2) {
      if (!(f & bitOf(a, sa)) && !(f & bitOf(b, sb))) continue;
      const c = 3 - a - b;
      g[a] = sa; g[b] = sb;
      g[c] = -1; const p0 = P(a, g); g[c] = 1; const p1 = P(a, g); const p2 = P(b, g); g[c] = -1; const p3 = P(b, g);
      n[0] = n[1] = n[2] = 0; n[a] = sa * 0.7071; n[b] = sb * 0.7071;
      const ca = faceCol(a, sa), cb = faceCol(b, sb);
      poly([p0, p1, p2, p3], n, ca === cb ? ca : mixc(ca, cb, 0.5));
    }
    // 8つの角（3つの面の角を結ぶ三角）
    for (let sx = 1; sx >= -1; sx -= 2) for (let sy = 1; sy >= -1; sy -= 2) for (let sz = 1; sz >= -1; sz -= 2) {
      if (!(f & bitOf(0, sx)) && !(f & bitOf(1, sy)) && !(f & bitOf(2, sz))) continue;
      g[0] = sx; g[1] = sy; g[2] = sz;
      n[0] = sx * 0.5774; n[1] = sy * 0.5774; n[2] = sz * 0.5774;
      poly([P(0, g), P(1, g), P(2, g)], n, faceCol(1, sy));
    }
  }
  // 凸な多角形の面。点の並びは法線 n の側から見て反時計回りになるよう自動でそろえる
  poly(pts, n, layer, col, ao = 1) {
    const m = pts.length;
    if (m < 3) return;
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < m; i++) { const a = pts[i], b = pts[(i + 1) % m]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    if (nx * n[0] + ny * n[1] + nz * n[2] < 0) pts = pts.slice().reverse();
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const base = this.n;
    for (const p of pts) {
      const uv = ay >= ax && ay >= az ? [p[0], p[2]] : ax >= az ? [n[0] > 0 ? -p[2] : p[2], p[1]] : [n[2] > 0 ? p[0] : -p[0], p[1]];
      this.vert(p, n, uv[0], uv[1], layer, col, ao);
    }
    for (let i = 1; i < m - 1; i++) this.i.push(base, base + i, base + i + 1);
  }
  // 横（X）へ押し出した凸な多角形。pts = [[z, y], ...]（z を右・y を上に見て反時計回り）。
  // o.edgeCols: 辺ごとの色（ガラスなど）、o.bevel: 両側の縁の面取り、o.capCol: 両側の面の色
  prismX(pts, x0, x1, layer, col, o = {}) {
    const m = pts.length, ec = o.edgeCols || [], bv = o.bevel || 0;
    let cu = 0, cv = 0; for (const q of pts) { cu += q[0]; cv += q[1]; } cu /= m; cv /= m;
    const shrink = (q) => { const du = q[0] - cu, dv = q[1] - cv, d = Math.hypot(du, dv) || 1; const k = Math.max(0, 1 - bv / d); return [cu + du * k, cv + dv * k]; };
    const xa = x0 + bv, xb = x1 - bv, capC = o.capCol || col;
    for (let i = 0; i < m; i++) {
      const a = pts[i], b = pts[(i + 1) % m];
      const du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1;
      this.poly([[xa, a[1], a[0]], [xb, a[1], a[0]], [xb, b[1], b[0]], [xa, b[1], b[0]]], [0, -du / L, dv / L], layer, ec[i] || col);
    }
    const S = bv > 0 ? pts.map(shrink) : pts;
    for (const [xs, xe, sg] of [[xb, x1, 1], [xa, x0, -1]]) {
      this.poly(S.map(q => [xe, q[1], q[0]]), [sg, 0, 0], layer, capC);
      if (bv > 0) for (let i = 0; i < m; i++) {
        const a = pts[i], b = pts[(i + 1) % m], sa = S[i], sb = S[(i + 1) % m];
        const du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1;
        this.poly([[xs, a[1], a[0]], [xs, b[1], b[0]], [xe, sb[1], sb[0]], [xe, sa[1], sa[0]]], nrm([sg, -du / L, dv / L]), layer, mixc(ec[i] || col, capC, 0.5));
      }
    }
  }
  // 中心と大きさの箱
  cbox(cx, cy, cz, sx, sy, sz, layer, col, o) { this.box(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, layer, col, o); }
  // 円柱（Y軸、y0..y1）。seg角形
  cyl(cx, cz, y0, y1, r0, r1, seg, layer, col, o = {}) {
    const capT = o.capT ?? true, capB = o.capB ?? false;
    const base = this.n;
    const slope = (r0 - r1) / Math.max(1e-6, y1 - y0);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2 + (o.rot || 0), x = Math.cos(a), z = Math.sin(a);
      const nl = Math.hypot(1, slope);
      const n = [x / nl, slope / nl, z / nl];
      const u = k / seg * Math.PI * 2 * Math.max(r0, r1);
      this.vert([cx + x * r0, y0, cz + z * r0], n, u, y0, layer, col, o.aoBottom ?? 1);
      this.vert([cx + x * r1, y1, cz + z * r1], n, u, y1, layer, col, 1);
    }
    for (let k = 0; k < seg; k++) { const a = base + k * 2; this.i.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    if (capT && r1 > 0) { const c = this.n; this.vert([cx, y1, cz], [0, 1, 0], cx, cz, layer, col); for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2 + (o.rot || 0); this.vert([cx + Math.cos(a) * r1, y1, cz + Math.sin(a) * r1], [0, 1, 0], cx + Math.cos(a) * r1, cz + Math.sin(a) * r1, layer, col); } for (let k = 0; k < seg; k++) this.i.push(c, c + 2 + k, c + 1 + k); }
    if (capB && r0 > 0) { const c = this.n; this.vert([cx, y0, cz], [0, -1, 0], cx, cz, layer, col); for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2 + (o.rot || 0); this.vert([cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0], [0, -1, 0], cx, cz, layer, col); } for (let k = 0; k < seg; k++) this.i.push(c, c + 1 + k, c + 2 + k); }
  }
  // 2点を結ぶ柱（任意の向き）。r0→r1、seg角形
  tube(a, b, r0, r1, seg, layer, col, o = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1e-6;
    const ax = [dx / L, dy / L, dz / L];
    const up = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = cross(ax, up); u = nrm(u); const w = cross(ax, u);
    const base = this.n;
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * Math.PI * 2 + (o.rot || 0), c = Math.cos(t), s = Math.sin(t);
      const n = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s];
      this.vert([a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0], n, k / seg, 0, layer, col);
      this.vert([b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1], n, k / seg, L, layer, col);
    }
    for (let k = 0; k < seg; k++) { const q = base + k * 2; this.i.push(q, q + 2, q + 3, q, q + 3, q + 1); }
    // o.inner: 厚み（m）。中の面（内向き）と両端の縁（輪）も作る。のぞく照準器の胴など、中から見える筒（12-03「デルタサイトの縁が透明で赤点が浮いている」:
    //  外向きの面だけだと、筒の軸の上から見ると面が全部裏向きで描かれず、縁が消えていた）
    if (o.inner) {
      const t = o.inner, q0 = this.n;
      for (let k = 0; k <= seg; k++) {
        const th = (k / seg) * Math.PI * 2 + (o.rot || 0), c = Math.cos(th), s = Math.sin(th);
        const n = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s];
        this.vert([a[0] + n[0] * (r0 - t), a[1] + n[1] * (r0 - t), a[2] + n[2] * (r0 - t)], [-n[0], -n[1], -n[2]], k / seg, 0, layer, col);
        this.vert([b[0] + n[0] * (r1 - t), b[1] + n[1] * (r1 - t), b[2] + n[2] * (r1 - t)], [-n[0], -n[1], -n[2]], k / seg, L, layer, col);
      }
      for (let k = 0; k < seg; k++) { const q = q0 + k * 2; this.i.push(q, q + 3, q + 2, q, q + 1, q + 3); }
      // 両端の縁（外の輪と中の輪をつなぐ）
      for (const [P, r, sg] of [[a, r0, -1], [b, r1, 1]]) {
        const c0 = this.n, nn = [ax[0] * sg, ax[1] * sg, ax[2] * sg];
        for (let k = 0; k <= seg; k++) {
          const th = (k / seg) * Math.PI * 2 + (o.rot || 0), c = Math.cos(th), s = Math.sin(th), d = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s];
          this.vert([P[0] + d[0] * r, P[1] + d[1] * r, P[2] + d[2] * r], nn, k / seg, 0, layer, col);
          this.vert([P[0] + d[0] * (r - t), P[1] + d[1] * (r - t), P[2] + d[2] * (r - t)], nn, k / seg, 0, layer, col);
        }
        for (let k = 0; k < seg; k++) { const q = c0 + k * 2; if (sg > 0) this.i.push(q, q + 2, q + 3, q, q + 3, q + 1); else this.i.push(q, q + 3, q + 2, q, q + 1, q + 3); }
      }
    }
    if (o.caps) {
      for (const [P, r, sg] of [[a, r0, -1], [b, r1, 1]]) {
        if (r <= 0) continue;
        const c = this.n; const nn = [ax[0] * sg, ax[1] * sg, ax[2] * sg];
        this.vert(P, nn, 0, 0, layer, col);
        for (let k = 0; k <= seg; k++) { const t = (k / seg) * Math.PI * 2 + (o.rot || 0), cc = Math.cos(t), s = Math.sin(t); this.vert([P[0] + (u[0] * cc + w[0] * s) * r, P[1] + (u[1] * cc + w[1] * s) * r, P[2] + (u[2] * cc + w[2] * s) * r], nn, 0, 0, layer, col); }
        for (let k = 0; k < seg; k++) { if (sg > 0) this.i.push(c, c + 1 + k, c + 2 + k); else this.i.push(c, c + 2 + k, c + 1 + k); }
      }
    }
  }
  // 同じ平面で重なった面を少し浮かせる（12-10 15:27・17:13「グラフィックのちらつき」）: 軸にそった面どうしが同じ平面で重なると（壁と看板・
  //  道と白線・屋根の縁の継ぎ目など）、深さが同じで描くたびに勝ち負けが入れ替わってちらつく。表面の模様を細かくしてから目立っていた。
  //  色か材料が違う面が重なったら、小さい方の面を法線の向きへ d（既定 3mm）だけ前へ出す（同じ大きさなら後から足した方）。
  //  i0..: この番号の三角形から後だけを見る（地面など先に足した面は見ない）
  liftCoplanar(d = 0.003, i0 = 0) { const g = this.liftCoplanarJob(d, i0); let r; do r = g.next(); while (!r.done); return r.value; }
  // 少しずつ版（町の塊は三角形が数万。描く側の作る仕事の中で、数千ずつ区切って返す: 1 こまが止まらない）
  *liftCoplanarJob(d = 0.003, i0 = 0) {
    const V = this.v, I = this.i, groups = new Map(), tris = [];
    for (let k = i0 - (i0 % 3); k + 2 < I.length; k += 3) {
      if (k % 9000 === 0 && k > i0) yield;
      const a = I[k] * WV, b = I[k + 1] * WV, c = I[k + 2] * WV;
      const nx = V[a + 3], ny = V[a + 4], nz = V[a + 5];
      const ax = Math.abs(nx) > 0.999 ? 0 : Math.abs(ny) > 0.999 ? 1 : Math.abs(nz) > 0.999 ? 2 : -1;
      if (ax < 0) continue;
      const s = (ax === 0 ? nx : ax === 1 ? ny : nz) > 0 ? 1 : 0, pc = V[a + ax];
      if (Math.abs(V[b + ax] - pc) > 1e-5 || Math.abs(V[c + ax] - pc) > 1e-5) continue;
      const u = ax === 0 ? 1 : 0, w = ax === 2 ? 1 : 2;
      const t = { k, a, b, c, u0: Math.min(V[a + u], V[b + u], V[c + u]), u1: Math.max(V[a + u], V[b + u], V[c + u]), w0: Math.min(V[a + w], V[b + w], V[c + w]), w1: Math.max(V[a + w], V[b + w], V[c + w]), col: V[a + 9] * 7 + V[a + 10] * 13 + V[a + 11] * 17 + V[a + 8] * 101, u, w };
      t.area = (t.u1 - t.u0) * (t.w1 - t.w0);
      const key = (ax * 2 + s) * 1e9 + Math.round(pc / 0.0003);
      let g = groups.get(key); if (!g) groups.set(key, g = []); g.push(t); tris.push(t);
    }
    const push = new Map(); // 頂点 → 前へ出す量（法線の向き）
    const inside = (P, A, B, C, u, w) => { const s = (p, q, r) => (V[q + u] - V[p + u]) * (r[1] - V[p + w]) - (V[q + w] - V[p + w]) * (r[0] - V[p + u]); const d1 = s(A, B, P), d2 = s(B, C, P), d3 = s(C, A, P); return (d1 > 1e-9 && d2 > 1e-9 && d3 > 1e-9) || (d1 < -1e-9 && d2 < -1e-9 && d3 < -1e-9); };
    let gn = 0;
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      if ((gn += g.length) > 3000) { gn = 0; yield; }
      g.sort((p, q) => p.u0 - q.u0); // u の順に並べ、重なりうる相手だけ見る（掃き出し）
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length && g[j].u0 < g[i].u1 - 1e-4; j++) {
        const A = g[i], B = g[j];
        if (A.col === B.col || A.w1 <= B.w0 + 1e-4 || B.w1 <= A.w0 + 1e-4) continue;
        const cA = [(V[A.a + A.u] + V[A.b + A.u] + V[A.c + A.u]) / 3, (V[A.a + A.w] + V[A.b + A.w] + V[A.c + A.w]) / 3];
        const cB = [(V[B.a + B.u] + V[B.b + B.u] + V[B.c + B.u]) / 3, (V[B.a + B.w] + V[B.b + B.w] + V[B.c + B.w]) / 3];
        if (!inside(cA, B.a, B.b, B.c, B.u, B.w) && !inside(cB, A.a, A.b, A.c, A.u, A.w)) continue;
        const sm = A.area < B.area - 1e-6 ? A : B.area < A.area - 1e-6 ? B : A.k > B.k ? A : B; // 小さい方（同じなら後から足した方）
        for (const q of [sm.a, sm.b, sm.c]) push.set(q, d);
      }
    }
    for (const [q, dd] of push) { V[q] += V[q + 3] * dd; V[q + 1] += V[q + 4] * dd; V[q + 2] += V[q + 5] * dd; }
    return push.size;
  }
  // 曲がった管（12-05 12:08「ハンドルがまっすぐのオブジェクトをつなぎ合わせただけのものでクオリティが低い。ハンドルに限らず曲線のものを
  //  丁寧に作って」）: 点の列にそって 1 本の続いた管を作る（短い柱を並べると、つなぎ目で面が折れて段と隙間が見えた）。断面の向きは
  //  曲がりにそって少しずつ回す（ねじれない）。法線は断面の外向きで、つなぎ目もなめらか。r は数か点ごとの配列。o.closed で輪（終わりを始めへ）、
  //  o.caps で両端のふた。o.flat（0〜1）: 断面を w の向き（曲がりの面の外）につぶす（平たい腕など）
  sweep(pts, r, seg, layer, col, o = {}) {
    const n = pts.length, closed = !!o.closed; if (n < 2) return;
    const R = (i) => Array.isArray(r) ? r[Math.min(r.length - 1, i)] : r;
    const tan = (i) => {
      const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      return nrm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    };
    // 最初の断面の向き: 曲がりの面の法線があればそれ（o.up）、なければ接線に直交するどれか
    let t0 = tan(0), up = o.up || (Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    let u = nrm(cross(t0, up)), w = cross(t0, u);
    const frames = [];
    for (let i = 0; i < n; i++) {
      const t = tan(i);
      if (i > 0) { // 平行移動（前の断面の u を今の接線に直交するよう直す）
        const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
        u = nrm([u[0] - t[0] * d, u[1] - t[1] * d, u[2] - t[2] * d]); w = cross(t, u);
      }
      frames.push([u, w]);
    }
    const rows = closed ? n + 1 : n, base = this.n, fl = 1 - (o.flat || 0);
    let along = 0;
    for (let j = 0; j < rows; j++) {
      const i = j % n, P = pts[i], [fu, fw] = frames[i], rr = R(i);
      if (j > 0) { const q = pts[(j - 1) % n]; along += Math.hypot(P[0] - q[0], P[1] - q[1], P[2] - q[2]); }
      for (let k = 0; k <= seg; k++) {
        const th = (k / seg) * Math.PI * 2 + (o.rot || 0), c = Math.cos(th), s = Math.sin(th);
        const d = [fu[0] * c + fw[0] * s * fl, fu[1] * c + fw[1] * s * fl, fu[2] * c + fw[2] * s * fl];
        const nn = nrm([fu[0] * c * fl + fw[0] * s, fu[1] * c * fl + fw[1] * s, fu[2] * c * fl + fw[2] * s]);
        this.vert([P[0] + d[0] * rr, P[1] + d[1] * rr, P[2] + d[2] * rr], nn, k / seg, along, layer, col);
      }
    }
    for (let j = 0; j + 1 < rows; j++) for (let k = 0; k < seg; k++) { const a = base + j * (seg + 1) + k, b = a + seg + 1; this.i.push(a, a + 1, b + 1, a, b + 1, b); } // 巻きの向きは tube と同じ
    if (o.caps && !closed) for (const [i, sg] of [[0, -1], [n - 1, 1]]) {
      const P = pts[i], t = tan(i), [fu, fw] = frames[i], rr = R(i), nn = [t[0] * sg, t[1] * sg, t[2] * sg], c0 = this.n;
      this.vert(P, nn, 0, 0, layer, col);
      for (let k = 0; k <= seg; k++) { const th = (k / seg) * Math.PI * 2 + (o.rot || 0), c = Math.cos(th), s = Math.sin(th); this.vert([P[0] + (fu[0] * c + fw[0] * s * fl) * rr, P[1] + (fu[1] * c + fw[1] * s * fl) * rr, P[2] + (fu[2] * c + fw[2] * s * fl) * rr], nn, 0, 0, layer, col); }
      for (let k = 0; k < seg; k++) { if (sg > 0) this.i.push(c0, c0 + 1 + k, c0 + 2 + k); else this.i.push(c0, c0 + 2 + k, c0 + 1 + k); }
    }
  }
  // 断面をつないだ形（ロフト）: rings = [{y, rx, rz, cx?, cz?}]、seg角形、Y軸にそって
  loft(rings, seg, layer, col, o = {}) {
    const base = this.n;
    const rows = rings.length;
    for (let r = 0; r < rows; r++) {
      const R = rings[r];
      const prev = rings[Math.max(0, r - 1)], next = rings[Math.min(rows - 1, r + 1)];
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2 + (o.rot || 0), c = Math.cos(t), s = Math.sin(t);
        const x = (R.cx || 0) + c * R.rx, z = (R.cz || 0) + s * R.rz;
        // 法線: 断面の外向き＋上下の傾き
        const drx = (next.rx - prev.rx), drz = (next.rz - prev.rz), dy = (next.y - prev.y) || 1e-6;
        let n = [c / R.rx * 1, 0, s / R.rz * 1]; n = nrm(n);
        const sl = -((drx * Math.abs(c) + drz * Math.abs(s)) / dy);
        n = nrm([n[0], sl * 0.8, n[2]]);
        this.vert([x, R.y, z], n, k / seg * 2, R.y, layer, R.col || col, R.ao ?? 1);
      }
    }
    for (let r = 0; r < rows - 1; r++) for (let k = 0; k < seg; k++) {
      const a = base + r * (seg + 1) + k, b = a + seg + 1;
      this.i.push(a, b, b + 1, a, b + 1, a + 1);
    }
    if (o.capTop) { const R = rings[rows - 1], c = this.n; this.vert([R.cx || 0, R.y, R.cz || 0], [0, 1, 0], 0, 0, layer, R.col || col); for (let k = 0; k <= seg; k++) { const t = (k / seg) * Math.PI * 2 + (o.rot || 0); this.vert([(R.cx || 0) + Math.cos(t) * R.rx, R.y, (R.cz || 0) + Math.sin(t) * R.rz], [0, 1, 0], 0, 0, layer, R.col || col); } for (let k = 0; k < seg; k++) this.i.push(c, c + 2 + k, c + 1 + k); }
    if (o.capBot) { const R = rings[0], c = this.n; this.vert([R.cx || 0, R.y, R.cz || 0], [0, -1, 0], 0, 0, layer, R.col || col); for (let k = 0; k <= seg; k++) { const t = (k / seg) * Math.PI * 2 + (o.rot || 0); this.vert([(R.cx || 0) + Math.cos(t) * R.rx, R.y, (R.cz || 0) + Math.sin(t) * R.rz], [0, -1, 0], 0, 0, layer, R.col || col); } for (let k = 0; k < seg; k++) this.i.push(c, c + 1 + k, c + 2 + k); }
  }
  get count() { return this.n; }
  // 三角を、点 e に近い順へ並べ直す（動かない目から見る形。手前から描けば、隠れる所の色を計算しなくてすむ）
  sortNear(e) {
    const V = this.v, I = this.i, n = I.length / 3, D = new Float32Array(n), o = Array.from({ length: n }, (_, k) => k);
    for (let k = 0; k < n; k++) { let d = 0; for (let a = 0; a < 3; a++) { const c = (V[I[k * 3] * WV + a] + V[I[k * 3 + 1] * WV + a] + V[I[k * 3 + 2] * WV + a]) / 3 - e[a]; d += c * c; } D[k] = d; }
    o.sort((x, y) => D[x] - D[y] || x - y); this.i = o.flatMap(k => [I[k * 3], I[k * 3 + 1], I[k * 3 + 2]]);
    return this;
  }
  arrays() { return { v: this.v.subarray(0, this.n * WV), i: this.n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i) }; }
  // 別のビルダーの中身を足す
  append(b) {
    const off = this.n;
    this._grow(b.n); this.v.set(b.v.subarray(0, b.n * WV), off * WV);
    for (let k = 0; k < b.i.length; k++) this.i.push(b.i[k] + off);
    this.n += b.n;
  }
}

export function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function nrm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
// 変換を作る: 位置(x,y,z)、Y軸の回転、拡大
export function xfYaw(x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // 列 X=(c,0,-s)*sx, Y=(0,1,0)*sy, Z=(s,0,c)*sz
  return [c * sx, 0, -s * sx, 0, sy, 0, s * sz, 0, c * sz, x, y, z];
}
// 色: '#rrggbb' → [r,g,b]（0..1、線形に近い値）
export function hex(h) {
  const n = parseInt(h.slice(1), 16);
  const f = (v) => Math.pow(v / 255, 2.2);
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}
export function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function mulc(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
