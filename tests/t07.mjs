import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { launch, openPage, waitTitle, touchControls, ROOT, INIT } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { cases, observe } from './lib/t07.mjs';
import { parkInPage } from './lib/park.mjs';

const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const machine = { ...environment(ROOT, [size], seeds), command: 'node tests/t07.mjs' };
const out = path.join(ROOT, 'test-results', 'T07');
fs.mkdirSync(out, { recursive: true });
const rows = [], errors = [];
function save(complete = false) {
  const passed = rows.filter(r => !r.issues.length).length;
  const summary = { complete, passed, total: rows.length, errors };
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ machine, ...summary, rows }, null, 2));
  const md = ['# T07 入力の境界確認', '', `期待値一致 ${passed}/${rows.length}（${complete ? '完走' : '未完走'}）`, '',
    '| ID | ケース | 観測点 | 実時間 ms | ステップ | 結果 |', '|---|---|---:|---:|---:|---|'];
  for (const r of rows) md.push(`| ${r.id} | ${r.name} | ${r.trace.length} | ${r.ms.toFixed(1)} | ${r.steps} | ${r.issues.join('、') || '一致'} |`);
  fs.writeFileSync(path.join(out, 'summary.md'), md.join('\n') + '\n');
  return summary;
}

async function prepare(page, scene, { tapAt, center }) {
  await waitTitle(page, 240000);
  machine.build = await page.evaluate(({ scene, seed }) => {
    const a = window.__app;
    a._seed = () => seed;
    a.settings.vehCtl = 'arrows';
    a.startWar({ wmode: scene, size: 'small' });
    return window.__BUILD;
  }, { scene, seed: seeds.browser });
  if (scene === 'range') {
    await page.waitForFunction(() => window.__app.game?.p?.alive && window.__app.game.p.ws.st === 'ready' &&
      +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 180000 });
    return;
  }
  // SP-079 と同じ本陣からの出撃・乗車。運転席の実際の矢印を使う。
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
  await page.waitForFunction(id => window.__app.game.p.veh?.id === id && document.querySelector('#hud.inveh.arrowveh'), id);
}

async function run(page, touch, scene, test) {
  const id = 'T07-' + String(rows.length + 1).padStart(2, '0');
  const initial = await page.evaluate(s => window.__t07.begin(s), test);
  const active = new Map(), trace = [], issues = [];
  let dx = 0, dy = 0, cancel = 0, tcancel = 0, longMenu = false;
  const actions = { down: 'touchStart', move: 'touchMove', up: 'touchEnd', cancel: 'touchCancel' };
  for (const step of test.steps) {
    const { type, role } = step, prev = active.get(step.id), at = step.at ?? prev?.at;
    const ids = type === 'cancel' ? [...active.values()].map(p => p.pid) : [prev?.pid];
    await touch(actions[type], at ? [{ x: at.x, y: at.y, id: step.id }] : []);
    // 入力直後はイベント内で記録。ゲームが更新されるまで待ち、正解になるまで待たない。
    const tick = await page.evaluate(() => window.__app.game.S.t);
    if (step === test.steps.at(-1)) await page.waitForTimeout(150);
    await page.waitForFunction(t => window.__app.game.S.t > t, tick, { timeout: 30000 });
    const actual = await page.evaluate(() => window.__t07.read());
    const { events } = actual;
    const check = (name, ok) => { if (!ok) issues.push((trace.length + 1) + ':' + name); };
    if (type === 'down') ids[0] = events[0]?.id;
    check('イベント', events.length === ids.length && events.every(e => e.trusted && e.type === type &&
      (type === 'cancel' || (Math.abs(e.x - at.x) < 0.5 && Math.abs(e.y - at.y) < 0.5))) &&
      isDeepStrictEqual(events.map(e => e.id).sort(), ids.sort()));
    if (type === 'cancel') {
      const remaining = [...active.values()].map(f => [f.pid, f.role]);
      for (const e of events) {
        const index = remaining.findIndex(([pid]) => pid === e.id);
        if (index >= 0) remaining.splice(index, 1);
        check('取消中の継続指', index >= 0 && isDeepStrictEqual(e.ptr, remaining));
      }
    }
    if (type === 'move' && ['look', 'fire'].includes(role)) {
      dx += at.x - prev.at.x;
      dy += at.y - prev.at.y;
    }
    // TouchEvent は同じ対象の複数指をまとめ得る。全接触IDとイベント単位の診断を別々に照合する。
    check('touchcancel', actual.cancelled.every(c => c.trusted && c.targetIds.length) &&
      isDeepStrictEqual(actual.cancelled.flatMap(c => c.targetIds).sort(), type === 'cancel' ? [...active.keys()].sort() : []));
    if (type === 'up') active.delete(step.id);
    else if (type === 'cancel') { cancel += active.size; tcancel += actual.cancelled.length; active.clear(); }
    else active.set(step.id, { ...step, at, pid: ids[0] });
    const fingers = [...active.values()];
    const ptr = fingers.map(f => [f.pid, f.role]);
    const hold = [...new Set(fingers.map(f => f.role).filter(b => !['look', 'stick', 'slid'].includes(b)))].sort();
    const stick = fingers.find(f => f.role === 'stick');
    const axis = stick?.axis ?? [0, 0];
    const drive = [Number(hold.includes('vR')) - Number(hold.includes('vL')), Number(hold.includes('vF')) - Number(hold.includes('vB'))];
    const expected = { ptr, hold, down: hold, stick: stick?.pid ?? null, axis };
    const cmd = { axis: scene === 'range' ? axis : drive, ads: hold.includes('ads') || test.adsBefore === true, fire: hold.includes('fire'), sprint: !!stick?.sprint };
    // 押下だけでは閉じたまま。360 ms以降に長押しが1回成立したら、その更新から開く。
    for (const f of actual.menuFrames) {
      if (f.longs) {
        check('長押しの時刻と回数', f.heldMs >= 360 && f.longs === 1 && !longMenu);
        longMenu = true;
      }
      check('ドラッグ前の円形メニュー', f.radial === (longMenu ? 'nade' : null));
    }
    const menuDown = type === 'down' && role === 'nade';
    if (menuDown) check('押下直後は閉じている', events[0]?.radial === null && actual.menuFrames.length > 0 &&
      actual.menuFrames[0].radial === null);
    const radial = step.radial || (menuDown && longMenu) ? 'nade' : null;
    for (const [key, value] of Object.entries(expected)) {
      check(key, isDeepStrictEqual(events.at(-1)?.[key], value) && isDeepStrictEqual(actual[key], value));
    }
    check('接触数', actual.touches === active.size);
    check('指の診断', isDeepStrictEqual(actual.diag, { ...initial.diag,
      cancel: initial.diag.cancel + cancel, tcancel: initial.diag.tcancel + tcancel }));
    check('入力コマンド', isDeepStrictEqual(actual.cmd, cmd) && actual.arrowDrive === (scene === 'conquest'));
    check('視点', Math.abs(actual.dx + actual.pending[0] - dx) < 0.01 && Math.abs(actual.dy + actual.pending[1] - dy) < 0.01);
    check('円形メニュー', actual.radial === radial && !actual.edges.some(([, k]) => k === 'pick'));
    if (type === 'move' && role.startsWith('v')) {
      check('移行先', actual.edges.filter(([b, k]) => b === role && k === 'down').length === 1);
    }
    if (type === 'move' && role !== prev.role && (role === 'slid' || prev.role.startsWith('v'))) {
      check('外へ解除', actual.edges.some(([b, k, slid]) => b === prev.role && k === 'up' && slid));
    }
    if (type === 'cancel' || role === 'slid') check('誤タップ', !actual.edges.some(([, k]) => k === 'tap'));
    if (!active.size) check('視点残留', actual.pending.every(v => Math.abs(v) < 0.01));
    trace.push({ step, expected: { ...expected, cmd, radial, dx, dy }, actual });
  }
  const { ms, steps } = trace.at(-1).actual;
  rows.push({ id, scene, name: test.name, initial, settings: test.settings, issues, trace, ms, steps });
  console.log(id, test.name, ms.toFixed(1), 'ms /', steps, 'ステップ', issues);
  save();
}

save();
const env = await launch();
try {
  machine.browser = env.browser.version();
  for (const scene of ['range', 'conquest']) {
    const { ctx, page, logs } = await openPage(env, 'dist/claude/preview.html', { ...size, mobile: true, touch: true, init: INIT });
    const controls = await touchControls(page);
    await prepare(page, scene, controls);
    machine.renderer = await page.evaluate(() => {
      const gl = window.__app.renderer.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    });
    const points = await page.evaluate(observe);
    for (const test of cases(scene, points)) await run(page, controls.touch, scene, test);
    errors.push(...logs.filter(l => l.startsWith('pageerror:')));
    await ctx.close();
  }
  const summary = save(rows.length === 26);
  console.log(summary);
  if (!summary.complete || summary.passed !== rows.length || errors.length) process.exitCode = 1;
} finally {
  await env.close();
}
