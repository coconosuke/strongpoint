// 泳ぐ・潜る（12-11 05:19・05:22「泳ぎと潜りも実装」「泳ぎと潜りの挙動もリアルに」「スティックの倒し加減に合わせて移動速度調整可能に」）
//  水の深さ（川床から水面まで）が胸（1.25m）より深い所では泳ぐ。体は水平（伏せの形の当たり）で、水面では顔（目）が水の上 8cm に出る。
//  しゃがむのボタンで潜る（もう一度押すと水面へ上がる）。潜っている間は見ている向き（上下も）へ進む。何も押さなければ深さはそのまま
//  （ゆっくり浮く）。速さはスティックの倒し具合（水面の平泳ぎ 1.15m/s・ダッシュでクロール 1.6m/s・潜って 1.0m/s）。
//  浅い所（深さ 1.1m より浅い）へ来ると足がついて歩く（川床へ立つ）
//  酸素（12-11 05:19）: 顔が水に入っている間に減る（じっとしていて 32 秒・速く泳ぐと 1.4 倍の速さで）。なくなると息が苦しくなって傷を受け、
//  時間が経つほど大きくなる（1 秒に 4 から、1 秒ごとに +3、25 まで）。顔が水から出ると止まる。出たあとはゆっくり戻る（はじめの 1 秒は
//  あえぎでほとんど戻らず、そこから速く。空から満タンまで 7 秒ほど）。表示はせず、視界の効果（game.js）だけ
import { pushOut, STEP } from './world.js';
import { heightAt } from '../war/world.js';
import { hurt, pvpDamage, killActor } from './combat.js';
import { vehPush } from '../war/vehicles.js';

export const SWIM = {
  enter: 1.25, leave: 1.1, eye: 0.08, eyeProne: 0.373,
  vSurf: 1.15, vSprint: 1.6, vUnder: 1.0, vUp: 1.0, vDown: 0.9, drift: 0.02,
  o2Sec: 20, o2Fast: 1.4, dps0: 4, dpsUp: 3, dpsMax: 25, gasp: 1.0, rec: 7,
};
const _po = [0, 0, 0], _vq = [0, 0, 0];

// 水の深さ（川床から水面）と水面。水がなければ null
export function waterHere(w, x, z) {
  const wl = w.waterAt ? w.waterAt(x, z) : null;
  if (wl == null) return null;
  return { wl, bed: heightAt(w, x, z), d: wl - heightAt(w, x, z) };
}
// 倒れた人の顔が浸かる深さ（move.js の溺れの判定と同じ）。第4段階のつなぎ: これより浅い所から深い所へは、引きずり込めず（drag.js）、自分で這っても
//  入れない（move.js）。水ぎわで止まる。もう深い所にいる人が岸へ向かうのは止めない。第6段階で、水の中のダウンの仕組みに置き換える
export const DOWN_DEEP = 0.25;
export function downIntoWater(w, x0, z0, y0, x1, z1, y1) {
  if (!w.waterAt) return false;
  const w1 = w.waterAt(x1, z1); if (w1 == null || w1 - y1 <= DOWN_DEEP) return false;
  const w0 = w.waterAt(x0, z0); return w0 == null || w0 - y0 <= DOWN_DEEP;
}
// 目が水の下か（a.y は体の基準。泳いでいる間は伏せの形なので目は a.y + 0.373）
export function eyeUnder(a) { return !!a.swim && a.y + SWIM.eyeProne < a.swimWl - 0.02; }

// 泳ぎに入るか・出るか（move.js から毎こま）。true: 泳いでいる（このこまの動きは stepSwim）
export function swimCheck(S, w, a) {
  if (!S.war || a.veh || a.dead) { if (a.swim) leaveSwim(a); return false; }
  const W = waterHere(w, a.x, a.z);
  if (!W) { if (a.swim) leaveSwim(a); return false; }
  if (a.swim) { if (W.d < SWIM.leave && a.y <= W.bed + 0.35) { leaveSwim(a); a.y = W.bed; return false; } return true; }
  // 入る: 深さが胸を越え、足が川床の近く（跳び込み・落ちてきた時も）
  if (W.d > SWIM.enter && a.y < W.wl - 0.3) { a.swim = 1; a.swimWl = W.wl; a.dive = false; a.vy = Math.min(0, a.vy || 0); a.air = false; a.jumped = false; return true; }
  return false;
}
function leaveSwim(a) { a.swim = 0; a.dive = false; a.gp = 0; }

// 泳ぐ（move.js の歩きの代わり）。inp: mx/mz（スティック）・stance（しゃがむで潜る）・sprint・yaw/pitch
export function stepSwim(S, w, a, inp, dt, ev) {
  const W = waterHere(w, a.x, a.z) || { wl: a.swimWl, bed: a.y - 2, d: 3 };
  a.swimWl = W.wl;
  // 姿勢: 体は水平（伏せの当たり）。しゃがむ・伏せるのボタンで潜る／立つで水面へ
  a.st = Math.min(2, a.st + dt * 3); a.stance = 2;
  // ボットは潜らない（しゃがむ・伏せるの入力は物陰のためのもの。水の中では水面を泳ぐ）
  const wantDive = (inp.stance | 0) >= 1 && !(a.ai && !a.ai.dive);
  if (wantDive !== a.dive) { a.dive = wantDive; if (ev && !S.predict) ev.push({ e: 'swim', id: a.id, k: wantDive ? 'dive' : 'up', x: a.x, y: W.wl, z: a.z }); }
  a.sprint = false; a.lean = 0;
  // スティック（倒し具合がそのまま速さ）
  let mx = inp.mx || 0, mz = inp.mz || 0, mag = Math.hypot(mx, mz); if (mag > 1) { mx /= mag; mz /= mag; mag = 1; }
  const under = a.y + SWIM.eyeProne < W.wl - 0.02;
  const fast = !!inp.sprint && mz > 0.55 && !under;
  const vmax = under ? SWIM.vUnder : fast ? SWIM.vSprint : SWIM.vSurf;
  const back = mz < 0 ? 0.6 : 1;
  const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
  let tvx = 0, tvz = 0, tvy;
  const sp = vmax * mag * back;
  if (mag > 0.01) { const ux = (sy * mz - cy * mx) / mag, uz = (cy * mz + sy * mx) / mag; tvx = ux * sp; tvz = uz * sp; }
  if (a.dive) {
    // 潜っている: 前へ進む分は見ている上下の向きへ（下を見て進めば深く）。止まっていればゆっくり浮く
    const p = a.pitch || 0, fwd = mz > 0 ? mz * sp / Math.max(mag, 1e-3) : 0;
    const hk = Math.cos(p);
    if (mag > 0.01) { tvx *= mz > 0 ? 0.35 + 0.65 * hk : 1; tvz *= mz > 0 ? 0.35 + 0.65 * hk : 1; }
    tvy = fwd * Math.sin(p) + SWIM.drift * (1 - mag);
    tvy = Math.max(-SWIM.vDown, Math.min(SWIM.vUp, tvy));
  } else {
    // 水面へ: 上がる（水面では目が水の上 8cm で浮く）
    const yS = W.wl - SWIM.eyeProne + SWIM.eye;
    tvy = Math.max(-SWIM.vDown, Math.min(SWIM.vUp * 1.2, (yS - a.y) * 3));
  }
  // 水の抵抗: 0.45 秒ほどで目当ての速さへ（止まる時も同じ）
  const k = 1 - Math.exp(-dt / 0.45), kv = 1 - Math.exp(-dt / 0.35);
  a.vx += (tvx - a.vx) * k; a.vz += (tvz - a.vz) * k; a.vy = (a.vy || 0) + (tvy - (a.vy || 0)) * kv;
  // 動かす（岸・橋脚・岩・車に当たる）
  const ox = a.x, oz = a.z;
  a.x += a.vx * dt; a.z += a.vz * dt;
  for (let it = 0; it < 2; it++) { pushOut(w, a.x, a.z, a.y + 0.05, a.y + 0.5, 0.3, S.doors, -1, _po); if (!_po[2]) break; a.x += _po[0]; a.z += _po[1]; }
  if (S.veh && S.veh.length && vehPush(S, a.x, a.z, a.y, a.y + 0.5, 0.3, _vq)) { a.x += _vq[0]; a.z += _vq[1]; }
  // 上下: 川床より上・水面より上へは出ない（水面で頭が出る高さまで）
  a.y += a.vy * dt;
  const bed = heightAt(w, a.x, a.z), top = W.wl - SWIM.eyeProne + SWIM.eye;
  if (a.y < bed + 0.05) { a.y = bed + 0.05; if (a.vy < 0) a.vy = 0; }
  if (a.y > top) { a.y = top; if (a.vy > 0) a.vy = 0; }
  // 体の傾き（潜る・上がる向き。pose.js が体を回す）
  //  水面の平泳ぎは頭が高い（0.22 rad）
  const tilt = a.dive && Math.hypot(a.vx, a.vz) > 0.2 ? Math.max(-0.7, Math.min(0.7, Math.atan2(a.vy, Math.hypot(a.vx, a.vz)))) : under ? 0 : 0.22;
  a.gp = (a.gp || 0) + (tilt - (a.gp || 0)) * Math.min(1, dt * 4); a.gr = 0;
  // 動き（アニメと音）
  const dist = Math.hypot(a.x - ox, a.z - oz), spd = dist / Math.max(dt, 1e-4);
  a.spd = spd; a.mvx = -(a.vx * cy - a.vz * sy); a.mvz = a.vx * sy + a.vz * cy;
  a.ground = false; a.airT = 0; a.air = false;
  a.wet = W.wl - a.y; a.wetH = 2; a.wetT = S.t;
  // ひとかき（平泳ぎ 1 かき 1.5 秒・クロール 1 かき 1.0 秒。止まっていても立ち泳ぎでゆっくり）: 音・しぶき・波
  const rate = spd > 0.15 ? (fast ? 1.0 : 0.62) * Math.min(1.3, 0.5 + spd / vmax) : 0.35;
  const before = Math.floor((a.swimPh || 0) / Math.PI);
  a.swimPh = ((a.swimPh || 0) + dt * rate * Math.PI) % (Math.PI * 1000);
  if (Math.floor(a.swimPh / Math.PI) !== before && ev && !S.predict) ev.push({ e: 'swim', id: a.id, k: 'stroke', under: under ? 1 : 0, s: Math.round(spd * 100) / 100, fast: fast ? 1 : 0, x: a.x, y: W.wl, z: a.z, d: Math.round((W.wl - a.y) * 100) / 100 });
  breathe(S, w, a, dt, ev, under, spd / Math.max(0.3, vmax));
}

// 酸素（見せない）: a.o2（0〜1）・溺れている時間 a.drownT・水面へ出てからの時間 a.surfT
export function breathe(S, w, a, dt, ev, under, effort) {
  if (a.o2 == null) a.o2 = 1;
  if (under) {
    if (a.surfT == null || a.surfT > 0) { a.surfT = 0; a.underT = 0; }
    a.underT = (a.underT || 0) + dt;
    a.o2 = Math.max(0, a.o2 - dt / SWIM.o2Sec * (1 + (SWIM.o2Fast - 1) * Math.min(1, effort || 0)));
    if (a.o2 <= 0) {
      a.drownT = (a.drownT || 0) + dt;
      const dps = Math.min(SWIM.dpsMax, SWIM.dps0 + SWIM.dpsUp * a.drownT);
      a._drownAcc = (a._drownAcc || 0) + dps * dt;
      // 0.5 秒ごとにまとめて傷を受ける（苦しさの効果と音: game.js）
      if (a._drownAcc >= dps * 0.5 && a.alive) {
        const d = a._drownAcc; a._drownAcc = 0;
        if (ev && !S.predict) ev.push({ e: 'drown', id: a.id, d: Math.round(d), t: Math.round(a.drownT * 10) / 10 });
        if (S.pvp) pvpDamage(S, a, d, null, 'chest', 0, 0, ev || [], 'drown'); else hurt(S, w, a, d, 'chest', null, null, 0, 0, ev || [], 'drown');
      }
    }
  } else {
    if (a.drownT) { a.drownT = 0; a._drownAcc = 0; }
    // 顔が水から出た: 水面へ出る音としぶき（game.js）。1.5 秒より長く潜っていたら、あえぐ（息が少ないほど強く）
    if ((a.surfT ?? 1e9) === 0 && (a.underT || 0) > 0.3 && ev && !S.predict) ev.push({ e: 'swim', id: a.id, k: 'surf', gasp: a.underT > 1.5 ? 1 : 0, o2: Math.round(a.o2 * 100) / 100, x: a.x, y: w.waterAt ? (w.waterAt(a.x, a.z) ?? a.y) : a.y, z: a.z });
    a.surfT = (a.surfT ?? 1e9) + dt;
    // あえぎ（はじめの 1 秒はほとんど戻らない）→ 7 秒ほどで満タン
    if (a.o2 < 1) { const ramp = Math.min(1, Math.max(0.08, (a.surfT - SWIM.gasp * 0.4) / SWIM.gasp)); a.o2 = Math.min(1, a.o2 + dt / (SWIM.rec - SWIM.gasp) * ramp); }
  }
  // 倒れたまま水の下（深い所）: 4 秒で溺れる
  if (a.down && a.alive && (under || a.swim)) { a._downUnder = (a._downUnder || 0) + dt; if (a._downUnder > 4) killActor(S, a, null, ev || [], 'drown', 'chest'); }
  else a._downUnder = 0;
}
