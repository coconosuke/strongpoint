// 試合の途中の状態を保存し、別の版のコードで続きを流して、橋のそばで止まる車を比べる（同じ場面で、版の違いだけを見る）
//  保存: node bridge-from.mjs save <木> <size> <seed> <same|swap> <秒> <出力.json>　続き: node bridge-from.mjs run <木> <状態.json> <秒まで>
import fs from 'node:fs'; import path from 'node:path';
const [cmd, tree, ...A] = process.argv.slice(2), root = path.resolve(tree), { createGame, step, dump, load } = await import(root + '/src/engine/engine.js');
if (cmd === 'save') {
  const [size, seed, swap, at, out] = A, mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: +seed, roster: [] }); if (swap === 'swap') mk().w.areas[size].hq.reverse();
  const G = mk(); for (let i = 0; i < 60 * +at; i++) step(G, {}); fs.writeFileSync(out, JSON.stringify(dump(G))); process.exit(0);
}
const [file, until] = A, G = load(JSON.parse(fs.readFileSync(file, 'utf8'))), { S } = G, m = S.m;
const nearBr = (v) => G.w.bridges.some(r => v.x > r.x0 - 45 && v.x < r.x1 + 45 && v.z > r.z0 - 16 && v.z < r.z1 + 16), still = new Map(), W = (t) => (m.hq[t][0] < m.hq[1 - t][0] ? 0 : 1), br = [[0, 0], [0, 0]], out = []; let seats = new Map();
const t00 = S.t; while (S.t < 60 * +until) { step(G, {}); for (const v of S.veh) { if (v.dead) { still.delete(v.id); continue; } const dr = v.seats[0] != null ? S.byId[v.seats[0]] : null, D = dr && dr.ai && dr.ai.drv; let q = still.get(v.id);
    const s = v.seats[0]; if (nearBr(v) && seats.has(v.id) && seats.get(v.id) !== s) out.push(`   ${(S.t / 60).toFixed(1)} ${v.type}${v.id} 運転席 ${seats.get(v.id) ?? '-'} → ${s ?? '-'} (${v.x.toFixed(0)},${v.z.toFixed(0)})`); seats.set(v.id, s);
    if (D && D.ph === 'go' && D.path && nearBr(v)) { br[W(v.team)][0]++; const c = Math.abs(v.spd) < 0.5 ? (q || 0) + 1 : 0; if (c === 0 && q > 120) out.push(`   ${(S.t / 60).toFixed(1)} ${v.type}${v.id} 止まっていた ${(q / 60).toFixed(1)}秒 (${v.x.toFixed(0)},${v.z.toFixed(0)}) 運転 ${s}`); still.set(v.id, c); if (c > 120) br[W(v.team)][1]++; } else { if (q > 120) out.push(`   ${(S.t / 60).toFixed(1)} ${v.type}${v.id} 止まっていた ${(q / 60).toFixed(1)}秒 (${v.x.toFixed(0)},${v.z.toFixed(0)}) やめた`); still.set(v.id, 0); } } }
console.log(tree, file.split('/').pop(), (t00 / 60).toFixed(0) + '〜' + until, '西', br[0].map(x => Math.round(x / 60)).reverse().join('/'), '東', br[1].map(x => Math.round(x / 60)).reverse().join('/')); console.log(out.join('\n'));
