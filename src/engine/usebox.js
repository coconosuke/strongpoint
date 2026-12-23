// 置いた箱を使う（大規模戦。第4段階から）: 弾薬箱・補給物資で補給する（supply）、置いた医療キットで手当てする（aid）。
//  近づいて文脈ボタン（「拾う」の枠）で始める。範囲にいるだけでは何も起きない。
//  近く（USE_R）で、間に壁や床がなく、足りない物がある時だけ始められる。かがんで、その場で両手を使う（ゆっくり歩ける）。
//  やめる: もう一度押す・撃つ・走り出す・リロードする・持ち替える・離れる・壁が間に入る・倒れる・乗る・泳ぐ・箱がなくなる。
//  後から押した方が先: リロードの途中で使い始めるとリロードをやめ、使っている途中でリロードを押すと使うのをやめてリロードする。
//  使っている間は撃てない。やめた時も終わった時も、銃を上げる間（走るのをやめた時と同じ 0.1〜0.25 秒）は撃てない。引き金を引いたままなら、上がってから撃つ
//  人もボットも同じ所を通る
import { touch } from '../war/world.js';
import { AIDKIT, canSupply, supplyOnce, supplyTime, supplyEvery } from './ammobox.js';
import { sprintOutT, cancelReload } from './weapon.js';
import { curW } from './actor.js';

export const USE_R = 2.0;
const boxOf = (S, id) => (S.ammo || []).find(b => b.id === id) || null;
// 置いた医療キットで治せる物があるか（体力と出血だけ。脚とダウンの段階は、衛生の手持ちのキットだけ）
export const needsKit = (a) => a.hp < a.maxHp - 0.01 || a.bleed > 0;
const wants = (a, b) => b.kit ? b.left > 0 && needsKit(a) : canSupply(a, b);

// 手が届くか（距離・高さ・間の壁や床）
const CRATE = 1.25; // 投下された補給物資の箱の高さ（置いた点は箱の上。air.js の DROP）
function inReach(w, a, b, slack = 0) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d > USE_R + slack) return false;
  // 投下された物資: 人が隠れる大きさの箱なので、箱の手前（中心から 1.1m）まで手が通ればよい
  if (b.drop) { const y0 = b.y - CRATE; if (a.y < y0 - 1.6 || a.y > b.y + 1.6) return false; const k = d > 1.1 ? (d - 1.1) / d : 0; return !k || touch(w, a.x, a.y + 0.9, a.z, a.x + dx * k, a.y + 0.9, a.z + dz * k); }
  if (Math.abs(a.y - b.y) > 1.6) return false;
  return touch(w, a.x, a.y + 0.9, a.z, b.x, b.y + 0.25, b.z);
}
const LOADING = new Set(['reload', 'shell', 'consol']);
// 手にしている枠（しまっている途中なら、次に持つ枠）。置いてすぐ使っても、銃に戻る途中で切れない
const slotOf = (a) => a.ws.st === 'holster' ? a.ws.next : a.ws.slot;
const free = (a) => a.alive && !a.down && !a.veh && !a.swim && !a.vault && a.drag == null && !a.tk;
// 今使える、いちばん近い箱（kit: 医療キットか、弾薬箱か）
function near(S, w, a, kit) {
  if (!S.ammo || !S.ammo.length || !free(a)) return null;
  let best = null, bd = 1e9;
  for (const b of S.ammo) { if (!!b.kit !== kit || b.team !== a.team) continue; const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < bd && d <= USE_R && wants(a, b) && inReach(w, a, b)) { bd = d; best = b; } }
  return best;
}
// 今この箱を使えるか（近さ・足りない物・間の壁）
export const canUse = (w, a, b) => !!b && b.team === a.team && free(a) && wants(a, b) && inReach(w, a, b);
export const kitNear = (S, w, a) => near(S, w, a, true);
export const supplyNear = (S, w, a) => near(S, w, a, false);

// 始める（ac: { k: 'supply'|'aid', id }）。戻り値: 始まったか
export function startUse(S, w, a, ac, ev) {
  const b = boxOf(S, ac.id), k = b && b.kit ? 'aid' : 'supply';
  if (a.act || a.melee || !b || ac.k !== k || b.team !== a.team || !free(a) || !wants(a, b)) return false;
  if (!inReach(w, a, b)) { ev.push({ e: 'deny', id: a.id, why: 'far' }); return false; }
  cancelReload(a, ev);
  // nx: 初めに足す銃（手に持っている銃。道具なら主の銃）
  const nx = slotOf(a) === 1 ? 1 : 0, need = k === 'aid' ? kitNeed(a) : supplyTime(S, a, b, nx);
  a.act = { k, t: 0, dur: need, kind: 'box', id: b.id, still: false, noAds: true, x: a.x, z: a.z, gear: null, pose: 'kneel', tgt: [b.x, b.y + 0.2, b.z], need, slot: slotOf(a), spr: !!(a._inp && a._inp.sprint), n: 0, nx };
  a.sprint = false;
  ev.push({ e: 'act', id: a.id, k, dur: k === 'aid' ? need / AIDKIT.rate : need, tgt: b.id, kind: 'box' });
  return true;
}
// 残りの量（進みの輪のための数。体力 1 が 1。出血だけなら、ほんの少し）
const kitNeed = (a) => Math.max(0.01, a.maxHp - a.hp);

// 終わった・やめた: 銃を上げるまで撃てない（weapon.js の so と useHold）
export function endUse(S, a, ev, why) {
  const x = a.act; if (!x || x.kind !== 'box') return;
  a.act = null;
  a.ws.so = Math.max(a.ws.so || 0, sprintOutT(curW(a))); a.ws.useHold = !!(a._inp && a._inp.fire);
  ev.push({ e: why === 'done' ? 'actdone' : 'actcancel', id: a.id, k: x.k, why });
}

// 毎こま（interact.js の stepActs から）
export function stepUse(S, w, a, dt, ev) {
  const x = a.act, inp = a._inp || {}, b = boxOf(S, x.id);
  if (inp.fire) return endUse(S, a, ev, 'fire');
  if (inp.sprint && !x.spr) return endUse(S, a, ev, 'sprint');
  x.spr = !!inp.sprint;
  if (LOADING.has(a.ws.st)) return endUse(S, a, ev, 'reload');
  if (!free(a) || slotOf(a) !== x.slot) return endUse(S, a, ev, 'state');
  if (!b || b.left <= 0) return endUse(S, a, ev, 'gone');
  x.n++;
  if (Math.hypot(a.x - b.x, a.z - b.z) > USE_R + 0.25 || (x.n % 6 === 0 && !inReach(w, a, b, 0.25))) return endUse(S, a, ev, 'far');
  // 手の行き先: 箱が後ろにある時は、前の足もとへ（体がねじれない）
  { let d = Math.atan2(b.x - a.x, b.z - a.z) - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const ok = Math.abs(d) < 1.2; x.tgt[0] = ok ? b.x : a.x + Math.sin(a.yaw) * 0.6; x.tgt[1] = ok && !b.drop ? b.y + 0.2 : a.y + (ok ? 0.8 : 0.2); x.tgt[2] = ok ? b.z : a.z + Math.cos(a.yaw) * 0.6; }
  return b.kit ? stepKit(S, a, b, x, dt, ev) : stepSupply(S, a, b, x, dt, ev);
}
// 医療キット: 体力を戻し、血を止める（手持ちの半分の速さ）。置いた衛生に、戻した分だけ点
function stepKit(S, a, b, x, dt, ev) {
  const add = Math.min(a.maxHp - a.hp, AIDKIT.rate * dt, b.left);
  a.hp += add; a.bleed = 0; b.left -= add;
  if (b.by !== a.id && add > 0) { a._kitGot = (a._kitGot || 0) + add; if (a._kitGot >= AIDKIT.pts) { a._kitGot -= AIDKIT.pts; ev.push({ e: 'healPts', id: b.by, v: a.id }); } }
  const need = needsKit(a) ? kitNeed(a) : 0; if (need > x.need) x.need = need;
  x.dur = x.need; x.t = x.need - need;
  if ((x._n = (x._n || 0) + dt) >= 0.5) { x._n = 0; ev.push({ e: 'medkit', id: a.id, tgt: a.id, hp: Math.round(a.hp), box: b.id }); }
  if (!needsKit(a)) { a.hp = Math.max(a.hp, a.maxHp); endUse(S, a, ev, 'done'); }
}
// 補給: 0.8 秒の区切りごとに、弾倉を 1 本（と 4 秒ごとの物）。初めの 1 本も 0.8 秒後なので、始めてすぐやめるのを繰り返しても早くならない
function stepSupply(S, a, b, x, dt, ev) {
  x.t += dt;
  if (x.n % supplyEvery(S)) return;
  supplyOnce(S, a, b, x, ev);
  if (!canSupply(a, b)) return endUse(S, a, ev, 'done');
  x.dur = x.t + supplyTime(S, a, b, x.nx);
}
