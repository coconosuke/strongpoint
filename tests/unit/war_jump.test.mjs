import { test, ok, near } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';

function game(o = {}) { return createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false, ...o }); }
const inp = (a, o = {}) => ({ [a.id]: Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o) });

test('跳ぶ: 越える物がない所で乗り越えのボタン（jump 付き）→ 約 0.66m 跳んで同じ高さに降りる', () => {
  const G = game(), a = G.S.actors[0];
  for (let i = 0; i < 30; i++) step(G, inp(a));
  const y0 = a.y;
  const ev = step(G, inp(a, { act: [{ a: 'vault', jump: 1 }] }));
  ok(ev.some(e => e.e === 'jump' && e.id === a.id), '跳んだ合図');
  let top = a.y, n = 0, landed = false, air = false;
  for (; n < 120; n++) {
    const e = step(G, inp(a));
    top = Math.max(top, a.y);
    if (!a.ground) air = true;
    if (e.some(x => x.e === 'fall' && x.id === a.id && x.d === 0)) landed = true;
    if (air && a.ground) break;
  }
  ok(air, '宙に出る');
  ok(top - y0 > 0.55 && top - y0 < 0.8, `高さ ${(top - y0).toFixed(2)}m`);
  ok(n / 60 > 0.55 && n / 60 < 0.9, `宙にいる時間 ${(n / 60).toFixed(2)} 秒`);
  near(a.y, y0, 0.05, '同じ高さに降りる');
  ok(landed, '軽い着地の音');
  ok(a.hp === a.maxHp, '傷つかない');
});

test('跳ぶ: jump の付かない乗り越え（ボット）や、しゃがみ・宙では跳ばない', () => {
  const G = game(), a = G.S.actors[0];
  for (let i = 0; i < 30; i++) step(G, inp(a));
  const y0 = a.y;
  step(G, inp(a, { act: [{ a: 'vault' }] }));
  for (let i = 0; i < 10; i++) step(G, inp(a));
  near(a.y, y0, 0.01, 'jump なしは跳ばない');
  for (let i = 0; i < 40; i++) step(G, inp(a, { stance: 1 }));
  step(G, inp(a, { stance: 1, act: [{ a: 'vault', jump: 1 }] }));
  for (let i = 0; i < 10; i++) step(G, inp(a, { stance: 1 }));
  near(a.y, y0, 0.01, 'しゃがんでいると跳ばない');
  for (let i = 0; i < 40; i++) step(G, inp(a));
  step(G, inp(a, { act: [{ a: 'vault', jump: 1 }] }));
  for (let i = 0; i < 6; i++) step(G, inp(a));
  const y1 = a.y;
  step(G, inp(a, { act: [{ a: 'vault', jump: 1 }] }));
  step(G, inp(a));
  ok(a.y < y1 + 0.2 && !(a.vy > 3), '宙ではもう一度跳ばない');
});

test('跳ぶ: 走って跳ぶと勢いのまま前へ進み、宙では照準が広がる', () => {
  const G = game(), a = G.S.actors[0];
  for (let i = 0; i < 90; i++) step(G, inp(a, { mz: 1, sprint: true }));
  const sp = Math.hypot(a.vx, a.vz);
  step(G, inp(a, { mz: 1, sprint: true, act: [{ a: 'vault', jump: 1 }] }));
  for (let i = 0; i < 15; i++) step(G, inp(a, { mz: 1, sprint: true }));
  ok(!a.ground && Math.hypot(a.vx, a.vz) > sp * 0.8, `宙でも速さを保つ ${Math.hypot(a.vx, a.vz).toFixed(2)} / ${sp.toFixed(2)}`);
  ok((a.airT || 0) > 0.12, '宙にいる時間が数えられる（照準が広がる）');
});

test('反動の押さえ: 下へ引いた分（inp.rc 度）は反動の分から引き、0 より下にはしない', () => {
  const G = game({ rules: { guard: false } }), a = G.S.actors[0];
  for (let i = 0; i < 30; i++) step(G, inp(a, { ads: true }));
  for (let i = 0; i < 6; i++) step(G, inp(a, { ads: true, fire: true }));
  const rp = a.ws.rp;
  ok(rp > 0.3, `撃つと反動で上がる ${rp.toFixed(2)}°`);
  step(G, inp(a, { ads: true, fire: false, rc: rp * 0.5 }));
  ok(a.ws.rp < rp * 0.55, `押さえた分だけ下がる ${a.ws.rp.toFixed(2)}° < ${(rp * 0.55).toFixed(2)}°`);
  step(G, inp(a, { ads: true, rc: 50 }));
  ok(a.ws.rp === 0, '0 より下にはならない');
});

test('跳んでいる間は向きを急に変えられない（3.0 の予定: 一瞬止まる）', () => {
  // 前へ歩いて跳び、宙で後ろへ入れる → 0.15 秒後も前への速さが地面よりずっと残る
  const run = (jump) => {
    const G = game(), a = G.S.actors[0];
    for (let i = 0; i < 30; i++) step(G, inp(a));
    for (let i = 0; i < 40; i++) step(G, inp(a, { mz: 1 }));
    if (jump) { step(G, inp(a, { mz: 1, act: [{ a: 'vault', jump: 1 }] })); for (let i = 0; i < 8; i++) step(G, inp(a, { mz: 1 })); }
    for (let i = 0; i < 9; i++) step(G, inp(a, { mz: -1 }));
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    return { v: a.vx * fx + a.vz * fz, air: !a.ground };
  };
  const air = run(true), gnd = run(false);
  ok(air.air, '宙にいる');
  ok(air.v > gnd.v + 0.8, `宙では前への速さが残る ${air.v.toFixed(2)}（地面 ${gnd.v.toFixed(2)}）`);
});

// 12-10 18:56「登りの斜面でのジャンプでほぼ跳べない」: 坂を上りながら跳ぶと、足もとの坂から平らな所の半分以上は離れる
test('跳ぶ: 登りの坂（約 29°）を歩いて上りながら跳ぶと、坂から 0.3m 以上離れる', async () => {
  const { heightAt } = await import('../../src/war/world.js');
  const G = game(), a = G.S.actors[0], w = G.w;
  // 川の東の土手（切り下げた坂）で、物のない所
  let x0 = 0, z0 = 0;
  for (let z = 420; z < 560 && !x0; z += 5) {
    const s = w.riverS(z), x = w.riverX(z) + 16 * s;
    if (heightAt(w, x + 8, z) - heightAt(w, x, z) < 3) continue;
    if (w.boxes.some(b => b.alive && b.x1 > x - 2 && b.x0 < x + 12 && b.z1 > z - 2 && b.z0 < z + 2) || w.cyls.some(c => c.alive && c.x > x - 2 && c.x < x + 12 && Math.abs(c.z - z) < 2)) continue;
    x0 = x; z0 = z;
  }
  ok(x0 > 0, '坂が見つかる');
  a.x = x0; a.z = z0; a.y = heightAt(w, x0, z0); a.yaw = Math.PI / 2; a.vx = a.vz = 0;
  for (let i = 0; i < 25; i++) step(G, inp(a, { mz: 1, yaw: Math.PI / 2 }));
  ok(a.ground, '坂の上に立っている');
  step(G, inp(a, { mz: 1, yaw: Math.PI / 2, act: [{ a: 'vault', jump: 1 }] }));
  let clr = 0, air = 0;
  for (let n = 0; n < 90; n++) { step(G, inp(a, { mz: 1, yaw: Math.PI / 2 })); clr = Math.max(clr, a.y - heightAt(w, a.x, a.z)); if (!a.ground) air++; else if (air) break; }
  ok(clr > 0.3, `坂からの高さ ${clr.toFixed(2)}m`);
  ok(air / 60 > 0.3, `宙にいる時間 ${(air / 60).toFixed(2)} 秒`);
});
