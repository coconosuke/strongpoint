// T18・T19。配布版の実HUDに、1回の更新ごとに異なる対象・残高を渡す。
import fs from 'node:fs';
import path from 'node:path';
import { INIT, ROOT, launch, openPage, touchControls, waitTitle } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { ICONS } from '../src/ui/hudlayout.js';
import { parkInPage } from './lib/park.mjs';

const sizes = [
  [844, 390, { l: 47, r: 47, b: 21 }, 90], [390, 844, { t: 47, b: 34 }, 0],
  [667, 375, {}, -90], [375, 667, { t: 20 }, 0],
  [932, 430, { l: 59, r: 59, b: 21 }, -90], [430, 932, { t: 59, b: 34 }, 0],
  [812, 375, { l: 50, r: 50, b: 21 }, 90], [568, 320, {}, 90],
  [1180, 820, { b: 20 }, 90], [1280, 720, {}, null],
].map(([w, h, insets, orient]) => ({ w, h, insets, orient }));
const base = path.join(ROOT, 'test-results/T18-T19');
fs.mkdirSync(base, { recursive: true });
const dir = fs.mkdtempSync(path.join(base, 'run-'));
console.log(dir);
const result = { machine: environment(ROOT, sizes, { browser: 7 }), complete: false, runs: [] };
result.machine.command = 'node tests/t18-t19.mjs';
function save() { fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(result, null, 2)); }

async function measure({ size, icon }) {
  const { GEAR } = await import('/src/engine/data/equipment.js');
  const { callIn, CALLIN } = await import('/src/war/callin.js');
  const { default: war, SQP } = await import('/src/engine/modes/war.js');
  const { stepActs } = await import('/src/engine/interact.js');
  const { vehToWorld, VEH } = await import('/src/war/vehicles.js');
  const app = window.__app, g = app.game, { S, p, hud } = g, m = S.m;
  window.__testInsets = size.insets;
  window.__testOrient = size.orient;
  hud.stage.layout();
  const repair = [], points = [], errors = [];
  const box = e => e.getBoundingClientRect();
  const visible = e => box(e).width > 0 && box(e).height > 0 && getComputedStyle(e).visibility !== 'hidden';
  const intersects = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const config = () => JSON.stringify([app.settings.hud, app.settings.hudVeh, app.settings.hudScale]);
  const original = config(), ws = p.ws, vehicles = S.veh, gear = p.inv.gear;
  const [a, b] = vehicles.slice(0, 2).map(v => ({ ...v, dead: false }));
  S.veh = [a, b];
  p.inv.gear = [...gear, { id: 'repair', n: 1 }];
  p.ws = { ...ws, slot: 2, st: 'gear', gear: 'repair', repV: null, rHeat: 0.81 };
  const rep = hud.repEl;
  function checkRepair(name, target) {
    const heat = [p.ws.rHeat, p.ws.rOver, p.ws.repV, p.ws.repT];
    g._hud(0);
    const actual = rep.textContent, raw = target ? 100 * target.hp / target.hp0 : null;
    const expected = target ? Math.round(raw) + '%' : '';
    const ok = actual === expected && visible(rep) === !!target && !rep.querySelector('em,small,i') &&
      JSON.stringify(heat) === JSON.stringify([p.ws.rHeat, p.ws.rOver, p.ws.repV, p.ws.repT]);
    repair.push({ name, raw, actual, expected, ok });
    if (!ok) errors.push('T18 ' + name + ' ' + actual);
  }
  checkRepair('empty');
  a.hp = a.hp0 * 0.3649; b.hp = b.hp0 * 0.815;
  // 1ステップだけ実処理に通す。対象の箱内に視線上の点を置き、次に指を離す。
  const hull = VEH[a.type].hull[0];
  const eye = vehToWorld(a, ...hull.slice(0, 3).map((v, i) => (v + hull[i + 3]) / 2));
  eye[2] -= 1;
  const actor = { ...p, _eye: eye, _capT: S.t, yaw: 0, pitch: 0, _inp: { fire: true } };
  const isolated = { ...S, actors: [actor], veh: [a] };
  a.seats = a.seats.map(() => null);
  const initial = a.hp;
  stepActs(isolated, g.w, S.dt, []);
  if (p.ws.repV !== a.id || a.hp <= initial) errors.push('T18 active target');
  checkRepair('engine', a);
  actor._inp.fire = false;
  stepActs(isolated, g.w, S.dt, []);
  checkRepair('released');
  a.hp = initial;
  a.trk = S.t + 100;
  p.ws.repV = a.id; checkRepair('A', a);
  p.ws.repV = b.id; checkRepair('B', b);
  p.ws.repV = a.id; checkRepair('A again', a);
  a.hp = a.hp0 * 0.3651; checkRepair('change', a);
  a.hp = a.hp0 * 0.001; checkRepair('round to zero', a);
  a.hp = a.hp0; checkRepair('full', a);
  hud.points({ pts: 10, label: '修理' });
  if (intersects(box(rep), box(hud.ptsEl))) errors.push('T18 score overlap');
  p.ws.rOver = true; checkRepair('hot with target', a);
  p.ws.repV = null; checkRepair('cooling');
  p.ws.rOver = false; p.ws.repV = b.id; checkRepair('resume', b);
  b.dead = true; checkRepair('dead');
  b.dead = false; checkRepair('respawn', b);
  S.veh = [a]; checkRepair('removed');
  p.ws.repV = a.id; checkRepair('replacement', a);
  p.ws.st = 'holster'; checkRepair('holster');
  p.ws = ws; p.inv.gear = gear; S.veh = vehicles;
  checkRepair('away');

  const btn = hud.btn.call, lb = btn.querySelector('.lb'), svg = btn.querySelector('svg');
  const vitals = hud.info.vitals.querySelector('.sqp');
  const expectedSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  expectedSvg.innerHTML = icon;
  const key = p.team + ':' + p.squad;
  m.sqp = {};
  g._hud(0);
  const anchor = box(btn);
  function checkPoints(name, n, delta, eligible = true) {
    if (n != null) m.sqp[key] = n;
    if (delta) g._events([{ e: 'sqp', team: p.team, sq: p.squad, n, pts: delta }]);
    g._hud(0);
    const value = String(m.sqp[key] ?? 0), actual = lb.textContent, total = vitals.querySelector('b').textContent;
    const r = box(vitals), rect = box(btn), overlaps = [];
    if (eligible) {
      for (const e of hud.root.querySelectorAll('.hb:not([data-btn="call"]), .hud-obj .wb, .hud-compass, .hud-mm, .hud-squad .sq, .hud-feed > *')) {
        if (!visible(e)) continue;
        const other = box(e), id = e.dataset.btn || e.className;
        if (intersects(r, other)) overlaps.push(id);
        if (intersects(rect, other)) overlaps.push('button ' + id);
      }
      if (intersects(r, box(svg))) overlaps.push('icon');
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) overlaps.push('viewport');
    }
    const fontPx = parseFloat(getComputedStyle(vitals.querySelector('b')).fontSize);
    const ok = (eligible ? visible(svg) && svg.innerHTML === expectedSvg.innerHTML &&
      ['x', 'y', 'width', 'height'].every(k => rect[k] === anchor[k]) : !visible(btn) && actual === '') &&
      !visible(lb) && actual === '' && btn.textContent.trim() === '' &&
      visible(vitals) && fontPx >= 11 && total === value && (hud.stage.rotated ? r.left >= box(hud.info.vitals.querySelector('.hp')).right - 1 : r.bottom <= box(hud.info.vitals.querySelector('.hp')).top + 1) && !overlaps.length;
    points.push({ radio:rect, score:box(hud.info.obj.querySelector('.wb')), name, value, actual, total, fontPx, visible: visible(lb), overlaps, ok });
    if (!ok) errors.push('T19 ' + name + ' ' + overlaps.join('/'));
  }
  checkPoints('zero', null);
  // 分隊目標の加点をモード処理から受け取る。対戦中の個人成績には加えない。
  const flag = m.flags[0], credit = [{ e: 'down', id: -1, by: p.id }];
  const scorer = { ...p, stats: {} };
  const target = { id: -1, team: 1 - p.team, x: flag.x, z: flag.z };
  war.onEvents({ ...S, byId: { [p.id]: scorer, '-1': target },
    m: { ...m, scd: {}, sqGoal: { [key]: flag.id } } }, g.w, credit);
  if (m.sqp[key] !== SQP.objKill) errors.push('T19 engine credit');
  g._events(credit.filter(e => e.e === 'sqp'));
  checkPoints('actual credit', null);
  checkPoints('credit', 1000, 950);
  checkPoints('debit', 750, -250);
  checkPoints('spent', 0, -750);
  checkPoints('before spend', 300);
  const events = [], removed = [], tgt = [p.x, p.y, p.z];
  const sim = { ...S, m: { ...m, sqCd: {} }, air: [], marks: [] };
  const rejected = callIn(sim, g.w, p, 'smoke', tgt, removed);
  const remaining = m.sqp[key];
  if (CALLIN.smoke || GEAR.smoke?.kind !== 'nade' || rejected !== 'mode' || remaining !== 300 ||
      removed.length !== 1 || removed[0].k !== 'no' || sim.callins?.length || sim.air.length || sim.marks.length) errors.push('T19 smoke');
  const denied = callIn(sim, g.w, p, 'supply', tgt, events);
  const debit = events.filter(e => e.e === 'sqp');
  if (denied || debit.length !== 1 || debit[0].pts !== -300 || m.sqp[key] !== 0 || sim.air[0]?.k !== 'cargo') errors.push('T19 spend');
  g._events(debit);
  checkPoints('actual spend', null);
  // イベントの途中値と、再同期後の最終値が異なる場合も1回の描画で照合する。
  g._events([{ e: 'sqp', team: p.team, sq: p.squad, n: 50, pts: 50 }]);
  checkPoints('resync', 0);
  for (const n of [9, 99, 999, 9999, 99999, 999999, 9999999, 99999999]) checkPoints(String(n), n);
  // 役職を外すと要請のボタンが消える（分隊ポイントは分隊員にも出たまま）。戻すと出る
  m.lead[key].id = -1; checkPoints('nonleader', 250, 0, false);
  m.lead[key].id = p.id; checkPoints('leader', 250);
  const mode = m.mode, menus = {};
  function checkMenu(expected) {
    g._callMenu({ pid: null, x: 218, y: 90 });
    const labels = app.input.radial?.items.map(i => i.label);
    app.input.closeRadial();
    menus[m.mode] = labels;
    if (labels?.join('|') !== expected) errors.push('T19 menu ' + m.mode);
  }
  m.mode = 'tdm'; g._hud(0);
  if (visible(btn) || visible(vitals)) errors.push('T19 tdm');
  m.mode = 'domination'; checkPoints('domination', 1000, 1000);
  checkMenu('土のう|HESCO|補給の投下');
  m.mode = mode; checkPoints('conquest', 1234567);
  checkMenu('土のう|HESCO|補給の投下|爆撃');
  if (config() !== original) errors.push('HUD settings');
  const button = box(btn).toJSON(), score = box(hud.info.obj.querySelector('.wb')).toJSON();
  const scoreOverlap = intersects(button, score);
  if (!score.width || !score.height || scoreOverlap) errors.push('T19 score');
  // 旧既定位置を明示的に保存した場合も、新しい既定位置に移さない。
  const saved = app.settings.hud, custom = { x: 266, y: 40, s: 0.9, o: 0.65 };
  let placed;
  try {
    app.settings.hud = { ...saved, call: { ...custom } };
    hud.layout(); g._hud(0);
    const rect = box(btn), k = hud.k(), safe = hud.stage.safe;
    const [x, y] = hud.stage.toStage(rect.left + rect.width / 2, rect.top + rect.height / 2);
    placed = { x: (x - safe.l) / k, y: (y - Math.max(safe.t, 6)) / k, s: rect.width / (40 * k), o: +btn.style.opacity };
    if (Object.keys(custom).some(key => Math.abs(custom[key] - placed[key]) > 0.05) ||
        JSON.stringify(custom) !== JSON.stringify(app.settings.hud.call)) errors.push('T19 custom');
  } finally {
    app.settings.hud = saved;
    hud.layout(); g._hud(0);
  }
  if (config() !== original) errors.push('HUD restore');
  return { size, repair, points, button, score, scoreOverlap, placed, menus, rejected, remaining, errors };
}

const env = await launch();
try {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...sizes[0], touch: true, mobile: true, init: INIT });
  await waitTitle(page);
  result.machine.browser = env.browser.version();
  result.machine.build = await page.evaluate(() => {
    window.__app._seed = () => 7;
    window.__app.startWar({ wmode: 'conquest', size: 'small' });
    return window.__BUILD;
  });
  const { tapAt, center } = await touchControls(page);
  await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
  await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75);
  await tapAt(await center('#hud .dps-go'), 76);
  await page.waitForFunction(() => window.__app.game.p.alive && window.__app.game.p.ws.st === 'ready' &&
    document.querySelector('#hud [data-btn="call"]').offsetWidth > 0, null, { timeout: 90000 });
  await parkInPage(page, 'car'); await parkInPage(page, 'quad'); // 修理の対象を 2 台使う
  // 状態の注入とHUD更新の間に通常の試合のステップを入れない。
  await page.evaluate(() => { window.__app.game.frame = () => {}; return document.fonts.ready.then(() => true); });
  for (const size of sizes) {
    await page.setViewportSize({ width: size.w, height: size.h });
    const run = await page.evaluate(measure, { size, icon: ICONS.call });
    result.runs.push(run);
    save();
    console.log(size.w, size.h, run.errors.length, run.errors.slice(-2));
    if ([844, 568].includes(size.w)) {
      await page.screenshot({ path: path.join(dir, size.w + '.png') });
      await page.evaluate(() => {
        const g = window.__app.game, { p, S } = g, a = S.veh[0];
        const saved = { ws: p.ws, hp: a.hp, dead: a.dead, gear: p.inv.gear };
        p.inv.gear = [...p.inv.gear, { id: 'repair', n: 1 }];
        p.ws = { ...p.ws, slot: 2, st: 'gear', gear: 'repair', repV: a.id, rHeat: 0.82 };
        a.hp = a.hp0 * 0.63; a.dead = false;
        g._hud(0);
        p.ws = saved.ws; p.inv.gear = saved.gear; a.hp = saved.hp; a.dead = saved.dead;
      });
      await page.screenshot({ path: path.join(dir, 'repair-' + size.w + '.png') });
    }
  }
  result.errors = logs.filter(l => l.startsWith('pageerror:'));
  result.complete = result.runs.length === sizes.length;
  if (result.errors.length || result.runs.some(r => r.errors.length)) process.exitCode = 1;
} finally { save(); await env.close(); }
