import { MELEE_W, MELEE_SLOT } from './data/melee.js';
import { groundAt, standAt, ceilAt, pushOut, raycast, STEP, CS, LH, BH, NB, levelOfY, cellType, C, leafEnd, inMap, isWallish } from './world.js';
import { hurt, pvpDamage, breakGlass } from './combat.js';
import { M } from './data/materials.js';
import { OPEN_ANG, isOpen } from './doors.js';
import { KNEEL_ACT } from './data/acts.js';
import { curW, bodyHeight, curWeapon } from './actor.js';
import { attMods, canAim } from './weapon.js';
import { PLATE, LONG } from './data/equipment.js';
import { FLOORS, F as FF } from './data/materials.js';
import { bridgeFooting, heightAt, raycast as wRaycast } from '../war/world.js';
import { shatterNear } from '../war/destruct.js';
import { DEP, wireAt, stepWire } from './deploy.js';
import { DRAG } from './drag.js';
import { vehTopAt, VT, vehPush, vehById, toLocal, vehToWorld } from '../war/vehicles.js';
import { swimCheck, stepSwim, breathe, SWIM, downIntoWater } from './swim.js';
const _vq = [0, 0, 0];
// 車の上に立っている人（12-04 03:40）: 車が動いた分だけ人も動く（前のステップの、車の中での場所を覚えておく）
function rideVeh(S, w, a) {
  if (a.onVeh == null) return;
  const v = vehById(S, a.onVeh), L = a.onL; a.onVeh = null;
  if (!v || !L) return;
  vehToWorld(v, L[0], L[1], L[2], _vq);
  a.x = _vq[0]; a.z = _vq[2]; if (_vq[1] > a.y) a.y = _vq[1];
  // 車が回った分、向きも回る（自分の手元のカメラは game.js が合わせる）
  const dy = Math.atan2(Math.sin(v.yaw - (a.onYaw ?? v.yaw)), Math.cos(v.yaw - (a.onYaw ?? v.yaw)));
  if (Math.abs(dy) > 1e-6) { a.yaw += dy; a.rideTurn = (a.rideTurn || 0) + dy; }
}
// 足もと（大規模戦は車の上も）。VT.v に乗っている車
function floorY(S, w, a, x, z, y) {
  let g = standAt(w, x, z, y);
  if (w.bridges && a.ground && !a.air && g > -100) g = bridgeFooting(w, x, z, y, g, RADIUS);
  if (!S.war || !S.veh || !S.veh.length) { VT.v = null; return g; }
  const gv = vehTopAt(S, x, z, y, 0.05);
  if (gv > g) return gv;
  VT.v = null; return g;
}

// 倒れて深い水にいる間の入力（泳げない）
const SWIM_IDLE = { mx: 0, mz: 0, stance: 0, sprint: false, fire: false, ads: false };
// 撃つのをやめてから、また走れるまで（秒。続けて撃つ間に銃が下がらないように）
export const SPRINT_HOLD = 0.4;
export const SPEED = { walk: 2.4, crouch: 1.2, prone: 0.45, low: 1.2, ads: 0.7, sprint: 4.6, back: 0.8, side: 0.9 };
export const WAR_SPEED = { walk: 3.3, crouch: 2.0, prone: 0.8, ads: 0.52, sprint: 5.9, sprint2: 6.6, sprintUp: 3.0, back: 0.75, side: 0.9, consol: 0.8, rocket: 0.7 };
export const RADIUS = 0.28;
// 大規模戦の伏せの向きを変える速さの上限（rad/s）。
export const PRONE_TURN = 2.1;
const _po = [0, 0, 0], _pb = [0, 0, 0];
const _rc = { out: [], seenProp: new Set(), seenDoor: new Set() };
const _pv = [0, 0, 0, 0];

// 乗り越え: 前の物の高さが lo〜hi なら、物の種類を問わず越える（家具・低い壁・手すり・窓・車・ゴミ箱…）。
//  向こうに降りる所があれば越える。向こうの床が低ければ（2階より上の窓・外廊下や吹き抜けの手すり）、越えたところから飛び降りる。
//  向こうに降りる所がなければ（壁ぎわの机・カウンター・車の屋根など）、物の上に乗る（天井が低ければかがむ）。
//  窓のガラスは割って越える（smash 秒かかる）。板を打った窓（バリケード）は崩れるまで越えられない。
//  高い壁・フェンス（tall m 以上。物の上に乗っても）の上は越えない。少し斜め・少しずれて立っていても、近くの通れる線を探す
// hop: 大規模戦で、これより低い物（上に立てる広さがあるもの）は越えずに跳んで上に乗る（跳ぶ高さ 約 0.66m＋段差）
export const VAULT = { lo: 0.4, hi: 1.45, reach: 1.0, far: 2.6, band: 0.85, tall: 1.9, smash: 0.22, onto: 1.4, hop: 0.8 };
// 落下: safe m までは何もない。そこからは k×(高さ−safe)^p の傷（1階分≒3mで約15、5mで約58、7mで約114）。
// かがんで着地（受け身）すると傷と怯みが roll 倍。3.5mより高いと脚を痛める（遅くなる）。
// 重い防具ほど傷が大きい（対戦: 軽0.9・中1・重1.15倍。作戦: ベストなし0.9・軽1・重1.12倍、鋼の板はさらに1.06倍）
export const FALL = { safe: 2.0, k: 14, p: 1.3, roll: 0.7, legH: 3.5, pvp: { light: 0.9, medium: 1, heavy: 1.15 }, pve: { none: 0.9, light: 1, heavy: 1.12 }, steel: 1.06 };
export function fallWeight(S, a) {
  if (S.pvp) return FALL.pvp[a.pvpArmor || 'medium'] || 1;
  const v = a.armor ? a.armor.vest : 'none';
  return (FALL.pve[v] || 1) * (v !== 'none' && a.armor.plate === 'steel' ? FALL.steel : 1);
}
export function fallDamage(h) { return h <= FALL.safe ? 0 : FALL.k * Math.pow(h - FALL.safe, FALL.p); }
// PvPの防具の重さ（R6の3段階）
export const PVP_ARMOR = { light: { hp: 100, speed: 1.08 }, medium: { hp: 110, speed: 1.0 }, heavy: { hp: 125, speed: 0.9 } };

export function maxSpeed(S, a, inp) {
  const st = Math.round(a.st);
  if (S.war) return warSpeed(S, a, st);
  let v = st === 0 ? SPEED.walk : st === 1 ? SPEED.crouch : SPEED.prone;
  const W = curW(a);
  if (W) v *= W.move * attMods(curWeapon(a)).move; // ドラム弾倉は重く、縮めた銃床は少し軽い
  if (a.inv.long && LONG[a.inv.long] && LONG[a.inv.long].move) v *= LONG[a.inv.long].move;
  if (a.lowOn && a.ads < 0.2 && st < 2) v *= 1 + (SPEED.low - 1) * a.low;
  if (a.ads > 0.3) v *= 1 - (1 - SPEED.ads) * a.ads;
  if (a.sprint) v = SPEED.sprint * (W ? Math.min(1, W.move + 0.03) : 1);
  if (S.pvp) v *= (PVP_ARMOR[a.pvpArmor || 'medium'] || PVP_ARMOR.medium).speed;
  else { const P = PLATE[a.armor.plate]; if (P && a.armor.vest !== 'none') v *= P.speed; }
  v *= 1 - 0.025 * Math.min(4, a.inj.leg);
  if (a.bleed > 0) v *= 0.8;
  if (a.stun > 0 || a.flash > 0.5) v *= 0.45;
  if (a.gas > 0 && !(a.armor.head === 'gasmask')) v *= 0.7;
  // 有刺鉄線の上（対戦）: 誰でも遅くなる
  if (S.deps && S.deps.length && !a.isDrone && wireAt(S, a.x, a.z, a.y)) v *= DEP.wire.slow;
  if (a.comply === 1) v = Math.min(v, 0.9);
  if (a.comply === 2 || a.cuffed || a.down || a.dead || a.tased > 0) v = a.down && S.pvp && a.dbno ? 0.35 : 0;
  if (a.act && a.act.still) v = 0;
  return v;
}

function warSpeed(S, a, st) {
  const P = WAR_SPEED, W = curW(a);
  let v = st === 0 ? P.walk : st === 1 ? P.crouch : P.prone;
  if (W) v *= W.move * attMods(curWeapon(a)).move;
  if (a.ads > 0.3) v *= 1 - (1 - P.ads) * a.ads;
  if (a.ws && a.ws.rk === 'rocket' && a.ws.st === 'reload') v *= P.rocket; // ロケットを込めている間: 重い弾頭を両手で支えるので、銃のリロードより歩きが遅い（走れないのは銃と同じ。0.1.161）
  if (a.ws && a.ws.st === 'consol') v *= P.consol; // 弾倉をまとめている間: 両手と目がふさがるので、歩きが 2 割遅い（リロードと同じで走れない）
  // 短機関銃・拳銃は速く、機関銃は遅い）
  if (a.sprint) v = (P.sprint + (P.sprint2 - P.sprint) * Math.min(1, (a.sprT || 0) / P.sprintUp)) * (W ? (W.runK ? W.runK * 0.975 : Math.min(1, W.move + 0.03)) : 1);
  // 近接武器を構えている: 重さで速さが変わる（ナイフ 1.08・戦斧 0.96 倍。data/melee.js）
  if (a.ws && a.ws.slot === MELEE_SLOT && a.inv.mel && MELEE_W[a.inv.mel]) v *= MELEE_W[a.inv.mel].spr;
  v *= 1 - 0.04 * Math.min(4, a.inj.leg);
  if (a.stun > 0 || a.flash > 0.5) v *= 0.45;
  if (a.down || a.dead) v = a.down && a.dbno && a.dragBy == null ? 0.35 : 0;
  // 倒れた味方を引きずっている
  if (a.drag != null) v = Math.min(v, a.warCls === 'medic' ? DRAG.medic : DRAG.speed);
  if (a.act && a.act.still) v = 0;
  return v;
}
function accelOf(S, a) {
  let ac = 9.0; // 歩き出しは約0.27秒で全速（重さは残しつつ、指に遅れない）
  if (!S.pvp && a.armor.vest !== 'none') { const P = PLATE[a.armor.plate]; const n = a.armor.vest === 'heavy' ? 2 : 1; ac *= 1 - (P ? P.accel : 0) * n * 0.6; }
  return ac;
}

// 走れるか（姿勢のほか。人の手元の立ち上がり（game.js）も、人とボットの走り出しも、同じこの決まりを見る。0.1.158 で 1 つにまとめた）。
//  押していても、ほかの操作が先（11-12）: 構える・リーン・撃つ（離して 0.4 秒まで）・リロードの間は走らず、やめるとまた走る。
//  盾を構えている・運んでいる・拘束されている・鉄条網・腰の近くまでの水では走れない
export function sprintFree(S, a, inp) {
  const mx = inp.mx || 0, mz = inp.mz || 0, mag = Math.hypot(mx, mz), fwd = mag > 1 ? mz / mag : mz;
  const reloading = !!a.ws && (a.ws.st === 'reload' || a.ws.st === 'shell' || a.ws.st === 'consol');
  const busy = (inp.ads && canAim(a)) || !!inp.lean || !!inp.fire || a.trigT < SPRINT_HOLD || reloading;
  return !!(inp.sprint && !busy && fwd > 0.55 && !a.down && !a.act && !a.cuffed && !a.comply && !(a.ws && a.ws.slot === 1 && a.inv && a.inv.long === 'shield') && !(S.deps && S.deps.length && wireAt(S, a.x, a.z, a.y)) && !(a.wet > 0.42));
}
// 頭の上に、立つだけの高さがあるか（下の姿勢の決まりと同じ 1.84m）
export function canRise(w, a) { return ceilAt(w, a.x, a.z, a.y) - a.y >= 1.84 && !a.peek; }
// 1人を1ステップ動かす。inp: {mx,mz,yaw,pitch,stance,lean,sprint}
// 伏せた体のある点の床（体の真ん中の足の高さから -1.2〜+0.6m の間。その外は体の真ん中の高さ）
function lieFloor(S, w, a, x, z) { const g = floorY(S, w, a, x, z, a.y + 0.6); return g < a.y - 1.2 || g > a.y + 0.6 ? a.y : g; }
export function proneTilt(S, w, a, dt) {
  const k = a.alive !== false && !a.veh && !a.down ? Math.max(0, Math.min(1, (a.st || 0) - 1)) : 0;
  let tp = 0, tr = 0;
  if (k > 0.02) {
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw), lx = fz, lz = -fx; // 左 = (cos yaw, -sin yaw)
    const hf = lieFloor(S, w, a, a.x + fx * 0.5, a.z + fz * 0.5), hb = lieFloor(S, w, a, a.x - fx * 1.3, a.z - fz * 1.3);
    const hl = lieFloor(S, w, a, a.x + lx * 0.28 - fx * 0.4, a.z + lz * 0.28 - fz * 0.4), hr = lieFloor(S, w, a, a.x - lx * 0.28 - fx * 0.4, a.z - lz * 0.28 - fz * 0.4);
    tp = Math.max(-0.5, Math.min(0.5, Math.atan2(hf - hb, 1.8))) * k;
    tr = Math.max(-0.35, Math.min(0.35, Math.atan2(hl - hr, 0.56))) * k;
  }
  const r = Math.min(1, dt * 10);
  a.gp = (a.gp || 0) + (tp - (a.gp || 0)) * r; a.gr = (a.gr || 0) + (tr - (a.gr || 0)) * r;
  if (Math.abs(a.gp) < 1e-4) a.gp = 0; if (Math.abs(a.gr) < 1e-4) a.gr = 0;
}
export function moveActor(S, w, a, inp, dt, ev) {
  if (!a.alive && !a.dead) return;
  // 向き（死んでいたら動かない）
  // 大規模戦で倒れている間も体は回さない（11-26: 見回すと横たわった体が足を中心に回り、頭＝目が大きく動いて壁や地面に入っていた）
  if (!a.dead && !a.tased && !(a.down && (!S.pvp || S.war))) {
    let ny = inp.yaw;
    if (S.war && a.st > 1.5 && Number.isFinite(a.yaw) && Number.isFinite(ny)) {
      const d = Math.atan2(Math.sin(ny - a.yaw), Math.cos(ny - a.yaw)), m = PRONE_TURN * dt;
      if (Math.abs(d) > m) ny = a.yaw + Math.sign(d) * m;
    }
    a.yaw = ny; a.pitch = Math.max(-1.45, Math.min(1.45, inp.pitch));
  }
  if (a.dead) { settle(S, w, a, dt); a.stateT += dt; return; }
  // 泳ぐ・潜る（大規模戦。12-11 05:19。swim.js）: 深い水の中は歩きの代わりに泳ぐ（姿勢・走り・リーンも泳ぎの方で決める）
  // 倒れたまま深い水に入った（12-11 14:44）: 泳げない（流されるだけ。4 秒で溺れる: swim.js breathe）
  if (!a.vault && swimCheck(S, w, a)) { a.trigT = Math.min(9, (a.trigT ?? 9) + dt); stepSwim(S, w, a, a.down ? SWIM_IDLE : inp, dt, ev); a.stateT += dt; return; }
  // 姿勢（家具の上で天井が低いときは、かがむ・伏せる）
  let want = inp.stance | 0;
  const room = ceilAt(w, a.x, a.z, a.y) - a.y;
  if (room < 1.84 && want < 1) want = 1;
  if (room < 1.24) want = 2;
  // 川の中（大規模戦。12-10）: 水の深さ a.wet。膝より深いと伏せられない（顔が水に入る）、腰より深いとしゃがめない（立って渡る）
  a.wet = 0;
  if (S.war && w.waterAt && !a.veh) { const wl = w.waterAt(a.x, a.z); if (wl != null) a.wet = Math.max(0, wl - a.y); }
  // 濡れ（12-11 05:22「水に浸かった後はしばらく濡れたような質感」）: 濡れた高さ a.wetH（足もとから。伏せ・倒れは全身。
  //  しゃがみ・走りははねて少し上まで）と最後に水に入った時 a.wetT（こま）。描く方（render/actors.js）が乾き方を決める。1 分たてば乾いた扱い
  if (a.wet > 0.03) { const h = a.st > 1.5 || a.down ? 2 : Math.min(2, a.wet + (a.st > 0.5 ? 0.35 : 0.08) + (a.sprint ? 0.25 : 0)); if ((S.t - (a.wetT ?? -1e9)) * S.dt > 70) a.wetH = 0; a.wetH = Math.max(a.wetH || 0, h); a.wetT = S.t; }
  if (a.wet > 0.3 && want > 1 && !a.down) want = 1;
  if (a.wet > 0.55 && want > 0 && !a.down) want = 0;
  // ひざをついて行う動作（拘束・ピッキング・解除・拾うなど）の間はしゃがむ
  if (a.act && KNEEL_ACT.has(a.act.k) && want < 1) want = 1;
  if (a.peek && want < 1) want = 1;
  if (a.down || a.cuffed || a.comply === 2) want = 0;
  if (a.sprint && want) a.sprint = false;
  // 息の上がり（0〜1）: 走ると5秒で上がりきり、止まると6秒・歩くと9秒で戻る。構えたときの揺れが大きくなる（weapon.js）
  a.fat = a.sprint ? Math.min(1, (a.fat || 0) + dt / 5) : Math.max(0, (a.fat || 0) - dt / ((a.spd || 0) < 0.3 ? 6 : 9));
  // 引き金を離してからの時間（撃ったあと少しは走らない）。ダッシュを入れ直してリロードをやめるのは、手元が送る動作 'sprint'（interact.js doAction → weapon.js cancelReload）
  a.trigT = inp.fire ? 0 : Math.min(9, (a.trigT ?? 9) + dt);
  const rate = (a.st < 1 && want <= 1) || (a.st <= 1 && want === 0) ? 4.0 : 1.25;
  if (want !== Math.round(a.st) || Math.abs(a.st - want) > 1e-3) {
    // 立ち上がる前に頭がつかえないか
    const target = want;
    if (target < a.st) {
      const hNew = target < 1 ? 1.8 - 0.6 * target : 1.2 - 0.7 * (target - 1);
      pushOut(w, a.x, a.z, a.y + STEP, a.y + hNew, RADIUS - 0.02, S.doors, -1, _po);
      if (_po[2] && (Math.abs(_po[0]) + Math.abs(_po[1])) > 0.12) want = Math.round(a.st);
    }
    const d = want - a.st, stp = rate * dt;
    a.st = Math.abs(d) <= stp ? want : a.st + Math.sign(d) * stp;
  }
  // 構えの切り替え（立つ・しゃがむ・伏せる）を音に（大規模戦。服のこすれ・伏せは体を落とす音。game.js）
  if (ev && S.war && !S.predict && a.alive && !a.down && a.stance != null && want !== a.stance) ev.push({ e: 'stance', id: a.id, pose: want, x: a.x, y: a.y, z: a.z });
  a.stance = want;
  // リーン（壁にめり込まない）。ダッシュより先（リーンしている間は走らない）
  let lw = inp.lean || 0;
  // 伏せたままのリーン（大規模戦。11-27 14:18「伏せリーンできない」）: 胴を横へずらしてのぞく。立ち・しゃがみの途中（伏せかけ）はしない
  if ((a.st > 1.3 && !(S.war && a.st > 1.9)) || a.vault || a.down || a.comply || a.cuffed) lw = 0;
  if (lw) {
    const rx = -Math.cos(a.yaw) * lw, rz = Math.sin(a.yaw) * lw;
    const hy = a.y + bodyHeight(a) - 0.25;
    const hits = raycast(w, a.x, hy, a.z, rx, 0, rz, 0.65, S.doors, _rc);
    let lim = 1;
    for (const h of hits) { if (h.kind === 'prop' && h.t0 > 0.6) continue; lim = Math.max(0, Math.min(1, (h.t0 - 0.22) / 0.36)); break; }
    lw *= lim;
  }
  const ld = lw - a.lean, ls = 4.2 * dt;
  a.lean = Math.abs(ld) <= ls ? lw : a.lean + Math.sign(ld) * ls;
  // 乗り越え中
  if (a.vault) { stepVault(S, w, a, dt); a.stateT += dt; return; }
  // 歩いている間も、顔が水の下なら息は減る（深い所で倒れた など）。水から出た後は戻る
  if (S.war) breathe(S, w, a, dt, ev, !!(w.waterAt && a.wet > (a.down ? 0.25 : a.st > 1.5 ? 0.35 : a.st > 0.5 ? 1.25 : 1.6)), 0);
  // 車の上: 車といっしょに動く
  if (S.war) rideVeh(S, w, a);
  const air = a.air ? 1 : 0; // 飛び降りの最中（2階の高さの何もない所を落ちていく）
  // 速さ
  let mx = inp.mx || 0, mz = inp.mz || 0;
  let mag = Math.hypot(mx, mz); if (mag > 1) { mx /= mag; mz /= mag; mag = 1; }
  // ダッシュ: 作戦・対戦とも（スティックを上へ押し込む・Shift）。立って前へ。盾を構えている・運んでいる・拘束されているときは走れない。
  // 押していても、ほかの操作が先（11-12）: 構える・リーン・撃つ（離して0.4秒まで）・リロードの間は走らず、やめるとまた走る
  a.sprint = a.st < 0.2 && sprintFree(S, a, inp);
  // まっすぐ走り続けた時間（大規模戦: 走る速さが少し上がる。向きを大きく変えると戻る）
  if (S.war) { const turn = Math.abs(Math.atan2(Math.sin(a.yaw - (a._sprYaw ?? a.yaw)), Math.cos(a.yaw - (a._sprYaw ?? a.yaw)))); a._sprYaw = a.yaw; a.sprT = a.sprint && Math.abs(mx) < 0.35 ? Math.max(0, (a.sprT || 0) + dt - turn * 1.5) : 0; }
  const vmax = maxSpeed(S, a, inp);
  // 後ろ・横は遅い
  let dirMul = 1;
  const SP = S.war ? WAR_SPEED : SPEED;
  // 引きずっている間は向きで変えない（後ろ向きに歩いて引くのがふつう。速さは引きずる速さの上限で決まる）
  if (mag > 0.01 && a.drag == null) { const fz = mz / mag, fx = mx / mag; dirMul = fz >= 0 ? 1 - (1 - SP.side) * Math.abs(fx) : SP.back + (SP.side - SP.back) * Math.abs(fx); }
  let tgt = vmax * mag * dirMul;
  // 水の中は足が重い（すねまでで 2 割・腰までで半分ほど遅い）
  if (a.wet > 0.05) tgt *= 1 - 0.55 * Math.min(1, a.wet / 1.0);
  // ローカル → 世界（前 = (sin yaw, cos yaw)、右 = (-cos yaw, sin yaw)）
  //  倒れて這う（大規模戦）: 体の向き（a.yaw）は倒れた時のまま止めてあるので、見ている向き（inp.yaw）を前にする
  //  （11-27 14:22「ダウン中の移動おかしい。反転してる？」: 前は倒れた時の向きが前で、見回したあとは逆や横へ進んだ）
  const crawl = S.war && a.down && Number.isFinite(inp.yaw);
  const myaw = crawl ? inp.yaw : a.yaw;
  // 這う速さは腕のひとかきごとに強弱（引く時に進み、腕を伸ばす間はほとんど止まる。平均は同じ）
  if (crawl && a.dragBy == null) tgt *= (0.35 + 1.0 * Math.sin(a.phase || 0) ** 2) / 0.85;
  const sy = Math.sin(myaw), cy = Math.cos(myaw);
  let dvx = 0, dvz = 0;
  if (mag > 0.01) { const ux = (sy * mz - cy * mx) / mag, uz = (cy * mz + sy * mx) / mag; dvx = ux * tgt; dvz = uz * tgt; }
  const dx0 = a.x, dz0 = a.z; // 倒れて這う時の、動く前の所（下で水ぎわを見る）
  // 這う向きへ体（頭）を少しずつ向ける。胸を中心に回す（目が大きく振れない）。1 秒に 1.2 rad まで
  if (crawl && tgt > 0.05 && a.dbno && a.dragBy == null) {
    const want = Math.atan2(dvx, dvz), th = a.yaw + (a.fallYaw || 0);
    let d = Math.atan2(Math.sin(want - th), Math.cos(want - th));
    const lim = 1.2 * dt; d = Math.max(-lim, Math.min(lim, d));
    if (Math.abs(d) > 1e-4) {
      const L = 1.3, cx0 = a.x + Math.sin(th) * L, cz0 = a.z + Math.cos(th) * L, th2 = th + d;
      a.x = cx0 - Math.sin(th2) * L; a.z = cz0 - Math.cos(th2) * L; a.fallYaw = (a.fallYaw || 0) + d;
    }
  }
  const cur = Math.hypot(a.vx, a.vz);
  if (S.war && !air) {
    // 大規模戦（11-19 18:16: 向きを変えるときのもっさり感をなくす）: 進みたい向きに沿った速さは加速 12・減速 18 m/秒²、
    //  横へずれた分（向きを変えた・指を離した）は 30 m/秒² ですぐ消す。曲がり角・出入り口へすっと入れる
    let ux = 0, uz = 0; if (mag > 0.01 && tgt > 1e-4) { ux = dvx / tgt; uz = dvz / tgt; }
    const along = a.vx * ux + a.vz * uz;
    let qx = a.vx - ux * along, qz = a.vz - uz * along;
    //  研究メモ 70）: 横へずれた分を消す・速さを変えるのが 1/4 ほどになる
    const jmp = a.ground === false && (a.airT || 0) > 0.08 ? 0.25 : 1;
    const ql = Math.hypot(qx, qz), qd = (ux || uz ? 30 : 22) * dt * jmp;
    if (ql <= qd) { qx = 0; qz = 0; } else { qx *= (ql - qd) / ql; qz *= (ql - qd) / ql; }
    const na = tgt > along ? Math.min(tgt, along + 12 * dt * jmp) : Math.max(tgt, along - 18 * dt * jmp);
    a.vx = ux * na + qx; a.vz = uz * na + qz;
  } else {
    const ac = (tgt >= cur ? accelOf(S, a) : 10) * dt * (air ? 0.12 : 1); // 宙では向きをほとんど変えられない
    let ex = dvx - a.vx, ez = dvz - a.vz; const el = Math.hypot(ex, ez);
    if (el > ac) { ex *= ac / el; ez *= ac / el; }
    a.vx += ex; a.vz += ez;
  }
  // 動かす（速いときは2回に分ける）
  const h = bodyHeight(a);
  const n = Math.hypot(a.vx, a.vz) * dt > 0.12 ? 2 : 1;
  const ox = a.x, oz = a.z;
  for (let k = 0; k < n; k++) {
    const px = a.x, pz = a.z;
    a.x += a.vx * dt / n; a.z += a.vz * dt / n;
    for (let it = 0; it < 2; it++) {
      pushOut(w, a.x, a.z, a.y + STEP, a.y + h, RADIUS, S.doors, -1, _po, air);
      if (!_po[2]) break;
      // 大規模戦: 一度に大きく押し出される（頭が上の階の床・屋根の板に入った など。いちばん近い端＝建物の外へ飛ばされる）なら、
      // 動く前の所が空いていればそこへ戻して止める
      if (w.war && _po[0] * _po[0] + _po[1] * _po[1] > 0.45 * 0.45) {
        pushOut(w, px, pz, a.y + STEP, a.y + h, RADIUS, S.doors, -1, _pb, air);
        if (!_pb[2]) { a.x = px; a.z = pz; a.vx = 0; a.vz = 0; break; }
      }
      a.x += _po[0]; a.z += _po[1];
    }
    // 車の体（足より高い所）は壁（車の上を歩いて運転席の屋根へ当たる・車の横へ歩いて当たる）
    if (S.war && S.veh && S.veh.length && vehPush(S, a.x, a.z, a.y, a.y + h, RADIUS, _vq)) { a.x += _vq[0]; a.z += _vq[1]; }
  }
  // 伏せた体は前後に長い（12-04 12:46「伏せたときに埋もれてしまう時がある」）: 頭（前 0.72m）と足（後ろ 0.78m）も壁・物から押し出す。
  //  前は真ん中の円柱だけで、壁ぎわで伏せる・向きを変えると頭（目）と足が壁や物に入っていた
  //  体の線に沿って真ん中から外へ調べ、最初につかえた所から先の分だけ体を反対へずらす（押し出しの向きは体の線に沿う。
  //  前の物の向こう側へ押し出されないように）
  if (w.war && a.st > 1.5 && !a.veh) {
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    for (const [L, sg] of [[0.72, 1], [0.78, -1]]) {
      let hit = -1;
      //  12-11 00:07「三角屋根に登って伏せると…天辺までいくと引っかかる」: 調べる帯はその点の床から（坂・屋根では頭の先の床が高い。
      //  前は体の真ん中の足の高さからで、棟の笠（屋根から 10cm）が頭に当たって押し戻されていた）
      for (let d = 0.3; d <= L + 1e-6; d += 0.14) { const px = a.x + fx * d * sg, pz = a.z + fz * d * sg, gl = lieFloor(S, w, a, px, pz); if (!freeAt(S, w, px, pz, gl + STEP, gl + 0.42, 0.16, 7)) { hit = d; break; } }
      if (hit < 0) continue;
      const back = Math.min(0.6, L - hit + 0.16);
      const nx = a.x - fx * back * sg, nz = a.z - fz * back * sg;
      if (freeAt(S, w, nx, nz, a.y + STEP, a.y + 0.42, RADIUS - 0.04, 7)) { a.x = nx; a.z = nz; }
    }
  }
  // 開いている扉の板に体で当たって進もうとしたら、板は押されて回る
  if (mag > 0.01) pushLeaves(S, w, a, dvx, dvz, dt);
  // 足元（家具の上にも立てる）。大規模戦: 上る段・坂の先で頭が天井（上の階の床・屋根の板）につかえるなら、そこへは進まない
  // （体が板にめり込むと、いちばん近い板の端＝建物の外へ押し出されるので）
  let g = floorY(S, w, a, a.x, a.z, a.y);
  if (w.war && g > a.y + 1e-4 && (a.x !== ox || a.z !== oz) && ceilAt(w, a.x, a.z, g) - g < h + 0.02) { a.x = ox; a.z = oz; a.vx = 0; a.vz = 0; g = floorY(S, w, a, a.x, a.z, a.y); }
  // 倒れた人は、溺れる深さへ自分では入れない（水ぎわで止まる）
  if (crawl && a.dragBy == null && (a.x !== dx0 || a.z !== dz0) && downIntoWater(w, dx0, dz0, a.y, a.x, a.z, g)) { a.x = dx0; a.z = dz0; a.vx = 0; a.vz = 0; g = floorY(S, w, a, a.x, a.z, a.y); }
  const onV = VT.v;
  // 実際に動いた分で速さを直す（壁に沿って滑る）
  // 押し出された分で速くはならない（重なりを直した分が勢いにならないように）
  const mvx = (a.x - ox) / dt, mvz = (a.z - oz) / dt, sp0 = Math.hypot(a.vx, a.vz);
  let nvx = a.vx * 0.3 + mvx * 0.7, nvz = a.vz * 0.3 + mvz * 0.7;
  const sp1 = Math.hypot(nvx, nvz);
  if (sp1 > sp0 && sp1 > 1e-6) { nvx *= sp0 / sp1; nvz *= sp0 / sp1; }
  a.vx = nvx; a.vz = nvz;
  if (g < -50) { a.y -= 9.8 * dt; if (a.y < -20) { a.y = 0; } }
  // 下り坂・縁石・低い段を下りるとき: 足は地面につけたまま（宙に浮いた扱いで照準が広がったり点滅したりしないように。11-13 20:50）
  else if (a.y - g > 0.04 && a.ground && !a.air && (a.vy || 0) > -0.6 && a.y - g <= 0.42) { a.y = g; a.vy = 0; a.airTop = null; }
  // 跳んで上がっている間は地面に吸い付けない（登り坂で跳ぶと、前へ進んだ分の足もとの上りが跳び上がりの 5cm を超えて、跳んだ瞬間に地面へ戻されていた）
  else if (a.y - g > 0.04 || (a.air && a.jumped && (a.vy || 0) > 0)) {
    if (a.airTop == null) a.airTop = a.y;
    a.vy -= 9.8 * dt; a.y += a.vy * dt;
    if (a.y <= g) {
      const v = -a.vy, hh = a.airTop - g; a.y = g; a.vy = 0; a.airTop = null; a.air = false;
      // 跳んだあとの軽い着地（音だけ）
      if (a.jumped && hh < 1.2 && ev && !S.predict) ev.push({ e: 'fall', id: a.id, v: Math.round(v * 10) / 10, h: 0.4, d: 0, roll: 0, x: a.x, y: a.y, z: a.z, loud: 0.4, f: floorOf(w, a).step });
      a.jumped = false;
      land(S, w, a, hh, v, ev);
      // 先押しの跳び（着く少し前に押していた）
      if (a.jumpBuf > S.t && w.war) { a.jumpBuf = -1; a.ground = true; a.airT = 0; tryJump(S, w, a, ev); }
    }
  }
  else { if (a.air) a.jumped = false; a.y = g; a.vy = 0; a.airTop = null; a.air = false; }
  a.ground = a.y - g < 0.05;
  a.airT = a.ground ? 0 : (a.airT || 0) + dt;
  // 伏せた体を床の傾きに沿わせる（12-11 00:07「三角屋根に登って伏せるとややめり込む」）: 頭の先（前 0.5m）と足（後ろ 1.3m）・左右の床の高さから
  //  体の前後の傾き a.gp と横の傾き a.gr（rad。pose.js が体を回す。当たりのカプセルも同じ形）。支えのない所（軒の外・段の下）は数えない
  if (w.war) proneTilt(S, w, a, dt);
  // 車の上に立っている: 次のステップで車といっしょに動けるよう、車の中での場所を覚える
  if (S.war && onV && a.ground && !a.veh) { a.onVeh = onV.id; a.onL = toLocal(onV, a.x, a.y, a.z, a.onL || [0, 0, 0]); a.onYaw = onV.yaw; }
  // 歩きの位相と足音
  const dist = Math.hypot(a.x - ox, a.z - oz);
  if (ev && S.deps && S.deps.length) stepWire(S, a, dist, ev);
  // 1歩の長さ。大規模戦は速さから（人の走りの歩数: 歩き 1.7m/s で約 1.9 歩/秒・3.3m/s で約 2.7・全力 6.6m/s で約 3.2。
  // 前は走りが 0.95m で 1 秒に 7 歩近く、足音が細かく速すぎた）。伏せは這う動き
  const sp = dist / Math.max(dt, 1e-4);
  //  ゆっくり歩く時は歩幅も短く（1.7m/s より遅いと 0.3+0.31×速さ、0.35m まで。12-10 15:23 足が滑らない歩きの周期は pose.js）
  const stepLen = w.war ? (a.down ? 0.55 : a.st > 1.5 ? 0.5 : sp < 1.7 ? Math.max(0.35, 0.3 + 0.31 * sp) : Math.min(2.05, 0.42 + 0.24 * sp)) : a.sprint ? 0.95 : a.st > 1.5 ? 0.35 : a.st > 0.5 ? 0.55 : 0.72;
  if (a.ground && !a.air) a.stepL = a.stepL == null ? stepLen : a.stepL + (stepLen - a.stepL) * Math.min(1, dt * 6); // 見た目の歩幅（急に変えない）
  const before = Math.floor(a.phase / Math.PI);
  // 宙にいる間（跳んだ・落ちる）は足を運ばない（足音も出ない。前は走って跳ぶと宙で走る足音が鳴った）
  const onG = a.ground && !a.air;
  if (onG) a.phase += dist * Math.PI / stepLen;
  if (a.phase > 1e4) a.phase -= 2 * Math.PI * 1000;
  const after = Math.floor(a.phase / Math.PI);
  // 倒れて這う（大規模戦。12-03「側から見ると仰向けのまますーっと移動している」）: 這い始めると 0.9 秒でうつ伏せへ返り、
  //  腕で引き・足で押して進む（pose.js）。止まってもうつ伏せのまま。這う間は 1 歩 = 0.55m（腕の 1 かき）
  if (w.war && a.down && a.alive) { if (sp > 0.05 && a.dragBy == null) a.crawlK = Math.min(1, (a.crawlK || 0) + dt / 0.9); }
  // ローカルの速さ（アニメ用）
  a.mvx = -(mvx * cy - mvz * sy); a.mvz = mvx * sy + mvz * cy;
  a.spd = Math.hypot(mvx, mvz);
  if (after !== before && ev && a.spd > 0.25 && onG) {
    const F = floorOf(w, a);
    // 音の大きさ: 速さ・姿勢・床・防具（重いと大きい）
    let loud = (a.sprint ? 1.6 : a.spd > 1.8 ? 1.0 : a.spd > 0.9 ? 0.6 : 0.3) * F.loud * (a.st > 0.5 ? 0.6 : 1);
    if (!S.pvp && a.armor.vest === 'heavy') loud *= 1.15;
    // 水の中: ざぶざぶの足音としぶき（game.js）
    if (a.wet > 0.06) ev.push({ e: 'step', id: a.id, x: a.x, y: a.y, z: a.z, f: 'water', loud: Math.min(1.6, 0.6 + a.wet) * (a.st > 0.5 ? 0.7 : 1), foot: after & 1, wet: a.wet });
    else ev.push({ e: 'step', id: a.id, x: a.x, y: a.y, z: a.z, f: F.step, loud, foot: after & 1 });
  }
  a.stateT += dt;
}

// 大規模戦の足もとの材質（足音）: 箱の上なら箱の材質、地面なら道・草
function warFloor(w, a) {
  const g = heightAt(w, a.x, a.z);
  if (a.y > g + 0.08) { const r = wRaycast(w, a.x, a.y + 0.3, a.z, 0, -1, 0, 0.6, {}); const h = r[0]; if (h && h.kind === 'box') return h.mat === M.WOOD ? FF.WOOD : h.mat === M.METAL ? FF.METAL : FF.CONCRETE; }
  return w.roadDist && w.roadDist(a.x, a.z) < 4 ? FF.ASPHALT : FF.GRASS;
}
// 死体が床に落ち着く（階段など）
function settle(S, w, a, dt) {
  const g = standAt(w, a.x, a.z, a.y + 0.2);
  if (g > -50) { if (a.y > g + 0.02) { a.vy -= 9.8 * dt; a.y = Math.max(g, a.y + a.vy * dt); } else { a.y = g; a.vy = 0; } }
}

// 乗り越えられるか（ボタンの表示にも使う）。できるなら { top, far, x1, z1, y1, drop, onto, crouch, gk, dur, ... }、できなければ null
// 1) 前1mまでに歩きを止める物がある 2) その上に、越える体（高さ band）が通る高さ top（lo〜hi）がある
// 3) 物の向こうに降りる所がある: 同じ高さの床（±0.5m）か、下の床（飛び降り。宙で体が入り、下に立てる所がある）
// 4) 向こうに降りる所がなければ、物の上面に乗る（かがんだ体が入る広さと天井の高さがあれば）
const _vp = { top: 0, far: 0, x1: 0, z1: 0, y1: 0, drop: 0, onto: 0, crouch: 0, gk: -1, sx: 0, sz: 0, dur: 0 };
// 体が入るか（大規模戦は車の体も物として見る。12-04 03:40: 車も乗り越え・跳んで乗れる）
export function bodyFreeAt(S, w, x, z, y0, y1, r) { return freeAt(S, w, x, z, y0, y1, r); }
function freeAt(S, w, x, z, y0, y1, r, mode) { pushOut(w, x, z, y0, y1, r, S.doors, -1, _pv, mode); if (_pv[2]) return false; return !(S.war && S.veh && S.veh.length && vehPush(S, x, z, y0 - STEP, y1, r, _vq)); } // y0 は帯の下（段差込み）。vehPush は足の高さを受けて段差を足す
// 上に立てる面（大規模戦は車の上面も）
function sAt(S, w, x, z, y) { const g = standAt(w, x, z, y); if (!S.war || !S.veh || !S.veh.length) return g; return Math.max(g, vehTopAt(S, x, z, y)); }
// 越える体の帯が、高い壁・フェンスの「上」を通るか（窓のように上に壁が残っていれば、開いた所を通るのでよい）
function overTall(w, x, z, yb) {
  if (w.war) return false;
  const i = Math.floor(x / CS), j = Math.floor(z / CS);
  if (!inMap(w, i, j)) return true;
  const L = Math.max(0, Math.min(w.NL - 1, Math.floor((yb + 0.02) / LH))), k = w.idx(L, i, j);
  if (!isWallish(w.cell[k])) return false;
  const base = L * LH;
  let topY = -1, above = false;
  for (let q = 0; q < NB; q++) {
    const m = w.blocks[k * NB + q];
    if (!m || m === M.GLASSBROKEN) continue;
    const y1 = base + (q + 1) * BH;
    if (base + q * BH >= yb - 0.01) above = true; // 帯より上に壁がある（窓の上の壁）
    topY = Math.max(topY, y1);
  }
  return !above && topY - base >= VAULT.tall;
}
// 上の面の奥行き: 線の d の所（高さ g）から手前・奥へ、同じ高さの面がどこまで続くか（低い段や留め具は続きとみなす）。
//  戻り値は _td = [手前の縁（d からの差・0 以下）, 奥の縁（0 以上）]
// 上に立てる奥行き（TOP_MIN）と、越えずに必ず上に乗る奥行き（TOP_THICK）
const TOP_MIN = 0.42, TOP_THICK = 0.9, _td = [0, 0];
function topDepth(S, w, sx, sz, fx, fz, d, g) {
  const on = (e) => { const h = sAt(S, w, sx + fx * (d + e), sz + fz * (d + e), g - STEP + 0.04) - g; return h >= -0.05 && h <= 0.15; };
  let b = 0, f = 0;
  for (let e = -0.05; e >= -0.6 - 1e-6 && on(e); e -= 0.05) b = e;
  for (let e = 0.05; e <= 1.2 + 1e-6 && on(e); e += 0.05) f = e;
  _td[0] = b - 0.025; _td[1] = f + 0.025;
  return _td;
}
// 線（始まり sx,sz・向き fx,fz）に沿って調べる
function planAlong(S, w, a, sx, sz, fx, fz, out, o = {}) {
  const y = a.y;
  // 1) 前の物（割れていないガラスは越えるときに割るので、無いものとして見る）
  let d0 = -1;
  for (let d = 0.32; d <= VAULT.reach + 1e-6; d += 0.08) {
    if (!freeAt(S, w, sx + fx * d, sz + fz * d, y + STEP + 0.03, y + VAULT.hi - 0.05, 0.05, 7)) { d0 = d; break; }
  }
  if (d0 < 0) return false;
  // 2) てっぺん: 手前からその物の所まで、越える体の帯が通る、いちばん低い高さ（まず物の所だけで当たりを付ける）
  let top = -1;
  const dq = d0 + 0.08;
  for (let n = 0; ; n++) {
    const t = VAULT.lo + n * 0.05;
    if (t > VAULT.hi + 1e-6) break;
    if (!freeAt(S, w, sx + fx * dq, sz + fz * dq, y + t, y + t + VAULT.band, 0.14, 7)) continue;
    let ok = true;
    for (let d = 0.3; d < dq && ok; d += 0.1) ok = freeAt(S, w, sx + fx * d, sz + fz * d, y + t, y + t + VAULT.band, 0.14, 7);
    if (ok) { top = t; break; }
  }
  if (top < 0) return false;
  // 3) 越えた先
  let far = -1, y1 = y, drop = 0, onto = 0, crouch = 0, blocked = 1e9, ox = 0, oz = 0, hop = 0;
  // 物の厚みと、乗るか越えるか（12-10 19:00「ほんとに薄いやつのみ乗り越えに」・19:02「hesco のこと」・19:03「土嚢みたいな薄いのでも乗れる
  //  ように…乗り越えのみだと乗るけど前方入力しながらだと乗り越え」）: てっぺんの面の奥行きで 3 つに分ける。
  //   ・0.42m 未満（塀・柵・手すり・防護柵の上 0.32m）: 上に立てないので、いつも向こうへ越える
  //   ・0.42〜0.9m（土のう 0.6〜0.7m・幅の広い低い塀）: 前へ進みながら押すと向こうへ越え、止まって押すと上に乗る
  //   ・0.9m 以上（HESCO 1.1m・木箱・コンテナ・車）: 越えずに上に乗る（乗れなければ何もしない）
  let depth = 0;
  if (w.war) for (let d = d0 + 0.04; d <= d0 + 0.6; d += 0.06) {
    const g = sAt(S, w, sx + fx * d, sz + fz * d, y + top - STEP + 0.04);
    if (g < y + VAULT.lo - 0.1 || g > y + top + 0.06) continue;
    const td = topDepth(S, w, sx, sz, fx, fz, d, g); depth = td[1] - td[0]; break;
  }
  const thick = depth >= TOP_THICK, fwd = o.fwd ?? (((a._inp && a._inp.mz) || 0) > 0.3), wantOn = depth >= TOP_MIN && (thick || !fwd);
  // 大規模戦: 跳んで届く低い物（てっぺんが足から VAULT.hop まで）で、上に立てる広さ（奥へ 0.5m 以上続く）があれば、越えずに上に乗る
  if (w.war && top <= VAULT.hop && !o.noHop && wantOn) {
    for (let d = d0 + 0.22; d <= d0 + 0.9; d += 0.08) {
      const x = sx + fx * d, z = sz + fz * d, g = sAt(S, w, x, z, y + top - STEP + 0.04);
      if (g < y + VAULT.lo - 0.1 || g > y + top + 0.06) continue;
      const td = topDepth(S, w, sx, sz, fx, fz, d, g);
      if (td[1] - td[0] < TOP_MIN) break; // 薄い（塀・柵）: 越える
      const dc = d + Math.min((td[0] + td[1]) / 2, td[0] + 0.45), xc = sx + fx * dc, zc = sz + fz * dc; // 立つのは上の面の真ん中（深い面は手前の縁から 0.45m）
      if (ceilAt(w, xc, zc, g) - g < 1.84 || !freeAt(S, w, xc, zc, g + STEP, g + 1.8, RADIUS - 0.04, 6)) break;
      far = dc; y1 = g; onto = 1; hop = 1; ox = xc; oz = zc;
      break;
    }
  }
  // 厚みのある物（12-04 12:46「厚みのあるオブジェクトに対しても反対側で超えてしまい上に乗るのが難しい」・12-10 15:20「土のうとかも厚みが
  //  あるのに飛び越えちゃう」）: 跳んで届かない高さでも、上の面が奥へ TOP_MIN（0.5m）以上続き、上に立てる広さがあれば、向こうへ越えずに
  //  上へよじ登る（土のう 0.7m・HESCO 1.1m は上に乗る。薄い塀・柵・防護柵の上 0.32m は今までどおり向こうへ）
  //  ジャンプのボタンを分けた設定（乗り越えのボタンは noHop）でも同じ（12-10 18:59「土嚢などの乗り越え治ってない」: 前は noHop だと
  //  よじ登りも調べず、厚い物も向こうへ越えていた）。noHop の時は低い物（跳んで乗る高さ）もよじ登る
  if (w.war && far < 0 && (top > VAULT.hop || o.noHop) && wantOn) {
    for (let d = d0 + 0.22; d <= d0 + 0.9; d += 0.08) {
      const x = sx + fx * d, z = sz + fz * d, g = sAt(S, w, x, z, y + top - STEP + 0.04);
      if (g < y + VAULT.lo - 0.1 || g > y + top + 0.06) continue;
      const td = topDepth(S, w, sx, sz, fx, fz, d, g);
      if (td[1] - td[0] < TOP_MIN) break; // 薄い: 越える
      const dc = d + Math.min((td[0] + td[1]) / 2, td[0] + 0.45), xc = sx + fx * dc, zc = sz + fz * dc;
      if (ceilAt(w, xc, zc, g) - g < 1.84 || !freeAt(S, w, xc, zc, g + STEP, g + 1.8, RADIUS - 0.04, 6)) break;
      far = dc; y1 = g; onto = 1; ox = xc; oz = zc;
      break;
    }
  }
  // ジャンプのボタン（乗り越えと分けた時）: 跳んで乗れる時だけ
  if (o.hopOnly && !hop) return false;
  for (let d = d0 + 0.2; far < 0 && !thick && d <= d0 + VAULT.far + 1e-6; d += 0.1) {
    const x = sx + fx * d, z = sz + fz * d;
    if (!freeAt(S, w, x, z, y + top, y + top + VAULT.band, 0.2, 7)) { blocked = d; break; } // 越える途中でつかえる（低い天井・壁）
    // 同じ高さの床（越えた物の上には降りない）
    const g = groundAt(w, x, z, y + top);
    if (g < -50 || g > y + 0.45) continue;
    if (g >= y - 0.5) {
      if (freeAt(S, w, x, z, g + STEP, g + 1.1, RADIUS, 6)) { far = d; y1 = g; break; }
      continue;
    }
    // 下へ飛び降りる: 下の床か、下にある物（車の屋根など）の上に降りる
    const gd = sAt(S, w, x, z, y - 0.5 - STEP);
    if (gd > -50 && gd < y - 0.5 && freeAt(S, w, x, z, y + 0.08, y + 1.2, RADIUS, 7) && freeAt(S, w, x, z, gd + STEP, gd + 1.1, RADIUS, 6)) {
      far = d; y1 = y + 0.05; drop = y1 - gd; break; // 飛び降り: 宙に出て、あとは落ちる
    }
  }
  // 4) 物の上に乗る
  if (far < 0) {
    for (let d = d0 + 0.22; d <= d0 + VAULT.onto + 1e-6 && d < blocked - 0.05; d += 0.08) {
      let x = sx + fx * d, z = sz + fz * d;
      const g = sAt(S, w, x, z, y + top - STEP + 0.04);
      if (g < y + VAULT.lo - 0.1 || g > y + top + 0.06) continue;
      if (ceilAt(w, x, z, g) - g < 1.25) continue;
      if (!freeAt(S, w, x, z, g + STEP, g + 1.2, RADIUS, 6)) {
        // 壁ぎわの小さな台（ナイトテーブル・テレビ台）: 壁から押し出された所がまだ上面なら、そこに乗る
        const px = x + _pv[0], pz = z + _pv[1];
        if (Math.hypot(_pv[0], _pv[1]) > 0.14 || Math.abs(sAt(S, w, px, pz, g - STEP + 0.04) - g) > 0.02 || !freeAt(S, w, px, pz, g + STEP, g + 1.2, RADIUS, 6)) continue;
        x = px; z = pz;
      }
      const room = ceilAt(w, x, z, g) - g;
      far = d; y1 = g; onto = 1; ox = x; oz = z;
      crouch = room < 1.84 || !freeAt(S, w, x, z, g + STEP, g + 1.8, RADIUS, 6) ? 1 : 0;
      break;
    }
    if (far < 0) return false;
  }
  // 高い壁・フェンスの上は越えない
  for (let d = d0; d <= far; d += 0.1) if (overTall(w, sx + fx * d, sz + fz * d, y + top)) return false;
  // 割るガラス（帯が通る所）
  let gk = -1;
  for (let d = Math.max(0.3, d0 - 0.1); !w.war && d <= Math.min(far, d0 + 0.9) && gk < 0; d += 0.1) {
    const x = sx + fx * d, z = sz + fz * d, i = Math.floor(x / CS), j = Math.floor(z / CS);
    if (!inMap(w, i, j)) continue;
    const L = Math.max(0, Math.min(w.NL - 1, Math.floor((y + top + 0.02) / LH))), k = w.idx(L, i, j), base = L * LH;
    if (!isWallish(w.cell[k])) continue;
    for (let q = 0; q < NB; q++) if (w.blocks[k * NB + q] === M.GLASS && base + (q + 1) * BH > y + top && base + q * BH < y + top + VAULT.band) { gk = k; break; }
  }
  out.top = y + top; out.far = far; out.x1 = sx + fx * (far + 0.05); out.z1 = sz + fz * (far + 0.05); out.y1 = y1; out.drop = drop;
  if (onto) { out.x1 = ox; out.z1 = oz; }
  out.onto = onto; out.crouch = crouch; out.gk = gk; out.sx = sx; out.sz = sz; out.hop = hop;
  // 跳んで乗る: 乗り越えより速い（跳ぶのと同じくらい）
  out.dur = hop ? 0.3 + top * 0.2 : 0.5 + top * 0.25 + 0.12 * Math.max(0, far - d0 - 0.8) + (gk >= 0 ? VAULT.smash : 0);
  return true;
}
// まず向いている線、だめなら左右に少しずらした線、それでもだめなら少し斜めの線
const VLAT = [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45], VYAW = [0, 0.3, -0.3];
// o.noHop: 乗り越えだけ（跳んで乗らない）。o.hopOnly: 跳んで乗る時だけ（ジャンプのボタン）
export function vaultPlan(S, w, a, out = _vp, o = {}) {
  // 12-04 03:40「乗り越えは特定の物だけでなく、押した時に乗り越えに要る高さに体が入っていれば。跳んでからなら届く」:
  //  大規模戦は宙（跳んだ・落ちている）でも、その時の体の高さから調べる（跳ぶと 0.66m 高い所まで届く）
  if (a.vault || a.st > 1.2 || a.down || a.comply || a.cuffed || a.isDrone || a.dead) return null;
  if ((!a.ground || a.air) && !(S.war && !a.drag && (a.vy || 0) > -6)) return null;
  for (const dy of VYAW) {
    const yaw = a.yaw + dy, fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
    for (const lat of dy ? [0] : VLAT) {
      const sx = a.x + rx * lat, sz = a.z + rz * lat;
      if (lat && !freeAt(S, w, sx, sz, a.y + STEP, a.y + 1.2, RADIUS - 0.06, 0)) continue;
      if (planAlong(S, w, a, sx, sz, fx, fz, out, o)) return out;
    }
  }
  return null;
}
// 足もとの床（足音・跳ぶ・着地の音の材質）
function floorOf(w, a) {
  const L = levelOfY(a.y + 0.1), i = Math.floor(a.x / CS), j = Math.floor(a.z / CS);
  const fm = w.war ? warFloor(w, a) : (L < w.NL && i >= 0 && j >= 0 && i < w.W && j < w.D) ? w.floorMat[w.idx(L, i, j)] : 0;
  return FLOORS[fm] || FLOORS[1];
}
export function tryVault(S, w, a, ev, o = {}) {
  // 大規模戦: 前の窓ガラス（胸の高さ・0.9m 先まで）は、乗り越えるときに割る（11-20。割れるまでは通れない）
  if (w.war && !S.predict && ev && !o.hopOnly) { const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw); shatterNear(S, w, a.x + fx * 0.55, a.y + 1.1, a.z + fz * 0.55, 0.45, ev, a.y + 0.3, a.y + 2.2); }
  const p = vaultPlan(S, w, a, _vp, o);
  if (!p) return false;
  a.vault = { t: 0, dur: p.dur, x0: a.x, z0: a.z, sx: p.sx, sz: p.sz, y0: a.y, x1: p.x1, z1: p.z1, top: p.top, y1: p.y1, drop: p.drop > 0 ? 1 : 0, onto: p.onto, crouch: p.crouch, pre: p.gk >= 0 ? VAULT.smash : 0, hop: p.hop || 0 };
  // 宙から乗り越えた: 落ちるのをやめる（着地の傷はない）
  if (a.air || !a.ground) { a.vy = 0; a.air = false; a.airTop = null; a.jumped = false; a.ground = true; }
  a.onVeh = null;
  if (p.hop && ev) ev.push({ e: 'jump', id: a.id, f: floorOf(w, a).step });
  else if (ev && w.war && !S.predict) ev.push({ e: 'vault', id: a.id, x: a.x, y: a.y, z: a.z });
  a.vx = a.vz = 0; a.sprint = false;
  // 窓のガラスを割る（手元の先読みでは割らない。ホストが割って知らせる）
  if (p.gk >= 0 && !S.predict && ev) breakGlass(S, w, { k: p.gk, q: 1, x: p.x1, by: a.id }, ev);
  return true;
}
// 跳ぶ（大規模戦。乗り越えのボタンで、越える物がないとき）: 立っていて足が地面についているときだけ。
// 上へ 3.6 m/秒（約 0.66m）。頭の上が低いときは低く。宙では向きをほとんど変えられず、照準は広がる（weapon.js の airT）
export const JUMP_V = 3.6;
//  12-04 15:48「オブジェクトの端ギリギリでジャンプする時とかにジャンプ押しても発生しないことが多々ある」:
//   ・縁の猶予: 歩いて縁から落ち始めて 0.14 秒までは、まだ跳べる（前は足が離れた瞬間から跳べなかった。体の真ん中が縁を越えると落ち始める）
//   ・先押し: 宙で押した時は覚えておき、0.16 秒以内に着いたらその時に跳ぶ
export function tryJump(S, w, a, ev) {
  if (a.vault || a.st > 0.5 || a.down || a.dead || !a.alive || a.cuffed || a.comply || a.isDrone || (a.stun || 0) > 0) return false;
  const coyote = !a.ground && !a.jumped && (a.airT || 0) < 0.14 && (a.vy || 0) <= 0.5;
  if ((a.air || !a.ground) && !coyote) { if (!S.predict) a.jumpBuf = S.t + Math.round(0.16 / S.dt); return false; }
  if ((a.jumpCd || 0) > S.t) return false;
  a.jumpBuf = -1;
  const room = ceilAt(w, a.x, a.z, a.y) - (a.y + 1.85);
  if (room < 0.15) return false;
  let v = Math.min(JUMP_V, Math.sqrt(2 * 9.8 * Math.max(0.05, room)));
  // 登り坂（12-10 18:56「登りの斜面でのジャンプでほぼ跳べない」）: 坂を蹴って跳ぶので、進む向きの坂の上りの分（速さ×勾配。2.4m/秒まで）を
  //  上向きに足す。前は平らな所と同じ上向きの速さだけで、前へ進むと足もとの地面がすぐ追いつき、坂から数 cm しか離れなかった
  const hs = Math.hypot(a.vx || 0, a.vz || 0);
  if (w.war && hs > 0.3) {
    const L = 0.4, ux = a.vx / hs, uz = a.vz / hs, g0 = floorY(S, w, a, a.x, a.z, a.y + 0.1), g1 = floorY(S, w, a, a.x + ux * L, a.z + uz * L, a.y + 0.7);
    const rise = g1 - g0;
    if (rise > 0.01 && rise < L * 1.6) v = Math.min(v + 2.4, v + Math.min(2.4, hs * rise / L) * 0.95);
    if (room < 2) v = Math.min(v, Math.sqrt(2 * 9.8 * Math.max(0.05, room)) + hs * Math.max(0, rise) / L);
  }
  a.vy = v; a.y += 0.05; a.air = true; a.ground = false; a.airTop = a.y; a.jumped = true;
  a.jumpCd = S.t + Math.round(0.35 / S.dt);
  if (ev) ev.push({ e: 'jump', id: a.id, f: floorOf(w, a).step });
  return true;
}
function stepVault(S, w, a, dt) {
  const v = a.vault;
  v.t += dt;
  // ガラスを割る間は、その場で（銃床で割る）
  const pre = v.pre || 0;
  const u = Math.max(0, Math.min(1, (v.t - pre) / Math.max(0.05, v.dur - pre)));
  const e = u * u * (3 - 2 * u);
  // ずらした線へ寄りながら越える（初めの3割で寄せる）
  const sx = v.sx ?? v.x0, sz = v.sz ?? v.z0, kk = Math.min(1, e / 0.3);
  a.x = v.x0 + (sx - v.x0) * kk + (v.x1 - sx) * e; a.z = v.z0 + (sz - v.z0) * kk + (v.z1 - sz) * e;
  // 弧: 物の上を越える
  const arc = Math.sin(Math.PI * Math.min(1, u * 1.15));
  a.y = v.y0 + (v.y1 - v.y0) * e + Math.max(0, (v.top - Math.max(v.y0, v.y1)) + 0.15) * arc;
  a.st = Math.max(a.st, 0.55 * arc);
  if (v.t >= v.dur) {
    a.y = v.y1; a.vault = null; a.st = Math.min(a.st, a.stance);
    if (v.crouch) { a.st = Math.max(a.st, 1); a.stance = Math.max(a.stance, 1); } // 天井が低い上に乗った
    if (v.drop) {
      // 飛び降り: 越えた勢いで少し前へ出て、落ちる
      const dx = v.x1 - v.x0, dz = v.z1 - v.z0, l = Math.hypot(dx, dz) || 1;
      a.air = true; a.ground = false; a.airTop = a.y; a.vy = 0; a.vx = dx / l * 1.1; a.vz = dz / l * 1.1;
    }
  }
}

// 着地: 落ちた高さ h（m）で傷・怯み・脚・音。手元の先読み（通信の相手側）では何もしない（ホストが決める）
function land(S, w, a, h, v, ev) {
  if (S.predict || h < 1.2 || !a.alive || a.isDrone) return;
  const roll = a.stance >= 1 && !a.down; // かがんで着地（受け身）
  const d = Math.round(fallDamage(h) * (roll ? FALL.roll : 1) * fallWeight(S, a));
  const stun = h > FALL.safe ? Math.min(1.3, 0.25 + 0.2 * (h - FALL.safe)) * (roll ? 0.6 : 1) : 0;
  if (ev) ev.push({ e: 'fall', id: a.id, v: Math.round(v * 10) / 10, h: Math.round(h * 10) / 10, d, roll: roll ? 1 : 0, x: a.x, y: a.y, z: a.z, loud: Math.min(2, 0.5 + h * 0.3), f: floorOf(w, a).step });
  if (stun > 0) a.stun = Math.max(a.stun || 0, stun);
  if (d < 1) return;
  if (h > FALL.legH) a.inj.leg = Math.min(S.pvp ? 2 : 4, (a.inj.leg || 0) + 1);
  a.flinch = Math.max(a.flinch || 0, Math.min(1, d / 40));
  if (ev) ev.push({ e: 'hit', id: a.id, by: -1, part: 'leg', d, x: a.x, y: a.y + 0.3, z: a.z, fall: 1 });
  if (S.pvp) pvpDamage(S, a, d, null, 'leg', 0, 0, ev || [], 'fall');
  else hurt(S, w, a, d, 'leg', null, null, 0, 0, ev || [], 'fall');
}

// 人どうしの押し合い
// 組は「先の番号 → 後の番号」の順（結果は順で変わるので、変えない）。0.1.161: 調べる人の場所を先に並べ、左右・前後に 52cm より離れた組はすぐ飛ばす（128 人で 8 千組。結果は前と 1 つも変わらない）
const _sA = [], _sX = new Float64Array(512), _sY = new Float64Array(512), _sZ = new Float64Array(512);
export function separateActors(S, w) {
  const R = RADIUS * 2 - 0.04; let n = 0;
  for (const a of S.actors) { if (a.dead || a.vault || a.isDrone || a.staged || a.veh || a.tk || n >= 512) continue; _sA[n] = a; _sX[n] = a.x; _sY[n] = a.y; _sZ[n++] = a.z; } // テイクダウンの二人は重なって組み合う（takedown.js が置く）
  _sA.length = n;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = _sX[j] - _sX[i]; if (dx >= R || dx <= -R) continue;
    const dz = _sZ[j] - _sZ[i]; if (dz >= R || dz <= -R || Math.abs(_sY[i] - _sY[j]) > 1.4) continue;
    const d2 = dx * dx + dz * dz; if (d2 >= R * R || d2 < 1e-8) continue;
    const a = _sA[i], b = _sA[j], d = Math.sqrt(d2), o = (R - d);
    const ha = a.down || a.cuffed || a.comply === 2 ? 0.1 : 1, hb = b.down || b.cuffed || b.comply === 2 ? 0.1 : 1;
    const sa = ha / (ha + hb), sb = hb / (ha + hb);
    a.x -= dx / d * o * sa; a.z -= dz / d * o * sa; b.x += dx / d * o * sb; b.z += dz / d * o * sb;
    for (const c of [a, b]) {
      pushOut(w, c.x, c.z, c.y + STEP, c.y + bodyHeight(c), RADIUS, S.doors, -1, _po);
      if (_po[2]) { c.x += _po[0]; c.z += _po[1]; }
    }
    _sX[i] = a.x; _sZ[i] = a.z; _sX[j] = b.x; _sZ[j] = b.z;
  }
  _sA.length = 0;
}

// 体で扉の板を押す: 閉じた扉（掛け金がかかっている）は押せない。板は押す速さに合わせて、蝶番を中心に体から離れる向きへ回る
function pushLeaves(S, w, a, vx, vz, dt) {
  if (w.war) return;
  const L = levelOfY(a.y + 0.3);
  const k = w.idx(L, Math.floor(a.x / CS), Math.floor(a.z / CS));
  const dn = w.doorNear.get(k);
  if (!dn) return;
  for (const did of dn) {
    const d = w.doors[did], ds = S.doors[did];
    if (!ds || ds.broken || ds.bar > 0 || d.L !== L) continue;
    for (let li = 0; li < d.leaves.length; li++) {
      const ang = ds.ang[li];
      if (Math.abs(ang) < 0.05 || ds.tgt[li] !== ang) continue; // 閉じている・動いている最中
      const lf = d.leaves[li], [ex, ez] = leafEnd(lf, ang);
      const lx = ex - lf.hx, lz = ez - lf.hz, len = Math.hypot(lx, lz) || 1, ux = lx / len, uz = lz / len;
      const t = Math.max(0.15, Math.min(1, ((a.x - lf.hx) * ux + (a.z - lf.hz) * uz) / len));
      const cx = lf.hx + ux * len * t, cz = lf.hz + uz * len * t;
      if (Math.hypot(a.x - cx, a.z - cz) > RADIUS + 0.08) continue;
      const nx = -uz, nz = ux, side = Math.sign((a.x - lf.hx) * nx + (a.z - lf.hz) * nz) || 1;
      const push = -(vx * nx + vz * nz) * side;
      if (push < 0.1) continue;
      // どちらへ回すと当たっている所が体から離れるか
      const [ex2, ez2] = leafEnd(lf, ang + 0.01);
      const mx = (lf.hx + (ex2 - lf.hx) * t) - cx, mz = (lf.hz + (ez2 - lf.hz) * t) - cz;
      const dir = (mx * nx + mz * nz) * side < 0 ? 1 : -1;
      const om = Math.min(1.6, push / Math.max(0.3, len * t));
      const nxt = Math.max(-OPEN_ANG - 0.05, Math.min(OPEN_ANG + 0.05, ang + dir * om * dt));
      ds.ang[li] = ds.tgt[li] = nxt;
      ds.open = isOpen(ds);
    }
  }
}
