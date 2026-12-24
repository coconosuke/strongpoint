//  チームデスマッチには確実にいらない。ドミネーションは乗り物ないから爆撃はいらないが他はゲームバランスみて任せる」。
//  ここでは分隊長が分隊ポイントで:
//   ・土のう（100）: 目の前 1.6m に長さ 2.4m・高さ 1.0m・厚さ 0.6m の土のうの壁（土が詰まっていて小銃の弾を止める）。向きは 90° ごとにそろえる
//   ・HESCO（200）: 目の前 1.6m に 1.1m 四方・高さ 1.35m の土の箱（爆発にも強い）
//   ・補給の投下（300。分隊で 60 秒に 1 回）: 照準の先（250m まで）へ、輸送機が味方の本陣の側から来て箱を落とす（war/air.js。来るまで 15 秒・
//     落下傘で 15 秒ほど）。大きい弾薬箱 2 つ分（弾・包帯・投げ物・道具）。2 分半で消える。機体も箱も壊せる（12-10 20:25・20:27）
//   ・爆撃（1500。コンクエストだけ・チームで 150 秒に 1 回）: 照準の先へ、攻撃機が来て 250kg 爆弾 4 発を目標を中心に約 90m の列で落とす
//     （来るまで 11 秒。前は 105mm の榴弾 8 発の砲撃で、機体はなかった）。機体は撃ち落とせる
//  建てた物は撃たれても壊れない（爆発で土のうは崩れる＝消える。HESCO は戦車の砲弾・C4 で）。次の試合で消える
import { addBuilt, removeBuilt } from './destruct.js';
import { heightAt, raycast } from './world.js';
import { M } from '../engine/data/materials.js';
import { AMMOBOX, AIDBOX } from '../engine/ammobox.js';
import { spawnAir } from './air.js';
import { leadAct } from './squad.js';
import { keepOut } from './base.js';

export const CALLIN = {
  sandbag: { name: '土のう', cost: 100, build: true, modes: ['conquest', 'domination'] },
  hesco: { name: 'HESCO', cost: 200, build: true, modes: ['conquest', 'domination'] },
  supply: { name: '補給の投下', cost: 300, air: 'cargo', delay: 30, sqCool: 60, modes: ['conquest', 'domination'] },
  bomb: { name: '爆撃', cost: 1500, air: 'attack', delay: 17, cool: 150, modes: ['conquest'] },
};
export const CALLIN_ORDER = ['sandbag', 'hesco', 'supply', 'bomb'];
export const callinOK = (S, k) => !!(S.war && CALLIN[k] && S.m && CALLIN[k].modes.includes(S.m.mode));
const _rc = { out: [], seenProp: new Set(), seenDoor: new Set() };

// 照準の先の地面（250m まで。当たらなければ null）
export function aimPoint(S, w, a, eye, max = 250) {
  const cp = Math.cos(a.pitch), dx = Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = Math.cos(a.yaw) * cp;
  const hs = raycast(w, eye[0], eye[1], eye[2], dx, dy, dz, max, _rc);
  const h = hs.find(q => q.kind !== 'prop' || (w.cyls[q.cyl] && w.cyls[q.cyl].opaque));
  if (!h) return null;
  const x = eye[0] + dx * h.t0, z = eye[2] + dz * h.t0;
  return [x, heightAt(w, x, z), z];
}

// 要請する（分隊長だけ）。tgt: 照準の先 [x,y,z]（建てる物は使わない）。pl: 建てる物の置き場所と向き（下の buildSpec）。戻り値: 理由（できなかった時）か null
export function callIn(S, w, a, k, tgt, ev, pl, lg = null) {
  const m = S.m, C = CALLIN[k], key = a.team + ':' + a.squad, P = m.sqp || (m.sqp = {});
  const no = (why) => { ev.push({ e: 'callin', k: 'no', what: k, why, by: a.id, team: a.team }); return why; };
  if (!C || !callinOK(S, k)) return no('mode');
  if (!a.alive || a.down || !leadAct(S, a, lg) || a.veh) return no('who');
  if ((P[key] || 0) < C.cost) return no('pts');
  if (k === 'bomb') { const cd = m.bombCd || (m.bombCd = [0, 0]); if (cd[a.team] > S.t) return no('cool'); }
  if (C.sqCool) { const sc = m.sqCd || (m.sqCd = {}); if ((sc[key + k] || 0) > S.t) return no('cool'); }
  if (C.build) {
    const spec = buildSpec(S, w, a, k, pl);
    if (!spec) return no(keepOut(S, a.team, a.x, a.z) ? 'base' : 'place');
    const ks = addBuilt(w, spec);
    (S.built || (S.built = [])).push({ id: spec.id, team: a.team, k, hp: k === 'hesco' ? 3 : 1 });
    ev.push({ e: 'callin', k: 'build', what: k, by: a.id, team: a.team, spec, ks });
  } else {
    if (!tgt) return no('aim');
    if (k === 'bomb' && keepOut(S, a.team, tgt[0], tgt[2])) return no('base'); // 敵の本陣とそのまわりは狙えない（base.js）
    // 航空機（war/air.js）: 目標の印は味方にだけ見える（機体が消える・箱が着く・爆弾が落ちきるまで）
    const p = spawnAir(S, w, C.air, a.team, a.id, tgt, ev);
    (S.marks || (S.marks = [])).push({ id: p.id, k, team: a.team, x: tgt[0], y: tgt[1], z: tgt[2], t: S.t, until: S.t + Math.round(C.delay / S.dt) });
    if (k === 'bomb') m.bombCd[a.team] = S.t + Math.round(C.cool / S.dt);
    if (C.sqCool) m.sqCd[key + k] = S.t + Math.round(C.sqCool / S.dt);
    ev.push({ e: 'callin', k: 'call', what: k, by: a.id, team: a.team, x: tgt[0], y: tgt[1], z: tgt[2], delay: C.delay });
  }
  P[key] -= C.cost;
  ev.push({ e: 'sqp', team: a.team, sq: a.squad, pts: -C.cost, why: k, n: P[key] });
  return null;
}

// 建てる物の形（向きは 90° ごと。足もとがほぼ平らで、人・物・車と重ならない所だけ）。
//  pl なし（ボット）: 目の前 1.6m に、見ている向きと直角に。pl = { x, z, o }（12-10 19:02「選択した後半透明の表示が出て置き方（向きなど）
//  置き場所を確認して調整してから決定したら置く」）: 置く人が半透明の形で確かめて決めた所。足もとから 0.9〜5m・o は長い辺の向き（0: 東西・1: 南北）。
//  out: 置けない理由（'far' 遠い・近い / 'slope' 傾き・段 / 'block' 物・人・車と重なる）
export const BUILD_R = [0.9, 5];
export const buildDim = (k) => k === 'hesco' ? { L: 1.1, T: 1.1, H: 1.35 } : { L: 2.4, T: 0.6, H: 1.0 };
// 向き（12-11「建築物やアイテムの 360° 回転」）: pl.yaw は長い辺の向き（x = cos・z = sin。0 で東西、π/2 で南北）。どの角度でも置ける。
//  当たりは軸にそろった箱なので、斜めの時は 0.2m ほどの小さな箱を並べて形をなぞる（segs。見た目は 1 つの回した形: war/render.js）。
//  小さな箱は回した升を囲む箱（すき間なく覆う。面の外へは最大 10cm ほどのぎざぎざ）
//  軸にそろった向き（0°・90°。ボット・pl.o）は前と同じ 1 つの箱
const SEG = 0.2;
export function buildSegs(L, T, cx, cz, th) {
  const c = Math.cos(th), s = Math.sin(th), nL = Math.max(1, Math.ceil(L / SEG - 1e-6)), nT = Math.max(1, Math.ceil(T / SEG - 1e-6)), cl = L / nL, ct = T / nT;
  // ひとつの小さな升（cl × ct を th 回した物）を囲む箱（縮めると升の角が集まる所にすき間が開き、弾が抜ける）
  const ex = (Math.abs(c) * cl + Math.abs(s) * ct) / 2, ez = (Math.abs(s) * cl + Math.abs(c) * ct) / 2;
  const out = [];
  for (let i = 0; i < nL; i++) for (let j = 0; j < nT; j++) {
    const u = -L / 2 + cl * (i + 0.5), v = -T / 2 + ct * (j + 0.5), x = cx + c * u - s * v, z = cz + s * u + c * v;
    out.push({ x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez });
  }
  return out;
}
export function buildSpec(S, w, a, k, pl, out) {
  const { L, T, H } = buildDim(k), why = (r) => { if (out) out.why = r; return null; };
  let cx, cz, th;
  if (pl && Number.isFinite(pl.x) && Number.isFinite(pl.z)) {
    cx = pl.x; cz = pl.z; th = Number.isFinite(pl.yaw) ? pl.yaw : pl.o === 1 ? Math.PI / 2 : 0;
    const d = Math.hypot(cx - a.x, cz - a.z); if (d < BUILD_R[0] || d > BUILD_R[1]) return why('far');
  } else {
    const q = Math.round(a.yaw / (Math.PI / 2)) & 3, fx = [0, 1, 0, -1][q], fz = [1, 0, -1, 0][q];
    cx = a.x + fx * 1.6; cz = a.z + fz * 1.6; th = fx ? Math.PI / 2 : 0;
  }
  if (keepOut(S, a.team, cx, cz)) return why('base'); // 敵の本陣のまわりには建てられない（base.js）
  // 向きは 0〜π（反対向きは同じ形）。軸から 1° 以内は軸にそろえる
  th = ((th % Math.PI) + Math.PI) % Math.PI; th = Math.round(th / (Math.PI / 180)) * (Math.PI / 180);
  const q90 = Math.round(th / (Math.PI / 2)), axis = Math.abs(th - q90 * Math.PI / 2) < 0.018;
  if (axis) th = (q90 & 1) * Math.PI / 2;
  const c = Math.cos(th), s = Math.sin(th);
  const hx = (Math.abs(c) * L + Math.abs(s) * T) / 2, hz = (Math.abs(s) * L + Math.abs(c) * T) / 2;
  let lo = 1e9, hi = -1e9;
  for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [-1, 0], [1, 0]]) { const u = su * L / 2, v = sv * T / 2, g = heightAt(w, cx + c * u - s * v, cz + s * u + c * v); lo = Math.min(lo, g); hi = Math.max(hi, g); }
  if (hi - lo > 0.45 || Math.abs(lo - a.y) > 1.2) return why('slope');
  const box = { x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz, y0: lo - 0.15, y1: hi + H };
  const segs = axis ? null : buildSegs(L, T, cx, cz, th), parts = segs || [box];
  // 物・人・車と重ならない（まず全体の箱で絞ってから、小さな箱ごとに）
  for (const b of w.boxes) {
    if (!b.alive || !(b.x0 < box.x1 && b.x1 > box.x0 && b.z0 < box.z1 && b.z1 > box.z0 && b.y0 < box.y1 - 0.1 && b.y1 > box.y0 + 0.3)) continue;
    for (const q of parts) if (b.x0 < q.x1 && b.x1 > q.x0 && b.z0 < q.z1 && b.z1 > q.z0) return why('block');
  }
  for (const b of S.actors) {
    if (!b.alive || Math.abs(b.y - lo) >= 2) continue;
    const dx = b.x - cx, dz = b.z - cz, u = dx * c + dz * s, v = -dx * s + dz * c;
    if (Math.abs(u) < L / 2 + 0.35 && Math.abs(v) < T / 2 + 0.35) return why('block');
  }
  for (const v of S.veh || []) if (Math.hypot(v.x - cx, v.z - cz) < 4) return why('block');
  const sp = { ...box, mat: M.EARTH, kind: k === 'hesco' ? 'hesco' : 'sandbag', col: k === 'hesco' ? '#b4a37a' : '#a28f68', layer: 12, built: k, opaque: true, th, cx, cz, L, T };
  if (segs) sp.segs = segs;
  return sp;
}

// 建てた物と爆発: 土のうは近い爆発（RPG・C4・砲弾 2.5m まで）で崩れる。HESCO は戦車の砲弾・C4・砲撃を 3 回
const BREAK = { rpg: 2.2, c4: 2.8, he105: 3, he125: 3.2, veh: 2, bomb: 9, crash: 7 };
export function blastBuilt(S, w, x, y, z, kind, ev) {
  const R = BREAK[kind]; if (!R || !S.built || !S.built.length) return;
  for (const q of S.built.slice()) {
    const b = w.boxes[q.id]; if (!b || !b.alive) continue;
    // 爆発からいちばん近い当たりの箱までの距離（斜めに置いた物は小さな箱の並び）
    let dm = 1e9;
    for (const id of b.grp || [q.id]) { const c = w.boxes[id]; if (!c || !c.alive) continue; const dx = Math.max(c.x0 - x, 0, x - c.x1), dz = Math.max(c.z0 - z, 0, z - c.z1), dy = Math.max(c.y0 - y, 0, y - c.y1); dm = Math.min(dm, Math.hypot(dx, dy, dz)); }
    if (dm > R) continue;
    if (q.k === 'hesco' && kind === 'rpg') continue;
    if (--q.hp > 0) continue;
    const ks = removeBuilt(w, q.id);
    S.built.splice(S.built.indexOf(q), 1);
    const V = b.vis;
    ev.push({ e: 'callin', k: 'gone', id: q.id, what: q.k, ks, x: V ? V.cx : (b.x0 + b.x1) / 2, y: b.y1, z: V ? V.cz : (b.z0 + b.z1) / 2 });
  }
}
