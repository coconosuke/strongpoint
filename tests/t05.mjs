// node tools/build.mjs && node tests/t05.mjs [T05-01 ...]
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { launch, openPage, INIT, touchControls, waitTitle, ROOT } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { matrix, plan, observe, audit, labels } from './lib/t05.mjs';

const ids = process.argv.slice(2);
const all = matrix();
const cases = all.filter(c => !ids.length || ids.includes(c.id));
if (ids.some(id => !cases.some(c => c.id === id))) throw Error('未知の試験ID');
const out = path.join(ROOT, 'test-results', 'T05', ids.length ? 'partial' : 'all');
fs.mkdirSync(out, { recursive: true });
const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const machine = environment(ROOT, [size], seeds);
machine.command = ['node', 'tests/t05.mjs', ...ids].join(' ');
const rows = [];
const order = roles => roles.map(r => labels[r]).join('→');
function save() {
  const total = cases.reduce((n, c) => n + c.roles.length * 3, 0);
  const tracked = rows.reduce((n, c) => n + c.tracked, 0);
  const failed = rows.filter(c => c.issues.length).map(c => c.id);
  const complete = cases.length === rows.length;
  const report = { machine, complete, full: !ids.length, total, tracked, failed, rows };
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2));
  const md = ['# T05 複数指操作', '', `実行 ${rows.length}/${cases.length} 通り・追跡 ${tracked}/${total} 件・異常 ${failed.length} 通り`, '',
    '| ID | 本数 | 押し順 | 離し順 | 追跡 | 実時間 ms | ステップ | 異常 |', '|---|---:|---|---|---:|---:|---:|---|'];
  for (const r of rows) {
    const errors = r.issues.map(i => [i.n, i.role, i.type, i.what, i.where].filter(Boolean).join(' '));
    md.push(`| ${r.id} | ${r.roles.length} | ${order(r.down)} | ${order(r.up)} | ${r.tracked}/${r.total} | ${r.ms.toFixed(1)} | ${r.steps} | ${errors.join('、') || 'なし'} |`);
  }
  fs.writeFileSync(path.join(out, 'summary.md'), md.join('\n') + '\n');
  return { complete, tracked, total, failed };
}

save(); // 最初の試験で中断しても前回の完走記録を表示しない
const env = await launch();
try {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...size, touch: true, mobile: true, init: INIT });
  await waitTitle(page, 240000);
  machine.browser = env.browser.version();
  machine.build = await page.evaluate(seed => {
    window.__app._seed = () => seed;
    window.__app.startWar({ wmode: 'range' });
    return window.__BUILD;
  }, seeds.browser);
  await page.waitForFunction(() => window.__app.game?.p?.alive && window.__app.game.p.ws.st === 'ready' &&
    +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 180000 });
  machine.renderer = await page.evaluate(() => {
    const gl = window.__app.renderer.gl;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  });
  await page.evaluate(observe);
  const { touch } = await touchControls(page);
  const types = { down: 'touchStart', move: 'touchMove', up: 'touchEnd' };
  // 入力の成否によらず実際にゲームが処理するフレームを待つ。
  const frames = async n => {
    const count = await page.evaluate(() => window.__t05.count);
    await page.waitForFunction(goal => window.__t05.count >= goal, count + n, { timeout: 30000 });
  };
  for (const test of cases) {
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
    fs.writeFileSync(path.join(out, test.id + '.json'), JSON.stringify({ test, sent, trace, result }, null, 2));
    rows.push({ ...test, ...result, ms: trace.ms, steps: trace.steps });
    console.log(test.id, order(test.down), '/', order(test.up), `${result.tracked}/${result.total}`,
      `${trace.ms.toFixed(1)} ms / ${trace.steps} ステップ`, JSON.stringify(result.issues));
    save();
  }
  machine.errors = logs.filter(x => x.startsWith('pageerror:'));
  const report = save();
  console.log(report);
  if (!report.complete || report.tracked !== report.total || report.failed.length || machine.errors.length) process.exitCode = 1;
} finally {
  await env.close();
}
