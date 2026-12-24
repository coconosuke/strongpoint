// RIVERBEND の実地形で固定入力を再生。各ケースは独立した試合で、移動中に位置を補正しない。
import fs from 'node:fs';
import path from 'node:path';
import { createGame, step, idle } from '../src/engine/engine.js';
import { VERSION, COMPAT } from '../src/engine/data/version.js';
import { eyeUnder } from '../src/engine/swim.js';
import { heightAt, groundAt } from '../src/war/world.js';
import { VEH, vehToWorld } from '../src/war/vehicles.js';
import { park } from './lib/park.mjs';

const parent = path.resolve(import.meta.dirname, '../test-results/T15-T16');
fs.mkdirSync(parent, { recursive: true });
const dir = fs.mkdtempSync(path.join(parent, 'run-'));
console.log(dir);
const result = { version: VERSION, compat: COMPAT, start: new Date().toISOString(), node: process.version,
  map: 'riverbend', mode: 'conquest', cases: [], complete: false };
const save = () => fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(result, null, 2));
const pos = a => [a.x, a.y, a.z];
const yawX = Math.PI / 2;

function trial(group, route, seed, test, crew = false) {
  const G = createGame({ map: result.map, mode: 'war', wmode: result.mode, size: crew ? 'medium' : 'large',
    seed, bots: crew, per: 3 });
  step(G, {});
  const { S, w } = G, a = S.actors[0];
  if (crew) S.actors.forEach((b, i) => { b.ai = null; b.pid ??= 100 + i; });
  const start = S.t, t = performance.now();
  const row = { group, route, seed, issues: {} };
  const check = (ok, key) => {
    if (!ok && !row.issues[key]) row.issues[key] = { step: S.t - start, pos: pos(a), hp: a.hp,
      alive: a.alive, down: a.down, swim: !!a.swim, dive: !!a.dive, o2: a.o2 };
  };
  const put = (x, z, yaw, y = heightAt(w, x, z)) => {
    Object.assign(a, { x, y, z, yaw, pitch: 0, vx: 0, vy: 0, vz: 0 });
    row.start = pos(a);
  };
  const tick = (input = {}, others = {}) => {
    const ev = step(G, { ...others, [a.id]: { ...idle(a), stance: 0, pitch: 0, ...input } });
    check(!(a.hp <= 0 && a.alive), 'HP0生存');
    check(pos(a).every(Number.isFinite) && a.o2 >= 0 && a.o2 <= 1 && a.alive !== a.dead, '状態不整合');
    return ev;
  };
  const run = (n, input) => { for (let i = 0; i < n; i++) tick(input); };
  // 進行方向の1秒ごとの実変位と終点を両方検査。橋脚との意図した接触は別経路。
  const cross = (axis, sign, target, limit, input, verify) => {
    let prev = a[axis], min = Infinity;
    for (let i = 1; i <= limit && sign * (target - a[axis]) > 0; i++) {
      const ev = tick(typeof input === 'function' ? input() : input);
      verify(ev);
      if (i % 60 === 0) {
        min = Math.min(min, sign * (a[axis] - prev));
        prev = a[axis];
      }
    }
    row.minProgress = min;
    row.target = target;
    check(min > 0.1 && sign * (a[axis] - target) >= 0, '経路停止');
  };
  try {
    test({ S, a, w, row, put, tick, run, check, cross });
  } catch (e) { row.issues.exception = String(e.stack || e); }
  row.end = pos(a);
  row.ms = performance.now() - t;
  row.steps = S.t - start;
  row.ok = !Object.keys(row.issues).length;
  result.cases.push(row);
  if (!row.ok) console.log('NG', group, route, Object.keys(row.issues).join('/'));
  save();
}

function water(i) {
  const dirX = i % 2 ? -1 : 1, yaw = dirX * yawX;
  const zFord = [410, 575, 850, 1170][Math.floor(i / 5)] + (i % 5 - 2);
  const seed = i + 1;
  trial('浅瀬', { z: zFord, dirX }, seed, ({ a, w, put, cross, check, row }) => {
    const x = w.riverX(zFord), d = w.riverS(zFord) * 14;
    put(x - dirX * d, zFord, yaw);
    row.maxWet = 0;
    cross('x', dirX, x + dirX * d, 1200, { mz: 1 }, () => {
      row.maxWet = Math.max(row.maxWet, a.wet);
      check(!a.swim && !a.dive && !eyeUnder(a) && a.o2 === 1 && a.hp === a.maxHp, '誤水没');
    });
    check(row.maxWet > 0.3 && row.maxWet < 1.25 && a.ground && a.alive, '渡渉');
  });

  const zDeep = (i < 10 ? 650 : 760) + i % 10 - 5;
  trial('深水', { z: zDeep }, seed, ({ a, w, put, run, tick, check, row }) => {
    put(w.riverX(zDeep), zDeep, 0, w.waterLevel(zDeep) - 0.6);
    run(180);
    const start = a.z;
    for (let j = 0; j < 180; j++) {
      tick({ mz: 1 });
      check(a.swim && !a.dive && !eyeUnder(a) && a.o2 === 1, '誤水没');
    }
    row.surfaceM = a.z - start;
    check(row.surfaceM > 2.5, '経路停止');
    run(120, { stance: 1, mz: 1, pitch: -0.8 });
    row.diveO2 = a.o2;
    check(a.swim && a.dive && eyeUnder(a) && a.o2 < 1 && a.o2 > 0, '潜水');
    run(600);
    check(a.swim && !a.dive && !eyeUnder(a) && a.o2 === 1 && a.hp === a.maxHp, '浮上回復');
    // 実際に酸素を使い切り、ダウンを経ずに死亡。本陣からの再出撃まで追跡する。
    let damage = 0;
    for (let j = 1; j <= 2100 && a.alive; j++) {
      const ev = tick({ stance: 1, mz: 0.5, pitch: -1.4 });
      if (a.o2 === 0) row.emptyAt ??= j;
      if (ev.some(e => e.e === 'drown' && e.id === a.id)) damage++;
      check(!a.down && (!damage || a.o2 === 0), '溺水判定');
    }
    row.damage = damage;
    check(damage > 0 && a.dead && !a.alive && !a.down, '溺水死亡');
    if (!a.dead) return;
    tick({ act: [{ a: 'warDeploy', at: 'hq' }] });
    for (let j = 0; j < 1200 && !a.alive; j++) tick();
    check(a.alive && !a.dead && a.hp === a.maxHp && !w.waterAt(a.x, a.z), '本陣再出撃');
    check(!a.swim && !a.dive && !eyeUnder(a) && !a.drownT && a.o2 === 1, '再出撃時の水中状態');
    run(60);
    row.o2After1s = a.o2;
    check(!a.swim && !a.dive && !a.drownT && a.o2 === 1, '再出撃後の酸素');
  });

  const z = i < 10 ? 700 : 1000, lane = Math.floor(i % 10 / 2) - 2;
  bridge(i, z, lane);
  for (const long of [false, true]) underBridge(i, z, lane, long);
}

function bridge(i, z, lane, sprint = false) {
  const dirX = i % 2 ? -1 : 1, yaw = dirX * yawX, seed = i + 1;
  trial(sprint ? '橋上走行' : i < 20 ? '橋上' : '橋上外側', { z, lane, dirX }, seed, ({ a, w, put, cross, check, row }) => {
    const b = w.bridges.find(b => b.z0 < z && b.z1 > z);
    put(dirX > 0 ? b.x0 - 3 : b.x1 + 3, z + lane, yaw);
    let prevY = a.y;
    row.maxStep = 0;
    cross('x', dirX, dirX > 0 ? b.x1 + 3 : b.x0 - 3, 1500, { mz: 1, sprint }, () => {
      row.maxStep = Math.max(row.maxStep, Math.abs(a.y - prevY));
      prevY = a.y;
      check(row.maxStep <= 0.38 && a.ground, '岸との接続');
      check(!a.swim && !a.dive && !eyeUnder(a) && a.wet === 0 && a.o2 === 1 && a.hp === a.maxHp, '誤水没');
      if (a.x > b.x0 && a.x < b.x1) check(a.y > w.waterLevel(a.z) + 2 && a.ground, '橋面接地');
    });
  });
}

function underBridge(i, z, lane, long) {
  const dirZ = i % 2 ? -1 : 1, seed = i + 1;
  trial(long ? '橋下連続潜水' : '橋下', { z, lane, dirZ }, seed, ({ a, w, put, run, cross, check, row }) => {
    const from = z - dirZ * 9, x = w.riverX(z) + lane * 0.5;
    put(x, from, dirZ > 0 ? 0 : Math.PI, w.waterLevel(from) - 0.6);
    run(180);
    run(90, { stance: 1, mz: 1, pitch: -1.2 });
    const o2 = a.o2;
    let inside = 0, under = 0, damage = 0;
    // 18m全て潜ると正常でも酸素が尽きる。浮上を挟む走行と、酸欠を伴う連続潜水の両方を測る。
    const command = () => ({ stance: long || dirZ * (a.z - z) < 0 ? 1 : 0, mz: 1 });
    cross('z', dirZ, z + dirZ * 9, 1500, command, ev => {
      const hurt = ev.some(e => e.e === 'drown' && e.id === a.id);
      if (hurt) damage++;
      if (Math.abs(a.z - z) < 4) { inside++; if (eyeUnder(a)) under++; }
      check(a.swim && a.alive && (long ? a.dive && eyeUnder(a) : a.hp === a.maxHp && a.o2 > 0), '水中移動');
      check(!hurt || (long && a.o2 === 0 && eyeUnder(a)), '酸欠前のダメージ');
      check(a.y < w.waterLevel(a.z) && !a.ground, '橋面への吸着');
    });
    Object.assign(row, { inside, under, damage, o2: a.o2 });
    check(inside > 0 && under > 0 && (long ? damage > 0 && a.o2 === 0 : !damage && !eyeUnder(a)), '橋下通過');
    check(o2 < 1 && o2 > 0, '潜水酸素');
    run(180);
    const hp = a.hp;
    run(420);
    check(a.alive && !eyeUnder(a) && !a.dive && a.o2 === 1 && a.hp >= hp && (long || hp === a.maxHp), '誤水没');
  });
}

for (let i = 0; i < 20; i++) water(i);
for (const lane of [-4, -3, 3, 4]) for (const i of [20, 21]) bridge(i, 1000, lane);
for (const lane of [-4, -3, -2, 2, 3, 4]) for (const i of [20, 21]) bridge(i, 1000, lane, true);
for (const z of [700, 1000]) trial('橋脚', { z }, 3, ({ a, w, put, tick, run, check, row }) => {
  const x = w.riverX(z);
  const pier = w.boxes.find(b => b.kind === 'pier' && b.x0 > x && b.x0 < x + 10 && b.z0 < z && b.z1 > z);
  put(x, z, yawX, w.waterLevel(z) - 0.6);
  run(180);
  run(60, { stance: 1, mz: 1, pitch: -1 });
  for (let i = 0; i < 600; i++) {
    tick({ stance: 1, mz: 1 });
    check(a.x < pier.x0 && a.swim && eyeUnder(a), '橋脚すり抜け');
  }
  row.gap = pier.x0 - a.x;
  check(Math.abs(row.gap - 0.3) < 0.02, '橋脚接触');
  const before = a.x;
  run(180, { stance: 1, mz: -1 });
  check(a.x < before - 1, '橋脚離脱');
});

// T16。階段全棟・屋上と既存の車上経路は既存単体でも確認する。
trial('斜面', { z: 420 }, 3, ({ a, w, put, run, cross, check, row }) => {
  const z = 420, x = w.riverX(z) + 16 * w.riverS(z);
  put(x, z, yawX);
  run(20);
  const contact = () => check(a.ground && Math.abs(a.y - heightAt(w, a.x, a.z)) < 0.05, '接地');
  cross('x', 1, x + 8, 240, { mz: 1 }, contact);
  run(30);
  const at = pos(a);
  run(180);
  row.slide = Math.hypot(a.x - at[0], a.z - at[2]);
  check(row.slide < 0.01 && a.y > row.start[1] + 3, '斜面静止');
  cross('x', -1, x, 240, { yaw: -yawX, mz: 1 }, contact);
});

trial('窓', { building: 4, pane: 140 }, 3, ({ a, w, put, run, tick, check, row }) => {
  const pane = w.boxes[140], x = (pane.x0 + pane.x1) / 2, z = (pane.z0 + pane.z1) / 2;
  check(pane.bld === 4 && pane.kind === 'glass' && pane.alive, '窓特定');
  put(x, z + 0.85, Math.PI);
  run(15);
  tick({ mz: 1, act: [{ a: 'vault', over: 1 }] });
  check(!!a.vault, '乗り越え開始');
  run(120);
  row.broken = !pane.alive;
  check(!pane.alive && a.z < z - 0.3 && a.ground && !a.vault && a.hp === a.maxHp, '窓通過');
  const at = pos(a);
  run(60);
  check(Math.hypot(a.x - at[0], a.z - at[2]) < 0.01, '窓着地後の滑り');
});

trial('屋根', { building: 4, ridgeZ: 687 }, 3, ({ a, w, put, tick, check, row }) => {
  const r = w.ramps.find(q => q.kind === 'roof' && q.dir === 'n' && q.bld === 4);
  const x = (r.x0 + r.x1) / 2, z = r.z1 - 0.8;
  put(x, z, Math.PI, groundAt(w, x, z, 200));
  a.st = 2;
  const far = w.ramps.find(q => q.kind === 'roof' && q.dir === 's' && q.bld === 4);
  check(r.z0 === far.z1 && r.z0 === row.route.ridgeZ, '棟特定');
  row.top = a.y;
  for (let j = 0; j < 900; j++) {
    tick({ mz: 1, stance: 2 });
    row.top = Math.max(row.top, a.y);
    if (a.z >= far.z0) check(a.ground && Math.abs(a.y - groundAt(w, a.x, a.z, 200)) < 0.05, '屋根接地');
    else if (!a.ground) row.offEdge ??= j + 1;
  }
  check(row.offEdge && a.alive && a.ground && a.z < far.z0, '軒先から着地');
  check(a.z < r.z0 - 0.5 && row.top > r.y1 - 0.15, '棟通過');
});

for (const turn of [-1, 1]) trial('車上', { turn }, 3, ({ a, S, w, put, run, tick, check, row }) => {
  park({ S, w });
  const v = S.veh.find(q => q.team === a.team && q.type === 'humvee');
  const mate = S.actors.find(p => p !== a && p.team === a.team);
  const d = VEH[v.type].L / 2 + 0.6;
  put(v.x + Math.sin(v.yaw) * d, v.z + Math.cos(v.yaw) * d, v.yaw + Math.PI);
  run(10);
  tick({ act: [{ a: 'vault', jump: 1 }] });
  run(60);
  check(a.onVeh === v.id && a.y - v.y > 1.1, '車上接地');
  mate.x = v.x + Math.cos(v.yaw) * 2.6;
  mate.z = v.z - Math.sin(v.yaw) * 2.6;
  mate.y = heightAt(w, mate.x, mate.z);
  const drive = input => tick({}, { [mate.id]: { ...idle(mate), ...input } });
  drive({ act: [{ a: 'vehIn', id: v.id }] });
  const local = [...a.onL], start = pos(v), initialYaw = v.yaw;
  row.maxDrift = 0;
  for (let j = 0; j < 150; j++) {
    drive({ mz: 0.6, mx: j < 70 ? 0 : turn * 0.55 });
    const [x, y, z] = vehToWorld(v, ...local);
    row.maxDrift = Math.max(row.maxDrift, Math.hypot(a.x - x, a.y - y, a.z - z));
    check(a.onVeh === v.id && a.ground && a.hp === a.maxHp, '車上追従');
  }
  row.distance = Math.hypot(v.x - start[0], v.z - start[2]);
  row.angle = Math.atan2(Math.sin(v.yaw - initialYaw), Math.cos(v.yaw - initialYaw));
  check(row.distance > 6 && Math.abs(row.angle) > 0.1 && row.maxDrift < 0.4, '旋回追従');
  check(Math.abs((a.rideTurn || 0) - row.angle) < 0.01, '向き追従');
}, true);

result.complete = true;
save();
for (const [group, rows] of Object.entries(Object.groupBy(result.cases, r => r.group))) {
  console.log(group, rows.filter(r => r.ok).length + '/' + rows.length,
    rows.reduce((s, r) => s + r.ms, 0).toFixed(1), 'ms /', rows.reduce((s, r) => s + r.steps, 0), 'ステップ');
}
if (result.cases.some(r => !r.ok)) process.exitCode = 1;
