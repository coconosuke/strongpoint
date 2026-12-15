// node tools/build.mjs && node tests/sp079.mjs
import fs from 'node:fs';
import path from 'node:path';
import { launch, openPage, waitTitle, ROOT, INIT, touchControls } from './lib/browser.mjs';
import { runSP079 } from './lib/sp079.mjs';
import { browserRecorder, formatTime, realTimeChecks, realTimeReport } from './lib/timing.mjs';
import { caseId } from './lib/report.mjs';

const out = path.join(ROOT, 'test-results', 'SP-079');
fs.mkdirSync(out, { recursive: true });
const env = await launch();
try {
  const { page } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, touch: true, mobile: true, init: INIT });
  const { center, tapAt } = await touchControls(page);
  await waitTitle(page, 240000);
  await page.evaluate(() => {
    window.__app._seed = () => 7;
    window.__app.startWar({ wmode: 'conquest', size: 'small' });
  });
  await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
  await tapAt(await center('#hud .dps-c[data-sub="support"]'), 72);
  await page.waitForFunction(() => window.__app.game.dcls === 'support');
  await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75);
  await tapAt(await center('#hud .dps-go'), 76);
  await page.waitForFunction(() => window.__app.game.p.alive, null, { timeout: 60000 });
  const shot = name => page.screenshot({ path: path.join(out, name + '.png') });
  const rec = browserRecorder(page, (group, name, ok, detail, timing) => {
    const id = caseId(group, name);
    const realTime = realTimeChecks([{ id, timing }]);
    console.log(ok ? 'OK' : 'NG', id, name, detail, formatTime(timing));
    console.log(realTimeReport(realTime));
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ id, ok, detail, timing, realTime }, null, 2));
    if (!ok || id !== 'SP-079') process.exitCode = 1;
  }, await page.evaluate(() => window.__t04.finish().steps));
  await runSP079({ page, center, tapAt, shot, rec });
} finally {
  await env.close();
}
