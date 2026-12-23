// 作業5の画面: 補給の文脈ボタン（絵・優先・使う・やめる）、弾の数の増え方、撃つボタン。先に node tools/build.mjs
//   node tests/stage4.mjs 5u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

export default async function () {
  const { check, attempt, done } = suite('5u', '補給の操作（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/5u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 2, touch: true, mobile: true, init: INIT });
    await waitTitle(page);
    const shot = (n) => page.screenshot({ path: path.join(dir, n + '.png') });
    const { touch, tapAt, center } = await touchControls(page);
    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'small', team: 0 }); });
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await tapAt(await center('#hud .dps-c[data-sub="support"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 });
    await page.evaluate(() => {
      const g = window.__app.game, { S, p } = g; g._raw = g.frame.bind(g); g.frame = () => {};
      for (const a of S.actors) if (a !== p) { a.ai = null; if (a.team !== p.team) a.x += 200; } p.spawnProt = 0;
      window.__run = (n, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const e0 = g._events; g._events = function (ev) { L.push(...ev); return e0.call(this, ev); }; g._raw(1 / 60); g._events = e0; } return L; };
      return document.fonts.ready.then(() => true);
    });
    const run = (n) => page.evaluate((n) => { const L = window.__run(n); return L.filter(e => e.id === window.__app.game.p.id).map(e => e.e); }, n);
    const view = () => page.evaluate(() => { const g = window.__app.game; g._hud(0); const b = document.querySelector('#hud [data-btn="pick"]'), r = b.getBoundingClientRect(), on = !b.classList.contains('ads-off') && b.offsetWidth > 0; const hit = [...document.querySelectorAll('#hud [data-btn]')].filter(e => e !== b && e.offsetWidth > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.classList.contains('ads-off') && !e.classList.contains('na')).filter(e => { const q = e.getBoundingClientRect(); const d = Math.hypot((q.left + q.right) / 2 - (r.left + r.right) / 2, (q.top + q.bottom) / 2 - (r.top + r.bottom) / 2); return e.dataset.btn !== 'ammo' && d < (q.width + r.width) / 2 - 2; }).map(e => e.dataset.btn); return { on, k: g._ctxView(), svg: b.querySelector('svg').innerHTML, lb: (b.querySelector('.lb') || {}).textContent, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, hit, cnt: document.querySelector('#hud .hud-ammo .cnt').textContent, act: g.p.act && { k: g.p.act.k, t: +g.p.act.t.toFixed(2), dur: +g.p.act.dur.toFixed(2) }, mags: g.p.inv.w[0].mags.length, yaw: g.yaw, pitch: g.pitch, stance: g.p.act ? g.p.act.pose : null }; });

    await attempt('置いて補給する（指で）', async () => {
      await tapAt(await center('#hud [data-btn="gad"]'), 80); await run(70);
      const f = await center('#hud [data-btn="fire"]'); await touch('touchStart', [{ x: f.x, y: f.y, id: 81 }]); await page.waitForTimeout(80); await run(4); await touch('touchEnd', []); await page.waitForTimeout(80); await run(10);
      await page.evaluate(() => { const g = window.__app.game; g.acts.push({ a: 'switch', slot: 0 }); }); await run(90);
      const full = await view(); check('弾が足りていれば、弾薬箱のそばでもボタンは出ない', !full.on && full.k == null, full.k);
      await page.evaluate(() => { const g = window.__app.game, p = g.p; p.inv.w[0].mags.length = 0; p.inv.w[1].mags.length = 1; g.yaw = Math.atan2(g.S.ammo[0].x - p.x, g.S.ammo[0].z - p.z); g.pitch = -0.35; }); await run(2);
      const a = await view(); await shot('使える'); check('弾が減ると、補給の絵のボタンが出る（文字なし・画面の中・ほかのボタンと重ならない）', a.on && a.k === 'supply' && !a.lb && a.inside && !a.hit.length, { k: a.k, lb: a.lb, hit: a.hit });
      const P = await center('#hud [data-btn="pick"]'); await tapAt(P, 82); await run(30); const u0 = await view(); await shot('補給中'); await run(25); const u = await view();
      check('押すと始まり、絵が「やめる」に変わり、0.8 秒で弾倉が 1 本増えて弾の欄に出る。視線は動かされない', u0.act && u0.act.k === 'supply' && u0.k === 'stop' && u0.mags === 0 && u.mags === 1 && u.cnt !== u0.cnt && Math.abs(u.yaw - a.yaw) < 1e-6 && Math.abs(u.pitch - a.pitch) < 1e-6, { u0: [u0.act, u0.mags, u0.cnt], u: [u.act, u.mags, u.cnt] });
      await tapAt(P, 83); await run(2); const e = await view(); check('もう一度押すとやめる', !e.act && e.k === 'supply' && e.mags === 1, [e.k, e.mags]);
      const g = async (ms, frames) => { await page.evaluate(() => { const p = window.__app.game.p; p.inv.w[0].mags.length = 0; p.inv.w[0].mag = 100; window.__app.game.S.ammo[0].left = 244; }); await run(30); await tapAt(P, 84); await run(20); const on = (await view()).act, m0 = await page.evaluate(() => window.__app.game.p.inv.w[0].mag); await touch('touchStart', [{ x: f.x, y: f.y, id: 85 }]); await page.waitForTimeout(ms); await run(frames); await touch('touchEnd', []); await page.waitForTimeout(80); await run(30); return { on: !!on, act: !!(await view()).act, shots: m0 - await page.evaluate(() => window.__app.game.p.inv.w[0].mag) }; };
      const t1 = await g(60, 3), t2 = await g(60, 30); check('撃つボタン: 短く押すとやめるだけ。押したままなら銃が上がってから撃つ', t1.on && !t1.act && t1.shots === 0 && t2.on && !t2.act && t2.shots >= 1, { 短く: t1, 押したまま: t2 });
      await page.evaluate(() => { const p = window.__app.game.p; p.inv.w[0].mag = 0; p.inv.w[0].ch = 0; p.inv.w[0].mags.length = 0; }); await run(30); await tapAt(P, 86); await run(55); const R = await center('#hud [data-btn="reload"]'); await tapAt(R, 87); await run(40); const r = await page.evaluate(() => { const p = window.__app.game.p; return { st: p.ws.st, act: !!p.act, mags: p.inv.w[0].mags.length }; }); check('補給の途中でリロードを押すと、補給をやめてリロードが始まる', r.st === 'reload' && !r.act, r); await run(600);
    });

    await attempt('ボタンの優先', async () => {
      const r = await page.evaluate(() => {
        const g = window.__app.game, { S, p } = g, wi = p.inv.w[0], keep = { mags: wi.mags, mag: wi.mag, ch: wi.ch, gear: p.inv.gear, ammo: S.ammo, n: S.nades, d: S.mdrops }, out = {};
        p.act = null; p.ws.slot = 0; g.pitch = 0; g.yaw = 0; const at = { team: p.team, z: p.z, y: p.y, by: -1, t: S.t }, box = { id: 801, big: true, kit: false, aid: 100, thr: 50, gad: 100, left: 244, x: p.x + 0.8, ...at }, kit = { id: 802, kit: true, left: 400, x: p.x - 0.8, ...at };
        const set = (o) => { S.ammo = [o.box && box, o.kit && kit].filter(Boolean); wi.mags = o.mags ?? [100, 100]; wi.mag = o.mag ?? 100; wi.ch = 0; p.hp = o.hp ?? p.maxHp; p.bleed = o.bleed || 0; S.nades = o.c4 ? [{ id: 901, type: 'c4', by: p.id, team: p.team, x: p.x, y: p.y + 0.02, z: p.z + 0.9, rest: true, vx: 0, vy: 0, vz: 0, t: 0, fuse: 1e9 }] : []; S.mdrops = o.drop ? [{ id: 1, x: p.x, y: p.y, z: p.z, n: 60, wid: wi.id, by: -1, away: true, yaw: 0, t: S.t }] : []; g.pitch = o.look ? -0.6 : 0; g._rvT = null; return g._ctxView(); };
        p.inv.gear = keep.gear.map(q => ({ ...q })).concat([{ id: 'c4', n: 3, n0: 4 }].filter(() => !keep.gear.some(q => q.id === 'c4'))); const c4 = p.inv.gear.find(q => q.id === 'c4'); c4.n0 = 4; c4.n = 3;
        out['弾切れ・傷・両方の箱'] = set({ box: 1, kit: 1, mags: [], mag: 0, hp: 50 }); out['弾が残り・傷・両方の箱'] = set({ box: 1, kit: 1, mags: [], mag: 40, hp: 50 }); out['弾切れ・出血・両方の箱'] = set({ box: 1, kit: 1, mags: [], mag: 0, hp: 50, bleed: 1 }); out['弾が減り・無傷・両方の箱'] = set({ box: 1, kit: 1, mags: [100] });
        out['弾が減り・見ているC4'] = set({ box: 1, mags: [100], c4: 1, look: 1 }); out['弾が減り・足もとのC4'] = set({ box: 1, mags: [100], c4: 1 }); out['弾が減り・箱と落ちた弾倉'] = set({ box: 1, mags: [100], drop: 1 }); out['弾が減り・落ちた弾倉だけ'] = set({ mags: [100], drop: 1 });
        c4.n = 4; out['足りている・箱'] = set({ box: 1 });
        Object.assign(wi, { mags: keep.mags, mag: keep.mag, ch: keep.ch }); p.inv.gear = keep.gear; S.ammo = keep.ammo; S.nades = keep.n; S.mdrops = keep.d; p.hp = p.maxHp; p.bleed = 0; return out;
      });
      const want = { '弾切れ・傷・両方の箱': 'supply', '弾が残り・傷・両方の箱': 'aid', '弾切れ・出血・両方の箱': 'aidb', '弾が減り・無傷・両方の箱': 'supply', '弾が減り・見ているC4': 'dep', '弾が減り・足もとのC4': 'supply', '弾が減り・箱と落ちた弾倉': 'supply', '弾が減り・落ちた弾倉だけ': 'pick' };
      check('優先: 出血の医療 → 見ている C4 → 弾切れの補給 → 体力の医療 → 補給 → 弾倉 → 足もとの C4', Object.entries(want).every(([k, v]) => r[k] === v), r);
    });
    // 絵の見分け: 実際の大きさで並べる
    await attempt('絵', async () => {
      const ks = await page.evaluate(() => { const b = document.querySelector('#hud [data-btn="pick"]'), g = window.__app.game, box = document.createElement('div'); box.id = '__icons'; box.style.cssText = 'position:fixed;left:200px;top:60px;z-index:99999;display:flex;gap:10px;padding:10px;background:#5a6048'; for (const k of ['pick', 'supply', 'aid', 'aidb', 'stop', 'drag', 'drop']) { const f = g._ctxView; g._ctxView = () => k; g.hud.cache.pickOn = null; g._hud(0); const c = b.cloneNode(true); c.style.cssText = `position:static;transform:none;width:${b.offsetWidth}px;height:${b.offsetHeight}px;opacity:1`; c.removeAttribute('data-btn'); c.className = b.className; box.appendChild(c); g._ctxView = f; } g.hud.cache.pickOn = null; document.body.appendChild(box); return box.children.length; });
      const e = await page.$('#__icons'); await e.screenshot({ path: path.join(dir, '絵.png') }); check('絵を実際の大きさで並べて撮った（見分けは目で見る）', ks === 7); await page.evaluate(() => document.querySelector('#__icons').remove());
    });
    const err = logs.filter(l => /pageerror/.test(l)); check('画面の誤りなし', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
