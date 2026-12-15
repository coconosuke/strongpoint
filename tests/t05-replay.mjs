// 成功した本計測を再照合し、検出器が異常を見逃さないか記録のコピーで確認する。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { matrix, audit } from './lib/t05.mjs';

const read = id => JSON.parse(fs.readFileSync(new URL('../test-results/T05/all/' + id + '.json', import.meta.url)));
const report = read('results');
assert.ok(report.complete && report.full && !report.machine.errors.length);
assert.equal(report.rows.length, 48);
assert.equal(report.total, 396);
assert.equal(report.tracked, report.total);
const cases = matrix();
assert.equal(new Set(cases.map(c => JSON.stringify([c.down, c.up]))).size, 48);
const changes = [
  ['消失', t => t.contacts.splice(1, 1)],
  ['消失', t => t.pointers.splice(0, 1)],
  ['二重発火', t => t.pointers.push(t.pointers[0])],
  ['残留', t => t.final.hold.push('fire')],
  ['二重発火', t => t.frames[0].edges.push(['fire', 'down'])],
  ['不一致', t => { t.frames[0].dx += 20; }],
];
for (const test of cases) {
  const { test: saved, sent, trace, result } = read(test.id);
  assert.deepEqual(saved, test);
  assert.equal(sent.length, test.roles.length * 3);
  assert.deepEqual(audit(test, sent, trace), result);
  assert.deepEqual(result.issues, []);
  for (const [name, change] of changes) {
    const copy = structuredClone(trace);
    change(copy);
    assert.ok(audit(test, sent, copy).issues.some(i => i.what === name), test.id + ' ' + name);
  }
}
console.log(`T05 再照合 ${cases.length}通り・${report.total}イベント、模擬異常 ${cases.length * changes.length}件を検出`);
