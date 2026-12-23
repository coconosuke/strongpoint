// 医療キット（衛生）: 押している間、前の傷ついた仲間（いなければ自分）の体力を戻し、血を止める。仲間を治すと点
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt } from '../../src/war/world.js';

function game(o = {}) { const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false, ...o }); step(G, {}); return G; }
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);

test('衛生は医療キットを持つ', () => { ok(classLoadout('medic').gear.some(g => g[0] === 'medkit'), '衛生'); ok(!classLoadout('assault').gear.some(g => g[0] === 'medkit'), '突撃は持たない'); });

test('前の傷ついた仲間を治す（1秒に 20・血が止まる）・仲間を治すと点・いなければ自分', () => {
  const G = game({ bots: true, per: 2 }), S = G.S, me = S.actors[0];
  const mate = S.actors.find(b => b.team === me.team && b !== me);
  mate.ai = null;
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  me.inv.gear.push({ id: 'medkit', n: 1 });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'medkit' }] }) });
  for (let i = 0; i < 120 && me.ws.st !== 'gear'; i++) step(G, { [me.id]: idle(me) });
  const put = () => { mate.x = me.x + Math.sin(me.yaw) * 1.5; mate.z = me.z + Math.cos(me.yaw) * 1.5; mate.y = heightAt(G.w, mate.x, mate.z); mate.vx = mate.vz = 0; };
  put(); mate.hp = 30; mate.bleed = 2;
  const sc0 = me.stats.sc || 0;
  for (let i = 0; i < 60; i++) { put(); step(G, { [me.id]: idle(me, { fire: true }), [mate.id]: idle(mate) }); }
  ok(mate.hp > 45 && mate.hp < 55, '1秒で約 20 ' + mate.hp.toFixed(1));
  eq(mate.bleed, 0, '血が止まる');
  ok((me.stats.sc || 0) > sc0, '点 ' + me.stats.sc);
  eq(me.ws.healSelf, false, '仲間を治している（手は前へ差し出す）');
  // 仲間が満タンなら自分
  mate.hp = mate.maxHp; me.hp = 50;
  for (let i = 0; i < 30; i++) { put(); step(G, { [me.id]: idle(me, { fire: true }), [mate.id]: idle(mate) }); }
  ok(me.hp > 55, '自分 ' + me.hp.toFixed(1));
  eq(me.ws.healSelf, true, '自分を治している（手は胸へ）');
  eq(me.inv.gear.find(g => g.id === 'medkit').n, 1, 'なくならない');
});

test('ボットの衛生: 医療キットに持ち替えて、近くの傷ついた仲間の人を治す（1.5 秒以内に 10 戻る）。キットがない時・壁越しでは治らない', () => {
  const make = (kit) => {
    const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: true, per: 4 }); step(G, {});
    const S = G.S, me = S.actors[0], b = S.actors.find(a => a.ai && a.team === me.team);
    b.warCls = 'medic'; b.inv.gear = b.inv.gear.filter(g => g.id !== 'medkit'); if (kit) b.inv.gear.push({ id: 'medkit', n: 1, n0: 1 });
    for (let i = 0; i < 30; i++) step(G, {});
    me.hp = 40; me.bleed = 0;
    return { G, S, me, b };
  };
  { const { G, me, b } = make(false); for (let i = 0; i < 180; i++) { b.x = me.x + 1.5; b.z = me.z; b.y = me.y; b.ai.tgt = null; step(G, {}); } ok(me.hp <= 40, 'キットがなければ治らない ' + me.hp.toFixed(1)); }
  { const { G, me, b } = make(true); let held = false; for (let i = 0; i < 90; i++) { b.x = me.x + 1.5; b.z = me.z; b.y = me.y; b.ai.tgt = null; step(G, {}); if (b.ws.slot === 2 && b.ws.gear === 'medkit') held = true; } ok(held && me.hp > 50, 'キットを手に持って、1.5 秒以内に治った ' + me.hp.toFixed(1)); }
  // 壁の両側（地面の高さが同じ所）
  const { G, me, b } = make(true), w = G.w, wall = w.boxes.find(q => { const x = (q.x0 + q.x1) / 2; return q.alive && q.kind === 'wall' && q.z1 - q.z0 < 0.4 && q.x1 - q.x0 > 3 && q.y1 - q.y0 > 2.2 && Math.abs(q.y0 - heightAt(w, x, q.z0 - 0.8)) < 0.4 && Math.abs(q.y0 - heightAt(w, x, q.z1 + 0.8)) < 0.4; });
  ok(wall, '壁'); const cx = (wall.x0 + wall.x1) / 2;
  for (let i = 0; i < 180; i++) { me.x = b.x = cx; me.z = wall.z0 - 0.7; me.y = heightAt(w, cx, me.z); b.z = wall.z1 + 0.7; b.y = heightAt(w, cx, b.z); b.ai.tgt = null; step(G, {}); }
  ok(me.hp <= 40, '壁越しでは治らない ' + me.hp.toFixed(1) + '（間 ' + Math.hypot(b.x - me.x, b.z - me.z).toFixed(1) + 'm）');
});
