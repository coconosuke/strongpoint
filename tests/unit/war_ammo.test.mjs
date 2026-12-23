// 弾薬箱: 援護は大きい ×2・突撃は小さい ×1。味方は近づいて文脈ボタンで補給する（第4段階から。近くに立つだけでは何も起きない）。中身が尽きると消える。置いた人に点
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { curWeapon, magCap } from '../../src/engine/actor.js';
import { AMMOBOX } from '../../src/engine/ammobox.js';
import { classLoadout } from '../../src/war/classes.js';

function game() { const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false }); step(G, {}); return G; }
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
// 立つだけ・文脈ボタンで補給する（押してから sec 秒。満ちれば自分で終わる）
const stand = (G, me, sec) => { for (let i = 0; i < Math.round(sec / G.S.dt); i++) step(G, { [me.id]: idle(me) }); };
const supply = (G, me, sec) => { step(G, { [me.id]: idle(me, { act: [{ a: 'usebox', k: 'supply', id: G.S.ammo[0].id }] }) }); stand(G, me, sec - G.S.dt); };

test('兵科: 援護は大きい弾薬箱 2・突撃は小さい弾薬箱 1', () => {
  const s = classLoadout('support'), a = classLoadout('assault');
  ok(s.gear.some(g => g[0] === 'ammobig' && g[1] === 2), '援護');
  ok(a.gear.some(g => g[0] === 'ammosmall' && g[1] === 1), '突撃');
});

test('置く: 手に持って引き金で足もとの前に置く。近くに立つだけでは変わらず、補給すると弾倉が戻って箱の中身が減る', () => {
  const G = game(), S = G.S, me = S.actors[0];
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  me.inv.gear.push({ id: 'ammobig', n: 2 });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'ammobig' }] }) });
  for (let i = 0; i < 120 && me.ws.st !== 'gear'; i++) step(G, { [me.id]: idle(me) });
  eq(me.ws.st, 'gear', '持った');
  step(G, { [me.id]: idle(me, { fire: true }) });
  ok(S.ammo && S.ammo.length === 1, '置いた');
  const b = S.ammo[0];
  ok(Math.hypot(b.x - me.x, b.z - me.z) < 1, '足もとの前');
  eq(me.inv.gear.find(g => g.id === 'ammobig').n, 1, '1つ減る');
  const wi = curWeapon(me) || me.inv.w[0];
  const w0 = me.inv.w[0];
  w0.mags.splice(0, 3);
  const n0 = w0.mags.length, left0 = b.left;
  stand(G, me, 3); eq([w0.mags.length, b.left], [n0, left0], '立つだけの 3 秒では変わらない');
  supply(G, me, 3);
  ok(w0.mags.length > n0, '弾倉が戻る ' + n0 + ' → ' + w0.mags.length);
  ok(b.left < left0, '箱の中身が減る ' + b.left);
});

test('中身が尽きると消える・遠いと補給しない', () => {
  const G = game(), S = G.S, me = S.actors[0];
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  const w0 = me.inv.w[0];
  S.ammo = [{ id: 1, team: me.team, big: false, left: 20, x: me.x + 6, y: me.y, z: me.z, yaw: 0, t: S.t, by: me.id }];
  w0.mags.splice(0, 2);
  const n0 = w0.mags.length;
  supply(G, me, 1.5);
  eq(w0.mags.length, n0, '6m は遠い（操作しても）');
  S.ammo[0].x = me.x + 1;
  stand(G, me, 3); eq([w0.mags.length, S.ammo.length], [n0, 1], '1m でも立つだけでは変わらず、箱も残る');
  supply(G, me, 3);
  ok(w0.mags.length === n0 + 1 && w0.mags.includes(20), '残りの 20 発だけ ' + w0.mags.join(','));
  eq(S.ammo.length, 0, '尽きて消えた');
});

test('ボットの援護: 近くの仲間の人の予備が2本以下だと弾薬箱を置く', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: true, per: 4 }); step(G, {});
  const S = G.S, me = S.actors[0];
  const b = S.actors.find(a => a.ai && a.team === me.team);
  b.inv.gear.push({ id: 'ammobig', n: 2 });
  for (let i = 0; i < 30; i++) step(G, {});
  me.inv.w[0].mags.splice(0, me.inv.w[0].mags.length - 1);
  let placed = false;
  for (let i = 0; i < 200 && !placed; i++) { b.x = me.x + 3; b.z = me.z; b.y = me.y; b.ai.tgt = null; step(G, {}); placed = (S.ammo || []).some(x => x.by === b.id); }
  ok(placed, '置いた');
});

test('大きい弾薬箱は包帯と投げ物も補給する（出撃した時の数まで・4 秒に1つ）', () => {
  const G = game(), S = G.S, me = S.actors[0];
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  const ban = me.inv.gear.find(g => g.id === 'bandage'), fr = me.inv.gear.find(g => g.id === 'frag');
  ok(ban && ban.n0 > 0, '出撃した時の数を覚えている');
  ban.n = 0; if (fr) fr.n = 0;
  S.ammo = [{ id: 1, team: me.team, big: true, aid: 100, thr: 50, left: 244, x: me.x + 1, y: me.y, z: me.z, yaw: 0, t: S.t, by: me.id }];
  stand(G, me, 9); eq(ban.n, 0, '立つだけの 9 秒では変わらない');
  supply(G, me, 9);
  ok(ban.n >= 2, '包帯 ' + ban.n);
  ok(ban.n <= ban.n0, '出撃した時の数まで');
});

test('主の銃と拳銃をかわるがわる補給する（主の銃が満タンになるまで拳銃を待たせない。11-27「メイン武器の弾薬だけ」）', () => {
  const G = game(), S = G.S, me = S.actors[0];
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  const w0 = me.inv.w[0], w1 = me.inv.w[1];
  ok(w1 && w1.mags, '拳銃がある');
  w0.mags.splice(0); w1.mags.splice(0);
  S.ammo = [{ id: 1, team: me.team, big: true, aid: 100, thr: 50, gad: 100, left: 244, x: me.x + 1, y: me.y, z: me.z, yaw: 0, t: S.t, by: me.id }];
  stand(G, me, 4); eq([w0.mags.length, w1.mags.length], [0, 0], '立つだけの 4 秒では変わらない');
  supply(G, me, 4);
  ok(w0.mags.length >= 2, '主の銃 ' + w0.mags.length);
  ok(w1.mags.length >= 2, '拳銃も ' + w1.mags.length);
  ok(Math.abs(w0.mags.length - w1.mags.length) <= 1, 'かわるがわる ' + w0.mags.length + '/' + w1.mags.length);
});

test('散弾銃（筒に込める銃）も予備の弾が戻る・包帯と手榴弾は一緒に戻る', async () => {
  const { giveAmmo } = await import('../../src/engine/ammobox.js');
  const sg = { id: 'm590', mags: null, res: 2, spare0: 16, cap: 8 };
  eq(giveAmmo(sg, 100), 8, '1回に装弾数ぶん');
  eq(giveAmmo(sg, 100), 6, '出撃した時の予備まで');
  eq(giveAmmo(sg, 100), 0, '満タン');
  eq(sg.res, 16, '予備 16');
  const G = game(), S = G.S, me = S.actors[0];
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  const ban = me.inv.gear.find(g => g.id === 'bandage'), fr = me.inv.gear.find(g => g.id === 'frag' || g.id === 'smoke');
  ban.n = 0; fr.n = 0;
  S.ammo = [{ id: 1, team: me.team, big: true, aid: 100, thr: 50, gad: 100, left: 244, x: me.x + 1, y: me.y, z: me.z, yaw: 0, t: S.t, by: me.id }];
  stand(G, me, 1.5); eq([ban.n, fr.n], [0, 0], '立つだけの 1.5 秒では変わらない');
  supply(G, me, 1.5);
  ok(ban.n === 1 && fr.n === 1, '包帯 ' + ban.n + '・投げ物 ' + fr.n);
});

// 12-04 12:33「弾薬箱とかも破壊可能に」: 敵の弾 4 発か近くの爆発で壊れる。味方の弾では壊れない
test('弾薬箱は敵の弾 4 発・爆発で壊れる（味方の弾では壊れない）', async () => {
  const { createGame, step } = await import('../../src/engine/engine.js');
  const { placeAmmo, hitAmmo, blastAmmo, AMMOBOX } = await import('../../src/engine/ammobox.js');
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 2, bots: true, per: 2 }); step(G, {});
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team), mate = S.actors.find(b => b !== me && b.team === me.team);
  const b = placeAmmo(S, me, 'ammobig', []);
  for (let i = 0; i < 6; i++) hitAmmo(S, b, AMMOBOX.bullet, mate.id, []);
  ok(S.ammo.includes(b), '味方の弾では壊れない');
  const ev = [];
  for (let i = 0; i < 3; i++) hitAmmo(S, b, AMMOBOX.bullet, foe.id, ev);
  ok(S.ammo.includes(b), '3 発では残る');
  hitAmmo(S, b, AMMOBOX.bullet, foe.id, ev);
  ok(!S.ammo.includes(b) && ev.some(e => e.e === 'ammoBox' && e.k === 'gone' && e.broke), '4 発で壊れる');
  const b2 = placeAmmo(S, me, 'ammosmall', []);
  blastAmmo(S, b2.x + 1, b2.y + 0.3, b2.z, 4, foe.id, []);
  ok(!S.ammo.includes(b2), '近くの爆発で壊れる');
});
