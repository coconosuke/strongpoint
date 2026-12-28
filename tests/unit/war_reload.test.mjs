// 大規模戦のリロード: 普通は弾倉を残す・速いのは落とす（文脈ボタンで拾える）・弾倉をまとめる
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { curWeapon, magCap } from '../../src/engine/actor.js';

function game() { const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false }); step(G, {}); return G; }
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
function run(G, me, n, o) { for (let i = 0; i < n; i++) step(G, { [me.id]: idle(me, i === 0 ? o : {}) }); }
function ready(G, me) { for (let i = 0; i < 600 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) }); }

test('普通のリロード: 抜いた弾倉はポーチに残る（弾倉の数は同じ）', () => {
  const G = game(), S = G.S, me = S.actors[0]; ready(G, me);
  const wi = curWeapon(me), n0 = wi.mags.length;
  wi.mag = 10;
  run(G, me, 1, { act: [{ a: 'reload' }] });
  ok(me.ws.st === 'reload' && me.ws.rk === 'tac', '普通');
  ready(G, me);
  eq(wi.mags.length, n0, '数は同じ');
  ok(wi.mags.includes(10), '10発の弾倉が残る ' + wi.mags.join(','));
  ok(!S.mdrops || !S.mdrops.length, '落ちない');
});

test('速いリロード: 弾倉を足もとに落とす。文脈ボタンで拾える（同じ銃・数が初めより少ない時）', () => {
  const G = game(), S = G.S, me = S.actors[0]; ready(G, me);
  const wi = curWeapon(me), n0 = wi.mags.length;
  wi.mag = 12;
  const t0 = me.ws.t;
  run(G, me, 1, { act: [{ a: 'reload' }] });
  const tacT = me.ws.t;
  run(G, me, 1, { act: [{ a: 'reload', fast: true }] });
  ok(me.ws.rk === 'fast' && me.ws.t < tacT, '速いに切り替わる ' + tacT.toFixed(2) + ' → ' + me.ws.t.toFixed(2));
  // 落ちた弾倉の上にいる間は拾わないよう、少し離れてからまた戻る
  ready(G, me);
  eq(wi.mags.length, n0 - 1, '1本減る');
  ok(S.mdrops && S.mdrops.length === 1 && S.mdrops[0].n === 12, '12発の弾倉が落ちた');
  const d = S.mdrops[0];
  me.x = d.x + 5; run(G, me, 40, {});
  ok(S.mdrops.length === 1, '離れていると拾わない');
  me.x = d.x; me.z = d.z; run(G, me, 5, {});
  eq(S.mdrops.length, 1, '戻るだけでは拾わない');
  run(G, me, 1, { act: [{ a: 'pickmag' }] });
  ok(wi.mags.includes(12), '12発を回収');
  eq(S.mdrops.length, 0, '拾った');
  eq(wi.mags.length, n0, '数が戻る');
});

test('弾倉をまとめる: 1回で、いちばん多い途中の弾倉を、少ない弾倉から順に満タンにする。その間は撃てない。2本ないとできない', () => {
  const G = game(), S = G.S, me = S.actors[0]; ready(G, me);
  const wi = curWeapon(me), cap = magCap(wi);
  wi.mags = [cap, 10, 12, 5];
  run(G, me, 1, { act: [{ a: 'consol' }] });
  eq(me.ws.st, 'consol', 'まとめ始める');
  const m0 = wi.mag; run(G, me, 3, { fire: true });
  eq(wi.mag, m0, '撃てない');
  ready(G, me);
  // 1回で、いちばん多い 12 を、少ない 5 → 10 の順で満タンに（30: 12+5+10=27 → 27 の1本、残りなし）
  eq(wi.mags.reduce((s, n) => s + n, 0), cap + 27, '弾の数は同じ');
  ok(cap === 30 ? wi.mags.slice().sort((a, b) => b - a).join(',') === '30,27' : true, '多い弾倉に寄せる ' + wi.mags.join(','));
  wi.mags = [cap, 20, 15, 8];
  run(G, me, 1, { act: [{ a: 'consol' }] }); ready(G, me);
  ok(cap === 30 ? wi.mags.slice().sort((a, b) => b - a).join(',') === '30,30,13' : true, '1回で1本を満タン（少ない方から使う）' + wi.mags.join(','));
  wi.mags = [cap, cap, 7];
  const ev = []; run(G, me, 1, { act: [{ a: 'consol' }] });
  eq(me.ws.st, 'ready', '1本ではできない');
});

test('突撃はリロードが 25% 速い（時間 0.8 倍）・持ち替えも 0.8 倍', () => {
  const G = game(), S = G.S, me = S.actors[0]; ready(G, me);
  const wi = curWeapon(me); wi.mag = 5;
  me.warCls = 'medic'; run(G, me, 1, { act: [{ a: 'reload' }] }); const t1 = me.ws.t; ready(G, me);
  wi.mag = 5; me.warCls = 'assault'; run(G, me, 1, { act: [{ a: 'reload' }] }); const t2 = me.ws.t;
  ok(Math.abs(t2 / t1 - 0.8) < 0.03, (t2 / t1).toFixed(3));
  // 持ち替え（拳銃へ。取り出す時間を比べる）
  const drawT = (cls) => {
    ready(G, me); me.warCls = cls; run(G, me, 1, { act: [{ a: 'switch', slot: 1 }] });
    for (let i = 0; i < 200 && me.ws.st !== 'draw'; i++) run(G, me, 1);
    const t = me.ws.t; for (let i = 0; i < 400 && me.ws.st !== 'ready'; i++) run(G, me, 1);
    run(G, me, 1, { act: [{ a: 'switch', slot: 0 }] }); for (let i = 0; i < 400 && !(me.ws.slot === 0 && me.ws.st === 'ready'); i++) run(G, me, 1);
    return t;
  };
  const d1 = drawT('medic'), d2 = drawT('assault');
  ok(Math.abs(d2 / d1 - 0.8) < 0.06, '持ち替え ' + (d2 / d1).toFixed(3));
});

test('速いリロードで落とした弾倉は、その場に立っている間は拾わない（見えて残る）。離れて戻ってもボタンで拾う。空の弾倉も落ちるが拾わない', () => {
  const G = game(), S = G.S, me = S.actors[0]; ready(G, me);
  const wi = curWeapon(me), n0 = wi.mags.length;
  wi.mag = 9;
  run(G, me, 1, { act: [{ a: 'reload', fast: true }] }); ready(G, me);
  ok(S.mdrops && S.mdrops.length === 1, '落ちた');
  const d = S.mdrops[0];
  ok(Math.hypot(d.x - me.x, d.z - me.z) > 0.4, '足もとの少し前（見下ろすと見える）');
  ok(d.y0 > d.y + 1, '手の高さから落ちる');
  run(G, me, 120, {});
  eq(S.mdrops.length, 1, '2秒立っていても拾わない');
  me.x = d.x + 2; run(G, me, 5, {}); me.x = d.x; me.z = d.z; run(G, me, 5, {});
  eq(S.mdrops.length, 1, '戻るだけでは拾わない');
  run(G, me, 1, { act: [{ a: 'pickmag' }] });
  ok(wi.mags.includes(9), '9発を回収');
  eq(S.mdrops.length, 0, '文脈ボタンで拾う'); eq(wi.mags.length, n0, '数が戻る');
  // 空の弾倉
  wi.mag = 0; wi.ch = 0;
  run(G, me, 1, { act: [{ a: 'reload', fast: true }] }); ready(G, me);
  ok(S.mdrops.length === 1 && S.mdrops[0].n === 0, '空の弾倉も落ちる');
  const e = S.mdrops[0]; me.x = e.x + 2; run(G, me, 5, {}); me.x = e.x; me.z = e.z; run(G, me, 5, {});
  run(G, me, 1, { act: [{ a: 'pickmag' }] });
  eq(S.mdrops.length, 1, '空は拾わない');
});

// 11-20: 落ちた弾倉は手の高さから真下の面へ（前は足の高さに置いて坂で埋まった）。拾うボタン（2m）: 空きがあれば足す・いっぱいなら少ない弾倉と取り替える
test('落ちた弾倉は地面の上に置かれ、拾うボタンで拾える（いっぱいなら少ない弾倉と取り替える）', async () => {
  const { groundAt } = await import('../../src/war/world.js');
  const G = game(), S = G.S, me = S.actors[0]; ready(G, me);
  const wi = curWeapon(me), n0 = wi.mags.length;
  wi.mag = 14;
  run(G, me, 1, { act: [{ a: 'reload', fast: true }] }); ready(G, me);
  const d = S.mdrops[0];
  ok(d && Math.abs(d.y - groundAt(G.w, d.x, d.z, (d.y0 ?? d.y + 1.15) - 0.3)) < 1e-6, '地面の高さ ' + (d && d.y.toFixed(3)));
  // 拾うボタン（落とした本人でもすぐ・2m 以内）
  run(G, me, 1, { act: [{ a: 'pickmag' }] });
  eq(S.mdrops.length, 0, '拾った');
  eq(wi.mags.length, n0, '数が戻る');
  // いっぱいのときは、少ない弾倉と取り替える（取り替えた弾倉はその場に）
  S.mdrops.push({ id: 99, wid: wi.id, n: 25, x: me.x + 1, y: me.y, z: me.z, y0: me.y, yaw: 0, t: S.t, by: -1, away: true, gy: 1 });
  wi.mags = wi.mags.map(() => 30); wi.mags[0] = 5;
  const ev = []; for (let i = 0; i < 1; i++) ev.push(...step(G, { [me.id]: idle(me, { act: [{ a: 'pickmag' }] }) }));
  ok(wi.mags.includes(25) && !wi.mags.includes(5), '25発と取り替えた ' + wi.mags.join(','));
  ok(S.mdrops.length === 1 && S.mdrops[0].n === 5, '5発の弾倉が残る');
  ok(ev.some(e => e.e === 'magPick' && e.swap === 5), '取り替えの知らせ');
  // 5 発の弾倉より多い物しかなければ取り替えない
  const ev2 = []; ev2.push(...step(G, { [me.id]: idle(me, { act: [{ a: 'pickmag' }] }) }));
  ok(ev2.some(e => e.e === 'magFull'), 'いっぱいの知らせ');
});
