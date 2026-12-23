import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { INIT, ROOT, launch, openPage, touchControls, waitTitle } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { observe, checkProgress, checkTrace } from './lib/t08.mjs';

const out = path.join(ROOT, 'test-results', 'T08');
fs.mkdirSync(out, { recursive: true });
const size = { w: 844, h: 390 }, seeds = { browser: 7 };
const machine = { ...environment(ROOT, [size], seeds), command: 'node tests/t08.mjs' };
const rows = [];
function save(complete = false) {
  const passed = rows.filter(r => !r.failed.length).length;
  const report = { complete, passed, total: rows.length, machine, rows };
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2));
  const md = ['# T08 入力の優先確認', '', `${passed}/${rows.length} 合格（${complete ? '完走' : '未完走'}）`, '',
    '| ID | 操作 | 短押し実測 ms | 実時間 ms | ステップ | 判定 |', '|---|---|---|---:|---:|---|'];
  for (const r of rows) {
    const taps = r.trace.edges.filter(e => e.k === 'tap').map(e => e.b + ' ' + e.dur.toFixed(1));
    md.push(`| ${r.id} | ${r.name} | ${taps.join('、') || '―'} | ${r.trace.final.ms.toFixed(1)} | ${r.trace.final.steps} | ${r.failed.join('、') || '合格'} |`);
  }
  fs.writeFileSync(path.join(out, 'summary.md'), md.join('\n') + '\n');
  return passed;
}

save();
const env = await launch();
try {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...size, mobile: true, touch: true, init: INIT });
  const { touch, center, tapAt } = await touchControls(page);
  await waitTitle(page, 240000);
  machine.browser = env.browser.version();
  machine.build = await page.evaluate(seed => {
    const app = window.__app;
    app._seed = () => seed;
    app.startWar({ wmode: 'range' });
    return window.__BUILD;
  }, seeds.browser);
  await page.waitForFunction(() => window.__app.game?.p?.alive && window.__app.game.p.ws.st === 'ready' &&
    +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 180000 });
  machine.renderer = await page.evaluate(() => {
    const gl = window.__app.renderer.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  });
  await page.evaluate(observe);

  const btn = b => center('#hud .hb[data-btn="' + b + '"]');
  const stick = y => ({ x: 150, y, id: 21 });
  const down = p => touch('touchStart', [p]);
  const move = p => touch('touchMove', [p]);
  const up = p => touch('touchEnd', [p]);
  let checks, marks, taps;
  async function tap(b) {
    taps.push(b);
    const p = { ...await btn(b), id: 24 };
    const press = down(p);
    await delay(70); // 送信の間隔。判定にはゲームが受け取った dur を使う。
    await Promise.all([press, up(p)]);
  }
  // 成功するまで入力をやり直さず、アニメーションに必要な更新数を経て一度判定する。
  async function sample(label, steps = 1) {
    const tick = await page.evaluate(() => window.__app.game.S.t);
    await page.waitForFunction(goal => window.__app.game.S.t >= goal, tick + steps, { timeout: 30000 });
    return marks[label] = await page.evaluate(() => window.__t08.state());
  }
  async function run(name, options, action) {
    const id = 'T08-' + String(rows.length + 1).padStart(2, '0');
    const settings = { adsMode: 'hold', leanMode: 'hold', ...options };
    checks = {}; marks = {}; taps = [];
    await page.evaluate(o => window.__t08.begin(o), settings);
    await action();
    await page.waitForTimeout(150);
    await sample('全解除', 2);
    const trace = await page.evaluate(() => window.__t08.end());
    checkTrace(trace, taps, checks);
    if (settings.refill) checkProgress(trace, settings.cancelled, checks);
    if (settings.expected === 'throw') {
      const thrown = trace.events.filter(e => e.e === 'throw');
      const releases = trace.edges.filter(e => e.b === 'fire' && ['longup', 'up'].includes(e.k));
      checks['解放後に下投げ1回'] = thrown.length === 1 && thrown[0].under && thrown[0].type === 'smoke' &&
        releases.length === 1 && releases[0].ms > marks['外へ'].ms && thrown[0].ms >= releases[0].ms;
    }
    if (settings.expected === 'spot' || settings.expected === 'order') {
      const actions = trace.events.filter(e => e.e === 'spot' || e.e === 'order');
      checks['印と目標の排他'] = actions.length === 1 && actions[0].e === settings.expected;
    }
    const failed = Object.keys(checks).filter(k => !checks[k]);
    rows.push({ id, name, settings, taps, checks, failed, marks, trace });
    console.log(id, name, trace.final.ms.toFixed(1), 'ms /', trace.final.steps, 'ステップ', failed);
    save();
  }
  async function sprint() {
    await down(stick(290));
    await move(stick(190));
    const s = await sample('走行', 4);
    checks['走行開始'] = s.sprint && s.armed && !s.wait && s.stick !== null;
  }
  function priority(s, ads, side) {
    return s.stick === marks['走行'].stick && s.armed && !s.sprint && s.wait &&
      s.adsOn === ads && (!ads || s.ads > 0.6) && s.side === side && (!side || s.lean * side > 0.5);
  }
  async function resume() {
    const s = await sample('復帰', 4);
    checks['同じ指で走行復帰'] = s.sprint && s.armed && !s.wait && s.stick === marks['走行'].stick &&
      !s.adsOn && s.side === 0 && s.ws === 'ready';
    await up(stick(190));
  }

  await run('ADS保持＋印を短押し', { expected: 'spot' }, async () => {
    const target = await page.evaluate(() => {
      const g = window.__app.game, p = g.p, t = g.S.actors.find(a => a.dummy?.d === 50);
      g.yaw = Math.atan2(t.x - p.x, t.z - p.z);
      g.pitch = Math.atan2(t.y + 1.3 - (p.y + 1.55), Math.hypot(t.x - p.x, t.z - p.z));
      return t.id;
    });
    const ads = { ...await btn('ads'), id: 22 };
    await down(ads);
    checks['印の前からADS'] = (await sample('照準', 18)).ads > 0.6;
    await tap('spot');
    const s = await sample('印');
    checks['ADS継続'] = s.ads > 0.6 && s.hold.includes('ads');
    checks['自分が付けた印のみ'] = await page.evaluate(id => {
      const { p, S } = window.__app.game;
      return S.m.spots?.filter(q => q.by === p.id && q.team === p.team && q.id === id && q.until > S.t).length === 1;
    }, target);
    await up(ads);
  });

  for (const [b, side, label] of [['ads', 0, 'ADS'], ['leanL', -1, '左リーン'], ['leanR', 1, '右リーン']]) {
    await run('走行→' + label + '短押し→再度短押しで復帰', { reposition: true, adsMode: 'tap', leanMode: 'toggle' }, async () => {
      await sprint();
      await tap(b);
      checks['短押し優先'] = priority(await sample(label, 18), b === 'ads', side);
      await tap(b);
      await resume();
    });
  }

  for (const first of ['ads', 'leanR']) {
    await run('走行＋ADS＋右リーン、' + (first === 'ads' ? 'ADS' : 'リーン') + 'から解除', { reposition: true }, async () => {
      await sprint();
      const ads = { ...await btn('ads'), id: 22 }, lean = { ...await btn('leanR'), id: 23 };
      await down(ads);
      checks['ADS優先'] = priority(await sample('ADS', 18), true, 0);
      await down(lean);
      checks['3本同時'] = priority(await sample('ADS＋リーン', 12), true, 1);
      await up(first === 'ads' ? ads : lean);
      checks['片方を残す間は復帰しない'] = priority(await sample('片方解除', 12), first !== 'ads', first === 'ads' ? 1 : 0);
      await up(first === 'ads' ? lean : ads);
      await resume();
    });
  }

  for (const cancelled of [true, false]) {
    await run('走行→リロード短押し→' + (cancelled ? '押し込み直して取消' : '進捗表示と自然完了'),
      { reposition: true, refill: true, cancelled }, async () => {
        await sprint();
        await tap('reload');
        const s = await sample('開始', 6);
        checks['リロード優先'] = s.ws === 'reload' && s.wait && !s.sprint && s.armed && s.ring !== null;
        if (cancelled) {
          await move(stick(260));
          const held = await sample('押し込みを戻す', 3);
          checks['戻すだけでは取り消さない'] = !held.armed && held.ws === 'reload' && held.ring !== null;
          await move(stick(190));
        } else {
          await page.waitForFunction(() => window.__app.game.p.ws.st === 'ready', null, { timeout: 90000 });
        }
        await resume();
      });
  }

  await run('移動の指を残して下投げ', { reposition: true, expected: 'throw' }, async () => {
    const menu = { ...await btn('nade'), id: 22 };
    await down(menu);
    const select = { ...menu, y: menu.y + 70 };
    await move(select);
    await up(select);
    await page.waitForFunction(() => {
      const { p } = window.__app.game;
      return p.ws.gear === 'smoke' && p.ws.st === 'gear' && window.__app.input.nadeHeld;
    }, null, { timeout: 15000 });
    await down(stick(290));
    await move(stick(258));
    const start = await sample('移動');
    const fire = { ...await btn('fire'), id: 23 };
    const yaw = await page.evaluate(() => window.__app.game.yaw);
    await down(fire);
    await sample('押下');
    checks['押下だけで投げない'] = await page.evaluate(() => window.__app.game.p.ws.cook != null &&
      !!document.querySelector('#hud .hud-under.on:not(.arm)'));
    const outside = { ...fire, x: fire.x - 90, y: fire.y - 40 };
    await move(outside);
    await sample('外へ');
    checks['表示切替'] = await page.evaluate(() => !!document.querySelector('#hud .hud-under.arm') &&
      /下投げ/.test(document.querySelector('#hud [data-btn="fire"].under')?.textContent));
    await up(outside);
    const end = await sample('解放', 4);
    checks['指と向きの維持'] = start.stick !== null && start.stick === end.stick &&
      await page.evaluate(y => Math.abs(window.__app.game.yaw - y) < 0.02 && !document.querySelector('#hud .hud-under.on'), yaw);
    await up(stick(258));
  });

  await page.evaluate(() => window.__t08.dispose());
  await page.evaluate(() => window.__app.startWar({ wmode: 'conquest', size: 'small' }));
  await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
  await tapAt(await center('#hud .dps-c[data-sub="support"]'), 72);
  await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75);
  await tapAt(await center('#hud .dps-go'), 76);
  await page.waitForFunction(() => window.__app.game.p.alive);
  await page.evaluate(observe);
  await run('ADS保持＋印を短押しして分隊目標を指定', { expected: 'order' }, async () => {
    const flag = await page.evaluate(() => {
      const g = window.__app.game, { p, S } = g, key = p.team + ':' + p.squad;
      const f = S.m.flags.filter(x => x.id !== S.m.sqGoal[key]).sort((a, b) =>
        Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      g.yaw = Math.atan2(f.x - p.x, f.z - p.z);
      g.pitch = 0.6;
      return f.id;
    });
    const ads = { ...await btn('ads'), id: 22 };
    await down(ads);
    checks['印の前からADS'] = (await sample('照準', 18)).ads > 0.6;
    await tap('spot');
    const s = await sample('目標', 4);
    checks['ADS継続'] = s.ads > 0.6 && s.hold.includes('ads');
    checks['本人の指定と分隊表示'] = await page.evaluate(id => {
      const { p, S } = window.__app.game, key = p.team + ':' + p.squad;
      const order = S.m.sqOrder?.[key];
      return S.m.lead[key].id === p.id && S.m.sqGoal[key] === id && order?.f === id && order.by === p.id &&
        !!document.querySelector('#hud .hud-vitals .sqp.on');
    }, flag);
    await up(ads);
  });

  machine.errors = logs.filter(l => l.startsWith('pageerror:'));
  const passed = save(rows.length === 10);
  console.log(passed + '/' + rows.length, machine.errors);
  if (rows.length !== 10 || passed !== 10 || machine.errors.length) process.exitCode = 1;
} finally {
  await env.close();
}
