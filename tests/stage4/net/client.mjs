// 相手（ゲスト）の側: 別のスレッドで、途中参加の保存から自分の世界を作る。自分は手元で先に動かし、ほかの人は少し前の時刻で間を埋めて見せる
import { parentPort, workerData as D } from 'node:worker_threads';
import fs from 'node:fs';
import { BW, writeInput, unq, WID, PS, YS, YO } from './wire.mjs';
import { Recv, TICK } from './recv.mjs';
import { load } from '../../../src/engine/engine.js';
import { VEH, makeVehicle, vehGrid } from '../../../src/war/vehicles.js';
import { pushOut } from '../../../src/war/world.js';
import { moveActor, tryVault, tryJump } from '../../../src/engine/move.js';
import { stepWeapon } from '../../../src/engine/weapon.js';
import { startUse, supplyNear, kitNear } from '../../../src/engine/usebox.js';
import { stepActs, doAction } from '../../../src/engine/interact.js';
import { applyWorld, packWorld } from '../../../src/war/destruct.js';
import { pack, unpack } from '../../../src/engine/pack.js';
import { leadGen } from '../../../src/war/squad.js';
import { worldText } from './same.mjs';

void WID;
const t00 = performance.now(), G = load(JSON.parse(fs.readFileSync(D.file, 'utf8'))), { S, w } = G, loadMs = performance.now() - t00;
const me = S.actors.find(a => a.pid === 0), dt = 1 / 60; S.predict = true;
const S1 = Object.create(S, { actors: { value: [me] } });
let boxes = (S.ammo || []).map(b => ({ ...b })), lastSelf = -1, tick = 0, cmdSeq = 0, cmdAck = 0; const pend = [], cmds = [], log = [];
const stat = { corr: [], jump: [], replay: 0, self: 0, ms: 0, frames: 0, loadMs, badBase: 0 }, rows = {};

const rcv = new Recv({ rel(m, t, n) {
  if (m.k === 'row') { const R = rows[m.l] || (rows[m.l] = {}); for (const r of m.s || []) R[r[0]] = r; for (const k of m.d || []) R[k] = null; }
  if (m.k === 'row' && m.l === 'box') { for (const r of m.s || []) { const b = boxes.find(q => q.id === r[0]) || (boxes.push({ id: r[0], t: t, hp: 100 }), boxes[boxes.length - 1]); Object.assign(b, { team: r[1], left: r[2], kit: !!r[3], big: !!r[4], x: r[5], y: r[6], z: r[7], aid: r[8], thr: r[9], gad: r[10], by: r[11], drop: !!r[12] }); } for (const k of m.d || []) boxes = boxes.filter(b => b.id !== +k); }
  else if (m.k === 'row' && m.l === 'veh') { for (const [id, type, team] of m.s || []) { let v = S.veh.find(q => q.id === id); if (!v) { v = makeVehicle(S, type, team, 0, 0, 0, w); v.id = id; v.y = -99; } v.team = team; } for (const id of m.d || []) { S.veh = S.veh.filter(v => v.id !== +id); rcv.V.delete(+id); } }
  else if (m.k === 'row' && m.l === 'lead') { for (const [k, id, gen] of m.s || []) { const was = S.m.lead[k]; S.m.lead[k] = { id, gen }; if (k === me.team + ':' + me.squad) log.push(['lead', D.now, id, gen, was && was.gen]); } }
  else if (m.k === 'row' && m.l === 'flag') { for (const [id, o] of m.s || []) { const f = S.m.flags.find(q => q.id === id); if (f) f.owner = o; } }
  else if (m.k === 'row' && m.l === 'tk') { for (const [, a, b] of m.s || []) S.m.tickets = [a, b]; }
  else if (m.k === 'row' && m.l === 'rally') { for (const r of m.s || []) if (r[1] === me.team && r[2] === me.squad) log.push(['rally', D.now, r[0]]); }
  else if (m.k === 'inv') { for (const [id, n] of m.g) { const g = me.inv.gear.find(q => q.id === id); if (g) g.n = n; } if (m.r && me.inv.rpg) [me.inv.rpg.n, me.inv.rpg.in] = m.r; }
  else if (m.k === 'world') { const E = pack([]); applyWorld(w, { boxes: w.boxes.length, n: w._carveN || 0, ham: [], hit: [], add: m.add || E, dead: m.dead || [], dmg: m.dmg || [], decos: (m.decos || []).map(r => r[0]), ramps: (m.ramps || []).map(r => r[0]), cyls: (m.cyls || []).map(r => r[0]), blds: m.blds || [], wires: m.wires || [], cars: m.cars || [], fallen: pack((w.fallen || []).concat(m.fl ? unpack(m.fl) : [])) }); }
  if (n !== (D.relN = (D.relN || 0) + 1)) stat.badBase++;
} });

// 乗り物: いちばん新しい値と、その前の値の速さから、こま t の位置を見積もる（0.4 秒先まで）。自分の体が当たる相手としてだけ使う
const vpos = (q) => [q[0] / PS, q[1] / YS - YO, q[2] / PS, q[3] / 1024 * Math.PI * 2];
function vehAt(t) {
  for (const v of S.veh) { const h = rcv.V.get(v.id); if (!h || !h.length) continue; const n = h[h.length - 1], A = vpos(n.q), p = h.length > 1 ? h[h.length - 2] : null, k = Math.max(0, Math.min(24, t - n.t)); let dx = 0, dz = 0; if (p && t - n.t < 40 && n.t > p.t) { const B = vpos(p.q), g = Math.max(1, Math.min(n.t - p.t, n.w || 1e9)); dx = (A[0] - B[0]) / g; dz = (A[2] - B[2]) / g; } v.x = A[0] + dx * k; v.y = A[1]; v.z = A[2] + dz * k; v.yaw = A[3]; v.spd = Math.hypot(dx, dz) * 60 * Math.sign(dx * Math.sin(A[3]) + dz * Math.cos(A[3]) || 1); v.dead = (n.q[6] >> 7) === 1; }
  if (S.veh.length) vehGrid(S);
}
// 乗り物に押しのけられる（vehicles.js の pushPeople と同じ形で、自分だけ）
const _pp = [0, 0, 0];
function shove() {
  for (const v of S.veh) {
    if (me.veh || !me.alive || me.onVeh === v.id || me.vault) continue; const D0 = VEH[v.type], fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), hw = D0.W / 2 + 0.32, hl = D0.L / 2 + 0.32, dx = me.x - v.x, dz = me.z - v.z, ax = dx * fz - dz * fx, az = dx * fx + dz * fz; if (me.y > v.y + D0.H - 0.1 || me.y + 1.6 < v.y + 0.25 || Math.abs(ax) >= hw || Math.abs(az) >= hl) continue;
    let top = -1; for (const b of D0.hull) if (ax >= b[0] - 0.32 && ax <= b[3] + 0.32 && az >= b[2] - 0.32 && az <= b[5] + 0.32) top = Math.max(top, b[4]); if (top > 0 && me.y >= v.y + top - 0.3) continue;
    const ex = hw - Math.abs(ax), ez = hl - Math.abs(az); if (ex < ez) { const k = Math.sign(ax || 1) * ex; me.x += fz * k; me.z -= fx * k; } else { const k = Math.sign(az || 1) * ez, sp = Math.abs(v.spd || 0); me.x += fx * k; me.z += fz * k; if (sp > 0.5 && az * v.spd > 0) { const q = Math.min(ex + 0.02, (1 + sp * 0.5) * dt) * (Math.abs(ax) > 0.05 ? Math.sign(ax) : me.id % 2 ? 1 : -1); me.x += fz * q; me.z -= fx * q; } }
    pushOut(w, me.x, me.z, me.y + 0.36, me.y + 1.7, 0.3, _pp); if (_pp[2]) { me.x += _pp[0]; me.z += _pp[1]; }
  }
}
// 自分の 1 こま（箱を使う・移動・銃・乗り物に押される）。ホストの engine.js の step と同じ順で、同じ関数を通す
function mine(inp, acts, t) {
  S.t = S1.t = t; vehAt(t - 1); const ev = []; me._inp = { ...inp, act: acts && acts.length ? acts : null };
  for (const ac of acts || []) { if (ac.a === 'usebox') startUse(S, w, me, ac, ev); else if (ac.a === 'cancel' || ac.a === 'gear' || ac.a === 'sprint' || ac.a === 'switch') doAction(S, w, me, ac, ev); else if (ac.a === 'vault' && !tryVault(S, w, me, ev) && ac.jump) tryJump(S, w, me, ev); }
  if (me.alive && !me.down && !me.veh) { moveActor(S, w, me, me._inp, dt, ev); stepWeapon(S, w, me, me._inp, dt, ev); if (me.act && me.act.kind !== 'box') me.act.t += dt; else stepActs(S1, w, dt, ev); if (S.bullets) S.bullets.length = 0; vehAt(t); shove(); }
}
const sum = () => [me.act ? me.act.k : '', me.ws.st, me.ws.rk || '', me.inv.w[0].mags ? me.inv.w[0].mags.length : 0].join('/');
function onFrame(b, now) {
  D.now = now; const r = rcv.frame(b, now); if (!r) return; stat.frames++; cmdAck = Math.max(cmdAck, r.cmdAck); const { t, ackIn, self } = r;
  // 自分: ホストの値へ戻し、まだ使われていない入力をやり直す
  if (!self || t <= lastSelf) return; lastSelf = t; stat.self++;
  const old = [me.x, me.y, me.z], P = pend.find(q => q.n === ackIn), was = me.alive; if (P && me.alive && self.a.alive) stat.corr.push([now, Math.hypot(P.x - self.a.x, P.y - self.a.y, P.z - self.a.z)]);
  while (pend.length && pend[0].n <= ackIn) pend.shift();
  const a0 = D.auth || {}; Object.assign(me, self.a); Object.assign(me.ws, self.ws); me.ws.lastShot = t - self.shotAgo; me.jumpCd = t + self.jump[0]; me.jumpBuf = self.jump[1] ? t + self.jump[1] : -1; self.guns.forEach((g, i) => { const x = me.inv.w[i]; if (x && g) { x.mag = g.mag; x.ch = g.ch; x.res = g.res; x.mags = g.mags; } }); S.ammo = boxes.map(q => ({ ...q }));
  const A = { act: me.act ? me.act.k : '', st: me.ws.st + (me.ws.rk ? ':' + me.ws.rk : ''), mags: me.inv.w[0].mags ? me.inv.w[0].mags.slice().sort().join() : '', hp: Math.round(me.hp) }; for (const k of ['act', 'st', 'mags']) if (A[k] !== a0[k]) log.push(['host.' + k, now, A[k]]); D.auth = A;
  let k = t; for (const q of pend) { mine(q.i, q.acts, ++k); q.x = me.x; q.y = me.y; q.z = me.z; stat.replay++; } if (P && was && me.alive) stat.jump.push([now, Math.hypot(me.x - old[0], me.y - old[1], me.z - old[2])]);
}
// 台本（秒は参加してから）: 走る・しゃがむ・構える・撃つ・乗り越える、補給、2 種類の交換、詰め替え、手当て、起こす、ビーコン
const used = {};
function script(sec) {
  const i = { mx: 0, mz: 0, yaw: 1.2, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false }, acts = [], mv = (a, b) => sec >= a && sec < b;
  const once = (k, a, b, f) => { if (sec >= a && sec < b && !used[k]) { const x = f(); if (x) { used[k] = sec; acts.push(x); log.push(['press', D.now, k]); } } }, near = (f) => { const b = f(S, w, me); return b ? { a: 'usebox', k: b.kit ? 'aid' : 'supply', id: b.id } : null; };
  if (mv(2, 7) || mv(22, 25.5) || mv(28, 34) || mv(62, 86)) { i.yaw = 1.2 + Math.sin(sec * 0.9) * 1.9; i.mz = Math.sin(sec * 0.6) > -0.3 ? 1 : -1; i.mx = Math.sin(sec * 1.3) * 0.7; i.sprint = Math.sin(sec * 0.7) > 0.2 && i.mz > 0; i.stance = Math.sin(sec * 0.35) > 0.85 ? 1 : 0; i.ads = Math.sin(sec * 1.1) > 0.8; i.fire = Math.sin(sec * 2.3) > 0.93; }
  once('乗り越え', 64, 65, () => ({ a: 'vault', jump: true }));
  once('補給', 8, 12, () => near(supplyNear)); once('補給をやめる', 13.2, 14, () => me.act && me.act.kind === 'box' ? { a: 'cancel' } : null); once('補給2', 17, 20, () => near(supplyNear));
  if (used.補給2 && mv(used.補給2 + 1.2, used.補給2 + 1.3)) i.fire = true; // 補給の途中で撃つ
  once('交換', 26, 27, () => ({ a: 'reload', fast: false })); once('交換2度目', 26.2, 27, () => ({ a: 'reload', fast: true }));
  once('詰め替えの1度目', 35, 36, () => ({ a: 'reload', fast: false })); once('詰め替え', 35.36, 36.5, () => ({ a: 'consol', hold: true }));
  once('手当て', 40, 46, () => near(kitNear));
  once('起こす', 48.5, 53, () => { const b = S.actors.find(a => { if (a === me || a.team !== me.team) return false; const q = rcv.last(a.id); return q && Math.floor(q[3] / 1024) === 1 && Math.hypot(q[0][0] / 64 - me.x, q[0][2] / 64 - me.z) < 1.8; }); return b ? { a: 'op', k: 'person', id: b.id, op: 'revive' } : null; });
  once('ビーコン', 56, 57, () => ({ a: 'rally', lg: leadGen(S, me) })); once('古い役職の要請', 59, 60, () => ({ a: 'rally', lg: leadGen(S, me) }));
  return { i, acts };
}
parentPort.on('message', (m) => {
  if (m.end) { const g = me.inv; parentPort.postMessage({ stat, log, rows, relAck: rcv.relAck, relDup: rcv.relDup, dup: rcv.dup, shots: rcv.shots, boxes: boxes.map(b => [b.id, b.team, Math.round(b.left * 10) / 10]).sort((a, b) => a[0] - b[0]), inv: [g.w.map(x => x && [x.mag, x.ch, x.res, x.mags && x.mags.slice()]), g.gear.map(q => [q.id, q.n])], lead: S.m.lead, owner: S.m.flags.map(f => f.owner), tickets: S.m.tickets, world: worldText(packWorld(w), unpack), cmds: cmdSeq, cmdAck, pos: [me.x, me.y, me.z] }); return; }
  const now = D.now = m.now, p0 = performance.now(); for (const b of m.pk) onFrame(b, now);
  let out = null, view = null;
  if (lastSelf >= 0) {
    const n = ++tick, { i, acts } = script(m.sec), q = writeInput(new BW(64), i, null), I = unq(q), pre = sum(); for (const ac of acts) cmds.push({ s: ++cmdSeq, t: n, ac });
    mine(I, acts, S.t + 1); pend.push({ n, i: I, acts, x: me.x, y: me.y, z: me.z }); while (pend.length > 200) pend.shift(); if (acts.length) { const post = sum(); if (post !== pre) log.push(['local', now, acts.map(a => a.a).join() + ' ' + pre + ' → ' + post]); }
    if (n % 2 === 0) {
      const w2 = new BW(2048), L = pend.slice(-12); rcv.ack(w2); w2.u(1, 1); w2.u(L[0].n, 24); w2.u(L.length, 5); let pq = null; for (const x of L) pq = writeInput(w2, x.i, pq);
      const C = cmds.filter(c => c.s > cmdAck).slice(0, 15); w2.u(C.length, 4); for (const c of C) { w2.u(c.s, 12); w2.u(c.t, 24); w2.txt(JSON.stringify(c.ac)); } out = w2.out();
    }
    if (m.view) { const rt = rcv.renderT(now), V = new Float32Array(S.actors.length * 3).fill(NaN); S.actors.forEach((a, k) => { const A = rcv.at(a.id, rt); if (A) V.set(A, k * 3); }); view = { V, rt, buf: rcv.buf, me: [me.x, me.y, me.z] }; }
  }
  stat.ms += performance.now() - p0;
  parentPort.postMessage({ out, view });
});
parentPort.postMessage({ ready: true, loadMs });
