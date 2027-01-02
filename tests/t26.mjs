// T26 専用。既存115件とは別に、通常描画の試合とイベント別の対照検査を区別する。
import fs from 'node:fs';
import path from 'node:path';
import { INIT, ROOT, launch, openPage, touchControls, waitTitle } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';

const viewport = { w: 844, h: 390, insets: { l: 47, r: 47, b: 21 }, orient: 90 };
const probe = process.argv.includes('--probe');
const base = path.join(ROOT, 'test-results/T26');
fs.mkdirSync(base, { recursive: true });
const dir = fs.mkdtempSync(path.join(base, 'run-'));
const report = { machine: environment(ROOT, [viewport], { browser: 7 }), probe, complete: false, checkpoints: [] };
report.machine.command = 'node tests/t26.mjs' + (probe ? ' --probe' : '');
function save() { fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(report, null, 2) + '\n'); }
console.log(dir);
save();

function observe() {
  const g = window.__app.game, { S, hud: h, au } = g;
  const start = performance.now(), step = S.t;
  const r = window.t26 = { start: new Date().toISOString(), step, ms: 0, steps: 0, frames: 0, infantry: 0,
    errors: {}, taps: {}, sounds: {}, started: {}, events: {}, messages: {}, menus: {}, checks: {}, ownShots: 0, requests: [], marks: 0 };
  const inc = (obj, k) => { obj[k] = (obj[k] || 0) + 1; };
  const fail = k => inc(r.errors, k);
  const visible = el => !!(el?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    el.getBoundingClientRect().width && el.getBoundingClientRect().height);
  const forbidden = /ずらすか長押しで選ぶ|指をずらして離す|深くて進めない|救助待ち|弾倉を(拾った|まとめ|取り替えた|補給した)|弾倉はいっぱい|まとめる弾倉がない|弾薬箱を置いた（近く|を手当て（体力|が手当てしている|貼ったC4がない|確保完了|(?:C4|地雷|弾薬箱|RPG).*?(?:ボタン|長押し|引き金|使い方)/;
  let texts = 0, plays = 0, actions = 0;
  for (const method of ['feed', 'showBanner', 'subtitle']) {
    const original = h[method];
    h[method] = function (...args) {
      const ret = original.apply(this, args);
      const el = method === 'feed' ? h.info.feed.firstElementChild : method === 'showBanner' ? h.banner : h.subs.lastElementChild;
      const text = el?.textContent || '';
      texts++;
      inc(r.messages, method);
      if (forbidden.test(text)) fail(method + ': ' + text);
      if (method === 'feed' && text.startsWith('自分: ') && visible(el)) r.requests.push(text);
      return ret;
    };
  }
  const play = au.play;
  au.play = function (name, ...args) {
    plays++;
    inc(r.sounds, name);
    const ret = play.call(this, name, ...args);
    if (ret) inc(r.started, name);
    return ret;
  };
  const edges = g._edges;
  g._edges = function (input) {
    const tap = input.edges.find(e => e.k === 'tap' && ['comm', 'call'].includes(e.b));
    const before = [plays, texts, this.acts.length];
    const ret = edges.call(this, input);
    if (tap) {
      inc(r.taps, tap.b);
      if (plays !== before[0] || texts !== before[1] || this.acts.length !== before[2] || this.app.input.radial)
        fail('tap:' + tap.b);
    }
    return ret;
  };
  const events = g._events;
  g._events = function (list) {
    const ret = events.call(this, list);
    for (const e of list) {
      inc(r.events, e.e);
      if (e.id === this.p.id && e.e === 'shot') r.ownShots++;
      if (e.id === this.p.id && e.e === 'req') {
        actions++;
        if (this._reqMarks?.some(m => m.id === e.id && m.k === e.k && m.until > this.time)) r.marks++;
      }
    }
    r.actions = actions;
    return ret;
  };
  const update = h.update;
  h.update = function (v) {
    const ret = update.call(this, v);
    const p = g.p;
    r.frames++;
    r.ms = performance.now() - start;
    r.steps = S.t - step;
    if (!S.war || S.m.mode !== 'conquest' || S.m.over || document.hidden) fail('match');
    if (forbidden.test(h.prompt.textContent) || forbidden.test(h.radialEl.textContent) ||
        /ダッシュ/.test(h.stickEl.textContent) || (h.repEl.textContent && !/^\d+%$/.test(h.repEl.textContent))) fail('prompt');
    for (const el of h.root.querySelectorAll('.hb:not(.hb-wpn):not([data-btn="zone"]):not([data-btn="team"]) .lb')) {
      if (el.textContent.trim() && visible(el)) fail('label:' + el.parentElement.dataset.btn);
    }
    if (p.alive && !p.down && !p.veh) {
      r.infantry++;
      const required = { score: h.info.obj.querySelector('.wb'), compass: h.info.compass, map: h.info.minimap,
        hp: h.info.vitals.querySelector('.hp b'), points: h.info.vitals.querySelector('.sqp b'),
        ammo: h.info.ammo.querySelector('.cnt'), mode: h.info.ammo.querySelector('.mode') };
      for (const id of ['fire', 'ads', 'reload', 'comm', 'nade', 'heal', 'gad', 'spot', 'wpn1', 'wpn2']) required[id] = h.btn[id];
      if (g.S.m.lead?.[p.team + ':' + p.squad]?.id === p.id) required.call = h.btn.call;
      for (const id of ['fireL', 'crouch', 'vault', 'melee', 'leanL', 'leanR', 'fmode', 'light', 'pause', 'rally'])
        required[id] = h.btn[id];
      for (const id of ['nade', 'heal', 'gad']) required[id + '.count'] = h.btn[id].querySelector('.ct');
      required.stick = h.stickEl;
      required.mags = h.info.ammo.querySelector('.mags');
      for (const [k, el] of Object.entries(required)) {
        inc(r.checks, k);
        if (!visible(el)) fail('missing:' + k);
      }
      if (required.points?.textContent !== String(g._squadPoints()) || h.btn.call.textContent.trim()) fail('points');
      // 体力が残っている間は1以上を出す（0.1.134の表示の直しに合わせた。2026-12-25に本人が承認）
      if (required.hp?.textContent !== String(p.hp > 0 ? Math.max(1, Math.round(p.hp)) : 0) || !required.ammo?.textContent.trim() ||
          !required.mode?.textContent.trim() || !required.score?.textContent.trim()) {
        fail('value');
        (r.values ??= []).length < 20 && r.values.push([p.hp, required.hp?.textContent, required.ammo?.textContent, required.mode?.textContent, p.bleed || 0, p.ws.st]);
      }
    }
    return ret;
  };
  const radial = h.radial;
  h.radial = function (menu) {
    const opening = !this.radialEl.classList.contains('on');
    const ret = radial.call(this, menu);
    if (menu && ['comm', 'call'].includes(menu.btn) && (opening || menu.sel === 0))
      readMenu(menu.btn, opening ? 'open' : 'move');
    return ret;
  };
  function readMenu(btn, phase) {
    const root = h.radialEl;
    const rows = [...root.querySelectorAll('.ri')];
    const labels = rows.map(el => el.firstChild.textContent);
    const sub = rows.map(el => el.querySelector('small')?.textContent);
    const expected = btn === 'call' ? ['土のう', 'HESCO', '補給の投下', '爆撃'] :
      ['弾薬をくれ', '衛生兵！', 'ついて来い', 'ここを守れ', '敵発見', 'ありがとう'];
    const mid = root.querySelector('.mid');
    const title = mid?.textContent;
    // まん中に字がない（見出しも、代わりの説明も。0.1.161。本人の指示 01-02 03:57、期待値の変更の承認 01-02 14:45。前は「要請」で始まる見出しが見えること）
    const loose = [root, ...root.querySelectorAll('*')].filter(el => !el.closest('.ri, .pk')).some(el => [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()));
    if (!mid || title.trim() || loose) fail('title:' + btn);
    if (JSON.stringify(labels) !== JSON.stringify(expected) || !rows.every(visible) ||
        forbidden.test(root.textContent)) fail('menu:' + btn);
    if (btn === 'call' && sub.join(',') !== '100 pt,200 pt,300 pt,1500 pt') fail('cost');
    (r.menus[btn] ??= {})[phase] = { title, labels, sub };
  }
}

// 実戦集計を確定してから、試合中に必ずしも起きない分岐を同期的に検査。
function controls() {
  const g = window.__app.game, { p, S, hud: h } = g, r = window.t26;
  const rows = [];
  const common = { id: p.id, by: p.id, team: p.team, sq: p.squad, x: p.x, y: p.y, z: p.z };
  function check(event, sound, text) {
    const before = { ...r.messages }, count = r.started[sound] || 0;
    g._events([{ ...common, ...event }]);
    const entry = h.info.feed.firstElementChild;
    const feed = (r.messages.feed || 0) - (before.feed || 0);
    const actual = feed ? entry.textContent : '';
    const ok = r.messages.showBanner === before.showBanner && r.messages.subtitle === before.subtitle &&
      (!sound || r.started[sound] === count + 1) && (text ? feed === 1 && actual.includes(text) &&
        entry.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && entry.offsetWidth > 0 : feed === 0);
    rows.push({ event, sound, text, actual, ok });
  }
  for (const [event, sound] of [
    [{ e: 'fmode', m: 'auto' }, 'fmode'], [{ e: 'zoom', z: 6 }, 'fmode'],
    [{ e: 'c4', k: 'none' }, 'dry'], [{ e: 'c4', k: 'det' }, 'beep'],
    [{ e: 'deny', why: 'swim' }, 'ui_deny'], [{ e: 'deny', why: 'fullhp' }, 'ui_deny'],
    [{ e: 'magPick', n: 20 }, 'ui_pickup'], [{ e: 'magPick', n: 20, swap: 5 }, 'ui_pickup'],
    [{ e: 'magFull' }, 'ui_deny'], [{ e: 'consol' }, 'magOut'],
    [{ e: 'consoled', none: true }, 'ui_back'], [{ e: 'consoled' }, 'rlReady'],
    [{ e: 'resupply', n: 20 }, 'ui_pickup'], [{ e: 'resupply', g: 'rpg' }, 'ui_pickup'],
    [{ e: 'medkit', tgt: p.id, hp: 100 }, 'bandage'], [{ e: 'ammoBox', k: 'place' }, 'boxDown'],
    [{ e: 'rally', k: 'place' }, 'pump'], [{ e: 'rally', k: 'no', why: 'ground' }, 'ui_back'],
  ]) check(event, sound);
  for (const [k, say] of Object.entries({ ammo: '弾薬をくれ！', medic: '衛生兵！', follow: 'ついて来い！',
    guard: 'ここを守れ！', enemy: '敵発見！', thanks: 'ありがとう！' })) {
    check({ e: 'req', k, to: [] }, k === 'enemy' ? 'ui_spot' : null, '自分: ' + say);
    const mark = g._reqMarks.at(-1);
    rows.at(-1).ok &&= mark.id === p.id && mark.k === k && mark.until > g.time;
  }
  check({ e: 'reqDone', to: p.id, k: 'ammo' }, 'ui_radio', '弾薬箱を置いたぞ');
  check({ e: 'reqDone', to: p.id, k: 'medic' }, 'ui_radio', '治療完了');
  check({ e: 'callin', k: 'call', what: 'supply' }, 'ui_radio', '補給の投下を要請');
  check({ e: 'callin', k: 'call', what: 'bomb' }, 'ui_radio', '爆撃を要請');
  check({ e: 'callin', k: 'no', what: 'bomb', why: 'pts' }, null, '分隊ポイントが足りない');
  check({ e: 'order', f: 'B', k: 'def' }, 'ui_spot', '分隊の目標: 拠点 B を守る');
  const flag = { id: 'B', x: 0, z: 0, r: 10, n: [1, 1] };
  for (const [state, expected] of [[{ owner: 0, prog: 1 }, ''], [{ prog: 0.45 }, 'B 確保中 45%'],
    [{ contested: true }, 'B 奪い合い'], [{ owner: 1, prog: -0.5 }, 'B 中立へ 50%']]) {
    const actual = g._warPrompt.call({ p: { alive: true, x: 0, z: 0, team: 0 }, _reviveTgt: () => null,
      S: { m: { flags: [{ ...flag, ...state }] } } }, '');
    rows.push({ state, expected, actual, ok: actual === expected });
  }
  const down = g._warPrompt.call({ p: { alive: true, down: true }, S }, '救助待ち');
  rows.push({ down, ok: down === '' });

  // T17と同様に所持・装備中の状態を与える。弾数欄は残し、操作説明は出さない。
  const { inv, ws } = p, gad = g.gadSel;
  try {
    for (const id of ['c4', 'atmine', 'apmine', 'clay', 'ammosmall', 'ammobig', 'rpg']) {
      const long = id === 'rpg', before = JSON.stringify(r.messages);
      p.inv = { ...inv, gear: long ? [] : [{ id, n: 1 }], long: long ? id : 'none', rpg: long ? { in: 1, n: 0 } : null };
      p.ws = { ...ws, slot: long ? 3 : 2, gear: id, st: long ? 'ready' : 'gear' };
      g.gadSel = long ? '@long' : id;
      g._hud(0);
      const prompt = h.prompt.textContent, mode = h.info.ammo.querySelector('.mode').textContent;
      rows.push({ id, prompt, mode, ok: !!mode && !prompt && before === JSON.stringify(r.messages) });
    }
  } finally {
    p.inv = inv;
    p.ws = ws;
    g.gadSel = gad;
  }
  return rows;
}

const env = await launch();
let page;
try {
  const opened = await openPage(env, 'dist/claude/preview.html', { ...viewport, touch: true, mobile: true, init: INIT });
  page = opened.page;
  const logs = report.logs = opened.logs;
  await waitTitle(page);
  report.machine.browser = env.browser.version();
  report.machine.build = await page.evaluate(() => {
    window.__app._seed = () => 7;
    window.__app.startWar({ wmode: 'conquest', size: 'small' });
    return window.__BUILD;
  });
  const { tapAt, center, touch, holdAt } = await touchControls(page);
  const button = id => center('#hud [data-btn="' + id + '"]');
  await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
  // 本陣から出る。準備: 本陣で守られている間は撃てない（0.1.143から）ので、出たところで保護を切る
  const deploy = async () => {
    await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75);
    await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => window.__app.game.p.alive && window.__app.game.p.ws.st === 'ready' &&
      document.querySelector('#hud [data-btn="call"]').offsetWidth > 0, null, { timeout: 90000 });
    await page.evaluate(() => { const { p } = window.__app.game; p.hqProt = 0; p.spawnProt = 0; });
  };
  // 準備: 操作する人が死んで出撃の画面にいたら、遊ぶ人と同じに出撃し直す（死んだままだと、歩兵の表示を観測できない）
  const comeBack = async () => {
    if (await page.evaluate(() => window.__app.game.p.alive)) return;
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 60000 });
    await deploy();
    report.redeploys = (report.redeploys || 0) + 1;
    console.log('出撃し直した', report.redeploys);
  };
  await deploy();
  // 準備: 観測の20分のあいだに試合が終わらないよう、チケットを足す
  await page.evaluate(() => { window.__app.game.S.m.tickets = [9000, 9000]; });
  await page.evaluate(observe);
  const checkpoint = async () => {
    const r = report.live = await page.evaluate(() => window.t26);
    const { ms, steps, frames, infantry, ownShots, actions, errors } = r;
    const row = { ms, steps, frames, infantry, ownShots, shots: r.events.shot, actions, errors };
    console.log(row);
    report.checkpoints.push(row);
    save();
  };
  for (const id of ['comm', 'call']) {
    await tapAt(await button(id));
    await page.waitForFunction(b => window.t26.taps[b], id);
  }
  for (const btn of ['call', 'comm']) {
    const pt = { ...await button(btn), id: 83 };
    await touch('touchStart', [pt]);
    // 低FPSで保留される長押しに頼らず、通常のドラッグで開く。
    await touch('touchMove', [{ ...pt, y: pt.y - 55 }]);
    await page.waitForFunction(b => window.__app.input.radial?.btn === b && window.__app.input.radial.sel === 0, btn);
    await page.screenshot({ path: path.join(dir, btn + '.png') });
    if (btn === 'call') {
      await touch('touchMove', [pt]);
      await page.waitForFunction(() => window.__app.input.radial?.sel === -1);
    }
    await touch('touchEnd', []);
    await page.waitForFunction(() => !window.__app.input.radial);
  }
  await page.waitForFunction(() => window.t26.actions > 0);
  await holdAt(await button('fire'), 1200);
  await page.waitForFunction(() => window.t26.ownShots > 0);
  await tapAt(await button('reload'));
  await checkpoint();
  await page.screenshot({ path: path.join(dir, 'battle.png') });
  if (!probe) {
    await page.keyboard.down('w');
    await page.waitForTimeout(12000);
    await page.keyboard.up('w');
    // 10分経過時の記録は必ず残す。低速描画でまだ他の兵士が発砲して
    // いないときだけ、同じ試合のまま観測を延長する。判定は変えない。
    while (report.live.ms < 600000 || !(report.live.events.shot > report.live.ownShots)) {
      const extraTime = report.live.ms >= 600000;
      if (report.live.ms >= 1800000) break;
      await comeBack();
      if (!extraTime && report.live.ms > 30000 && await page.evaluate(() => {
        const p = window.__app.game.p;
        return p.alive && !p.down && p.ws.st === 'ready';
      })) {
        await holdAt(await button('fire'), 850);
        await tapAt(await button('reload'));
      }
      const next = extraTime ? report.live.ms + 60000 : Math.min(600000, report.live.ms + 60000);
      await page.waitForFunction(({ next, extraTime }) => window.t26.ms >= next ||
        (extraTime && window.t26.events.shot > window.t26.ownShots), { next, extraTime }, { timeout: 100000 });
      await checkpoint();
    }
  }
  // 通常描画10分とは別に、同じ戦場でさらにゲーム内10分。実時間の代用にはしない。
  if (!probe) {
    await comeBack();
    report.extra = await page.evaluate(async () => {
      const app = window.__app, g = app.game, r = window.t26;
      const start = performance.now(), before = structuredClone(r);
      const render = g._render;
      app.freeze = true;
      try {
        g._render = () => {};
        for (let i = 0; i < 9000; i++) {
          g.frame(4 * g.S.dt);
          if (i % 30 === 29) await new Promise(resolve => setTimeout(resolve, 0));
        }
      } finally {
        g._render = render;
        app.freeze = false;
      }
      const diff = key => Object.fromEntries(Object.entries(r[key]).map(([k, n]) => [k, n - (before[key][k] || 0)]).filter(a => a[1]));
      return { ms: performance.now() - start, steps: r.steps - before.steps, frames: r.frames - before.frames,
        infantry: r.infantry - before.infantry, errors: diff('errors'), events: diff('events'), messages: diff('messages') };
    });
    console.log(report.extra);
    save();
  }
  report.controls = await page.evaluate(controls);
  const a = report.live;
  report.checks = {
    tenMinutes: !probe && a.ms >= 600000 && a.steps > 0 && a.frames > 0 && a.infantry > 0 && a.events.shot > a.ownShots,
    extra: !probe && report.extra.steps === 36000 && report.extra.frames === 9000 &&
      report.extra.infantry > 0 && !Object.keys(report.extra.errors).length,
    live: !Object.keys(a.errors).length && a.taps.comm === 1 && a.taps.call === 1 &&
      ['comm', 'call'].every(id => a.menus[id]?.open && a.menus[id]?.move) && a.actions === 1 && a.marks === 1 &&
      a.requests.length === 1 && a.requests[0].includes('弾薬をくれ') && a.started.ui_radio > 0 &&
      a.ownShots > 0 && Object.keys(a.started).some(key => key.startsWith('gn_')) && a.checks.call > 0 &&
      Object.keys(a.checks).length === 33 && Object.values(a.checks).every(n => n === a.infantry),
    controls: report.controls.every(t => t.ok),
    browser: !logs.some(l => l.startsWith('pageerror:')),
  };
  report.complete = Object.values(report.checks).every(Boolean);
  console.log(report.checks, report.controls.filter(t => !t.ok));
  if (!report.complete && !(probe && report.checks.live && report.checks.controls && report.checks.browser)) process.exitCode = 1;
} catch (err) {
  report.error = String(err);
  if (page) report.partial = await page.evaluate(() => window.t26).catch(() => null);
  throw err;
} finally {
  save();
  await env.close();
}
