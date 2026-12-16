// T11 は標準115件の外で実行する。故障の注入と時計の照合はこのページ内だけで行う。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { ROOT, INIT, launch, openPage, waitTitle } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';

const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const dir = path.join(ROOT, 'test-results', 'T11');
fs.mkdirSync(dir, { recursive: true });
const out = fs.mkdtempSync(path.join(dir, 'run-'));
console.log(out);
const machine = { ...environment(ROOT, [size], seeds), command: 'node tests/t11.mjs' };
const result = { machine, cases: [], complete: false };
const save = () => fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(result, null, 2));
const env = await launch();
let page;
try {
  const opened = await openPage(env, 'dist/claude/preview.html', { ...size, mobile: true, touch: true, init: INIT });
  page = opened.page;
  const cdp = await page.context().newCDPSession(page);
  await waitTitle(page, 240000);
  machine.browser = env.browser.version();
  machine.build = await page.evaluate(seed => {
    window.__app._seed = () => seed;
    window.__app.startWar({ wmode: 'range' });
    return window.__BUILD;
  }, seeds.browser);
  await page.waitForFunction(() => {
    const s = window.__app.diagnostics.sample;
    return s?.scene === 'range' && s.alive && s.drawnAt && !s.hud.fade;
  }, null, { timeout: 180000 });
  const logs = result.logs = opened.logs;
  const read = () => page.evaluate(() => window.__app.diagnostics.report());
  const start = async name => {
    const before = (await read()).current;
    const row = { name, before };
    result.cases.push(row);
    save();
    return row;
  };
  async function measure(row) {
    const report = await read();
    row.after = report.current;
    row.ms = row.after.ms - row.before.ms;
    row.steps = row.after.step - row.before.step;
    row.records = report.records.filter(r => r.state.ms >= row.before.ms);
    row.glError = await page.evaluate(() => window.__app.renderer.gl.getError());
    save();
    assert.equal(row.glError, 0);
    return type => {
      const matches = row.records.filter(r => r.type === type);
      assert.equal(matches.length, 1, type);
      return matches[0];
    };
  }

  for (const fps of [30, 15]) {
    const row = await start('連続例外 ' + fps + ' fps');
    await page.evaluate(fps => {
      const a = window.__app, g = a.game;
      a.settings.fps = fps;
      const probe = window.probe = { attempts: [], rebuild: [], old: a.renderer, render: g._render };
      const rebuild = a._rebuildGL;
      a._rebuildGL = function (...args) {
        probe.rebuild.push({ ms: performance.now(), n: probe.attempts.length });
        return rebuild.apply(this, args);
      };
      g._render = function (dt) {
        if (dt > 0) probe.attempts.push(performance.now()); // 再構築内の redraw(0) は別のこまではない
        throw new Error('T11 simulated render failure');
      };
    }, fps);
    await page.waitForFunction(() => window.__app.ctxEl.classList.contains('on'), null, { timeout: 20000 });
    row.probe = await page.evaluate(() => {
      const a = window.__app, p = window.probe;
      a.game._render = p.render;
      delete a._rebuildGL;
      return { attempts: p.attempts, rebuild: p.rebuild, replaced: p.old !== a.renderer,
        visible: a.ctxEl.getBoundingClientRect().width > 0, text: a.ctxEl.textContent };
    });
    await page.waitForFunction(() => {
      const a = window.__app;
      return !a.ctxEl.classList.contains('on') && a.diagnostics.drawnAt > window.probe.attempts.at(-1);
    }, null, { timeout: 30000 });
    const one = await measure(row);
    const error = one('render-error'), rebuild = one('render-rebuild'), guide = one('render-guide');
    assert.match(error.detail.message, /T11 simulated/);
    assert.ok(row.probe.replaced && row.probe.visible);
    assert.match(row.probe.text, /再読み込み/);
    assert.equal(row.probe.rebuild.length, 1);
    // 実際に失敗したこまを列挙し、期限をまたいだ次の描画機会を飛ばしていないか確認する。
    for (const [r, limit] of [[rebuild, 1000], [guide, 3000]]) {
      const { ms, startMs, elapsedMs } = r.detail;
      const attempts = row.probe.attempts;
      const i = attempts.findLastIndex(t => t <= ms);
      assert.equal(startMs, rebuild.detail.startMs);
      assert.ok(startMs >= attempts[0] && startMs <= error.state.ms);
      assert.ok(i > 0 && attempts[i - 1] - startMs < limit && ms - startMs >= limit);
      assert.equal(elapsedMs, ms - startMs);
      if (r === rebuild) assert.equal(row.probe.rebuild[0].n, i + 1);
      else assert.ok(r.detail.shownMs >= ms && !(attempts[i + 1] < r.detail.shownMs));
    }
    row.ok = true;
    console.log(row.name, '再構築', row.probe.rebuild[0].ms - rebuild.detail.startMs,
      '案内', guide.detail.shownMs - guide.detail.startMs, 'ms', row.steps, 'ステップ');
    save();
  }

  for (const mode of ['auto', 'freeze', 'early']) {
    const row = await start('WebGL ' + mode);
    await page.evaluate(mode => {
      const a = window.__app, gl = a.renderer.gl, ext = gl.getExtension('WEBGL_lose_context');
      a.settings.fps = 30;
      const p = window.probe = { calls: [], drawn: [] };
      const restore = ext.restoreContext.bind(ext);
      ext.restoreContext = () => { p.calls.push(performance.now()); restore(); };
      const proto = Object.getPrototypeOf(a.renderer), render = proto.render;
      proto.render = function (...args) {
        const v = render.apply(this, args);
        p.drawn.push(performance.now());
        return v;
      };
      a.canvas.addEventListener('webglcontextlost', () => {
        p.lost = performance.now();
        if (mode === 'early') setTimeout(restore, 400);
      }, { once: true, capture: true });
      a.canvas.addEventListener('webglcontextrestored', () => {
        p.restored = performance.now();
        delete ext.restoreContext;
      }, { once: true, capture: true });
      p.cleanup = () => { proto.render = render; };
      ext.loseContext();
    }, mode);
    await page.waitForFunction(() => window.__app.ctxLost, null, { timeout: 20000 });
    if (mode === 'freeze') {
      // 可視タブで Page.setWebLifecycleState が無効な環境でも、通知と実行停止を別々に検証。
      await cdp.send('Debugger.enable');
      const paused = once(cdp, 'Debugger.paused', { signal: AbortSignal.timeout(10000) });
      const task = page.evaluate(() => {
        document.dispatchEvent(new Event('freeze'));
        debugger;
        document.dispatchEvent(new Event('resume'));
      });
      await paused;
      const t = performance.now();
      await delay(3500);
      await cdp.send('Debugger.resume');
      row.externalFreezeMs = performance.now() - t;
      await task;
      await cdp.send('Debugger.disable');
    }
    await page.waitForFunction(() => window.probe.restored && window.probe.drawn.length, null, { timeout: 20000 });
    if (mode === 'early') await delay(3100);
    row.probe = await page.evaluate(() => {
      const p = window.probe;
      p.cleanup();
      return { lost: p.lost, calls: p.calls, restored: p.restored, drawn: p.drawn };
    });
    const one = await measure(row);
    const lost = one('webgl-lost'), back = one('webgl-restored'), draw = one('webgl-redrawn');
    const p = row.probe;
    assert.ok(lost.state.webgl.contextLost && !draw.state.webgl.contextLost && !draw.state.webgl.lost);
    assert.ok(p.lost <= lost.detail.ms && p.restored <= back.detail.ms);
    assert.equal(back.detail.lostMs, lost.detail.ms);
    assert.equal(draw.detail.restoredMs, back.detail.ms);
    assert.equal(draw.state.drawnAt, draw.detail.ms);
    assert.ok(p.drawn.some(t => t >= p.restored && t <= draw.detail.ms));
    assert.ok(draw.detail.ms - p.restored <= 5000 && draw.detail.delayMs <= 5000);
    if (mode === 'early') {
      assert.equal(back.detail.requestMs, null);
      assert.equal(p.calls.length, 0);
      assert.ok(!row.records.some(r => r.type.startsWith('webgl-restore-')));
    } else {
      const req = one('webgl-restore-request').detail;
      assert.equal(p.calls.length, 1);
      assert.equal(back.detail.requestMs, req.ms);
      assert.ok(req.ms <= p.calls[0] && p.calls[0] <= p.restored);
      if (mode === 'freeze') {
        const stop = one('webgl-suspension').detail;
        assert.ok(stop.wallMs >= 3000);
        assert.equal(req.pausedMs, stop.pausedMs);
      } else assert.equal(req.pausedMs, 0);
      assert.ok(Math.abs(req.activeMs - 3000) <= 250);
      assert.ok(Math.abs(p.calls[0] - p.lost - req.pausedMs - 3000) <= 250);
    }
    row.ok = true;
    console.log(row.name, '要求', back.detail.requestMs, '通知', back.detail.ms, '停止', back.detail.pausedMs,
      '再描画まで', draw.detail.delayMs, 'ms', row.steps, 'ステップ');
    save();
  }
  result.warnings = logs.filter(l => /WebGL|INVALID_|GL Driver|CONTEXT_LOST/i.test(l));
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(logs.filter(l => !l.includes('T11 simulated render failure')), []);
  result.complete = true;
  console.log('T11 合格、WebGL警告0件');
} catch (e) {
  result.error = String(e.stack || e);
  if (page) result.diagnostics = await page.evaluate(() => window.__app.diagnostics.report()).catch(() => null);
  throw e;
} finally {
  save();
  await env.close();
}
