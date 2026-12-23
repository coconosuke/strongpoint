// 作業4の画面: 置くキットの文脈ボタン（絵・優先・使う・やめる）、2 秒の輪、体力の枠の下の切り込み、撃つボタン。先に node tools/build.mjs
//   node tests/stage4.mjs 4u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

export default async function () {
  const { check, attempt, done } = suite('4u', '医療（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/4u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 2, touch: true, mobile: true, init: INIT });
    await waitTitle(page);
    const shot = (n) => page.screenshot({ path: path.join(dir, n + '.png') });
    const { touch, tapAt, center } = await touchControls(page);
    await attempt('LOADOUT', async () => {
      const at = '.screen.warlo.on ', tap = async (q) => { const e = page.locator(q).first(); await e.scrollIntoViewIfNeeded(); await e.tap(); await page.waitForTimeout(150); };
      await tap('.screen.title.on [data-a="lo"]'); await tap(at + '[data-a="cls"][data-v="medic"]'); await tap(at + '[data-a="tab"][data-v="gad"]'); await page.waitForTimeout(400);
      const t = await page.evaluate(q => document.querySelector(q).textContent, at);
      check('LOADOUT の衛生に、置く医療キットが出る', /置く医療キット/.test(t), (t.match(/.{0,18}置く医療キット.{0,18}/) || [''])[0]); await shot('LOADOUT-衛生');
    });
    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'small', team: 0 }); });
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await tapAt(await center('#hud .dps-c[data-sub="medic"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 });
    // 時間は検査が進める。ほかの人は動かさない
    await page.evaluate(() => {
      const g = window.__app.game, { S, p } = g; g._raw = g.frame.bind(g); g.frame = () => {};
      for (const a of S.actors) if (a !== p) { a.ai = null; if (a.team !== p.team) { a.x += 200; } } p.spawnProt = 0;
      window.__run = (n, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const e0 = g._events; g._events = function (ev) { L.push(...ev); return e0.call(this, ev); }; g._raw(1 / 60); g._events = e0; } return L; };
      return document.fonts.ready.then(() => true);
    });
    const pickView = () => page.evaluate(() => { const g = window.__app.game; g._hud(0); const b = document.querySelector('#hud [data-btn="pick"]'), r = b.getBoundingClientRect(), s = b.querySelector('svg').innerHTML; return { on: !b.classList.contains('ads-off') && b.offsetWidth > 0, svg: s, lb: (b.querySelector('.lb') || {}).textContent, vis: b.querySelector('.lb') ? getComputedStyle(b.querySelector('.lb')).display !== 'none' : false, k: g._ctxView(), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; });
    const run = (n) => page.evaluate((n) => { const L = window.__run(n); return L.filter(e => e.id === window.__app.game.p.id).map(e => e.e); }, n);

    await attempt('置いて使う（指で）', async () => {
      // 道具のボタンの円から、置く医療キットを選んで持ち、撃つボタンで置く
      await page.evaluate(() => { const g = window.__app.game; g._slotMenu('gad', null, 300, 200); const it = g.app.input.radial.items.find(q => q && q.label === '置く医療キット'); it.go(); g.app.input.closeRadial(); }); await run(60);
      const held = await page.evaluate(() => { const g = window.__app.game; g._hud(0); return { gear: g.p.ws.gear, st: g.p.ws.st, n: (document.querySelector('#hud [data-btn="gad"] .n') || {}).textContent }; }); await shot('手に持つ');
      const f = await center('#hud [data-btn="fire"]'); await touch('touchStart', [{ x: f.x, y: f.y, id: 81 }]); await page.waitForTimeout(80); await run(4); await touch('touchEnd', []); await page.waitForTimeout(80); await run(50);
      const put = await page.evaluate(() => { const g = window.__app.game, k = (g.S.ammo || [])[0]; return { n: (g.S.ammo || []).length, kit: k && k.kit, left: g.p.inv.gear.find(q => q.id === 'aidkit').n, st: g.p.ws.st, slot: g.p.ws.slot }; });
      check('道具の円から置くキットを選び、撃つボタンで置ける', held.gear === 'aidkit' && put.n === 1 && put.kit && put.left === 0 && put.slot === 0, { held, put });
      const none = await pickView(); check('体力が満タンで出血もなければ、置いたキットのそばでもボタンは出ない', !none.on, none.k);
      await page.evaluate(() => { const g = window.__app.game; g.p.hp = 46; g.yaw = Math.atan2(g.S.ammo[0].x - g.p.x, g.S.ammo[0].z - g.p.z); g.pitch = -0.35; }); await run(2); const a = await pickView(); await shot('使える');
      await page.evaluate(() => { window.__app.game.p.bleed = 1; }); await run(1); const b = await pickView(); await shot('使える-出血'); await page.evaluate(() => { window.__app.game.p.bleed = 0; });
      check('体力が減ると、キットの絵のボタンが出る。出血していると、しずくの付いた絵になる（文字は出さない）', a.on && a.k === 'aid' && b.k === 'aidb' && a.svg !== b.svg && !a.lb && !b.lb && a.inside, { a: a.k, b: b.k, lb: a.lb });
      const P = await center('#hud [data-btn="pick"]'), yaw0 = await page.evaluate(() => [window.__app.game.yaw, window.__app.game.pitch]);
      await tapAt(P, 82); await run(50); const u = await page.evaluate(() => { const g = window.__app.game; g._hud(0); return { act: g.p.act && g.p.act.k, hp: g.p.hp, prog: g.hud.cache.prog, ring: [...document.querySelectorAll('#hud .hud-prog, #hud .prog')].map(e => [e.className, getComputedStyle(e).opacity, e.textContent]), yaw: g.yaw, pitch: g.pitch, stance: g.p.act && g.p.act.pose }; }); const s = await pickView(); await shot('使っている');
      check('押すと使い始め、絵が「やめる」に変わる。視線は動かされない', u.act === 'aid' && u.hp > 50 && s.k === 'stop' && s.svg !== a.svg && !s.lb && Math.abs(u.yaw - yaw0[0]) < 1e-6 && Math.abs(u.pitch - yaw0[1]) < 1e-6, { u, k: s.k });
      await tapAt(P, 83); await run(2); const e = await page.evaluate(() => ({ act: !!window.__app.game.p.act, hp: window.__app.game.p.hp })); const c = await pickView(); check('もう一度押すとやめ、また使える絵に戻る', !e.act && e.hp < 100 && c.k === 'aid', { e, k: c.k });
      // 使っている間に撃つボタンを短く押す → やめるだけ。押したまま → 銃が上がってから撃つ
      const g = async (ms, frames) => { await page.evaluate(() => { window.__app.game.p.hp = 40; }); await run(30); await tapAt(P, 84); await run(20); const on = await page.evaluate(() => !!window.__app.game.p.act); const m0 = await page.evaluate(() => window.__app.game.p.inv.w[0].mag); await touch('touchStart', [{ x: f.x, y: f.y, id: 85 }]); await page.waitForTimeout(ms); await run(frames); await touch('touchEnd', []); await page.waitForTimeout(80); await run(30); return { on, act: await page.evaluate(() => !!window.__app.game.p.act), shots: m0 - await page.evaluate(() => window.__app.game.p.inv.w[0].mag) }; };
      const t1 = await g(60, 3), t2 = await g(60, 30);
      check('撃つボタン: 短く押すとやめるだけで発砲しない。押したままなら銃が上がってから撃つ', t1.on && !t1.act && t1.shots === 0 && t2.on && !t2.act && t2.shots >= 1, { 短く: t1, 押したまま: t2 });
      await page.evaluate(() => { window.__app.game.p.hp = 40; }); await run(30); await tapAt(P, 86); await run(420); const z = await page.evaluate(() => ({ act: !!window.__app.game.p.act, hp: window.__app.game.p.hp, left: window.__app.game.S.ammo[0].left })); const zv = await pickView(); check('満タンになると自分で終わり、ボタンも消える', !z.act && z.hp === 100 && !zv.on, { z, k: zv.k });
    });

    await attempt('ボタンの優先', async () => {
      const r = await page.evaluate(() => {
        const g = window.__app.game, { S, p } = g, kit = S.ammo[0], keep = { nades: S.nades, mags: S.mdrops }, mate = S.actors.find(a => a.team === p.team && a !== p && a.alive), at = { x: mate.x, z: mate.z, y: mate.y }, out = {};
        kit.left = 400; kit.x = p.x + 0.8; kit.z = p.z; kit.y = p.y; p.act = null; S.nades = [];
        const yawTo = (x, z) => Math.atan2(x - p.x, z - p.z);
        const wi = p.inv.w[0], mags = wi.mags, mag = () => { wi.mags = mags.slice(1); S.mdrops = [{ id: 1, x: p.x, y: p.y, z: p.z, n: 20, wid: wi.id, by: -1, away: true, yaw: 0, t: S.t }]; };
        const gear = p.inv.gear; p.inv.gear = gear.concat([{ id: 'c4', n: 3, n0: 4 }]); // 衛生は C4 を持てないので、ほかの兵科の持ち物で見る
        const c4 = () => { S.nades = [{ id: 901, type: 'c4', by: p.id, team: p.team, x: p.x, y: p.y + 0.02, z: p.z + 0.9, rest: true, vx: 0, vy: 0, vz: 0, t: 0, fuse: 1e9 }]; };
        const down = (on) => { Object.assign(mate, on ? { down: true, dbno: 20, hp: 0, dbnoCount: 1, x: p.x + Math.sin(g.yaw) * 1.1, z: p.z + Math.cos(g.yaw) * 1.1, y: p.y } : { down: false, dbno: 0, hp: 100, dbnoCount: 0, ...at }); };
        const read = () => { g._rvT = null; return g._ctxView(); };
        g.pitch = 0; g.yaw = 0; p.hp = 100; p.bleed = 0;
        const has = {}; c4(); has.c4 = read(); S.nades = []; mag(); has.mag = read(); S.mdrops = []; wi.mags = mags;
        p.hp = 50; out['傷+キット'] = read(); down(true); out['倒れた味方がいれば引きずる'] = read(); down(false);
        c4(); g.pitch = 0; out['傷+足もとのC4（見ていない）'] = read(); g.pitch = -0.6; g.yaw = 0; out['傷+C4を見ている'] = read(); p.bleed = 1; out['出血+C4を見ている'] = read(); p.bleed = 0; p.hp = 100; out['無傷+C4'] = read(); mag(); g.pitch = 0; out['無傷+弾倉+足もとのC4'] = read(); p.hp = 50; S.nades = []; out['傷+弾倉'] = read(); S.mdrops = []; wi.mags = mags;
        p.hp = 50; p.act = { kind: 'box', k: 'aid', id: kit.id, t: 0, dur: 1, tgt: [0, 0, 0] }; out['使っている'] = read(); p.act = null; p.drag = mate.id; out['引きずっている'] = read(); p.drag = null;
        S.nades = keep.nades; S.mdrops = keep.mags; p.hp = 100; p.inv.gear = gear; void yawTo; return { out, has };
      });
      const want = { '傷+キット': 'aid', '倒れた味方がいれば引きずる': 'drag', '傷+足もとのC4（見ていない）': 'aid', '傷+C4を見ている': 'dep', '出血+C4を見ている': 'aidb', '無傷+C4': 'dep', '無傷+弾倉+足もとのC4': 'pick', '傷+弾倉': 'aid', 使っている: 'stop', 引きずっている: 'drop' };
      check('文脈ボタンの優先（使っている箱をやめる・離す → 引きずる → 出血の医療 → 見ている C4 の回収 → 体力の医療 → 弾倉 → 足もとの C4）', r.has.c4 === 'dep' && r.has.mag === 'pick' && Object.entries(want).every(([k, v]) => r.out[k] === v), r);
    });

    await attempt('体力の枠の切り込み', async () => {
      const seen = (c) => page.evaluate((c) => { const g = window.__app.game, p = g.p; p.dbnoCount = c; p.hp = 72; g._hud(0); const e = document.querySelector('#hud .hud-vitals .stg'), u = e.querySelector('u').getBoundingClientRect(), h = document.querySelector('#hud .hud-vitals .hp').getBoundingClientRect(), on = getComputedStyle(e).display !== 'none'; const r = { on, f: on ? ((u.left + u.right) / 2 - h.left) / h.width : null, red: e.classList.contains('end'), over: on ? u.top < h.bottom && u.bottom > h.bottom : null, inside: on ? u.left >= h.left - 2 && u.right <= h.right + 2 : null, h: h.height, top: h.top }; p.dbnoCount = 0; p.hp = 100; return r; }, c);
      for (const [w, h] of [[844, 390], [568, 320], [1280, 720]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); const R = []; for (const c of [0, 1, 2, 3]) R.push(await seen(c));
        check(`${w}×${h}: 倒れたことがなければ出ない。1 回で 2/3、2 回で 1/3、3 回で左の端が赤（次は起き上がれない）`, !R[0].on && Math.abs(R[1].f - 2 / 3) < 0.02 && Math.abs(R[2].f - 1 / 3) < 0.02 && R[3].f < 0.03 && R[3].red && !R[1].red && R.slice(1).every(q => q.on && q.over && q.inside) && R.every(q => Math.abs(q.top - R[0].top) < 0.01), R.map(q => q.on ? q.f.toFixed(2) + (q.red ? '赤' : '') : 'なし').join('・') + ' ' + JSON.stringify(R.map(q => [q.on, q.over, q.inside, +q.top.toFixed(2)])));
        if (w !== 1280) for (const c of [1, 2, 3]) { await page.evaluate((c) => { const g = window.__app.game; g.p.dbnoCount = c; g.p.hp = 72; g._hud(0); }, c); const e = await page.$('#hud .hud-vitals'), b = await e.boundingBox(); await page.screenshot({ path: path.join(dir, `体力-${w}-${c}回.png`), clip: { x: Math.max(0, b.x - 8), y: Math.max(0, b.y - 8), width: b.width + 16, height: b.height + 16 } }); }
        await page.evaluate(() => { const p = window.__app.game.p; p.dbnoCount = 0; p.hp = 100; });
      }
      await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400);
    });

    await attempt('手持ちのキットで処置', async () => {
      const r = await page.evaluate(() => {
        const g = window.__app.game, { S, p } = g, m = S.actors.find(a => a.team === p.team && a !== p && a.alive); S.ammo.length = 0;
        g.acts.push({ a: 'gear', id: 'medkit' }); window.__run(60); const put = () => { m.x = p.x + Math.sin(g.yaw) * 1.5; m.z = p.z + Math.cos(g.yaw) * 1.5; m.y = p.y; m.vx = m.vz = 0; m.yaw = g.yaw + Math.PI; };
        Object.assign(m, { hp: 100, bleed: 0, dbnoCount: 2, stepOK: true }); m.inj.leg = 1; g.pitch = -0.1; g.app.input.fire = false; const out = { gear: p.ws.gear, st: p.ws.st }; window.__mate = m; window.__put = put; return out;
      });
      const f = await center('#hud [data-btn="fire"]'); await touch('touchStart', [{ x: f.x, y: f.y, id: 87 }]); await page.waitForTimeout(80);
      const mid = await page.evaluate(() => { window.__run(66, window.__put); const g = window.__app.game; let v = null; const h0 = g.hud.update; g.hud.update = function (q, ...z) { v = q; return h0.call(this, q, ...z); }; window.__run(1, window.__put); g.hud.update = h0; return { prog: v && v.prog, label: v && v.progLabel, leg: window.__mate.inj.leg, st: window.__mate.dbnoCount }; }); await shot('処置の途中');
      const end = await page.evaluate(() => { const L = window.__run(70, window.__put); return { leg: window.__mate.inj.leg, st: window.__mate.dbnoCount, n: L.filter(e => e.e === 'treated').length }; }); await touch('touchEnd', []); await page.waitForTimeout(60);
      check('撃つボタンを押し続けると、2 秒の輪が進み（文字なし）、脚と段階が 1 つ治る', r.gear === 'medkit' && mid.prog > 0.4 && mid.prog < 0.7 && !mid.label && mid.leg === 1 && mid.st === 2 && end.leg === 0 && end.st === 1 && end.n === 1, { r, mid, end });
    });
    const err = logs.filter(l => /pageerror/.test(l)); check('画面の誤りなし', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
