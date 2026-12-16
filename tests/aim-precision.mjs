// 指1本の微小な入力を実際のInput・補間・視点計算へ流す。実機のイベント列とは区別する。
import fs from 'node:fs';
import path from 'node:path';
import { launch, ROOT } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { Match } from '../src/app/game.js';
import { DEFAULTS, adsSensK } from '../src/app/settings.js';
import { VERSION, COMPAT } from '../src/engine/data/version.js';
import { m4, m4lookAt } from '../src/render/math.js';

const parent = path.join(ROOT, 'test-results/aim-precision');
fs.mkdirSync(parent, { recursive: true });
const dir = fs.mkdtempSync(path.join(parent, 'run-'));
console.log(dir);
const size = { w: 844, h: 390 }, dpr = 3, data = { version: VERSION, compat: COMPAT, complete: false,
  machine: environment(ROOT, [size], {}), results: [] };
data.machine.deviceScaleFactor = dpr;
data.machine.command = 'node tests/aim-precision.mjs';

// 1イベントごとに静止する細かな操作。30/60/120Hz連続入力の試験とは分ける。
function replay({ kind, axis, step, fps, button }) {
  const input = window.probe;
  input.reset();
  const area = button ? document.querySelector('button') : document.body;
  let now = 1000;
  Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
  const coords = i => ({ clientX: 500 + (axis === 'y' ? 0 : i * step), clientY: 200 + (axis === 'x' ? 0 : i * step) });
  function send(type, i, merged = 0) {
    const point = coords(i);
    const init = { pointerType: 'touch', pointerId: 4, bubbles: true, buttons: 1 };
    if (merged || (type === 'pointerup' && kind.startsWith('merged'))) {
      point.clientX = Math.round(point.clientX);
      point.clientY = Math.round(point.clientY);
    }
    const e = new PointerEvent(type, { ...init, ...point });
    Object.defineProperty(e, 'timeStamp', { value: now });
    if (merged) {
      const samples = [ { ...coords(i), timeStamp: now } ];
      if (merged === 2) samples.unshift({ ...coords(i - 0.5), timeStamp: now - 2 });
      Object.defineProperty(e, 'getCoalescedEvents', { value: () => samples });
    }
    area.dispatchEvent(e);
  }
  const frames = [];
  const take = delay => {
    now += delay;
    const { lookDX, lookDY } = input.take();
    frames.push([lookDX, lookDY]);
  };
  send('pointerdown', 0);
  for (let i = 1; i <= 16; i++) {
    if (kind === 'up' && i === 16) break;
    send('pointermove', i, kind === 'merged1' ? 1 : kind === 'merged2' ? 2 : 0);
    take(fps ? 1000 / fps : 32);
  }
  send(kind === 'cancel' ? 'pointercancel' : 'pointerup', kind === 'cancel' ? 100 : 16);
  take(32); take(32);
  delete performance.now;
  return frames;
}

function measure(zoom, test, frames) {
  const { axis, step, fps } = test;
  const settings = { ...DEFAULTS, aimAssist: 'off', gyro: 'off' };
  const p = { alive: true, st: 0, ads: 1, ws: { slot: 0 }, inv: { w: [{ att: { sight: zoom === 1 ? 'holo' : 'scope' + zoom } }] } };
  const game = { app: { settings }, p, S: { war: true }, yaw: 0, pitch: 0 };
  const k = 0.0052 * adsSensK(settings, zoom, 1);
  const expected = [-step * k * (axis !== 'y'), -step * k * 0.9 * (axis !== 'x')];
  const trace = [];
  for (const [lookDX, lookDY] of frames) {
    const { yaw, pitch } = game;
    Match.prototype._look.call(game, { lookDX, lookDY, mouse: false }, fps ? 1 / fps : 0.032);
    const view = m4(), cp = Math.cos(game.pitch);
    m4lookAt(view, 750, 12, 1000, 750 + Math.sin(game.yaw) * cp, 12 + Math.sin(game.pitch), 1000 + Math.cos(game.yaw) * cp);
    trace.push({ dx: lookDX, dy: lookDY, yaw: game.yaw - yaw, pitch: game.pitch - pitch, viewX: view[2], viewY: view[6] });
  }
  const n = 16;
  const error = Math.hypot(game.yaw - n * expected[0], game.pitch - n * expected[1]);
  const stopped = trace.slice(0, n).filter(t => !t.yaw && !t.pitch).length;
  const maxStepError = Math.max(...trace.slice(0, n).map(t => Math.hypot(t.yaw - expected[0], t.pitch - expected[1])));
  // 静止を挟む操作では、視点行列の方向成分も移動ごとに更新されること。
  const viewSteps = trace.slice(0, n).filter((t, i) =>
    (axis === 'y' || t.viewX !== (trace[i - 1]?.viewX ?? 0)) &&
    (axis === 'x' || t.viewY !== (trace[i - 1]?.viewY ?? 0))).length;
  const ok = error < 1e-12 && (fps || (maxStepError < 1e-12 && viewSteps === n)) && !trace.at(-1).yaw && !trace.at(-1).pitch;
  data.results.push({ ...test, zoom, expected, stopped, error, maxStepError, viewSteps, ok: !!ok, trace });
}

const env = await launch();
try {
  const page = await env.browser.newPage({ isMobile: true, hasTouch: true, deviceScaleFactor: dpr,
    viewport: { width: size.w, height: size.h } });
  await page.route('**/aim-test.html', route => route.fulfill({ contentType: 'text/html',
    body: '<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{touch-action:none;margin:0;height:100%}</style><button data-btn="fire"></button>' }));
  await page.goto(env.base + 'aim-test.html');
  await page.evaluate(async () => {
    const { Input } = await import('/src/ui/input.js');
    const { Stage } = await import('/src/ui/stage.js');
    const input = window.probe = new Input({ w: 844, h: 390, toStage: Stage.prototype.toStage }, document.body);
    input.enabled = true;
  });
  data.machine.browser = env.browser.version();
  // Chromium 自身が配る座標の対照。CDPに渡した点と受信後の合計を分ける。
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y: 200, id: 17 }] });
  await touch('touchStart', 500.125);
  data.native = [];
  for (let i = 1; i <= 16; i++) {
    await touch('touchMove', 500.125 + i / 8);
    data.native.push(await page.evaluate(() => window.probe.lk.cx));
  }
  await touch('touchEnd');
  data.nativeTotal = await page.evaluate(() => window.probe.lk.cx);
  data.boundaries = await page.evaluate(() => {
    const input = window.probe, btn = document.querySelector('button');
    function check(button, fireLook, nade, expected, move) {
      input.reset();
      input.S.fireLook = fireLook;
      input.nadeHeld = nade;
      btn.dataset.btn = button;
      const area = button ? btn : document.body;
      const send = (type, x, sample) => {
        const e = new PointerEvent(type, { pointerType: 'touch', pointerId: 4, bubbles: true, clientX: x, clientY: 200 });
        if (sample) Object.defineProperty(e, 'getCoalescedEvents', { value: () =>
          [{ clientX: sample, clientY: 200, timeStamp: e.timeStamp - 1 }] });
        area.dispatchEvent(e);
      };
      send('pointerdown', 500);
      if (move) send('pointermove', 501, 500.875);
      send('pointerup', move ? 501 : 500.125);
      const actual = input.lk.cx;
      return { button, fireLook, nade, move, expected, actual, ok: actual === expected };
    }
    const rows = [
      check('', true, false, 1, true), // 異なる時刻では新しい代表点が有効
      check('', true, false, 0.125, false), // move なしの短い操作
      check('fireL', true, false, 0.125, false),
      check('fire', false, false, 0, false),
      check('fireL', true, true, 0, false),
    ];
    btn.dataset.btn = 'fire';
    input.nadeHeld = false;
    return rows;
  });
  const cases = [];
  for (const axis of ['x', 'y', 'xy']) for (const step of [0.125, -0.125, 0.01]) {
    for (const kind of ['plain', 'merged1', 'merged2', 'up', 'cancel']) {
      cases.push({ axis, step, kind }, { axis, step, kind, button: true });
    }
    for (const fps of [30, 60, 120]) cases.push({ axis, step, kind: 'plain', fps });
  }
  for (const test of cases) {
    const frames = await page.evaluate(replay, test);
    for (const zoom of [1, 6, 15, 20, 40]) measure(zoom, test, frames);
  }
  // 実機用の集計だけを独立に確認。座標の処理中はログを出さない。
  const stop = await page.evaluateHandle(fs.readFileSync(path.join(ROOT, 'tests/aim-observe.js'), 'utf8'));
  const message = page.waitForEvent('console', { predicate: m => m.text().startsWith('STRONGPOINT aim ') });
  for (const kind of ['merged1', 'up', 'cancel']) await page.evaluate(replay, { axis: 'x', step: 0.125, kind });
  await stop.evaluate(fn => fn());
  data.observer = JSON.parse((await message).text().slice('STRONGPOINT aim '.length));
  const { preciseSamples, changedAtUp, cancel } = data.observer;
  if (preciseSamples !== 14 || changedAtUp !== 1 || cancel !== 1) process.exitCode = 1;
  data.complete = true;
  const bad = data.results.filter(r => !r.ok);
  console.log('native', data.native, data.nativeTotal);
  for (const [k, group] of Object.entries(Object.groupBy(data.results, r => r.kind)))
    console.log(k, group.filter(r => r.ok).length, '/', group.length);
  console.log('boundaries', data.boundaries.filter(r => r.ok).length, '/', data.boundaries.length);
  if (bad.length || data.nativeTotal !== 2 || data.native.some((v, i) => v !== (i + 1) / 8) ||
      data.boundaries.some(r => !r.ok)) process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(data));
  await env.close();
}
