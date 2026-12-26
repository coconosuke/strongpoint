// 作業12: ボットの目に車を入れる・自分の手榴弾で倒れない・戦車の主砲を撃ち続ける。
//   node tests/stage4.mjs 12
// 期待値は、本人の答え（12-26 01:38）から: 胸も頭も隠れたら見えない・頭だけなら見つけにくい・窓ごしは見える。動いている車・割れた窓・橋の上と下でも同じ。
//  投げる向きのすぐ前がふさがっていたら投げない。撃たないまま止まる形を残さない（実装の定数は読まない）
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { eyeOf } from '../../src/engine/combat.js';
import { makeInventory } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, groundAt, los, pushOut } from '../../src/war/world.js';
import * as N from '../../src/engine/nades.js';
import { bldNav } from '../../src/war/inav.js';
import * as V from '../../src/war/vehicles.js';
import { park } from '../lib/park.mjs';

const { throwNade } = N;
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const CHEST = 1.35, HEAD = 1.62; // 立っている人の胸と頭の高さ（人の体の大きさ。実装の定数ではない）
const _t = [0, 0, 0], sec = (n) => +(n / 60).toFixed(2);

function arena(size = 'medium', o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 6, ...o }), { S, w } = G; park(G); step(G, {});
  const AI = new Map(); S.actors.forEach((a, i) => { AI.set(a.id, [a.ai, a.pid]); a.ai = null; a.pid = 100 + i; });
  const cars = [...S.veh], full = (a, hp = 100) => Object.assign(a, { hp, maxHp: hp, alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, bleed: 0, stun: 0, flinch: 0, supp: 0, spawnProt: 0, hqProt: 0, act: null, vault: null, oob: 0, pitch: 0, st: 0, stance: 0, stateT: 0 });
  const put = (a, x, z, yaw, y = heightAt(w, x, z)) => { Object.assign(a, { x, z, y, vx: 0, vz: 0, vy: 0, air: false, swim: false }); if (yaw != null) a.yaw = yaw; };
  const go = (n, inp = {}, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive && !a.ai) { const q = inp[a.id]; I[a.id] = idle(a, (typeof q === 'function' ? q(i) : q) || {}); } for (const v of S.veh) v.idleT = 0; const ev = step(G, I); for (const e of ev) { e.at = i; L.push(e); } } return L; };
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); Object.assign(a.ws, { slot: 0, next: -1, st: 'ready', t: 0, gear: null, so: 0, cs: null, lt: 0, longTrig: false }); };
  const only = (...K) => { for (const q of S.actors) if (!K.includes(q)) { q.alive = false; q.dead = true; } S.m.respawn.length = 0; };
  // 車は、試すものだけを置く
  const car = (type, x, z, yaw, o = {}) => { const v = cars.find(q => q.type === type); if (!v) throw new Error('車がない: ' + type); if (!S.veh.includes(v)) S.veh.push(v); Object.assign(v, { x, z, y: heightAt(w, x, z), yaw, pitch: 0, roll: 0, spd: 0, vy: 0, prot: 0, dead: false, hp: v.hp0, tYaw: 0, tPitch: 0, noB: 0, seats: v.seats.map(() => null), ...o }); if (v.gl) v.gl.fill(0); return v; };
  // 頭の中を空にして、ボットに戻す
  const wake = (a) => { [a.ai, a.pid] = AI.get(a.id); Object.assign(a.ai, { seen: {}, tgt: null, tgtPos: null, tgtId: null, seenT: undefined, reactAt: 0, cov: null, hold: null, flank: null, clearing: null, path: null, pathTo: null, nadeT: 0, nadeOk: null, smokePlan: null, smokeT: 1e9, rpgUntil: 0, look: null, req: null, drv: null, board: null, blkT: undefined }); for (const I of S.m.intel || []) I.clear(); };
  const sleep = (a) => { a.ai = null; a.pid = 100 + a.id; };
  const clear = () => { S.nades.length = 0; S.bullets.length = 0; S.blasts.length = 0; S.m.respawn.length = 0; S.veh.length = 0; for (const a of S.actors) a.veh = null; };
  clear(); return { G, S, w, m: S.m, put, go, cls, full, only, car, wake, sleep, clear, R: w.areas[size].rect };
}
// 開けた所: (x, z) から +x の向きへ長さ len・幅 ±wd に、物も水もなく、地面の高さの差が ±fl まで
function open(X, len, wd, max = 1, fl = 0.6) {
  const { w, m, R } = X, L = [];
  for (let z = R[1] + 40; z < R[3] - 40 && L.length < max; z += 5) for (let x = R[0] + 40; x < R[2] - 40 - len && L.length < max; x += 5) {
    if (m.hq.some(h => Math.hypot(h[0] - x - len / 2, h[1] - z) < 190) || L.some(q => Math.hypot(q.x - x, q.z - z) < 25)) continue; const y = heightAt(w, x, z); let ok = true;
    for (let k = -2; k <= len + 4 && ok; k += 2) for (let q = -wd; q <= wd && ok; q += 2) { if (Math.abs(heightAt(w, x + k, z + q) - y) > fl || w.waterAt(x + k, z + q) != null) ok = false; else { pushOut(w, x + k, z + q, y + 0.6, y + 3, 1, _t); if (_t[2]) ok = false; } }
    for (let q = -wd; q <= wd && ok; q += 1) if (!los(w, x, y + 1.6, z + q, x + len, heightAt(w, x + len, z + q) + 1.3, z + q)) ok = false;
    if (ok) L.push({ x, z, y });
  }
  if (!L.length) throw new Error('開けた所がない'); return L;
}
// 車を、今の姿勢のまま止めておく（坂で落ち着くまでに傾いて、線の通り方が変わらないように）
const pin = (S) => { const L = S.veh.map(v => [v, { x: v.x, y: v.y, z: v.z, yaw: v.yaw, pitch: v.pitch, roll: v.roll }]); return () => { for (const [v, q] of L) Object.assign(v, q, { spd: 0, vy: 0, hp: v.hp0 }); }; };
// A（ボット）が B を見る。どちらも動かさない。each(i): こまごとの準備。見つけた時・撃った数・見えていたこま
function watch(X, A, B, at, bt, secs, o = {}) {
  const { S, go, put, full, cls } = X, yaw = Math.atan2(bt[0] - at[0], bt[1] - at[1]); cls(A, 'assault'); cls(B, 'assault'); full(A); full(B); X.only(A, B); full(A); full(B); X.wake(A); X.sleep(B); let found = null, shots = 0, seen = 0; const T = [], hold = pin(S);
  go(Math.round(secs * 60), {}, (i) => { if (i) { const s = A.ai.seenT; const now = A.ai.tgt === B.id && s != null && S.t - s <= 6; if (A.ai.tgt === B.id && found == null) found = i; if (now) seen++; T.push(now); } full(B); A.hp = A.maxHp; A.supp = 0; put(A, at[0], at[1], yaw, at[2]); put(B, bt[0], bt[1], yaw + Math.PI, bt[2]); B.st = 0; B.stance = 0; A.st = 0; A.stance = 0; hold(); if (o.each) o.each(i); }).forEach(e => { if (e.e === 'shot' && e.id === A.id) shots++; });
  X.sleep(A); return { found, shots, seen, T };
}

export default async function () {
  const { check, attempt, done } = suite('12', 'ボットの目に車を入れる・自分の手榴弾・戦車の主砲');
  const X = arena(), { S, w } = X, A = S.actors.find(a => a.team === 0), B = S.actors.find(a => a.team === 1), P = open(X, 46, 8)[0];
  const eye = [P.x, P.z], far = (dx, dz = 0) => [P.x + dx, P.z + dz];
  // その高さの線が、車の車体で切れるか（弾の当たりと同じ計算で、両側から）。戻り: 0=通る 1=車体 2=窓だけ
  const line = (o, t) => { const L = Math.hypot(t[0] - o[0], t[1] - o[1], t[2] - o[2]), d = [(t[0] - o[0]) / L, (t[1] - o[1]) / L, (t[2] - o[2]) / L], a = V.rayVeh(S, ...o, ...d, L), b = V.rayVeh(S, ...t, -d[0], -d[1], -d[2], L); return !a && !b ? 0 : (a && a.glass == null) || (b && b.glass == null) ? 1 : 2; };
  X.full(A); X.put(A, ...eye, Math.PI / 2); const E0 = eyeOf(S, A).slice();
  // 胸と頭への線（立っているボットの目から）。目や体が数 cm ずれると答えが変わる置き方は -1（使わない）
  const kinds = (bt) => [CHEST, HEAD].map(h => { const L = [-0.06, 0, 0.06].map(q => line([E0[0], E0[1] + q, E0[2]], [bt[0], heightAt(w, ...bt) + h, bt[1]])); return L.every(k => k === L[0]) ? L[0] : -1; });

  // ---- 1. 車の向こうに、胸も頭も隠れた敵
  await attempt('全部隠れた敵', () => {
    const base = [0, 1, 2].map(k => { X.clear(); return watch(X, A, B, eye, far(26 + k * 2), 6); });
    check('間に車がない時は、26〜30m に立っている敵を 2 秒までに見つけて撃つ（この試験の置き方で、ボットが見て撃てること）', base.every(q => q.found != null && q.found <= 120 && q.shots > 0), '見つけた ' + base.map(q => q.found == null ? '見つけない' : sec(q.found) + '秒').join('・') + '、弾 ' + base.map(q => q.shots).join('・'));
    for (const [type, name] of [['btr82', '装輪装甲車 (BTR)'], ['lav25', '装輪装甲車 (LAV)'], ['t90', '戦車 (T-90)'], ['m1', '戦車 (M1)']]) {
      const R = []; for (const [nm, yaw, gap] of [['横向き', 0, 2.6], ['縦向き', Math.PI / 2, 5.2]]) for (const dz of [0, 0.5]) { X.clear(); X.car(type, P.x + 20, P.z, yaw); const bt = far(20 + gap, dz); if (kinds(bt).some(k => k !== 1)) continue; const q = watch(X, A, B, eye, bt, 6); R.push({ nm, ...q }); }
      check(`${name}の向こうに、胸も頭も隠れて立っている敵: 6 秒見ていても見つけず、撃たない（横向き・縦向き）`, R.length >= 2 && R.every(q => q.found == null && q.shots === 0), R.map(q => `${q.nm} ${q.found == null ? '見つけない' : sec(q.found) + '秒で見つけた'}・${q.shots}発`).join('、'));
    }
    // 見つけていた敵が、車の陰へ入る
    X.clear(); const v = X.car('btr82', P.x + 20, P.z, 0); let hid = 0; const q = watch(X, A, B, eye, far(26, 7), 9, { each: (i) => { const z = i < 180 ? 7 : Math.max(0, 7 - (i - 180) * 0.05), bt = far(22.6, z); X.put(B, bt[0], bt[1], -Math.PI / 2); if (!hid && kinds(bt).every(k => k === 1)) hid = i; } }), after = q.T.slice(hid + 24).filter(Boolean).length;
    check('見えていた敵が、歩いて装甲車の陰へ入ったら、0.4 秒の後からは「見えている」にならない', q.found != null && q.found < hid && hid > 0 && after === 0, `見つけた ${sec(q.found || 0)}秒・隠れ終わり ${sec(hid)}秒・その後に見えていたこま ${after}`);
  });

  // ---- 2. 頭だけ見えている敵は、見つけにくいが見つける
  await attempt('頭だけ', () => {
    const R = [], F = []; for (const type of ['tigr', 'humvee', 'tigr_mg', 'humvee_m2']) for (const yaw of [0, Math.PI]) for (let dz = -2.4; dz <= 2.4 && R.length < 8; dz += 0.2) { X.clear(); try { X.car(type, P.x + 20, P.z, yaw); } catch { break; } const bt = far(22.4, dz), k = kinds(bt); if (k[0] !== 1 || (k[1] !== 0 && k[1] !== 2)) continue; const q = watch(X, A, B, eye, bt, 8); X.clear(); const f = watch(X, A, B, eye, bt, 8); R.push({ type, dz, ...q }); F.push(f); dz += 0.6; }
    const slow = R.filter((q, i) => q.found != null && F[i].found != null && q.found >= F[i].found).length, later = R.reduce((n, q) => n + (q.found ?? 480), 0) / Math.max(1, R.length), whole = F.reduce((n, q) => n + (q.found ?? 480), 0) / Math.max(1, F.length);
    check('胸は車体の陰で、頭だけが見えている（窓ごしを含む）敵: 8 秒までに見つける。見つけるまでの時間は、体が全部見えている時より長い', R.length >= 4 && R.every(q => q.found != null) && slow === R.length && later > whole, `${R.length}通り・頭だけ 平均${sec(later)}秒（最長${sec(Math.max(...R.map(q => q.found ?? 480)))}秒）・全部 平均${sec(whole)}秒`);
  });

  // ---- 3. 窓ごし（割れていない・割れている・片側だけ窓）
  await attempt('窓ごし', () => {
    const W0 = [], W1 = [], H = []; for (const type of ['humvee', 'tigr']) for (const yaw of [0, Math.PI]) {
      for (let dz = -2.4; dz <= 2.4; dz += 0.1) { X.clear(); X.car(type, P.x + 20, P.z, yaw); const bt = far(22.4, dz), k = kinds(bt); if (k[1] !== 2) continue; const v = S.veh[0], q = watch(X, A, B, eye, bt, 8); W0.push({ type, ...q, gl: v.gl.some(g => g > 0) }); X.clear(); const u = X.car(type, P.x + 20, P.z, yaw); u.gl.fill(999); W1.push({ type, ...watch(X, A, B, eye, bt, 8, { each: () => u.gl.fill(999) }) }); dz += 0.7; }
      // 片側は窓・反対側は車体（弾も、向こう側の車体で止まる）。体は、車から 0.5m より離して置く
      const one = (o, bt) => [CHEST, HEAD].map(h => { const t = [bt[0], heightAt(w, ...bt) + h, bt[1]], L = Math.hypot(t[0] - o[0], t[1] - o[1], t[2] - o[2]), d = [(t[0] - o[0]) / L, (t[1] - o[1]) / L, (t[2] - o[2]) / L], f = V.rayVeh(S, ...o, ...d, L - 0.5), b = V.rayVeh(S, ...t, -d[0], -d[1], -d[2], L - 0.5); return [!!f && f.glass != null, !!b && b.glass == null && b.t > 0.5]; });
      for (let dx = 1.6; dx <= 6 && H.length < 6; dx += 0.4) for (let dz = -4; dz <= 4 && H.length < 6; dz += 0.4) { X.clear(); X.car(type, P.x + 20, P.z, yaw); const bt = far(20 + dx, dz); if (![-0.06, 0, 0.06].every(q => { const a = one([E0[0], E0[1] + q, E0[2]], bt); return a.every(r => r[1]) && a.some(r => r[0]); })) continue; H.push({ type, ...watch(X, A, B, eye, bt, 5) }); dz += 1.5; } }
    check('両側とも窓の所ごし: 割れていない窓でも、割れた窓でも、向こうの敵を 8 秒までに見つける', W0.length >= 2 && W0.every(q => q.found != null) && W1.every(q => q.found != null), `割れていない ${W0.map(q => q.found == null ? '見つけない' : sec(q.found) + '秒').join('・')}、割れた ${W1.map(q => q.found == null ? '見つけない' : sec(q.found) + '秒').join('・')}`);
    check('手前は窓でも、向こう側が車体の所: 見つけず、撃たない', H.length >= 2 && H.every(q => q.found == null && q.shots === 0), H.map(q => `${q.type} ${q.found == null ? '見つけない' : sec(q.found) + '秒で見つけた'}・${q.shots}発`).join('、'));
  });

  // ---- 4. どちらから見ても同じ（自分は隠れて、相手だけを見る形ができない）
  await attempt('両方向', () => {
    let n = 0, ng = 0, hid = 0, seen = 0; let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    if (typeof V.vehHides !== 'function') return check('車の前後左右・上下の 2 点 20,000 組: どちらの点から見ても、隠れる・見えるの答えが同じ', false, 'ボットの目に車の計算がない');
    for (const type of ['humvee', 'tigr', 'humvee_m2', 'tigr_mg', 'btr82', 'lav25', 't90', 'm1']) { X.clear(); let v; try { v = X.car(type, P.x + 20, P.z, 0); } catch { continue; } for (let i = 0; i < 2500; i++) {
        if (i % 50 === 0) { Object.assign(v, { yaw: rnd() * 6.28, pitch: (rnd() - 0.5) * 0.3, roll: (rnd() - 0.5) * 0.3, tYaw: rnd() * 6.28 }); if (v.gl) for (let k = 0; k < v.gl.length; k++) v.gl[k] = rnd() < 0.3 ? 999 : 0; }
        const p = () => { const r = 2 + rnd() * 9, an = rnd() * 6.28; return [v.x + Math.cos(an) * r, v.y + 0.2 + rnd() * 3.2, v.z + Math.sin(an) * r]; }, o = p(), t = p(); if (Math.hypot(o[0] - t[0], o[2] - t[2]) < 1) continue;
        const inside = (q) => { const l = V.toLocal(v, q[0], q[1], q[2], [0, 0, 0]), D = V.VEH[type]; return Math.abs(l[0]) < D.W / 2 + 0.5 && Math.abs(l[2]) < D.L / 2 + 0.5 && l[1] < 4 || (D.tank && Math.hypot(l[0], l[2]) < 8 && l[1] > 1.2); }; if (inside(o) || inside(t)) continue;
        n++; const a = V.vehHides(S, ...o, ...t), b = V.vehHides(S, ...t, ...o); if (a !== b) ng++; if (a) hid++; else seen++; } }
    check('車の前後左右・上下の 2 点 1 万組より多く（車の向き・傾き・割れた窓もばらばら）: どちらの点から見ても、隠れる・見えるの答えが同じ', n > 10000 && ng === 0 && hid > 1000 && seen > 1000, `${n}組・違った ${ng}・隠れる ${hid}・見える ${seen}`);
  });

  // ---- 5. 動いている車
  await attempt('動いている車', () => {
    const R = []; for (const [type, sp] of [['btr82', 6], ['t90', 4], ['m1', 8], ['lav25', 12]]) { X.clear(); const v = X.car(type, P.x + 18, P.z - 60, 0), H = []; const q = watch(X, A, B, eye, far(28), 12, { each: (i) => { const z = P.z - 30 + Math.max(0, i - 120) * sp / 60; Object.assign(v, { x: P.x + 18, z, y: heightAt(w, P.x + 18, z), yaw: 0, spd: sp }); H.push(kinds(far(28)).every(k => k === 1)); } });
      const i0 = H.indexOf(true), i1 = H.lastIndexOf(true); let bad = 0; for (let i = i0 + 24; i <= i1; i++) if (q.T[i]) bad++; const re = q.T.findIndex((t, i) => i > i1 + 1 && t); R.push({ type, sp, before: q.T.slice(Math.max(0, i0 - 30), i0).every(Boolean), len: i1 - i0 + 1, bad, re: re < 0 ? null : re - i1 }); }
    check('走る車が間を横切る: 車体が胸と頭を隠している間だけ見失い（隠れて 0.4 秒の後）、通り過ぎたら 1 秒までに見つけ直す', R.every(q => q.before && q.len > 24 && q.bad === 0 && q.re != null && q.re <= 60), R.map(q => `${q.type} ${q.sp}m/s: 隠れた ${sec(q.len)}秒・その間に見えていた ${q.bad}こま・見つけ直し ${q.re == null ? 'なし' : sec(q.re) + '秒'}`).join('、'));
  });

  // ---- 6. 橋の上と下
  await attempt('橋', () => {
    // 橋の床: 地面より 3m 以上高い所に、上に立てる面がある。橋の長い向きへ 26m 続く所
    let D = null; const { R } = X; for (let z = R[1] + 20; z < R[3] - 20 && !D; z += 4) for (let x = R[0] + 20; x < R[2] - 60 && !D; x += 4) { const y = groundAt(w, x, z, 60); if (y - heightAt(w, x, z) < 3) continue; for (const [ux, uz] of [[1, 0], [0, 1]]) { let ok = true; for (let k = -16; k <= 16 && ok; k += 2) for (const q of [-1.5, 0, 1.5]) { const px = x + ux * k + uz * q, pz = z + uz * k + ux * q, g = groundAt(w, px, pz, y + 1); if (Math.abs(g - y) > 0.6 || g - heightAt(w, px, pz) < 2.6) ok = false; } if (ok && los(w, x - ux * 13, y + 1.5, z - uz * 13, x + ux * 13, y + 1.5, z + uz * 13)) { D = { x, z, y, ux, uz }; break; } } }
    if (!D) return check('橋の上と下', false, '橋が見つからない');
    const at = (k, y) => [D.x + D.ux * k, D.z + D.uz * k, y ?? groundAt(w, D.x + D.ux * k, D.z + D.uz * k, D.y + 1)], yaw = Math.atan2(D.ux, D.uz) + Math.PI / 2; const onCar = (type) => X.car(type, D.x, D.z, yaw, { y: groundAt(w, D.x, D.z, D.y + 1) });
    X.clear(); const free = watch(X, A, B, at(-12), at(6), 6); X.clear(); onCar('btr82'); const same = watch(X, A, B, at(-12), at(2.8), 6, { each: () => onCar('btr82') });
    check('同じ橋の上: 装甲車の向こうの敵は見つけない（車がなければ見つける）', free.found != null && same.found == null && same.shots === 0, `車なし ${free.found == null ? '見つけない' : sec(free.found) + '秒'}・車あり ${same.found == null ? '見つけない' : sec(same.found) + '秒'}・${same.shots}発`);
    // 橋の下: 床の 2m 下を、車の真下を通って見る（目の高さは水面や地面に関係なく、線だけを見る）
    const u = V.vehHides, low = D.y - 2, P1 = at(-10, low), P2 = at(10, low), T1 = at(-10, D.y + 1.6), T2 = at(10, D.y + 1.6); X.clear(); onCar('m1');
    const under = u ? u(S, P1[0], low, P1[1], P2[0], low, P2[1]) : null, over = u ? u(S, T1[0], T1[2], T1[1], T2[0], T2[2], T2[1]) : null; X.clear(); const g = heightAt(w, D.x, D.z); X.car('m1', D.x, D.z, yaw, { y: g }); const deck = u ? u(S, T1[0], T1[2], T1[1], T2[0], T2[2], T2[1]) : null, below = u ? u(S, D.x - D.ux * 10, g + 1.3, D.z - D.uz * 10, D.x + D.ux * 10, g + 1.3, D.z + D.uz * 10) : null;
    check('橋の上の戦車は、橋の下の線を隠さず、橋の上の線は隠す。橋の下の戦車は、橋の上の線を隠さず、下の線は隠す', under === false && over === true && deck === false && below === true, `上の車: 下の線 ${under ? '隠す' : '隠さない'}・上の線 ${over ? '隠す' : '隠さない'}、下の車: 上の線 ${deck ? '隠す' : '隠さない'}・下の線 ${below ? '隠す' : '隠さない'}（橋の床と地面の差 ${(D.y - g).toFixed(1)}m）`);
    // 試合と同じ形: 橋の下に立てる所（水が浅い・陸）で、ボットが見る
    let U = null; for (let k = -30; k <= 30 && !U; k += 1) for (let q = -14; q <= 14 && !U; q += 1) { const x = D.x + D.ux * k + D.uz * q, z = D.z + D.uz * k + D.ux * q, y = heightAt(w, x, z), up = groundAt(w, x, z, 60); if (up - y < 2.6 || (w.waterAt(x, z) ?? -99) - y > 0.4) continue; for (const [ax, az] of [[D.uz, D.ux], [D.ux, D.uz]]) for (const L of [12, 9]) { const ex = x + ax * L, ez = z + az * L, ey = heightAt(w, ex, ez), sx = x - ax * L, sz = z - az * L, sy = heightAt(w, sx, sz); if ((w.waterAt(ex, ez) ?? -99) - ey > 0.4 || (w.waterAt(sx, sz) ?? -99) - sy > 0.4 || Math.abs(ey - sy) > 3 || !los(w, sx, sy + 1.6, sz, ex, ey + 1.35, ez)) continue; const my = (sy + ey) / 2 + 1.5; if (up - my < 0.8 || up - my > 4.5) continue; U = { x, z, s: [sx, sz], e: [ex, ez], up }; break; } }
    if (!U) return check('橋の下の 2 人の間の真上に装甲車がある時: 車がない時と同じ早さで見つける', false, '橋の下に立てる所が見つからない');
    X.clear(); const f0 = watch(X, A, B, U.s, U.e, 6); X.clear(); const top = () => X.car('btr82', U.x, U.z, yaw, { y: U.up }); top(); const f1 = watch(X, A, B, U.s, U.e, 6, { each: top });
    check('橋の下の 2 人の間の真上に装甲車がある時: 車がない時と同じ早さで見つける', f0.found != null && f1.found === f0.found, `車なし ${f0.found == null ? '見つけない' : sec(f0.found) + '秒'}・真上に車 ${f1.found == null ? '見つけない' : sec(f1.found) + '秒'}`);
  });

  // ---- 7. 線の上に車がない時・乗っている人
  await attempt('今までどおりの所', () => {
    const T = [24, 34, 44].map(d => { X.clear(); const a = watch(X, A, B, eye, far(d), 6); X.clear(); X.car('btr82', P.x + 14, P.z + 5, 0); X.car('m1', P.x + 20, P.z - 7, 0); const b = watch(X, A, B, eye, far(d), 6); return [a.found, b.found, a.shots, b.shots]; });
    check('車が近くにあっても、線の上になければ、見つける早さは車がない時と同じ', T.every(q => q[0] != null && q[0] === q[1]), T.map(q => `${sec(q[0] ?? 0)}秒・${sec(q[1] ?? 0)}秒`).join('、'));
    // 敵が乗っている車は、乗っている人を隠さない（前と同じ）。ほかの車の向こうにいれば、乗っていても見えない
    const ride = (block) => { X.clear(); X.cls(A, 'engineer'); X.cls(B, 'assault'); X.only(A, B); X.full(A); X.full(B); const v = X.car('humvee', P.x + 34, P.z, 0, { team: B.team }); if (block) X.car('btr82', P.x + 28, P.z, 0, { team: A.team }); v.seats[0] = B.id; B.veh = { id: v.id, seat: 0 }; X.wake(A); let found = null; const hold = pin(S); X.go(360, {}, (i) => { if (A.ai.tgt === B.id && found == null) found = i; X.full(B); A.hp = 100; X.put(A, ...eye, Math.PI / 2); A.st = 0; A.stance = 0; hold(); }); X.sleep(A); B.veh = null; v.seats[0] = null; return found; };
    const r0 = ride(false), r1 = ride(true);
    check('車を運転している敵は、今までどおり見つける（自分の乗っている車には隠れない）。間に、背の高い装甲車がいれば見つけない', r0 != null && r1 == null, `じゃまなし ${r0 == null ? '見つけない' : sec(r0) + '秒'}・間に装甲車 ${r1 == null ? '見つけない' : sec(r1) + '秒'}`);
  });

  // ---- 8. 投げる前に見る計算が、本当の飛び方と合う
  await attempt('手榴弾の先を見る', () => {
    if (typeof N.nadeLand !== 'function') return check('投げる前に見る所と、本当に爆発した所の差', false, '投げる前に見る計算がない');
    let s = 777; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, D = [], { R, m } = X; X.only(A); let tried = 0;
    while (D.length < 240 && tried++ < 4000) { const x = R[0] + 30 + rnd() * (R[2] - R[0] - 60), z = R[1] + 30 + rnd() * (R[3] - R[1] - 60), y = heightAt(w, x, z); if (m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 190) || w.waterAt(x, z) != null) continue; pushOut(w, x, z, y + 0.4, y + 1.7, 0.3, _t); if (_t[2]) continue;
      X.clear(); X.full(A); X.cls(A, 'assault'); X.put(A, x, z, rnd() * 6.28); if (rnd() < 0.3) { const v = X.car(['btr82', 'humvee', 'm1'][Math.floor(rnd() * 3)], x + Math.sin(A.yaw) * 6, z + Math.cos(A.yaw) * 6, rnd() * 6), yw = A.yaw; X.put(A, x - Math.sin(yw) * 9, z - Math.cos(yw) * 9); X.go(90); X.full(A); X.put(A, x, z, yw); const l = V.toLocal(v, x, A.y + 1, z, [0, 0, 0]), D = V.VEH[v.type]; if (Math.abs(v.spd) > 0.02 || (Math.abs(l[0]) < D.W / 2 + 0.6 && Math.abs(l[2]) < D.L / 2 + 0.6)) continue; } A.pitch = 0.1 + rnd() * 0.4; const pw = 0.2 + rnd() * 0.8, p = N.nadeLand(S, w, A, 'frag', A.yaw, A.pitch, pw); throwNade(S, A, 'frag', pw, []); let e = null; for (let i = 0; i < 330 && !e; i++) { A.alive = true; A.hp = 100; e = X.go(1).find(q => q.e === 'nade' && q.type === 'frag') || null; } if (!e) continue; D.push(Math.hypot(p.x - e.x, p.z - e.z)); }
    D.sort((a, b) => a - b); const q = (k) => D[Math.floor(D.length * k)];
    check('投げる前に見る所と、本当に爆発した所の差: ばらばらの場所・向き・強さ・車の前の 240 回で、95% は 0.5m まで', D.length === 240 && q(0.95) <= 0.5, `まん中 ${q(0.5).toFixed(2)}m・95% ${q(0.95).toFixed(2)}m・最大 ${D.at(-1).toFixed(1)}m`);
  });

  // ---- 9. 前がふさがっていたら投げない
  //  見失った敵が 20m 先（最後に見た所）にいる時の、ボットの手榴弾。前に置く物を変える
  const lob = (spot, d, o = {}) => { X.full(A); X.cls(A, 'assault'); X.only(A); X.full(A); X.wake(A); B.alive = true; B.dead = false; const bt = [spot.x + spot.ux * d, spot.z + spot.uz * d]; let thrown = null, boom = null, self = 0, near = null, back = false, hpMin = 100; A.inv.gear.forEach(g => { if (g.id === 'smoke') g.n = 0; });
    X.go(Math.round((o.secs || 12) * 60), {}, (i) => { Object.assign(A.ai, { tgt: null, tgtPos: [bt[0], heightAt(w, ...bt), bt[1]], tgtId: B.id, seenT: S.t - 120, flank: null }); X.put(B, X.R[0] + 5, X.R[1] + 5); X.full(B); if (i === 0 || o.pin) { if (thrown == null || !o.free) X.put(A, spot.x, spot.z, i === 0 ? Math.atan2(spot.ux, spot.uz) : null, spot.y); } if (o.each) o.each(i); if (A.ws.slot === 2) back = true; if (o.keepHp !== false) A.hp = 100; }).forEach(e => { if (e.e === 'throw' && e.id === A.id && e.type === 'frag') thrown = thrown ?? e.at; if (e.e === 'nade' && e.type === 'frag' && e.by === A.id && !boom) { boom = e; near = Math.hypot(e.x - A.x, e.z - A.z); } if ((e.e === 'down' || e.e === 'kill') && e.id === A.id) self++; });
    X.sleep(A); return { thrown, at: boom, boom: boom ? Math.hypot(boom.x - spot.x, boom.z - spot.z) : null, self, slot: A.ws.slot, took: back }; };
  await attempt('前がふさがっている時', () => {
    const { m, R } = X, base = (x, z) => m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 190), W = [];
    // 壁: 厚い壁（高さ 2.4m より高い）の 1〜3m 手前
    for (const b of w.boxes) { if (W.length >= 10) break; if (!b || !b.alive || b.y1 - b.y0 < 2.4 || base(b.x0, b.z0)) continue; const tx = b.x1 - b.x0, tz = b.z1 - b.z0; if (Math.max(tx, tz) < 3 || Math.min(tx, tz) > 1) continue; const nx = tx < tz ? 1 : 0, nz = 1 - nx, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; for (const sg of [1, -1]) { const g = 1 + (W.length % 3), x = cx + nx * sg * (Math.min(tx, tz) / 2 + g), z = cz + nz * sg * (Math.min(tx, tz) / 2 + g), y = groundAt(w, x, z, b.y0 + 0.4); if (x < R[0] + 30 || x > R[2] - 30 || z < R[1] + 30 || z > R[3] - 30 || Math.abs(y - b.y0) > 0.3 || w.waterAt(x, z) != null || heightAt(w, x, z) < y - 0.3) continue; pushOut(w, x, z, y + 0.4, y + 1.7, 0.4, _t); if (_t[2] || !los(w, x, y + 1.6, z, cx + nx * sg * (Math.min(tx, tz) / 2 + 0.1), y + 1.6, cz + nz * sg * (Math.min(tx, tz) / 2 + 0.1))) continue; W.push({ x, z, y, ux: -nx * sg, uz: -nz * sg, g }); break; } }
    X.clear(); const Q = W.map(s => { X.clear(); const q = lob(s, 20, { pin: true }); return { g: s.g, ...q, miss: q.at ? Math.hypot(q.at.x - s.x - s.ux * 20, q.at.z - s.z - s.uz * 20) : null }; });
    check('厚い壁の 1〜3m 手前（10 か所）で、壁の向こうの敵へ: 投げないか、壁を越えて、狙った所から 4m まで・自分から 8m より遠くで爆発する。自分は倒れず、終わりに手には銃がある', W.length === 10 && Q.every(q => !q.self && q.slot === 0 && (q.thrown == null || (q.boom > 8 && q.miss <= 4))), `投げた ${Q.filter(q => q.thrown != null).length}（${Q.filter(q => q.thrown != null).map(q => `狙いから ${(q.miss ?? 99).toFixed(1)}m・自分から ${(q.boom ?? 0).toFixed(1)}m`).join('、')}）・自分で倒れた ${Q.filter(q => q.self).length}・銃に戻っている ${Q.filter(q => q.slot === 0).length}/${Q.length}`);
    const s0 = { ...P, ux: 1, uz: 0 }, C = []; for (const t of ['btr82', 'lav25', 'm1', 't90', 'humvee']) for (const g of [2.2, 2.4, 2.6, 2.8, 3, 3.4]) { if (g < V.VEH[t].W / 2 + 0.35) continue; X.clear(); C.push({ t, g, ...lob(s0, 20, { pin: true, each: () => X.car(t, P.x + g, P.z, 0, { noB: 1e9 }) }) }); } // noB: 試す人が、その車に乗らないように
    const bad = C.filter(q => q.self || (q.thrown != null && !(q.boom > 8)));
    check('装甲車・戦車・四輪駆動車のすぐ後ろ（車の横まで 0.4〜2.3m）: 投げないか、車を越えて、自分から 8m より遠くで爆発する', C.length >= 25 && bad.length === 0, `${C.length}通り・投げた ${C.filter(q => q.thrown != null).length}・投げない ${C.filter(q => q.thrown == null).length}・近くで爆発 ${bad.length}${bad.length ? '（' + bad.map(q => `${q.t} ${q.g}m: ${(q.boom ?? 0).toFixed(1)}m${q.self ? '・倒れた' : ''}`).join('、') + '）' : ''}`);
    const O = [12, 16, 20, 28, 36].map(d => { X.clear(); return { d, ...lob(s0, d, { pin: true }) }; });
    check('開けた所: 12〜28m 先の敵へは投げて、自分から 8m より遠くで爆発する。36m 先（人のいちばん遠い所は約 30m）へは投げない', O.every(q => !q.self && (q.d <= 28 ? q.thrown != null && q.boom > 8 : q.thrown == null)), O.map(q => `${q.d}m先へ: ${q.thrown == null ? '投げない' : sec(q.thrown) + '秒で投げ、' + (q.boom || 0).toFixed(1) + 'm で爆発'}`).join('、'));
  });
  // 投げた後に、自分の手榴弾へ歩いて行かない: 建物に隠れた敵へ投げて、入って行く形
  await attempt('投げた後', () => {
    const Z = [], { m, R } = X; X.clear();
    for (const bd of w.blds) { if (Z.length >= 8) break; if (bd.down || m.hq.some(h => Math.hypot(h[0] - bd.rect[0], h[1] - bd.rect[1]) < 190)) continue; const nav = bldNav(w, bd), k = nav.nearOpen(0, (nav.x0 + nav.x1) / 2, (nav.z0 + nav.z1) / 2, 30); if (k < 0) continue; const c = k % nav.NC, i = c % nav.W, tx = nav.cx(i), tz = nav.cz((c - i) / nav.W), ty = nav.lv[0]; let at = null;
      for (const e of nav.exits) { const dx = e.x - e.ix, dz = e.z - e.iz, L = Math.hypot(dx, dz) || 1, x = e.x + dx / L * 9, z = e.z + dz / L * 9, y = heightAt(w, x, z), d = Math.hypot(x - tx, z - tz); if (d < 9 || d > 18 || x < R[0] + 20 || x > R[2] - 20 || z < R[1] + 20 || z > R[3] - 20 || w.waterAt(x, z) != null || w.blds.some(q => x > q.rect[0] - 1 && x < q.rect[2] + 1 && z > q.rect[1] - 1 && z < q.rect[3] + 1)) continue; pushOut(w, x, z, y + 0.4, y + 1.7, 0.4, _t); if (_t[2]) continue; at = [x, z, y]; break; } if (!at) continue;
      X.clear(); X.cls(A, 'assault'); X.only(A); X.full(A); X.wake(A); A.inv.gear.forEach(g => { if (g.id === 'smoke') g.n = 0; }); X.put(A, at[0], at[1], Math.atan2(tx - at[0], tz - at[1]), at[2]); let near = null, last = 1e9; X.go(60 * 14, {}, () => { Object.assign(A.ai, { tgt: null, tgtPos: [tx, ty, tz], tgtId: B.id, seenT: S.t - 120, flank: null }); X.full(B); X.put(B, R[0] + 5, R[1] + 5); const n = S.nades.find(q => q.type === 'frag' && q.by === A.id); if (n) last = Math.hypot(n.x - A.x, n.z - A.z); else if (last < 1e9 && near == null) near = last; A.hp = 100; A.supp = 0; }); if (near != null) Z.push({ near, d: Math.hypot(A.x - tx, A.z - tz), kind: bd.kind }); X.sleep(A); }
    check('建物に隠れた敵へ投げて、入って行く時（6 か所より多く）: 爆発する時に、爆風の届く 8m の中にいない。爆発した後は、敵のいた所へ進む', Z.length >= 6 && Z.every(q => q.near > 8) && Z.filter(q => q.d < 6).length >= Z.length / 2, Z.map(q => `${q.kind} 爆発の時 ${q.near.toFixed(1)}m・終わりに敵のいた所まで ${q.d.toFixed(0)}m`).join('、'));
  });

  // ---- 10. 撃たないまま止まる形: 戦車の主砲・手の銃が空の人
  await attempt('車の銃を撃ち続ける', () => {
    const L = open(X, 100, 3, 1, 1.5)[0], gun = (type, o = {}) => { X.clear(); X.cls(A, 'assault'); X.only(A, B, C); for (const q of [A, B, C]) X.full(q); X.cls(A, 'assault'); if (o.empty) { const wi = A.inv.w[0]; for (const k of ['mag', 'res', 'ch', 'in', 'n']) if (typeof wi[k] === 'number') wi[k] = 0; if (Array.isArray(wi.mags)) wi.mags = []; } const v = X.car(type, L.x, L.z, Math.PI / 2, { team: A.team }), D = V.VEH[type], gi = D.seats.findIndex(q => q.gun); v.seats[0] = C.id; C.veh = { id: v.id, seat: 0 }; v.seats[gi] = A.id; A.veh = { id: v.id, seat: gi }; A.yaw = Math.PI / 2; X.wake(A); if (v.gun) v.gun = null; v.gunMode = 'he'; const T = []; X.go(60 * 30, {}, () => { X.full(B); X.put(B, L.x + 90, L.z, -Math.PI / 2); A.hp = 100; C.hp = 100; v.hp = v.hp0; Object.assign(v, { x: L.x, z: L.z, spd: 0 }); A.ai.vehStill = 0; }).forEach(e => { if (e.e === 'shot' && e.mount === v.id && (e.main || !D.tank)) T.push(e.at); }); X.sleep(A); A.veh = null; C.veh = null; v.seats = v.seats.map(() => null); let gap = T.length ? T[0] : 1800; for (let i = 1; i < T.length; i++) gap = Math.max(gap, T[i] - T[i - 1]); if (T.length) gap = Math.max(gap, 1800 - T.at(-1)); return { type, n: T.length, gap }; };
    const C = S.actors.find(a => a.team === A.team && a !== A), M = ['m1', 't90'].map(t => gun(t)); // C は人が運転席にいる形（車は動かない）
    check('戦車の砲手: 90m 先に見えている敵へ、30 秒の間、主砲を込め終わるたびに撃つ（込め直しは 5 秒。撃たない間は 8 秒まで）', M.every(q => q.n >= 5 && q.gap <= 480), M.map(q => `${q.type} ${q.n}発・撃たない間の最長 ${sec(q.gap)}秒`).join('、'));
    const E = ['lav25', 'humvee_m2'].map(t => gun(t, { empty: true }));
    check('手に持っている銃の弾が空でも、車の砲と銃座は撃てる', E.every(q => q.n >= 20 && q.gap <= 480), E.map(q => `${q.type} ${q.n}発・撃たない間の最長 ${sec(q.gap)}秒`).join('、'));
  });

  // ---- 11. 水の中: 前の行き先（味方へ弾を届ける所など）の道が、岸の近くで終わっている時も、敵が見えたら岸へ上がる
  await attempt('水の中', () => {
    const { R, m } = X, deep = (x, z) => { const wl = w.waterAt(x, z); return wl == null ? 0 : Math.max(0, wl - heightAt(w, x, z)); }, L = [], Z = [];
    for (let z = R[1] + 40; z < R[3] - 40 && L.length < 400; z += 7) for (let x = R[0] + 40; x < R[2] - 40; x += 1) { if (deep(x, z) < 0.8 || m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 190)) continue; let bank = 99; for (let k = 0; k < 16; k++) if (deep(x + Math.sin(k * Math.PI / 8) * 1.5, z + Math.cos(k * Math.PI / 8) * 1.5) <= 0.5) bank = 1.5; if (bank < 9) L.push([x, z, bank]); }
    for (let i = 0; i < 14 && L.length; i++) { const [x, z, bank] = L[Math.floor((i + 0.5) * L.length / 14)], top = w.waterAt(x, z); let E = null; for (let d = 20; d < 46 && !E; d += 3) for (let k = 0; k < 24 && !E; k++) { const ex = x + Math.sin(k * 0.2618) * d, ez = z + Math.cos(k * 0.2618) * d, y = heightAt(w, ex, ez); if (deep(ex, ez) > 0 || y - top > 5) continue; pushOut(w, ex, ez, y + 0.4, y + 1.7, 0.4, _t); if (_t[2] || !los(w, ex, y + 1.5, ez, x, top + 0.15, z)) continue; E = [ex, ez]; } if (!E) continue;
      const set = () => { X.put(A, x, z, Math.atan2(E[0] - x, E[1] - z), top - 0.3); A.swim = 1; A.swimWl = top; };
      X.clear(); X.cls(A, 'assault'); X.cls(B, 'assault'); X.only(A, B); X.full(A, 1e5); X.full(B, 1e5); set(); X.put(B, E[0], E[1], Math.atan2(x - E[0], z - E[1])); X.wake(A); let t0 = null, out = null, still = 0, max = 0, p = null, swim0 = false;
      // 敵が見えるまでは、その場に置く。見えた時に、前の行き先の道の終わりにいる形にする（味方へ弾を届けに来た所で、敵が見えた）
      X.go(60 * 14, {}, (i) => { if (t0 == null) { if (A.ai.tgt === B.id) { t0 = i; set(); Object.assign(A.ai, { shore: null, path: [[x, z]], pathTo: [x, z, heightAt(w, x, z)], pi: 0, pathT: S.t, repath: false, esc: null }); p = [A.x, A.z]; } else set(); return; } if (out == null && !A.swim && deep(A.x, A.z) <= 0.55) out = i - t0; if (out == null && i > t0 + 20) { if (Math.hypot(A.x - p[0], A.z - p[1]) < 0.006) { still++; max = Math.max(max, still); } else still = 0; } p = [A.x, A.z]; if (i === t0 + 1) swim0 = A.swim; }); X.sleep(A); if (t0 != null && swim0) Z.push({ bank, out, max }); }
    check('岸まで 1.5m の深い所で、前の道の終わりにいる時に敵が見えたら: 水の中で 1 秒より長く止まらず、6 秒までに岸へ上がる', Z.length >= 5 && Z.every(q => q.out != null && q.out <= 360 && q.max <= 60), Z.map(q => `${q.out == null ? '上がらない' : sec(q.out) + '秒'}・止まった ${sec(q.max)}秒`).join('、'));
  });

  // ---- 12. 試合の中（64 人・3 分ずつ・東西の組を入れ替えた 2 試合）
  await attempt('試合の中', () => {
    const through = (S, a, b) => { const e = eyeOf(S, a); let hit = null; for (const h of [b.st > 1.5 ? 0.35 : b.st > 0.5 ? 0.95 : 1.35, b.st > 1.5 ? 0.45 : b.st > 0.5 ? 1.15 : 1.62]) { const dx = b.x - e[0], dy = b.y + h - e[1], dz = b.z - e[2], d = Math.hypot(dx, dy, dz) || 1, r = V.rayVeh(S, e[0], e[1], e[2], dx / d, dy / d, dz / d, d - 0.3, -1, b.veh ? b.veh.id : -1); if (!r || r.glass != null) return null; hit = r.v; } return hit; };
    for (const [seed, swap] of [[7, false], [5, true]]) {
      const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed, roster: [] }); if (swap) mk().w.areas.medium.hq.reverse(); const G = mk(), { S } = G; let n = 0, car = 0, self = 0, near = 0, held = 0, boom = 0, stall = 0, stallN = 0, wait = 0, rpg = 0, launch = 0; const K = new Map(), Q = new Map();
      for (let i = 0; i < 60 * 180; i++) { const ev = step(G, {}), fired = new Set(), lau = new Set(); for (const e of ev) { if (e.e === 'shot' && e.mount != null) fired.add(e.mount); if (e.e === 'launch') { lau.add(e.id); launch++; } const a = e.id != null ? S.byId[e.id] : null; if (e.e === 'shot' && a && a.ai && !a.veh && a.ai.tgt != null) { const b = S.byId[a.ai.tgt]; if (b && b.alive) { n++; if (through(S, a, b)) car++; } } if (e.e === 'nade' && e.type === 'frag') { const b = S.byId[e.by]; if (b && b.ai) { boom++; if (b.alive && Math.hypot(b.x - e.x, b.z - e.z) < 8 && Math.abs(b.y - e.y) < 4) near++; } } if ((e.e === 'down' || e.e === 'kill') && e.by === e.id && a && a.ai && /frag/.test(String(e.src || e.w || ''))) self++; }
        // 撃たないまま止まる車: 撃つ人（ボット）に敵が見えていて、車は止まっていて、弾が出ない。敵が車に張り付いていて、砲が下に向かない時は数えない
        for (const v of S.veh) { const D = V.VEH[v.type], see = !v.dead && v.seats.some((id, k) => { const a = id != null ? S.byId[id] : null, b = a && a.ai && (D.seats[k].gun || D.seats[k].cmdr) && a.ai.tgt != null && S.t - (a.ai.seenT ?? -1e9) < 24 ? S.byId[a.ai.tgt] : null; return b && Math.hypot(b.x - v.x, b.z - v.z) > D.L / 2 + 6; }); if (see && !fired.has(v.id) && Math.abs(v.spd) < 0.5) { const c = (K.get(v.id) || 0) + 1; K.set(v.id, c); stall = Math.max(stall, c); if (c === 480) stallN++; } else K.delete(v.id); }
        // RPG を構えたまま、動かず撃たない工兵
        for (const a of S.actors) if (a.ai && a.alive && !a.down && a.ws.slot === 3 && S.t < (a.ai.rpgUntil || 0) && Math.hypot(a.vx, a.vz) < 0.3 && !lau.has(a.id)) { const c = (Q.get(a.id) || 0) + 1; if (c === 1) rpg++; Q.set(a.id, c); wait = Math.max(wait, c); } else Q.delete(a.id);
        for (const v of S.veh) if (!v.dead && V.VEH[v.type].tank && v.gun && (v.gunMode || 'ap') !== 'mg' && !(v.gun.rl > 0) && v.gun.trigWas) { const q = v.seats[V.VEH[v.type].seats.findIndex(s => s.gun)], a = q != null ? S.byId[q] : null; if (a && a.ai) held++; } }
      if (swap) mk().w.areas.medium.hq.reverse();
      check(`64 人の試合 3 分（種 ${seed}${swap ? '・東西入れ替え' : ''}）: 歩兵の弾のうち、車の向こうに全部隠れた敵へ撃った弾は 1% まで。自分の手榴弾の 8m の中にいない。戦車の砲手は、込め終わった主砲の引き金を引いたままにしない`, n > 500 && car / n <= 0.01 && self === 0 && near === 0 && held <= 60, `弾 ${n}・車ごし ${car}（${(100 * car / Math.max(1, n)).toFixed(1)}%）、手榴弾 ${boom}・8m の中 ${near}・自分で倒れた ${self}、引いたまま ${sec(held)}秒`);
      check(`64 人の試合 3 分（種 ${seed}${swap ? '・東西入れ替え' : ''}）: 敵が見えているのに、止まったまま撃たない車は 12 秒まで。RPG を構えたまま、動かず撃たない工兵は 9 秒まで`, stall <= 720 && wait <= 540 && launch > 0, `車 最長 ${sec(stall)}秒（8秒より長い ${stallN}回）、工兵 最長 ${sec(wait)}秒・撃った RPG ${launch}`);
    }
  });
  return done();
}
