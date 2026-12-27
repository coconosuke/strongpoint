// ボットの運転（第4段階 作業6.10）: 乗り物の通れる地図・道探し・道に沿ったハンドルとアクセル
//  地図: 1m のマスごとに物までの距離（車の幅が入るか）、2m のマスごとに地面の傾き・水の深さ・道路からの距離。試合の始めに 1 回作る（壊れる前の地図で。state.js と同じ）
//   倒せる物（柵・木箱・柱など）は、車の重さごとに通れる物として見る（vehicles.js の breakNeed）
//  道探し: A*。長い道は何こまかに分けて、1 度に 1 台ずつ（S.m.vq の先頭から）
//  運転: 道の先の点へ向けてハンドルを切り、曲がりの強さと狭さで速さを決める。前の車はよけるか待つ。止められたら下がって向きを変え、だめなら別の道
import { heightAt, probeHits } from './world.js';
import { VEH, FORD, breakNeed, breakNeedCyl, vehMass, toLocal, waterUnder } from './vehicles.js';
import { foeBase } from './base.js';

const SQ2 = Math.SQRT2, CU = 0.05, F2 = 2; // CU: 距離の刻み（m）・F2: 地面のマス（m）
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// 車の重さの組と、走りながら倒せる物の強さ（走る速さ 3〜7m/s × 重さより少し下）: バギー・LUV と AMV・装甲車・戦車
//  戦車も、土のう（220）とコンクリートの柵（250〜300）はよける（勢いがないと倒せず、止まった所からでは進めなくなる）
const CAP = [0, 12, 45, 130];
// 道を決める時の、物の強さ: 鉄やコンクリートの手すり（橋の欄干）は、戦車でも通らない（落ちる）。太い木も（倒した幹に止められることがある）
//  止めてある車は、戦車だけ、平らな所の物をつぶして通る（坂では、つぶした後の車体に乗り上げられない）
const flat = (w, b) => { const h = [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].map(([x, z]) => heightAt(w, x, z)); return Math.max(...h) - Math.min(...h) < 0.2; };
const planNeed = (w, b) => b.kind === 'rail' && breakNeed(b) > 10 ? Infinity : b.kind === 'car' && flat(w, b) ? breakNeed(b, 46) : breakNeed(b), planCyl = (c) => { const n = breakNeedCyl(c); return !c.col && n > 40 ? Infinity : n; };
const classOf = (type) => { const D = VEH[type]; return D.tank ? 3 : D.apc ? 2 : D.small ? 0 : 1; };
// 傾きと水の「入れない所」の組: バギー・LUV・ほかの車（浮く装甲車も、橋と浅瀬を渡る。泳いで渡るのは第5段階）
const hazOf = (type) => FORD[type] < 0.6 ? 0 : FORD[type] < 1 ? 1 : 2;
const DEEP = [0.35, 0.62, 1.0], STEEP = 0.5;

// ---- 地図（戦場の範囲だけ）。x0・z0: 左上、W・D: 1m のマスの数、W2・D2: 2m のマスの数
export function vehGround(S, w) {
  const R = S.m.rect, key = R.join(',');
  if (w._vg2 && w._vg2.key === key) return w._vg2;
  const x0 = Math.floor(R[0]), z0 = Math.floor(R[1]), W = Math.ceil((R[2] - x0) / F2) * F2, D = Math.ceil((R[3] - z0) / F2) * F2, N = W * D, W2 = W / F2, D2 = D / F2, N2 = W2 * D2;
  const clr = CAP.map(() => new Uint8Array(N).fill(255)), dep = new Uint8Array(N2), slp = new Uint8Array(N2), road = new Uint8Array(N2), deck = new Uint8Array(N2), gx = new Int8Array(N2), gz = new Int8Array(N2), haz = DEEP.map(() => new Uint8Array(N2).fill(4));
  const BR = w.ramps.filter(r => r.kind === 'bridge'), onDeck = (x, z) => BR.find(r => x >= r.x0 - 0.5 && x <= r.x1 + 0.5 && z >= r.z0 && z <= r.z1);
  for (const r of BR) for (let j = Math.floor((r.z0 - z0) / F2); j <= Math.floor((r.z1 - 0.01 - z0) / F2); j++) for (let i = Math.floor((r.x0 - x0) / F2); i <= Math.floor((r.x1 - x0) / F2); i++) if (i >= 0 && j >= 0 && i < W2 && j < D2) deck[j * W2 + i] = 1;
  // 物までの距離（マスの真ん中から。4m まで）
  const RR = 4, stamp = (a0, c0, a1, c1, need, r = 0) => {
    const i0 = Math.max(0, Math.floor(a0 - RR - r - x0)), i1 = Math.min(W - 1, Math.floor(a1 + RR + r - x0)), j0 = Math.max(0, Math.floor(c0 - RR - r - z0)), j1 = Math.min(D - 1, Math.floor(c1 + RR + r - z0)); let cs = 0; while (cs < CAP.length && need > CAP[cs]) cs++;
    for (let j = j0; j <= j1; j++) { const z = z0 + j + 0.5, dz = Math.max(c0 - z, 0, z - c1); for (let i = i0; i <= i1; i++) {
      const x = x0 + i + 0.5, dx = Math.max(a0 - x, 0, x - a1), d2 = dx * dx + dz * dz; if (d2 > (RR + r) * (RR + r)) continue;
      const v = Math.min(254, Math.max(0, Math.round((Math.sqrt(d2) - r) / CU))), k = j * W + i; for (let c = 0; c < cs; c++) if (v < clr[c][k]) clr[c][k] = v;
    } }
  };
  const inBld = (x, z) => { for (const b of w.blds || []) if (x > b.rect[0] && x < b.rect[2] && z > b.rect[1] && z < b.rect[3]) return true; return false; };
  for (const b of w.blds || []) stamp(b.rect[0] - 0.4, b.rect[1] - 0.4, b.rect[2] + 0.4, b.rect[3] + 0.4, Infinity); // 0.4: 柱や窓枠の出っ張り
  for (const b of w.boxes) {
    if (!b.alive || b.x1 < R[0] - 5 || b.x0 > R[2] + 5 || b.z1 < R[1] - 5 || b.z0 > R[3] + 5) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, r = onDeck(cx, cz), g = r ? deckTop(w, cx, cz) : heightAt(w, cx, cz);
    if (b.y1 - g <= 0.55 || b.y0 - g > 2.6 || (!r && inBld(cx, cz))) continue;
    stamp(b.x0, b.z0, b.x1, b.z1, planNeed(w, b));
  }
  for (const c of w.cyls) { if (!c.alive || c.x < R[0] - 5 || c.x > R[2] + 5 || c.z < R[1] - 5 || c.z > R[3] + 5 || onDeck(c.x, c.z) || inBld(c.x, c.z)) continue; const g = heightAt(w, c.x, c.z); if (c.y1 - g <= 0.55 || c.y0 - g > 2.6) continue; stamp(c.x, c.z, c.x, c.z, planCyl(c), c.r); }
  // 傾き・水・道路
  for (let j = 0; j < D2; j++) for (let i = 0; i < W2; i++) {
    const k = j * W2 + i, x = x0 + (i + 0.5) * F2, z = z0 + (j + 0.5) * F2;
    road[k] = Math.min(255, Math.round((w.roadDist ? w.roadDist(x, z) : 20) * 10));
    if (deck[k]) continue;
    const sx = (heightAt(w, x + 2, z) - heightAt(w, x - 2, z)) / 4, sz = (heightAt(w, x, z + 2) - heightAt(w, x, z - 2)) / 4; slp[k] = Math.min(255, Math.round(Math.max(Math.abs(sx), Math.abs(sz)) * 100)); gx[k] = clamp(Math.round(sx * 100), -127, 127); gz[k] = clamp(Math.round(sz * 100), -127, 127);
    const wl = w.waterAt ? w.waterAt(x, z) : null; if (wl != null) dep[k] = Math.min(255, Math.round((wl - heightAt(w, x, z)) / CU));
  }
  // 入れない所（急な坂・深い水）までの 2m のマスの数（3 まで）。縁のマスからだけ広げる
  for (let h = 0; h < DEEP.length; h++) {
    const H = haz[h], bad = (k) => !deck[k] && (slp[k] > STEEP * 100 || dep[k] * CU > DEEP[h]);
    for (let j = 0; j < D2; j++) for (let i = 0; i < W2; i++) {
      const k = j * W2 + i; if (!bad(k)) continue; H[k] = 0;
      if (i > 0 && i < W2 - 1 && j > 0 && j < D2 - 1 && bad(k - 1) && bad(k + 1) && bad(k - W2) && bad(k + W2)) continue;
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W2 || jj >= D2) continue; const q = jj * W2 + ii, d = Math.max(Math.abs(di), Math.abs(dj)); if (d < H[q]) H[q] = d; }
    }
  }
  return (w._vg2 = { key, x0, z0, W, D, N, W2, D2, rect: R.slice(), clr, dep, slp, gx, gz, road, deck, haz, memo: new Map() });
}
const deckTop = (w, x, z) => { for (const r of w.ramps) if (r.kind === 'bridge' && x >= r.x0 - 0.5 && x <= r.x1 + 0.5 && z >= r.z0 && z <= r.z1) { const k = clamp((x - r.x0) / (r.x1 - r.x0), 0, 1); return r.dir === 'w' ? r.y1 + (r.y0 - r.y1) * k : r.y0 + (r.y1 - r.y0) * k; } return heightAt(w, x, z); };
// 車の種類ごとの見方: hw 幅の半分・clr その重さで倒せない物までの距離・all 全部の物までの距離・haz 入れない所までのマス
function viewOf(S, w, type) { const g = vehGround(S, w), h = hazOf(type); const hw = VEH[type].W / 2, c = classOf(type), key = c * 100 + h * 10 + hw; let memo = g.memo.get(key); if (!memo) g.memo.set(key, memo = new Uint8Array(g.N)); return { g, hw, clr: g.clr[c], all: g.clr[0], haz: g.haz[h], memo }; }
// 1 マスの通りにくさ（1 が道路の真ん中。通れなければ 0）
function costOf(m, i, j) {
  const g = m.g; if (i < 5 || j < 5 || i >= g.W - 5 || j >= g.D - 5) return 0;
  const k = j * g.W + i, c = m.clr[k] * CU; if (c < m.hw - 0.05) return 0;
  const k2 = (j >> 1) * g.W2 + (i >> 1), dk = g.deck[k2], hz = dk ? 4 : m.haz[k2]; if (!hz) return 0;
  const rd = g.road[k2]; let q = rd < 35 ? 1 : rd < 60 ? 1.5 : 2.4;
  if (c < m.hw + 0.35) q *= 4; else if (c < m.hw + 0.8) q *= 2; else if (c < m.hw + 1.4) q *= 1.25;
  if (hz === 1) q *= 4; else if (hz === 2) q *= 1.8;
  if (!dk) { const s = g.slp[k2]; if (s > 16) q *= 1 + (s - 16) * 0.14; if (g.dep[k2] > 1) q *= 2; }
  if (m.all[k] * CU < m.hw && c >= m.hw) q += 2; // 倒して通る物がある
  return q;
}
// 覚えてある通りにくさ（8 分の 1 刻み。255: 通れない・0: まだ計算していない）
function costK(m, k, i, j) { let v = m.memo[k]; if (!v) { const q = costOf(m, i, j); v = m.memo[k] = q ? Math.min(254, Math.max(1, Math.round(q * 8))) : 255; } return v; }
const cellAt = (g, x, z) => { const i = Math.floor(x - g.x0), j = Math.floor(z - g.z0); return i < 0 || j < 0 || i >= g.W || j >= g.D ? -1 : j * g.W + i; };
const cell2 = (g, k) => ((Math.floor(k / g.W)) >> 1) * g.W2 + ((k % g.W) >> 1);
const clrAt = (m, k) => k < 0 ? 0 : m.clr[k] * CU;
function openNear(m, x, z, r) {
  const g = m.g, ci = Math.floor(x - g.x0), cj = Math.floor(z - g.z0); let b = -1, bd = 1e9;
  for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const c = costOf(m, ci + di, cj + dj); if (!c) continue; const d = Math.hypot(di, dj) + Math.min(5, c) * 0.4; if (d < bd) { bd = d; b = (cj + dj) * g.W + ci + di; } }
  return b;
}

// ---- 道探し（何こまかに分ける）
//  願い q { id 頼んだ人, n 番号, type, team, key 行き先の名前（着けない所を覚える）, s: [x, z], t: [x, z], gr 着く所の広さ（m）, av よけたい所 [[x, z, 半径, 重さ]],
//    car 頼んだ時に止まっていた車の円 [[x, z, 半径]]（ほかに道がなければ通る形にする）, nb 橋で終わらない, exp 調べたマスの数 }
//  計算の途中（live）は試合の状態に入れない。保存から戻した時は、同じ願いを exp マスまで調べ直す
const VSTEP = 1500, VMAX = 160000; // 1 こまに調べるマス・1 本の上限
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], HK = 1.2, HEAP = 400000; // HK: 残りの見積もりを少し強めに（道はほとんど変わらず、調べるマスが減る）
function open(S, w, q) {
  const m = viewOf(S, w, q.type), g = m.g;
  const A = w._vs && w._vs.N === g.N ? w._vs : (w._vs = { N: g.N, g: new Float32Array(g.N), from: new Uint8Array(g.N), seen: new Uint16Array(g.N), shut: new Uint16Array(g.N), gen: 0, heap: new Int32Array(HEAP), hf: new Float32Array(HEAP) });
  if (++A.gen > 65000) { A.gen = 1; A.seen.fill(0); A.shut.fill(0); }
  const ok = (k) => k >= 0 && costOf(m, k % g.W, Math.floor(k / g.W)) > 0;
  let s = cellAt(g, q.s[0], q.s[1]), t = cellAt(g, q.t[0], q.t[1]);
  if (!ok(s)) s = openNear(m, q.s[0], q.s[1], 10);
  if (!q.gr && !ok(t)) t = openNear(m, q.t[0], q.t[1], 14);
  const L = { A, m, q, owner: S.m, n: 0, exp: 0, s, t, gen: A.gen, done: null };
  if (s < 0 || t < 0) { L.done = 'none'; return L; }
  L.ti = t % g.W; L.tj = (t - L.ti) / g.W; L.gr = q.gr || 0;
  L.bk = s; L.bh = L.h0 = Math.hypot(s % g.W - L.ti, Math.floor(s / g.W) - L.tj);
  A.seen[s] = L.gen; A.g[s] = 0; A.from[s] = 8; push(L, s, 0);
  return L;
}
function push(L, k, f) { const { heap, hf } = L.A; if (L.n >= HEAP) return; let i = L.n++; while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; heap[i] = heap[p]; hf[i] = hf[p]; i = p; } heap[i] = k; hf[i] = f; }
function pop(L) { const { heap, hf } = L.A, top = heap[0], k = heap[--L.n], f = hf[L.n], n = L.n; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= f) break; heap[i] = heap[c]; hf[i] = hf[c]; i = c; } heap[i] = k; hf[i] = f; return top; }
function run(S, L, max) {
  const { A, m, q, ti, tj, gr, gen } = L, { g, from, seen, shut } = A, G = m.g, W = G.W, need = (m.hw + 0.5) / CU, clr = m.clr, HK8 = HK * 8;
  // よけたい所は、16m の大きなマスに印をつけて、印のある所だけ細かく見る
  const av = (q.av || []).concat((S.m.tight || {})[q.type] || [], (q.car || []).map(c => [c[0], c[1], c[2] + m.hw, 60])), CW = (W >> 4) + 1; let mask = null; if (av.length) { mask = new Uint8Array(CW * ((G.D >> 4) + 1)); for (const o of av) for (let z = Math.max(0, (o[1] - o[2] - G.z0) >> 4); z <= Math.min(G.D >> 4, (o[1] + o[2] - G.z0) >> 4); z++) for (let x = Math.max(0, (o[0] - o[2] - G.x0) >> 4); x <= Math.min(CW - 1, (o[0] + o[2] - G.x0) >> 4); x++) mask[z * CW + x] = 1; }
  const lim = VEH[q.type].acc / 9.81 * (VEH[q.type].tracked ? 65 : 80); // 登れる坂（100 分の 1。車の力の 8 割まで。加速の弱い戦車は 6.5 割）。それより急な所は、下りと横だけ（じぐざぐに登る道も選ばない）
  // 敵の本陣（と 4m 外）には入らない
  const eh = foeBase(S, q.team, S.m.hq[1 - q.team][0], S.m.hq[1 - q.team][1]) ? S.m.hq[1 - q.team] : null; let er = 0, ei = 0, ej = 0; if (eh) { while (foeBase(S, q.team, eh[0] + er, eh[1])) er += 1; er = (er + 4) * (er + 4); ei = eh[0] - G.x0 - 0.5; ej = eh[1] - G.z0 - 0.5; }
  for (let c = 0; c < max && L.n > 0; c++) {
    const k = pop(L); if (shut[k] === gen) { c--; continue; }
    shut[k] = gen; L.exp++;
    const i = k % W, j = (k - i) / W, hd = Math.hypot(i - ti, j - tj); if (hd < L.bh && clr[k] >= need) { L.bh = hd; L.bk = k; }
    if (k === L.t || (gr && hd <= gr && clr[k] >= need)) { L.done = 'ok'; L.end = k; return; }
    for (let d = 0; d < 8; d++) {
      const ii = i + DX[d], jj = j + DZ[d], n = jj * W + ii; if (shut[n] === gen) continue;
      let cn = costK(m, n, ii, jj); if (cn === 255) continue;
      if (d > 3 && (costK(m, j * W + ii, ii, j) === 255 || costK(m, jj * W + i, i, jj) === 255)) continue;
      const k2 = (jj >> 1) * G.W2 + (ii >> 1);
      if (G.slp[k2] > 4) { const sx = G.gx[k2], sz = G.gz[k2], up = (sx * DX[d] + sz * DZ[d]) * (d > 3 ? 0.7071 : 1); if (up > 2 && sx * sx + sz * sz > lim * lim) continue; if (up > lim * 0.5) cn *= 1 + 4 * (up / lim - 0.5); }
      if (eh) { const a = ii - ei, b = jj - ej; if (a * a + b * b < er) continue; }
      if (mask && mask[(jj >> 4) * CW + (ii >> 4)]) { const x = G.x0 + ii + 0.5, z = G.z0 + jj + 0.5; for (const o of av) { const a = x - o[0], b = z - o[1]; if (a * a + b * b < o[2] * o[2]) cn += o[3] * 8; } }
      const ng = g[k] + (d > 3 ? SQ2 : 1) * cn;
      if (seen[n] === gen && ng >= g[n]) continue;
      seen[n] = gen; g[n] = ng; from[n] = d;
      const dx = Math.abs(ii - ti), dz = Math.abs(jj - tj); push(L, n, ng + Math.max(0, dx + dz + (SQ2 - 2) * Math.min(dx, dz) - gr) * HK8);
    }
  }
  if (L.n <= 0 || L.exp >= VMAX) L.done = L.done || 'none';
}
// 道を頼む。前の願いがあれば取り消す
export function askPath(S, q) { const L = S.m.vq || (S.m.vq = []); const o = L.findIndex(p => p.id === q.id); if (o >= 0) L.splice(o, 1); q.n = S.m.vqN = (S.m.vqN || 0) + 1; q.exp = 0; q.P = q.W = null; L.push(q); return q.n; }
// 切り返しを頼む（狭い所で向きが合わない・詰まった時）。道探しより先に、すぐ計算する
export function askMan(S, w, v, D, id) {
  const L = S.m.vq || (S.m.vq = []), o = L.findIndex(p => p.id === id && p.man); if (o >= 0) L.splice(o, 1);
  const P = D.path, i = D.i || 0, T = P.slice(i, i + 16).map(p => p.slice());
  const q = { id, man: 1, n: (S.m.vqN = (S.m.vqN || 0) + 1), type: v.type, s: [v.x, v.z, v.yaw], P: T, car: stoppedCars(S, v, true), th: 0 };
  L.unshift(q); return q.n;
}
// 毎こま: 先頭の願いを進める。終わったら [願い, 道（null: 道がない）] を返す
//  順に: マスの道（run）→ なだらかに（smooth）→ 狭い所を 1 つずつ、計算の上で走らせてみる（rehearse）→ 当たる所は、曲がりきれる道を細かく探す（thread）→
//   それでも当たる所は高くつく所に足して、初めから探し直す（9 回まで。車の種類ごとに覚え、同じ種類の次の車は初めからよける）
//  途中の道（P）と狭い所の一覧（W）は願いに書いておく（保存できるように）。1 こまにするのは、このうちの 1 つだけ
export function stepPaths(S, w, M, max = VSTEP) {
  const Q = S.m.vq; if (!Q || !Q.length) return null;
  const q = Q[0]; let L = M.vlive;
  if (q.man) {
    let T = M.man; if (!T || T.owner !== S.m || T.n !== q.n || T.exp !== q.th) { T = M.man = manOpen(S, w, q); T.owner = S.m; T.n = q.n; if (q.th > 0) manRun(T, q.th); }
    if (T.res === undefined) manRun(T, THREAD);
    q.th = T.exp; if (T.res === undefined && T.exp < MAN_MAX) return null;
    M.man = null; Q.shift(); return [q, T.res || null];
  }
  if (q.P) return check(S, w, M, q, Q);
  if (!L || L.owner !== S.m || L.q.n !== q.n || L.exp !== q.exp || L.A !== w._vs || L.gen !== w._vs.gen) { L = M.vlive = open(S, w, q); if (q.exp > 0 && !L.done) run(S, L, q.exp); }
  if (!L.done) run(S, L, max);
  q.exp = L.exp;
  if (!L.done) return null;
  M.vlive = null;
  // 着けない所（戦車の登れない丘など）: いちばん近づける所までの道にする。その場所を覚え、次からはそこへ探す（全部のマスを調べ直さない）
  if (L.done !== 'ok') {
    if (L.bk != null && L.bk !== L.s && L.bh < L.h0 * 0.7) { L.end = L.bk; q.part = Math.round(L.bh); if (q.key) (S.m.reach || (S.m.reach = {}))[q.key] = [L.m.g.x0 + L.bk % L.m.g.W + 0.5, L.m.g.z0 + Math.floor(L.bk / L.m.g.W) + 0.5]; }
    else { Q.shift(); return [q, null]; }
  }
  const g = L.m.g, P = []; let k = L.end, c = 0; for (; ;) { const d = L.A.from[k]; if (c++ % 2 === 0 || d === 8) P.push([g.x0 + k % g.W + 0.5, g.z0 + Math.floor(k / g.W) + 0.5]); if (d === 8) break; k -= DZ[d] * g.W + DX[d]; }
  P.reverse(); [q.P, q.E] = smooth(S, w, q.type, L.m, P, q.car); q.W = []; for (const [a, b] of q.E) q.W.push([a, b]); q.wi = q.th = q.ei = 0;
  return null;
}
// 種類 type の車が通れない所を覚える。同じ所（3m 以内）が続いたら、まわりへ 2m ずつ広げる（10m まで）
function markTight(S, type, x, z) {
  const T = S.m.tight || (S.m.tight = {}), K = T[type] || (T[type] = []), o = K.find(p => Math.hypot(p[0] - x, p[1] - z) < 3);
  if (o) { o[2] = Math.min(10, o[2] + 2); o[3] += 20; } else if (K.push([Math.round(x), Math.round(z), 4, 40]) > 24) K.shift();
}
const THREAD = 250, THREAD_MAX = 5000; // 細かく探す時の、1 こまに調べる数と上限
function check(S, w, M, q, Q) {
  const m = viewOf(S, w, q.type), W = q.W;
  if (q.ei < q.E.length) { stretch(S, w, q.type, m, q.P, q.E[q.ei][0], q.E[q.ei][1], q.car); q.ei++; return null; } // 狭い所を張り直す
  if (q.th) {
    let T = M.thr; if (!T || T.owner !== S.m || T.n !== q.n || T.wi !== q.wi || T.exp !== q.th - 1) { T = threadOpen(S, w, q.type, m, q.P, W[q.wi][0], W[q.wi][1], q.car); Object.assign(T, { owner: S.m, n: q.n, wi: q.wi }); if (q.th > 1) threadRun(T, q.th - 1); M.thr = T; }
    if (!T.res && T.res !== null) threadRun(T, THREAD);
    q.th = T.exp + 1; if (T.res === undefined && T.exp < THREAD_MAX) return null;
    M.thr = null; q.th = 0;
    // 見つかり、走らせても当たらなければ、そこだけ入れ替える
    if (T.res && !rehearse(S, w, q.type, m, T.res[0], W[q.wi][0], T.res[1], q.car)) { const d = T.res[0].length - q.P.length; q.P = T.res[0]; for (let k = q.wi + 1; k < W.length; k++) W[k] = [Math.max(W[k][0] + d, T.res[1]), W[k][1] + d]; q.wi++; return null; }
    const b = q.hit; q.hit = null;
    if (b[2]) { q.wi++; return null; } // 止まっている車でふさがっている: 覚えず、そのまま行く（着く頃にはいないことも多い。だめなら drivers.js が頼み直す）
    if ((q.re || 0) < 9) { markTight(S, q.type, b[0], b[1]); q.re = (q.re || 0) + 1; q.exp = 0; q.P = q.W = null; return null; }
    q.wi++; return null;
  }
  if (q.wi < W.length) { const b = rehearse(S, w, q.type, m, q.P, W[q.wi][0], W[q.wi][1], q.car); if (b) { q.hit = b; q.th = 1; } else q.wi++; return null; }
  Q.shift(); const P = q.P.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]); q.P = q.W = q.E = null;
  // 降ろす車（nb）は、橋の上と前後で終わらない: 橋の手前までにする（初めからそこにいる時は、そのまま渡る）
  if (q.nb && !nearDeck(w, P[0][0], P[0][1], BR_PAD)) { let n = P.length; while (n > 8 && nearDeck(w, P[n - 1][0], P[n - 1][1], BR_PAD)) n--; P.length = n; }
  return [q, P];
}
// 道 P の i0〜i1 番目のあたりを抜ける、曲がりきれる道（1.2m ずつ、まっすぐか左右へ曲がる動きをつなぐ。向きも覚えて探す）。戻り値: [新しい道, 入れ替えた所の終わりの番号]
function threadOpen(S, w, type, m, P, i0, i1, car = null) {
  const D = VEH[type], a = Math.max(0, i0 - 5), e = Math.min(P.length - 1, i1 + 5), T = { exp: 0, res: undefined, P, a, e };
  if (e - a < 4) { T.res = null; return T; }
  T.near = around(S, w, type, P, a, e, m.hw + 7, m.hw + 0.7, false, car).near;
  T.D = D; T.R = D.tracked ? 4 : D.wb / Math.tan(D.steer) * 1.1; T.gx = P[e][0]; T.gz = P[e][1]; T.gh = Math.atan2(P[e][0] - P[e - 2][0], P[e][1] - P[e - 2][1]);
  T.N = [{ x: P[a][0], z: P[a][1], h: Math.atan2(P[a + 2][0] - P[a][0], P[a + 2][1] - P[a][1]), g: 0, f: 0, p: -1, k: 0 }]; T.H = [0]; T.best = new Map(); T.shut = new Set();
  return T;
}
// 車体の円と物とのすき間（いちばん狭い所。0.1m より狭ければそこでやめる）
function gapAt(T, x, z, h) {
  const fx = Math.sin(h), fz = Math.cos(h); let g = 9;
  for (const [cz, r] of T.D.circ) {
    const X = x + fx * cz, Z = z + fz * cz, L = T.near(X, Z);
    for (const b of L[0]) { const dx = X - clamp(X, b.x0, b.x1), dz = Z - clamp(Z, b.z0, b.z1), d = dx * dx + dz * dz; if (d < (r + 0.7) * (r + 0.7)) { const q = Math.sqrt(d) - r; if (q < g) { g = q; if (g < 0.1) return g; } } }
    for (const c of L[1]) { const d = Math.hypot(X - c.x, Z - c.z) - c.r - r; if (d < g) { g = d; if (g < 0.1) return g; } }
  }
  return g;
}
function threadRun(T, max) {
  const { N, H, P, a, e, R, gx, gz, gh, best, shut } = T, ds = 1.2, TH = 36;
  const near = (x, z) => { let d = 1e9; for (let q = a; q <= e; q += 3) { const u = (P[q][0] - x) * (P[q][0] - x) + (P[q][1] - z) * (P[q][1] - z); if (u < d) d = u; } return Math.sqrt(d); };
  const key = (x, z, h) => (Math.round((x - gx) / 0.6) + 500) * 1000 * TH + (Math.round((z - gz) / 0.6) + 500) * TH + ((Math.round(h / (Math.PI * 2 / TH)) % TH) + TH) % TH;
  const up = (i) => { while (i > 0) { const p = (i - 1) >> 1; if (N[H[p]].f <= N[H[i]].f) break; const t = H[p]; H[p] = H[i]; H[i] = t; i = p; } }, down = () => { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && N[H[c + 1]].f < N[H[c]].f) c++; if (N[H[c]].f >= N[H[i]].f) break; const t = H[c]; H[c] = H[i]; H[i] = t; i = c; } };
  for (let n = 0; n < max; n++) {
    if (!H.length) { T.res = null; return; }
    const ci = H[0], c = N[ci], l = H.pop(); if (H.length) { H[0] = l; down(); }
    const K = key(c.x, c.z, c.h); if (shut.has(K)) { n--; continue; } shut.add(K); T.exp++;
    if (Math.hypot(c.x - gx, c.z - gz) < 1.8 && Math.abs(wrap(c.h - gh)) < 0.4) {
      const Q = []; for (let i = ci; i >= 0; i = N[i].p) Q.push([Math.round(N[i].x * 100) / 100, Math.round(N[i].z * 100) / 100]); Q.reverse();
      T.res = [P.slice(0, a).concat(Q, P.slice(e)), a + Q.length - 1]; return;
    }
    for (const k of [0, 0.5, -0.5, 1, -1]) {
      const h1 = c.h + k * ds / R, hm = (c.h + h1) / 2, x = c.x + Math.sin(hm) * ds, z = c.z + Math.cos(hm) * ds, K2 = key(x, z, h1); if (shut.has(K2)) continue;
      const u = gapAt(T, x, z, h1); if (u < 0.12) continue;
      const off = near(x, z); if (off > 7) continue;
      const g = c.g + ds * (1 + 0.15 * Math.abs(k) + (u < 0.3 ? 0.9 : u < 0.5 ? 0.35 : 0) + 0.02 * off) + 0.25 * Math.abs(k - c.k), o = best.get(K2); if (o != null && o <= g) continue; best.set(K2, g);
      N.push({ x, z, h: h1, g, f: g + Math.hypot(x - gx, z - gz) * 1.1, p: ci, k }); H.push(N.length - 1); up(H.length - 1);
    }
  }
}
// 切り返し: 今の位置と向きから、前と後ろの動き（1m ずつ、まっすぐか左右。履帯は、その場の回りも）をつないで、道の 7m より先へ、道の向き（前向きか後ろ向き）で出る
//  戻り値（T.res）: [[x, z, 向き, 動き（1 前・-1 後ろ・0 その場）], ...]
const MAN_MAX = 7000;
function manOpen(S, w, q) {
  const D = VEH[q.type], m = viewOf(S, w, q.type), [x, z, h] = q.s, T = { exp: 0, res: undefined, D, m, P: q.P, R: D.tracked ? 4.5 : D.wb / Math.tan(D.steer) * 1.08 };
  // 道の点までの長さと向き
  T.L = [0]; for (let i = 1; i < q.P.length; i++) T.L.push(T.L[i - 1] + Math.hypot(q.P[i][0] - q.P[i - 1][0], q.P[i][1] - q.P[i - 1][1]));
  T.H = q.P.map((p, i) => { const a = q.P[Math.max(0, i - 1)], b = q.P[Math.min(q.P.length - 1, i + 1)]; return Math.atan2(b[0] - a[0], b[1] - a[1]); });
  T.k0 = T.L.findIndex(l => l >= 7); if (!q.escape && (T.k0 < 0 || q.P.length < 4)) { T.res = null; return T; }
  // まわり 26m の物（切り返しは遅いので、ふだん倒して通る柱なども、よける物に数える）
  const ids = [], cyl = [], y = deckTop(w, x, z), cap = Math.min(CAP[classOf(q.type)], vehMass(q.type) * 0.6), box = [], cy = []; probeHits(w, x, z, y + 0.2, y + D.H, 26, ids, cyl);
  for (const id of new Set(ids)) { const b = w.boxes[id]; if (planNeed(w, b) > cap) box.push(b); } for (const id of new Set(cyl)) { const c = w.cyls[id]; if (planCyl(c) > cap) cy.push(c); }
  for (const c of q.car || []) if (Math.hypot(c[0] - x, c[1] - z) < 28) cy.push({ x: c[0], z: c[1], r: c[2] });
  T.near = nearOf(box, cy, m.hw + 0.7);
  T.N = [{ x, z, h, g: 0, f: 0, p: -1, k: 0, s: 0, u: gapAt(T, x, z, h) }]; T.Q = [0]; T.best = new Map(); T.shut = new Set();
  return T;
}
function manRun(T, max) {
  const { N, Q, P, L, H, R, D, m, best, shut, k0 } = T, g = m.g, ds = 1, TH = 36, X0 = N[0].x, Z0 = N[0].z;
  const key = (x, z, h) => (Math.round((x - X0) / 0.5) + 200) * 1000 * TH + (Math.round((z - Z0) / 0.5) + 200) * TH + ((Math.round(h / (Math.PI * 2 / TH)) % TH) + TH) % TH;
  const up = (i) => { while (i > 0) { const p = (i - 1) >> 1; if (N[Q[p]].f <= N[Q[i]].f) break; const t = Q[p]; Q[p] = Q[i]; Q[i] = t; i = p; } }, down = () => { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= Q.length) break; if (c + 1 < Q.length && N[Q[c + 1]].f < N[Q[c]].f) c++; if (N[Q[c]].f >= N[Q[i]].f) break; const t = Q[c]; Q[c] = Q[i]; Q[i] = t; i = c; } };
  // 残りの見積もり: 道の k0 番目より先の、いちばん近い点まで。向きのちがいは、曲がるのに要る長さで数える
  const left = (x, z, h) => { if (T.escape) return 10 - Math.hypot(x - X0, z - Z0); let b = 1e9; for (let i = k0; i < P.length; i++) { const d = Math.hypot(P[i][0] - x, P[i][1] - z), a = Math.abs(wrap(h - H[i])), e = Math.max(d, Math.min(a, Math.PI - a + 0.6) * R * 0.7) + (i - k0) * 0.1; if (e < b) b = e; } return b; };
  const goal = (x, z, h) => { for (let i = k0; i < P.length; i++) { const dx = P[i][0] - x, dz = P[i][1] - z; if (dx * dx + dz * dz > 1.2) continue; const a = Math.abs(wrap(h - H[i])); if (a < 0.24) return 1; if (a > Math.PI - 0.24 && L[i] > 9) return -1; } return 0; };
  const add = (ci, c, x, z, h, s, k, cost) => {
    const K = key(x, z, h); if (shut.has(K)) return; const ck = cellAt(g, x, z); if (ck < 0 || Math.hypot(x - X0, z - Z0) > 22) return; const q2 = cell2(g, ck); if (!g.deck[q2] && m.haz[q2] < 1) return;
    const u = gapAt(T, x, z, h); if (u < 0.12 && u < c.u + 0.02) return;
    const gg = c.g + cost * (u < 0.3 ? 1.6 : u < 0.6 ? 1.2 : 1) + (s !== c.s && c.s !== 0 && s !== 0 ? 2.5 : 0) + 0.25 * Math.abs(k - c.k), o = best.get(K); if (o != null && o <= gg) return; best.set(K, gg);
    N.push({ x, z, h, g: gg, f: gg + left(x, z, h) * 1.1, p: ci, k, s, u }); Q.push(N.length - 1); up(Q.length - 1);
  };
  for (let n = 0; n < max; n++) {
    if (!Q.length) { T.res = null; return; }
    const ci = Q[0], c = N[ci], l = Q.pop(); if (Q.length) { Q[0] = l; down(); }
    const K = key(c.x, c.z, c.h); if (shut.has(K)) { n--; continue; } shut.add(K); T.exp++;
    if (T.escape && Math.hypot(c.x - X0, c.z - Z0) >= 10) { T.res = true; return; }
    if (!T.escape && ci && c.s !== 0 && goal(c.x, c.z, c.h)) { const O = []; for (let i = ci; i >= 0; i = N[i].p) O.push([Math.round(N[i].x * 100) / 100, Math.round(N[i].z * 100) / 100, Math.round(N[i].h * 1000) / 1000, N[i].s]); O.reverse(); O[0][3] = O[1][3]; T.res = O; return; }
    for (const s of [1, -1]) for (const k of [0, 0.5, -0.5, 1, -1]) { const h1 = c.h + s * k * ds / R, hm = (c.h + h1) / 2; add(ci, c, c.x + Math.sin(hm) * ds * s, c.z + Math.cos(hm) * ds * s, h1, s, k, s > 0 ? ds * (1 + 0.1 * Math.abs(k)) : ds * (1.4 + 0.1 * Math.abs(k))); }
    if (D.tracked) for (const k of [1, -1]) add(ci, c, c.x, c.z, c.h + k * Math.PI * 2 / TH, 0, 0, 0.5);
  }
}
// 計算の上で走らせてみる: 道 P の i0〜i1 番目の点（狭い所）を、本物と同じハンドルとアクセルで走らせ、車体の円が物に当たった所を返す（当たらなければ null）
function rehearse(S, w, type, m, P, i0, i1, car = null) {
  const D = VEH[type], M0 = vehMass(type), a0 = Math.max(0, i0 - 6), dt = 1 / 15, S2 = { m: S.m, veh: [], t: S.t, dt }, Q = P.slice(a0, Math.min(P.length, i1 + 14)), end = i1 + 2 - a0;
  if (Q.length < 4) return null;
  const O = around(S, w, type, Q, 0, Q.length - 1, m.hw + 5, m.hw + 0.2, true, car), gone = new Set(); if (!O.box.length && !O.cy.length) return null;
  // 倒せる物は、その時の勢いが足りれば倒して遅くなり、足りなければ止められる
  const ram = (o) => { const P0 = M0 * v.spd * 0.7; if (P0 < o.n) return true; gone.add(o); v.spd *= 1 - Math.min(0.6, o.n / P0 * 0.6); return false; };
  const v = { id: -9, type, x: Q[0][0], z: Q[0][1], y: deckTop(w, Q[0][0], Q[0][1]), yaw: Math.atan2(Q[2][0] - Q[0][0], Q[2][1] - Q[0][1]), spd: 5, steer: 0 }, d = { path: Q, i: 0 }, inp = {}, R = D.tracked ? 0 : Math.tan(D.steer) / D.wb;
  for (let n = 0; n < 420; n++) {
    const r = driveAlong(S2, w, v, d, inp, dt, { stopR: 1 }); if (r === 'end' || r === 'none' || d.i >= end) return null; if (r === 'lost' || d.nst) return [v.x, v.z];
    const st = Math.abs(inp.mx) < 0.1 ? 0 : Math.sign(inp.mx) * Math.min(1, (Math.abs(inp.mx) - 0.1) / 0.6); v.steer += clamp(st - v.steer, -2.6 * dt, 2.6 * dt);
    v.spd += (inp.mz > 0 ? D.acc * inp.mz * Math.max(0, 1 - (v.spd / D.vmax) ** 2) : inp.mz < 0 ? D.brk * inp.mz : -1.4) * dt; if (v.spd < 0) v.spd = 0;
    const lim = D.lat * 1.08 / Math.max(1, v.spd), yr = D.tracked ? v.steer * D.turn * (1 - 0.35 * Math.min(1, v.spd / D.vmax)) : clamp(v.spd * v.steer * R, -lim, lim); v.yaw -= yr * dt; const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); v.x += fx * v.spd * dt; v.z += fz * v.spd * dt; v.y = deckTop(w, v.x, v.z);
    for (const [cz, r0] of D.circ) {
      const x = v.x + fx * cz, z = v.z + fz * cz, rr = r0 - 0.05;
      const L = O.near(x, z);
      for (const b of L[0]) { const dx = x - clamp(x, b.x0, b.x1), dz = z - clamp(z, b.z0, b.z1); if (dx * dx + dz * dz < rr * rr && !gone.has(b) && ram(b)) return [Math.round(x), Math.round(z)]; }
      for (const c of L[1]) { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < (rr + c.r) * (rr + c.r) && !gone.has(c) && ram(c)) return [Math.round(x), Math.round(z), c.car ? 1 : 0]; }
    }
  }
  return null;
}
// 道のまわりの物を集める（type の車が倒せない物。all なら、倒せる物も強さといっしょに）。near(x, z): その点から R m 以内にあり得る物だけの一覧（2m のマスごとに 1 回だけ選ぶ）
function around(S, w, type, P, i0, i1, reach, R, all = false, car = null) {
  const D = VEH[type], cap = all ? 12 : CAP[classOf(type)], ids = [], cyl = [], box = [], cy = [];
  for (let q = i0; q <= i1; q += reach > 3 ? 2 : 1) { const [x, z] = P[q], y = deckTop(w, x, z); probeHits(w, x, z, y + 0.2, y + D.H, reach, ids, cyl); }
  for (const id of new Set(ids)) { const b = w.boxes[id], n = planNeed(w, b); if (n > cap) box.push({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, n }); } for (const id of new Set(cyl)) { const c = w.cyls[id], n = planCyl(c); if (n > cap) cy.push({ x: c.x, z: c.z, r: c.r, n }); }
  if (car) for (const c of car) { let hit = false; for (let q = i0; q <= i1 && !hit; q += 2) hit = Math.hypot(c[0] - P[q][0], c[1] - P[q][1]) < reach + c[2] + 1; if (hit) cy.push({ x: c[0], z: c[1], r: c[2], n: Infinity, car: 1 }); }
  return { box, cy, near: nearOf(box, cy, R) };
}
// (x, z) から R m 以内にあり得る物だけの一覧（2m のマスごとに 1 回だけ選ぶ）
function nearOf(box, cy, R) {
  const M = new Map(), Z = [[], []], r = R + 1.45;
  return (x, z) => { if (!box.length && !cy.length) return Z; const i = Math.floor(x / 2), j = Math.floor(z / 2), k = i * 4096 + j; let L = M.get(k); if (L) return L; const cx = i * 2 + 1, cz = j * 2 + 1; L = [[], []]; for (const b of box) { const dx = Math.max(b.x0 - cx, 0, cx - b.x1), dz = Math.max(b.z0 - cz, 0, cz - b.z1); if (dx * dx + dz * dz < r * r) L[0].push(b); } for (const c of cy) if (Math.hypot(c.x - cx, c.z - cz) < r + c.r) L[1].push(c); M.set(k, L); return L; };
}
// なだらかに: 広い所は、まわりの点の真ん中へ寄せる。広い道路では右へ寄る（向かって来る車とすれ違えるように）。
//  狭い所（物まで車の幅 + 1.6m より近い所と、その前後）は、ひもを張るようにまっすぐにしながら、物から離す（互い違いの防護柵の間を、斜めに抜ける道になる）。物をまたぐ動きはしない
function smooth(S, w, type, m, P, car = null) {
  const n = P.length, g = m.g, byCar = (x, z) => !!car && car.some(c => Math.abs(c[0] - x) < 9 && Math.abs(c[1] - z) < 9 && Math.hypot(c[0] - x, c[1] - z) < c[2] + m.hw + 1.6);
  if (n < 3) return [P, []];
  const near = new Uint8Array(n), mark = () => { for (let i = 0; i < n; i++) if (clrAt(m, cellAt(g, P[i][0], P[i][1])) < m.hw + 1.6 || byCar(P[i][0], P[i][1])) for (let q = Math.max(0, i - 7); q <= Math.min(n - 1, i + 7); q++) near[q] = 1; };
  mark();
  const O = P.map(p => p.slice());
  for (let i = 3; i < n - 3; i++) {
    if (near[i]) continue;
    const a = O[i - 3], b = O[i + 3], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = O[i][0] - (b[1] - a[1]) / l * 1.7, z = O[i][1] + (b[0] - a[0]) / l * 1.7, k0 = cellAt(g, O[i][0], O[i][1]), k = cellAt(g, x, z); if (k0 < 0 || k < 0) continue;
    const q0 = cell2(g, k0), q = cell2(g, k); if (g.road[q0] < 40 && g.road[q] < 40 && m.clr[k] * CU > m.hw + 1.2 && (g.deck[q0] || m.haz[q] > 2)) { P[i][0] = x; P[i][1] = z; }
  }
  for (let it = 0; it < 12; it++) for (let i = 1; i < n - 1; i++) if (!near[i]) { const a = P[i - 1], b = P[i + 1], p = P[i]; p[0] += ((a[0] + b[0]) / 2 - p[0]) * 0.6; p[1] += ((a[1] + b[1]) / 2 - p[1]) * 0.6; }
  mark(); const wins = []; // なだらかにして、物に近づいた所も
  for (let i = 1; i < n - 1; i++) { if (!near[i]) continue; let j = i; while (j < n - 2 && near[j + 1]) j++; for (let q = i; q <= j; q += 40) wins.push([q, Math.min(j, q + 46)]); i = j; } // 狭い所（80m ずつ、12m 重ねる）
  return [P, wins];
}
// 狭い所 i〜j 番目の点を、ひもを張るようにまっすぐにしながら、物から離す
function stretch(S, w, type, m, P, i, j, car) {
  const need = m.hw + 1.1; // 1.1: 車の前の端は、曲がる時に道より外へ出る
  const O2 = around(S, w, type, P, i, j, need + 2.5, need + 2.2, false, car), e = m.hw * 0.6;
  // 物をまたがない: 点と点の間が、物（e だけ太らせた四角）を通らないか
  const cross = (ax, az, bx, bz) => { const L = O2.near((ax + bx) / 2, (az + bz) / 2)[0]; for (const b of L) { let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az; if (Math.abs(dx) < 1e-6) { if (ax < b.x0 - e || ax > b.x1 + e) continue; } else { let u = (b.x0 - e - ax) / dx, v = (b.x1 + e - ax) / dx; if (u > v) { const q = u; u = v; v = q; } t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) continue; } if (Math.abs(dz) < 1e-6) { if (az < b.z0 - e || az > b.z1 + e) continue; } else { let u = (b.z0 - e - az) / dz, v = (b.z1 + e - az) / dz; if (u > v) { const q = u; u = v; v = q; } t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) continue; } return true; } return false; };
  for (let it = 0; it < 60; it++) for (let q = i; q <= j; q++) {
    const p = P[q], a = P[q - 1], b = P[q + 1], kr = it < 45 ? 0.5 : 0.1; let x = p[0] + ((a[0] + b[0]) / 2 - p[0]) * kr, z = p[1] + ((a[1] + b[1]) / 2 - p[1]) * kr, px = 0, pz = 0, some = false;
    // 点と、前後の点との真ん中（細い柱が、点と点の間を抜けないように）から押す
    for (let h = 0; h < 3; h++) {
      const X = h === 0 ? x : (x + (h === 1 ? a : b)[0]) / 2, Z = h === 0 ? z : (z + (h === 1 ? a : b)[1]) / 2, kh = h ? 0.7 : 1, L = O2.near(X, Z); if (L[0].length) some = true;
      for (const o of L[0]) { const dx = X - clamp(X, o.x0, o.x1), dz = Z - clamp(Z, o.z0, o.z1), d2 = dx * dx + dz * dz; if (d2 >= need * need || d2 < 1e-6) continue; const d = Math.sqrt(d2), u = kh * (need - d) / d; px += dx * u; pz += dz * u; }
      for (const c of L[1]) { const dx = X - c.x, dz = Z - c.z, d = Math.hypot(dx, dz), nd = need + c.r; if (d < nd && d > 1e-3) { const u = kh * (nd - d) / d; px += dx * u; pz += dz * u; } }
    }
    const l = Math.hypot(px, pz); if (l > 1e-4) { const u = Math.min(0.5, l * 0.8) / l; x += px * u; z += pz * u; }
    if (some && (cross(a[0], a[1], x, z) || cross(x, z, b[0], b[1])) && !(cross(a[0], a[1], p[0], p[1]) || cross(p[0], p[1], b[0], b[1]))) continue;
    p[0] = x; p[1] = z;
  }
}

// ---- 道に沿って走る入力（mx・mz）。D: 運転の覚え { path, i, ... }
//  o: { stopR 着いたとみなす距離, vcap 速さの上限, stop: true なら止まる, man: true なら切り返しを頼める }。
//  戻り値: 'none' 道がない・'end' 着いた・'rev' 下がっている・'wait' 前がふさがっている・'lost' 道から外れた・'tight' 切り返しが要る・'go'
const _l = [0, 0, 0], _w = [0, 0];
export function driveAlong(S, w, v, D, inp, dt, o = {}) {
  const V = VEH[v.type], P = D.path, sp = Math.abs(v.spd); inp.mx = 0; inp.mz = 0;
  if (!P || !P.length) return 'none';
  const brake = () => { inp.mz = sp > 0.5 ? -Math.sign(v.spd) : 0; };
  // 今いる所: 道の上のいちばん近い点（前へ 24 点だけ見る）
  let bi = D.i || 0, bd = 1e9; for (let k = Math.max(0, bi - 3); k < Math.min(P.length, bi + 24); k++) { const d = Math.hypot(P[k][0] - v.x, P[k][1] - v.z); if (d < bd) { bd = d; bi = k; } }
  D.i = bi;
  const last = P[P.length - 1], dEnd = Math.hypot(last[0] - v.x, last[1] - v.z);
  if (o.stop) { brake(); D.stuck = 0; return 'go'; }
  if (dEnd < (o.stopR ?? 4) || bi >= P.length - 2) { brake(); return 'end'; }
  // 下がっている
  if (D.rev > 0) {
    D.rev -= dt; const sg = -1;
    if (blockedBy(S, v, sg, 1.2)) D.rev = 0;
    inp.mz = -1; inp.mx = (D.revS || 0) * 0.7; if (D.rev <= 0) D.rev = 0;
    // 1 回目は来た道を後ろへ（道の後ろの点へ、車の後ろを向ける）
    if (!D.revS) { let j = bi, a2 = 0; while (j > 0 && a2 < 6) { a2 += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]); j--; } if (a2 > 3) { const e = wrap(Math.atan2(P[j][0] - v.x, P[j][1] - v.z) - (v.yaw + Math.PI)); inp.mx = clamp(e * 1.6, -0.7, 0.7); } }
    return 'rev';
  }
  // 先の点
  const m = viewOf(S, w, v.type), g = m.g, p2 = P[Math.min(P.length - 1, bi + 2)], nar = clrAt(m, cellAt(g, p2[0], p2[1])) < m.hw + 1.5;
  const Ld = nar ? clamp(2.4 + sp * 0.45, 3, 7) : clamp(3.2 + sp * 0.7, 4.5, 16); let ai = bi, acc = 0;
  while (ai < P.length - 1 && acc < Ld) { acc += Math.hypot(P[ai + 1][0] - P[ai][0], P[ai + 1][1] - P[ai][1]); ai++; }
  const off = D.side ? D.side : 0; let tx = P[ai][0], tz = P[ai][1];
  if (off) { const a = P[Math.max(0, ai - 2)], b = P[Math.min(P.length - 1, ai + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; tx += -(b[1] - a[1]) / l * off; tz += (b[0] - a[0]) / l * off; }
  const al = wrap(Math.atan2(tx - v.x, tz - v.z) - v.yaw), dl = Math.max(2, Math.hypot(tx - v.x, tz - v.z));
  const swing = Math.abs(al) > 0.9 && !canTurn(m, v, al);
  // 向きが道と大きくちがい、ふつうに曲がる広さがない: 切り返す
  const may = o.man && (S.t - (D.manT ?? -1e9)) * S.dt > 6;
  if (may && swing) { brake(); return sp < 1 ? 'tight' : 'go'; }
  // 道が後ろへ向かい、向きを変える広さがない（橋の上・検問の間・車の間）: 広い所まで、道に沿って後ろ向きに走る
  if (swing && Math.abs(al) > (D.bk ? 1.2 : 2)) {
    D.bk = 1; const e = wrap(Math.atan2(tx - v.x, tz - v.z) - (v.yaw + Math.PI)), u = blockedBy(S, v, -1, 1.5 + sp);
    if (u) { brake(); return 'wait'; }
    inp.mx = clamp(e * 1.6, -0.7, 0.7); inp.mz = v.spd > 0.3 ? -1 : -v.spd < Math.min(V.vrev * 0.8, Math.abs(e) > 0.4 ? 2 : 6) ? -0.9 : 0;
    if (sp < 0.4) D.stuck = (D.stuck || 0) + dt; else D.stuck = Math.max(0, (D.stuck || 0) - dt * 2);
    if (D.stuck > 2.5) { D.stuck = 0; D.nst = (D.nst || 0) + 1; D.blockBackT = S.t; D.bk = 0; }
    return bd > 12 ? 'lost' : 'go';
  }
  D.bk = 0;
  let s;
  if (V.tracked) s = clamp(-al * 1.9, -1, 1);
  else {
    const kap = 2 * Math.sin(al) / dl; let st = Math.atan(kap * V.wb);
    // 狭い所: 道から外れた分と、少し先の道の向きに合わせる（先の点を追うと、内側へ切り込んで柵に当たる）
    if (nar && Math.abs(al) < 1.2) { let q = bi, a3 = 0; const pre = 0.8 + sp * 0.24; while (q < P.length - 2 && a3 < pre) { a3 += Math.hypot(P[q + 1][0] - P[q][0], P[q + 1][1] - P[q][1]); q++; } const a = P[Math.max(0, q - 1)], b = P[Math.min(P.length - 1, q + 1)], h = Math.atan2(b[0] - a[0], b[1] - a[1]), e = crossOff(P, bi, v); st = wrap(h - v.yaw) + Math.atan(1.8 * e / (sp * 0.7 + 1)); }
    s = clamp(-st / V.steer, -1, 1); if (Math.abs(al) > 1.5) s = -Math.sign(al);
  }
  inp.mx = Math.abs(s) < 0.02 ? 0 : Math.sign(s) * (0.1 + 0.6 * Math.abs(s));
  // 速さ: 先の曲がり・狭い所・終わり
  let vT = V.vmax * (V.tracked ? 0.95 : 0.85), dd = 0, crush = 0;
  const far = sp * sp / (V.brk * 0.8) + 14;
  for (let k = bi; k < P.length - 4 && dd < far; k += 2) {
    const a = P[k], b = P[k + 2], c = P[k + 4], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), h1 = Math.atan2(b[0] - a[0], b[1] - a[1]), h2 = Math.atan2(c[0] - b[0], c[1] - b[1]);
    const kp = Math.abs(wrap(h2 - h1)) / Math.max(1, l1); let vc = Math.sqrt(V.lat * 0.42 / Math.max(kp, 1e-3)); if (V.tracked) vc = Math.min(vc, kp > 1e-3 ? V.turn * 0.45 / kp : 99);
    const q = cellAt(g, b[0], b[1]), cl = clrAt(m, q) - m.hw; if (cl < 1.5 && kp > 0.03) vc = Math.min(vc * 0.7, cl < 0.7 && !V.small ? 3.2 : 5); if (cl < 0.5) vc = Math.min(vc, 6); else if (cl < 1.2) vc = Math.min(vc, 9);
    if (q >= 0 && dd < 16 && m.all[q] * CU < m.hw && cl > 0) crush = 1;
    const can = Math.sqrt(vc * vc + 2 * V.brk * 0.4 * Math.max(0, dd - 3)); if (can < vT) vT = can;
    dd += l1;
  }
  // 倒して通る物の手前では、倒せる速さまで上げる
  if (crush && V.tracked) vT = Math.max(vT, Math.min(V.vmax, 1.25 * CAP[3] / vehMass(v.type)));
  vT = Math.min(vT, Math.sqrt(2 * V.brk * 0.35 * Math.max(0.2, dEnd - (o.stopR ?? 4) + 1)) + 0.8);
  if (V.tracked) { const h = Math.abs(al); if (h > 0.3) vT = Math.min(vT, h > 0.9 ? 0.9 : h > 0.6 ? 1.8 : 3.4); } else if (Math.abs(al) > 0.9) vT = Math.min(vT, 3.5);
  if (bd > 5) vT = Math.min(vT, 6);
  if (o.vcap != null) vT = Math.min(vT, o.vcap);
  // 前の車: よける・待つ
  const bl = ahead(S, w, v, P, bi, far, m, D, dt); let wait = false;
  if (bl) {
    const room = Math.max(0, bl.d - V.L / 2 - 2.5), k = Math.sqrt(2 * V.brk * 0.4 * room);
    if (pushable(v, bl.u)) vT = Math.min(vT, 2.4 + k); // だれも乗っていない、軽い車: ゆっくり押して通る
    else { vT = Math.min(vT, Math.max(bl.v, 0) + k); if (room < 0.6 && bl.v < 0.5) { vT = 0; wait = true; } }
  }
  // 前の味方の歩行者: 近づいたら、人が歩く速さまで落とす（当たった人は、車の前から横へどく: vehicles.js の pushPeople）
  const wk = walkers(S, v, P, bi, far, D); if (wk) vT = Math.min(vT, wk.v + 2.4 + Math.sqrt(2 * V.brk * 0.4 * Math.max(0, wk.d - V.L / 2 - 1)));
  // 水: 前の端が渡れない深さなら止まる（岸から落ちかけた時）
  { const sg = v.spd < -0.3 ? -1 : 1, L = V.L * 0.5 + sp * 0.35; waterUnder(w, v.x + Math.sin(v.yaw) * L * sg, v.z + Math.cos(v.yaw) * L * sg, _w, v.y); if (_w[0] > (FORD[v.type] || 0.8) + 0.1) { D.rev = 1.6; D.revS = 0; D.lost = (D.lost || 0) + 1; return 'lost'; } }
  const e = vT - v.spd; inp.mz = vT < 0.3 ? (sp > 0.4 ? -Math.sign(v.spd) : 0) : e > 0 ? clamp(e * 0.6 + 0.2, 0.2, 1) : e < -1 ? clamp(e * 0.35, -1, -0.16) : 0;
  // 止められた: 進めと踏んでいるのに 1.3 秒動かない → 下がって向きを変える
  if (inp.mz > 0.2 && sp < 0.6 && vT > 0.8) D.stuck = (D.stuck || 0) + dt; else D.stuck = Math.max(0, (D.stuck || 0) - dt * 2);
  // 詰まった・動かない車のすぐ後ろで待っている: 切り返して抜ける
  if (may && (D.stuck > 1 || (wait && Math.abs(bl.u.spd || 0) < 0.3 && (D.waitT || 0) > 1.5))) { D.stuck = 0; return 'tight'; }
  if (D.stuck > 1.3) {
    D.stuck = 0; D.nst = (D.nst || 0) + 1; D.rev = 1.6 + 0.4 * (D.nst % 3); D.revS = D.nst % 3 === 1 ? 0 : (al >= 0 ? 1 : -1) * (D.nst % 3 === 2 ? 1 : -1);
    (D.av || (D.av = [])).push([v.x + Math.sin(v.yaw) * (V.L / 2 + 1.5), v.z + Math.cos(v.yaw) * (V.L / 2 + 1.5), 3.5, 10]); if (D.av.length > 6) D.av.shift();
  }
  return bd > 12 ? 'lost' : wait ? 'wait' : 'go';
}
// 押してどけられる車: だれも乗っていない（残骸も。車輪が回らないので重く数える）、自分の力で押せる重さ（空の車はブレーキがかかっていて、6m/s² で止まろうとする）
const pushable = (v, u) => (u.dead || u.seats.every(q => q == null)) && vehMass(u.type) * (u.dead ? 3 : 1) * 6.5 <= vehMass(v.type) * VEH[v.type].acc;
// 今止まっていて、しばらく動かない車の円（道を頼む時に渡す）: 残骸・空の車・守っている車・撃ち合いで止まっている車。押してどけられる車は数えない
export function stoppedCars(S, v, all = false) {
  const L = [];
  for (const u of S.veh) {
    if (u === v || Math.abs(u.spd || 0) > 0.4 || (!all && pushable(v, u))) continue;
    const d = u.seats[0] != null && !u.dead ? S.byId[u.seats[0]] : null, D = d && d.ai && d.ai.drv; if (d && !(D && (D.ph === 'guard' || D.ph === 'hold' || D.ph === 'rest'))) continue;
    for (const [cz, r] of VEH[u.type].circ) L.push([Math.round((u.x + Math.sin(u.yaw) * cz) * 10) / 10, Math.round((u.z + Math.cos(u.yaw) * cz) * 10) / 10, r]);
  }
  return L.length ? L : null;
}
// 橋の上か、橋の端から pad m 以内か（道の幅の中だけ）
const nearDeck = (w, x, z, pad = 0) => w.ramps.some(r => r.kind === 'bridge' && x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - 4 && z < r.z1 + 4);
// ここで止まると、後ろの車が通れないか: 橋と、その前後 45m の道（検問で細くなっている）・横に車 1 台分（2.6m）の空きがない道
const BR_PAD = 45;
export function inWay(S, w, v) {
  if (nearDeck(w, v.x, v.z, BR_PAD)) return true;
  const g = vehGround(S, w), k = cellAt(g, v.x, v.z); if (k < 0 || g.road[cell2(g, k)] > 60) return false;
  const m = viewOf(S, w, 'tigr'), V = VEH[v.type], off = V.W / 2 + VEH.tigr.W / 2 + 0.5, sx = Math.cos(v.yaw), sz = -Math.sin(v.yaw);
  const free = (sg) => { for (const l of [-V.L / 2, 0, V.L / 2]) { const x = v.x + sx * off * sg + Math.sin(v.yaw) * l, z = v.z + sz * off * sg + Math.cos(v.yaw) * l, c = cellAt(g, x, z); if (c < 0 || !costOf(m, c % g.W, Math.floor(c / g.W))) return false; } return true; };
  return !free(1) && !free(-1);
}
// 止めておく所: 目標 g の円の中で、道路と橋からどいた、平らで広い所（ほかの車の道をふさがない）。いちばん近い所。円の中になければ、円の外 0.7r まで（[x, z, 1]）。なければ null
export function parkSpot(S, w, v, g) {
  const m = viewOf(S, w, v.type), G = m.g, V = VEH[v.type]; let b = null, bs = 1e9;
  for (let i = 0; i < 120; i++) {
    if (i === 60 && b) break;
    const a = i * 2.39996 + v.id * 1.7, r = g.r * (i < 60 ? 0.2 + 0.55 * ((i % 5) / 4) : 0.85 + 0.85 * ((i % 5) / 4)), x = Math.round(g.x + Math.sin(a) * r), z = Math.round(g.z + Math.cos(a) * r), k = cellAt(G, x, z); if (k < 0 || nearDeck(w, x, z, 10)) continue;
    const c = costOf(m, k % G.W, Math.floor(k / G.W)), q = cell2(G, k); if (!c || m.haz[q] < 3 || G.road[q] < (V.W / 2 + 5) * 10 || G.slp[q] > 18 || clrAt(m, k) < V.W / 2 + 0.9) continue;
    const h = heightAt(w, x, z); let edge = false; for (let e = 0; e < 8 && !edge; e++) edge = heightAt(w, x + Math.sin(e * 0.785) * 9, z + Math.cos(e * 0.785) * 9) < h - 1.5; if (edge) continue; // 川岸・土手の縁には止めない
    if (S.veh.some(u => u !== v && Math.hypot(u.x - x, u.z - z) < 9)) continue;
    const s = Math.hypot(x - v.x, z - v.z) + c * 4; if (s < bs) { bs = s; b = i < 60 ? [x, z] : [x, z, 1]; }
  }
  return b;
}
// 今の所で、角度 al だけ、前へ走りながら曲がれるか（車輪: いちばん小さく曲がる円の上・履帯: その場の回り）。物・岸・急な坂にかかれば false
function canTurn(m, v, al) {
  const V = VEH[v.type], g = m.g, free = (x, z, c) => { const k = cellAt(g, x, z); if (k < 0 || !costOf(m, k % g.W, Math.floor(k / g.W)) || clrAt(m, k) < c) return false; const q = cell2(g, k); return g.deck[q] === 1 || m.haz[q] > 1; };
  if (V.tracked) { for (let i = 0; i < 8; i++) { const r = V.L / 2 - 0.9; if (!free(v.x + Math.sin(i * 0.785) * r, v.z + Math.cos(i * 0.785) * r, 1.3)) return false; } return true; }
  const R = V.wb / Math.tan(V.steer) * 1.1, sg = Math.sign(al) || 1, cx = v.x + Math.cos(v.yaw) * R * sg, cz = v.z - Math.sin(v.yaw) * R * sg;
  for (let a = 0.35; a < Math.min(Math.PI, Math.abs(al)) + 0.3; a += 0.35) if (!free(cx - Math.cos(v.yaw + a * sg) * R * sg, cz + Math.sin(v.yaw + a * sg) * R * sg, m.hw + 0.5)) return false;
  return true;
}
// 切り返しをたどる入力。D.man: { p: [[x, z, 向き, 動き], ...], i }。戻り値: 'man' たどっている・'done' 終わった・'fail' 止められた
export function followMan(S, v, D, inp, dt) {
  const V = VEH[v.type], M = D.man, P = M.p, sp = Math.abs(v.spd); inp.mx = 0; inp.mz = 0;
  let e = M.i; while (e < P.length - 1 && P[e + 1][3] === P[M.i][3]) e++; // 同じ動きの続く終わり
  const g = P[M.i][3], next = () => { M.i = e + 1; M.t = 0; if (M.i >= P.length) { D.man = null; return 'done'; } return 'man'; };
  M.t = (M.t || 0) + dt; if (M.t > 12) { D.man = null; return 'fail'; }
  if (g === 0) { const a = wrap(P[e][2] - v.yaw); if (Math.abs(a) < 0.09) return next(); if (sp > 0.3) inp.mz = -Math.sign(v.spd) * 0.6; const k = clamp(-a * 2.5, -1, 1); inp.mx = Math.sign(k) * (0.1 + 0.6 * Math.max(0.3, Math.abs(k))); return 'man'; }
  if (v.spd * g < -0.3) { inp.mz = g; return 'man'; } // まだ逆へ動いている
  // いちばん近い点と、その 2.2m 先
  let b = M.i, bd = 1e9; for (let i = M.i; i <= e; i++) { const d = Math.hypot(P[i][0] - v.x, P[i][1] - v.z); if (d < bd) { bd = d; b = i; } }
  const E = P[e], Ed = (E[0] - v.x) * Math.sin(E[2]) * g + (E[1] - v.z) * Math.cos(E[2]) * g; // 終わりまでの、進む向きの長さ
  if (Ed < 0.25) { if (e >= P.length - 1) { D.man = null; return 'done'; } if (sp > 0.35) { inp.mz = -g; return 'man'; } return next(); }
  if (bd > 2.2) { D.man = null; return 'fail'; }
  const u = blockedBy(S, v, g, 0.5); if (u && Math.abs(u.spd || 0) > 0.4) { inp.mz = sp > 0.4 ? -g : 0; M.t -= dt * 0.7; return 'man'; } // 動いている車が通るのを待つ
  let a = b, l = 0; while (a < e && l < 2.2) { l += Math.hypot(P[a + 1][0] - P[a][0], P[a + 1][1] - P[a][1]); a++; }
  let tx = P[a][0], tz = P[a][1]; if (a === e && l < 2.2) { tx += Math.sin(E[2]) * g * (2.2 - l); tz += Math.cos(E[2]) * g * (2.2 - l); }
  const al = wrap(Math.atan2(tx - v.x, tz - v.z) - (g > 0 ? v.yaw : v.yaw + Math.PI)), dl = Math.max(1.5, Math.hypot(tx - v.x, tz - v.z));
  let k = V.tracked ? clamp(-al * 1.9, -1, 1) * g : clamp(-Math.atan(2 * Math.sin(al) / dl * V.wb) / V.steer, -1, 1) * g;
  inp.mx = Math.abs(k) < 0.02 ? 0 : Math.sign(k) * (0.1 + 0.6 * Math.abs(k));
  const vT = Math.min(2.4, Math.sqrt(2 * V.brk * 0.25 * Math.max(0, Ed)) + 0.3), er = vT - v.spd * g; inp.mz = g * (er > 0 ? clamp(er * 0.7 + 0.2, 0.2, 1) : er < -0.6 ? clamp(er * 0.4, -1, -0.16) : 0);
  // 押しても動かない
  if (sp < 0.15) M.st = (M.st || 0) + dt; else M.st = 0; if (M.st > 1.6) { D.man = null; return 'fail'; }
  return 'man';
}
// 道から右へ外れた分（m）。道は車の近くの 2 点の間
function crossOff(P, i, v) {
  const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return ((v.x - a[0]) * -(b[1] - a[1]) + (v.z - a[1]) * (b[0] - a[0])) / l;
}
// 乗る前は切り返しと同じ車体と地形で、前後どちらにでも10m抜けられるか。
// 渋滞の列は固定物にしない。近くに停車がなければ探索は不要。
export function canDepart(S, w, v) {
  const car = stoppedCars(S, v, true);
  if (!car || !car.some(c => Math.hypot(c[0] - v.x, c[1] - v.z) < 10)) return true;
  if (v.depart && S.t < v.depart.until) return v.depart.ok;
  // まだ調べていない車は候補から外さず、乗る操作だけを次のこままで待つ。
  if (S.m.departT === S.t) return null;
  S.m.departT = S.t;
  const T = manOpen(S, w, {type: v.type, s: [v.x, v.z, v.yaw], P: [], car, escape: true});
  T.escape = true;
  manRun(T, 320);
  // 上限までに出口を確認できない時も、いったん乗車を見送る。
  const ok = T.res === true;
  v.depart = {ok, until: S.t + Math.round(2 / S.dt)};
  return ok;
}

// 道を頼み直すきっかけが、動かない車か、自車より重い車かを判定する。
export function carBlock(S, v, D) {
  const u = blockedBy(S, v, D.bk || D.blockBackT === S.t ? -1 : 1, 3);
  if (!u || Math.abs(u.spd || 0) > 0.4) return false;
  const driver = S.byId[u.seats[0]], ph = driver?.ai?.drv?.ph;
  return u.dead || u.seats[0] == null || ph === 'guard' || ph === 'rest' || vehMass(u.type) > vehMass(v.type);
}

// 車 v の前（sg 1）・後ろ（-1）の gap m に、ほかの車がいるか
function blockedBy(S, v, sg, gap) {
  const V = VEH[v.type];
  for (const u of S.veh) { if (u === v) continue; const U = VEH[u.type]; if (Math.hypot(u.x - v.x, u.z - v.z) > (V.L + U.L) / 2 + gap + 1) continue; toLocal(v, u.x, v.y, u.z, _l); if (Math.abs(_l[0]) < (V.W + U.W) / 2 + 0.2 && _l[2] * sg > 0 && _l[2] * sg < (V.L + U.L) / 2 + gap) return u; }
  return null;
}
// 道の先（far m まで）で、いちばん近い車 { d 道に沿った距離, v その車の、こちらの進む向きの速さ, u }。止まっている車は、横に空きがあればよける（D.side を寄せる）
function ahead(S, w, v, P, bi, far, m, D, dt) {
  const V = VEH[v.type], want = { s: 0 }; let best = null;
  for (const u of S.veh) {
    if (u === v) continue; const U = VEH[u.type], dv = Math.hypot(u.x - v.x, u.z - v.z); if (dv > far + 12) continue;
    let acc = 0;
    for (let k = bi; k < P.length - 1 && acc < far + 4; k++) {
      const a = P[k], b = P[k + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-3, fx = (b[0] - a[0]) / l, fz = (b[1] - a[1]) / l; acc += l;
      const dx = u.x - a[0], dz = u.z - a[1], al = dx * fx + dz * fz; if (al < -1 || al > l + 1) continue;
      const lat = dx * -fz + dz * fx, h = Math.abs(Math.sin(u.yaw - Math.atan2(fx, fz))), wu = U.W / 2 * (1 - h) + U.L / 2 * h, gap = V.W / 2 + wu + 0.45; // lat: 道の右が +
      if (dv < (V.L + U.L) / 2 + 0.5 && acc < 1 && al < 0) break;
      const uv = (Math.sin(u.yaw) * fx + Math.cos(u.yaw) * fz) * (u.spd || 0), slow = Math.abs(u.spd || 0) < 1.2;
      if (Math.abs(lat - (D.side || 0)) >= gap) { if (Math.abs(lat) < gap) want.s = pick(want.s, D.side); break; }
      if (Math.abs(u.spd || 0) < 0.4 && !D.side && Math.abs(lat) >= gap - 0.36) break; // 止まっている車のすぐ横を抜ける道（道を決める時に、当たらないと確かめてある）
      // よける: 右と左のうち、空いていて近い方
      if (slow || uv < -0.5) {
        const L = [lat - gap - 0.15, lat + gap + 0.15].sort((p, q) => Math.abs(p) - Math.abs(q)); // 車の左へ・右へ
        for (const s of L) { if (Math.abs(s) > 6 || !roomAt(S, w, P, k, s, m, v, u)) continue; want.s = pick(want.s, s); break; }
      }
      const d = acc - l + al - (U.L / 2 * (1 - h) + U.W / 2 * h);
      if (!(want.s && Math.abs(lat - want.s) >= gap - 0.05 && Math.abs(lat - (D.side || 0)) >= gap - 0.6) && (!best || d < best.d)) best = { d, v: uv, u };
      break;
    }
  }
  const s0 = D.side || 0, mv = 2.2 * dt; D.side = Math.abs(want.s - s0) < mv ? want.s : s0 + Math.sign(want.s - s0) * mv;
  return best;
}
const pick = (a, b) => (Math.abs(b || 0) > Math.abs(a) ? b : a);
// 道の先（far m まで）にいる味方の歩行者で、いちばん近い人 { d 道に沿った距離, v 道に沿った速さ }。6 こまに 1 回調べる
function walkers(S, v, P, bi, far, D) {
  if (!S.actors) return null; // 通れるかを試す計算（rehearse）には人がいない
  if (D.wk !== undefined && (S.t + v.id) % 6) return D.wk;
  const hw = VEH[v.type].W / 2 + 0.5, R = (far + 3) ** 2; let best = null;
  for (const a of S.actors) {
    if (a.veh || a.team !== v.team || !a.alive || a.isDrone || a.onVeh != null) continue;
    const x = a.x - v.x, z = a.z - v.z; if (x * x + z * z > R || Math.abs(a.y - v.y) > 3) continue;
    let acc = 0;
    for (let k = bi; k < P.length - 1 && acc < far; k++) {
      const p = P[k], q = P[k + 1], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-3, fx = (q[0] - p[0]) / l, fz = (q[1] - p[1]) / l, dx = a.x - p[0], dz = a.z - p[1], al = dx * fx + dz * fz; acc += l;
      if (al < -0.5 || al > l + 0.5) continue;
      const d = acc - l + al; if (Math.abs(dx * -fz + dz * fx - (D.side || 0)) < hw && (!best || d < best.d)) best = { d, v: Math.max(0, (a.vx || 0) * fx + (a.vz || 0) * fz) };
      break;
    }
  }
  return (D.wk = best);
}
// 道の点 k のまわりを、横へ s ずらして通れるか（物と、ほかの車）
function roomAt(S, w, P, k, s, m, v, skip) {
  for (let q = Math.max(0, k - 3); q <= Math.min(P.length - 2, k + 3); q++) {
    const a = P[q], b = P[q + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = a[0] - (b[1] - a[1]) / l * s, z = a[1] + (b[0] - a[0]) / l * s, c = cellAt(m.g, x, z);
    if (c < 0 || !costOf(m, c % m.g.W, Math.floor(c / m.g.W)) || (!m.g.deck[cell2(m.g, c)] && m.haz[cell2(m.g, c)] < 2)) return false;
    for (const u of S.veh) if (u !== v && u !== skip && Math.hypot(u.x - x, u.z - z) < (VEH[u.type].W + VEH[v.type].W) / 2 + 0.6) return false;
  }
  return true;
}
