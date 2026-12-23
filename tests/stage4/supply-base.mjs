// 補給の量と速さの基準を書き出す（0.1.134 の「近くに立つだけの補給」）。作業5の独立試験が、同じ箱・同じ足りなさで比べる
//   node tests/stage4/supply-base.mjs <作業ツリー> > tests/baselines/S4-0.1.134/supply.json
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CASES = [];
for (const cls of ['assault', 'medic', 'engineer', 'support', 'recon']) for (const big of [true, false]) for (const k of ['all', 'half', 'pistol']) CASES.push({ cls, big, k });

// 足りなくする: all 予備も道具も 0・half 予備の半分が無く、残りは使いかけ・pistol 主の銃は満タンで拳銃だけ空
export function empty(a, k, cap) {
  const [w0, w1] = a.inv.w;
  const cut = (w, f) => { if (!w) return; if (w.mags) { const n = Math.floor(w.mags.length * f); w.mags.length = n; for (let i = 0; i < n; i++) if (f && i % 2) w.mags[i] = Math.floor(cap(w) / 3); } else w.res = Math.floor(w.res * f); };
  if (k === 'pistol') { cut(w1, 0); return; }
  cut(w0, k === 'all' ? 0 : 0.5); cut(w1, k === 'all' ? 0 : 0.5);
  for (const g of a.inv.gear) if (['bandage', 'frag', 'impact', 'smoke', 'c4', 'apmine', 'clay', 'atmine'].includes(g.id)) g.n = k === 'all' ? 0 : Math.floor(g.n / 2);
  if (a.inv.rpg) { a.inv.rpg.n = 0; if (k === 'all') a.inv.rpg.in = 0; }
}
export const snap = (a, b) => ({ w: a.inv.w.map(w => w && (w.mags ? w.mags.slice().sort((x, y) => x - y) : w.res)), gear: Object.fromEntries(a.inv.gear.map(g => [g.id, g.n])), rpg: a.inv.rpg ? a.inv.rpg.n : null, box: [b.left, b.aid, b.thr, b.gad] });

if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  const root = path.resolve(process.argv[2]), load = f => import(pathToFileURL(path.join(root, f)).href);
  const { createGame, step } = await load('src/engine/engine.js'), { placeAmmo } = await load('src/engine/ammobox.js'), { magCap, makeInventory } = await load('src/engine/actor.js'), { classLoadout } = await load('src/war/classes.js'), { VERSION } = await load('src/engine/data/version.js');
  const out = [];
  for (const c of CASES) {
    const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false }), S = G.S; step(G, {}); const me = S.actors[0]; me.inv = makeInventory(classLoadout(c.cls)); me.warCls = c.cls;
    for (const g of me.inv.gear) if (g.n0 == null) g.n0 = g.n; if (c.cls === 'engineer' && !me.inv.rpg) { me.inv.long = 'rpg'; me.inv.rpg = { in: 1, n: 5, n0: 5 }; }
    const idle = { mx: 0, mz: 0, yaw: me.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null };
    for (let i = 0; i < 60; i++) step(G, { [me.id]: idle });
    empty(me, c.k, magCap); placeAmmo(S, me, c.big ? 'ammobig' : 'ammosmall', []); const b = S.ammo[0]; b.x = me.x + 0.9; b.z = me.z; b.y = me.y;
    let last = 0, n = 0; for (let i = 0; i < 60 * 60 && S.ammo.length; i++) if (step(G, { [me.id]: idle }).some(e => e.e === 'resupply')) { last = i; n++; }
    out.push({ ...c, last: +(last / 60).toFixed(3), ...snap(me, b) });
  }
  console.log(JSON.stringify({ version: VERSION, rows: out }));
}
