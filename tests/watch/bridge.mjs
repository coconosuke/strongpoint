import path from 'node:path';
// 橋のそばで、進もうとしているのに止まっている車を、1 台ずつ。node bridge.mjs <木> <size> <seed> <same|swap> [分]
const [tree, size, seed, swap, mins = '8'] = process.argv.slice(2), root = path.resolve(tree);
const { createGame, step } = await import(root + '/src/engine/engine.js'); const { VEH } = await import(root + '/src/war/vehicles.js');
const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: +seed, roster: [] }); if (swap === 'swap') mk().w.areas[size].hq.reverse();
const G = mk(), { S } = G, m = S.m, nearBr = (v) => G.w.bridges.some(r => v.x > r.x0 - 45 && v.x < r.x1 + 45 && v.z > r.z0 - 16 && v.z < r.z1 + 16), still = new Map(), W = (t) => (m.hq[t][0] < m.hq[1 - t][0] ? 0 : 1), br = [[0, 0], [0, 0]], out = [];
console.log('橋', JSON.stringify(G.w.bridges.map(r => [r.x0, r.z0, r.x1, r.z1].map(Math.round))));
const snap = (v) => { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), D = VEH[v.type]; const loc = (o) => [((o.x - v.x) * fz - (o.z - v.z) * fx), ((o.x - v.x) * fx + (o.z - v.z) * fz)];
  const cars = S.veh.filter(o => o !== v).map(o => { const [a, b] = loc(o); return { t: o.type, dead: !!o.dead, team: o.team, side: +a.toFixed(1), fwd: +b.toFixed(1), spd: +o.spd.toFixed(1), drv: o.seats[0] != null }; }).filter(o => Math.abs(o.side) < 9 && Math.abs(o.fwd) < 16);
  const men = S.actors.filter(o => o.alive && !o.veh).map(o => { const [a, b] = loc(o); return { id: o.id, down: !!o.down, team: o.team, side: +a.toFixed(1), fwd: +b.toFixed(1) }; }).filter(o => Math.abs(o.side) < D.W / 2 + 1.5 && Math.abs(o.fwd) < D.L / 2 + 5); return { cars, men }; };
for (let i = 0; i < 3600 * +mins && !m.over; i++) { step(G, {});
  for (const v of S.veh) { if (v.dead) continue; const dr = v.seats[0] != null ? S.byId[v.seats[0]] : null, D = dr && dr.ai && dr.ai.drv; let q = still.get(v.id);
    const go = D && D.ph === 'go' && D.path && nearBr(v); if (go) { br[W(v.team)][0]++; if (Math.abs(v.spd) < 0.5) { if (!q) still.set(v.id, q = { n: 0, t0: S.t }); q.n++; if (q.n > 120) br[W(v.team)][1]++; if (q.n === 100 || q.n % 300 === 0) { q.S = q.S || []; q.S.push({ at: q.n, ...snap(v), D: Object.fromEntries(Object.entries(D).filter(([k, x]) => typeof x !== 'object' || x == null)) }); } continue; } }
    if (q) { if (q.n > 120) out.push({ v: v.id, type: v.type, side: W(v.team) ? '東' : '西', t: +(q.t0 / 60).toFixed(1), s: +(q.n / 60).toFixed(1), pos: [+v.x.toFixed(1), +v.z.toFixed(1)], hp: Math.round(v.hp), S: q.S }); still.delete(v.id); } } }
for (const [k, q] of still) if (q.n > 120) { const v = S.veh.find(o => o.id === k); out.push({ v: k, type: v && v.type, t: +(q.t0 / 60).toFixed(1), s: +(q.n / 60).toFixed(1), end: '終わりまで', S: q.S }); }
console.log(JSON.stringify(br.map(q => q.map(x => Math.round(x / 60))))); out.sort((a, b) => b.s - a.s); for (const o of out.slice(0, 14)) { const { S: L, ...r } = o; console.log(JSON.stringify(r)); for (const q of (L || []).slice(0, 3)) console.log('    ' + JSON.stringify(q).slice(0, 700)); }
