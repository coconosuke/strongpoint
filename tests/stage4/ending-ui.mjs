// 作業7.5の画面: 残り 5 分から上の帯に時間が出る・はみ出さない・終わりの知らせと結果の画面の言葉。先に node tools/build.mjs
//   node tests/stage4.mjs 7.5u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

export default async function () {
  const { check, attempt, done } = suite('7.5u', 'コンクエストの終わり方（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/7.5u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    for (const size of ['medium', 'large']) await attempt(size, async () => {
      const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 2, touch: true, mobile: true, init: INIT }), T = size === 'medium' ? '64人' : '128人';
      await waitTitle(page); const { tapAt, center } = await touchControls(page), shot = (n) => page.screenshot({ path: path.join(dir, `${size}-${n}.png`) });
      await page.evaluate((size) => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size, team: 0 }); }, size);
      await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
      await page.evaluate(() => { const g = window.__app.game, { S } = g; for (const a of S.actors) a.ai = null;
        window.__left = (s) => { S.t = S.m.startT + Math.round((S.m.timeLimit - s) / S.dt); g._hud(0); };
        // 上の帯の時間と、帯・時間・ほかの表示の重なり
        window.__bar = (root) => { const wb = document.querySelector(root + ' .wb'), wt = wb && wb.querySelector('.wt'), r = wb.getBoundingClientRect(), t = wt && wt.getBoundingClientRect(), it = [...wb.children].map(e => e.getBoundingClientRect()), hit = []; for (let i = 0; i < it.length; i++) for (let j = i + 1; j < it.length; j++) if (it[i].left < it[j].right - 0.5 && it[j].left < it[i].right - 0.5 && it[i].top < it[j].bottom - 0.5 && it[j].top < it[i].bottom - 0.5) hit.push([i, j]); // 縦の画面では、画面ごと回して描く
          const near = root === '#hud .hud-obj' && t ? [...document.querySelectorAll('#hud .hb, #hud .hud-mm, #hud .hud-feed > *, #hud .hud-cross, #hud .hud-compass-in, #hud .hud-vitals, #hud .hud-ammo, #hud .hud-stick, #hud .hud-obj .tk, #hud .hud-obj .fl')].filter(e => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden').map(e => [e.dataset.btn || e.className, e.getBoundingClientRect()]).filter(([, b]) => b.left < t.right - 0.5 && t.left < b.right - 0.5 && b.top < t.bottom - 0.5 && t.top < b.bottom - 0.5).map(q => q[0]) : []; const inn = root !== '#hud .hud-obj';
          return { txt: wt ? wt.textContent : null, w: Math.round(Math.max(r.width, r.height)), in: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5, hit, near, tin: !t || (inn ? t.left >= r.left - 0.5 && t.right <= r.right + 0.5 && t.top >= r.top - 0.5 && t.bottom <= r.bottom + 0.5 : t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight), n: wb.querySelectorAll('.fl').length }; }; });
      // 出撃の画面
      const d = await page.evaluate(() => { const o = []; for (const s of [900, 301, 300, 65, 9]) { window.__left(s); o.push([s, window.__bar('#hud .dps-score')]); } return o; });
      check(`${T}: 出撃の画面でも、残り 5 分までは出さず、5 分から「分:秒」で出る`, d.map(q => q[1].txt).join() === ',,5:00,1:05,0:09' && d.every(q => q[1].in && q[1].tin && !q[1].hit.length), d.map(q => `${q[0]}秒 ${q[1].txt}`).join('・')); await shot('deploy');
      await page.evaluate(() => window.__left(900)); await tapAt(await center('#hud .dps-c[data-sub="assault"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
      await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 }); await page.evaluate(() => { const g = window.__app.game; g._raw = g.frame.bind(g); g.frame = () => {}; });
      const V = [], W2 = []; for (const [w, h, n] of [[844, 390, '横'], [568, 320, '小さい横'], [390, 844, '縦'], [320, 568, '小さい縦'], [1280, 720, '大きい']]) {
        await page.setViewportSize({ width: w, height: h }); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); const o = await page.evaluate(() => { const g = window.__app.game; window.dispatchEvent(new Event('resize')); const o = []; for (const s of [301, 300, 61]) { window.__left(s); g._raw(0); window.__left(s); o.push(window.__bar('#hud .hud-obj')); } return o; }); V.push([n, o]); await shot('bar-' + w + 'x' + h);
        // 残り時間と、範囲の外・敵の本陣の秒（作業6.9）が同時に出る時
        W2.push([n, await page.evaluate(() => { const g = window.__app.game, p = g.p, o = {}; window.__left(200); for (const [k, x, z] of [['敵の本陣', g.S.m.hq[1][0] - 60, g.S.m.hq[1][1]], ['範囲の外', g.S.m.rect[0] - 12, g.S.m.hq[0][1]]]) { const x0 = p.x, z0 = p.z; p.x = x; p.z = z; p.oob = 2.5; g._hud(0); const R = (q) => { const e = document.querySelector('#hud .hud-obj ' + q); return e && e.getBoundingClientRect(); }, a = R('.wt'), b = R('.oob'), w = R('.wb'); o[k] = !!a && !!b && !(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) && [a, b].every(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight) && new RegExp('^' + k + ' 8$').test(document.querySelector('#hud .hud-obj .oob').textContent) && !!w; p.x = x0; p.z = z0; p.oob = 0; } return o; })]); if (n === '小さい縦') { await page.evaluate(() => { const g = window.__app.game, p = g.p; window.__left(200); p._x = p.x; p.x = g.S.m.hq[1][0] - 60; p.oob = 2.5; g._hud(0); }); await shot('both-' + w + 'x' + h); await page.evaluate(() => { const g = window.__app.game, p = g.p; p.x = p._x; p.oob = 0; g._hud(0); }); }
      }
      check(`${T}: 残り時間と「敵の本陣 秒」「範囲の外 秒」が同時に出ても、重ならず、はみ出さない（5 つの画面の大きさ）`, W2.length === 5 && W2.every(([, o]) => o['敵の本陣'] && o['範囲の外']), W2.map(([n, o]) => `${n} ${o['敵の本陣'] ? '○' : '×'}${o['範囲の外'] ? '○' : '×'}`).join('・'));
      const bad = V.filter(([, o]) => o[0].txt !== null || o[1].txt !== '5:00' || o[2].txt !== '1:01' || o.some(q => !q.in || !q.tin || q.hit.length || q.near.length) || o[0].w !== o[1].w);
      check(`${T}: 5 つの画面の大きさで、時間は上の帯のすぐ下に出て、帯の幅は変わらず、ボタン・印・照準・方位と重ならない（拠点 ${V[0][1][0].n}）`, !bad.length, (bad.length ? bad : V).map(([n, o]) => `${n} ${o[0].w}→${o[1].w}${bad.length ? JSON.stringify(o) : ''}`).join('・'));
      await page.setViewportSize({ width: 844, height: 390 });
      const upd = await page.evaluate(() => { const g = window.__app.game, S = g.S; window.__left(290); let n = 0; const ob = new MutationObserver((L) => { n += L.length; }); ob.observe(document.querySelector('#hud .hud-obj'), { childList: true, subtree: true }); for (let i = 0; i < 120; i++) { S.t++; g._hud(0); } const a = ob.takeRecords().length + n; window.__left(900); ob.takeRecords(); for (let i = 0; i < 120; i++) { S.t++; g._hud(0); } const b = ob.takeRecords().length; ob.disconnect(); return [a, b]; });
      check(`${T}: 時間を出していない間は、帯を毎秒書き直さない`, upd[1] === 0 && upd[0] > 0 && upd[0] <= 12, `出している 2 秒 ${upd[0]}回・出していない 2 秒 ${upd[1]}回`);
      // 終わりの知らせと結果の画面
      const fin = async (tickets, left, n) => { await page.evaluate(([t, l]) => { const g = window.__app.game, S = g.S; S.m.flags.forEach(f => { f.owner = -1; f.prog = 0; }); S.m.over = false; S.m.tickets = t; window.__left(l); for (let i = 0; i < 90 && !S.m.over; i++) g._raw(1 / 60); }, [tickets, left]); const b = await page.evaluate(() => document.querySelector('.hud-banner').innerText); await shot('end-' + n); return b.replace(/\s+/g, ' '); };
      const a = await fin([300, 120], 1, 'win'), b = await fin([120, 300], 1, 'lose'), c = await fin([80, 80], 1, 'draw'), e = await fin([0, 0], 900, 'zero');
      check(`${T}: 終わりの知らせ: 勝ち・負け・引き分けと「時間切れ」。両方 0 は「両軍のチケットが尽きた」`, /VICTORY.*勝利 ― 時間切れ/.test(a) && /DEFEAT.*敗北 ― 時間切れ/.test(b) && /DRAW.*引き分け ― 時間切れ/.test(c) && /DRAW.*引き分け ― 両軍のチケットが尽きた/.test(e), [a, b, c, e].map(q => (q.match(/(VICTORY|DEFEAT|DRAW)[^―]*― \S+/) || [q.slice(0, 40)])[0]).join('・'));
      const res = []; for (const [win, why, t] of [[0, 'time', [300, 120]], [1, 'time', [120, 300]], [-1, 'time', [80, 80]], [-1, 'tickets', [0, 0]], [1, 'tickets', [0, 40]]]) { res.push(await page.evaluate(([win, why, t]) => { const app = window.__app, g = app.game; g.S.m.over = true; g.S.m.winner = win; g.S.m.why = why; g.S.m.tickets = t; app.screens._warResult(g.result()); const e = document.querySelector('.wr-head'); return e.innerText.replace(/\s+/g, ' '); }, [win, why, t])); await shot('result-' + why + win); }
      check(`${T}: 結果の画面の言葉`, /VICTORY 勝利 ― 時間切れ/.test(res[0]) && /DEFEAT 敗北 ― 時間切れ/.test(res[1]) && /DRAW 引き分け ― 時間切れ/.test(res[2]) && /DRAW 引き分け ― 両軍のチケットが尽きた/.test(res[3]) && /DEFEAT 敗北 ― 味方のチケットが尽きた/.test(res[4]), res.map(q => q.slice(0, 34)).join('・'));
      check(`${T}: 画面の誤りなし`, !logs.some(l => l.startsWith('pageerror')), logs.filter(l => l.startsWith('pageerror')).slice(0, 2).join(' '));
      await page.close();
    });
  } finally { await env.close(); }
  return done();
}
