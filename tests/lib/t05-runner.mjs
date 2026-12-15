import { setTimeout as delay } from 'node:timers/promises';
import { openPage, INIT, touchControls, waitTitle } from './browser.mjs';
import { plan, observe, audit } from './t05.mjs';

export async function openRange(env, size, seed) {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...size, touch: true, mobile: true, init: INIT });
  await waitTitle(page, 240000);
  const machine = { browser: env.browser.version() };
  machine.build = await page.evaluate(seed => {
    window.__app._seed = () => seed;
    window.__app.startWar({ wmode: 'range' });
    return window.__BUILD;
  }, seed);
  await page.waitForFunction(() => window.__app.game?.p?.alive && window.__app.game.p.ws.st === 'ready' &&
    +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 180000 });
  machine.renderer = await page.evaluate(() => {
    const gl = window.__app.renderer.gl;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  });
  await page.evaluate(observe);
  const { touch } = await touchControls(page);
  return { page, logs, touch, machine };
}

export async function runSequence({ page, touch }, test) {
  const types = { down: 'touchStart', move: 'touchMove', up: 'touchEnd' };
  // 入力の成否によらず実際にゲームが処理するフレームを待つ。
  const frames = async n => {
    const count = await page.evaluate(() => window.__t05.count);
    await page.waitForFunction(goal => window.__t05.count >= goal, count + n, { timeout: 30000 });
  };
  const sent = plan(test, await page.evaluate(() => window.__t05.begin()));
  const start = performance.now();
  for (const type of ['down', 'move', 'up']) {
    const pending = [];
    for (const e of sent.filter(x => x.type === type)) {
      e.sentMs = performance.now() - start;
      const dispatch = touch(types[type], [{ id: e.id, x: e.x, y: e.y }]);
      // 押下・解放は応答を待たず40 msずつずらす。移動は各指の1イベントを見分ける。
      if (type === 'move') await dispatch;
      else { pending.push(dispatch); await delay(40); }
    }
    await Promise.all(pending);
    if (type === 'move') await frames(1);
  }
  await delay(150); // 入力側の古い指の回収タイマー（120 ms）後も残留を確認
  await frames(2);
  const trace = await page.evaluate(() => window.__t05.end());
  const result = audit(test, sent, trace);
  return { test, sent, trace, result };
}
