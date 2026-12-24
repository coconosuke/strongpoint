// T09: コンクエストで実際に運転席へ乗り、左スティックと右の視点操作を同時に送る。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, INIT, launch, openPage, touchControls, waitTitle } from './lib/browser.mjs';
import { observe } from './lib/t07.mjs';
import { environment } from './lib/report.mjs';
import { parkInPage } from './lib/park.mjs';

const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const machine = { ...environment(ROOT, [size], seeds), command: 'node tests/t09-touch.mjs' };
const out = path.join(ROOT, 'test-results', 'T09');
fs.mkdirSync(out, { recursive: true });
const env = await launch();
try {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...size, mobile: true, touch: true, init: INIT });
  const { tapAt, center, touch } = await touchControls(page);
  await waitTitle(page, 240000);
  machine.browser = env.browser.version();
  machine.build = await page.evaluate(seed => {
    const a = window.__app;
    a._seed = () => seed;
    a.startWar({ wmode: 'conquest', size: 'small' });
    return window.__BUILD;
  }, seeds.browser);
  await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
  await tapAt(await center('#hud .dps-c[data-sub="support"]'), 72);
  await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75);
  await tapAt(await center('#hud .dps-go'), 76);
  await page.waitForFunction(() => window.__app.game.p.alive);
  await parkInPage(page, 'car');
  const id = await page.evaluate(() => {
    const { S, p } = window.__app.game, v = S.veh.find(q => q.team === p.team && q.type !== 'quad');
    p.x = v.x + Math.cos(v.yaw) * 2;
    p.z = v.z - Math.sin(v.yaw) * 2;
    p.y = v.y + 0.1;
    return v.id;
  });
  await page.waitForSelector('#hud .hb[data-btn="veh"]:not(.na)');
  await tapAt(await center('#hud .hb[data-btn="veh"]'), 81);
  await page.waitForFunction(id => window.__app.game.p.veh?.id === id && window.__app.game.p.veh.seat === 0, id);
  await page.evaluate(observe);
  const rows = [];
  for (const aimAssist of ['off', 'max']) {
    await page.evaluate(aimAssist => window.__t07.begin({ settings: { aimAssist } }), aimAssist);
    const trace = [];
    let dx = 0;
    for (const [type, finger, x, y, mx, mz] of [
      ['Start', 1, 150, 260, 0, 0], ['Move', 1, 150, 180, 0, 1],
      ['Start', 2, 440, 230, 0, 1], ['Move', 2, 480, 230, 0, 1], // 何も置かれていない所（0.1.134までの 540,190 は、画面を直した後「降りる」の上になっていた）
      ['Move', 1, 210, 200, 1, 1], ['End', 2, 480, 230, 1, 1],
      ['Move', 1, 90, 320, -1, -1], ['End', 1, 90, 320, 0, 0],
    ]) {
      await touch('touch' + type, [{ id: finger, x, y }]);
      const tick = await page.evaluate(() => window.__app.game.S.t);
      await page.waitForFunction(t => window.__app.game.S.t > t, tick);
      const s = await page.evaluate(() => {
        const g = window.__app.game;
        return { ...window.__t07.read(), vehicle: g.p.veh, factor: g.aaK };
      });
      if (type === 'Move' && finger === 2) dx = 40;
      const ok = s.vehicle?.id === id && s.vehicle.seat === 0 && !s.arrowDrive && !s.cmd.sprint &&
        s.cmd.axis[0] === mx && s.cmd.axis[1] === mz && s.factor === 1 &&
        s.events.length === 1 && s.events[0].trusted && Math.abs(s.dx + s.pending[0] - dx) < 0.01 &&
        Math.abs(s.dy + s.pending[1]) < 0.01 && (type !== 'End' || finger !== 1 || (!s.ptr.length && !s.touches));
      trace.push({ type, finger, mx, mz, dx, s, ok });
    }
    const { ms, steps } = trace.at(-1).s;
    const failed = trace.filter(t => !t.ok).length;
    rows.push({ aimAssist, ms, steps, trace, failed });
    console.log(aimAssist, trace.length - failed, '/', trace.length, ms.toFixed(1), 'ms /', steps, 'ステップ');
  }
  machine.errors = logs.filter(l => l.startsWith('pageerror:'));
  fs.writeFileSync(path.join(out, 'touch.json'), JSON.stringify({ machine, rows }, null, 2));
  if (rows.some(r => r.failed) || machine.errors.length) process.exitCode = 1;
} finally {
  await env.close();
}
