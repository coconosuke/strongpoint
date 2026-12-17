// T20。実際のHUDから点灯中の印を複製し、明暗両方で描画された画素を検査する。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, launch, openPage, waitTitle } from './lib/browser.mjs';

// OKLab (D65), distance in 100 × OKLab units.
function lab(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const l = Math.cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b);
  const m = Math.cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b);
  const s = Math.cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b);
  return [0.2104542553*l + 0.793617785*m - 0.0040720468*s,
    1.9779984951*l - 2.428592205*m + 0.4505937099*s,
    0.0259040371*l + 0.7827717662*m - 0.808675766*s];
}
function distance(a, b) {
  const y = lab(b);
  return 100 * Math.hypot(...lab(a).map((x, i) => x - y[i]));
}

const fixed = { body: '#ffffff', armor: '#3d7dff', kill: '#ff2a1f', enemy: '#ff8a24' };
// G10。候補の前後で緑だけを変え、敵色・キル色の近い側から最も離れた橙を選ぶ。
const comparison = Array.from({ length: 21 }, (_, i) => {
  const head = '#ff' + (92 + i).toString(16) + '00';
  const enemy = distance(head, fixed.enemy), kill = distance(head, fixed.kill);
  return { head, enemy, kill, min: Math.min(enemy, kill) };
});
const best = comparison.reduce((a, b) => a.min > b.min ? a : b);
const palette = { ...fixed, head: '#ff6200' };
assert.equal(best.head, palette.head);

async function board() {
  const { Match } = await import('/src/app/game.js');
  const { hud } = window.__app;
  const stub = { p: { id: 1 }, S: { byId: {} }, au: { ui() {} }, hud };
  const hit = { e: 'hit', by: 1, id: 2 }, head = { ...hit, hs: true }, kill = { ...hit, e: 'kill' };
  // 最後の通常ヒットは直前のキルを上書きしない。
  const rows = [
    ['body', [hit]], ['head', [head]], ['head', [{ ...hit, part: 'head' }]],
    ['armor', [{ ...head, blocked: true }]], ['kill', [head, kill]], ['kill', [hit]],
  ];
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;display:grid;grid-template-columns:repeat(8,64px)';
  document.body.append(panel);
  const samples = [];
  for (const bg of ['#f4f4f4', '#181818']) {
    for (const [kind, events] of [...rows, ['enemy'], ['candidate']]) {
      const cell = document.createElement('div');
      cell.style.cssText = 'position:relative;width:64px;height:64px;background:' + bg;
      panel.append(cell);
      if (events) Match.prototype._events.call(stub, events);
      const marker = hud.hitm.cloneNode(true);
      // 固定した同一形状で敵色・候補色と比較。実際のHUD側の設定は変更しない。
      if (!events) marker.className = 'hud-hit on head';
      for (const k of ['body', 'head', 'armor', 'kill']) {
        cell.style.setProperty('--hit-' + k, hud.root.style.getPropertyValue('--hit-' + k));
      }
      if (!events) cell.style.setProperty('--hit-head', kind === 'enemy' ? 'var(--enemy)' : '#ff6800');
      cell.append(marker);
      const r = cell.getBoundingClientRect();
      samples.push({ bg, kind, cx: r.x + 32, cy: r.y + 32, css: getComputedStyle(marker.firstChild).backgroundColor });
    }
    // 直前のキル優先の有効期間を終え、次の背景を独立させる。
    clearTimeout(hud._hitT);
    hud.hitm.className = 'hud-hit';
    hud._hitKind = '';
  }
  return samples;
}

// 4本の線の中央軸上、中心から各軸6.5 CSS px離れた点を読む。背景色やDOMのクラス名から判定しない。
async function pixels({ png, samples }) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + png;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width; canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const read = (x, y) => '#' + [...ctx.getImageData(Math.floor(x * devicePixelRatio), Math.floor(y * devicePixelRatio), 1, 1).data]
    .slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('');
  return samples.map(({ cx, cy, ...sample }) => ({ ...sample, background: read(cx - 29, cy - 29),
    arms: [-6.5, 6.5].flatMap(x => [-6.5, 6.5].map(y => read(cx + x, cy + y))) }));
}
// 設定画面で旧7色を全欄に指定し、頭だけ橙に戻せることも確認する。
async function settings() {
  const { loadSettings } = await import('/src/app/settings.js');
  const app = window.__app;
  app.screens.open('settings', 'hud');
  const keys = ['body', 'head', 'armor', 'kill'];
  const old = ['#ffffff', '#ffe600', '#3d7dff', '#ff2a1f', '#7dff7a', '#ff5ad2', '#4ae8ff'];
  const expected = { body: old[0], head: '#ff6200', armor: old[2], kill: old[3] };
  const host = k => app.screens.el.settings.querySelector('[data-k="hc_' + k + '"]');
  const issues = [], checks = [];
  function check(label, saved = true) {
    const stored = JSON.parse(localStorage.getItem('hardentry.v1.settings'));
    const errors = [], loaded = loadSettings();
    for (const k of keys) {
      const selected = host(k).querySelectorAll('[aria-pressed="true"]');
      if (selected.length !== 1 || selected[0].dataset.v !== expected[k]) errors.push('UI.' + k);
      if (app.settings.hitCol[k] !== expected[k]) errors.push('app.' + k);
      if (app.hud.root.style.getPropertyValue('--hit-' + k) !== expected[k]) errors.push('HUD.' + k);
      if (loaded.hitCol[k] !== expected[k]) errors.push('load.' + k);
      if (saved && stored?.hitCol?.[k] !== expected[k]) errors.push('save.' + k);
    }
    if (app.settings.enemyCol !== '#ff8a24') errors.push('enemy');
    if (errors.length) issues.push(label + ' ' + errors.join(','));
    checks.push({ label, expected: { ...expected }, errors });
  }
  check('fresh', false);
  for (const k of keys) {
    const colors = k === 'head' ? [...old, '#ff6200'] : old;
    const available = [...host(k).querySelectorAll('.chip')].map(e => e.dataset.v);
    if (available.join() !== colors.join()) issues.push('palette ' + k);
    for (const c of colors) {
      const button = host(k).querySelector('[data-v="' + c + '"]');
      button?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expected[k] = c;
      check(k + ' ' + c);
    }
  }
  return { checks, issues };
}

async function reloadColors(page) {
  const changes = [];
  for (const input of [
    { body: '#ffffff', head: '#ffe600', armor: '#3d7dff', kill: '#ff2a1f' },
    { body: '#4ae8ff', head: '#ffe600', armor: '#7dff7a', kill: '#ff5ad2' },
    { body: '#ff2a1f', head: '#123456', armor: '#fedcba', kill: '#ffffff' },
    { body: '#ff5ad2', armor: '#ffffff', kill: '#3d7dff' },
    { head: '#ff6200' },
  ]) {
    const expected = { body: fixed.body, armor: fixed.armor, kill: fixed.kill, head: palette.head, ...input };
    await page.evaluate(hitCol => localStorage.setItem('hardentry.v1.settings', JSON.stringify({ sv: 2, hitCol })), input);
    await page.reload();
    await waitTitle(page);
    const states = await page.evaluate(() => {
      const a = window.__app;
      const read = () => ({ ...a.settings.hitCol });
      const loaded = read();
      const rendered = {};
      for (const k of ['body', 'head', 'armor', 'kill']) {
        a.hud.hit(k === 'body' ? '' : k);
        const rgb = getComputedStyle(a.hud.hitm.firstChild).backgroundColor.match(/\d+/g);
        rendered[k] = '#' + rgb.map(c => Number(c).toString(16).padStart(2, '0')).join('');
      }
      a.applySettings();
      const saved = JSON.parse(localStorage.getItem('hardentry.v1.settings')).hitCol;
      const code = a.exportCode();
      a.settings.hitCol = {};
      a.applySettings();
      if (!a.importCode(code)) throw Error('T20 import');
      const hud = Object.fromEntries(Object.keys(loaded).map(k => [k, a.hud.root.style.getPropertyValue('--hit-' + k)]));
      return { loaded, rendered, saved, imported: read(), hud };
    });
    const ok = Object.values(states).every(s => Object.keys(expected).every(k => s[k] === expected[k]));
    changes.push({ input, expected, states, ok });
  }
  return changes;
}

const dir = path.join(ROOT, 'test-results/T20');
fs.mkdirSync(dir, { recursive: true });
const out = fs.mkdtempSync(path.join(dir, 'run-'));
console.log(out);
const env = await launch();
const result = { browser: env.browser.version(), comparison, runs: [], complete: false };
try {
  for (const dpr of [1, 3]) {
    const { page, logs, ctx } = await openPage(env, 'dist/claude/preview.html', { dpr });
    await waitTitle(page);
    result.build = await page.evaluate(() => window.__BUILD);
    const samples = await page.evaluate(board);
    const png = await page.screenshot({ path: path.join(out, 'markers-' + dpr + '.png'), clip: { x: 0, y: 0, width: 512, height: 128 } });
    const observed = await page.evaluate(pixels, { png: png.toString('base64'), samples });
    const ref = { ...palette, candidate: '#ff6800' };
    for (const o of observed) {
      o.labels = o.arms.map(pixel => Object.keys(ref).sort((a, b) => distance(pixel, ref[a]) - distance(pixel, ref[b]))[0]);
      const expected = o.kind;
      o.ok = o.bg === o.background && o.labels.every(k => k === expected) && o.arms.every(c => c === ref[expected]);
    }
    if (dpr === 1) {
      result.settings = await page.evaluate(settings);
      result.reloads = await reloadColors(page);
      console.log('settings', result.settings.checks.length, result.settings.issues, 'reloads', result.reloads.map(r => r.ok));
      if (result.settings.issues.length || result.reloads.some(r => !r.ok)) process.exitCode = 1;
    }
    const errors = logs.filter(l => l.startsWith('pageerror:'));
    result.runs.push({ dpr, observed, errors });
    console.log(dpr, observed.filter(o => !o.ok).map(o => [o.kind, o.arms[0]]), errors);
    if (errors.length || observed.some(o => !o.ok)) process.exitCode = 1;
    await ctx.close();
  }
  result.complete = true;
} finally {
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(result, null, 2));
  await env.close();
}
