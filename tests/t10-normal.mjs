// 実際の描画性能とは別に、記録処理のみの負荷と境界条件を固定時計で確認する。
import assert from 'node:assert/strict';
import { performance as clock } from 'node:perf_hooks';
import { Diagnostics } from '../src/app/diagnostics.js';

const app = {
  mode: 'game', paused: false, hidden: false, ctxLost: false,
  game: { S: { t: 1, m: { mode: 'range' } }, p: { alive: true } },
  settings: { fps: 60 }, stage: { w: 844, h: 390 }, canvas: { width: 844, height: 390 },
  input: { enabled: true, ptr: new Map(), hold: new Set(), edges: [], diag: {} },
  hud: { on: true }, fadeEl: { style: { opacity: '0' } }, audio: {},
  renderer: { gl: { isContextLost: () => false } },
};
const before = structuredClone({ ...app, renderer: null });
let now = 0;
globalThis.performance = { now: () => now };
globalThis.document = { visibilityState: 'visible' };
const event = { pointerId: 1, isTrusted: true };
function frame(d, elapsed, consume = true) {
  now += elapsed;
  d.begin(now);
  if (consume) d.consumed(now);
  d.updated(now);
  d.phase = 'render';
  d.drawnAt = performance.now();
  d.phase = 'hud';
  d.finish();
}
const start = clock.now();
const d = new Diagnostics(app);
// 60秒無操作、60秒押したまま、60秒継続して押下と取り出し。
for (let n = 0; n < 10800; n++) {
  if (n === 3600 || n >= 7200) { d.press(event); d.accepted(event); }
  frame(d, 1000 / 60);
}
assert.equal(d.records.length, 0);
assert.deepEqual({ ...app, renderer: null }, before);
assert.equal(d.report().current.fps, 60);
assert.equal(d.report().current.input.pending, null);
// 取り出しが止まっても、押下がなければ入力停止ではない。
for (let n = 0; n < 180; n++) frame(d, 1000 / 60, false);
assert.equal(d.records.length, 0);
d.press(event);
d.accepted(event);
frame(d, 1499, false);
frame(d, 1, false);
assert.equal(d.records.length, 0);
frame(d, 1, false);
assert.equal(d.records[0].type, 'input-stall');
frame(d, 2000, false);
assert.equal(d.records.length, 1);
frame(d, 1);
frame(d, 2499);
assert.equal(d.records.length, 1);
frame(d, 2500);
assert.equal(d.records[1].type, 'loop-gap');
// 背景中の長い空白・背景へ移る直前の押下を、ゲームの停止と混同しない。
for (let i = 0; i < 6; i++) {
  d.press(event);
  document.visibilityState = 'hidden';
  d.visibilityChanged();
  now += 30000;
  document.visibilityState = 'visible';
  d.visibilityChanged();
  frame(d, 16);
}
assert.equal(d.records.length, 2);
assert.equal(d.visibility.length, 8);
assert.equal(d.visibility[0].state, 'hidden');
assert.equal(d.visibility.at(-1).state, 'visible');
for (let i = 0; i < 24; i++) {
  d.exception(Error('failure-' + i));
  d.exception(Error('failure-' + i));
}
assert.equal(d.records.length, 16);
assert.deepEqual(d.records.map(r => r.detail.message), Array.from({ length: 16 }, (_, i) => 'failure-' + (8 + i)));
assert.equal(d.records[0].visibility.length, 8);
console.log('OK 無操作・長押し・通常入力・閾値・背景・保持上限・重複抑制', (clock.now() - start).toFixed(2), 'ms / 0 ステップ');

// 60 Hz相当の時刻列を与える。1秒ごとの定期観測も含む。Nodeの参考値で、合否の性能閾値ではない。
const count = 120000;
function measure() {
  const observer = new Diagnostics(app);
  let samples = 0;
  const t = clock.now();
  for (let i = 0; i < count; i++) {
    const last = observer.sample;
    frame(observer, 1000 / 60);
    if (observer.sample !== last) samples++;
  }
  const ms = clock.now() - t;
  assert.ok(samples > 1900 && samples <= 2000);
  assert.equal(observer.records.length, 0);
  return { ms, samples };
}
measure();
const runs = Array.from({ length: 7 }, measure);
const median = runs.map(r => r.ms).sort((a, b) => a - b)[3];
console.log(JSON.stringify({ node: process.version, count, runs, medianMs: median, usPerFrame: median * 1000 / count, steps: 0 }));
