// 作業8: 人が撃つ形をまねて、頭の弾が決め手になる（ダウンせずに死ぬ）割合を測る。合格条件はない。
//   node tests/stage4/human-head.mjs [1 組の回数]         環境変数 SD（ずれ。度）・RC（反動を戻す割合）で、まね方を変えて幅を見る
// 人のまね: 決めた高さ（胴・首の下・頭）を狙い、ゆっくり揺れるずれ（標準 0.35 度・0.25 秒で変わる）と、動く相手への遅れ（0.12 秒）を足す。
//  反動は 0.1 秒遅れて 75% を戻す。近くは押しっぱなし、50m からは 4 発ずつ。値はどれも推測で、本人の実機の操作ではない。
// ボット戦の割合（20% ほど）と比べる時は、同じ所で「ボットのまね」（胴を狙う・ずれ大きめ）も並べて見る
import fs from 'node:fs';
import path from 'node:path';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory } from '../../src/engine/actor.js';
import { raycast } from '../../src/engine/world.js';
import { heightAt } from '../../src/war/world.js';
import { WEAPONS } from '../../src/engine/data/weapons.js';
import { classLoadout } from '../../src/war/classes.js';

const N = +(process.argv[2] || 40), SD = +(process.env.SD || 0.35), RC = +(process.env.RC || 0.75), DEG = Math.PI / 180, DT = 1 / 60;
const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 7, roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }] }), S = G.S, w = G.w; step(G, {});
const p = S.actors.find(a => a.pid === 0), v = S.actors.find(a => a.team === 1);
for (const a of S.actors) { a.ai = null; if (a !== p && a !== v) { a.alive = false; a.dead = true; } } S.m.respawn.length = 0; v.pid = 99;
let seed = 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, gauss = () => { const u = Math.sqrt(-2 * Math.log(rnd() + 1e-12)); return u * Math.cos(2 * Math.PI * rnd()); };
// 100m の、物も水もない平らな通り道を探す
let lane = null; const clear = (x, z, ux, uz) => { const y0 = heightAt(w, x, z), y1 = heightAt(w, x + ux * 104, z + uz * 104); for (let k = 0; k <= 104; k += 4) for (const s of [-5, -2.5, 0, 2.5, 5]) { const px = x + ux * k - uz * s, pz = z + uz * k + ux * s; if (w.waterAt(px, pz) != null) return false; const h = heightAt(w, px, pz); if (Math.abs(h - (y0 + (y1 - y0) * k / 104)) > 1) return false; } for (const s of [-5, -2.5, 0, 2.5, 5]) for (const h of [0.9, 1.5]) { const ox = x - uz * s, oz = z + ux * s, L = Math.hypot(104, y1 - y0), H = raycast(w, ox, y0 + h, oz, ux * 104 / L, (y1 - y0) / L, uz * 104 / L, L, S.doors, {}); if (H && H.length) return false; } return true; };
for (let z = 120; z < 1300 && !lane; z += 10) for (let x = 120; x < 1300 && !lane; x += 10) for (const [ux, uz] of [[1, 0], [0, 1], [0.7071, 0.7071], [-0.7071, 0.7071]]) if (clear(x, z, ux, uz)) { lane = { x, z, ux, uz }; break; }
if (!lane) throw Error('平らな通り道がない');
const AIM = { '胴（ボットと同じ高さ）': 1.25, '首の下': 1.42, '頭': 1.62 }, GUNS = { m4a1: 'assault', akm: 'assault', mp7: 'engineer', m249: 'support', hk417: 'recon' };
function duel(gun, dist, hgt, move, sd) {
  Object.assign(v, { alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, hp: v.maxHp = 100, bleed: 0, act: null, dmgBy: {}, lastHit: null, spawnProt: 0, stateT: 0, inj: { arm: 0, leg: 0, head: 0 }, revT: null, stance: 0, st: 0 }); Object.assign(p, { alive: true, dead: false, down: false, hp: 100, act: null, spawnProt: 0, stance: 0, st: 0, supp: 0 });
  const { x, z, ux, uz } = lane; p.x = x; p.z = z; p.y = heightAt(w, x, z); let s = (rnd() - 0.5) * 4, dir = rnd() < 0.5 ? -1 : 1, turn = 0; const put = (a, k, q) => { a.x = x + ux * k - uz * q; a.z = z + uz * k + ux * q; a.y = heightAt(w, a.x, a.z); }; put(v, dist, s); p.vx = p.vz = v.vx = v.vz = 0;
  const lo = classLoadout(GUNS[gun]); lo.primary = { ...(lo.primary || {}), id: gun }; p.warCls = GUNS[gun]; p.inv = makeInventory(lo); if (p.inv.w[0].id !== gun) throw Error('銃がない ' + gun); Object.assign(p.ws, { slot: 0, st: 'ready', t: 0, rp: 0, ry: 0, shots: 0, bloom: 0, cd: 0 }); p.ads = 0;
  // 相手の右左の動き: 3.5m/秒、0.7〜1.2 秒ごとに向きを変える
  let ex = gauss() * sd * 2.5, ey = gauss() * sd * 1.5, hits = 0, first = null, burst = 0, wait = 0; const lag = [], rc = [], tau = Math.exp(-DT / 0.25), k = Math.sqrt(1 - tau * tau), auto = (WEAPONS[gun].modes || []).includes('auto');
  for (let i = 0; i < 60 * 6; i++) {
    if (move) { if (i >= turn) { dir = Math.abs(s) > 4 ? -Math.sign(s) : -dir; turn = i + 42 + Math.floor(rnd() * 30); } s += dir * 3.5 * DT; const ox = v.x, oz = v.z; put(v, dist, s); v.vx = (v.x - ox) / DT; v.vz = (v.z - oz) / DT; }
    lag.push([v.x + v.vx * 0.05, v.y, v.z + v.vz * 0.05]); const T = lag[Math.max(0, lag.length - 8)], W = WEAPONS[gun], tof = dist / (W.vel || 800);
    ex = ex * tau + gauss() * sd * k; ey = ey * tau + gauss() * sd * 0.8 * k; rc.push([p.ws.rp, p.ws.ry]); const R = rc[Math.max(0, rc.length - 7)];
    const e = [p.x, p.y + 1.62, p.z], tx = T[0] + v.vx * (tof + 0.07), tz = T[2] + v.vz * (tof + 0.07), h = Math.hypot(tx - e[0], tz - e[2]);
    const yaw = Math.atan2(tx - e[0], tz - e[2]) + (ex - R[1] * RC) * DEG, pitch = Math.atan2(T[1] + hgt - e[1] + 0.5 * 9.8 * tof * tof, h) + (ey - R[0] * RC) * DEG;
    let fire = false; if (i > 15) { if (auto && dist < 50) fire = true; else if (auto) { if (wait > 0) wait--; else { fire = true; if (++burst >= 4 * 5) { burst = 0; wait = 16; } } } else fire = i % 14 === 0; }
    for (const q of step(G, { [p.id]: { mx: 0, mz: 0, yaw, pitch, stance: 0, lean: 0, sprint: false, fire, ads: true, act: null }, [v.id]: { mx: 0, mz: 0, yaw: 0, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null } })) {
      if (q.e === 'hit' && q.id === v.id) { hits++; if (first == null) first = i; } else if ((q.e === 'kill' || q.e === 'down') && q.id === v.id) return { end: q.e === 'kill' && q.kind === 'head' ? 'head' : q.e, hits, t: (i - first) / 60 };
    }
  }
  return { end: null, hits };
}
const rows = [], t0 = performance.now();
for (const sd of [SD]) for (const move of [false, true]) for (const [name, hgt] of Object.entries(AIM)) for (const gun of Object.keys(GUNS)) for (const dist of [10, 25, 50, 100]) { const r = { sd, move, aim: name, gun, dist, n: 0, head: 0, hits: 0, t: 0, miss: 0 }; for (let k = 0; k < N; k++) { const d = duel(gun, dist, hgt, move, sd); if (!d.end) { r.miss++; continue; } r.n++; if (d.end === 'head') r.head++; r.hits += d.hits; r.t += d.t; } rows.push(r); }
const out = path.resolve(import.meta.dirname, '../../test-results/stage4'); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, `human-head-${SD}-${RC}.json`), JSON.stringify({ N, SD, RC, lane, rows }));
const sum = (f) => { const L = rows.filter(f), n = L.reduce((q, r) => q + r.n, 0); return n ? { p: (100 * L.reduce((q, r) => q + r.head, 0) / n).toFixed(0) + '%', hits: (L.reduce((q, r) => q + r.hits, 0) / n).toFixed(1), t: (L.reduce((q, r) => q + r.t, 0) / n).toFixed(2), miss: L.reduce((q, r) => q + r.miss, 0), n } : null; };
console.log('通り道', JSON.stringify(lane), 'ずれ', SD, '反動を戻す', RC, '1組', N, '回', ((performance.now() - t0) / 1000).toFixed(0) + '秒');
for (const move of [false, true]) for (const name of Object.keys(AIM)) console.log(move ? '動く相手' : '止まった相手', name.padEnd(12), [10, 25, 50, 100].map(d => { const q = sum(r => r.move === move && r.aim === name && r.dist === d); return q ? `${d}m 頭${q.p}（当たり${q.hits}・${q.t}秒${q.miss ? '・倒せず' + q.miss : ''}）` : `${d}m -`; }).join(' '), '| 銃', Object.keys(GUNS).map(g => g + ' ' + (sum(r => r.move === move && r.aim === name && r.gun === g) || { p: '-' }).p).join(' '));
