// T17。射撃場の実HUDに装備と残数を与える。アニメーション待ちを挟まず同じフレームで比較する。
import fs from 'node:fs';
import path from 'node:path';
import { INIT, ROOT, launch, openPage, waitTitle } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';
import { GEAR, LONG } from '../src/engine/data/equipment.js';
import { CLASSES, classGadgets } from '../src/war/classes.js';
import { DEFAULTS } from '../src/app/settings.js';
import { ITEM_ICONS } from '../src/ui/icons.js';

const out = path.join(ROOT, 'test-results/T17');
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(out, 'run-'));
console.log(dir);
const sizes = [{ w: 844, h: 390 }, { w: 568, h: 320 }, { w: 1280, h: 720 }];
const ids = new Set(DEFAULTS.radNade.filter(Boolean));
for (const [cls, c] of Object.entries(CLASSES)) {
  for (const [id] of c.gear) ids.add(id);
  for (const id of classGadgets(cls)) if (id !== 'none') ids.add(id);
  if (c.long) ids.add(c.long);
}
const items = [...ids].map(id => ({
  id, name: (GEAR[id] || LONG[id]).name.replace(/（.*）/, ''),
  btn: id === 'bandage' ? 'heal' : GEAR[id]?.kind === 'nade' ? 'nade' : 'gad',
}));
const report = { machine: environment(ROOT, sizes, { browser: 7 }), items, complete: false, runs: [] };
const cpuRaster = process.argv.includes('--cpu-raster');
report.machine.command = 'node tests/t17.mjs' + (cpuRaster ? ' --cpu-raster' : '');
function save() { fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(report, null, 2)); }

function measure({ items, icons, scale }) {
  const app = window.__app, g = app.game, p = g.p, h = g.hud, settings = app.settings;
  const run = { scale, errors: [], rows: [], menus: [], taps: [], positions: {}, maxOffset: 0, maxDrift: 0 };
  const check = (ok, key) => { if (!ok) run.errors.push(key); };
  const keep = { inv: p.inv, ws: p.ws, actors: g.S.actors, nades: g.S.nades, hud: settings.hud,
    acts: g.acts, nade: g.nadeSel, gad: g.gadSel, gear: g.gearSel };
  const slots = ['nade', 'gad', 'heal'];
  const rect = e => {
    const r = e.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height];
  };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const cfg = () => JSON.stringify([settings.hud, settings.hudVeh, settings.radNade, settings.radGad, settings.hudScale, settings.handed]);
  const drawings = new Set(), samples = [];
  if (scale !== 1) settings.hud = Object.fromEntries(slots.map((k, i) => [k, { x: 110 + i * 95, y: 98, s: scale, o: 0.78 }]));
  h.layout();
  const before = cfg();
  for (const id of slots) run.positions[id] = rect(h.btn[id]);
  // 各品を実際のスロットに通す。兵科をまたぐので、対象品だけを持たせて次品への自動送りを防ぐ。
  for (const { id, btn, name } of items) {
    const long = id === 'rpg', pick = long ? '@long' : id;
    const e = h.btn[btn], svg = e.querySelector('svg');
    p.inv = { ...keep.inv, gear: long ? [] : [{ id, n: 1 }], long: long ? id : 'none', rpg: long ? { in: 1, n: 0 } : null };
    p.ws = { ...keep.ws, slot: 0, gear: -1 };
    g.nadeSel = btn === 'nade' ? pick : null;
    g.gadSel = btn === 'gad' ? pick : null;
    g.S.actors = [p];
    g.S.nades = [];
    let anchor, art;
    const sample = (n, held = false, special = false) => {
      if (long) p.inv.rpg = { in: n ? 1 : 0, n: Math.max(0, n - 1) };
      else p.inv.gear[0].n = n;
      p.ws.slot = held ? (long ? 3 : 2) : 0;
      p.ws.gear = held ? id : -1;
      const revive = special && btn === 'heal';
      const placed = special && id === 'c4';
      g.S.actors = revive ? [p, { ...p, id: -101, down: true, z: p.z + 0.5 }] : [p];
      g.S.nades = placed ? [{ type: 'c4', by: p.id }] : [];
      g._hud(0);
      const icon = revive ? 'revive' : id;
      const key = [icon, n, held, special].join('/');
      const ref = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      ref.innerHTML = icons[icon] || '';
      const box = svg.getBBox(), matrix = svg.getScreenCTM();
      const center = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(matrix);
      const face = [center.x, center.y], frame = rect(svg), button = rect(e);
      const offset = Math.max(dist(button, frame), dist(button, face));
      anchor ??= { frame, face };
      const drift = Math.max(dist(anchor.frame, frame), dist(anchor.face, face));
      run.maxOffset = Math.max(run.maxOffset, offset);
      run.maxDrift = Math.max(run.maxDrift, drift);
      const text = e.textContent, ct = e.querySelector('.ct');
      const on = e.classList.contains('on'), dis = e.classList.contains('dis');
      const okIcon = !!icons[icon] && e.dataset.item === icon && svg.innerHTML === ref.innerHTML &&
        svg.checkVisibility() && box.width > 0 && box.height > 0;
      const noName = e.querySelector('.lb').textContent === '' && text === ct.textContent;
      check(okIcon, key + ' 絵');
      check(noName && !h.btn.gear.textContent.replace(/[0-9]/g, ''), key + ' 品名');
      check(ct.checkVisibility() && ct.textContent === String(n), key + ' 残数');
      check(on === (held || revive) && dis === (n === 0 && !placed), key + ' 状態');
      check(offset <= 1 && drift <= 1, key + ' 中心');
      check(button.every((v, i) => v === run.positions[btn][i]), key + ' 配置');
      run.rows.push({ icon, n, held, special, text, noName, okIcon, on, dis, frame, face, offset, drift });
      if (!art || revive) {
        art = svg.innerHTML;
        drawings.add(art);
        samples.push({ name: revive ? '救護可能' : name, html: e.outerHTML });
      }
      if (!held && (n === 1 || special || n === 0)) {
        g.acts = [];
        g._edges({ edges: [{ b: btn, k: 'tap' }] });
        const a = g.acts[0];
        const expected = revive ? 'revive' : long ? 'long' : n || placed ? id : null;
        const got = a?.op || (a?.a === 'gear' ? a.id : a?.a) || null;
        check(got === expected && g.acts.length === Number(!!expected), key + ' タップ');
        run.taps.push({ key, expected, got });
      }
      if (btn !== 'heal' && !held && (n === 1 || n === 0)) {
        g._slotMenu(btn, null, h.stage.w / 2, h.stage.h / 2);
        const label = h.radialEl.querySelector('.ri');
        const actual = label?.firstChild?.textContent;
        const sub = label?.querySelector('small')?.textContent;
        check(label?.checkVisibility() && actual === name && sub === (placed ? '起爆' : '×' + n) &&
          label.classList.contains('dis') === (!n && !placed), key + ' 選択一覧');
        run.menus.push({ key, name, actual, sub });
        app.input.closeRadial();
      }
    };
    for (const n of [1, 9, 10, 20, 0]) sample(n);
    sample(1, true);
    if (btn === 'heal') { sample(1, false, true); sample(2); }
    if (id === 'c4') sample(0, false, true);
  }
  // 予備品を選ぶ装備画面。円のメニューとは別のデータ経路。
  run.loadout = g._gadRow('engineer', 'atmine').list.map(({ v, name }) => ({ v, name }));
  for (const id of ['atmine', 'c4', 'clay', 'apmine']) {
    const name = items.find(x => x.id === id).name;
    check(run.loadout.some(x => x.v === id && x.name.startsWith(name)), id + ' 装備一覧');
  }
  p.inv = { ...keep.inv, gear: [], long: 'none', rpg: null };
  g._hud(0);
  for (const id of slots) {
    const e = h.btn[id];
    check(!e.dataset.item || id === 'heal', id + ' 空枠の絵');
    check(e.classList.contains('dis') && !e.classList.contains('on') &&
      e.textContent === (id === 'heal' ? '0' : ''), id + ' 空枠の残数');
  }
  run.unique = drawings.size;
  check(run.unique === items.length + 1, '絵の重複');
  p.inv = keep.inv; p.ws = keep.ws; g.S.actors = keep.actors; g.S.nades = keep.nades;
  g.acts = keep.acts; g.nadeSel = keep.nade; g.gadSel = keep.gad; g.gearSel = keep.gear;
  g._hud(0);
  h.edit(settings, () => {}, () => {});
  run.edit = slots.map(k => h.btn[k].querySelector('.lb').innerText);
  check(run.edit.every((v, i) => v && v === g._slotView()[slots[i]].lb), '編集用名称');
  h.editBar.querySelector('[data-a="done"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  check(!h.editing && slots.every(k => !h.btn[k].querySelector('.lb').textContent), '編集終了');
  check(before === cfg(), 'HUD設定');
  for (const id of slots) check(rect(h.btn[id]).every((v, i) => v === run.positions[id][i]), id + ' 編集後の配置');
  settings.hud = keep.hud;
  h.layout();
  window.__t17Samples = samples;
  return run;
}

// 実際のボタンを複製した確認表。説明はボタンの外。ゲーム画面のスクリーンショットとは別に保存。
async function sheet(page) {
  const samples = await page.evaluate(() => window.__t17Samples);
  const proof = await page.context().newPage();
  try {
    await proof.setViewportSize({ width: 980, height: 640 });
    await proof.addStyleTag({ path: path.join(ROOT, 'src/ui/style.css') });
    await proof.addStyleTag({ content: `
      body { background:#161c1d; color:#f3f4ed; font-family:sans-serif }
      main { padding:30px }
      h1 { font-size:22px; margin:0 0 12px; color:#d8c38b }
      section { display:grid; grid-template-columns:repeat(3,1fr); gap:6px }
      article { background:#283132; display:flex; align-items:center; gap:22px; padding:0 22px; height:80px; font-size:17px }
      article .hb { position:relative; left:auto!important; top:auto!important }
    ` });
    await proof.evaluate(({ samples, version }) => {
      const main = document.createElement('main');
      const title = document.createElement('h1');
      title.textContent = 'STRONGPOINT   /   v' + version + '　戦闘ボタン　16品と救護可能時';
      const grid = document.createElement('section');
      for (const sample of samples) {
        const cell = document.createElement('article');
        cell.innerHTML = sample.html;
        cell.append(sample.name);
        grid.append(cell);
      }
      main.append(title, grid);
      document.body.append(main);
    }, { samples, version: report.machine.build.version });
    await proof.screenshot({ path: path.join(dir, 'items.png') });
  } finally { await proof.close(); }
}

const env = await launch(cpuRaster ? ['--disable-gpu-rasterization'] : []);
try {
  const { page } = await openPage(env, 'dist/claude/preview.html', { ...sizes[0], mobile: true, touch: true, init: INIT });
  await waitTitle(page);
  report.machine.browser = env.browser.version();
  report.machine.build = await page.evaluate(() => {
    window.__app._seed = () => 7;
    window.__app.startWar({ wmode: 'range' });
    return window.__BUILD;
  });
  await page.waitForFunction(() => window.__app.game?.p?.alive && window.__app.game.p.ws.st === 'ready' &&
    +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 180000 });
  // 初期レイアウト後に撮影する。判定は以下の各状態のDOMで行う。
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(dir, 'hud.png') });
  // 実際の選択用ラベルを記録。画面中央で開いてから必ず閉じる。
  await page.evaluate(() => window.__app.game._slotMenu('nade', null, 422, 195));
  await page.screenshot({ path: path.join(dir, 'selection.png') });
  await page.evaluate(() => window.__app.input.closeRadial());
  for (const { w, h } of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForFunction(w => window.innerWidth === w && window.__app.game.hud.stage.w === w, w, { timeout: 15000 });
    for (const scale of [1, 0.6, 1.8]) {
      const run = await page.evaluate(measure, { items, icons: ITEM_ICONS, scale });
      if (w === 844 && scale === 1) await sheet(page);
      report.runs.push({ w, h, ...run });
      save();
      console.log(w, h, scale, run.rows.length, run.unique, run.maxOffset, run.maxDrift, run.errors.length, run.errors.slice(0, 3));
    }
  }
  report.complete = report.runs.length === sizes.length * 3;
  if (report.runs.some(r => r.errors.length)) process.exitCode = 1;
} finally { save(); await env.close(); }
