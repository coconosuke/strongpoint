// node tools/build.mjs && node tests/t05.mjs [T05-01 ...]
import fs from 'node:fs';
import path from 'node:path';
import { openRange, runSequence } from './lib/t05-runner.mjs';
import { launch, ROOT } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { matrix, labels } from './lib/t05.mjs';

const ids = process.argv.slice(2);
const all = matrix();
const cases = all.filter(c => !ids.length || ids.includes(c.id));
if (ids.some(id => !cases.some(c => c.id === id))) throw Error('未知の試験ID');
const out = path.join(ROOT, 'test-results', 'T05', ids.length ? 'partial' : 'all');
fs.mkdirSync(out, { recursive: true });
const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const machine = environment(ROOT, [size], seeds);
machine.command = ['node', 'tests/t05.mjs', ...ids].join(' ');
const rows = [];
const order = roles => roles.map(r => labels[r]).join('→');
function save() {
  const total = cases.reduce((n, c) => n + c.roles.length * 3, 0);
  const tracked = rows.reduce((n, c) => n + c.tracked, 0);
  const failed = rows.filter(c => c.issues.length).map(c => c.id);
  const complete = cases.length === rows.length;
  const report = { machine, complete, full: !ids.length, total, tracked, failed, rows };
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2));
  const md = ['# T05 複数指操作', '', `実行 ${rows.length}/${cases.length} 通り・追跡 ${tracked}/${total} 件・異常 ${failed.length} 通り`, '',
    '| ID | 本数 | 押し順 | 離し順 | 追跡 | 実時間 ms | ステップ | 異常 |', '|---|---:|---|---|---:|---:|---:|---|'];
  for (const r of rows) {
    const errors = r.issues.map(i => [i.n, i.role, i.type, i.what, i.where].filter(Boolean).join(' '));
    md.push(`| ${r.id} | ${r.roles.length} | ${order(r.down)} | ${order(r.up)} | ${r.tracked}/${r.total} | ${r.ms.toFixed(1)} | ${r.steps} | ${errors.join('、') || 'なし'} |`);
  }
  fs.writeFileSync(path.join(out, 'summary.md'), md.join('\n') + '\n');
  return { complete, tracked, total, failed };
}

save(); // 最初の試験で中断しても前回の完走記録を表示しない
const env = await launch();
try {
  const range = await openRange(env, size, seeds.browser);
  Object.assign(machine, range.machine);
  for (const test of cases) {
    const { sent, trace, result } = await runSequence(range, test);
    fs.writeFileSync(path.join(out, test.id + '.json'), JSON.stringify({ test, sent, trace, result }, null, 2));
    rows.push({ ...test, ...result, ms: trace.ms, steps: trace.steps });
    console.log(test.id, order(test.down), '/', order(test.up), `${result.tracked}/${result.total}`,
      `${trace.ms.toFixed(1)} ms / ${trace.steps} ステップ`, JSON.stringify(result.issues));
    save();
  }
  machine.errors = range.logs.filter(x => x.startsWith('pageerror:'));
  const report = save();
  console.log(report);
  if (!report.complete || report.tracked !== report.total || report.failed.length || machine.errors.length) process.exitCode = 1;
} finally {
  await env.close();
}
