// 作業10: 守られた味方や車を盾にして撃つ形・ボットの「起こす」。
//   node tests/stage4.mjs 10
// 期待値は、本人の指示（12-25 10:18）と STAGE4-RESEARCH-9.md の10章・11章から（実装の定数は読まない）
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { spawnBullet, eyeOf, capsOf } from '../../src/engine/combat.js';
import { launchRocket, throwNade } from '../../src/engine/nades.js';
import { makeInventory, makeWeapon } from '../../src/engine/actor.js';
import { WEAPONS, AMMO } from '../../src/engine/data/weapons.js';
import { CLASSES, classLoadout, classGuns, classSecs } from '../../src/war/classes.js';
import { heightAt, groundAt, los, pushOut } from '../../src/war/world.js';
import * as V from '../../src/war/vehicles.js';
import { park } from '../lib/park.mjs';

const { VEH, rayVeh } = V;

const R = { medium: 130, large: 150 }, HAND = 1.8, REVIVE = { medic: 2, other: 4 };
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const SHELLS = [['25mmの榴弾', { shell: 'he25', vel: 1100, wid: 'm242', cal: '25mm' }], ['30mmの榴弾', { shell: 'he30', vel: 970, wid: 'kpb30', cal: '30mm' }], ['105mmの徹甲', { shell: 'ap105', vel: 1500, wid: 'm68' }], ['125mmの徹甲', { shell: 'ap125', vel: 1700, wid: 't125' }], ['105mmの榴弾', { shell: 'he105', vel: 900, wid: 'm68' }], ['125mmの榴弾', { shell: 'he125', vel: 850, wid: 't125' }]];

function arena(size, o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 6, ...o }), { S, w } = G; park(G); step(G, {});
  S.actors.forEach((a, i) => { a.ai = null; a.pid = 100 + i; });
  const put = (a, x, z, yaw) => { Object.assign(a, { x, z, y: heightAt(w, x, z), vx: 0, vz: 0, vy: 0, air: false }); if (yaw != null) a.yaw = yaw; };
  const go = (n, inp = {}, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive && !a.ai) { const q = inp[a.id]; I[a.id] = idle(a, (typeof q === 'function' ? q(i) : q) || {}); } for (const v of S.veh) v.idleT = 0; L.push(...step(G, I)); } return L; };
  const from = (t, r, ang = 0) => { const h = S.m.hq[t], e = S.m.hq[1 - t], b = Math.atan2(e[0] - h[0], e[1] - h[1]) + ang; return [h[0] + Math.sin(b) * r, h[1] + Math.cos(b) * r]; };
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); Object.assign(a.ws, { slot: 0, next: -1, st: 'ready', t: 0, gear: null, so: 0, cs: null }); };
  const team = (t) => S.actors.filter(a => a.team === t), only = (...K) => { for (const q of S.actors) if (!K.includes(q)) { q.alive = false; q.dead = true; } S.m.respawn.length = 0; };
  return { G, S, w, m: S.m, put, go, from, cls, team, only };
}
// 後ろの人・盾・敵が一直線に並ぶ、平らで見通しのある所（本陣の円の中）
function line(X, t, size) {
  const { w, from } = X; for (let q = 0; q < 400; q++) { const g = (q % 2 ? -1 : 1) * (q >> 1) * 0.015, A = from(t, R[size] - 30, g), P = from(t, R[size] - 28.5, g), E = from(t, R[size] + 14, g), y = (c) => heightAt(w, c[0], c[1]);
    if ([A, P, E].some(c => w.waterAt(c[0], c[1])) || Math.abs(y(A) - y(P)) > 0.05 || Math.abs(y(A) - y(E)) > 2) continue; if ([0.4, 1.3].every(h => los(w, A[0], y(A) + h, A[1], E[0], y(E) + 1.5, E[1]))) return { A, P, E, g }; }
  return null;
}

export default async function () {
  const { check, attempt, done } = suite('10', '守られた味方や車の後ろから撃つ・ボットの「起こす」');
  const guns = [...new Set(Object.keys(CLASSES).flatMap(c => [...classGuns(c), ...classSecs(c)]))];

  // ---- 1. 守られた人の体は、敵の弾をさえぎらない
  const range = (size, t) => {
    const X = arena(size), { S, w, put, go, from, team, only, cls } = X, [a, p] = team(t), e = team(1 - t)[0], L = line(X, t, size); only(a, p, e); for (const q of [a, p, e]) cls(q, 'assault'); const yE = Math.atan2(L.A[0] - L.E[0], L.A[1] - L.E[1]), away = from(t, 40, 1);
    const full = (q) => Object.assign(q, { hp: 1000, maxHp: 1000, alive: true, dead: false, down: false, dbno: 0, bleed: 0, stun: 0, flinch: 0, supp: 0 });
    // mid: なし・守られた（本陣）・守られた（3 秒）・守られていない。one(撃つ物, mid, 誰から誰へ) → 後ろの人と盾の傷
    const one = (what, mid, own = false) => {
      put(a, ...L.A, yE + Math.PI); put(e, ...L.E, yE); put(p, ...(mid === 'なし' ? away : L.P), yE + Math.PI); for (const q of [a, p, e]) { full(q); q.pitch = 0; } S.bullets.length = 0; S.nades.length = 0; S.blasts.length = 0; go(3); a.spawnProt = a.hqProt = e.spawnProt = 0; p.spawnProt = /^守/.test(mid) ? 3 : 0; p.hqProt = mid === '守・本陣' ? 1 : 0; for (const q of [a, p, e]) q._capT = -1;
      const [s, v] = own ? [a, e] : [e, a], c = capsOf(S, v).find(q => q.part === 'chest'), eye = eyeOf(S, s).slice(), d = [(c.a[0] + c.b[0]) / 2 - eye[0], (c.a[1] + c.b[1]) / 2 - eye[1], (c.a[2] + c.b[2]) / 2 - eye[2]], len = Math.hypot(...d), u = d.map(q => q / len);
      if (what === 'rpg') { const n = launchRocket(S, s, []), sp = Math.hypot(n.vx, n.vy, n.vz); Object.assign(n, { vx: u[0] * sp, vy: u[1] * sp, vz: u[2] * sp, x: eye[0] + u[0] * 0.9, y: eye[1] + u[1] * 0.9, z: eye[2] + u[2] * 0.9 }); }
      else if (typeof what === 'object') S.bullets.push({ x: eye[0], y: eye[1], z: eye[2], vx: u[0] * what.vel, vy: u[1] * what.vel, vz: u[2] * what.vel, pen: 9000, pen0: 9000, k: 1, owner: s.id, team: s.team, wid: what.wid, cal: what.cal || '50bmg', am: 'ap', t: 0, dist: 0, pellet: false, tr: true, lag: 0, skip: s.id, less: false, shell: what.shell });
      else { const wi = makeWeapon({ id: what }), W = WEAPONS[what]; spawnBullet(S, s, W, wi, AMMO[W.cal][wi.am], ...u, null); }
      const ev = go(30, {}, () => { for (const q of [a, p, e]) q.vx = q.vz = 0; }); return { d: 1000 - v.hp, p: 1000 - p.hp, kept: p.spawnProt > 0 && p.hqProt === (mid === '守・本陣' ? 1 : 0), mark: ev.some(q => q.e === 'prot' && q.by === s.id && q.id === p.id) };
    };
    return { X, one, a, p, e, L };
  };
  await attempt('守られた味方の体と弾', () => {
    for (const size of ['medium', 'large']) for (const t of [0, 1]) {
      const { one } = range(size, t), nm = `${size === 'medium' ? 64 : 128}人・${t ? '東' : '西'}`, bad = [], weak = []; one('m4a1', 'なし');
      for (const g of guns) { const n = one(g, 'なし'), h = one(g, '守・本陣'), s = one(g, '守・3秒'), o = one(g, '普通'); if (!(n.d > 0) || Math.abs(h.d - n.d) > 0.5 || Math.abs(s.d - n.d) > 0.5 || h.p || s.p || !h.kept || !s.kept || !h.mark || !s.mark) bad.push(`${g} ${n.d.toFixed(1)}/${h.d.toFixed(1)}/${s.d.toFixed(1)}`); weak.push(o.d / n.d); }
      check(`${nm}: 銃 ${guns.length} 丁の弾は、守られた味方の体を抜けて、後ろの人に、間に何もない時と同じ傷を与える（本陣の保護も 3 秒の保護も）。守られた人は傷つかず、保護も続き、撃った人に印が出る`, !bad.length, bad.slice(0, 5).join(' / ') || '全部');
      check(`${nm}: 守られていない味方の体は、今までどおり弾を弱めるか止める`, weak.every(k => k < 0.95) && weak.some(k => k === 0) && weak.some(k => k > 0.4), `残る割合 ${(100 * Math.min(...weak)).toFixed(0)}〜${(100 * Math.max(...weak)).toFixed(0)}%`);
    }
  });
  await attempt('砲弾とロケット', () => {
    const { one } = range('medium', 0), rows = []; one('m4a1', 'なし'); for (const [nm, k] of [...SHELLS, ['RPG', 'rpg']]) { const n = one(k, 'なし'), h = one(k, '守・本陣'), s = one(k, '守・3秒'), o = one(k, '普通'); rows.push([nm, n.d, h.d, s.d, o.d, !h.p && !s.p && h.kept && s.kept && h.mark]); }
    check('装甲車の機関砲・戦車の徹甲と榴弾・RPG も、守られた味方の体を抜けて、後ろの人に当たる', rows.every(r => r[1] > 50 && Math.abs(r[2] - r[1]) < 2 && Math.abs(r[3] - r[1]) < 2 && r[4] < r[1] * 0.8 && r[5]), rows.map(r => `${r[0]} ${r.slice(1, 5).map(v => v.toFixed(0)).join('/')}`).join('・'));
    const own = ['m17', 'm4a1', 'hk417'].map(g => ['なし', '守・本陣', '普通'].map(m => one(g, m, true).d)); check('味方の弾には、守られた味方の体も今までどおり（守られた人をよけて撃つ。すり抜けて撃てるようにはしない）', own.every(r => r[0] > 0 && r[1] < r[0] * 0.95 && Math.abs(r[1] - r[2]) < 0.5), own.map(r => r.map(v => v.toFixed(1)).join('/')).join('・'));
  });
  await attempt('撃ち合い', () => {
    // 本物の操作: 守られた味方のすぐ後ろから撃つ人が、円の外の敵に撃ち返される
    const rows = {}; for (const mid of ['守・本陣', 'なし']) { const { X, a, p, e, L } = range('medium', 0), { S, put, go, cls } = X, yE = Math.atan2(L.A[0] - L.E[0], L.A[1] - L.E[1]); for (const q of [a, p, e]) { cls(q, 'assault'); Object.assign(q, { hp: 100, maxHp: 100 }); } Object.assign(a, { spawnProt: 3, hqProt: 1 }); Object.assign(p, { spawnProt: 3, hqProt: 1 }); e.spawnProt = 0;
      const each = () => { put(a, ...L.A, yE + Math.PI); put(p, ...(mid === 'なし' ? X.from(0, 40, 1) : L.P), yE + Math.PI); put(e, ...L.E, yE); e.hp = 1000; }, aim = (s, v) => { const c = capsOf(S, v).find(q => q.part === 'chest'), y = eyeOf(S, s), d = [(c.a[0] + c.b[0]) / 2 - y[0], (c.a[1] + c.b[1]) / 2 - y[1], (c.a[2] + c.b[2]) / 2 - y[2]]; return { yaw: Math.atan2(d[0], d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])) }; };
      each(); go(60, {}, each); const p0 = a.hqProt; let first = null, down = null; for (let i = 0; i < 480 && down == null; i++) { each(); const ev = go(1, { [a.id]: { ...aim(a, e), fire: i % 30 < 3 }, [e.id]: { ...aim(e, a), fire: i > 20 && i % 20 < 4, ads: true } }); if (first == null && ev.some(q => q.e === 'shot' && q.id === a.id)) first = [i, a.hqProt]; if (a.down || !a.alive) down = i; } rows[mid] = { p0, first, down, p: [p.hp, p.hqProt] }; }
    const g = rows['守・本陣'], n = rows.なし; check('守られた味方のすぐ後ろから撃つと、撃ったこまで自分の保護が終わり、円の外の敵に、盾がない時と同じくらいの速さで倒される。盾の人は傷つかず、守られたまま', g.p0 === 1 && g.first && g.first[1] === 0 && g.down != null && n.down != null && Math.abs(g.down - n.down) <= 24 && g.p[0] === 100 && g.p[1] === 1, rows);
  });
  await attempt('敵がボットでも同じ', () => {
    const { X, a, p, e, L } = range('medium', 0), { S, put, go, cls } = X, yE = Math.atan2(L.A[0] - L.E[0], L.A[1] - L.E[1]); for (const q of [a, p, e]) { cls(q, 'assault'); Object.assign(q, { hp: 100, maxHp: 100 }); } e.pid = null; e.ai = { type: 'war', skill: 'bot2' }; a.spawnProt = a.hqProt = 0; Object.assign(p, { spawnProt: 3, hqProt: 1 }); let through = 0, hit = 0, shots = 0, aimP = 0;
    for (let i = 0; i < 60 * 20 && a.alive && !a.down; i++) { put(a, ...L.A, yE + Math.PI); put(p, ...L.P, yE + Math.PI); put(e, ...L.E); e.hp = 100; for (const q of go(1, { [a.id]: { fire: i % 30 < 2 } })) { if (q.e === 'shot' && q.id === e.id) { shots++; if (e.ai.tgt === p.id) aimP++; } if (q.e === 'prot' && q.id === p.id) through++; if (q.e === 'hit' && q.id === a.id && q.by === e.id) hit++; } }
    check('円の外のボットは、守られた人を狙わず、その後ろで撃つ人を狙って当てる', shots > 0 && hit > 0 && aimP === 0 && p.hp === 100 && p.hqProt === 1, { 撃った弾: shots, 当たり: hit, 守られた人を抜けた: through, 守られた人を狙った: aimP });
  });

  // ---- 2. 守られた車は、守られていない車と同じ重い物
  await attempt('車の後ろ', () => {
    const rows = [], free = [], fire = []; for (const type of ['m1', 'lav25', 'humvee', 'humvee_m2']) {
      const X = arena('medium'), { S, w, put, go, from, team, only, cls } = X, [a] = team(0), e = team(1)[0], L = line(X, 0, 'medium'), v = S.veh.find(q => q.team === 0 && q.type === type); if (!v) { rows.push([type, 'なし']); continue; } only(a, e); for (const q of [a, e]) cls(q, 'assault'); const D = VEH[type], yE = Math.atan2(L.A[0] - L.E[0], L.A[1] - L.E[1]), C = from(0, 100 + D.W / 2 + 0.75, L.g), rt = [Math.cos(yE + Math.PI), -Math.sin(yE + Math.PI)];
      // 車を置いて落ち着かせ（地面の傾き・物からの押し出し）、その形に止めておく
      Object.assign(v, { x: C[0], z: C[1], y: heightAt(w, ...C), yaw: yE + Math.PI / 2, prot: 1, spd: 0, vx: 0, vz: 0 }); put(a, ...from(0, 60, 1.2)); put(e, ...from(0, 60, 1.3)); go(40); const rest = Object.fromEntries(['x', 'y', 'z', 'yaw', 'pitch', 'roll'].map(k => [k, v[k]])); C[0] = v.x; C[1] = v.z;
      const set = (prot) => { Object.assign(v, rest, { prot, spd: 0, hp: v.hp0, vx: 0, vz: 0 }); if (v.gl) v.gl.fill(0); };
      const one = (what, prot, part = 'chest', o = {}) => { set(prot); const off = o.off || 0; put(a, L.A[0] + rt[0] * off, L.A[1] + rt[1] * off, yE + Math.PI); put(e, ...L.E, yE); for (const q of [a, e]) Object.assign(q, { hp: 1000, maxHp: 1000, spawnProt: 0, hqProt: 0, bleed: 0, stun: 0, alive: true, dead: false, down: false, pitch: 0, st: 0 }); S.bullets.length = S.nades.length = S.blasts.length = 0; go(o.crouch ? 30 : 3, o.crouch ? { [a.id]: { stance: 1 } } : {}, () => { set(prot); }); for (const q of [a, e]) q._capT = -1;
        const [s, t] = o.own ? [a, e] : [e, a], c = capsOf(S, t).find(q => q.part === part), eye = eyeOf(S, s).slice(), d = [(c.a[0] + c.b[0]) / 2 - eye[0], (c.a[1] + c.b[1]) / 2 - eye[1], (c.a[2] + c.b[2]) / 2 - eye[2]], n = Math.hypot(...d), u = d.map(q => q / n);
        if (what === 'rpg') { const r = launchRocket(S, s, []), sp = Math.hypot(r.vx, r.vy, r.vz); Object.assign(r, { vx: u[0] * sp, vy: u[1] * sp, vz: u[2] * sp, x: eye[0] + u[0] * 0.9, y: eye[1] + u[1] * 0.9, z: eye[2] + u[2] * 0.9 }); } else if (typeof what === 'object') S.bullets.push({ x: eye[0], y: eye[1], z: eye[2], vx: u[0] * what.vel, vy: u[1] * what.vel, vz: u[2] * what.vel, pen: 9000, pen0: 9000, k: 1, owner: s.id, team: s.team, wid: what.wid, cal: '50bmg', am: 'ap', t: 0, dist: 0, pellet: false, tr: true, lag: 0, skip: s.id, less: false, shell: what.shell }); else { const wi = makeWeapon({ id: what }), W = WEAPONS[what]; spawnBullet(S, s, W, wi, AMMO[W.cal][wi.am], ...u, null); }
        go(30, o.crouch ? { [a.id]: { stance: 1 } } : {}, () => { v.spd = 0; }); return { d: 1000 - t.hp, hurt: v.hp < v.hp0, prot: v.prot }; };
      // 陰にいる時: 弾は止まる（どちらの車も）。爆発は陰まで届く（どちらの車も同じ）
      const B = ['m4a1', 'hk417', 'm249'].map(g => [one(g, 1), one(g, 0)]), H = [SHELLS[5][1], 'rpg'].map(g => [one(g, 1), one(g, 0)]);
      rows.push([type, B.every(([p, n]) => p.d === n.d && !p.hurt && p.prot === 1), H.every(([p, n]) => p.d > 5 && Math.abs(p.d - n.d) < 2 && !p.hurt && p.prot === 1 && n.hurt), H.map(([p]) => p.d.toFixed(0)).join('と')]);
      // 同じ線を逆にたどる: 自分の弾が車に当たらずに出ていく線では、逆から来る弾も、車にさえぎられずに目まで届く（目の 0.35m 先までの、車体の角をかすめる所は除く）
      //  車の陰で横へずれた所と、車へ歩いて体を押し付けた所（立つ・しゃがむ・伏せる × 24 の向き）で調べる。目が車体の中へ入った形では、本物の弾でも、そこで止まることを見る
      let n = 0, bad = 0, blind = 0, inn = 0, leak = 0; const ex = [], line2 = () => { set(1); const eye = eyeOf(S, a).slice(); a._capT = -1; const cp = Math.cos(a.pitch), d = [Math.sin(a.yaw) * cp, Math.sin(a.pitch), Math.cos(a.yaw) * cp], at = (k) => eye.map((q, i) => q + d[i] * k), l = V.toLocal(v, ...eye, [0, 0, 0]), box = D.hull.slice(0, D.hullN || D.hull.length).some(h => l.every((q, i) => q > h[i] && q < h[i + 3]));
        // 弾そのもの: 1 こまで車に当たったか
        S.bullets.length = 0; const wi = makeWeapon({ id: 'hk417' }), W = WEAPONS.hk417; spawnBullet(S, a, W, wi, AMMO[W.cal][wi.am], ...d, null); set(1); const own = rayVeh(S, ...eye, ...d, 12), back = rayVeh(S, ...at(12), ...d.map(q => -q), 12), ev = step(X.G, { [a.id]: idle(a), [e.id]: idle(e) }), stop = ev.some(q => q.e === 'imp' && q.o === a.id && (q.k === 'veh' || q.k === 'vglass')); set(1);
        const deep = back && 12 - back.t > 0.35; if (box && deep) { inn++; if (!stop) { leak++; ex.push(`目が中 ${(a.yaw * 57.3).toFixed(0)}°`); } } if (own || stop) { blind++; return; } n++; if (deep && !ev.some(q => q.e === 'imp' && q.o === a.id)) { bad++; ex.push(`${(a.yaw * 57.3).toFixed(0)}° ${(12 - back.t).toFixed(1)}m`); } };
      put(e, ...from(0, 60, 1.2)); for (const crouch of [0, 1]) for (let off = 0; off <= D.L / 2 + 1.2; off += 0.25) { put(a, L.A[0] + rt[0] * off, L.A[1] + rt[1] * off, yE + Math.PI); a.pitch = 0; go(30, { [a.id]: { stance: crouch } }, () => { set(1); a.vx = a.vz = 0; }); line2(); }
      for (let k = 0; k < 24; k++) for (const st of [0, 1, 2]) for (const side of [-0.6, 0, 0.6]) { const an = k * Math.PI / 12, r = Math.hypot(D.W / 2, D.L / 2) + 1; Object.assign(a, { stance: st, st, vault: null, act: null, hp: 1000, alive: true, down: false }); put(a, C[0] - Math.sin(an) * r + Math.cos(an) * side, C[1] - Math.cos(an) * r - Math.sin(an) * side, an); a.pitch = 0; go(80, { [a.id]: { yaw: an, stance: st, mz: 1 } }, () => set(1)); if (a.vault || a.y > heightAt(w, a.x, a.z) + 0.3) continue; line2(); }
      free.push([type, n, bad + leak, blind, ex.slice(0, 3), inn]);
      // 車の外から撃っても、車の保護は続く
      set(1); put(a, ...L.A, yE + Math.PI); put(e, ...from(0, 60, 1.2)); Object.assign(a, { spawnProt: 3, hqProt: 1 }); const ev = go(60, { [a.id]: { fire: true } }, () => { v.spd = 0; }); fire.push([type, ev.some(q => q.e === 'shot' && q.id === a.id), a.hqProt, v.prot]); }
    check('守られた車は、守られていない車と同じに弾を止め（陰の人へ 0）、傷つかず、保護も続く', rows.every(r => r[1] === true), rows.map(r => r.slice(0, 2).join(' ')).join(' / '));
    check('戦車の榴弾と RPG の爆発は、守られた車の陰の人にも、守られていない車の陰と同じだけ届く', rows.every(r => r[2] === true), rows.map(r => `${r[0]} ${r[3]}`).join(' / '));
    check('車の陰や、車に体を押し付けた所から撃つ時、自分の弾が抜ける線は、敵の弾も目まで届く（自分の弾だけが車を抜ける所はない）', free.every(r => r[1] > 0 && r[2] === 0 && r[3] > 0) && free.reduce((k, r) => k + r[5], 0) > 10, free.map(r => `${r[0]} 抜ける線${r[1]}・車で止まる線${r[3]}（うち目が車体の中${r[5]}）・片方だけ${r[2]}${r[4].length ? '（' + r[4].join('・') + '）' : ''}`).join(' / '));
    check('車の外の人が、守られた車の後ろから撃っても、終わるのは撃った人の保護だけ。車の保護は続く', fire.every(r => r[1] && r[2] === 0 && r[3] === 1), fire.map(r => r.join(' ')).join(' / '));
  });

  await attempt('車のすぐ後ろのロケットと手榴弾', () => {
    const rows = []; for (const type of ['m1', 'lav25', 'humvee']) for (const gap of [0.05, 0.3, 0.6]) { const X = arena('medium'), { S, w, put, go, from, team, only, cls } = X, [a] = team(0), e = team(1)[0], L = line(X, 0, 'medium'), v = S.veh.find(q => q.team === 0 && q.type === type), D = VEH[type]; only(a, e); cls(a, 'assault'); put(e, ...from(1, 5)); const yE = Math.atan2(L.E[0] - L.A[0], L.E[1] - L.A[1]), h = D.hull[0], r = D.W / 2 + 0.28 + gap, C = [L.A[0] + Math.sin(yE) * r, L.A[1] + Math.cos(yE) * r], set = () => Object.assign(v, { x: C[0], z: C[1], y: heightAt(w, ...C), yaw: yE + Math.PI / 2, prot: 1, spd: 0, hp: v.hp0, idleT: 0 }), far = (q) => (q.x - C[0]) * Math.sin(yE) + (q.z - C[1]) * Math.cos(yE);
      const pitch = Math.atan2((h[1] + h[4]) / 2 - 1.2, r - 0.1), st = { yaw: yE, pitch, stance: 1 }; put(a, ...L.A, yE); a.pitch = pitch; Object.assign(a, { hp: 1000, maxHp: 1000, spawnProt: 0, hqProt: 0 }); go(30, { [a.id]: st }, () => { set(); a.vx = a.vz = 0; }); a._capT = -1; const seen = {};
      S.nades.length = 0; launchRocket(S, a, []); let boom = null, over = false; for (let i = 0; i < 30 && !boom; i++) { const ev = go(1, { [a.id]: st }, set); for (const q of ev) if (q.e === 'nade' && q.type === 'rpg') boom = far(q); for (const q of S.nades) if (q.rocket && far(q) > D.W / 2) over = true; } seen.rpg = [boom != null && boom < 0.3, over];
      a.hp = 1000; S.nades.length = 0; throwNade(S, a, 'frag', 0.4, []); let past = false; for (let i = 0; i < 40; i++) { go(1, { [a.id]: st }, set); for (const q of S.nades) if (q.type === 'frag' && far(q) > D.W / 2 && q.y < v.y + h[4]) past = true; } seen.frag = !past; rows.push([`${type} ${gap}m`, seen.rpg[0] && !seen.rpg[1], seen.frag]); }
    check('車のすぐ後ろで撃った RPG は、車の手前で爆発する。平らに投げた手榴弾も車を抜けない（車から 0.05〜0.6m）', rows.every(r => r[1] && r[2]), rows.map(r => `${r[0]} ${r[1] ? '○' : 'RPGが抜けた'}${r[2] ? '' : '・手榴弾が抜けた'}`).join(' / '));
  });

  // ---- 3. ボットが起こす
  // 倒れた人を、頭の向き（yaw）を決めて置く。胸は足から 1.3m ほど先
  const lay = (X, b, x, z, yaw, dbno = 20) => { const { S, w } = X; Object.assign(b, { x, z, y: heightAt(w, x, z), yaw, fallYaw: 0, hp: 0, down: true, dbno, dbnoCount: 1, alive: true, dead: false, act: null, stateT: 2, revT: null, revBy: null, vx: 0, vz: 0, veh: null, spawnProt: 0 }); b._capT = -1; const c = capsOf(S, b).find(q => q.part === 'chest'); b._capT = -1; return [(c.a[0] + c.b[0]) / 2, (c.a[2] + c.b[2]) / 2]; };
  const bot = (a, c, X) => { X.cls(a, c); a.pid = null; a.ai = { type: 'war', skill: 'bot2' }; Object.assign(a, { hp: 100, down: false, act: null, alive: true, dead: false, spawnProt: 0, stun: 0 }); a.ws.st = 'ready'; };
  const spotAt = (X, q, a, b) => { const [x0, z0, x1, z1] = X.w.areas.medium.rect, x = x0 + 40 + (q * a) % (x1 - x0 - 80), z = z0 + 40 + (q * b) % (z1 - z0 - 80); return X.m.hq.every(h => Math.hypot(x - h[0], z - h[1]) > 175) ? [x, z] : null; };
  const flat = (X, r = 6, max = 0.12) => { const { w } = X; for (let q = 0; q < 20000; q++) { const c = spotAt(X, q, 37.7, 91.3); if (!c) continue; const [x, z] = c, h = heightAt(w, x, z); let ok = !w.waterAt(x, z); for (let k = 0; k < 24 && ok; k++) for (const e of [r / 3, r * 2 / 3, r, r + 3]) { const u = x + Math.sin(k * Math.PI / 12) * e, v = z + Math.cos(k * Math.PI / 12) * e; if (Math.abs(heightAt(w, u, v) - h) > max * (1 + e / 4) || Math.abs(groundAt(w, u, v, h + 1) - heightAt(w, u, v)) > 0.05 || w.waterAt(u, v) || !los(w, x, h + 0.6, z, u, heightAt(w, u, v) + 0.6, v)) { ok = false; break; } } if (ok) return [x, z]; } return null; };
  const quiet = (X, ...K) => { const [e] = X.team(1); X.only(...K, e); Object.assign(e, { alive: true, dead: false }); X.put(e, ...X.from(1, 5)); return e; };

  await attempt('どの向きから近づいても', () => {
    const X = arena('medium'), { S, G, put, team } = X, [a, b] = team(0); quiet(X, a, b); const [x, z] = flat(X), bad = [], T = []; let n = 0, deny = 0, far = 0;
    for (const c of ['medic', 'assault']) for (let k = 0; k < 16; k++) { const C = lay(X, b, x, z, 0), an = k * Math.PI / 8; bot(a, c, X); put(a, C[0] + Math.sin(an) * 8, C[1] + Math.cos(an) * 8, an + Math.PI); n++; let t0 = null, up = null; for (let i = 0; i < 60 * 12 && up == null; i++) { for (const q of step(G, { [b.id]: idle(b) })) { if (q.e === 'deny' && q.op === 'revive') deny++; if (q.e === 'act' && q.k === 'revive' && t0 == null) { t0 = i / 60; const g = capsOf(S, b).find(q => q.part === 'chest'); if (Math.hypot((g.a[0] + g.b[0]) / 2 - a.x, (g.a[2] + g.b[2]) / 2 - a.z) > HAND + 0.05) far++; } if (q.e === 'revive') up = i / 60; } if (!b.alive) break; } if (up == null || up - t0 > REVIVE[c === 'medic' ? 'medic' : 'other'] + 0.2) bad.push(`${c} ${k * 22.5}°`); else T.push(t0); }
    check(`平らな所で、倒れた人のまわり 16 の向きから、衛生も突撃も必ず起こす（${n}回）。届かないまま押すことは 1 回もない。手が届くのは胸まで ${HAND}m（人と同じ）`, !bad.length && !deny && !far, bad.join(' / ') || `始めるまで まん中 ${T.sort((p, q) => p - q)[T.length >> 1].toFixed(1)}秒・いちばん長く ${T.at(-1).toFixed(1)}秒`);
  });

  await attempt('間に物や人がある', () => {
    const X = arena('medium'), { S, G, w, put, team } = X, [a, b, c] = team(0); quiet(X, a, b, c); const [x, z] = flat(X, 7), rows = []; let deny = 0;
    const run = (nm, sec, each) => { let up = null, t0 = null, was = null; for (let i = 0; i < 60 * sec && up == null; i++) { if (each) each(i); for (const v of S.veh) v.idleT = 0; for (const q of step(G, Object.fromEntries([b, c].filter(q => q.alive).map(q => [q.id, idle(q)])))) { if (q.e === 'deny' && q.op === 'revive') deny++; if (q.e === 'act' && q.k === 'revive' && q.id === a.id) { t0 ??= i / 60; was = [a.x, a.z]; } if (q.e === 'revive') up = i / 60; } b.dbno = 20; } rows.push([nm, up != null, up && +up.toFixed(1), t0 && +t0.toFixed(1)]); return was; };
    // 動かない味方が、近づく線の上に立っている（胸のそば）
    for (const k of [0, 5, 10]) { const C = lay(X, b, x, z, 0), an = k * Math.PI / 8; bot(a, 'assault', X); put(a, C[0] + Math.sin(an) * 7, C[1] + Math.cos(an) * 7, an + Math.PI); run(`人が間 ${k * 22.5}°`, 15, () => { put(c, C[0] + Math.sin(an) * 0.75, C[1] + Math.cos(an) * 0.75, 0); Object.assign(c, { alive: true, dead: false, hp: 100, down: false }); }); }
    // 味方の車が、倒れた人のすぐ横に止まっている。反対側から近づく
    put(c, x + 60, z); const v = S.veh.find(q => q.team === 0 && q.type === 'humvee'); { const C = lay(X, b, x, z, 0); bot(a, 'assault', X); const park0 = () => Object.assign(v, { x: C[0] - 1.75, z: C[1], y: heightAt(w, C[0] - 1.75, C[1]), yaw: 0, spd: 0, prot: 0, hp: v.hp0, noB: S.t + 1e6 }); park0(); put(a, C[0] - 7, C[1], Math.PI / 2); run('車が間', 20, park0); }
    check('間に人や車がある時は、回り込んで起こす。届かないまま押すことはない', rows.every(r => r[1]) && !deny, rows.map(r => `${r[0]} ${r[2]}秒`).join(' / '));
  });

  await attempt('坂', () => {
    // 足より胸の下の地面が高い所（0.2〜0.9m）。人もボットも起こせる（前は、どこからもだれも起こせなかった）
    const X = arena('medium'), { S, G, w, put, go, team } = X, [a, b] = team(0); quiet(X, a, b); const L = [], tmp = [0, 0, 0]; for (let q = 0; q < 400000 && L.length < 12; q++) { const c = spotAt(X, q, 3.37, 7.91); if (!c) continue; const [x, z] = c, an = (q * 0.7) % 6.28, u = x + Math.sin(an) * 1.3, v = z + Math.cos(an) * 1.3, h = heightAt(w, x, z), rise = heightAt(w, u, v) - h; if (rise < 0.22 + 0.055 * L.length || rise > 0.32 + 0.055 * L.length || w.waterAt(x, z) || w.waterAt(u, v) || Math.abs(groundAt(w, x, z, h + 1) - h) > 0.02 || Math.abs(groundAt(w, u, v, h + 1) - h - rise) > 0.02) continue; let clear = true; for (let k = 0; k < 8 && clear; k++) { const s = u + Math.sin(k * Math.PI / 4) * 3, t = v + Math.cos(k * Math.PI / 4) * 3; pushOut(w, s, t, heightAt(w, s, t) + 0.3, heightAt(w, s, t) + 1.6, 0.4, tmp); if (tmp[2] || w.waterAt(s, t) || Math.abs(groundAt(w, s, t, heightAt(w, s, t) + 1) - heightAt(w, s, t)) > 0.02) clear = false; } if (clear) L.push({ x, z, an, rise }); }
    const rows = []; let deny = 0; for (const s of L) { const C = lay(X, b, s.x, s.z, s.an); X.cls(a, 'medic'); Object.assign(a, { pid: 100, ai: null, hp: 100, act: null, stun: 0 }); let man = 0; for (let k = 0; k < 4 && !man; k++) { const an = s.an + Math.PI / 4 + k * Math.PI / 2, x = C[0] + Math.sin(an) * 1.2, z = C[1] + Math.cos(an) * 1.2; put(a, x, z, an + Math.PI); a.act = null; go(150, { [a.id]: (i) => ({ yaw: an + Math.PI, stance: 1, act: i === 2 ? [{ a: 'op', k: 'person', id: b.id, op: 'revive' }] : null }) }); if (!b.down) man = k + 1; }
      lay(X, b, s.x, s.z, s.an); bot(a, 'medic', X); put(a, C[0] + Math.sin(s.an + 2.5) * 5, C[1] + Math.cos(s.an + 2.5) * 5, 0); let up = null; for (let i = 0; i < 60 * 15 && up == null; i++) { for (const q of step(G, { [b.id]: idle(b) })) { if (q.e === 'deny' && q.op === 'revive') deny++; if (q.e === 'revive') up = i / 60; } b.dbno = 20; } rows.push([s.rise.toFixed(2), !!man, up != null]); }
    check(`坂の上の側へ倒れた人を、人もボットも起こせる（胸の下の地面が足より 0.2〜0.9m 高い ${rows.length} か所）`, rows.length >= 10 && rows.every(r => r[1] && r[2]) && !deny, rows.map(r => `${r[0]}m${r[1] ? '' : '・人×'}${r[2] ? '' : '・ボット×'}`).join(' '));
  });

  await attempt('だれが行くか', () => {
    const X = arena('medium'), { S, G, put, team } = X, [a, b, c] = team(0), noB = (q) => { q.inv.gear.find(g => g.id === 'bandage').n = 0; }; quiet(X, a, b, c); const [x, z] = flat(X, 7); let r1, r2, r3;
    { const C = lay(X, b, x, z, 0); bot(a, 'assault', X); noB(a); bot(c, 'assault', X); put(a, C[0] + 4, C[1], 0); put(c, C[0] - 9, C[1], 0); let by = null, go1 = 0; for (let i = 0; i < 60 * 14 && by == null; i++) { for (const q of step(G, { [b.id]: idle(b) })) if (q.e === 'revive') by = q.by; if (a.ai.reviving === b.id) go1++; } r1 = [by === c.id, go1]; }
    { const C = lay(X, b, x, z, 0); X.cls(a, 'assault'); Object.assign(a, { pid: 100, ai: null, act: null, hp: 100 }); bot(c, 'medic', X); put(a, C[0] + 1.2, C[1], -Math.PI / 2); put(c, C[0] - 14, C[1], Math.PI / 2); let by = null, near = 1e9, on = 0; for (let i = 0; i < 60 * 8 && by == null; i++) { for (const q of step(G, { [b.id]: idle(b), [a.id]: idle(a, { yaw: -Math.PI / 2, stance: 1, act: i === 1 ? [{ a: 'op', k: 'person', id: b.id, op: 'revive' }] : null }) })) if (q.e === 'revive') by = q.by; if (i > 10 && b.down) { near = Math.min(near, Math.hypot(c.x - C[0], c.z - C[1])); if (c.ai.reviving === b.id) on++; } } r2 = [by === a.id, on, +near.toFixed(1)]; }
    check('包帯のないボットは起こしに行かず、包帯のある仲間が起こす（人と同じ規則）', r1[0] && r1[1] === 0, r1); check('ほかの人が起こし始めたら、ボットは同じ人に集まらない', r2[0] && r2[1] === 0, r2);
    // 届かない所（高い所）に倒れた人: 押し続けず、しばらくであきらめて、ほかの事をする
    { const C = lay(X, b, x, z, 0); bot(a, 'assault', X); c.alive = false; c.dead = true; put(a, C[0] + 3, C[1], 0); let deny = 0, stay = 0, off = null; for (let i = 0; i < 60 * 14; i++) { Object.assign(b, { y: heightAt(X.w, x, z) + 3, vy: 0, air: false, dbno: 20, down: true, alive: true, x, z }); for (const q of step(G, { [b.id]: idle(b) })) if (q.e === 'deny' && q.op === 'revive') deny++; if (a.ai.reviving === b.id) stay++; else if (stay > 30 && off == null) off = i / 60; } r3 = [deny, off && +off.toFixed(1)]; }
    check('手の届かない所（3m 上）の人には、押し続けず、10 秒までにあきらめる', r3[0] === 0 && r3[1] != null && r3[1] < 10, r3);
  });

  // 水の中では、手を使う動作（包帯・箱）は人も断られる。断られる物を押し続けて、水の中で止まらない
  await attempt('水の中', () => {
    const X = arena('medium'), { S, G, w, put, go, team } = X, [a, c] = team(0); quiet(X, a, c); const [x0, z0, x1, z1] = w.areas.medium.rect, dep = (x, z) => { const l = w.waterAt(x, z); return l == null ? 0 : l - heightAt(w, x, z); }, D = [], P = [];
    for (let z = z0 + 60; z < z1 - 60; z += 1.7) for (let x = x0 + 40; x < x1 - 40; x += 2.3) { if (D.length < 6 && dep(x, z) > 1.9 && D.every(q => Math.abs(q[1] - z) > 90)) D.push([x, z]); if (P.length < 4 && dep(x, z) > 0.75 && dep(x, z) < 1 && P.every(q => Math.abs(q[1] - z) > 120)) for (let k = 0; k < 16; k++) { const u = x + Math.sin(k * Math.PI / 8) * 2.4, v = z + Math.cos(k * Math.PI / 8) * 2.4; if (dep(u, v) > 1.35) { P.push([x, z, u, v]); break; } } }
    const swim = (q, x, z, t) => { bot(q, t, X); put(q, x, z, 0); Object.assign(q, { y: w.waterAt(x, z) - 0.4, swim: 0, st: 0, stance: 0, ai: null, pid: 100 }); go(30); Object.assign(q, { ai: { type: 'war', skill: 'bot2' }, pid: null }); }, r1 = [], r2 = []; // 泳ぎ始めてから、ボットに渡す
    for (const [x, z] of D) { c.alive = false; c.dead = true; swim(a, x, z, 'assault'); a.hp = 40; const g = a.inv.gear.find(q => q.id === 'bandage'), n = g.n; let deny = 0, was = 0, out = null, used = null; for (let i = 0; i < 60 * 120 && used == null; i++) { for (const q of step(G, {})) if (q.e === 'deny' && q.id === a.id && q.why === 'swim') deny++; if (a.swim) { was = 1; out = null; } else if (was && out == null) out = i / 60; if (g.n < n) used = a.swim ? -1 : i / 60; } r1.push([was, deny, out && +out.toFixed(0), used && +used.toFixed(0)]); }
    for (const [x, z, u, v] of P) { bot(c, 'assault', X); Object.assign(c, { ai: null, pid: 101, swim: 0 }); put(c, x, z, 0); swim(a, u, v, 'support'); a.ai.req = { k: 'ammo', id: c.id, t: S.t, until: S.t + 2700 }; let deny = 0, was = 0; for (let i = 0; i < 60 * 20; i++) { for (const q of step(G, { [c.id]: idle(c) })) if (q.e === 'deny' && q.id === a.id && q.why === 'swim') deny++; if (a.swim) was = 1; } r2.push([was, deny]); }
    check(`泳いでいる傷ついたボットは、断られる包帯を押し続けて止まらず、岸へ上がってから使う（川の ${D.length} か所）`, D.length >= 5 && r1.every(r => r[0] && !r[1] && r[2] != null && r[3] > 0), r1.map(r => `押した${r[1]}・上がるまで${r[2]}秒・使うまで${r[3]}秒`).join(' / '));
    check(`弾を頼まれて泳いで来たボットは、断られる箱を出し続けて水の中で止まらない（${P.length} か所）`, P.length >= 3 && r2.every(r => r[0] && !r[1]), r2.map(r => r[1]).join(' '));
  });

  await attempt('試合の中', () => {
    const rows = []; for (const [size, swap, min] of [['medium', false, 5], ['medium', true, 5], ['large', false, 3]]) { const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 19, roster: [] }); if (swap) mk().w.areas[size].hq.reverse(); const G = mk(), { S } = G, idleT = new Map(); let deny = 0, down = 0, up = 0, stay = 0; for (let i = 0; i < 3600 * min; i++) { for (const q of step(G, {})) { if (q.e === 'deny' && q.op === 'revive') deny++; if (q.e === 'down') down++; if (q.e === 'revive') up++; }
        // 撃ち合いでも動作でもないのに、起こす相手のそば（胸まで 2.6m）で 6.5 秒より長く止まっている
        for (const a of S.actors) { const b = a.ai && a.alive && !a.down && !a.act && a.ai.reviving != null ? S.byId[a.ai.reviving] : null, f = a.ai && a.ai.tgt != null && S.t - (a.ai.seenT ?? -1e9) <= 90; if (!b || !b.down || f || Math.hypot(b.x - a.x, b.z - a.z) > 3.9) { idleT.delete(a.id); continue; } const c = (idleT.get(a.id) || 0) + 1; idleT.set(a.id, c); if (c === 390) stay++; } } if (swap) G.w.areas[size].hq.reverse(); rows.push([`${size === 'medium' ? 64 : 128}人${swap ? '・入れ替え' : ''} ${min}分`, down, up, deny, stay]); }
    check('ボットだけの試合で、届かないまま「起こす」を押すことがなく、そばで止まり続けるボットもいない', rows.every(r => r[1] > 5 && r[2] > 0 && !r[3] && !r[4]), rows.map(r => `${r[0]}: 倒れた${r[1]}・起きた${r[2]}・届かず押した${r[3]}・止まり続けた${r[4]}`).join(' / '));
  });
  return done();
}
