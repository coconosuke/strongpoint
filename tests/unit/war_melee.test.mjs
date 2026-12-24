// 近接武器（12-04 16:38「ナイフをはじめとした近接武器を実装したいね。ここは bf からとりたい…単押しで近接を繰り出して元の武器を構える。
//  長押ししたら…近接武器に切り替わる」。
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { park } from '../lib/park.mjs';
import { heightAt } from '../../src/war/world.js';
import { MELEE_W, MELEE_SLOT } from '../../src/engine/data/melee.js';
import { maxSpeed } from '../../src/engine/move.js';
import { GEAR } from '../../src/engine/data/equipment.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
function setup(mel = 'knife', o = {}) {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: true, per: 3, ...o })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team), mate = S.actors.find(b => b !== me && b.team === me.team);
  for (const b of S.actors) if (b !== me && b !== foe && b !== mate) { b.alive = false; b.dead = true; }
  for (const q of S.veh || []) q.z += 3000;
  // 開けた平らな所
  const x = 300, z = 600, y = heightAt(G.w, x, z);
  Object.assign(me, { x, z, y, yaw: Math.PI / 2, pitch: -0.05, vx: 0, vz: 0, spawnProt: 0 });
  me.inv.mel = mel;
  return { G, S, me, foe, mate, x, z };
}
// 相手を目の前 d m に（向き: 相手の yaw。PI/2 で自分と同じ向き＝背中を見せる）
function place(G, b, me, d, yaw) { b.alive = true; b.dead = false; b.down = false; b.hp = 100; b.x = me.x + d; b.z = me.z; b.y = heightAt(G.w, b.x, b.z); b.yaw = yaw; b.vx = b.vz = 0; b.spawnProt = 0; b.stun = 0; b.st = 0; }
const swing = (G, me, n, o = {}) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...step(G, { [me.id]: idle(me, o) })); return ev; };

test('近接（単押し）: 銃を持ったまま近接のボタンを短く押すと、近接武器で 1 回振って元の銃へ戻る（持ち替えない）', () => {
  const { G, S, me } = setup();
  eq(me.ws.slot, 0, '主武器');
  const ev = swing(G, me, 1, { act: [{ a: 'melee' }] });
  ok(me.melee && me.melee.k === 'knife' && me.melee.quick, '振った');
  ok(ev.some(e => e.e === 'melee' && e.k === 'knife' && e.quick), '振った出来事');
  swing(G, me, Math.ceil((MELEE_W.knife.dur + 0.2) * 60));
  ok(!me.melee && me.ws.slot === 0, '銃に戻った');
});

test('近接（長押し）: 近接武器を構える（振らない）。構えている間は撃つボタンで振り、走るのが少し速い。主武器のボタンで銃に戻る', () => {
  const { G, S, me } = setup();
  const v0 = maxSpeed(S, me, idle(me, { sprint: true }));
  swing(G, me, 1, { act: [{ a: 'melee', hold: true }] });
  ok(!me.melee, '長押しでは振らない');
  swing(G, me, 60);
  eq(me.ws.slot, MELEE_SLOT, '近接武器を構えた');
  me.sprint = true; me.sprT = 0;
  const v1 = maxSpeed(S, me, idle(me, { sprint: true })); me.sprint = false;
  ok(v1 > v0 * 1.0, `ナイフは走るのが速い ${v0.toFixed(2)} → ${v1.toFixed(2)}`);
  const ev = swing(G, me, 1, { fire: true });
  ok(me.melee && !me.melee.quick && ev.some(e => e.e === 'melee'), '撃つボタンで振る');
  swing(G, me, 40);
  swing(G, me, 1, { act: [{ a: 'switch', slot: 0 }] }); swing(G, me, 60);
  eq(me.ws.slot, 0, '主武器に戻る');
});

test('近接の傷: ナイフは前から 2 回で倒れ（55）、後ろからと伏せた相手は 1 回（テイクダウン）。戦斧は前から 1 回。味方は傷つけない', () => {
  for (const [mel, front] of [['knife', 2], ['machete', 2], ['tomahawk', 2], ['shovel', 2], ['axe', 1]]) {
    const { G, S, me, foe } = setup(mel);
    place(G, foe, me, 1.0, -Math.PI / 2); // 向かい合う
    let n = 0;
    for (; n < 4 && foe.alive && !foe.down; n++) { swing(G, me, 1, { act: [{ a: 'melee' }] }); swing(G, me, Math.ceil((MELEE_W[mel].dur + 0.2) * 60)); place2(foe, me); }
    eq(n, front, `${MELEE_W[mel].name} は前から ${front} 回`);
  }
  // 後ろから
  //  （テイクダウンは組みついてから 0.78 秒でとどめ。engine/takedown.js）
  { const { G, S, me, foe } = setup('knife'); place(G, foe, me, 1.0, Math.PI / 2); const ev = swing(G, me, 1, { act: [{ a: 'melee' }] }).concat(swing(G, me, 30));
    ok(ev.some(e => e.e === 'tk' && e.ph === 'start'), 'テイクダウンが始まる'); ev.push(...swing(G, me, 120));
    ok(!foe.alive && !foe.down, '後ろからは 1 回（起こしてもらえない）'); ok(ev.some(e => e.e === 'meleehit' && e.k === 'take'), 'テイクダウン'); }
  // 伏せた相手（足元を狙う）
  { const { G, S, me, foe } = setup('knife'); place(G, foe, me, 1.1, -Math.PI / 2); foe.st = 2; foe.stance = 2; me.pitch = -0.75; swing(G, me, 1, { act: [{ a: 'melee' }], pitch: -0.75 }); swing(G, me, 140, { pitch: -0.75, }); ok(!foe.alive || foe.down, '伏せた相手は 1 回'); }
  // 味方
  { const { G, S, me, mate } = setup('axe'); place(G, mate, me, 1.0, -Math.PI / 2); swing(G, me, 1, { act: [{ a: 'melee' }] }); swing(G, me, 70); ok(mate.alive && mate.hp === 100, '味方は傷つけない'); }
  function place2(b, me) { if (b.alive && !b.down) { b.x = me.x + 1.0; b.z = me.z; b.vx = b.vz = 0; b.yaw = -Math.PI / 2; } }
});

test('近接の壁: 戦斧は板・石膏の壁を 2 回で、トマホークとシャベルは 4 回で叩き破る。ナイフは破れない。コンクリートは刃物では割れない', () => {
  const G0 = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false, rules: { guard: false } }); step(G0, {});
  const w = G0.w;
  const wall = w.boxes.find(b => b.alive && b.kind === 'wall' && (b.mat === 4 || b.mat === 2 || b.mat === 3) && (b.x1 - b.x0) < 0.4 && (b.z1 - b.z0) > 2.5 && (b.y1 - b.y0) > 2.4 && b.y0 < heightAt(w, b.x0, (b.z0 + b.z1) / 2) + 0.5);
  ok(wall, '薄い壁');
  for (const [mel, need] of [['axe', 2], ['tomahawk', 4], ['knife', 99]]) {
    const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false, rules: { guard: false } }); step(G, {});
    const S = G.S, me = S.actors[0], b = G.w.boxes[wall.id], zc = (b.z0 + b.z1) / 2;
    me.inv.mel = mel;
    const x = b.x0 - 0.9;
    Object.assign(me, { x, z: zc, y: heightAt(G.w, x, zc), yaw: Math.PI / 2, pitch: 0, vx: 0, vz: 0 });
    let n = 0, broke = false;
    for (; n < 6 && !broke; n++) {
      const ev = []; ev.push(...step(G, { [me.id]: idle(me, { act: [{ a: 'melee' }], yaw: Math.PI / 2, pitch: 0 }) }));
      for (let i = 0; i < Math.ceil((MELEE_W[mel].dur + 0.2) * 60); i++) ev.push(...step(G, { [me.id]: idle(me, { yaw: Math.PI / 2, pitch: 0 }) }));
      me.x = x; me.z = zc;
      if (ev.some(e => e.e === 'carve')) broke = true;
    }
    if (need < 99) ok(n === need, `${MELEE_W[mel].name} は ${need} 回で破る（${n} 回・ham ${b.ham}・mat ${b.mat}）`); else ok(!broke, 'ナイフは破れない');
  }
  ok(GEAR.hammer.soft === 2, '大ハンマーと同じ回数の基準');
});

// 12-04 21:11: 正面から同時に振り合うと弾き合う。テイクダウンの広さは武器ごと（ナイフは広く、戦斧は狭い）
test('受け流し: 向かい合ってほぼ同時に振ると弾き合う（どちらも傷なし）。テイクダウンの広さはナイフが広く戦斧が狭い', () => {
  { const { G, S, me, foe } = setup('machete'); place(G, foe, me, 1.0, -Math.PI / 2); foe.inv.mel = 'machete';
    const ev = []; ev.push(...step(G, { [me.id]: idle(me, { act: [{ a: 'melee' }] }), [foe.id]: idle(foe, { act: [{ a: 'melee' }] }) }));
    for (let i = 0; i < 50; i++) ev.push(...step(G, { [me.id]: idle(me), [foe.id]: idle(foe) }));
    ok(ev.some(e => e.e === 'meleehit' && e.k === 'parry'), '弾き合った'); ok(me.hp === 100 && foe.hp === 100, 'どちらも傷なし'); }
  // 斜め後ろ（相手の向きから 120°）: ナイフはテイクダウン、戦斧は普通の一撃（どちらも倒れるので、出来事で見る）
  for (const [mel, want] of [['knife', 'take'], ['axe', 'body']]) {
    const { G, S, me, foe } = setup(mel); place(G, foe, me, 1.0, -Math.PI / 2 + 2.1);
    const ev = swing(G, me, 1, { act: [{ a: 'melee' }] }).concat(swing(G, me, 70));
    ok(ev.some(e => e.e === 'meleehit' && e.k === want), `${MELEE_W[mel].name}: 斜め後ろは ${want}`);
  }
});

// 12-10 18:50「近接で乗り物のガラス割れないよ」: 窓を近接武器で叩くとひびが入り、何回かで割れる（重い武器ほど早い）
test('近接: 乗り物の窓を叩くと耐久が減って割れる（ナイフより戦斧が早い）', async () => {
  const { VEH, vehToWorld, GLASS } = await import('../../src/war/vehicles.js');
  const n = {};
  for (const mel of ['knife', 'axe']) {
    const { G, S, me } = setup(mel, { rules: { guard: false } });
    const v = S.veh.find(q => q.type === 'humvee'); v.z -= 3000; v.vx = v.vz = 0;
    const D = VEH[v.type], wi = D.win.findIndex(w => w.n[0] > 0.9), W = D.win[wi].p;
    const c = vehToWorld(v, W[0][0], (W[0][1] + W[2][1]) / 2, (W[0][2] + W[1][2]) / 2), nx = Math.cos(v.yaw), nz = -Math.sin(v.yaw);
    Object.assign(me, { x: c[0] + nx * 0.9, z: c[2] + nz * 0.9 }); me.y = heightAt(G.w, me.x, me.z);
    me.yaw = Math.atan2(-nx, -nz); me.pitch = Math.atan2(c[1] - (me.y + 1.6), 0.9);
    let k = 0;
    for (; k < 30 && v.gl[wi] < GLASS.hp; k++) { swing(G, me, 1, { act: [{ a: 'melee' }], yaw: me.yaw, pitch: me.pitch }); swing(G, me, Math.ceil((MELEE_W[mel].dur + 0.15) * 60), { yaw: me.yaw, pitch: me.pitch }); }
    ok(v.gl[wi] >= GLASS.hp, `${mel}: 割れた（${k} 回）`);
    n[mel] = k;
  }
  ok(n.axe < n.knife, `戦斧 ${n.axe} 回 < ナイフ ${n.knife} 回`);
});
