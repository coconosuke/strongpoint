// 航空機の要請（12-10 20:25「補給したら時間差で航空機から投下（大きめのボックスみたいな）。航空機もちゃんと描写して。rpg 等で破壊して
//  補給阻止できるよう。降下中および降下後の物資も同じ RPG や爆発物、重量のある乗り物で破壊可能に…爆撃も同様に要請後時間差で航空機が
//  現れて爆撃開始」・20:27「補給の物資も航空機もどちらも判定を設けて破壊可能に。航空機破壊後の残骸の仕様は他のゲームのリサーチ結果に
//  よって決めて」・20:30「爆撃のエフェクト…リアルな描写で細部まで…軽さも維持」。
//
//  輸送機: 味方の本陣の側から、地面から 120m を時速 260km（72m/秒。物資を落とす速さ）でまっすぐ来て、目標の手前で後ろの扉から箱を落とす。
//   箱は 1 秒ほど落ちてから落下傘が開き、秒速 7m で降りる（風下へ流れながら止まる）。地面（屋根の上にも）に着くと補給の箱になる。
//  攻撃機: 地面から 170m を時速 500km（140m/秒）で来て、250kg 爆弾 4 発を 0.16 秒おきに落とす（目標を中心に約 90m の列）。
//  機体は部品ごとの箱（胴・主翼・尾翼・エンジン）で弾・ロケットに当たる。体力がなくなると、火と煙を引いて落ち、地面で爆発して残骸になる。
//  残骸: 割れた胴と翼が、ぶつかった向きに並ぶ。
//   90 秒燃え、3 分くすぶり、5 分で片づく（それまでは弾と人を止める物）。
//  箱（降りる途中・着いた後）: RPG・C4・砲弾・爆弾・手榴弾の爆発と、戦車・装甲車（と速く走る車）でつぶれる。弾は少しずつ傷める
import { heightAt, groundAt } from './world.js';
import { addBuilt, removeBuilt } from './destruct.js';
import { M } from '../engine/data/materials.js';
import { rngNew, hashSeed, rnd } from '../engine/rng.js';
import { AMMOBOX, AIDBOX } from '../engine/ammobox.js';
import { VEH } from './vehicles.js';

// 部品（機体の向きの座標: +z 前・+x 左・+y 上。原点は胴の真ん中）: [x0, y0, z0, x1, y1, z1, 名前]
const NAC = (cx) => [cx - 0.75, 0.85, -1.4, cx + 0.75, 2.25, 4.6, 'eng'];
export const AIR = {
  cargo: {
    name: '輸送機', hp: 1400, v: 72, alt: 120, appr: 15, len: 30, span: 40.4,
    parts: [[-2.05, -2.1, -13.2, 2.05, 2.05, 14.2, 'body'], [-1.5, -0.5, -16.4, 1.5, 2.3, -13.2, 'body'], [-20.2, 1.85, -2.3, 20.2, 2.5, 2.7, 'wing'],
      [-7.8, 2.2, -16.6, 7.8, 2.6, -13.5, 'tail'], [-0.3, 2.3, -16.8, 0.3, 9.7, -11.6, 'tail'], NAC(5.4), NAC(-5.4), NAC(10.7), NAC(-10.7)],
  },
  attack: {
    name: '攻撃機', hp: 900, v: 140, alt: 170, appr: 11, len: 16, span: 17.5, bombs: 4, gap: 0.16,
    parts: [[-0.95, -0.9, -7.4, 0.95, 1.15, 7.9, 'body'], [-8.8, -0.55, -1.7, 8.8, -0.12, 2.0, 'wing'], [-2.25, 0.55, -5.4, -0.85, 1.95, -1.9, 'eng'], [0.85, 0.55, -5.4, 2.25, 1.95, -1.9, 'eng'],
      [-3.3, 0.45, -8.6, 3.3, 0.8, -6.7, 'tail'], [-3.1, 0.4, -8.7, -2.9, 2.7, -6.8, 'tail'], [2.9, 0.4, -8.7, 3.1, 2.7, -6.8, 'tail']],
  },
};
// 弾の傷（機体）: 小銃はほとんど効かない（薄い外板を抜けるだけ）。12.7mm・機関砲は効く。エンジンは 1.5 倍で火を噴く
export const AIR_BULLET = { '9mm': 1, '45': 1, '9x18': 1, '57': 1, '46': 1, '32': 1, '357': 1.5, '50ae': 1.5, '12g': 0.5, '545': 2.5, '556': 2.5, '762x39': 3.5, '762x51': 5, '50bmg': 30, '25mm': 70, '30mm': 90 };
export const AIR_ROCKET = 760;     // RPG・対戦車ロケットが当たる（輸送機は 2 発、攻撃機は 2 発目で落ちる）
// 物資の箱（1.5m 四方・高さ 1.25m。合板の箱に弾薬缶と包帯・パレットに載せて帯で締めてある）
export const DROP = { w: 1.5, h: 1.25, hp: 400, open: 1.0, openT: 1.3, vt: 7, drag: 0.9, life: 150 };
export const DROP_BULLET = { '50bmg': 30, '25mm': 90, '30mm': 110 }; // それ以外の弾は 3
// 爆発の傷（箱）: [傷, 届く距離 m]
export const DROP_BLAST = { rpg: [600, 3], c4: [900, 4], frag: [160, 3], nade: [120, 2.5], mine: [300, 2.2], clay: [160, 2.5], he25: [120, 2], he30: [140, 2.2], he105: [800, 7], he125: [850, 7.5], bomb: [1500, 14], crash: [1200, 12], veh: [400, 4], carfire: [200, 3] };
export const WRECK = { fire: 90, smoke: 180, life: 300 };
export const BOMB = { r: 17, dmg: 330, fall: 1.35, vr: 7, shock: 48 };

const _l = [0, 0, 0], _u = [0, 0, 0], _f = [0, 0, 0];
// 機体の向き（左・上・前の向き。ピッチは機首上げが正、ロールは右翼が下がるのが正）
export function airBasis(p, L = _l, U = _u, F = _f) {
  const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), cp = Math.cos(p.pitch || 0), sp = Math.sin(p.pitch || 0), cr = Math.cos(p.roll || 0), sr = Math.sin(p.roll || 0);
  const f0x = sy, f0z = cy, l0x = cy, l0z = -sy;
  F[0] = f0x * cp; F[1] = sp; F[2] = f0z * cp;
  const ux = -f0x * sp, uy = cp, uz = -f0z * sp;
  L[0] = l0x * cr + ux * sr; L[1] = uy * sr; L[2] = l0z * cr + uz * sr;
  U[0] = ux * cr - l0x * sr; U[1] = uy * cr; U[2] = uz * cr - l0z * sr;
  return [L, U, F];
}
function slab(o, d, b, maxT) {
  let t0 = 0, t1 = maxT, ax = -1, sg = 0;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-9) { if (o[k] < b[k] || o[k] > b[k + 3]) return null; continue; }
    let ta = (b[k] - o[k]) / d[k], tb = (b[k + 3] - o[k]) / d[k], s = -1;
    if (ta > tb) { const q = ta; ta = tb; tb = q; s = 1; }
    if (ta > t0) { t0 = ta; ax = k; sg = s; }
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  return { t: t0, ax, sg };
}
const _o = [0, 0, 0], _d = [0, 0, 0];
// 線と機体（いちばん近い部品）。戻り値 { t, p, part } か null
export function rayAir(S, ox, oy, oz, dx, dy, dz, maxT) {
  if (!S.air || !S.air.length) return null;
  let best = null;
  for (const p of S.air) {
    if (p.st === 'gone') continue;
    const A = AIR[p.k], qx = p.x - ox, qy = p.y - oy, qz = p.z - oz, tc = qx * dx + qy * dy + qz * dz, R = A.span * 0.55;
    if (tc < -R || tc > maxT + R || qx * qx + qy * qy + qz * qz - tc * tc > R * R) continue;
    const [L, U, F] = airBasis(p);
    const rx = -qx, ry = -qy, rz = -qz;
    _o[0] = rx * L[0] + ry * L[1] + rz * L[2]; _o[1] = rx * U[0] + ry * U[1] + rz * U[2]; _o[2] = rx * F[0] + ry * F[1] + rz * F[2];
    _d[0] = dx * L[0] + dy * L[1] + dz * L[2]; _d[1] = dx * U[0] + dy * U[1] + dz * U[2]; _d[2] = dx * F[0] + dy * F[1] + dz * F[2];
    for (const b of A.parts) { const h = slab(_o, _d, b, maxT); if (h && (!best || h.t < best.t)) best = { t: h.t, p, part: b[6] }; }
  }
  return best;
}
// 線と物資の箱（降りる途中の物だけ。着いた物は世界の箱として当たる）
export function rayDrops(S, ox, oy, oz, dx, dy, dz, maxT) {
  if (!S.drops || !S.drops.length) return null;
  let best = null; const h = DROP.w / 2;
  for (const q of S.drops) {
    if (q.st !== 'fall') continue;
    const b = [q.x - h, q.y, q.z - h, q.x + h, q.y + DROP.h, q.z + h];
    _o[0] = ox; _o[1] = oy; _o[2] = oz; _d[0] = dx; _d[1] = dy; _d[2] = dz;
    const r = slab(_o, _d, b, maxT); if (r && (!best || r.t < best.t)) best = { t: r.t, q };
  }
  return best;
}

// 味方の本陣から目標への向き（本陣が分からなければ東西）
function approachDir(S, team, tx, tz) {
  const hq = S.m && S.m.hq && S.m.hq[team];
  let dx = hq ? tx - hq[0] : (team === 0 ? 1 : -1), dz = hq ? tz - hq[1] : 0;
  const l = Math.hypot(dx, dz);
  if (l < 30) { dx = team === 0 ? 1 : -1; dz = 0; return [dx, dz]; }
  return [dx / l, dz / l];
}
// 落とした箱が前へ進む距離（同じ計算で降ろす。地面まで h m 落ちる間）
function dropThrow(v, h) {
  let x = 0, y = 0, vx = v, vy = 0, t = 0; const dt = 1 / 30;
  for (let i = 0; i < 2400 && y > -h; i++) { const r = stepFallV(t, vx, vy, dt); vx = r[0]; vy = r[1]; x += vx * dt; y += vy * dt; t += dt; }
  return [x, t];
}
// 箱の速さの変化（t: 落とし始めてからの秒）
function stepFallV(t, vx, vy, dt) {
  // 空気の抵抗は速さの 2 乗（開いた傘で秒速 DROP.vt に落ち着く。開く間は抵抗が少しずつ増える）
  const op = Math.max(0, Math.min(1, (t - DROP.open) / DROP.openT)), k = 9.81 / (DROP.vt * DROP.vt) * (0.02 + 0.98 * op * op);
  vy -= 9.81 * dt; vy += k * vy * vy * dt * (vy < 0 ? 1 : -1);
  if (op > 0) vx *= Math.exp(-DROP.drag * op * dt); else vx *= Math.exp(-0.05 * dt);
  return [vx, vy];
}
// 爆弾が前へ進む距離（少しだけ空気で遅れる）
function bombThrow(v, h) {
  let x = 0, y = 0, vx = v, vy = 0; const dt = 1 / 30;
  for (let i = 0; i < 2400 && y > -h; i++) { vy -= 9.81 * dt; vx *= Math.exp(-0.02 * dt); x += vx * dt; y += vy * dt; }
  return x;
}

// 呼ぶ（callin.js から）: 機体が遠くに現れて、目標へ向かう
// 飛ぶ道の型（12-11 02:36「爆撃機や補給機の飛行経路は複数パターンを用意しておいて要請時にランダム決まるように」）:
//  味方の本陣の方からまっすぐ・左右の斜め（35〜60°）・前線を横切る（80〜100°）。高さも 0.85〜1.3 倍（補給機は落下傘が開く高さを残して 0.95 倍から）。
//  要請ごとに、要請した人・時刻・目標から決まる乱数で選ぶ（同じ試合の流れでは同じ道。毎回は同じでない）
export const ROUTES = [
  { k: 'direct', a: [0, 0], w: 3 }, { k: 'flankL', a: [35, 60], w: 2 }, { k: 'flankR', a: [-60, -35], w: 2 }, { k: 'cross', a: [80, 100], w: 1.5 }, { k: 'crossR', a: [-100, -80], w: 1.5 },
];
function pickRoute(S, k, by, tgt) {
  const r = rngNew(hashSeed(((by | 0) * 7919) ^ Math.round((S.t || 0) * 60) ^ (Math.round(tgt[0] * 13) * 31 + Math.round(tgt[2] * 17)) ^ (k === 'cargo' ? 0x51 : 0xa7)));
  let tw = 0; for (const q of ROUTES) tw += q.w;
  let u = rnd(r) * tw, R = ROUTES[0]; for (const q of ROUTES) { u -= q.w; if (u <= 0) { R = q; break; } }
  if (S.routeFix) R = ROUTES.find(q => q.k === S.routeFix) || R; // 試験で道を決める
  const ang = (R.a[0] + (R.a[1] - R.a[0]) * rnd(r)) * Math.PI / 180, alt = (k === 'cargo' ? 0.95 : 0.85) + rnd(r) * (k === 'cargo' ? 0.3 : 0.45);
  return { k: R.k, ang, alt };
}
export function spawnAir(S, w, k, team, by, tgt, ev) {
  const A = AIR[k], [bx, bz] = approachDir(S, team, tgt[0], tgt[2]), RT = pickRoute(S, k, by, tgt);
  const ca = Math.cos(RT.ang), sa = Math.sin(RT.ang), dx = bx * ca - bz * sa, dz = bx * sa + bz * ca;
  const ty = heightAt(w, tgt[0], tgt[2]);
  // 高さ: 目標の地面から alt（道の型で 0.85〜1.3 倍）。通り道の山より 45m 上
  let top = ty + A.alt * RT.alt;
  for (let s = -1600; s <= 1600; s += 40) { const x = tgt[0] + dx * s, z = tgt[2] + dz * s; if (x > 0 && z > 0 && x < w.sx && z < w.sz) top = Math.max(top, heightAt(w, x, z) + 45); }
  const y = top, H = y - ty;
  // 落とす所（目標の手前）
  let rel;
  if (k === 'cargo') rel = dropThrow(A.v, H - 1.8)[0];
  else rel = bombThrow(A.v, H - 1.5) + A.v * A.gap * (A.bombs - 1) / 2;
  const rx = tgt[0] - dx * rel, rz = tgt[2] - dz * rel, D = A.v * A.appr;
  const p = { id: (S.airN = (S.airN || 0) + 1), k, team, by, x: rx - dx * D, y, z: rz - dz * D, dx, dz, yaw: Math.atan2(dx, dz), pitch: 0, roll: 0, v: A.v, vy: 0, hp: A.hp, st: 'in', t: 0, rx, rz, tx: tgt[0], ty, tz: tgt[2], route: RT.k, dropped: false, bombs: k === 'attack' ? A.bombs : 0, nextAlong: 0, fire: 0 };
  (S.air || (S.air = [])).push(p);
  ev.push({ e: 'air', k: 'spawn', id: p.id, what: k, team, x: p.x, y: p.y, z: p.z, tx: tgt[0], tz: tgt[2], eta: A.appr });
  return p;
}

// 傷: 体力がなくなると落ちる
export function damageAir(S, p, dmg, part, byId, ev, x, y, z) {
  if (!p || p.st === 'fall' || p.st === 'gone' || dmg <= 0) return;
  if (part === 'eng') { dmg *= 1.5; p.fire = Math.min(1, (p.fire || 0) + dmg / (AIR[p.k].hp * 0.35)); }
  p.hp -= dmg;
  ev.push({ e: 'air', k: 'hit', id: p.id, x, y, z, d: dmg, part });
  if (p.hp > 0) return;
  // 撃ち落とした: 火を噴いて落ちる（片方の翼が下がり、機首が下がる）
  p.st = 'fall'; p.fire = 1; p.downBy = byId; p.vy = -2; p.rollV = (((p.id * 7) % 2) ? 1 : -1) * (0.5 + ((p.id * 13) % 5) * 0.12);
  ev.push({ e: 'air', k: 'down', id: p.id, what: p.k, team: p.team, by: byId, x: p.x, y: p.y, z: p.z });
}

// 物資の箱の傷（降りる途中・着いた後）
export function damageDrop(S, w, q, dmg, byId, ev) {
  if (!q || q.st === 'gone' || dmg <= 0) return;
  q.hp -= dmg;
  if (q.hp > 0) { ev.push({ e: 'drop', k: 'hit', id: q.id, x: q.x, y: q.y + 0.6, z: q.z }); return; }
  breakDrop(S, w, q, byId, ev);
}
function breakDrop(S, w, q, byId, ev) {
  const fall = q.st === 'fall';
  q.st = 'gone';
  let ks = [];
  if (q.box != null) { ks = removeBuilt(w, q.box); q.box = null; }
  if (S.ammo && q.ammo != null) { const i = S.ammo.findIndex(a => a.id === q.ammo); if (i >= 0) S.ammo.splice(i, 1); }
  ev.push({ e: 'drop', k: 'gone', id: q.id, team: q.team, by: byId, x: q.x, y: q.y + 0.6, z: q.z, fall, ks });
}

// 着いた: 世界の箱（弾と人を止める）＋補給の箱
function landDrop(S, w, q, g, ev) {
  q.st = 'land'; q.y = g; q.lt = S.t; q.vx = q.vy = q.vz = 0;
  const h = DROP.w / 2;
  // 下にいた人はつぶれる
  for (const a of S.actors) if (a.alive && Math.abs(a.x - q.x) < h + 0.25 && Math.abs(a.z - q.z) < h + 0.25 && a.y < g + 1.9 && a.y > g - 1.5) {
    a._crushBy = q.by; ev.push({ e: 'drop', k: 'crush', id: q.id, tgt: a.id });
  }
  const spec = { x0: q.x - h, x1: q.x + h, z0: q.z - h, z1: q.z + h, y0: g - 0.05, y1: g + DROP.h, mat: M.WOOD, kind: 'supply', col: '#5d6248', layer: 12, built: 'supply', opaque: true, hide: true };
  const ks = addBuilt(w, spec); q.box = spec.id;
  const b = { id: (S.ammoN = (S.ammoN || 0) + 1), team: q.team, big: true, drop: true, hide: true, aid: AIDBOX.aid * 2, thr: AIDBOX.thr * 2, gad: AIDBOX.gad * 2, left: AMMOBOX.big * 2, x: q.x, y: g + DROP.h, z: q.z, yaw: q.yaw, t: S.t, by: q.by, hp: 1e9, life: DROP.life };
  (S.ammo || (S.ammo = [])).push(b); q.ammo = b.id;
  ev.push({ e: 'drop', k: 'land', id: q.id, team: q.team, x: q.x, y: g, z: q.z, ks });
  ev.push({ e: 'ammoBox', k: 'place', id: b.id, by: q.by, team: q.team, x: q.x, y: g, z: q.z, big: true, drop: true });
}

// 墜落: 地面で爆発して残骸になる
function crash(S, w, p, ev) {
  p.st = 'gone';
  const A = AIR[p.k], y = heightAt(w, p.x, p.z);
  // 残っていた爆弾・燃料も一緒に（爆弾が残っていれば大きい）
  S.blasts.push({ x: p.x, y: y + 0.5, z: p.z, r: 14 + (p.bombs || 0) * 1.5, dmg: 260 + (p.bombs || 0) * 30, fall: 1.4, kind: 'crash', by: p.downBy ?? -1, t: 0, vr: 6, shock: 40 });
  // 残骸: 胴を前後 2 つ・翼 1 つ（ぶつかった向きに並ぶ）。当たりは胴に沿った小さな箱の並び
  const yaw = p.yaw + (((p.id * 5) % 3) - 1) * 0.25, fx = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.cos(yaw), lz = -Math.sin(yaw);
  const big = p.k === 'cargo', R = big ? 1.7 : 0.8, L = big ? 12 : 6.5;
  const pieces = [];
  const add = (cx, cz, r, hh) => {
    const g = heightAt(w, cx, cz);
    const spec = { x0: cx - r, x1: cx + r, z0: cz - r, z1: cz + r, y0: g - 0.3, y1: g + hh, mat: M.METAL, kind: 'wreck', col: '#2c2a27', layer: 10, built: 'wreck', opaque: true, hide: true };
    const ks = addBuilt(w, spec); pieces.push({ id: spec.id, ks });
  };
  for (let s = -L; s <= L; s += R * 1.6) add(p.x + fx * s, p.z + fz * s, R, big ? 2.6 : 1.3);
  // 翼（片方は根もとで折れて横に）
  const wx = p.x + lx * (big ? 9 : 4.5) - fx * 2, wz = p.z + lz * (big ? 9 : 4.5) - fz * 2;
  for (let s = 0; s < (big ? 3 : 2); s++) add(wx + lx * s * R * 1.8, wz + lz * s * R * 1.8, R * 0.8, big ? 0.9 : 0.5);
  const wr = { id: p.id, k: p.k, x: p.x, y, z: p.z, yaw, t: S.t, pieces };
  (S.wrecks || (S.wrecks = [])).push(wr);
  ev.push({ e: 'air', k: 'crash', id: p.id, what: p.k, x: p.x, y, z: p.z, yaw, ks: pieces.flatMap(q => q.ks) });
}

// 毎こま
export function stepAir(S, w, dt, ev) {
  const P = S.air;
  if (P && P.length) for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i], A = AIR[p.k];
    p.t += dt;
    if (p.st === 'fall') {
      // 落ちる: 機首が下がって速さが落ち、片方の翼が下がって回る
      p.vy -= 9.81 * 0.8 * dt; p.v *= Math.exp(-0.05 * dt);
      p.roll += p.rollV * dt; p.rollV *= 1 + 0.4 * dt;
      p.pitch = Math.max(-1.2, Math.atan2(p.vy, p.v));
      p.yaw += p.rollV * 0.08 * dt; p.dx = Math.sin(p.yaw); p.dz = Math.cos(p.yaw);
      p.x += p.dx * p.v * dt; p.z += p.dz * p.v * dt; p.y += p.vy * dt;
      const g = p.x > 0 && p.z > 0 && p.x < w.sx && p.z < w.sz ? heightAt(w, p.x, p.z) : -20;
      if (p.y < g + 1.5) { crash(S, w, p, ev); P.splice(i, 1); }
      continue;
    }
    p.x += p.dx * p.v * dt; p.z += p.dz * p.v * dt;
    // 傷んだエンジンの火は少しずつ広がる
    if (p.fire > 0 && p.fire < 1) p.fire = Math.min(1, p.fire + dt * 0.01);
    const along = (p.x - p.rx) * p.dx + (p.z - p.rz) * p.dz;
    if (p.k === 'cargo' && !p.dropped && along >= 0) {
      // 後ろの扉から（胴の後ろ 13m・床の高さ）
      p.dropped = true;
      const q = { id: p.id * 10 + 1, team: p.team, by: p.by, x: p.x - p.dx * 13.5, y: p.y - 1.8, z: p.z - p.dz * 13.5, vx: p.dx * p.v, vy: -1, vz: p.dz * p.v, t: 0, st: 'fall', hp: DROP.hp, yaw: p.yaw, sw: 0 };
      (S.drops || (S.drops = [])).push(q);
      ev.push({ e: 'drop', k: 'out', id: q.id, team: p.team, x: q.x, y: q.y, z: q.z });
    }
    if (p.k === 'attack' && p.bombs > 0 && along >= p.nextAlong) {
      p.bombs--; p.nextAlong += A.v * A.gap;
      S.nades.push({ id: S.nextItem++, type: 'bomb', x: p.x, y: p.y - 1.4, z: p.z, vx: p.dx * p.v, vy: -1.5, vz: p.dz * p.v, t: 0, fuse: 40, impact: true, by: p.by, team: p.team, yaw: p.yaw, drag: 0.02 });
      ev.push({ e: 'air', k: 'bomb', id: p.id, x: p.x, y: p.y, z: p.z });
    }
    if (along > 1800) { p.st = 'gone'; P.splice(i, 1); ev.push({ e: 'air', k: 'leave', id: p.id }); }
  }
  // 物資の箱
  const D = S.drops;
  if (D && D.length) for (let i = D.length - 1; i >= 0; i--) {
    const q = D[i];
    if (q.st === 'gone') { D.splice(i, 1); continue; }
    if (q.st === 'fall') {
      q.t += dt;
      const r = stepFallV(q.t, Math.hypot(q.vx, q.vz), q.vy, dt), hs = Math.hypot(q.vx, q.vz) || 1;
      q.vx *= r[0] / hs; q.vz *= r[0] / hs; q.vy = r[1];
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      q.sw = Math.sin(q.t * 1.3) * 0.12 * Math.min(1, Math.max(0, q.t - DROP.open));
      // 車の上に落ちたら壊れる。地面・屋根に着いたら補給の箱
      if (S.veh) for (const v of S.veh) if (!v.dead && Math.hypot(v.x - q.x, v.z - q.z) < VEH[v.type].L * 0.45 && q.y < v.y + 2.4 && q.y > v.y - 1) { breakDrop(S, w, q, -1, ev); break; }
      if (q.st === 'gone') continue;
      // 地図の外: 落ち続ける（地図の中で着く。外に落ちた物は消す）
      if (q.x < 1 || q.z < 1 || q.x > w.sx - 1 || q.z > w.sz - 1) { if (q.y < -100) { q.st = 'gone'; } continue; }
      const g = groundAt(w, q.x, q.z, q.y + 0.3);
      if (q.y <= g) landDrop(S, w, q, g, ev);
      continue;
    }
    // 着いた後: 時間で消える。重い乗り物（戦車・装甲車）と速く走る車はつぶす
    if ((S.t - q.lt) * S.dt > DROP.life) { breakDrop(S, w, q, -1, ev); ev.push({ e: 'drop', k: 'expire', id: q.id }); continue; }
    if (S.veh) for (const v of S.veh) {
      if (v.dead) continue;
      // ぶつかった（vehicles.js の breakByVeh が印をつける）
      if (v._crush === q.box) { v._crush = null; const drv = S.actors.find(a => a.veh && a.veh.id === v.id && a.veh.seat === 0); breakDrop(S, w, q, drv ? drv.id : -1, ev); break; }
      const VD = VEH[v.type], sp = Math.abs(v.spd || 0), heavy = VD.tank || VD.apc;
      if (!heavy && !(sp > 5 && VD.L > 4)) continue;
      if (Math.abs(v.y - q.y) > 2.5) continue;
      // 車の長方形と箱が重なる
      const lx = q.x - v.x, lz = q.z - v.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw), u = lx * s + lz * c, wv = lx * c - lz * s;
      // 車は箱にぶつかって止まる（押し返される）ので、0.5m の触れる分を足す
      if (Math.abs(u) < VD.L / 2 + DROP.w / 2 + 0.5 && Math.abs(wv) < (VD.W || 2.2) / 2 + DROP.w / 2 + 0.5) { const drv = S.actors.find(a => a.veh && a.veh.id === v.id && a.veh.seat === 0); breakDrop(S, w, q, drv ? drv.id : -1, ev); break; }
    }
  }
  // 要請の印（味方の画面）: 補給は箱が着くか壊れる・機体が落ちるまで。爆撃は爆弾が落ちきって 5 秒まで（機体が落ちれば消す）
  const MK = S.marks;
  if (MK && MK.length) for (let i = MK.length - 1; i >= 0; i--) {
    const mk = MK[i], pl = (S.air || []).find(q => q.id === mk.id);
    let done = false;
    if (mk.k === 'supply') { const dq = (S.drops || []).find(q => q.id === mk.id * 10 + 1); done = dq ? dq.st !== 'fall' : !pl || pl.st === 'fall' || pl.dropped; }
    else { done = !pl || pl.st === 'fall' ? !(S.nades || []).some(n => n.type === 'bomb' && n.by === mk.by) && (S.t - mk.t) * S.dt > 3 : false; if (pl && pl.bombs === 0 && !mk.end) mk.end = S.t; if (mk.end && (S.t - mk.end) * S.dt > 8) done = true; }
    if (done || (S.t - mk.t) * S.dt > 90) MK.splice(i, 1);
  }
  // 残骸: 5 分で片づく
  const Wr = S.wrecks;
  if (Wr && Wr.length) for (let i = Wr.length - 1; i >= 0; i--) {
    const r = Wr[i];
    if ((S.t - r.t) * S.dt < WRECK.life) continue;
    const ks = []; for (const q of r.pieces) ks.push(...removeBuilt(w, q.id));
    Wr.splice(i, 1);
    ev.push({ e: 'air', k: 'wreckGone', id: r.id, ks });
  }
}

// 爆発: 近くの機体（低い所を飛ぶ物だけ届く）と箱
export function blastAir(S, w, b, ev) {
  const D = DROP_BLAST[b.kind];
  if (D && S.drops && S.drops.length) for (const q of S.drops) {
    if (q.st === 'gone') continue;
    const d = Math.hypot(q.x - b.x, q.y + 0.6 - b.y, q.z - b.z);
    if (d > D[1]) continue;
    damageDrop(S, w, q, D[0] * (1 - 0.6 * d / D[1]), b.by ?? -1, ev);
  }
  if (S.air && S.air.length && (b.r || 0) > 0) for (const p of S.air) {
    if (p.st === 'gone' || p.st === 'fall') continue;
    const d = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z);
    if (d < (b.r || 4) + 3) damageAir(S, p, (b.dmg || 100) * 2 * (1 - d / ((b.r || 4) + 3)), 'body', b.by ?? -1, ev, b.x, b.y, b.z);
  }
}
