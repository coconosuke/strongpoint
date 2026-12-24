// 分隊長の要請
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { park } from '../lib/park.mjs';
import { heightAt } from '../../src/war/world.js';
import { CALLIN, callinOK, buildSpec, blastBuilt } from '../../src/war/callin.js';
import { spawnAir } from '../../src/war/air.js';
import { restoreWorld } from '../../src/war/destruct.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
function setup(mode = 'conquest', size = 'small', o = {}) {
  const G = park(createGame({ map: 'riverbend', mode: 'war', wmode: mode, size, seed: 3, bots: true, per: 2, ...o })); step(G, {});
  const S = G.S, me = S.actors[0];
  S.actors.forEach((b, i) => { if (b !== me) { b.ai = null; b.alive = false; b.dead = true; b.x = -500; if (b.pid == null) b.pid = 100 + i; } });
  me.sqIdx = 0;
  // 戦場の中の開けた平らな所（8m 四方に物がなく、高さの差 0.3m まで）
  const R = S.m.rect, w0 = G.w;
  let x = 0, z = 0;
  for (let k = 0; k < 400; k++) {
    x = R[0] + 40 + (R[2] - R[0] - 80) * ((k * 37) % 100) / 100; z = R[1] + 40 + (R[3] - R[1] - 80) * ((k * 61) % 100) / 100;
    const h = [[-8, -8], [8, -8], [-8, 8], [8, 8], [0, 0], [0, 20]].map(([a, c]) => heightAt(w0, x + a, z + c));
    if (Math.max(...h) - Math.min(...h) < 0.4 && !w0.boxes.some(b => b.alive && b.x1 > x - 9 && b.x0 < x + 9 && b.z1 > z - 9 && b.z0 < z + 25) && !w0.cyls.some(c => c.alive && Math.abs(c.x - x) < 9 && c.z > z - 9 && c.z < z + 25)) break;
  }
  Object.assign(me, { x, z, y: heightAt(G.w, x, z), yaw: 0, pitch: -0.2, vx: 0, vz: 0 });
  for (const v of S.veh || []) v.z += 3000;
  S.m.sqp = { [me.team + ':' + me.squad]: 5000 };
  return { G, S, w: G.w, me };
}
const act = (G, me, a) => step(G, { [me.id]: idle(me, { act: [a] }) });

test('要請: モードごと（コンクエストは全部・ドミネーションは爆撃なし・チームデスマッチはなし）', () => {
  const S0 = { war: true, m: { mode: 'conquest' } }, S1 = { war: true, m: { mode: 'domination' } }, S2 = { war: true, m: { mode: 'tdm' } };
  ok(Object.keys(CALLIN).every(k => callinOK(S0, k)), 'コンクエスト');
  ok(callinOK(S1, 'sandbag') && callinOK(S1, 'supply') && !callinOK(S1, 'bomb'), 'ドミネーション');
  ok(Object.keys(CALLIN).every(k => !callinOK(S2, k)), 'チームデスマッチ');
});

test('土のう: 分隊長が目の前に建てる（分隊ポイント 100）。弾を止め、体は通れない。分隊長でなければ・ポイントが足りなければ建たない。次の試合で消える', () => {
  const { G, S, w, me } = setup();
  const n0 = w.boxes.length, key = me.team + ':' + me.squad;
  const ev = act(G, me, { a: 'callin', k: 'sandbag' });
  const b = w.boxes.slice(n0).find(q => q.alive && q.kind === 'sandbag' && q.built === 'sandbag');
  ok(b && ev.some(e => e.e === 'callin' && e.k === 'build'), '建った');
  eq(S.m.sqp[key], 4900, 'ポイント');
  ok(b.z0 > me.z + 1 && b.z0 < me.z + 1.6 && b.y1 - heightAt(w, me.x, me.z) > 0.9, '目の前・腰より高い');
  // 弾を止める（向こうから撃つ）
  const foe = S.actors.find(q => q.team !== me.team);
  S.bullets.push({ x: me.x, y: me.y + 0.6, z: b.z1 + 20, vx: 0, vy: 0, vz: -900, pen: 2600, pen0: 2600, k: 1, owner: foe.id, team: foe.team, wid: 'm4a1', cal: '556', am: 'ap', t: 0, dist: 0, pellet: false, tr: false, lag: 0, skip: foe.id, less: false, shell: null });
  const hp0 = me.hp; for (let i = 0; i < 6; i++) step(G, {});
  ok(me.hp === hp0, '土のうが弾を止める');
  // 歩いても通れない
  for (let i = 0; i < 120; i++) step(G, { [me.id]: idle(me, { mz: 1 }) });
  ok(me.z < b.z0, '通れない z=' + me.z.toFixed(2));
  // 分隊長でない
  { const L = S.m.lead[key], id = L.id; L.id = -1; const e2 = act(G, me, { a: 'callin', k: 'sandbag' }); ok(e2.some(e => e.e === 'callin' && e.k === 'no' && e.why === 'who'), '分隊長だけ'); L.id = id; }
  S.m.sqp[key] = 50; const e3 = act(G, me, { a: 'callin', k: 'hesco' }); ok(e3.some(e => e.e === 'callin' && e.k === 'no' && e.why === 'pts'), 'ポイントが足りない');
  restoreWorld(w);
  ok(!w.boxes.some(q => q.built), '次の試合で消える');
});

// 12-10 20:25・20:27・20:30: 爆撃は攻撃機が来て落とす。補給は輸送機が箱を落とし、落下傘で降りる。機体も箱も壊せる
// 12-10 19:02「選択した後半透明の表示が出て置き方（向きなど）置き場所を確認して調整してから決定したら置く仕様がいい」
test('建てる物の置き場所: 決めた所・向き（長い辺が東西／南北）に建つ。遠すぎ・近すぎ・重なる所は理由を返して建たない', () => {
  const { G, S, w, me } = setup();
  const out = {};
  ok(!buildSpec(S, w, me, 'sandbag', { x: me.x, z: me.z + 6, o: 0 }, out) && out.why === 'far', '6m 先は遠すぎ ' + out.why);
  ok(!buildSpec(S, w, me, 'sandbag', { x: me.x, z: me.z + 0.5, o: 0 }, out) && out.why === 'far', '0.5m は近すぎ');
  const n0 = w.boxes.length;
  act(G, me, { a: 'callin', k: 'sandbag', pl: { x: me.x + 1.5, z: me.z + 3, o: 1 } });
  const b = w.boxes.slice(n0).find(q => q.alive && q.built === 'sandbag');
  ok(b && Math.abs((b.x0 + b.x1) / 2 - (me.x + 1.5)) < 0.01 && Math.abs((b.z0 + b.z1) / 2 - (me.z + 3)) < 0.01, '決めた所に建つ');
  ok(b && b.z1 - b.z0 > 2 && b.x1 - b.x0 < 1, '長い辺が南北（o: 1）');
  ok(!buildSpec(S, w, me, 'hesco', { x: me.x + 1.5, z: me.z + 3, o: 0 }, out) && out.why === 'block', '建てた物と重なる所には建たない ' + out.why);
  act(G, me, { a: 'callin', k: 'hesco', pl: { x: me.x - 1.5, z: me.z + 2.5, o: 0 } });
  ok(w.boxes.slice(n0).some(q => q.alive && q.built === 'hesco' && Math.abs((q.x0 + q.x1) / 2 - (me.x - 1.5)) < 0.01), 'HESCO も決めた所に');
  const e2 = act(G, me, { a: 'callin', k: 'sandbag', pl: { x: me.x, z: me.z + 9, o: 0 } });
  ok(e2.some(e => e.e === 'callin' && e.k === 'no' && e.why === 'place'), '遠い所は建たない');
  restoreWorld(w);
});

// 12-11「建築物やアイテムの 360° 回転」: どの角度でも置け、当たりは回した形をなぞる（小さな箱の並び）。壊れる時はまとめて消える
test('建てる物を斜めに置く: 当たりは回した形の上だけ・まわりは通れる。爆発でまとめて消える', () => {
  const { G, S, w, me } = setup();
  const n0 = w.boxes.length, cx = me.x, cz = me.z + 3, th = Math.PI / 4;
  const e = act(G, me, { a: 'callin', k: 'sandbag', pl: { x: cx, z: cz, yaw: th } });
  ok(e.some(q => q.e === 'callin' && q.k === 'build'), '建つ');
  const segs = w.boxes.slice(n0).filter(q => q.alive && q.built === 'sandbag');
  ok(segs.length >= 8 && segs.filter(q => q.vis).length === 1 && segs.every(q => q.grp && q.grp.length === segs.length), `小さな箱 ${segs.length} 個・見た目は 1 つ`);
  const hit = (x, z) => segs.some(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
  const c = Math.cos(th), s = Math.sin(th), at = (u, v) => [cx + c * u - s * v, cz + s * u + c * v];
  ok([-1, -0.5, 0, 0.5, 1].every(u => hit(...at(u, 0))), '長い辺の真ん中の線の上は当たる');
  ok(!hit(...at(0, 0.55)) && !hit(...at(0, -0.55)) && !hit(...at(1.35, 0)) && !hit(...at(-1.35, 0)), '形の外（厚さの外・端の先）は当たらない');
  // 軸の向き（斜めの箱の囲みの角）は空いている
  ok(!hit(cx + 0.9, cz - 0.9) && !hit(cx - 0.9, cz + 0.9), '囲みの角は空いている');
  // 端の近く（真ん中から 1.1m）の爆発（RPG 2.2m まで）で、全部まとめて消える
  const ev = [], [ex, ez] = at(1.1, 0.9);
  blastBuilt(S, w, ex, heightAt(w, ex, ez) + 0.5, ez, 'rpg', ev);
  ok(segs.every(q => !q.alive) && ev.some(q => q.e === 'callin' && q.k === 'gone' && Math.abs(q.x - cx) < 0.01), '爆発でまとめて消える（知らせは真ん中）');
  restoreWorld(w);
});

test('爆撃: 攻撃機が来て 250kg 爆弾 4 発を目標のまわりの列に落とす。チームで 150 秒に 1 回。離れていれば当たらない', () => {
  const { G, S, w, me } = setup('conquest', 'small', { rules: { guard: false } });
  me.pitch = -0.35;
  let ev = act(G, me, { a: 'callin', k: 'bomb' });
  const c = ev.find(e => e.e === 'callin' && e.k === 'call');
  ok(c && Math.hypot(c.x - me.x, c.z - me.z) > 3, '照準の先');
  ok(ev.some(e => e.e === 'air' && e.k === 'spawn' && e.what === 'attack'), '攻撃機が出る');
  ok(S.marks && S.marks.some(m => m.k === 'bomb' && m.team === me.team), '味方の画面の印');
  const P = S.air.find(q => q.k === 'attack'); ok(P && Math.hypot(P.x - c.x, P.z - c.z) > 1200 && P.y - c.y > 150, '遠く・高い所から ' + (P ? Math.hypot(P.x - c.x, P.z - c.z).toFixed(0) + 'm・' + (P.y - c.y).toFixed(0) + 'm' : '-'));
  me.x -= P.dz * 160; me.z += P.dx * 160; me.y = heightAt(w, me.x, me.z); // 横へ離れる
  let booms = [], dead = false, firstT = -1;
  for (let i = 0; i < 60 * 30; i++) for (const e of step(G, {})) { if (e.e === 'boom' && e.kind === 'bomb') { booms.push(e); if (firstT < 0) firstT = i / 60; } if (e.e === 'kill' && e.id === me.id) dead = true; }
  eq(booms.length, 4, '4 発');
  ok(firstT > 10 && firstT < 22, '来るまで ' + firstT.toFixed(1) + ' 秒');
  ok(booms.every(b => Math.hypot(b.x - c.x, b.z - c.z) < 70), '目標のまわり ' + booms.map(b => Math.hypot(b.x - c.x, b.z - c.z).toFixed(0)).join(','));
  ok(!dead, '離れていれば当たらない');
  ev = act(G, me, { a: 'callin', k: 'bomb' }); ok(ev.some(e => e.e === 'callin' && e.why === 'cool'), '150 秒に 1 回');
});

test('補給: 輸送機が箱を落とし、落下傘で降りて補給の箱になる（世界の箱として当たる）。RPG で壊せる', async () => {
  const { G, S, w, me } = setup();
  me.pitch = -0.3;
  const ev = act(G, me, { a: 'callin', k: 'supply' });
  const c = ev.find(e => e.e === 'callin' && e.k === 'call');
  ok(ev.some(e => e.e === 'air' && e.k === 'spawn' && e.what === 'cargo'), '輸送機');
  let out = -1, land = null, chute = false;
  for (let i = 0; i < 60 * 45 && !land; i++) { for (const e of step(G, {})) { if (e.e === 'drop' && e.k === 'out') out = i / 60; if (e.e === 'drop' && e.k === 'land') land = e; } if (S.drops && S.drops.some(q => q.st === 'fall' && q.vy > -8 && q.t > 4)) chute = true; }
  ok(out > 10 && out < 20, '落とすまで ' + out.toFixed(1) + ' 秒');
  ok(land, '着いた'); ok(chute, '落下傘でゆっくり（秒速 8m より遅い）');
  const q = S.drops.find(d => d.st === 'land');
  ok(q && Math.hypot(q.x - c.x, q.z - c.z) < 30, '目標の近く ' + (q ? Math.hypot(q.x - c.x, q.z - c.z).toFixed(1) + 'm' : '-'));
  const b = w.boxes[q.box]; ok(b && b.alive && b.kind === 'supply', '世界の箱（弾と人を止める）');
  ok(S.ammo.some(a => a.drop && a.big && Math.hypot(a.x - q.x, a.z - q.z) < 0.1), '補給の箱');
  // RPG（爆発 2m）
  S.blasts.push({ x: q.x + 1.5, y: q.y + 0.6, z: q.z, r: 7, dmg: 420, fall: 1.8, kind: 'rpg', by: me.id, t: 0 });
  const e2 = []; for (let i = 0; i < 3; i++) e2.push(...step(G, {}));
  ok(e2.some(e => e.e === 'drop' && e.k === 'gone'), '壊れた'); ok(!b.alive, '世界の箱も消える'); ok(!S.ammo.some(a => a.drop && Math.hypot(a.x - q.x, a.z - q.z) < 0.1), '補給もなくなる');
  ok(!(await import('../../src/war/air.js')).rayDrops(S, q.x, q.y + 5, q.z, 0, -1, 0, 10), '残っていない');
});

test('撃ち落とす: 輸送機は RPG 2 発で火を噴いて落ち、地面で爆発して残骸（弾と人を止める）になる。箱を落とす前なら補給は来ない。残骸は 5 分で片づく', async () => {
  const { G, S, w, me } = setup();
  const { damageAir, AIR_ROCKET, WRECK, rayAir } = await import('../../src/war/air.js');
  me.pitch = -0.3;
  act(G, me, { a: 'callin', k: 'supply' });
  for (let i = 0; i < 60 * 4; i++) step(G, {});
  const P = S.air.find(q => q.k === 'cargo');
  // 弾の線が機体に当たる（真上から）
  const h = rayAir(S, P.x, P.y + 20, P.z, 0, -1, 0, 40); ok(h && h.p === P, '弾が機体に当たる');
  const ev = [];
  damageAir(S, P, AIR_ROCKET, 'eng', me.id, ev, P.x, P.y, P.z); ok(P.st !== 'fall' && P.fire > 0, '1 発目: エンジンが火を噴く');
  damageAir(S, P, AIR_ROCKET, 'body', me.id, ev, P.x, P.y, P.z); ok(P.st === 'fall' && ev.some(e => e.e === 'air' && e.k === 'down'), '2 発目で落ちる');
  let crash = null; for (let i = 0; i < 60 * 30 && !crash; i++) for (const e of step(G, {})) if (e.e === 'air' && e.k === 'crash') crash = e;
  ok(crash, '地面で爆発');
  const Wr = S.wrecks && S.wrecks[0]; ok(Wr && Wr.pieces.length >= 6 && Wr.pieces.every(q => w.boxes[q.id].alive), '残骸 ' + (Wr ? Wr.pieces.length : 0) + ' 個');
  ok(!(S.drops || []).length, '補給は来ない');
  for (let i = 0; i < 60 * (WRECK.life + 2); i += 30) { for (let k = 0; k < 30; k++) step(G, {}); if (!S.wrecks.length) break; }
  ok(!S.wrecks.length && Wr.pieces.every(q => !w.boxes[q.id].alive), '5 分で片づく');
});

test('補給の箱: 降りる途中でも爆発で壊れる・着いた箱は戦車でつぶれる', () => {
  const { G, S, w, me } = setup();
  me.pitch = -0.3;
  act(G, me, { a: 'callin', k: 'supply' });
  let q = null; for (let i = 0; i < 60 * 25 && !q; i++) { step(G, {}); q = (S.drops || []).find(d => d.st === 'fall' && d.t > 3); }
  ok(q, '降りている');
  S.blasts.push({ x: q.x, y: q.y + 0.6, z: q.z, r: 7, dmg: 420, fall: 1.8, kind: 'rpg', by: me.id, t: 0 });
  const e1 = []; for (let i = 0; i < 2; i++) e1.push(...step(G, {}));
  ok(e1.some(e => e.e === 'drop' && e.k === 'gone' && e.fall), '降りる途中で壊れた');
  // 着いた箱に戦車（戦車のある 32 vs 32 の地図で。戦車・装甲車は止まっていてもつぶす）
  const B = setup('conquest', 'medium'), G2 = B.G, S2 = B.S, me2 = B.me;
  me2.pitch = -0.3; S2.routeFix = 'direct'; // 箱が開けた地面に降りる道（ほかの道では屋根の上に降りることがある）
  act(G2, me2, { a: 'callin', k: 'supply' });
  let L = null; for (let i = 0; i < 60 * 45 && !L; i++) { step(G2, {}); L = (S2.drops || []).find(d => d.st === 'land'); }
  ok(L, '着いた');
  const tk = S2.veh.find(v => v.type === 'm1' || v.type === 't90');
  // 箱の 12m 手前から、箱へ向けて運転して突っ込む
  tk.yaw = Math.atan2(L.x - me2.x, L.z - me2.z); tk.x = L.x - Math.sin(tk.yaw) * 12; tk.z = L.z - Math.cos(tk.yaw) * 12; tk.y = heightAt(B.w, tk.x, tk.z); tk.spd = 0;
  me2.x = tk.x + Math.cos(tk.yaw) * 2.6; me2.z = tk.z - Math.sin(tk.yaw) * 2.6; me2.y = heightAt(B.w, me2.x, me2.z);
  step(G2, { [me2.id]: idle(me2, { act: [{ a: 'vehIn' }] }) });
  const e2 = []; for (let i = 0; i < 60 * 6 && !e2.some(e => e.e === 'drop' && e.k === 'gone'); i++) e2.push(...step(G2, { [me2.id]: idle(me2, { mz: 1 }) }));
  ok(e2.some(e => e.e === 'drop' && e.k === 'gone'), '戦車でつぶれた (' + tk.type + ') tk ' + [tk.x, tk.y, tk.z, tk.dead, tk.spd].map(v => typeof v === 'number' ? v.toFixed(2) : v).join(',') + ' L ' + [L.x, L.y, L.z, L.st].map(v => typeof v === 'number' ? v.toFixed(2) : v).join(',') + ' ev ' + e2.filter(e => e.e === 'drop' || e.e === 'veh').map(e => e.k).join(','));
});

// 12-11 02:36「爆撃機や補給機の飛行経路は複数パターンを用意しておいて要請時にランダム決まるように」
test('要請機の飛ぶ道: 要請ごとに型（まっすぐ・左右の斜め・横切る）と高さが変わる', () => {
  const { G, S, w, me } = setup();
  const seen = new Set(), yaws = [];
  for (let i = 0; i < 24; i++) {
    const ev = []; S.t += 3.7;
    const p = spawnAir(S, w, i % 2 ? 'cargo' : 'attack', me.team, me.id + i, [me.x + 40, me.y, me.z + 10], ev);
    seen.add(p.route); yaws.push(p.yaw); p.st = 'gone';
  }
  ok(seen.size >= 4, '道の型 ' + [...seen].join(','));
  const spread = Math.max(...yaws) - Math.min(...yaws);
  ok(spread > 1.2, '向きの幅 ' + spread.toFixed(2));
});
