// 作業6の画面: リロードの押し方（1回・2回・長押し）の境目、30/60/120/5fps、複数の指、建築との関係。弾の欄が押せること（18の画面）。先に node tools/build.mjs
//   node tests/stage4.mjs 6u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const SIZES = [['iphone14-横', 844, 390, { l: 47, r: 47, b: 21 }, 90], ['iphone14-縦', 390, 844, { t: 47, b: 34 }, 0], ['iphoneSE-横', 667, 375, {}, -90], ['iphoneSE-縦', 375, 667, { t: 20 }, 0], ['proMax-横', 932, 430, { l: 59, r: 59, b: 21 }, -90], ['proMax-縦', 430, 932, { t: 59, b: 34 }, 0], ['mini-横', 812, 375, { l: 50, r: 50, b: 21 }, 90], ['小さい-横', 568, 320, {}, 90], ['iPad-横', 1180, 820, { b: 20 }, 90], ['PC', 1280, 720, {}, null], ['island-left', 932, 430, { l: 62, r: 17, b: 21 }, 90], ['island-right', 932, 430, { l: 17, r: 62, b: 21 }, -90], ['notch-right', 844, 390, { r: 47, b: 21 }, -90], ['hole-left', 812, 375, { l: 38, b: 16 }, 90], ['hole-top', 844, 390, { t: 28, b: 16 }, 0], ['hole-portrait', 390, 844, { t: 34, r: 18, b: 34, l: 12 }, 0], ['home-portrait', 430, 932, { t: 34, b: 59 }, 180], ['rounded', 812, 375, { l: 22, r: 22, t: 12, b: 20 }, null]];

export default async function () {
  const { check, attempt, done } = suite('6u', 'リロードの押し方・弾の欄（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/6u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, touch: true, mobile: true, init: INIT });
    await waitTitle(page);
    const { tapAt, center, touch } = await touchControls(page);
    await attempt('設定', async () => {
      const r = await page.evaluate(async () => { const a = window.__app; a.settings.reloadDrop = true; const t = {}; a.screens.open('settings', 'ctrl'); await new Promise(q => setTimeout(q, 200)); const tabs = [...document.querySelectorAll('.screen.on [data-tab]')].map(b => b.dataset.tab); for (const k of tabs) { a.screens.open('settings', k); await new Promise(q => setTimeout(q, 80)); t[k] = document.querySelector('.screen.on').textContent; } const all = Object.values(t).join('|'); a.screens.reset('title'); return { n: Object.keys(t).length, gone: !/リロード（1回押し）/.test(all), keep: /2回押しの間/.test(all), val: a.settings.reloadDrop }; });
      check('設定「リロード（1回押し）」は画面になく、「2回押しの間」は残る。保存値は消さない', r.n >= 3 && r.gone && r.keep && r.val === true, r);
    });
    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'small', team: 0 }); });
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await tapAt(await center('#hud .dps-c[data-sub="assault"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 });
    await page.evaluate(() => {
      const g = window.__app.game, { S, p } = g, inp = window.__app.input; g._raw = g.frame.bind(g); g.frame = () => {}; const render = g._render; void render;
      for (const a of S.actors) if (a !== p) { a.ai = null; if (a.team !== p.team) a.x += 200; } p.spawnProt = 0;
      // 時計を検査が進める。指の出来事は、起きた時刻を付けて送る
      const now0 = performance.now.bind(performance); let T = null; performance.now = () => T ?? now0();
      const area = inp.area, R = document.querySelector('#hud [data-btn="reload"]');
      const fire = (type, id, at, o = {}) => { const b = (o.el || R).getBoundingClientRect(), e = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: o.x ?? b.left + b.width / 2, clientY: o.y ?? b.top + b.height / 2, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : 0.5 }); Object.defineProperty(e, 'timeStamp', { value: at }); (type === 'pointerdown' ? (o.el || R) : window).dispatchEvent(e); };
      area.setPointerCapture = () => {}; window.__fire = fire;
      // L: [ミリ秒, 種類, 指]。fps で進め、出来事はそのこまの前に、起きた時刻つきで届く。始めの弾は o
      window.__press = (L, o = {}) => {
        const w = p.inv.w[0], cap = 30, dt = 1000 / (o.fps || 60); Object.assign(p.ws, { slot: 0, st: 'ready', t: 0, rk: null, so: 0, cd: 0 }); w.mags = (o.mags || [18, 12, 30, 30, 30, 30]).slice(); w.mag = o.mag ?? 12; w.ch = 1; S.mdrops = []; g._rl = null; g.place = null; inp.edges.length = 0; inp._avgGap = dt; void cap;
        const n0 = now0(); T = n0 + 1000; inp._lastTake = T; const t0 = T + 5, ev = [], seen = []; const e0 = g._events; g._events = function (x) { for (const e of x) if (e.id === p.id && /^(reload|reloadx|consol|consoled|magDrop)$/.test(e.e)) ev.push(e.e + (e.e === 'reload' ? ':' + e.k : '') + (e.none ? ':none' : '')); return e0.call(this, x); };
        const q = L.slice().sort((a, b) => a[0] - b[0]); const end = t0 + (o.ms || 900);
        while (T < end) { T += dt; while (q.length && t0 + q[0][0] <= T) { const [at, ty, id = 1] = q.shift(); if (typeof ty === 'function') ty(g); else fire({ d: 'pointerdown', u: 'pointerup', c: 'pointercancel' }[ty], id, t0 + at); } g._raw(dt / 1000); seen.push(p.ws.st + ':' + (p.ws.rk || '')); }
        g._events = e0; const total = w.mag + w.mags.reduce((n, m) => n + m, 0) + S.mdrops.reduce((n, d) => n + d.n, 0); T = null; inp.ptr.clear(); inp.hold.clear(); return { st: p.ws.st, rk: p.ws.rk, ev, total, first: seen.findIndex(s => s.startsWith('reload')) };
      };
      return document.fonts.ready.then(() => true);
    });
    const press = (L, o) => page.evaluate(([L, o]) => window.__press(L, o), [L, o]);

    await attempt('押し方', async () => {
      const rows = [];
      for (const fps of [30, 60, 120, 5]) {
        const f = async (name, L, want, o = {}) => { const r = await press(L, { fps, ...o }); const got = r.st === 'consol' ? 'まとめる' : r.st === 'reload' ? (r.rk === 'fast' ? '落とす' : '普通') : 'なし'; rows.push([fps, name, got, want, got === want && r.total === (o.total ?? 162), r.ev.join(','), r.first]); };
        await f('1回（120ms）', [[0, 'd'], [120, 'u']], '普通'); await f('359ms', [[0, 'd'], [359, 'u']], '普通'); await f('361ms', [[0, 'd'], [361, 'u']], 'まとめる'); await f('押し続ける', [[0, 'd']], 'まとめる');
        await f('2回（間150ms）', [[0, 'd'], [70, 'u'], [150, 'd'], [220, 'u']], '落とす'); await f('2回目を押し続ける', [[0, 'd'], [70, 'u'], [150, 'd']], '落とす'); await f('2回（395ms）', [[0, 'd'], [70, 'u'], [395, 'd'], [460, 'u']], '落とす');
        if (fps >= 30) await f('2回（700ms）', [[0, 'd'], [70, 'u'], [700, 'd'], [770, 'u']], '普通');
        await f('2本の指で同時', [[0, 'd', 1], [40, 'd', 2], [120, 'u', 1], [160, 'u', 2]], '普通'); await f('2本目の指を押し続ける', [[0, 'd', 1], [40, 'd', 2], [120, 'u', 1]], '普通'); await f('3回', [[0, 'd'], [60, 'u'], [140, 'd'], [200, 'u'], [280, 'd'], [340, 'u']], '落とす');
        await f('半端な予備が1本で押し続ける', [[0, 'd']], '普通', { mags: [12, 30, 30], total: 84 }); await f('満タンで押し続ける', [[0, 'd']], 'まとめる', { mag: 30, total: 180 }); await f('どちらもできない', [[0, 'd']], 'なし', { mag: 30, mags: [30, 30], total: 90 });
        await f('OS に指を取られた後に1回', [[0, 'd'], [100, 'c'], [250, 'd'], [300, 'u']], '普通');
      }
      const ng = rows.filter(r => !r[4]); check(`1回・2回・長押しの判定（30/60/120/5fps、${rows.length}通り）。弾の総数も合う`, rows.length >= 55 && !ng.length, ng.length ? ng.slice(0, 4) : '359ms は普通・361ms はまとめる・2回目を押し続けても落とす');
      const s = rows.filter(r => r[0] >= 30 && r[1] === '1回（120ms）'); check('1回目は、押したこまでリロードが始まる（2回目を待つ遅れがない）', s.length === 3 && s.every(r => r[6] <= 1), s.map(r => `${r[0]}fps ${r[6]}こま目`).join('・'));
      const h = rows.filter(r => r[1] === '押し続ける' || r[1] === '361ms'); check('まとめる時は、始まった普通のリロードを一度だけやめる。落とさない・知らせの二重もない', h.every(r => r[5] === 'reload:tac,reloadx,consol'), h.map(r => r[5])[0]);
      const none = rows.filter(r => r[1] === 'どちらもできない'); check('どちらもできない時は、何も起きない（音の出来事も出ない）', none.every(r => r[5] === ''), none.map(r => r[5]));
    });
    await attempt('ほかの操作', async () => {
      const r = await page.evaluate(() => {
        const g = window.__app.game, out = {}; g._placeRot0 = g._placeRot; let n = 0; g._placeRot = () => { n++; };
        const f = (L, o) => { const q = window.__press(L, o); return [q.st, q.rk, q.ev.join()]; };
        const m = g.S.m, key = g.p.team + ':' + g.p.squad; m.sqp = { ...(m.sqp || {}), [key]: 900 }; out.建築中 = f([[-4, () => { g._placeStart('sandbag'); }], [0, 'd'], [100, () => { g._placeEnd(); }]]).concat(n); n = 0;
        out.持ち替え = f([[0, 'd'], [100, (g) => g.acts.push({ a: 'switch', slot: 1 })]]);
        out.走り直し = f([[0, 'd'], [150, (g) => g.acts.push({ a: 'sprint' })]]);
        g._placeRot = g._placeRot0; return out;
      });
      check('建築の回転に使った押し方は、押している間に建築が終わってもリロードへ渡さない', r.建築中[0] === 'ready' && r.建築中[2] === '' && r.建築中[3] === 1, r.建築中);
      check('押している間に持ち替えた・走り直してリロードをやめた時は、まとめるを始めない', r.持ち替え[0] !== 'consol' && !/consol/.test(r.持ち替え[2]) && r.走り直し[0] !== 'consol' && !/consol/.test(r.走り直し[2]) && /reloadx/.test(r.走り直し[2]), r);
      const k = await page.evaluate(() => { const g = window.__app.game, inp = window.__app.input, p = g.p, o = {}; const key = (t) => window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyR', bubbles: true })); const set = () => { const w = p.inv.w[0]; Object.assign(p.ws, { slot: 0, st: 'ready', t: 0, rk: null }); w.mags = [18, 12, 30]; w.mag = 12; w.ch = 1; g._rl = null; inp.edges.length = 0; }; const run = (n) => { for (let i = 0; i < n; i++) g._raw(1 / 60); }; const wait = (ms) => new Promise(r => setTimeout(r, ms));
        return (async () => { set(); key('keydown'); run(2); key('keyup'); run(4); o.一回 = [p.ws.st, p.ws.rk]; set(); key('keydown'); run(2); key('keyup'); run(3); key('keydown'); run(2); key('keyup'); run(2); o.二回 = [p.ws.st, p.ws.rk]; set(); key('keydown'); run(2); await wait(420); run(20); key('keyup'); run(2); o.長押し = [p.ws.st, p.ws.rk]; return o; })(); });
      check('キーボードの R も同じ（1回・2回・長押し）', k.一回.join() === 'reload,tac' && k.二回.join() === 'reload,fast' && k.長押し[0] === 'consol', k);
    });

    await attempt('弾の欄', async () => {
      const rows = [], hits = [];
      await page.evaluate(() => { const p = window.__app.game.p, w = p.inv.w[0]; Object.assign(p.ws, { slot: 0, st: 'ready', t: 0, rk: null }); w.mags = [30, 28, 12, 30]; w.mag = 21; w.ch = 1; for (let i = 0; i < 3; i++) window.__app.game._raw(1 / 60); });
      for (const [id, w, h, ins, or] of SIZES) {
        await page.setViewportSize({ width: w, height: h }); await page.evaluate(([i, o]) => { window.__testInsets = i; window.__testOrient = o; window.__app.stage.layout(); window.__app.game._hud(0); }, [ins, or]); await page.waitForTimeout(250);
        const r = await page.evaluate(() => {
          const g = window.__app.game; g._hud(0); const of = (x, y) => { let t = document.elementFromPoint(x, y); while (t && !(t.dataset && t.dataset.btn)) t = t.parentElement; return t ? t.dataset.btn : null; }, box = (q) => { const e = document.querySelector('#hud .hud-ammo ' + q); if (!e) return null; const b = e.getBoundingClientRect(); return b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height } : null; };
          const P = ['.cnt b', '.cnt span', '.mags', '.mode'].map(q => [q, box(q)]).filter(q => q[1]).map(([q, b]) => [q, of(b.x, b.y), +b.w.toFixed(0), +b.h.toFixed(0)]);
          // ほかのボタンの上は、ほかのボタンのまま（円の中の 25 点）
          const bad = []; for (const e of document.querySelectorAll('#hud .hb[data-btn]')) { if (!e.offsetWidth || getComputedStyle(e).visibility === 'hidden' || getComputedStyle(e).pointerEvents === 'none') continue; const b = e.getBoundingClientRect(), R = b.width / 2, cx = b.left + R, cy = b.top + R; for (let a = 0; a < 8; a++) for (const k of [0, 0.45, 0.85]) { const x = cx + Math.cos(a * Math.PI / 4) * R * k, y = cy + Math.sin(a * Math.PI / 4) * R * k; if (of(x, y) === 'ammo') bad.push(e.dataset.btn); } }
          const c = box('.cnt'); return { P, bad: [...new Set(bad)], c };
        });
        // 本物の指で押す
        await page.evaluate(() => { const g = window.__app.game; window.__fd = []; g.hud._feed0 = g.hud._feed0 || g.hud.feed; g.hud.feed = function (t, ...z) { window.__fd.push(t); return g.hud._feed0.call(this, t, ...z); }; });
        if (r.c) { await tapAt(r.c, 88); await page.evaluate(() => { for (let i = 0; i < 2; i++) window.__app.game._raw(1 / 60); }); } const fd = await page.evaluate(() => { const g = window.__app.game; g.hud.feed = g.hud._feed0; return window.__fd; });
        rows.push([id, r.P.length >= 3 && r.P.every(q => q[1] === 'ammo'), fd.length === 1 && /21\+1 \/ 30 \/ 30 \/ 28 \/ 12/.test(fd[0])]); hits.push([id, r.bad]); if (id === 'iphone14-横' || id === '小さい-横') await page.screenshot({ path: path.join(dir, `弾の欄-${id}.png`) });
      }
      check('弾の数・予備の数・弾倉の絵が、18の画面のどれでも押せる（位置の判定 54 点以上）', rows.length === 18 && rows.every(r => r[1]), rows.filter(r => !r[1]).map(r => r[0]).join(' ') || '全部'); check('本物の指で押すと、弾倉の残りが 1 回だけ出る（18の画面）', rows.every(r => r[2]), rows.filter(r => !r[2]).map(r => r[0]).join(' ') || '弾倉: 21+1 / 30 / 30 / 28 / 12'); check('ほかのボタンの上では、弾の欄が指を取らない', hits.every(h => !h[1].length), hits.filter(h => h[1].length));
      await page.setViewportSize({ width: 844, height: 390 }); await page.evaluate(() => { window.__testInsets = { l: 47, r: 47, b: 21 }; window.__testOrient = 90; window.__app.stage.layout(); window.__app.game._hud(0); }); await page.waitForTimeout(300);
      // 欄の上から動かす: 何もない所から動かすのと同じだけ見回せる。長押しは何もしない
      const drag = async (x, y) => { const a = await page.evaluate(() => { const g = window.__app.game; g._raw(1 / 60); return g.yaw; }); await touch('touchStart', [{ x, y, id: 61 }]); await page.waitForTimeout(30); for (let i = 1; i <= 12; i++) { await touch('touchMove', [{ x: x - i * 5, y, id: 61 }]); await page.evaluate(() => window.__app.game._raw(1 / 60)); } await page.waitForTimeout(60); await page.evaluate(() => { for (let i = 0; i < 6; i++) window.__app.game._raw(1 / 60); }); await touch('touchEnd', []); await page.waitForTimeout(40); return page.evaluate((a) => { const g = window.__app.game; for (let i = 0; i < 4; i++) g._raw(1 / 60); let d = g.yaw - a; return Math.atan2(Math.sin(d), Math.cos(d)); }, a); };
      const c = await center('#hud .hud-ammo .cnt'), d1 = await drag(560, 300), d2 = await drag(c.x, c.y); check('弾の欄の上から動かし始めても、何もない所からと同じだけ見回せる', Math.abs(d1) > 0.05 && Math.abs(d1 - d2) < 0.004, [d1, d2].map(v => (v * 57.2958).toFixed(2) + '°').join(' / '));
      const lp = await page.evaluate(() => { const g = window.__app.game, e = document.querySelector('#hud .hud-ammo .cnt'), b = e.getBoundingClientRect(); const fd = []; const f0 = g.hud.feed; g.hud.feed = function (t) { fd.push(t); }; const w = g.p.inv.w[0]; w.mags = [18, 12, 30]; const o = { el: e, x: b.left + b.width / 2, y: b.top + b.height / 2 }; const q = window.__press([], { ms: 1 }); void q; const n = performance.now(); window.__fire('pointerdown', 71, n, o); return new Promise(r => setTimeout(() => { for (let i = 0; i < 30; i++) g._raw(1 / 60); const st = g.p.ws.st; window.__fire('pointerup', 71, performance.now(), o); for (let i = 0; i < 5; i++) g._raw(1 / 60); g.hud.feed = f0; r({ st, st2: g.p.ws.st, fd }); }, 500)); });
      check('弾の欄の長押しは何もしない（まとめるのはリロードの長押しだけ）', lp.st === 'ready' && lp.st2 === 'ready' && !lp.fd.length, lp);
      const off = await page.evaluate(() => { const g = window.__app.game, of = () => { const e = document.querySelector('#hud .hud-ammo .cnt').getBoundingClientRect(); let t = document.elementFromPoint(e.left + e.width / 2, e.top + e.height / 2); while (t && !(t.dataset && t.dataset.btn)) t = t.parentElement; return t ? t.dataset.btn : null; }; const on = of(); g.p.down = true; g.p.hp = 0; g.p.dbno = 10; g._hud(0); const d = of(); g.p.down = false; g.p.hp = 100; g.p.dbno = 0; g._hud(0); return { on, d }; });
      check('倒れている間は押せない', off.on === 'ammo' && off.d !== 'ammo', off);
    });
    const err = logs.filter(l => /pageerror/.test(l)); check('画面の誤りなし', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
