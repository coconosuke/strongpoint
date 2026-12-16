// 標準115件とは別集計。測定値の優劣では終了コードを変えない。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createGame } from '../src/engine/engine.js';
import { collapseBld, STRUCT } from '../src/war/destruct.js';
import { INIT, launch, openPage, touchControls, waitTitle } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { root, makePage, protocol } from './t12-page.mjs';

const size = { w: 844, h: 390 };
const outDir = path.join(root, 'test-results/T12');
fs.mkdirSync(outDir, { recursive: true });
const dir = fs.mkdtempSync(path.join(outDir, 'run-'));
console.log(dir);
const machine = { ...environment(root, [size], { browser: protocol.seed }), command: 'node tests/t12.mjs' };
const result = { machine, protocol, complete: false, runs: [], destruction: [] };
const save = () => fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(result, null, 2));
save();

// 使い捨ての試合内で既存の崩壊処理だけを測る。描画・マップ生成は含まない。
function destruction() {
  const { w, S } = createGame({ map: protocol.map, mode: 'war', wmode: protocol.wmode, size: 'medium',
    seed: protocol.seed, roster: [] });
  const targets = w.blds.filter(b => STRUCT[b.kind] && !b.down).sort((a, b) => a.id - b.id).slice(0, 21);
  for (const b of targets) {
    const t = performance.now();
    const chunks = collapseBld(w, b);
    const ms = performance.now() - t;
    result.destruction.push({ id: b.id, kind: b.kind, warmup: result.destruction.length === 0,
      ms, step: S.t, chunks: chunks.length, down: b.down });
    assert.ok(b.down && chunks.length);
  }
  assert.equal(targets.length, 21);
  const v = result.destruction.slice(1).map(b => b.ms).sort((a, b) => a - b);
  result.collapseMs = { n: v.length, mean: v.reduce((a, b) => a + b) / v.length, p95: v[18], max: v[19] };
  console.log('崩壊処理 ms / 0ステップ', result.collapseMs);
}

async function drive(env, key, n) {
  const { page, logs, ctx } = await openPage(env, 'test-results/T12/device/index.html',
    { ...size, mobile: true, touch: true, init: INIT });
  const row = { players: n, logs };
  result.runs.push(row);
  save();
  try {
    const { center, tapAt } = await touchControls(page);
    await waitTitle(page, 120000);
    machine.renderer = await page.evaluate(() => {
      const gl = window.__app.renderer.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    });
    await page.locator('button[data-size="' + key + '"]').tap();
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 120000 });
    await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75);
    await tapAt(await center('#hud .dps-go'), 76);
    for (const i of [5, 15, 25, 35]) {
      await page.waitForFunction(i => window.__t12.draws >= i, i, { timeout: 90000 });
      await tapAt(await center('#hud [data-btn="ads"]'), 100 + i);
    }
    await page.waitForFunction(() => {
      if (window.__t12.draws < 48) return false;
      window.__t12.stop('automation');
      return true;
    }, null, { timeout: 90000 });
    row.data = await page.evaluate(() => window.__t12.report());
    save();
    // 実機の保存ボタンを経由したJSONも確認する。
    const downloaded = page.waitForEvent('download', { timeout: 15000 });
    await page.getByRole('button', { name: /T12 .*JSON保存/ }).tap();
    const file = path.join(dir, key + '.json');
    await (await downloaded).saveAs(file);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), row.data);
    const { session, buckets } = row.data;
    assert.equal(session.actors, n);
    assert.equal(session.seed, protocol.seed);
    assert.equal(session.team, protocol.team);
    assert.equal(session.map, protocol.map);
    assert.equal(session.mode, protocol.wmode);
    assert.equal(row.data.end.reason, 'automation');
    assert.equal(buckets.reduce((s, b) => s + b.draws, 0), 48);
    assert.equal(buckets.reduce((s, b) => s + b.samples.pressToTakeMs.n, 0), 4);
    assert.ok(buckets.some(b => b.steps > 0 && b.samples.aiMs.max > 0 && b.samples.movementMs.max > 0));
    assert.deepEqual(logs.filter(l => l.startsWith('pageerror:')), []);
    for (const b of buckets) console.log(n, '人', b.ms, 'ms /', b.steps, 'ステップ', b.drawFps, 'fps', b.resolution);
    row.exportChecked = true;
  } finally {
    if (!row.data) row.data = await page.evaluate(() => window.__t12?.report()).catch(() => null);
    save();
    await ctx.close();
  }
}

let env;
try {
  makePage();
  destruction();
  save();
  env = await launch();
  machine.browser = env.browser.version();
  for (const [key, n] of Object.entries(protocol.sizes)) await drive(env, key, n);
  result.complete = true;
} catch (e) {
  result.error = String(e.stack || e);
  throw e;
} finally {
  save();
  if (env) await env.close();
}
