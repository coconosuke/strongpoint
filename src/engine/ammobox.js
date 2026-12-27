// 弾薬箱（大規模戦）: 援護は大きい弾薬箱 ×2、突撃は小さい弾薬箱 ×1。手に持って引き金で足もとの前へ置く（拾えない）。
// 味方は近づいて文脈ボタンで補給する（usebox.js。近くに立つだけでは何も起きない。第4段階から）: 0.8 秒ごとに弾倉を1本ずつ。
// 手に持っている銃から、主の銃と拳銃をかわるがわる。包帯・投げ物・道具は 4 秒ごとに枠ごと1つ。
// 箱の中身は弾の数で数える: 大きい 244・小さい 150。
// 中身がなくなるか、4 分で消える。置いた人以外に補給すると、置いた人に点（1本 10。推測）。
import { magCap } from './actor.js';
import { standAt, pushOut, STEP } from './world.js';
import { vehPlace, vehPush, vehById, VEH } from '../war/vehicles.js';

export const AMMOBOX = { big: 244, small: 150, r: 2.0, every: 0.8, life: 240, pts: 10, hp: 100, bullet: 25 };
// 壊れる（12-04 12:33「弾薬箱とかも破壊可能に」）: 敵の弾 4 発（1 発 25。推測）か、近くの爆発で壊れる。味方の弾では壊れない
export function ammoHitR(b) { return b.big ? 0.3 : 0.23; }
export function hitAmmo(S, b, dmg, by, ev, x, y, z) {
  if (!b || b.left <= 0) return;
  const sh = S.byId[by]; if (sh && sh.team === b.team) return;
  b.hp = (b.hp ?? AMMOBOX.hp) - dmg;
  if (b.hp > 0) return;
  const L = S.ammo || [], i = L.indexOf(b); if (i >= 0) L.splice(i, 1);
  if (ev) ev.push({ e: 'ammoBox', k: 'gone', id: b.id, broke: true, by, x: b.x, y: b.y, z: b.z });
}
export function blastAmmo(S, x, y, z, R, by, ev) {
  if (!S.ammo || !S.ammo.length) return;
  for (const b of S.ammo.slice()) if (Math.hypot(b.x - x, b.y + 0.17 - y, b.z - z) < Math.max(2.5, R)) hitAmmo(S, b, 999, by, ev);
}
// 置く医療キット（第4段階から。置けるのは衛生だけ）: 弾薬箱と同じ並び（S.ammo）に kit: true で入る（撃たれて壊れる・車に載る・4 分で消えるのは同じ）。
//  使い方は usebox.js。1 秒に 10（手持ちの半分）、中身は体力 400 分
export const AIDKIT = { hp: 400, rate: 10, pts: 10 };
// 救急（包帯）と投げ物・RPG の弾も補給する。
//  包帯・投げ物は 1つ 25、RPG は 1 発 40。4 秒に1つ
export const AIDBOX = { aid: 100, thr: 50, gad: 100, aidSmall: 40, cost: 25, rpg: 40, c4: 20, every: 4 };

// 物を置く所（弾薬箱・医療キット 12-26 19:29、地雷・クレイモア 12-27 05:02。人もボットも同じ）: 足もとから前へ、地面づたいに D（箱 0.75m・地雷 0.8m）まで。高さは、置く所の地面（床・階段・低い段の上）。
//  歩いて上がれない段・壁・塀・車か、歩いて下りられない段（どちらも 0.36m より大きい）が前にあれば、その手前に置く。塀の上や屋根の端でも、足もとの面の上に残る。
//  対戦車地雷（under）だけは、車のそばでの置き方が前のまま（止まっている車の下へ差し込んで壊す使い方を残す）
//  前は、足の高さのまま前へ置いていた: 上り坂では地面に埋まり（25°より急だと、箱はだれも使えず、地雷は爆発しても傷つかない）、下り坂と段の端では宙に浮き、壁の前では壁の中に入った
const _bs = [0, 0, 0], BOX_R = 0.2;
export function boxSpot(S, w, a, D = 0.75, under = false) {
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), st = D / 5, g0 = standAt(w, a.x, a.z, a.y), L = [[a.x, g0 > -50 ? g0 : a.y, a.z]];
  for (let k = 1; k <= 5; k++) {
    const y = L[k - 1][1], x = a.x + fx * st * k, z = a.z + fz * st * k, g = standAt(w, x, z, y);
    if (g < y - STEP - 0.02) { if (g > -50 && k > 1) L.pop(); break; } // 下の段: 端からはみ出さないよう、もう 1 つ手前
    if (pushOut(w, x, z, g + STEP, g + 0.8, BOX_R, S.doors, -1, _bs)[2] || (!under && S.veh && S.veh.length && vehPush(S, x, z, g, g + 0.8, BOX_R, _bs))) break;
    L.push([x, g, z]);
  }
  return L[L.length - 1];
}

// 前へ D の所に作った物 o を、車の上か、置ける所（boxSpot）へ
export function putAt(S, w, a, o, D = 0.75, under = false) {
  if (S.veh && S.veh.length) vehPlace(S, o, a); // 車の上にも置ける（車といっしょに動く）
  if (!w) return;
  // 車体の中（ドアの横から、窓の下の面）になる時は、車に載せずに手前の地面へ
  const v = o.onVeh != null ? vehById(S, o.onVeh) : null, p = o.lp;
  if (!under && v && VEH[v.type].hull.some(h => p[0] > h[0] && p[0] < h[3] && p[1] + 0.1 > h[1] && p[1] + 0.1 < h[4] && p[2] > h[2] && p[2] < h[5])) { o.onVeh = null; delete o.lp; delete o.lyaw; }
  if (o.onVeh == null && !o.fall) [o.x, o.y, o.z] = boxSpot(S, w, a, D, under);
}

export function placeAmmo(S, a, id, ev, w = null) {
  const big = id === 'ammobig', kit = id === 'aidkit';
  const L = S.ammo || (S.ammo = []);
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  const b = { id: (S.ammoN = (S.ammoN || 0) + 1), team: a.team, big, kit, aid: kit ? 0 : big ? AIDBOX.aid : AIDBOX.aidSmall, thr: big ? AIDBOX.thr : 0, gad: big ? AIDBOX.gad : 0, left: kit ? AIDKIT.hp : big ? AMMOBOX.big : AMMOBOX.small, x: a.x + fx * 0.75, y: a.y, z: a.z + fz * 0.75, yaw: a.yaw, t: S.t, by: a.id };
  putAt(S, w, a, b);
  L.push(b);
  if (ev) ev.push({ e: 'ammoBox', k: 'place', id: b.id, by: a.id, team: a.team, x: b.x, y: b.y, z: b.z, big, kit });
  return b;
}

// 1本補給する: 弾倉の数が初めより少なければ満タンを1本足す。そうでなければ、いちばん少ない途中の弾倉を満タンに。足した弾の数を返す
// 弾倉のない銃（散弾銃の筒・中折れ）は、1回に1つの装弾数ぶんの弾を予備へ（出撃した時の予備まで）
export function giveAmmo(wi, budget) {
  if (!wi || budget <= 0) return 0;
  if (!wi.mags) {
    const need = (wi.spare0 || 0) - (wi.res || 0);
    if (need <= 0) return 0;
    const n = Math.min(need, Math.max(1, magCap(wi)), budget); wi.res = (wi.res || 0) + n; return n;
  }
  const cap = magCap(wi);
  if (wi.mags.length < (wi.spare0 || 0)) { const n = Math.min(cap, budget); wi.mags.push(n); return n; }
  let bi = -1; for (let i = 0; i < wi.mags.length; i++) if (wi.mags[i] < cap && (bi < 0 || wi.mags[i] < wi.mags[bi])) bi = i;
  if (bi < 0) return 0;
  const n = Math.min(cap - wi.mags[bi], budget); wi.mags[bi] += n; return n;
}

// ---- 補給の中身（いつ・だれが使えるかは usebox.js）
const lackMags = (wi) => Math.max(0, (wi.spare0 || 0) - wi.mags.length);
// あと何回で満ちるか（弾倉のない銃は、装弾数ぶんで 1 回）
export function lackAmmo(wi) {
  if (!wi) return 0;
  const cap = Math.max(1, magCap(wi));
  if (!wi.mags) return Math.ceil(Math.max(0, (wi.spare0 || 0) - (wi.res || 0)) / cap);
  let n = lackMags(wi); for (const m of wi.mags) if (m < cap) n++;
  return n;
}
// 弾のほかの足りない物: 箱の中の別々の枠（包帯・投げ物・道具）から 1 つずつ。道具の枠は RPG が先で、足りなければ C4・地雷
const THR = new Set(['frag', 'impact', 'smoke']), GAD = new Set(['c4', 'apmine', 'clay', 'atmine']);
function lackItems(a, b) {
  const gs = (a.inv && a.inv.gear) || [], R = a.inv && a.inv.rpg, lack = (g) => (g.n0 || 0) - g.n, out = [];
  const ban = gs.find(g => g.id === 'bandage' && lack(g) > 0);
  if (ban && b.aid >= AIDBOX.cost) out.push({ g: 'bandage', o: ban, slot: 'aid', cost: AIDBOX.cost, n: Math.min(lack(ban), Math.floor(b.aid / AIDBOX.cost)) });
  const thr = gs.filter(g => THR.has(g.id) && lack(g) > 0);
  if (thr.length && b.thr >= AIDBOX.cost) out.push({ g: thr[0].id, o: thr[0], slot: 'thr', cost: AIDBOX.cost, n: Math.min(thr.reduce((n, g) => n + lack(g), 0), Math.floor(b.thr / AIDBOX.cost)) });
  const gad = b.gad || 0, rn = R ? Math.max(0, (R.n0 || 0) + 1 - R.n - R.in) : 0, rk = Math.min(rn, Math.floor(gad / AIDBOX.rpg)), c4 = gs.filter(g => GAD.has(g.id) && lack(g) > 0);
  const ck = Math.min(c4.reduce((n, g) => n + lack(g), 0), Math.floor((gad - rk * AIDBOX.rpg) / AIDBOX.c4));
  if (rk > 0) out.push({ g: 'rpg', o: R, slot: 'gad', cost: AIDBOX.rpg, n: rk + ck });
  else if (ck > 0) out.push({ g: c4[0].id, o: c4[0], slot: 'gad', cost: AIDBOX.c4, n: ck });
  return out;
}
// この箱で足せる物があるか
export function canSupply(a, b) {
  if (!b || b.kit || !(b.left > 0) || !a.inv) return false;
  const w = a.inv.w || [];
  return lackAmmo(w[0]) > 0 || lackAmmo(w[1]) > 0 || lackItems(a, b).length > 0;
}
const everyN = (S) => Math.max(1, Math.round(AMMOBOX.every / S.dt)), itemN = (S) => Math.round(AIDBOX.every / S.dt);
// 満ちる（か、箱の弾が尽きて消える）までの秒数。進みの輪のため。区切り（0.8 秒）の初めから数える。nx: 次に足す銃
export function supplyTime(S, a, b, nx = 0) {
  const w = a.inv.w || [], E = AMMOBOX.every;
  // 弾: 1 回に使う弾の数を並べ、かわるがわる取っていく
  const units = [w[0], w[1]].map(wi => {
    if (!wi) return []; const cap = Math.max(1, magCap(wi)), n = lackAmmo(wi);
    if (!wi.mags) { const need = Math.max(0, (wi.spare0 || 0) - (wi.res || 0)); return Array.from({ length: n }, (_, i) => Math.min(cap, need - i * cap)); }
    return Array(lackMags(wi)).fill(cap).concat(wi.mags.filter(m => m < cap).sort((p, q) => p - q).map(m => cap - m));
  });
  let left = b.left, n = 0; for (let k = nx; left > 0 && (units[0].length || units[1].length); k ^= 1) { if (!units[k].length) k ^= 1; left -= units[k].shift(); n++; }
  if (left <= 0) return n * E;
  // 弾のほか: 前にもらってから 4 秒ごと（区切りに合わせる）
  const m = Math.max(0, ...lackItems(a, b).map(q => q.n)), wait = a._aidT == null ? 0 : Math.max(0, itemN(S) - (S.t - a._aidT)) * S.dt;
  return Math.max(n * E, m ? Math.max(E, Math.ceil(wait / E - 1e-6) * E) + (m - 1) * AIDBOX.every : 0);
}
// 区切り 1 回ぶん: 弾倉を 1 本と、4 秒ごとの枠ごとの 1 つ。x.nx: 次に足す銃（使い始めは手に持っている銃）
export function supplyOnce(S, a, b, x, ev) {
  const w = (a.inv && a.inv.w) || [];
  let n = 0, k = x.nx || 0;
  for (let j = 0; j < 2 && !n; j++) { k = ((x.nx || 0) + j) % 2; n = giveAmmo(w[k], b.left); }
  if (n) {
    x.nx = (k + 1) % 2; b.left -= n;
    ev.push({ e: 'resupply', id: a.id, box: b.id, n, left: b.left });
    if (b.by !== a.id) ev.push({ e: 'supplyPts', id: b.by, v: a.id });
  }
  if (a._aidT != null && S.t - a._aidT < itemN(S)) return;
  for (const q of lackItems(a, b)) { q.o.n++; b[q.slot] -= q.cost; a._aidT = S.t; ev.push({ e: 'resupply', id: a.id, box: b.id, g: q.g }); }
}
export const supplyEvery = everyN;

// 毎こま: 尽きた箱と、時間の過ぎた箱（医療キットも）を消す
export function stepAmmo(S, ev) {
  const L = S.ammo; if (!L || !L.length) return;
  const life = Math.round(AMMOBOX.life / S.dt);
  for (let i = L.length - 1; i >= 0; i--) {
    const b = L[i];
    if (b.left <= 0 || S.t - b.t > (b.life ? Math.round(b.life / S.dt) : life)) { L.splice(i, 1); if (ev) ev.push({ e: 'ammoBox', k: 'gone', id: b.id }); }
  }
}
