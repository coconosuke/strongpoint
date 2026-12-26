// 作業15: 囲まれた所（升目ではほかとつながらない、囲いの中・建物の裏・塔の足もと）のボットは、体の通れるすき間を歩いて出入りする。
//  弾薬箱と医療キットは、置く所の地面の高さに置く（段・塀・壁・車の前では手前に。人もボットも同じ）
//   node tests/stage4.mjs 15
// 期待値は、本人の答え（12-26 19:29）から: 囲まれた場所は、体の通れるすき間を探してつなぐ・塀を押し続ける人を残さない・箱は置く所の地面の高さに置く（実装の定数は読まない）。
//  囲まれた所は、道の地図の通れる升目を、この試験の中でたどって見つける。人が立てる所・歩ける所は、体の太さ（半径 0.28m）と、歩いて上がれる段（0.36m）から、この試験の中で調べる
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory, ammoCount } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, groundAt, ceilAt, los, pushOut, touch } from '../../src/war/world.js';
import { buildWarNav } from '../../src/war/nav.js';
import { makeVehicle, vehFits, toLocal, VEH } from '../../src/war/vehicles.js';
import { canUse } from '../../src/engine/usebox.js';
import { park } from '../lib/park.mjs';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const f1 = (v) => (v == null ? '-' : v.toFixed(1)), f2 = (v) => (v == null ? '-' : v.toFixed(2)), _t = [0, 0, 0], BODY = 0.28, UP = 0.36;
const med = (L) => { const A = [...L].sort((p, q) => p - q); return A.length ? A[A.length >> 1] : null; };
// 体がそこに立てるか（足の高さ g）: 壁や木に当たらず、体の高さの中に階段や床の板がない
const stands = (w, x, z, g, r = BODY) => { pushOut(w, x, z, g, g + 1.8, r, _t); return !_t[2] && groundAt(w, x, z, g + 1.4) <= g + 0.02; };

// (x0, z0, y0) から (x1, z1, y1) まで、人が歩いて行けるか（道の地図は見ない。0.25m ごとに、段は 0.36m まで・頭の上は 1.82m から・まわり pad m の中）
function onFoot(w, [x0, z0, y0], [x1, z1, y1], pad = 30) {
  const H = 0.25, K = 8192, key = (a, b, y) => a + b * K + Math.floor((y + 60) / 1.2) * K * K, a0 = Math.round(x0 / H), b0 = Math.round(z0 / H), seen = new Set([key(a0, b0, y0)]), Q = [[a0, b0, y0]], X = [Math.min(x0, x1) - pad, Math.max(x0, x1) + pad], Z = [Math.min(z0, z1) - pad, Math.max(z0, z1) + pad];
  for (let q = 0; q < Q.length; q++) {
    const [a, b, y] = Q[q]; if (Math.hypot(a * H - x1, b * H - z1) < 0.6 && Math.abs(y - y1) < 0.5) return true;
    for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = (a + da) * H, z = (b + db) * H; if (x < X[0] || x > X[1] || z < Z[0] || z > Z[1]) continue; const g = groundAt(w, x, z, y); if (Math.abs(g - y) > UP || ceilAt(w, x, z, g) - g < 1.82) continue; const k = key(a + da, b + db, g); if (seen.has(k)) continue; seen.add(k); pushOut(w, x, z, g, g + 1.8, BODY, _t); if (!_t[2]) Q.push([a + da, b + db, g]); }
  }
  return false;
}

// 道の地図の、つながった升目のかたまり。戻り値: { of(x, z): かたまりの番号（ふさがりは 0）, main: いちばん大きい物, L: かたまりごとの升目のまん中 }
function pieces(w, rect) {
  const { W, D, block } = buildWarNav(w, rect), lab = new Int32Array(W * D), C = [[]];
  for (let s = 0; s < W * D; s++) { if (block[s] || lab[s]) continue; const Q = [s], n = C.length; lab[s] = n; for (let a = 0; a < Q.length; a++) { const i = Q[a] % W, j = (Q[a] - i) / W; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj, q = jj * W + ii; if (ii < 0 || jj < 0 || ii >= W || jj >= D || block[q] || lab[q] || (di && dj && (block[j * W + ii] || block[jj * W + i]))) continue; lab[q] = n; Q.push(q); } } C.push(Q); }
  let main = 1; C.forEach((q, n) => { if (q.length > C[main].length) main = n; });
  const L = C.map(Q => Q.map(k => [(k % W) * 2 + 1, Math.floor(k / W) * 2 + 1])), cell = (x, z) => { const i = Math.floor(x / 2), j = Math.floor(z / 2); return i < 0 || j < 0 || i >= W || j >= D ? -1 : j * W + i; }, of = (x, z) => { const k = cell(x, z); return k < 0 ? 0 : lab[k]; };
  // 升目の道で、(x, z) から n 歩（2m ずつ、縦横）までで行ける升目
  const within = (x, z, n) => { const s = cell(x, z), M = new Map([[s, 0]]), Q = [s]; for (let a = 0; a < Q.length; a++) { const d = M.get(Q[a]); if (d >= n) break; for (const q of [Q[a] + 1, Q[a] - 1, Q[a] + W, Q[a] - W]) if (lab[q] === lab[s] && !M.has(q)) { M.set(q, d + 1); Q.push(q); } } return (x, z) => M.has(cell(x, z)); };
  return { of, main, L, within };
}
function field(size, per) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], ...(per ? { per } : {}) }), { S, w } = G, R = w.areas[size].rect; park(G); step(G, {});
  const off = (a) => { a.alive = false; a.dead = true; a.veh = null; };
  const clear = () => { for (const k of ['nades', 'bullets', 'blasts', 'clouds', 'veh', 'ammo', 'mines']) if (S[k]) S[k].length = 0; S.m.respawn.length = 0; for (const a of S.actors) off(a); };
  const put = (a, x, z, yaw = a.yaw, y = heightAt(w, x, z)) => Object.assign(a, { alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, hp: 100, maxHp: 100, bleed: 0, stun: 0, flinch: 0, supp: 0, deaf: 0, spawnProt: 0, hqProt: 0, veh: null, act: null, vault: null, oob: 0, x, z, y, yaw, pitch: 0, st: 0, stance: 0, stateT: 0, vx: 0, vz: 0, vy: 0, air: false, ground: true, swim: false, _capT: -1, _eyeAT: null });
  const fresh = (a) => Object.assign(a.ai, { seen: {}, tgt: null, tgtPos: null, tgtId: null, cov: null, peek: null, hold: null, lane: null, bound: null, flank: null, path: null, pathTo: null, esc: null, prog: null, mv: null, stuckT: 0, req: null, boxGo: null, boxNo: null, putBox: null, kitGo: null, putKit: null, repV: null, smokePlan: null });
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); Object.assign(a.ws, { slot: 0, next: -1, prev: -1, st: 'ready', t: 0, gear: null, so: 0, cs: null, cook: null }); };
  const dry = (a) => { for (const q of a.inv.w.slice(0, 2)) if (q) { q.mag = 0; q.ch = 0; if (q.mags) q.mags.length = 0; if (q.res != null) q.res = 0; } };
  const box = (x, z, y = heightAt(w, x, z), o = {}) => { const b = { id: (S.ammoN = (S.ammoN || 0) + 1), team: 0, big: true, kit: false, aid: 100, thr: 50, gad: 100, left: 244, x, y, z, yaw: 0, t: S.t, by: -5, ...o }; (S.ammo || (S.ammo = [])).push(b); return b; };
  return { G, S, w, R, m: S.m, clear, put, fresh, cls, dry, box, off, T: S.actors.filter(a => a.team === 0) };
}

export default async function () {
  const { check, attempt, done } = suite('15', '囲まれた所のすき間を歩いて出入りする・箱は置く所の地面に');

  // ---- 1. 囲まれた所に置いたボットが、歩いて外へ出る（小・中・大の、範囲の中の全部の所。1 か所に 3 人まで）
  for (const [size, name] of [['small', '小'], ['medium', '中'], ['large', '大']]) await attempt('外へ出る ' + name, () => {
    const X = field(size), { G, S, w, R, m, T } = X, P = pieces(w, R), at = []; let places = 0;
    P.L.forEach((L, n) => { const I = n && n !== P.main ? L.filter(c => c[0] > R[0] && c[0] < R[2] && c[1] > R[1] && c[1] < R[3]) : []; if (!I.length) return; places++; for (const c of new Set([I[0], I[I.length >> 1], I[I.length - 1]])) at.push({ c, out: null, still: 0 }); });
    for (let r = 0; r < at.length; r += T.length) {
      const L = at.slice(r, r + T.length).sort((p, q) => p.c[0] - q.c[0]), go = {}; X.clear(); m.sqGoal = m.sqGoal || {};
      L.forEach((p, i) => { p.a = T[i]; X.put(p.a, ...p.c, 0); X.fresh(p.a); [p.x, p.z, p.t] = [...p.c, 0]; (go['0:' + p.a.squad] = go['0:' + p.a.squad] || []).push(p); });
      // 分隊の目標は、その分隊の人たちからいちばん遠い拠点
      for (const [k, Q] of Object.entries(go)) { const D = m.flags.map(f => [Math.min(...Q.map(p => Math.hypot(p.c[0] - f.x, p.c[1] - f.z))), f.id]); go[k] = D.sort((p, q) => q[0] - p[0])[0][1]; }
      for (let i = 1; i <= 3600 && L.some(p => p.out == null); i++) { m.cmdT = S.t; Object.assign(m.sqGoal, go); m.respawn.length = 0; step(G, {}); for (const p of L) { if (p.out != null) continue; const a = p.a; if (P.of(a.x, a.z) === P.main && Math.hypot(a.x - p.c[0], a.z - p.c[1]) > 3) p.out = i / 60; if (Math.hypot(a.x - p.x, a.z - p.z) > 1.5) { [p.x, p.z, p.t] = [a.x, a.z, i]; } p.still = Math.max(p.still, (i - p.t) / 60); } }
    }
    const O = at.filter(p => p.out != null), late = Math.max(...O.map(p => p.out)), still = Math.max(...at.map(p => p.still));
    check(`${name}の広さ: 囲まれた所に置いたボット（目標は遠くの拠点）は、みな 30 秒までに、歩いて外へ出る。途中で 10 秒より長く同じ所（1.5m の中）に止まらない`, places >= 30 && O.length === at.length && late <= 30 && still <= 10, `囲まれた所 ${places}・置いた ${at.length}人・出た ${O.length}（まん中 ${f1(med(O.map(p => p.out)))}秒・いちばん遅い ${f1(late)}秒）・同じ所にいちばん長く ${f1(still)}秒${O.length < at.length ? '・出られない ' + at.filter(p => p.out == null).slice(0, 6).map(p => p.c.join(',')).join(' / ') : ''}`);
  });

  // ---- 2. 外から中へ: 弾が空のボットが、歩いて届く弾薬箱へ行って補給する
  await attempt('中へ入る', () => {
    const X = field('medium'), { G, S, w, R, m, T } = X, P = pieces(w, R), inR = (x, z, k = 4) => x > R[0] + k && x < R[2] - k && z > R[1] + k && z < R[3] - k;
    const main = P.L[P.main].filter(c => inR(...c)), near = (x, z, lo, hi, ok = () => true) => { let b = null, bd = 1e9; for (const c of main) { const d = Math.hypot(c[0] - x, c[1] - z); if (d >= lo && d <= hi && d < bd && ok(c)) { bd = d; b = c; } } return b; };
    // 箱の所と、始めに立つ所の組を、32 人ずつ走らせる。行き着いて弾を足した時刻
    const run = (L, secs) => { for (let r = 0; r < L.length; r += T.length) { const Q = L.slice(r, r + T.length); X.clear(); Q.forEach((p, i) => { const a = p.a = T[i]; X.put(a, ...p.s, Math.atan2(p.b[0] - p.s[0], p.b[1] - p.s[1])); X.cls(a, 'assault'); a.inv.gear.length = 0; X.dry(a); X.fresh(a); a.ai.boxGo = X.box(p.b[0], p.b[1], p.b[2]).id; a.ai.boxTo = S.t + 60 * secs; p.at = null; });
      for (let i = 1; i <= 60 * secs && Q.some(p => p.at == null); i++) { m.respawn.length = 0; step(G, {}); for (const p of Q) if (p.at == null && ammoCount(p.a.inv.w[0])[0] + ammoCount(p.a.inv.w[0])[1] > 0) p.at = i / 60; } } return L; };
    const I = []; P.L.forEach((L, n) => { if (!n || n === P.main) return; const c = L.filter(q => inR(...q, 0)); if (!c.length) return; const b = c[c.length >> 1], s = near(b[0], b[1], 8, 40); if (s) I.push({ b: [b[0], b[1], heightAt(w, ...b)], s }); });
    run(I, 60); const ok = I.filter(p => p.at != null);
    check('中の広さの、囲まれた所の全部に弾薬箱を置き、弾が空のボットを外（8〜40m 先）に立たせる: みな 60 秒までに、歩いて中へ入り、補給する', I.length >= 55 && ok.length === I.length, `${I.length} か所・補給した ${ok.length}（まん中 ${f1(med(ok.map(p => p.at)))}秒・いちばん遅い ${f1(Math.max(...ok.map(p => p.at)))}秒）${ok.length < I.length ? '・行けない ' + I.filter(p => p.at == null).slice(0, 8).map(p => `${p.s} → ${p.b.slice(0, 2)}`).join(' / ') : ''}`);
    // 塀や家のわき: 升目ではふさがりだが、人は歩いて行ける所。まっすぐには見通せない（間に塀や家がある）所から
    let s = 99; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, V = []; let tried = 0;
    while (V.length < 64 && tried++ < 40000) {
      const x = Math.round((R[0] + 20 + rnd() * (R[2] - R[0] - 40)) * 2) / 2, z = Math.round((R[1] + 20 + rnd() * (R[3] - R[1] - 40)) * 2) / 2; if (P.of(x, z) || w.waterAt(x, z) != null || w.blds.some(b => x > b.rect[0] - 0.4 && x < b.rect[2] + 0.4 && z > b.rect[1] - 0.4 && z < b.rect[3] + 0.4) || V.some(p => Math.hypot(p.b[0] - x, p.b[1] - z) < 14) || m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 190)) continue; const y = heightAt(w, x, z); if (groundAt(w, x, z, y + 3) > y + 0.05 || !stands(w, x, z, y, 0.4)) continue;
      // ふつうの升目まで 5m の中で歩けるか（0.5m ずつ、高さの差 0.36m まで）
      const Q = [[x, z, y, 0]], seen = new Set([x + ',' + z]); let walk = null; for (let q = 0; q < Q.length && !walk; q++) { const [a, b, h, d] = Q[q]; if (P.of(a, b) === P.main) walk = [a, b]; else if (d < 10) for (const [da, db] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { const k = (a + da) + ',' + (b + db), g = groundAt(w, a + da, b + db, h); if (seen.has(k) || Math.abs(g - h) > UP || !stands(w, a + da, b + db, g, 0.32)) continue; seen.add(k); Q.push([a + da, b + db, g, d + 1]); } } if (!walk) continue;
      const go = P.within(...walk, 50), c = near(x, z, 9, 22, (c) => go(...c) && w.waterAt(...c) == null && !los(w, c[0], heightAt(w, ...c) + 1.2, c[1], x, y + 0.6, z) && !touch(w, c[0], heightAt(w, ...c) + 0.9, c[1], x, y + 0.3, z)); if (c) V.push({ b: [x, z, y], s: c }); }
    run(V, 90); const vk = V.filter(p => p.at != null);
    check('塀や家のわきの、升目ではふさがりの所（人は歩いて行ける。64 か所）に弾薬箱を置き、間に塀や家があって見通せない所（9〜22m 先。回り込む道は 100m まで）に、弾が空のボットを立たせる: みな 90 秒までに、回り込んで補給する', V.length === 64 && vk.length === V.length, `${V.length} か所・補給した ${vk.length}（まん中 ${f1(med(vk.map(p => p.at)))}秒・いちばん遅い ${f1(Math.max(...vk.map(p => p.at)))}秒）${vk.length < V.length ? '・行けない ' + V.filter(p => p.at == null).slice(0, 8).map(p => `${p.s} → ${p.b.slice(0, 2)}`).join(' / ') : ''}`);
  });

  // ---- 3. 橋の端の板の下と、テント（斜めの屋根）のすその中: 立つと頭がつかえる低い所
  await attempt('低い板の下', () => {
    const X = field('medium'), { G, S, w, R, m, T } = X;
    const U = [], foe = m.hq[1], n0 = {}; for (const r of w.ramps) { const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2; if (r.kind !== 'bridge' && (r.kind !== 'roof' || w.blds.some(b => cx > b.rect[0] - 0.5 && cx < b.rect[2] + 0.5 && cz > b.rect[1] - 0.5 && cz < b.rect[3] + 0.5))) continue;
      for (let x = r.x0 + 0.5; x < r.x1; x += 0.5) for (let z = r.z0 + 1; z < r.z1 - 0.5; z += 1.5) { const h = heightAt(w, x, z), k = ceilAt(w, x, z, h) - h; if (k > 0.7 && k < 1.9 && x > R[0] && x < R[2] && z > R[1] && z < R[3] && Math.hypot(foe[0] - x, foe[1] - z) > 190 && w.waterAt(x, z) == null && !U.some(q => Math.hypot(q[0] - x, q[1] - z) < 2)) { U.push([x, z]); n0[r.kind] = (n0[r.kind] || 0) + 1; } } }
    const out = []; for (let r = 0; r < U.length; r += T.length) { const L = U.slice(r, r + T.length); X.clear(); m.sqGoal = m.sqGoal || {}; const go = {};
      L.forEach((c, i) => { const a = T[i]; X.put(a, ...c, 0); X.fresh(a); a.st = 1; const f = m.flags.map(f => [Math.hypot(f.x - c[0], f.z - c[1]), f.id]).sort((p, q) => q[0] - p[0])[0][1]; go['0:' + a.squad] = go['0:' + a.squad] || f; out.push({ a, c, out: null, x: c[0], z: c[1], t: 0, still: 0 }); }); const Q = out.slice(-L.length);
      for (let i = 1; i <= 2400; i++) { m.cmdT = S.t; Object.assign(m.sqGoal, go); m.respawn.length = 0; step(G, {}); for (const p of Q) { if (p.out != null) continue; if (Math.hypot(p.a.x - p.c[0], p.a.z - p.c[1]) > 25) p.out = i / 60; if (Math.hypot(p.a.x - p.x, p.a.z - p.z) > 1.5) [p.x, p.z, p.t] = [p.a.x, p.a.z, i]; p.still = Math.max(p.still, (i - p.t) / 60); } if (Q.every(p => p.out != null)) break; } }
    check('橋の端の板の下と、テントのすその中（立つと頭がつかえる、高さ 0.7〜1.9m の所）に置いたボットは、みな 40 秒までに 25m より遠くへ歩いて出る。10 秒より長く同じ所に止まらない', n0.bridge >= 8 && n0.roof >= 8 && out.every(p => p.out != null && p.still <= 10), `橋 ${n0.bridge}人・テント ${n0.roof}人・出た ${out.filter(p => p.out != null).length}（いちばん遅い ${f1(Math.max(...out.filter(p => p.out != null).map(p => p.out)))}秒）・同じ所にいちばん長く ${f1(Math.max(...out.map(p => p.still)))}秒${out.every(p => p.out != null) ? '' : '・出られない ' + out.filter(p => p.out == null).slice(0, 6).map(p => p.c.join(',')).join(' / ')}`);
  });

  // ---- 橋の横の川べりから、橋の端の板の上へ・板の上から、川べりや板の下へ（同じ所の、上と下）
  await attempt('橋の上と下', () => {
    const X = field('medium', 6), { G, S, w, R, m, T } = X, A = T[0], Q = [], br = w.ramps.filter(r => r.kind === 'bridge' && r.x0 > R[0] && r.x1 < R[2] && r.z0 > R[1] && r.z1 < R[3]), top = (r, x, z) => groundAt(w, x, z, Math.max(r.y0, r.y1) + 0.5);
    for (const [n, r] of br.entries()) for (const end of [0, 1]) {
      const sg = end ? -1 : 1, ex = end ? r.x1 : r.x0, up = [], low = [];
      // 板の上の、下がもう空いている所（端から 4〜14m・ふちから 1.5m と、まん中）
      for (let d = 4; d <= 14 && up.length < 3; d += 1) { const x = ex + sg * d, z = [r.z0 + 1.5, r.z1 - 1.5, (r.z0 + r.z1) / 2][up.length], y = top(r, x, z); if (y - heightAt(w, x, z) > 1) up.push([x, z, y]); }
      // 川べり: 板の両わき（2〜4m 外）と、板の下の、立てる所（板の上より 1m より低い・水の外）
      for (const z of [r.z0 - 2, r.z0 - 4, r.z1 + 2, r.z1 + 4, (r.z0 + r.z1) / 2]) for (let d = 3, k = 0; d <= 24 && k < 2; d += 1) { const x = ex + sg * d, y = heightAt(w, x, z), t = top(r, x, (r.z0 + r.z1) / 2); if (w.waterAt(x, z) != null || t - y < 1 || !stands(w, x, z, y, 0.35) || ceilAt(w, x, z, y) - y < 1.9) continue; low.push([x, z, y]); k++; d += 4; }
      for (const [i, l] of low.entries()) for (const [s, g, name] of [[l, up[i % 3], '下から板の上へ'], [up[(i + 1) % 3], l, '板の上から下へ']]) if (s && g) Q.push({ s, g, name: `橋${n + 1}の${end ? '東' : '西'}・${name}` });
    }
    for (const q of Q) { X.clear(); X.put(A, q.s[0], q.s[1], Math.atan2(q.g[0] - q.s[0], q.g[1] - q.s[1]), q.s[2]); X.cls(A, 'assault'); A.inv.gear.length = 0; X.dry(A); X.fresh(A); const b = X.box(...q.g); A.ai.boxGo = b.id; A.ai.boxTo = S.t + 3600; let px = A.x, pz = A.z, t0 = 0; q.still = 0; q.done = null;
      for (let i = 1; i <= 2400 && q.done == null; i++) { m.respawn.length = 0; step(G, {}); if (ammoCount(A.inv.w[0])[0] + ammoCount(A.inv.w[0])[1] > 0) q.done = i / 60; if (Math.hypot(A.x - px, A.z - pz) > 1) [px, pz, t0] = [A.x, A.z, i]; if (Math.hypot(A.x - b.x, A.z - b.z) > 2.2 || Math.abs(A.y - b.y) > 1) q.still = Math.max(q.still, (i - t0) / 60); } }
    const slow = Q.filter(q => q.done == null || q.still > 5); check('橋の端の近くで、川べりや板の下から板の上の弾薬箱へ、板の上から川べりや板の下の弾薬箱へ: 板の端を回って、みな 40 秒までに歩いて行って補給する。途中で 5 秒より長く同じ所に止まらない', br.length === 2 && Q.length >= 24 && slow.length === 0, `${Q.length}通り・合う ${Q.length - slow.length}・着くまでの、いちばん長い時間 ${f1(Math.max(...Q.map(q => q.done ?? 99)))}秒・同じ所にいちばん長く ${f1(Math.max(...Q.map(q => q.still)))}秒${slow.length ? '・' + slow.slice(0, 6).map(q => `${q.name} ${q.s.slice(0, 2).map(f1)} → ${q.g.slice(0, 2).map(f1)}: 着いた ${f1(q.done)}秒・止まり ${f1(q.still)}秒`).join(' / ') : ''}`);
  });

  // ---- 止まっている車をよけて歩く（車は道の地図に入っていない）
  await attempt('車をよける', () => {
    const X = field('medium', 6), { G, S, w, R, m, T } = X, A = T[0]; let seed = 17; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, at = [];
    for (let n = 0; n < 60000 && at.length < 6; n++) { const x = R[0] + 40 + rnd() * (R[2] - R[0] - 80), z = R[1] + 40 + rnd() * (R[3] - R[1] - 80), y = heightAt(w, x, z); if (m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 200) || w.waterAt(x, z) != null || at.some(q => Math.hypot(q[0] - x, q[1] - z) < 60)) continue; let ok = true; for (let k = 0; k < 16 && ok; k++) for (const r of [5, 10, 15]) if (Math.abs(heightAt(w, x + Math.sin(k * 0.393) * r, z + Math.cos(k * 0.393) * r) - y) > 1.2 || w.waterAt(x + Math.sin(k * 0.393) * r, z + Math.cos(k * 0.393) * r) != null) ok = false; if (!ok) continue; pushOut(w, x, z, y, y + 4, 15, _t); if (!_t[2]) at.push([x, z]); }
    const Q = [], types = Object.keys(VEH), walk = (sx, sz, bx, bz, name) => { X.put(A, sx, sz, Math.atan2(bx - sx, bz - sz)); X.cls(A, 'assault'); A.inv.gear.length = 0; X.dry(A); X.fresh(A); const b = X.box(bx, bz); A.ai.boxGo = b.id; A.ai.boxTo = S.t + 3600; const d = Math.hypot(bx - sx, bz - sz); let done = null, still = 0, px = sx, pz = sz, t0 = 0;
      for (let i = 1; i <= 1800 && done == null; i++) { m.respawn.length = 0; step(G, {}); if (ammoCount(A.inv.w[0])[0] + ammoCount(A.inv.w[0])[1] > 0) done = i / 60; if (Math.hypot(A.x - px, A.z - pz) > 1) { [px, pz, t0] = [A.x, A.z, i]; } if (Math.hypot(A.x - bx, A.z - bz) > 2.2) still = Math.max(still, (i - t0) / 60); } Q.push({ ok: done != null && done <= d / 2 + 6 && still <= 3, done, still, why: `${name}: 着いた ${f1(done)}秒（まっすぐ ${f1(d)}m）・止まり ${f1(still)}秒` }); };
    // 車 1 台: 9 種類を、縦・斜め・横に置き、8m 手前と、車体に体を付けた所から、車の向こう 12m へ
    types.forEach((type, i) => { for (const [k, yaw] of [0, Math.PI / 4, Math.PI / 2].entries()) for (const touchIt of [false, true]) { const [x, z] = at[(i + k) % at.length], D = VEH[type]; X.clear(); const v = makeVehicle(S, type, 0, x, z, yaw, w), n = Math.abs(Math.cos(yaw)) * D.L / 2 + Math.abs(Math.sin(yaw)) * D.W / 2 + 0.3; v.noB = S.t + 1e6; let sz = z - 8; if (touchIt) { sz = z - n; for (let g = 0; g < 60; g++) { const p = toLocal(v, x, v.y, sz + 0.05, [0, 0, 0]); if (Math.abs(p[0]) < D.W / 2 + 0.32 && Math.abs(p[2]) < D.L / 2 + 0.32) break; sz += 0.05; } } walk(x, sz, x, z + 12, `${type}・${Math.round(yaw * 57.3)}°・${touchIt ? '車体に付いて' : '8m 手前'}`); } });
    // 車 2 台のくぼみ（先が細い V の字）の中から、向こうへ
    for (const [i, [a, b]] of [['m1', 'btr82'], ['t90', 'lav25'], ['humvee', 'tigr'], ['btr82', 'm1']].entries()) { const [x, z] = at[i], ta = VEH[a] ? a : types[i], tb = VEH[b] ? b : types[i + 1]; X.clear(); for (const [t, sg] of [[ta, 1], [tb, -1]]) makeVehicle(S, t, 0, x + sg * (VEH[t].W / 2 + 0.9), z, sg * 0.5, w).noB = S.t + 1e6; walk(x, z - 2.6, x, z + 12, `${ta} と ${tb} の間`); }
    // 塀や壁（長さ 6m より長い）に沿って、0.8m あけて止めた車: 車と塀の間から外へ・外から車と塀の間へ
    const wall = []; for (const b of w.boxes) { if (wall.length >= 8) break; const lx = b.x1 - b.x0, lz = b.z1 - b.z0, ax = lx > lz; if (!b.alive || Math.max(lx, lz) < 6 || Math.min(lx, lz) > 0.7) continue; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, y = heightAt(w, cx, cz); if (b.y0 > y + 0.3 || b.y1 < y + 1.4 || cx < R[0] + 40 || cx > R[2] - 40 || cz < R[1] + 40 || cz > R[3] - 40 || m.hq.some(h => Math.hypot(h[0] - cx, h[1] - cz) < 200) || wall.some(q => Math.hypot(q.cx - cx, q.cz - cz) < 30)) continue;
      for (const sg of [1, -1]) { const face = Math.min(lx, lz) / 2, at2 = (u, v) => (ax ? [cx + u, cz + sg * (face + v)] : [cx + sg * (face + v), cz + u]); let ok = true; for (let u = -6; u <= 6 && ok; u += 0.5) for (let v = 0.35; v <= 13.5 && ok; v += v < 1.2 ? 0.15 : 0.6) { if (v > 6 && Math.abs(u) > 3) continue; const p = at2(u, v), h = heightAt(w, ...p); pushOut(w, ...p, h, h + 2.5, 0.28, _t); if (_t[2] || Math.abs(h - y) > 0.6 || w.waterAt(...p) != null || w.blds.some(q => p[0] > q.rect[0] && p[0] < q.rect[2] && p[1] > q.rect[1] && p[1] < q.rect[3])) ok = false; } if (ok) { wall.push({ cx, cz, at2, ax }); break; } } }
    for (const [i, q] of wall.entries()) for (const type of ['humvee', 'btr82', 'm1'].filter(k => VEH[k])) for (const into of [false, true]) { X.clear(); const D = VEH[type], c = q.at2(0, 0.8 + D.W / 2), v = makeVehicle(S, type, 0, c[0], c[1], q.ax ? Math.PI / 2 : 0, w); v.noB = S.t + 1e6; const a = q.at2(0, 0.4), b = q.at2(0, 0.8 + D.W + 8); walk(...(into ? [...b, ...a] : [...a, ...b]), `塀${i + 1}と${type}の間${into ? 'へ' : 'から'}`); }
    const slow = Q.filter(q => !q.ok); check(`止まっている車（9 種類を、縦・斜め・横）の 8m 手前と、車体に体を付けた所、車 2 台の間のくぼみから、車の向こう 12m の弾薬箱へ・塀から 0.8m あけて止めた車と塀の間から外へ、外から間へ: 車をよけて歩き、まっすぐの長さの 0.5 秒/m に 6 秒を足した時間までに補給する。途中で 3 秒より長く同じ所に止まらない`, at.length === 6 && wall.length >= 4 && Q.length === types.length * 6 + 4 + wall.length * 6 && slow.length === 0, `${Q.length}通り・合う ${Q.length - slow.length}・着くまでの、いちばん長い時間 ${f1(Math.max(...Q.map(q => q.done ?? 99)))}秒・同じ所にいちばん長く ${f1(Math.max(...Q.map(q => q.still)))}秒${slow.length ? '・' + slow.slice(0, 6).map(q => q.why).join(' / ') : ''}`);
  });

  // ---- 階段: 外の、弾が空のボットが、家の 2 階に置いた弾薬箱を取りに行く
  await attempt('階段', () => {
    const X = field('medium'), { G, S, w, R, m, T } = X, P = pieces(w, R), L = [], no = [];
    for (const bd of w.blds) {
      const r = bd.rect, F = Math.min(...w.boxes.filter(b => b.bld === bd.id && b.kind === 'floor' && b.alive && b.y1 - bd.y > 2 && b.y1 - bd.y < 4 && (b.x1 - b.x0) * (b.z1 - b.z0) > 12).map(b => b.y1)); // 広さ 12m² より大きい床（塔の踊り場は除く）
  if (!(F < 1e8) || !w.ramps.some(q => q.bld === bd.id && q.kind === 'stair') || r[0] < R[0] + 10 || r[2] > R[2] - 10 || r[1] < R[1] + 10 || r[3] > R[3] - 10 || m.hq.some(h => Math.hypot(h[0] - r[0], h[1] - r[1]) < 190)) continue;
      let b = null, s = null; for (let n = 0; n < 400 && !b; n++) { const x = r[0] + 0.7 + ((n * 7919) % 100) / 100 * (r[2] - r[0] - 1.4), z = r[1] + 0.7 + ((n * 104729) % 97) / 97 * (r[3] - r[1] - 1.4); if (Math.abs(groundAt(w, x, z, F + 0.1) - F) < 0.05 && stands(w, x, z, F, 0.5)) b = [x, z, F]; }
      for (let d = 6; d < 40 && !s; d += 2) for (let k = 0; k < 12 && !s; k++) { const x = (r[0] + r[2]) / 2 + Math.sin(k * 0.52) * (d + (r[2] - r[0]) / 2), z = (r[1] + r[3]) / 2 + Math.cos(k * 0.52) * (d + (r[3] - r[1]) / 2); if (P.of(x, z) === P.main && w.waterAt(x, z) == null) s = [x, z]; }
      if (b && s) (onFoot(w, [...s, heightAt(w, ...s)], b) ? L : no).push({ b, s, y: bd.y, F, at: null, still: 0 });
    }
    for (let r = 0; r < L.length; r += T.length) { const Q = L.slice(r, r + T.length); X.clear(); Q.forEach((p, i) => { const a = p.a = T[i]; X.put(a, ...p.s); X.cls(a, 'assault'); a.inv.gear.length = 0; X.dry(a); X.fresh(a); a.ai.boxGo = X.box(...p.b).id; a.ai.boxTo = S.t + 7200; [p.x, p.z, p.h, p.t] = [a.x, a.z, a.y, 0]; });
      for (let i = 1; i <= 3600 && Q.some(p => p.at == null); i++) { m.respawn.length = 0; step(G, {}); for (const p of Q) { if (p.at != null) continue; const a = p.a; if (ammoCount(a.inv.w[0])[0] + ammoCount(a.inv.w[0])[1] > 0) p.at = i / 60; if (Math.hypot(a.x - p.x, a.z - p.z) > 1.2 || Math.abs(a.y - p.h) > 0.6) [p.x, p.z, p.h, p.t] = [a.x, a.z, a.y, i]; if (a.y > p.y + 0.4 && a.y < p.F - 0.4) p.still = Math.max(p.still, (i - p.t) / 60); } } }
    const ok = L.filter(p => p.at != null), bad = L.filter(p => p.at == null || p.still > 5);
    check('階段のある建物の 2 階（人が歩いて行ける全部）に弾薬箱を置き、弾が空のボットを外に立たせる: みな 60 秒までに、階段を上って補給する。階段の途中（踊り場も）で 5 秒より長く止まらない', L.length >= 70 && bad.length === 0, `${L.length} 軒${no.length ? `（ほかに、人も歩いては行けない ${no.length} 軒 ${no.map(p => p.b.slice(0, 2).map(f1)).join(' / ')}）` : ''}・補給した ${ok.length}（まん中 ${f1(med(ok.map(p => p.at)))}秒・いちばん遅い ${f1(Math.max(...ok.map(p => p.at)))}秒）・階段の途中でいちばん長く ${f1(Math.max(...L.map(p => p.still)))}秒${bad.length ? '・' + bad.slice(0, 6).map(p => `${p.b.map(f1)}: 着いた ${f1(p.at)}秒・階段で ${f1(p.still)}秒・終わり ${f1(p.a.x)},${f1(p.a.y)},${f1(p.a.z)}`).join(' / ') : ''}`);
  });

  // ---- 4. 地雷を手にした時に敵が見えたら、銃へ戻して撃つ
  await attempt('地雷', () => {
    const X = field('medium', 6), { S, w, R, T } = X, A = T[0], B = S.actors.find(a => a.team === 1), out = []; let seed = 31; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let n = 0; n < 20000 && out.length < 6; n++) { const x = R[0] + 40 + rnd() * (R[2] - R[0] - 80), z = R[1] + 40 + rnd() * (R[3] - R[1] - 80), k = rnd() * 6.283, bx = x + Math.sin(k) * 35, bz = z + Math.cos(k) * 35, y = heightAt(w, x, z), by = heightAt(w, bx, bz); if (X.m.hq.some(h => Math.hypot(h[0] - x, h[1] - z) < 200) || w.waterAt(x, z) != null || w.waterAt(bx, bz) != null || Math.abs(y - by) > 1 || !stands(w, x, z, y, 0.6) || !stands(w, bx, bz, by, 0.6) || ![0.5, 1, 1.6].every(h => los(w, x, y + h, z, bx, by + h, bz))) continue;
      const id = out.length % 2 ? 'clay' : 'apmine', pid = B.pid, ai = B.ai; X.clear(); X.put(A, x, z, k, y); X.cls(A, 'assault'); X.fresh(A); A.inv.gear.length = 0; A.inv.gear.push({ id, n: 1, n0: 1 }); Object.assign(A.ws, { slot: 2, gear: id, st: 'gear', prev: 0 }); X.put(B, bx, bz, k + Math.PI, by); X.cls(B, 'assault'); B.ai = null; B.pid = 200; Object.assign(A.ai, { tgt: B.id, tgtPos: [bx, by, bz], tgtId: B.id, seenT: S.t, reactAt: S.t }); let main = null, shot = null;
      for (let i = 1; i <= 360 && shot == null; i++) { X.m.respawn.length = 0; B.hp = 100; Object.assign(B, { x: bx, z: bz }); for (const e of step(X.G, { [B.id]: idle(B) })) if (e.e === 'shot' && e.id === A.id) shot = i / 60; if (main == null && A.ws.slot === 0) main = i / 60; } B.ai = ai; B.pid = pid; out.push({ id, main, shot }); }
    check('対人地雷・クレイモアを手にしている時に、35m 先に敵が見えたら、3 秒までに主の銃へ持ち替え、5 秒までに撃つ', out.length === 6 && out.every(q => q.main != null && q.main <= 3 && q.shot != null && q.shot <= 5), out.map(q => `${q.id}: 替えた ${f1(q.main)}秒・撃った ${f1(q.shot)}秒`).join('、'));
  });

  // ---- 5. 箱（弾薬箱・医療キット）: 人の操作（道具のボタンで手に持ち、引き金）で置く
  const X = field('medium', 6), { S, w, R, T } = X, [A, B] = T, AI = new Map(T.map(a => [a, [a.ai, a.pid]])), flat = (x, z, r, tol) => { const y = heightAt(w, x, z); for (let k = 0; k < 8; k++) if (Math.abs(heightAt(w, x + Math.sin(k * 0.785) * r, z + Math.cos(k * 0.785) * r) - y) > tol) return false; return true; };
  const ok0 = (x, z) => x > R[0] + 25 && x < R[2] - 25 && z > R[1] + 25 && z < R[3] - 25 && X.m.hq.every(h => Math.hypot(h[0] - x, h[1] - z) >= 190) && w.waterAt(x, z) == null;
  const need = (a) => { a.inv.w[0].mags = [1]; a.hp = 60; }; // 弾も体力も足りない（使えるかを見るため）
  // (x, z) に足の高さ y で立ち、yaw を向いて置く。air: 跳んでいる間に置く。戻り値: 置いた箱と、置いた本人が使えるか
  const lay = (x, z, yaw, y, id = 'ammosmall', o = {}) => {
    X.clear(); if (o.car) S.veh.push(o.car); X.put(A, x, z, yaw, y); X.cls(A, id === 'aidkit' ? 'medic' : id === 'ammobig' ? 'support' : 'assault'); if (!A.inv.gear.some(g => g.id === id)) A.inv.gear.push({ id, n: 1, n0: 1 }); A.ai = null; A.pid = 1; const n0 = (S.ammo || []).length; let jump = null;
    for (let i = 0; i < 150 && (S.ammo || []).length === n0; i++) { const held = A.ws.slot === 2 && A.ws.st === 'gear', act = i === 1 ? [{ a: 'gear', id }] : o.air && held && jump == null ? (jump = i, [{ a: 'jump' }]) : null; step(X.G, { [A.id]: idle(A, { yaw, pitch: -0.4, act, fire: held && i % 6 < 3 && (!o.air || (jump != null && i >= jump + 12)) }) }); if (!o.air) { A.x = x; A.z = z; } }
    const b = (S.ammo || [])[n0]; if (!b) return null; const up = A.y - y; need(A); A._capT = -1; return { b, up, use: canUse(w, A, b), gap: b.y - groundAt(w, b.x, b.z, b.y + 0.1), d: Math.hypot(b.x - x, b.z - z) }; };
  const show = (Q) => Q.filter(q => !q.ok).slice(0, 4).map(q => q.why).join(' / ');
  let seed = 5; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const slopes = []; { const N = {}; for (let n = 0; n < 90000 && slopes.length < 64; n++) { const x = R[0] + 30 + rnd() * (R[2] - R[0] - 60), z = R[1] + 30 + rnd() * (R[3] - R[1] - 60), k = rnd() * 6.283; if (!ok0(x, z)) continue; const y = heightAt(w, x, z), h = (d) => heightAt(w, x + Math.sin(k) * d, z + Math.cos(k) * d) - y, deg = Math.round(Math.atan2(h(0.75), 0.75) * 57.3 / 5) * 5; if (deg < 10 || deg > 45 || (N[deg] || 0) >= 8 || Math.abs(h(-0.75) + h(0.75)) > 0.25 || ![-1.5, -0.75, 0, 0.75, 1.5].every(d => stands(w, x + Math.sin(k) * d, z + Math.cos(k) * d, y + h(d), 0.45))) continue; N[deg] = (N[deg] || 0) + 1; slopes.push({ x, z, y, k, deg }); } }
  for (const [ids, name] of [[['ammosmall', 'ammobig'], '弾薬箱'], [['aidkit'], '医療キット']]) await attempt('坂 ' + name, () => {
    const Q = []; for (const [n, s] of slopes.entries()) for (const [dir, dn] of [[0, '上へ'], [Math.PI, '下へ'], [Math.PI / 2, '横へ']]) { const r = lay(s.x, s.z, s.k + dir, s.y, ids[n % ids.length]); if (!r) { Q.push({ ok: false, deg: s.deg, why: `${s.deg}° ${dn} 置けない` }); continue; }
      // まわり 1.2m の 8 方向のうち、人が立てて（高さの差 1.2m まで）、間に塀などがない所の全部から使える
      let all = 0, can = 0; for (let i = 0; i < 8; i++) { const px = r.b.x + Math.sin(i * 0.785) * 1.2, pz = r.b.z + Math.cos(i * 0.785) * 1.2, py = heightAt(w, px, pz); if (!stands(w, px, pz, py, 0.35) || Math.abs(py - r.b.y) > 1.2 || !los(w, px, py + 0.9, pz, r.b.x, r.b.y + 0.6, r.b.z)) continue; X.put(A, px, pz, 0, py); need(A); all++; if (canUse(w, A, r.b)) can++; }
      Q.push({ deg: s.deg, gap: Math.abs(r.gap), ok: Math.abs(r.gap) <= 0.03 && r.use && can === all && r.d >= 0.5, why: `${s.deg}° ${dn} 地面との差 ${f2(r.gap)}m・本人 ${r.use}・まわり ${can}/${all}・足もとから ${f2(r.d)}m` }); }
    check(`${name}を、10〜45° の坂（${slopes.length} か所）で、上・下・横を向いて置く: 箱は、置いた所の地面の高さにある（差 3cm まで）。置いた本人も、まわり 1.2m に立つ人（高さの差 1.2m まで・間に塀がない）も使える`, slopes.length >= 48 && Q.every(q => q.ok), `${Q.length}回・合う ${Q.filter(q => q.ok).length}・地面との差の最大 ${f2(Math.max(...Q.map(q => q.gap ?? 9)))}m${Q.every(q => q.ok) ? '' : '・' + show(Q)}`);
  });

  // 前に物がある・段の上: w.boxes から、面の向きと高さで選ぶ
  const inside = (b, x, z, m = 0) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m;
  // 物の面の前（面から g m）に立つ所を集める。lo〜hi: 足もとからの物の高さ、len: 面の長さ
  const facing = (lo, hi, len, n, gaps, extra = () => true) => { const L = []; for (const b of w.boxes) { if (L.length >= n) break; if (!b.alive || b.hide || !extra(b)) continue; const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; if (!ok0(cx, cz) || L.some(q => Math.hypot(q.x - cx, q.z - cz) < 15)) continue;
    for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const half = ux ? (b.x1 - b.x0) / 2 : (b.z1 - b.z0) / 2, wide = ux ? b.z1 - b.z0 : b.x1 - b.x0, g = gaps[L.length % gaps.length], x = cx + ux * (half + g), z = cz + uz * (half + g), y = heightAt(w, x, z); if (wide < len || b.y1 - y < lo || b.y1 - y > hi || b.y0 > y + 0.1 || !flat(x, z, 0.8, 0.12) || groundAt(w, x, z, y + 0.3) > y + 0.02 || !stands(w, x, z, y)) continue; L.push({ b, x, z, y, yaw: Math.atan2(-ux, -uz), g, top: b.y1 }); break; } } return L; };
  await attempt('壁と段', () => {
    const wall = facing(1.3, 9, 1.6, 24, [0.3, 0.45, 0.6]), Q = wall.map((s, i) => { const r = lay(s.x, s.z, s.yaw, s.y, ['ammosmall', 'ammobig', 'aidkit'][i % 3]); return r ? { ok: !w.boxes.some(b => b.alive && inside(b, r.b.x, r.b.z) && b.y1 > r.b.y + 0.05 && b.y0 < r.b.y + 0.2) && Math.abs(r.gap) <= 0.03 && r.use, why: `壁から ${s.g}m: 箱は足もとから ${f2(r.d)}m・使える ${r.use}・地面との差 ${f2(r.gap)}` } : { ok: false, why: '置けない' }; });
    check('壁や塀（高さ 1.3m より高い）を向いて、0.3〜0.6m 手前に立って置く: 箱は壁の中や向こうへ行かず、手前の地面にあり、置いた本人が使える', wall.length >= 20 && Q.every(q => q.ok), `${Q.length} か所・合う ${Q.filter(q => q.ok).length}${Q.every(q => q.ok) ? '' : '・' + show(Q)}`);
    const mid = facing(0.5, 1.2, 1, 24, [0.35, 0.5, 0.65]), M = mid.map((s, i) => { const r = lay(s.x, s.z, s.yaw, s.y, ['ammosmall', 'ammobig', 'aidkit'][i % 3]); return r ? { ok: !inside(s.b, r.b.x, r.b.z) && Math.abs(r.b.y - s.y) <= 0.15 && Math.abs(r.gap) <= 0.03 && r.use, why: `高さ ${f2(s.top - s.y)}m・${s.g}m 手前: 箱は足もとから ${f2(r.d)}m・高さ ${f2(r.b.y - s.y)}・使える ${r.use}` } : { ok: false, why: '置けない' }; });
    check('歩いて上がれない高さの物（土のう・低い塀・木箱。0.5〜1.2m）の前: 物の手前の地面に置く', mid.length >= 12 && M.every(q => q.ok), `${M.length} か所・合う ${M.filter(q => q.ok).length}${M.every(q => q.ok) ? '' : '・' + show(M)}`);
    const low = facing(0.12, 0.34, 1, 12, [0.35], (b) => b.walk && Math.min(b.x1 - b.x0, b.z1 - b.z0) >= 0.8 && groundAt(w, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.y1) < b.y1 + 0.02), K = low.map((s, i) => { const r = lay(s.x, s.z, s.yaw, s.y, ['ammosmall', 'ammobig', 'aidkit'][i % 3]); return r ? { ok: inside(s.b, r.b.x, r.b.z) && Math.abs(r.b.y - s.top) <= 0.03 && r.use, why: `段 ${f2(s.top - s.y)}m: 箱の高さ ${f2(r.b.y - s.y)}・使える ${r.use}` } : { ok: false, why: '置けない' }; });
    check('歩いて上がれる低い段（0.12〜0.34m）の前: 段の上に置く', low.length >= 4 && K.every(q => q.ok), `${K.length} か所・合う ${K.filter(q => q.ok).length}${K.every(q => q.ok) ? '' : '・' + show(K)}`);
  });
  await attempt('高い所の端', () => {
    // 物の上に立ち、端を向く（端まで 0.1〜0.6m）。塀の上（厚さ 0.5m まで）と、広い物の上（コンテナ・木箱・屋根）
    const top = (n, thin) => { const L = []; for (const b of w.boxes) { if (L.length >= n) break; const tx = b.x1 - b.x0, tz = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2; if (!b.alive || !b.walk || (thin ? Math.min(tx, tz) > 0.5 || Math.min(tx, tz) < 0.15 || Math.max(tx, tz) < 2 : Math.min(tx, tz) < 1.2) || !ok0(cx, cz) || L.some(q => Math.hypot(q.x - cx, q.z - cz) < 12)) continue; const [ux, uz] = tx < tz ? [1, 0] : [0, 1], half = Math.min(tx, tz) / 2, e = thin ? half : 0.2 + (L.length % 3) * 0.2, x = cx + ux * (half - e), z = cz + uz * (half - e), ox = cx + ux * (half + 0.5), oz = cz + uz * (half + 0.5), y = b.y1; if (y - heightAt(w, x, z) < 1 || Math.abs(groundAt(w, x, z, y) - y) > 0.01 || y - groundAt(w, ox, oz, y) < 0.6 || !stands(w, x, z, y) || !stands(w, ox, oz, y, 0.4)) continue; L.push({ b, x, z, y, yaw: Math.atan2(ux, uz), e }); } return L; };
    for (const [thin, name, n] of [[true, '塀の上（厚さ 0.15〜0.5m）', 8], [false, 'コンテナ・木箱・屋根などの上', 12]]) { const L = top(n, thin), Q = L.map((s, i) => { const r = lay(s.x, s.z, s.yaw, s.y, ['ammosmall', 'ammobig', 'aidkit'][i % 3]); return r ? { ok: inside(s.b, r.b.x, r.b.z, 0.001) && Math.abs(r.b.y - s.y) <= 0.03 && r.use, why: `端まで ${f2(s.e)}m: 箱は足もとから ${f2(r.d)}m・高さの差 ${f2(r.b.y - s.y)}・使える ${r.use}` } : { ok: false, why: '置けない' }; });
      check(`${name}で、端を向いて置く（下までは 0.6m より高い）: 箱は宙に浮かず、下へも落ちず、足もとの面の上に残る`, L.length >= (thin ? 4 : 8) && Q.every(q => q.ok), `${Q.length} か所・合う ${Q.filter(q => q.ok).length}${Q.every(q => q.ok) ? '' : '・' + show(Q)}`); }
  });
  // 平らで開けた所（半径 6m に何もない）
  const open = []; for (let n = 0; n < 40000 && open.length < 14; n++) { const x = R[0] + 30 + rnd() * (R[2] - R[0] - 60), z = R[1] + 30 + rnd() * (R[3] - R[1] - 60); if (!ok0(x, z) || !flat(x, z, 3, 0.15) || !flat(x, z, 6, 0.4) || open.some(q => Math.hypot(q.x - x, q.z - z) < 30)) continue; const y = heightAt(w, x, z); pushOut(w, x, z, y, y + 4, 6, _t); if (!_t[2]) open.push({ x, z, y }); }
  await attempt('跳びながら・車のそば', () => {
    const J = open.slice(0, 6).map((s, i) => { const r = lay(s.x, s.z, i, s.y, ['ammosmall', 'ammobig', 'aidkit'][i % 3], { air: true }); return r ? { ok: r.up > 0.15 && Math.abs(r.gap) <= 0.03 && Math.abs(r.b.y - heightAt(w, r.b.x, r.b.z)) <= 0.03, why: `置いた時の足の高さ ${f2(r.up)}m・箱と地面の差 ${f2(r.gap)}` } : { ok: false, why: '置けない' }; });
    check('跳んでいる間（足が 0.15m より高い）に置いても、箱は下の地面にある', J.length === 6 && J.every(q => q.ok), `${J.length}回・合う ${J.filter(q => q.ok).length}${J.every(q => q.ok) ? '' : '・' + show(J)}`);
    // 車の横（車体から 0.45m）で、車を向いて: 車体の中へ入らない（低い車体の上に載るのはよい。車といっしょに動く）
    const Q = []; for (const [i, type] of Object.keys(VEH).entries()) { const s = open[i % open.length], D = VEH[type]; if (!vehFits(S, w, type, s.x, s.z, 0)) { Q.push({ ok: false, why: type + ' を置けない' }); continue; } X.clear(); const v = makeVehicle(S, type, 0, s.x, s.z, 0, w), wide = Math.max(...D.hull.map(h => h[3])), x = s.x + wide + 0.45, y = heightAt(w, x, s.z), r = lay(x, s.z, -Math.PI / 2, y, ['ammosmall', 'ammobig', 'aidkit'][i % 3], { car: v });
      if (!r) { Q.push({ ok: false, why: type + ' 置けない' }); continue; } const p = toLocal(v, r.b.x, r.b.y + 0.15, r.b.z, [0, 0, 0]), within = D.hull.some(h => p[0] > h[0] && p[0] < h[3] && p[1] > h[1] && p[1] < h[4] && p[2] > h[2] && p[2] < h[5]); Q.push({ type, on: r.b.onVeh === v.id, ok: !within && r.use && (r.b.onVeh === v.id || Math.abs(r.gap) <= 0.03), why: `${type}: 車体の中 ${within}・上 ${r.b.onVeh === v.id}・使える ${r.use}` }); }
    check('どの種類の車の横（0.45m）で車を向いて置いても、箱は車体の中に隠れず（手前の地面か、低い車体の上）、置いた本人が使える', Q.length >= 6 && Q.every(q => q.ok), `${Q.length} 種・合う ${Q.filter(q => q.ok).length}・車体の上 ${Q.filter(q => q.on).map(q => q.type).join('・') || 'なし'}${Q.every(q => q.ok) ? '' : '・' + show(Q)}`);
  });
  await attempt('ボットどうし', () => {
    const L = slopes.filter(s => s.deg >= 25).slice(0, 16), Q = L.map(s => { X.clear(); for (const a of [A, B]) { [a.ai, a.pid] = AI.get(a); X.fresh(a); } X.put(A, s.x, s.z, s.k, s.y); X.cls(A, 'assault'); X.put(B, s.x - Math.sin(s.k), s.z - Math.cos(s.k), s.k); X.cls(B, 'engineer'); B.inv.gear.length = 0; const g = B.inv.w[0], all = ammoCount(g)[0] + ammoCount(g)[1]; g.mags = [2]; let put = null, full = null;
      for (let i = 1; i <= 60 * 25 && full == null; i++) { X.m.respawn.length = 0; step(X.G, {}); if (put == null && S.ammo.length) put = { t: i / 60, gap: S.ammo[0].y - groundAt(w, S.ammo[0].x, S.ammo[0].z, S.ammo[0].y + 0.1) }; const [p, q] = ammoCount(g); if (p + q > all * 0.6) full = i / 60; } return { ok: put && Math.abs(put.gap) <= 0.03 && full != null, full, why: `${s.deg}°: 置いた ${put ? f1(put.t) + '秒・差 ' + f2(put.gap) : 'なし'}・満ちた ${f1(full)}秒` }; }); A.ai = null; A.pid = 1;
    check('25° より急な坂（16 か所）で、弾の少ない味方のそばにいるボットが箱を置き、その味方が 25 秒までに補給する', Q.length === 16 && Q.every(q => q.ok), `${Q.length} か所・補給した ${Q.filter(q => q.ok).length}（まん中 ${f1(med(Q.filter(q => q.full != null).map(q => q.full)))}秒）${Q.every(q => q.ok) ? '' : '・' + show(Q)}`);
  });

  // ---- 6. 試合の中（64 人・東西の組を入れ替えた 2 試合）
  await attempt('試合の中', () => {
    const per = [], laid = [], go = []; let worst = null, idleW = null, inIsl = 0, carW = 0; const bad = [];
    for (const [seed, swap, mins] of [[13, false, 8], [21, true, 6]]) {
      const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed, roster: [] }); if (swap) mk().w.areas.medium.hq.reverse(); const G = mk(), { S, w } = G; step(G, {}); const P = pieces(w, S.m.rect), K = new Map(), seen = new Set(), H = new Map();
      for (let i = 0; i < 3600 * mins && !S.m.over; i++) { step(G, {});
        for (const b of S.ammo || []) if (!seen.has(b.id)) { seen.add(b.id); if (!b.drop && b.onVeh == null && !b.fall) laid.push(Math.abs(b.y - groundAt(w, b.x, b.z, b.y + 0.1))); }
        // 4 秒より長く立ち止まった（入力なし）後の歩き出し: 道の次の点（4m より先）へ、1 秒後に近づいているか
        for (const a of S.actors) { if (!a.ai) continue; let h = H.get(a.id); if (!h) H.set(a.id, h = { n: 0, from: null }); const q = a._inp, mv = q ? Math.hypot(q.mx || 0, q.mz || 0) : 0; if (!a.alive || a.down || a.veh || a.swim || a.act || a.drag != null) { h.n = 0; h.from = null; continue; }
          if (h.from) { if (i - h.from.i === 60) { const d = Math.hypot(a.x - h.from.p[0], a.z - h.from.p[1]); go.push(d - h.from.d); h.from = null; } } else if (mv < 0.1) h.n++; else { const p = a.ai.path && a.ai.path[Math.min(a.ai.pi || 0, a.ai.path.length - 1)], d = p ? Math.hypot(p[0] - a.x, p[1] - a.z) : 0; if (h.n > 240 && d > 4) h.from = { i, p, d }; h.n = 0; } }
        for (const a of S.actors) { if (!a.ai) continue; const on = a.alive && !a.down && !a.veh && !a.swim && !a.vault && a.drag == null; let k = K.get(a.id); if (!on || !k || Math.hypot(a.x - k.x, a.z - k.z) > 1.5) { K.set(a.id, { x: a.x, z: a.z, want: 0, wait: 0 }); continue; }
          // 撃ち合いでもないのに（3 秒より長く敵が見えず、撃たれてもいない）、歩こうとして（入力がある）、1.5m より動けていない時間
          const q = a._inp, calm = S.t - (a.ai.seenT ?? -1e9) > 180 && !(a.supp > 0.05) && !a.act; if (calm && q && Math.hypot(q.mx || 0, q.mz || 0) > 0.3) { k.want++; if ((S.veh || []).some(v => Math.hypot(v.x - a.x, v.z - a.z) < 6)) carW = Math.max(carW, k.want); }
          // 敵も見えず、何もしていないのに、囲まれた所に立っている時間
          const n = P.of(a.x, a.z); if (n && n !== P.main) inIsl++; if (n && n !== P.main && !a.act && S.t - (a.ai.seenT ?? -1e9) > 300 && !(a.ai.hold && Math.hypot(a.ai.hold.x - a.x, a.ai.hold.z - a.z) < 1.2)) k.wait++;
          if (!worst || k.want > worst.n) worst = { n: k.want, at: [a.x, a.z], seed, t: i }; if (k.want === 1200) bad.push(`種${seed} (${a.x.toFixed(0)},${a.z.toFixed(0)}) ${(i / 60).toFixed(0)}秒`); if (!idleW || k.wait > idleW.n) idleW = { n: k.wait, at: [a.x, a.z], seed, t: i }; } }
      if (swap) mk().w.areas.medium.hq.reverse(); per.push(`種${seed}${swap ? '・入れ替え' : ''}の${mins}分`); }
    check('64 人の試合 2 つ: 敵が見えていないのに、歩こうとしたまま 20 秒より長く同じ所（1.5m の中）から出られない人はいない。囲まれた所に、敵も見えないまま 20 秒より長く立っている人もいない', worst.n < 1200 && idleW.n < 1200, `${per.join('・')}: 歩こうとして動けない、いちばん長い時間 ${f1(worst.n / 60)}秒（種${worst.seed} (${worst.at.map(v => v.toFixed(0))}) ${(worst.t / 60).toFixed(0)}秒の所）・囲まれた所に立っている、いちばん長い時間 ${f1(idleW.n / 60)}秒・囲まれた所にいた時間の合計 ${(inIsl / 60).toFixed(0)}秒・車のそば（6m）では、いちばん長くて ${f1(carW / 60)}秒${bad.length ? '・' + bad.slice(0, 6).join(' / ') : ''}`);
    const away = go.filter(v => v > 0.3).length; check('同じ試合: 4 秒より長く立ち止まっていたボットは、歩き出す時、道の次の点の方へ歩く（1 秒後に、その点から遠くなっている人は 1 割まで）', go.length >= 60 && away <= go.length * 0.1, `歩き出し ${go.length}回・1 秒後に遠くなっていた ${away}回（${(100 * away / go.length).toFixed(0)}%）・近づいた長さのまん中 ${f1(-med(go))}m`);
    check('同じ試合: 人とボットが置いた箱（車の上と、投下された物資を除く）は、みな置いた所の地面の高さにある（差 3cm まで）', laid.length >= 10 && laid.every(v => v <= 0.03), `${laid.length} 個・差の最大 ${f2(Math.max(...laid))}m`);
  });
  return done();
}
