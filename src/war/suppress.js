// 制圧（0.1.160）: 弾がそばを通る・そばに当たる・近くで爆発すると、a.supp（0〜1）が上がり、しばらくして下がる。人もボットも同じ決まり・同じ値
//  上がると、構えた銃の照準が震える（weapon.js。腕で合わせ直せる。弾の散りはほとんど増やさない）・遠くの敵に気づきにくい。人には、画面のふちのぼけ・耳のこもり・通過音。
//  ボットには、同じ照準の震えに加えて、反応の遅れと、隠れる・姿勢を下げる・撃つのをやめる判断（ai.js）
//  ・弾: 強さは、弾の重さと速さ（運動エネルギー）で決まる。外れた距離に比例して弱まり、音より速い弾は、裂くような音の分だけ強い。1 発では小さく、続けて撃たれると積み重なる
//  ・着弾: 当たった物の硬さ（破片と跳ねた弾）で変わる。壁や土のうの向こう側へ当たった分は、くぐもって弱い
//  ・爆発: 火薬の量の 3 乗根で測った距離で決まる（同じ圧力の届く距離の決まり）。物の陰は弱く、同じ建物の中は響いて強い
//  ・自分と味方の弾・爆発では上がらない（音と揺れだけ）。守られている人・装甲の中の人も上がらない
//  新しい銃・乗り物の武器・爆発物は、弾の重さと速さ・火薬の量だけで決まるので、特別な行は要らない（表にない物は、威力と届く距離から見積もる）
import { M } from '../engine/data/materials.js';
import { WEAPONS } from '../engine/data/weapons.js';
import { los } from './world.js';
import { bldOf } from './inav.js';
import { hrand } from '../engine/rng.js';

export const SUPP = {
  pass: 0.15, imp: 0.1,       // 1 発で上がる量（強さ 1 = 5.56mm が、体のまん中をかすめた時・足もとへ当たった時）
  first: 1.7,                 // 2 秒静かだった後の 1 発目は、驚く分だけ大きい
  one: 0.6,                   // 弾 1 発で上がるのは、ここまで
  hold: [0.3, 0.5],           // 最後の弾から下がり始めるまで（秒）: 0.3 + 0.5 × 強さ
  half: 1.0, low: 0.75,       // 半分になる秒・しゃがむ / 伏せると早く落ち着く
  z0: 8, z1: 45,              // 爆発: 火薬 1kg に直した距離（m）。z0 までは最大、z1 で 0（間は対数）
  shade: 0.5, room: 1.25,     // 物の陰・同じ建物の中
  sway: 0.34,                 // 照準の震えの大きさ（度。構えて立っている時の最大）
  ease: [0.22, 0.35],         // 震えが、強さに付いていく秒（大きくなる時・小さくなる時）。弾 1 発ごとに、照準が跳ばない
  spread: 0.15,               // 弾の散りが増える割合（最大）
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// 弾の重さ（g）
const MASS = { '556': 4, '545': 3.4, '762x39': 7.9, '762x51': 9.5, '9mm': 8, '9x18': 6, '46': 2.6, '45': 14.9, '57': 2, '32': 4.6, '357': 10.2, '50ae': 19, '12g': 3.5, saw: 3.5, '50bmg': 42, '25mm': 185, '30mm': 390 };
const SOUND = 343;
// 弾の強さ（5.56mm の銃口で 1。運動エネルギーの 0.35 乗）・届く半径（m）・1 発の倍率・積み重なる上限
//  その弾の速さだけで決まる（前に計算した物を使い回さない: 使い回すと、始めに来た弾の速さで値が決まり、保存から戻した試合が元とずれる）
export function powerOf(wid, cal, v) {
  const W = WEAPONS[wid] || {}, big = W.mount && W.mag === 1, m = big ? 6000 : MASS[cal] ?? Math.max(3, (W.kg || 3) * 1.5), E = 0.0005 * m * v * v, k = clamp(Math.pow(E / 1650, 0.35), 0.3, 8);
  return { k, R: clamp(2 * Math.pow(k, 0.75), 1.2, 10), Ri: clamp(1.8 + 1.6 * Math.pow(k, 0.7), 2.4, 8), loud: v > SOUND ? 1 : 0.55, pellet: W.cat === 'shotgun' ? 0.4 : 1, cap: clamp(0.6 + 0.25 * k, 0.7, 1) };
}
// 当たった物の硬さ: 石・コンクリート・金属は破片と跳ねた弾が飛ぶ
const HARD = { [M.BRICK]: 1.15, [M.CONCRETE]: 1.25, [M.METAL]: 1.25, [M.DOORMETAL]: 1.2, [M.CAR]: 1.2, [M.CERAMIC]: 1.2, [M.GLASS]: 1.2, [M.WOOD]: 0.9, [M.DRYWALL]: 0.9, [M.EARTH]: 0.9, [M.WATER]: 0.7, [M.FABRIC]: 0.6, [M.BODY]: 0.8 };
// 爆発の火薬の量（kg。TNT に直した値の目安）。表にない物は、傷の届く距離から
const TNT = { frag: 0.2, impact: 0.15, rpg: 0.8, c4: 0.8, clay: 0.7, apmine: 0.15, mine: 0.3, atmine: 8, he25: 0.035, he30: 0.055, he105: 3, he125: 3.2, apimp: 0.1, bomb: 90, veh: 5, carfire: 1, crash: 25, frame: 0.5 };
export const tntOf = (b) => TNT[b.mk] ?? TNT[b.src] ?? TNT[b.kind] ?? Math.pow((b.r || 4) / 9, 3);

// 頭と胸の間（音と風圧を感じる所）
const headOf = (a) => a.y + (a.st > 1.5 || a.down ? 0.35 : a.st > 0.5 ? 1 : 1.45);
// 受けるか: 立って戦える人（倒れている間は受けない）で、敵の物で、守られていない・装甲の中でない
const feels = (S, a, team, by) => a.alive && !a.down && !a.isDrone && !(a.team === team) && a.id !== by && !(a.spawnProt > 0) && !(a.hqProt > 0) && !a.vHide;

// 上げる。I: 量・cap: この種類の弾で積み重なる上限
export function suppress(S, a, I, cap, by) {
  const calm = S.t - (a.supT ?? -1e9) > 2 / S.dt, s = a.supp || 0, add = Math.min(SUPP.one, I * (calm ? SUPP.first : 1));
  if (s < cap) a.supp = Math.min(cap, s + add * (1 - s / cap));
  a.supT = S.t; if (by != null) { a.whizBy = by; a.whizT = S.t; }
  return add;
}
// 下がる（status.js から毎ステップ）
export function calmDown(S, a, dt) {
  if (!(a.supp > 0)) return;
  if (S.t - (a.supT ?? -1e9) < (SUPP.hold[0] + SUPP.hold[1] * a.supp) / S.dt) return;
  a.supp *= Math.pow(0.5, dt / (SUPP.half * (a.st > 0.5 ? SUPP.low : 1))); if (a.supp < 0.01) a.supp = 0;
}
// 弾 1 発の 1 ステップ分（combat.js の stepBullets から）: x0.. 始めの所・go: まだ飛んでいる・n0: この弾の出来事の始め
export function suppBullet(S, w, b, x0, y0, z0, go, ev, n0) {
  let x1 = b.x, y1 = b.y, z1 = b.z, hit = null, own = null; // own: この弾が体に当たった人（かすめた時と同じだけ上がる。痛みと怯みは別）
  for (let i = n0; i < ev.length; i++) if (ev[i].e === 'hit' && !ev[i].less) (own || (own = [])).push(ev[i].id);
  if (!go) { let at = null; for (let i = ev.length - 1; i >= n0 && !at; i--) { const e = ev[i]; if (((e.e === 'imp' && !e.exit) || e.e === 'hit') && e.x != null) at = e; } if (at) { x1 = at.x; y1 = at.y; z1 = at.z; if (at.e === 'imp') hit = at; } else { x1 = x0; y1 = y0; z1 = z0; } }
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz), v = Math.hypot(b.vx, b.vy, b.vz), p = powerOf(b.wid, b.cal, v);
  if (b.less || (L < 1e-6 && !hit && !own)) return;
  const ux = L ? dx / L : 0, uy = L ? dy / L : 0, uz = L ? dz / L : 0, far = L + p.R;
  // 線のまわりの四角の外にいる人は、先に飛ばす（0.1.161。下の判定より広いので、結果は同じ）
  const M = 2 * p.R + 2.3, bx0 = Math.min(x0, x1) - M, bx1 = Math.max(x0, x1) + M, bz0 = Math.min(z0, z1) - M, bz1 = Math.max(z0, z1) + M;
  for (const a of S.actors) {
    if (!own && (a.x < bx0 || a.x > bx1 || a.z < bz0 || a.z > bz1)) continue;
    if (a.team === b.team || !a.alive) continue;
    if (own && own.includes(a.id)) { if (feels(S, a, b.team, b.owner)) suppress(S, a, SUPP.pass * p.k * p.loud * p.pellet, p.cap, b.owner); continue; }
    const ox = a.x - x0, oz = a.z - z0, oy = a.y + 1 - y0, t = ox * ux + oy * uy + oz * uz; if (t < -p.R - 1 || t > far + 1) continue;
    const q = ox * ox + oy * oy + oz * oz - t * t; if (q > (p.R + 1.2) * (p.R + 1.2)) continue;
    if (!feels(S, a, b.team, b.owner)) continue;
    const hy = headOf(a), ty = hy - y0, th = ox * ux + ty * uy + oz * uz;
    // そばを通った: いちばん近づいた所が、この 1 ステップの線の中にある時だけ（2 回数えない）
    if (L > 0 && th >= 0 && (th < L || (go && th === L))) {
      const px = x0 + ux * th, py = y0 + uy * th, pz = z0 + uz * th, d = Math.hypot(a.x - px, hy - py, a.z - pz);
      if (d < p.R) {
        const see = d < 0.5 || los(w, px, py, pz, a.x, hy, a.z), I = SUPP.pass * p.k * p.loud * p.pellet * (1 - d / p.R) * (see ? 1 : SUPP.shade);
        if (I > 0.004) { const add = suppress(S, a, I, p.cap, b.owner); ev.push({ e: 'whiz', id: a.id, k: Math.min(1, add * 4), p: +p.k.toFixed(2), sonic: p.loud === 1, d: +d.toFixed(2), x: +px.toFixed(2), y: +py.toFixed(2), z: +pz.toFixed(2) }); }
      }
    }
    // そばに当たった
    if (hit) {
      const d = Math.hypot(a.x - x1, hy - y1 - (y1 < a.y + 0.4 ? 0.5 : 0), a.z - z1);
      if (d < p.Ri) {
        const qx = x1 + (hit.nx || 0) * 0.12, qy = y1 + (hit.ny || 0) * 0.12 + 0.05, qz = z1 + (hit.nz || 0) * 0.12, see = los(w, qx, qy, qz, a.x, hy, a.z), I = SUPP.imp * p.k * p.pellet * (HARD[hit.m] ?? 1) * (1 - d / p.Ri) * (see ? 1 : SUPP.shade);
        if (I > 0.004) { suppress(S, a, I, p.cap, b.owner); ev.push({ e: 'nearHit', id: a.id, k: +Math.min(1, I * 4).toFixed(2), x: +x1.toFixed(2), y: +y1.toFixed(2), z: +z1.toFixed(2), m: hit.m, see: see ? 1 : 0 }); }
      }
    }
  }
}
// 爆発の強さ（0〜1）: 火薬 1kg に直した距離で、z0 まで 1・z1 で 0
export const blastLevel = (b, d) => { const z = d / Math.cbrt(tntOf(b)); return clamp(1 - Math.log(Math.max(1e-3, z) / SUPP.z0) / Math.log(SUPP.z1 / SUPP.z0), 0, 1); };
// 爆発 1 つ（nades.js の stepBlasts から）
export function suppBlast(S, w, b, ev) {
  const by = S.byId[b.by], R = SUPP.z1 * Math.cbrt(tntOf(b)); let home;
  for (const a of S.actors) {
    if (!a.alive || Math.abs(a.x - b.x) > R || Math.abs(a.z - b.z) > R || !feels(S, a, by ? by.team : -9, b.by)) continue;
    const hy = headOf(a), d = Math.hypot(a.x - b.x, hy - b.y, a.z - b.z); let k = blastLevel(b, d); if (k < 0.03) continue;
    const see = los(w, b.x, b.y + 0.4, b.z, a.x, hy, a.z); if (!see) k *= SUPP.shade;
    if (k > 0.1) { if (home === undefined) home = bldOf(w, b.x, b.z) || null; if (home && bldOf(w, a.x, a.z) === home) k = Math.min(1, k * SUPP.room); }
    const s = a.supp || 0; a.supp = Math.min(1, Math.max(s, k) + 0.25 * Math.min(s, k)); a.supT = S.t;
    ev.push({ e: 'press', id: a.id, k: +k.toFixed(2), d: +d.toFixed(1), x: b.x, y: b.y, z: b.z, see: see ? 1 : 0 });
  }
}
// 乗り物への重い当たり（体力の 2% より大きい）: 中の人も、揺れと音で上がる（0.7 まで）。小銃の弾が装甲に当たる音では上がらない
export function suppCrew(S, v, d, by, ev) {
  const q = S.byId[by]; if (!(d > v.hp0 * 0.02) || (q && q.team === v.team)) return;
  const k = Math.min(0.7, 0.15 + 3 * d / v.hp0);
  for (const id of v.seats) { const a = id != null ? S.byId[id] : null; if (!a || !a.alive || a.down || a.spawnProt > 0 || a.hqProt > 0) continue; const s = a.supp || 0; a.supp = Math.min(1, Math.max(s, k) + 0.2 * Math.min(s, k)); a.supT = S.t; ev.push({ e: 'press', id: a.id, k: +k.toFixed(2), d: 0, x: v.x, y: v.y + 1, z: v.z, see: 1, v: v.id }); }
}
// ボットの肝の太さ（0.8〜1.25。人ごと）と、押さえ込まれている度合い（制圧 ÷ 肝の太さ）
export const nerveOf = (S, a) => 0.8 + 0.45 * hrand((S.seed | 0) + a.id * 11, 5, 351);
export const pressOf = (S, a) => (a.supp || 0) / nerveOf(S, a);
// 照準の震え（度）: 構えている時だけ。しゃがむ・伏せる・二脚で小さい。息を止めても半分は残る
//  速さは 2 秒に 1 回ほど（0.1.161。0.1.160 は 1 秒に 1〜2 回で、強さが弾 1 発ごとに跳んでいた。1 こまの動きが、ゆっくり狙う指の動きより大きく、照準が引っ掛かって見えた）
export function shiver(a, t, hold, dt) {
  const ws = a.ws, to = a.supp || 0, k0 = ws.sk || 0; ws.sk = to < 0.05 && k0 < 0.02 ? 0 : k0 + (to - k0) * (1 - Math.exp(-dt / SUPP.ease[to > k0 ? 0 : 1]));
  const s = ws.sk; if (s < 0.02) return null;
  const A = SUPP.sway * Math.pow(s, 1.3) * a.ads * (a.bip ? 0.35 : a.st > 1.5 ? 0.55 : a.st > 0.5 ? 0.75 : 1) * (1 - 0.5 * hold);
  return [A * (0.6 * Math.sin(t * 2.7 + a.id) + 0.4 * Math.sin(t * 4.3 + 2.2)), A * (0.6 * Math.sin(t * 3.1 + 0.7) + 0.4 * Math.sin(t * 4.9 + a.id * 1.7))];
}
