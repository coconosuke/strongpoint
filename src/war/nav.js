// 大規模戦のボットの道: 2m の格子（外だけ。建物の中は後で）。急な坂・箱（壁・塀・土のう・岩・コンテナ）・木・建物の敷地・範囲の外は通れない。
// 壁ぎわは少し高くつく（ボットが壁をこすらない）。A*（8方向・二分ヒープ・展開の上限つき）と、見通しで角を落とす短縮。
import { heightAt, groundAt, ceilAt, bodyHits, upThrough, STEP } from './world.js';

export const NS = 2;
const SQ2 = Math.SQRT2;

export function buildWarNav(ww, rect) {
  const key = rect ? rect.join(',') : 'all';
  if (ww._nav && ww._nav.key === key) return ww._nav;
  const W = Math.ceil(ww.sx / NS), D = Math.ceil(ww.sz / NS), N = W * D;
  const block = new Uint8Array(N);
  // 範囲の外（20m のゆとり）
  if (rect) for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) { const x = (i + 0.5) * NS, z = (j + 0.5) * NS; if (x < rect[0] - 20 || x > rect[2] + 20 || z < rect[1] - 20 || z > rect[3] + 20) block[j * W + i] = 1; }
  // 急な坂（マスの四隅の高さの差）
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; if (block[k]) continue;
    const x0 = i * NS, z0 = j * NS;
    const a = heightAt(ww, x0, z0), b = heightAt(ww, x0 + NS, z0), c = heightAt(ww, x0, z0 + NS), d = heightAt(ww, x0 + NS, z0 + NS);
    if (Math.max(a, b, c, d) - Math.min(a, b, c, d) > NS * 1.1) block[k] = 1;
  }
  const mark = (x0, z0, x1, z1, pad = 0.35) => {
    const i0 = Math.max(0, Math.floor((x0 - pad) / NS)), i1 = Math.min(W - 1, Math.floor((x1 + pad) / NS));
    const j0 = Math.max(0, Math.floor((z0 - pad) / NS)), j1 = Math.min(D - 1, Math.floor((z1 + pad) / NS));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) block[j * W + i] = 1;
  };
  // 建物の敷地（中へは入らない。扉の前までは来る）
  for (const bd of ww.blds || []) mark(bd.rect[0], bd.rect[1], bd.rect[2], bd.rect[3], 0.2);
  // 箱: 地面から STEP より高い物（坂の上の欄干・塀・土のう・岩・コンテナ）。橋の板（坂）は歩ける
  for (const b of ww.boxes) {
    if (!b.alive) continue;
    const g = heightAt(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    if (b.y0 > g + 2.2) continue; // 頭より上（橋の下・屋根）
    if (b.y1 - Math.max(g, b.y0) <= STEP) continue;
    mark(b.x0, b.z0, b.x1, b.z1);
  }
  // 木（幹）
  for (const c of ww.cyls) if (c.alive) mark(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r, 0.25);
  // 斜めの屋根（テント）と橋の板の下で、立つと頭がつかえる所（1.85m より低い）: 升目のどこかが低ければ、通らない（12-26）。
  //  前は、箱と木だけを見ていて通れることになっていた。テントのすそや橋の端の下へ、はって入りこみ、押し続けた
  const low = (B, r) => {
    for (let j = Math.max(0, Math.floor(r.z0 / NS)); j <= Math.min(D - 1, Math.floor(r.z1 / NS)); j++) for (let i = Math.max(0, Math.floor(r.x0 / NS)); i <= Math.min(W - 1, Math.floor(r.x1 / NS)); i++) {
      if (B[j * W + i]) continue;
      for (const [a, b] of [[1, 1], [0.1, 0.1], [1.9, 0.1], [0.1, 1.9], [1.9, 1.9]]) { const x = i * NS + a, z = j * NS + b, h = heightAt(ww, x, z); if (ceilAt(ww, x, z, h) - h < 1.85) { B[j * W + i] = 1; break; } }
    }
  };
  for (const r of ww.ramps) if (r.kind !== 'bridge') low(block, r);
  // 橋の下（川床）を歩く人の地図: 橋の板を開ける前の形（橋脚でふさがる）。11-27: 橋の下で橋脚に向かって止まり続けていた
  const blockLow = block.slice();
  for (const r of ww.ramps) if (r.kind === 'bridge') low(blockLow, r);
  // 橋（坂の板）の上は歩ける: 欄干だけが上で止める。
  //  板の上と、その下の川床は、同じ升目でも別の所（12-26）: 板の上には、N から先の番号を付ける（up: 升目 → 板の上の番号。なければ 0。dn: 番号 - N → 升目。top: 板の上の足の高さ）。
  //  地面の升目は blockLow、板の上は block で見て、乗り降りは、歩いてできる所（steps）だけ。前は 1 枚の地図で、川べりから板の横の下を通って、板の上の行き先へ行けることになっていて、橋の端の下で押し続けた
  const up = new Int32Array(N), dn = [], top = [];
  for (const r of ww.ramps) if (r.kind === 'bridge') {
    const i0 = Math.floor(r.x0 / NS), i1 = Math.floor(r.x1 / NS), j0 = Math.floor(r.z0 / NS) + 1, j1 = Math.floor(r.z1 / NS) - 1;
    for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0; i <= i1; i++) if (i >= 0 && j >= 0 && i < W && j < D) {
      const k = j * W + i, z = (j + 0.5) * NS; if (j >= j0 && j <= j1) block[k] = 0; else if (z < r.z0 || z > r.z1) continue; // 板のふちの列は、開けない（欄干のそば）
      if (!up[k]) { up[k] = N + dn.length; dn.push(k); top.push(groundAt(ww, (i + 0.5) * NS, z, Math.max(r.y0, r.y1) + 0.5)); }
    }
  }
  // 壁ぎわの重み（ふさがったマスからの距離が 1〜2 マス）
  const cost = new Float32Array(N).fill(1);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i; if (block[k]) continue;
    let near = 9;
    for (let dj = -2; dj <= 2 && near > 1; dj++) for (let di = -2; di <= 2; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= D) continue;
      if (block[jj * W + ii]) near = Math.min(near, Math.max(Math.abs(di), Math.abs(dj)));
    }
    if (near === 1) cost[k] = 2.2; else if (near === 2) cost[k] = 1.4;
  }
  const M = N + dn.length, nav = { ww, key, W, D, N, block, blockLow, up, dn, top, cost, near: new Uint8Array(N), g: new Float32Array(M), from: new Int32Array(M), seen: new Uint32Array(M), closed: new Uint32Array(M), gen: 1, heap: new Int32Array(M), hf: new Float32Array(M) };
  linkDecks(nav); linkGaps(nav);
  ww._nav = nav;
  return nav;
}

// ---- 囲まれた所と抜け道（12-26 19:29）
// 升目は 2m ごとなので、塀・柵・建物の間の 1〜3m のすき間は、わきの物で「ふさがり」になる。囲いの中・建物の裏・塔の足もとの升目は、
//  人が歩いて出入りできるのに、ほかの升目とつながらない「囲まれた所」になっていた（中の広さで 63 か所）。前は、中にいる人も、中へ行く人も、塀の前で止まり続けた。
//  人の体で歩いて通れる所を 0.5m ごとに探し、見つけたすき間を「抜け道」として、升目と升目をつなぐ。試合の始めに 1 回だけ作る。
//  抜け道は、囲まれた所から出る時と、行き先のある囲まれた所へ入る時だけ使う。どちらでもない道は、抜け道を使わない
const FS = 0.5, GAP_R = 0.45, BODY_R = 0.3; // 細かい格子の間・抜け道のゆとり・すぐ近くの道のゆとり（人の体は半径 0.28m）
// 止まっている車（残骸も）: 道の地図には入っていないので、道を探す間だけよける（12-26）。まん中が車の下になる升目は「ふさがり」、車のそばの升目（near）では、
//  升目から升目への線が車の体に当たらない時だけ通る。すき間の道（toOpen・抜け道）も同じ。
//  cars: [{ x, y, z, fx, fz（前の向き）, hw, hl（幅と長さの半分） }]。前は車を見ずに道を作っていて、車の向こうの点へ向かって押し続けた
let CARS = null;
const inCar = (c, x, z, r) => { const dx = x - c.x, dz = z - c.z; return Math.abs(dx * c.fz - dz * c.fx) < c.hw + r && Math.abs(dx * c.fx + dz * c.fz) < c.hl + r; };
const hitsCar = (x, z, r) => { if (CARS) for (const c of CARS) if (inCar(c, x, z, r)) return true; return false; };
// (x0, z0) から (x1, z1) までまっすぐ歩くと、半径 r の体が、止まっている車に当たるか
function lineHitsCar(x0, z0, x1, z1, r = BODY_R) {
  if (CARS) for (const c of CARS) {
    const p = x0 - c.x, q = z0 - c.z, u = x1 - c.x, v = z1 - c.z, a = p * c.fz - q * c.fx, b = p * c.fx + q * c.fz, da = u * c.fz - v * c.fx - a, db = u * c.fx + v * c.fz - b; let t0 = 0, t1 = 1;
    for (const [o, d, h] of [[a, da, c.hw + r], [b, db, c.hl + r]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(o) >= h) t1 = -1; continue; } const m = (-h - o) / d, n = (h - o) / d; t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n)); }
    if (t0 < t1) return true;
  }
  return false;
}
const ptsHitCar = (P) => { for (let i = 0; i < P.length; i++) if (hitsCar(P[i][0], P[i][1], BODY_R) || (i && lineHitsCar(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]))) return true; return false; };
//  戻り値: 元に戻す物（ふさがりにした升目と、変えた重み）。near: 1 車のそば・2 車でふさがり
function hideCars(nav, cars) {
  const { W, D, N, block, blockLow, up, top, cost, near } = nav, L = [], C = [];
  for (const c of cars) {
    const R = Math.hypot(c.hw, c.hl) + 2.5, j1 = Math.min(D - 1, Math.floor((c.z + R) / NS)), i1 = Math.min(W - 1, Math.floor((c.x + R) / NS));
    for (let j = Math.max(0, Math.floor((c.z - R) / NS)); j <= j1; j++) for (let i = Math.max(0, Math.floor((c.x - R) / NS)); i <= i1; i++) {
      const k = j * W + i, x = (i + 0.5) * NS, z = (j + 0.5) * NS; if (!inCar(c, x, z, 1.8)) continue;
      if (!near[k]) { near[k] = 1; C.push(k, cost[k]); if (cost[k] < 2.2) cost[k] = 2.2; } // 重みは壁ぎわと同じ（角をかすめる、まっすぐの道にしない）
      const B = up[k] && !(c.y < top[up[k] - N] - 1) ? block : blockLow; if (!B[k] && inCar(c, x, z, 0.35)) { B[k] = 1; near[k] = 2; L.push(B, k); } // 橋の所は、車のいる方（板の上か下か）だけ
    }
  }
  return { L, C };
}
function showCars(nav, h) { for (let i = 0; i < h.L.length; i += 2) h.L[i][h.L[i + 1]] = 0; for (let i = 0; i < h.C.length; i += 2) { nav.near[h.C[i]] = 0; nav.cost[h.C[i]] = h.C[i + 1]; } }
// 足の高さ y0 で (x0, z0) に立つ人が、(x1, z1) までまっすぐ歩けるか（段は上も下も STEP まで・半径 r の体が何にも当たらない）。
//  着いた所の足の高さ。歩けなければ null。tall: 体の高さ・ds: 調べる間隔
export function walk(ww, x0, z0, y0, x1, z1, r, tall = 1.8, ds = 0.25) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / ds)); let y = y0, px = x0, pz = z0;
  for (let k = 1; k <= n; k++) {
    const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n, g = groundAt(ww, x, z, y);
    if (g < y - STEP - 0.02 || bodyHits(ww, x, z, g, g + tall, r) || hitsCar(x, z, r) || upThrough(ww, px, pz, y, x, z, g)) return null;
    y = g; px = x; pz = z;
  }
  return y;
}
// 通る点の列 [[x, z, 足の高さ], ...] を、まっすぐ歩ける所は飛ばして短くし、「中の点」（0.45m まで寄る点）にする
function pull(ww, L, r, tall) {
  const P = [L[0]];
  for (let i = 0; i < L.length - 1;) {
    let j = i + 1;
    for (const m of [10, 7, 5, 3, 2]) { const k = Math.min(L.length - 1, i + m); if (k > j && walk(ww, L[i][0], L[i][1], L[i][2], L[k][0], L[k][1], r, tall) != null) { j = k; break; } }
    P.push(L[j]); i = j;
  }
  return P.map(p => [p[0], p[1], 1]);
}
// 橋の板と地面の、乗り降りできる所: となりの升目のまん中まで、板の上から（地面から）まっすぐ歩いてみて、相手の高さに着いた組だけ
function linkDecks(nav) {
  const { ww, W, D, N, blockLow, dn, top } = nav, steps = nav.steps = [], stepAt = nav.stepAt = new Int16Array(N + dn.length).fill(-1);
  const add = (from, to, c) => { steps.push({ from, to, c, nx: stepAt[from] }); stepAt[from] = steps.length - 1; };
  dn.forEach((c, m) => {
    const i = c % W, j = (c - i) / W, x = (i + 0.5) * NS, z = (j + 0.5) * NS;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj, q = jj * W + ii; if ((!di && !dj) || ii < 0 || jj < 0 || ii >= W || jj >= D || blockLow[q]) continue;
      const X = (ii + 0.5) * NS, Z = (jj + 0.5) * NS, h = heightAt(ww, X, Z), len = di && dj ? SQ2 : 1, a = walk(ww, x, z, top[m], X, Z, BODY_R), b = walk(ww, X, Z, h, x, z, BODY_R);
      if (a != null && Math.abs(a - h) < 0.1) add(N + m, q, len); if (b != null && Math.abs(b - top[m]) < 0.1) add(q, N + m, len);
    }
  });
}
function linkGaps(nav) {
  const { ww, W, D, block, blockLow } = nav, N = W * D, FW = W * 4 + 1;
  // つながった升目のかたまりに番号を付ける（いちばん大きい物が、ふつうの所）。C: 番号 → 升目の並び cells の始めと終わり
  const comp = nav.comp = new Int16Array(N), cells = new Int32Array(N), C = [[0, 0]];
  let e = 0, main = 0;
  for (let s = 0; s < N; s++) {
    if (block[s] || comp[s]) continue;
    const n = C.length, s0 = e; comp[s] = n; cells[e++] = s;
    for (let q = s0; q < e; q++) {
      const k = cells[q], i = k % W, j = (k - i) / W;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= D) continue;
        const m = jj * W + ii; if (block[m] || comp[m] || (di && dj && (block[j * W + ii] || block[jj * W + i]))) continue;
        comp[m] = n; cells[e++] = m;
      }
    }
    C.push([s0, e]); if (e - s0 > C[main][1] - C[main][0]) main = n;
  }
  nav.main = main; nav.links = []; nav.linkAt = new Int16Array(N).fill(-1);
  const deck = ww.ramps.filter(r => r.kind === 'bridge'), onDeck = nav.onDeck = (x, z) => deck.some(r => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);
  const add = (from, to, pts, c) => { nav.links.push({ from, to, c, pts, nx: nav.linkAt[from] }); nav.linkAt[from] = nav.links.length - 1; };
  // 細かい格子の点（番号 b*FW+a、場所 (a, b)*FS）を、縁の升目のまん中から広げる。どの点も、半径 GAP_R の体が当たらない所だけ
  //  （となりの点が両方とも空いていれば、斜めの間も、人の体 0.28m が通れる）
  const at = new Int32Array(60000), py = new Float32Array(60000), dep = new Int16Array(60000), up = new Int32Array(60000);
  for (let n = 1; n < C.length; n++) {
    if (n === main) continue;
    const mark = new Map(), got = []; let m = 0, far = 80; // mark: 点 → 1 使った・2 立てない。far: 40m まで。ふつうの所へ出たら、そこから 2.5m 先（少なくとも 6m）まで、ほかのすき間も探す
    const inner = new Set();
    for (let q = C[n][0]; q < C[n][1]; q++) {
      const k = cells[q], i = k % W, j = (k - i) / W; let ed = false;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (i + di < 0 || j + dj < 0 || i + di >= W || j + dj >= D || block[(j + dj) * W + i + di]) ed = true;
      if (!ed) { inner.add(k); continue; }
      const p = (j * 4 + 2) * FW + i * 4 + 2; mark.set(p, 1); at[m] = p; py[m] = heightAt(ww, (i * 4 + 2) * FS, (j * 4 + 2) * FS); dep[m] = 0; up[m++] = -1;
    }
    for (let q = 0; q < m && dep[q] < far && m < 59000; q++) {
      const a = at[q] % FW, b = (at[q] - a) / FW, y = py[q];
      for (let db = -1; db <= 1; db++) for (let da = -1; da <= 1; da++) {
        const aa = a + da, bb = b + db; if (aa < 0 || bb < 0 || aa >= W * 4 || bb >= D * 4) continue;
        const p = bb * FW + aa; if (mark.has(p)) continue;
        const x = aa * FS, z = bb * FS, c = (bb >> 2) * W + (aa >> 2), o = comp[c]; if (o === n && inner.has(c)) continue;
        let g = groundAt(ww, x, z, y + 0.2);
        if (g > -50 && bodyHits(ww, x, z, g, g + 1.8, GAP_R)) { mark.set(p, 2); continue; }
        if (Math.abs(g - y) > 0.3) g = walk(ww, a * FS, b * FS, y, x, z, BODY_R); // 坂か段: 細かく見る
        if (g == null) continue;
        mark.set(p, 1);
        if (!o || o === n) { at[m] = p; py[m] = g; dep[m] = dep[q] + 1; up[m++] = q; continue; }
        // 別のかたまりの升目へ着いた（橋の板の上と下は、升目では見分けられないので使わない）
        if (blockLow[c] || onDeck(x, z)) continue;
        if (o === main && far === 80) far = Math.max(12, dep[q] + 6);
        got.push({ o, c, q, p: [x, z, g] });
      }
    }
    const take = [];
    for (const v of got) {
      if (v.o !== main && v.o < n) continue; // 囲まれた所どうしは、番号の小さい方から 1 回だけ
      const T = take.filter(t => t.o === v.o); if (T.length >= 8 || T.some(t => Math.hypot(t.p[0] - v.p[0], t.p[1] - v.p[1]) < 6)) continue;
      take.push(v);
      const L = [v.p]; let f = 0; for (let k = v.q; k >= 0; k = up[k]) { const a = at[k] % FW, b = (at[k] - a) / FW; L.push([a * FS, b * FS, py[k]]); f = (b >> 2) * W + (a >> 2); }
      const P = pull(ww, L.reverse(), GAP_R); let len = 0; for (let i = 1; i < P.length; i++) len += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      add(f, v.c, P, len / NS * 2.5 + 1); add(v.c, f, P.slice().reverse(), len / NS * 2.5 + 1);
    }
  }
}
// 足の高さ y の人がいる所の番号（橋の板の上なら板の上の番号）。ふさがりなら -1。y が分からなければ、橋の所では板の上
function nodeAt(nav, x, z, y) {
  const c = navCellOf(nav, x, z); if (c < 0) return -1; const u = nav.up[c];
  if (CARS && nav.near[c]) { const [X, Z] = navCenter(nav, c); if (lineHitsCar(x, z, X, Z, 0.24)) return -1; } // 升目のまん中との間に車がある
  if (u && (y == null || y > nav.top[u - nav.N] - 0.9)) return nav.block[c] ? -1 : u;
  if (y != null && nav.onDeck(x, z) && !u && y > heightAt(nav.ww, x, z) + 1) return -1; // 板のふち（升目のまん中は板の外）
  return nav.blockLow[c] ? -1 : c;
}
// 升目が「ふさがり」の所（塀ぎわ・細い路地・戸口）から、歩いて行ける、いちばん近い通れる升目へ。戻り値: { c: その番号, pts: 通る点 }。なければ null。
//  (gx, gz): 道の反対の端。いちばん近い升目の 2 倍の遠さまで見て、そちらへ近い方を選ぶ。goal: 升目より先に、歩いて (gx, gz) へ着いたら { pts, goal: true }（gy: 行き先の足の高さ。橋の上と下を取り違えない）。
//  not: この回（nav.gen）に調べ終えた升目には着かない（車と塀に囲まれた升目から出る時）
//  前は、まっすぐの近さで選んでいて、塀の向こうの升目のことがあった（塀を押し続ける）
const FR = 40, FN = FR * 2 + 1, fy = new Float32Array(FN * FN), fs = new Uint8Array(FN * FN); // まわり 20m までの点: 足の高さと、0 まだ・1 使った・2 立てない・3 立てる
function toOpen(nav, x0, z0, y0, gx, gz, goal, cap, gy = null, not = 0) {
  const o = toOpenBy(FS, nav, x0, z0, y0, gx, gz, goal, cap, gy, not); if (o || !CARS || !nav.near[navCellOf(nav, x0, z0)]) return o;
  const n = nav.lastFine, p = toOpenBy(FS / 2, nav, x0, z0, y0, gx, gz, goal, cap, gy, not); nav.lastFine += n; return p; // 車のそばの、せまい間: もっと細かく、いる所から測った点で
}
function toOpenBy(FS, nav, x0, z0, y0, gx, gz, goal, cap, gy, not) {
  nav.lastFine = 0; const { ww } = nav, u0 = nav.up[navCellOf(nav, x0, z0)], ox = (FS < 0.5 ? x0 : Math.round(x0 / FS) * FS) - FR * FS, oz = (FS < 0.5 ? z0 : Math.round(z0 / FS) * FS) - FR * FS, Q = [[x0, z0, groundAt(ww, x0, z0, y0 ?? (u0 ? nav.top[u0 - nav.N] : heightAt(ww, x0, z0))), -1, 0]], got = new Map();
  const tall = goal && ceilAt(ww, x0, z0, Q[0][2]) - Q[0][2] < 1.82 ? 0.6 : 1.8; // 橋の端の下など、はって入った低い所からは、はって出る
  fs.fill(0); let end = 1e9, q = 0;
  // 点 (a, b) に、足の高さ y の所から立てるか
  const at = (a, b, y) => {
    if (a < 0 || b < 0 || a >= FN || b >= FN) return 0; const p = b * FN + a; if (fs[p]) return fs[p] === 2 ? 0 : 1;
    const x = ox + a * FS, z = oz + b * FS, g = groundAt(ww, x, z, y + 0.2); if (g < y - 0.6) return 0; // 高さの違う所は、ほかの点から見直す
    fs[p] = bodyHits(ww, x, z, g, g + tall, BODY_R) || hitsCar(x, z, BODY_R) ? 2 : 3; fy[p] = g; return fs[p] === 2 ? 0 : 1;
  };
  for (; q < Q.length && q < cap && Q[q][4] < end; q++) {
    const [x, z, y, , d] = Q[q];
    if (goal && Math.hypot(gx - x, gz - z) < 0.8) { const e = walk(ww, x, z, y, gx, gz, BODY_R, tall); if (e != null && (gy == null || Math.abs(e - gy) < 1.2)) { got.clear(); got.set(-1, [q, 0, [gx, gz, e]]); break; } }
    const n = q ? nodeAt(nav, x, z, y) : -1; if (n >= 0 && !(not && nav.closed[n] === not)) { if (!got.has(n)) got.set(n, [q, d * FS + Math.hypot(gx - x, gz - z)]); end = Math.min(end, d * 2 + 3); continue; }
    const a = Math.round((x - ox) / FS), b = Math.round((z - oz) / FS), take = (aa, bb) => {
      if (!at(aa, bb, y)) return; const p = bb * FN + aa; if (fs[p] === 1) return; const h = fy[p], X = ox + aa * FS, Z = oz + bb * FS;
      if (upThrough(ww, x, z, y, X, Z, h)) return;
      if ((!q || Math.abs(h - y) > 0.3) && walk(ww, x, z, y, X, Z, BODY_R, tall) == null) return;
      fs[p] = 1; Q.push([X, Z, h, q, d + 1]);
    };
    if (!q) take(a, b);
    take(a + 1, b); take(a - 1, b); take(a, b + 1); take(a, b - 1);
    // 斜めは、両わきの点にも立てる時だけ
    for (const da of [1, -1]) for (const db of [1, -1]) if (!q || (at(a + da, b, y) && at(a, b + db, y))) take(a + da, b + db);
  }
  nav.lastFine = q; let k = null; for (const [c, g] of got) if (!k || g[1] < k[1][1]) k = [c, g];
  if (!k) return null;
  const L = k[1][2] ? [k[1][2]] : []; for (let m = k[1][0]; m >= 0; m = Q[m][3]) L.push(Q[m]);
  const pts = pull(ww, L.reverse(), BODY_R, tall).slice(1); return k[0] < 0 ? { pts, goal: true } : { c: k[0], pts };
}
export const navCellOf = (nav, x, z) => { const i = Math.floor(x / NS), j = Math.floor(z / NS); return i < 0 || j < 0 || i >= nav.W || j >= nav.D ? -1 : j * nav.W + i; };
export const navCenter = (nav, k) => [(k % nav.W + 0.5) * NS, (Math.floor(k / nav.W) + 0.5) * NS];
// いちばん近い通れる所の番号（r マスまで）。橋の板の下にいる人は、地面の升目から。not: toOpen と同じ
function nearNode(nav, x, z, y, r, not = 0) {
  const { W, D, N, up, top, block, blockLow } = nav, ci = Math.floor(x / NS), cj = Math.floor(z / NS), c = navCellOf(nav, x, z), u = c < 0 ? 0 : up[c], low = u && y != null && y <= top[u - N] - 0.9;
  for (let s = 0; s <= r; s++) for (let dj = -s; dj <= s; dj++) for (let di = -s; di <= s; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== s) continue;
    const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= W || j >= D) continue;
    const k = j * W + i, deck = up[k] && !low, n = deck ? up[k] : k; if (!(deck ? block : blockLow)[k] && !(not && nav.closed[n] === not)) return n;
  }
  return -1;
}

// A*。戻り値: 点の列 [[x,z], ...]（短縮ずみ）。届かなければ一番近づける所まで。max: 展開の上限
// sy・ty: 始めと終わりの足の高さ（分かる時。分からなければ地面。橋の所では板の上）。cars: よけて歩く、止まっている車（hideCars）
export function findWarPath(nav, sx, sz, tx, tz, max = 24000, sy = null, ty = null, cars = null) {
  const hid = cars && cars.length ? hideCars(nav, cars) : null; if (hid) CARS = cars;
  try { return search(nav, sx, sz, tx, tz, max, sy, ty); } finally { if (hid) showCars(nav, hid); CARS = null; }
}
function search(nav, sx, sz, tx, tz, max, sy, ty) {
  nav.lastExp = 0;
  // 行き先が、止まっている車の下になっている（前に選んだ物陰に戦車が止まった、など）: 車の、こちら側のわきへ。前は、着けない所を、毎回いちばん長く探していた
  //  ふちから 1m までなら、そのふちの外へ（12-27。★21）: 車体のふちにかかって倒れた人や箱へ、車の反対側から近づいて、手が届かないまま立っていた
  if (CARS) for (const c of CARS) if (inCar(c, tx, tz, 0.05)) {
    const on = (x, z) => [(x - c.x) * c.fz - (z - c.z) * c.fx, (x - c.x) * c.fx + (z - c.z) * c.fz], [a, b] = on(tx, tz), da = c.hw - Math.abs(a), db = c.hl - Math.abs(b), H = c.hw + 0.5, K = c.hl + 0.5; let [u, v] = on(sx, sz);
    if (Math.min(da, db) < 1) { u = a; v = b; if (da <= db) u = a < 0 ? -H : H; else v = b < 0 ? -K : K; }
    u = Math.max(-H, Math.min(H, u)); v = Math.max(-K, Math.min(K, v));
    tx = c.x + u * c.fz + v * c.fx; tz = c.z - u * c.fx + v * c.fz; break;
  }
  let s = nodeAt(nav, sx, sz, sy), t = nodeAt(nav, tx, tz, ty), pre = null, post = null, fine = 0;
  // 始めと終わりが「ふさがり」の升目（塀ぎわ・すき間の中・戸口）なら、そこから歩いて行ける升目へ（toOpen）。見つからなければ、前と同じ、まっすぐで近い升目
  if (t < 0) {
    const o = toOpen(nav, tx, tz, ty, sx, sz, false, 500); fine += nav.lastFine;
    if (o) { t = o.c; post = o.pts.reverse(); post.push([tx, tz]); } else t = nearNode(nav, tx, tz, ty, 8);
  }
  if (s < 0) {
    const u = nav.up[navCellOf(nav, tx, tz)], o = toOpen(nav, sx, sz, sy, tx, tz, true, 900, ty ?? (u ? nav.top[u - nav.N] : null)); fine += nav.lastFine;
    if (o && o.goal) { nav.lastExp = fine * 10; return o.pts; }
    if (o) { s = o.c; pre = o.pts; } else s = nearNode(nav, sx, sz, sy, 4);
  }
  nav.lastExp = fine * 10; // 細かい所を 1 つ調べる重さは、升目の約 10 個分
  if (s < 0 || t < 0) return null;
  const { W, D, N, block, blockLow, up, dn, steps, stepAt, comp, main, links, linkAt, cost, near, g, from, seen, closed, heap, hf } = nav, cell = (k) => (k < N ? k : dn[k - N]);
  // 升目のまん中の点。車のそばでは、2m ではなく 0.8m まで寄ってから次へ（角を大きく切ると、車に当たる）
  const mid = (n) => { const c = cell(n), p = navCenter(nav, c); return CARS && near[c] ? [p[0], p[1], 0, 0.8] : p; };
  if (s === t) return [...(pre || []), ...(CARS && near[cell(s)] ? [mid(s)] : []), ...(post || [[tx, tz]])];
  let gen, tc, ti, tj; const aim = () => { const c = cell(t); tc = comp[c]; ti = c % W; tj = Math.floor(c / W); }; aim();
  const hOf = (n) => { const k = n < N ? n : dn[n - N], dx = Math.abs(k % W - ti), dz = Math.abs(Math.floor(k / W) - tj); return (dx + dz + (SQ2 - 2) * Math.min(dx, dz)) * 1.05; };
  let n = 0;
  const push = (k, f) => { let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = k; hf[i] = f; };
  const pop = () => { const top = heap[0]; const k = heap[--n], f = hf[n]; let i = 0; while (true) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; } heap[i] = k; hf[i] = f; return top; };
  let best, exp = 0;
  // s0 から t0 まで（lim 個まで）調べる。keep: 前の回に調べ終えた所も覚えておく。戻り値: 行ける所を全部調べ終えたか
  const run = (s0, t0, lim, keep = false) => {
    if (!keep) gen = ++nav.gen; n = 0; seen[s0] = gen; g[s0] = 0; from[s0] = -1; push(s0, hOf(s0)); best = s0;
    let bestH = hOf(s0); lim += exp;
    while (n > 0 && exp < lim) {
      const k = pop();
      if (closed[k] === gen) continue;
      closed[k] = gen; exp++;
      if (k === t0) { best = t0; return false; }
      const hk = hOf(k); if (hk < bestH) { bestH = hk; best = k; }
      const deck = k >= N, B = deck ? block : blockLow, c = deck ? dn[k - N] : k, i = c % W, j = (c - i) / W;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= D) continue;
        const qc = jj * W + ii, q = deck ? up[qc] : qc; if (B[qc] || (deck && !q) || closed[q] === gen) continue;
        const e1 = j * W + ii, e2 = jj * W + i; if (di && dj && ((B[e1] && near[e1] !== 2) || (B[e2] && near[e2] !== 2))) continue; // 角を切らない（車の角は、次の行で）
        if (CARS && (near[c] || near[qc]) && lineHitsCar((i + 0.5) * NS, (j + 0.5) * NS, (ii + 0.5) * NS, (jj + 0.5) * NS)) continue;
        const ng = g[k] + (di && dj ? SQ2 : 1) * cost[qc];
        if (seen[q] === gen && ng >= g[q]) continue;
        seen[q] = gen; g[q] = ng; from[q] = k; push(q, ng + hOf(q));
      }
      // 橋の板への乗り降り
      for (let l = stepAt[k]; l >= 0; l = steps[l].nx) {
        const q = steps[l].to, qc = cell(q); if ((q < N ? blockLow : block)[qc] || closed[q] === gen) continue;
        const ng = g[k] + steps[l].c * cost[qc]; if (seen[q] === gen && ng >= g[q]) continue;
        seen[q] = gen; g[q] = ng; from[q] = k; push(q, ng + hOf(q));
      }
      // 抜け道: ふつうの所へ出る時と、行き先のある囲まれた所へ入る時だけ
      if (!deck) for (let l = linkAt[k]; l >= 0; l = links[l].nx) {
        const q = links[l].to; if (blockLow[q] || closed[q] === gen || (comp[q] !== main && comp[q] !== tc) || (CARS && ptsHitCar(links[l].pts))) continue;
        const ng = g[k] + links[l].c; if (seen[q] === gen && ng >= g[q]) continue;
        seen[q] = gen; g[q] = ng; from[q] = -2 - l; push(q, ng + hOf(q));
      }
    }
    return n === 0;
  };
  // 車と塀の間などで、升目が囲まれている時は、細かい点で囲みの外の升目までつなぐ（行き先も、始めも）。
  //  体も通れない所（車 2 台と家の角の間など）が行き先なら、囲みのすぐ外まで。前は、着けない所を、毎回いちばん長く探していた
  if (CARS && hitsCar(...navCenter(nav, cell(t)), 8) && run(t, -1, 200)) for (let i = 0, fine = true; i < 8 && closed[s] !== gen; i++) {
    const o = fine ? toOpen(nav, tx, tz, ty, sx, sz, false, 500, null, gen) : null; if (fine) exp += nav.lastFine * 10; if (!o) fine = false;
    const k = o ? o.c : nearNode(nav, tx, tz, ty, 12, gen); if (k < 0) break; if (run(k, -1, 200, true) && closed[s] !== gen) continue; // そこも囲まれている
    t = k; if (o) { post = o.pts.reverse(); post.push([tx, tz]); } else { [tx, tz] = navCenter(nav, cell(k)); post = null; } aim(); break;
  }
  //  いる所も同じ。着いた升目がまた囲まれていれば、その外の升目まで（8 回まで。12-27。★21）: 前は 2 回目でやめて、いる所で終わる道を返し、
  //   戦車と柵の間などで、歩く操作も出さないまま 20 秒より長く立っていることがあった
  if (s !== t && run(s, t, max) && CARS && best !== t) for (let i = 0; i < 8; i++) {
    const u = up[navCellOf(nav, tx, tz)], o = toOpen(nav, sx, sz, sy, tx, tz, true, 900, ty ?? (u ? nav.top[u - N] : null), gen); exp += nav.lastFine * 10;
    if (o && o.goal) { nav.lastExp += exp; return o.pts; } if (!o) break;
    s = o.c; pre = o.pts; if (!run(s, t, max, true) || best === t) break;
  }
  nav.lastExp += exp; // 調べたマスの数（ai.js が 1 ステップの予算から引く）
  if (s === t) return [...(pre || []), ...(CARS && near[cell(s)] ? [mid(s)] : []), ...(post || [[tx, tz]])];
  // 道をたどる（via: その升目へ入った抜け道。なければ -1）
  const cells = [], via = [];
  for (let k = best; k >= 0 && cells.length < 5000;) { const f = from[k]; cells.push(k); via.push(f <= -2 ? -2 - f : -1); k = f <= -2 ? links[-2 - f].from : f; }
  cells.reverse(); via.reverse();
  // 短縮: 見通せる（間のマスが通れる）間は飛ばす。抜け道は、すき間の点をそのまま通る
  const pts = pre || [];
  if (CARS && near[cell(cells[0])] && cells.length > 1) { const p = pts.length ? pts[pts.length - 1] : [sx, sz], q = navCenter(nav, cell(cells[1])); if (lineHitsCar(p[0], p[1], q[0], q[1])) pts.push(mid(cells[0])); }
  let a = 0;
  while (a < cells.length - 1) {
    if (via[a + 1] >= 0) { pts.push(...links[via[a + 1]].pts); a++; continue; }
    let b = a + 1; while (b < cells.length - 1 && b < a + 40 && via[b + 1] < 0) b++;
    while (b > a + 1 && !lineOpen(nav, cells[a], cells[b])) b--;
    pts.push(mid(cells[b]));
    a = b;
  }
  if (best === t) { if (post) pts.push(...post); else pts.push([tx, tz]); }
  return pts.length ? pts : [mid(best)];
}
// 2つの所（番号）の間がまっすぐ通れるか（太さ1マス）。橋の板へは、乗り降りできる所でだけ移る
export function lineOpen(nav, a, b) {
  const { W, N, block, blockLow, up, dn, steps, stepAt, cost } = nav, ca = a < N ? a : dn[a - N], cb = b < N ? b : dn[b - N]; let n = a;
  let x0 = ca % W, y0 = Math.floor(ca / W); const x1 = cb % W, y1 = Math.floor(cb / W);
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, guard = 0;
  while (guard++ < 400) {
    const c = y0 * W + x0;
    if (c !== (n < N ? n : dn[n - N])) { let m = -1; for (let l = stepAt[n]; l >= 0; l = steps[l].nx) { const q = steps[l].to; if ((q < N ? q : dn[q - N]) === c && (n < N || !up[c])) m = q; } n = m >= 0 ? m : n < N ? c : up[c] || -1; if (n < 0) return false; }
    if ((n < N ? blockLow : block)[c] || cost[c] > 2) return false;
    if (x0 === x1 && y0 === y1) return n === b;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return false;
}
