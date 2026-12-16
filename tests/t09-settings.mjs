// T09: 設定画面の選択・スライダーから保存し、保存領域・読み戻し・入力側・表示を照合。
import fs from 'node:fs';
import path from 'node:path';
import { launch, openPage, waitTitle, ROOT } from './lib/browser.mjs';
import { environment } from './lib/report.mjs';

const out = path.join(ROOT, 'test-results', 'T09');
fs.mkdirSync(out, { recursive: true });
const size = { w: 844, h: 390 };
const machine = { ...environment(ROOT, [size], {}), command: 'node tests/t09-settings.mjs' };
const assists = ['off', 'weak', 'mid', 'strong', 'max'];
const modes = ['off', 'ads', 'always'];
const rows = [], reloads = [];
function save(complete = false) {
  const count = list => list.filter(row => !row.issues.length).length;
  const passed = count(rows), reloaded = count(reloads);
  const unique = new Set(rows.map(r => JSON.stringify(r.expected))).size;
  const ok = complete && !machine.errors.length && unique === 3420 && passed === 3420 && reloaded === 5;
  fs.writeFileSync(path.join(out, 'settings.json'), JSON.stringify({
    machine, complete, ok, passed, unique, reloaded, rows, reloads,
  }));
  const md = ['# T09 補助・ジャイロの保存', '',
    '全設定 ' + passed + '/' + rows.length + ' 一致、ページ再読込 ' + reloaded + '/' + reloads.length +
    ' 一致（' + (ok ? '合格' : complete ? '不合格' : '未完走') + '）', '',
    '| 補助 | オフ | ADS時 | 常時 | 再読込時のモード・左右反転・上下反転・感度 | 再読込結果 |',
    '|---|---:|---:|---:|---|---|'];
  for (const assist of assists) {
    const cells = modes.map(mode => {
      const group = rows.filter(r => r.expected.aimAssist === assist && r.expected.gyro === mode);
      return count(group) + '/' + group.length;
    });
    const r = reloads.find(r => r.expected.aimAssist === assist);
    const desc = r ? Object.values(r.expected).slice(1).join(' / ') : '未実行';
    md.push('| ' + [assist, ...cells, desc, r ? r.issues.join('、') || '一致' : '―'].join(' | ') + ' |');
  }
  md.push('', '左右・上下の反転4通り × 感度0.20〜3.00（0.05刻み）の57段階。各欄228通り。');
  fs.writeFileSync(path.join(out, 'settings.md'), md.join('\n') + '\n');
  return ok;
}

// ページの再読み込み後も初期化スクリプトで保存値を上書きしない。
async function install() {
  const { loadSettings } = await import('/src/app/settings.js');
  const a = window.__app;
  a.screens.open('settings', 'sens');
  const host = k => a.screens.el.settings.querySelector('[data-k="' + k + '"]');
  const track = host('gyroSens').querySelector('[role="slider"]');
  function key(el, key) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
  function choose(k, v) {
    key(host(k).querySelector('[data-v="' + v + '"]'), 'Enter');
  }
  function check(expected) {
    const stored = JSON.parse(localStorage.getItem('hardentry.v1.settings'));
    const keys = Object.keys(expected);
    const select = obj => Object.fromEntries(keys.map(k => [k, obj?.[k]]));
    const actual = { stored: select(stored), loaded: select(loadSettings()), app: select(a.settings), input: select(a.input.S) };
    const issues = [];
    for (const [name, values] of Object.entries(actual)) {
      for (const k of keys) if (values[k] !== expected[k]) issues.push(name + '.' + k);
    }
    for (const k of keys) {
      if (k === 'gyroSens') {
        if (track.getAttribute('aria-valuenow') !== String(expected[k]) ||
            host(k).querySelector('.val').textContent !== expected[k].toFixed(2)) issues.push('UI.' + k);
      } else {
        const selected = host(k).querySelectorAll('.chip[aria-pressed="true"]');
        if (selected.length !== 1 || selected[0].dataset.v !== String(expected[k])) issues.push('UI.' + k);
      }
    }
    return { expected, actual, issues };
  }
  window.__t09 = {
    check,
    sweep({ aimAssist, modes, index }) {
      const results = [];
      choose('aimAssist', aimAssist);
      for (const gyro of modes) {
        choose('gyro', gyro);
        for (const gyroInvX of [false, true]) for (const gyroInvY of [false, true]) {
          choose('gyroInvX', gyroInvX);
          choose('gyroInvY', gyroInvY);
          for (let i = 0; i < 56; i++) key(track, 'ArrowLeft');
          for (let i = 0; i <= 56; i++) {
            if (i) key(track, 'ArrowRight');
            results.push(check({ aimAssist, gyro, gyroInvX, gyroInvY, gyroSens: (20 + i * 5) / 100 }));
          }
        }
      }
      // 全組合せの中から各補助1件を選び、再起動に相当するページ再読み込みでも確認。
      const sample = { aimAssist, gyro: modes[index % 3], gyroInvX: !!(index & 1), gyroInvY: !!(index & 2),
        gyroSens: [0.2, 0.65, 1, 1.85, 3][index] };
      for (const k of ['gyro', 'gyroInvX', 'gyroInvY']) choose(k, sample[k]);
      for (let i = 0; i < Math.round((3 - sample.gyroSens) * 20); i++) key(track, 'ArrowLeft');
      return { results, before: check(sample) };
    },
  };
}
save();
const env = await launch();
try {
  const { page, logs } = await openPage(env, 'dist/claude/preview.html', { ...size, mobile: true, touch: true });
  await waitTitle(page, 240000);
  machine.browser = env.browser.version();
  machine.build = await page.evaluate(() => window.__BUILD);
  machine.renderer = await page.evaluate(() => {
    const gl = window.__app.renderer.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  });
  await page.evaluate(install);
  for (const [index, aimAssist] of assists.entries()) {
    const start = performance.now();
    const { results, before } = await page.evaluate(o => window.__t09.sweep(o), { index, aimAssist, modes });
    rows.push(...results);
    await page.reload();
    await waitTitle(page, 240000);
    await page.evaluate(install);
    const after = await page.evaluate(v => window.__t09.check(v), before.expected);
    const ms = performance.now() - start;
    reloads.push({ expected: before.expected, before, after, issues: [...before.issues, ...after.issues], ms, steps: 0 });
    console.log(aimAssist, results.length, '不一致', results.filter(r => r.issues.length).length,
      '再読込前後', before.issues, after.issues, ms.toFixed(1), 'ms / 0 ステップ');
    save();
  }
  machine.errors = logs.filter(l => l.startsWith('pageerror:'));
  if (!save(rows.length === 3420 && reloads.length === 5)) process.exitCode = 1;
} finally {
  await env.close();
}
