// 作業3の画面: 倒れている間の残りの帯の切り込みと、衛生が見る輪。先に node tools/build.mjs
//   node tests/stage4.mjs 3u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

export default async function () {
  const { check, attempt, done } = suite('3u', 'ダウンの段階（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/3u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 3, touch: true, mobile: true, init: INIT });
    await waitTitle(page);
    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'small', team: 0 }); });
    const { tapAt, center } = await touchControls(page);
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await tapAt(await center('#hud .dps-c[data-sub="medic"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 });
    await page.evaluate(() => { const g = window.__app.game; g._raw = g.frame.bind(g); g.frame = () => {}; return document.fonts.ready.then(() => true); });
    // 倒れた本人: 段階ごとに、始まり・半分・残りわずか
    const seen = (c, r) => page.evaluate(([c, r]) => {
      const g = window.__app.game, p = g.p; Object.assign(p, { down: true, hp: 0, dbnoCount: c, dbno: 20 * r, revT: null }); g._hud(0);
      const q = s => { const e = document.querySelector('#hud .hud-downp ' + s); const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
      const bar = q('.bar'), fill = document.querySelector('#hud .hud-downp .bar i').style.transform, cut = q('.bar u'), off = q('.bar s'), panel = document.querySelector('#hud .hud-downp').getBoundingClientRect();
      return { fill: +fill.match(/scaleX\(([\d.]+)\)/)[1], cut: ((cut.l + cut.r) / 2 - bar.l) / bar.w, cutH: cut.h, barH: bar.h, off: off.w / bar.w, sec: document.querySelector('#hud .hud-downp .sec').textContent, low: document.querySelector('#hud .hud-downp').classList.contains('low'), inside: panel.left >= 0 && panel.right <= innerWidth && panel.top >= 0 && panel.bottom <= innerHeight };
    }, [c, r]);
    for (const [w, h] of [[844, 390], [568, 320], [1280, 720]]) await attempt(`${w}×${h}`, async () => {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); const rows = [];
      for (const c of [1, 2, 3]) for (const r of [1, 0.5, 0.1]) { const T = [30, 20, 10][c - 1], s = await seen(c, r), f = T / 30; rows.push({ c, r, ok: Math.abs(s.fill - f * r) < 0.006 && Math.abs(s.cut - f) < 0.012 && Math.abs(s.off - (1 - f)) < 0.012 && s.sec === Math.ceil(r * T) + ' 秒' && s.low === (f * r < 0.3) && s.cutH >= s.barH + 6 && s.inside, s }); }
      check(`${w}×${h}: 切り込みは 1 回目が右端・2 回目が 2/3・3 回目が 1/3。塗りは残り、右は使えない分`, rows.every(q => q.ok), rows.filter(q => !q.ok)[0] || rows.map(q => `${q.c}回目 ${q.s.sec}`).join('・'));
      if (w !== 1280) for (const c of [1, 2, 3]) { await seen(c, 0.7); await page.waitForTimeout(350); const e = await page.$('#hud .hud-downp'); await e.screenshot({ path: path.join(dir, `帯-${w}-${c}回目.png`) }); }
    });
    // 衛生が見る輪: 同じ残りから計算する
    await attempt('輪', async () => {
      await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const g = window.__app.game, { p, S } = g; Object.assign(p, { down: false, hp: p.maxHp, dbno: 0, dbnoCount: 0 }); p.warCls = 'medic';
        const L = S.actors.filter(a => a.team === p.team && a !== p).slice(0, 3); L.forEach((a, i) => { a.ai = null; Object.assign(a, { down: true, hp: 0, dbno: 14, dbnoCount: i + 1, x: p.x + Math.sin(p.yaw) * 9 + Math.cos(p.yaw) * (i - 1) * 3.2, z: p.z + Math.cos(p.yaw) * 9 - Math.sin(p.yaw) * (i - 1) * 3.2, y: p.y }); });
        let got = null; const f = g.hud.warMarks.bind(g.hud); g.hud.warMarks = (l) => { got = l.filter(m => m.k === 'downm').map(m => ({ left: m.left, full: m.full })); f(l); };
        for (let i = 0; i < 3; i++) g._raw(1 / 60); g.hud.warMarks = f; return got;
      });
      await page.screenshot({ path: path.join(dir, '衛生の輪.png') });
      const s = (r || []).slice().sort((a, b) => b.full - a.full);
      check('衛生が見る救護の輪も、同じ残り（30 秒を全体）と始まりの位置で描く', s.length === 3 && s.every((m, i) => Math.abs(m.full - [1, 2 / 3, 1 / 3][i]) < 1e-9 && Math.abs(m.left - 0.7 * m.full) < 0.02), s);
    });
    // 銃座の頭のキルでも、武器の名前は銃座の物
    const kf = await page.evaluate(() => { const g = window.__app.game, { p, S } = g, k = S.actors.find(a => a.team !== p.team), v = S.actors.find(a => a.team === p.team && a !== p && a.alive), w0 = k.mountW, L = []; k.mountW = 'm2hb'; const f = g.hud.feed.bind(g.hud); g.hud.feed = (h) => { L.push(h); }; g._events([{ e: 'kill', id: v.id, by: k.id, kind: 'head', part: 'head', hs: true, as: [] }]); g.hud.feed = f; k.mountW = w0; return L; });
    check('銃座の頭のキルも、記録には銃座の名前と「・頭」が出る', kf.length === 1 && /頭/.test(kf[0]) && !/undefined/.test(kf[0]), kf[0]);
    const err = logs.filter(l => /pageerror/.test(l)); check('画面の誤りなし', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
