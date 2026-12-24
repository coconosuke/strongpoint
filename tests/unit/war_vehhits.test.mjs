// 乗り物が物にぶつかった時（12-05 03:19「おなじ当たり方なのに破壊できたりできなかったりでつっかえたり弾かれたりする」・
//  12-10 12:12「戦車で同時に複数のオブジェクトにぶつかった時に一つしか壊れない」）と、テイクダウンできる相手の表示（12-07 15:16）
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { park } from '../lib/park.mjs';
import { heightAt, addBox, reindexBox, probeHits } from '../../src/war/world.js';
import { meleeTakeable } from '../../src/engine/combat.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);

// テストで置いた箱（マップの形は同じ所を使い回すので、次の準備の前に片づける。12-10: 川に水を流して平らな開けた所が減った）
const ADDED = [];
const VEHB = new Set(['m1', 't90', 'lav25', 'btr82', 'quad']);
// 戦車を開けた平らな所（前 30m に物がない）へ。運転席に自分
function tankSetup() {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 2 })); step(G, {});
  for (const b of ADDED.splice(0)) b.alive = false;
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, w = G.w, me = S.actors[0];
  for (const b of S.actors) if (b !== me) { b.alive = false; b.dead = true; b.x = -500; }
  const v = S.veh.find(q => q.type === (me.team === 0 ? 'm1' : 't90'));
  for (const q of S.veh) if (q !== v) q.z += 3000;
  // 開けた平らな所（升目に調べる。左右 8m・後ろ 10m・前 34m に物がなく、高さの差 0.5m まで）
  const R = S.m.rect;
  let x = 0, z = 0, found = false;
  for (let zz = R[1] + 60; zz < R[3] - 60 && !found; zz += 9) for (let xx = R[0] + 60; xx < R[2] - 60 && !found; xx += 9) {
    const h = [[-6, -8], [6, -8], [-6, 30], [6, 30], [0, 10], [0, 20]].map(([a, c]) => heightAt(w, xx + a, zz + c));
    if (Math.max(...h) - Math.min(...h) < 0.5 && !w.boxes.some(b => b.alive && b.x1 > xx - 8 && b.x0 < xx + 8 && b.z1 > zz - 10 && b.z0 < zz + 34) && !w.cyls.some(c => c.alive && Math.abs(c.x - xx) < 8 && c.z > zz - 10 && c.z < zz + 34)) { x = xx; z = zz; found = true; }
  }
  if (!found) throw new Error('開けた所がない');
  Object.assign(v, { x, z, y: heightAt(w, x, z), yaw: 0, spd: 0, lat: 0, spin: 0 });
  me.x = x + 3; me.z = z; me.y = heightAt(w, me.x, me.z); me.yaw = 0;
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn', id: v.id }] }) });
  return { G, S, w, me, v, x, z };
}
const crate = (w, x0, x1, z0, z1) => { const g = heightAt(w, (x0 + x1) / 2, (z0 + z1) / 2), b = addBox(w, { x0, x1, z0, z1, y0: g - 0.05, y1: g + 0.9, kind: 'crate' }); reindexBox(w, b); ADDED.push(b); return b; };

test('重なる物を全部集める: 円に重なる箱と円柱をすべて返す（押し出さない）', () => {
  const { w, x, z } = tankSetup();
  const a = crate(w, x - 1.2, x - 0.2, z + 20, z + 21), b = crate(w, x + 0.2, x + 1.2, z + 20, z + 21);
  const g = heightAt(w, x, z + 20), ids = [], cy = [];
  probeHits(w, x, z + 20.5, g + 0.2, g + 2, 1.6, ids, cy);
  ok(ids.includes(a.id) && ids.includes(b.id), '両方 ' + ids.join(','));
});

test('戦車が横に並んだ 2 つの木箱へ同時に当たると、どちらも壊れて止まらずに進む（3 回とも同じ）', () => {
  for (let k = 0; k < 3; k++) {
    const { G, w, me, v, x, z } = tankSetup();
    eq(me.veh && me.veh.seat, 0, '運転');
    const a = crate(w, x - 1.3, x - 0.15, z + 14, z + 15), b = crate(w, x + 0.15, x + 1.3, z + 14, z + 15);
    let vmax = 0;
    for (let i = 0; i < 60 * 6 && v.z < z + 22; i++) { step(G, { [me.id]: idle(me, { mz: 1 }) }); vmax = Math.max(vmax, v.spd); }
    ok(!a.alive && !b.alive, `${k + 1} 回目: 両方壊れた a=${a.alive} b=${b.alive}`);
    ok(v.z > z + 18, `${k + 1} 回目: 通り抜けた z+${(v.z - z).toFixed(1)}`);
  }
});

test('土のう（要る強さ 220）: 戦車（62t）が 5m/s ほどで正面から当てると崩れる', () => {
  // 正面: 戦車（62t）が 5m/s（P 310）で当たると崩れる
  {
    const { G, w, me, v, x, z } = tankSetup();
    const g = heightAt(w, x, z + 12), sb = addBox(w, { x0: x - 1.5, x1: x + 1.5, z0: z + 12, z1: z + 12.6, y0: g - 0.1, y1: g + 1.0, kind: 'sandbag' }); reindexBox(w, sb); ADDED.push(sb);
    for (let i = 0; i < 60 * 8 && v.z < z + 16; i++) step(G, { [me.id]: idle(me, { mz: 1 }) });
    ok(!sb.alive, '正面から当てると崩れる');
  }
});

test('テイクダウンできる相手: 後ろからなら返し、前からや味方なら返さない', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: true, per: 3 }); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, w = G.w, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team), mate = S.actors.find(b => b !== me && b.team === me.team);
  for (const b of S.actors) if (b !== me && b !== foe && b !== mate) { b.alive = false; b.dead = true; b.x = -500; }
  for (const q of S.veh || []) q.z += 3000;
  const x = 300, z = 600, y = heightAt(w, x, z);
  Object.assign(me, { x, z, y, yaw: Math.PI / 2, pitch: -0.05, vx: 0, vz: 0, spawnProt: 0 }); me.inv.mel = 'knife';
  const put = (b, yaw) => Object.assign(b, { alive: true, dead: false, down: false, hp: 100, x: x + 1.1, z, y: heightAt(w, x + 1.1, z), yaw, st: 0, spawnProt: 0 });
  mate.x = -500;
  put(foe, Math.PI / 2); step(G, {}); me.x = x; me.z = z;
  ok(meleeTakeable(S, w, me) === foe, '背中を見せている敵');
  put(foe, -Math.PI / 2); step(G, {}); me.x = x; me.z = z;
  ok(meleeTakeable(S, w, me) === null, '向かい合った敵は返さない');
  foe.x = -500; put(mate, Math.PI / 2); step(G, {}); me.x = x; me.z = z;
  ok(meleeTakeable(S, w, me) === null, '味方は返さない');
});

// 12-11 00:15「乗り物オブジェクトにあったときに角度次第で弾かれてやや横滑りみたいになる。現実的な物理反応にして」:
//  車を壁に斜め（壁から 30°）に当てると、角で受けた衝撃で車は壁に沿う向きへ回り、こすった分だけ遅くなって壁ぞいに進む（横すべりは残らない）
test('LUV を 15m/s で壁へ 30° で当てると、壁に沿う向きへ回り・遅くなり・横すべりが残らない（壁は抜けない）', () => {
  const { G, S, w, me, v, x, z } = tankSetup();
  // 戦車をどけて LUV に乗る
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) }); for (let i = 0; i < 10; i++) step(G, {});
  v.z += 3000;
  const h = S.veh.find(q => q.type === 'humvee' || q.type === 'humvee_m2') || S.veh.find(q => !VEHB.has(q.type));
  const g = heightAt(w, x, z + 16), wall = addBox(w, { x0: x - 30, x1: x + 30, z0: z + 16, z1: z + 17, y0: g - 0.2, y1: g + 3, kind: 'container', mat: 6 }); reindexBox(w, wall); ADDED.push(wall);
  const yaw0 = Math.PI / 2 - Math.PI / 6; // 壁（x にそう）から 30°
  Object.assign(h, { x: x - 10, z: z + 10, y: heightAt(w, x - 10, z + 10), yaw: yaw0, spd: 0, lat: 0, spin: 0, vy: 0, dead: false });
  me.x = h.x + 3; me.z = h.z; me.y = heightAt(w, me.x, me.z);
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn', id: h.id }] }) });
  h.spd = 15; h.yaw = yaw0;
  ok(me.veh && me.veh.id === h.id, '運転席 ' + JSON.stringify(me.veh));
  let hitT = -1, maxZ = -1e9, ev0 = null;
  for (let i = 0; i < 60 * 3; i++) {
    const ev = step(G, { [me.id]: idle(me, { mz: 0 }) }); // アクセルは離す（転がる）
    const e = ev.find(q => q.e === 'vehHit' && q.v === h.id); if (e && hitT < 0) { hitT = i; ev0 = e; }
    maxZ = Math.max(maxZ, h.z);
    if (hitT >= 0 && i > hitT + 40) break;
  }
  ok(hitT >= 0, 'ぶつかった');
  ok(ev0 && ev0.mat === 6 && Math.abs(ev0.nz + 1) < 0.2 && ev0.k > 4 && ev0.k < 10, `当たりの合図（材質・面の向き・強さ）${JSON.stringify(ev0)}`);
  ok(maxZ < z + 16 - 0.9, `壁を抜けない（車の中心の最大 z ${(maxZ - z).toFixed(2)}）`);
  const turned = Math.abs(Math.atan2(Math.sin(h.yaw - Math.PI / 2), Math.cos(h.yaw - Math.PI / 2)));
  ok(turned < 0.2, `壁に沿う向きへ回った（壁との角 ${(turned * 180 / Math.PI).toFixed(0)}°）`);
  ok(Math.abs(h.lat) < 1.0, `横すべりが残らない（横の速さ ${h.lat.toFixed(2)}）`);
  ok(h.spd > 4 && h.spd < 13.5, `こすって遅くなったが、壁ぞいに進む（${h.spd.toFixed(1)}m/s）`);
});
