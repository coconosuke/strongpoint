// 対戦車地雷と修理ツール（12-11 03:30「対乗り物ようのアイテム（対戦車地雷など）とリペアツールの実装を」）
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { park } from '../lib/park.mjs';
import { VEH, VDMG, vehToWorld, ATMINE_TRK } from '../../src/war/vehicles.js';
import { shootMine } from '../../src/engine/mines.js';
import { GEAR } from '../../src/engine/data/equipment.js';
import { classLoadout, classGadgets } from '../../src/war/classes.js';
import { heightAt } from '../../src/war/world.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
function game(o = {}) {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, ...o })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  return G;
}
// 地雷を置く（team の物。作動までの時間なし）
function mine(G, team, x, z) {
  const S = G.S, y = heightAt(G.w, x, z), m = { id: (S.mineN = (S.mineN || 0) + 1), kind: 'atmine', team, by: S.actors.find(a => a.team === team).id, x, y, z, yaw: 0, t: S.t, armAt: S.t };
  (S.mines || (S.mines = [])).push(m); return m;
}
const ahead = (v, d) => vehToWorld(v, 0, 0, d);
const run = (G, n, inp) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...step(G, inp())); return ev; };

test('対戦車地雷: 工兵の副の道具（既定）。人が踏んでも・弾が当たっても爆発しない', () => {
  eq(classGadgets('engineer')[0], 'atmine', '工兵の既定');
  ok(!classGadgets('assault').includes('atmine'), '突撃は選べない');
  ok(classLoadout('engineer').gear.some(([id, n]) => id === 'atmine' && n === GEAR.atmine.max), '工兵は 2 個持つ');
  ok(classLoadout('engineer').gear.some(([id]) => id === 'repair'), '工兵は修理ツール');
  const G = game(), S = G.S, me = S.actors[0];
  const m = mine(G, 1 - me.team, me.x + 0.3, me.z);
  run(G, 120, () => ({ [me.id]: idle(me) }));
  ok(S.mines.includes(m), '人の重さでは作動しない');
  shootMine(S, m, { owner: me.id, team: me.team });
  run(G, 5, () => ({ [me.id]: idle(me) }));
  ok(S.mines.includes(m) && !m.chain, '弾では爆発しない');
});

test('対戦車地雷: 敵の車が上を通ると爆発。LUV は 1 個で壊れ、味方の車では作動しない', () => {
  const G = game({ rules: { guard: false } }), S = G.S, me = S.actors[0];
  const v = S.veh.find(q => q.team === me.team && q.type === 'humvee');
  const [fx, , fz] = ahead(v, 4.5);
  const own = mine(G, me.team, fx, fz);
  // 運転席へ（ほかの人は離れていて関係ない）
  me.x = v.x; me.z = v.z; step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.id === v.id, '運転席');
  run(G, 120, () => ({ [me.id]: idle(me, { mz: 1 }) }));
  ok(S.mines.includes(own), '味方の地雷は作動しない');
  S.mines.splice(S.mines.indexOf(own), 1);
  // 止めて、前に敵の地雷
  run(G, 120, () => ({ [me.id]: idle(me, { mz: -0.2 }) }));
  const [gx, , gz] = ahead(v, 4.5); mine(G, 1 - me.team, gx, gz);
  let boom = null; for (let i = 0; i < 240 && !boom; i++) for (const e of step(G, { [me.id]: idle(me, { mz: 1 }) })) if (e.e === 'mine' && e.k === 'boom') boom = e;
  ok(boom && boom.kind === 'atmine', '踏んだら爆発');
  step(G, {});
  ok(v.dead, `LUV は壊れる（体力 ${VEH.humvee.hp}・地雷 ${VDMG.atmine}）`);
});

test('対戦車地雷: 戦車は 4 割ほど傷んで足回りが壊れ、動けない。修理ツールで 3 秒で直り、体力も戻る。使い続けると熱くなって止まる', () => {
  const G = game({ rules: { guard: false } }), S = G.S, me = S.actors[0];
  const tk = S.veh.find(q => q.team === me.team && VEH[q.type].tank);
  ok(tk, '戦車');
  const hp0 = tk.hp;
  mine(G, 1 - me.team, tk.x, tk.z);
  step(G, {}); step(G, {});
  const lost = (hp0 - tk.hp) / tk.hp0;
  ok(!tk.dead && lost > 0.35 && lost < 0.5, `4 割ほど ${(lost * 100).toFixed(0)}%`);
  ok(tk.trk > S.t && tk.trk - S.t <= Math.round(ATMINE_TRK / S.dt), '足回りが壊れた');
  // 運転しても動かない
  me.x = tk.x; me.z = tk.z; step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.id === tk.id, '運転席 ' + JSON.stringify(me.veh));
  const x0 = tk.x, z0 = tk.z, y0 = tk.yaw;
  run(G, 120, () => ({ [me.id]: idle(me, { mz: 1, mx: 0.8 }) }));
  ok(Math.hypot(tk.x - x0, tk.z - z0) < 0.05 && Math.abs(tk.yaw - y0) < 0.01, `動けない（その場でも回れない） ${Math.hypot(tk.x - x0, tk.z - z0).toFixed(2)}m`);
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  // 工兵が横から修理ツールで直す
  const en = S.actors.find(b => b !== me && b.team === me.team && b.alive);
  en.inv.gear.push({ id: 'repair', n: 1, n0: 1 });
  const D = VEH[tk.type], [sx, , sz] = vehToWorld(tk, D.W / 2 + 0.75, 0, 0);
  Object.assign(en, { x: sx, z: sz, y: heightAt(G.w, sx, sz), vx: 0, vz: 0 }); en.yaw = Math.atan2(tk.x - sx, tk.z - sz);
  const hold = (fire) => () => ({ [en.id]: idle(en, { yaw: Math.atan2(tk.x - en.x, tk.z - en.z), pitch: -0.3, fire }), [me.id]: idle(me) });
  step(G, { [en.id]: idle(en, { act: [{ a: 'gear', id: 'repair' }] }) });
  run(G, 60, hold(false));
  eq(en.ws.gear, 'repair', '手に持つ');
  const h1 = tk.hp;
  let fixed = false;
  for (let i = 0; i < 60 * 3.6; i++) for (const e of step(G, hold(true)())) if (e.e === 'vehTrk' && e.k === 'fixed' && e.v === tk.id) fixed = true;
  ok(fixed && !(tk.trk > S.t), '足回りは 3 秒で直る');
  const per = (tk.hp - h1) / tk.hp0 / 3.6;
  ok(Math.abs(per - GEAR.repair.rate) < 0.006, `1 秒に ${(per * 100).toFixed(1)}%`);
  // 8 秒で熱くなって止まる
  let hot = false; for (let i = 0; i < 60 * 5; i++) for (const e of step(G, hold(true)())) if (e.e === 'repair' && e.k === 'hot' && e.id === en.id) hot = true;
  const h2 = tk.hp; run(G, 60, hold(true));
  ok(hot && en.ws.rOver && tk.hp === h2, '熱くなって止まる');
  // 冷めるとまた使える
  run(G, Math.round(60 * (GEAR.repair.cool + 0.3)), hold(false));
  ok(!en.ws.rOver, '冷めた');
  const h3 = tk.hp; run(G, 60, hold(true));
  ok(tk.hp > h3, 'また直せる');
});

test('工兵のボット: 近くの止まっている味方の車が傷んでいると、そばへ行って修理ツールで直す', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 4 })); step(G, {});
  const S = G.S;
  const v = S.veh.find(q => q.team === 0 && q.type === 'humvee');
  const b = S.actors.find(a => a.ai && a.team === 0 && a.alive);
  b.warCls = 'engineer'; if (!b.inv.gear.some(g => g.id === 'repair')) b.inv.gear.push({ id: 'repair', n: 1, n0: 1 });
  // 敵は遠くへ（見えない）
  for (const a of S.actors) if (a.team !== 0) { a.x += 2000; a.alive = false; }
  v.hp = v.hp0 * 0.4;
  const [sx, , sz] = vehToWorld(v, 6, 0, 2);
  Object.assign(b, { x: sx, z: sz, y: heightAt(G.w, sx, sz), vx: 0, vz: 0 });
  for (let i = 0; i < 60 * 14; i++) step(G, {});
  ok(v.hp > v.hp0 * 0.6, `直した ${(v.hp / v.hp0 * 100).toFixed(0)}%・持っている物 ${b.ws.gear}・${Math.hypot(b.x - v.x, b.z - v.z).toFixed(1)}m`);
});
