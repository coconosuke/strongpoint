// 投げ物と爆発: 閃光・スティンガー・CSガス・罠（破片）・C2・壁用の爆破薬。ガスの雲。
import { raycast, los, CS, LH, levelOfY, NB } from './world.js';
import { hrand } from './rng.js';
import { eyeOf, hurt, killActor, pvpDamage, damageBlock, breakGlass, downActor, breakCamAt, capsOf } from './combat.js';
import { rayCapsule } from './pose.js';
import { M, MATS } from './data/materials.js';
import { blastBars } from './barricade.js';
import { blastDeps } from './deploy.js';
import { blastRallies } from './rally.js';
import { blastAmmo } from './ammobox.js';
// 壁に穴を開ける爆発: [穴の大きさ m, 建物の構造の傷み]
const CARVE = { atmine: [1.0, 0.6], rpg: [1.3, 0.7], c4: [1.0, 1], he105: [1.6, 1], he125: [1.7, 1], apimp: [0.8, 0.4], bomb: [3.2, 3], crash: [2.6, 2] };
import { GEAR } from './data/equipment.js';
import { carve, shatterNear, structHit, collapseBld, bldTop, blastCyls, blastCars } from '../war/destruct.js';
import { blastBuilt } from '../war/callin.js';
import { heightAt as warH } from '../war/world.js';
import { rayAir, rayDrops, damageAir, damageDrop, blastAir, AIR_ROCKET, BOMB } from '../war/air.js';
import { blastMines, MINE, TRIG } from './mines.js';
import { rayVeh, vehFrom, clearTo, blastVeh, covered, vehById, toLocal, dirToLocal, vehToWorld, vehRot } from '../war/vehicles.js';
import { guarded, blockedHit, keepOut, passThru } from '../war/base.js';
import { suppBlast } from '../war/suppress.js';

const _rc = { out: [], seenProp: new Set(), seenDoor: new Set() };

// 投げ物の信管（秒）。
export function fuseOf(S, type) {
  const G = GEAR[type] || {};
  return (S && S.war && G.warFuse) || (G.fuse ?? (type === 'cs' ? 1.6 : 1.5));
}
// o.under: 下投げ（腰の高さから、低く短く放る）。o.cook: 握っていた秒（信管の残りから引く）。o.drop: 手の中で爆発（その場に落とす）
// 投げ物の出る所と、始めの速さ。投げる時（throwNade）・投げる前に落ちる所を見る時（nadeLand）・投げる角度を決める時（nadePitch）で、同じ物を使う
//  上投げ: 大規模戦は遠くまで投げる
//  下投げ: 腰の高さから 8m/s（狙った向きより 0.2 上へ）。足もとの近く（平らな所で 5〜8m）へ軽く放る
function nadeStart(S, a, yaw, pitch, power, under) {
  const eye = eyeOf(S, a), pw = Math.max(0.15, Math.min(1, power)), up = under ? 0.2 : 0.12, cp = Math.cos(pitch + up), v = under ? (S.war ? 8 : 6) : S.war ? 6 + 12 * pw : 4 + 9 * pw;
  const dx = Math.sin(yaw) * cp, dy = Math.sin(pitch + up), dz = Math.cos(yaw) * cp;
  return { x: eye[0] + dx * 0.3, y: under ? Math.max(a.y + 0.3, eye[1] - 0.75) : eye[1] - 0.1, z: eye[2] + dz * 0.3, vx: dx * v + a.vx * 0.5, vy: dy * v + (under ? 0.6 : 1.2), vz: dz * v + a.vz * 0.5 };
}
// 跳ね返り: 当たった面（nx, ny, nz）で向きと速さを変える。平らな所でゆっくりになったら止まる
function rebound(n, nx, ny, nz) {
  const vd = n.vx * nx + n.vy * ny + n.vz * nz;
  n.vx -= 1.6 * vd * nx; n.vy -= 1.6 * vd * ny; n.vz -= 1.6 * vd * nz;
  n.vx *= 0.45; n.vy *= 0.45; n.vz *= 0.45;
  if (ny > 0.6 && Math.abs(n.vy) < 1.2) { n.vy = 0; n.vx *= 0.6; n.vz *= 0.6; if (Math.hypot(n.vx, n.vz) < 0.3) n.rest = true; }
}
// 投げたら、どこで爆発するか（ボットが投げる前に見る。世界は変えない）。stepNades と同じ飛び方・跳ね方で、信管の時間か、止まるまで飛ばす。
//  窓は割って通る物として、数えない。車は、今の場所に止まっている物として見る。返す物: 爆発する所 { x, y, z }
const _nl = { out: [], seenProp: new Set(), seenDoor: new Set() }, NL_DT = 1 / 60;
export function nadeLand(S, w, a, type, yaw, pitch, power) {
  const n = nadeStart(S, a, yaw, pitch, power, false), fuse = fuseOf(S, type), own = a.veh ? a.veh.id : -1; n.rest = false;
  for (let i = 0; i * NL_DT < fuse && !n.rest; i++) {
    n.vy -= 9.81 * NL_DT; const sp = Math.hypot(n.vx, n.vy, n.vz); if (sp <= 0.05) break;
    const L = sp * NL_DT, dx = n.vx / sp, dy = n.vy / sp, dz = n.vz / sp; let h = null;
    for (const x of raycast(w, n.x, n.y, n.z, dx, dy, dz, L + 0.06, S.doors, _nl)) { if (x.mat === M.GLASSBROKEN || x.mat === M.GLASS) continue; h = x; break; }
    if (S.veh && S.veh.length) { const iv = i === 0 ? vehFrom(S, n.x, n.y, n.z, dx, dy, dz, own) : null, q = iv ? { t: 0, nx: -dx, ny: -dy, nz: -dz } : rayVeh(S, n.x, n.y, n.z, dx, dy, dz, L + 0.06, own); if (q && (!h || q.t < h.t0)) h = { t0: q.t, nx: q.nx, ny: q.ny, nz: q.nz }; }
    if (!h) { n.x += n.vx * NL_DT; n.y += n.vy * NL_DT; n.z += n.vz * NL_DT; continue; }
    const k = Math.max(0, h.t0 - 0.06); n.x += dx * k; n.y += dy * k; n.z += dz * k; rebound(n, h.nx || 0, h.ny || 0, h.nz || 0);
  }
  return n;
}
// 上投げの強さ。人もボットも同じ（12-26 14:57）。届く所は、投げる角度だけで変える
export const THROW_PW = 0.75;
// 平らな所（高さ y の地面が続く所）で、(yaw, pitch) の向きに投げた時に、投げた人の足もとから何 m 先で、地面から何 m の高さで爆発するか。nadeLand と同じ飛び方・跳ね方（世界は見ない）
const _nf = { r: 0, h: 0 };
function nadeFlat(S, a, type, yaw, pitch, y) {
  const n = nadeStart(S, a, yaw, pitch, THROW_PW, false), fuse = fuseOf(S, type), sx = Math.sin(yaw), sz = Math.cos(yaw);
  let v = n.vx * sx + n.vz * sz, vy = n.vy, r = (n.x - a.x) * sx + (n.z - a.z) * sz, h = n.y - y;
  for (let i = 0; i * NL_DT < fuse; i++) {
    vy -= 9.81 * NL_DT; const sp = Math.hypot(v, vy); if (sp <= 0.05) break;
    const dy = vy / sp, t = dy < 0 && h >= 0 ? h / -dy : 1e9;
    if (t > sp * NL_DT + 0.06) { r += v * NL_DT; h += vy * NL_DT; continue; }
    const k = Math.max(0, t - 0.06); r += v / sp * k; h += dy * k; v *= 0.45; vy *= -0.27; // rebound を、真上を向いた面だけにした物（0.27 = 0.6 × 0.45）
    if (Math.abs(vy) < 1.2) { vy = 0; v *= 0.6; if (Math.abs(v) < 0.3) break; }
  }
  _nf.r = r; _nf.h = h; return _nf;
}
// d m 先・高さ y の所に落ちる、投げる角度の答え: [低い山, 高い山]（平らな所の計算）。届かない所なら空。4m 手前までしか届かなければ、いちばん遠くへ飛ぶ角度。
//  発煙弾は空中で煙が出ると役に立たないので、地面に着く角度だけ
export function nadePitch(S, a, type, yaw, d, y) {
  const f = (p) => { const q = nadeFlat(S, a, type, yaw, p, y); return q.h > 1 || q.h < -0.3 ? -1 : q.r; }; // -1: まだ空中・y の高さまで上がらない
  let top = 0, far = -1; for (let p = 0.1; p < 1; p += 0.1) { const r = f(p); if (r > far) { far = r; top = p; } }
  if (far < d - 4) return [];
  if (far < d) return [top];
  let lo = -1.1, hi = top; for (let i = 0; i < 11; i++) { const m = (lo + hi) / 2; if (f(m) < d) lo = m; else hi = m; }
  const L = [(lo + hi) / 2]; lo = top; hi = 1.4;
  for (let i = 0; i < 11; i++) { const m = (lo + hi) / 2; if (f(m) > d) lo = m; else hi = m; }
  L.push((lo + hi) / 2); return L;
}
export function throwNade(S, a, type, power, ev, o = {}) {
  const eye = eyeOf(S, a);
  const G = GEAR[type] || {};
  const fuse = Math.max(0, fuseOf(S, type) - (o.cook || 0));
  if (o.drop) {
    // 手の中: 胸の前に置き、すぐ爆発
    const n = { id: S.nextItem++, type, x: eye[0] + Math.sin(a.yaw) * 0.25, y: eye[1] - 0.45, z: eye[2] + Math.cos(a.yaw) * 0.25, vx: 0, vy: 0, vz: 0, t: 0, fuse: 0, impact: false, by: a.id, team: a.team, rest: false, hand: true };
    S.nades.push(n);
    ev.push({ e: 'throw', id: a.id, type, n: n.id, hand: true });
    return n;
  }
  const n = { id: S.nextItem++, type, ...nadeStart(S, a, a.yaw, a.pitch, power, o.under), t: 0, fuse, impact: !!G.impact, by: a.id, team: a.team, rest: false };
  S.nades.push(n);
  a.throwT = 1;
  ev.push({ e: 'throw', id: a.id, type, n: n.id, under: !!o.under });
  return n;
}
// M320 の弾: まっすぐ速く飛び、当たったら作動
export function launchNade(S, a, type, ev) {
  const eye = eyeOf(S, a);
  const cp = Math.cos(a.pitch), v = 55;
  const dx = Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = Math.cos(a.yaw) * cp;
  S.nades.push({ id: S.nextItem++, type, x: eye[0] + dx * 0.5, y: eye[1] - 0.05, z: eye[2] + dz * 0.5, vx: dx * v, vy: dy * v + 1.5, vz: dz * v, t: 0, fuse: 9, impact: true, by: a.id, team: a.team });
  ev.push({ e: 'launch', id: a.id, type });
}

// RPG-7 のロケット: 出てすぐ 120m/s、0.4 秒で 190m/s まで加速。重力は 0.45 倍（遠いほど落ちる。
//  200m で約 2.5m 下がる）。腰だめは 1.2°・構えると 0.3° ばらつく。人か物に当たると爆発（HEAT: 半径 7m、近いほど強い。3m までは倒れる）。
//  撃った人には 0.3 秒は当たらない。5 秒（約 900m）で自爆。数値は推測（資料は「HEAT は人も建物も倒す」「200m より遠いと当てにくい」）
export const ROCKET = { v0: 120, v1: 190, acc: 0.4, g: 0.45, hip: 1.2, ads: 0.3, life: 5, r: 7, dmg: 420, fall: 1.8, arm: 0.3 };
export function launchRocket(S, a, ev, w = null) {
  const eye = eyeOf(S, a);
  const sp = (a.ads > 0.8 ? ROCKET.ads : ROCKET.hip) * Math.PI / 180, k = (S.rocketN = (S.rocketN || 0) + 1);
  const yaw = a.yaw + (hrand(a.id, k, 1) - 0.5) * 2 * sp, pitch = a.pitch + (hrand(a.id, k, 2) - 0.5) * 2 * sp;
  const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
  // 照準の線の上から出る（筒は目の右下にあるが、狙った所へまっすぐ行くように）。目の 0.9m 先から。その間に車や壁があれば、その手前から
  //  （前は、体を付けて撃つと、車と、0.6m までの壁を抜けた。撃つ側だけが守られる形。12-25）
  const t0 = clearTo(S, w, eye[0], eye[1], eye[2], dx, dy, dz, 0.9, a.veh ? a.veh.id : -1);
  const n = { id: S.nextItem++, type: 'rpg', rocket: true, x: eye[0] + dx * t0, y: eye[1] + dy * t0 - 0.02, z: eye[2] + dz * t0, vx: dx * ROCKET.v0, vy: dy * ROCKET.v0, vz: dz * ROCKET.v0, t: 0, fuse: ROCKET.life, impact: true, by: a.id, team: a.team };
  S.nades.push(n);
  ev.push({ e: 'launch', id: a.id, type: 'rpg', n: n.id });
  return n;
}
// ロケットの線分が人に当たるか（体の形の筒）。当たった距離（なければ -1）。守られている敵の体は抜ける（thru に [距離, 人] を足す。war/base.js）
function rocketHitsActor(S, n, dx, dy, dz, L, thru) {
  let best = -1;
  for (const a of S.actors) {
    if (!a.alive || a.isDrone) continue;
    if (a.id === n.by && n.t < ROCKET.arm) continue;
    const ox = a.x - n.x, oy = a.y + 0.9 - n.y, oz = a.z - n.z, tc = ox * dx + oy * dy + oz * dz;
    if (tc < -1.5 || tc > L + 1.5 || ox * ox + oy * oy + oz * oz - tc * tc > 2.6) continue;
    // 弾頭の太さ（半径 4cm）と、かすっても信管が働く分を足す
    let ta = -1;
    for (const c of capsOf(S, a)) { const t = rayCapsule(n.x, n.y, n.z, dx, dy, dz, L, c.a, c.b, c.r + 0.07); if (t >= 0 && (ta < 0 || t < ta)) ta = t; }
    if (ta < 0) continue;
    if (passThru(S, a, n.team)) thru.push([ta, a]); else if (best < 0 || ta < best) best = ta;
  }
  return best;
}

const _vw = [0, 0, 0];
export function stepNades(S, w, dt, ev) {
  for (let i = S.nades.length - 1; i >= 0; i--) {
    const n = S.nades[i];
    n.t += dt;
    if (n.rocket) {
      // 加速（向きはそのまま）
      const s0 = Math.hypot(n.vx, n.vy, n.vz), want = n.t < ROCKET.acc ? ROCKET.v0 + (ROCKET.v1 - ROCKET.v0) * n.t / ROCKET.acc : ROCKET.v1;
      if (s0 > 1 && want > s0) { const f = want / s0; n.vx *= f; n.vy *= f; n.vz *= f; }
      n.vy -= 9.81 * ROCKET.g * dt;
      const sp = Math.hypot(n.vx, n.vy, n.vz), L = sp * dt, dx = n.vx / sp, dy = n.vy / sp, dz = n.vz / sp;
      let tHit = -1;
      for (const x of raycast(w, n.x, n.y, n.z, dx, dy, dz, L + 0.06, S.doors, _rc)) { if (x.mat === M.GLASSBROKEN) continue; if (x.mat === M.GLASS) { breakGlass(S, w, x, ev); continue; } tHit = x.t0; break; }
      const thru = [], tA = rocketHitsActor(S, n, dx, dy, dz, L, thru);
      if (tA >= 0 && (tHit < 0 || tA < tHit)) tHit = tA;
      // 乗り物の車体（撃った人の乗っている車は 0.3 秒まで素通り）
      if (S.veh && S.veh.length) { const sh = S.byId[n.by], hv = rayVeh(S, n.x, n.y, n.z, dx, dy, dz, L + 0.06, sh && sh.veh && n.t < ROCKET.arm ? sh.veh.id : -1); if (hv && (tHit < 0 || hv.t < tHit)) tHit = hv.t; if (n.t < dt * 1.5 && vehFrom(S, n.x, n.y, n.z, dx, dy, dz, sh && sh.veh ? sh.veh.id : -1)) tHit = 0; }
      // 航空機・降りてくる物資の箱（war/air.js）: 当たればそこで爆発（機体には弾頭の傷を直接）
      if (S.air && S.air.length) { const ha = rayAir(S, n.x, n.y, n.z, dx, dy, dz, L + 0.06); if (ha && (tHit < 0 || ha.t < tHit)) { tHit = ha.t; n._air = ha; } else n._air = null; }
      if (S.drops && S.drops.length) { const hd = rayDrops(S, n.x, n.y, n.z, dx, dy, dz, L + 0.06); if (hd && (tHit < 0 || hd.t < tHit)) { tHit = hd.t; n._air = null; n._drop = hd.q; } }
      if (n._air && tHit >= 0 && tHit <= L + 0.06 && n._air.t === tHit) damageAir(S, n._air.p, AIR_ROCKET, n._air.part, n.by, ev, n.x + dx * tHit, n.y + dy * tHit, n.z + dz * tHit);
      if (n._drop && tHit >= 0 && tHit <= L + 0.06) { damageDrop(S, w, n._drop, 650, n.by, ev); n._drop = null; }
      for (const [t, a] of thru) if (tHit < 0 || t < tHit) blockedHit(S, a, S.byId[n.by], ev);
      if (tHit >= 0 && tHit <= L + 0.06) { const t = Math.max(0, tHit - 0.05); n.x += dx * t; n.y += dy * t; n.z += dz * t; n.t = n.fuse; }
      else { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; }
      if (n.t >= n.fuse) { detonate(S, w, n, ev); S.nades.splice(i, 1); }
      continue;
    }
    // 乗り物に貼りついた C4（12-04 03:40「乗り物に c4 等設置できるように」）: 車といっしょに動く。車が消えたら落ちる
    if (n.onVeh != null) {
      const v = vehById(S, n.onVeh);
      if (v) { vehToWorld(v, n.lp[0], n.lp[1], n.lp[2], _vw); n.x = _vw[0]; n.y = _vw[1]; n.z = _vw[2]; vehRot(v, n.ln[0], n.ln[1], n.ln[2], _vw); n.nx = _vw[0]; n.ny = _vw[1]; n.nz = _vw[2]; }
      else { n.onVeh = null; n.rest = false; n.stuck = false; n.vx = n.vz = 0; n.vy = 0; }
    }
    // C4: 敵の本陣のまわり（war/base.js）では残らない。投げ込んだ物も、貼られたまま自分の本陣へ戻った車の物も消える
    if (n.type === 'c4' && S.war && (n.rest || n.onVeh != null) && keepOut(S, n.team, n.x, n.z)) { S.nades.splice(i, 1); ev.push({ e: 'c4', id: n.by, k: 'gone', why: 'base' }); continue; }
    if (!n.rest) {
      n.vy -= 9.81 * dt;
      // 爆弾: 空気で少しだけ遅れる
      if (n.drag) { const k = Math.exp(-n.drag * dt); n.vx *= k; n.vz *= k; }
      const sp = Math.hypot(n.vx, n.vy, n.vz);
      // 爆弾: 地図の外・高い所では何にも当たらない（落とすのは目標の 900m ほど手前で、地図の外のことが多い）
      if (n.type === 'bomb' && (n.x < 0 || n.z < 0 || n.x > w.sx || n.z > w.sz || n.y - warH(w, n.x, n.z) > 40)) { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; if (n.y < -200) n.t = n.fuse + 1e9; }
      else if (sp > 0.05) {
        const L = sp * dt, dx = n.vx / sp, dy = n.vy / sp, dz = n.vz / sp;
        const hits = raycast(w, n.x, n.y, n.z, dx, dy, dz, L + 0.06, S.doors, _rc);
        let h = null;
        for (const x of hits) { const m = MATS[x.mat]; if (x.mat === M.GLASSBROKEN) continue; if (x.mat === M.GLASS) { breakGlass(S, w, x, ev); continue; } h = x; break; }
        // 乗り物の車体にも当たる（前は投げ物が車をすり抜けていた）。投げた人の乗っている車は素通り。車に体を付けて投げると、出る所が車体の中なので、そこで跳ね返る
        let hv = null;
        if (S.veh && S.veh.length) { const th = S.byId[n.by], own = th && th.veh ? th.veh.id : -1, iv = n.t < dt * 1.5 ? vehFrom(S, n.x, n.y, n.z, dx, dy, dz, own) : null, q = iv ? { t: 0, v: iv, nx: -dx, ny: -dy, nz: -dz } : rayVeh(S, n.x, n.y, n.z, dx, dy, dz, L + 0.06, own); if (q && (!h || q.t < h.t0)) { hv = q; h = { t0: q.t, nx: q.nx, ny: q.ny, nz: q.nz, veh: q.v }; } }
        if (h) {
          const t = Math.max(0, h.t0 - 0.06);
          n.x += dx * t; n.y += dy * t; n.z += dz * t;
          if (n.impact) { n.t = n.fuse; }
          // C4: 当たった面に貼りつく（面の向きを覚える。描く時に向きをそろえる）。車なら車の上の場所を覚えて、いっしょに動く
          else if (n.sticky && hv && hv.v.prot && hv.v.team !== n.team) { n.vx = n.vz = 0; n.vy = Math.min(0, n.vy); n.x -= dx * 0.1; n.z -= dz * 0.1; } // 守られている敵の車（war/base.js）には貼り付かず、下へ落ちる
          else if (n.sticky) {
            n.x -= dx * 0.02; n.y -= dy * 0.02; n.z -= dz * 0.02; n.vx = n.vy = n.vz = 0; n.rest = true; n.stuck = true; n.nx = h.nx || 0; n.ny = h.ny ?? 1; n.nz = h.nz || 0;
            if (hv) { n.onVeh = hv.v.id; n.lp = toLocal(hv.v, n.x, n.y, n.z, [0, 0, 0]); n.ln = dirToLocal(hv.v, n.nx, n.ny, n.nz, [0, 0, 0]); }
            ev.push({ e: 'stick', n: n.id, x: n.x, y: n.y, z: n.z, v: hv ? hv.v.id : -1 });
          }
          else {
            rebound(n, h.nx || 0, h.ny || 0, h.nz || 0);
            ev.push({ e: 'bounce', n: n.id, x: n.x, y: n.y, z: n.z, v: sp });
          }
        } else { n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt; }
      }
    }
    if (n.t >= n.fuse) { if (!(n.type === 'bomb' && n.t > 1e8)) detonate(S, w, n, ev); S.nades.splice(i, 1); }
  }
}

function detonate(S, w, n, ev) {
  const by = S.byId[n.by];
  ev.push({ e: 'nade', type: n.type, x: n.x, y: n.y, z: n.z, by: n.by });
  if (n.type === 'flash') {
    for (const a of S.actors) {
      if (!a.alive || a.isDrone) continue;
      const eye = eyeOf(S, a);
      const dx = n.x - eye[0], dy = n.y - eye[1], dz = n.z - eye[2], d = Math.hypot(dx, dy, dz);
      if (d > 12) continue;
      const see = los(w, eye[0], eye[1], eye[2], n.x, n.y + 0.05, n.z, S.doors);
      // 見ている向き
      const cp = Math.cos(a.pitch), fx = Math.sin(a.yaw) * cp, fy = Math.sin(a.pitch), fz = Math.cos(a.yaw) * cp;
      const facing = (dx * fx + dy * fy + dz * fz) / Math.max(0.01, d);
      let k = (1 - d / 12) * (see ? (facing > 0.3 ? 1 : facing > -0.3 ? 0.65 : 0.35) : (d < 3 ? 0.25 : 0));
      if (a.armor && a.armor.head === 'goggles') k *= 0.4;
      if (k <= 0.02) { if (d < 8) a.deaf = Math.max(a.deaf, 1.5); continue; }
      a.flash = Math.max(a.flash, 0.8 + 4.5 * k);
      a.deaf = Math.max(a.deaf, 2 + 4 * k);
      if (a.ai) { a.stun = Math.max(a.stun, 1.5 + 4 * k); if (a.ai.morale != null) a.ai.morale -= 0.4 * k + 0.1; }
      ev.push({ e: 'flashed', id: a.id, k });
    }
  } else if (n.type === 'stinger') {
    for (const a of S.actors) {
      if (!a.alive || a.isDrone) continue;
      const d = Math.hypot(a.x - n.x, a.y + 1 - n.y, a.z - n.z);
      if (d > 5.5) continue;
      if (!los(w, n.x, n.y + 0.1, n.z, a.x, a.y + 1.0, a.z, S.doors)) continue;
      const k = 1 - d / 5.5;
      a.stun = Math.max(a.stun, (a.ai ? 1.5 : 0.6) + 2.5 * k);
      a.deaf = Math.max(a.deaf, 1.5);
      if (a.ai && a.ai.morale != null) a.ai.morale -= 0.25 + 0.25 * k;
      const dmg = 3 + 7 * k;
      if (S.pvp) pvpDamage(S, a, dmg, by, 'chest', a.x - n.x, a.z - n.z, ev, 'stinger');
      else hurt(S, w, a, dmg, 'chest', by, null, a.x - n.x, a.z - n.z, ev, 'less');
      ev.push({ e: 'stung', id: a.id, k });
      if (by && !S.pvp) S.harms.push({ t: S.t, by: by.id, tgt: a.id, how: 'less', d: dmg, part: 'chest', kind: a.kind, threat: a.ai ? (S.t - (a.ai.threatT ?? -1e9)) * S.dt < 2 : false, warned: a.ai ? a.ai.warned || 0 : 0, armed: !!(a.inv.w[0] || a.inv.w[1]), comply: a.comply, cuffed: a.cuffed, down: a.down });
    }
  } else if (n.type === 'cs') {
    S.clouds.push({ x: n.x, y: n.y, z: n.z, r: 0.5, max: 4.6, t: 20, type: 'cs', L: levelOfY(n.y) });
  } else if (n.type === 'smoke') {
    // 煙: 床から立ちのぼって半径 3.2m の玉になる（目の高さを覆うよう、中心は床から 1.1m）
    // 大規模戦（屋外）: 半径 6.5m・30 秒
    if (S.war) S.clouds.push({ x: n.x, y: n.y + 1.6, z: n.z, r: 0.6, max: 6.5, t: 30, type: 'smoke', L: levelOfY(n.y) });
    else S.clouds.push({ x: n.x, y: n.y + 1.1, z: n.z, r: 0.4, max: 3.2, t: 16, type: 'smoke', L: levelOfY(n.y) });
  } else if (n.type === 'frag') {
    // 大規模戦の M67: 5m でほぼ致命、15m まで。今までのモードの罠は 5m
    // 弱まり方は wiki にないので推測（致命は約 3.5m まで）
    if (S.war) S.blasts.push({ x: n.x, y: n.y + 0.2, z: n.z, r: 8, dmg: 150, fall: 0.7, kind: 'frag', src: 'frag', by: n.by, t: 0 });
    else S.blasts.push({ x: n.x, y: n.y + 0.2, z: n.z, r: 5, dmg: 150, kind: 'frag', by: n.by, t: 0 });
  } else if (n.type === 'impact') {
    // 大規模戦: wiki の値（人へ 120・半径 6m）。弱まり方は破片手榴弾と同じ（推測。致命は約 1.4m まで）
    if (S.war) S.blasts.push({ x: n.x, y: n.y + 0.2, z: n.z, r: 6, dmg: 120, fall: 0.7, kind: 'frag', src: 'impact', by: n.by, t: 0 });
    else S.blasts.push({ x: n.x, y: n.y + 0.2, z: n.z, r: 8, dmg: 170, fall: 1.9, kind: 'frag', by: n.by, t: 0 });
  } else if (n.type === 'bomb') {
    // 250kg 爆弾（攻撃機の爆撃）: 人へ 330・半径 17m（近いほど強い）。爆風は 48m まで押さえつける。地面と建物に大きな穴
    S.blasts.push({ x: n.x, y: n.y + 0.3, z: n.z, r: BOMB.r, dmg: BOMB.dmg, fall: BOMB.fall, kind: 'bomb', by: n.by, t: 0, vr: BOMB.vr, shock: BOMB.shock });
  } else if (n.type === 'rpg') {
    S.blasts.push({ x: n.x, y: n.y + 0.1, z: n.z, r: ROCKET.r, dmg: ROCKET.dmg, fall: ROCKET.fall, kind: 'rpg', by: n.by, t: 0 });
  } else if (n.type === 'c4') {
    const C = GEAR.c4;
    S.blasts.push({ x: n.x, y: n.y + 0.05, z: n.z, r: C.r, dmg: C.dmg, fall: C.fall, kind: 'c4', by: n.by, t: 0 });
  }
}

// 煙がさえぎる度合い（0..1）: 2点の間の線が煙の玉の中を通るか（中心に近いほど濃い）
export function smokeBetween(S, ax, ay, az, bx, by, bz) {
  const cl = S.clouds; if (!cl || !cl.length) return 0;
  let best = 0;
  const dx = bx - ax, dy = by - ay, dz = bz - az, L2 = dx * dx + dy * dy + dz * dz;
  for (const c of cl) {
    if (c.type !== 'smoke' || c.r < 0.8) continue;
    let t = L2 > 1e-6 ? ((c.x - ax) * dx + (c.y - ay) * dy + (c.z - az) * dz) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t - c.x, py = ay + dy * t - c.y, pz = az + dz * t - c.z;
    const d = Math.hypot(px, py * 1.4, pz), R = c.r * 0.92;
    if (d >= R) continue;
    const k = Math.min(1, (R - d) / Math.max(0.3, R * 0.35));
    if (k > best) best = k;
    if (best >= 1) break;
  }
  return best;
}
// ガスの雲: 広がって薄れる。中の人（マスクなし）に効く
export function stepClouds(S, w, dt, ev) {
  for (let i = S.clouds.length - 1; i >= 0; i--) {
    const c = S.clouds[i];
    c.t -= dt;
    c.r = Math.min(c.max, c.r + dt * 1.6);
    if (c.t <= 0) { S.clouds.splice(i, 1); continue; }
    if (c.type === 'smoke') { if (c.t < 3) c.r = Math.max(0.1, c.max * c.t / 3); continue; } // 煙は害がない（終わりは薄れて縮む）
    if (S.t % 6 !== 0) continue;
    for (const a of S.actors) {
      if (!a.alive || a.isDrone) continue;
      const d = Math.hypot(a.x - c.x, (a.y + 1.4) - c.y, a.z - c.z);
      if (d > c.r) continue;
      if (a.armor && a.armor.head === 'gasmask') continue;
      // 壁の向こうには届かない
      if (!los(w, c.x, c.y + 0.2, c.z, a.x, a.y + 1.4, a.z, S.doors)) continue;
      const k = c.type === 'pepper' ? 0.6 : 1;
      a.gas = Math.max(a.gas, 4 * k);
      if (a.ai) { if (a.ai.morale != null) a.ai.morale -= 0.05 * k; a.ai.gasCough = 1; }
    }
  }
}

// 爆発（罠・C2・壁の爆破薬）: 見通しのある人にダメージ、石膏の壁を壊す
// 建物が崩れる（大規模戦・11-26）: 中の人（床から屋根まで・壁から 0.3m まで）はがれきで死ぬ。オンラインの参加側は 'collapse' の知らせで同じに崩す
function collapseWar(S, w, bd, by, ev) {
  const ks = collapseBld(w, bd); if (!ks.length) return;
  const [x0, z0, x1, z1] = bd.rect, top = bldTop(bd);
  for (const a of S.actors) {
    if (!a.alive || a.x < x0 - 0.3 || a.x > x1 + 0.3 || a.z < z0 - 0.3 || a.z > z1 + 0.3 || a.y < bd.y - 0.8 || a.y > top) continue;
    if (S.pvp) pvpDamage(S, a, 500, by, 'chest', 0, 0, ev, 'blast', 'collapse'); else hurt(S, w, a, 500, 'chest', by, null, 0, 0, ev, 'blast');
    if (a.alive && a.down) killActor(S, a, by, ev, 'blast');
  }
  ev.push({ e: 'collapse', bld: bd.id, ks, x: (x0 + x1) / 2, y: bd.y, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 });
}
export function stepBlasts(S, w, dt, ev) {
  for (let i = S.blasts.length - 1; i >= 0; i--) {
    const b = S.blasts[i];
    b.t -= dt;
    if (b.t > 0) continue;
    S.blasts.splice(i, 1);
    const by = S.byId[b.by];
    if (b.kind !== 'c2') ev.push({ e: 'boom', x: b.x, y: b.y, z: b.z, kind: b.kind, r: b.r });
    if (S.war) suppBlast(S, w, b, ev);
    // 乗り物（大規模戦）: 車体からの距離で傷む
    if (S.veh && S.veh.length) blastVeh(S, b, ev);
    for (const a of S.actors) {
      if (!a.alive) continue;
      if (b.only != null && a.id !== b.only) continue;
      // 車の中の人は車が守る（車が壊れれば中の人も助からない）
      if (a.veh && covered(S, a)) continue;
      const d = Math.hypot(a.x - b.x, a.y + 0.9 - b.y, a.z - b.z);
      // 出撃した直後で守られている人には、傷も怯みも入らない（war/base.js）
      if (guarded(S, a, by, 'blast')) { if (d < b.r) blockedHit(S, a, by, ev); continue; }
      // 爆風（大きな爆発。12-04 16:08）: 傷の届く外でも、shock までは怯んで耳が遠くなり、押さえつけられる（傷はない。見えない所は半分）
      if (d > b.r) { if (b.shock && d < b.shock && !(S.war && by && a.team === by.team && a.id !== by.id)) { const q = (1 - (d - b.r) / (b.shock - b.r)) * (los(w, b.x, b.y + 0.3, b.z, a.x, a.y + 1.4, a.z, S.doors) ? 1 : 0.5); a.stun = Math.max(a.stun, 0.6 * q); a.deaf = Math.max(a.deaf, 1 + 3 * q); if (!S.war) a.supp = Math.max(a.supp || 0, q); ev.push({ e: 'shock', id: a.id, k: q }); } continue; }
      // クレイモア: 前の扇の中だけ
      if (b.dir) { const dx = a.x - b.x, dz = a.z - b.z, l = Math.hypot(dx, dz); if (l > 0.4 && (dx * b.dir[0] + dz * b.dir[1]) / l < b.cone) continue; }
      // 見通し: 爆発の点と、その 0.3m 上（地面すれすれの爆発でも、小さな起伏で全部さえぎられないように。上が天井なら使わない）
      const up = los(w, b.x, b.y + 0.02, b.z, b.x, b.y + 0.3, b.z, S.doors), see = (yy) => los(w, b.x, b.y, b.z, a.x, yy, a.z, S.doors) || (up && los(w, b.x, b.y + 0.3, b.z, a.x, yy, a.z, S.doors));
      if (!see(a.y + 0.9) && !see(a.y + 1.6) && !(a.st > 1.5 && see(a.y + 0.3))) continue;
      const k = Math.pow(1 - d / b.r, b.fall || 1.3);
      const dmg = b.dmg * k;
      a.stun = Math.max(a.stun, 1.5 * k + 0.5); a.deaf = Math.max(a.deaf, 4);
      // 大規模戦は味方に当たらない
      if (S.war && by && a.team === by.team && a.id !== by.id) continue;
      if (S.pvp) pvpDamage(S, a, dmg, by, 'chest', a.x - b.x, a.z - b.z, ev, 'blast', b.src || b.mk || b.kind);
      else {
        let dd = dmg;
        if (a.armor && a.armor.vest !== 'none') dd *= 0.75;
        if (a.kind === 'swat' && a.pid != null && by && by.kind === 'sus') dd = Math.min(dd, 95);
        hurt(S, w, a, dd, 'chest', by, null, a.x - b.x, a.z - b.z, ev, 'blast');
        if (by) S.harms.push({ t: S.t, by: by.id, tgt: a.id, how: 'blast', d: dd, part: 'chest', kind: a.kind, threat: a.ai ? (S.t - (a.ai.threatT ?? -1e9)) * S.dt < 2 : false, warned: a.ai ? a.ai.warned || 0 : 0, armed: !!(a.inv.w[0] || a.inv.w[1]), comply: a.comply, cuffed: a.cuffed, down: a.down });
      }
      if (a.ai && a.ai.morale != null) a.ai.morale -= 0.4 * k;
    }
    // 監視カメラ: 2m 以内は壊れる
    if (S.cams && w._cams) for (let ci = 0; ci < S.cams.length; ci++) { const K = w._cams[ci]; if (K && S.cams[ci].ok && Math.hypot(K.x - b.x, K.y - b.y, K.z - b.z) < 2.0) breakCamAt(S, ci, b.by ?? -1, ev, K.x, K.y, K.z); }
    // バリケード: 爆発のまわりの板を吹き飛ばす（破片・罠 1.7m、C2 2.4m、壁の爆破薬 2.0m）
    blastBars(S, w, b.x, b.y, b.z, b.kind === 'c2' ? 2.4 : b.kind === 'frame' ? 2.0 : 1.7, ev, b.by ?? -1);
    // 置ける盾・有刺鉄線も吹き飛ぶ
    blastDeps(S, w, b.x, b.y, b.z, b.kind === 'c2' ? 2.4 : b.kind === 'frame' ? 2.0 : 1.7, ev, b.by ?? -1);
    // 集合地点（大規模戦）
    blastRallies(S, b.x, b.y, b.z, Math.min(5, (b.r || 4) * 0.6), b.by ?? -1, ev);
    blastAmmo(S, b.x, b.y, b.z, Math.min(5, (b.r || 4) * 0.5), b.by ?? -1, ev);
    // 地雷・クレイモアの誘爆
    blastMines(S, b.x, b.y, b.z, Math.min(6, b.r || 4), (b.kind === 'mine' || b.kind === 'atmine') && MINE[b.mk] ? MINE[b.mk].trig : TRIG[b.kind]);
    // 貼った C4 の誘爆: 爆発の届く距離の半分まで。0.1 秒あとに続けて爆発。持ち主はそのまま
    if (S.war && S.nades.length) for (const q of S.nades) if (q.type === 'c4' && q.rest && q.t < q.fuse && Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z) < (b.r || 4) * 0.5) q.t = Math.max(q.t, q.fuse - 0.1);
    // 大規模戦: RPG（HEAT）・C4・戦車の砲弾は壁と床に穴を開ける（war/destruct.js）。描く側は 'carve' の出来事で塊を作り直す
    //  戦車の砲弾（12-04 12:05「戦車の…建物破壊判定もない」）: 榴弾は RPG より大きな穴（1.6・1.7m）、徹甲は当たった所に小さな穴（0.8m）
    const CV = w.war ? CARVE[b.kind] : null;
    if (CV) {
      // C4 はコンクリートも 1 回で、穴も大きい（2m）
      const c4 = b.kind === 'c4', R = CV[0], o = c4 ? { force: true, w: GEAR.c4.hole, h: GEAR.c4.hole, floor: GEAR.c4.hole } : {};
      const ks = carve(w, b.x, b.y, b.z, R, o);
      if (ks.length) { (S.carves || (S.carves = [])).push([b.x, b.y, b.z, R, c4 ? 2 : 0]); w._carveN = (w._carveN || 0) + 1; ev.push({ e: 'carve', x: b.x, y: b.y, z: b.z, r: R, ks, cn: w._carveN, o }); }
      // 建物の構造の傷み（C4 1・RPG 0.7・榴弾 1・徹甲 0.4）。決まった量で崩れる（war/destruct.js の STRUCT）
      for (const bd of structHit(w, b.x, b.y, b.z, CV[1])) collapseWar(S, w, bd, by, ev);
    }
    // 大規模戦: 爆発のまわりの窓ガラスは割れる（届く距離の 0.8 倍まで）
    if (w.war) shatterNear(S, w, b.x, b.y, b.z, Math.max(2.5, (b.r || 4) * 0.8), ev);
    // 大規模戦: 近くの電柱・細い木は折れて倒れる（車でぶつけて折れる物は、同じくらいの爆発でも折れる。war/destruct.js の CYL_BREAK）
    if (w.war) blastCyls(w, b.x, b.y, b.z, b.kind, ev);
    // 大規模戦: 止めてある車（燃え、焼けた車になる）
    if (w.war) blastCars(S, w, b.x, b.y, b.z, b.kind, b.by ?? -1, ev);
    // 大規模戦: 建てた土のう・HESCO（war/callin.js）
    if (w.war && S.built && S.built.length) blastBuilt(S, w, b.x, b.y, b.z, b.kind, ev);
    // 物資の箱・低く飛ぶ機体（war/air.js）
    if (w.war && ((S.drops && S.drops.length) || (S.air && S.air.length))) blastAir(S, w, b, ev);
    // 壁（石膏・木）を壊す
    if (!w.war && (b.kind === 'c2' || b.kind === 'frame' || b.kind === 'frag')) {
      const R = b.kind === 'frame' ? 1.4 : b.kind === 'c2' ? 0.9 : 0.6;
      const L = levelOfY(b.y - 1);
      for (let j = Math.floor((b.z - R) / CS); j <= Math.floor((b.z + R) / CS); j++) for (let ii = Math.floor((b.x - R) / CS); ii <= Math.floor((b.x + R) / CS); ii++) {
        if (ii < 0 || j < 0 || ii >= w.W || j >= w.D) continue;
        const k = w.idx(L, ii, j);
        for (let q = 0; q < NB; q++) {
          const y = L * LH + q * 0.7 + 0.35;
          const d = Math.hypot((ii + 0.5) * CS - b.x, y - b.y, (j + 0.5) * CS - b.z);
          if (d > R + 0.35) continue;
          if (b.kind === 'frame' && S.reinf && S.reinf[k]) { S.reinf[k] = 0; }
          damageBlock(S, w, k, q, b.kind === 'frame' ? 999 : b.kind === 'c2' ? 160 : 60, ev);
          if (w.blocks[k * NB + q] === M.GLASS) breakGlass(S, w, { k, q }, ev);
        }
      }
    }
  }
}
