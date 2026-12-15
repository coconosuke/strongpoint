// SP-068の調査用。通常描画のまま、従来の観測時点までゲーム更新を意図的に遅らせる。
import assert from 'node:assert/strict';
import { launch, touchControls } from './lib/browser.mjs';
import { openRange } from './lib/t05-runner.mjs';
import { observeSP068, sampleSP068 } from './lib/sp068.mjs';
import { realTimeChecks, realTimeReport } from './lib/timing.mjs';

const env = await launch();
try {
  const { page, touch } = await openRange(env, { w: 844, h: 390 }, 7);
  const { center } = await touchControls(page);
  const nb = await center('#hud [data-btn="nade"]');
  await touch('touchStart', [{ ...nb, id: 74 }]);
  for (const dy of [12, 26, 80]) await touch('touchMove', [{ x: nb.x, y: nb.y + dy, id: 74 }]);
  await touch('touchEnd', []);
  await page.waitForFunction(() => {
    const { game, input } = window.__app;
    return game.p.ws.st === 'gear' && game.p.ws.gear === 'smoke' && input.nadeHeld;
  });
  const fb = await center('#hud [data-btn="fire"]');
  await page.evaluate(observeSP068);
  await page.evaluate(() => {
    // 旧観測で結果を読み取った直後に再開。入力やHUDの値は書き換えない。
    const read = window.__sp068;
    window.__sp068 = key => {
      const sample = read(key);
      window.__app.freeze = false;
      return sample;
    };
  });
  const samples = [];
  await page.evaluate(() => { window.__app.freeze = true; });
  await touch('touchStart', [{ x: fb.x + 12, y: fb.y + 8, id: 75 }]);
  assert.ok(await sampleSP068(page, 'down', samples));
  await page.evaluate(() => { window.__app.freeze = true; });
  for (const k of [2, 4, 6]) await touch('touchMove', [{ x: fb.x - 14 * k, y: fb.y - 6 * k, id: 75 }]);
  assert.ok(await sampleSP068(page, 'move', samples));
  await touch('touchEnd', []);
  const checks = realTimeChecks([{ id: 'SP-068', timing: { samples } }]);
  console.log(realTimeReport(checks));
  assert.equal(checks.length, 2);
  assert.ok(checks.every(c => c.steps === 0 && c.ring && !c.ok));
  const { points } = await page.evaluate(() => window.__t04.finish());
  for (const [start, end] of [['touchstart', '押下後の更新確認'], ['touchmove', '移動後の更新確認']]) {
    const a = points.findLast(p => p.label === start), b = points.find(p => p.label === end);
    assert.ok(b.steps > a.steps);
    console.log(end, (b.ms - a.ms).toFixed(1), 'ms /', b.steps - a.steps, 'ステップ');
  }
} finally {
  await env.close();
}
