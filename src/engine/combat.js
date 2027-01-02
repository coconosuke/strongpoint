// 弾と当たり: 弾丸は速さと重力を持ち、1ステップごとの線分で当たりを調べる。材質を貫通して弱まる（RoNの式）。
// ダメージは PvE（RoN換算・防具・負傷・出血）と PvP（R6寄り・頭は即死・手足75%・ダウン）の2系統。
import { WAR_DOWN, DBNO } from './data/down.js';
import { raycast, CS, LH, levelOfY, glassPane } from './world.js';
import { MATS, M, BODY_PEN } from './data/materials.js';
import { WEAPONS, AMMO } from './data/weapons.js';
import { PLATE, HELMET, SHIELD, GEAR } from './data/equipment.js';
import { MELEE_W, MELEE_SLOT, BACKSTAB, PARRY } from './data/melee.js';
import { computePose, hitCapsules, rayCapsule, POSE_LEN, NBONE } from './pose.js';
import { holdOf, poseState } from './actor.js';
import { startTakedown, TK } from './takedown.js';
import { ACT_POSE } from './data/acts.js';
import { hrand } from './rng.js';
import { hitBar, bashBar } from './barricade.js';
import { meleeDeps } from './deploy.js';
import { warGun, warFall } from '../war/guns.js';
import { carve, shatter, carDamage } from '../war/destruct.js';
import { waterRay } from '../war/world.js';
import { rayAir, rayDrops, damageAir, damageDrop, AIR_BULLET, DROP_BULLET } from '../war/air.js';
import { MINE, shootMine } from './mines.js';
import { RALLY, hitRally } from './rally.js';
import { AMMOBOX, hitAmmo, ammoHitR } from './ammobox.js';
import { rayVeh, vehFrom, bulletVeh, VH, holdsGun, shellHit, glassHit, VEH, GLASS as VGLASS } from '../war/vehicles.js';
import { guarded, blockedHit, passThru } from '../war/base.js';
import { suppBullet } from '../war/suppress.js';

const G = 9.81;
// モードのきまり（engine が入れる）: canDown(S, a)
export const hooks = { canDown: null };
// 乗り物（はねる・壊れて中の人が死ぬ）から使う
VH.kill = (...a) => killActor(...a); VH.dmg = (...a) => pvpDamage(...a);
const _rc = { out: [], seenProp: new Set(), seenDoor: new Set() };
const _bones = new Float32Array(NBONE * 12);

// 姿勢の入力（エンジンの人 → pose.js）
export function poseInput(a, o = {}) {
  o.x = a.x; o.y = a.y; o.z = a.z; o.yaw = a.yaw; o.pitch = a.pitch + (a.ws ? a.ws.rp * Math.PI / 180 : 0); o.h = a.h;
  o.stance = a.st; o.lean = a.lean; o.moveX = a.mvx; o.moveZ = a.mvz; o.phase = a.phase; o.stepL = a.stepL;
  o.hold = a.veh && !holdsGun(a.seatK) ? 'none' : holdOf(a); o.ads = a.ads; o.low = Math.max(a.low, a.sprint ? 0 : 0); o.reload = a.ws && a.ws.st === 'reload' && a.ws.rd ? 1 - a.ws.t / a.ws.rd : -1; o.rocket = a.ws && a.ws.slot === 3 && a.inv.long === 'rpg';
  o.fire = a.fireK || 0; o.state = poseState(a); o.stateT = a.stateT; o.fallYaw = a.fallYaw; o.seed = a.look ? a.look.seed : 0; o.throwT = a.throwT;
  o.crawlK = a.down ? (a.crawlK || 0) : 0;
  o.gp = a.gp || 0; o.gr = a.gr || 0; // 伏せた体の床の傾き（move.js の proneTilt）
  // 動作（拘束・作業・拾う・無線…）とその進み、手の行き先（体の向きの座標）
  const x = a.act;
  // 引きずる（大規模戦）: 左手を倒れた人の胸元へ（dragPt は drag.js が毎ステップ置く）。銃は下げる
  o.act = x ? (x.pose || ACT_POSE[x.k] || null) : a.peek ? 'peek' : a.dragPt ? 'drag' : null;
  o.actT = x ? Math.min(1, x.t / Math.max(0.05, x.dur)) : a.peek ? 1 : a.dragPt ? 0.5 : 0;
  o.actP = toLocal(a, x ? x.tgt : a.peek ? [a.peek.x, a.peek.y, a.peek.z] : a.dragPt || null, o.actP);
  if (o.act === 'drag') o.low = 1;
  // 弾倉をまとめている（weapon.js）: 両手を胸の前に。銃は吊る。actS: 始めてからの秒（1 発ごとに右手が動く）
  if (!o.act && a.ws && a.ws.st === 'consol' && a.ws.rd > 0 && !a.veh) { o.act = 'mag'; o.actT = 1 - a.ws.t / a.ws.rd; o.actS = a.ws.rd - a.ws.t; }
  // 泳ぐ（12-11）: 平泳ぎの腕と足（pose.js の 'swim'）。銃は背中へ回す（手に持たない）。actT はひとかきの進み
  if (a.swim && !a.down) { o.act = 'swim'; o.actT = ((a.swimPh || 0) / (2 * Math.PI)) % 1; o.hold = 'none'; o.swim = a.swim; }
  else o.swim = 0;
  // 跳ぶ・乗り越える（ほかの人から見た体）: 乗り越えの進み（0〜1・なければ -1）と手をつく所、跳んでいる強さ
  const v = a.vault || (a.vaultNet ? { net: true } : null);
  o.vaultU = v ? (v.net ? 0.5 : Math.max(0, Math.min(1, (v.t - (v.pre || 0)) / Math.max(0.05, v.dur - (v.pre || 0))))) : -1;
  o.vaultP = v && !v.net && v.x1 != null ? toLocal(a, [(v.x0 + v.x1) / 2, v.top, (v.z0 + v.z1) / 2], o.vaultP) : null;
  o.air = !v && a.ground === false && !a.down && a.alive !== false ? Math.max(0, Math.min(1, ((a.airT ?? 0.25) - 0.05) / 0.15)) : 0;
  o.gest = a.gest ? a.gest.k : null; o.gestT = a.gest ? Math.min(1, a.gest.t / a.gest.dur) : 0;
  o.gestP = toLocal(a, a.gest ? a.gest.tgt : null, o.gestP);
  o.gestC = a.gest ? a.gest.cut || null : null; // 近接武器の振り方（stab・slash・chop・heavy）
  o.cuffT = a.cuffK || 0;
  // テイクダウン（takedown.js）: 役（a 掛けた側・v 掛けられた側）・型・経過秒・相手の身長。掛けた側は素手の形（近接武器は手の物）、
  //  掛けられた側は銃を下げる。当たりのカプセルも同じ形から作るので、動きの最中の当たりは見た目のまま
  //  テイクダウンで崩れて死んだ体（a.crumple = 型）は、そのあとも崩れた形のまま（落ち着く動きはテイクダウンの時計の続き: kill + 死んでからの秒）
  const tk = a.tk || (a.dead && a.crumple && TK[a.crumple] ? (a._tkc || (a._tkc = { r: 'v', oh: 1.8, cut: '', mel: null })) : null);
  if (tk && tk === a._tkc) { tk.k = a.crumple; tk.t = TK[a.crumple].kill + (a.stateT || 0); }
  o.tk = tk ? (o._tk || (o._tk = {})) : null;
  if (tk) { o.tk.r = tk.r; o.tk.k = tk.k; o.tk.t = tk.t; o.tk.oh = tk.oh; o.tk.cut = tk.cut; o.tk.mel = tk.mel || null; o.tk.w0 = tk.w0 || null; if (tk.r === 'v') { o.low = tk.k === 'prone' || tk.k === 'down' ? 0 : Math.min(1, tk.t / 0.2); o.ads = 0; } else { o.ads = 0; o.low = 0; o.reload = -1; o.fire = 0; } }
  // 車の席（12-04）: 1 運転（両手でハンドル）・2 車の中（手はひざ）・3 荷台（銃を持つ）。座った足
  o.seat = a.veh ? (a.seatK || 2) : 0;
  // 運転している人: ハンドルの切れ（手がハンドルといっしょに回る。12-04 03:43）
  o.steer = a.veh && (o.seat === 1 || o.seat === 4) ? (a.vSteer || 0) : 0; // placeSeat（vehicles.js）が毎ステップ入れる
  o.thr = a.veh && (o.seat === 1 || o.seat === 4) ? (a.vThr || 0) : 0;
  if (o.seat) { o.moveX = 0; o.moveZ = 0; o.stance = 0; o.lean = 0; o.air = 0; o.vaultU = -1; }
  return o;
}
// 世界の点 → 体の向きの座標（+Z 前、+X 左、Y は足元から）
function toLocal(a, p, out) {
  if (!p) return null;
  const dx = p[0] - a.x, dz = p[2] - a.z, c = Math.cos(a.yaw), s = Math.sin(a.yaw);
  const o = out || [0, 0, 0];
  o[0] = dx * c - dz * s; o[1] = p[1] - a.y; o[2] = dx * s + dz * c;
  return o;
}
const _pi = {};
// 人の当たりのカプセル（そのステップで1回だけ計算）
export function capsOf(S, a) {
  if (a._capT === S.t && a._caps) return a._caps;
  const r = computePose(a._pinT === S.t ? a._pin : poseInput(a, _pi), _bones); // このステップで目だけを先に出していたら、その時の形のまま
  a._caps = hitCapsules(_bones, POSE_LEN, r.s, a._caps || []);
  a._eye = r.eye;
  a._shieldF = r.shield || null;
  // 両手首のまん中（拘束で相手の手首を取るのに使う）
  const wl = 7 * 12, wr = 10 * 12, W = a._wr || (a._wr = [0, 0, 0]);
  W[0] = (_bones[wl] + _bones[wr]) / 2; W[1] = (_bones[wl + 1] + _bones[wr + 1]) / 2; W[2] = (_bones[wl + 2] + _bones[wr + 2]) / 2;
  a._capT = S.t;
  return a._caps;
}
export function wristsOf(S, a) { capsOf(S, a); return a._wr.slice(); }
// 左右の手首（体の向きの座標）。テイクダウンの始まりで、振っていた手から組みつく手へつなぐのに使う
export function wristsLocal(S, a) {
  computePose(poseInput(a, _pi), _bones); a._capT = -1; a._pinT = -1;
  const w = (b) => toLocal(a, [_bones[b * 12], _bones[b * 12 + 1], _bones[b * 12 + 2]], [0, 0, 0]);
  return [w(7), w(10)];
}
// AI が見回すときの目: 体の形（computePose）は重いので、4ステップに1回（人ごとにずらして）だけ計算し、
// 間は体が動いた分だけずらす（そのステップで計算済みならそれを使う）。撃つ弾の出どころは eyeOf（毎回正確）
export function eyeAI(S, a) {
  if ((a._capT === S.t || a._pinT === S.t) && a._eye) return a._eye;
  const e = a._eyeA || (a._eyeA = [0, 0, 0, 0, 0, 0, 0]);
  const due = a._eyeAT == null || S.t - a._eyeAT >= 8 || (S.t - a._eyeAT >= 4 && ((S.t + a.id) & 3) === 0) || a.down || a.dead || a.act;
  if (due) { const ee = a.down || a.dead || a.tk ? eyeOf(S, a) : eyeOnly(S, a); e[0] = ee[0]; e[1] = ee[1]; e[2] = ee[2]; e[3] = a.x; e[4] = a.y; e[5] = a.z; a._eyeAT = S.t; }
  const o = a._eyeA2 || (a._eyeA2 = [0, 0, 0]);
  o[0] = e[0] + a.x - e[3]; o[1] = e[1] + a.y - e[4]; o[2] = e[2] + a.z - e[5];
  return o;
}
// 目だけ（0.1.161）: 手足の計算を省く。同じステップで後から当たりの形が要る時は、覚えておいたこの時の入力から作る（前と同じ結果になる）
function eyeOnly(S, a) {
  const p = a._pin || (a._pin = {}); a._eye = computePose(poseInput(a, p), null).eye; a._pinT = S.t;
  return a._eye;
}
export function eyeOf(S, a) {
  if ((a._capT === S.t || a._pinT === S.t) && a._eye) return a._eye;
  capsOf(S, a);
  return a._eye;
}

export function spawnBullet(S, a, W, wi, am, dx, dy, dz, m, extraPellet) {
  const eye = eyeOf(S, a);
  const v = (W.vel || 400) * (m ? m.vel : 1);
  const b = {
    x: eye[0], y: eye[1], z: eye[2], vx: dx * v, vy: dy * v, vz: dz * v,
    pen: am.pen, pen0: Math.max(1, am.pen), k: m && m.dmg ? m.dmg : 1, owner: a.id, team: a.team, wid: wi.id, cal: W.cal, am: wi.am,
    t: 0, dist: 0, pellet: !!am.pellets, tr: !extraPellet && (a.stats.sh % 3 === 0 || W.cat === 'pistol' || W.cat === 'shotgun'),
    lag: a.lag || 0, skip: a.id, less: !!W.less,
  };
  S.bullets.push(b);
  return b;
}

// すべての弾を1ステップ進める
export function stepBullets(S, w, dt, ev) {
  const B = S.bullets;
  for (let i = B.length - 1; i >= 0; i--) {
    const b = B[i], x = b.x, y = b.y, z = b.z, n = ev.length, go = stepBullet(S, w, b, dt, ev);
    if (S.war) suppBullet(S, w, b, x, y, z, go, ev, n); // 制圧: そばを通った・そばに当たった
    if (!go) { B[i] = B[B.length - 1]; B.pop(); }
  }
}

function stepBullet(S, w, b, dt, ev) {
  b.t += dt;
  if (w.war ? (b.t > 4.0 || b.dist > 1500) : (b.t > 2.0 || b.dist > 400)) return false;
  const vx = b.vx, vy = b.vy - G * dt * 0.5, vz = b.vz;
  const sp = Math.hypot(vx, vy, vz);
  const segL = sp * dt;
  const dx = vx / sp, dy = vy / sp, dz = vz / sp;
  // 世界との当たり
  const hits = raycast(w, b.x, b.y, b.z, dx, dy, dz, segL, S.doors, _rc).slice();
  // 川の水面（大規模戦）: 水に入った所で止まる
  if (w.war && w.waterLevel) { const tw = waterRay(w, b.x, b.y, b.z, dx, dy, dz, segL); if (tw >= 0) hits.push({ t0: tw, t1: tw + 50, kind: 'water', mat: M.WATER, nx: 0, ny: 1, nz: 0 }); }
  // 人との当たり。線のまわり 5.3m の四角の外にいる人は、先に飛ばす（0.1.161。下のおおまかな判定より広いので、結果は同じ）
  const ex = dx * segL, ez = dz * segL, bx0 = b.x + Math.min(0, ex) - 5.3, bx1 = b.x + Math.max(0, ex) + 5.3, bz0 = b.z + Math.min(0, ez) - 5.3, bz1 = b.z + Math.max(0, ez) + 5.3;
  for (const a of S.actors) {
    if (a.x < bx0 || a.x > bx1 || a.z < bz0 || a.z > bz1) continue;
    if (a.id === b.skip && b.dist < 2) continue;
    if (!a.alive && !a.dead) continue;
    // 戦車・装甲車の中の席（12-04 16:10「戦車運転席普通に銃で倒される…基本爆破物しか効かない仕様じゃないの？」）: 体は装甲の中なので弾は当たらない。
    //  弾は車体が受ける（vehicles.js の rayVeh）。前は座った頭が車体の上の面から少し出ていて、上や前から頭を撃てた
    if (a.veh && a.vHide) continue;
    if (a.isDrone) {
      const t = raySphere(b.x, b.y, b.z, dx, dy, dz, segL, a.x, a.y + 0.08, a.z, 0.16);
      if (t >= 0) hits.push({ t0: t, t1: t + 0.1, kind: 'actor', a, part: 'drone' });
      continue;
    }
    // おおまかな判定（体を包む球）
    const cx = a.x, cy = a.y + 0.9, cz = a.z;
    const ox = cx - b.x, oy = cy - b.y, oz = cz - b.z;
    const tc = ox * dx + oy * dy + oz * dz;
    // 倒れた人は足を軸に横たわる。頭まで含めて候補に残し、当たり自体は従来の骨で決める。
    const fallen = S.war && a.down;
    const margin = fallen ? 2.6 : 1.3;
    if (tc < -margin || tc > segL + margin) continue;
    const d2 = ox * ox + oy * oy + oz * oz - tc * tc;
    if (d2 > (fallen ? margin * margin : 1.6 * 1.6)) {
      continue;
    }
    // 近くを抜けた（制圧。大規模戦は war/suppress.js）
    if (!S.war && tc >= -1.3 && tc <= segL + 1.3 && a.alive && a.team !== b.team && d2 < 2.2 && a.id !== b.owner) { a._whiz = Math.max(a._whiz || 0, 1 - Math.sqrt(d2) / 1.5); a.whizBy = b.owner; a.whizT = S.t; }
    const caps = capsOf(S, a);
    let best = -1, bp = null;
    for (const c of caps) {
      const t = rayCapsule(b.x, b.y, b.z, dx, dy, dz, segL, c.a, c.b, c.r);
      if (t >= 0 && (best < 0 || t < best)) { best = t; bp = c; }
    }
    if (best >= 0) hits.push({ t0: best, t1: best + 0.25, kind: 'actor', a, part: bp.part, cap: bp });
    // 防弾盾（前から当たったときだけ）
    if (a._shieldF && a.alive) { const t = rayShield(b.x, b.y, b.z, dx, dy, dz, segL, a._shieldF); if (t >= 0) hits.push({ t0: t, t1: t + 0.03, kind: 'shield', a }); }
  }
  // 監視カメラ（対戦）: 1発で壊れる
  if (S.cams && S.cams.length && w._cams) for (let i = 0; i < S.cams.length; i++) {
    const c = S.cams[i], K = w._cams[i];
    if (!c.ok || !K) continue;
    const t = raySphere(b.x, b.y, b.z, dx, dy, dz, segL, K.x, K.y, K.z, 0.11);
    if (t >= 0) hits.push({ t0: t, t1: t + 0.05, kind: 'cam', i });
  }
  // 集合地点（大規模戦）: 敵の弾だけ当たる
  if (S.rallies && S.rallies.length) for (const r of S.rallies) {
    if (r.hp <= 0 || r.team === b.team) continue;
    const t = raySphere(b.x, b.y, b.z, dx, dy, dz, segL, r.x, r.y + RALLY.cy, r.z, RALLY.r);
    if (t >= 0) hits.push({ t0: t, t1: t + 0.05, kind: 'rally', r });
  }
  // 対人地雷・クレイモア（大規模戦）: 撃たれると爆発する。弾はそこで止まる
  if (S.mines && S.mines.length) for (const m of S.mines) {
    if (!m.kind || !MINE[m.kind]) continue;
    const t = raySphere(b.x, b.y, b.z, dx, dy, dz, segL, m.x, m.y + 0.06, m.z, m.kind === 'clay' ? 0.14 : 0.12);
    if (t >= 0) hits.push({ t0: t, t1: t + 0.05, kind: 'mine', m });
  }
  // 弾薬箱（大規模戦）: 敵の弾だけ当たる。弾はそこで止まる
  if (S.ammo && S.ammo.length) for (const q of S.ammo) {
    if (q.team === b.team) continue;
    const t = raySphere(b.x, b.y, b.z, dx, dy, dz, segL, q.x, q.y + 0.17, q.z, ammoHitR(q));
    if (t >= 0) hits.push({ t0: t, t1: t + 0.05, kind: 'abox', q });
  }
  // 貼った C4（大規模戦）: 撃たれると爆発する。どちらの側の弾でも。弾はそこで止まる
  if (S.war && S.nades && S.nades.length) for (const n of S.nades) {
    if (n.type !== 'c4' || !n.rest || n.t >= n.fuse) continue;
    const t = raySphere(b.x, b.y, b.z, dx, dy, dz, segL, n.x, n.y, n.z, 0.08);
    if (t >= 0) hits.push({ t0: t, t1: t + 0.05, kind: 'c4', n });
  }
  // 乗り物（大規模戦）: 車体と防弾ガラスで止まる（車の中の人には当たらない。荷台の人は外）
  //  撃った所が車体の中（車に体を押し付けている）なら、そこで止まる
  if (S.veh && S.veh.length) { const sh = S.byId[b.owner], own = sh && sh.veh ? sh.veh.id : -1, iv = b.dist === 0 ? vehFrom(S, b.x, b.y, b.z, dx, dy, dz, own) : null, hv = iv ? { t: 0.3, v: iv, nx: -dx, ny: -dy, nz: -dz } : rayVeh(S, b.x, b.y, b.z, dx, dy, dz, segL, own, b.penV ?? -1); if (hv) hits.push({ t0: hv.t, t1: hv.t + 0.05, kind: 'veh', v: hv.v, nx: hv.nx, ny: hv.ny, nz: hv.nz, glass: hv.glass }); }
  // 航空機と、降りてくる物資の箱（war/air.js）
  if (S.air && S.air.length) { const ha = rayAir(S, b.x, b.y, b.z, dx, dy, dz, segL); if (ha) hits.push({ t0: ha.t, t1: ha.t + 0.05, kind: 'air', p: ha.p, part: ha.part }); }
  if (S.drops && S.drops.length) { const hd = rayDrops(S, b.x, b.y, b.z, dx, dy, dz, segL); if (hd) hits.push({ t0: hd.t, t1: hd.t + 0.05, kind: 'drop', q: hd.q }); }
  hits.sort((p, q) => p.t0 - q.t0);
  // 機関砲の榴弾（装甲車）: 最初に当たった物で爆発して止まる（撃った人の体は抜ける。守られている敵の体も）
  if (b.shell) {
    const h = hits.find(q => { if (q.t0 > segL) return false; if (q.kind !== 'actor') return true; if (q.a.id === b.owner || !q.a.alive) return false; if (!passThru(S, q.a, b.team)) return true; blockedHit(S, q.a, S.byId[b.owner], ev); return false; });
    if (h) { shellHit(S, b, h, b.x + dx * h.t0, b.y + dy * h.t0, b.z + dz * h.t0, ev, w); return false; }
  }
  for (const h of hits) {
    if (h.t0 > segL) break;
    const hx = b.x + dx * h.t0, hy = b.y + dy * h.t0, hz = b.z + dz * h.t0;
    if (h.a && passThru(S, h.a, b.team)) { if (h.kind === 'actor') blockedHit(S, h.a, S.byId[b.owner], ev); continue; } // 守られている敵の体と盾は抜ける（war/base.js）
    if (h.kind === 'veh') {
      // 窓（防弾ガラス）: 弾は止まり、ひびが進む（12-04 03:41）。割れる 1 発は余った勢いの分だけ中へ抜ける（12-10 18:51）
      if (h.glass != null) {
        ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: h.nx, ny: h.ny, nz: h.nz, m: M.GLASS, k: 'vglass', pen: false, o: b.owner, w: b.wid });
        if (b.less) return false;
        const left = glassHit(S, h.v, h.glass, b.cal, ev, hx, hy, hz);
        if (left > 0.05) { b.k = (b.k || 1) * left; b.pen *= left; continue; }
        return false;
      }
      ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: h.nx, ny: h.ny, nz: h.nz, m: M.METAL, k: 'veh', pen: false, o: b.owner, w: b.wid });
      if (!b.less) { const g = w.war ? warGun(b.wid) : null; bulletVeh(S, h.v, (g ? g.dmg : 30) * (b.k || 1), b.owner, ev, b.cal, hx, hz); }
      // 12.7mm は軽い車（LUV・AMV・バギー）の車体を抜ける（推測）: 威力 6 割で中へ（中の人に当たる）。装甲車・戦車は抜けない
      const VD = VEH[h.v.type];
      if (b.cal === '50bmg' && b.penV == null && !VD.apc && !VD.tank && !b.less) { b.penV = h.v.id; b.k = (b.k || 1) * 0.6; continue; }
      return false;
    }
    if (h.kind === 'air') { ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: -dx, ny: -dy, nz: -dz, m: M.METAL, k: 'air', pen: false, o: b.owner, w: b.wid }); if (!b.less) damageAir(S, h.p, (AIR_BULLET[b.cal] ?? 2.5) * (b.k || 1), h.part, b.owner, ev, hx, hy, hz); return false; }
    if (h.kind === 'drop') { ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: -dx, ny: -dy, nz: -dz, m: M.WOOD, k: 'drop', pen: false, o: b.owner, w: b.wid }); if (!b.less) damageDrop(S, w, h.q, (DROP_BULLET[b.cal] ?? 3) * (b.k || 1), b.owner, ev); return false; }
    // 撃たれた C4: 次のステップで爆発。爆発は撃った人の物（敵の C4 を撃てば、そばの敵が傷つく。推測）
    if (h.kind === 'abox') { ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: -dx, ny: -dy, nz: -dz, m: M.METAL, k: 'rally', pen: false, o: b.owner, w: b.wid }); if (!b.less) hitAmmo(S, h.q, AMMOBOX.bullet, b.owner, ev, hx, hy, hz); return false; }
    if (h.kind === 'c4') { if (!b.less) { h.n.t = h.n.fuse; h.n.by = b.owner; h.n.team = b.team; } ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: -dx, ny: -dy, nz: -dz, m: M.METAL, k: 'mine', pen: false, o: b.owner, w: b.wid }); return false; }
    if (h.kind === 'mine') { shootMine(S, h.m, b); ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: -dx, ny: -dy, nz: -dz, m: M.METAL, k: 'mine', pen: false, o: b.owner, w: b.wid }); return false; }
    if (h.kind === 'rally') { ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: -dx, ny: -dy, nz: -dz, m: M.METAL, k: 'rally', pen: false, o: b.owner, w: b.wid }); hitRally(S, h.r, RALLY.bullet, b.owner, ev, hx, hy, hz); return false; }
    if (h.kind === 'cam') { breakCamAt(S, h.i, b.owner, ev, hx, hy, hz); b.pen -= 40; b.k = Math.max(0.05, b.pen / b.pen0); if (b.pen <= 0) return false; continue; }
    if (h.kind === 'shield') {
      const a = h.a, sf = a._shieldF;
      const am = AMMO[b.cal] && AMMO[b.cal][b.am];
      if (!b.less && am && am.apen > SHIELD.prot) {
        // 抜ける（7.62×51mmの徹甲弾）
        ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: sf.f[0], ny: sf.f[1], nz: sf.f[2], m: M.METAL, k: 'shield', pen: true, o: b.owner, w: b.wid });
        b.pen -= 450; b.k = Math.max(0.05, b.pen / b.pen0);
        if (b.pen <= 0) return false;
        continue;
      }
      ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: sf.f[0], ny: sf.f[1], nz: sf.f[2], m: M.METAL, k: 'shield', pen: false, o: b.owner, w: b.wid });
      ev.push({ e: 'shieldhit', id: a.id, by: b.owner, x: hx, y: hy, z: hz, less: b.less ? 1 : 0 });
      a.flinch = Math.max(a.flinch || 0, b.less ? 0.08 : 0.2);
      return false;
    }
    if (h.kind === 'actor') {
      const a = h.a;
      if (a.alive || a.dead) {
        const dist = b.dist + h.t0;
        applyBulletHit(S, w, a, b, h.part, hx, hy, hz, dx, dy, dz, dist, ev);
        if (b.less) return false;
        b.pen -= BODY_PEN;
        b.k = Math.max(0, b.pen / b.pen0);
        if (b.pen <= 0) { return false; }
        b.skip = a.id;
      }
      continue;
    }
    const mat = MATS[h.mat];
    if (!mat) continue;
    if (h.kind === 'edge') return false;
    // 大規模戦の窓ガラス: 当たると割れて、弾はそのまま通る（少し弱まる）
    if (w.war && h.kind === 'box' && h.mat === M.GLASS) { const gb = w.boxes[h.id]; if (gb && gb.kind === 'glass') shatter(S, w, gb, ev, hx, hy, hz); b.pen -= 30; b.k = Math.max(0.05, b.pen / b.pen0); if (b.pen <= 0) return false; continue; }
    // 割れる物
    if (h.mat === M.GLASS) {
      // 同じ弾がもう割った板（1枚ぜんぶ割れる）は素通り
      if (h.k != null && w.blocks[h.k * 4 + (h.q | 0)] !== M.GLASS) continue;
      breakGlass(S, w, h, ev); b.pen -= 30; b.k = Math.max(0.05, b.pen / b.pen0); continue;
    }
    if (h.mat === M.GLASSBROKEN) continue;
    // 止めてある車（大規模戦）: 弾は薄い鉄板を抜けるだけで傷は 4 分の 1（war/destruct.js の carDamage）
    if (w.war && h.kind === 'box' && w.boxes[h.id] && w.boxes[h.id].car != null && !b.less) carDamage(S, w, w.boxes[h.id].car, (warGun(b.wid) ? warGun(b.wid).dmg : 30) * 0.25 * b.k, b.owner, ev, hx, hy, hz);
    if (h.kind === 'bar') hitBar(S, w, h.bar, h.pc, b.pellet ? 2 : 1, ev, { x: hx, y: hy, z: hz, by: b.owner });
    if (h.kind === 'block' && mat.hp > 0 && b.pellet && b.dist < 6) { damageBlock(S, w, h.k, h.q, 8, ev); }
    // 大規模戦: れんが・木・石膏の壁は、弾でも少しずつ崩れる
    if (w.war && h.kind === 'box' && !b.less) wallShot(S, w, h, hx, hy, hz, b, ev);
    const thick = Math.min(1.5, Math.max(0.01, h.t1 - h.t0));
    const cost = h.kind === 'slab' || h.kind === 'stair' ? 1e9 : mat.pen * thick;
    const stop = b.less || cost >= b.pen;
    ev.push({ e: 'imp', x: hx, y: hy, z: hz, nx: h.nx || 0, ny: h.ny || 0, nz: h.nz || 0, m: h.mat, k: h.kind, pen: !stop, o: b.owner, w: b.wid });
    if (stop) {
      // 跳ね返りは小さい音だけ
      return false;
    }
    b.pen -= cost;
    b.k = Math.max(0.05, b.pen / b.pen0);
    // 出口
    ev.push({ e: 'imp', x: b.x + dx * h.t1, y: b.y + dy * h.t1, z: b.z + dz * h.t1, nx: dx, ny: dy, nz: dz, m: h.mat, k: h.kind, exit: 1, o: b.owner });
  }
  b.x += dx * segL; b.y += dy * segL; b.z += dz * segL;
  b.vy -= G * dt; b.dist += segL;
  return true;
}

// 弾で壁が崩れる（11-20）: 当たった所（0.75m の升目）に弾の強さをためて、決まった量で 0.7m 四方の穴。
//  強さ: 5.56mm 1・7.62×51 約 1.8・拳銃 約 0.3〜0.5・散弾は 1 粒 0.35 倍。崩れるまで: れんが 60・木 18・石膏 10（数は推測）。
//  コンクリート・鉄・土のうは弾では崩れない（爆発物・ハンマー）
const WALL_HP = { [M.BRICK]: 60, [M.WOOD]: 18, [M.DRYWALL]: 10 };
export function wallShot(S, w, h, hx, hy, hz, b, ev) {
  const bx = w.boxes[h.id]; if (!bx || !bx.alive || bx.kind !== 'wall') return;
  const hp = WALL_HP[bx.mat]; if (!hp) return;
  const k = Math.min(3, Math.max(0.15, (b.pen0 || 700) / 700)) * (b.pellet ? 0.35 : 1);
  const D = w._bdmg || (w._bdmg = new Map());
  const key = Math.floor(hx / 0.75) + ',' + Math.floor(hy / 0.75) + ',' + Math.floor(hz / 0.75);
  const v = (D.get(key) || 0) + k;
  if (v < hp) { D.set(key, v); return; }
  D.delete(key);
  const o = { w: 0.7, h: 0.7, floor: 0.7, only: bx.id };
  const ks = carve(w, hx, hy, hz, 0.35, o);
  if (ks.length) { (S.carves || (S.carves = [])).push([hx, hy, hz, 0.35, 3]); w._carveN = (w._carveN || 0) + 1; ev.push({ e: 'carve', x: hx, y: hy, z: hz, r: 0.35, ks, cn: w._carveN, shot: 1, o }); }
}
// 盾の板（中心 p、前 f、上 u、左 l）と線の交わり。前から当たったときだけ
function rayShield(ox, oy, oz, dx, dy, dz, maxT, sf) {
  const n = sf.f, den = dx * n[0] + dy * n[1] + dz * n[2];
  if (den > -1e-4) return -1;
  const t = ((sf.p[0] - ox) * n[0] + (sf.p[1] - oy) * n[1] + (sf.p[2] - oz) * n[2]) / den;
  if (t < 0 || t > maxT) return -1;
  const px = ox + dx * t - sf.p[0], py = oy + dy * t - sf.p[1], pz = oz + dz * t - sf.p[2];
  if (Math.abs(px * sf.l[0] + py * sf.l[1] + pz * sf.l[2]) > SHIELD.hw) return -1;
  if (Math.abs(px * sf.u[0] + py * sf.u[1] + pz * sf.u[2]) > SHIELD.hh) return -1;
  return t;
}
function raySphere(ox, oy, oz, dx, dy, dz, maxT, cx, cy, cz, r) {
  const lx = ox - cx, ly = oy - cy, lz = oz - cz;
  const bq = lx * dx + ly * dy + lz * dz, cq = lx * lx + ly * ly + lz * lz - r * r;
  const h = bq * bq - cq; if (h < 0) return -1;
  const t = -bq - Math.sqrt(h); return t >= 0 && t <= maxT ? t : -1;
}

export function breakGlass(S, w, h, ev) {
  const k = h.k, q = h.q;
  if (k == null) return false;
  // 同じ窓のガラスは1枚ぜんぶ割れる（窓は左右に続くマスまで、ガラスの壁は1.5mの板）
  const ks = [];
  for (const kk of glassPane(w, k)) {
    const b = kk * 4;
    let any = false;
    for (let qq = 0; qq < 4; qq++) if (w.blocks[b + qq] === M.GLASS) { w.blocks[b + qq] = M.GLASSBROKEN; any = true; }
    if (any) { S.bdiff[kk] = 1; ks.push(kk); }
  }
  if (ks.length) {
    const WD = w.W * w.D, L = Math.floor(k / WD), r = k % WD;
    ev.push({ e: 'glass', k, ks, x: h.x, q, by: h.by ?? -1, px: (r % w.W + 0.5) * CS, py: L * LH + 1.2, pz: (Math.floor(r / w.W) + 0.5) * CS });
  }
  return ks.length > 0;
}

// 壁のブロックを傷める（散弾・爆発）。壊れたら穴になる
export function damageBlock(S, w, k, q, dmg, ev) {
  const bi = k * 4 + q;
  const m = w.blocks[bi];
  if (!m || !MATS[m] || !MATS[m].hp) return false;
  if (S.reinf && S.reinf[k]) return false;
  const hp = w.bhp[bi] - dmg;
  if (hp > 0) { w.bhp[bi] = hp; return false; }
  w.blocks[bi] = 0; w.bhp[bi] = 0;
  S.bdiff[k] = 1;
  ev.push({ e: 'block', k, q, m });
  return true;
}

// ---- ダメージ ----
// 部位が防具に覆われているか: 胸は前と後ろ（撃たれた向き）、重いベストは腹と脇も
function plateSide(a, dx, dz) {
  // 弾の向きと体の前の内積: 正なら後ろから
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  return dx * fx + dz * fz > 0 ? 'back' : 'front';
}

export function applyBulletHit(S, w, a, b, part, hx, hy, hz, dx, dy, dz, dist, ev) {
  const shooter = S.byId[b.owner];
  const W = WEAPONS[b.wid];
  if (part === 'drone') { killDrone(S, a, b.owner, ev); return; }
  if (a.dead) { if (!S.war) ev.push({ e: 'blood', x: hx, y: hy, z: hz, dx, dy, dz, n: 1, id: a.id }); return; }
  if (S.war) return applyWar(S, w, a, b, shooter, W, part, hx, hy, hz, dx, dy, dz, dist, ev);
  if (S.pvp) return applyPvP(S, w, a, b, shooter, W, part, hx, hy, hz, dx, dy, dz, dist, ev);
  return applyPvE(S, w, a, b, shooter, W, part, hx, hy, hz, dx, dy, dz, dist, ev);
}

function applyPvE(S, w, a, b, shooter, W, part, hx, hy, hz, dx, dy, dz, dist, ev) {
  const am = AMMO[b.cal][b.am];
  // 交戦規定の判定は、撃たれる前の状態で（この弾で倒れたことを「倒れている人を撃った」にしない）
  const pre = { down: a.down || !a.alive, dead: !a.alive, cuffed: a.cuffed, comply: a.comply, armed: !!(a.inv.w[0] || a.inv.w[1]) };
  const rnd = (k) => hrand(a.id, S.t, k + (b.owner << 4));
  // 非致死
  if (am.less) {
    const L = am.less;
    if (L.tase) {
      const range = W.range || 7.6;
      if (dist <= range) { a.tased = L.tase; a.stun = Math.max(a.stun, L.tase); ev.push({ e: 'tase', id: a.id, by: b.owner }); harm(S, a, shooter, 'less', 0, part, ev, pre); }
      return;
    }
    let st = L.stun;
    if (part === 'head') st *= 1.6;
    a.stun = Math.max(a.stun, st);
    if (a.ai) a.ai.morale = Math.max(0, (a.ai.morale ?? 0.5) - L.morale);
    if (L.gas) S.clouds.push({ x: hx, y: hy, z: hz, r: 0.9, t: 3.5, type: 'pepper', max: 1.2 });
    let d = am.dmg * (part === 'head' ? (dist < 3 ? 6 : 2.5) : 1);
    if (d > 0) hurt(S, w, a, d, part, shooter, b, dx, dz, ev, 'less');
    ev.push({ e: 'hit', id: a.id, by: b.owner, part, d, less: 1, x: hx, y: hy, z: hz });
    harm(S, a, shooter, 'less', d, part, ev, pre);
    return;
  }
  let d = am.dmg * b.k;
  let blocked = false, pen = true;
  const ar = a.armor;
  // 部位の倍率
  if (part === 'head') {
    // 顔か頭の上・後ろか
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    const face = (-dx * fx - dz * fz) > 0.45 && dy > -0.6;
    if (face && ar.face > 0) { ar.face--; if (rnd(1) < 0.33 || am.apen < 3) { blocked = true; d *= 0.08; ev.push({ e: 'rico', id: a.id, x: hx, y: hy, z: hz }); } }
    else if (!face && ar.helm > 0) { ar.helm--; blocked = true; d *= 0.06; if (rnd(2) < (HELMET[ar.helmet] || HELMET.none).rico) d = 0; ev.push({ e: 'rico', id: a.id, x: hx, y: hy, z: hz }); }
    if (!blocked) d *= am.head;
  } else if (part === 'neck') d *= 1.4;
  else if (part === 'arm' || part === 'leg') d *= am.limb;
  else {
    // 胴: 防具
    const cov = { none: [], light: ['chest'], heavy: ['chest', 'belly', 'pelvis'] }[ar.vest] || [];
    if (cov.includes(part)) {
      const P = PLATE[ar.plate];
      const side = plateSide(a, dx, dz);
      if (am.apen > P.prot) { d *= 0.85; }
      else {
        pen = false;
        const key = side === 'back' ? 'pb' : 'pf';
        if (P.hits > 0 && ar[key] > 0) { ar[key]--; d *= 0; blocked = true; ev.push({ e: 'plate', id: a.id, left: ar[key], side, x: hx, y: hy, z: hz }); }
        else d *= 1 - (P.hits > 0 ? P.after : P.red);
        if (P.spall && rnd(3) < 0.25) { d += 4; }
      }
    }
  }
  // 容疑者 → 隊員（人）の1発の上限
  if (shooter && shooter.kind === 'sus' && a.kind === 'swat' && a.pid != null) d = Math.min(d, S.rules.cap || 44);
  // 怯み（容疑者と市民だけ）
  if (a.kind !== 'swat' && a.ai) { a.ai.stagger = Math.max(a.ai.stagger || 0, blocked ? 0.7 : 0.45); if (a.ai.morale != null) a.ai.morale -= blocked ? 0.15 : 0.08; }
  // 負傷と出血（隊員と、撃たれて生き残った人）
  if (d > 0 && !blocked) {
    if (part === 'arm') a.inj.arm = 1;
    if (part === 'leg') a.inj.leg = Math.min(4, a.inj.leg + 1);
    if (pen && (part === 'arm' || part === 'leg' || part === 'belly' || part === 'chest' || part === 'pelvis') && rnd(4) < 0.28) a.bleed = Math.max(a.bleed, 1.9);
  }
  if (d > 0) ev.push({ e: 'blood', x: hx, y: hy, z: hz, dx, dy, dz, n: Math.min(4, 1 + d / 30), id: a.id });
  // エイムパンチ（受けたダメージで決まる）
  a.flinch = Math.max(a.flinch, Math.min(1, 1 - Math.exp(-d / 30)));
  ev.push({ e: 'hit', id: a.id, by: b.owner, part, d, blocked, x: hx, y: hy, z: hz });
  if (d > 0) hurt(S, w, a, d, part, shooter, b, dx, dz, ev, 'bullet');
  harm(S, a, shooter, 'gun', d, part, ev, pre);
}

// 体力を減らし、倒れる・死ぬを決める
export function hurt(S, w, a, d, part, shooter, b, dx, dz, ev, kind) {
  if (!a.alive) return;
  a.hp -= d;
  if (shooter) { a.dmgBy[shooter.id] = (a.dmgBy[shooter.id] || 0) + d; shooter.stats.dmg += d; if (shooter.id !== a.id) shooter.stats.hi++; }
  a.lastHit = { by: shooter ? shooter.id : -1, t: S.t, part, kind };
  if (a.hp > 0) return;
  // 倒れる向き: 弾の向き（もう倒れている人は、倒れた向きのまま）
  if (!a.down) a.fallYaw = Math.atan2(dx || 0, dz || 1) - a.yaw + (hrand(a.id, S.t, 9) - 0.5) * 0.8;
  const vital = part === 'head' || part === 'neck';
  if (a.kind === 'swat' && a.pid == null && !S.pvp) {
    // AI隊員: 行動不能（作戦の残りは動けない）
    a.hp = 0; downActor(S, a, shooter, ev, true);
    return;
  }
  if ((a.kind === 'sus' || a.kind === 'civ') && !vital && a.hp > -45 && kind !== 'blast' && hrand(a.id, S.t, 11) < 0.55) {
    // 容疑者・市民: 行動不能（まだ生きている。放っておくと出血で死ぬことがある）
    a.hp = 1; downActor(S, a, shooter, ev, false);
    return;
  }
  killActor(S, a, shooter, ev, kind, part);
}

export function downActor(S, a, by, ev, permanent) {
  if (a.down) return;
  a.down = true; a.downT = 0; a.stateT = 0; a.comply = 0; a.adsOn = false; a.ads = 0; a.crawlK = 0;
  a.bleedOut = permanent ? 0 : 45 + hrand(a.id, S.t, 3) * 90;
  dropWeapon(S, a, ev);
  ev.push({ e: 'down', id: a.id, by: by ? by.id : -1 });
}

export function killActor(S, a, by, ev, kind = 'bullet', part = '') {
  if (a.dead) return;
  // 倒れていた人（ダウン・行動不能）はそのまま横たわった姿で死ぬ（11-26: 前は a.down を先に消してから見ていて、
  //  倒れる時間が 0 に戻り、死体が一度起き上がってから倒れ直していた）
  const wasDown = a.down;
  a.crumple = null; // テイクダウンの崩れた形（takedown.js が死なせたあとに入れ直す）
  a.alive = false; a.dead = true; a.down = false; a.stateT = wasDown ? a.stateT : 0; a.comply = 0; a.hp = Math.min(0, a.hp);
  a.vx = a.vz = 0; if (a.act && a.act.k === 'restrain') { const b = S.byId[a.act.id]; if (b) { b.cuffBy = null; b.cuffYaw = null; b.cuffK = 0; } } a.act = null; a.ads = 0; a.dbno = 0;
  dropWeapon(S, a, ev);
  // 大規模戦: 死ぬと自分の C4 は消える（12-04 15:25「死ぬ前に貼った c4 を再出撃後に起爆は強すぎだからなしで。…c4 は死んだら消そう」）。
  //  クレイモア・地雷・弾薬箱・ビーコンは残る。倒れている間（起こしてもらえる間）は残る
  if (S.war && S.nades && S.nades.length) for (let i = S.nades.length - 1; i >= 0; i--) { const n = S.nades[i]; if (n.type === 'c4' && n.by === a.id) { S.nades.splice(i, 1); ev.push({ e: 'c4', id: a.id, k: 'gone', x: n.x, y: n.y, z: n.z }); } }
  const killer = by && by.id !== a.id ? by : (a.lastHit && S.byId[a.lastHit.by]);
  const assists = [];
  for (const [id, dmg] of Object.entries(a.dmgBy)) { if (killer && +id === killer.id) continue; if (dmg >= 30 && S.byId[id]) assists.push(+id); }
  ev.push({ e: 'kill', id: a.id, by: killer ? killer.id : -1, kind, part, as: assists, hs: part === 'head', src: a.lastHit ? a.lastHit.w || null : null });
}

export function dropWeapon(S, a, ev) {
  // 隊員の銃は落とさない。対戦では誰も落とさない（復活のたびに床に銃が増え続けた。R6 と同じく落とさない）
  if (S.pvp || a.kind === 'swat') return;
  const wi = a.ws && a.ws.slot >= 0 ? a.inv.w[a.ws.slot] : null;
  const list = a.kind === 'sus' ? a.inv.w.filter(Boolean) : (wi ? [wi] : []);
  for (const x of list) {
    if (x.dropped) continue;
    x.dropped = true;
    S.items.push({ id: S.nextItem++, kind: 'weapon', wid: x.id, x: a.x + (hrand(a.id, S.t, 5) - 0.5) * 0.6, y: a.y + 0.03, z: a.z + (hrand(a.id, S.t, 6) - 0.5) * 0.6, yaw: hrand(a.id, S.t, 7) * 6.28, ev: a.kind === 'sus', from: a.id, w: x });
  }
  if (a.kind === 'sus' || a.kind === 'civ') { a.inv.w = [null, null]; a.ws.slot = -1; }
  ev.push({ e: 'drop', id: a.id });
}

// ---- 近接
// 押して 0.16 秒で当たり、0.6 秒で次を振れる。届くのは目から 1.35m。
// 対戦: 胴に 50（3回で倒れる）と大きなよろめき。作戦: 容疑者・市民は 18 と 2.2 秒の怯み（拘束できる）、士気が下がる。
//   従っている人・市民を殴ると交戦規定の違反（非致死の力）。味方はよろめくだけ
export const MELEE = { hit: 0.16, dur: 0.6, reach: 1.35, pvp: 50, pve: 18 };
const _rcM = { out: [], seenProp: new Set(), seenDoor: new Set(), barSolid: true }; // バリケードは穴の所を殴っても板に当たる（残っている段を落とす）
export function startMelee(S, w, a, ev) {
  if (!a.alive || a.down || a.cuffed || a.comply || a.act || a.melee || a.vault || a.peek || a.isDrone) return false;
  const ws = a.ws;
  // 大規模戦: 近接武器（data/melee.js）。銃を持っていれば 1 回振って戻る（quick。戻す分 0.15 秒長い）。乗り物の中・持ち替えの途中は振れない
  const mk = S.war && a.inv && a.inv.mel && MELEE_W[a.inv.mel] ? a.inv.mel : null;
  if (mk) {
    if (a.veh || ws.st === 'holster' || (ws.st === 'draw' && ws.slot === MELEE_SLOT)) return false;
    if (ws.st === 'reload' || ws.st === 'shell' || ws.st === 'pump' || ws.st === 'consol') { ws.st = 'ready'; ws.t = 0; ws.rk = null; }
    const M = MELEE_W[mk], quick = ws.slot !== MELEE_SLOT;
    a.melee = { t: 0, hit: false, k: mk, quick, dur: M.dur + (quick ? 0.15 : 0) };
    a.gest = { k: 'swing', t: 0, dur: M.dur, tgt: null, cut: M.cut };
    ev.push({ e: 'melee', id: a.id, k: mk, quick });
    return true;
  }
  if (ws.st === 'reload' || ws.st === 'shell' || ws.st === 'pump') { ws.st = 'ready'; ws.t = 0; } // 近接はリロードを止める（弾は入らない）
  a.melee = { t: 0, hit: false };
  const eye = eyeOf(S, a), cp = Math.cos(a.pitch);
  a.gest = { k: 'push', t: 0, dur: 0.42, tgt: [eye[0] + Math.sin(a.yaw) * cp * 0.75, eye[1] + Math.sin(a.pitch) * 0.75 - 0.15, eye[2] + Math.cos(a.yaw) * cp * 0.75] };
  ev.push({ e: 'melee', id: a.id });
  return true;
}
export function stepMelee(S, w, a, dt, ev) {
  const m = a.melee;
  if (!m) return;
  if (!a.alive || a.down || a.cuffed) { a.melee = null; return; }
  m.t += dt;
  if (m.k) { const M = MELEE_W[m.k]; if (!m.hit && m.t >= M.hitAt) { m.hit = true; meleeHitWar(S, w, a, M, ev); } if (m.t >= m.dur) a.melee = null; return; }
  if (!m.hit && m.t >= MELEE.hit) { m.hit = true; meleeHit(S, w, a, ev); }
  if (m.t >= MELEE.dur) a.melee = null;
}
// 近接武器の当たり（大規模戦）: 目から振りの向きへ 3 本（真ん中と左右 arc）。人は体の当たりを 0.1m 太らせる。間に壁があれば壁に当たる。
//  傷: 体力 100 へ dmg（ナイフ 55・マチェーテ 70・トマホーク 75・シャベル 80・戦斧 110）。後ろから（相手の後ろ 110° の中）か、伏せた・倒れた相手は一撃（テイクダウン）。
//  味方は傷つけない。壁: 板・石膏・布の壁は wall の強さで叩いた回数を数え、大ハンマーと同じ回数で穴（刃物でコンクリートは割れない）。ガラスは割れる
const _rcW = { out: [], seenProp: new Set(), seenDoor: new Set(), barSolid: true };
const M_GLASSB = M.GLASSBROKEN, M_WOOD = M.WOOD, M_DRY = M.DRYWALL, M_FAB = M.FABRIC, M_GLASS = M.GLASS, M_METAL = M.METAL;
// 振ったら当たる人（壁の向こうは除く）。meleeHitWar と、ボタンの「テイクダウンできる」表示（meleeTakeable）が同じ選び方を使う
function meleePick(S, w, a, M) {
  const eye = eyeOf(S, a), cp = Math.cos(a.pitch), R = M.reach, sp = Math.sin(a.pitch);
  let best = null;
  for (const off of [0, -M.arc, M.arc]) {
    const yy = a.yaw + off, dx = Math.sin(yy) * cp, dz = Math.cos(yy) * cp;
    for (const b of S.actors) {
      if (b === a || !b.alive || b.isDrone) continue;
      if (Math.hypot(b.x - a.x, b.z - a.z) > R + 1 || Math.abs(b.y - a.y) > 2.2) continue;
      for (const c of capsOf(S, b)) {
        const t = rayCapsule(eye[0], eye[1], eye[2], dx, sp, dz, R, c.a, c.b, c.r + 0.1);
        if (t < 0) continue;
        const sc = t + Math.abs(off) * 1.5; // 真ん中の線を優先
        if (!best || sc < best.sc) best = { b, t, part: c.part, dx, dz, sc };
      }
    }
  }
  // 足元に伏せた・倒れた相手: 下を向いて振れば、かがんで届く（立ったままの目からの線は地面まで届かない。遊びやすさのため）
  if (!best && a.pitch < -0.25) for (const b of S.actors) {
    if (b === a || !b.alive || b.isDrone || !(b.st > 1.5 || b.down)) continue;
    const vx = b.x - a.x, vz = b.z - a.z, d = Math.hypot(vx, vz);
    if (d > R * 0.9 || Math.abs(b.y - a.y) > 1 || d < 0.05) continue;
    const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(vx, vz) - a.yaw), Math.cos(Math.atan2(vx, vz) - a.yaw)));
    if (ang > M.arc + 0.35) continue;
    const t = Math.hypot(d, eye[1] - (b.y + 0.25));
    if (!best || t < best.t) best = { b, t, part: 'chest', dx: vx / d * cp, dz: vz / d * cp, sc: t, low: true };
  }
  // 間の壁（人へ向かう線で調べる）
  if (best) {
    const ry = best.low ? (best.b.y + 0.25 - eye[1]) / best.t : sp, rh = best.low ? Math.sqrt(Math.max(0, 1 - ry * ry)) / (cp || 1) : 1;
    const hs = raycast(w, eye[0], eye[1], eye[2], best.dx * rh, ry, best.dz * rh, best.t, S.doors, _rcW);
    if (hs.some(h => !(h.kind === 'slab' && h.ny > 0.5) && h.kind !== 'ground' && h.mat !== M_GLASSB && h.t0 < best.t - 0.05)) best = null;
  }
  return best;
}
// 後ろから（武器ごとの広さ）か、伏せた・倒れた相手
export function isTakeFrom(a, b, M) {
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), vx = a.x - b.x, vz = a.z - b.z, l = Math.hypot(vx, vz) || 1, face = (fx * vx + fz * vz) / l;
  return face < (M.take ?? BACKSTAB) || b.st > 1.5 || !!b.down;
}
// 今振ればテイクダウンになる相手（近接のボタンの表示。12-07 15:16「テイクダウン可能な時は近接アイコンが変わるように」）
export function meleeTakeable(S, w, a) {
  if (!S.war || !a.alive || a.down || a.veh || !a.inv || !a.inv.mel) return null;
  const M = MELEE_W[a.inv.mel]; if (!M) return null;
  const best = meleePick(S, w, a, M);
  if (!best || best.b.team === a.team || best.b.spawnProt > 0 || !isTakeFrom(a, best.b, M)) return null;
  return best.b;
}
function meleeHitWar(S, w, a, M, ev) {
  const eye = eyeOf(S, a), cp = Math.cos(a.pitch), R = M.reach, sp = Math.sin(a.pitch);
  const best = meleePick(S, w, a, M);
  const dx = Math.sin(a.yaw) * cp, dz = Math.cos(a.yaw) * cp;
  if (best) {
    const b = best.b, x = eye[0] + best.dx * best.t, y = eye[1] + sp * best.t, z = eye[2] + best.dz * best.t;
    if (b.team === a.team && !S.rules.ff) { ev.push({ e: 'meleehit', id: a.id, k: 'friend', tgt: b.id, x, y, z, c: M.cut }); return; }
    if (b.spawnProt > 0) { ev.push({ e: 'meleehit', id: a.id, k: 'body', tgt: b.id, x, y, z, c: M.cut }); blockedHit(S, b, a, ev); return; }
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), vx = a.x - b.x, vz = a.z - b.z, l = Math.hypot(vx, vz) || 1, face = (fx * vx + fz * vz) / l;
    // 受け流し: 相手も近接武器で、こちらを向いて、ほぼ同時に振っている
    const bm = b.melee && b.melee.k ? b.melee : null, am = a.melee;
    if (bm && am && face > PARRY.face && !bm.parried && Math.abs((bm.t - MELEE_W[bm.k].hitAt) - (am.t - M.hitAt)) < PARRY.dt) {
      bm.parried = am.parried = true; bm.hit = true;
      a.stun = Math.max(a.stun, PARRY.stun); b.stun = Math.max(b.stun, PARRY.stun);
      a.vx = (a.vx || 0) - best.dx * 1.5; a.vz = (a.vz || 0) - best.dz * 1.5; b.vx = (b.vx || 0) + best.dx * 1.5; b.vz = (b.vz || 0) + best.dz * 1.5;
      ev.push({ e: 'meleehit', id: a.id, k: 'parry', tgt: b.id, x, y, z, c: M.cut });
      return;
    }
    const take = isTakeFrom(a, b, M);
    // テイクダウン（takedown.js）: 組みついて決める動き。入る所がなければ（壁ぎわ）、その場で一撃
    if (take && startTakedown(S, w, a, b, M, ev)) return;
    // とどめ（組みつけない時）: 振った手を 0.4 秒長く残す
    if (take && am) { am.take = true; am.dur = Math.max(am.dur, am.t + 0.4); }
    const d = take ? Math.max(999, b.hp + 200) : M.dmg;
    b.flinch = Math.max(b.flinch || 0, 0.8); b.stun = Math.max(b.stun, take ? 0 : 0.3);
    b.vx = (b.vx || 0) + best.dx * 1.2; b.vz = (b.vz || 0) + best.dz * 1.2;
    ev.push({ e: 'meleehit', id: a.id, k: take ? 'take' : 'body', tgt: b.id, x, y, z, c: M.cut, w: a.inv.mel });
    ev.push({ e: 'hit', id: b.id, by: a.id, part: best.part === 'head' ? 'head' : 'chest', d: Math.min(d, b.hp + (b.down ? 20 : 0)), x, y, z, hs: false, melee: 1 });
    b.lastMel = a.inv.mel;
    pvpDamage(S, b, d, a, 'chest', best.dx, best.dz, ev, 'melee', a.inv && a.inv.mel);
    return;
  }
  // 物
  let wh = null;
  for (const h of raycast(w, eye[0], eye[1], eye[2], dx, sp, dz, R, S.doors, _rcW)) { if (h.kind === 'slab' && h.ny > 0.5) continue; if (h.mat === M_GLASSB) continue; wh = h; break; }
  // 乗り物（12-10 18:50「近接で乗り物のガラス割れないよ」）: 窓は叩くと耐久が減って割れる（武器が重いほど多く: ナイフ 0.9・なた 1.3・
  //  トマホーク 1.5・シャベル 2.0・戦斧 3.6。弾でひびの入った窓ほど脆い）。車体は鉄を叩く音だけ
  if (S.veh && S.veh.length) {
    const hv = rayVeh(S, eye[0], eye[1], eye[2], dx, sp, dz, R, a.veh ? a.veh.id : -1);
    if (hv && (!wh || hv.t < wh.t0)) {
      const x = eye[0] + dx * hv.t, y = eye[1] + sp * hv.t, z = eye[2] + dz * hv.t;
      if (hv.glass != null) {
        ev.push({ e: 'meleehit', id: a.id, k: 'wall', m: M_GLASS, x, y, z, nx: hv.nx, ny: hv.ny, nz: hv.nz, c: M.cut });
        const g0 = hv.v.gl ? hv.v.gl[hv.glass] || 0 : 0;
        glassHit(S, hv.v, hv.glass, null, ev, x, y, z, (0.5 + 1.4 * (M.kg || 0.5)) * (1 + 0.8 * g0 / VGLASS.hp));
      } else ev.push({ e: 'meleehit', id: a.id, k: 'wall', m: M_METAL, x, y, z, nx: hv.nx, ny: hv.ny, nz: hv.nz, c: M.cut });
      return;
    }
  }
  if (!wh) { if (meleeDeps(S, w, a, eye, dx, sp, dz, R, ev)) { ev.push({ e: 'meleehit', id: a.id, k: 'wire', c: M.cut }); return; } ev.push({ e: 'meleehit', id: a.id, k: 'air', c: M.cut }); return; }
  const x = eye[0] + dx * wh.t0, y = eye[1] + sp * wh.t0, z = eye[2] + dz * wh.t0;
  ev.push({ e: 'meleehit', id: a.id, k: wh.kind === 'door' ? 'door' : 'wall', m: wh.mat, x, y, z, nx: wh.nx, ny: wh.ny, nz: wh.nz, c: M.cut });
  if (wh.kind === 'door') { ev.push({ e: 'door', d: wh.id, k: 'knock', id: a.id, loud: 0.45 }); return; }
  if (wh.kind === 'bar') { bashBar(S, w, wh.bar, y, ev, a.id); return; }
  if (w.war && wh.kind === 'box' && wh.mat === M_GLASS) { const gb = w.boxes[wh.id]; if (gb && gb.kind === 'glass') shatter(S, w, gb, ev, x, y, z); return; }
  if (w.war && M.wall > 0 && wh.kind === 'box') {
    const b = w.boxes[wh.id];
    if (b && b.alive && (b.kind === 'wall' || b.kind === 'floor') && (b.mat === M_WOOD || b.mat === M_DRY || b.mat === M_FAB)) {
      b.ham = (b.ham || 0) + M.wall;
      if (b.ham >= GEAR.hammer.soft) {
        const o = { force: true, w: 1.0, h: 1.2, floor: 1.0, only: b.id }, cx = x + dx * 0.05, cz = z + dz * 0.05;
        const ks = carve(w, cx, y, cz, 0.35, o);
        if (ks.length) { (S.carves || (S.carves = [])).push([cx, y, cz, 0.35, 1]); w._carveN = (w._carveN || 0) + 1; ev.push({ e: 'carve', x: cx, y, z: cz, r: 0.35, ks, cn: w._carveN, ham: 1, o }); }
      }
    }
  }
}
function meleeHit(S, w, a, ev) {
  const eye = eyeOf(S, a), cp = Math.cos(a.pitch);
  const dx = Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = Math.cos(a.yaw) * cp, R = MELEE.reach;
  // 人（体の当たりを少し太らせて）とドローン
  let best = null, bt = R;
  for (const b of S.actors) {
    if (b === a || !b.alive) continue;
    if (Math.hypot(b.x - a.x, b.z - a.z) > R + 0.8 || Math.abs(b.y - a.y) > 2) continue;
    if (b.isDrone) {
      const cx = b.x - eye[0], cy = b.y + 0.08 - eye[1], cz = b.z - eye[2], t = cx * dx + cy * dy + cz * dz;
      if (t > 0 && t < bt && Math.hypot(cx - dx * t, cy - dy * t, cz - dz * t) < 0.22) { bt = t; best = { b, t, part: 'drone' }; }
      continue;
    }
    for (const c of capsOf(S, b)) {
      const t = rayCapsule(eye[0], eye[1], eye[2], dx, dy, dz, R, c.a, c.b, c.r + 0.12);
      if (t >= 0 && t < bt) { bt = t; best = { b, t, part: c.part }; }
    }
  }
  // 監視カメラ（手の届く高さなら殴って壊せる）
  if (S.cams && w._cams) for (let i = 0; i < S.cams.length; i++) {
    const K = w._cams[i];
    if (!S.cams[i].ok || !K) continue;
    const t = raySphere(eye[0], eye[1], eye[2], dx, dy, dz, R, K.x, K.y, K.z, 0.2);
    if (t >= 0 && t < bt) { bt = t; best = { cam: i, t }; }
  }
  if (best && best.cam != null) {
    const hits0 = raycast(w, eye[0], eye[1], eye[2], dx, dy, dz, best.t, S.doors, _rcM);
    if (!hits0.some(h => !(h.kind === 'slab' && h.ny > 0.5) && h.mat !== M.GLASSBROKEN && h.t0 < best.t - 0.05)) { breakCamAt(S, best.cam, a.id, ev, eye[0] + dx * best.t, eye[1] + dy * best.t, eye[2] + dz * best.t); ev.push({ e: 'meleehit', id: a.id, k: 'cam' }); return; }
    best = null; bt = R;
  }
  // 物（壁・扉・バリケード・ガラス・家具）
  const hits = raycast(w, eye[0], eye[1], eye[2], dx, dy, dz, R, S.doors, _rcM);
  let wh = null;
  for (const h of hits) { if (h.kind === 'slab' && h.ny > 0.5) continue; if (h.mat === M.GLASSBROKEN) continue; wh = h; break; }
  if (wh && wh.t0 < bt) {
    const x = eye[0] + dx * wh.t0, y = eye[1] + dy * wh.t0, z = eye[2] + dz * wh.t0;
    if (wh.kind === 'bar') bashBar(S, w, wh.bar, y, ev, a.id);
    // 大規模戦の窓ガラス: 殴ると割れる（11-26 の指摘: 前は作戦・対戦のガラスの割り方を呼んでいて、割れなかった）
    else if (w.war && wh.kind === 'box' && wh.mat === M.GLASS) { const gb = w.boxes[wh.id]; if (gb && gb.kind === 'glass') shatter(S, w, gb, ev, x, y, z); }
    else if (wh.mat === M.GLASS) breakGlass(S, w, Object.assign({}, wh, { by: a.id }), ev);
    ev.push({ e: 'meleehit', id: a.id, k: wh.kind === 'bar' ? 'bar' : wh.kind === 'door' ? 'door' : 'wall', m: wh.mat, x, y, z });
    if (wh.kind === 'door') ev.push({ e: 'door', d: wh.id, k: 'knock', id: a.id, loud: 0.45 });
    return;
  }
  // 有刺鉄線（足元）を殴る: 2回で壊れる
  if (!best && meleeDeps(S, w, a, eye, dx, dy, dz, R, ev)) { ev.push({ e: 'meleehit', id: a.id, k: 'wire' }); return; }
  if (!best) { ev.push({ e: 'meleehit', id: a.id, k: 'air' }); return; }
  const b = best.b, x = eye[0] + dx * best.t, y = eye[1] + dy * best.t, z = eye[2] + dz * best.t;
  if (best.part === 'drone') { killDrone(S, b, a.id, ev); ev.push({ e: 'meleehit', id: a.id, k: 'drone', x, y, z }); return; }
  ev.push({ e: 'meleehit', id: a.id, k: 'body', tgt: b.id, x, y, z });
  b.flinch = Math.max(b.flinch || 0, 0.8);
  // 押されて少し下がる
  b.vx = (b.vx || 0) + dx * 1.6; b.vz = (b.vz || 0) + dz * 1.6;
  if (S.pvp) {
    if (b.team === a.team && !S.rules.ff) return;
    if (b.spawnProt > 0) return;
    b.stun = Math.max(b.stun, 0.35);
    ev.push({ e: 'hit', id: b.id, by: a.id, part: 'chest', d: Math.min(MELEE.pvp, b.hp + (b.down ? 20 : 0)), x, y, z, hs: false, melee: 1 });
    pvpDamage(S, b, MELEE.pvp, a, 'chest', dx, dz, ev, 'melee', a.inv && a.inv.mel);
    return;
  }
  if (b.kind === 'swat') return; // 味方はよろめくだけ
  b.stun = Math.max(b.stun, 2.2);
  if (b.ai && b.ai.morale != null) b.ai.morale -= 0.4;
  ev.push({ e: 'hit', id: b.id, by: a.id, part: 'chest', d: MELEE.pve, x, y, z, hs: false, melee: 1 });
  S.harms.push({ t: S.t, by: a.id, tgt: b.id, how: 'melee', d: MELEE.pve, part: 'chest', kind: b.kind, threat: b.ai ? (S.t - (b.ai.threatT ?? -1e9)) * S.dt < 2 : false, warned: b.ai ? b.ai.warned || 0 : 0, armed: !!(b.inv.w[0] || b.inv.w[1]), comply: b.comply, cuffed: b.cuffed, down: b.down });
  hurt(S, w, b, MELEE.pve, 'chest', a, null, dx, dz, ev, 'melee');
}

// 監視カメラを壊す（弾・近接・爆発）
export function breakCamAt(S, i, by, ev, x, y, z) {
  const c = S.cams && S.cams[i];
  if (!c || !c.ok) return false;
  c.ok = 0; c.use = -1;
  ev.push({ e: 'camdead', i, by, x, y, z });
  return true;
}
function killDrone(S, a, by, ev) {
  if (!a.alive) return;
  a.alive = false; a.dead = true;
  ev.push({ e: 'dronedead', id: a.id, by });
}

// PvP（R6寄り）: 頭は即死（散弾の粒は1.5倍）、胴100%、手足75%、距離で減衰。ダウン（DBNO）はモードが決める
function applyPvP(S, w, a, b, shooter, W, part, hx, hy, hz, dx, dy, dz, dist, ev) {
  if (!W.pvp) return;
  if (shooter && shooter.team === a.team && shooter.id !== a.id && !S.rules.ff) return;
  if (a.spawnProt > 0) return;
  const P = W.pvp;
  let d = P.dmg * b.k;
  const [f0, f1, fm] = P.fall || [20, 35, 0.7];
  if (dist > f0) d *= dist >= f1 ? fm : 1 - (1 - fm) * (dist - f0) / (f1 - f0);
  let head = false;
  if (part === 'head') { if (b.pellet) d *= 1.5; else { d = 999; head = true; } }
  else if (part === 'arm' || part === 'leg') d *= 0.75;
  else if (part === 'neck') d *= 1.2;
  ev.push({ e: 'blood', x: hx, y: hy, z: hz, dx, dy, dz, n: Math.min(4, 1 + d / 25), id: a.id });
  a.flinch = Math.max(a.flinch, Math.min(1, 1 - Math.exp(-d / 30)));
  // レディオアノットの味つけ: 腕を撃たれると狙いがぶれ、脚を撃たれると遅くなる（そのラウンドの間。作戦より軽め）
  if (part === 'arm') a.inj.arm = 1; else if (part === 'leg') a.inj.leg = Math.min(2, (a.inj.leg || 0) + 1);
  ev.push({ e: 'hit', id: a.id, by: b.owner, part, d: Math.min(d, a.hp + (a.down ? 20 : 0)), x: hx, y: hy, z: hz, hs: head });
  pvpDamage(S, a, d, shooter, part, dx, dz, ev, head ? 'head' : 'bullet', b.wid);
}

// 大規模戦: 頭は倍率（体力が満タンなら、狙撃と銃座のほかは 1 発では倒れない）。頭の弾で体力が尽きたら、ダウンせずに死ぬ。
//  距離で減衰、狙撃は遠いほど上がる。味方には当たらない（規則 ff）
function applyWar(S, w, a, b, shooter, W, part, hx, hy, hz, dx, dy, dz, dist, ev) {
  if (shooter && shooter.team === a.team && shooter.id !== a.id && !S.rules.ff) return;
  if (a.spawnProt > 0) { blockedHit(S, a, shooter, ev); return; }
  const g = warGun(b.wid);
  let d = g.dmg * b.k * warFall(g, dist);
  const head = part === 'head';
  if (head) d *= g.head; else if (part === 'arm' || part === 'leg') d *= 0.75; else if (part === 'neck') d *= 1.2;
  ev.push({ e: 'blood', x: hx, y: hy, z: hz, dx, dy, dz, n: Math.min(4, 1 + d / 25), id: a.id });
  a.flinch = Math.max(a.flinch, Math.min(1, 1 - Math.exp(-d / 30)));
  if (part === 'leg') a.inj.leg = Math.min(2, (a.inj.leg || 0) + 1);
  ev.push({ e: 'hit', id: a.id, by: b.owner, part, d: Math.min(d, a.hp + (a.down ? 20 : 0)), x: hx, y: hy, z: hz, hs: head });
  pvpDamage(S, a, d, shooter, part, dx, dz, ev, head ? 'head' : 'bullet', b.wid);
  // 出血（第4段階から）: 体力を減らして倒しきらなかった銃撃 1 発につき 10%。体力が毎秒 1 減り、包帯か医療キットで止まる。重ならない。
  //  決め方は、撃った人・撃たれた人・こまの組から（散弾は 1 発の粒をまとめて 1 回）。射撃場では出血しない
  if (a.alive && !a.down && !(a.bleed > 0) && d > 0 && S.m && S.m.mode !== 'range' && hrand(a.id * 409 + b.owner, S.t, 83) < WAR_BLEED.p) { a.bleed = WAR_BLEED.rate; ev.push({ e: 'bleeding', id: a.id }); }
}
export const WAR_BLEED = { p: 0.1, rate: 1 };

// src: 当たった弾・物の名前（銃・投げ物・地雷・車など）。倒された時の表示と記録に使う（撃った後で持ち替えていても変わらない）
export function pvpDamage(S, a, d, shooter, part, dx, dz, ev, kind, src = null) {
  if (!a.alive) return;
  // 出撃した直後の保護（war/base.js）: 敵の攻撃では傷つかない
  if (guarded(S, a, shooter, kind)) { blockedHit(S, a, shooter, ev); return; }
  if (shooter) { a.dmgBy[shooter.id] = (a.dmgBy[shooter.id] || 0) + d; if (shooter.id !== a.id) { shooter.stats.dmg += d; shooter.stats.hi++; } }
  a.lastHit = { by: shooter ? shooter.id : -1, t: S.t, part, kind, w: src };
  if (a.down && a.dbno) {
    a.dbno -= d;
    if (a.dbno <= 0) killActor(S, a, shooter, ev, kind, part);
    return;
  }
  a.hp -= d;
  if (a.hp > 0) return;
  fatal(S, a, shooter, part, dx, dz, ev, kind);
}
// 体力が尽きた: 倒れる（ダウン）か、死ぬか。攻撃でも失血（status.js）でも、ここを 1 回だけ通る（段階・点・記録を二重に数えない）
export function fatal(S, a, shooter, part, dx, dz, ev, kind) {
  if (!a.down) a.fallYaw = Math.atan2(dx || 0, dz || 1) - a.yaw;
  // ダウンできるか（モードの規則）。大規模戦は同じ命の中で 3 回まで（data/down.js）
  // 溺れ（息が切れた傷）は倒れずにそのまま死ぬ（12-11 14:44「hp0で生きてる」: 泳いでいる間に倒れると、体力 0 のまま泳ぎ続けられた）
  const canDown = !!(S.rules.dbno && kind !== 'head' && kind !== 'blast' && kind !== 'drown' && !a.swim && a.dbnoCount < (S.war ? WAR_DOWN.length : 1) && hooks.canDown && hooks.canDown(S, a));
  if (canDown) {
    a.hp = 0; a.bleed = 0; a.down = true; a.dbno = DBNO; a.dbnoCount++; a.stepOK = true; a.downT = 0; a.stateT = 0; a.ads = 0; a.adsOn = false; a.sprint = false; a.crawlK = 0;
    a.bleedOut = 0;
    // w: 倒した武器
    const sw = shooter && shooter.inv && shooter.ws && shooter.ws.slot >= 0 && shooter.ws.slot < 2 ? shooter.inv.w[shooter.ws.slot] : null;
    ev.push({ e: 'down', id: a.id, by: shooter ? shooter.id : -1, dbno: 1, part, kind, w: kind === 'blast' ? 'blast' : kind === 'melee' && shooter && shooter.inv && shooter.inv.mel ? shooter.inv.mel : sw ? sw.id : null, src: a.lastHit ? a.lastHit.w || null : null });
    return;
  }
  killActor(S, a, shooter, ev, kind, part);
}

// 交戦規定の記録（モードが採点に使う）
function harm(S, a, shooter, how, d, part, ev, pre = null) {
  // 死んだ体に当たった弾（同じ瞬間の散弾・連射の残り）は数えない
  if (!shooter || S.pvp || (pre && pre.dead)) return;
  if (shooter.kind === 'swat' && (a.kind === 'sus' || a.kind === 'civ' || a.kind === 'swat')) {
    const st = pre || { down: a.down || !a.alive, cuffed: a.cuffed, comply: a.comply, armed: !!(a.inv.w[0] || a.inv.w[1]) };
    S.harms.push({ t: S.t, by: shooter.id, tgt: a.id, how, d, part, kind: a.kind, threat: a.ai ? (S.t - (a.ai.threatT ?? -1e9)) * S.dt < 2.0 : false, warned: a.ai ? a.ai.warned || 0 : 0, armed: st.armed, comply: st.comply, cuffed: st.cuffed, down: st.down });
  }
}
