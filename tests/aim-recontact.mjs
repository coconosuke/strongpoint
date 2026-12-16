// 同じ指運びを前後の版で再生する。時刻と位置は合成、入力・補間・回転は実装を使う。
import fs from 'node:fs';
import path from 'node:path';
import { launch, ROOT } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { VERSION, COMPAT } from '../src/engine/data/version.js';
import { DEFAULTS, adsSensK } from '../src/app/settings.js';
import { Match } from '../src/app/game.js';

const parent = path.join(ROOT, 'test-results/aim-recontact');
fs.mkdirSync(parent, { recursive: true });
const dir = fs.mkdtempSync(path.join(parent, 'run-'));
console.log(dir);
const machine = environment(ROOT, [{ w: 844, h: 390 }], {});
machine.deviceScaleFactor = 3;
machine.command = 'node tests/aim-recontact.mjs';
const data = { version: VERSION, compat: COMPAT, machine, results: [], complete: false };

// 離した位置から横160・縦80 CSS pxずらして当て直す。前の指で補間器を動かしてから再接触する。
function replay({ fps, gap, step, button, axis, phase, hold, n, reuse, hz, jitter }) {
  const input = window.probe;
  input.reset();
  const area = button ? document.querySelector('button') : document.body;
  const dt = 1000 / fps, period = 1000 / hz;
  let now = 1000;
  Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
  function send(type, id, t, x, y) {
    now = t;
    const e = new PointerEvent(type, { pointerType: 'touch', pointerId: id, bubbles: true,
      buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y });
    Object.defineProperty(e, 'timeStamp', { value: t });
    area.dispatchEvent(e);
  }
  function frame(t) {
    now = t;
    const { lookDX, lookDY } = input.take();
    return { t, lookDX, lookDY };
  }
  const id = reuse ? 7 : 8;
  const frames = [];
  const start = 1000 + 80 * dt;
  send('pointerdown', 7, 1000, 480, 150);
  for (let i = 1; i <= 80; i++) {
    const t = 1000 + i * dt;
    send('pointermove', 7, t, 480 + i / 8, 150);
    frame(t + phase);
  }
  send('pointerup', 7, start + phase, 490, 150);
  const down = start + gap * dt;
  for (let i = 1; i < gap; i++) frame(start + i * dt + phase);
  const x = 650, y = 230;
  send('pointerdown', id, down, x, y);
  const idle = frame(down + phase);
  for (let i = 1; i <= hold; i++) frame(down + i * dt + phase);
  const begin = down + hold * dt;
  const count = Math.round(n * hz / fps);
  let j = 1;
  for (let i = 1; i <= n; i++) {
    const t = begin + i * dt + phase;
    while (j <= count) {
      const offset = jitter && j < count ? [0, 1, -1, 0.5][(j - 1) % 4] : 0;
      const time = j * period + offset;
      if (begin + time > t + 1e-7) break;
      const d = step * time / dt;
      send('pointermove', id, begin + time, x + (axis === 'y' ? 0 : d), y - (axis === 'x' ? 0 : d));
      j++;
    }
    frames.push(frame(t));
  }
  send('pointerup', id, now, x + (axis === 'y' ? 0 : step * n), y - (axis === 'x' ? 0 : step * n));
  frames.push(frame(now + 22));
  frames.push(frame(now + dt));
  delete performance.now;
  return { frames, idle };
}

function measure(test, zoom, { frames, idle }) {
  const { step, n, fps, axis, group } = test;
  const settings = { ...DEFAULTS, aimAssist: 'off', gyro: 'off' };
  const wi = { att: { sight: zoom === 1 ? 'holo' : 'scope' + zoom } };
  const p = { alive: true, st: 0, ads: 1, ws: { slot: 0 }, inv: { w: [wi] } };
  const game = { app: { settings }, p, S: { war: true }, yaw: 0, pitch: 0 };
  const k = 0.0052 * adsSensK(settings, zoom, 1);
  const dx = axis === 'y' ? 0 : -step * k, dy = axis === 'x' ? 0 : step * k * 0.9;
  const trace = frames.map(({ t, lookDX, lookDY }) => {
    const { yaw, pitch } = game;
    Match.prototype._look.call(game, { lookDX, lookDY, mouse: false }, 1 / fps);
    return { t, lookDX, lookDY, yaw: game.yaw - yaw, pitch: game.pitch - pitch };
  });
  const total = Math.hypot(game.yaw, game.pitch);
  const error = Math.hypot(game.yaw - dx * n, game.pitch - dy * n);
  const moving = trace.slice(0, n);
  const deviation = moving.map(v => Math.hypot(v.yaw - dx, v.pitch - dy) / Math.hypot(dx, dy));
  const zeros = moving.filter(v => !v.yaw && !v.pitch).length;
  const rms = Math.sqrt(deviation.slice(16).reduce((s, x) => s + x * x, 0) / (n - 16));
  // 描画が入力より速いとき、第1フレームにはまだ移動点がない。最初の点から判定する。
  const first = test.hz < fps ? 1 : 0;
  const continuous = group === 'jitter' ? rms < 0.05 :
    Math.max(...deviation.slice(first)) < 1e-8 && (group !== 'sparse' || rms < 0.03);
  const ok = !idle.lookDX && !idle.lookDY && error < 1e-12 && !trace.at(-1).yaw && !trace.at(-1).pitch &&
    (!first || (!trace[0].yaw && !trace[0].pitch)) && continuous;
  data.results.push({ ...test, zoom, total, error, zeros, rms, ok, idle, trace });
}

// 前の指の補間残りと、まだ離していない別の指を破棄しない。
function transitions() {
  const input = window.probe;
  let now = 1000;
  Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
  function send(type, id, t, x) {
    now = t;
    const e = new PointerEvent('pointer' + type, { pointerType: 'touch', pointerId: id, bubbles: true,
      buttons: type === 'up' ? 0 : 1, clientX: x, clientY: 100 });
    Object.defineProperty(e, 'timeStamp', { value: t });
    document.body.dispatchEvent(e);
  }
  const take = t => { now = t; return input.take().lookDX; };
  const rows = [];
  for (const mode of ['lift', 'cancel', 'overlap', 'tap', 'upOnly']) {
    input.reset();
    send('down', 1, 1000, 480);
    send('move', 1, 1010, 480.125);
    const dx = [take(1016)];
    send('move', 1, 1020, 480.25);
    dx.push(take(1020.25));
    const pending = input.lk.pending()[0];
    if (mode !== 'overlap') send('up', 1, 1020.5, 480.25);
    send('down', 2, 1021, 690);
    send('move', 2, 1021.5, 690);
    if (mode !== 'tap' && mode !== 'upOnly') send('move', 2, 1022, 689.99);
    if (mode === 'cancel') send('cancel', 2, 1023, 0);
    else send('up', 2, 1023, mode === 'tap' ? 690 : 689.99);
    if (mode === 'overlap') {
      send('move', 1, 1024, 480.375);
      send('up', 1, 1025, 480.375);
    }
    dx.push(take(1026), take(1047), take(1070));
    const expected = (mode === 'overlap' ? 0.375 : 0.25) - (mode === 'tap' ? 0 : 0.01);
    const total = dx.reduce((sum, x) => sum + x, 0);
    const ok = pending > 0 && Math.abs(total - expected) < 1e-12 && dx.at(-1) === 0 && input.ptr.size === 0;
    rows.push({ mode, pending, dx, expected, total, ok });
  }
  delete performance.now;
  return rows;
}

const env = await launch();
try {
  machine.browser = env.browser.version();
  const page = await env.browser.newPage({ isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    viewport: { width: 844, height: 390 } });
  await page.route('**/repeat.html', route => route.fulfill({ contentType: 'text/html',
    body: '<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{touch-action:none;margin:0;height:100%}</style><button data-btn="fire"></button>' }));
  await page.goto(env.base + 'repeat.html');
  await page.evaluate(async () => {
    const { Input } = await import('/src/ui/input.js');
    const { Stage } = await import('/src/ui/stage.js');
    window.probe = new Input({ w: 844, h: 390, toStage: Stage.prototype.toStage }, document.body);
    window.probe.enabled = true;
  });
  const cases = [];
  for (const fps of [30, 60, 120]) {
    const base = { fps, hz: fps, group: 'restart', gap: 6, step: 0.125, axis: 'x', phase: 1.5, hold: 0, n: 32 };
    for (const gap of [1, 2, 6, 30]) for (const axis of ['x', 'y', 'xy']) for (const step of [0.125, -0.125, 0.01]) {
      cases.push({ ...base, gap, axis, step }, { ...base, gap, axis, step, button: true, reuse: true, hold: 4 });
    }
    for (const phase of [0, 0.5, 3]) cases.push({ ...base, phase });
    for (const speed of [7.5, 30, 120]) cases.push({ ...base, group: 'speed', speed, n: 120 * fps / speed, step: speed / fps });
    for (const hz of [60, 120]) {
      cases.push({ ...base, hz, n: 96, group: hz < fps ? 'sparse' : 'steady' });
      cases.push({ ...base, hz, n: 96, group: 'jitter', jitter: true });
    }
  }
  for (const test of cases) {
    const result = await page.evaluate(replay, test);
    for (const zoom of [1, 6, 15, 20, 40]) measure(test, zoom, result);
  }
  for (const [group, rows] of Object.entries(Object.groupBy(data.results, r => r.group)))
    console.log(group, rows.filter(r => r.ok).length, '/', rows.length);
  for (const zoom of [1, 6, 15, 20, 40]) {
    const totals = data.results.filter(r => r.group === 'speed' && r.zoom === zoom).map(r => r.total);
    const min = Math.min(...totals), spread = (Math.max(...totals) - min) / min;
    console.log(zoom, min * 180 / Math.PI, 'degrees, spread %', spread * 100);
    if (spread > 0.001) process.exitCode = 1;
  }
  data.transitions = await page.evaluate(transitions);
  console.log('transitions', data.transitions.filter(r => r.ok).length, '/', data.transitions.length);
  if (data.transitions.some(r => !r.ok)) process.exitCode = 1;
  data.complete = true;
  if (data.results.some(r => !r.ok)) process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(data));
  await env.close();
}
