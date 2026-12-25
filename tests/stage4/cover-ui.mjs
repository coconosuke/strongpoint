// 作業10の画面: まとめている間の弾の欄の字・坂で倒れた味方を起こすボタン・守られた敵の後ろの敵を撃った時の印。先に node tools/build.mjs
//   node tests/stage4.mjs 10u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';
import { makeWeapon } from '../../src/engine/actor.js';

const SIZES = [['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['iphone14-横', 844, 390, { l: 47, r: 47, b: 21 }, 90], ['iphone14-縦', 390, 844, { t: 47, b: 34 }, 0], ['iphoneSE-横', 667, 375, {}, -90], ['proMax-横', 932, 430, { l: 59, r: 59, b: 21 }, -90], ['小さい-横', 568, 320, {}, 90], ['小さい-縦', 320, 568, {}, 0], ['iPad-横', 1180, 820, { b: 20 }, 90], ['PC', 1280, 720, {}, null]];

export default async function () {
  const { check, attempt, done } = suite('10u', '弾の欄の字・坂の蘇生・守られた敵の後ろ（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/10u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 2, touch: true, mobile: true, init: INIT }); await waitTitle(page);
    const { tapAt, center, touch } = await touchControls(page), shot = async (n) => { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.evaluate(() => window.__app.game._raw(0)); await page.screenshot({ path: path.join(dir, n + '.png'), timeout: 120000 }); };
    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'medium', team: 0 }); });
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await tapAt(await center('#hud .dps-c[data-sub="assault"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 });
    await page.evaluate(() => { const g = window.__app.game, { S, p } = g; for (const a of S.actors) if (a !== p) { a.ai = null; if (a.team !== p.team) a.x += 200; } g._raw = g.frame.bind(g); g.frame = () => {};
      window.__run = (n, k = 1, each) => { const L = []; for (let i = 0; i < n; i += k) { if (each) each(i); const e0 = g._events; g._events = function (ev) { L.push(...ev); return e0.call(this, ev); }; g._raw(k / 60); g._events = e0; } return L; };
      window.__h = (x, z) => { const w = g.w, hs = w.hs, i = Math.floor(x / hs), j = Math.floor(z / hs), u = x / hs - i, v = z / hs - j, H = (a, b) => w.h[b * w.HW + a]; return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v; }; });

    // ---- 1. まとめている間も、弾の欄の上の字はいつもと同じ
    await attempt('弾の欄の字', async () => {
      const put = (w, mags) => page.evaluate(([w, mags]) => { const g = window.__app.game, p = g.p; if (w) p.inv.w[0] = w; const W = p.inv.w[0], cap = W.cap || Math.max(...W.mags); Object.assign(p.ws, { slot: 0, next: -1, st: 'ready', t: 0, rk: null, so: 0, cs: null }); W.mags = mags || [Math.round(cap * 0.6), Math.round(cap * 0.4), cap]; W.mag = Math.round(cap * 0.4); W.ch = 1; window.__run(12, 4); g._hud(0); }, [w, mags]);
      const look = () => page.evaluate(() => { const g = window.__app.game; g._hud(0); const e = document.querySelector('#hud .hud-ammo'), r = (q) => { const b = e.querySelector(q).getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(v => Math.round(v * 10) / 10); }; return { st: g.p.ws.st, t: e.querySelector('.mode').textContent, mode: r('.mode'), cnt: r('.cnt'), n: e.querySelector('.cnt b').textContent }; });
      // 本物の指で長押し
      await put(null, [18, 12, 30]); const a = await look(), R = await center('#hud [data-btn="reload"]'); await touch('touchStart', [{ x: R.x, y: R.y, id: 71 }]); await page.waitForTimeout(60); await page.evaluate(() => window.__run(2)); const rl = await look(); await page.waitForTimeout(420); await page.evaluate(() => window.__run(60)); await touch('touchEnd', []); const b = await look(); await shot('1-まとめている間');
      check('リロードの長押しでまとめている間、弾の欄の字は「AUTO」のまま。弾数の位置も動かない（普通のリロードの間は、今までどおり RELOAD と出る）', a.t === 'AUTO' && b.st === 'consol' && b.t === 'AUTO' && b.cnt.join() === a.cnt.join() && b.mode.join() === a.mode.join() && b.n === a.n && rl.st === 'reload' && /RELOAD/.test(rl.t), { 前: [a.t, a.cnt], リロード: rl.t, まとめる: [b.t, b.cnt] });
      const rows = []; for (const [id, w, h, ins, or] of SIZES) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(([i, o]) => { window.__testInsets = i; window.__testOrient = o; window.__app.stage.layout(); window.__app.game._hud(0); }, [ins, or]); await page.waitForTimeout(200); await put(null, [18, 12, 30]); const p = await look(); await page.evaluate(() => { window.__app.game.acts.push({ a: 'consol' }); window.__run(120, 5); }); const q = await look(); rows.push([id, q.st === 'consol' && q.t === p.t && q.cnt.join() === p.cnt.join() && q.mode.join() === p.mode.join(), p.t, q.t]); if (id === '小さい-縦') await shot('1-小さい画面'); }
      check(`${SIZES.length}の画面で、まとめている間も、字も場所も大きさも変わらない`, rows.every(r => r[1]), rows.filter(r => !r[1]).map(r => r.join(' ')).join(' / ') || rows.map(r => r[3]).join('・'));
      await page.setViewportSize({ width: 844, height: 390 }); await page.evaluate(() => { window.__testInsets = { l: 47, r: 47, b: 21 }; window.__testOrient = 90; window.__app.stage.layout(); window.__app.game._hud(0); }); await page.waitForTimeout(300);
      const G = []; for (const [nm, o] of [['M4A1・倍率つき', { id: 'm4a1', sight: 'lpvo' }], ['SKS', { id: 'sks' }], ['M249', { id: 'm249' }], ['BIZON', { id: 'bizon' }]]) { await put(JSON.parse(JSON.stringify(makeWeapon(o)))); const p = await look(); await page.evaluate(() => { window.__app.game.acts.push({ a: 'consol' }); window.__run(70, 5); }); const q = await look(); G.push([nm, q.st === 'consol' && q.t === p.t && q.cnt.join() === p.cnt.join(), p.t, q.t]); await page.evaluate(() => { const p = window.__app.game.p; p.ws.st = 'ready'; p.ws.t = 0; p.ws.cs = null; window.__run(10, 5); }); }
      check('ほかの銃（倍率の付いた銃・クリップ・ベルト・ドラム）でも、まとめている間の字はいつもと同じ', G.every(r => r[1]) && G.some(r => /SEMI/.test(r[2])) && /4x/.test(G[0][2]), G.map(r => `${r[0]}「${r[3]}」`).join(' '));
      await put(JSON.parse(JSON.stringify(makeWeapon({ id: 'm4a1' }))), [30, 30, 30]);
    });

    // ---- 2. 坂の上の側へ倒れた味方を、包帯のボタンで起こす（本物の指）
    await attempt('坂の蘇生', async () => {
      const rows = []; for (const [lo, hi, side] of [[0.3, 0.45, '下'], [0.5, 0.65, '横'], [0.75, 0.9, '上']]) {
        const o = await page.evaluate(([lo, hi, side]) => { const g = window.__app.game, { S, p, w } = g, R = w.areas.medium.rect, h = window.__h, free = (x, z) => !w.waterAt(x, z) && !w.boxes.some(b => b.alive && x > b.x0 - 2.5 && x < b.x1 + 2.5 && z > b.z0 - 2.5 && z < b.z1 + 2.5) && !w.cyls.some(c => c.alive !== false && Math.hypot(c.x - x, c.z - z) < 2.5);
          for (let q = 0; q < 200000; q++) { const x = R[0] + 60 + (q * 3.37) % (R[2] - R[0] - 120), z = R[1] + 60 + (q * 7.91) % (R[3] - R[1] - 120), an = (q * 0.7) % 6.28, u = x + Math.sin(an) * 1.3, v = z + Math.cos(an) * 1.3, d = h(u, v) - h(x, z); if (d < lo || d > hi || S.m.hq.some(c => Math.hypot(c[0] - x, c[1] - z) < 180) || !free(u, v)) continue;
            const b = S.actors.find(a => a !== p && a.team === p.team), K = { 下: Math.PI, 横: Math.PI / 2, 上: 0 }[side] + an, r = side === '上' ? 0.75 : 1.15, px = u + Math.sin(K) * r, pz = v + Math.cos(K) * r; Object.assign(b, { x, z, y: h(x, z), yaw: an, fallYaw: 0, hp: 0, down: true, dbno: 20, dbnoCount: 1, alive: true, dead: false, stateT: 2, vx: 0, vz: 0, veh: null, spawnProt: 0 });
            Object.assign(p, { x: px, z: pz, y: h(px, pz), vx: 0, vz: 0, act: null, hp: 100, oob: 0, spawnProt: 0, hqProt: 0 }); g.yaw = K + Math.PI; g.pitch = -0.95; window.__b = b.id; p.inv.gear.find(q => q.id === 'bandage').n = 6; window.__run(8, 4); return { rise: +d.toFixed(2), dy: +(p.y - b.y).toFixed(2), tgt: (g._reviveTgt() || {}).id === b.id }; } return null; }, [lo, hi, side]);
        const H = await center('#hud [data-btn="heal"]'); await tapAt(H, 91); const st = await page.evaluate(() => { const L = window.__run(4); return { act: window.__app.game.p.act && window.__app.game.p.act.k, deny: L.filter(e => e.e === 'deny' && e.id === window.__app.game.p.id).length }; }); await shot(`2-坂-${side}`); const up = await page.evaluate(() => { const g = window.__app.game, L = window.__run(280, 2); return L.some(e => e.e === 'revive' && e.id === window.__b && e.by === g.p.id); }); rows.push([side, o, st, up]); }
      check('坂の上の側へ倒れた味方の下・横・上のどこからでも、包帯のボタンが「起こす」になり、押すと起こせる（胸の下が足より 0.3〜0.9m 高い所）', rows.every(r => r[1] && r[1].tgt && r[2].act === 'revive' && !r[2].deny && r[3]), rows.map(r => `${r[0]} 胸${r[1] && r[1].rise}m・自分${r[1] && r[1].dy}m ${r[3] ? '起きた' : '×'}`).join(' / '));
    });

    // ---- 3. 守られた敵のすぐ後ろにいる敵を撃つ
    await attempt('守られた敵の後ろ', async () => {
      const s = await page.evaluate(() => { const g = window.__app.game, { S, p, w } = g, h = window.__h, E = S.actors.filter(a => a.team !== p.team).slice(0, 2), hq = S.m.hq[0]; for (let k = 0; k < 400; k++) { const an = (k % 2 ? 1 : -1) * (k >> 1) * 0.02 + Math.PI / 2, at = (r) => [hq[0] + Math.sin(an) * r, hq[1] + Math.cos(an) * r], A = at(163), P = at(171), B = at(172.5); if ([A, P, B].some(c => w.waterAt(c[0], c[1])) || Math.abs(h(...A) - h(...B)) > 1.5 || w.boxes.some(b => b.alive && b.x1 > Math.min(A[0], B[0]) - 1 && b.x0 < Math.max(A[0], B[0]) + 1 && b.z1 > Math.min(A[1], B[1]) - 1 && b.z0 < Math.max(A[1], B[1]) + 1 && b.y1 > h(...A) + 0.3) || w.cyls.some(c => Math.hypot(c.x - P[0], c.z - P[1]) < 22 && Math.abs((c.x - A[0]) * Math.cos(an) - (c.z - A[1]) * Math.sin(an)) < 1.2)) continue; window.__set = () => { Object.assign(E[0], { x: P[0], z: P[1], y: h(...P), yaw: an + Math.PI, hp: 100, spawnProt: 3, hqProt: 0, alive: true, dead: false, down: false, vx: 0, vz: 0, oob: 0 }); Object.assign(E[1], { x: B[0], z: B[1], y: h(...B), yaw: an + Math.PI, spawnProt: 0, hqProt: 0, alive: true, dead: false, vx: 0, vz: 0, oob: 0 }); }; Object.assign(p, { x: A[0], z: A[1], y: h(...A), vx: 0, vz: 0, act: null, hp: 100, spawnProt: 0, hqProt: 0, oob: 0 }); E[1].hp = 1000; E[1].maxHp = 1000; window.__E = E.map(q => q.id); const set0 = window.__set; window.__set = () => { set0(); g.yaw = an; g.pitch = Math.atan2(h(...B) + 1.15 - (p.y + 1.62), 9.5); }; window.__set(); window.__run(20, 4, window.__set); return { k }; } return null; });
      await shot('3-撃つ前'); const F = await center('#hud [data-btn="fire"]'); await touch('touchStart', [{ x: F.x, y: F.y, id: 83 }]); await page.waitForTimeout(80);
      const r = await page.evaluate(() => { const g = window.__app.game, [P, B] = window.__E, o = { through: 0, hit: 0, prot: 0, marks: [] }; for (let i = 0; i < 24; i++) { const L = window.__run(1, 1, window.__set), th = L.some(e => e.e === 'prot' && e.id === P && e.by === g.p.id), ht = L.some(e => e.e === 'hit' && e.id === B && e.by === g.p.id); if (L.some(e => e.e === 'hit' && e.id === P)) o.prot++; if (th) o.through++; if (ht) { o.hit++; o.marks.push(document.querySelector('#hud .hud-hit').className); } } return o; }); await touch('touchEnd', []); await shot('3-撃った後');
      check('守られた敵のすぐ後ろの敵に弾が当たる。守られた敵は傷つかない。当たった時の印は、ふつうの当たりの印（弾かれた印のままにならない）', s && r.hit >= 1 && r.through >= 1 && r.prot === 0 && r.marks.every(m => /\bon\b/.test(m) && !/guard/.test(m)), r);
    });
    const err = logs.filter(l => /pageerror|WebGL|GL_/.test(l) && !/GPU stall due to ReadPixels/.test(l)); check('画面と描画の誤りなし', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
