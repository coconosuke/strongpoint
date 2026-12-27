// 調べる・使う: 見ている物（扉・人・落ちている物・爆弾・壁）と、そのときできる操作。時間のかかる動作の進み。
import { placeAmmo, boxSpot } from './ammobox.js';
import { placeMine, MINE_D } from './mines.js';
import { startDrag, stopDrag } from './drag.js';
import { raycast, los, CS, LH, levelOfY, NB, isWallish, C, leafEnd, pushOut, rayBox } from './world.js';
import { M, MATS } from './data/materials.js';
import { GEAR, LONG, HAND_LONG } from './data/equipment.js';
import { MELEE_SLOT } from './data/melee.js';
import { doorOp, sideOf, isClosed, detonateC2, triggerTrap } from './doors.js';
import { eyeOf, dropWeapon, capsOf, wristsOf, startMelee } from './combat.js';
import { throwNade, launchNade, launchRocket, fuseOf, THROW_PW } from './nades.js';
import { pvpDamage, hurt } from './combat.js';
import { rayCapsule } from './pose.js';
import { carve, shatter } from '../war/destruct.js';
import { placeBar, clearBar, bashBar } from './barricade.js';
import { curW } from './actor.js';
import { startReload, switchTo, m320Next, cancelReload } from './weapon.js';
import { ACT_POSE, REACH_D, STAND_D, ALIGN_T } from './data/acts.js';
import { depSpot, placeDep, removeDep, DEP_WHY } from './deploy.js';
import { repairTarget, repairVeh } from '../war/vehicles.js';
import { keepOut } from '../war/base.js';
import { touch, groundAt } from '../war/world.js';
import { stepUse, endUse } from './usebox.js';
// 起きた時の体力（最大の割合）。衛生が起こすと多い
export const REVIVE_HP = { base: 0.5, medic: 0.75 };

const _rc = { out: [], seenProp: new Set(), seenDoor: new Set() };
export const REACH = 2.3;

// 時間（秒）
export const ACT_T = {
  restrain: 2.8, report: 0.6, collect: 1.2, pick: 6.0, lockgun: 2.0, wedge: 1.5, unwedge: 2.0, c2: 2.5, ram: 0.8, breach: 0.7, mirror: 2.4, mirrorP: 0.8, wand: 0.6, disarm: 3.0,
  bar: 1.5, unbar: 1.6, trap: 3.0, bash: 0.55, bandage: 3.5, plant: 7.0, defuse: 7.0, revive: 4.0, reinforce: 4.5, frame: 4.0, bombdefuse: 6.0, kick: 0.45, wall: 0.3, deppick: 1.0,
};
export const OP_NAME = {
  open: '開ける', peek: '少し開ける', close: '閉める', kick: '蹴る', pick: 'ピッキング', lockgun: 'ロックピックガン', wedge: 'ウェッジ', unwedge: 'ウェッジを外す', c2: 'C2を仕掛ける',
  ram: '破城槌', breach: '散弾で開ける', mirror: 'ミラーで見る', wand: 'オプティワンド', disarm: '罠を外す', bar: 'バリケード', unbar: 'バリケードを外す', trap: '罠を仕掛ける', bash: 'バリケードを壊す',
  restrain: '拘束', report: 'TOCに報告', collect: '証拠を回収', revive: '手当て', plant: '解除装置を設置', defuse: '解除装置を外す', pickup: '拾う', reinforce: '補強', frame: '壁用の爆破薬', bombdefuse: '爆弾を解除', det: '起爆',
  deploy: '置く', deppick: '盾を拾う',
};

// ---- 手が届くか: 距離と、間に家具・壁・扉・人がないか（オブジェクト越し・離れた所からはできない）
const _rr = { out: [], seenProp: new Set(), seenDoor: new Set() };
// 手の線（腕の高さ）: 途中に壁・閉じた扉・バリケード・動かない家具があれば届かない（椅子など低くて動かせる物は越えられる）
function reachLine(S, w, x0, y0, z0, x1, y1, z1, skipDoor = -1, skipProp = -1, skipBar = -1) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz);
  if (L < 0.05) return true;
  const hits = raycast(w, x0, y0, z0, dx / L, dy / L, dz / L, L, S.doors, _rr);
  for (const h of hits) {
    if (h.t0 >= L - 0.04) break;
    if (h.kind === 'prop') { const pr = w.props[h.id]; if (!pr || !pr.solid || h.id === skipProp) continue; return false; }
    if ((h.kind === 'door' || h.kind === 'bar') && h.id === skipDoor && skipDoor >= 0) continue;
    if (h.kind === 'bar' && h.bar === skipBar) continue;
    if (h.kind === 'block' && h.mat === M.GLASSBROKEN) continue;
    return false;
  }
  return true;
}
// 上から見た線分と四角（x0,z0〜x1,z1）が交わるか
function segRect(ax, az, bx, bz, x0, z0, x1, z1) {
  if (x1 <= x0 || z1 <= z0) return false;
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  const clip = (p, q) => { if (Math.abs(p) < 1e-9) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
  return clip(-dx, ax - x0) && clip(dx, x1 - ax) && clip(-dz, az - z0) && clip(dz, z1 - az) && t0 <= t1;
}
function distSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
const _bcSeen = new Set();
// 体と体（手を当てる所）の間: 腰の高さまでの家具の箱（テーブルは天板の下のすき間も含めて、上から見た広さ全部）と、ほかの人の体
// 直前の bodyClear で間に立っていた人（AI なら脇へよけてもらう）
export let BLOCKER = null;
export function bodyClear(S, w, a, tx, tz, L, o = {}) {
  const x0 = a.x, z0 = a.z;
  BLOCKER = null;
  if (Math.hypot(tx - x0, tz - z0) < 0.06) return true;
  const base = L * LH;
  const i0 = Math.max(0, Math.floor((Math.min(x0, tx) - 1.0) / CS)), i1 = Math.min(w.W - 1, Math.floor((Math.max(x0, tx) + 1.0) / CS));
  const j0 = Math.max(0, Math.floor((Math.min(z0, tz) - 1.0) / CS)), j1 = Math.min(w.D - 1, Math.floor((Math.max(z0, tz) + 1.0) / CS));
  _bcSeen.clear();
  // 大規模戦の世界には家具の表（propNear）がない: 人の体だけ見る
  if (w.propNear) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const near = w.propNear.get(w.idx(L, i, j));
    if (!near) continue;
    for (const pid of near) {
      if (_bcSeen.has(pid)) continue;
      _bcSeen.add(pid);
      const p = w.props[pid];
      if (!p || p.alive === false || !p.solid || pid === o.skipProp || p.L !== L) continue;
      for (const b of p.boxes) {
        if (b[4] - base < 0.28 || b[1] - base > 1.45) continue;
        if (segRect(x0, z0, tx, tz, b[0] + 0.025, b[2] + 0.025, b[3] - 0.025, b[5] - 0.025)) return false;
      }
    }
  }
  for (const b of S.actors) {
    if (b === a || b.id === o.skipId || b.isDrone || !b.alive || b.down) continue;
    if (Math.abs(b.y - a.y) > 1.2) continue;
    if (distSeg(b.x, b.z, x0, z0, tx, tz) < 0.22) { BLOCKER = b; return false; }
  }
  return true;
}
// 落ちている物が載っている家具（その家具は越えて手を伸ばせる）
function supportProp(w, it) {
  const L = levelOfY(it.y + 0.1);
  const near = w.propNear.get(w.idx(L, Math.floor(it.x / CS), Math.floor(it.z / CS)));
  if (!near) return -1;
  for (const pid of near) {
    const p = w.props[pid]; if (!p || p.alive === false || !p.solid) continue;
    for (const b of p.boxes) if (it.x >= b[0] - 0.05 && it.x <= b[3] + 0.05 && it.z >= b[2] - 0.05 && it.z <= b[5] + 0.05 && Math.abs(it.y - b[4]) < 0.12) return pid;
  }
  return -1;
}
// 人の手を当てる所: 立っている・ひざをついている人は体の中心、倒れた人は胸
export function personPoint(S, b) {
  if (b.down || b.dead) {
    const caps = capsOf(S, b); const c = caps.find(q => q.part === 'chest');
    if (c) return [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2, (c.a[2] + c.b[2]) / 2];
    return [b.x, b.y + 0.25, b.z];
  }
  return [b.x, b.y + 0.9, b.z];
}
// 倒れた人の胸の下の地面が、足もとよりどれだけ高いか（坂の上の側へ倒れた時。tp: 胸の位置。1m まで。大規模戦だけ）
export const chestRise = (S, w, b, tp) => S.war && (b.down || b.dead) ? Math.max(0, groundAt(w, tp[0], tp[2], b.y + 0.6) - b.y) : 0;
// 扉の手を当てる所（自分の側の面から少し手前）: ノブ・錠（ピッキング・C2・蹴り）・扉の下（ウェッジ・ミラー・罠）
export function doorPoint(w, d, side, op) {
  let hx = d.cx, hz = d.cz;
  if (!d.double) { const lf = d.leaves[0]; hx = lf.hx + lf.dx * (lf.len - 0.12); hz = lf.hz + lf.dz * (lf.len - 0.12); }
  const low = op === 'wedge' || op === 'unwedge' || op === 'mirror' || op === 'disarm' || op === 'trap' || op === 'wand';
  const mid = op === 'bar' || op === 'unbar' || op === 'bash';
  const hy = d.L * LH + (low ? 0.1 : op === 'kick' || op === 'bash' ? 0.55 : op === 'c2' ? 1.05 : op === 'bar' || op === 'unbar' ? 1.0 : 0.98);
  const bx = low || mid ? d.cx : op === 'kick' ? (d.cx + hx) / 2 : hx, bz = low || mid ? d.cz : op === 'kick' ? (d.cz + hz) / 2 : hz;
  return [bx + d.nx * side * 0.14, hy, bz + d.nz * side * 0.14];
}
// バリケード（窓・ガラスの壁）の手を当てる所: 自分の側の板の面、横は枠の内側、高さ y
export function barPoint(s, a, y) {
  const along = s.axis === 0 ? a.x : a.z;
  const u = Math.max(s.a0 + 0.15, Math.min(s.a1 - 0.15, along));
  const across = (s.axis === 0 ? a.z : a.x) - s.c, sd = across >= 0 ? 1 : -1, off = s.th / 2 + 0.03;
  return s.axis === 0 ? [u, y, s.c + sd * off] : [s.c + sd * off, y, u];
}
// ノブを回したあと扉を押す・引く手の当て所: 自分に近い葉の面（自分の側）、自由端から 0.22m。
// 押し開けるときは胸の高さ（手のひらで押す）、閉めるときは腰の高さ（端を持って引く・押す）
export function pushPoint(S, w, a, did, op) {
  const d = w.doors[did], ds = S.doors[did];
  if (!d || !ds || ds.broken) return null;
  let best = null, bd = 1e9;
  for (let li = 0; li < d.leaves.length; li++) {
    const lf = d.leaves[li], [ex, ez] = leafEnd(lf, ds.ang[li]);
    const f = Math.max(0.3, (lf.len - 0.22) / lf.len);
    const px = lf.hx + (ex - lf.hx) * f, pz = lf.hz + (ez - lf.hz) * f;
    const dd = Math.hypot(px - a.x, pz - a.z);
    if (dd < bd) { bd = dd; best = [px, pz]; }
  }
  if (!best) return null;
  const dx = a.x - best[0], dz = a.z - best[1], l = Math.hypot(dx, dz) || 1;
  return [best[0] + dx / l * 0.05, d.L * LH + (op === 'close' ? 1.05 : 1.38), best[1] + dz / l * 0.05];
}
// 扉の開口（線分）からの距離
function doorDist(d, x, z) {
  const along = d.axis === 0 ? x : z, across = (d.axis === 0 ? z : x) - d.c;
  const ex = Math.max(0, d.a0 - along, along - d.a1);
  return Math.hypot(across, ex);
}
// 動作 op が、いまの位置から目標に届くか。slack: 動作の最中は少しゆるめる（寄りながら行うため）
// 届かない理由（直前の reachOK）: 'dist' 離れている、'block' 間に物・人・壁がある
export let REACH_WHY = 'dist';
export function reachOK(S, w, a, k, id, op, slack = 0) {
  // 大規模戦で起こす: 横たわった体のどこかに手が届けばよい（胴の点から 1.9m まで。倒れる途中に始めても、倒れきった胴に届く）
  const lim = (REACH_D[op] ?? 1.0) + slack + (S.war && (op === 'revive' || op === 'drag') ? 0.9 : 0);
  REACH_WHY = 'dist';
  if (lim >= 90) return true;
  const L = levelOfY(a.y + 0.2);
  if (k === 'person') {
    const b = S.byId[id]; if (!b) return false;
    // 坂で倒れた人は、胸の下の地面の高さで見る（12-25）: 前は手の線が地面にさえぎられ、足より 0.2m 高いと、どこからもだれも起こせなかった
    const low = b.down || b.dead, tp = personPoint(S, b), up = chestRise(S, w, b, tp);
    if (Math.abs(b.y - a.y) > 0.7 && !(up && Math.abs(b.y + up - a.y) <= 0.7)) return false;
    if (op === 'report') {
      if (Math.hypot(b.x - a.x, b.z - a.z) > lim) return false;
      const e = eyeOf(S, a); return reachLine(S, w, e[0], e[1], e[2], b.x, b.y + (low ? 0.3 : b.cuffed || b.comply === 2 ? 0.8 : 1.1), b.z);
    }
    if (Math.hypot(tp[0] - a.x, tp[2] - a.z) > lim) return false;
    REACH_WHY = 'block';
    if (!bodyClear(S, w, a, tp[0], tp[2], L, { skipId: b.id })) return false;
    return reachLine(S, w, a.x, a.y + 1.0, a.z, tp[0], Math.max(tp[1], b.y + up + 0.25), tp[2]) && reachLine(S, w, a.x, a.y + 0.5, a.z, tp[0], b.y + up + (low ? 0.2 : 0.45), tp[2]);
  }
  if (k === 'item') {
    const it = S.items.find(x => x.id === id); if (!it || it.gone) return false;
    if (Math.hypot(it.x - a.x, it.z - a.z) > lim || it.y - a.y > 1.45 || a.y - it.y > 0.35) return false;
    const sp = supportProp(w, it);
    REACH_WHY = 'block';
    if (!bodyClear(S, w, a, it.x, it.z, L, { skipProp: sp })) return false;
    return reachLine(S, w, a.x, a.y + 1.1, a.z, it.x, it.y + 0.08, it.z, -1, sp);
  }
  if (k === 'door') {
    const d = w.doors[id], ds = S.doors[id]; if (!d || Math.abs(a.y - d.L * LH) > 0.8) return false;
    // 開いている扉（閉める・押し開ける）は、板のいちばん近い所に手が届けばよい
    if (ds && !ds.broken && (op === 'close' || op === 'open') && d.leaves.some((lf, li) => Math.abs(ds.ang[li] || 0) > 0.2)) {
      let best = 1e9, bx = 0, bz = 0;
      d.leaves.forEach((lf, li) => {
        const [ex, ez] = leafEnd(lf, ds.ang[li] || 0), vx = ex - lf.hx, vz = ez - lf.hz, vv = vx * vx + vz * vz || 1;
        const t = Math.max(0.15, Math.min(1, ((a.x - lf.hx) * vx + (a.z - lf.hz) * vz) / vv));
        const qx = lf.hx + vx * t, qz = lf.hz + vz * t, dd = Math.hypot(a.x - qx, a.z - qz);
        if (dd < best) { best = dd; bx = qx; bz = qz; }
      });
      if (best > lim) return false;
      REACH_WHY = 'block';
      if (!bodyClear(S, w, a, bx, bz, d.L)) return false;
      return reachLine(S, w, a.x, a.y + 1.0, a.z, bx, d.L * LH + 1.0, bz, id);
    }
    const side = sideOf(d, a.x, a.z) || 1;
    // 開口の中（扉の線の上）に立っていたら、横からは操作できない
    const across = (a.x - d.cx) * d.nx + (a.z - d.cz) * d.nz;
    if (Math.abs(across) < 0.1) return false;
    const P = doorPoint(w, d, side, op);
    if (Math.hypot(P[0] - a.x, P[2] - a.z) > lim && doorDist(d, a.x, a.z) > lim) return false;
    if (Math.hypot(P[0] - a.x, P[2] - a.z) > lim + 0.35) return false;
    REACH_WHY = 'block';
    if (!bodyClear(S, w, a, P[0], P[2], d.L)) return false;
    return reachLine(S, w, a.x, a.y + 1.0, a.z, P[0], Math.max(P[1], d.L * LH + 0.5), P[2], id);
  }
  if (k === 'bar') {
    const s = w.bars[id]; if (!s || Math.abs(a.y - s.L * LH) > 0.8) return false;
    const P = barPoint(s, a, Math.min(s.L * LH + 1.3, (s.y0 + s.y1) / 2));
    if (Math.hypot(P[0] - a.x, P[2] - a.z) > lim + 0.2) return false;
    REACH_WHY = 'block';
    if (!bodyClear(S, w, a, P[0], P[2], s.L)) return false;
    return reachLine(S, w, a.x, a.y + 1.0, a.z, P[0], P[1], P[2], -1, -1, id);
  }
  if (k === 'bomb') {
    const b = S.m.bombs && S.m.bombs.find(q => q.id === id); if (!b) return false;
    if (Math.hypot(b.x - a.x, b.z - a.z) > lim || Math.abs(b.y - a.y) > 1.2) return false;
    REACH_WHY = 'block';
    if (!bodyClear(S, w, a, b.x, b.z, L, { skipProp: supportProp(w, b) })) return false;
    return reachLine(S, w, a.x, a.y + 0.9, a.z, b.x, b.y + 0.15, b.z, -1, supportProp(w, b));
  }
  if (k === 'site') {
    if (op !== 'defuse') return true;
    const q = S.m.defuser; if (!q) return false;
    if (Math.hypot(q.x - a.x, q.z - a.z) > lim || Math.abs(q.y - a.y) > 1.2) return false;
    REACH_WHY = 'block';
    if (!bodyClear(S, w, a, q.x, q.z, L)) return false;
    return reachLine(S, w, a.x, a.y + 0.9, a.z, q.x, q.y + 0.15, q.z);
  }
  if (k === 'wall') {
    const i = id % w.W, j = Math.floor(id / w.W) % w.D;
    const cx = (i + 0.5) * CS, cz = (j + 0.5) * CS;
    // 壁の面（マスの中央の板の手前）までの距離
    const dd = Math.max(Math.abs(cx - a.x), Math.abs(cz - a.z)) - 0.15;
    if (dd > lim) return false;
    REACH_WHY = 'block';
    const fx = Math.abs(cx - a.x) > Math.abs(cz - a.z) ? cx - Math.sign(cx - a.x) * 0.2 : a.x, fz = Math.abs(cx - a.x) > Math.abs(cz - a.z) ? a.z : cz - Math.sign(cz - a.z) * 0.2;
    return bodyClear(S, w, a, fx, fz, L);
  }
  if (k === 'dep') {
    const d = S.deps && S.deps.find(q => q.id === id);
    if (!d) return false;
    return Math.hypot(d.x - a.x, d.z - a.z) <= lim && Math.abs(d.y - a.y) < 0.6;
  }
  return true;
}
// AI: 目標（人・物）に手が届く立ち位置。近い順に、歩ける床のマスから届くかを試す（家具の向こうなら回り込む）
export function approachPoint(S, w, a, k, id, op, nav) {
  const t = k === 'person' ? S.byId[id] : k === 'item' ? S.items.find(x => x.id === id) : k === 'bomb' ? (S.m && S.m.bombs || []).find(x => x.id === id) : null;
  if (!t) return null;
  const tp = k === 'person' ? personPoint(S, t) : [t.x, t.y, t.z];
  const L = levelOfY(t.y + 0.3), lim = REACH_D[op] ?? 1.0, R = Math.ceil(lim / CS) + 1;
  const ci = Math.floor(tp[0] / CS), cj = Math.floor(tp[2] / CS);
  const sx = a.x, sz = a.z, sy = a.y;
  // 同じ部屋の点を先に（扉の向こう側の点を選ぶと、扉の口に立っている相手の体で扉が開かず、回り込めなかった）
  const myRoom = w.roomAt ? w.roomAt[w.idx(levelOfY(a.y + 0.3), Math.floor(a.x / CS), Math.floor(a.z / CS))] : -1;
  const cand = [];
  for (let j = cj - R; j <= cj + R; j++) for (let i = ci - R; i <= ci + R; i++) {
    if (i < 0 || j < 0 || i >= w.W || j >= w.D) continue;
    const kk = w.idx(L, i, j);
    if (nav && nav.walk[kk] !== 1) continue;
    const x = (i + 0.5) * CS, z = (j + 0.5) * CS, dt = Math.hypot(x - tp[0], z - tp[2]);
    if (dt < 0.45 || dt > lim - 0.08) continue;
    cand.push([Math.hypot(x - sx, z - sz) + dt * 0.5 + (w.roomAt && w.roomAt[kk] !== myRoom ? 3 : 0), x, z]);
  }
  cand.sort((p, q) => p[0] - q[0]);
  let found = null;
  for (const [, x, z] of cand.slice(0, 24)) {
    a.x = x; a.z = z; a.y = L * LH;
    const okR = reachOK(S, w, a, k, id, op);
    a.x = sx; a.z = sz; a.y = sy;
    if (okR) { found = [x, z]; break; }
  }
  a.x = sx; a.z = sz; a.y = sy;
  return found;
}
// 届かない操作に印をつけ、既定の操作は届くものから
function markReach(S, w, a, ctx) {
  for (const o of ctx.ops) { o.far = !reachOK(S, w, a, ctx.k, ctx.id, o.op); o.why = o.far ? REACH_WHY : null; }
  ctx.def = ctx.ops.find(o => !o.far) || ctx.ops[0];
  ctx.far = ctx.ops.every(o => o.far);
  return ctx;
}
// 動作の手の行き先（世界の点）: 体の動きに使う
function actTarget(S, w, a, k, id, op) {
  if (k === 'person') {
    const b = S.byId[id]; if (!b) return null;
    if (op === 'report') return null;
    if (b.down || b.dead) return personPoint(S, b);
    // 手首（背中側の腰）。拘束では毎ステップ、相手の手首を追う
    return wristsOf(S, b);
  }
  if (k === 'item') { const it = S.items.find(x => x.id === id); return it ? [it.x, it.y + 0.05, it.z] : null; }
  if (k === 'door') {
    const d = w.doors[id]; if (!d) return null;
    return doorPoint(w, d, sideOf(d, a.x, a.z) || 1, op);
  }
  if (k === 'bomb') { const b = S.m.bombs && S.m.bombs.find(q => q.id === id); return b ? [b.x, b.y + 0.15, b.z] : null; }
  if (k === 'bar') { const s = w.bars[id]; return s ? barPoint(s, a, Math.min(s.L * LH + 1.4, (s.y0 + s.y1) / 2)) : null; }
  if (k === 'site') {
    if (op === 'defuse' && S.m.defuser) return [S.m.defuser.x, S.m.defuser.y + 0.1, S.m.defuser.z];
    return [a.x + Math.sin(a.yaw) * 0.5, a.y + 0.05, a.z + Math.cos(a.yaw) * 0.5];
  }
  if (k === 'wall') { const i = id % w.W, j = Math.floor(id / w.W) % w.D; const cx = (i + 0.5) * CS, cz = (j + 0.5) * CS; const ax = Math.abs(cx - a.x) > Math.abs(cz - a.z); return [ax ? cx - Math.sign(cx - a.x) * 0.16 : a.x, a.y + 1.15, ax ? a.z : cz - Math.sign(cz - a.z) * 0.16]; }
  if (k === 'dep') { const d = S.deps && S.deps.find(q => q.id === id); return d ? [d.x, d.y + 0.55, d.z] : null; }
  return null;
}
// 動作の立ち位置: 目標の手前（目標から自分への向き、扉は自分の側の正面）。歩ける所で、今の所から体ごと移れるときだけ
function standPoint(S, w, a, k, id, op, tgt) {
  const sd = STAND_D[op];
  if (sd == null || !tgt) return null;
  const L = levelOfY(a.y + 0.2);
  let bx, bz, nx, nz;
  if (k === 'door') {
    const d = w.doors[id]; if (!d) return null;
    const side = sideOf(d, a.x, a.z) || 1;
    nx = d.nx * side; nz = d.nz * side; bx = tgt[0] - nx * 0.14; bz = tgt[2] - nz * 0.14;
  } else if (k === 'bar') {
    const s = w.bars[id]; if (!s) return null;
    const sg = ((s.axis === 0 ? a.z : a.x) - s.c) >= 0 ? 1 : -1;
    nx = s.nx * sg; nz = s.nz * sg; bx = tgt[0] - nx * 0.04; bz = tgt[2] - nz * 0.04;
  } else if (k === 'wall') {
    bx = tgt[0]; bz = tgt[2]; const dx = a.x - bx, dz = a.z - bz, dd = Math.hypot(dx, dz) || 1; nx = dx / dd; nz = dz / dd;
    if (Math.abs(nx) > Math.abs(nz)) { nx = Math.sign(nx); nz = 0; } else { nz = Math.sign(nz); nx = 0; }
  } else {
    const c = k === 'person' ? personPoint(S, S.byId[id]) : tgt;
    bx = c[0]; bz = c[2];
    const dx = a.x - bx, dz = a.z - bz, dd = Math.hypot(dx, dz);
    if (dd < 0.05) return null;
    nx = dx / dd; nz = dz / dd;
  }
  const sx = bx + nx * sd, sz = bz + nz * sd;
  const mv = Math.hypot(sx - a.x, sz - a.z);
  if (mv < 0.04) return null;
  if (mv > (op === 'kick' || op === 'bash' ? 0.4 : 0.85)) return null;
  // 立てる床か（壁・家具に重ならない）
  // 大規模戦の世界にはマスの表がない（押し出しだけで見る）
  if (w.cell && w.idx) {
    const i = Math.floor(sx / CS), j = Math.floor(sz / CS);
    if (i < 0 || j < 0 || i >= w.W || j >= w.D) return null;
    const t = w.cell[w.idx(L, i, j)];
    if (t !== C.FLOOR && t !== C.OUT && t !== C.OPEN && t !== C.DOOR) return null;
  }
  const po = pushOut(w, sx, sz, a.y + 0.4, a.y + 1.5, 0.25, S.doors, -1, _po);
  if (po[2] && Math.hypot(po[0], po[1]) > 0.06) return null;
  if (!bodyClear(S, w, a, sx, sz, L, { skipId: k === 'person' ? id : -1 })) return null;
  return [sx, sz];
}
const _po = [0, 0, 0];

// 見ている物を調べる
export function contextOf(S, w, a) {
  if (!a.alive || a.down || a.cuffed) return null;
  const eye = eyeOf(S, a);
  const cp = Math.cos(a.pitch), dx = Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = Math.cos(a.yaw) * cp;
  const hits = raycast(w, eye[0], eye[1], eye[2], dx, dy, dz, 3.2, S.doors, _rc);
  let wallHit = null, doorHit = null, barHit = null, depHit = null;
  for (const h of hits) {
    if (h.kind === 'dep') { if (!depHit) depHit = h; continue; }
    if (h.kind === 'bar' && h.id < 0) { barHit = h; break; }
    if (h.kind === 'door' || h.kind === 'bar') { doorHit = h; break; }
    if (h.kind === 'block' || h.kind === 'slab' || h.kind === 'prop' || h.kind === 'stair' || h.kind === 'edge') { if (MATS[h.mat] && MATS[h.mat].see) continue; wallHit = h; break; }
  }
  const wallT = wallHit ? wallHit.t0 : barHit ? barHit.t0 : 99;
  // 人（照準の線の近く、2.5m以内）
  let person = null, pd = 1e9;
  for (const b of S.actors) {
    if (b.id === a.id || b.isDrone) continue;
    if (!b.alive && !b.dead) continue;
    const by = b.down || b.dead ? b.y + 0.25 : b.comply === 2 || b.cuffed ? b.y + 0.9 : b.y + 1.2;
    const ox = b.x - eye[0], oy = by - eye[1], oz = b.z - eye[2];
    const t = ox * dx + oy * dy + oz * dz;
    if (t < 0.2 || t > 2.6 || t > wallT + 0.3) continue;
    const perp = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - t * t));
    const lim = b.down || b.dead ? 0.7 : 0.55;
    if (perp > lim) continue;
    const score = perp + t * 0.15;
    if (score < pd) { pd = score; person = b; }
  }
  if (person) {
    const ops = personOps(S, a, person);
    if (ops.length) return markReach(S, w, a, { k: 'person', id: person.id, ops, def: ops[0], dist: pd });
  }
  // 落ちている物
  let item = null, idist = 1e9;
  for (const it of S.items) {
    if (it.gone) continue;
    const ox = it.x - eye[0], oy = it.y + 0.05 - eye[1], oz = it.z - eye[2];
    const t = ox * dx + oy * dy + oz * dz;
    if (t < 0.1 || t > 2.6 || t > wallT + 0.3) continue;
    const perp = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - t * t));
    if (perp > 0.6) continue;
    if (perp < idist) { idist = perp; item = it; }
  }
  if (item) {
    const ops = itemOps(S, a, item);
    if (ops.length) return markReach(S, w, a, { k: 'item', id: item.id, ops, def: ops[0] });
  }
  // 置ける盾（味方の盾は拾い直せる）
  if (depHit && depHit.t0 < 2.0 && depHit.t0 < wallT) {
    const d = S.deps && S.deps.find(q => q.id === depHit.id);
    if (d && d.k === 'shield' && d.team === a.team) return markReach(S, w, a, { k: 'dep', id: d.id, ops: [{ op: 'deppick', t: ACT_T.deppick }], def: null });
  }
  // 窓・ガラスの壁のバリケード（見ている板）
  if (barHit && barHit.t0 < 2.6) {
    const ops = barOps(S, w, a, barHit.bar);
    if (ops.length) return markReach(S, w, a, { k: 'bar', id: barHit.bar, ops, def: ops[0], hy: eye[1] + dy * barHit.t0 });
  }
  // 防衛側（対戦）: 板のない窓の枠を見ている → 板を打てる
  if (S.pvp && S.m && a.team === S.m.def && !doorHit && (S.m.phase === 'prep' || S.m.phase === 'action')) {
    const si = emptyFrame(S, w, a, eye, dx, dy, dz, wallT);
    if (si >= 0) return markReach(S, w, a, { k: 'bar', id: si, ops: barOps(S, w, a, si), def: null });
  }
  // 扉（当たった、または近くの扉）
  let did = doorHit ? doorHit.id : -1;
  if (did < 0) {
    let best = 2.0;
    for (const d of w.doors) {
      if (d.L !== levelOfY(a.y + 0.2)) continue;
      const ox = d.cx - a.x, oz = d.cz - a.z, dist = Math.hypot(ox, oz);
      if (dist > 2.2) continue;
      const fwd = (ox * dx + oz * dz) / Math.max(0.01, dist * Math.hypot(dx, dz));
      if (fwd < 0.55) continue;
      if (dist * (1.6 - fwd) < best && dist < wallT + 0.6) { best = dist * (1.6 - fwd); did = d.id; }
    }
  }
  if (did >= 0) {
    const ops = doorOps(S, w, a, did);
    if (ops.length) return markReach(S, w, a, { k: 'door', id: did, ops, def: ops[0], hy: doorHit && doorHit.kind === 'bar' ? eye[1] + dy * doorHit.t0 : null });
  }
  // 対戦: 爆弾の場所・壁・窓
  if (S.pvp && S.m && S.m.sites) {
    const so = siteOps(S, w, a, eye, dx, dz);
    if (so) return markReach(S, w, a, so);
  }
  if (S.pvp && wallHit && wallHit.kind === 'block' && wallHit.t0 < 1.6) {
    const ops = wallOps(S, w, a, wallHit);
    if (ops.length) return markReach(S, w, a, { k: 'wall', id: wallHit.k, ops, def: ops[0], q: wallHit.q });
  }
  // 作戦: 爆弾（爆弾脅迫）
  if (!S.pvp && S.m && S.m.bombs) {
    for (const b of S.m.bombs) {
      if (b.done) continue;
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist < 2.2 && Math.abs(b.y - a.y) < 1.5) return markReach(S, w, a, { k: 'bomb', id: b.id, ops: [{ op: 'bombdefuse', t: ACT_T.bombdefuse }], def: null });
    }
  }
  return null;
}

function gearN(a, id) { const g = a.inv.gear.find(x => x.id === id); return g ? g.n : 0; }
function useGear(a, id) { const g = a.inv.gear.find(x => x.id === id); if (g && g.n > 0) { g.n--; return true; } return false; }

export function personOps(S, a, b) {
  const ops = [];
  if (S.pvp) {
    // 起こす: 大規模戦は包帯が要る
    //  衛生は包帯を 2 倍の速さで使う
    if (b.alive && b.down && b.team === a.team && (!S.war || (a.inv && a.inv.gear.some(g => g.id === 'bandage' && g.n > 0)))) ops.push({ op: 'revive', t: ACT_T.revive * (S.war && a.warCls === 'medic' ? 0.5 : 1) });
    // 引きずる: すぐ始まる。引きずっている人には「離す」
    if (S.war && b.alive && b.down && b.team === a.team) ops.push({ op: 'drag', t: 0 });
    return ops;
  }
  if (b.alive && !b.cuffed && (b.comply >= 1 || b.down || b.tased > 0 || b.stun > 1.0 || b.flash > 1.0) && b.kind !== 'swat') ops.push({ op: 'restrain', t: ACT_T.restrain });
  if ((b.cuffed || b.down || b.dead) && !b.reported) ops.push({ op: 'report', t: ACT_T.report });
  if (b.kind === 'swat' && b.down && !b.reported) ops.push({ op: 'report', t: ACT_T.report });
  return ops;
}
function itemOps(S, a, it) {
  if (S.pvp) {
    if (it.kind === 'defuser' && a.team === S.m.att) return [{ op: 'pickup', t: 0.3 }];
    return [];
  }
  if (it.kind === 'weapon' || it.kind === 'evidence') return [{ op: 'collect', t: ACT_T.collect }];
  return [];
}
// 窓・ガラスの壁のバリケード: 板があれば殴って壊す（防衛側は外すことも）。板がなければ防衛側は打てる
export function barOps(S, w, a, si) {
  const st = S.bars && S.bars[si], ops = [];
  const def = S.pvp && S.m && a.team === S.m.def;
  if (st && st.h) {
    ops.push({ op: 'bash', t: ACT_T.bash });
    if (def) ops.push({ op: 'unbar', t: ACT_T.unbar });
  } else if (def && (S.m.phase === 'prep' || S.m.phase === 'action')) ops.push({ op: 'bar', t: ACT_T.bar });
  return ops;
}
function emptyFrame(S, w, a, eye, dx, dy, dz, maxT) {
  const L = levelOfY(a.y + 0.2);
  let best = -1, bt = Math.min(2.4, maxT);
  for (const s of w.bars) {
    if (s.kind === 'door' || s.L !== L || (S.bars[s.id] && S.bars[s.id].h)) continue;
    if (Math.abs(s.cx - a.x) > 3.2 || Math.abs(s.cz - a.z) > 3.2) continue;
    const r = rayBox(eye[0], eye[1], eye[2], dx, dy, dz, s.box[0] - 0.05, s.y0, s.box[1] - 0.05, s.box[2] + 0.05, s.y1, s.box[3] + 0.05);
    if (r && r[0] >= 0 && r[0] < bt) { bt = r[0]; best = s.id; }
  }
  return best;
}
export function doorOps(S, w, a, did) {
  const ds = S.doors[did], d = w.doors[did];
  const ops = [];
  if (ds.broken) return ops;
  const closed = isClosed(ds);
  const side = sideOf(d, a.x, a.z);
  if (ds.bar > 0) {
    if (S.pvp && a.team === S.m.def) { ops.push({ op: 'unbar', t: ACT_T.unbar }); ops.push({ op: 'bash', t: ACT_T.bash }); }
    else { ops.push({ op: 'bash', t: ACT_T.bash }); if (gearN(a, 'c2')) ops.push({ op: 'c2', t: ACT_T.c2, gear: 'c2' }); if (a.inv.long === 'ram') ops.push({ op: 'ram', t: ACT_T.ram }); if (a.inv.long === 'breacher') ops.push({ op: 'breach', t: ACT_T.breach }); }
    return ops;
  }
  if (ds.c2) ops.push({ op: 'det', t: 0 });
  if (!closed) { ops.push({ op: 'close', t: 0 }); if (Math.abs(ds.ang[0]) < 0.6) ops.push({ op: 'open', t: 0 }); }
  else {
    ops.push({ op: 'open', t: 0 }); ops.push({ op: 'peek', t: 0 });
    ops.push({ op: 'mirror', t: a.pid != null ? ACT_T.mirrorP : ACT_T.mirror });
    if (a.inv.long === 'wand') ops.push({ op: 'wand', t: ACT_T.wand });
    if (ds.wedge) ops.push({ op: 'unwedge', t: ACT_T.unwedge });
    else if (gearN(a, 'wedge')) ops.push({ op: 'wedge', t: ACT_T.wedge, gear: 'wedge' });
    ops.push({ op: 'kick', t: ACT_T.kick });
    if (ds.locked && !ds.lockBroken) { ops.push({ op: gearN(a, 'lockgun') ? 'lockgun' : 'pick', t: gearN(a, 'lockgun') ? ACT_T.lockgun : ACT_T.pick }); }
    if (a.inv.long === 'ram') ops.push({ op: 'ram', t: ACT_T.ram });
    if (a.inv.long === 'breacher') ops.push({ op: 'breach', t: ACT_T.breach });
    if (gearN(a, 'c2') && !ds.c2) ops.push({ op: 'c2', t: ACT_T.c2, gear: 'c2' });
    if (ds.trap && ds.trapSeen) ops.push({ op: 'disarm', t: ACT_T.disarm });
    // 防衛側: 準備中は「バリケード」が既定（押すだけで打てる）。行動中も打てる（メニューから）
    if (S.pvp && a.team === S.m.def && (S.m.phase === 'prep' || S.m.phase === 'action')) { if (S.m.phase === 'prep') ops.unshift({ op: 'bar', t: ACT_T.bar }); else ops.push({ op: 'bar', t: ACT_T.bar }); if (gearN(a, 'claymore') && !ds.trap) ops.push({ op: 'trap', t: ACT_T.trap, gear: 'claymore' }); }
  }
  // 既定の操作: 閉じていれば「開ける」
  return ops;
}
function siteOps(S, w, a, eye, dx, dz) {
  const m = S.m;
  if (m.defuser && m.defuser.planted && a.team === m.def) {
    const p = m.defuser;
    if (Math.hypot(p.x - a.x, p.z - a.z) < 2.2 && Math.abs(p.y - a.y) < 1.5) return { k: 'site', id: -1, ops: [{ op: 'defuse', t: ACT_T.defuse }], def: { op: 'defuse', t: ACT_T.defuse } };
  }
  if (a.carry === 'defuser' && m.phase === 'action' && !(m.defuser && m.defuser.planted)) {
    for (const s of m.sites) {
      if (s.L !== levelOfY(a.y + 0.2) || (m.target != null && s.id !== m.target)) continue;
      if (Math.hypot(s.x - a.x, s.z - a.z) < s.r) return { k: 'site', id: s.id, ops: [{ op: 'plant', t: ACT_T.plant }], def: { op: 'plant', t: ACT_T.plant } };
    }
  }
  return null;
}
function wallOps(S, w, a, h) {
  const ops = [];
  const k = h.k;
  const t = w.cell[k];
  const mat = w.blocks[k * NB + (h.q || 0)];
  if (t !== C.WALL || !(mat === M.DRYWALL || mat === M.WOOD)) return ops;
  if (S.m.def === a.team && S.m.phase === 'prep' && !S.reinf[k] && (S.m.reinfLeft ?? 0) > 0) ops.push({ op: 'reinforce', t: ACT_T.reinforce });
  if (S.m.att === a.team && gearN(a, 'frame')) ops.push({ op: 'frame', t: ACT_T.frame, gear: 'frame' });
  return ops;
}

// 動作を始める（人もAIも同じ）。ac: { a:'use' } | { a:'op', k, id, op } | { a:'shout' } | ...
export function doAction(S, w, a, ac, ev) {
  if (!a.alive) return;
  const kind = ac.a;
  if (kind === 'shout') { shout(S, a, ev, ac.line); return; }
  if (kind === 'cmd') { S.orders.push({ ...ac, by: a.id, t: S.t, n: ++S.cmdSeq }); ev.push({ e: 'cmd', id: a.id, cmd: ac.cmd, team: ac.team || 'gold' }); return; }
  if (kind === 'det') { detonateMine(S, w, a, ev); return; }
  if (kind === 'reload') return; // 銃の側で処理
  // 泳いでいる間は、手を使う動作（道具・投げる・置く・包帯・近接）はしない（切り替えはできる）
  if (a.swim && (kind === 'gear' || kind === 'long' || kind === 'melee' || kind === 'op' || kind === 'deploy')) { ev.push({ e: 'deny', id: a.id, why: 'swim' }); return; }
  // ダッシュを入れ直した（手元が、押し直した・スティックを押し込み直した瞬間に送る）: リロードの最中ならやめる。動くより先なので、そのステップから走る
  if (kind === 'sprint') { cancelReload(a, ev); return; }
  // 近接（12-04 16:38）: 短く押した → 近接武器で 1 回振って元の銃へ。長く押した（hold）→ 近接武器を構える（振らない）。構えている時に短く押すと振る
  if (kind === 'melee') { if (ac.hold && S.war && a.inv.mel && !a.veh && a.ws.slot !== MELEE_SLOT) switchTo(S, a, MELEE_SLOT, ev); else startMelee(S, w, a, ev); return; }
  if (kind === 'unlockDoor') { if (a.kind === 'sus' || a.kind === 'civ') doorOp(S, w, a, ac.id, 'unlock', ev); return; }
  if (a.down || a.cuffed || a.comply) return;
  if (kind === 'cancel') { if (a.act && a.act.kind === 'box') endUse(S, a, ev, 'user'); else if (a.act) { ev.push({ e: 'actcancel', id: a.id, k: a.act.k }); endCuff(S, a.act); a.act = null; } return; }
  if (kind === 'gear') { selectGear(S, a, ac.id, ev); return; }
  if (kind === 'm320') { m320Next(a, ev); return; }
  if (kind === 'long') { selectLong(S, a, ev); return; }
  if (kind === 'peekend') { if (a.peek) endPeek(S, w, a, ev, 'user'); return; }
  if (kind === 'dropcarry') { if (a.carry === 'defuser') { a.carry = null; S.items.push({ id: S.nextItem++, kind: 'defuser', x: a.x, y: a.y + 0.02, z: a.z }); ev.push({ e: 'defdrop', id: a.id }); } return; }
  if (a.act) return;
  if (kind === 'deploy') { startDeploy(S, w, a, ac.id, ev); return; }
  let ctx = null, op = null;
  if (kind === 'use') { ctx = contextOf(S, w, a); if (!ctx) return; op = ctx.def; }
  else if (kind === 'op') {
    ctx = contextOf(S, w, a);
    if (!ctx || ctx.k !== ac.k || ctx.id !== ac.id) {
      // AIは見ていなくても近ければよい
      if (a.pid == null && ac.k === 'door') ctx = { k: 'door', id: ac.id, ops: doorOps(S, w, a, ac.id) };
      // 大規模戦の人も: 倒れた味方を起こすボタン（狙いを合わせなくても、近くの倒れた味方を選んで押す）
      else if ((a.pid == null || S.war) && ac.k === 'person') { const b = S.byId[ac.id]; ctx = b ? { k: 'person', id: ac.id, ops: personOps(S, a, b) } : null; }
      else if (a.pid == null && ac.k === 'item') { const it = S.items.find(x => x.id === ac.id); ctx = it ? { k: 'item', id: ac.id, ops: itemOps(S, a, it) } : null; }
      else if (a.pid == null && ac.k === 'site') { const eye = eyeOf(S, a); ctx = siteOps(S, w, a, eye, 0, 0); }
      else if (a.pid == null && ac.k === 'wall') { const kk = ac.id; ctx = { k: 'wall', id: kk, q: ac.q || 1, ops: wallOps(S, w, a, { k: kk, q: ac.q || 1 }) }; }
      else if (a.pid == null && ac.k === 'bar') ctx = { k: 'bar', id: ac.id, ops: barOps(S, w, a, ac.id) };
      else if (a.pid == null && ac.k === 'bomb') { const b = S.m && S.m.bombs && S.m.bombs.find(q => q.id === ac.id && !q.done); ctx = b ? { k: 'bomb', id: b.id, ops: [{ op: 'bombdefuse', t: ACT_T.bombdefuse }], def: null } : null; }
      if (!ctx) return;
      markReach(S, w, a, ctx);
    }
    op = ctx.ops.find(o => o.op === ac.op);
    if (!op) return;
  } else return;
  startOp(S, w, a, ctx, op, ev);
}

// 扉のノブに手を伸ばす時間（開ける・閉める・少し開ける）
const KNOB_T = 0.24;
function startOp(S, w, a, ctx, op, ev) {
  const id = ctx.id;
  if (op.op === 'det') { detonateMine(S, w, a, ev); return; }
  // 引きずっている人をもう一度押した: 離す（届かなくても）
  if (op.op === 'drag' && a.drag === id) { stopDrag(S, a, ev); return; }
  // 手が届かない（離れている・間に物がある）
  if (op.far ?? !reachOK(S, w, a, ctx.k, id, op.op)) {
    // 間に立っているのが AI の味方なら、脇へよけてもらう。理由はこの動作で調べ直す
    if (op.far != null) reachOK(S, w, a, ctx.k, id, op.op);
    if (REACH_WHY === 'block' && BLOCKER && BLOCKER.ai && BLOCKER.pid == null && !BLOCKER.act && (BLOCKER.team === a.team || (BLOCKER.kind === 'swat' && a.kind === 'swat'))) {
      const tg = actTarget(S, w, a, ctx.k, id, op.op);
      if (tg) BLOCKER.ai.yieldTo = { until: S.t + Math.round(1.1 / S.dt), ax: a.x, az: a.z, tx: tg[0], tz: tg[2] };
    }
    ev.push({ e: 'deny', id: a.id, why: (op.why || REACH_WHY) === 'block' ? 'blocked' : 'far', op: op.op, k: ctx.k });
    return;
  }
  if (op.op === 'drag') { const b = S.byId[id]; if (b) { const tp = personPoint(S, b); startDrag(S, a, b, [tp[0] - b.x, tp[2] - b.z], ev); } return; }
  if (op.op === 'pickup') { const it = S.items.find(x => x.id === id); if (it && !it.gone) { it.gone = true; a.carry = 'defuser'; a.gest = { k: 'grab', t: 0, dur: 0.7, tgt: [it.x, it.y + 0.05, it.z] }; ev.push({ e: 'defpick', id: a.id }); } return; }
  const tgt = actTarget(S, w, a, ctx.k, id, op.op);
  // 扉を開ける・閉める: 左手をノブへ伸ばしてから（銃は右手のまま、歩きながらでもよい）
  if (ctx.k === 'door' && (op.t || 0) === 0) {
    a.act = { k: op.op, t: 0, dur: KNOB_T, kind: 'door', id, still: false, noAds: false, x: a.x, z: a.z, gear: null, pose: 'knob', tgt, quick: true };
    return;
  }
  const dur = (op.t || 0.5) * (a.inj.arm && op.op !== 'report' ? 1.2 : 1);
  const still = op.op !== 'report' && op.op !== 'bash';
  a.act = { k: op.op, t: 0, dur, kind: ctx.k, id, still, noAds: true, x: a.x, z: a.z, gear: op.gear || null, pose: ctx.k === 'bar' && op.op === 'bash' ? 'place' : (ACT_POSE[op.op] || null), tgt, chk: 0, hy: ctx.hy ?? null };
  // 立ち位置へ寄る（はじめの少しの間）
  if (still) { const sp = standPoint(S, w, a, ctx.k, id, op.op, tgt); if (sp) { a.act.stand = sp; a.act.alignT = ALIGN_T[op.op] ?? ALIGN_T.def; } }
  // 拘束: 手を上げて立っている人は、ひざをつかせ、背中を向けさせる（その間は動かない）
  if (op.op === 'restrain') {
    const b = S.byId[id];
    if (b && b.alive) {
      if (!b.down && b.comply === 1) { b.comply = 2; b.stateT = 0; }
      b.cuffBy = a.id;
      b.cuffYaw = !b.down && !b.dead ? Math.atan2(b.x - a.x, b.z - a.z) : null;
      b.cuffK = 0;
    }
  }
  ev.push({ e: 'act', id: a.id, k: op.op, dur, tgt: id, kind: ctx.k });
}
function endCuff(S, x) { if (x.k !== 'restrain') return; const b = S.byId[x.id]; if (b) { b.cuffK = 0; if (b.cuffBy != null) { b.cuffBy = null; b.cuffYaw = null; } } }

// 時間のかかる動作の進み
export function stepActs(S, w, dt, ev) {
  for (const a of S.actors) {
    // 投げ物を持っているとき: 引き金で投げる。特殊装備を持っているとき: 引き金で使う
    if (a.ws && a.ws.slot === 2 && a.alive && !a.down) gearInHand(S, w, a, dt, ev);
    if (a.ws && a.ws.slot === 3 && a.alive && !a.down) longInHand(S, w, a, dt, ev);
    if (a.peek) stepPeek(S, w, a, dt, ev);
    if (a.gest) {
      a.gest.t += dt;
      // 押している間（前の 6 割）は、手は動いていく扉の面について行く
      if (a.gest.did != null && a.gest.t < a.gest.dur * 0.6) { const pp = pushPoint(S, w, a, a.gest.did, a.gest.op); if (pp) a.gest.tgt = pp; }
      if (a.gest.t >= a.gest.dur) a.gest = null;
    }
    const x = a.act;
    if (!x) continue;
    const cancel = (why) => { a.act = null; endCuff(S, x); ev.push({ e: 'actcancel', id: a.id, k: x.k, why }); };
    if (!a.alive || a.down || a.stun > 0.3 || a.flash > 0.5) { cancel('state'); continue; }
    // 置いた箱を使っている（usebox.js）
    if (x.kind === 'box') { stepUse(S, w, a, dt, ev); continue; }
    // ノブに手を伸ばす（短い）: 届かなくなったらやめる。終わりに扉を動かし、手で押す・引く
    if (x.quick) {
      x.t += dt;
      if (x.t < x.dur) continue;
      a.act = null;
      if (!reachOK(S, w, a, 'door', x.id, x.k, 0.2)) { ev.push({ e: 'deny', id: a.id, why: 'far', op: x.k, k: 'door' }); continue; }
      const r = doorOp(S, w, a, x.id, x.k, ev);
      if (!r.ok && r.why) ev.push({ e: 'deny', id: a.id, why: r.why, d: x.id });
      else a.gest = { k: 'push', t: 0, dur: x.k === 'peek' ? 0.3 : 0.4, tgt: pushPoint(S, w, a, x.id, x.k) || actTarget(S, w, a, 'door', x.id, x.k), did: x.id, op: x.k };
      continue;
    }
    // 立ち位置へ寄る（体ごと少し動き、目標を向く）
    if (x.stand && x.t < x.alignT) {
      const dx = x.stand[0] - a.x, dz = x.stand[1] - a.z, d = Math.hypot(dx, dz);
      if (d > 0.01) { const st = Math.min(d, 2.0 * dt); a.x += dx / d * st; a.z += dz / d * st; }
      x.x = a.x; x.z = a.z;
    }
    // 動いたら中断（AIは止まって行う）
    if (x.still && Math.hypot(a.x - x.x, a.z - x.z) > 0.5) { cancel('moved'); continue; }
    // 拘束: 手は相手の手首を追う。目は相手の腰の後ろ（手首を回してくる所）
    if (x.k === 'restrain') {
      const b = S.byId[x.id];
      if (b) {
        x.tgt = actTarget(S, w, a, 'person', b.id, 'restrain');
        if (b.down || b.dead) x.look = x.tgt;
        else { const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || 1; x.look = [b.x + dx / d * 0.14, b.y + (b.comply === 2 || b.cuffed ? 0.72 : 0.95), b.z + dz / d * 0.14]; }
      }
    }
    // 目標から目をそらした（手元が見えない）。拘束は手元を見ていること
    if (x.tgt && x.kind !== 'self') {
      const tx = x.tgt[0] - a.x, tz = x.tgt[2] - a.z;
      const lim = x.k === 'restrain' ? 1.25 : 1.75;
      if (Math.hypot(tx, tz) > 0.3 && x.t > (x.alignT || 0)) { let da = Math.atan2(tx, tz) - a.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) > lim) { cancel('look'); continue; } }
    }
    // ときどき（0.1秒ごと）、まだ手が届くか（離れた・間に物や人が入った）
    if ((x.chk = (x.chk || 0) + 1) % 6 === 0 && x.kind !== 'self' && x.k !== 'report' && !reachOK(S, w, a, x.kind, x.id, x.k, 0.25)) { cancel('reach:' + REACH_WHY); continue; }
    // 相手が離れた・状態が変わった
    if (x.kind === 'person') {
      const b = S.byId[x.id];
      if (!b) { cancel('gone'); continue; }
      if (x.k === 'restrain' && (b.cuffed || !b.alive || (!b.comply && !b.down && b.tased <= 0 && b.stun <= 0 && b.flash <= 0.2))) { cancel('tgt'); continue; }
      if (x.k === 'restrain') { b.cuffK = Math.min(1, x.t / x.dur); b.cuffBy = a.id; }
      // 起こしている: 倒れた人の時間は止める（手当てを受けている間に尽きない）。起きる前に死んだら止める
      if (x.k === 'revive') { if (!b.alive || !b.down) { cancel('tgt'); continue; } b.revT = S.t; b.revBy = a.id; }
    }
    x.t += dt;
    if (x.t < x.dur) continue;
    a.act = null;
    endCuff(S, x);
    finishOp(S, w, a, x, ev);
  }
}

function finishOp(S, w, a, x, ev) {
  const k = x.k;
  if (x.kind === 'door') {
    const did = x.id;
    if (k === 'pick' || k === 'lockgun') { doorOp(S, w, a, did, 'unlock', ev); return; }
    // 人が操作するミラー・オプティワンド: 扉の下からのぞく視点に切り替える
    if ((k === 'mirror' && a.pid != null) || k === 'wand') { startPeek(S, w, a, k, ev, did); return; }
    if (k === 'mirror') {
      // 扉の向こうの人と罠を見る
      const d = w.doors[did], side = -sideOf(d, a.x, a.z);
      const seen = [];
      for (const b of S.actors) {
        if (!b.alive || b.isDrone || Math.abs(b.y - d.L * LH) > 1.6) continue;
        const s = (b.x - d.cx) * d.nx + (b.z - d.cz) * d.nz;
        if (s * side <= 0) continue;
        const room = w.roomAt[w.idx(d.L, Math.floor(b.x / CS), Math.floor(b.z / CS))];
        const dist = Math.hypot(b.x - d.cx, b.z - d.cz);
        if (dist > 9) continue;
        seen.push({ id: b.id, kind: b.kind, armed: !!(b.inv.w[0] || b.inv.w[1]), comply: b.comply, dist: +dist.toFixed(1), room });
        if (b.ai) b.ai.mirroredT = S.t;
        b.spot = Math.max(b.spot || 0, 6);
      }
      const ds = S.doors[did];
      if (ds.trap) ds.trapSeen = true;
      ev.push({ e: 'mirror', id: a.id, d: did, seen, trap: !!ds.trap, locked: !!(ds.locked && !ds.lockBroken) });
      return;
    }
    if (k === 'wedge' && x.gear && !useGear(a, 'wedge')) return;
    if (k === 'c2' && !useGear(a, 'c2')) return;
    if (k === 'trap' && !useGear(a, 'claymore')) return;
    if (k === 'bash') { const d = w.doors[did]; if (S.doors[did].bar > 0) bashBar(S, w, d.bar, x.hy ?? d.L * LH + 0.55, ev, a.id); else doorOp(S, w, a, did, 'kick', ev); return; }
    const r = doorOp(S, w, a, did, k, ev);
    if (!r.ok && r.why) ev.push({ e: 'deny', id: a.id, why: r.why, d: did });
    return;
  }
  if (x.kind === 'bar') {
    const s = w.bars[x.id];
    if (!s) return;
    if (k === 'bash') bashBar(S, w, s.id, x.hy ?? (s.y0 + s.y1) / 2, ev, a.id);
    else if (k === 'unbar') clearBar(S, w, s.id, ev, 'pry', a.id);
    else if (k === 'bar' && !(S.bars[s.id] && S.bars[s.id].h)) placeBar(S, w, s.id, ev, a.id);
    return;
  }
  if (x.kind === 'person') {
    const b = S.byId[x.id];
    if (!b) return;
    if (k === 'restrain') {
      b.cuffed = true; b.comply = 2; b.stateT = 0; b.act = null; b.vx = b.vz = 0;
      if (b.inv.w[0] || b.inv.w[1]) dropWeapon(S, b, ev);
      a.stats.arrest += b.kind === 'sus' ? 1 : 0; a.stats.rescue += b.kind === 'civ' ? 1 : 0;
      ev.push({ e: 'cuffed', id: b.id, by: a.id, kind: b.kind, down: b.down });
      return;
    }
    if (k === 'report') { b.reported = true; ev.push({ e: 'report', id: b.id, by: a.id, kind: b.kind, st: b.dead ? 'dead' : b.down ? 'down' : 'cuffed' }); return; }
    if (k === 'revive') {
      if (b.down && b.alive) {
        // 大規模戦: 包帯を1つ使い、体力の半分で起きる（出血も止まる）。衛生が起こすと 3/4（3.0 の予定: 衛生が起こした味方は体力が多い。割合は推測）
        if (S.war) { const g = a.inv && a.inv.gear.find(q => q.id === 'bandage' && q.n > 0); if (!g) return; g.n--; }
        b.down = false; b.dbno = 0; b.hp = S.war ? Math.round(b.maxHp * (a.warCls === 'medic' ? REVIVE_HP.medic : REVIVE_HP.base)) : 20; b.bleed = 0; b.stateT = 0; b.revivedT = S.t; ev.push({ e: 'revive', id: b.id, by: a.id });
      }
      return;
    }
  }
  if (x.kind === 'item') {
    const it = S.items.find(q => q.id === x.id);
    if (!it || it.gone) return;
    if (k === 'collect') { it.gone = true; ev.push({ e: 'evidence', id: it.id, by: a.id, kind: it.kind, wid: it.wid || null, ev: it.ev, obj: it.obj || null }); }
    return;
  }
  if (x.kind === 'bomb' && k === 'bombdefuse') { const b = S.m.bombs.find(q => q.id === x.id); if (b && !b.done) { b.done = true; ev.push({ e: 'bombdone', id: b.id, by: a.id }); } return; }
  if (x.kind === 'site') {
    if (k === 'plant' && a.carry === 'defuser') { a.carry = null; S.m.defuser = { planted: true, x: a.x, y: a.y, z: a.z, t: 0, site: x.id, by: a.id }; ev.push({ e: 'plant', id: a.id, site: x.id }); }
    if (k === 'defuse' && S.m.defuser) { S.m.defuser.disabled = true; ev.push({ e: 'disable', id: a.id }); }
    return;
  }
  if (x.kind === 'wall') {
    const kk = x.id;
    if (k === 'reinforce') { if ((S.m.reinfLeft ?? 0) > 0) { S.reinf[kk] = 1; S.m.reinfLeft--; ev.push({ e: 'reinf', k: kk, id: a.id }); } }
    if (k === 'frame' && useGear(a, 'frame')) { S.mines = S.mines || []; S.mines.push({ k: 'frame', owner: a.id, x: (kk % w.W + 0.5) * CS, y: a.y + 1.0, z: (Math.floor(kk / w.W) % w.D + 0.5) * CS, cell: kk }); ev.push({ e: 'frameset', id: a.id }); }
    return;
  }
  if (k === 'deploy') {
    // 置く直前にもう一度場所を確かめる（人が入った・向きを変えた）
    const G = GEAR[x.g], sp = G && depSpot(S, w, a, G.dep);
    if (!sp) { ev.push({ e: 'deny', id: a.id, why: 'dep' + DEP_WHY }); return; }
    if (useGear(a, x.g)) placeDep(S, w, a, G.dep, sp, ev);
    return;
  }
  if (x.kind === 'dep' && k === 'deppick') {
    const d = S.deps && S.deps.find(q => q.id === x.id);
    if (!d || d.team !== a.team) return;
    removeDep(S, d, ev, 'pick', a.id);
    const gid = d.k === 'shield' ? 'dshield' : 'wire', g = a.inv.gear.find(q => q.id === gid);
    if (g) g.n = Math.min((GEAR[gid].max || 9), g.n + 1); else a.inv.gear.push({ id: gid, n: 1 });
    return;
  }
  if (k === 'bandage') {
    if (S.pvp) { a.hp = Math.min(a.maxHp, a.hp + 40); } else { a.hp = Math.max(a.hp, Math.min(a.maxHp, a.maxHp * 0.5)); a.inj.arm = 0; }
    a.bleed = 0;
    ev.push({ e: 'bandaged', id: a.id });
  }
}

// 呼びかけ（警告）。聞こえた人は AI が投降するか決める
export function shout(S, a, ev, line) {
  if ((S.t - (a._shoutT ?? -999)) * S.dt < 0.75) return false;
  a._shoutT = S.t;
  S.shouts.push({ by: a.id, t: S.t, x: a.x, y: a.y, z: a.z, yaw: a.yaw });
  ev.push({ e: 'shout', id: a.id, line: line ?? -1, x: a.x, y: a.y + 1.6, z: a.z });
  return true;
}

export function needsHeal(a) { return a.hp < a.maxHp - 0.01 || (a.bleed || 0) > 0 || !!(a.inj && a.inj.arm && a.hp < a.maxHp); }
function selectGear(S, a, id, ev) {
  const G = GEAR[id];
  if (!G) return;
  const g = a.inv.gear.find(x => x.id === id);
  // C4 は残りが 0 でも、貼った物があれば持てる（起爆装置。12-04 12:13「c4 が手持ち 0 になると再度構えれない…起爆ができない」）
  if (!g || (g.n <= 0 && !(id === 'c4' && myC4(S, a).length))) { ev.push({ e: 'deny', id: a.id, why: 'nogear' }); return; }
  // 回復の道具は、体力が満タンで血も止まっているときは使えない（11-13 20:50。道具が変わっても同じ）
  if (G.kind === 'heal') { if (a.act) return; if (!needsHeal(a)) { ev.push({ e: 'deny', id: a.id, why: 'fullhp' }); return; } if (g.n > 0) { g.n--; a.act = { k: 'bandage', t: 0, dur: ACT_T.bandage * (S.war && a.warCls === 'medic' ? 0.5 : 1), kind: 'self', id: a.id, still: false, noAds: true, x: a.x, z: a.z, pose: 'bandage', tgt: null }; ev.push({ e: 'act', id: a.id, k: 'bandage', dur: ACT_T.bandage }); } return; }
  if (G.kind === 'nade' || G.kind === 'spray' || G.kind === 'deploy' || G.kind === 'ammo' || G.kind === 'medkit' || G.kind === 'binoc' || G.kind === 'hammer' || G.kind === 'c4' || G.kind === 'mine' || G.kind === 'repair') {
    // 手に持つ（slot 2）。引き金で投げる・吹きつける・前に置く
    a.ws.gear = id;
    if (a.ws.slot !== 2) switchTo(S, a, 2, ev);
    ev.push({ e: 'gearsel', id: a.id, g: id });
    return;
  }
  // 扉や壁に使う物（C2・ウェッジなど）は、扉を見て「調べる」から使う
  ev.push({ e: 'gearhint', id: a.id, g: id });
}

function gearInHand(S, w, a, dt, ev) {
  const ws = a.ws, inp = a._inp || {};
  // 泳いでいる間は道具も使えない（12-11）
  if (a.swim) { ws.gearTrig = !!inp.fire; return; }
  if (ws.st !== 'ready' && ws.st !== 'gear') { ws.gearTrig = !!inp.fire; return; }
  ws.st = 'gear';
  const id = ws.gear;
  const g = a.inv.gear.find(x => x.id === id);
  // C4: 置いた物があれば、残りが 0 でも起爆のために持っていられる
  if (GEAR[id] && GEAR[id].kind === 'c4') { const pr = !!inp.fire && !ws.gearTrig; ws.gearTrig = !!inp.fire; c4Tick(S, a, g, pr, ev); return; }
  if (!g || g.n <= 0) { switchTo(S, a, ws.prev >= 0 ? ws.prev : 0, ev); ws.st = 'holster'; return; }
  // 双眼鏡: 押した時に印（大規模戦の印の決まりで、遠く・細く）
  if (GEAR[id].kind === 'binoc') { const pr = !!inp.fire && !ws.gearTrig; ws.gearTrig = !!inp.fire; if (pr) ev.push({ e: 'binocSpot', id: a.id }); return; }
  // 大ハンマー: 押すと振る（振っている間は次を押せない）
  if (GEAR[id].kind === 'hammer') { const pr = !!inp.fire && !ws.gearTrig; ws.gearTrig = !!inp.fire; hammerTick(S, w, a, dt, pr, ev); return; }
  // 修理ツール: 押している間ずっと（熱くなると止まる）
  if (GEAR[id].kind === 'repair') { ws.gearTrig = !!inp.fire; repairTick(S, a, dt, !!inp.fire, ev); return; }
  // 医療キット: 押している間ずっと
  if (GEAR[id].kind === 'medkit') { ws.gearTrig = !!inp.fire; if (inp.fire) medkitTick(S, w, a, dt, ev); else { ws.healT = 0; ws.healId = null; } return; }
  const press = !!inp.fire && !ws.gearTrig;
  ws.gearTrig = !!inp.fire;
  // 投げ物（人）: 押すとピンを抜いて構え、離した時に投げる（11-26 の要望）。押している間は信管が進む（握って時間を合わせる）。
  //  信管の時間を過ぎても握っていると手の中で爆発する。下投げ（inp.under: 下投げのボタンの上で離す）は近くへ軽く放る。
  //  衝撃手榴弾は当たると爆発するので、握っても時間は進まない。ボット（pid なし）は今までどおり押した時に投げる
  if (GEAR[id].kind === 'nade' && a.pid != null) {
    const G = GEAR[id], cookable = !G.impact && !(S.war && G.noCookWar);
    // 前のこまから続いていない（持ち替えた・倒れた・出撃し直した）握りは取り消す（ピンを戻す）
    if (ws.cook != null && (ws.cookAt !== S.t - 1 || ws.cookId !== id)) ws.cook = null;
    if (ws.cook == null) {
      if (!press) return;
      ws.cook = 0; ws.cookAt = S.t; ws.cookId = id; ws.nPow = inp.power ?? THROW_PW;
      ev.push({ e: 'pin', id: a.id, g: id });
      return;
    }
    ws.cookAt = S.t;
    if (cookable) ws.cook += dt;
    const fuse = fuseOf(S, id);
    let n = null;
    if (cookable && ws.cook >= fuse) {
      // 握りすぎ: 手の中で爆発
      g.n--; n = throwNade(S, a, id, 0, ev, { drop: true, cook: fuse });
    } else if (!inp.fire) {
      g.n--; n = throwNade(S, a, id, ws.nPow ?? THROW_PW, ev, { under: !!inp.under, cook: cookable ? ws.cook : 0 });
    } else return;
    ws.cook = null;
    if (g.n > 0 && (inp.keepGear || S.war)) { ws.st = 'draw'; ws.t = 0.75; ws.gearTrig = true; }
    else { ws.next = ws.prev >= 0 ? ws.prev : 0; ws.st = 'holster'; ws.t = 0.35; }
    return;
  }
  if (!press) return;
  if (GEAR[id].kind === 'nade') {
    g.n--;
    throwNade(S, a, id, inp.power ?? THROW_PW, ev);
    // 残りがあれば持ったまま（大規模戦。11-19 18:16）: 次を取り出す間（0.75 秒）を置いて、また投げられる。なくなったら前の銃へ
    //  ボット（pid なし）は今までどおり銃へ戻る（持ったままだと撃つつもりで投げ続ける）
    if (g.n > 0 && (inp.keepGear || (S.war && a.pid != null))) { ws.st = 'draw'; ws.t = 0.75; ws.gearTrig = true; }
    else { ws.next = ws.prev >= 0 ? ws.prev : 0; ws.st = 'holster'; ws.t = 0.35; }
  } else if (GEAR[id].kind === 'deploy') {
    startDeploy(S, w, a, id, ev);
  } else if (GEAR[id].kind === 'mine') {
    // 対人地雷・クレイモア: 足もとの前へ置く。残りがあれば持ったまま、なければ前の銃へ。敵の本陣のまわりには置けない（war/base.js）
    //  壁や段の手前になる時（ammobox.js の boxSpot）は、その所も見る
    if (S.war && [[a.x + Math.sin(a.yaw) * MINE_D, 0, a.z + Math.cos(a.yaw) * MINE_D], boxSpot(S, w, a, MINE_D, id === 'atmine')].some(p => keepOut(S, a.team, p[0], p[2]))) { ev.push({ e: 'deny', id: a.id, why: 'base' }); return; }
    g.n--;
    placeMine(S, w, a, id, ev);
    if (g.n > 0) { ws.st = 'draw'; ws.t = 0.6; ws.gearTrig = true; }
    else { ws.next = ws.prev >= 0 ? ws.prev : 0; ws.st = 'holster'; ws.t = 0.35; }
  } else if (GEAR[id].kind === 'ammo') {
    // 弾薬箱: 足もとの前へ置く。残りがあれば持ったまま、なければ前の銃へ
    g.n--;
    placeAmmo(S, a, id, ev, w);
    if (g.n > 0) { ws.st = 'draw'; ws.t = 0.6; ws.gearTrig = true; }
    else { ws.next = ws.prev >= 0 ? ws.prev : 0; ws.st = 'holster'; ws.t = 0.35; }
  } else if (GEAR[id].kind === 'spray') {
    spray(S, w, a, ev);
    g.n = Math.max(0, g.n - 0); // 本数ではなく回数で管理（6回）
    ws.sprays = (ws.sprays || 0) + 1;
    if (ws.sprays >= (GEAR.spray.uses || 6)) { g.n = 0; ws.next = ws.prev >= 0 ? ws.prev : 0; ws.st = 'holster'; ws.t = 0.3; }
  }
}

// C4: 引き金（左）で投げて貼る（続けて投げるのは 0.6 秒あける）。起爆は構えのボタン（右）＝ 'c4det' の操作
//  （weapon.js）。いくつも貼ってから まとめて起爆できる。残りが無く、貼った物も無ければ前の銃へ
export function myC4(S, a) { return (S.nades || []).filter(n => n.type === 'c4' && n.by === a.id); }
function c4Tick(S, a, g, press, ev) {
  const ws = a.ws, left = g ? g.n : 0;
  // 手に見える物（残りがあれば C4、無ければ起爆装置だけ）
  ws.c4m = left > 0 ? 'throw' : 'det';
  if (left <= 0 && myC4(S, a).length === 0) { switchTo(S, a, ws.prev >= 0 ? ws.prev : 0, ev); ws.st = 'holster'; return; }
  if (!press || a.sprint || a.vault) return;
  if (left <= 0) { ev.push({ e: 'deny', id: a.id, why: 'nogear' }); return; }
  if (ws.c4next && S.t < ws.c4next) return;
  if (S.war && keepOut(S, a.team, a.x, a.z)) { ev.push({ e: 'deny', id: a.id, why: 'base' }); return; } // 敵の本陣のまわりでは使えない（war/base.js）
  g.n--;
  const n = throwNade(S, a, 'c4', 0.35, ev);
  n.sticky = true; n.fuse = 1e9;
  ws.c4next = S.t + Math.round(0.6 / S.dt);
  ev.push({ e: 'c4', id: a.id, k: 'throw', left: g.n });
}

// 大ハンマーを振る: ws.swing = 振り始めてからの時間（なければ振っていない）。hitAt で当たりを見る
function hammerTick(S, w, a, dt, press, ev) {
  const ws = a.ws, H = GEAR.hammer;
  if (ws.swing == null) { if (!press || a.sprint || a.vault) return; ws.swing = 0; ws.swHit = false; ev.push({ e: 'swing', id: a.id }); return; }
  ws.swing += dt;
  if (!ws.swHit && ws.swing >= H.hitAt) { ws.swHit = true; hammerHit(S, w, a, ev); }
  if (ws.swing >= H.swing) ws.swing = null;
}
function hammerHit(S, w, a, ev) {
  const H = GEAR.hammer, eye = eyeOf(S, a);
  const cp = Math.cos(a.pitch), dx = Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = Math.cos(a.yaw) * cp;
  // 人（敵だけ）
  let best = -1, who = null, part = 'chest';
  for (const b of S.actors) {
    if (b === a || !b.alive || b.isDrone || b.team === a.team) continue;
    if (Math.hypot(b.x - a.x, b.z - a.z) > H.reach + 1) continue;
    for (const c of capsOf(S, b)) { const t = rayCapsule(eye[0], eye[1], eye[2], dx, dy, dz, H.reach, c.a, c.b, c.r + 0.06); if (t >= 0 && (best < 0 || t < best)) { best = t; who = b; part = c.part; } }
  }
  // 物
  let hw = null;
  for (const h of raycast(w, eye[0], eye[1], eye[2], dx, dy, dz, H.reach, S.doors, _rcH)) { if (h.mat === M.GLASSBROKEN) continue; hw = h; break; }
  if (who && (!hw || best <= hw.t0)) {
    const hx = eye[0] + dx * best, hy = eye[1] + dy * best, hz = eye[2] + dz * best;
    if (S.pvp) pvpDamage(S, who, H.dmg, a, part === 'head' ? 'head' : 'chest', who.x - a.x, who.z - a.z, ev, 'melee', 'hammer');
    else hurt(S, w, who, H.dmg, part, a, null, who.x - a.x, who.z - a.z, ev, 'melee');
    ev.push({ e: 'hammer', id: a.id, k: 'body', x: hx, y: hy, z: hz });
    return;
  }
  if (!hw) { ev.push({ e: 'hammer', id: a.id, k: 'air' }); return; }
  const hx = eye[0] + dx * hw.t0, hy = eye[1] + dy * hw.t0, hz = eye[2] + dz * hw.t0;
  ev.push({ e: 'hammer', id: a.id, k: 'wall', x: hx, y: hy, z: hz, m: hw.mat, nx: hw.nx, ny: hw.ny, nz: hw.nz });
  // 大規模戦の窓ガラス: 1回で割れる
  if (w.war && hw.kind === 'box' && hw.mat === M.GLASS) { const gb = w.boxes[hw.id]; if (gb && gb.kind === 'glass') shatter(S, w, gb, ev, hx, hy, hz); return; }
  // 大規模戦の壁・床: 同じ箱を決まった回数叩くと穴
  if (w.war && hw.kind === 'box') {
    const b = w.boxes[hw.id];
    if (b && b.alive && (b.kind === 'wall' || b.kind === 'floor')) {
      b.ham = (b.ham || 0) + 1;
      if (b.ham >= (b.mat === M.CONCRETE ? H.hard : H.soft)) {
        const o = { force: true, w: 1.1, h: 1.3, floor: 1.1, only: b.id }, cx = hx + dx * 0.05, cz = hz + dz * 0.05;
        const ks = carve(w, cx, hy, cz, 0.35, o);
        if (ks.length) { (S.carves || (S.carves = [])).push([cx, hy, cz, 0.35, 1]); w._carveN = (w._carveN || 0) + 1; ev.push({ e: 'carve', x: cx, y: hy, z: cz, r: 0.35, ks, cn: w._carveN, ham: 1, o }); }
      }
    }
  }
}
const _rcH = { out: [], seenProp: new Set(), seenDoor: new Set() };

// 医療キット（大規模戦の衛生の手持ち）: 前 2.5m・左右 35° の治療が要る味方を、いなければ自分を、1 秒に 20 戻す（量は推測）。血は止まる。
//  間に壁・床・ガラスがあると届かない。ダウンしている人には使えない（起こすのは包帯）。ほかの人を治すと、10 戻すごとに 10 点（推測）。
//  処置（第4段階から）: 同じ相手に 2 秒続けると、脚の負傷が治り、ダウンの段階が 1 つ戻る（data/down.js）。体力が満タンでも、脚か段階があれば続けられる。
//   段階が戻るのは 1 回のダウンにつき 1 回だけ（次に倒れるまでは、もう戻らない）。自分の段階は戻らない（別の衛生に診てもらう）。
//   相手が変わる・離れる・間に物が入る・引き金を離すと、はじめからやり直し
export const MEDKIT = { rate: 20, range: 2.5, cos: Math.cos(35 * Math.PI / 180), pts: 10, treat: 2 };
const canStep = (b) => b.dbnoCount > 0 && !!b.stepOK; // 段階を戻せるか（倒れた後、まだ戻していない）
export function needsCare(b, self) { return needsHeal(b) || !!(b.inj && b.inj.leg) || (!self && canStep(b)); }
// 手持ちのキットが届くか（人もボットも同じ）
export function medReach(w, a, b, cos = MEDKIT.cos) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d > MEDKIT.range || d < 0.05 || Math.abs(b.y - a.y) > 1.5) return false;
  if ((dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) / d < cos) return false;
  return touch(w, a.x, a.y + (a.st > 1.5 ? 0.35 : a.st > 0.5 ? 0.9 : 1.2), a.z, b.x, b.y + (b.st > 1.5 ? 0.25 : b.st > 0.5 ? 0.7 : 1.0), b.z);
}
function medkitTick(S, w, a, dt, ev) {
  const ws = a.ws, ok = (b) => !!b && b !== a && b.team === a.team && b.alive && !b.down && !b.isDrone && needsCare(b, false) && medReach(w, a, b);
  // 診ている相手は、治療が要る間は替えない（横に別の人が来ても、はじめからにならない）
  let tgt = ws.healId != null && ok(S.byId[ws.healId]) ? S.byId[ws.healId] : null;
  if (!tgt) { let bd = 1e9; for (const b of S.actors) { const d = Math.hypot(b.x - a.x, b.z - a.z); if (d < bd && ok(b)) { bd = d; tgt = b; } } }
  if (!tgt && needsCare(a, true)) tgt = a;
  if (!tgt) { ws.healT = 0; ws.healId = null; return; }
  if (ws.healId !== tgt.id) { ws.healId = tgt.id; ws.healT = 0; }
  const add = Math.min(tgt.maxHp - tgt.hp, MEDKIT.rate * dt);
  tgt.hp += add; tgt.bleed = 0;
  ws.healT = (ws.healT || 0) + dt; ws.healSelf = tgt === a;
  // 処置の進み（脚か段階がある時だけ。game.js の輪）
  ws.careK = tgt.inj.leg || (tgt !== a && canStep(tgt)) ? Math.min(1, ws.healT / MEDKIT.treat) : null;
  if (ws.healT >= MEDKIT.treat - 1e-6) {
    const leg = !!tgt.inj.leg, back = tgt !== a && canStep(tgt);
    if (leg) tgt.inj.leg = 0;
    if (back) { tgt.dbnoCount--; tgt.stepOK = false; }
    if (leg || back) ev.push({ e: 'treated', id: a.id, tgt: tgt.id, leg, back, st: tgt.dbnoCount });
    ws.healT = 1e-6; ws.careK = null;
  }
  if (tgt !== a) {
    tgt._healGot = (tgt._healGot || 0) + add;
    if (tgt._healGot >= 10) { tgt._healGot -= 10; ev.push({ e: 'healPts', id: a.id, v: tgt.id }); }
  }
  // 0.5 秒ごとに知らせる（音と表示）
  if ((ws._healN = (ws._healN || 0) + dt) >= 0.5) { ws._healN = 0; ev.push({ e: 'medkit', id: a.id, tgt: tgt.id, hp: Math.round(tgt.hp) }); }
}
// 修理ツール（12-11 03:30「リペアツールの実装を」。工兵）: 押している間、目の前（1.6m）の味方の車を直す（1 秒に最大の体力の 4.5%。
//  地雷で壊れた足回りは 3 秒）。使っている間は熱がたまり、8 秒で止まる（冷めきるまで 3.5 秒使えない）。使っていない間は冷める
//  ws.rHeat: 熱（0〜1）・ws.rOver: 熱くて止まっている・ws.repV: 直している車・ws.repT: 続けて直している時間
function repairTick(S, a, dt, on, ev) {
  const G = GEAR.repair, ws = a.ws;
  const el = ws.rLast != null ? Math.max(dt, (S.t - ws.rLast) * S.dt) : dt; ws.rLast = S.t;
  ws.rHeat = ws.rHeat || 0;
  const cool = () => { ws.rHeat = Math.max(0, ws.rHeat - el / G.cool); ws.repT = 0; ws.repV = null; };
  if (ws.rOver) { cool(); if (ws.rHeat <= 0) { ws.rOver = false; ev.push({ e: 'repair', id: a.id, k: 'cool' }); } return; }
  if (!on) { cool(); return; }
  const eye = eyeOf(S, a), cp = Math.cos(a.pitch), dir = [Math.sin(a.yaw) * cp, Math.sin(a.pitch), Math.cos(a.yaw) * cp];
  const v = repairTarget(S, a, eye, dir, G.reach);
  if (!v || !repairVeh(S, v, a, G.rate, dt, ev)) { cool(); if (v) ws.repV = v.id; return; }
  ws.rHeat += dt / G.heat;
  ws.repT = (ws.repT || 0) + dt; ws.repV = v.id;
  if (ws.rHeat >= 1) { ws.rHeat = 1; ws.rOver = true; ws.repT = 0; ev.push({ e: 'repair', id: a.id, k: 'hot' }); return; }
  // 0.2 秒ごとに知らせる（火花・音・HUD）。点は道具の先
  if ((ws._repN = (ws._repN || 0) + dt) >= 0.2) { ws._repN = 0; const t = 0.9; ev.push({ e: 'repair', id: a.id, k: 'work', v: v.id, hp: Math.round(v.hp), x: eye[0] + dir[0] * t, y: eye[1] + dir[1] * t, z: eye[2] + dir[2] * t }); }
}
// 置く（置ける盾・有刺鉄線）: ひざをついて前の床に置く。置ける所でなければ理由を知らせる
function startDeploy(S, w, a, id, ev) {
  const G = GEAR[id];
  if (!G || G.kind !== 'deploy' || a.act || a.down || a.cuffed) return;
  if (gearN(a, id) <= 0) { ev.push({ e: 'deny', id: a.id, why: 'nogear' }); return; }
  const sp = depSpot(S, w, a, G.dep);
  if (!sp) { ev.push({ e: 'deny', id: a.id, why: 'dep' + DEP_WHY }); return; }
  const dur = G.place * (a.inj.arm ? 1.2 : 1);
  a.act = { k: 'deploy', t: 0, dur, kind: 'self', id: a.id, still: true, noAds: true, x: a.x, z: a.z, pose: 'kneel', tgt: [sp.x, sp.y + 0.3, sp.z], g: id };
  ev.push({ e: 'act', id: a.id, k: 'deploy', dur, g: id });
}

function spray(S, w, a, ev) {
  ev.push({ e: 'spray', id: a.id });
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  for (const b of S.actors) {
    if (b.id === a.id || !b.alive || b.isDrone) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d > 3.2 || Math.abs(b.y - a.y) > 1) continue;
    if ((dx * fx + dz * fz) / Math.max(0.01, d) < 0.85) continue;
    if (b.armor && b.armor.head === 'gasmask') continue;
    b.stun = Math.max(b.stun, 3.5); b.gas = Math.max(b.gas, 5);
    if (b.ai && b.ai.morale != null) b.ai.morale -= 0.6;
    S.harms.push({ t: S.t, by: a.id, tgt: b.id, how: 'less', d: 0, part: 'head', kind: b.kind, threat: b.ai ? (S.t - (b.ai.threatT ?? -1e9)) * S.dt < 2 : false, warned: b.ai ? b.ai.warned || 0 : 0, armed: !!(b.inv.w[0] || b.inv.w[1]), comply: b.comply, cuffed: b.cuffed, down: b.down });
    ev.push({ e: 'sprayed', id: b.id, by: a.id });
  }
}

// ---- 特殊装備
// 装備の切り替えから選ぶ: 盾は副武器と一緒に構える。ほかは手に持つ（slot 3）。もう一度選ぶと銃に戻す
function selectLong(S, a, ev) {
  const L = a.inv.long, ws = a.ws;
  if (!L || L === 'none' || !LONG[L]) { ev.push({ e: 'deny', id: a.id, why: 'nolong' }); return; }
  if (L === 'shield') {
    if (ws.slot === 1 && ws.st !== 'holster') { if (a.inv.w[0]) switchTo(S, a, 0, ev); }
    else if (a.inv.w[1]) switchTo(S, a, 1, ev);
    ev.push({ e: 'longsel', id: a.id, k: L, on: ws.next === 1 || (ws.slot === 1 && ws.st !== 'holster') });
    return;
  }
  if (!HAND_LONG[L]) return;
  if (ws.slot === 3 && ws.st !== 'holster') { switchTo(S, a, ws.prev >= 0 && a.inv.w[ws.prev] ? ws.prev : (a.inv.w[0] ? 0 : 1), ev); return; }
  if (switchTo(S, a, 3, ev)) ev.push({ e: 'longsel', id: a.id, k: L, on: true });
}

// 手に持った特殊装備: 引き金で使う
function longInHand(S, w, a, dt, ev) {
  const ws = a.ws, inp = a._inp || {}, L = a.inv.long;
  if (!HAND_LONG[L]) { switchTo(S, a, a.inv.w[0] ? 0 : 1, ev); return; }
  if (ws.st !== 'ready' && ws.st !== 'long') { ws.longTrig = !!inp.fire; return; }
  ws.st = 'long';
  const rp = L === 'rpg' ? a.inv.rpg : null;
  if (ws.lt > 0) {
    ws.lt -= dt;
    if (ws.lt <= 0) { ws.lt = 0; if (rp && !rp.in && rp.n > 0) { rp.n--; rp.in = 1; } ev.push({ e: 'reloaded', id: a.id }); }
  }
  // RPG: 空で予備があれば込め始める（撃った後・持ち替えて戻った時・弾薬箱で予備が増えた時）
  if (rp && !rp.in && rp.n > 0 && !(ws.lt > 0)) { ws.lt = LONG.rpg.reload; ws.rd = ws.lt; ev.push({ e: 'reload', id: a.id, k: 'rocket', dur: ws.lt, long: 1 }); }
  const press = !!inp.fire && !ws.longTrig;
  ws.longTrig = !!inp.fire;
  if (!press || ws.lt > 0 || a.act || a.peek || a.sprint || a.vault) return;
  if (L === 'm320') {
    const m = a.inv.m320;
    if (!m) return;
    if (!(m[m.sel] > 0)) m320Next(a, null);
    if (!(m[m.sel] > 0)) { ev.push({ e: 'dry', id: a.id }); ev.push({ e: 'deny', id: a.id, why: 'noammo' }); return; }
    m[m.sel]--;
    launchNade(S, a, m.sel, ev);
    a.fireK = 1;
    // 1発ずつ込める（中折れ）。弾が残っていれば自動で込める
    const left = m.flash + m.stinger + m.cs;
    if (!(m[m.sel] > 0)) m320Next(a, null);
    if (left > 0) { ws.lt = LONG.m320.reload || 2.6; ws.rd = ws.lt; ev.push({ e: 'reload', id: a.id, k: 'break', dur: ws.lt, long: 1 }); }
    return;
  }
  if (rp) {
    if (!rp.in) { ev.push({ e: 'dry', id: a.id }); ev.push({ e: 'deny', id: a.id, why: 'noammo' }); return; }
    rp.in = 0;
    launchRocket(S, a, ev, w);
    a.fireK = 1;
    return;
  }
  if (L === 'wand') {
    // 扉を見ていれば扉の下から、そうでなければ手を伸ばして角の先を
    const c = contextOf(S, w, a);
    if (c && c.k === 'door') { const op = c.ops.find(o => o.op === 'wand'); if (op) { startOp(S, w, a, c, op, ev); return; } }
    startPeek(S, w, a, 'wand', ev, -1);
    return;
  }
  if (L === 'ram' || L === 'breacher') {
    const c = contextOf(S, w, a);
    const want = L === 'ram' ? 'ram' : 'breach';
    if (c && c.k === 'door') { const op = c.ops.find(o => o.op === want); if (op) { startOp(S, w, a, c, op, ev); return; } }
    ev.push({ e: 'deny', id: a.id, why: 'needdoor' });
  }
}

// ---- のぞく（ミラー・オプティワンド）: 扉の下や角の先にカメラを置く。見回すのは画面の側（体は動かない）
export const PEEK = { mirror: { fov: 64, max: 1.25, time: 15 }, wand: { fov: 78, max: 1.6, time: 25 } };
function startPeek(S, w, a, k, ev, did) {
  let x, y, z, yaw0;
  if (did >= 0) {
    const d = w.doors[did], side = -sideOf(d, a.x, a.z);
    // 扉の下から少し差し込む（振り返ると扉の枠と罠が見える）
    const off = (d.th || 0.12) / 2 + 0.16;
    x = d.cx + d.nx * side * off; z = d.cz + d.nz * side * off; y = d.L * LH + 0.06;
    yaw0 = Math.atan2(d.nx * side, d.nz * side);
  } else {
    // 目の高さから少し下、前へ最大 0.6m（壁の手前で止める）
    const e = eyeOf(S, a), fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    const y0 = e[1] - 0.12;
    const hits = raycast(w, e[0], y0, e[2], fx, 0, fz, 0.75, S.doors, _rc);
    let L = 0.6;
    for (const h of hits) { if (h.mat === M.GLASSBROKEN) continue; L = Math.max(0.05, Math.min(L, h.t0 - 0.12)); break; }
    x = e[0] + fx * L; y = y0; z = e[2] + fz * L; yaw0 = a.yaw;
  }
  const P = PEEK[k];
  a.peek = { k, x, y, z, yaw0, door: did, t: 0, max: P.max, fov: P.fov, ax: a.x, az: a.z, spotT: 0, seen: [] };
  peekSpot(S, w, a);
  ev.push({ e: 'peek', id: a.id, k, x, y, z, yaw0, door: did, max: P.max, fov: P.fov, trap: did >= 0 && !!S.doors[did].trap, locked: did >= 0 && !!(S.doors[did].locked && !S.doors[did].lockBroken) });
}
// カメラから見える人（見回せる範囲・10m以内）。見えた人は気づかれやすくなる
function peekSpot(S, w, a) {
  const P = a.peek;
  const seen = [];
  for (const b of S.actors) {
    if (b === a || !b.alive || b.isDrone) continue;
    const dx = b.x - P.x, dz = b.z - P.z, d = Math.hypot(dx, dz);
    if (d > 10 || Math.abs(b.y - (P.y - 0.06)) > 2.2) continue;
    let da = Math.atan2(dx, dz) - P.yaw0; da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > P.max + 0.6) continue;
    if (!los(w, P.x, P.y, P.z, b.x, b.y + 0.9, b.z, S.doors) && !los(w, P.x, P.y, P.z, b.x, b.y + 0.25, b.z, S.doors)) continue;
    seen.push(b.id);
    if (b.ai) b.ai.mirroredT = S.t;
    b.spot = Math.max(b.spot || 0, 6);
  }
  P.seen = seen;
  if (P.door >= 0) { const ds = S.doors[P.door]; if (ds.trap) ds.trapSeen = true; }
}
function stepPeek(S, w, a, dt, ev) {
  const P = a.peek;
  P.t += dt;
  const moved = Math.hypot(a.x - P.ax, a.z - P.az) > 0.35;
  const hurtNow = !a.alive || a.down || a.stun > 0.3 || a.flash > 0.5 || a.flinch > 0.6;
  const dropped = P.k === 'wand' && P.door < 0 && a.ws.slot !== 3;
  if (moved || hurtNow || dropped || a.act || P.t > PEEK[P.k].time) { endPeek(S, w, a, ev, moved ? 'move' : hurtNow ? 'hurt' : 'time'); return; }
  P.spotT -= dt;
  if (P.spotT <= 0) { P.spotT = 0.4; peekSpot(S, w, a); }
}
function endPeek(S, w, a, ev, why) {
  const P = a.peek;
  if (!P) return;
  a.peek = null;
  ev.push({ e: 'peekend', id: a.id, k: P.k, why, n: P.seen.length });
}

// 仕掛けたC2・壁の爆破薬を起爆
function detonateMine(S, w, a, ev) {
  let any = false;
  for (let i = 0; i < w.doors.length; i++) { const ds = S.doors[i]; if (ds.c2 && ds.c2.owner === a.id) { detonateC2(S, w, i, ev); any = true; } }
  if (S.mines) for (let i = S.mines.length - 1; i >= 0; i--) { const m = S.mines[i]; if (m.owner !== a.id) continue; S.mines.splice(i, 1); S.blasts.push({ x: m.x, y: m.y, z: m.z, r: 3.0, dmg: 120, kind: 'frame', by: a.id, t: 0 }); any = true; }
  if (!any) ev.push({ e: 'deny', id: a.id, why: 'nodet' });
}
export { launchNade };
export { hammerHit as hammerHitForTest };
