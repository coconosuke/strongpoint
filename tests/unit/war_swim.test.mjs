// 泳ぐ・潜る・酸素・車と水（12-11 05:19・05:22）
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { park } from '../lib/park.mjs';
import { heightAt } from '../../src/war/world.js';
import { SWIM, eyeUnder } from '../../src/engine/swim.js';
import { VEH, FORD, vehToWorld } from '../../src/war/vehicles.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
function game(size = 'small', o = {}) {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size, seed: 3, bots: true, per: 2, ...o })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  return G;
}
// 川の真ん中（深い所）へ。南（+z）を向く
function intoRiver(G, a, z = 650, dx = 0) {
  const w = G.w, x = w.riverX(z) + dx;
  Object.assign(a, { x, z, y: heightAt(w, x, z) + 0.2, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0 });
  return w.waterLevel(z);
}
const run = (G, n, f) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...step(G, f(i))); return ev; };

test('泳ぐ: 深い所では浮いて顔が水の上に出る。速さはスティックの倒し具合（半分なら半分）。泳いでいる間は撃てない', () => {
  const G = game(), S = G.S, me = S.actors[0];
  const wl = intoRiver(G, me);
  // 川床から水面へ浮く（1 秒に 1.2m ほど）
  run(G, 240, () => ({ [me.id]: idle(me) }));
  ok(me.swim, '泳いでいる');
  ok(!eyeUnder(me) && me.y + SWIM.eyeProne > wl, `顔が出ている（目 ${(me.y + SWIM.eyeProne - wl).toFixed(2)}m）`);
  const spd = (mz) => { const z0 = me.z; run(G, 120, () => ({ [me.id]: idle(me, { mz }) })); const z1 = me.z; run(G, 60, () => ({ [me.id]: idle(me, { mz }) })); return (me.z - z1) / 1; };
  const v1 = spd(1), vh = spd(0.5);
  ok(Math.abs(v1 - SWIM.vSurf) < 0.12 && Math.abs(vh - SWIM.vSurf / 2) < 0.1, `全部 ${v1.toFixed(2)}m/s・半分 ${vh.toFixed(2)}m/s`);
  const sh = me.stats.sh || 0;
  run(G, 30, () => ({ [me.id]: idle(me, { fire: true }) }));
  eq(me.stats.sh || 0, sh, '撃てない');
});

test('潜る: しゃがむで潜り、見ている向きへ進む。酸素がなくなると傷が時間とともに大きくなり、顔を出すと止まる。酸素はゆっくり戻る', () => {
  const G = game(), S = G.S, me = S.actors[0];
  const wl = intoRiver(G, me, 760);
  run(G, 240, () => ({ [me.id]: idle(me) }));
  const y0 = me.y;
  run(G, 90, () => ({ [me.id]: idle(me, { stance: 1, mz: 1, pitch: -0.7 }) }));
  ok(me.y < y0 - 0.6 && eyeUnder(me), `潜った ${(y0 - me.y).toFixed(2)}m`);
  // 川床の近くまで潜ってから止まる（何も押さなければ深さはほぼそのまま。ゆっくり浮く）: 酸素は 32 秒ほど
  run(G, 150, () => ({ [me.id]: idle(me, { stance: 1, mz: 0.6, pitch: -1.3 }) }));
  const hp0 = me.hp;
  let first = null, dmg = [];
  for (let i = 0; i < 60 * 40 && me.alive && dmg.length < 5; i++) for (const e of step(G, { [me.id]: idle(me, { stance: 1 }) })) if (e.e === 'drown' && e.id === me.id) { if (first == null) first = i / 60; dmg.push(e.d); }
  ok(first != null && first > SWIM.o2Sec - 6 && first < SWIM.o2Sec + 2, `酸素がなくなるまで ${first && first.toFixed(1)} 秒`);
  ok(dmg.length >= 3 && dmg[dmg.length - 1] > dmg[0], `傷が大きくなる ${dmg.join(',')}`);
  ok(me.hp < hp0 && me.alive && !me.down, `傷を受けた（${me.hp.toFixed(0)}）`);
  // 水面へ: 傷は止まる
  const evU = []; for (let i = 0; i < 400 && eyeUnder(me); i++) evU.push(...step(G, { [me.id]: idle(me, { stance: 0 }) }));
  ok(!eyeUnder(me), '顔が出た');
  evU.push(...step(G, { [me.id]: idle(me) }));
  ok(evU.some(e => e.e === 'swim' && e.k === 'surf' && e.id === me.id && e.gasp), '水面へ出た（あえぐ）知らせ');
  const hp1 = me.hp, o1 = me.o2;
  const ev = run(G, 30, () => ({ [me.id]: idle(me) }));
  ok(!ev.some(e => e.e === 'drown') && me.hp >= hp1, '傷は止まる');
  ok(me.o2 - o1 < 0.05, `出てすぐはほとんど戻らない（0.5 秒で ${((me.o2 - o1) * 100).toFixed(0)}%）`);
  run(G, 60 * 7, () => ({ [me.id]: idle(me) }));
  ok(me.o2 > 0.97, `7 秒ほどで戻る ${(me.o2 * 100).toFixed(0)}%`);
});

test('泳いで浅い所へ来ると、足がついて歩く', () => {
  const G = game(), S = G.S, me = S.actors[0];
  intoRiver(G, me, 650);
  run(G, 30, () => ({ [me.id]: idle(me) }));
  ok(me.swim, '泳いでいる');
  // 東（+x）の岸へ: yaw = π/2
  me.yaw = Math.PI / 2;
  let out = false; for (let i = 0; i < 60 * 25 && !out; i++) { step(G, { [me.id]: idle(me, { mz: 1, yaw: Math.PI / 2 }) }); if (!me.swim) out = true; }
  ok(out && me.st < 2.1, '岸で歩きに戻る');
});

test('車と水: 渡れる深さより深い所へは進めない（LUV）。浅瀬は渡れる。装甲車（水陸両用）は浮いて進む', () => {
  const G = game('medium'), S = G.S, me = S.actors[0], w = G.w;
  const v = S.veh.find(q => q.team === me.team && q.type === 'humvee');
  // 川の東西の岸から、川の真ん中へ向けて置く（深い所 z 650）
  const put = (veh, z, side) => { const x = w.riverX(z) + side * 16; Object.assign(veh, { x, z, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2, spd: 0, lat: 0, spin: 0 }); veh.y = heightAt(w, x, z); veh.wh = null; };
  put(v, 650, -1);
  me.x = v.x; me.z = v.z; me.y = v.y; step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.id === v.id, '運転席');
  run(G, 60 * 8, () => ({ [me.id]: idle(me, { mz: 1 }) }));
  ok(v.wd <= FORD.humvee + 0.35 && !v.dead, `深い所の手前で止まる（深さ ${v.wd.toFixed(2)}m）`);
  // 浅瀬（z 850）は渡れる
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  put(v, 850, -1); me.x = v.x; me.z = v.z; me.y = v.y; step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  const x0 = v.x;
  run(G, 60 * 10, () => ({ [me.id]: idle(me, { mz: 1 }) }));
  ok(v.x > w.riverX(850) + 10 && !v.dead, `浅瀬を渡った ${(v.x - x0).toFixed(1)}m`);
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  // 装甲車は浮く
  const ap = S.veh.find(q => q.team === me.team && VEH[q.type].apc);
  put(ap, 650, -1); me.x = ap.x; me.z = ap.z; me.y = ap.y; step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.id === ap.id, '装甲車の運転席');
  let fl = false; for (let i = 0; i < 60 * 14; i++) { step(G, { [me.id]: idle(me, { mz: 1 }) }); if (ap.float) fl = true; }
  ok(fl && !ap.dead, `浮いた（${ap.x.toFixed(0)} / 川 ${w.riverX(650).toFixed(0)}）`);
});

test('濡れ: 川を歩くと足もとから濡れ、泳ぐと全身が濡れる。車も浸かった高さまで濡れて、しばらくで乾く', () => {
  const G = game(), S = G.S, me = S.actors[0], w = G.w;
  // 浅瀬（膝くらい）を歩く
  const z = 575, x = w.riverX(z) + 2;
  Object.assign(me, { x, z, y: heightAt(w, x, z), vx: 0, vz: 0, vy: 0, yaw: 0 });
  run(G, 30, () => ({ [me.id]: idle(me, { mz: 0.5 }) }));
  ok(me.wet > 0.2 && me.wetH > me.wet && me.wetH < 1.4, `足もとから濡れる（深さ ${me.wet.toFixed(2)}・濡れ ${me.wetH.toFixed(2)}m）`);
  intoRiver(G, me, 650);
  run(G, 240, () => ({ [me.id]: idle(me) }));
  eq(me.wetH, 2, '泳ぐと全身');
  const v = S.veh.find(q => q.type === 'humvee');
  ok(v, '車がある');
  const zf = 850; Object.assign(v, { x: w.riverX(zf), z: zf, yaw: 0, spd: 0 }); v.y = heightAt(w, v.x, v.z);
  run(G, 20, () => ({}));
  ok(v.wetH > 0.3 && v.wetK === 1, `車が濡れる（${(v.wetH || 0).toFixed(2)}m）`);
  Object.assign(v, { x: w.riverX(zf) + 40, z: zf }); v.y = heightAt(w, v.x, v.z);
  // 空の車は 90 秒で消えるので、25m 離れた所に人を立たせておく（車には触れない）
  Object.assign(me, { x: v.x + 25, z: v.z, y: heightAt(w, v.x + 25, v.z), vx: 0, vz: 0, vy: 0 });
  const gap = () => Math.hypot(me.x - v.x, me.z - v.z);
  ok(gap() > 20 && !me.veh, `人は車に触れていない（${gap().toFixed(1)}m）`);
  run(G, 60 * 50, () => ({}));
  ok(v.wetK > 0 && v.wetK < 0.6, `乾いていく ${v.wetK.toFixed(2)}`);
  run(G, 60 * 45, () => ({}));
  ok(gap() > 20 && !me.veh && v.seats.every(q => q == null), `最後まで触れていない（${gap().toFixed(1)}m）`);
  eq(v.wetK, 0, '乾いた');
});

// 12-11 14:44「hp0で生きてる」: 泳いでいる間に倒れて、体力 0 のまま泳ぎ続けられた
test('泳いでいる間は倒れずに死ぬ（体力 0 のまま泳がない）。溺れの傷でも倒れずに死ぬ', async () => {
  const { pvpDamage } = await import('../../src/engine/combat.js');
  const G = game(), S = G.S, me = S.actors[0];
  intoRiver(G, me, 650);
  run(G, 120, () => ({ [me.id]: idle(me) }));
  ok(me.swim, '泳いでいる');
  pvpDamage(S, me, me.hp + 5, S.actors.find(a => a.team !== me.team) || null, 'chest', 0, 1, [], 'bullet');
  ok(!me.alive && !me.down, '撃たれて体力がなくなると、倒れずに死ぬ');
});

// 12-11 14:45「透明壁は橋にあった」: 橋の上でも下の川の深さで測っていて、渡れる深さより深いので止まった
test('橋: 車は橋の上を渡れる（下の川の深さで止まらない・浮かない・水が入らない）', () => {
  const G = game('medium', { rules: { guard: false } }), S = G.S, me = S.actors[0], w = G.w;
  const br = w.bridges[0], zc = (br.z0 + br.z1) / 2;
  for (const type of ['humvee', 'lav25', 'btr82']) {
    // だれも乗っていない車を使う（敵の車でも空なら乗れる）
    const v = S.veh.find(q => q.type === type && !q.dead && q.seats.every(s => s == null)); if (!v) continue;
    const x = br.x0 - 6; Object.assign(v, { x, z: zc, yaw: Math.PI / 2, spd: 0, lat: 0, spin: 0 }); v.y = heightAt(w, x, zc); v.wh = null;
    if (me.veh) step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
    me.x = v.x; me.z = v.z; me.y = v.y; step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
    ok(me.veh && me.veh.id === v.id, `${type}: 運転席`);
    let maxWd = 0, fl = false;
    for (let i = 0; i < 60 * 14 && v.x < br.x1 + 4; i++) { step(G, { [me.id]: idle(me, { mz: 1 }) }); if (v.x > br.x0 + 2 && v.x < br.x1 - 2) { maxWd = Math.max(maxWd, v.wd || 0); fl = fl || !!v.float; } }
    ok(v.x > br.x1 + 2 && !v.dead, `${type}: 橋を渡り切った（${(v.x - br.x0).toFixed(0)}m / 橋 ${(br.x1 - br.x0).toFixed(0)}m）`);
    ok(maxWd < 0.05 && !fl, `${type}: 橋の上は水の中ではない（深さ ${maxWd.toFixed(2)}・浮く ${fl}）`);
    // 走ったまま飛び降りると怪我をするので、止めてから降りる
    v.spd = 0; v.lat = 0; v.spin = 0;
    step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
    ok(!me.down, `${type}: 止めて降りた（${me.hp}）`);
    // 渡った車は橋の出口から離しておく（次の車がぶつからないように）
    Object.assign(v, { x: br.x1 + 60, z: zc + 30, spd: 0, lat: 0 }); v.y = heightAt(w, v.x, v.z); v.wh = null;
  }
});
