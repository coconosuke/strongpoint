// 当て直しの時刻境界と、同じ角度に対するWebGLの投影誤差を別々に測る。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, launch } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { Match } from '../src/app/game.js';
import { DEFAULTS, adsSensK, vfovOf } from '../src/app/settings.js';
import { VERSION, COMPAT } from '../src/engine/data/version.js';

const base = path.join(ROOT, 'test-results/aim-40');
fs.mkdirSync(base, { recursive: true });
const dir = fs.mkdtempSync(path.join(base, 'run-'));
console.log(dir);
const data = { version: VERSION, compat: COMPAT, complete: false, turns: [], projections: [],
  machine: { ...environment(ROOT, [{ w: 844, h: 390 }], {}), command: 'node tests/aim-40.mjs', deviceScaleFactor: 3 } };

// 描画時刻を固定し、接触から最初の移動までの時間だけをずらす。
function swipe({ wait, fps, hz, axis, step, priorHz }) {
  const input = window.probe;
  input.reset();
  let now = 1000;
  Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
  function send(kind, id, t, x, y) {
    now = t;
    const e = new PointerEvent('pointer' + kind, { pointerType: 'touch', pointerId: id,
      clientX: x, clientY: y, bubbles: true, buttons: kind === 'up' ? 0 : 1 });
    Object.defineProperty(e, 'timeStamp', { value: t });
    document.body.dispatchEvent(e);
  }
  const take = t => {
    now = t;
    const { lookDX, lookDY } = input.take();
    return { t, lookDX, lookDY };
  };
  const dt = 1000 / fps, period = 1000 / hz;
  send('down', 1, now, 480, 150);
  for (let i = 1; i <= fps * 2; i++) {
    if (i % (fps / priorHz) === 0) send('move', 1, 1000 + i * dt, 480 + i / 8, 150);
    take(1000 + i * dt + 1.5);
  }
  send('up', 1, now, 480 + fps / 4, 150);
  const first = 3500, down = first - wait;
  for (let i = 1; i <= fps / 2; i++) {
    const t = 3000 + i * dt + 1.5;
    if (now < down && t >= down) send('down', 2, down, 680, 230);
    if (t < first) take(t);
  }
  const frames = [];
  for (let i = 0; i < 16; i++) {
    const n = i + 1, x = 680 + (axis === 'y' ? 0 : step * n), y = 230 - (axis === 'x' ? 0 : step * n);
    const t = first + i * period;
    send('move', 2, t, x, y);
    if (n === 16) send('up', 2, t, x, y);
    for (let f = 0; f < fps / hz; f++) frames.push(take(t + f * dt + 1.5));
  }
  frames.push(take(now + 22), take(now + dt));
  delete performance.now;
  return frames;
}

function turn(test, frames, zoom, ads) {
  const { step, axis, fps, hz } = test;
  const settings = { ...DEFAULTS, aimAssist: 'off', gyro: 'off' };
  const wi = { att: { sight: zoom === 1 ? 'holo' : 'scope' + zoom } };
  const p = { alive: true, st: 0, ads, ws: { slot: 0 }, inv: { w: [wi] } };
  const game = { p, S: { war: true }, app: { settings }, yaw: 0, pitch: 0 };
  const k = 0.0052 * adsSensK(settings, zoom, ads);
  const expected = [-step * k * (axis !== 'y'), step * k * 0.9 * (axis !== 'x')];
  const trace = frames.map(input => {
    const { yaw, pitch } = game;
    Match.prototype._look.call(game, input, 1 / fps);
    return { ...input, yaw: game.yaw - yaw, pitch: game.pitch - pitch };
  });
  const error = Math.hypot(game.yaw - 16 * expected[0], game.pitch - 16 * expected[1]);
  const ratios = trace.slice(0, -2).map(t => Math.hypot(t.yaw, t.pitch) / Math.hypot(...expected) * fps / hz);
  const peakError = Math.max(...ratios.map(v => Math.abs(v - 1)));
  const proportional = error < 1e-12 && !trace.at(-1).yaw && !trace.at(-1).pitch;
  const pauses = ratios.filter(v => v === 0).length;
  const ok = proportional && peakError < 0.05;
  data.turns.push({ ...test, zoom, ads, trace, peakError, error, proportional, pauses, ok });
}

// 既存の頂点シェーダーから透視除算前の座標を取り出す。ラスタライズ・実機画素とは区別する。
async function project(cases) {
  const { WORLD_VS, SKIN_VS, FX_VS } = await import('/src/render/shaders.js');
  const { m4, m4lookAt, m4persp, m4mul } = await import('/src/render/math.js');
  const gl = document.createElement('canvas').getContext('webgl2');
  const rows = [];
  for (const [name, src] of Object.entries({ WORLD_VS, SKIN_VS, FX_VS })) {
    const program = gl.createProgram();
    function attach(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    }
    attach(gl.VERTEX_SHADER, src);
    attach(gl.FRAGMENT_SHADER, 'out vec4 color; void main(){ color=vec4(1.0); }');
    gl.transformFeedbackVaryings(program, ['gl_Position'], gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const loc = n => gl.getUniformLocation(program, n);
    const vp = loc('uVP'), cam = loc('uCam');
    gl.uniformMatrix4fv(loc('uModel'), false, m4());
    gl.uniformMatrix4fv(loc('uBones[0]'), false, m4());
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, buf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buf);
    const samples = new Float32Array(cases.length * 17 * 4);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, samples.byteLength, gl.STREAM_READ);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    for (const { eye, point, fov, angles } of cases) {
      gl.vertexAttrib3fv(0, point);
      gl.uniform3fv(cam, eye);
      const proj = m4(), view = m4(), matrix = m4();
      m4persp(proj, fov, 844 / 390, 0.08, 960);
      const [x, y, z] = eye;
      for (const angle of angles) {
        m4lookAt(view, x, y, z, x + Math.sin(angle), y, z + Math.cos(angle));
        m4mul(matrix, proj, view);
        gl.uniformMatrix4fv(vp, false, matrix);
        gl.drawArrays(gl.POINTS, 0, 1);
      }
    }
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, samples);
    const code = gl.getError();
    if (code) throw Error('WebGL ' + code);
    let k = 0;
    for (const test of cases) {
      const xs = test.angles.map(() => {
        const x = samples[k] / samples[k + 3] * 422;
        k += 4;
        return x;
      });
      const steps = xs.slice(1).map((x, i) => x - xs[i]);
      const err = steps.map((x, i) => x - (test.ideal[i + 1] - test.ideal[i]));
      const rms = Math.hypot(...err) / Math.sqrt(err.length);
      rows.push({ name, ...test, xs, steps, rms, ok: rms < 0.002 && steps.every(v => v < 0) });
    }
  }
  return rows;
}

const env = await launch();
try {
  data.machine.browser = env.browser.version();
  const page = await env.browser.newPage({ isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    viewport: { width: 844, height: 390 } });
  await page.route('**/probe.html', route => route.fulfill({ contentType: 'text/html',
    body: '<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{touch-action:none}</style>' }));
  await page.goto(env.base + 'probe.html');
  await page.evaluate(async () => {
    const { Input } = await import('/src/ui/input.js');
    const { Stage } = await import('/src/ui/stage.js');
    window.probe = new Input({ w: 844, h: 390, toStage: Stage.prototype.toStage }, document.body);
    window.probe.enabled = true;
  });
  for (const [fps, hz, priorHz] of [[60, 60, 60], [120, 120, 120], [120, 60, 60], [120, 60, 120], [120, 120, 60]]) {
    for (const wait of [1000 / hz, 17, 17.001, 18, 24, 80]) {
      for (const axis of ['x', 'y', 'xy']) for (const step of [0.01, 0.125]) {
        const test = { fps, hz, priorHz, wait, axis, step };
        const frames = await page.evaluate(swipe, test);
        for (const zoom of [1, 6, 15, 20, 40]) for (const ads of [0, 1]) turn(test, frames, zoom, ads);
      }
    }
  }
  const cases = [];
  for (const r of data.turns) {
    if (r.axis !== 'x' || r.fps !== 60 || r.wait !== 18) continue;
    for (const eye of [[0, 12, 0], [768, 12, 840]]) for (const distance of [20, 100, 200]) {
      const point = [eye[0] + distance * 0.6, eye[1], eye[2] + distance * 0.8];
      const fov = 2 * Math.atan(Math.tan(vfovOf(DEFAULTS.hfov) / 2) / (r.ads ? r.zoom : 1));
      const start = Math.atan2(0.6, 0.8), angles = [start];
      for (const t of r.trace.slice(0, 16)) angles.push(angles.at(-1) + t.yaw);
      const ideal = angles.map(a => 195 * Math.tan(a - start) / Math.tan(fov / 2));
      cases.push({ zoom: r.zoom, ads: r.ads, step: r.step, eye, point, distance, fov, angles, ideal });
    }
  }
  data.projections = await page.evaluate(project, cases);
  data.complete = true;
  for (const group of ['stable', 'switch']) {
    const rows = data.turns.filter(r => (r.priorHz === r.hz) === (group === 'stable'));
    console.log(group, rows.filter(r => r.ok).length, '/', rows.length,
      'proportional', rows.filter(r => r.proportional).length, 'paused frames', rows.reduce((s, r) => s + r.pauses, 0));
  }
  for (const key of ['turns', 'projections']) {
    const bad = data[key].filter(r => !r.ok);
    console.log(key, data[key].length - bad.length, '/', data[key].length);
    if (bad.length) process.exitCode = 1;
  }
} finally {
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(data));
  await env.close();
}
