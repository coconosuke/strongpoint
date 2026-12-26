// 作業13: ボットの投げ物（破片手榴弾・発煙弾）が、狙った所に届く。自分も味方も巻き込まない。
//   node tests/stage4.mjs 13
// 期待値は、本人の答え（12-26 10:19）から: 狙った所で爆発する・隠したい所に煙が立つ・自分の手榴弾で倒れない・味方を巻き込まない（実装の定数は読まない）。
//  爆風は 8m まで届くので、「狙った所」は、差が 2m まで（坂や高い所からは 3m まで）と決めた
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, groundAt, los, pushOut } from '../../src/war/world.js';
import * as N from '../../src/engine/nades.js';
import { park } from '../lib/park.mjs';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const _t = [0, 0, 0], sec = (n) => +(n / 60).toFixed(2), f1 = (v) => (v == null ? '-' : v.toFixed(1));

function arena(size = 'medium') {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 6 }), { S, w } = G; park(G); step(G, {});
  const AI = new Map(); S.actors.forEach((a, i) => { AI.set(a.id, [a.ai, a.pid]); a.ai = null; a.pid = 100 + i; });
  const full = (a) => Object.assign(a, { hp: 100, maxHp: 100, alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, bleed: 0, stun: 0, flinch: 0, supp: 0, deaf: 0, spawnProt: 0, hqProt: 0, act: null, vault: null, oob: 0, pitch: 0, st: 0, stance: 0, stateT: 0 });
  const put = (a, x, z, yaw, y = heightAt(w, x, z)) => { Object.assign(a, { x, z, y, vx: 0, vz: 0, vy: 0, air: false, swim: false }); if (yaw != null) a.yaw = yaw; };
  const go = (n, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive && !a.ai) I[a.id] = idle(a); for (const e of step(G, I)) { e.at = i; L.push(e); } } return L; };
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); Object.assign(a.ws, { slot: 0, next: -1, st: 'ready', t: 0, gear: null, so: 0, cs: null, lt: 0, longTrig: false }); };
  const only = (...K) => { for (const q of S.actors) if (!K.includes(q)) { q.alive = false; q.dead = true; } S.m.respawn.length = 0; };
  // 頭の中を空にして、ボットに戻す。sm: 発煙弾を使ってよいか
  const wake = (a, sm = false) => { [a.ai, a.pid] = AI.get(a.id); Object.assign(a.ai, { seen: {}, tgt: null, tgtPos: null, tgtId: null, seenT: undefined, reactAt: 0, cov: null, hold: null, flank: null, clearing: null, path: null, pathTo: null, nadeT: 0, nadeOk: null, smokePlan: null, smokeT: sm ? 0 : 1e9, suppT: 0, reviving: null, noRev: null, rpgUntil: 0, look: null, req: null, drv: null, board: null, blkT: undefined }); for (const I of S.m.intel || []) I.clear(); };
  const sleep = (a) => { a.ai = null; a.pid = 100 + a.id; };
  const clear = () => { S.nades.length = 0; S.bullets.length = 0; S.blasts.length = 0; S.clouds.length = 0; S.m.respawn.length = 0; S.veh.length = 0; for (const a of S.actors) a.veh = null; };
  clear(); return { G, S, w, m: S.m, put, go, cls, full, only, wake, sleep, clear, R: w.areas[size].rect };
}
const clearAt = (X, x, z, r = 0.5) => { const { w, m, R } = X, y = heightAt(w, x, z); if (x < R[0] + 30 || x > R[2] - 30 || z < R[1] + 30 || z > R[3] - 30 || m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 190) || w.waterAt(x, z) != null) return false; pushOut(w, x, z, y + 0.4, y + 3, r, _t); return !_t[2]; };
// 投げる人の所 (x, z) から向き k の先 len m まで、間に物がなく、投げた物の通る高さまで空いている所。fl: 高さの差の決まり
function lane(X, x, z, k, len, fl) {
  const { w } = X, y = heightAt(w, x, z), ux = Math.sin(k), uz = Math.cos(k);
  for (let r = 0; r <= len + 5; r += 1.5) for (const q of [-2, 0, 2]) { const px = x + ux * r + uz * q, pz = z + uz * r - ux * q; if (!clearAt(X, px, pz, 0.6) || !fl(heightAt(w, px, pz) - y, r)) return null; }
  for (const h of [1.6, 4]) if (!los(w, x, y + h, z, x + ux * len, heightAt(w, x + ux * len, z + uz * len) + h, z + uz * len)) return null;
  return { x, z, y, ux, uz };
}

export default async function () {
  const { check, attempt, done } = suite('13', 'ボットの投げ物が、狙った所に届く');
  const X = arena(), { S, w } = X, T0 = S.actors.filter(a => a.team === 0), A = T0[0], C = T0[1], B = S.actors.find(a => a.team === 1);
  //  見失った敵が d m 先（最後に見た所）にいる時の、ボットの手榴弾。mate: 味方を立たせる所。walk: 分隊の行き先も敵の所にして、投げた後に歩いて行かせる
  const lob = (spot, d, o = {}) => {
    X.clear(); X.cls(A, 'assault'); X.only(A); X.full(A); X.wake(A); A.inv.gear.forEach(g => { if (g.id === 'smoke') g.n = 0; }); X.full(B); const bt = [spot.x + spot.ux * d, spot.z + spot.uz * d], by = o.ty ?? heightAt(w, ...bt); let thrown = null, boom = null, near = null, stun = 0, hurt = 0, low = 100, end = null; const at = [];
    if (o.mate) { X.full(C); X.cls(C, 'assault'); X.sleep(C); }
    X.go(60 * (o.secs || 12), (i) => {
      Object.assign(A.ai, { tgt: null, tgtPos: [bt[0], by, bt[1]], tgtId: B.id, seenT: S.t - 120, flank: null }); X.put(B, X.R[0] + 5, X.R[1] + 5); X.full(B); if (i === 0 || !o.walk) X.put(A, spot.x, spot.z, i === 0 ? Math.atan2(spot.ux, spot.uz) : null, spot.y); else end = Math.hypot(A.x - bt[0], A.z - bt[1]);
      if (o.walk) { const g = { id: 'test', x: bt[0], z: bt[1], r: 4, until: 1e9 }; for (let q = 0; q < 12; q++) S.m.sqGoal[A.team + ':' + q] = g; }
      if (o.mate) { stun = Math.max(stun, C.stun || 0); hurt = Math.max(hurt, 100 - C.hp); X.full(C); X.put(C, ...o.mate); } low = Math.min(low, A.hp); A.hp = 100; A.supp = 0; at.push([A.x, A.z]);
    }).forEach(e => { if (e.e === 'throw' && e.id === A.id && e.type === 'frag') thrown = thrown ?? e.at; if (e.e === 'nade' && e.type === 'frag' && e.by === A.id) { boom = boom || e; near = Math.min(near ?? 1e9, Math.hypot(e.x - at[e.at][0], e.z - at[e.at][1])); } });
    X.sleep(A); return { d, thrown, miss: boom ? Math.hypot(boom.x - bt[0], boom.z - bt[1]) : null, from: boom ? Math.hypot(boom.x - spot.x, boom.z - spot.z) : null, near, stun, hurt, low, end };
  };
  // 場所: 平らな所（高さの差 0.5m まで）・下り・上り
  const find = (n, len, fl, gap = 60) => { const L = [], { R } = X; for (let z = R[1] + 35; z < R[3] - 35 && L.length < n; z += 9) for (let x = R[0] + 35; x < R[2] - 35 && L.length < n; x += 9) { if (L.some(q => Math.hypot(q.x - x, q.z - z) < gap)) continue; for (let k = 0; k < 8; k++) { const q = lane(X, x, z, k * Math.PI / 4, len, fl); if (q) { L.push(q); break; } } } return L; };

  // ---- 1. 平らな所
  await attempt('平らな所', () => {
    const L = find(4, 36, (h) => Math.abs(h) <= 0.5), Q = L.flatMap(s => [10, 14, 18, 22, 26, 30, 34].map(d => lob(s, d)));
    check('平らな所（4 か所・10〜34m 先の敵へ）: 破片手榴弾は、狙った所から 2m までで爆発する', L.length === 4 && Q.every(q => q.miss != null && q.miss <= 2), `${Q.length}回・まん中 ${f1(Q.map(q => q.miss ?? 99).sort((a, b) => a - b)[Q.length >> 1])}m・一番大きい差 ${f1(Math.max(...Q.map(q => q.miss ?? 99)))}m（${L.length ? Q.slice(0, 7).map(q => `${q.d}m先へ ${f1(q.from)}m`).join('、') : ''}）`);
    const N2 = L.flatMap(s => [9, 10, 11, 12, 14].map(d => lob(s, d, { walk: true, secs: 16 })));
    check('投げた後に敵の所へ歩いて行く時（9〜14m 先の敵）: 爆発する時に、爆風の届く 8m の中にいない。傷つかない。爆発した後は、敵のいた所まで行く', N2.length === 20 && N2.every(q => q.near != null && q.near > 8 && q.low === 100 && q.end < 8), `${N2.length}回・爆発の時の一番近い所 ${f1(Math.min(...N2.map(q => q.near ?? 0)))}m・一番減った体力 ${100 - Math.min(...N2.map(q => q.low))}・終わりに敵のいた所まで ${f1(Math.max(...N2.map(q => q.end ?? 99)))}m まで`);
  });

  // 跳ね返るなどして、もう爆風の中にある時は、離れる
  await attempt('近くに落ちた時', () => {
    const s = find(1, 36, (h) => Math.abs(h) <= 0.5)[0], Q = [];
    for (const d of [3, 5, 7]) for (const see of [false, true]) { X.clear(); X.cls(A, 'assault'); X.cls(B, 'assault'); X.only(A, B); X.full(A); X.full(B); X.wake(A); X.sleep(B); X.put(A, s.x, s.z, Math.atan2(s.ux, s.uz)); N.throwNade(S, A, 'frag', 0.15, []); const n = S.nades.at(-1); Object.assign(n, { x: s.x + s.ux * d, z: s.z + s.uz * d, vx: 0, vy: 0, vz: 0, rest: true, t: n.fuse - 3.5 }); n.y = heightAt(w, n.x, n.z) + 0.06; let low = 100, near = null, p = null;
      // see: 30m 先に敵が見えていて、撃ち合っている時
      X.go(60 * 5, () => { X.full(B); X.put(B, ...(see ? [s.x + s.ux * 30, s.z + s.uz * 30] : [X.R[0] + 5, X.R[1] + 5])); const g = { id: 'test', x: s.x + s.ux * 20, z: s.z + s.uz * 20, r: 4, until: 1e9 }; for (let q = 0; q < 12; q++) S.m.sqGoal[A.team + ':' + q] = g; low = Math.min(low, A.hp); A.hp = 100; const q = S.nades.find(q => q.type === 'frag' && q.by === A.id); if (q) p = Math.hypot(q.x - A.x, q.z - A.z); else if (near == null) near = p; }); X.sleep(A); Q.push({ d, see, low, near }); }
    check('自分の手榴弾が 3〜7m 先に落ちた時（爆発まで 3.5 秒。敵が見えない時と、撃ち合っている時）: 爆風の届く 8m の外へ離れて、傷つかない', Q.every(q => q.low === 100 && q.near > 8), Q.map(q => `${q.d}m${q.see ? '・敵が見える' : ''}: 爆発の時 ${f1(q.near)}m・減った体力 ${Math.round(100 - q.low)}`).join('、'));
  });

  // 手榴弾を取り出している間に、敵がまた見えた時・敵を忘れた時: 手榴弾を持ったまま止まらず、銃へ戻す
  await attempt('持ったまま止まらない', () => {
    const L = find(4, 30, (h) => Math.abs(h) <= 0.5), Q = [];
    for (const s of L) for (const see of [true, false]) { X.clear(); X.cls(A, 'assault'); X.cls(B, 'assault'); X.only(A, B); X.full(A); X.full(B); X.wake(A); X.sleep(B); A.inv.gear.forEach(g => { if (g.id === 'smoke') g.n = 0; }); X.put(A, s.x, s.z, Math.atan2(s.ux, s.uz)); const bt = [s.x + s.ux * 25, s.z + s.uz * 25]; let t0 = null, gun = null, shot = null, thrown = false;
      X.go(60 * 20, (i) => { X.full(B); A.hp = 100; A.supp = 0; if (t0 == null && A.ws.slot === 2) t0 = i; if (t0 == null) { Object.assign(A.ai, { tgt: null, tgtPos: [bt[0], heightAt(w, ...bt), bt[1]], tgtId: B.id, seenT: S.t - 120, flank: null }); X.put(A, s.x, s.z); X.put(B, X.R[0] + 5, X.R[1] + 5); } else { if (see) { X.put(B, ...bt, Math.atan2(-s.ux, -s.uz)); if (i === t0) Object.assign(A.ai, { tgt: B.id, tgtPos: [bt[0], heightAt(w, ...bt), bt[1]], tgtId: B.id, seenT: S.t, reactAt: S.t }); } else { X.put(B, X.R[0] + 5, X.R[1] + 5); if (i === t0) Object.assign(A.ai, { tgt: null, tgtPos: null, tgtId: null }); } if (gun == null && A.ws.slot === 0 && A.ws.st === 'ready') gun = i; } }).forEach(e => { if (t0 != null && e.at >= t0 && e.id === A.id) { if (e.e === 'shot' && shot == null) shot = e.at; if (e.e === 'throw') thrown = true; } });
      X.sleep(A); Q.push({ see, gun: gun == null ? null : gun - t0, shot: shot == null ? null : shot - t0, thrown }); }
    const V1 = Q.filter(q => q.see), V0 = Q.filter(q => !q.see);
    check('手榴弾を取り出している間に、25m 先に敵が見えたら: 銃へ戻して、3 秒までに撃ち始める', V1.length === 4 && V1.every(q => q.shot != null && q.shot <= 180), V1.map(q => (q.shot == null ? '20 秒撃たない' : sec(q.shot) + '秒') + (q.thrown ? '（手榴弾を投げた）' : '')).join('、'));
    check('投げる相手がいなくなったら: 2 秒までに銃を持つ', V0.length === 4 && V0.every(q => q.gun != null && q.gun <= 120), V0.map(q => q.gun == null ? '20 秒持ったまま' : sec(q.gun) + '秒').join('、'));
  });

  // ---- 2. 坂・高い所
  await attempt('高さの違う所', () => {
    const dn = find(6, 24, (h, r) => r < 4 ? Math.abs(h) < 1.5 : r > 20 ? h < -2 && h > -9 : h < 1, 40), up = find(6, 24, (h, r) => r < 4 ? Math.abs(h) < 1.5 : r > 20 ? h > 2 && h < 7 : h > -1, 40);
    for (const [name, L] of [['低い所の敵へ（2〜9m 低い）', dn], ['高い所の敵へ（2〜7m 高い）', up]]) { const Q = L.map(s => lob(s, 22)); check(`${name}: 狙った所から 3m まで`, L.length >= 3 && Q.every(q => q.miss != null && q.miss <= 3), `${L.length} か所: ${Q.map((q, i) => `${(heightAt(w, L[i].x + L[i].ux * 22, L[i].z + L[i].uz * 22) - L[i].y).toFixed(1)}m の差で ${f1(q.miss)}m`).join('、')}`); }
    const s = find(1, 40, (h) => Math.abs(h) <= 0.5)[0], Q = []; for (const up of [3, 6, 9]) for (const d of [18, 24, 30]) Q.push({ up, ...lob({ ...s, y: s.y + up }, d) });
    check('建物の 2 階・3 階・屋上の高さ（3・6・9m）から、18〜30m 先の地面へ: 狙った所から 3m まで', Q.every(q => q.miss != null && q.miss <= 3), Q.map(q => `${q.up}m から ${q.d}m 先へ ${f1(q.miss)}m`).join('、'));
  });

  // ---- 3. 発煙弾: 倒れた仲間を起こしに行く時、敵と仲間の間に立つ
  await attempt('起こす時の煙', () => {
    const M = S.actors.filter(a => a.team === 0 && a !== C), L = [], { R } = X, Q = [];
    // 倒れた仲間のまわり 18m と、敵までの 45m が、平らで空いている所
    for (let z = R[1] + 60; z < R[3] - 60 && L.length < 3; z += 11) for (let x = R[0] + 60; x < R[2] - 60 && L.length < 3; x += 11) { if (L.some(q => Math.hypot(q.x - x, q.z - z) < 60)) continue; for (let k = 0; k < 8; k++) { const f = (h) => Math.abs(h) <= 1.2; if (lane(X, x, z, k * Math.PI / 4, 42, f) && lane(X, x, z, k * Math.PI / 4 + Math.PI / 2, 18, f) && lane(X, x, z, k * Math.PI / 4 - Math.PI / 2, 18, f) && lane(X, x, z, k * Math.PI / 4 + Math.PI, 18, f)) { L.push({ x, z, k: k * Math.PI / 4 }); break; } } }
    for (const s of L) for (const side of [-1, 0, 1]) for (const A of M.slice(0, 6)) {
      const kb = s.k + (side === 0 ? Math.PI : side * Math.PI / 2), at = [s.x + Math.sin(kb) * 18, s.z + Math.cos(kb) * 18], e = [s.x + Math.sin(s.k) * 45, s.z + Math.cos(s.k) * 45];
      X.clear(); X.only(A, B, C); X.full(A); X.full(B); X.cls(A, 'medic'); X.cls(B, 'assault'); X.cls(C, 'assault'); X.full(C); X.put(A, ...at, kb + Math.PI); X.put(B, ...e, s.k + Math.PI); X.put(C, s.x, s.z, 0); X.sleep(B); X.sleep(C); X.wake(A, true); Object.assign(C, { down: true, hp: 0, dbno: 100, dbnoCount: 1, downT: S.t, st: 2, stance: 2 }); S.seed = 7;
      let pop = null, hid = 0, look = 0; const dn = C.dbno;
      X.go(60 * 14, (i) => { X.full(B); X.put(B, ...e, s.k + Math.PI); A.hp = 100; A.supp = 0; if (C.down) { C.dbno = dn; X.put(C, s.x, s.z); } const I = S.m.intel[A.team]; if (i < 240 && I) I.set(B.id, { x: B.x, y: B.y, z: B.z, t: S.t, id: B.id }); if (pop && C.down && S.t - pop.t >= 180 && S.t - pop.t <= 420) { look++; if (N.smokeBetween(S, B.x, B.y + 1.6, B.z, C.x, C.y + 0.4, C.z) >= 0.5) hid++; } if (!pop) { const c = (S.clouds || []).find(q => q.type === 'smoke'); if (c) pop = { t: S.t, x: c.x, z: c.z }; } });
      X.sleep(A); if (!pop) continue; const ux = Math.sin(s.k), uz = Math.cos(s.k), rx = pop.x - s.x, rz = pop.z - s.z; Q.push({ side, on: rx * ux + rz * uz, off: Math.abs(rx * uz - rz * ux), hid: look ? hid / look : null }); }
    check('衛生が、敵の見ている所へ起こしに行く時（後ろ・左・右から 18m）: 煙は、倒れた仲間と敵を結ぶ線から 3m まで、仲間の前 2〜9m に立つ', Q.length >= 9 && [-1, 0, 1].every(k => Q.some(q => q.side === k)) && Q.every(q => q.off <= 3 && q.on >= 2 && q.on <= 9), `${Q.length}回・線からの外れ 一番大きい ${f1(Math.max(...Q.map(q => q.off)))}m・仲間の前 ${f1(Math.min(...Q.map(q => q.on)))}〜${f1(Math.max(...Q.map(q => q.on)))}m`);
    check('同じ時: 煙が広がった後（3〜7 秒）、立っている敵から、倒れた仲間が見えない', Q.filter(q => q.hid != null).length >= 6 && Q.every(q => q.hid == null || q.hid >= 0.95), `見た ${Q.filter(q => q.hid != null).length}回・隠れていた割合 一番低い ${Math.round(100 * Math.min(...Q.map(q => q.hid ?? 1)))}%（起こし終わって立った後は数えない）`);
  });

  // ---- 4. 味方を巻き込まない: 爆発する所の近くに味方がいる時
  await attempt('味方', () => {
    const { m, R } = X, base = (x, z) => m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 190), W = [];
    // 高い壁（3m より高い・幅 4m より広い）の 13〜16m 手前から、壁の 8m 向こうの敵へ。味方は、壁の 2.5m 手前に立つ
    for (const b of w.boxes) { if (W.length >= 8) break; if (!b || !b.alive || b.y1 - b.y0 < 2.4 || base(b.x0, b.z0)) continue; const tx = b.x1 - b.x0, tz = b.z1 - b.z0; if (Math.max(tx, tz) < 4 || Math.min(tx, tz) > 1) continue; const nx = tx < tz ? 1 : 0, nz = 1 - nx, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      for (const sg of [1, -1]) { const g = 13 + (W.length % 4), k = Math.min(tx, tz) / 2, x = cx + nx * sg * (k + g), z = cz + nz * sg * (k + g), mx = cx + nx * sg * (k + 2.5), mz = cz + nz * sg * (k + 2.5); if (W.some(q => Math.hypot(q.x - x, q.z - z) < 12) || !clearAt(X, x, z) || !clearAt(X, mx, mz) || Math.abs(heightAt(w, x, z) - heightAt(w, mx, mz)) > 0.8 || Math.abs(heightAt(w, mx, mz) - b.y0) > 0.6) continue; const y = heightAt(w, x, z); if (!los(w, x, y + 1.6, z, cx + nx * sg * (k + 0.1), b.y0 + 1.6, cz + nz * sg * (k + 0.1)) || !los(w, x, y + 1.6, z, cx + nx * sg * (k + 0.1), b.y0 + 2.2, cz + nz * sg * (k + 0.1))) continue; W.push({ x, z, y, ux: -nx * sg, uz: -nz * sg, d: g + 8 + 2 * k, mate: [mx, mz, 0] }); break; } }
    const free = W.map(s => lob(s, s.d)), Q = W.map(s => lob(s, s.d, { mate: s.mate })), hit = W.map((s, i) => ({ s, q: Q[i], f: free[i] })).filter(o => o.f.miss != null && Math.hypot(o.s.x + o.s.ux * o.f.from - o.s.mate[0], o.s.z + o.s.uz * o.f.from - o.s.mate[1]) < 8);
    check('壁に当たって味方の近く（8m の中）で爆発する時: 投げない。味方は、ひるみも傷もない', hit.length >= 4 && hit.every(o => o.q.thrown == null && o.q.stun === 0 && o.q.hurt === 0), `壁 ${W.length} か所のうち、味方がいなければ味方の所の近くで爆発するのは ${hit.length} か所。味方がいる時に投げた ${hit.filter(o => o.q.thrown != null).length}・ひるんだ ${hit.filter(o => o.q.stun > 0).length}・傷ついた ${hit.filter(o => o.q.hurt > 0).length}`);
    const s = find(1, 36, (h) => Math.abs(h) <= 0.5)[0], near = [3, 6].map(k => lob(s, 24, { mate: [s.x + s.ux * 24 + s.uz * k, s.z + s.uz * 24 - s.ux * k, 0] })), off = [11, 14].map(k => lob(s, 24, { mate: [s.x + s.ux * 24 + s.uz * k, s.z + s.uz * 24 - s.ux * k, 0] }));
    check('開けた所: 狙う所の 3m・6m 横に味方がいたら投げない。11m・14m 横なら投げて、味方はひるまない', near.every(q => q.thrown == null) && off.every(q => q.thrown != null && q.stun === 0 && q.hurt === 0), `近い時に投げた ${near.filter(q => q.thrown != null).length}/2・離れた時に投げた ${off.filter(q => q.thrown != null).length}/2`);
  });

  // ---- 5. 試合の中（64 人・10 分と 5 分。東西の組を入れ替えた 2 試合）
  //  途中の物（建物・壁・車・木）や坂に当たって落ちた物は、別に数えて出す（狙った所に届かない。12-26 10:19 の直しには入っていない形）。
  //   始めに当たった所で決める: 物に当たって、狙った所から 3m より手前か 1m より高い。または、投げた所と狙った所を結ぶ線より 0.5m より高い地面（土手・坂の途中）
  await attempt('試合の中', () => {
    const T = []; let fr = 0, self = 0, near = 0, mates = 0, hurt = 0; const per = [];
    for (const [seed, swap, mins] of [[13, false, 10], [21, true, 5]]) {
      const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed, roster: [] }); if (swap) mk().w.areas.medium.hq.reverse(); const G = mk(), { S, w } = G, plan = new Map(), live = new Map(), hp = new Map(), n0 = T.length;
      for (let i = 0; i < 3600 * mins && !S.m.over; i++) {
        for (const a of S.actors) { if (a.ai) plan.set(a.id, [a.ai.tgtPos ? [a.ai.tgtPos[0], a.ai.tgtPos[2], a.ai.tgtPos[1]] : null, a.ai.smokePlan ? [a.ai.smokePlan.x, a.ai.smokePlan.z, heightAt(w, a.ai.smokePlan.x, a.ai.smokePlan.z)] : null]); hp.set(a.id, [a.hp, a.stun || 0, a.alive]); }
        for (const e of step(G, {})) { const a = e.id != null ? S.byId[e.id] : null;
          if (e.e === 'throw' && a && a.ai && (e.type === 'frag' || e.type === 'smoke')) { const t = plan.get(a.id)[e.type === 'frag' ? 0 : 1]; if (t) live.set(e.n, { type: e.type, by: a.id, t, at: [a.x, a.z, a.y], hit: null }); }
          if (e.e === 'bounce' && live.has(e.n) && live.get(e.n).hit == null) { const f = live.get(e.n), g = heightAt(w, e.x, e.z), far = Math.hypot(e.x - f.t[0], e.z - f.t[1]), k = Math.min(1, Math.hypot(e.x - f.at[0], e.z - f.at[1]) / Math.hypot(f.t[0] - f.at[0], f.t[1] - f.at[1])); f.hit = e.y - g > 0.35 ? far > 3 || e.y - f.t[2] > 1 : far > 3 && g - (f.at[2] + (f.t[2] - f.at[2]) * k) > 0.5; }
          if (e.e !== 'nade' || (e.type !== 'frag' && e.type !== 'smoke')) continue; const b = S.byId[e.by]; if (!b || !b.ai) continue;
          for (const [k, f] of live) if (f.by === e.by && f.type === e.type && !S.nades.some(n => n.id === k)) { live.delete(k); T.push({ type: e.type, hit: !!f.hit, miss: Math.hypot(e.x - f.t[0], e.z - f.t[1]) }); break; }
          if (e.type !== 'frag') continue; fr++; if (b.alive && Math.hypot(b.x - e.x, b.z - e.z) < 8 && Math.abs(b.y - e.y) < 4) near++;
          for (const q of S.actors) { const p = hp.get(q.id); if (!p || !p[2] || Math.hypot(q.x - e.x, q.y + 0.9 - e.y, q.z - e.z) > 8.2) continue; if (q === b) { if (q.hp < p[0] || !q.alive) self++; } else if (q.team === b.team) { if (q.stun > p[1] + 0.2) mates++; if (q.hp < p[0] - 0.5) hurt++; } } }
      }
      if (swap) mk().w.areas.medium.hq.reverse(); const L = T.slice(n0); per.push(`種${seed}${swap ? '・入れ替え' : ''}の${mins}分: 破片 ${L.filter(q => q.type === 'frag').length}・発煙 ${L.filter(q => q.type === 'smoke').length}`); }
    const free = T.filter(q => !q.hit), of = (t, L = free) => L.filter(q => q.type === t), txt = (t) => `${of(t).length}発・まん中 ${f1(of(t).map(q => q.miss).sort((a, b) => a - b)[of(t).length >> 1])}m・一番大きい ${f1(of(t).length ? Math.max(...of(t).map(q => q.miss)) : null)}m`;
    check('64 人の試合: 途中の物や坂に当たらなかった投げ物は、9 割が狙った所から 3m まで、全部が 5m まで', free.length >= 12 && free.filter(q => q.miss <= 3).length / free.length >= 0.9 && free.every(q => q.miss <= 5), `破片 ${txt('frag')}、発煙 ${txt('smoke')}。途中の物や坂に当たった: 破片 ${of('frag', T).length - of('frag').length}/${of('frag', T).length}・発煙 ${of('smoke', T).length - of('smoke').length}/${of('smoke', T).length}（${per.join('、')}）`);
    check('同じ試合: 爆発する時に、自分の手榴弾の 8m の中にいる人・傷ついた人はいない。味方の傷もない', fr > 0 && near === 0 && self === 0 && hurt === 0, `破片 ${fr}・8m の中 ${near}・傷ついた ${self}・傷ついた味方 ${hurt}・ひるんだ味方 ${mates}`);
  });
  return done();
}
