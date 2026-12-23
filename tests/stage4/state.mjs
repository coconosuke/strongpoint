// 作業1.5（T82 の前半）: 大規模戦の状態の保存と復元。
//  途中で保存 → 別のプロセスで復元 → 同じ入力で続けて、元の試合と状態の全部（人・銃・乗り物・地図・ボットの記憶）が同じか。
//   node tests/stage4.mjs 1.5
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { suite, sha } from './lib.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import { carve, collapseBld, structHit, knockCyl, fellPole, burnCar, carDamage, crushCar, breakPane, addBuilt, removeBuilt, blastCyls } from '../../src/war/destruct.js';
import { heightAt } from '../../src/war/world.js';
import { bldNav } from '../../src/war/inav.js';
import { unpack } from '../../src/engine/pack.js';

const self = fileURLToPath(import.meta.url);
// 保存した中身を、値だけの文にする（同じ入れ物を指しているかどうかは見ない。指し方が違って動きが変わるなら、続けた試合の値が違ってくる）
const plain = (v) => JSON.stringify(v, function (k) { const x = this[k]; return x instanceof Map ? ['M', ...x] : x instanceof Set ? ['S', ...x] : Object.is(x, -0) ? '-0' : typeof x === 'number' && !Number.isFinite(x) ? String(x) : x; });
const text = (G) => { const o = dump(G); o.S = unpack(o.S); if (o.w.add) o.w.add = unpack(o.w.add); return plain(o); };

// 人の入力の台本: 歩く・向く・撃つ・しゃがむ・リロード・土のう・乗り物・投げ物・ハンマーを、番号から決まる乱数で混ぜる
function script(S, pid) {
  const a = S.actors.find(q => q.pid === pid); if (!a) return {};
  const n = Math.floor(S.t / 20), r = (k) => { let h = Math.imul(n * 31 + k, 0x9E3779B1) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  const act = [];
  if (S.t % 20 === 0) {
    if (!a.alive) act.push({ a: 'warDeploy', at: 'hq', cls: ['assault', 'medic', 'support', 'engineer', 'recon'][Math.floor(r(1) * 5)] });
    else {
      const k = Math.floor(r(2) * 12);
      if (k === 0) act.push({ a: 'reload' }); if (k === 1) act.push({ a: 'gear', id: 'frag' }); if (k === 2) act.push({ a: 'switch', slot: 0 });
      if (k === 3) act.push({ a: 'callin', k: 'sandbag' }); if (k === 4) act.push({ a: 'vehIn' }); if (k === 5) act.push({ a: 'vehOut' });
      if (k === 6) act.push({ a: 'gear', id: 'bandage' }); if (k === 7) act.push({ a: 'vault', jump: true }); if (k === 8) act.push({ a: 'spot' });
      if (k === 9) act.push({ a: 'req', k: 'ammo' }); if (k === 10) act.push({ a: 'melee' }); if (k === 11) act.push({ a: 'switch', slot: 1 });
    }
  }
  return { [a.id]: { mx: r(3) * 2 - 1, mz: r(4) * 1.6 - 0.4, yaw: a.yaw + (r(5) - 0.5) * 0.06, pitch: (r(6) - 0.6) * 0.3, stance: r(7) < 0.2 ? 1 : 0, lean: 0, sprint: r(8) < 0.3, fire: r(9) < 0.4 && S.t % 6 < 3, ads: r(10) < 0.4, act: act.length ? act : null } };
}
const run = (G, to, pid, marks) => { while (G.S.t < to) { step(G, pid == null ? {} : script(G.S, pid)); if (marks && G.S.t % marks.every === 0) marks.at.push(sha(text(G))); } return G; };

// 子のプロセス: 保存を読んで、決めた所まで進め、状態の印を書き出す
if (process.argv.includes('--resume')) {
  const i = process.argv.indexOf('--resume'), [file, to, every, pid] = process.argv.slice(i + 1);
  const t0 = performance.now(), G = load(JSON.parse(fs.readFileSync(file, 'utf8'))), ms = performance.now() - t0;
  const marks = { every: +every, at: [sha(text(G))] };
  run(G, +to, pid === '-' ? null : +pid, marks);
  fs.writeFileSync(file + '.out', JSON.stringify({ ms, marks: marks.at, end: text(G) }));
  process.exit(0);
}
// どこが違うか（最初の 1 か所）
function diff(a, b, p = '') {
  if (a === b) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `${p}: ${JSON.stringify(a)?.slice(0, 80)} ≠ ${JSON.stringify(b)?.slice(0, 80)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = diff(a[k], b[k], p + '.' + k); if (d) return d; }
  return null;
}

export default async function () {
  const { check, attempt, done } = suite('1.5', '大規模戦の状態の保存と復元');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage4-'));
  const cases = [
    ['64人・コンクエスト・ボットだけ', { wmode: 'conquest', size: 'medium', seed: 7, roster: [] }, 7200, 12000, null],
    ['128人・コンクエスト・ボットだけ', { wmode: 'conquest', size: 'large', seed: 19, roster: [] }, 6000, 9000, null],
    ['64人・コンクエスト・人1人が台本で操作', { wmode: 'conquest', size: 'medium', seed: 3, roster: [{ pid: 0, name: 'P', team: 0, cls: 'engineer' }] }, 4500, 9000, 0],
    ['ドミネーション 32対32', { wmode: 'domination', size: 'medium', seed: 11, roster: [{ pid: 0, name: 'P', team: 1 }] }, 3600, 6000, 0],
    ['TDM 16対16', { wmode: 'tdm', size: 'medium', seed: 29, roster: [] }, 3600, 6000, null],
  ];
  for (const [name, o, at, to, pid] of cases) await attempt(name, async () => {
    const opt = { map: 'riverbend', mode: 'war', ...o }, every = 600;
    const G = createGame(opt); run(G, at, pid);
    let t = performance.now(); const o1 = dump(G), json = JSON.stringify(o1), msD = performance.now() - t;
    const file = path.join(dir, 'a.json'); fs.writeFileSync(file, json);
    // 始めの印は、戻してすぐの状態
    const marks = { every, at: [sha(text(G))] }; run(G, to, pid, marks); const end = text(G);
    const r = spawnSync(process.execPath, [self, '--resume', file, String(to), String(every), pid == null ? '-' : String(pid)], { encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0) { check(name, false, (r.stderr || '').split('\n').slice(0, 6).join(' | ')); return; }
    const R = JSON.parse(fs.readFileSync(file + '.out', 'utf8')), n = R.marks.findIndex((m, i) => m !== marks.at[i]);
    const w = G.w._mods || { dead: [], blds: [], cyls: [], cars: [] };
    check(`${name}: ${at / 60}秒で保存 → 別のプロセスで復元 → ${to / 60}秒まで、${every / 60}秒ごとの状態が全部同じ`, n < 0 && R.end === end && R.marks.length === marks.at.length,
      n < 0 ? `${(json.length / 1024).toFixed(0)}KB・書く${msD.toFixed(0)}ms・戻す${R.ms.toFixed(0)}ms・壊れた箱${w.dead.length}・倒れた建物${w.blds.filter(b => b.down).length}・倒れた木と柱${w.cyls.length}・建物の道${o1.ai.navs.length}` : `${n}回目の印から違う: ${diff(JSON.parse(end), JSON.parse(R.end))}`);
  });
  await attempt('保存しても元の試合は変わらない', async () => {
    const opt = { map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 11, roster: [] };
    // 見た目の番号（look.seed）は起動してからの通し番号なので、2 つの試合でそろえる
    const A = createGame(opt), look = A.S.actors.map(q => q.look.seed); run(A, 3600); const a = text(A);
    const B = createGame(opt); B.S.actors.forEach((q, i) => { q.look.seed = look[i]; }); while (B.S.t < 3600) { step(B, {}); if (B.S.t % 97 === 0) dump(B); }
    check('保存しても元の試合は変わらない（60秒の間に37回保存した試合と、1回も保存しない試合が同じ）', text(B) === a, diff(JSON.parse(a), JSON.parse(text(B))) || '');
  });
  await attempt('地図', async () => {
    // 壊れ方の全部の種類を 1 つの試合に入れて、箱・段・木・電線・車・建物・引き出しの並びまで同じに戻るか
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 5, bots: false }), { S, w } = G; step(G, {});
    const ev = [], B = w.blds;
    for (const b of B.slice(0, 12)) { const r = b.rect; for (const f of [0.2, 0.5, 0.8]) { carve(w, r[0], b.y + 1.2, r[1] + (r[3] - r[1]) * f, 1.2); carve(w, r[0] + (r[2] - r[0]) * f, b.y + 3.2, (r[1] + r[3]) / 2, 1.2, { force: true }); } }
    const h = B.find(b => b.kind === 'house'); for (let i = 0; i < 3; i++) structHit(w, (h.rect[0] + h.rect[2]) / 2, h.y + 1, (h.rect[1] + h.rect[3]) / 2, 1); collapseBld(w, h);
    const t2 = B.find(b => b.kind === 'shop'); structHit(w, (t2.rect[0] + t2.rect[2]) / 2, t2.y + 1, (t2.rect[1] + t2.rect[3]) / 2, 0.7);
    for (const c of w.cyls.filter(c => c.alive && c.kind === 'tree').slice(0, 5)) knockCyl(w, c, 1, 0.2);
    for (const c of w.cyls.filter(c => c.alive && c.kind === 'pole' && c.pole).slice(0, 3)) fellPole(w, c, 0.1, 1);
    blastCyls(w, w.cyls[40].x, w.cyls[40].y0 + 1, w.cyls[40].z, 'bomb', ev);
    const cars = w.cars.filter(c => c.st === 0); burnCar(w, cars[0].id); carDamage(S, w, cars[1].id, 5000, 1, ev, 0, 0, 0); carDamage(S, w, cars[2].id, 100, 1, ev, 0, 0, 0); crushCar(w, w.boxes[cars[3].ids[0]]);
    for (const b of w.boxes.filter(b => b.kind === 'glass' && b.alive).slice(0, 8)) breakPane(w, b);
    const x = 790, z = 690, y = heightAt(w, x, z), sp = { x0: x, x1: x + 2, z0: z, z1: z + 0.5, y0: y, y1: y + 1, mat: 9, kind: 'sandbag', built: 'sandbag' }; addBuilt(w, sp);
    const sg = { x0: x, x1: x + 2, z0: z + 5, z1: z + 6, y0: y, y1: y + 1, mat: 9, kind: 'sandbag', built: 'sandbag', th: 0.6, cx: x + 1, cz: z + 5.5, L: 2, T: 0.5, segs: [0, 1, 2, 3].map(i => ({ x0: x + i * 0.5, x1: x + i * 0.5 + 0.6, z0: z + 5 + i * 0.2, z1: z + 5.6 + i * 0.2 })) }; addBuilt(w, sg); removeBuilt(w, sp.id);
    w._bdmg = new Map([['1,2,3', 4.5]]); w._carveN = 7; w.boxes[200].ham = 2;
    const shot = () => JSON.stringify({ box: w.boxes, cell: w.cellBox, ramp: w.ramps.map(r => !!r.dead), cyl: w.cyls.map(c => c.alive), deco: w.decos.map(d => !!d.hide), bld: w.blds.map(b => [b.sdmg || 0, !!b.down]), wire: w.wires, car: w.cars, fallen: w.fallen, hit: [...(w._bdmg || [])], n: w._carveN });
    const a = shot(), json = text(G), N = { 足した箱: w.boxes.length - w._mods.base, 壊れた箱: w._mods.dead.length, 段: w._mods.ramps.length, 飾り: w._mods.decos.length, 木と柱: w._mods.cyls.length, 電線: w._mods.wires.length, 車: w._mods.cars.length };
    // 別の試合を始めて地図を戻してから、保存を読む
    createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 6, bots: false });
    const pristine = shot() !== a; load(JSON.parse(json)); const b = shot();
    check('地図の壊れ方の全部の種類が、箱の並びまで同じに戻る', pristine && a === b, a === b ? N : diff(JSON.parse(a), JSON.parse(b)));
    // 次の試合を始めると、元の地図に戻る
    createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 6, bots: false }); const c = shot();
    load(JSON.parse(json)); createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 6, bots: false });
    check('復元した試合の次の試合は、壊れていない地図から始まる', shot() === c, diff(JSON.parse(c), JSON.parse(shot())) || '');
  });
  await attempt('建物の中の道', async () => {
    // 0.1.134 まで: 穴の開いた建物で作った道が、次の試合にも残っていた
    const opt = { map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 5, bots: false }, shape = (n) => JSON.stringify([n.lv, [...n.open], n.exits.map(e => e.k), n.wins.map(q => q.k)]);
    const { w } = createGame(opt), L = w.blds.filter(b => ['house', 'shop', 'bungalow'].includes(b.kind)).slice(0, 8), clean = L.map(b => shape(bldNav(w, b)));
    createGame(opt); for (const b of L) { const r = b.rect; for (const f of [0.2, 0.5, 0.8]) carve(w, r[0], b.y + 1, r[1] + (r[3] - r[1]) * f, 1.2, { force: true }); }
    const hole = L.map(b => shape(bldNav(w, b))); createGame(opt); const next = L.map(b => shape(bldNav(w, b)));
    check('穴の開いた建物の道が、次の試合（穴のない建物）に残らない', hole.some((h, i) => h !== clean[i]) && next.every((h, i) => h === clean[i]), `穴で道が変わった建物 ${hole.filter((h, i) => h !== clean[i]).length}/${L.length}・次の試合で元どおり ${next.filter((h, i) => h === clean[i]).length}/${L.length}`);
  });
  await attempt('違う版の保存', async () => {
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 5, roster: [] }); run(G, 600);
    const o = JSON.parse(text(G)), a = text(G); const bad = [{ ...o, v: o.v + 1 }, { ...o, war: 99 }, null, { ...o, S: { '~': 'r', i: 9 } }];
    const thrown = bad.map(q => { try { load(q); return false; } catch { return true; } });
    check('互換番号が違う・形が違う・壊れた保存は断り、今の試合の地図に触らない', thrown.every(Boolean) && text(G) === a, thrown);
  });
  fs.rmSync(dir, { recursive: true, force: true });
  return done();
}
