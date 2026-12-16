// 障害を起こすコードはこの試験ページだけで実行する。製品の診断APIへ記録を書き込まない。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { ROOT, INIT, launch, openPage, waitTitle, touchControls } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';

const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const dir = path.join(ROOT, 'test-results', 'T10');
fs.mkdirSync(dir, { recursive: true });
const out = fs.mkdtempSync(path.join(dir, 'run-'));
console.log(out);
const machine = { ...environment(ROOT, [size], seeds), command: 'node tests/t10.mjs' };
const results = { machine, faults: [], complete: false };
const save = () => fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
save();
const env = await launch();
try {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...size, mobile: true, touch: true, init: INIT });
  const { tapAt, center } = await touchControls(page);
  await waitTitle(page, 240000);
  machine.browser = env.browser.version();
  machine.build = await page.evaluate(seed => {
    window.__app._seed = () => seed;
    window.__app.startWar({ wmode: 'range' });
    return window.__BUILD;
  }, seeds.browser);
  await page.waitForFunction(() => {
    const a = window.__app, s = a.diagnostics.sample;
    return s?.scene === 'range' && s.alive && s.drawnAt && s.updatedAt && s.fps > 0 && !s.hud.fade;
  }, null, { timeout: 180000 });
  machine.renderer = await page.evaluate(() => {
    const gl = window.__app.renderer.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  });
  const read = () => page.evaluate(() => window.__app.diagnostics.report());
  const storage = () => page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
  const original = await storage();
  async function fault(type, inject, verify) {
    const before = await read();
    const start = performance.now();
    const observation = await inject();
    await page.waitForFunction(({ type, since }) => window.__app.diagnostics.records.some(r =>
      r.type === type && r.state.ms >= since), { type, since: before.current.ms }, { timeout: 30000 });
    const after = await read();
    const records = after.records.filter(r => r.type === type && r.state.ms >= before.current.ms);
    assert.equal(records.length, 1, type);
    const record = records[0], s = record.state;
    const row = { type, ms: performance.now() - start, steps: s.step - before.current.step, observation, record };
    results.faults.push(row);
    save();
    assert.equal(record.version, machine.build.version);
    assert.equal(record.hash, machine.build.hash);
    assert.equal(record.compat, 9);
    assert.ok(Number.isFinite(Date.parse(s.utc)) && s.step > 0 && s.scene === 'range' && s.mode === 'game');
    assert.ok(record.before?.ms <= s.ms && s.drawnAt > 0 && s.drawnAt <= s.ms && s.updatedAt > 0 && s.updatedAt <= s.ms);
    assert.ok(s.fps > 0 && s.canvas.every(n => n > 0) && s.stage.every(n => n > 0));
    assert.ok(s.hud.visible && s.hud.fade === 0 && s.input.enabled && s.audio.state && Array.isArray(record.visibility));
    assert.equal(s.webgl.lost, type === 'webgl-lost');
    verify(record, observation);
    row.ok = true;
    console.log('OK', type, row.ms.toFixed(1), 'ms /', row.steps, 'ステップ');
    save();
  }

  await fault('render-error', () => page.evaluate(() => {
    const g = window.__app.game, render = g.r.render;
    g.r.render = function () {
      this.render = render;
      throw new Error('T10 simulated render failure');
    };
    return window.__app.diagnostics.drawnAt;
  }), (r, lastDraw) => {
    assert.match(r.detail.message, /T10 simulated render failure/);
    assert.ok(r.detail.stack && r.state.phase === 'render' && r.state.drawnAt === lastDraw);
    assert.ok(r.state.updatedAt > lastDraw);
  });
  await page.waitForFunction(() => !window.__app._errN);

  await fault('loop-gap', async () => {
    // 停止前を別プロセスへ退避し、メインスレッドを完全に塞いだ間に応答を要求。
    const pre = await read();
    const blocking = page.evaluate(() => {
      const a = window.__app, t = performance.now(), step = a.game.S.t;
      while (performance.now() - t < 3000) { /* 試験専用 */ }
      return { from: t, to: performance.now(), step, endStep: a.game.S.t };
    });
    await delay(150);
    const request = performance.now();
    const ping = await page.evaluate(() => performance.now());
    const waitMs = performance.now() - request;
    return { pre: pre.sample, block: await blocking, ping, waitMs };
  }, (r, o) => {
    assert.ok(o.pre.ms <= o.block.from && r.before.ms <= o.block.from);
    assert.ok(o.block.step === o.block.endStep && o.ping >= o.block.to && o.waitMs >= 2500);
    assert.ok(r.detail.fromMs <= o.block.from && r.detail.gapMs >= 3000 && r.state.ms >= o.block.to);
  });

  await page.waitForFunction(() => window.__app.diagnostics.sample.ms > window.__app.diagnostics.records.at(-1).state.ms);
  try {
    await fault('input-stall', async () => {
      const start = await page.evaluate(() => {
        const { input, game } = window.__app;
        // ブラウザーとゲームの更新は動かしたまま、入力バッファの取り出しだけを停止。
        window.__take = input.take;
        const neutral = input.take();
        input.take = () => neutral;
        return { step: game.S.t, lastTake: input._lastTake };
      });
      await tapAt(await center('#hud [data-btn="ads"]'), 72);
      return start;
    }, (r, o) => {
      const i = r.state.input;
      assert.ok(i.pending.accepted && i.pending.updates >= 3 && i.queue >= 2);
      assert.ok(i.lastTake === o.lastTake && i.lastPress > o.lastTake);
      assert.ok(r.state.step > o.step && r.detail.waitMs >= 1500);
    });
  } finally {
    await page.evaluate(() => { window.__app.input.take = window.__take; delete window.__take; });
  }
  await page.waitForFunction(() => !window.__app.diagnostics.pending);

  await fault('webgl-lost', () => page.evaluate(() => {
    const gl = window.__app.renderer.gl;
    window.__loss = gl.getExtension('WEBGL_lose_context');
    window.__loss.loseContext();
  }), r => {
    assert.equal(r.detail.event, 'webglcontextlost');
    assert.equal(r.state.webgl.contextLost, true);
    assert.equal(r.state.paused, false);
  });
  await page.evaluate(() => { if (window.__app.ctxLost) window.__loss.restoreContext(); });
  await page.waitForFunction(() => !window.__app.ctxLost && window.__app.mode === 'pause', null, { timeout: 30000 });

  // 実際の設定画面からJSONを取得し、故障時点の記録が変化していないことを確認。
  const start = performance.now();
  for (const sel of ['[data-a="settings"]', '[data-tab="etc"]', '[data-a="diagnostics"]']) {
    await page.locator('.screen.on ' + sel).press('Enter');
  }
  const box = page.locator('.tmodal textarea[readonly]');
  const report = JSON.parse(await box.inputValue());
  fs.writeFileSync(path.join(out, 'diagnostics.json'), JSON.stringify(report, null, 2));
  for (const { record } of results.faults) assert.deepEqual(report.records.find(r =>
    r.type === record.type && r.state.ms === record.state.ms), record);
  assert.equal(await storage(), original);
  results.export = { note: await page.locator('.tmodal .tm-note').textContent(), ms: performance.now() - start, steps: 0 };
  await page.locator('.tmodal .tm-ok').press('Enter');
  console.log('設定画面から取得', results.export);

  // コピー不可でも手動取得できる。テスト用のブラウザーだけで書き込みを拒否する。
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: null }); });
  await page.locator('.screen.on [data-a="diagnostics"]').press('Enter');
  const manual = JSON.parse(await box.inputValue());
  assert.deepEqual(manual.records, report.records);
  results.manual = await page.locator('.tmodal .tm-note').textContent();
  assert.match(results.manual, /選択してコピー/);
  await page.locator('.tmodal .tm-ok').press('Enter');
  await page.evaluate(() => {
    delete navigator.clipboard;
    window.__app.resumeGame();
  });
  await page.waitForFunction(() => window.__app.diagnostics.fps > 0);
  const idle = await read();
  await delay(3200);
  const end = await read();
  results.idle = { ms: end.current.ms - idle.current.ms, steps: end.current.step - idle.current.step,
    records: end.records.filter(r => r.state.ms >= idle.current.ms) };
  assert.ok(results.idle.steps > 0 && !results.idle.records.length && !end.current.input.pending);
  assert.equal(await storage(), original);
  // 同一ページで観測処理だけを分けて計測。実際の時計とWebGL状態を読み、描画・物理は呼ばない。
  results.cost = await page.evaluate(() => {
    const a = window.__app, count = 60000;
    const measure = () => {
      const d = new a.diagnostics.constructor(a);
      const start = performance.now();
      for (let i = 0; i < count; i++) {
        // 60回に1回の定期観測を含める。試合本体の記録と時計には触れない。
        if (i % 60 === 0) d.sample = null;
        const t = performance.now();
        d.begin(t);
        d.consumed(t);
        d.updated(t);
        d.phase = 'render';
        d.drawnAt = performance.now();
        d.phase = 'hud';
        d.finish();
      }
      return performance.now() - start;
    };
    measure();
    const runs = Array.from({ length: 7 }, measure);
    return { count, runs, medianMs: [...runs].sort((a, b) => a - b)[3], steps: 0 };
  });
  console.log('観測処理のみ', results.cost);
  results.errors = logs.filter(l => l.startsWith('pageerror:'));
  assert.deepEqual(results.errors, []);
  results.complete = results.faults.length === 4 && results.faults.every(f => f.ok);
  console.log('4/4、無操作', results.idle);
} catch (e) {
  results.error = String(e.stack || e);
  throw e;
} finally {
  save();
  await env.close();
}
