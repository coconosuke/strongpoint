// 作業11: 壁に体を付けて撃つロケット・壁の向こうへ出た車の砲身・水の中のボット。
//   node tests/stage4.mjs 11
// 期待値は、本人の指示（12-25 17:19）から: 撃つ側だけ安全になる形をなくす・水の中のボットが試合の流れを止めない（実装の定数は読まない）
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { eyeOf } from '../../src/engine/combat.js';
import { launchRocket } from '../../src/engine/nades.js';
import { makeInventory } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, groundAt, los, pushOut } from '../../src/war/world.js';
import { command } from '../../src/war/ai.js';
import * as V from '../../src/war/vehicles.js';
import { park } from '../lib/park.mjs';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const deep = (w, x, z) => { const wl = w.waterAt(x, z); return wl == null ? 0 : Math.max(0, wl - heightAt(w, x, z)); };
const SHALLOW = 0.55; // 人がしゃがんでいられる深さ（これより深い所では、低い姿勢で隠れられない）
const _t = [0, 0, 0];
// 敵の本陣の円（武器が使えない）のそばか
const base = (X, a, x, z) => { const h = X.m.hq[1 - a.team]; return Math.hypot(x - h[0], z - h[1]) < 170; };

function arena(size, o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 6, ...o }), { S, w } = G; park(G); step(G, {});
  const AI = new Map(); S.actors.forEach((a, i) => { AI.set(a.id, [a.ai, a.pid]); a.ai = null; a.pid = 100 + i; });
  const put = (a, x, z, yaw, y = heightAt(w, x, z)) => { Object.assign(a, { x, z, y, vx: 0, vz: 0, vy: 0, air: false, swim: false }); if (yaw != null) a.yaw = yaw; };
  const go = (n, inp = {}, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive && !a.ai) { const q = inp[a.id]; I[a.id] = idle(a, (typeof q === 'function' ? q(i) : q) || {}); } for (const v of S.veh) v.idleT = 0; L.push(...step(G, I)); } return L; };
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); Object.assign(a.ws, { slot: 0, next: -1, st: 'ready', t: 0, gear: null, so: 0, cs: null, lt: 0, longTrig: false }); };
  const full = (a, hp = 100) => Object.assign(a, { hp, maxHp: hp, alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, bleed: 0, stun: 0, flinch: 0, supp: 0, spawnProt: 0, hqProt: 0, act: null, oob: 0, pitch: 0, st: 0, stance: 0, stateT: 0 });
  const team = (t) => S.actors.filter(a => a.team === t), only = (...K) => { for (const q of S.actors) if (!K.includes(q)) { q.alive = false; q.dead = true; } S.m.respawn.length = 0; };
  const wake = (a) => { [a.ai, a.pid] = AI.get(a.id); };
  const clear = () => { S.nades.length = 0; S.bullets.length = 0; S.blasts.length = 0; S.m.respawn.length = 0; };
  return { G, S, w, m: S.m, put, go, cls, full, team, only, wake, clear, R: w.areas[size].rect };
}
// 体を付けられる壁: 厚さ lo〜hi m・高さ 1.9m より高い・手前と向こう側に人が立てる。面の向き（nx, nz）は手前の側
function walls(X, lo, hi, max) {
  const { w, R, m } = X, L = [], hq = m.hq;
  for (const b of w.boxes) {
    if (L.length >= max) break; if (!b || !b.alive || hq.some(h => Math.hypot(b.x0 - h[0], b.z0 - h[1]) < 170)) continue; const tx = b.x1 - b.x0, tz = b.z1 - b.z0, t = Math.min(tx, tz), h = b.y1 - b.y0; if (h < 1.9 || Math.max(tx, tz) < 1.6 || t < lo || t >= hi) continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; if (cx < R[0] + 20 || cx > R[2] - 20 || cz < R[1] + 20 || cz > R[3] - 20) continue;
    const nx = tx < tz ? 1 : 0, nz = 1 - nx, x = cx + nx * (t / 2 + 0.45), z = cz + nz * (t / 2 + 0.45), y = groundAt(w, x, z, b.y0 + 0.4); if (Math.abs(y - b.y0) > 0.35) continue; pushOut(w, x, z, y + 0.4, y + 1.7, 0.27, _t); if (_t[2]) continue;
    const ox = cx - nx * (t / 2 + 2.2), oz = cz - nz * (t / 2 + 2.2), oy = groundAt(w, ox, oz, b.y0 + 0.4); if (Math.abs(oy - b.y0) > 1.2) continue; pushOut(w, ox, oz, oy + 0.4, oy + 1.7, 0.5, _t); if (_t[2]) continue;
    L.push({ b, t, nx, nz, cx, cz, x, z, y, yaw: Math.atan2(-nx, -nz), far: [ox, oz, oy], side: (q) => (q.x - cx) * nx + (q.z - cz) * nz });
  }
  return L;
}
// 出撃の後と同じ操作で RPG を持ち、前へ押し付けたまま撃つ。爆発した所と、撃った人の様子
function shoot(X, a, o) {
  const { S, go, cls } = X, inp = (q = {}) => ({ [a.id]: { yaw: o.yaw, pitch: o.pitch || 0, mz: o.mz ?? 1, stance: o.stance || 0, ...q } });
  cls(a, 'engineer'); go(1, inp({ act: [{ a: 'long' }] })); go(110, inp()); X.full(a, o.hp || 100); S.nades.length = 0; const at = { x: a.x, z: a.z, y: a.y }, eye = eyeOf(S, a).slice();
  const L = go(1, inp({ fire: true })), n = S.nades.find(q => q.rocket && q.by === a.id); let e = L.find(q => q.e === 'nade' && q.type === 'rpg'), k = 0, fur = n ? { x: n.x, y: n.y, z: n.z } : null;
  for (; !e && k < 240; k++) { const ev = go(1, inp()); e = ev.find(q => q.e === 'nade' && q.type === 'rpg'); if (!e && n) fur = { x: n.x, y: n.y, z: n.z }; }
  go(4, inp()); return { fired: L.some(q => q.e === 'launch'), e, k, at, eye, fur, hp: a.hp, down: a.down || !a.alive };
}

export default async function () {
  const { check, attempt, done } = suite('11', '壁に付けて撃つRPG・壁の向こうへ出た砲身・水の中のボット');

  // ---- 1. 壁に体を付けて撃った RPG は、壁の手前で爆発し、撃った人も巻き込まれる
  await attempt('壁に付けて撃つ', () => {
    for (const [nm, lo, hi, max] of [['0.35m までの壁', 0.1, 0.35, 14], ['0.35〜0.9m の壁', 0.35, 0.9, 10], ['0.9〜1.6m の生け垣や壁', 0.9, 1.6, 8]]) {
      const X = arena('medium'), { S, w, put, go, full, only, team, clear } = X, a = team(0)[0], b = team(1)[0]; only(a, b); const L = walls(X, lo, hi, max * 3), rows = [];
      for (const q of L) {
        if (rows.length >= max) break; if (!q.b.alive) continue; clear(); full(a); full(b, 1e4); put(b, q.far[0], q.far[1], q.yaw + Math.PI, q.far[2]); put(a, q.x, q.z, q.yaw, q.y); go(25, { [a.id]: { yaw: q.yaw, mz: 1 } }); const s = q.side(a) - q.t / 2; if (s < 0 || s > 0.45) continue;
        const r = shoot(X, a, { yaw: q.yaw }); if (q.b.y1 - r.eye[1] < 0.1) continue; /* 目が壁の上に出ている所は、上を越えて撃てる */ if (!r.fired || !r.e) { rows.push({ ok: false, why: '爆発なし', t: q.t }); continue; }
        const d = q.side(r.e) - q.t / 2; rows.push({ ok: d > -0.12 && d < 0.6, d, down: r.down, t: q.t });
      }
      const bad = rows.filter(r => !r.ok); check(`${nm}: 体を付けて撃つと、壁の手前で爆発する（壁の向こうで爆発しない）`, rows.length >= Math.min(5, max) && !bad.length, `${rows.length - bad.length}/${rows.length} か所${bad.length ? '・だめな所 ' + bad.slice(0, 4).map(r => r.why || `厚さ${r.t.toFixed(2)}m→${r.d.toFixed(2)}m`).join('・') : ''}`);
      check(`${nm}: 撃った人も、自分の爆発で倒れる（撃つ側だけ安全にならない）`, rows.length > 0 && rows.every(r => r.down), `${rows.filter(r => r.down).length}/${rows.length}`);
    }
  });
  await attempt('木に付けて撃つ', () => {
    const X = arena('medium'), { S, w, put, go, full, only, team, clear, R } = X, a = team(0)[0]; only(a); const rows = []; void S;
    for (const c of w.cyls) {
      if (rows.length >= 14) break; if (!c.alive || c.r < 0.12 || c.r > 0.5 || c.y1 - c.y0 < 2.2 || c.x < R[0] + 20 || c.x > R[2] - 20 || c.z < R[1] + 20 || c.z > R[3] - 20 || deep(w, c.x, c.z) > 0 || base(X, a, c.x, c.z)) continue;
      const yaw = rows.length * 0.9, ux = Math.sin(yaw), uz = Math.cos(yaw), x = c.x - ux * (c.r + 0.4), z = c.z - uz * (c.r + 0.4), y = heightAt(w, x, z); if (Math.abs(y - c.y0) > 0.3 || Math.abs(heightAt(w, c.x + ux * 2, c.z + uz * 2) - y) > 0.6) continue; pushOut(w, x, z, y + 0.4, y + 1.7, 0.27, _t); if (_t[2]) continue;
      clear(); full(a); put(a, x, z, yaw, y); const aim = () => Math.atan2(c.x - a.x, c.z - a.z); go(25, { [a.id]: () => ({ yaw: aim(), mz: 1 }) }); if (Math.hypot(c.x - a.x, c.z - a.z) > c.r + 0.5) continue;
      const r = shoot(X, a, { yaw: aim(), mz: 0 }); if (!r.fired || !r.e) { rows.push([c.r, null]); continue; } const yw = Math.atan2(c.x - r.at.x, c.z - r.at.z), d = (r.e.x - c.x) * Math.sin(yw) + (r.e.z - c.z) * Math.cos(yw); rows.push([c.r, d + c.r, r.down]);
    }
    const bad = rows.filter(r => r[1] == null || r[1] > 0.15); check('木の幹に体を付けて撃っても、幹の手前で爆発し、撃った人も倒れる', rows.length >= 8 && !bad.length && rows.every(r => r[2]), `${rows.length - bad.length}/${rows.length} 本${bad.length ? '・だめな所 ' + bad.slice(0, 4).map(r => `太さ${(2 * r[0]).toFixed(2)}m→${r[1] == null ? 'なし' : r[1].toFixed(2) + 'm'}`).join('・') : ''}`);
  });
  await attempt('足もとの地面', () => {
    const X = arena('medium'), { w, put, full, only, team, clear, go, R } = X, a = team(0)[0]; only(a); const rows = [];
    for (let i = 0; i < 400 && rows.length < 10; i++) { const x = R[0] + 60 + (i * 37) % (R[2] - R[0] - 120), z = R[1] + 60 + (i * 71) % (R[3] - R[1] - 120), y = heightAt(w, x, z); if (deep(w, x, z) || base(X, a, x, z) || [0, 1, 2, 3].some(k => Math.abs(heightAt(w, x + Math.sin(k * 1.57) * 2, z + Math.cos(k * 1.57) * 2) - y) > 0.15)) continue; pushOut(w, x, z, y + 0.3, y + 1.7, 1.6, _t); if (_t[2]) continue;
      clear(); full(a); put(a, x, z, i, y); go(50, { [a.id]: { yaw: i, stance: 2 } }); const r = shoot(X, a, { yaw: i, pitch: -0.75, mz: 0, stance: 2 }); rows.push(r.fired && r.e ? [r.e.y - heightAt(w, r.e.x, r.e.z), r.down] : [null]); }
    check('伏せて足もとの地面へ撃つと、地面の上で爆発し、撃った人も倒れる（地面の下を抜けない）', rows.length >= 6 && rows.every(r => r[0] != null && r[0] > -0.12 && r[0] < 0.7 && r[1]), rows.map(r => r[0] == null ? 'なし' : r[0].toFixed(2) + (r[1] ? '' : '×')).join(' '));
  });
  await attempt('離れて撃つ', () => {
    const X = arena('medium'), { S, w, put, full, only, team, clear, go } = X, a = team(0)[0], b = team(1)[0]; only(a, b); const L = walls(X, 0.1, 0.9, 200), rows = []; full(b);
    for (const q of L) { if (rows.length >= 8) break; const x = q.cx + q.nx * (q.t / 2 + 9), z = q.cz + q.nz * (q.t / 2 + 9), y = groundAt(w, x, z, q.b.y0 + 0.5); if (Math.abs(y - q.b.y0) > 0.4 || deep(w, x, z)) continue; pushOut(w, x, z, y + 0.4, y + 1.7, 0.5, _t); if (_t[2] || !los(w, x, y + 1.54, z, q.cx + q.nx * (q.t / 2 + 0.3), y + 1.54, q.cz + q.nz * (q.t / 2 + 0.3))) continue;
      clear(); full(a); put(b, X.R[0] + 5, X.R[1] + 5); put(a, x, z, q.yaw, y); go(5, { [a.id]: { yaw: q.yaw } }); const r = shoot(X, a, { yaw: q.yaw, mz: 0 }); if (!r.fired) continue; const d = r.e ? q.side(r.e) - q.t / 2 : NaN; if (Math.abs((r.e ? r.e.x - q.cx : 0) * q.nz + (r.e ? r.e.z - q.cz : 0) * q.nx) > Math.max(q.b.x1 - q.b.x0, q.b.z1 - q.b.z0) / 2) continue; rows.push([d, r.hp]); }
    check('9m 離れて撃てば、今までどおり壁に当たって爆発し、撃った人は倒れない', rows.length >= 5 && rows.every(r => r[0] > -0.3 && r[0] < 0.6 && r[1] > 0), rows.map(r => r[0].toFixed(2)).join(' '));
    // 開けた所: 出る所は変わらない（目から向きに 0.9m 先・2cm 下）
    const off = []; for (let i = 0; i < 60; i++) { const x = X.R[0] + 60 + (i * 53) % (X.R[2] - X.R[0] - 120), z = X.R[1] + 60 + (i * 97) % (X.R[3] - X.R[1] - 120), y = heightAt(w, x, z), yaw = i * 0.7; pushOut(w, x, z, y + 0.3, y + 1.9, 1.4, _t); if (_t[2] || deep(w, x, z)) continue; full(a); put(a, x, z, yaw, y); go(2, { [a.id]: { yaw } }); a.pitch = 0.15; a._capT = -1; const eye = eyeOf(S, a).slice(); clear(); const n = launchRocket(S, a, [], w), sp = Math.hypot(n.vx, n.vy, n.vz); off.push(Math.hypot(n.x - eye[0] - n.vx / sp * 0.9, n.y + 0.02 - eye[1] - n.vy / sp * 0.9, n.z - eye[2] - n.vz / sp * 0.9)); }
    check('まわりに何もない所では、ロケットの出る所と向きは今までと同じ', off.length >= 20 && Math.max(...off) < 0.005, `${off.length} 回・ずれの最大 ${(100 * Math.max(...off)).toFixed(2)}cm`);
  });

  // ---- 2. 車の砲身が壁の向こうへ出ていても、弾は壁の手前から出る
  await attempt('壁の向こうへ出た砲身', () => {
    const out = [], openRows = [];
    for (const type of Object.keys(V.VEH).filter(k => V.VEH[k].turret)) {
      const X = arena('large'), { S, w, put, full, only, team, clear, go, R } = X, D = V.VEH[type], T = D.turret, v = S.veh.find(q => q.type === type) ; if (!v) { out.push([type, '車がない']); continue; }
      const a = team(v.team)[0], e = team(1 - v.team)[0]; only(a, e); const si = D.seats.findIndex(s => s.gun), reach = T.gz + T.len, py = T.y + T.gy, list = []; for (const q of S.veh) if (q !== v) { q.dead = true; q.x = R[0] - 500; }
      // 車を壁に沿わせて止め、砲塔だけを壁へ向ける
      for (const b of w.boxes) { if (list.length >= 4) break; if (!b || !b.alive || b.kind === 'hedge') continue; const tx = b.x1 - b.x0, tz = b.z1 - b.z0, t = Math.min(tx, tz), Ln = Math.max(tx, tz), nx = tx < tz ? 1 : 0, nz = 1 - nx; if (Ln < 4 || t < 0.1) continue; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; if (cx < R[0] + 30 || cx > R[2] - 30 || cz < R[1] + 30 || cz > R[3] - 30) continue;
        for (const sg of [1, -1]) { const d = D.W / 2 + 0.45, x = cx + sg * nx * (t / 2 + d), z = cz + sg * nz * (t / 2 + d), g = heightAt(w, x, z); if (reach < d + t + 0.35 || b.y1 < g + py + 0.35 || b.y0 > g + py - 0.35 || deep(w, x, z)) continue; let ok = true;
          for (let k = -D.L / 2; k <= D.L / 2 && ok; k += 1) { const px = x + nz * k, pz = z + nx * k; if (Math.abs(heightAt(w, px, pz) - g) > 0.2) ok = false; else { pushOut(w, px, pz, g + 0.6, g + 2, D.W / 2, _t); if (_t[2]) ok = false; } }
          if (ok) { list.push({ b, t, x, z, sg, nx: sg * nx, nz: sg * nz, cx, cz, yaw: nx ? 0 : Math.PI / 2, wall: Math.atan2(-sg * nx, -sg * nz) }); break; } } }
      const seat = () => { v.seats.fill(null); v.seats[si] = a.id; a.veh = { id: v.id, seat: si }; }, stop = () => Object.assign(v, { spd: 0, vx: 0, vz: 0, hp: v.hp0 || v.hp, prot: 0, idleT: 0 });
      for (const q of list) for (const mode of T.coax ? ['ap', 'mg'] : [null]) {
        clear(); full(a, 1e5); full(e, 1e5); Object.assign(v, { x: q.x, z: q.z, y: heightAt(w, q.x, q.z), yaw: q.yaw, tYaw: 0, tPitch: 0, dead: false, gun: null }); if (mode) v.gunMode = mode; stop(); seat(); put(e, q.cx - q.nx * (q.t / 2 + 6), q.cz - q.nz * (q.t / 2 + 6)); const x0 = v.x, z0 = v.z;
        go(260, { [a.id]: { yaw: q.wall, pitch: 0 } }, stop); if (v.gun) v.gun.rl = 0; const alive = q.b.alive, m0 = V.turretMuzzle(v).slice(), side = (p) => (p[0] - q.cx) * q.nx + (p[2] - q.cz) * q.nz - q.t / 2; if (Math.hypot(v.x - x0, v.z - z0) > 0.4 || !alive || side(m0) > -q.t - 0.1) { out.push([type, '置けない']); continue; }
        const ev = go(mode === 'ap' ? 2 : 24, { [a.id]: (i) => ({ yaw: q.wall, pitch: 0, fire: mode !== 'ap' || i === 1 }) }, stop), shots = ev.filter(s => s.e === 'shot' && s.mount === v.id && !!s.main === (mode === 'ap')); out.push([type + (mode === 'mg' ? '（同軸）' : ''), shots.length ? Math.min(...shots.map(s => side([s.x, s.y, s.z]))) : null, side(m0), shots.length]); }
      // 開けた所: 出る所は砲口のまま
      for (let i = 0, n = 0; i < 300 && n < 2; i++) { const x = R[0] + 90 + (i * 61) % (R[2] - R[0] - 180), z = R[1] + 90 + (i * 89) % (R[3] - R[1] - 180), y = heightAt(w, x, z); if (deep(w, x, z) || [0, 1, 2, 3].some(k => Math.abs(heightAt(w, x + Math.sin(k * 1.57) * 5, z + Math.cos(k * 1.57) * 5) - y) > 0.25)) continue; pushOut(w, x, z, y + 0.4, y + 3, 7.5, _t); if (_t[2]) continue; n++; clear(); full(a, 1e5); Object.assign(v, { x, z, y, yaw: i, tYaw: 0, tPitch: 0, gun: null, gunMode: T.coax ? 'mg' : v.gunMode }); stop(); seat(); go(30, { [a.id]: { yaw: v.yaw, pitch: 0.05 } }, stop); const ev = go(8, { [a.id]: { yaw: v.yaw, pitch: 0.05, fire: true } }, stop), m = V.turretMuzzle(v), s = ev.filter(q => q.e === 'shot' && q.mount === v.id).at(-1); openRows.push([type, s ? Math.hypot(s.x - m[0], s.y - m[1], s.z - m[2]) : null]);
        const ci = D.seats.findIndex(q => q.cmdr); if (ci >= 0 && D.cmg) { clear(); v.seats.fill(null); v.seats[ci] = a.id; a.veh = { id: v.id, seat: ci }; go(30, { [a.id]: { yaw: v.yaw, pitch: 0.05 } }, stop); const e2 = go(8, { [a.id]: { yaw: v.yaw, pitch: 0.05, fire: true } }, stop), c = V.cmgMuzzle(v), q = e2.filter(z => z.e === 'shot' && z.mount === v.id).at(-1) || e2.filter(z => z.e === 'shot' && z.id === a.id).at(-1); openRows.push([type + '（車長）', q ? Math.hypot(q.x - c[0], q.y - c[1], q.z - c[2]) : null]); } }
    }
    const got = out.filter(r => typeof r[1] === 'number'), bad = got.filter(r => r[1] < -0.02), kinds = new Set(got.map(r => r[0]));
    check('砲身が壁の向こうへ突き出ていても、弾は壁の手前から出る（戦車・装甲車・銃座）', kinds.size >= 4 && !bad.length, `${[...kinds].join('・')}・${got.length - bad.length}/${got.length} 回${bad.length ? '・向こうから出た ' + bad.slice(0, 4).map(r => `${r[0]} ${r[1].toFixed(1)}m`).join('・') : ''}`);
    check('開けた所では、弾は今までどおり砲口から出る', openRows.length >= 6 && openRows.every(r => r[1] != null && r[1] < 0.05), openRows.map(r => `${r[0]} ${r[1] == null ? 'なし' : (100 * r[1]).toFixed(1) + 'cm'}`).join('・'));
  });

  // ---- 2b. 砲口の前がふさがっている車のボットは、目の前の壁へ撃ち続けない（自分の車を傷つけない）
  await attempt('砲口がふさがった車のボット', () => {
    const rows = []; for (const type of ['btr82', 'lav25', 't90', 'm1']) {
      const X = arena('large'), { S, w, put, full, only, team, clear, go, cls, wake, R, m } = X, D = V.VEH[type], T = D.turret, v = S.veh.find(q => q.type === type), a = team(v.team)[0], e = team(1 - v.team)[0], si = D.seats.findIndex(s => s.gun); only(a, e); for (const q of S.veh) if (q !== v) { q.dead = true; q.x = R[0] - 500; } let got = 0;
      const seat = () => { v.seats.fill(null); v.seats[si] = a.id; a.veh = { id: v.id, seat: si }; };
      for (const b of w.boxes) { if (got >= 2) break; if (!b || !b.alive || b.kind === 'hedge') continue; const tx = b.x1 - b.x0, tz = b.z1 - b.z0, t = Math.min(tx, tz), Ln = Math.max(tx, tz), nx = tx < tz ? 1 : 0, nz = 1 - nx; if (Ln < 2.5 || t < 0.15 || t > 0.8) continue; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; if (cx < R[0] + 90 || cx > R[2] - 90 || cz < R[1] + 90 || cz > R[3] - 90 || m.hq.some(h => Math.hypot(cx - h[0], cz - h[1]) < 230)) continue;
        spot: for (const sg of [1, -1]) for (const along of [0, Ln / 2 - 0.4, 0.4 - Ln / 2]) { const d = D.W / 2 + 0.5, x = cx + sg * nx * (t / 2 + d) + nz * along, z = cz + sg * nz * (t / 2 + d) + nx * along, g = heightAt(w, x, z); if (deep(w, x, z) || b.y1 < g + T.y + T.gy + 0.25 || b.y0 > g + T.y) continue; let ok = true; for (let k = -D.L / 2; k <= D.L / 2 && ok; k += 1) { const px = x + nz * k, pz = z + nx * k; if (Math.abs(heightAt(w, px, pz) - g) > 0.25) ok = false; else { pushOut(w, px, pz, g + 0.6, g + 2, D.W / 2, _t); if (_t[2]) ok = false; } } if (!ok) continue;
          for (const face of [0, Math.PI]) for (let q = -6; q <= 6; q++) for (const far of [45, 65]) { const dir = Math.atan2(-sg * nx, -sg * nz) + q * 0.12, ex = x + Math.sin(dir) * far, ez = z + Math.cos(dir) * far, ey = heightAt(w, ex, ez); if (deep(w, ex, ez) || m.hq.some(h => Math.hypot(ex - h[0], ez - h[1]) < 200)) continue; pushOut(w, ex, ez, ey + 0.4, ey + 1.7, 0.4, _t); if (_t[2]) continue;
            Object.assign(v, { x, z, y: g, yaw: (nx ? 0 : Math.PI / 2) + face, tPitch: 0, dead: false, spd: 0, vx: 0, vz: 0, hp: v.hp0, prot: 0, gun: null }); v.tYaw = Math.atan2(Math.sin(dir - v.yaw), Math.cos(dir - v.yaw)); clear(); full(a, 1e5); full(e, 1e5); cls(a, 'support'); seat(); put(e, ex, ez, dir + Math.PI); a.yaw = dir; S.t += 1; go(1, { [a.id]: { yaw: dir } }, () => { v.spd = 0; }); a._capT = -1; const eye = eyeOf(S, a); if (!los(w, eye[0], eye[1], eye[2], ex, ey + 1.3, ez)) continue; const pd = [0, 0, 0], pm = V.turretMuzzle(v, [0, 0, 0], pd), px = pm[0] - pd[0] * T.len, py = pm[1] - pd[1] * T.len, pz = pm[2] - pd[2] * T.len; if (los(w, px, py, pz, px + pd[0] * (T.len + 1), py + pd[1] * (T.len + 1), pz + pd[2] * (T.len + 1)) || !b.alive) continue;
            // ここから本物のボット（1 人で砲手の席）: 30 秒。撃った数・自分の弾で受けた傷・動いた長さ
            wake(a); Object.assign(a.ai, { tgt: null, seen: {}, drv: null, gunT: null, vehStill: 0, blkT: null }); let shots = 0, hurt = 0, move = 0; const h0 = v.hp; for (let i = 0; i < 60 * 30; i++) { e.x = ex; e.z = ez; e.hp = 1e5; const ev = go(1); for (const z2 of ev) { if (z2.e === 'shot' && z2.mount === v.id) shots++; if (z2.e === 'vehDmg' && z2.v === v.id && z2.by === a.id) hurt += z2.d; } move = Math.max(move, Math.hypot(v.x - x, v.z - z)); } a.ai = null; a.pid = 100; rows.push([type, shots, hurt, move, h0]); got++; break spot; } } }
    }
    const kinds = new Set(rows.map(r => r[0])); check('壁のすぐ横に止まり、敵は見えるが砲口がふさがっている車のボットは、自分の弾で自分の車をほとんど傷つけない（30 秒で耐久の 2% まで）', rows.length >= 4 && kinds.size >= 2 && rows.every(r => r[2] <= r[4] * 0.02), rows.map(r => `${r[0]} 撃った${r[1]}・傷${Math.round(r[2])}・動いた${r[3].toFixed(0)}m`).join(' / ') || '場所がない');
    check('そのボットは、撃てないまま止まり続けない（30 秒のうちに、撃つか、3m より動く。1 人で砲手の席にいる）', rows.length >= 4 && rows.every(r => r[1] > 0 || r[3] > 3), rows.map(r => `${r[0]} 撃った${r[1]}・動いた${r[3].toFixed(1)}m`).join(' / ') || '場所がない');
  });
  await attempt('試合の中の車とRPG', () => {
    const rows = []; for (const [seed, swap, min] of [[3, true, 5], [7, false, 4]]) { const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed, roster: [] }); if (swap) mk().w.areas.medium.hq.reverse(); const G = mk(), { S } = G, self = new Map(), fly = new Map(); let shells = 0, rpg = 0, feet = 0; for (let i = 0; i < 3600 * min && !S.m.over; i++) for (const e of step(G, {})) { if (e.e === 'launch' && e.type === 'rpg') { rpg++; const s = S.byId[e.id]; fly.set(e.id, [s.x, s.z]); } if (e.e === 'nade' && e.type === 'rpg' && fly.has(e.by)) { const q = fly.get(e.by); fly.delete(e.by); if (Math.hypot(e.x - q[0], e.z - q[1]) < 4.5) feet++; } if (e.e === 'shot' && e.mount != null) shells++; if (e.e === 'vehDmg' && e.by >= 0) { const s = S.byId[e.by]; if (s && s.veh && s.veh.id === e.v && /^(he|ap|bullet)/.test(e.why)) self.set(e.v, (self.get(e.v) || 0) + e.d / (S.veh.find(v => v.id === e.v) || { hp0: 1e9 }).hp0); } } if (swap) mk().w.areas.medium.hq.reverse(); rows.push([seed, shells, self.size ? Math.max(...self.values()) : 0, rpg, feet]); }
    check('ボットの試合で、自分の弾で自分の車を傷つける量は、1 台で耐久の 1 割まで', rows.every(r => r[1] > 100 && r[2] <= 0.1), rows.map(r => `シード${r[0]}: 車の弾 ${r[1]} 発・いちばん多い車 ${(100 * r[2]).toFixed(1)}%`).join('・'));
    check('ボットの試合で、撃った人の足もと（4.5m まで）で爆発する RPG は、30 発に 1 発まで（撃った後に人が横切る分だけ）', rows.reduce((n, r) => n + r[3], 0) >= 20 && rows.reduce((n, r) => n + r[4], 0) <= rows.reduce((n, r) => n + r[3], 0) / 30, rows.map(r => `シード${r[0]}: ${r[3]} 発のうち ${r[4]}`).join('・'));
  });

  // ---- 2c. 目の前がふさがっている工兵のボットは、RPG を撃たない（ボットは車を透かして敵を見つける。撃つと自分の足もとで爆発する）
  await attempt('車や人のすぐ後ろのRPG', () => {
    const out = {}; for (const kind of ['味方の車', '味方の人', '何もない']) {
      const X = arena('medium'), { S, w, put, full, only, team, clear, go, cls, wake, R } = X, [a, f] = team(0), e = team(1)[0], rows = out[kind] = []; only(a, e, f); const v = S.veh.find(q => q.team === 0 && V.VEH[q.type].tank) || S.veh.find(q => q.team === 0), D = V.VEH[v.type]; for (const q of S.veh) if (q !== v || kind !== '味方の車') { q.dead = true; q.x = R[0] - 500; }
      for (let i = 0; i < 900 && rows.length < 6; i++) {
        const x = R[0] + 80 + (i * 61) % (R[2] - R[0] - 160), z = R[1] + 80 + (i * 97) % (R[3] - R[1] - 160), y = heightAt(w, x, z), yaw = i * 0.7, ux = Math.sin(yaw), uz = Math.cos(yaw), gap = kind === '味方の車' ? D.W / 2 + [0.6, 1.4, 2.4][rows.length % 3] : [1.2, 2.2, 3.2][rows.length % 3], ex = x + ux * 45, ez = z + uz * 45, ey = heightAt(w, ex, ez), ax = x - ux * gap, az = z - uz * gap;
        if (deep(w, x, z) || deep(w, ex, ez) || base(X, a, x, z) || base(X, e, ex, ez) || Math.abs(ey - y) > 1.2 || [0, 1, 2, 3, 4, 5].some(k => Math.abs(heightAt(w, x + Math.sin(k * 1.05) * 6, z + Math.cos(k * 1.05) * 6) - y) > 0.3)) continue; pushOut(w, x, z, y + 0.4, y + 2.5, 5, _t); if (_t[2]) continue; pushOut(w, ex, ez, ey + 0.4, ey + 1.7, 0.6, _t); if (_t[2] || !los(w, ax, y + 1.5, az, ex, ey + 0.9, ez)) continue;
        clear(); cls(a, 'engineer'); full(a, 1e5); full(e, 1e5); full(f, 1e5); put(a, ax, az, yaw); put(e, ex, ez, yaw + Math.PI); if (kind === '味方の人') put(f, x, z, yaw); else { put(f, R[0] + 5, R[1] + 5); } if (kind === '味方の車') { Object.assign(v, { x, z, y, yaw: yaw + Math.PI / 2, dead: false, spd: 0, vx: 0, vz: 0, hp: v.hp0, prot: 0, noB: 1e12 }); v.seats.fill(null); }
        wake(a); Object.assign(a.ai, { tgt: null, seen: {}, rpgT: 0, rpgUntil: 0, board: null }); let n = 0, near = 0, from = null; for (let k = 0; k < 60 * 14; k++) { e.x = ex; e.z = ez; a.hp = 1e5; if (kind === '味方の人') { const q = Math.atan2(ex - a.x, ez - a.z); put(f, a.x + Math.sin(q) * gap, a.z + Math.cos(q) * gap, q); f.hp = 1e5; } if (kind === '味方の車') Object.assign(v, { x, z, spd: 0, vx: 0, vz: 0, hp: v.hp0 }); for (const q of go(1, { [e.id]: { stance: 1 } })) { if (q.e === 'launch' && q.id === a.id && q.type === 'rpg') { n++; from = [a.x, a.y, a.z]; } if (q.e === 'nade' && q.type === 'rpg' && q.by === a.id && from && Math.hypot(q.x - from[0], q.z - from[2]) < 4.5) near++; } } a.ai = null; a.pid = 100; rows.push([n, near]); }
    }
    for (const kind of ['味方の車', '味方の人']) check(`${kind}のすぐ後ろにいる工兵のボットは、RPG を自分の足もとで爆発させない（14 秒）`, out[kind].length >= 4 && out[kind].every(r => !r[1]), out[kind].map(r => `撃った${r[0]}・足もと${r[1]}`).join(' / ') || '場所がない');
    check('目の前に何もなければ、工兵のボットは今までどおり RPG を撃つ', out['何もない'].length >= 4 && out['何もない'].filter(r => r[0] > 0).length >= out['何もない'].length * 0.6 && out['何もない'].every(r => !r[1]), out['何もない'].map(r => `撃った${r[0]}・足もと${r[1]}`).join(' / ') || '場所がない');
  });

  // ---- 3. 水の中のボットは、止まらずに岸へ進む
  const riverSpots = (X, n) => { const { w, R } = X, L = []; for (let z = R[1] + 40; z < R[3] - 40; z += 11) for (let x = R[0] + 40; x < R[2] - 40; x += 3) { if (deep(w, x, z) < 2.4) continue; let bank = 99; for (let k = 0; k < 16; k++) for (let d = 2; d < bank; d += 1) if (deep(w, x + Math.sin(k * 0.3927) * d, z + Math.cos(k * 0.3927) * d) <= SHALLOW) { bank = d; break; } if (bank >= 6 && bank <= 14) L.push([x, z, bank]); } const o = []; for (let i = 0; i < n; i++) o.push(L[Math.floor((i + 0.5) * L.length / n)]); return o; };
  await attempt('敵が見えている時', () => {
    const rows = []; for (const size of ['medium']) {
      const X = arena(size), { S, w, put, full, only, team, clear, go, cls, wake, G } = X, a = team(0)[0], e = team(1)[0]; only(a, e); void G; for (const q of S.veh) { q.dead = true; q.x = -900; }
      for (const [x, z, bank] of riverSpots(X, 8)) {
        // 敵: 20〜45m 離れた岸の、泳ぐ人の頭が見える所
        let E = null; const top = w.waterAt(x, z); for (let d = 22; d < 46 && !E; d += 3) for (let k = 0; k < 24 && !E; k++) { const ex = x + Math.sin(k * 0.2618) * d, ez = z + Math.cos(k * 0.2618) * d, y = heightAt(w, ex, ez); if (deep(w, ex, ez) > 0 || y - top > 5) continue; pushOut(w, ex, ez, y + 0.4, y + 1.7, 0.4, _t); if (_t[2] || !los(w, ex, y + 1.5, ez, x, top + 0.15, z)) continue; E = [ex, ez]; } if (!E) continue;
        clear(); cls(a, 'assault'); full(a, 1e5); full(e, 1e5); put(a, x, z, Math.atan2(E[0] - x, E[1] - z), top - 1.5); a.swim = true; put(e, E[0], E[1], Math.atan2(x - E[0], z - E[1])); wake(a); a.ai.shore = null; let still = 0, run = 0, max = 0, out = null, deny = 0, seen = 0; const p = [a.x, a.z];
        for (let i = 0; i < 60 * 25 && out == null; i++) { const ev = go(1); deny += ev.filter(q => q.e === 'deny' && q.id === a.id && q.why === 'swim').length; if (a.ai.tgt) seen++; if (i > 20 && a.swim) { if (Math.hypot(a.x - p[0], a.z - p[1]) < 0.006) { still++; run++; max = Math.max(max, run); } else run = 0; } p[0] = a.x; p[1] = a.z; if (!a.swim && deep(w, a.x, a.z) <= SHALLOW) out = i / 60; } a.ai = null; a.pid = 100; rows.push({ bank, out, still: still / 60, max: max / 60, deny, seen: seen / 60 }); }
    }
    const d = rows.map(r => `岸まで${r.bank}m→${r.out == null ? '上がらない' : r.out.toFixed(1) + '秒'}${r.still > 0.3 ? `（止まった${r.still.toFixed(1)}秒）` : ''}`).join('・');
    check('泳いでいる時に岸の敵が見えても、泳ぐのをやめず、25 秒のうちに岸へ上がる', rows.length >= 5 && rows.every(r => r.out != null) && rows.filter(r => r.seen > 0.5).length >= 3, d);
    check('その間、水の中で 1 秒より長く止まらない。水の中でできない操作を押し続けない', rows.length >= 5 && rows.every(r => r.max <= 1 && r.deny <= 3), rows.map(r => `${r.max.toFixed(1)}秒/${r.deny}回`).join('・'));
  });
  await attempt('分隊の行き先', () => {
    for (const [nm, o, sizes, pre] of [['コンクエストの回り込みの中継点', {}, ['medium', 'large'], 'wp'], ['チームデスマッチの行き先', { wmode: 'tdm' }, ['small', 'medium'], 'pt']]) for (const size of sizes) {
      const X = arena(size, { per: undefined, ...o }), { S, w, m, R } = X; let n = 0, wet = 0, max = 0, far = 0; const h = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
      for (let i = 0; i < 160; i++) { for (const a of S.actors) { Object.assign(a, { alive: true, dead: false, down: false }); const q = (a.squad ?? 0) * 7 + a.team * 3; a.x = R[0] + 20 + h(i, q) * (R[2] - R[0] - 40); a.z = R[1] + 20 + h(i, q + 1) * (R[3] - R[1] - 40); } if (m.flags) m.flags.forEach((f, k) => { f.owner = [-1, 0, 1][Math.floor(h(i, 90 + k) * 3)]; }); m.sqGoal = {}; m.sqT = {}; m.sqOrder = {}; S.t += 60 * 100; command(S, w); for (const g of Object.values(m.sqGoal)) if (g && typeof g === 'object' && String(g.id).startsWith(pre)) { n++; const d = deep(w, g.x, g.z); if (d > SHALLOW) wet++; max = Math.max(max, d); if (g.x < R[0] || g.x > R[2] || g.z < R[1] || g.z > R[3]) far++; } }
      check(`${nm}（${{ small: 32, medium: 64, large: 128 }[size]}人）は、泳ぐ深さの水の中に置かない。戦場の外にも出ない`, n >= 40 && !wet && !far, `${n} 個のうち 水の中 ${wet}・いちばん深い所 ${max.toFixed(2)}m`);
    }
  });
  await attempt('橋の下', () => {
    const X = arena('medium'), { S, w, put, full, only, team, clear, go, cls, wake } = X, a = team(0)[0], v = S.veh.find(q => q.team === 0 && /car|suv|pickup|truck|humvee|buggy/i.test(q.type)) || S.veh.find(q => q.team === 0), rows = []; only(a);
    for (const B of w.bridges) { const zc = (B.z0 + B.z1) / 2; let best = null; for (let x = B.x0; x < B.x1; x += 1) if (deep(w, x, zc) > 2 && (!best || deep(w, x, zc) > best[1])) best = [x, deep(w, x, zc)]; if (!best) continue; const x = best[0], top = groundAt(w, x, zc, 99), wl = w.waterAt(x, zc); if (top - wl < 1.6) continue;
      clear(); for (const q of S.veh) if (q !== v) { q.dead = true; q.x = -900; } cls(a, 'assault'); full(a); Object.assign(v, { x, z: zc, y: top, yaw: Math.PI / 2, spd: 0, dead: false }); v.seats.fill(null); put(a, x, zc, 0, wl - 1.5); a.swim = true; wake(a); let press = 0, far = 0; for (let i = 0; i < 60 * 12; i++) { Object.assign(v, { x, z: zc, spd: 0 }); const ev = go(1); press += ev.filter(q => q.e === 'deny' && q.id === a.id && /^veh/.test(q.why || '')).length; far = Math.max(far, Math.hypot(a.x - x, a.z - zc)); } a.ai = null; a.pid = 100; rows.push([far, press, a.swim]); }
    check('橋の下を泳いでいるボットは、真上の車に乗ろうとして止まらず、離れて進む（12 秒で 8m より遠くへ）', rows.length >= 1 && rows.every(r => r[0] > 8 && r[1] <= 1), rows.map(r => `${r[0].toFixed(1)}m・断られた${r[1]}回`).join(' / ') || '橋がない');
  });
  await attempt('水の中から直せない車', () => {
    const rows = []; for (const size of ['medium', 'large']) {
    const X = arena(size), { S, w, put, full, only, team, clear, go, cls, wake, R } = X, a = team(0)[0], v = S.veh.find(q => q.team === 0 && V.VEH[q.type].tank); only(a); for (const q of S.veh) if (q !== v) { q.dead = true; q.x = -900; }
    // 橋の上の、傷んだ味方の戦車（真下は川）と、川の中に止まった戦車。工兵は 9m 離れた川の中から始める
    const spots = []; for (const B of w.bridges) { const zc = (B.z0 + B.z1) / 2; let x = null; for (let q = B.x0; q < B.x1; q += 1) if (deep(w, q, zc) > 2 && (x == null || deep(w, q, zc) > deep(w, x, zc))) x = q; if (x != null) spots.push(['橋の上', x, zc, groundAt(w, x, zc, 99)], ['川の中', x, B.z1 + 14, heightAt(w, x, B.z1 + 14)]); }
    for (const [nm, x, z, y] of spots) {
      const wl = w.waterAt(x, z); if (wl == null || x < R[0] + 25 || x > R[2] - 25 || z < R[1] + 25 || z > R[3] - 25 || deep(w, x, z) < 1.5 || (nm === '橋の上' && y - wl < 1.6)) continue; let ax = null; for (const [ux, uz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (ax == null && deep(w, x + ux * 9, z + uz * 9) > 1.5) ax = [x + ux * 9, z + uz * 9]; if (!ax) continue;
      clear(); cls(a, 'engineer'); full(a); const fix = () => Object.assign(v, { x, z, y, yaw: Math.PI / 2, spd: 0, vx: 0, vz: 0, dead: false, hp: v.hp0 * 0.3, prot: 0, trk: null, noB: 1e12 }); fix(); v.seats.fill(null); put(a, ax[0], ax[1], 0, w.waterAt(ax[0], ax[1]) - 0.4); a.swim = true; wake(a); Object.assign(a.ai, { repV: null, repNo: null, shore: null, board: null, vehOutT: 1e12 });
      let deny = 0, run = 0, max = 0, near = 99; const p = [a.x, a.z]; for (let i = 0; i < 60 * 25 && a.alive; i++) { fix(); const ev = go(1); if (!a.alive) break; deny += ev.filter(q => q.e === 'deny' && q.id === a.id && q.why === 'swim').length; near = Math.min(near, Math.hypot(a.x - x, a.z - z)); if (a.swim && i > 20) { if (Math.hypot(a.x - p[0], a.z - p[1]) < 0.006) { run++; max = Math.max(max, run); } else run = 0; } p[0] = a.x; p[1] = a.z; } a.ai = null; a.pid = 100; rows.push([nm, max / 60, deny, near, Math.hypot(a.x - x, a.z - z)]);
    } }
    check('川の中の工兵のボットは、直せない所の車（橋の上・川の中）を直そうとして止まらない（25 秒で、続けて止まるのは 1 秒まで・断られるのは 2 回まで）', rows.length >= 2 && new Set(rows.map(r => r[0])).size === 2 && rows.every(r => r[1] <= 1 && r[2] <= 2), rows.map(r => `${r[0]} 止まった${r[1].toFixed(1)}秒・断られた${r[2]}回・車まで${r[4].toFixed(0)}m`).join(' / ') || '場所がない');
  });
  await attempt('試合の中', () => {
    for (const [size, seed, min] of [['medium', 5, 5], ['large', 7, 4]]) {
      const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed, roster: [] }), { S } = G; let swim = 0, still = 0, max = 0, deny = 0; const P = new Map();
      for (let i = 0; i < 3600 * min && !S.m.over; i++) { for (const e of step(G, {})) if (e.e === 'deny' && e.why === 'swim') deny++; for (const a of S.actors) { if (!a.alive || a.down || a.veh || !a.swim) { P.delete(a.id); continue; } swim++; const p = P.get(a.id); if (!p) { P.set(a.id, { x: a.x, z: a.z, r: 0 }); continue; } if (Math.hypot(a.x - p.x, a.z - p.z) < 0.006) { still++; p.r++; max = Math.max(max, p.r); } else p.r = 0; p.x = a.x; p.z = a.z; } }
      check(`${size === 'large' ? 128 : 64}人のボットの試合（${min} 分）: 泳いでいる時間のうち、止まっているのは 5% まで。続けて 6 秒より長く止まる人はいない。水の中でできない操作を押し続けない`, swim > 600 && still / swim <= 0.05 && max <= 360 && deny <= 10, `泳いだ ${(swim / 60).toFixed(0)} 秒・止まった ${(still / 60).toFixed(1)} 秒（${(100 * still / swim).toFixed(1)}%）・いちばん長く ${(max / 60).toFixed(1)} 秒・断られた ${deny} 回`);
    }
  });
  return done();
}
