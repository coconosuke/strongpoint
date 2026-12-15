// 成功した本計測の各行を再照合。欠番、重複、集計や保存結果との違いも失敗にする。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { matrix, audit, labels } from './lib/t05.mjs';

const read = file => fs.readFileSync(new URL('../test-results/T06/' + file, import.meta.url), 'utf8');
const report = JSON.parse(read('results.json'));
assert.ok(report.complete && report.passed);
assert.equal(report.rows.length, 48);
assert.equal(report.repeats, 100);
assert.deepEqual(report.errors, []);
assert.deepEqual(report.issues, { 消失: 0, 残留: 0, 二重発火: 0 });
console.log('# T06 複数指操作の反復\n');
console.log('| ID | 押し順 | 離し順 | 回数 | 追跡 | 累計 ms | 累計ステップ |');
console.log('|---|---|---|---:|---:|---:|---:|');
const order = roles => roles.map(r => labels[r]).join('→');
let count = 0;
for (const test of matrix()) {
  const row = report.rows.find(r => r.id === test.id);
  for (const k of ['roles', 'down', 'up']) assert.deepEqual(row[k], test[k]);
  const lines = read(test.id + '.jsonl').trimEnd().split('\n');
  assert.equal(lines.length, 100);
  let ms = 0, steps = 0, tracked = 0;
  for (const [i, line] of lines.entries()) {
    const { run, sent, trace, result } = JSON.parse(line);
    assert.equal(run, i + 1);
    assert.equal(sent.length, test.roles.length * 3);
    assert.deepEqual(audit(test, sent, trace), result);
    assert.deepEqual(result.issues, []);
    assert.equal(result.tracked, sent.length);
    assert.ok(trace.ms > 0 && trace.steps > 0);
    tracked += result.tracked;
    ms += trace.ms;
    steps += trace.steps;
  }
  assert.deepEqual([row.runs, row.tracked, row.total, row.ms, row.steps], [100, tracked, tracked, ms, steps]);
  count += tracked;
  console.log(`| ${test.id} | ${order(test.down)} | ${order(test.up)} | 100 | ${tracked}/${tracked} | ${ms.toFixed(1)} | ${steps} |`);
}
assert.deepEqual([report.runs, report.total, report.tracked, count], [4800, 39600, 39600, 39600]);
console.log('\n48系列×100回、39,600/39,600イベント。消失・残留・二重発火は各0件。');
