// リバーベンド（独自のマップ）: 南北に曲がって流れる川（12-10 から水が流れる。北の山から南の山へ）と、その東の町・西の工場・農場・電波塔の丘・東の村・石切り場・十字路。
// 世界 1400m 四方（まわり 100m は山。遊べるのは内側）。人数で範囲が3つ（小 500m・中 800m・大 1200m）。
// 2: 拠点のまわりを建物と遮蔽物で埋め、拠点の間にも遮蔽物を散らす。
//   町は道の格子にそって家・店・アパート・事務所を並べ（裏庭の塀・生け垣・車道の車・小屋）、広場（D）は噴水と屋台と植え込み。
//   工場はコンテナの囲いと倉庫・サイロ・煙突・塀、丘は塔と掩体壕と壕と土のう、農場は納屋とサイロと干し草、村と十字路は家とガソリンスタンド。
//   道には焼けた車・電柱、畑には生け垣と石垣、ところどころに農家・壊れた家・掩体。
// 置き方: まず建物（下の地面をならす。まわりはなだらかに）、次に小物（2m の升目で重ならないように。道・川・拠点の真ん中を避ける）、最後に木と岩
import { makeWarWorld, finishWorld, heightAt, addCyl, addBox, addRamp, addBush } from '../world.js';
import { house, bungalow, apartment, shop, office, warehouse, barn, shed, tower, bunker, ruin, gasStation, chapel, wallRun, sandbags, container } from '../buildings.js';
import { chainFence, latticeTower, shelter, tractor, trailer, fuelTank, trough, dungHeap, car, pickup, truck, wreck, barrels, basin, busStop, crates, dumpster, foxhole, hay, hesco, jerseyRun, lamp, logs, pallets, planter, pole, rubble, silo, stall, stoneWall, tankTrap, tent, waterTower, boardFence, hedge, railFence, vineRow, wires, hydrant, mailbox, sign, bench, bin } from '../props.js';
// 小物の一覧（名前で呼ぶ所があるので、まとめた物も持つ）
const P = { chainFence, latticeTower, shelter, tractor, trailer, fuelTank, trough, dungHeap, car, pickup, truck, wreck, barrels, basin, busStop, crates, dumpster, foxhole, hay, hesco, jerseyRun, lamp, logs, pallets, planter, pole, rubble, silo, stall, stoneWall, tankTrap, tent, waterTower, boardFence, hedge, railFence, vineRow, wires, hydrant, mailbox, sign, bench, bin };
import { fbm, mulberry } from '../noise.js';
import { M } from '../../engine/data/materials.js';

export const SIZE = 1400;
const CX = 700, CZ = 700;
// 川の中心線（x = f(z)）
const riverX = (z) => CX - 20 + 70 * Math.sin((z - 200) / 170) + 25 * Math.sin(z / 61);
// 川の向き（dx/dz）と、横（x）の距離を川に直角な距離へ直す倍率（斜めに流れる所も川幅が同じになる）
const riverDX = (z) => (70 / 170) * Math.cos((z - 200) / 170) + (25 / 61) * Math.cos(z / 61);
const riverS = (z) => Math.sqrt(1 + riverDX(z) ** 2);
// 川の形（川に直角な距離 d。m）: 水の幅は約 23m（岸の線は ±1.3m ゆらぐ）。真ん中 9m は水面から 1.1m の深さ（歩いて渡れる。腰まで）、
//  岸へ向かって浅くなり、11.2m で 0.1m、13.5m で水面より 0.45m 上（ぬれた砂利の岸）。その外は土手: 地面が高い所は 0.55（約 29°）の坂で
//  元の地面まで切り下げ（丘を横切る所は谷になる）。坂が 18m より長くなる所（曲がりの外側で丘を削る所）は上を 1.0（45°）の崖にする
//  （川が丘のすそを削った切り立った岸）。低い所は外へ 0.1 の坂で下がる堤（水があふれない）。遊べる範囲の外は 1.1 の急な谷
// 川床（12-11 05:19「泳ぎと潜りも実装」）: 真ん中の流れ（幅 9m ほど）は深さ 2.9m（泳ぐ・潜る）。そこから岸へ浅くなり、
//  深さ 1m の所（mid）からは歩いて入れる。浅瀬（FORDS）は砂利の浅い所（深さ 0.55m）で、車も人も渡れる。橋と浅瀬のほかの深い所は車では渡れない
const RIV = { deep: 2.9, chan: 4.5, flat: 8.2, mid: 1.0, shore: 11.2, top: 13.5, bank: 0.45, cut: 0.55, cutRun: 18, bluff: 1.0, cutOut: 1.1, levee: 0.1 };
const cutH = (e, out) => out ? e * RIV.cutOut : RIV.cut * Math.min(e, RIV.cutRun) + RIV.bluff * Math.max(0, e - RIV.cutRun);
const RS = 4, RN = Math.ceil(SIZE / RS) + 1;
// 橋（zc: 道の中心の z、hw: 板の幅の半分、span: 川の中心から両端まで）。大通りの橋（C）と、十字路の東西の道の橋
const BRIDGES = [{ zc: 700, hw: 6, span: 26 }, { zc: 1000, hw: 4.5, span: 24 }];
// 浅瀬（z の真ん中・平らな幅の半分）。橋から離した所。小（z 450〜950）にも 2 つ
export const FORDS = [{ z: 410, hw: 7 }, { z: 575, hw: 8 }, { z: 850, hw: 8 }, { z: 1170, hw: 7 }];
const fordK = (z) => { let k = 0; for (const F of FORDS) k = Math.max(k, 1 - sstep(F.hw, F.hw + 14, Math.abs(z - F.z))); return k; };
// 水面の高さ（z ごと）: 岸の地面（中心から 24m の両岸の低い方。±20m でならす）より 1m 下を、北（上流）から最小をとって下流ほど低く
//  （上り坂の川にならない）し、±24m でならす。遊べる範囲の外（z 110 より北・1290 より南）は範囲の端と同じ高さのまま山の谷を抜ける。
//  run: 切り下げの坂が元の地面に届くまでの幅（両岸。建物・小物を坂に置かない）
function riverLevels(ww) {
  const T = new Float32Array(RN);
  for (let k = 0; k < RN; k++) { const z = Math.max(110, Math.min(1290, k * RS)), rx = riverX(z), s = riverS(z); T[k] = Math.min(heightAt(ww, rx - 24 * s, z), heightAt(ww, rx + 24 * s, z)); }
  const avg = (A, k, n) => { let a = 0, c = 0; for (let q = Math.max(0, k - n); q <= Math.min(RN - 1, k + n); q++) { a += A[q]; c++; } return a / c; };
  const Ts = T.map((_, k) => avg(T, k, 5)), W0 = new Float32Array(RN);
  let m = 1e9; for (let k = 0; k < RN; k++) { m = Math.min(m, Ts[k] - 1.0); W0[k] = m; }
  const W = W0.map((_, k) => avg(W0, k, 6));
  const runL = new Float32Array(RN), runR = new Float32Array(RN);
  for (let k = 0; k < RN; k++) {
    const z = Math.min(SIZE - 1, k * RS), rx = riverX(z), s = riverS(z), out = z < 100 || z > 1300;
    for (const [sd, R] of [[-1, runL], [1, runR]]) { let d = RIV.top; while (d < 120 && heightAt(ww, rx + sd * d * s, z) > W[k] + RIV.bank + cutH(d - RIV.top, out)) d += 1; R[k] = d - RIV.top; }
  }
  const at = (A, z) => { const f = Math.max(0, Math.min(RN - 1.001, z / RS)), i = Math.floor(f), t = f - i; return A[i] * (1 - t) + A[i + 1] * t; };
  return { W, runL, runR, level: (z) => at(W, z), run: (z, sd) => at(sd < 0 ? runL : runR, z) };
}
// 川の所の地面（h: 元の高さ、d: 川に直角な距離）
function riverShape(RL, h, x, z, d) {
  const Wz = RL.level(z), dd = d + 1.3 * fbm(x, z, 23, 2, 83);
  if (dd < RIV.top) {
    let bed = dd < RIV.chan ? -RIV.deep : dd < RIV.flat ? -RIV.deep + (RIV.deep - RIV.mid) * sstep(RIV.chan, RIV.flat, dd) : dd < RIV.shore ? -RIV.mid + (RIV.mid - 0.1) * sstep(RIV.flat, RIV.shore, dd) : -0.1 + (RIV.bank + 0.1) * sstep(RIV.shore, RIV.top, dd);
    // 浅瀬: 砂利の浅い所（深さ 0.55m）へ持ち上げる
    const fk = fordK(z); if (fk > 0 && bed < -0.55) bed = bed + (-0.55 - bed) * fk;
    // 川底の小さな凹凸（石・砂のうね）
    return Wz + bed + 0.16 * fbm(x, z, 6, 2, 89) * (1 - sstep(10, RIV.top, dd));
  }
  const e = dd - RIV.top;
  return Math.max(Math.min(h, Wz + RIV.bank + cutH(e, z < 100 || z > 1300)), Wz + RIV.bank - e * RIV.levee);
}

// 範囲（小・中・大）と本陣・拠点。拠点の名前は場所の名前
export const AREAS = {
  small: { name: '小（16対16）', per: 16, rect: [470, 450, 970, 950], hq: [[520, 700], [920, 700]], flags: ['C', 'D', 'B', 'E'] },
  medium: { name: '中（32対32）', per: 32, rect: [320, 300, 1120, 1100], hq: [[370, 700], [1070, 700]], flags: ['A', 'B', 'C', 'D', 'E'] },
  large: { name: '大（64対64）', per: 64, rect: [100, 100, 1300, 1300], hq: [[160, 700], [1240, 700]], flags: ['G', 'A', 'B', 'C', 'D', 'E', 'F', 'H'] },
};
// 狭いモード: ドミネーション（工場・橋・町の広場の3拠点。小のコンクエストと同じ本陣）と、チームデスマッチ（町の中）。
// spawns: 出撃の場所の候補（敵が近い所は避けて選ぶ）
export const MODE_AREAS = {
  dom: { name: 'ドミネーション', rect: [480, 540, 940, 860], hq: [[520, 700], [920, 700]], flags: ['B', 'C', 'D'],
    spawns: [[[520, 700], [585, 745], [610, 672]], [[920, 700], [905, 785], [905, 625]]] },
  tdm: { name: '町', rect: [692, 600, 906, 852], hq: [[704, 725], [896, 725]], flags: [],
    spawns: [[[704, 662], [704, 700], [704, 742], [702, 790]], [[898, 650], [898, 700], [898, 745], [898, 800]]] },
};
// 舗装（広場は石畳・工場の構内はコンクリート）
const PAVED = [[794, 704, 836, 768, 'plaza'], [498, 508, 644, 688, 'yard']];
export const FLAGS = {
  A: { name: '農場', x: 470, z: 860, r: 22 },
  B: { name: '工場', x: 560, z: 600, r: 26 },
  C: { name: '橋', x: 700, z: 700, r: 18 },
  D: { name: '町の広場', x: 815, z: 736, r: 20 },
  E: { name: '電波塔の丘', x: 860, z: 500, r: 22 },
  F: { name: '東の村', x: 1010, z: 900, r: 22 },
  G: { name: '石切り場', x: 330, z: 470, r: 26 },
  H: { name: '十字路', x: 650, z: 1000, r: 20 },
};
// 平らにする場所（中心・半径・高さは自然の高さの平均）
const PADS = [
  { x: 560, z: 600, r: 85 }, { x: 800, z: 728, r: 125 }, { x: 470, z: 860, r: 62 }, { x: 1010, z: 900, r: 70 }, { x: 650, z: 1000, r: 55 },
  { x: 160, z: 700, r: 45 }, { x: 1240, z: 700, r: 45 }, { x: 370, z: 700, r: 35 }, { x: 1070, z: 700, r: 35 }, { x: 520, z: 700, r: 30 }, { x: 920, z: 700, r: 30 },
];
// 道（折れ線。幅8m）。町の中は格子
const ROADS = [
  [[100, 700], [370, 700], [520, 700], [640, 700], [760, 700], [920, 700], [1070, 700], [1300, 700]], // 0 大通り（東西）
  [[560, 600], [560, 700]],                 // 1 工場へ
  [[790, 700], [790, 600], [860, 520]],     // 2 町から丘へ
  [[700, 772], [690, 860], [668, 930], [650, 1000], [700, 1120], [742, 1220], [760, 1300]], // 3 町から南へ（十字路）。川の東岸を行く（12-10: 前は川を2回斜めに横切っていた）
  [[884, 772], [1010, 900]],                // 4 町から村へ
  [[470, 860], [560, 700]],                 // 5 農場へ
  [[330, 470], [520, 700]],                 // 6 石切り場へ
  // 町の格子
  [[748, 612], [748, 846]], [[840, 608], [840, 846]], [[748, 652], [884, 652]], [[700, 772], [884, 772]], [[790, 772], [790, 846]],
  // 工場の中・村・十字路
  [[505, 560], [640, 560]], [[972, 885], [1052, 885]], [[1012, 860], [1012, 948]], [[520, 1000], [800, 1000]],
];

// 地形: 大きなうねり＋中くらいの起伏（2〜3m の丘とくぼみ＝歩兵の隠れ場所）＋小さな凹凸。
// 拠点のまわりは高低差を小さく、端に狙撃の丘。電波塔の丘・農場と工場の間の尾根・南の丘陵
const gauss = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
function ridgeAt(x, z, ax, az, bx, bz, w) { return Math.exp(-(segDist(x, z, ax, az, bx, bz) ** 2) / (2 * w * w)); }
function naturalH(x, z) {
  let h = 14 * fbm(x, z, 420, 4, 3) + 5 * fbm(x, z, 120, 3, 9);
  h += 3.2 * fbm(x, z, 58, 3, 13) + 0.8 * fbm(x, z, 17, 2, 29);
  // 電波塔の丘（頂きは少し岩がち）
  const gE = gauss(x, z, 860, 500, 70);
  h += 26 * gE + 2.5 * gE * fbm(x, z, 22, 2, 37);
  // 端の丘（北西・北東・南西・南東）
  h += 16 * gauss(x, z, 420, 330, 70) + 20 * gauss(x, z, 1130, 470, 85) + 15 * gauss(x, z, 290, 1110, 75) + 12 * gauss(x, z, 1150, 1180, 90) + 10 * gauss(x, z, 200, 470, 70);
  // 農場と工場の間の低い尾根（道は切り通しで越える）
  h += 7 * ridgeAt(x, z, 360, 760, 640, 800, 24);
  // 南の丘陵
  h += 14 * gauss(x, z, 900, 1150, 160);
  // まわりの山（遊べる範囲の外）: 尾根と谷のある丘陵（壁のように見えないよう、高さと立ち上がりを場所ごとに変える）
  const e = Math.max(0, Math.max(Math.abs(x - CX), Math.abs(z - CZ)) - 590);
  if (e > 0) { const k = 0.55 + 0.45 * fbm(x, z, 140, 3, 55); h += e * e * 0.0042 * k + e * 0.12 * (0.5 + 0.5 * fbm(x, z, 60, 2, 61)); }
  return h;
}
// 石切り場: 段々の穴（3.5m ごとの段。縁は急）
function quarryDepth(x, z) {
  const qd = Math.hypot((x - 330) / 1.15, z - 470);
  if (qd > 66) return 0;
  const d = 14 * (1 - sstep(22, 64, qd)), st = 3.5, f = d / st;
  return Math.floor(f) * st + st * sstep(0.62, 1, f - Math.floor(f));
}
// 乾いた小川（沢）: 底の幅 3m・深さ 2m・岸 4m。道を横切る所は道が盛り土で越える
const CREEKS = [
  [[905, 560], [955, 612], [992, 668], [1030, 722], [1058, 790], [1098, 858], [1160, 925], [1250, 990]],
  [[230, 800], [300, 850], [360, 905], [430, 950], [500, 985], [548, 1012], [575, 1040], [590, 1062]],
  [[828, 462], [792, 503], [762, 540], [740, 572], [726, 600]],
];
let CDG = null;
export function creekDist(x, z) {
  if (!CDG) CDG = distGrid(CREEKS, 2, 20);
  return sampleGrid(CDG, x, z);
}
function creekDepth(x, z) {
  const d = creekDist(x, z) + 0.8 * fbm(x, z, 9, 1, 71);
  if (d > 6.5) return 0;
  return 2.1 * (1 - sstep(1.5, 6.5, d));
}
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
// 道・小川までの距離: 1回だけ升目（道 1m・小川 2m）に求めておき、近い所は升目の値を混ぜて返す（遠い所は「遠い」）
function distGrid(lines, cell, R) {
  const N = Math.ceil(SIZE / cell) + 1, g = new Float32Array(N * N).fill(R);
  for (const r of lines) for (let k = 0; k + 1 < r.length; k++) {
    const [ax, az] = r[k], [bx, bz] = r[k + 1];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - R) / cell)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + R) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - R) / cell)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + R) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const d = segDist(i * cell, j * cell, ax, az, bx, bz); if (d < g[j * N + i]) g[j * N + i] = d; }
  }
  return { g, N, cell, R };
}
function sampleGrid(G, x, z) {
  const fx = x / G.cell, fz = z / G.cell, i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= G.N - 1 || j >= G.N - 1) return G.R;
  const tx = fx - i, tz = fz - j, a = G.g[j * G.N + i], b = G.g[j * G.N + i + 1], c = G.g[(j + 1) * G.N + i], d = G.g[(j + 1) * G.N + i + 1];
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}
let RDG = null;
export function roadDist(x, z) {
  // 20m より遠い所は 20 を返す（使う所はどれも 20m より近いかだけを見る）
  if (!RDG) RDG = distGrid(ROADS, 1, 20);
  return sampleGrid(RDG, x, z);
}
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 建物の大きさ（ローカル bw × bd）と作る関数
const DIMS = { house: [8, 10], bungalow: [10, 8], apartment: [12, 18], shop: [12, 9], office: [14, 12], warehouse: [20, 30], barn: [10, 16], shed: [5, 6], tower: [5, 5], bunker: [8, 6], ruin: [8, 10], gas: [22, 18], chapel: [10, 22] };
const BUILD = { house, bungalow, apartment, shop, office, warehouse, barn, shed, tower, bunker, ruin, gas: gasStation, chapel };
const FALLBACK = ['house', 'bungalow', 'shed'];
// 正面の前の空き（ひさし・ポーチ・ベランダ・荷の積み場）
const APRON = { house: 1.3, bungalow: 2.2, apartment: 1.5, shop: 1.7, office: 0.6, warehouse: 3.2, barn: 0.6, shed: 0.6, tower: 0.4, bunker: 0.6, ruin: 0.4, gas: 0.6, chapel: 0.6 };

export const RIVERBEND_AREAS = AREAS;
export function buildRiverbend(seed = 7) {
  const ww = makeWarWorld({ sx: SIZE, sz: SIZE, hs: 2 });
  ww.mapId = 'riverbend'; ww.areas = { ...AREAS, ...MODE_AREAS }; ww.flagDefs = FLAGS; ww.roads = ROADS; ww.riverX = riverX; ww.roadDist = roadDist;
  // 平らにする高さ（自然の高さの平均）
  for (const p of PADS) { let s = 0, n = 0; for (let a = 0; a < 16; a++) { const r = p.r * 0.6; s += naturalH(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); n++; } p.h = s / n; }
  const W = ww.HW, hs = ww.hs;
  // 1. 自然の高さ・平らにする場所・石切り場・小川
  for (let j = 0; j < ww.HD; j++) for (let i = 0; i < W; i++) {
    const x = i * hs, z = j * hs;
    let h = naturalH(x, z);
    // 町など: 平らに（縁はなだらかに）
    for (const p of PADS) { const d = Math.hypot(x - p.x, z - p.z); const k = 1 - sstep(p.r * 0.75, p.r * 1.35, d); if (k > 0) h = h + (p.h - h) * k; }
    h -= quarryDepth(x, z);
    h -= creekDepth(x, z);
    ww.h[j * W + i] = h;
  }
  // 1b. 川の水面の高さ（自然の地面・平らにした所から決める。道の切り通し・盛り土より前）
  const RL = riverLevels(ww);
  ww.riverS = riverS; ww.waterLevel = RL.level; ww.riverRun = RL.run;
  // 水の中か（水面の高さ。陸なら null）: 川に直角な距離 16m まで、地面が水面より下の所
  ww.waterAt = (x, z) => { if (!(z >= 0 && z <= SIZE)) return null; const d = Math.abs(x - riverX(z)) / riverS(z); if (d > 16) return null; const L = RL.level(z); return heightAt(ww, x, z) < L ? L : null; };
  // 2. 道の高さ: 道ぞいに前後 26m をならした高さへ寄せる（尾根は切り通し・くぼみは盛り土。道の脇は土手になる）
  const grades = ROADS.map(r => {
    const S = []; let acc = 0;
    for (let k = 0; k + 1 < r.length; k++) {
      const [ax, az] = r[k], [bx, bz] = r[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 4));
      for (let m = k ? 1 : 0; m <= n; m++) { const t = m / n; S.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, s: acc + L * t }); }
      acc += L;
    }
    for (const p of S) p.h = heightAt(ww, p.x, p.z);
    const g = S.map(p => { let a = 0, w = 0; for (const q of S) { const d = Math.abs(q.s - p.s); if (d < 26) { const ww2 = 1 - d / 26; a += q.h * ww2; w += ww2; } } return a / w; });
    return { S, g, segs: r.slice(0, -1).map((a, k) => ({ ax: a[0], az: a[1], bx: r[k + 1][0], bz: r[k + 1][1] })) };
  });
  const gradeAt = (G, x, z) => {
    let best = 1e9, bs = 0, acc = 0;
    for (const sg of G.segs) { const dx = sg.bx - sg.ax, dz = sg.bz - sg.az, L = Math.hypot(dx, dz) || 1; const t = Math.max(0, Math.min(1, ((x - sg.ax) * dx + (z - sg.az) * dz) / (L * L))); const d = Math.hypot(x - sg.ax - dx * t, z - sg.az - dz * t); if (d < best) { best = d; bs = acc + L * t; } acc += L; }
    // 道ぞいの位置 bs のならした高さ
    const S = G.S; let lo = 0, hi = S.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid].s <= bs) lo = mid; else hi = mid; }
    const t = (bs - S[lo].s) / Math.max(1e-6, S[hi].s - S[lo].s);
    return [best, G.g[lo] + (G.g[hi] - G.g[lo]) * Math.max(0, Math.min(1, t))];
  };
  const h0 = ww.h.slice();
  for (let j = 0; j < ww.HD; j++) for (let i = 0; i < W; i++) {
    const x = i * hs, z = j * hs, q = j * W + i;
    let h = h0[q];
    // 道（近い道ほど強く。交わる所は重みで混ぜる）
    if (roadDist(x, z) < 14) {
      let wsum = 0, gsum = 0, kmax = 0;
      for (const G of grades) { const [d, g] = gradeAt(G, x, z); if (d < 14) { const k = 1 - sstep(4.6, 14, d); wsum += k; gsum += g * k; kmax = Math.max(kmax, k); } }
      if (wsum > 0) h = h + (gsum / wsum - 0.12 - h) * kmax;
    }
    // 川（水の流れる川床と土手。マップの端の山まで谷が続く）
    const dr = Math.abs(x - riverX(z)) / riverS(z);
    if (dr < 150) h = riverShape(RL, h, x, z, dr);
    ww.h[q] = h;
  }
  // 2b. 橋のたもと（12-10）: 橋の板の端は水面より 3m 以上上（板の下に 2.4m）。岸が低い所（大通りの橋の西のくぼ地）は、
  //  道を盛り土で上げてつなぐ（1/14 の坂。両脇は 0.6 の法面）。板の端の下 4m は橋台（コンクリートの壁）
  for (const B of BRIDGES) {
    const rx = riverX(B.zc), Wb = RL.level(B.zc);
    B.xa = rx - B.span; B.xb = rx + B.span; B.W = Wb;
    for (const [sd, xe] of [[-1, B.xa], [1, B.xb]]) {
      const g = heightAt(ww, xe, B.zc), yE = Math.max(g, Wb + 3.0);
      B[sd < 0 ? 'ya' : 'yb'] = yE;
      if (yE - g < 0.1) continue;
      const L = (yE - g) / 0.07 + 12, wv = B.hw + 1 + (yE - g) / 0.6 + 2;
      const xlo = Math.min(xe - sd * 4, xe + sd * L), xhi = Math.max(xe - sd * 4, xe + sd * L);
      for (let j = Math.max(0, Math.floor((B.zc - wv) / hs)); j <= Math.min(ww.HD - 1, Math.ceil((B.zc + wv) / hs)); j++)
        for (let i = Math.max(0, Math.floor(xlo / hs)); i <= Math.min(W - 1, Math.ceil(xhi / hs)); i++) {
          const x = i * hs, z = j * hs, q = j * W + i, u = (x - xe) * sd, v = Math.abs(z - B.zc);
          const t = yE - 0.02 - Math.max(0, u) * 0.07 - Math.max(0, v - (B.hw + 1)) * 0.6;
          if (t > ww.h[q]) ww.h[q] = t;
        }
      B[sd < 0 ? 'abA' : 'abB'] = true;
    }
  }
  ww.bridges = BRIDGES.map(B => ({ x0: B.xa, x1: B.xb, z0: B.zc - B.hw, z1: B.zc + B.hw }));
  ww.creekDist = creekDist;
  const rnd = mulberry(seed);
  // 飾り（郵便受け・ごみ入れ・標識）の乱数は別にする（並びを決める乱数を変えない）
  const rdec = mulberry(seed * 31 + 991);
  const gy = (x, z) => heightAt(ww, x, z);
  const pick = (L) => L[Math.floor(rnd() * L.length) % L.length];
  const FL = Object.values(FLAGS), HQS = Object.values(AREAS).flatMap(s => s.hq);

  // ---- 電波塔の丘の壕（建物より先に掘る）
  const TRENCH = [[818, 470], [842, 455], [878, 459], [903, 482], [906, 528], [886, 550], [846, 550], [820, 530], [814, 498], [818, 470]];
  carveTrench(ww, TRENCH, 1.1, 1.5);

  // ---- 置き場所の管理（1m の升目。1: 小物・とっておく所、2: 建物の敷地＝地面をならした所）
  const OW = SIZE, occ = new Uint8Array(OW * OW), E = 1e-6;
  const occRect = (x0, z0, x1, z1, v = 1) => { for (let j = Math.max(0, Math.floor(z0)); j <= Math.min(OW - 1, Math.floor(z1 - E)); j++) for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(OW - 1, Math.floor(x1 - E)); i++) if (occ[j * OW + i] < v) occ[j * OW + i] = v; };
  const isFree = (x0, z0, x1, z1) => { for (let j = Math.max(0, Math.floor(z0)); j <= Math.min(OW - 1, Math.floor(z1 - E)); j++) for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(OW - 1, Math.floor(x1 - E)); i++) if (occ[j * OW + i]) return false; return true; };
  const rectOnRoad = (x0, z0, x1, z1, m = 4.5) => { for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2], [(x0 + x1) / 2, z0], [(x0 + x1) / 2, z1], [x0, (z0 + z1) / 2], [x1, (z0 + z1) / 2]]) if (roadDist(x, z) < m) return true; return false; };
  // 川に近いか（m: 川の中心から直角に。切り下げた土手の坂の幅は足す＝坂の上の縁から m-13.5 より近いか）
  const nearRiver = (x0, z0, x1, z1, m = 16) => { for (const z of [z0, (z0 + z1) / 2, z1]) { const rx = riverX(z), s = riverS(z); if (x1 > rx - s * (m + RL.run(z, -1)) && x0 < rx + s * (m + RL.run(z, 1))) return true; } return false; };
  const rdist = (x, z) => { const dx = x - riverX(z); return Math.abs(dx) / riverS(z) - RL.run(z, dx < 0 ? -1 : 1); };
  const flagCore = (x0, z0, x1, z1, k = 0.55) => FL.some(f => { const cx = Math.max(x0, Math.min(f.x, x1)), cz = Math.max(z0, Math.min(f.z, z1)); return Math.hypot(cx - f.x, cz - f.z) < f.r * k; });
  // 地形の点（i, j: 2m ごと）のまわりの升目が建物の敷地か（ならした地面を後から崩さない）
  const lockedV = (i, j) => { const x = i * hs, z = j * hs; for (let b = Math.floor(z - 1); b <= Math.floor(z); b++) for (let a = Math.floor(x - 1); a <= Math.floor(x); a++) if (a >= 0 && b >= 0 && a < OW && b < OW && occ[b * OW + a] === 2) return true; return false; };

  // 建物を建てない所（広場など）
  const keep = new Uint8Array(OW * OW);
  const keepRect = (x0, z0, x1, z1) => { for (let j = Math.max(0, Math.floor(z0)); j <= Math.min(OW - 1, Math.floor(z1 - E)); j++) for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(OW - 1, Math.floor(x1 - E)); i++) keep[j * OW + i] = 1; };
  const kept = (x0, z0, x1, z1) => { for (let j = Math.max(0, Math.floor(z0)); j <= Math.min(OW - 1, Math.floor(z1 - E)); j++) for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(OW - 1, Math.floor(x1 - E)); i++) if (keep[j * OW + i]) return true; return false; };
  keepRect(794, 704, 836, 768);
  // 本陣・出撃の場所・拠点の真ん中はとっておく
  for (const [x, z] of HQS) occRect(x - 22, z - 22, x + 22, z + 22);
  for (const A of Object.values(MODE_AREAS)) { for (const [x, z] of A.hq) occRect(x - 4, z - 4, x + 4, z + 4); for (const L of A.spawns || []) for (const [x, z] of L) occRect(x - 4, z - 4, x + 4, z + 4); }
  for (const f of FL) occRect(f.x - f.r * 0.45, f.z - f.r * 0.45, f.x + f.r * 0.45, f.z + f.r * 0.45);
  // 本陣の車の置き場（12-04 乗り物）: コンクエストの本陣の後ろ（戦場と反対）の大通りの上。2 車線に互い違いに 3 台まで、戦場の向き。
  //  道の上の残骸・がれき・電柱は置かない（出る道をふさがない）
  ww.motor = [];
  for (const sz of ['small', 'medium', 'large']) AREAS[sz].hq.forEach(([x, z], t) => {
    const tw = AREAS[sz].hq[1 - t][0] > x ? 1 : -1;
    const at = ([al, off]) => ({ x: x + tw * al, z: z + off * tw, yaw: tw > 0 ? Math.PI / 2 : -Math.PI / 2 });
    // 車は 2 車線に互い違い、バギー（small）は路肩の草の上（テントの手前）
    ww.motor.push({ hq: [x, z], spots: [[-18, 2.3], [-25.5, -2.3], [-33, 2.3], [-42, -2.3], [-51, 2.3]].map(at), small: [[-10, 6], [-13.5, 6]].map(at) });
    //  （12-10: 前は -40m までしか空けておらず、-42・-51m の置き場に焼けた車が置かれると戦車が前へはみ出した）
    occRect(Math.min(x + tw * -56, x + tw * -8), z - 6, Math.max(x + tw * -56, x + tw * -8), z + 6);
  });

  // ---- 建物を置く（中心と向き。下の地面をならし、まわり 6m はなだらかにつなぐ）。置けなければ null
  const place = (kind, cx, cz, rot, o = {}) => {
    const [bw0, bd0] = DIMS[kind], [bw, bd] = rot % 2 ? [bd0, bw0] : [bw0, bd0];
    const x0 = cx - bw / 2, z0 = cz - bd / 2, x1 = x0 + bw, z1 = z0 + bd, mg = o.margin ?? 1, A = APRON[kind] ?? 0.6;
    // 正面の前（ひさし・ポーチ）
    const ap = rot === 0 ? [x0, z0 - A, x1, z0] : rot === 2 ? [x0, z1, x1, z1 + A] : rot === 1 ? [x1, z0, x1 + A, z1] : [x0 - A, z0, x0, z1];
    if (!o.force) {
      if (!isFree(x0 - mg, z0 - mg, x1 + mg, z1 + mg) || !isFree(ap[0], ap[1], ap[2], ap[3]) || kept(x0, z0, x1, z1)) return null;
      if (rectOnRoad(x0, z0, x1, z1, o.roadM ?? 4.6)) return null;
      if (nearRiver(x0, z0, x1, z1, o.riverM ?? 17)) return null;
      if (flagCore(x0, z0, x1, z1, o.flagK ?? 0.6)) return null;
      if (x0 < 60 || z0 < 60 || x1 > SIZE - 60 || z1 > SIZE - 60) return null;
    }
    let s = 0; const pts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [cx, cz]];
    for (const [px, pz] of pts) s += gy(px, pz);
    const y = s / pts.length, R = 6;
    const i0 = Math.max(0, Math.floor((x0 - 1 - R) / hs)), i1 = Math.min(ww.HW - 1, Math.ceil((x1 + 1 + R) / hs));
    const j0 = Math.max(0, Math.floor((z0 - 1 - R) / hs)), j1 = Math.min(ww.HD - 1, Math.ceil((z1 + 1 + R) / hs));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * hs, z = j * hs, q = j * ww.HW + i;
      const d = Math.hypot(Math.max(x0 - 1 - x, 0, x - x1 - 1), Math.max(z0 - 1 - z, 0, z - z1 - 1));
      if (d <= 0) { ww.h[q] = y - 0.02; continue; }
      if (d > R || lockedV(i, j)) continue;
      ww.h[q] += (y - 0.02 - ww.h[q]) * (1 - sstep(0, R, d));
    }
    occRect(x0 - mg, z0 - mg, x1 + mg, z1 + mg, 2);
    occRect(ap[0], ap[1], ap[2], ap[3], 1);
    const B = BUILD[kind](ww, { x: x0, z: z0, y, rot, floors: o.floors, rnd, mat: o.mat, col: o.col, roofCol: o.roofCol });
    B.cx = cx; B.cz = cz; B.y0 = y; B.kindName = kind;
    return B;
  };
  const floorsOf = (kind) => kind === 'house' ? (rnd() < 0.7 ? 2 : 1) : kind === 'apartment' ? 3 + (rnd() < 0.45 ? 1 : 0) : kind === 'shop' ? (rnd() < 0.55 ? 1 : 2) : kind === 'office' ? 2 + (rnd() < 0.6 ? 1 : 0) : undefined;
  // 小物を置く前の確かめ（道・川・建物・拠点の真ん中を避ける）。置いたら升目を埋める
  const spot = (x0, z0, x1, z1, o = {}) => {
    if (!isFree(x0, z0, x1, z1)) return false;
    if (!o.onRoad && rectOnRoad(x0, z0, x1, z1, o.roadM ?? 4.3)) return false;
    if (nearRiver(x0, z0, x1, z1, o.riverM ?? 12)) return false;
    if (!o.inFlag && flagCore(x0, z0, x1, z1, 0.35)) return false;
    occRect(x0, z0, x1, z1);
    return true;
  };
  // 車（rot 0・2: 長い方が x、1・3: z）。onRoad でなければ道の上には置かない
  const carAt = (x, z, rot, kind = 'car', o = {}) => {
    const lx = kind === 'truck' ? 4.6 : kind === 'pickup' ? 2.7 : 2.3, [hx, hz] = rot % 2 ? [1.1, lx] : [lx, 1.1];
    if (!o.onRoad && roadDist(x, z) < 4.6) return false;
    if (!spot(x - hx, z - hz, x + hx, z + hz, { onRoad: true, inFlag: o.inFlag })) return false;
    P[kind](ww, x, z, rot, { rnd, ...(o.col ? { col: o.col, cab: o.cab } : {}) });
    return true;
  };
  // 塀・生け垣・石垣・柵の直線（軸にそう）: 道・川・建物・拠点の真ん中にかかる所は切って、つながる所だけ置く
  const fenceRun = (kind, x0, z0, x1, z1, o = {}) => {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 1) return 0;
    const n = Math.max(1, Math.round(L / 2)), th = 0.5;
    let run = null, placed = 0;
    const flush = () => {
      if (run && Math.hypot(run.bx - run.ax, run.bz - run.az) >= (o.min ?? 3)) {
        if (kind === 'wall') {
          // 長い塀は 6m ごとに地面に合わせる
          const l = Math.hypot(run.bx - run.ax, run.bz - run.az), m = Math.max(1, Math.ceil(l / 6)), H = (o.h ?? 2.4) + 0.3;
          for (let k = 0; k < m; k++) {
            const ax = run.ax + (run.bx - run.ax) * k / m, az = run.az + (run.bz - run.az) * k / m, bx = run.ax + (run.bx - run.ax) * (k + 1) / m, bz = run.az + (run.bz - run.az) * (k + 1) / m;
            const y = Math.min(gy(ax, az), gy(bx, bz)) - 0.3, ex = Math.abs(bx - ax) < 0.1 ? 0.22 : 0, ez = Math.abs(bz - az) < 0.1 ? 0.22 : 0;
            wallRun(ww, ax, az, bx, bz, H, { y, col: o.col || '#a9a59b', far: true, layer: 1, th: o.th });
            addBox(ww, { x0: Math.min(ax, bx) - ex, z0: Math.min(az, bz) - ez, x1: Math.max(ax, bx) + ex, z1: Math.max(az, bz) + ez, y0: y + H, y1: y + H + 0.12, mat: M.CONCRETE, kind: 'trim', col: '#8b867c', detail: true, walk: false });
          }
        } else P[kind](ww, run.ax, run.az, run.bx, run.bz, o);
        occRect(Math.min(run.ax, run.bx) - th, Math.min(run.az, run.bz) - th, Math.max(run.ax, run.bx) + th, Math.max(run.az, run.bz) + th, 1);
        placed++;
      }
      run = null;
    };
    for (let k = 0; k < n; k++) {
      const ax = x0 + (x1 - x0) * k / n, az = z0 + (z1 - z0) * k / n, bx = x0 + (x1 - x0) * (k + 1) / n, bz = z0 + (z1 - z0) * (k + 1) / n;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const okk = roadDist(mx, mz) > (o.roadM ?? 5.5) && rdist(mx, mz) > 13
        && isFree(Math.min(ax, bx) - th, Math.min(az, bz) - th, Math.max(ax, bx) + th, Math.max(az, bz) + th)
        && !flagCore(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), o.flagK ?? 0.5);
      if (okk) { if (!run) run = { ax, az, bx, bz }; else { run.bx = bx; run.bz = bz; } } else flush();
    }
    flush();
    return placed;
  };
  // 斜めの線ぞいの土のう（2m ごとの短い列。壕の縁など）
  const sandLine = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.2)), alongX = Math.abs(bx - ax) >= Math.abs(bz - az);
    for (let k = 0; k < n; k++) {
      const xa = ax + (bx - ax) * k / n, za = az + (bz - az) * k / n, xb = ax + (bx - ax) * (k + 1) / n, zb = az + (bz - az) * (k + 1) / n;
      const mx = (xa + xb) / 2, mz = (za + zb) / 2, y = Math.min(gy(xa, za), gy(xb, zb)) - 0.15;
      if (alongX) sandbags(ww, xa - 0.2, mz, xb + 0.2, mz, y); else sandbags(ww, mx, za - 0.2, mx, zb + 0.2, y);
    }
  };
  const yards = [], lines = [];
  // 家の庭: 裏の塀（か生け垣・石垣・柵）と片側の塀、もう片側は車道（車）。ときどき裏に小屋
  const yard = (B, kind, rot, alongX, side) => {
    const [bw0, bd0] = DIMS[kind], [bw, bd] = rot % 2 ? [bd0, bw0] : [bw0, bd0];
    const x0 = B.cx - bw / 2, z0 = B.cz - bd / 2, x1 = x0 + bw, z1 = z0 + bd;
    const openLow = rnd() < 0.5;
    let shedOk = false;
    if (rnd() < 0.35) {
      const cx = alongX ? (openLow ? x1 - 2.5 : x0 + 2.5) : (side > 0 ? x1 + 4.6 : x0 - 4.6);
      const cz = alongX ? (side > 0 ? z1 + 4.6 : z0 - 4.6) : (openLow ? z1 - 2.5 : z0 + 2.5);
      shedOk = !!place('shed', cx, cz, rot, { roadM: 3, flagK: 0.45 });
    }
    const back = (shedOk ? 10 : 6.5) + rnd() * 3, wide = 2.6;
    const fence = pick(['boardFence', 'boardFence', 'boardFence', 'hedge', 'hedge', 'railFence', 'stoneWall']);
    const fo = { h: fence === 'hedge' ? 1.5 + rnd() * 0.4 : undefined, min: 2 };
    yards.push(() => {
      if (alongX) {
        const zb = side > 0 ? z1 + back : z0 - back, zf = side > 0 ? z1 : z0;
        fenceRun(fence, x0 - wide, zb, x1 + wide, zb, fo);
        const xs = openLow ? x1 + wide : x0 - wide;
        fenceRun(fence, xs, Math.min(zf, zb), xs, Math.max(zf, zb), fo);
        if (rnd() < 0.62) carAt(openLow ? x0 - 3.3 : x1 + 3.3, side > 0 ? z0 + 2.9 : z1 - 2.9, side > 0 ? 3 : 1, rnd() < 0.75 ? 'car' : 'pickup');
        { const mx = openLow ? x0 - 1.0 : x1 + 1.0, mz = side > 0 ? z0 - 2.4 : z1 + 2.4; if (rdec() < 0.8 && spot(mx - 0.3, mz - 0.3, mx + 0.3, mz + 0.3)) P.mailbox(ww, mx, mz, 1, { rnd: rdec }); }
      } else {
        const xb = side > 0 ? x1 + back : x0 - back, xf = side > 0 ? x1 : x0;
        fenceRun(fence, xb, z0 - wide, xb, z1 + wide, fo);
        const zs = openLow ? z1 + wide : z0 - wide;
        fenceRun(fence, Math.min(xf, xb), zs, Math.max(xf, xb), zs, fo);
        if (rnd() < 0.62) carAt(side > 0 ? x0 + 2.9 : x1 - 2.9, openLow ? z0 - 3.3 : z1 + 3.3, side > 0 ? 2 : 0, rnd() < 0.75 ? 'car' : 'pickup');
        { const mx = side > 0 ? x0 - 2.4 : x1 + 2.4, mz = openLow ? z0 - 1.0 : z1 + 1.0; if (rdec() < 0.8 && spot(mx - 0.3, mz - 0.3, mx + 0.3, mz + 0.3)) P.mailbox(ww, mx, mz, 0, { rnd: rdec }); }
      }
    });
  };
  // 道ぞいに建物を並べる。(x0,z0)→(x1,z1) は道の線（軸にそう）、side: +1（座標の大きい側）/ -1、pool: [[kind, 重み]]
  const lotsAlong = (x0, z0, x1, z1, side, pool, o = {}) => {
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
    const L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0), dir = Math.sign(alongX ? x1 - x0 : z1 - z0) || 1;
    const setback = o.setback ?? 7.5, tot = pool.reduce((s, p) => s + p[1], 0);
    let t = o.start ?? 3, n = 0;
    while (t < L - 5) {
      let rr = rnd() * tot, pk = pool[0][0];
      for (const p of pool) { rr -= p[1]; if (rr <= 0) { pk = p[0]; break; } }
      const avail = L - 2 - t;
      const cands = [pk, ...FALLBACK.filter(k => k !== pk)].filter(k => DIMS[k][0] <= Math.min(DIMS[pk][0], avail) + 0.01);
      if (!cands.length) break;
      const w0 = DIMS[cands[0]][0];
      let B = null;
      for (const kind of cands) {
        const [, bd] = DIMS[kind], c = t + w0 / 2;
        let cx, cz, rot;
        // 正面を道へ（x にそう道: 大きい側は rot 0・小さい側は rot 2。z にそう道: 大きい側は rot 3・小さい側は rot 1）
        if (alongX) { cx = x0 + dir * c; cz = z0 + side * (setback + bd / 2); rot = side > 0 ? 0 : 2; }
        else { cz = z0 + dir * c; cx = x0 + side * (setback + bd / 2); rot = side > 0 ? 3 : 1; }
        B = place(kind, cx, cz, rot, { floors: floorsOf(kind), margin: o.margin });
        if (B) { n++; if (o.yard !== false && (kind === 'house' || kind === 'bungalow')) yard(B, kind, rot, alongX, side); break; }
      }
      t += (B ? w0 : 5) + (o.gap ?? 3.5) + rnd() * (o.gapR ?? 3.5);
    }
    return n;
  };
  // 道の交わる所（車を止めない）
  const JUNC = [];
  for (let a = 0; a < ROADS.length; a++) for (let b = a + 1; b < ROADS.length; b++) for (let m = 0; m + 1 < ROADS[a].length; m++) for (let n = 0; n + 1 < ROADS[b].length; n++) {
    const [p0, p1] = [ROADS[a][m], ROADS[a][m + 1]], [q0, q1] = [ROADS[b][n], ROADS[b][n + 1]];
    for (const [px, pz] of [p0, p1]) if (segDist(px, pz, q0[0], q0[1], q1[0], q1[1]) < 1) JUNC.push([px, pz]);
    for (const [px, pz] of [q0, q1]) if (segDist(px, pz, p0[0], p0[1], p1[0], p1[1]) < 1) JUNC.push([px, pz]);
    const rx = p1[0] - p0[0], rz = p1[1] - p0[1], sx = q1[0] - q0[0], sz = q1[1] - q0[1], den = rx * sz - rz * sx;
    if (Math.abs(den) > 1e-9) { const t = ((q0[0] - p0[0]) * sz - (q0[1] - p0[1]) * sx) / den, u = ((q0[0] - p0[0]) * rz - (q0[1] - p0[1]) * rx) / den; if (t > 0 && t < 1 && u > 0 && u < 1) JUNC.push([p0[0] + rx * t, p0[1] + rz * t]); }
  }
  const nearJunc = (x, z, m = 11) => JUNC.some(([jx, jz]) => Math.hypot(jx - x, jz - z) < m);
  // 道ぞいの車。town: 町の通り（車道の端に止める）、ほかは路肩
  const parkAlong = (x0, z0, x1, z1, prob = 0.45, town = false) => {
    const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0), L = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0), off = town ? 2.95 : 4.9;
    for (let t = 6; t < L - 6; t += 6.5 + rnd() * 8) {
      if (rnd() > prob) continue;
      const side = rnd() < 0.5 ? -1 : 1, kind = rnd() < 0.7 ? 'car' : rnd() < 0.7 ? 'pickup' : 'truck', flip = rnd() < 0.5 ? 0 : 2;
      const px = alongX ? Math.min(x0, x1) + t : x0 + side * off, pz = alongX ? z0 + side * off : Math.min(z0, z1) + t;
      if (nearJunc(px, pz)) continue;
      carAt(px, pz, alongX ? flip : 1 + flip, kind, { onRoad: town });
    }
  };

  // 一番近い道の方へ正面を向ける向き（rot）。道が遠ければ乱数
  const faceRoad = (x, z, maxD = 60) => {
    let best = 1e9, bx = 0, bz = 0;
    for (const r of ROADS) for (let k = 0; k + 1 < r.length; k++) {
      const [ax, az] = r[k], [ex, ez] = r[k + 1], dx = ex - ax, dz = ez - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < best) { best = d; bx = px; bz = pz; }
    }
    if (best > maxD) return Math.floor(rnd() * 4);
    const dx = bx - x, dz = bz - z;
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : (dz > 0 ? 2 : 0);
  };
  const pickW = (pool) => { const tot = pool.reduce((s2, p) => s2 + p[1], 0); let rr = rnd() * tot; for (const p of pool) { rr -= p[1]; if (rr <= 0) return p[0]; } return pool[0][0]; };
  // 四角の中の空いた所に建物を足す（道の方を向く）
  const fillArea = (x0, z0, x1, z1, pool, tries, o = {}) => {
    let n = 0;
    for (let k = 0; k < tries; k++) {
      const kind = pickW(pool), x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
      if (place(kind, x, z, o.rot ?? faceRoad(x, z, o.faceD ?? 60), { floors: floorsOf(kind), margin: o.margin, flagK: o.flagK, roadM: o.roadM })) n++;
    }
    return n;
  };

  // =============================== 1. 建物 ===============================
  const C = [['shop', 4], ['apartment', 2.5], ['office', 1.2], ['house', 1.2]], R = [['house', 5], ['bungalow', 3], ['shop', 0.5]];
  // ---- 町（川の東。大通り z=700、北の通り z=652、南の通り z=772、南北の通り x=748・790・840。広場 D は x 794〜836・z 704〜768）
  {
    const CC = { setback: 8, gap: 0.8, gapR: 1.6, margin: 0.4 }, RR = { gap: 2.5, gapR: 3 };
    // 大通りの両側（店・アパート・事務所。間をつめて並べる）
    lotsAlong(704, 700, 744, 700, -1, C, CC); lotsAlong(752, 700, 786, 700, -1, C, CC); lotsAlong(794, 700, 836, 700, -1, C, CC); lotsAlong(844, 700, 902, 700, -1, C, CC);
    lotsAlong(704, 700, 744, 700, 1, C, CC); lotsAlong(752, 700, 786, 700, 1, C, CC); lotsAlong(844, 700, 902, 700, 1, C, CC);
    // 礼拝堂（広場の南、通りの向こうから広場を向く）
    place('chapel', 815, 791, 0, { flagK: 0.4 });
    // 広場の東（x=840 の東側）と南（z=772 の南側）は広場を向く
    lotsAlong(840, 706, 840, 768, 1, C, CC); lotsAlong(794, 772, 836, 772, 1, C, CC);
    // 広場の西の区画（z=772 の北側）
    lotsAlong(752, 772, 786, 772, -1, R, RR); lotsAlong(704, 772, 744, 772, -1, R, RR);
    // 北の通り z=652（両側）と、その北
    lotsAlong(752, 652, 786, 652, 1, C, CC); lotsAlong(794, 652, 836, 652, 1, C, CC); lotsAlong(844, 652, 884, 652, 1, R, RR);
    lotsAlong(752, 652, 786, 652, -1, R, RR); lotsAlong(794, 652, 836, 652, -1, R, RR); lotsAlong(844, 652, 884, 652, -1, R, RR);
    // 南の通り z=772 の南
    lotsAlong(704, 772, 744, 772, 1, R, RR); lotsAlong(752, 772, 786, 772, 1, R, RR); lotsAlong(844, 772, 884, 772, 1, R, RR); lotsAlong(844, 772, 884, 772, -1, R, RR);
    // 南北の通り
    for (const [x, z0, z1] of [[748, 612, 648], [748, 656, 696], [748, 704, 768], [748, 776, 846], [790, 604, 648], [790, 656, 696], [790, 776, 846], [840, 612, 648], [840, 656, 696], [840, 776, 846]]) {
      lotsAlong(x, z0, x, z1, -1, R, { start: 2, ...RR }); lotsAlong(x, z0, x, z1, 1, R, { start: 2, ...RR });
    }
    // 広場の売店（南東の角）と、区画の中の空いた所（車庫・小屋・家）
    place('shed', 831, 762, 0, { flagK: 0.5, force: true });
    fillArea(704, 606, 900, 848, [['shed', 4], ['house', 1.5], ['bungalow', 1]], 300, { margin: 0.8 });
  }
  // ---- 工場（川の西。B）: 倉庫3つ・事務所・小屋・見張り塔
  {
    place('warehouse', 528, 585, 0, { force: true }); place('warehouse', 600, 627, 1, { force: true });
    place('warehouse', 600, 532, 1); place('warehouse', 532, 534, 1); place('office', 520, 633, 2, { floors: 3 });
    place('office', 629, 585, 3, { floors: 2 }); place('tower', 610, 576, 0); place('warehouse', 528, 668, 1);
    place('shed', 503, 513, 0); place('shed', 641, 610, 3); place('shed', 625, 662, 2);
    place('office', 470, 655, 1, { floors: 2 }); place('warehouse', 462, 585, 0); place('shed', 478, 620, 3);
    fillArea(498, 508, 644, 688, [['shed', 3], ['office', 1]], 40, { margin: 1.5 });
  }
  // ---- 電波塔の丘（E）: 塔2本・掩体壕2つ・兵舎
  {
    place('tower', 850, 490, 0, { force: true }); place('tower', 873, 513, 1, { force: true });
    place('bunker', 836, 522, 2, { flagK: 0.4 }); place('bunker', 885, 484, 3, { flagK: 0.4 }); place('bungalow', 866, 535, 2, { flagK: 0.45 });
  }
  // ---- 農場（A）: 母屋・納屋2つ・小屋
  {
    place('house', 455, 840, 0, { force: true, floors: 2 }); place('barn', 488, 878, 1, { force: true }); place('barn', 440, 893, 0);
    place('shed', 501, 846, 3); place('shed', 432, 860, 1); place('bungalow', 420, 830, 1); place('barn', 505, 828, 0); place('shed', 478, 905, 2);
    fillArea(404, 812, 528, 924, [['shed', 3], ['barn', 1]], 25, { margin: 1.5, flagK: 0.55 });
  }
  // ---- 東の村（F）: 家と平屋・集会所（納屋の形）
  {
    const V = [['house', 4], ['bungalow', 4]];
    place('chapel', 990, 934, 0, { flagK: 0.5 });
    lotsAlong(972, 885, 1052, 885, -1, V, { gap: 3, start: 2 }); lotsAlong(972, 885, 1052, 885, 1, V, { gap: 3, start: 2 });
    lotsAlong(1012, 860, 1012, 948, -1, V, { gap: 3 }); lotsAlong(1012, 860, 1012, 948, 1, V, { gap: 3 });
    place('shop', 1040, 920, 3, { floors: 1 }); place('barn', 968, 870, 1, { col: '#8f8676' });
    fillArea(958, 850, 1062, 956, [['house', 2], ['bungalow', 2], ['shed', 3]], 50, { margin: 1 });
    fillArea(900, 785, 990, 880, [['house', 2], ['bungalow', 2], ['shed', 2]], 30, { margin: 1.2 });
  }
  // ---- 十字路（H）: ガソリンスタンド・食堂・家
  {
    place('gas', 684, 982, 2, { force: true }); place('shop', 616, 984, 2, { floors: 1 });
    lotsAlong(520, 1000, 640, 1000, 1, [['house', 3], ['bungalow', 3]], { start: 10 }); lotsAlong(520, 1000, 640, 1000, -1, [['house', 3], ['bungalow', 3]], { start: 10 });
    lotsAlong(660, 1000, 800, 1000, 1, [['house', 3], ['bungalow', 3]], { start: 4 }); lotsAlong(704, 1000, 800, 1000, -1, [['house', 3], ['bungalow', 3]], { start: 4 });
    lotsAlong(650, 1012, 650, 1110, -1, [['house', 3], ['bungalow', 2]]); lotsAlong(650, 1012, 650, 1110, 1, [['house', 2], ['bungalow', 3]]);
    lotsAlong(650, 900, 650, 988, -1, [['house', 2], ['bungalow', 2]]); lotsAlong(650, 900, 650, 988, 1, [['house', 2], ['bungalow', 2]]);
    fillArea(560, 940, 760, 1080, [['shed', 3], ['house', 1], ['bungalow', 1]], 40, { margin: 1 });
  }
  // ---- 石切り場（G）: 小屋・事務所
  { place('shed', 300, 455, 0, { force: true }); place('office', 362, 438, 2, { floors: 1 }); place('shed', 312, 502, 1); place('shed', 296, 492, 1);
    place('warehouse', 290, 428, 1); place('shed', 372, 462, 3); place('tower', 352, 522, 0); }
  // ---- 農家を散らす（家か平屋＋納屋か小屋）と壊れた家（前線になりやすい所）
  for (const [x, z] of [[600, 820], [880, 612], [930, 820], [420, 640], [560, 420], [1080, 560], [760, 905], [300, 820], [1120, 840], [820, 1080], [430, 1040], [990, 640], [250, 600], [1150, 1000], [540, 1150], [760, 1180], [1000, 380], [700, 380], [380, 330], [1180, 450], [200, 920], [930, 1240]]) {
    const r0 = Math.floor(rnd() * 4);
    if (place(rnd() < 0.5 ? 'house' : 'bungalow', x, z, r0, { floors: rnd() < 0.5 ? 2 : 1 })) {
      place(rnd() < 0.5 ? 'barn' : 'shed', x + (rnd() < 0.5 ? -17 : 17), z + (rnd() - 0.5) * 10, Math.floor(rnd() * 4));
      if (rnd() < 0.5) place('shed', x + (rnd() - 0.5) * 12, z + (rnd() < 0.5 ? -15 : 15), Math.floor(rnd() * 4));
    }
  }
  for (const [x, z] of [[640, 640], [740, 590], [700, 860], [620, 760], [900, 760], [560, 780], [820, 865], [610, 900], [960, 600], [500, 760], [930, 980], [380, 560]]) place('ruin', x, z, Math.floor(rnd() * 4), { roadM: 6 });

  // =============================== 2. 小物 ===============================
  for (const f of yards) f();
  // ---- 町の通り: 路肩の車・街灯・ごみ箱・バス停
  {
    parkAlong(704, 700, 900, 700, 0.5, true); parkAlong(748, 652, 884, 652, 0.4, true); parkAlong(704, 772, 884, 772, 0.45, true);
    parkAlong(748, 612, 748, 846, 0.35, true); parkAlong(840, 608, 840, 846, 0.35, true); parkAlong(790, 772, 790, 846, 0.35, true); parkAlong(790, 604, 790, 700, 0.3, true);
    for (let x = 712; x <= 896; x += 24) { if (spot(x - 0.3, 705.3, x + 0.3, 705.9)) P.lamp(ww, x, 705.6, 3); if (spot(x + 12 - 0.3, 694.1, x + 12 + 0.3, 694.7)) P.lamp(ww, x + 12, 694.4, 1); }
    for (let z = 620; z <= 840; z += 30) { if (spot(753.3, z - 0.3, 753.9, z + 0.3)) P.lamp(ww, 753.6, z, 2); if (spot(834.1, z + 15 - 0.3, 834.7, z + 15 + 0.3)) P.lamp(ww, 834.4, z + 15, 0); }
    for (let k = 0; k < 40; k++) {
      const x = 704 + rnd() * 196, z = 610 + rnd() * 236, rd = roadDist(x, z);
      if (rd < 5.6 || rd > 9) continue;
      if (spot(x - 1.2, z - 0.9, x + 1.2, z + 0.9)) P.dumpster(ww, x, z, rnd() < 0.5 ? 0 : 2, { rnd });
    }
    if (spot(812, 703.6, 818, 707.2, { onRoad: true, inFlag: true })) P.busStop(ww, 815, 705.6, 0);
    // 消火栓（歩道の上、55m ごとに左右交互）・交差点の止まれの標識・ごみ入れ
    for (const ri of [0, 7, 8, 9, 10, 11]) {
      const r = ROADS[ri];
      for (let k = 0; k + 1 < r.length; k++) {
        const [ax, az] = r[k], [bx, bz] = r[k + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
        for (let t = 20, n = 0; t < L - 10; t += 55, n++) {
          const sd = n % 2 ? 1 : -1, x = ax + ux * t - uz * 5.7 * sd, z = az + uz * t + ux * 5.7 * sd;
          if (x < 700 || x > 905 || z < 600 || z > 850) continue;
          if (spot(x - 0.3, z - 0.3, x + 0.3, z + 0.3, { onRoad: true })) P.hydrant(ww, x, z);
          const bx2 = x + ux * 6, bz2 = z + uz * 6;
          if (rdec() < 0.5 && spot(bx2 - 0.3, bz2 - 0.3, bx2 + 0.3, bz2 + 0.3, { onRoad: true })) P.bin(ww, bx2, bz2);
        }
      }
    }
    for (const x of [748, 790, 840]) for (const z of [652, 700, 772]) {
      if (x === 790 && z === 772 && false) continue;
      for (const [sx, sz] of [[-1, -1], [1, 1]]) { const px = x + sx * 5.6, pz = z + sz * 5.6; if (rdec() < 0.7 && spot(px - 0.2, pz - 0.2, px + 0.2, pz + 0.2, { onRoad: true, inFlag: true })) P.sign(ww, px, pz, sx > 0 ? 1 : 0, 'stop'); }
    }
  }
  // ---- 広場（D）: 噴水（旗の柱はこの真ん中）・屋台・植え込み・土のう・低い壁・車
  {
    const fx = FLAGS.D.x, fz = FLAGS.D.z;
    P.basin(ww, fx, fz, 3.4);
    for (const [x, z, r] of [[806, 722, 0], [824, 750, 2], [801, 745, 1], [829, 721, 3], [815, 727, 0], [815, 745, 2]]) if (spot(x - 1.0, z - 1.0, x + 1.0, z + 1.0, { inFlag: true })) P.bench(ww, x, z, r);
    for (const [x, z] of [[809, 722], [821, 750]]) if (spot(x - 0.3, z - 0.3, x + 0.3, z + 0.3, { inFlag: true })) P.bin(ww, x, z);
    for (const [x, z, r] of [[802, 713, 2], [808, 713, 2], [824, 713, 2], [830, 713, 2], [800, 752, 1], [830, 744, 3]]) if (spot(x - 1.7, z - 1.7, x + 1.7, z + 1.7, { inFlag: true })) P.stall(ww, x, z, r, { rnd });
    for (const [x0, z0, x1, z1] of [[796, 722, 800, 723.4], [830, 726, 834, 727.4], [796, 760, 800, 761.4], [812, 752, 818, 753.4], [812, 718, 818, 719.4]]) if (spot(x0, z0, x1, z1, { inFlag: true })) { P.planter(ww, x0, z0, x1, z1); }
    for (const [x0, z0, x1, z1] of [[805, 744, 811, 744], [819, 728, 825, 728], [804, 730, 804, 735], [826, 738, 826, 743]]) if (spot(Math.min(x0, x1) - 0.4, Math.min(z0, z1) - 0.4, Math.max(x0, x1) + 0.4, Math.max(z0, z1) + 0.4, { inFlag: true })) sandbags(ww, x0, z0, x1, z1, gy((x0 + x1) / 2, (z0 + z1) / 2) - 0.05);
    for (const [x0, z0, x1, z1] of [[796, 732, 796, 742], [834, 750, 834, 758]]) if (spot(x0 - 0.4, z0, x1 + 0.4, z1, { inFlag: true })) P.stoneWall(ww, x0, z0, x1, z1, { h: 0.95, col: '#a8a196' });
    if (spot(819.7, 755.4, 824.3, 757.6, { inFlag: true })) P.wreck(ww, 822, 756.5, 0, { rnd });
    if (spot(798, 739, 801.6, 742.6, { inFlag: true })) P.crates(ww, 799, 740, 4, { rnd });
    if (spot(827.5, 731, 830.5, 734, { inFlag: true })) P.barrels(ww, 828.5, 732, 4, { rnd });
    // 広場の木（植え込みの横）
    for (const [x, z] of [[798, 726], [832, 730], [798, 764], [815, 756]]) if (isFree(x - 0.6, z - 0.6, x + 0.6, z + 0.6)) { const y = gy(x, z), s = 0.75; const c = addCyl(ww, { x, z, r: 0.2 * s, y0: y - 0.2, y1: y + 6 * s, mat: M.WOOD, kind: 'oak' }); (ww.trees || (ww.trees = [])).push({ x, y, z, s, kind: 'oak', cyl: c.id }); occRect(x - 0.6, z - 0.6, x + 0.6, z + 0.6); }
  }
  // ---- 工場（B）: 旗のまわりのコンテナの囲い・サイロ・煙突・給水塔・トラック・木箱・塀（門をあける）
  {
    // 実物の褪せた色（海運会社の青・錆びた赤茶・暗い緑・灰・砂色・橙茶・紺。紫は使わない。12-04 21:27「根本的なグラフィックの作りはリアルに」）
    const ccols = ['#3d5b70', '#6e3a2c', '#3f4e3d', '#6a6a64', '#7d6c4c', '#84502e', '#2f4656'];
    for (const [x, z, r, two] of [[544, 599, 1, 1], [576, 604, 1, 0], [560, 584, 0, 1], [559, 616, 0, 0], [548, 640, 0, 1], [556, 647, 0, 0], [585, 652, 0, 1], [592, 659, 0, 0], [508, 612, 1, 1], [622, 612, 1, 1], [578, 565, 0, 1], [586, 572, 0, 0], [545, 568, 0, 0], [634, 640, 1, 0]]) {
      const [hx, hz] = r ? [1.25, 3.05] : [3.05, 1.25];
      if (!spot(x - hx, z - hz, x + hx, z + hz, { inFlag: true })) continue;
      const y = Math.min(gy(x - hx, z - hz), gy(x + hx, z + hz), gy(x, z)) - 0.05; container(ww, x, z, r, y, pick(ccols));
      if (two) container(ww, x + (rnd() - 0.5) * 0.4, z + (rnd() - 0.5) * 0.4, r, y + 2.6, pick(ccols));
    }
    for (const [x, z] of [[636, 530], [636, 545]]) { if (spot(x - 4.4, z - 4.4, x + 4.4, z + 4.4)) P.silo(ww, x, z, 4.2, 15); }
    { const x = 556, z = 515, y = gy(x, z); if (spot(x - 2.2, z - 2.2, x + 2.2, z + 2.2)) { addBox(ww, { x0: x - 1.6, z0: z - 1.6, x1: x + 1.6, z1: z + 1.6, y0: y - 0.3, y1: y + 28, mat: M.BRICK, kind: 'wall', col: '#9a5a45', far: true, layer: 2 }); addBox(ww, { x0: x - 1.85, z0: z - 1.85, x1: x + 1.85, z1: z + 1.85, y0: y + 26.4, y1: y + 27.2, mat: M.BRICK, kind: 'trim', col: '#5a5450', far: true, walk: false }); addBox(ww, { x0: x - 2.2, z0: z - 2.2, x1: x + 2.2, z1: z + 2.2, y0: y - 0.3, y1: y + 1.2, mat: M.CONCRETE, kind: 'wall', col: '#8b867c', layer: 1 }); } }
    if (spot(497, 676, 503, 682)) P.waterTower(ww, 500, 679);
    for (const [x, z, r] of [[522, 549, 0], [598, 552, 2], [548, 668, 1]]) carAt(x, z, r, 'truck');
    for (const [x, z] of [[566, 629], [548, 581], [580, 586], [532, 618], [590, 610], [540, 610]]) if (spot(x - 0.7, z - 0.7, x + 2, z + 2, { inFlag: true })) P.crates(ww, x, z, 2 + Math.floor(rnd() * 4), { rnd });
    for (const [x, z] of [[572, 640], [530, 604], [604, 598], [571, 592]]) if (spot(x - 1, z - 1, x + 1.6, z + 1.6, { inFlag: true })) P.barrels(ww, x, z, 3 + Math.floor(rnd() * 3), { rnd });
    for (const [x, z] of [[560, 652], [545, 576], [583, 620]]) if (spot(x - 0.8, z - 0.7, x + 0.8, z + 0.7, { inFlag: true })) P.pallets(ww, x, z, 0.5 + rnd() * 1.0);
    // 12-03: 構内の開けた所を減らす。旗から 12〜48m の所に、
    //  コンテナ（2 段も）・木箱の山・ドラム缶・防護柵・パレットを、すき間を空けて置く（置けない所は飛ばす）
    for (let k = 0, n = 0; k < 140 && n < 22; k++) {
      const a0 = rnd() * Math.PI * 2, d0 = 12 + rnd() * 36, x = 560 + Math.cos(a0) * d0, z = 600 + Math.sin(a0) * d0 * 1.15;
      if (x < 502 || x > 640 || z < 512 || z > 684) continue;
      const t = rnd();
      if (t < 0.3) { const r = rnd() < 0.5 ? 1 : 0, [hx, hz] = r ? [1.25, 3.05] : [3.05, 1.25]; if (!spot(x - hx - 1.2, z - hz - 1.2, x + hx + 1.2, z + hz + 1.2, { inFlag: true })) continue; const y = Math.min(gy(x - hx, z - hz), gy(x + hx, z + hz), gy(x, z)) - 0.05; container(ww, x, z, r, y, pick(ccols)); if (rnd() < 0.4) container(ww, x, z, r, y + 2.6, pick(ccols)); n++; }
      else if (t < 0.55) { if (!spot(x - 1.4, z - 1.4, x + 2.6, z + 2.6, { inFlag: true })) continue; P.crates(ww, x, z, 3 + Math.floor(rnd() * 4), { rnd }); n++; }
      else if (t < 0.7) { if (!spot(x - 1.2, z - 1.2, x + 2, z + 2, { inFlag: true })) continue; P.barrels(ww, x, z, 3 + Math.floor(rnd() * 4), { rnd }); n++; }
      else if (t < 0.85) { const L = 4 + rnd() * 4, hor = rnd() < 0.5; if (!spot(x - (hor ? L / 2 : 0.6) - 0.8, z - (hor ? 0.6 : L / 2) - 0.8, x + (hor ? L / 2 : 0.6) + 0.8, z + (hor ? 0.6 : L / 2) + 0.8, { inFlag: true })) continue; if (hor) P.jerseyRun(ww, x - L / 2, z, x + L / 2, z); else P.jerseyRun(ww, x, z - L / 2, x, z + L / 2); n++; }
      else { if (!spot(x - 1.2, z - 1, x + 1.2, z + 1, { inFlag: true })) continue; P.pallets(ww, x, z, 0.8 + rnd() * 1.2); n++; }
    }
    // 塀（北と西と東の一部。道で切れて門になる）
    fenceRun('wall', 494, 505, 646, 505, { h: 2.4 }); fenceRun('wall', 494, 505, 494, 690, { h: 2.4 }); fenceRun('wall', 646, 505, 646, 550, { h: 2.4 });
    // 東の門の防護柵
    P.jerseyRun(ww, 628, 690, 628, 696); P.jerseyRun(ww, 620, 704, 620, 710);
  }
  // ---- 橋（C）: 両岸の検問（ずらした防護柵・土のう・焼けた車・対戦車の障害物）・川床の岩
  {
    const xa = riverX(700) - 26, xb = riverX(700) + 26;
    // 12-24: 4 つとも外側へ 3m ずらし、真ん中に幅 6.5m のまっすぐな通り道を作った。前は 7m おきに互い違いで車線をふさいでいて、
    //  長さ 7.65m の装甲車と幅 3.8m の戦車は、ハンドルをどう切っても通れなかった（ボットも人も、柵に当たるか、よけて川岸へ下りた）
    P.jerseyRun(ww, xa - 8, 691, xa - 8, 697); P.jerseyRun(ww, xa - 15, 703.5, xa - 15, 709.5);
    P.jerseyRun(ww, xb + 8, 703.5, xb + 8, 709.5); P.jerseyRun(ww, xb + 15, 691, xb + 15, 697);
    sandbags(ww, xa - 18, 712.5, xa - 11, 712.5, gy(xa - 14, 712.5)); sandbags(ww, xb + 11, 687.5, xb + 18, 687.5, gy(xb + 14, 687.5));
    sandbags(ww, xa - 4, 686, xa - 4, 691, gy(xa - 4, 688)); sandbags(ww, xb + 4, 709, xb + 4, 714, gy(xb + 4, 712));
    // 12-24: 東の焼けた車は、向かいに止めてある車との間が 4.1m しかなかったので、歩道へ寄せた（間は 6.1m）
    P.wreck(ww, xa - 24, 703, 0, { rnd }); P.wreck(ww, xb + 30, 695, 2, { rnd });
    for (const [x, z] of [[xa - 6, 719], [xb + 7, 681], [xa - 9, 681], [xb + 9, 719], [xa - 20, 690], [xb + 21, 710]]) P.tankTrap(ww, x, z);
    // 川の中の岩（水面から頭を出す大きな岩だけ。沈んだ見えない岩に足をとられないように）
    for (let k = 0; k < 34; k++) { const z = 540 + rnd() * 360, x = riverX(z) + (rnd() - 0.5) * 14 * riverS(z), s = 0.9 + rnd() * 1.7; if (Math.abs(z - 700) < 12) continue; if (gy(x, z) + 0.8 * s < ww.waterLevel(z) + 0.3) continue; rock(ww, x, z, s, rnd); }
  }
  // ---- 電波塔の丘（E）: 壕の縁の土のう・ヘスコ・対戦車の障害物・掩体・アンテナ・トラック
  {
    const cxh = 860, czh = 503;
    for (let k = 0; k + 1 < TRENCH.length; k++) {
      const [ax, az] = TRENCH[k], [bx, bz] = TRENCH[k + 1];
      // 外側（丘の中心から遠い側）へ 2.9m ずらした縁に土のう（両端は少し短く）
      const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      let nx = -uz, nz = ux; const mx = (ax + bx) / 2, mz = (az + bz) / 2; if ((mx - cxh) * nx + (mz - czh) * nz < 0) { nx = -nx; nz = -nz; }
      const o = 2.9, t0 = L * 0.18, t1 = L * 0.82;
      sandLine(ax + ux * t0 + nx * o, az + uz * t0 + nz * o, ax + ux * t1 + nx * o, az + uz * t1 + nz * o);
    }
    P.hesco(ww, 845, 474, 857, 474); P.hesco(ww, 866, 534, 878, 534); P.hesco(ww, 893, 498, 893, 508); P.hesco(ww, 826, 500, 826, 510);
    for (const [x, z] of [[806, 486], [804, 514], [910, 455], [918, 540], [858, 440], [868, 562], [830, 452], [896, 566]]) P.tankTrap(ww, x, z);
    P.foxhole(ww, 800, 500, 'e'); P.foxhole(ww, 920, 505, 'w');
    // 12-03「実際にある場所のような作り込み」: 丘の上の中継所（実在の無線の中継所の作り: 金網の囲いと門・格子の鉄塔・機器の小屋・
    //  非常用の発電機・ケーブルの台・案内の札）を、あとから兵が陣地にした形（囲いの外に土のうの銃座・ヘスコ）
    { const x = 862, z = 503, y = gy(x, z);
      addBox(ww, { x0: x - 1.8, z0: z - 1.8, x1: x + 1.8, z1: z + 1.8, y0: y - 0.3, y1: y + 0.45, mat: M.CONCRETE, kind: 'wall', col: '#8f8e86', layer: 1 });
      P.latticeTower(ww, x, z, 32);
      // 金網の囲い（16×16m。北西と南東の角の外に見張りの塔。南の真ん中に門＝4m あける）
      const fx0 = 854, fz0 = 494, fx1 = 870, fz1 = 510;
      P.chainFence(ww, fx0, fz0, fx1, fz0); P.chainFence(ww, fx0, fz0, fx0, fz1); P.chainFence(ww, fx1, fz0, fx1, fz1);
      P.chainFence(ww, fx0, fz1, x - 2, fz1); P.chainFence(ww, x + 2, fz1, fx1, fz1);
      // 門の柱と開いた扉
      for (const gx of [x - 2, x + 2]) addBox(ww, { x0: gx - 0.08, z0: fz1 - 0.08, x1: gx + 0.08, z1: fz1 + 0.08, y0: gy(gx, fz1) - 0.3, y1: gy(gx, fz1) + 2.5, mat: M.METAL, kind: 'fence', col: '#6f7477', layer: 11, opaque: false, walk: false, far: true });
      addBox(ww, { x0: x - 2 - 0.03, z0: fz1, x1: x - 2 + 0.03, z1: fz1 + 1.9, y0: gy(x - 2, fz1) + 0.1, y1: gy(x - 2, fz1) + 2.1, mat: M.METAL, kind: 'fence', col: '#8d9396', layer: 11, opaque: false, walk: false, detail: true });
      // 機器の小屋 2 つ・発電機・ケーブルの台（小屋から塔へ）
      P.shelter(ww, 857, 497, 0); P.shelter(ww, 867.5, 506, 1, { col: '#bfbcae' });
      { const gx = 867, gz = 497.5, g0 = gy(gx, gz); addBox(ww, { x0: gx - 1.3, z0: gz - 0.7, x1: gx + 1.3, z1: gz + 0.7, y0: g0 - 0.1, y1: g0 + 1.5, mat: M.METAL, kind: 'cover', col: '#5d6b4c', far: true, layer: 20 }); addBox(ww, { x0: gx - 1.5, z0: gz - 0.9, x1: gx + 1.5, z1: gz + 0.9, y0: g0 - 0.2, y1: g0 + 0.05, mat: M.CONCRETE, kind: 'trim', col: '#8f8e86', detail: true, walk: false }); }
      { const cy = gy(857, 498.5); addBox(ww, { x0: 857.5, z0: 498.3, x1: x - 1.25, z1: 498.7, y0: cy + 2.0, y1: cy + 2.08, mat: M.METAL, kind: 'trim', col: '#77797b', layer: 20, detail: true, walk: false }); }
      // 囲いの外: 土のうの銃座（U の字）を 4 か所
      for (const [ux, uz, o2] of [[862, 481, 'n'], [878, 490, 'n'], [855, 523, 's'], [884, 518, 's']]) {
        const yy = gy(ux, uz), dz = o2 === 'n' ? -1 : 1;
        sandbags(ww, ux - 1.6, uz + dz * 1.4, ux + 1.6, uz + dz * 1.4, yy); sandbags(ww, ux - 1.9, uz - 0.6 * dz, ux - 1.9, uz + 1.2 * dz, yy); sandbags(ww, ux + 1.9, uz - 0.6 * dz, ux + 1.9, uz + 1.2 * dz, yy);
      }
    }
    carAt(842, 540, 1, 'truck', { inFlag: true, col: '#56604a', cab: '#4a5440' });
    for (const [x, z] of [[871, 483], [849, 520]]) if (spot(x - 0.7, z - 0.7, x + 2, z + 2, { inFlag: true })) P.crates(ww, x, z, 4, { rnd });
    if (spot(876, 520, 878.6, 522.6, { inFlag: true })) P.barrels(ww, 877, 521, 4, { rnd });
    P.jerseyRun(ww, 818, 540, 830, 540);
  }
  // ---- 農場（A）: サイロ・給水塔・干し草・丸太・柵・石垣・生け垣・トラック
  {
    for (const [x, z] of [[507, 900], [516, 900]]) if (spot(x - 3.4, z - 3.4, x + 3.4, z + 3.4)) P.silo(ww, x, z, 3.2, 12, { col: '#c9c6bd' });
    if (spot(458, 905, 464, 911)) P.waterTower(ww, 461, 908, { h: 9, col: '#9c9a8e' });
    for (const [x, z] of [[476, 846], [461, 874], [449, 870], [489, 857], [470, 885], [497, 866]]) if (spot(x - 1, z - 1, x + 4.2, z + 2.6, { inFlag: true })) P.hay(ww, x, z, 2 + Math.floor(rnd() * 3), { rnd });
    if (spot(442.5, 846, 445.5, 852)) P.logs(ww, 444, 849, 1);
    carAt(470, 830, 0, 'pickup'); carAt(503, 880, 1, 'truck', { col: '#a33a2c' });
    fenceRun('railFence', 406, 818, 524, 818); fenceRun('railFence', 406, 818, 406, 922); fenceRun('railFence', 406, 922, 470, 922);
    fenceRun('stoneWall', 380, 790, 520, 790); fenceRun('hedge', 532, 870, 532, 940);
    // 12-03「実際にある場所のような作り込み」: 農家の庭先（トラクターと荷車・燃料のタンク・水槽・堆肥の山・干し草の山・パレット・ドラム缶・薪）
    // 置けなければ少しずつずらして探す（建物・道・ほかの物を避ける）。置けた数を ww.farmN に
    let farmN = 0;
    const farmPut = (x, z, hx, hz, f) => { for (let k = 0; k < 24; k++) { const a = k * 2.4, d = k ? 1.5 + k * 0.6 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (spot(px - hx, pz - hz, px + hx, pz + hz, { inFlag: true })) { f(px, pz); farmN++; return true; } } return false; };
    farmPut(480, 871, 4.6, 1.4, (x, z) => { P.tractor(ww, x + 2.3, z, 0); P.trailer(ww, x - 2.6, z, 0); });
    farmPut(452, 852, 1.6, 0.9, (x, z) => P.fuelTank(ww, x, z, 1));
    farmPut(440, 888, 1.6, 0.6, (x, z) => P.trough(ww, x, z, 0));
    farmPut(428, 870, 2.8, 2.3, (x, z) => P.dungHeap(ww, x, z));
    for (const [x, z] of [[488, 842], [455, 840], [492, 878]]) farmPut(x + 1.6, z + 0.8, 2.6, 1.6, (px, pz) => P.hay(ww, px - 1.6, pz - 0.8, 3 + Math.floor(rnd() * 3), { rnd }));
    farmPut(466, 838, 1.2, 1.0, (x, z) => P.pallets(ww, x, z, 1.0));
    farmPut(500, 852, 1.6, 1.6, (x, z) => P.barrels(ww, x - 0.5, z - 0.5, 3, { rnd }));
    farmPut(447, 878, 2.3, 1.2, (x, z) => P.logs(ww, x, z, 0));
    ww.farmN = farmN;
  }
  // ---- 東の村（F）: 車・石垣・生け垣・給水塔・木箱・土のう
  {
    parkAlong(972, 885, 1052, 885, 0.5); parkAlong(1012, 860, 1012, 948, 0.45);
    fenceRun('stoneWall', 955, 848, 1065, 848); fenceRun('hedge', 955, 958, 1060, 958); fenceRun('stoneWall', 955, 848, 955, 958);
    if (spot(1046, 862, 1052, 868)) P.waterTower(ww, 1049, 865);
    for (const [x, z] of [[1000, 910], [1022, 893]]) if (spot(x - 1, z - 1, x + 2, z + 2, { inFlag: true })) P.crates(ww, x, z, 3, { rnd });
    for (const [x0, z0, x1, z1] of [[996, 896, 1001, 896], [1019, 906, 1019, 911]]) if (spot(Math.min(x0, x1) - 0.4, Math.min(z0, z1) - 0.4, Math.max(x0, x1) + 0.4, Math.max(z0, z1) + 0.4, { inFlag: true })) sandbags(ww, x0, z0, x1, z1, gy(x0, z0) - 0.05);
  }
  // ---- 十字路（H）: 給油機の車・路肩の車・防護柵
  {
    P.car(ww, 685, 986.5, 1, { rnd }); occRect(683, 983, 687, 990);
    parkAlong(520, 1000, 800, 1000, 0.45); parkAlong(650, 900, 650, 1110, 0.35);
    P.jerseyRun(ww, 640, 1014, 646, 1014); P.jerseyRun(ww, 655, 986, 661, 986);
    for (const [x, z] of [[636, 990], [664, 1011]]) if (spot(x - 1, z - 1, x + 2, z + 2, { inFlag: true })) P.crates(ww, x, z, 3, { rnd });
    if (spot(626, 1010, 632, 1013)) P.wreck(ww, 629, 1011.5, 0, { rnd });
  }
  // ---- 石切り場（G）: 大きな岩・砕く機械・ダンプ・砂利の山
  {
    for (let k = 0; k < 26; k++) { const a = rnd() * Math.PI * 2, r = 12 + rnd() * 40, x = 330 + Math.cos(a) * r, z = 470 + Math.sin(a) * r; if (spot(x - 3, z - 3, x + 3, z + 3, { inFlag: true })) rock(ww, x, z, 1.5 + rnd() * 3, rnd); }
    { const x = 346, z = 497, y = gy(x, z); if (spot(x - 3.5, z - 3.5, x + 19, z + 3.5)) {
      addBox(ww, { x0: x - 3, z0: z - 3, x1: x + 3, z1: z + 3, y0: y - 0.3, y1: y + 7, mat: M.METAL, kind: 'wall', col: '#b0892a', layer: 10, far: true });
      addBox(ww, { x0: x - 3.3, z0: z - 3.3, x1: x + 3.3, z1: z + 3.3, y0: y + 7, y1: y + 7.4, mat: M.METAL, kind: 'trim', col: '#6d6f72', layer: 10, far: true, walk: false });
      addBox(ww, { x0: x + 3, z0: z - 0.8, x1: x + 18, z1: z + 0.8, y0: y + 3.6, y1: y + 4.2, mat: M.METAL, kind: 'wall', col: '#6d6f72', layer: 10, far: true, walk: false });
      for (const px of [x + 8, x + 13, x + 17.5]) addBox(ww, { x0: px - 0.15, z0: z - 0.15, x1: px + 0.15, z1: z + 0.15, y0: y - 0.2, y1: y + 3.6, mat: M.METAL, kind: 'pole', col: '#55585b', layer: 10, walk: false, detail: true }); } }
    for (const [x, z, r] of [[318, 440, 0], [356, 470, 1], [306, 520, 2]]) carAt(x, z, r, 'truck', { inFlag: true, col: '#c9a84a', cab: '#c9a84a' });
    for (const [x, z] of [[368, 502], [300, 482], [322, 452]]) P.rubble(ww, x, z, 9, { rnd });
  }
  // ---- 本陣（6つ）: テント・コンテナ・土のう・ヘスコ・トラック
  for (const [x, z] of HQS) {
    container(ww, x - 12, z - 8, 0, gy(x - 12, z - 8) - 0.05, '#56604a'); container(ww, x + 12, z + 8, 0, gy(x + 12, z + 8) - 0.05, '#56604a');
    sandbags(ww, x - 8, z + 14, x + 8, z + 14, gy(x, z + 14) - 0.05);
    P.hesco(ww, x - 18, z - 16, x - 4, z - 16); P.hesco(ww, x + 4, z + 18, x + 18, z + 18);
    // 12-04: テント 2 つ目は道の上にあった（車が通れない）。路肩の外へ。トラックはその後ろ
    P.truck(ww, x + 14, z - 15, x < 700 ? 0 : 2, { rnd, col: '#56604a', cab: '#4a5440' });
    P.tent(ww, x - 14, z + 10, 0); P.tent(ww, x + 16, z - 10, 1, { col: '#666b50' });
    P.crates(ww, x - 4, z - 12, 4, { rnd });
  }
  // ---- 前哨（拠点の間）: ヘスコと土のうの囲い・テント・木箱
  //  （12-10: 川に水を流したので、川床にあった前哨（655, 860）は東の岸の上へ）
  for (const [x, z] of [[515, 742], [708, 885], [925, 832], [722, 560], [405, 560], [1002, 760], [560, 965], [770, 1085], [960, 520], [420, 990]]) {
    if (!isFree(x - 9, z - 9, x + 9, z + 9) || roadDist(x, z) < 12 || nearRiver(x - 9, z - 9, x + 9, z + 9, 15)) continue;
    occRect(x - 9, z - 9, x + 9, z + 9);
    P.hesco(ww, x - 8, z - 8, x + 2, z - 8); P.hesco(ww, x - 8, z - 6.9, x - 8, z + 4);
    sandbags(ww, x - 1, z + 7.5, x + 8, z + 7.5, gy(x + 3, z + 7.5) - 0.05); sandbags(ww, x + 7.5, z - 3, x + 7.5, z + 6.8, gy(x + 7.5, z + 2) - 0.05);
    P.tent(ww, x - 3, z + 1, rnd() < 0.5 ? 0 : 1);
    P.crates(ww, x + 3, z - 5, 3, { rnd }); if (rnd() < 0.5) P.barrels(ww, x + 4, z + 3, 3, { rnd });
  }
  // ---- 道: 焼けた車（道の上と路肩）・がれき・電柱
  const POLES = [];
  for (const ri of [0, 2, 3, 4, 5, 6]) {
    const r = ROADS[ri];
    for (let k = 0; k + 1 < r.length; k++) {
      const [ax, az] = r[k], [bx, bz] = r[k + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, rot0 = Math.abs(ux) > Math.abs(uz) ? 0 : 1;
      for (let s = 15; s < L - 15; s += 32 + rnd() * 36) {
        const x = ax + ux * s, z = az + uz * s, onRoad = rnd() < 0.4, side = rnd() < 0.5 ? -1 : 1, off = onRoad ? (rnd() - 0.5) * 3 : side * (6 + rnd() * 3);
        const px = x - uz * off, pz = z + ux * off;
        if (px > 700 && px < 905 && pz > 600 && pz < 850) continue; // 町の中は別に
        const t = rnd();
        if (t < 0.55) { const [hx, hz] = rot0 ? [1.0, 2.3] : [2.3, 1.0]; if (spot(px - hx, pz - hz, px + hx, pz + hz, { onRoad: true })) P.wreck(ww, px, pz, rot0 + (rnd() < 0.5 ? 0 : 2), { rnd }); }
        else if (t < 0.75) { if (spot(px - 1.8, pz - 1.8, px + 1.8, pz + 1.8, { onRoad: true })) P.rubble(ww, px, pz, 6, { rnd }); }
        else if (!onRoad) { if (spot(px - 2, pz - 2, px + 2, pz + 2)) P.crates(ww, px - 0.5, pz - 0.5, 2 + Math.floor(rnd() * 3), { rnd }); }
      }
      // 電柱（大通りと南北の道）と電線: 腕木は道に直角。となりの電柱までが 60m 以内なら電線を張る
      if (ri === 0 || ri === 3 || ri === 5 || ri === 6) { let prev = null; for (let s = 10; s < L; s += 46) { const x = ax + ux * s - uz * 7.6, z = az + uz * s + ux * 7.6; if (!(x > 700 && x < 905 && z > 600 && z < 850) && spot(x - 0.4, z - 0.4, x + 0.4, z + 0.4)) { const pts = P.pole(ww, x, z, { dir: Math.abs(ux) > Math.abs(uz) ? 'x' : 'z' }); POLES.push({ x, z, pts }); if (prev && Math.hypot(prev.x - x, prev.z - z) < 60) P.wires(ww, prev.pts, pts); prev = { x, z, pts }; } else prev = null; } }
    }
  }
  // ---- 畑: 町・工場・村・十字路・石切り場・丘・森・川・本陣・拠点を避けた所を、少しずらした格子で区切る。
  //   麦（高い草で伏せると隠れる）・耕した土・牧草・ただの草地。縁の一部に生け垣・石垣・柵、ときどき木の列
  const NOFIELD = [[690, 595, 910, 855], [488, 500, 652, 696], [948, 840, 1072, 966], [556, 928, 772, 1122], [398, 806, 534, 928]];
  const forestAt = (x, z) => fbm(x, z, 260, 3, 21) > 0.06;
  ww.fields = [];
  {
    let z = 140;
    while (z < 1260) {
      const ch = 60 + rnd() * 40; let x = 140;
      while (x < 1260) {
        const cw = 70 + rnd() * 45, f = { x0: x + 3, z0: z + 3, x1: Math.min(1262, x + cw) - 3, z1: Math.min(1262, z + ch) - 3 };
        x += cw;
        const mx = (f.x0 + f.x1) / 2, mz = (f.z0 + f.z1) / 2;
        if (f.x1 - f.x0 < 30 || f.z1 - f.z0 < 25) continue;
        if (NOFIELD.some(([a, b, c, d]) => f.x1 > a && f.x0 < c && f.z1 > b && f.z0 < d)) continue;
        if (Math.hypot((mx - 330) / 1.15, mz - 470) < 95 || Math.hypot(mx - 860, mz - 500) < 105) continue;
        if (FL.some(fl => { const cx = Math.max(f.x0, Math.min(fl.x, f.x1)), cz = Math.max(f.z0, Math.min(fl.z, f.z1)); return Math.hypot(cx - fl.x, cz - fl.z) < fl.r + 12; })) continue;
        if (HQS.some(([hx, hz]) => hx > f.x0 - 30 && hx < f.x1 + 30 && hz > f.z0 - 30 && hz < f.z1 + 30)) continue;
        if (nearRiver(f.x0, f.z0, f.x1, f.z1, 18)) continue;
        if ([[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1], [mx, mz]].filter(([px, pz]) => forestAt(px, pz)).length >= 2) continue;
        const t = rnd();
        f.kind = t < 0.28 ? 'wheat' : t < 0.48 ? 'plow' : t < 0.72 ? 'pasture' : null;
        f.dir = rnd() < 0.5 ? 'x' : 'z';
        if (f.kind) ww.fields.push(f);
        // 縁（生け垣・石垣・柵）と木の列
        for (const [ax, az, bx, bz] of [[f.x0 - 1.6, f.z0 - 1.6, f.x1 + 1.6, f.z0 - 1.6], [f.x0 - 1.6, f.z1 + 1.6, f.x1 + 1.6, f.z1 + 1.6], [f.x0 - 1.6, f.z0 - 1.6, f.x0 - 1.6, f.z1 + 1.6], [f.x1 + 1.6, f.z0 - 1.6, f.x1 + 1.6, f.z1 + 1.6]]) {
          const e = rnd();
          if (e < 0.22) fenceRun('hedge', ax, az, bx, bz, { h: 1.4 + rnd() * 0.7, min: 6 });
          else if (e < 0.33) fenceRun('stoneWall', ax, az, bx, bz, { min: 6 });
          else if (e < 0.4) fenceRun('railFence', ax, az, bx, bz, { min: 6 });
          else if (e < 0.52) lines.push([ax, az, bx, bz, 'tree']);
          else if (e < 0.68) lines.push([ax, az, bx, bz, 'bush']);
        }
      }
      z += ch;
    }
  }
  // 果樹園（農場の東）とぶどう畑（村の南）
  ww.fields.push({ x0: 538, z0: 838, x1: 606, z1: 902, kind: 'orchard', dir: 'x' }, { x0: 960, z0: 972, x1: 1060, z1: 1036, kind: 'vine', dir: 'x' });
  for (let x = 543; x < 604; x += 7) for (let z = 843; z < 900; z += 7) {
    const px = x + (rnd() - 0.5) * 1.2, pz = z + (rnd() - 0.5) * 1.2;
    if (!isFree(px - 1, pz - 1, px + 1, pz + 1) || roadDist(px, pz) < 6) continue;
    const y = gy(px, pz), sc = 0.55 + rnd() * 0.15; const c = addCyl(ww, { x: px, z: pz, r: 0.18 * sc, y0: y - 0.2, y1: y + 6 * sc, mat: M.WOOD, kind: 'oak' });
    (ww.trees || (ww.trees = [])).push({ x: px, y, z: pz, s: sc, kind: 'oak', cyl: c.id }); occRect(px - 0.6, pz - 0.6, px + 0.6, pz + 0.6);
  }
  for (let z = 976; z < 1034; z += 3.2) fenceRun('vineRow', 964, z, 1056, z, { min: 6 });
  // ---- 掩体（拠点の間の開けた所）・干し草・丸太・焼けた車・がれき
  for (const [x, z, o] of [[628, 676, 'w'], [744, 600, 'e'], [690, 620, 'n'], [702, 812, 's'], [600, 724, 'w'], [905, 742, 'e'], [520, 760, 'n'], [760, 470, 'e'], [940, 560, 'w'], [600, 470, 's'], [420, 760, 'e'], [960, 760, 'w'], [560, 940, 'n'], [820, 950, 's'], [380, 600, 'e'], [1100, 760, 'w']]) if (spot(x - 3, z - 3, x + 3, z + 3)) P.foxhole(ww, x, z, o);
  for (let k = 0; k < 40; k++) {
    const x = 160 + rnd() * 1080, z = 160 + rnd() * 1080;
    if (FL.some(f => Math.hypot(f.x - x, f.z - z) < f.r + 10) || HQS.some(([hx, hz]) => Math.hypot(hx - x, hz - z) < 30)) continue;
    if (x > 690 && x < 910 && z > 595 && z < 855) continue;
    const t = rnd();
    if (t < 0.45) { if (spot(x - 1, z - 1, x + 4.2, z + 2.6)) P.hay(ww, x, z, 2 + Math.floor(rnd() * 4), { rnd }); }
    else if (t < 0.7) { if (spot(x - 2.2, z - 2.2, x + 2.2, z + 2.2)) P.logs(ww, x, z, Math.floor(rnd() * 2)); }
    else if (t < 0.85) { if (spot(x - 2.4, z - 1.1, x + 2.4, z + 1.1)) P.wreck(ww, x, z, rnd() < 0.5 ? 0 : 2, { rnd }); }
    else { if (spot(x - 1.8, z - 1.8, x + 1.8, z + 1.8)) P.rubble(ww, x, z, 6, { rnd }); }
  }

  // ---- 橋（川の上の坂の板。両岸の高さが違うので、ゆるい坂でつなぐ。欄干は 4m ごとに坂に合わせる）
  for (const BR of BRIDGES) { const zc = BR.zc, z0 = zc - BR.hw, z1 = zc + BR.hw, xa = BR.xa, xb = BR.xb; const ya = Math.max(gy(xa, zc), BR.W + 3) + 0.05, yb = Math.max(gy(xb, zc), BR.W + 3) + 0.05;
    addRamp(ww, { x0: xa, z0, x1: xb, z1, y0: Math.min(ya, yb), y1: Math.max(ya, yb), dir: ya <= yb ? 'e' : 'w', th: 0.6, mat: M.CONCRETE, col: '#9b9a94', smooth: true, kind: 'bridge' });
    const N = Math.ceil((xb - xa) / 4);
    for (let s = 0; s < N; s++) {
      const a = xa + (xb - xa) * s / N, b = xa + (xb - xa) * (s + 1) / N, y = ya + (yb - ya) * ((s + 0.5) / N);
      addBox(ww, { x0: a, z0: z0 - 0.3, x1: b, z1: z0, y0: y - 0.2, y1: y + 1.0, mat: M.CONCRETE, kind: 'rail', col: '#9b9a94' });
      addBox(ww, { x0: a, z0: z1, x1: b, z1: z1 + 0.3, y0: y - 0.2, y1: y + 1.0, mat: M.CONCRETE, kind: 'rail', col: '#9b9a94' });
    }
    // 橋脚（川床から板の下まで）
    for (const t of [0.33, 0.66]) { const x = xa + (xb - xa) * t, y = ya + (yb - ya) * t; addBox(ww, { x0: x - 0.6, z0: z0 + 1, x1: x + 0.6, z1: z1 - 1, y0: Math.min(...[-0.6, 0, 0.6].flatMap(k => [z0 + 1, zc, z1 - 1].map(z => gy(x + k, z)))) - 0.5, y1: y - 0.6, mat: M.CONCRETE, kind: 'pier', col: '#8c8b85' }); }
    // 橋台（盛り土の端を止めるコンクリートの壁。板の端の下）
    if (BR.abA) addBox(ww, { x0: xa, z0: z0 - 0.3, x1: xa + 4, z1: z1 + 0.3, y0: BR.W - 0.6, y1: ya - 0.6, mat: M.CONCRETE, kind: 'pier', col: '#8c8b85' });
    if (BR.abB) addBox(ww, { x0: xb - 4, z0: z0 - 0.3, x1: xb, z1: z1 + 0.3, y0: BR.W - 0.6, y1: yb - 0.6, mat: M.CONCRETE, kind: 'pier', col: '#8c8b85' }); }

  // =============================== 3. 木・茂み・岩 ===============================
  // 植生: 森（針葉樹が多い・下草の茂み）、道ぞいの茂みと木の列、
  // 小川と川岸の茂みと木、畑の縁の木の列と茂み、草地に散らばる茂みのかたまり、家のまわりの茂み
  const near = (x, z, m = 9) => {
    if (roadDist(x, z) < m) return true;
    if (Math.abs(x - riverX(z)) / riverS(z) < 14) return true;
    const i = Math.floor(x), j = Math.floor(z);
    for (let dj = -4; dj <= 4; dj += 2) for (let di = -4; di <= 4; di += 2) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < OW && jj < OW && occ[jj * OW + ii]) return true; }
    for (const [hx, hz] of HQS) if (Math.hypot(x - hx, z - hz) < 30) return true;
    for (const f of FL) if (Math.hypot(x - f.x, z - f.z) < f.r + 6) return true;
    return false;
  };
  // 舗装した所（広場の石畳・工場の構内のコンクリート）には木も茂みも生えない（12-03: 工場の構内の真ん中に茂みがあった）
  const inPaved = (x, z) => PAVED.some(([a, b, c, d]) => x > a - 1 && x < c + 1 && z > b - 1 && z < d + 1);
  const inField = (x, z) => ww.fields.some(f => x > f.x0 - 1 && x < f.x1 + 1 && z > f.z0 - 1 && z < f.z1 + 1 && f.kind !== 'orchard');
  ww.trees = ww.trees || [];
  const tree = (x, z, s, kind) => { const y = gy(x, z); const c = addCyl(ww, { x, z, r: (kind === 'pine' ? 0.22 : 0.24) * s, y0: y - 0.2, y1: y + 6 * s, mat: M.WOOD, kind }); ww.trees.push({ x, y, z, s, kind, cyl: c.id }); };
  // 茂み（1〜3つのかたまり）。重ならないよう小さく升目を埋める
  const bush = (x, z, sc = 1) => {
    const r = (0.8 + rnd() * 0.8) * sc, h = (0.9 + rnd() * 0.9) * sc;
    if (roadDist(x, z) < 5.4 || Math.abs(x - riverX(z)) / riverS(z) < 11 || !isFree(x - r * 0.7, z - r * 0.7, x + r * 0.7, z + r * 0.7)) return false;
    if (FL.some(f => Math.hypot(x - f.x, z - f.z) < f.r * 0.45) || x < 70 || z < 70 || x > SIZE - 70 || z > SIZE - 70 || inPaved(x, z)) return false;
    addBush(ww, { x, z, y: gy(x, z), r, h });
    occRect(x - 0.4, z - 0.4, x + 0.4, z + 0.4);
    return true;
  };
  const clump = (x, z, n, spread = 2.2, sc = 1) => { let k = 0; for (let m = 0; m < n; m++) if (bush(x + (rnd() - 0.5) * spread * 2, z + (rnd() - 0.5) * spread * 2, sc)) k++; return k; };
  const TOWNS = [[692, 598, 908, 852], [950, 842, 1070, 962], [558, 930, 770, 1120]];
  const inTown = (x, z) => TOWNS.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);
  // 森（密度の濃い所。丘の上と端は針葉樹）と、まばらな木
  for (let k = 0; k < 14000; k++) {
    const x = 60 + rnd() * (SIZE - 120), z = 60 + rnd() * (SIZE - 120);
    const dens = fbm(x, z, 260, 3, 21);
    // 森の芯は濃く、縁はまばら、外はたまに1本
    if (dens < 0.1 ? rnd() > 0.03 : rnd() > 0.45 + (dens - 0.1) * 4) continue;
    if (near(x, z) || inField(x, z) || inTown(x, z) || inPaved(x, z)) continue;
    const hill = gy(x, z) > 18 || Math.max(Math.abs(x - CX), Math.abs(z - CZ)) > 560;
    tree(x, z, 0.8 + rnd() * 0.65, rnd() < (hill ? 0.85 : 0.6) ? 'pine' : 'oak');
    if (dens > 0.16 && rnd() < 0.35) clump(x + (rnd() - 0.5) * 6, z + (rnd() - 0.5) * 6, 1 + Math.floor(rnd() * 2), 1.5);
  }
  // 道ぞい（町の外）: 両側に茂みのかたまり、ところどころ木の列
  for (const ri of [0, 1, 2, 3, 4, 5, 6]) {
    const r = ROADS[ri];
    for (let k = 0; k + 1 < r.length; k++) {
      const [ax, az] = r[k], [bx, bz] = r[k + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let s2 = 4; s2 < L - 4; s2 += 5 + rnd() * 7) for (const sd of [-1, 1]) {
        const off = 6.4 + rnd() * 2.8, x = ax + ux * s2 - uz * sd * off, z = az + uz * s2 + ux * sd * off;
        if (inTown(x, z) || nearJunc(x, z, 14)) continue;
        const t = rnd();
        if (t < 0.5) clump(x, z, 1 + Math.floor(rnd() * 3), 1.6);
        else if (t < 0.62 && !near(x - uz * sd * 3, z + ux * sd * 3, 9.5)) tree(x - uz * sd * 3.2, z + ux * sd * 3.2, 0.75 + rnd() * 0.4, rnd() < 0.65 ? 'oak' : 'pine');
      }
    }
  }
  // 小川: 両岸に茂みと木
  for (const c of CREEKS) for (let k = 0; k + 1 < c.length; k++) {
    const [ax, az] = c[k], [bx, bz] = c[k + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let s2 = 2; s2 < L; s2 += 3.5 + rnd() * 4) for (const sd of [-1, 1]) {
      const off = 3.6 + rnd() * 3.5, x = ax + ux * s2 - uz * sd * off, z = az + uz * s2 + ux * sd * off;
      if (inTown(x, z)) continue;
      const t = rnd();
      if (t < 0.55) clump(x, z, 1 + Math.floor(rnd() * 2), 1.3);
      else if (t < 0.75 && !near(x, z, 8)) tree(x, z, 0.75 + rnd() * 0.5, rnd() < 0.7 ? 'oak' : 'pine');
    }
  }
  // 川岸
  for (let z = 120; z < 1280; z += 5 + rnd() * 7) for (const sd of [-1, 1]) {
    const x = riverX(z) + sd * riverS(z) * (13.5 + rnd() * 6);
    if (inTown(x, z) || Math.abs(z - 700) < 26) continue;
    if (rnd() < 0.5) clump(x, z, 1 + Math.floor(rnd() * 2), 1.5);
    else if (rnd() < 0.25 && !near(x + sd * 3, z, 8)) tree(x + sd * 3, z, 0.8 + rnd() * 0.5, 'oak');
  }
  // 畑の縁の木の列と茂みの列
  for (const [ax, az, bx, bz, kind] of lines) {
    const L = Math.hypot(bx - ax, bz - az);
    for (let s2 = 3; s2 < L - 2; s2 += kind === 'tree' ? 8 + rnd() * 6 : 3 + rnd() * 4) {
      const x = ax + (bx - ax) * s2 / L + (rnd() - 0.5), z = az + (bz - az) * s2 / L + (rnd() - 0.5);
      if (kind === 'tree') { if (!near(x, z, 7)) tree(x, z, 0.8 + rnd() * 0.5, rnd() < 0.7 ? 'oak' : 'pine'); }
      else if (rnd() < 0.8) clump(x, z, 1 + Math.floor(rnd() * 2), 1.2);
    }
  }
  // 草地に散らばる茂みのかたまり
  for (let k = 0; k < 520; k++) {
    const x = 120 + rnd() * (SIZE - 240), z = 120 + rnd() * (SIZE - 240);
    if (inTown(x, z) || inField(x, z) || FL.some(f => Math.hypot(x - f.x, z - f.z) < f.r * 0.7)) continue;
    clump(x, z, 2 + Math.floor(rnd() * 4), 2.6);
  }
  // 家・納屋・小屋のまわり（庭の隅）
  for (const bd of ww.blds || []) {
    if (!['house', 'bungalow', 'barn', 'shed', 'chapel', 'ruin'].includes(bd.kind)) continue;
    const [x0, z0, x1, z1] = bd.rect;
    for (let m = 0; m < 2; m++) { if (rnd() < 0.45) continue; const sx = rnd() < 0.5 ? x0 - 1.8 : x1 + 1.8, sz = z0 + rnd() * (z1 - z0); bush(sx, sz, 0.75); }
  }
  // 町と村の庭の木
  for (let k = 0; k < 220; k++) {
    const [cx, cz, Rr] = pick([[800, 730, 105], [1010, 905, 55], [650, 1010, 60], [470, 865, 45]]);
    const x = cx + (rnd() - 0.5) * 2 * Rr, z = cz + (rnd() - 0.5) * 2 * Rr;
    if (roadDist(x, z) < 6.5 || rdist(x, z) < 16 || !isFree(x - 1.5, z - 1.5, x + 1.5, z + 1.5) || FL.some(f => Math.hypot(x - f.x, z - f.z) < f.r * 0.6)) continue;
    tree(x, z, 0.65 + rnd() * 0.4, 'oak');
    occRect(x - 1, z - 1, x + 1, z + 1);
  }
  // 岩（ばらばらに・群れで。丘と端に多い）
  for (let k = 0; k < 260; k++) { const x = 80 + rnd() * (SIZE - 160), z = 80 + rnd() * (SIZE - 160); if (near(x, z) || inField(x, z) || inTown(x, z)) continue; rock(ww, x, z, 0.8 + rnd() * 2.2, rnd); }
  for (let k = 0; k < 40; k++) {
    const x = 160 + rnd() * 1080, z = 160 + rnd() * 1080; if (near(x, z) || inField(x, z) || inTown(x, z)) continue;
    for (let m = 0; m < 4 + Math.floor(rnd() * 4); m++) { const px = x + (rnd() - 0.5) * 12, pz = z + (rnd() - 0.5) * 12; if (!near(px, pz)) rock(ww, px, pz, 1 + rnd() * 2.4, rnd); }
  }
  // 引き込み線（電柱から家へ）: 電柱から 3〜32m の家・平屋・店・食堂・事務所・集会所・納屋へ、いちばん近い電柱から 1 本。
  //  電柱の腕木の 2m ほど下（低圧の線の金具）から、家の電柱側の壁の軒の下（碍子の金具）へ。間に別の建物がある時は張らない
  { const KD = new Set(['house', 'bungalow', 'shop', 'diner', 'office', 'chapel', 'barn', 'gas', 'apartment']), B2 = ww.blds || [];
    const inOther = (bd, x, z) => B2.some(o => o !== bd && x > o.rect[0] - 0.3 && x < o.rect[2] + 0.3 && z > o.rect[1] - 0.3 && z < o.rect[3] + 0.3);
    for (const bd of B2) {
      if (!KD.has(bd.kind)) continue;
      const [x0, z0, x1, z1] = bd.rect;
      let best = null, bdist = 1e9;
      for (const q of POLES) { const cx = Math.max(x0, Math.min(x1, q.x)), cz = Math.max(z0, Math.min(z1, q.z)), d = Math.hypot(q.x - cx, q.z - cz); if (d < bdist) { bdist = d; best = { q, cx, cz }; } }
      if (!best || bdist > 32 || bdist < 3) continue;
      const { q, cx, cz } = best, dx = (cx - q.x) / bdist, dz = (cz - q.z) / bdist;
      let clear = true; for (let k = 1; k < 8; k++) { const t = k / 8; if (inOther(bd, q.x + (cx - q.x) * t, q.z + (cz - q.z) * t)) { clear = false; break; } }
      if (!clear) continue;
      const py = q.pts[1][1] - 2.3, hy = bd.y + Math.min(bd.floors || 1, 2) * 2.9 - 0.45;
      const a = [q.x + dx * 0.18, py, q.z + dz * 0.18]; let b = [cx - dx * 0.14, hy, cz - dz * 0.14];
      // 家の範囲の端に壁がない所（引っ込んだ入口・壁の低い側）: いちばん近い壁の、電柱の側の面へ付ける（前は、壁のない宙に金具が浮いた。0.1.159）
      { let w0 = null; for (const wb of ww.boxes) { if (wb.bld !== bd.id || (wb.kind !== 'wall' && wb.kind !== 'pillar') || wb.y1 < hy + 0.06 || wb.y0 > hy - 0.1) continue; const wx = Math.max(wb.x0, Math.min(wb.x1, b[0])), wz = Math.max(wb.z0, Math.min(wb.z1, b[2])), d = Math.hypot(wx - b[0], wz - b[2]); if (!w0 || d < w0.d) w0 = { d, wx, wz }; }
        if (w0 && w0.d > 0.2) { const ex = q.x - w0.wx, ez = q.z - w0.wz, el = Math.hypot(ex, ez) || 1; b = [w0.wx + ex / el * 0.08, hy, w0.wz + ez / el * 0.08]; } }
      const mc = { mat: M.METAL, kind: 'pole', col: '#4a4d4f', layer: 10, walk: false, detail: true };
      // 柱の側の金具は、腕木と同じ「柱の部品」: 電柱が倒れたら、いっしょに消える（前は一覧になく、倒れた後も 6.6m の高さに浮いて残った。0.1.159）。家の側の金具（hook）が消えたら、電線のはしも落ちる
      const on = addBox(ww, { x0: a[0] - 0.05, z0: a[2] - 0.05, x1: a[0] + 0.05, z1: a[2] + 0.05, y0: py - 0.25, y1: py + 0.08, ...mc }); if (q.pts.pole != null && ww.poleParts[q.pts.pole]) ww.poleParts[q.pts.pole].push(on.id);
      const hk = addBox(ww, { x0: b[0] - 0.06, z0: b[2] - 0.06, x1: b[0] + 0.06, z1: b[2] + 0.06, y0: hy - 0.1, y1: hy + 0.06, ...mc });
      (ww.wires || (ww.wires = [])).push({ a, b, sag: 0.02 * bdist, pa: q.pts.pole ?? -1, pb: -1, drop: 1, hook: hk.id });
    } }
  // 舗装（広場は石畳・工場の構内はコンクリート）と歩道（町の通り）
  ww.paved = PAVED;
  seat(ww);
  ww.walks = [[[704, 700], [902, 700]], [[748, 612], [748, 846]], [[840, 608], [840, 846]], [[748, 652], [884, 652]], [[700, 772], [884, 772]], [[790, 772], [790, 846]], [[790, 604], [790, 700]]];
  return finishWorld(ww);
}

// 斜面に置いた物の据え付け（0.1.159）: 土のうの列・荷の積み場の台は、低い側が浮かないように、底を地面の下まで伸ばす（上の高さは変えない）。岩は、浮いた分だけ沈める。
//  地面に着いている箱だけ（屋根の上の土のうなどは、そのまま）。箱の数と番号は変えない（保存とオンラインの箱の番号が同じ）
function seat(ww) {
  for (const b of ww.boxes) {
    const bag = b.kind === 'sandbag' || (b.kind === 'floor' && b.y1 - b.y0 < 1.5); if (!b.alive || (!bag && b.kind !== 'rock')) continue;
    let lo = 1e9, hi = -1e9; const nx = Math.max(1, Math.ceil((b.x1 - b.x0) / 0.5)), nz = Math.max(1, Math.ceil((b.z1 - b.z0) / 0.5)), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const u = i / nx * 2 - 1, v = j / nz * 2 - 1; if (!bag && u * u + v * v > 0.85) continue; const h = heightAt(ww, cx + u * (b.x1 - b.x0) / 2, cz + v * (b.z1 - b.z0) / 2); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (b.y0 > hi + 0.12 || b.y0 <= lo + 0.1) continue;
    if (bag) b.y0 = lo - 0.1; else { const dy = Math.min(b.y0 - lo - 0.05, (b.y1 - b.y0) * 0.5); b.y0 -= dy; b.y1 -= dy; }
  }
}
function rock(ww, x, z, s, rnd) {
  const y = heightAt(ww, x, z) - 0.3 * s;
  const col = ['#8a8780', '#7c7a74', '#95918a'][Math.floor(rnd() * 3)];
  addBox(ww, { x0: x - s, z0: z - s * 0.8, x1: x + s, z1: z + s * 0.8, y0: y, y1: y + s * 1.1, mat: M.CONCRETE, kind: 'rock', col });
  // 大きな岩: 横に小さめの岩を寄り添わせる（12-04 15:55「岩などは形や置き方が不自然」: 前は上に積んで雪だるまのようだった）
  if (s > 1.4) { const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, a = h * 6.28, d = s * 0.95, x2 = x + Math.cos(a) * d, z2 = z + Math.sin(a) * d, s2 = s * (0.45 + ((h * 7.31) % 1) * 0.15), y2 = heightAt(ww, x2, z2) - 0.3 * s2, wl = ww.waterAt ? ww.waterAt(x2, z2) : null; if (wl == null || y2 + s2 * 1.05 > wl + 0.25) addBox(ww, { x0: x2 - s2, z0: z2 - s2 * 0.85, x1: x2 + s2, z1: z2 + s2 * 0.85, y0: y2, y1: y2 + s2 * 1.05, mat: M.CONCRETE, kind: 'rock', col }); }
}
// 壕を掘る（折れ線ぞいに、底の半分の幅 w・深さ dp。底は平ら、縁は 1.6m でなだらか）。点ごとに一番近い線までの距離で一度だけ下げる
function carveTrench(ww, pts, w, dp) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  const i0 = Math.max(0, Math.floor((x0 - 6) / ww.hs)), i1 = Math.min(ww.HW - 1, Math.ceil((x1 + 6) / ww.hs));
  const j0 = Math.max(0, Math.floor((z0 - 6) / ww.hs)), j1 = Math.min(ww.HD - 1, Math.ceil((z1 + 6) / ww.hs));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = i * ww.hs, z = j * ww.hs;
    let d = 1e9;
    for (let k = 0; k + 1 < pts.length; k++) d = Math.min(d, segDist(x, z, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]));
    if (d > w + 1.6) continue;
    const k2 = d <= w ? 1 : 1 - (d - w) / 1.6;
    ww.h[j * ww.HW + i] -= dp * k2;
  }
}
