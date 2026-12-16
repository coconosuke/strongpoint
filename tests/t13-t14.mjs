// T13/T14。SP-022/023 と同じ区間を毎回新しい Node プロセスで計測する。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { VERSION, COMPAT } from '../src/engine/data/version.js';
import { environment } from './lib/report.mjs';

const root = path.resolve(import.meta.dirname, '..');
const tasks = [
  { task: 'T13', reference: 'SP-022', size: 'medium', players: 64, limit: 6 },
  { task: 'T14', reference: 'SP-023', size: 'large', players: 128, limit: 12 },
];
const options = { mode: 'war', map: 'riverbend', wmode: 'conquest', seed: 3, roster: [] };
const warmup = 7200, steps = 3600, repeats = 3;
const passes = (ms, limit) => ms < limit * steps;

async function trial({ size, players }) {
  const { createGame, step } = await import('../src/engine/engine.js');
  const start = new Date().toISOString();
  const G = createGame({ ...options, size });
  const S = G.S;
  assert.equal(S.dt, 1 / 60);
  assert.equal(S.t, 0);
  assert.equal(S.seed, options.seed);
  assert.equal(S.actors.length, players);
  for (const team of [0, 1]) assert.equal(S.actors.filter(a => a.team === team).length, players / 2);
  const before = Date.now();
  for (let i = 0; i < warmup; i++) step(G, {});
  const from = S.t;
  const t = Date.now();
  let kills = 0;
  for (let i = 0; i < steps; i++) for (const e of step(G, {})) if (e.e === 'kill') kills++;
  const ms = Date.now() - t;
  assert.equal(from, warmup);
  assert.equal(S.t - from, steps);
  assert.ok(ms > 0 && !S.m.over);
  return { pid: process.pid, start, warmupMs: t - before, from, to: S.t, steps, ms, kills, msPerStep: ms / steps };
}

function run() {
  const base = JSON.parse(fs.readFileSync(path.join(root, 'tests/baselines/T12-0.1.116.json'), 'utf8'));
  const machine = environment(root, [], { performance: options.seed });
  machine.command = 'node tests/t13-t14.mjs';
  const differences = ['os', 'cpu', 'node', 'available', 'workers'].filter(k => machine[k] !== base.node[k]);
  const result = { machine, differences, version: VERSION, compat: COMPAT, options, warmup, steps, repeats,
    device: { name: base.target.device, section3: '未計測' }, tasks: [], complete: false };
  const parent = path.join(root, 'test-results/T13-T14');
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'run-'));
  const save = () => fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(result, null, 2));
  console.log(dir);
  save();
  try {
    assert.equal(base.node.seed, options.seed);
    assert.equal(base.node.warmupSteps, warmup);
    for (const task of tasks) {
      const { limit, reference } = task;
      // 閾値と同値は不合格。判定前に小数を丸めない。
      assert.ok(passes(limit * steps - 1, limit));
      assert.ok(!passes(limit * steps, limit) && !passes(limit * steps + 1, limit));
      const baseline = base.node.values.find(v => v.id === reference);
      assert.equal(baseline.timing.steps, steps);
      const t12 = baseline.timing.ms / steps;
      const row = { ...task, t12, runs: [] };
      result.tasks.push(row);
      for (let i = 1; i <= repeats; i++) {
        const out = execFileSync(process.execPath, [import.meta.filename, '--trial', task.task], { encoding: 'utf8' });
        const r = JSON.parse(out);
        const ok = passes(r.ms, limit);
        row.runs.push({ trial: i, ...r, ok, deltaMs: r.msPerStep - t12 });
        save();
        console.log(task.task, i, r.ms, 'ms /', r.steps, 'ステップ', r.msPerStep.toFixed(4), 'ms', ok ? '合格' : '不合格');
      }
      const values = row.runs.map(r => r.msPerStep);
      row.passed = row.runs.filter(r => r.ok).length;
      row.mean = row.runs.reduce((sum, r) => sum + r.ms, 0) / (steps * repeats);
      row.deltaPercent = 100 * (row.mean / t12 - 1);
      row.spread = Math.max(...values) - Math.min(...values);
      row.minMargin = limit - Math.max(...values);
      save();
    }
    result.complete = true;
    result.automaticPass = result.tasks.every(r => r.passed === repeats);
    if (!result.automaticPass) process.exitCode = 1;
  } catch (e) {
    result.error = String(e.stack || e);
    throw e;
  } finally {
    save();
  }
}

if (process.argv[2] === '--trial') {
  console.log(JSON.stringify(await trial(tasks.find(t => t.task === process.argv[3]))));
} else run();
