// C4（副の道具。既定）: 引き金で投げると物に貼りつく → 構えのボタン（c4det）でまとめて爆発。壁に 2m の穴（コンクリートも 1 回）
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, los } from '../../src/war/world.js';
import { M } from '../../src/engine/data/materials.js';
import { eyeOf } from '../../src/engine/combat.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);

test('副の道具: 衛生と工兵のほかは C4 ×4（既定。工兵は対戦車地雷が既定で C4 も選べる）。「なし」も選べる', () => {
  for (const c of ['assault', 'support', 'recon']) { const g = classLoadout(c).gear.find(x => x[0] === 'c4'); ok(g && g[1] === 4, c); }
  { const g = classLoadout('engineer', null, null, null, 'c4').gear.find(x => x[0] === 'c4'); ok(g && g[1] === 4, '工兵も C4 を選べる'); }
  ok(!classLoadout('medic').gear.some(x => x[0] === 'c4'), '衛生は医療キット');
  ok(!classLoadout('assault', null, null, null, 'none').gear.some(x => x[0] === 'c4'), 'なし');
});

test('壁に投げて貼り、構えのボタンで起爆すると壁に穴・そばの敵は倒れる', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: true, per: 2 }); step(G, {});
  const S = G.S, ww = G.w, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team);
  for (const b of S.actors) if (b !== me && b !== foe) { b.alive = false; b.dead = true; }
  foe.ai = null;
  const b = ww.boxes.find(q => q.alive && q.kind === 'wall' && (q.mat === M.BRICK || q.mat === M.CONCRETE) && q.z1 - q.z0 < 0.4 && q.x1 - q.x0 > 3 && q.y1 - q.y0 > 2.4 && Math.abs(q.y0 - heightAt(ww, (q.x0 + q.x1) / 2, q.z0 - 3)) < 0.4);
  ok(b, '壁');
  const cx = (b.x0 + b.x1) / 2;
  me.x = cx; me.z = b.z0 - 3; me.y = heightAt(ww, me.x, me.z); me.vx = me.vz = 0; me.yaw = 0; me.pitch = -0.05;
  foe.x = cx + 1.2; foe.z = b.z0 - 1.0; foe.y = heightAt(ww, foe.x, foe.z); foe.vx = foe.vz = 0;
  if (!me.inv.gear.some(g => g.id === 'c4')) me.inv.gear.push({ id: 'c4', n: 4, n0: 4 });
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'c4' }] }) });
  for (let i = 0; i < 120 && !(me.ws.slot === 2 && me.ws.st === 'gear'); i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { fire: true }) }); step(G, { [me.id]: idle(me) });
  for (let i = 0; i < 90; i++) step(G, { [me.id]: idle(me) });
  const n = S.nades.find(q => q.type === 'c4' && q.by === me.id);
  ok(n && n.stuck, '貼りついた');
  ok(n && Math.abs(n.z - b.z0) < 0.3, '壁の面 ' + (n && n.z.toFixed(2)) + ' / ' + b.z0.toFixed(2));
  eq(me.inv.gear.find(g => g.id === 'c4').n, 3, '残り 3');
  me.x = cx; me.z = b.z0 - 9; me.y = heightAt(ww, me.x, me.z);
  step(G, { [me.id]: idle(me, { act: [{ a: 'c4det' }] }) });
  for (let i = 0; i < 5; i++) step(G, { [me.id]: idle(me) });
  ok(!S.nades.some(q => q.type === 'c4'), '爆発した');
  ok(!b.alive, '壁に穴');
  ok(!foe.alive || foe.down, 'そばの敵は倒れた');
  ok(me.alive && me.hp === me.maxHp, '離れた自分は無事');
  ok(me.ws.slot === 2, '残りがあるので C4 を持ったまま');
});

test('C4 をいくつも貼ってから、まとめて起爆する。投げ切っても起爆できる', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false, rules: { guard: false } }); step(G, {});
  const S = G.S, me = S.actors[0];
  if (!me.inv.gear.some(g => g.id === 'c4')) me.inv.gear.push({ id: 'c4', n: 4, n0: 4 });
  me.inv.gear.find(g => g.id === 'c4').n = 4;
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'c4' }] }) });
  for (let i = 0; i < 120 && !(me.ws.slot === 2 && me.ws.st === 'gear'); i++) step(G, { [me.id]: idle(me) });
  const throwOnce = () => { step(G, { [me.id]: idle(me, { fire: true }) }); for (let i = 0; i < 45; i++) step(G, { [me.id]: idle(me) }); };
  const cnt = () => S.nades.filter(q => q.type === 'c4' && q.by === me.id).length;
  throwOnce(); throwOnce();
  // すぐ続けて押しても 0.6 秒の間は投げない
  step(G, { [me.id]: idle(me, { fire: true }) }); step(G, { [me.id]: idle(me) }); step(G, { [me.id]: idle(me, { fire: true }) });
  eq(cnt(), 3, '3つ貼った（続けて押した2回めは投げない）');
  for (let i = 0; i < 45; i++) step(G, { [me.id]: idle(me) });
  throwOnce();
  eq(cnt(), 4, '4つめ');
  step(G, { [me.id]: idle(me, { fire: true }) }); for (let i = 0; i < 45; i++) step(G, { [me.id]: idle(me) });
  eq(cnt(), 4, '残りが無いと引き金では何もしない');
  eq(me.ws.c4m, 'det', '手には起爆装置だけ');
  for (let i = 0; i < 60; i++) step(G, { [me.id]: idle(me) });
  me.x += 30;
  step(G, { [me.id]: idle(me, { act: [{ a: 'c4det' }] }) });
  for (let i = 0; i < 5; i++) step(G, { [me.id]: idle(me) });
  eq(S.nades.filter(q => q.type === 'c4' && q.by === me.id).length, 0, '4つまとめて爆発');
});

test('構えのボタンの起爆: 貼った C4 が無ければ何も起きない（引き金で投げても起爆しない）', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false, rules: { guard: false } }); step(G, {});
  const S = G.S, me = S.actors[0];
  if (!me.inv.gear.some(g => g.id === 'c4')) me.inv.gear.push({ id: 'c4', n: 4, n0: 4 });
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'c4' }] }) });
  for (let i = 0; i < 120 && !(me.ws.slot === 2 && me.ws.st === 'gear'); i++) step(G, { [me.id]: idle(me) });
  const ev = step(G, { [me.id]: idle(me, { act: [{ a: 'c4det' }] }) });
  ok(ev.some(e => e.e === 'c4' && e.k === 'none'), '貼った物が無い');
  step(G, { [me.id]: idle(me, { fire: true }) }); for (let i = 0; i < 30; i++) step(G, { [me.id]: idle(me, { fire: i < 10 }) });
  const n = S.nades.filter(q => q.type === 'c4' && q.by === me.id).length;
  eq(n, 1, '引き金で1つ投げた（押し続けても1つ）');
  ok(S.nades.every(q => q.type !== 'c4' || q.t < q.fuse), 'まだ爆発しない');
});

// 12-04
test('貼った C4 は撃たれると爆発する（敵の弾でも）。近くの爆発でも誘爆する', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: true, per: 2 }); step(G, {});
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team);
  for (const b of S.actors) if (b !== me && b !== foe) { b.alive = false; b.dead = true; }
  foe.ai = null; if (foe.pid == null) foe.pid = 777;
  if (!me.inv.gear.some(g => g.id === 'c4')) me.inv.gear.push({ id: 'c4', n: 4, n0: 4 });
  me.inv.gear.find(g => g.id === 'c4').n = 4;
  // 乾いた平らな所（川や坂でなく、まわり 8m に壁・箱がない）
  const w = G.w, flat = (x, z) => { const h = heightAt(w, x, z); if (!(h > 0.5)) return false; for (const [ox, oz] of [[8, 0], [-8, 0], [0, 8], [0, -8], [5, 5], [-5, -5]]) if (Math.abs(heightAt(w, x + ox, z + oz) - h) > 0.4) return false; return !w.boxes.some(q => q.alive && q.x1 > x - 9 && q.x0 < x + 9 && q.z1 > z - 9 && q.z0 < z + 9 && q.y1 > h + 0.3); };
  let px = null, pz = null;
  for (let r = 0; r < 300 && px == null; r += 6) for (let k = 0; k < 12 && px == null; k++) { const x = me.x + Math.cos(k * 0.52) * r, z = me.z + Math.sin(k * 0.52) * r; if (flat(x, z)) { px = x; pz = z; } }
  ok(px != null, '平らな所');
  me.x = px; me.z = pz; me.y = heightAt(w, px, pz); me.vx = me.vz = 0; me.yaw = 0;
  me.pitch = -0.6;
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'c4' }] }) });
  for (let i = 0; i < 120 && !(me.ws.slot === 2 && me.ws.st === 'gear'); i++) step(G, { [me.id]: idle(me) });
  const throwOnce = () => { step(G, { [me.id]: idle(me, { fire: true }) }); for (let i = 0; i < 60; i++) step(G, { [me.id]: idle(me) }); };
  throwOnce();
  const n = S.nades.find(q => q.type === 'c4' && q.by === me.id && q.rest);
  ok(n, '地面に貼った');
  // 自分は離れる。敵が 6m から撃つ
  me.x += 40; me.z += 40; me.y = heightAt(G.w, me.x, me.z);
  const ax = n.x - Math.sin(0.4) * 6, az = n.z - Math.cos(0.4) * 6;
  foe.x = ax; foe.z = az; foe.y = heightAt(G.w, ax, az); foe.vx = foe.vz = 0;
  let gone = false;
  for (let i = 0; i < 240 && !gone; i++) {
    const e = eyeOf(S, foe), dx = n.x - e[0], dy = n.y - e[1], dz = n.z - e[2];
    const yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
    foe.yaw = yaw; foe.pitch = pitch;
    step(G, { [me.id]: idle(me), [foe.id]: idle(foe, { yaw, pitch, ads: true, fire: i > 50 && i % 12 < 2 }) });
    gone = !S.nades.includes(n);
  }
  ok(gone, '撃たれて爆発した');
  ok(me.alive, '離れた持ち主は無事');
  // 誘爆: 2 つ貼って、そばで手榴弾の爆発
  me.x -= 40; me.z -= 40; me.y = heightAt(G.w, me.x, me.z);
  for (let i = 0; i < 60; i++) step(G, { [me.id]: idle(me) });
  throwOnce();
  const n2 = S.nades.find(q => q.type === 'c4' && q.by === me.id && q.rest);
  ok(n2, '2 つめを貼った');
  me.x += 40; me.z += 40; me.y = heightAt(G.w, me.x, me.z);
  foe.x += 40; foe.z -= 40; foe.y = heightAt(G.w, foe.x, foe.z);
  S.blasts.push({ x: n2.x + 2, y: n2.y + 0.2, z: n2.z, r: 8, dmg: 150, fall: 0.7, kind: 'frag', by: foe.id, t: 0 });
  for (let i = 0; i < 20; i++) step(G, { [me.id]: idle(me), [foe.id]: idle(foe) });
  ok(!S.nades.includes(n2), '近くの爆発で誘爆した');
});

// 12-04 12:13・12:15: 残り 0 でも貼った C4 があれば持ち替えて起爆できる。自分の C4 は「拾う」で回収できる
test('残り 0 の C4: 銃に持ち替えた後でも C4 を選ぶと起爆装置を持ち、起爆できる。回収すると持ち数へ戻る', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 5, bots: false, per: 2, rules: { guard: false } }); step(G, {});
  const S = G.S, me = S.actors[0];
  let g = me.inv.gear.find(x => x.id === 'c4'); if (!g) { g = { id: 'c4', n: 1, n0: 4 }; me.inv.gear.push(g); }
  g.n = 1; g.n0 = 4; me.pitch = -0.7;
  for (let i = 0; i < 60 && me.ws.st !== 'ready'; i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'c4' }] }) });
  for (let i = 0; i < 120 && !(me.ws.slot === 2 && me.ws.st === 'gear'); i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { fire: true }) }); for (let i = 0; i < 60; i++) step(G, { [me.id]: idle(me) });
  const n = S.nades.find(q => q.type === 'c4' && q.by === me.id);
  ok(n && n.rest && g.n === 0, '貼って残り 0');
  // 銃へ
  step(G, { [me.id]: idle(me, { act: [{ a: 'switch', slot: 0 }] }) }); for (let i = 0; i < 60; i++) step(G, { [me.id]: idle(me) });
  ok(me.ws.slot === 0, '銃に戻った');
  // もう一度 C4 を選ぶ → 起爆装置
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'c4' }] }) });
  for (let i = 0; i < 120 && !(me.ws.slot === 2 && me.ws.st === 'gear'); i++) step(G, { [me.id]: idle(me) });
  ok(me.ws.slot === 2 && me.ws.gear === 'c4' && me.ws.c4m === 'det', '起爆装置を持つ ' + me.ws.slot + ' ' + me.ws.gear + ' ' + me.ws.c4m);
  // 回収: 近くへ寄って拾う
  me.x = n.x - Math.sin(me.yaw) * 0.8; me.z = n.z - Math.cos(me.yaw) * 0.8; me.y = heightAt(G.w, me.x, me.z); me.vx = me.vz = 0;
  step(G, { [me.id]: idle(me, { act: [{ a: 'pickdep' }] }) });
  ok(!S.nades.includes(n) && g.n === 1, '回収して持ち数 1 ' + g.n);
  // 貼った物が無く残りも 0 なら選べない
  g.n = 0; step(G, { [me.id]: idle(me, { act: [{ a: 'switch', slot: 0 }] }) }); for (let i = 0; i < 60; i++) step(G, { [me.id]: idle(me) });
  step(G, { [me.id]: idle(me, { act: [{ a: 'gear', id: 'c4' }] }) }); for (let i = 0; i < 30; i++) step(G, { [me.id]: idle(me) });
  ok(me.ws.slot === 0, '何も無ければ持たない');
});

// 12-04 15:25「c4 は死んだら消そう」（クレイモア・地雷は残す）
test('死ぬと自分の C4 は消える（クレイモアは残る。倒れている間は残る）', async () => {
  const { killActor } = await import('../../src/engine/combat.js');
  const { placeMine } = await import('../../src/engine/mines.js');
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 5, bots: false, per: 2 }); step(G, {});
  const S = G.S, me = S.actors[0];
  S.nades.push({ id: 991, type: 'c4', x: me.x + 1, y: me.y + 0.1, z: me.z, vx: 0, vy: 0, vz: 0, rest: true, stuck: true, t: 0, fuse: 1e9, by: me.id, team: me.team });
  const m = placeMine(S, G.w, me, 'clay', []);
  me.down = true; step(G, { [me.id]: idle(me) });
  ok(S.nades.some(n => n.id === 991), '倒れている間は残る');
  me.down = false;
  killActor(S, me, null, [], 'bullet', 'chest');
  ok(!S.nades.some(n => n.type === 'c4' && n.by === me.id), 'C4 は消えた');
  ok(!m || S.mines.includes(m), 'クレイモアは残る');
});
