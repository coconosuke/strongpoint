// 作業9の画面: 本陣の中で撃つボタン・弾の欄（見るだけ）・弾倉をまとめる（本物の指で長押し・絵・音・弾の欄の動き・やめる）。先に node tools/build.mjs
//   node tests/stage4.mjs 9u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';
import { makeWeapon } from '../../src/engine/actor.js';

const SIZES = [['iphone14-横', 844, 390, { l: 47, r: 47, b: 21 }, 90], ['iphone14-縦', 390, 844, { t: 47, b: 34 }, 0], ['iphoneSE-横', 667, 375, {}, -90], ['proMax-横', 932, 430, { l: 59, r: 59, b: 21 }, -90], ['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['小さい-横', 568, 320, {}, 90], ['小さい-縦', 320, 568, {}, 0], ['iPad-横', 1180, 820, { b: 20 }, 90], ['PC', 1280, 720, {}, null]];

export default async function () {
  const { check, attempt, done } = suite('9u', '本陣から撃つ・弾の欄・弾倉をまとめる（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/9u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 2, touch: true, mobile: true, init: INIT }); await waitTitle(page);
    const { tapAt, center, touch } = await touchControls(page), shot = async (n) => { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.evaluate(() => window.__app.game._raw(0)); await page.screenshot({ path: path.join(dir, n + '.png'), timeout: 120000 }); };
    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'medium', team: 0 }); });
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await tapAt(await center('#hud .dps-c[data-sub="assault"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 });
    await page.evaluate(() => { const g = window.__app.game, { S, p } = g; for (const a of S.actors) if (a !== p) { a.ai = null; if (a.team !== p.team) a.x += 200; } g._raw = g.frame.bind(g); g.frame = () => {};
      window.__run = (n, k = 1) => { const L = []; for (let i = 0; i < n; i += k) { const e0 = g._events; g._events = function (ev) { L.push(...ev); return e0.call(this, ev); }; g._raw(k / 60); g._events = e0; } return L; };
      // 鳴らした音の名前と遅れ
      const au = g.au, f0 = au.sfx, u0 = au.ui; window.__snd = []; au.sfx = function (n, pos, o = {}) { const h = f0.call(this, n, pos, o), r = { n, d: o.delay || 0, t: S.t, stop: false }; window.__snd.push(r); return { stop: (x) => { r.stop = true; if (h && h.stop) h.stop(x); } }; }; au.ui = function (n) { window.__snd.push({ n: 'ui_' + n, d: 0, t: S.t }); return u0.call(this, n); };
      const h0 = g.hud.feed; window.__fd = []; g.hud.feed = function (t, ...z) { window.__fd.push(t); return h0.call(this, t, ...z); }; });

    // ---- 1. 本陣の中の撃つボタン
    await attempt('本陣の中', async () => {
      const st = () => page.evaluate(() => { const g = window.__app.game; g._hud(0); const v = document.querySelector('#hud .hud-vitals'), f = document.querySelector('#hud [data-btn="fire"]'); return { on: v.classList.contains('guard'), op: +getComputedStyle(f).opacity, nof: f.classList.contains('nof'), sp: g.p.spawnProt, hq: g.p.hqProt, home: Math.hypot(g.p.x - g.S.m.hq[0][0], g.p.z - g.S.m.hq[0][1]) }; });
      const a = await st(); await shot('1-本陣の中'); const f = await center('#hud [data-btn="fire"]'); await touch('touchStart', [{ x: f.x, y: f.y, id: 81 }]); await page.waitForTimeout(80);
      const o = await page.evaluate(() => { const g = window.__app.game; for (let i = 0; i < 20; i++) { const L = window.__run(1); if (L.some(e => e.e === 'shot' && e.id === g.p.id)) { g._hud(0); return { i, on: document.querySelector('#hud .hud-vitals').classList.contains('guard'), sp: g.p.spawnProt, hq: g.p.hqProt, dry: window.__snd.some(s => s.n === 'dry') }; } } return null; }); await touch('touchEnd', []); await page.waitForTimeout(200); await page.evaluate(() => window.__run(30)); const c = await st(); await shot('1-撃った後');
      check('本陣の中でも撃つボタンは薄くならず、押すと撃てる。撃ったこまで体力の枠の光が消え、そのまま戻らない', a.home < 100 && a.on && a.op > 0.8 && !a.nof && a.hq === 1 && o && !o.on && o.sp === 0 && o.hq === 0 && !o.dry && !c.on && c.op > 0.8, { a, o, c });
    });

    // ---- 2. 弾の欄は見るだけ
    await attempt('弾の欄', async () => {
      await page.evaluate(() => { const p = window.__app.game.p, w = p.inv.w[0]; Object.assign(p.ws, { slot: 0, st: 'ready', t: 0, rk: null, cs: null }); w.mags = [30, 28, 12, 30]; w.mag = 21; w.ch = 1; window.__run(3); }); const rows = [];
      for (const [id, w, h, ins, or] of SIZES) {
        await page.setViewportSize({ width: w, height: h }); await page.evaluate(([i, o]) => { window.__testInsets = i; window.__testOrient = o; window.__app.stage.layout(); window.__app.game._hud(0); }, [ins, or]); await page.waitForTimeout(200);
        const r = await page.evaluate(() => { const g = window.__app.game, e = document.querySelector('#hud .hud-ammo'); window.__fd.length = 0; window.__snd.length = 0; const P = ['.cnt b', '.cnt span', '.mags', '.mode'].map(q => { const b = e.querySelector(q).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.width]; }).filter(q => q[2]); return { btn: e.dataset.btn || null, role: e.getAttribute('role'), n: e.querySelector('.cnt b').textContent, spare: e.querySelector('.cnt span').textContent, bars: [...e.querySelectorAll('.mags i')].map(i => +parseFloat(i.style.getPropertyValue('--f')).toFixed(2)), pass: P.every(([x, y]) => { let t = document.elementFromPoint(x, y); return t && !t.closest('.hud-ammo') && !t.closest('[data-btn]'); }), P, S: g.p.ws.st }; });
        for (const [x, y] of r.P.slice(0, 3)) { await touch('touchStart', [{ x, y, id: 88 }]); await page.waitForTimeout(60); await page.evaluate(() => window.__run(2)); await touch('touchEnd', []); await page.waitForTimeout(40); await page.evaluate(() => window.__run(2)); } const q = await page.evaluate(() => ({ fd: window.__fd.slice(), snd: window.__snd.filter(s => /^ui_/.test(s.n)).length, st: window.__app.game.p.ws.st }));
        rows.push([id, !r.btn && !r.role && r.pass, r.n === '22' && r.spare === '/×4' && r.bars.join() === '1,1,0.93,0.4', !q.fd.length && !q.snd && q.st === 'ready', r]); if (id === 'iphone14-横') await shot('2-弾の欄'); }
      check(`弾の欄はボタンではない: 指は欄を通り抜けて、後ろの見回しに届く（${SIZES.length}の画面）`, rows.every(r => r[1]), rows.filter(r => !r[1]).map(r => r[0]).join(' ') || '全部'); check('弾数・予備の数・弾倉ごとの残りの絵は、前と同じに出ている', rows.every(r => r[2]), rows.filter(r => !r[2]).map(r => [r[0], r[4].n, r[4].spare, r[4].bars]) + '' || '22 /×4・30 30 28 12'); check('押しても、文字も音も出ず、何も始まらない', rows.every(r => r[3]), rows.filter(r => !r[3]).map(r => r[0]).join(' ') || '全部');
      await page.setViewportSize({ width: 844, height: 390 }); await page.evaluate(() => { window.__testInsets = { l: 47, r: 47, b: 21 }; window.__testOrient = 90; window.__app.stage.layout(); window.__app.game._hud(0); }); await page.waitForTimeout(300);
      const drag = async (x, y) => { const a = await page.evaluate(() => { window.__run(1); return window.__app.game.yaw; }); await touch('touchStart', [{ x, y, id: 61 }]); await page.waitForTimeout(30); for (let i = 1; i <= 12; i++) { await touch('touchMove', [{ x: x - i * 5, y, id: 61 }]); await page.evaluate(() => window.__run(1)); } await page.waitForTimeout(60); await page.evaluate(() => window.__run(6)); await touch('touchEnd', []); await page.waitForTimeout(40); return page.evaluate((a) => { window.__run(4); const d = window.__app.game.yaw - a; return Math.atan2(Math.sin(d), Math.cos(d)); }, a); };
      const c = await center('#hud .hud-ammo .cnt'), d1 = await drag(560, 300), d2 = await drag(c.x, c.y); check('弾の欄の上から動かし始めると、何もない所からとまったく同じに見回せる', Math.abs(d1) > 0.05 && Math.abs(d1 - d2) < 0.001, [d1, d2].map(v => (v * 57.2958).toFixed(2) + '°').join(' / '));
    });

    // ---- 3. 弾倉をまとめる: 本物の指で長押し
    await attempt('まとめる', async () => {
      const set = (mags, mag = 12) => page.evaluate(([mags, mag]) => { const g = window.__app.game, p = g.p, w = p.inv.w[0]; g.pitch = -0.05; Object.assign(p.ws, { slot: 0, st: 'ready', t: 0, rk: null, so: 0, cs: null }); w.mags = mags; w.mag = mag; w.ch = 1; window.__run(20, 4); window.__snd.length = 0; window.__fd.length = 0; g._hud(0); return { btns: document.querySelectorAll('#hud [data-btn]').length, txt: document.querySelector('#hud').innerText.length }; }, [mags, mag]);
      const b0 = await set([18, 12, 30]), R = await center('#hud [data-btn="reload"]'); await touch('touchStart', [{ x: R.x, y: R.y, id: 71 }]); await page.waitForTimeout(60); await page.evaluate(() => window.__run(2)); await page.waitForTimeout(420); await page.evaluate(() => window.__run(3)); await touch('touchEnd', []); const s = await page.evaluate(() => { const g = window.__app.game, p = g.p; return { st: p.ws.st, rd: p.ws.rd }; });
      check('リロードのボタンを押し続けると、まとめ始める（5.1 秒）', s.st === 'consol' && Math.abs(s.rd - 5.1) < 0.001, s);
      // 決まった時刻まで進めて、絵・弾の欄・輪を見る。真ちゅう色の点の数で、弾が見えていることを確かめる
      const at = (e) => page.evaluate((e) => { const g = window.__app.game, w = g.p.ws; while (w.st === 'consol' && w.rd - w.t < e - 0.004) window.__run(1); g._hud(0); const am = document.querySelector('#hud .hud-ammo'), W = g.p.inv.w[0]; return { st: w.st, mags: W.mags.slice(), mag: W.mag, bars: [...am.querySelectorAll('.mags i')].map(i => Math.round(parseFloat(i.style.getPropertyValue('--f')) * 30)), n: am.querySelector('.cnt b').textContent, spare: am.querySelector('.cnt span').textContent, rl: g._rlProg(g.p) }; }, e);
      const seen = {}; for (const [n, e] of [['出す', 0.7], ['移す1', 1.05], ['移す2', 2.6], ['移す3', 4.4]]) { seen[n] = await at(e); await shot('3-' + n); }
      check('移すたびに、弾の欄の弾倉の絵が動く（多い弾倉が増え、少ない弾倉が減る）。大きい数字と予備の数は変わらない', seen.出す.bars.join() === '30,18,12' && seen.移す2.bars.join() === seen.移す2.mags.slice().sort((a, b) => b - a).join() && seen.移す2.mags[0] > 18 && seen.移す2.mags[0] < 30 && Object.values(seen).every(q => q.n === seen.出す.n && q.spare === '/×3' && q.mag === seen.出す.mag), seen);
      check('リロードの輪が、始めから終わりまで少しずつ進む', seen.出す.rl > 0.1 && seen.出す.rl < 0.2 && seen.移す1.rl > seen.出す.rl && seen.移す3.rl > 0.84 && seen.移す3.rl < 0.9, Object.values(seen).map(q => q.rl.toFixed(2)));
      const fin = await at(9), snd = await page.evaluate(() => window.__snd.map(q => [q.n, +q.d.toFixed(2)])), n = snd.filter(q => q[0] === 'magRd').length, b1 = await page.evaluate(() => { window.__app.game._hud(0); return { btns: document.querySelectorAll('#hud [data-btn]').length, fd: window.__fd.slice() }; });
      check('終わると、18 と 12 が 30 の 1 本になる。押し込む音が弾の数（12回）だけ鳴り、始めに出す音・終わりに構え直す音が鳴る。文字は出ず、ボタンも増えない', fin.st === 'ready' && fin.mags.join() === '30,30' && n === 12 && snd.some(q => q[0] === 'rlPouch' && q[1] > 0.2 && q[1] < 0.5) && snd.some(q => q[0] === 'rlReady') && !snd.some(q => q[0] === 'ui_ok') && !b1.fd.length && b1.btns === b0.btns, { mags: fin.mags, 押し込む音: n, 音: [...new Set(snd.map(q => q[0]))].join('・'), btns: [b0.btns, b1.btns] });
      // 途中で撃つ（本物の指）: 止まって、銃が上がってから撃つ。先に予約した音は止まる
      await set([18, 12, 30]); await page.evaluate(() => { const g = window.__app.game; g.acts.push({ a: 'consol' }); window.__run(130); }); const m0 = await page.evaluate(() => window.__app.game.p.inv.w[0].mags.slice()); const F = await center('#hud [data-btn="fire"]'); await touch('touchStart', [{ x: F.x, y: F.y, id: 72 }]); await page.waitForTimeout(80);
      const cut = await page.evaluate(() => { const g = window.__app.game, p = g.p, t0 = g.S.t; let stop = null, shot = null; for (let i = 0; i < 60 && shot == null; i++) { const L = window.__run(1); if (stop == null && p.ws.st !== 'consol') stop = (g.S.t - t0) / 60; if (L.some(e => e.e === 'shot' && e.id === p.id)) shot = (g.S.t - t0) / 60; } return { stop, shot, mags: p.inv.w[0].mags.slice(), later: window.__snd.filter(q => q.t + q.d * 60 > g.S.t && !q.stop && q.n === 'rlPouch').length, rd: window.__snd.filter(q => q.n === 'magRd').length }; }); await touch('touchEnd', []); await page.evaluate(() => window.__run(30)); await shot('4-撃って止めた後');
      check('途中で撃つボタンを押すと、移した分を残して止まり、0.35 秒ほどで銃が上がって撃つ。先に予約した音は止まる', cut.stop != null && cut.stop < 0.06 && cut.shot - cut.stop > 0.3 && cut.shot - cut.stop < 0.42 && cut.mags.join() === m0.join() && m0[0] === 18 + cut.rd && cut.rd > 2 && cut.later === 0, { m0, ...cut });
      // 途中でリロードを押す（本物の指）: やめて、普通のリロードが始まる
      await set([18, 12, 30], 9); await page.evaluate(() => { window.__app.game.acts.push({ a: 'consol' }); window.__run(130); }); await touch('touchStart', [{ x: R.x, y: R.y, id: 73 }]); await page.waitForTimeout(60); await page.evaluate(() => window.__run(2)); await touch('touchEnd', []); await page.waitForTimeout(40); const rl = await page.evaluate(() => { window.__run(3); const p = window.__app.game.p; return { st: p.ws.st, rk: p.ws.rk, sum: p.inv.w[0].mags.reduce((a, b) => a + b, 0) }; }); check('途中でリロードを短く押すと、やめて普通のリロードが始まる', rl.st === 'reload' && rl.rk === 'tac' && rl.sum === 60, rl); await page.evaluate(() => window.__run(300, 5));
    });

    // ---- 4. 銃ごとの絵（GPU で描いた物）: 弾の色が、画面の中ほどに出ている
    await attempt('銃ごとの絵', async () => {
      const rows = []; for (const [id, slot] of [['m4a1', 0], ['akm', 0], ['p90', 0], ['bizon', 0], ['rpk', 0], ['m249', 0], ['sks', 0], ['saiga', 0], ['g17', 1], ['deagle', 1]]) {
        const w = JSON.parse(JSON.stringify(makeWeapon({ id }))), r = await page.evaluate(async ([w, slot]) => { const g = window.__app.game, p = g.p, gl = g.r.gl; p.inv.w[slot] = w; const cap = w.cap || Math.max(...w.mags); w.mags = [cap, Math.round(cap * 0.6), Math.round(cap * 0.4)]; Object.assign(p.ws, { slot, next: -1, st: 'ready', t: 0, rk: null, so: 0, cs: null }); window.__run(30, 5);
          const grab = () => { g._raw(0); const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, x0 = Math.round(W * 0.3), y0 = Math.round(H * 0.12), w2 = Math.round(W * 0.4), h2 = Math.round(H * 0.5), b = new Uint8Array(w2 * h2 * 4); gl.readPixels(x0, y0, w2, h2, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
          const A = grab(); g.acts.push({ a: 'consol' }); while (!(p.ws.st === 'consol' && p.ws.rd - p.ws.t > 1.04)) window.__run(1); const B = grab(); let n = 0, ch = 0; for (let i = 0; i < A.length; i += 4) { if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 40) ch++; const [r, g2, b2] = [B[i], B[i + 1], B[i + 2]]; if (r > 110 && r - b2 > 45 && r >= g2) n++; } return { n: +(1000 * n / (A.length / 4)).toFixed(1), ch: +(100 * ch / (A.length / 4)).toFixed(0), err: gl.getError() }; }, [w, slot]); await shot('5-' + id); rows.push([id, r]); await page.evaluate(() => { const p = window.__app.game.p; p.ws.st = 'ready'; p.ws.t = 0; p.ws.cs = null; window.__run(30, 5); }); }
      check('箱・筒・ドラム・ベルト・挿弾子・拳銃のどれも、弾と弾倉が画面の中ほどに描かれている。描画の誤りなし', rows.every(([, r]) => r.n > 0.8 && r.ch > 6 && r.err === 0), rows.map(([id, r]) => `${id} 弾${r.n}‰・変わった所${r.ch}%`).join('・'));
    });
    const err = logs.filter(l => /pageerror|WebGL|GL_/.test(l) && !/GPU stall due to ReadPixels/.test(l)); check('画面と描画の誤りなし（この検査が画素を読む時の、速さの注意は除く）', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
