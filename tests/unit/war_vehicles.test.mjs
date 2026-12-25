// 乗り物（12-04「各種乗り物、ビークルの実装もね」）第 1 段: LUV・AMV
//  置き場・乗る・運転（加速・曲がる・ブレーキ・壁）・席・降りる・弾と爆発・壊れて出直し・はねる・座った体
import { test, ok, eq } from '../lib/t.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { park } from '../lib/park.mjs';
import { kindView, slotState } from '../../src/war/garage.js';
import { vehSpawnOK, canSpawnOn } from '../../src/engine/modes/war.js';
import { placeAmmo } from '../../src/engine/ammobox.js';
import { throwNade } from '../../src/engine/nades.js';
import { M } from '../../src/engine/data/materials.js';
import { VEH, VDMG, MOUNTS, SHELL, MAIN, ARMOR, vehFits, vehById, rayVeh, bulletVeh, covered, seatView, ABANDON_T, GLASS, BASE_IDLE, takeVeh, vehToWorld, armorK, glassHit, BAR, wheelOf, WHEEL_TURN, crash, vehExit, glassDmgOf, winUV, RIDER } from '../../src/war/vehicles.js';
import { warGun } from '../../src/war/guns.js';
import { heightAt } from '../../src/war/world.js';
import { restoreWorld } from '../../src/war/destruct.js';
import { computePose, NBONE } from '../../src/engine/pose.js';
import { vaultPlan } from '../../src/engine/move.js';
import { poseInput, eyeOf } from '../../src/engine/combat.js';

const DEG = 180 / Math.PI;
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
function game(o = {}) {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: true, per: 3, ...o })); step(G, {});
  // ボットも入力で動かす（ai を外し、人として入力を渡す）
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  return G;
}
const side = (v, d) => [v.x + Math.cos(v.yaw) * d, v.z - Math.sin(v.yaw) * d]; // 車の左（+x）へ d
function putBy(G, a, v, d = 1.9) { const [x, z] = side(v, d); a.x = x; a.z = z; a.y = heightAt(G.w, x, z); a.vx = a.vz = 0; }
const run = (G, n, inp) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...step(G, inp())); return ev; };

test('置き場（12-24 から枠）: 始まった時は 0 台で、枠の数が 小 2・中 6・大 7。全部の枠を出すと、コンクエストの本陣の後ろ。車は道の上（小 1・中 2（機関銃 1）・大 3（機関銃 1））、バギーは路肩（小 1・中 2・大 2）。戦場の向き・平ら・めり込まない。ドミネーション・TDM はなし', () => {
  const want = { small: { car: 1, armed: 0, apc: 0, tank: 0, quad: 1 }, medium: { car: 1, armed: 1, apc: 1, tank: 1, quad: 2 }, large: { car: 2, armed: 1, apc: 1, tank: 1, quad: 2 } };
  for (const size of ['small', 'medium', 'large']) {
    const G = createGame({ map: 'riverbend', mode: 'war', size, seed: 3, bots: false }); const S = G.S;
    eq(S.veh.length, 0, `${size}: 始まった時は 0 台`);
    for (let t = 0; t < 2; t++) for (const [k, n] of Object.entries(want[size])) eq(S.m.gar[t].filter(g => g.k === k).length, n, `${size} チーム${t} の枠 ${k}`);
    park(G);
    for (let t = 0; t < 2; t++) {
      const L = S.veh.filter(v => v.team === t);
      const car = t === 0 ? 'humvee' : 'tigr', armed = t === 0 ? 'humvee_m2' : 'tigr_mg';
      eq(L.filter(v => v.type === car).length, want[size].car, `${size} チーム${t} 車`);
      eq(L.filter(v => v.type === armed).length, want[size].armed, `${size} チーム${t} 機関銃の車`);
      eq(L.filter(v => v.type === 'quad').length, want[size].quad, `${size} チーム${t} バギー`);
      eq(L.filter(v => v.type === (t === 0 ? 'lav25' : 'btr82')).length, want[size].apc, `${size} チーム${t} 装甲車`);
      eq(L.filter(v => v.type === (t === 0 ? 'm1' : 't90')).length, want[size].tank, `${size} チーム${t} 戦車`);
      const [hx, hz] = S.m.hq[t], ex = S.m.hq[1 - t][0];
      for (const v of L) {
        const q = v.type === 'quad';
        ok(Math.sign(Math.sin(v.yaw)) === Math.sign(ex - hx), `${size}: 戦場の向き yaw=${(v.yaw * DEG).toFixed(0)}`);
        ok(Math.abs(v.x - hx) > 8 && Math.abs(v.x - hx) < 56 && Math.abs(v.z - hz) < (q ? 7 : 4), `${size} ${v.type}: 本陣の後ろ (${v.x.toFixed(0)},${v.z.toFixed(0)})`);
        if (q) ok(Math.abs(v.z - hz) > 5, 'バギーは路肩'); else ok(Math.abs(v.z - hz) < 3, '車は道の上');
        ok(Math.sign(hx - v.x) === Math.sign(ex - hx), `${size}: 戦場と反対の側`);
        ok(Math.abs(v.pitch) < 8 / DEG && Math.abs(v.roll) < 8 / DEG, `${size}: 平ら p=${(v.pitch * DEG).toFixed(1)} r=${(v.roll * DEG).toFixed(1)}`);
        ok(vehFits({ ...S, veh: S.veh.filter(u => u !== v) }, G.w, v.type, v.x, v.z, v.yaw, { people: false }), `${size}: めり込まない`);
      }
    }
  }
  for (const wmode of ['domination', 'tdm']) { const G = createGame({ map: 'riverbend', mode: 'war', wmode, seed: 3, bots: false }); ok(!(G.S.veh || []).length, wmode + ' は乗り物なし'); }
});

test('乗る: 近くで押すと運転席、次の人は空いた席（乗る口が近い席）。敵の車・遠い車には乗れない', () => {
  const G = game(), S = G.S, me = S.actors[0], mate = S.actors.find(b => b !== me && b.team === me.team), foe = S.actors.find(b => b.team !== me.team);
  const v = S.veh.find(q => q.team === me.team), e = S.veh.find(q => q.team !== me.team);
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.id === v.id && me.veh.seat === 0, '運転席 ' + JSON.stringify(me.veh)); eq(v.seats[0], me.id);
  ok(Math.hypot(me.x - v.x, me.z - v.z) < 1.5 && me.y > v.y + 0.4, '体は席の上');
  putBy(G, mate, v, -1.9); step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehIn' }] }) });
  ok(mate.veh && mate.veh.seat === 1, '右から乗ると助手席 ' + JSON.stringify(mate.veh));
  putBy(G, foe, e, 1.9); step(G, { [foe.id]: idle(foe, { act: [{ a: 'vehIn', id: v.id }] }) });
  ok(!foe.veh || foe.veh.id !== v.id, '敵の車には乗れない');
  const far = S.actors.find(b => b !== me && b !== mate && b.team === me.team);
  putBy(G, far, v, 6); step(G, { [far.id]: idle(far, { act: [{ a: 'vehIn' }] }) });
  ok(!far.veh, '6m 先からは乗れない');
});

test('運転: アクセルで 5 秒に 40〜80km/h。右へ切ると右へ曲がる（速いほど大回り）。ブレーキで止まり、下がる速さは 25km/h まで', () => {
  const G = game(), S = G.S, me = S.actors[0], v = S.veh.find(q => q.team === me.team), D = VEH[v.type];
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  run(G, 300, () => ({ [me.id]: idle(me, { mz: 1 }) }));
  ok(v.spd * 3.6 > 40 && v.spd * 3.6 < 80, '5 秒で ' + (v.spd * 3.6).toFixed(0) + 'km/h');
  ok(v.spd <= D.vmax + 0.01, '最高速度まで');
  // 右（mx>0）: 体の右 = (-cos yaw, sin yaw) の方へ曲がる
  const y0 = v.yaw, x0 = v.x, z0 = v.z, rx = -Math.cos(y0), rz = Math.sin(y0);
  run(G, 50, () => ({ [me.id]: idle(me, { mz: 0.3, mx: 1 }) }));
  ok(v.yaw < y0 - 0.15, `右へ向きが変わる ${((v.yaw - y0) * DEG).toFixed(0)}°`);
  ok((v.x - x0) * rx + (v.z - z0) * rz > 0.5, '右へずれた');
  // ブレーキ
  let t = 0; for (; t < 300 && v.spd > 0.05; t++) step(G, { [me.id]: idle(me, { mz: -1 }) });
  ok(t < 240, 'ブレーキで 4 秒以内に止まる ' + (t / 60).toFixed(1) + '秒');
  run(G, 360, () => ({ [me.id]: idle(me, { mz: -1 }) }));
  ok(v.spd < -2 && v.spd >= -D.vrev - 0.01, '下がる ' + (v.spd * 3.6).toFixed(0) + 'km/h');
  // 放すと止まる（坂でも止まったまま）
  run(G, 240, () => ({ [me.id]: idle(me) }));
  ok(Math.abs(v.spd) < 0.05, '放すと止まる ' + v.spd.toFixed(2));
  const px = v.x; run(G, 120, () => ({ [me.id]: idle(me) })); ok(Math.abs(v.x - px) < 0.05, '止まったまま');
  // 運転している人は車と一緒に動く
  ok(Math.hypot(me.x - v.x, me.z - v.z) < 1.5, '運転席の人は車の中');
});

test('壁: ぶつかると止まり、すり抜けない。速くぶつかると車が傷む（音の出来事 vehHit）', () => {
  const G = game(), S = G.S, me = S.actors[0], v = S.veh.find(q => q.team === me.team);
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  // 本陣のコンテナ（本陣の +12, +8）へ向ける
  const [hx, hz] = S.m.hq[me.team], tw = Math.sign(S.m.hq[1 - me.team][0] - hx);
  const cx = hx + 12 * tw, cz = hz + 8;
  v.x = cx - 14 * tw; v.z = cz; v.yaw = Math.atan2(tw, 0); v.spd = 0;
  const ev = run(G, 300, () => ({ [me.id]: idle(me, { mz: 1 }) }));
  ok(ev.some(e => e.e === 'vehHit' && e.k > 5), 'ぶつかった ' + JSON.stringify(ev.filter(e => e.e === 'vehHit').slice(0, 1)));
  ok((cx - v.x) * tw > VEH[v.type].L / 2 + 1.5, `コンテナの手前で止まる x=${v.x.toFixed(1)} コンテナ ${cx}`);
  ok(v.hp < v.hp0, '傷んだ ' + v.hp.toFixed(0));
  ok(v.hp > 0, '1 回では壊れない');
});

test('席を替える・降りる: 席のボタンで空いた次の席。降りると車の横の地面に立つ（車にめり込まない）', () => {
  const G = game(), S = G.S, me = S.actors[0], v = S.veh.find(q => q.team === me.team), D = VEH[v.type];
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehSeat' }] }) }); eq(me.veh.seat, 1, '助手席へ'); eq(v.seats[0], null, '運転席は空く');
  for (let k = 0; k < 3; k++) step(G, { [me.id]: idle(me, { act: [{ a: 'vehSeat' }] }) });
  eq(me.veh.seat, 4, '荷台の左'); eq(me.seatK, 3, '撃てる席');
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  ok(!me.veh, '降りた');
  const dx = me.x - v.x, dz = me.z - v.z, lz = dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw), lx = dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw);
  ok(Math.abs(lx) > D.W / 2 + 0.2 || Math.abs(lz) > D.L / 2 + 0.2, `車の外 (${lx.toFixed(2)}, ${lz.toFixed(2)})`);
  ok(Math.abs(me.y - heightAt(G.w, me.x, me.z)) < 0.3, '地面に立つ');
  // 降りたあと歩ける
  const x0 = me.x, z0 = me.z; run(G, 60, () => ({ [me.id]: idle(me, { mz: 1 }) })); ok(Math.hypot(me.x - x0, me.z - z0) > 2, '歩ける');
});

test('車の中でできないこと: 運転席で撃つ・乗り越え・近接は効かない（降りる・席・印はできる）。荷台では撃てる', () => {
  const G = game({ rules: { guard: false } }), S = G.S, me = S.actors[0], v = S.veh.find(q => q.team === me.team);
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  for (let i = 0; i < 60; i++) step(G, { [me.id]: idle(me) });
  const n0 = me.ws.shots || 0, b0 = S.bullets.length;
  const ev = run(G, 30, () => ({ [me.id]: idle(me, { fire: true, act: [{ a: 'vault' }, { a: 'melee' }] }) }));
  ok(!ev.some(e => e.e === 'shot' && e.id === me.id), '運転席では撃てない');
  ok(!me.vault, '乗り越えない');
  ok(me.veh, 'まだ乗っている');
  for (let k = 0; k < 4; k++) step(G, { [me.id]: idle(me, { act: [{ a: 'vehSeat' }] }) });
  eq(me.seatK, 3, '荷台');
  for (let i = 0; i < 40; i++) step(G, { [me.id]: idle(me) });
  const ev2 = run(G, 20, () => ({ [me.id]: idle(me, { fire: true, yaw: v.yaw + Math.PI, pitch: 0 }) }));
  ok(ev2.some(e => e.e === 'shot' && e.id === me.id), '荷台では撃てる');
  // 荷台の向き: 後ろ向きの左右 110° まで（前へは向けない）
  step(G, { [me.id]: idle(me, { yaw: v.yaw, pitch: 0 }) });
  const d = Math.abs(Math.atan2(Math.sin(me.yaw - (v.yaw + Math.PI)), Math.cos(me.yaw - (v.yaw + Math.PI))));
  ok(d <= 110 / DEG + 1e-6, '前へは向けない ' + (d * DEG).toFixed(0));
  void n0; void b0;
});

test('弾: 車の中の人は車体と防弾ガラスで守られる（車が少し傷む）。荷台の人には当たる', async () => {
  const G = game({ rules: { guard: false } }), S = G.S, me = S.actors[0], mate = S.actors.find(b => b !== me && b.team === me.team), foe = S.actors.find(b => b.team !== me.team);
  const v = S.veh.find(q => q.team === me.team);
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  putBy(G, mate, v, -1.9); step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehIn', seat: 5 }] }) });
  eq(mate.veh && mate.veh.seat, 5, '荷台の右');
  for (const b of S.actors) if (b !== me && b !== mate && b !== foe) { b.alive = false; b.dead = true; }
  // 敵の銃を決める（前は兵科しだいで、散弾銃や拳銃弾の銃になると車体を外した）
  { const { classLoadout } = await import('../../src/war/classes.js'), { makeInventory } = await import('../../src/engine/actor.js'); foe.inv = makeInventory(classLoadout('assault', 'm4a1')); foe.warCls = 'assault'; foe.ws.slot = 0; }
  // 車の左 15m から運転席の窓の下ぎわを狙う（弾の散りで、窓と車体の両方に当たる）
  const [fx, fz] = side(v, 15); foe.x = fx; foe.z = fz; foe.y = heightAt(G.w, fx, fz);
  for (let i = 0; i < 60; i++) step(G, { [foe.id]: idle(foe) });
  const aim = (a, h = 1.25) => { const [ex, ey, ez] = eyeOf(S, foe), tx = a.x, ty = a.y + h, tz = a.z; return { yaw: Math.atan2(tx - ex, tz - ez), pitch: Math.atan2(ty - ey, Math.hypot(tx - ex, tz - ez)) }; };
  const hp0 = me.hp, vh0 = v.hp;
  let ev = []; for (let i = 0; i < 40; i++) { const q = aim(me, 0.95); foe.yaw = q.yaw; foe.pitch = q.pitch; ev.push(...step(G, { [foe.id]: idle(foe, { ...q, fire: i % 6 < 3, ads: true }) })); }
  ok(ev.some(e => e.e === 'shot' && e.id === foe.id), '撃った');
  ok(ev.some(e => e.e === 'imp' && e.k === 'veh'), '車体に当たった');
  eq(me.hp, hp0, '運転している人は無傷');
  ok(v.hp < vh0 && v.hp > vh0 - 30, `車は少し傷む ${(vh0 - v.hp).toFixed(1)}`);
  // 荷台の人を狙う（車の右から）
  const [gx, gz] = side(v, -15); foe.x = gx; foe.z = gz; foe.y = heightAt(G.w, gx, gz);
  const wi = foe.inv.w[foe.ws.slot]; wi.mag = wi.cap; foe.ws.st = 'ready'; foe.ws.t = 0;
  // 反動が戻るまで待つ
  for (let i = 0; i < 90; i++) { const q = aim(mate, 0.95); foe.yaw = q.yaw; foe.pitch = q.pitch; step(G, { [foe.id]: idle(foe, { ...q, ads: true }) }); }
  const mh = mate.hp; ev = [];
  for (let i = 0; i < 60 && mate.alive && !mate.down && mate.hp === mh; i++) { const q = aim(mate, 0.95); foe.yaw = q.yaw; foe.pitch = q.pitch; ev.push(...step(G, { [foe.id]: idle(foe, { ...q, fire: i % 6 < 3, ads: true }) })); }
  ok(mate.hp < mh || mate.down || !mate.alive, '荷台の人には当たる hp=' + mate.hp);
  ok(rayVeh(S, foe.x, foe.y + 1.55, foe.z, 0, -1, 0, 3) == null, '（下向きの線は当たらない）');
});

test('爆発: RPG（車体の真上で 620）2 発で壊れる。中の人も助からない（車ごと撃破）。残骸は燃えて 25 秒で消える。待ち時間の間は選べず、過ぎると選べる。だれも選ばなければ現れず、選んで出撃すると本陣の置き場に新しい車で出る', () => {
  const G = game({ rules: { guard: false } }), S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team), v = S.veh.find(q => q.team === me.team);
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  const home = { ...v.home }, id = v.id;
  const boom = () => { S.blasts.push({ x: v.x, y: v.y + 1.3, z: v.z, r: 4.5, dmg: 140, fall: 1.2, kind: 'rpg', by: foe.id, t: 0 }); return run(G, 2, () => ({ [me.id]: idle(me) })); };
  let ev = boom();
  ok(ev.some(e => e.e === 'vehDmg' && e.by === foe.id && e.d > 500), '1 発で 5 割以上 ' + JSON.stringify(ev.filter(e => e.e === 'vehDmg')));
  ok(me.alive && me.hp === me.maxHp, '中の人は無事（車が守る）');
  ok(!v.dead, '1 発では壊れない');
  ev = boom();
  ok(v.dead, '2 発で壊れる');
  ok(ev.some(e => e.e === 'vehBoom' && e.by === foe.id), '壊した人');
  ok(!me.alive && ev.some(e => e.e === 'kill' && e.id === me.id && e.kind === 'vehboom' && e.by === foe.id), '中の人も倒れる（車ごと）');
  ok(!me.veh, '席から外れる');
  run(G, Math.round(26 / S.dt), () => ({}));
  ok(!vehById(S, id), '残骸は消えた');
  const there = () => S.veh.some(q => q.team === me.team && q.type === v.type), view = () => kindView(S, me.team, 'car'), go = () => ({ [me.id]: idle(me, { act: [{ a: 'warDeploy', at: 'gar:car' }] }) });
  ok(!there() && view().n === 0 && Math.abs(view().wait - (VEH[v.type].respawn - 26)) <= 1, `待っている間は選べない（あと ${view().wait} 秒）`);
  { const e2 = step(G, go()); step(G, {}); ok(e2.concat(step(G, {})).some(e => e.e === 'deployCancel' && e.why === 'veh') || !me.deployAt, '待っている枠では出撃できない'); ok(!me.alive && !there(), '出ていない'); }
  run(G, Math.round((VEH[v.type].respawn - 26 + 1) / S.dt), () => ({}));
  ok(!there() && view().n === 1, 'だれも選ばなければ、待ち時間が過ぎても現れない（選べるだけ）');
  step(G, go()); run(G, 10, () => ({}));
  const nv = S.veh.find(q => q.team === me.team && q.type === v.type);
  ok(me.alive && me.veh && nv && me.veh.id === nv.id && me.veh.seat === 0, '選んで出撃すると、運転席に乗って出る');
  ok(Math.hypot(nv.x - home.x, nv.z - home.z) < 0.5 && nv.hp === nv.hp0, '本陣の置き場に、傷のない新しい車');
  ok(VDMG.rpg * 2 >= VEH.humvee.hp && VDMG.rpg < VEH.humvee.hp, 'RPG 2 発（1 発では壊れない）');
});

test('はねる: 速い車の前の敵は倒れる（運転した人の手柄）。味方は押しのけるだけ', () => {
  const G = game({ rules: { guard: false } }), S = G.S, me = S.actors[0], mate = S.actors.find(b => b !== me && b.team === me.team), foe = S.actors.find(b => b.team !== me.team);
  const v = S.veh.find(q => q.team === me.team);
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  for (const b of S.actors) if (b !== me && b !== mate && b !== foe) { b.alive = false; b.dead = true; }
  run(G, 200, () => ({ [me.id]: idle(me, { mz: 1 }) }));
  ok(v.spd > 10, '速い ' + v.spd.toFixed(1));
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  foe.x = v.x + fx * 9; foe.z = v.z + fz * 9; foe.y = heightAt(G.w, foe.x, foe.z);
  const ev = run(G, 60, () => ({ [me.id]: idle(me, { mz: 1 }), [foe.id]: idle(foe) }));
  ok(!foe.alive && ev.some(e => e.e === 'kill' && e.id === foe.id && e.by === me.id && e.kind === 'veh'), 'はねた ' + JSON.stringify(ev.filter(e => e.e === 'runOver')));
  mate.x = v.x + Math.sin(v.yaw) * 9; mate.z = v.z + Math.cos(v.yaw) * 9; mate.y = heightAt(G.w, mate.x, mate.z);
  const mh = mate.hp;
  run(G, 60, () => ({ [me.id]: idle(me, { mz: 1 }), [mate.id]: idle(mate) }));
  ok(mate.alive && mate.hp === mh, '味方は無傷');
  const D = VEH[v.type], dx = mate.x - v.x, dz = mate.z - v.z;
  ok(Math.abs(dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw)) > D.W / 2 || Math.abs(dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw)) > D.L / 2, '車の中に入っていない');
});

test('座った体: 腰は床から 0.47m、足は前へ曲がる。運転は両手が前（ハンドル）。荷台は銃を持つ', () => {
  const G = game(), S = G.S, me = S.actors[0], v = S.veh.find(q => q.team === me.team);
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  step(G, { [me.id]: idle(me) });
  const p = poseInput(me), P = new Float32Array(NBONE * 12); computePose({ ...p, x: 0, y: 0, z: 0, yaw: 0 }, P);
  eq(p.seat, 1, '運転'); eq(p.hold, 'none', '銃はしまう');
  // 骨: 0 腰・7 左手・10 右手・13 左足・16 右足（12 ずつ。0〜2 が位置）
  const s = (p.h || 1.8) / 1.8, Y = (i) => P[i * 12 + 1], Z = (i) => P[i * 12 + 2];
  ok(Math.abs(Y(0) - 0.47 * s) < 0.12, '腰の高さ ' + Y(0).toFixed(2));
  ok(Z(13) > 0.3 && Z(16) > 0.3 && Y(13) < 0.2, '足は前の床 ' + [Z(13), Y(13)].map(n => n.toFixed(2)).join(','));
  ok(Z(7) > 0.25 && Z(10) > 0.25 && Y(7) > 0.7 && Y(10) > 0.7, '両手は前（ハンドル） ' + [Z(7), Y(7), Z(10), Y(10)].map(n => n.toFixed(2)).join(','));
  for (let k = 0; k < 4; k++) step(G, { [me.id]: idle(me, { act: [{ a: 'vehSeat' }] }) });
  const p2 = poseInput(me); eq(p2.seat, 3, '荷台'); ok(p2.hold !== 'none', '銃を持つ ' + p2.hold);
});

test('運転する体（12-04 03:43）: 手はハンドルの縁・バギーの握りをつかんだまま切れといっしょに動く。右足はアクセル・ブレーキを踏む', () => {
  const P = new Float32Array(NBONE * 12), at = (b) => [P[b * 12], P[b * 12 + 1], P[b * 12 + 2]];
  const pose = (o) => { computePose({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, h: 1.8, state: 'normal', hold: 'none', stance: 0, ...o }, P); return { L: at(7), R: at(10), fR: at(16) }; };
  const near = (a, b, tol) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < tol;
  // 車のハンドル: 輪の縁（世界の向きの輪の面）の上にあり、右へ切ると左手は上へ
  const Wd = wheelOf(VEH.humvee), sd = VEH.humvee.seats[0];
  for (const st of [-1, 0, 1]) {
    const q = pose({ seat: 1, steer: st }), c = [Wd.c[0] - sd.x, Wd.c[1] - sd.y, Wd.c[2] - sd.z];
    for (const h of [q.L, q.R]) { const d = [h[0] - c[0], h[1] - c[1], h[2] - c[2]], r = Math.hypot(d[0], d[1], d[2]); ok(Math.abs(r - Wd.r) < 0.03, `手は縁の上 ${st} ${r.toFixed(3)}`); }
  }
  ok(pose({ seat: 1, steer: 1 }).L[1] > pose({ seat: 1, steer: 0 }).L[1] + 0.05, '右へ切ると左手が上がる');
  // バギー: 握り（BAR）の上。右へ切ると左手が前・右手が手前
  const sq = VEH.quad.seats[0], qa = -VEH.quad.steer * 0.8;
  for (const st of [-1, 0, 1]) {
    const q = pose({ seat: 4, steer: st }), a = qa * st;
    const gL = [BAR.c[0] + BAR.grip * Math.cos(a) - sq.x, BAR.c[1] - sq.y, BAR.c[2] - BAR.grip * Math.sin(a) - sq.z];
    const gR = [BAR.c[0] - BAR.grip * Math.cos(a) - sq.x, BAR.c[1] - sq.y, BAR.c[2] + BAR.grip * Math.sin(a) - sq.z];
    ok(near(q.L, gL, 0.03) && near(q.R, gR, 0.03), `バギーの握り ${st} ` + q.L.map(n => n.toFixed(2)) + ' / ' + gL.map(n => n.toFixed(2)));
  }
  // 右足: アクセルで前・下へ、ブレーキで左（+x）へ
  const f0 = pose({ seat: 1, thr: 0 }).fR, fg = pose({ seat: 1, thr: 1 }).fR, fb = pose({ seat: 1, thr: -1 }).fR;
  ok(fg[2] > f0[2] + 0.03 && fg[1] < f0[1], 'アクセルを踏む ' + f0.map(n => n.toFixed(2)) + ' → ' + fg.map(n => n.toFixed(2)));
  ok(fb[0] > f0[0] + 0.06, 'ブレーキへずらす ' + fb.map(n => n.toFixed(2)));
  // 試合の中: 運転すると切れと踏み込みが体へ届く
  const G = game(), S = G.S, me = S.actors[0], v = S.veh.find(q => q.team === me.team && q.type === (me.team === 0 ? 'humvee' : 'tigr'));
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  for (let i = 0; i < 20; i++) step(G, { [me.id]: idle(me, { mz: 1, mx: 1 }) });
  const p = poseInput(me);
  ok(p.seat === 1 && p.steer > 0.5 && p.thr > 0.5, `切れ ${p.steer.toFixed(2)}・踏み込み ${p.thr.toFixed(2)}`);
  for (let i = 0; i < 40; i++) step(G, { [me.id]: idle(me, { mz: 1 }) });
  for (let i = 0; i < 2; i++) step(G, { [me.id]: idle(me, { mz: -1 }) });
  ok(v.spd > 0.3 && poseInput(me).thr < -0.5, '進んでいる時に後ろを入れるとブレーキ ' + poseInput(me).thr.toFixed(2) + ' ' + v.spd.toFixed(2));
  for (let i = 0; i < 300 && v.spd > -0.5; i++) step(G, { [me.id]: idle(me, { mz: -1 }) });
  ok(v.spd < -0.3 && poseInput(me).thr > 0.5, '止まってから後ろへはアクセル ' + poseInput(me).thr.toFixed(2) + ' ' + v.spd.toFixed(2));
});

test('機関銃の車（第 2 段）: 5 席（銃座 1）。銃座は撃つ人の向きへ回り（速さに上限）、550 発/分で撃つ。撃ち続けると 9 秒ほどで焼けて止まり、冷めると撃てる', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, rules: { guard: false } })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], v = S.veh.find(q => q.type === (me.team === 0 ? 'humvee_m2' : 'tigr_mg'));
  eq(VEH[v.type].seats.length, 5, '5 席');
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn', seat: 4 }] }) });
  eq(me.veh && me.veh.seat, 4, '銃座'); eq(me.seatK, 6, '立って取っ手');
  const want = v.yaw + 1.5;
  step(G, { [me.id]: idle(me, { yaw: want, pitch: 0.1 }) });
  ok(Math.abs(v.tYaw) < 0.1, '一気には回らない ' + v.tYaw.toFixed(2));
  run(G, 60, () => ({ [me.id]: idle(me, { yaw: want, pitch: 0.1 }) }));
  ok(Math.abs(v.tYaw - 1.5) < 0.02 && Math.abs(v.tPitch - 0.1) < 0.02, `1 秒で向く ${v.tYaw.toFixed(2)} ${v.tPitch.toFixed(2)}`);
  ok(Math.abs(me.yaw - (v.yaw + v.tYaw)) < 1e-6, '撃つ人も同じ向き');
  let shots = 0, hotAt = -1, coolAt = -1;
  for (let i = 0; i < 60 * 16; i++) {
    const ev = step(G, { [me.id]: idle(me, { yaw: want, pitch: 0.1, fire: true }) });
    for (const e of ev) { if (e.e === 'shot' && e.mount === v.id) { shots++; ok(e.wid === VEH[v.type].turret.gun, '銃座の銃'); } if (e.e === 'mountHot' && hotAt < 0) hotAt = i / 60; if (e.e === 'mountCool' && coolAt < 0) coolAt = i / 60; }
  }
  ok(hotAt > 6 && hotAt < 12, '焼けて止まる ' + hotAt.toFixed(1) + '秒');
  ok(coolAt > hotAt + 2 && coolAt < hotAt + 5, '冷めると撃てる ' + (coolAt - hotAt).toFixed(1) + '秒');
  const rate = shots / (hotAt + (16 - coolAt));
  ok(Math.abs(rate - VEH[v.type].turret && MOUNTS[VEH[v.type].turret.gun].rpm / 60) < 1.5 || Math.abs(rate - MOUNTS[VEH[v.type].turret.gun].rpm / 60) < 1.5, '発射の速さ ' + rate.toFixed(1) + '/秒');
  eq(me.inv.w[0].mag, me.inv.w[0].cap, '自分の銃の弾は減らない');
});

test('12.7mm: 人は 2 発で倒れ（60）、車は 5.56mm の 3 倍傷む（どちらも抜けるバギーで比べる）。銃座の盾は前からの弾を止める', () => {
  ok(warGun('m2hb').dmg === 60 && warGun('kord').dmg === 60, '60');
  const G = game({ rules: { guard: false } }), S = G.S, v = S.veh.find(q => q.type === 'quad');
  const h0 = v.hp; bulletVeh(S, v, 30, -1, [], '556'); const d556 = h0 - v.hp; bulletVeh(S, v, 30, -1, [], '50bmg'); const d50 = h0 - d556 - v.hp;
  ok(Math.abs(d50 / d556 - 3) < 0.01, `3 倍 ${d556.toFixed(2)} / ${d50.toFixed(2)}`);
  const G2 = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: false, rules: { guard: false } })); step(G2, {});
  const m = G2.S.veh.find(q => q.type === 'humvee_m2'), T = VEH.humvee_m2.turret;
  m.tYaw = 0; m.tPitch = 0;
  // 車の前 20m から、盾の真ん中へ
  const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw);
  const tx = m.x + fz * 0 + fx * (T.z + 0.6), tz = m.z + fz * (T.z + 0.6), ty = m.y + T.y + 0.3;
  const ox = m.x + fx * 20, oz = m.z + fz * 20, oy = ty, L = Math.hypot(tx - ox, tz - oz);
  const hv = rayVeh(G2.S, ox, oy, oz, (tx - ox) / L, 0, (tz - oz) / L, 30);
  ok(hv && hv.shield, '盾に当たる ' + JSON.stringify(hv && { t: hv.t.toFixed(2), shield: hv.shield }));
});

test('四輪バギー（第 2 段）: 2 席（運転・後ろ）どちらも外。速い（最高 90km/h）が弱い（RPG 1 発）。後ろの人は撃てる', () => {
  const G = game(), S = G.S, me = S.actors[0], mate = S.actors.find(b => b !== me && b.team === me.team), v = S.veh.find(q => q.type === 'quad' && q.team === me.team);
  eq(VEH.quad.seats.length, 2, '2 席');
  putBy(G, me, v, 1.4); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  eq(me.veh && me.veh.seat, 0, '運転'); eq(me.seatK, 4, 'またがって運転');
  ok(!covered(S, me), '運転の人は外');
  putBy(G, mate, v, -1.4); step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehIn' }] }) });
  eq(mate.veh && mate.veh.seat, 1, '後ろ'); eq(mate.seatK, 5, 'またがって銃');
  run(G, 360, () => ({ [me.id]: idle(me, { mz: 1 }), [mate.id]: idle(mate) }));
  ok(v.spd > 18, '6 秒で ' + (v.spd * 3.6).toFixed(0) + 'km/h');
  ok(VDMG.rpg >= VEH.quad.hp, 'RPG 1 発で壊れる');
});

test('ボットの同乗（第 2 段）: 味方が運転して止まっている車へ、近くのボットが乗る（空いた席の数まで・銃座が先）。止まったまま 15 秒・目標の近くで止まると降りる', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true })); step(G, {});
  const S = G.S, me = S.actors[0], v = S.veh.find(q => q.type === (me.team === 0 ? 'humvee_m2' : 'tigr_mg'));
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  eq(me.veh && me.veh.seat, 0, '運転');
  const going = () => S.actors.filter(b => b.ai && b.ai.board === v.id).length;
  let maxGo = 0, gunAt = -1;
  for (let i = 0; i < 60 * 8; i++) { step(G, { [me.id]: idle(me) }); maxGo = Math.max(maxGo, going()); if (gunAt < 0 && v.seats[4] != null) gunAt = i; }
  ok(v.seats.slice(1).filter(q => q != null).length >= 3, 'ボットが乗る ' + JSON.stringify(v.seats));
  ok(maxGo <= 4, '空いた席の数まで向かう ' + maxGo);
  ok(gunAt >= 0, '銃座に乗った');
  const g = S.byId[v.seats[4]];
  ok(g && g.ai && g.seatK === 6, '銃座はボット');
  for (let i = 0; i < 60 * 16; i++) step(G, { [me.id]: idle(me) });
  ok(v.seats.slice(1).some(q => q == null) || v.seats.slice(1).some(q => q != null && S.byId[q].ai && S.byId[q].ai.vehStill < 15), '止まったままだと降りる（入れ替わる）');
});


test('装甲車（第 3 段）: LAV-25A1（US）・BTR-82（RU）は 9 席。運転する人が上の機関砲を撃つ（榴弾: 当たると小さく爆発）。中の 8 席は守られる', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, rules: { guard: false } })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team), mate = S.actors.find(b => b !== me && b.team === me.team);
  const v = S.veh.find(q => q.type === (me.team === 0 ? 'lav25' : 'btr82'));
  ok(v, '中の大きさに装甲車');
  eq(VEH[v.type].seats.length, 9, '9 席');
  putBy(G, me, v, 1.9); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  eq(me.veh && me.veh.seat, 0, '運転'); eq(seatView(S, me), 'tgun', '外から見て砲を撃つ');
  putBy(G, mate, v, -1.9); step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehIn' }] }) });
  ok(mate.veh && mate.veh.seat > 0 && covered(S, mate), '兵員室は守られる');
  for (const b of S.actors) if (b !== me && b !== foe && b !== mate) { b.alive = false; b.dead = true; }
  // 前に止まっている車をどける（射線をふさぐ）
  for (const q of S.veh) if (q !== v) q.z += 60;
  // 前 40m の敵を撃つ
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  foe.x = v.x + fx * 40; foe.z = v.z + fz * 40; foe.y = heightAt(G.w, foe.x, foe.z);
  const T = VEH[v.type].turret;
  let booms = 0, shells = 0;
  for (let i = 0; i < 300 && foe.alive && !foe.down; i++) {
    const P = { x: v.x + fx * T.z, y: v.y + T.y + T.gy, z: v.z + fz * T.z };
    const q = { yaw: Math.atan2(foe.x - P.x, foe.z - P.z), pitch: Math.atan2(foe.y + 1.0 - P.y, Math.hypot(foe.x - P.x, foe.z - P.z)) };
    const ev = step(G, { [me.id]: idle(me, { ...q, fire: i > 60 }), [foe.id]: idle(foe) });
    for (const e of ev) { if (e.e === 'shot' && e.mount === v.id) shells++; if (e.e === 'boom' && /^he/.test(e.kind)) booms++; }
  }
  ok(shells > 0 && booms > 0, `撃って爆発 ${shells}/${booms}`);
  ok(!foe.alive || foe.down, '敵を倒す');
  ok(mate.alive && mate.hp === mate.maxHp, '兵員室の人は無事');
  // 機関砲は車を傷める（humvee へ）
  const car = S.veh.find(q => q.team !== me.team && q.type !== 'quad' && !VEH[q.type].apc) || S.veh.find(q => q !== v && q.type !== 'quad');
  const h0 = car.hp; S.blasts.push({ x: car.x, y: car.y + 1.2, z: car.z, r: SHELL.he25.r, dmg: SHELL.he25.dmg, fall: 1.4, kind: 'he25', by: me.id, t: 0 });
  step(G, {});
  ok(car.team === me.team || car.hp < h0 - 40, '車を傷める ' + (h0 - car.hp).toFixed(0));
});

test('戦車（第 3 段）: M1（US）・T-90A（RU）は 3 席（運転・砲手・車長。車長は上の機関銃）。履帯でその場で回る。徹甲は車を大きく傷め、込め直しは 5 秒。榴弾は爆発。弾は 徹甲 → 榴弾 → 機関銃', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, rules: { guard: false } })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team), mate = S.actors.find(b => b !== me && b.team === me.team);
  const v = S.veh.find(q => q.type === (me.team === 0 ? 'm1' : 't90')), D = VEH[v.type];
  ok(v && D.tank, '中の大きさに戦車');
  eq(D.seats.map(q => q.nm).join(','), '運転,砲手,車長', '3 席');
  for (const b of S.actors) if (b !== me && b !== foe && b !== mate) { b.alive = false; b.dead = true; }
  for (const q of S.veh) if (q !== v) q.z += 60;
  // 運転: その場で回る（前へはほとんど進まない）
  putBy(G, mate, v, 2.6); step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehIn' }] }) });
  eq(mate.veh && mate.veh.seat, 0, '運転'); eq(seatView(S, mate), 'third', '運転は車の外から');
  const y0 = v.yaw, x0 = v.x, z0 = v.z;
  run(G, 120, () => ({ [mate.id]: idle(mate, { mx: 1 }) }));
  ok(v.yaw < y0 - 0.8, `その場で右へ回る ${((v.yaw - y0) * DEG).toFixed(0)}°`);
  ok(Math.hypot(v.x - x0, v.z - z0) < 0.6, 'その場 ' + Math.hypot(v.x - x0, v.z - z0).toFixed(2) + 'm');
  run(G, 120, () => ({ [mate.id]: idle(mate, { mx: -1 }) }));
  // 砲手と車長
  putBy(G, me, v, 2.6); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  eq(me.veh && me.veh.seat, 1, '次は砲手'); eq(seatView(S, me), 'tgun', '砲手は外から見て撃つ');
  ok(covered(S, me), '砲手は守られる');
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehSeat', seat: 2 }] }) }); eq(seatView(S, me), 'cmdr', '車長');
  // 車長は自分の銃では撃たず、砲塔の上の機関銃を撃つ（12-04 16:02「戦車についてるマシンガン使えない」）。銃は車長の見ている向き（右 90°）へ回ってから撃つ
  const lookY = v.yaw - Math.PI / 2;
  let ev = run(G, 60, () => ({ [me.id]: idle(me, { yaw: lookY, pitch: 0.05, fire: true }) }));
  const cs = ev.filter(e => e.e === 'shot' && e.id === me.id);
  ok(cs.length >= 10 && cs.every(e => e.cmg && e.wid === D.cmg.gun), '車長は上の機関銃だけを撃つ ' + cs.length);
  const last = cs[cs.length - 1], dy = Math.atan2(last.dx, last.dz);
  ok(Math.abs(Math.atan2(Math.sin(dy - lookY), Math.cos(dy - lookY))) < 0.05, '見ている向きへ撃つ');
  ok(last.y > v.y + D.turret.y + D.cmg.y - 0.2 && Math.hypot(last.x - v.x, last.z - v.z) < 2.6, '弾は砲塔の上の銃口から ' + (last.y - v.y).toFixed(2));
  ok(Math.abs(Math.atan2(Math.sin(Math.atan2(cs[0].dx, cs[0].dz) - lookY), Math.cos(Math.atan2(cs[0].dx, cs[0].dz) - lookY))) > 0.3 || cs[0].n > 1, '銃は回る速さに上限がある');
  ok(me.mountW === D.cmg.gun, '倒した時の武器の名前は上の機関銃');
  run(G, 120, () => ({ [me.id]: idle(me, { yaw: lookY }) }));
  // 車長は見回して敵に印をつける（右 40° の 60m）
  { const yy = v.yaw - 0.7; foe.x = v.x + Math.sin(yy) * 60; foe.z = v.z + Math.cos(yy) * 60; foe.y = heightAt(G.w, foe.x, foe.z);
    const e = eyeOf(S, me), q = { yaw: Math.atan2(foe.x - e[0], foe.z - e[2]), pitch: Math.atan2(foe.y + 1.3 - e[1], Math.hypot(foe.x - e[0], foe.z - e[2])) };
    step(G, { [me.id]: idle(me, q), [foe.id]: idle(foe) });
    const e2 = step(G, { [me.id]: idle(me, { ...q, act: [{ a: 'spot' }] }), [foe.id]: idle(foe) });
    ok(e2.some(e => e.e === 'spot' && e.id === foe.id && e.by === me.id), '車長が印をつける'); }
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehSeat', seat: 1 }] }) }); eq(me.veh.seat, 1, '砲手へ戻る');
  // 徹甲: 前 60m の敵の車。1 発で 900 前後傷み、すぐ次は撃てない（5 秒）
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), T = D.turret;
  const car = S.veh.find(q => q.team !== me.team && q.type === (me.team === 0 ? 'tigr' : 'humvee'));
  car.x = v.x + fx * 60; car.z = v.z + fz * 60; car.yaw = v.yaw + Math.PI / 2; car.y = heightAt(G.w, car.x, car.z); car.spd = 0;
  const aimAt = (x, y, z) => { const P = { x: v.x + fx * T.z, y: v.y + T.y + T.gy, z: v.z + fz * T.z }; return { yaw: Math.atan2(x - P.x, z - P.z), pitch: Math.atan2(y - P.y, Math.hypot(x - P.x, z - P.z)) }; };
  const h0 = car.hp; let shots = [], tReady = -1;
  for (let i = 0; i < 60 * 8; i++) {
    const e2 = step(G, { [me.id]: idle(me, { ...aimAt(car.x, car.y + 1.0, car.z), fire: i > 30 && i % 20 < 10 }), [foe.id]: idle(foe) });
    for (const e of e2) { if (e.e === 'shot' && e.id === me.id) shots.push(i); if (e.e === 'mainReady' && e.id === me.id && tReady < 0 && shots.length) tReady = i; }
  }
  ok(shots.length >= 2 && shots.length <= 3, '8 秒で 2〜3 発 ' + shots.length);
  ok(shots.length < 2 || shots[1] - shots[0] >= 60 * MAIN[T.gun].reload - 2, '込め直し ' + ((shots[1] - shots[0]) / 60).toFixed(1) + '秒');
  ok(h0 - car.hp >= 850 || car.dead, '徹甲で大きく傷む ' + (h0 - car.hp).toFixed(0));
  // 弾の切り替え: 徹甲 → 榴弾（込め直し）→ 機関銃 → 徹甲
  ev = []; ev.push(...step(G, { [me.id]: idle(me, { act: [{ a: 'vehAmmo' }] }) }));
  eq(v.gunMode, 'he', '榴弾へ'); ok(ev.some(e => e.e === 'vehAmmo' && e.mode === 'he'), '切り替えの出来事');
  // 榴弾: 前 40m の敵の歩兵を爆発で倒す
  car.z += 80;
  foe.x = v.x + fx * 40; foe.z = v.z + fz * 40; foe.y = heightAt(G.w, foe.x, foe.z);
  let booms = 0;
  for (let i = 0; i < 60 * 9 && foe.alive && !foe.down; i++) {
    const e2 = step(G, { [me.id]: idle(me, { ...aimAt(foe.x, foe.y + 1.1, foe.z), fire: i % 20 < 10 }), [foe.id]: idle(foe) });
    for (const e of e2) if (e.e === 'boom' && /^he1/.test(e.kind)) booms++;
  }
  ok(booms > 0, '榴弾が爆発 ' + booms);
  ok(!foe.alive || foe.down, '敵の歩兵を倒す');
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehAmmo' }] }) }); eq(v.gunMode, 'mg', '同軸の機関銃へ');
  ev = run(G, 60, () => ({ [me.id]: idle(me, { fire: true }) }));
  const mg = ev.filter(e => e.e === 'shot' && e.id === me.id);
  ok(mg.length >= 6 && mg.every(e => e.wid === T.coax), '機関銃は続けて撃てる ' + mg.length);
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehAmmo' }] }) }); eq(v.gunMode, 'ap', '徹甲へ戻る');
  // RPG は 6 発で壊れる（3600 / 620）
  ok(Math.ceil(D.hp / VDMG.rpg) === 6, 'RPG 6 発');
});

test('車どうし（12-04 03:06 のバグ）: 止まった車の前・後ろ・横へ当てても、正面衝突でも、勢いは増えない（最高の速さを超えない）。押された車は当たった向きへ動く。重い戦車はほとんど動かない', () => {
  const setup = (ta, tb, ang, both) => {
    const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'large', seed: 3, bots: true, per: 3 })); step(G, {});
    G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
    const S = G.S, me = S.actors[0], other = S.actors.find(b => b !== me && b.team === me.team);
    const A = S.veh.find(v => v.type === ta), B = S.veh.find(v => v.type === tb && v !== A);
    for (const v of S.veh) if (v !== A && v !== B) v.z += 200;
    const fx = Math.sin(A.yaw), fz = Math.cos(A.yaw), dist = both ? 60 : 30;
    B.x = A.x + fx * dist; B.z = A.z + fz * dist; B.yaw = A.yaw + ang; B.y = heightAt(G.w, B.x, B.z); B.spd = 0;
    for (const b of S.actors) if (b !== me && b !== other) { b.alive = false; b.dead = true; }
    putBy(G, me, A, 2.6); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn', id: A.id }] }) });
    if (both) { putBy(G, other, B, 2.6); step(G, { [other.id]: idle(other, { act: [{ a: 'vehIn', id: B.id }] }) }); }
    return { G, S, me, other, A, B, fx, fz };
  };
  const MASS = { humvee: 4.6, m1: 62, quad: 0.45 };
  for (const [nm, ta, tb, ang, both] of [['後ろへ', 'humvee', 'humvee', 0, false], ['前へ', 'humvee', 'humvee', Math.PI, false], ['横へ', 'humvee', 'humvee', Math.PI / 2, false], ['正面衝突', 'humvee', 'humvee', Math.PI, true], ['戦車へ', 'humvee', 'm1', Math.PI, false], ['バギーで', 'quad', 'humvee', Math.PI, false]]) {
    const { G, me, other, A, B, fx, fz } = setup(ta, tb, ang, both);
    const bx = B.x, bz = B.z, ke = () => 0.5 * MASS[A.type] * A.spd ** 2 + 0.5 * MASS[B.type] * B.spd ** 2;
    let hit = -1, ke0 = 0, keMax = 0, vMax = 0;
    for (let i = 0; i < 60 * 7; i++) {
      const inp = { [me.id]: idle(me, { mz: i < 240 ? 1 : 0 }) }; if (both) inp[other.id] = idle(other, { mz: i < 240 ? 1 : 0 });
      const k0 = ke(), ev = step(G, inp);
      if (hit < 0 && ev.some(e => e.e === 'vehHit')) { hit = i; ke0 = k0; }
      if (hit >= 0 && i > hit + 1) keMax = Math.max(keMax, ke());
      vMax = Math.max(vMax, Math.abs(A.spd) - VEH[A.type].vmax, Math.abs(B.spd) - VEH[B.type].vmax);
    }
    ok(hit >= 0, nm + ': ぶつかる');
    ok(vMax <= 0.5, nm + ': 最高の速さを超えない ' + vMax.toFixed(1));
    ok(keMax <= ke0 * 1.02 + 50, `${nm}: 勢いは増えない ${ke0.toFixed(0)} → ${keMax.toFixed(0)}`);
    const push = (B.x - bx) * fx + (B.z - bz) * fz;
    if (!both) ok(push >= -0.1, `${nm}: 押された車はこちらへ来ない ${push.toFixed(1)}m`);
    if (tb === 'm1') ok(Math.hypot(B.x - bx, B.z - bz) < 1, '戦車はほとんど動かない ' + Math.hypot(B.x - bx, B.z - bz).toFixed(2) + 'm');
    if (nm === '後ろへ') ok(push > 2, '追突された車は前へ押し出される ' + push.toFixed(1) + 'm');
  }
});

test('乗り物に乗って出撃（12-04 03:05）: 本陣の乗り物を選ぶと、運転席（空いていなければ銃座・砲手、次に空いた席）に乗って出る。待つ間に乗り物が範囲を出る・満席になると予約がやめになる', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3 })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], mate = S.actors.find(b => b !== me && b.team === me.team);
  const tank = S.veh.find(v => v.type === (me.team === 0 ? 'm1' : 't90')), car = S.veh.find(v => v.type === (me.team === 0 ? 'humvee' : 'tigr'));
  ok(vehSpawnOK(S, me.team, tank) && vehSpawnOK(S, me.team, car), '本陣の乗り物から出られる');
  ok(!vehSpawnOK(S, 1 - me.team, tank), '敵の乗り物からは出られない');
  const die = (a) => { a.hp = 0; a.alive = false; a.dead = true; a.veh = null; S.m.respawn.push({ id: a.id, at: S.t + 1 }); };
  // 運転席へ
  die(me);
  step(G, { [me.id]: idle(me, { act: [{ a: 'warDeploy', at: 'veh:' + tank.id, cls: me.warCls }] }) });
  for (let i = 0; i < 5 && !me.alive; i++) step(G, {});
  ok(me.alive && me.veh && me.veh.id === tank.id && me.veh.seat === 0, '戦車の運転席に乗って出た ' + JSON.stringify(me.veh));
  // 運転席が埋まっていれば砲手
  die(mate);
  step(G, { [mate.id]: idle(mate, { act: [{ a: 'warDeploy', at: 'veh:' + tank.id, cls: mate.warCls }] }) });
  for (let i = 0; i < 5 && !mate.alive; i++) step(G, {});
  ok(mate.veh && mate.veh.id === tank.id && mate.veh.seat === 1, '次の人は砲手 ' + JSON.stringify(mate.veh));
  // 範囲の外へ出た乗り物: 予約がやめになる
  const far = S.veh.find(v => v.type === 'quad' && v.team === me.team);
  die(me);
  const ev = [];
  ev.push(...step(G, { [me.id]: idle(me, { act: [{ a: 'warDeploy', at: 'veh:' + far.id, cls: me.warCls }] }) }));
  const h = S.m.hq[me.team]; far.x = h[0] + (S.m.hq[1 - me.team][0] - h[0]) * 0.5; far.z = h[1];
  for (let i = 0; i < 5; i++) ev.push(...step(G, {}));
  ok(ev.some(e => e.e === 'deployCancel' && e.id === me.id && e.why === 'veh'), '範囲の外へ出た乗り物は予約がやめになる');
  ok(!me.alive, '出ていない');
});

test('乗っている間は弾薬箱から補給しない。降りて補給すれば戻る', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3 })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0];
  for (const b of S.actors) if (b !== me) { b.alive = false; b.dead = true; }
  const v = S.veh.find(q => q.type === (me.team === 0 ? 'humvee' : 'tigr'));
  putBy(G, me, v, 2.6); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn', seat: 4 }] }) });
  ok(me.veh, '乗った');
  const g = me.inv.w[0]; if (g.mags) g.mags.length = 0; else g.res = 0;
  placeAmmo(S, { x: me.x, y: me.y, z: me.z, yaw: 0, team: me.team, id: me.id }, 'ammobig', []);
  const use = (i) => ({ [me.id]: idle(me, i ? {} : { act: [{ a: 'usebox', k: 'supply', id: S.ammo[0].id }] }) });
  let n = 0, ev = run(G, 60 * 6, () => use(n++));
  ok(!ev.some(e => e.e === 'resupply' && e.id === me.id), '乗っている間は、操作しても補給しない');
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  const b = S.ammo[0]; b.x = me.x; b.z = me.z; b.y = me.y;
  ev = run(G, 60 * 6, () => ({ [me.id]: idle(me) }));
  ok(!ev.some(e => e.e === 'resupply' && e.id === me.id), '降りて立つだけでは補給しない');
  n = 0; ev = run(G, 60 * 6, () => use(n++));
  ok(ev.some(e => e.e === 'resupply' && e.id === me.id), '降りて補給すれば戻る');
});

test('車に乗っている分隊の仲間の上に出る: 空いた席に乗って出る（03:48。前は走る車の横の道に出ていた）。満席の車の仲間には出られない', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3 })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], mate = S.actors.find(b => b !== me && b.team === me.team && b.squad === me.squad);
  ok(mate, '同じ分隊の仲間');
  for (const b of S.actors) if (b.team !== me.team) { b.alive = false; b.dead = true; }
  const v = S.veh.find(q => q.type === (me.team === 0 ? 'humvee' : 'tigr'));
  putBy(G, mate, v, 2.6); step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehIn' }] }) });
  ok(mate.veh && mate.veh.seat === 0, '仲間が運転');
  run(G, 120, () => ({ [mate.id]: idle(mate, { mz: 1 }) }));
  ok(canSpawnOn(S, me, mate), '出られる');
  me.hp = 0; me.alive = false; me.dead = true; S.m.respawn.push({ id: me.id, at: S.t + 1 });
  step(G, { [me.id]: idle(me, { act: [{ a: 'warDeploy', at: 'sq:' + mate.id, cls: me.warCls }] }), [mate.id]: idle(mate, { mz: 1 }) });
  for (let i = 0; i < 5 && !me.alive; i++) step(G, { [mate.id]: idle(mate, { mz: 1 }) });
  ok(me.alive && me.veh && me.veh.id === v.id, '仲間の車に乗って出た ' + JSON.stringify(me.veh));
  // 満席
  for (let i = 0; i < v.seats.length; i++) if (v.seats[i] == null) v.seats[i] = -5;
  const other = S.actors.find(b => b !== me && b !== mate && b.team === me.team);
  ok(!canSpawnOn(S, { ...other, squad: mate.squad }, mate), '満席なら出られない');
  for (let i = 0; i < v.seats.length; i++) if (v.seats[i] === -5) v.seats[i] = null;
});

test('奪う・置き去り（03:50・12-24）: だれも乗っていない敵の車には乗れて、こちらの物になる。奪われた時に元の側の枠が待ち時間に入る。空の車は、本陣の外では 90 秒・本陣の中では 30 秒で消えて枠へ戻る', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, rules: { guard: false } })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0];
  for (const b of S.actors) if (b !== me) { b.alive = false; b.dead = true; }
  const v = S.veh.find(q => q.team !== me.team && q.type === (me.team === 0 ? 'tigr' : 'humvee')), home = v.homeTeam;
  putBy(G, me, v, 2.6);
  const ev = step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn', id: v.id }] }) });
  ok(me.veh && me.veh.id === v.id, '空の敵の車に乗れる');
  eq(v.team, me.team, 'こちらの物'); ok(ev.some(e => e.e === 'vehCapture'), '奪った出来事');
  // 元の側の枠は、奪われた時から待ち時間に入る。奪った車は、こちらの同じ種類の枠を使う（ここでは、こちらの車が出ていて空きがない）
  const slot = (t, k = 'car') => S.m.gar[t].find(g => g.k === k);
  ok(slot(home).v == null && Math.abs((slot(home).at - S.t) * S.dt - VEH[v.type].respawn) < 0.1, '元の側の枠は、奪われた時から待ち時間');
  eq(slot(home).owe, v.id, 'こちらの枠に空きがないので、元の側は待ちが過ぎても、奪われた車が消えるまで次を出せない');
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  v.hp = 0.5; S.blasts.push({ x: v.x, y: v.y + 1, z: v.z, r: 3, dmg: 100, fall: 1, kind: 'c4', by: -1, t: 0 });
  const at0 = slot(home).at; run(G, 5, () => ({}));
  ok(v.dead, '壊れた');
  ok(slot(home).owe == null && slot(home).at === at0, '元の側の待ちは、奪われた時から数えたまま（壊れても延びない）');
  // 置き去り（本陣の外）
  const car = S.veh.find(x => !x.dead && x.team === me.team && x.type === (me.team === 0 ? 'humvee' : 'tigr')), s1 = slot(me.team);
  const far = me.team === 0 ? 150 : -150; car.x += far; car.y = heightAt(G.w, car.x, car.z); car.idleT = 0;
  me.x = car.x + far; me.z = car.z; me.y = heightAt(G.w, me.x, me.z);
  run(G, Math.round((ABANDON_T - 2) * 60), () => ({ [me.id]: idle(me) }));
  ok(S.veh.includes(car), '90 秒まではその場に残る');
  run(G, 4 * 60, () => ({ [me.id]: idle(me) }));
  ok(!S.veh.includes(car), '置き去りの車は消える');
  ok(s1.v == null && Math.abs((s1.at - S.t) * S.dt - VEH[car.type].respawn) < 4, '枠は、消えた時から待ち時間');
  // 本陣の中: 30 秒で枠へ戻る。傷がなければすぐ選べる
  ok(!S.veh.some(x => x.team === me.team && x.type === 'quad'), '本陣に置いた車は、上の 94 秒のうちに枠へ戻っている'); takeVeh(S, G.w, me.team, 'quad', null);
  const q = S.veh.find(x => !x.dead && x.team === me.team && x.type === 'quad'); run(G, Math.round((BASE_IDLE - 2) * 60), () => ({ [me.id]: idle(me) }));
  ok(S.veh.includes(q), '30 秒まではその場に残る'); run(G, 4 * 60, () => ({ [me.id]: idle(me) }));
  ok(!S.veh.includes(q) && slotState(S, S.m.gar[me.team].find(g => g.k === 'quad' && g.p === 0)) === 'ok', '本陣では 30 秒で枠へ戻り、すぐ選べる');
});

test('C4 を乗り物に貼る（03:40）: 投げた C4 は車体に貼りつき、車が走るといっしょに動く。起爆すると車が大きく傷む（C4 1 個 760）。手榴弾は車をすり抜けず跳ね返る', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, rules: { guard: false } })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team);
  for (const b of S.actors) if (b !== me && b !== foe) { b.alive = false; b.dead = true; }
  const car = S.veh.find(q => q.team !== me.team && q.type === (me.team === 0 ? 'tigr' : 'humvee'));
  for (const q of S.veh) if (q !== car) q.z += 80;
  // 車の横 4m から車へ向いて投げる
  const lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw);
  me.x = car.x + lx * 4; me.z = car.z + lz * 4; me.y = heightAt(G.w, me.x, me.z); me.yaw = Math.atan2(car.x - me.x, car.z - me.z); me.pitch = -0.1;
  const n = throwNade(S, me, 'c4', 0.35, []); n.sticky = true; n.fuse = 1e9;
  for (let i = 0; i < 90 && !n.stuck; i++) step(G, { [me.id]: idle(me) });
  ok(n.stuck && n.onVeh === car.id, '車体に貼りついた ' + JSON.stringify({ stuck: n.stuck, onVeh: n.onVeh }));
  // 敵が乗って走る: C4 もいっしょに
  putBy(G, foe, car, 2.6); step(G, { [foe.id]: idle(foe, { act: [{ a: 'vehIn', id: car.id }] }) });
  ok(foe.veh, '敵が乗った');
  const d0 = Math.hypot(n.x - car.x, n.z - car.z), x0 = car.x, z0 = car.z;
  run(G, 120, () => ({ [foe.id]: idle(foe, { mz: 1 }), [me.id]: idle(me) }));
  ok(Math.hypot(car.x - x0, car.z - z0) > 5, '車が走った');
  ok(Math.abs(Math.hypot(n.x - car.x, n.z - car.z) - d0) < 0.15, 'C4 は車といっしょ');
  const h0 = car.hp; n.fuse = n.t;
  run(G, 3, () => ({}));
  ok(h0 - car.hp >= 700 || car.dead, 'C4 で大きく傷む ' + (h0 - car.hp).toFixed(0));
  // 手榴弾は車に当たって跳ね返る
  const car2 = S.veh.find(q => q.team === me.team && q.type === (me.team === 0 ? 'humvee' : 'tigr'));
  car2.x = me.x + 6; car2.z = me.z; car2.y = heightAt(G.w, car2.x, car2.z); car2.yaw = 0;
  me.yaw = Math.PI / 2; me.pitch = -0.3; // 車の横腹へ（上を越えないように）
  const g = throwNade(S, me, 'frag', 1, []); g.fuse = 10;
  let bounced = false;
  for (let i = 0; i < 60; i++) { const ev = step(G, { [me.id]: idle(me) }); if (ev.some(e => e.e === 'bounce' && e.n === g.id)) bounced = true; }
  ok(bounced && g.x < car2.x + 1.2, '車に当たって跳ね返る ' + (g.x - car2.x).toFixed(1));
});

test('車の上に乗る（03:40）: 乗り越えのボタンでボンネットへ、跳んでから乗り越えで屋根へ。上に立つと車といっしょに動き、押し出されない。装甲車の後ろの上（2m）は地面からは届かず、跳んでからなら届く', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3 })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], mate = S.actors.find(b => b !== me && b.team === me.team);
  for (const b of S.actors) if (b !== me && b !== mate) { b.alive = false; b.dead = true; }
  const car = S.veh.find(q => q.team === me.team && q.type === (me.team === 0 ? 'humvee' : 'tigr')), D = VEH[car.type];
  const apc = S.veh.find(q => q.team === me.team && VEH[q.type].apc);
  for (const q of S.veh) if (q !== car && q !== apc) q.z += 80;
  apc.x = car.x; apc.z = car.z + 30; apc.y = heightAt(G.w, apc.x, apc.z); apc.wh = null;
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  me.x = car.x + fx * (D.L / 2 + 0.6); me.z = car.z + fz * (D.L / 2 + 0.6); me.y = heightAt(G.w, me.x, me.z); me.yaw = car.yaw + Math.PI;
  run(G, 10, () => ({ [me.id]: idle(me) }));
  step(G, { [me.id]: idle(me, { act: [{ a: 'vault', jump: 1 }] }) });
  ok(me.vault && me.vault.onto, 'ボンネットへ乗り越える');
  run(G, 60, () => ({ [me.id]: idle(me) }));
  ok(me.y - car.y > 1.1 && me.onVeh === car.id, '車の上に立つ ' + (me.y - car.y).toFixed(2));
  // 仲間が運転して走る
  putBy(G, mate, car, 2.6); step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehIn', id: car.id }] }), [me.id]: idle(me) });
  const x0 = car.x, z0 = car.z, rx = me.x - car.x, rz = me.z - car.z;
  run(G, 150, () => ({ [mate.id]: idle(mate, { mz: 0.6 }), [me.id]: idle(me) }));
  ok(Math.hypot(car.x - x0, car.z - z0) > 6, '車が走った ' + Math.hypot(car.x - x0, car.z - z0).toFixed(1));
  ok(Math.hypot(me.x - car.x - rx, me.z - car.z - rz) < 0.4 && me.y - car.y > 1.1, 'いっしょに動く（上に残る）');
  ok(me.alive && me.hp === me.maxHp, 'はねられない');
  run(G, 60, () => ({ [mate.id]: idle(mate), [me.id]: idle(me) }));
  // 屋根へ: 跳んでから乗り越え
  step(G, { [me.id]: idle(me, { act: [{ a: 'jump' }] }) });
  let got = false; for (let i = 0; i < 30 && !got; i++) { step(G, { [me.id]: idle(me, { act: i === 8 ? [{ a: 'vault', jump: 1 }] : null }) }); if (me.vault) got = true; }
  run(G, 60, () => ({ [me.id]: idle(me) }));
  ok(Math.abs(me.y - car.y - D.H) < 0.12, '屋根の上 ' + (me.y - car.y).toFixed(2));
  // 装甲車の横: 地面からは届かず、跳んでからなら上に乗れる
  step(G, { [mate.id]: idle(mate, { act: [{ a: 'vehOut' }] }) });
  // 後ろから（横は砲塔の横の細い所しかなく、人は立てない）
  const bx = -Math.sin(apc.yaw), bz = -Math.cos(apc.yaw), A = VEH[apc.type];
  me.x = apc.x + bx * (A.L / 2 + 0.55); me.z = apc.z + bz * (A.L / 2 + 0.55); me.y = heightAt(G.w, me.x, me.z); me.yaw = Math.atan2(apc.x - me.x, apc.z - me.z); me.onVeh = null; me.vy = 0; me.air = false;
  run(G, 20, () => ({ [me.id]: idle(me) }));
  ok(!vaultPlan(S, G.w, me, {}, {}), '地面からは届かない');
  step(G, { [me.id]: idle(me, { act: [{ a: 'jump' }] }) });
  got = false; for (let i = 0; i < 30 && !got; i++) { step(G, { [me.id]: idle(me, { act: i >= 6 && i <= 12 ? [{ a: 'vault', jump: 1 }] : null }) }); if (me.vault) got = true; }
  ok(got, '跳んでからなら届く');
  run(G, 60, () => ({ [me.id]: idle(me) }));
  ok(me.y - apc.y > 1.9, '装甲車の上 ' + (me.y - apc.y).toFixed(2));
});

test('窓（03:41）: 防弾ガラスは小銃の弾を止めてひびが入り、5 発で割れる。割れた窓からは中の人に当たる。12.7mm は 1 発で 3 発分。爆発が近いと割れる。戦車は後ろ 3 倍・前 半分', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, rules: { guard: false } })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team);
  for (const b of S.actors) if (b !== me && b !== foe) { b.alive = false; b.dead = true; }
  const v = S.veh.find(q => q.team === me.team && q.type === (me.team === 0 ? 'humvee' : 'tigr')), D = VEH[v.type];
  for (const q of S.veh) if (q !== v) q.z += 80;
  putBy(G, me, v, 2.6); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.seat === 0, '運転');
  // 運転席の横の窓（左の窓。+x が左）の真ん中
  const wi = D.win.findIndex(w => w.n[0] > 0.9), W = D.win[wi].p;
  const c = vehToWorld(v, W[0][0], (W[0][1] + W[2][1]) / 2, (W[0][2] + W[1][2]) / 2);
  // 同じ側の後ろの扉の窓は別の 1 枚（12-04 15:56「前部座席と後部座席のガラスが繋がっていて…両方壊れる」）
  const wr = D.win.findIndex((w, i) => i !== wi && w.n[0] > 0.9);
  ok(wr >= 0 && Math.max(...D.win[wr].p.map(q => q[2])) < Math.min(...W.map(q => q[2])), '前と後ろの窓は別 ' + wr);
  const lx = Math.cos(v.yaw), lz = -Math.sin(v.yaw);
  foe.x = v.x + lx * 12; foe.z = v.z + lz * 12; foe.y = heightAt(G.w, foe.x, foe.z);
  run(G, 30, () => ({ [foe.id]: idle(foe) }));
  const aim = () => { const [ex, ey, ez] = eyeOf(S, foe); return { yaw: Math.atan2(c[0] - ex, c[2] - ez), pitch: Math.atan2(c[1] - ey, Math.hypot(c[0] - ex, c[2] - ez)) }; };
  const hp0 = me.hp; let ev = [], cracks = [];
  for (let i = 0; i < 240 && v.gl[wi] < GLASS.hp; i++) {
    const q = aim(); foe.yaw = q.yaw; foe.pitch = q.pitch; const wpn = foe.inv.w[foe.ws.slot]; if (wpn.mag < 3) { wpn.mag = wpn.cap; foe.ws.st = 'ready'; }
    const e2 = step(G, { [foe.id]: idle(foe, { ...q, fire: i % 20 < 2, ads: true }) }); ev.push(...e2);
    for (const e of e2) if (e.e === 'vglass') cracks.push(e.k);
  }
  ok(cracks.length >= 2 && cracks[0] >= 0.5 && Math.abs(cracks[1] - 2 * cracks[0]) < 1e-6, 'ひびが弾の強さずつ進む ' + cracks.map(k => k.toFixed(1)).join(','));
  ok(v.gh && v.gh[wi] && v.gh[wi].length === 0, '割れたらひびの点は消える');
  ok(v.gl[wi] >= GLASS.hp, '割れた');
  ok(v.gl[wr] < GLASS.hp, '後ろの窓は割れない ' + v.gl[wr]);
  ok(D.win.filter(w => w.n[2] > 0.5).length === 2, '前の窓は左右 2 枚');
  ok(me.hp === hp0 || cracks.length >= 4, '割れるまでは守られる');
  const hpb = me.hp;
  for (let i = 0; i < 120 && me.hp === hpb && me.alive; i++) { const q = aim(); foe.yaw = q.yaw; foe.pitch = q.pitch - 0.02; const wpn = foe.inv.w[foe.ws.slot]; if (wpn.mag < 3) { wpn.mag = wpn.cap; foe.ws.st = 'ready'; } step(G, { [foe.id]: idle(foe, { ...q, pitch: q.pitch - 0.02, fire: i % 20 < 2, ads: true }) }); }
  ok(me.hp < hpb || !me.alive || me.down, '割れた窓から中の人に当たる ' + me.hp);
  // 弾の強さごとの割れるまでの数（12-10 18:51「スナイパーライフルでも数発撃たないと割れない」）と、割れる 1 発の抜け
  const shots = (cal) => { v.gl.fill(0); if (v.gh) v.gh.length = 0; let n = 0, left = 0; while (v.gl[0] < GLASS.hp && n < 40) { left = glassHit(S, v, 0, cal, [], v.x, v.y + 1.4, v.z); n++; } return [n, left]; };
  eq(shots('9mm')[0], 12, '拳銃 9mm は 12 発'); eq(shots('556')[0], 5, '5.56 は 5 発'); eq(shots('762x39')[0], 4, '7.62×39 は 4 発');
  const sn = shots('762x51'); eq(sn[0], 2, '7.62×51（狙撃銃）は 2 発'); ok(sn[1] > 0, '狙撃銃の 2 発目は中へ抜ける ' + sn[1].toFixed(2));
  const bm = shots('50bmg'); eq(bm[0], 1, '12.7mm は 1 発'); ok(bm[1] > 0.1, '12.7mm は抜ける ' + bm[1].toFixed(2));
  // 当たった所のひび（窓の中の位置）
  v.gl.fill(0); if (v.gh) v.gh.length = 0;
  const Wp = D.win[0].p, pA = vehToWorld(v, Wp[0][0] * 0.8 + Wp[1][0] * 0.2, Wp[0][1] * 0.8 + Wp[3][1] * 0.2, Wp[0][2] * 0.8 + Wp[1][2] * 0.2);
  glassHit(S, v, 0, '556', [], pA[0], pA[1], pA[2]);
  ok(v.gh[0].length === 1 && Math.abs(v.gh[0][0][0] - 0.2) < 0.08 && Math.abs(v.gh[0][0][1] - 0.2) < 0.12, 'ひびは当たった所 ' + JSON.stringify(v.gh[0]));
  // 爆発が近いと割れる（車の前 2m の手榴弾）
  v.gl.fill(0);
  S.blasts.push({ x: v.x + Math.sin(v.yaw) * (D.L / 2 + 1), y: v.y + 1.3, z: v.z + Math.cos(v.yaw) * (D.L / 2 + 1), r: 6, dmg: 100, fall: 1.4, kind: 'frag', by: foe.id, t: 0 });
  run(G, 3, () => ({}));
  ok(v.gl[0] >= GLASS.hp, '前の窓が割れる');
  const tk = S.veh.find(q => VEH[q.type].tank);
  const fwd = [tk.x + Math.sin(tk.yaw) * 4, tk.z + Math.cos(tk.yaw) * 4], back = [tk.x - Math.sin(tk.yaw) * 4, tk.z - Math.cos(tk.yaw) * 4], sideP = [tk.x + Math.cos(tk.yaw) * 2.5, tk.z - Math.sin(tk.yaw) * 2.5];
  eq(armorK(tk, fwd[0], fwd[1]), 0.5, '戦車の前は半分'); eq(armorK(tk, back[0], back[1]), 3, '後ろは 3 倍'); eq(armorK(tk, sideP[0], sideP[1]), 1, '横はそのまま');
  eq(armorK(v, fwd[0], fwd[1]), 1, '車は向きで変わらない');
});

// 12-04 15:11: 戦車は運転手が撃てない 3 人乗りのまま。止まった戦車の空いた砲手・車長の席へ、近くのボットが乗る（目標が近くても）
test('戦車の乗員: 人が運転して止まっている戦車に、近くのボットが砲手・車長として乗る。運転する人がいる間は降りない', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3 })); step(G, {});
  const S = G.S, me = S.actors[0];
  const v = S.veh.find(q => q.team === me.team && VEH[q.type].tank);
  ok(v, '味方の戦車');
  putBy(G, me, v); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.seat === 0, '運転席');
  // 味方のボットを 2 人、戦車の近く（15m）の地面の上へ（準備だけ直した。12-26 1:38 に承認。前は「戦車の高さ＋0.5m」で、地面の 0.4〜0.5m 下から始まり、落ち続ける体のまま乗っていた）
  const mates = S.actors.filter(b => b !== me && b.team === me.team && b.ai && b.alive).slice(0, 2);
  mates.forEach((b, i) => { b.x = v.x + 12 + i * 2; b.z = v.z + 8; b.y = heightAt(G.w, b.x, b.z); b.vx = b.vz = 0; });
  let n = 0;
  for (let i = 0; i < 60 * 20 && n < 2; i++) { step(G, { [me.id]: idle(me) }); n = [1, 2].filter(k => v.seats[k] != null).length; }
  ok(n === 2, '砲手と車長が埋まる ' + JSON.stringify(v.seats));
  for (let i = 0; i < 60 * 20; i++) step(G, { [me.id]: idle(me) });
  ok([1, 2].every(k => v.seats[k] != null), '止まったままでも降りない ' + JSON.stringify(v.seats));
});

// 12-04 12:10・12:30: ぶつかった時の傷みは車の体力に合わせる（どの車も 22m/s の正面衝突で 4 割ほど）。外の席の人は体も打つ。走っている車から降りると体を打つ
test('ぶつかった時: バギーも 22m/s で 4 割ほど（壊れない）・乗っている人は 50 ほど（12-10 18:53 極端にしない）・28m/s なら助からない。装甲の厚い車ほど傷まない。走っている車から降りると速さで傷む', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: false })); step(G, {});
  const S = G.S, me = S.actors[0];
  const q = S.veh.find(v => v.type === 'quad');
  putBy(G, me, q); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.seat === 0, 'バギーに乗った');
  me.hp = me.maxHp = 100;
  const ev = []; crash(S, q, 22, ev);
  const k = 1 - q.hp / q.hp0;
  ok(!q.dead && k > 0.3 && k < 0.5, 'バギーの傷み ' + k.toFixed(2));
  ok(me.alive && me.hp > 40 && me.hp < 60, '乗っている人 ' + me.hp);
  q.hp = q.hp0; me.hp = 100; crash(S, q, 11, []);
  ok(me.hp >= 99, '40km/h までは体を打たない ' + me.hp);
  q.hp = q.hp0; me.hp = 100; crash(S, q, 16.7, []);
  ok(me.hp >= 80 && me.hp <= 90, '60km/h の正面衝突は軽い傷 ' + me.hp);
  { const d = (28.5 - RIDER.crash) ** 2 * RIDER.crashK; ok(d > 110, '100km/h の正面衝突は助からない ' + d.toFixed(0)); }
  q.hp = q.hp0;
  // 装甲の厚い車ほど同じ衝撃で傷まない（12-04 16:00）: 戦車は LUV の 3 割・装甲車は半分
  { const fr = (t) => { const v = S.veh.find(x => x.type === t); if (!v) return null; const h0 = v.hp; crash(S, v, 17, []); const f = (h0 - v.hp) / v.hp0; v.hp = h0; return f; };
    const fh = fr(me.team === 0 ? 'humvee' : 'tigr'), fa = fr(me.team === 0 ? 'lav25' : 'btr82'), ft = fr(me.team === 0 ? 'm1' : 't90');
    ok(fh > 0 && Math.abs(fa / fh - 0.5) < 0.02 && Math.abs(ft / fh - 0.3) < 0.02, `60km/h の傷み LUV ${fh.toFixed(2)}・装甲車 ${fa && fa.toFixed(2)}・戦車 ${ft && ft.toFixed(2)}`); }
  // LUV: 中の席の人は打たない
  const h = S.veh.find(v => v.type === (me.team === 0 ? 'humvee' : 'tigr'));
  const m2 = S.actors.find(b => b !== me && b.team === me.team) || me;
  // 走っている車から降りる: 16m/s で 65 ほど
  me.hp = 100; q.spd = 16; q.lat = 0;
  vehExit(S, G.w, me, [], { force: true });
  ok(!me.veh && me.hp > 25 && me.hp < 45, '16m/s で降りた ' + me.hp);
  ok(Math.hypot(me.vx, me.vz) > 10, '車の速さで出る ' + Math.hypot(me.vx, me.vz).toFixed(1));
});

// 12-04 15:23「弾薬箱とかも乗り物の上に設置できるように」
test('車の上に置いた弾薬箱・クレイモアは車といっしょに動き、車が消えると地面へ落ちる', async () => {
  const { placeAmmo } = await import('../../src/engine/ammobox.js');
  const { placeMine } = await import('../../src/engine/mines.js');
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: false })); step(G, {});
  const S = G.S, me = S.actors[0];
  const v = S.veh.find(q => q.type === (me.team === 0 ? 'humvee' : 'tigr'));
  // 屋根の後ろの方に立って前を向く（前 0.75m に置く）
  const D = VEH[v.type], top = Math.max(...D.hull.map(b => b[4]));
  const p = vehToWorld(v, 0, top, -0.6);
  me.x = p[0]; me.z = p[2]; me.y = p[1]; me.yaw = v.yaw; me.onVeh = v.id; me.vx = me.vz = 0;
  const b = placeAmmo(S, me, 'ammobig', []);
  ok(b.onVeh === v.id && Math.abs(b.y - p[1]) < 0.3, '車の上に置いた ' + b.y.toFixed(2) + ' / ' + p[1].toFixed(2));
  const m = placeMine(S, G.w, me, 'clay', []);
  ok(m.onVeh === v.id, 'クレイモアも車の上');
  const bx = b.x, bz = b.z;
  v.x += 6; v.yaw += 0.3; step(G, { [me.id]: idle(me) });
  ok(Math.hypot(b.x - bx, b.z - bz) > 4, '車といっしょに動く ' + Math.hypot(b.x - bx, b.z - bz).toFixed(2));
  // 車が消える
  S.veh.splice(S.veh.indexOf(v), 1); step(G, { [me.id]: idle(me) });
  ok(b.onVeh == null && Math.abs(b.y - heightAt(G.w, b.x, b.z)) < 0.6, '地面へ落ちた ' + b.y.toFixed(2));
});

// 12-04 15:19「木なども壊れるように…壊れ方はオブジェクトの種類、乗り物の種類、ぶつかり方（速度など）によって」
test('木: 戦車はふつうの木を倒して進み、倒れた幹が残る。LUV は太い木を倒せない。戦車は止めてある車を踏みつぶす', () => {
  const drive = (G, me, v, x, z, yaw, steps) => {
    v.x = x; v.z = z; v.y = heightAt(G.w, x, z); v.yaw = yaw; v.spd = 0; v.lat = 0; v.spin = 0;
    for (let i = 0; i < steps; i++) step(G, { [me.id]: idle(me, { mz: 1 }) });
  };
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: false })); step(G, {});
  const S = G.S, w = G.w, me = S.actors[0];
  const clear = (x, z, r) => !w.boxes.some(b => b.alive && b.x1 > x - r && b.x0 < x + r && b.z1 > z - r && b.z0 < z + r && b.y1 > heightAt(w, x, z) + 0.3) && w.cyls.filter(c => c.alive && Math.hypot(c.x - x, c.z - z) < r).length <= 1;
  // 平らな所の 1 本だけの木（まわり 9m に物がない）
  const trees = w.trees.map(t => w.cyls[t.cyl]).filter(c => c && c.alive && c.r > 0.22 && c.r < 0.27 && clear(c.x, c.z, 9) && Math.abs(heightAt(w, c.x - 8, c.z) - heightAt(w, c.x, c.z)) < 0.6);
  ok(trees.length >= 2, '木 ' + trees.length);
  const tank = S.veh.find(q => VEH[q.type].tank && q.team === me.team);
  putBy(G, me, tank); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  ok(me.veh && me.veh.seat === 0, '戦車の運転席');
  const c1 = trees[0], boxes0 = w.boxes.length;
  drive(G, me, tank, c1.x - 9, c1.z, Math.PI / 2, 60 * 5);
  ok(!c1.alive, '戦車は木を倒す');
  ok(w.boxes.slice(boxes0).some(b => b.kind === 'log' && b.alive), '倒れた幹が残る');
  ok(tank.x > c1.x - 3, '倒して進んだ ' + (tank.x - c1.x).toFixed(1));
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  // LUV と太い木
  const thick = w.trees.map(t => w.cyls[t.cyl]).filter(c => c && c.alive && c.r >= 0.29 && clear(c.x, c.z, 12) && Math.abs(heightAt(w, c.x - 11, c.z) - heightAt(w, c.x, c.z)) < 0.6)[0];
  ok(thick, '太い木');
  const hv = S.veh.find(q => q.type === (me.team === 0 ? 'humvee' : 'tigr'));
  putBy(G, me, hv); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  drive(G, me, hv, thick.x - 30, thick.z, Math.PI / 2, 60 * 5);
  ok(thick.alive, 'LUV は太い木を倒せない（' + VEH[hv.type].name + '）');
  step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
  // 戦車と止めてある車
  const car = w.boxes.find(b => b.alive && b.kind === 'car' && b.mat === M.CAR && clear((b.x0 + b.x1) / 2 - 10, (b.z0 + b.z1) / 2, 4) && Math.abs(heightAt(w, b.x0 - 10, b.z0) - heightAt(w, b.x0, b.z0)) < 0.5);
  ok(car, '止めてある車');
  putBy(G, me, tank); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
  const b1 = w.boxes.length;
  drive(G, me, tank, (car.x0 + car.x1) / 2 - 11, (car.z0 + car.z1) / 2, Math.PI / 2, 60 * 6);
  ok(!car.alive && w.boxes.slice(b1).some(b => b.kind === 'wreck'), '戦車は車をつぶす');
});

// 12-04 16:10「戦車運転席普通に銃で倒される。装甲どうなってるの？…基本爆破物しか効かない仕様じゃないの？」
test('戦車・装甲車の中の人（運転・砲手・車長・後ろの席）には、どの向きから撃っても小銃の弾も 12.7mm も当たらない（車体が止める）', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3 })); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team);
  for (const b of S.actors) if (b !== me && b !== foe) { b.alive = false; b.dead = true; }
  for (const type of [me.team === 0 ? 'm1' : 't90', me.team === 0 ? 'lav25' : 'btr82']) {
    const v = S.veh.find(q => q.type === type), D = VEH[type];
    for (const q of S.veh) if (q !== v) q.z += 200;
    for (const seat of D.tank ? [0, 1, 2] : [0, 4]) {
      if (me.veh) step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
      putBy(G, me, v, 2.6); step(G, { [me.id]: idle(me, { act: [{ a: 'vehIn' }] }) });
      if (me.veh && me.veh.seat !== seat) step(G, { [me.id]: idle(me, { act: [{ a: 'vehSeat', seat }] }) });
      eq(me.veh && me.veh.seat, seat, type + ' の席 ' + seat);
      me.hp = me.maxHp; v.hp = v.hp0;
      const hp0 = me.hp; let vHits = 0;
      // 頭・胸へ、上（45°）・横・前・後ろから
      const e = eyeOf(S, me), tg = [[e[0], e[1], e[2]], [me.x, me.y + 0.9, me.z]];
      for (const [tx, ty, tz] of tg) for (const [ax, ay, az] of [[0, 1, 1], [1, 0.3, 0], [-1, 0.3, 0], [0, 0.5, 1], [0, 0.6, -1], [0.3, 2, 0.2]]) for (const cal of ['556', '50bmg']) {
        const l = Math.hypot(ax, ay, az), dx = -ax / l, dy = -ay / l, dz = -az / l, R = 12;
        S.bullets.push({ x: tx - dx * R, y: ty - dy * R, z: tz - dz * R, vx: dx * 900, vy: dy * 900, vz: dz * 900, pen: 2600, pen0: 2600, k: 1, owner: foe.id, team: foe.team, wid: cal === '556' ? 'm4a1' : 'm2hb', cal, am: 'ap', t: 0, dist: 0, pellet: false, tr: false, lag: 0, skip: foe.id, less: false, shell: null });
        for (const e of run(G, 3, () => ({}))) if (e.e === 'imp' && e.k === 'veh') vHits++;
      }
      ok(me.alive && me.hp === hp0, `${type} の ${D.seats[seat].nm} は撃たれない ${me.hp}`);
      ok(D.tank ? v.hp === v.hp0 : v.hp < v.hp0 && v.hp > v.hp0 * 0.95, `戦車は小銃の弾も 12.7mm も傷まない・装甲車は 12.7mm で少しだけ（16:18） ${v.hp.toFixed(1)}`);
      ok(vHits >= 12, '弾は車体に当たって止まる ' + vHits);
    }
    step(G, { [me.id]: idle(me, { act: [{ a: 'vehOut' }] }) });
    for (const q of S.veh) if (q !== v) q.z -= 200;
  }
});

// 12-04 16:08「戦車の砲弾の攻撃範囲や爆破、爆風をより作り込んで。現状弱いし当たってるのにダメージ判定なしの時がある」
test('戦車の榴弾: 5m までなら倒れ、12m まで傷つき、26m まで爆風で怯む（傷はない）。地面すれすれの爆発でも小さな起伏でさえぎられない。徹甲が足元に当たっても土と破片で少し傷む', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3 }); step(G, {});
  G.S.actors.forEach((b, i) => { b.ai = null; if (b.pid == null) b.pid = 100 + i; });
  const S = G.S, me = S.actors[0], foe = S.actors.find(b => b.team !== me.team);
  for (const b of S.actors) if (b !== me && b !== foe) { b.alive = false; b.dead = true; }
  for (const q of S.veh) q.z += 2000;
  const px = 300, pz = 600;
  const at = (d, kind, sh) => {
    foe.alive = true; foe.dead = false; foe.down = false; foe.hp = 100; foe.stun = 0; foe.supp = 0; foe.deaf = 0;
    foe.x = px; foe.z = pz; foe.y = heightAt(G.w, px, pz);
    me.x = px - 200; me.z = pz; me.y = heightAt(G.w, me.x, me.z);
    const P = SHELL[sh] || { r: 2.2, dmg: 55, fall: 1.2, shock: 7 };
    const bx = px - d, bz = pz;
    S.blasts.push({ x: bx, y: heightAt(G.w, bx, bz) + 0.05, z: bz, r: P.r, dmg: P.dmg, fall: P.fall || 1.4, kind, by: me.id, t: 0, vr: P.vr, shock: P.shock });
    const ev = step(G, { [foe.id]: idle(foe) });
    return { hp: foe.alive && !foe.down ? foe.hp : 0, stun: foe.stun, shock: ev.some(e => e.e === 'shock' && e.id === foe.id) };
  };
  ok(at(4, 'he105', 'he105').hp <= 0, '105mm 4m で倒れる');
  const m = at(8, 'he105', 'he105'); ok(m.hp > 20 && m.hp < 90, '8m で傷つく ' + m.hp.toFixed(0));
  const f = at(18, 'he105', 'he105'); ok(f.hp === 100 && f.stun > 0 && f.shock, '18m は傷まず怯む ' + f.hp + ' ' + f.stun.toFixed(2));
  ok(at(30, 'he125', 'he125').stun === 0, '30m は何もない');
  const ap = at(1.2, 'apimp', null); ok(ap.hp < 100 && ap.hp > 60, '徹甲が 1.2m 先の地面: 少し傷む ' + ap.hp.toFixed(0));
});

// 12-04 16:18「戦車に対して普通の銃でゴリゴリ耐久削れたらかえってリアリティない…銃のパワー、口径などによって変わるように」
test('装甲と弾の強さ: 小銃の弾は戦車・装甲車を傷めず、LUV は半分、バギーはそのまま。12.7mm は戦車を傷めず装甲車は半分。手榴弾は戦車を傷めず、RPG・戦車の砲弾は傷める', () => {
  const G = park(createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, per: 3, rules: { guard: false } })); step(G, {});
  const S = G.S, foe = S.actors[0];
  const of = (t) => S.veh.find(v => v.type === t && v.team !== foe.team) || S.veh.find(v => v.type === t);
  const shot = (v, cal, dmg) => { v.hp = v.hp0; bulletVeh(S, v, dmg, foe.id, [], cal); return v.hp0 - v.hp; };
  const T = of(foe.team === 0 ? 't90' : 'm1'), A = of(foe.team === 0 ? 'btr82' : 'lav25'), H = of(foe.team === 0 ? 'tigr' : 'humvee'), Q = of('quad');
  for (const v of [T, A, H, Q]) v.team = 1 - foe.team;
  eq([T, A, H, Q].map(v => ARMOR(VEH[v.type])).join(','), '9,7,5,0', '装甲');
  eq(shot(T, '556', 30), 0, '5.56mm は戦車を傷めない'); eq(shot(A, '556', 30), 0, '装甲車も'); eq(shot(T, '50bmg', 60), 0, '12.7mm も戦車は傷めない');
  const h556 = shot(H, '556', 30), q556 = shot(Q, '556', 30);
  ok(h556 > 0 && Math.abs(h556 / q556 - 0.5) < 0.01, `LUV は半分 ${h556.toFixed(2)} / ${q556.toFixed(2)}`);
  ok(Math.abs(shot(H, '762x51', 30) - q556) < 1e-6, '7.62×51 は LUV をそのまま');
  const a50 = shot(A, '50bmg', 60), h50 = shot(H, '50bmg', 60); ok(a50 > 0 && Math.abs(a50 / h50 - 0.5) < 0.01, '12.7mm は装甲車を半分');
  eq(shot(H, '9mm', 30), 0, '拳銃の弾は LUV も傷めない');
  // 爆発
  const boom = (v, kind, r, dmg) => { v.hp = v.hp0; const yy = v.yaw + Math.PI / 2; S.blasts.push({ x: v.x + Math.sin(yy) * (VEH[v.type].W / 2 + 0.6), y: v.y + 1, z: v.z + Math.cos(yy) * (VEH[v.type].W / 2 + 0.6), r, dmg, fall: 1.4, kind, by: foe.id, t: 0 }); step(G, {}); return v.hp0 - v.hp; };
  eq(boom(T, 'frag', 5, 140), 0, '手榴弾は戦車を傷めない');
  ok(boom(H, 'frag', 5, 140) > 0, '手榴弾は LUV を傷める');
  ok(boom(T, 'rpg', 4.5, 140) > 200, 'RPG は戦車を傷める');
  ok(boom(T, 'he105', 12, 240) > 100, '戦車の榴弾は戦車を傷める');
});

// 12-04 16:06「電柱戦車で当たる壊れるけど砲台で壊れない…電柱が壊れた時電線が宙に浮いて残り続けるのと電柱は一瞬で消失する…電柱なら折れて倒れる。電線は垂れ下がる」
test('電柱: 車でぶつけても、戦車の榴弾・徹甲・RPG でも折れて倒れる（手榴弾では折れない）。腕木もいっしょに倒れ、寝た柱の当たりが残る。電線は倒れた側が地面まで垂れる。次の試合で元に戻る', () => {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: false }); step(G, {});
  const S = G.S, w = G.w, me = S.actors[0];
  const poles = w.cyls.filter(c => c.alive && c.kind === 'pole' && c.pole && (w.wires || []).some(wi => wi.pa === c.id || wi.pb === c.id));
  ok(poles.length >= 5, '電線のある電柱 ' + poles.length);
  const blast = (c, kind, r, dmg, off) => { S.blasts.push({ x: c.x - off, y: heightAt(w, c.x - off, c.z) + 0.3, z: c.z, r, dmg, fall: 1.4, kind, by: me.id, t: 0 }); return step(G, {}); };
  // 手榴弾 1m では折れない
  let ev = blast(poles[0], 'frag', 5, 140, 1); ok(poles[0].alive, '手榴弾では折れない');
  // 戦車の榴弾 2.5m: 折れて +x へ倒れる
  const c = poles[0], parts = w.poleParts[c.id].map(id => w.boxes[id]), wires = w.wires.filter(wi => wi.pa === c.id || wi.pb === c.id);
  ev = blast(c, 'he105', 12, 240, 2.5);
  ok(!c.alive && ev.some(e => e.e === 'tbreak' && e.id === c.id && e.kind === 'pole'), '榴弾で折れる');
  ok(parts.every(b => !b.alive), '腕木と碍子もいっしょに倒れる');
  const f = w.fallen.find(q => q.id === c.id);
  ok(f && f.dx === 1 && f.dz === 0 && f.h > 8, '爆発から離れる向き（+x）へ倒れる');
  const log = w.boxes.find(b => b.alive && b.kind === 'plog' && b.x0 >= c.x - 0.01 && b.x1 > c.x + 8 && Math.abs((b.z0 + b.z1) / 2 - c.z) < 0.01);
  ok(log && log.y1 - log.y0 < 1.5, '寝た柱の当たり（倒れた向きに細長い）');
  ok(wires.length >= 3 && wires.every(wi => wi.down), '電線は垂れる ' + wires.length);
  for (const wi of wires) { const e2 = wi.pa === c.id ? wi.a : wi.b; ok(Math.abs(e2[1] - heightAt(w, e2[0], e2[2])) < 0.4, '倒れた側のはしは地面 ' + (e2[1] - heightAt(w, e2[0], e2[2])).toFixed(2)); }
  // 徹甲が柱に当たる
  const c2 = poles.find(q => q.alive && Math.hypot(q.x - c.x, q.z - c.z) > 30);
  const y2 = heightAt(w, c2.x, c2.z) + 2;
  S.bullets.push({ x: c2.x, y: y2, z: c2.z - 30, vx: 0, vy: 0, vz: 1500, pen: 9000, pen0: 9000, k: 1, owner: me.id, team: me.team, wid: 'm68', cal: '50bmg', am: 'ap', t: 0, dist: 0, pellet: false, tr: false, lag: 0, skip: me.id, less: false, shell: 'ap105' });
  for (let i = 0; i < 6; i++) step(G, {});
  ok(!c2.alive && w.fallen.some(q => q.id === c2.id && q.dz === 1), '徹甲が当たると弾の向きへ倒れる');
  // RPG
  const c3 = poles.find(q => q.alive && Math.hypot(q.x - c.x, q.z - c.z) > 30 && Math.hypot(q.x - c2.x, q.z - c2.z) > 30);
  blast(c3, 'rpg', 4.5, 140, 1.2); ok(!c3.alive, 'RPG 1.2m で折れる');
  // 次の試合
  restoreWorld(w);
  ok(c.alive && parts.every(b => b.alive) && wires.every(wi => !wi.down && wi.a === wi.a0 && wi.b === wi.b0) && !w.fallen.length, '元に戻る');
  ok(!w.boxes.some(b => b.kind === 'plog'), '寝た柱の当たりも消える');
});

