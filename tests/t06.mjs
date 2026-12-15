// T05の同じ試験を独立したページに分配。各系列は同じページで100回実行する。
import fs from 'node:fs';
import path from 'node:path';
import { launch, ROOT } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { matrix } from './lib/t05.mjs';
import { openRange, runSequence } from './lib/t05-runner.mjs';

const repeats = 100, workers = 6;
const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const machine = { ...environment(ROOT, [size], seeds), workers, command: 'node tests/t06.mjs', render3D: false, compositor: 'software' };
const out = path.join(ROOT, 'test-results', 'T06');
fs.mkdirSync(out, { recursive: true });
const rows = matrix().map(test => ({ ...test, runs: 0, tracked: 0, total: test.roles.length * 3 * repeats,
  ms: 0, steps: 0, failures: [] }));
const errors = [];
function save() {
  const issues = { 消失: 0, 残留: 0, 二重発火: 0 };
  for (const r of rows) for (const f of r.failures) for (const { what } of f.issues) issues[what] = (issues[what] || 0) + 1;
  const sum = key => rows.reduce((n, r) => n + r[key], 0);
  const complete = rows.length === 48 && rows.every(r => r.runs === repeats);
  const passed = complete && !errors.length && rows.every(r => !r.failures.length && r.tracked === r.total);
  const summary = { complete, passed, runs: sum('runs'), tracked: sum('tracked'), total: sum('total'), issues, errors };
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ machine, repeats, ...summary, rows }, null, 2));
  console.log(new Date().toISOString(), JSON.stringify(summary));
  return passed;
}

async function worker(env, index) {
  const range = await openRange(env, size, seeds.browser);
  const { page, logs } = range;
  Object.assign(machine, range.machine);
  // 反復ページだけで3D描画を省く。入力、ゲームの更新、HUDは通常どおり。
  const pose = await page.evaluate(() => {
    const g = window.__app.game;
    g._render = () => {};
    return { x: g.p.x, y: g.p.y, z: g.p.z, yaw: g.yaw, pitch: g.pitch };
  });
  const assigned = rows.filter((_, i) => i % workers === index);
  for (let run = 1; run <= repeats; run++) {
    for (const row of assigned) {
      // 移動を繰り返して壁に当たらないよう開始位置と方向を揃える。指の状態は引き継ぐ。
      await page.evaluate(({ x, y, z, yaw, pitch }) => {
        const g = window.__app.game;
        Object.assign(g.p, { x, y, z });
        Object.assign(g, { yaw, pitch });
      }, pose);
      const { sent, trace, result } = await runSequence(range, row);
      fs.appendFileSync(path.join(out, row.id + '.jsonl'), JSON.stringify({ run, sent, trace, result }) + '\n');
      row.runs++;
      row.tracked += result.tracked;
      row.ms += trace.ms;
      row.steps += trace.steps;
      if (result.issues.length) {
        row.failures.push({ run, issues: result.issues });
        console.error(row.id, run, result.issues);
      }
    }
    if (index === 0 && (run === 1 || run % 5 === 0)) save();
  }
  const lastError = await page.evaluate(() => window.__app._lastErr);
  if (lastError) errors.push(lastError);
  errors.push(...logs.filter(x => x.startsWith('pageerror:')));
  await page.context().close();
}

for (const r of rows) fs.writeFileSync(path.join(out, r.id + '.jsonl'), '');
save();
// 反復時のHUDはソフトウェア合成。停止中の3D画面を毎回SwiftShaderで合成しない。
const env = await launch(['--disable-gpu-compositing']);
try {
  const jobs = await Promise.allSettled(Array.from({ length: workers }, (_, i) => worker(env, i)));
  for (const job of jobs) if (job.status === 'rejected') errors.push(String(job.reason));
  machine.end = new Date().toISOString();
  if (!save()) process.exitCode = 1;
} finally {
  await env.close();
}
