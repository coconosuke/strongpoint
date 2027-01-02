// 作業23（0.1.161）の画面の試験: RPG の手動リロード。本物の指で、射撃場で撃って込める
//   node tests/stage4.mjs 25u
// 期待値は、本人の指示（引き継ぎ 11）から: 自動で込めない・銃と同じリロードのボタンで込める・「弾頭と手が離れて宙に浮く」をなくす（一人称でも三人称でも、手が弾頭を支えたまま）
//  手と弾頭の近さは、実際に描いた形（腕の頂点と、弾頭の置かれた場所）から測る。ゲームの中の計算の値は読まない
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const dir = path.join(ROOT, 'test-results/stage4/rocket');
const SIZES = [['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['小さい-横', 568, 320, {}, 90], ['iphone17pro-縦', 402, 874, { t: 62, b: 34 }, 0]];
const AMMO = () => document.querySelector('#hud .hud-ammo').innerText.replace(/\s+/g, ' ');

// 描いた弾頭の太い所（筒の座標で前 0.455〜0.53m・右 4.2cm・半径 4.25cm）と、腕の頂点の近さ。描いた時の行列は、WebGL への命令から取る
export const WATCH = () => {
  const g = window.__app.game, vm = g.vm, gl = g.r.gl; if (window.__seen) return;
  const S = window.__seen = { m: null, at: null }, um = gl.uniformMatrix4fv.bind(gl), bv = gl.bindVertexArray.bind(gl); let last = null;
  gl.uniformMatrix4fv = (l, t, m, ...r) => { if (m && m.length === 16) last = m; return um(l, t, m, ...r); };
  gl.bindVertexArray = (v) => { if (v && vm.gm && vm.gm.pump && v === vm.gm.pump.vao && vm.gm.g && vm.gm.g.long === 'rpg') S.m = Array.from(last); return bv(v); };
  S.measure = () => {
    S.m = null; g.redraw(); const M = S.m; if (!M || !vm.armN) return { rocket: !!M };
    const V = new Float32Array(vm.armVN / 4), I = new Uint16Array(vm.armN); bv(null); gl.bindBuffer(gl.ARRAY_BUFFER, vm.armVB); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, V); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, vm.armIB); gl.getBufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, I); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    const P = (z) => [0, 1, 2].map(k => M[k] * -0.042 + M[8 + k] * z + M[12 + k]), A = P(0.455), B = P(0.53), d = [0, 1, 2].map(k => B[k] - A[k]), L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]; let near = 9, n = 0; const used = new Set(I);
    for (const i of used) { const q = [V[i * 15], V[i * 15 + 1], V[i * 15 + 2]], t = Math.max(0, Math.min(1, ((q[0] - A[0]) * d[0] + (q[1] - A[1]) * d[1] + (q[2] - A[2]) * d[2]) / L2)), D = Math.hypot(...q.map((v, k) => v - A[k] - d[k] * t)) - 0.0425; if (D < near) near = D; if (Math.abs(D) < 0.022) n++; }
    // 弾頭の太い所の画面の位置（一人称の画角で）
    const c = g.cam, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), F = [sy * cp, sp, cy * cp], R = [-cy, 0, sy], U = [F[1] * R[2] - F[2] * R[1], F[2] * R[0] - F[0] * R[2], F[0] * R[1] - F[1] * R[0]], m = [0, 1, 2].map(k => (A[k] + B[k]) / 2 - [c.x, c.y, c.z][k]), dot = (a) => a[0] * m[0] + a[1] * m[1] + a[2] * m[2];
    return { rocket: true, near, n, z: dot(F), x: dot(R), y: -dot(U) };
  };
};

export default async function run() {
  const { check, attempt, done } = suite('25u', 'RPG の手動リロード（画面）');
  fs.mkdirSync(dir, { recursive: true });
  const env = await launch(['--disable-gpu-compositing']);
  try {
    for (const [name, w, h, ins, orient] of SIZES) await attempt(name, async () => {
      const { page, logs, ctx } = await openPage(env, 'dist/claude/preview.html', { w, h, touch: true, mobile: true, init: INIT }); await waitTitle(page, 240000);
      await page.evaluate(([ins, o]) => { window.__testInsets = ins; window.__testOrient = o; window.__app._seed = () => 7; window.__app.startWar({ wmode: 'range' }); }, [ins, orient]);
      await page.waitForFunction(() => window.__app.game && window.__app.game.p && window.__app.game.p.alive && +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 240000 }); const { tapAt, holdAt, center } = await touchControls(page); await page.evaluate(() => { window.__app.stage.layout(); window.__app.hud.layout(); }); await delay(500);
      await tapAt(await center('#hud [data-btn="loadout"]'), 69); await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 60000 }); await delay(400);
      await tapAt(await center('#hud .dps-c[data-sub="engineer"]'), 70); await page.waitForFunction(() => window.__app.game.dcls === 'engineer', null, { timeout: 30000 }); await tapAt(await center('#hud .dps-go'), 71);
      await page.waitForFunction(() => window.__app.game.p.alive && window.__app.game.p.ws.st === 'ready', null, { timeout: 180000 }); await page.evaluate(() => { const g = window.__app.game; window.__app.stage.layout(); window.__app.hud.layout(); g.gadSel = '@long'; g.pitch = 0.05; }); await delay(900); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.02, null, { timeout: 60000 });
      const btn = (b) => center(`#hud [data-btn="${b}"]`), ws = () => page.evaluate(() => { const p = window.__app.game.p; return { slot: p.ws.slot, st: p.ws.st, in: p.inv.rpg.in, n: p.inv.rpg.n, rem: p.ws.t, dur: p.ws.rd }; });
      // 出来事と、できない合図を数える
      await page.evaluate(() => { const g = window.__app.game, E = window.__ev = [], f = g._events; g._events = function (L) { for (const e of L) if (e.id === g.p.id && /^(reload|reloaded|reloadx|dry|launch)$/.test(e.e)) E.push(e.e); return f.call(this, L); }; });
      const ev = () => page.evaluate(() => window.__ev.splice(0).join());
      await tapAt(await btn('gad'), 72); await page.waitForFunction(() => { const p = window.__app.game.p; return p.ws.slot === 3 && p.ws.st === 'long'; }, null, { timeout: 60000 }); await delay(300);
      await holdAt(await btn('fire'), 260, 73); await page.waitForFunction(() => window.__app.game.p.inv.rpg.in === 0, null, { timeout: 60000 }); const t0 = await page.evaluate(() => window.__app.game.S.t); await page.waitForFunction((t) => window.__app.game.S.t > t + 90, t0, { timeout: 120000 });
      const a = await ws(), am0 = await page.evaluate(AMMO), e0 = await ev(); check(`${name}: 撃っても、1.5 秒たっても、勝手には込めない。弾の欄は 0 のまま`, a.st === 'long' && a.in === 0 && a.n === 2 && e0 === 'launch' && /RPG-7/.test(am0) && !/装填中/.test(am0) && /\b0\b/.test(am0), `${e0}・${am0}`);
      await holdAt(await btn('fire'), 200, 74); await delay(500); const b = await ws(), e1 = await ev(); check(`${name}: 空で引き金を引くと、空撃ちの音だけ（銃と同じ）`, /^dry/.test(e1) && !/reload/.test(e1) && b.st === 'long', e1);
      // リロードのボタンを押し、途中で銃へ持ち替える
      const loading = () => page.waitForFunction(() => window.__app.game.p.ws.st === 'reload', null, { timeout: 60000 }), hold = () => page.waitForFunction(() => { const p = window.__app.game.p; return p.ws.slot === 3 && p.ws.st === 'long'; }, null, { timeout: 60000 }), w1 = await btn('wpn1'), gd = await btn('gad'), r0 = await btn('reload');
      await tapAt(r0, 75); await loading(); await tapAt(w1, 76); await page.waitForFunction(() => window.__app.game.p.ws.slot === 0, null, { timeout: 60000 }); const e3 = await ev(); await tapAt(gd, 77); await hold(); await delay(400); const d = await ws(); check(`${name}: 途中で銃へ持ち替えると、弾は減らず、戻っても勝手には続かない`, e3 === 'reload' && d.in === 0 && d.n === 2 && d.st === 'long', `${e3}・${d.in}/${d.n}・${d.st}`);
      // すばやく 2 回押す
      await ev(); await tapAt(r0, 78); await delay(60); await tapAt(r0, 79); await loading(); await delay(200); const e2 = await ev(), c = await ws(), am1 = await page.evaluate(AMMO); const ring = await page.evaluate(() => { const q = document.querySelectorAll('#hud [class*="rl"]'); return [...q].some(e => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.display !== 'none' && +s.opacity > 0.2 && r.width > 4; }); });
      check(`${name}: リロードのボタンで込め始める（すばやく 2 回押しても、1 回だけ）。弾の欄に「装填中」と、進みが出る`, e2 === 'reload' && c.st === 'reload' && Math.abs(c.dur - 4.2) < 0.01 && /装填中/.test(am1) && ring, `${e2}・${am1}・進みの印 ${ring}`);
      // 込めている間の手と弾頭（こまを止めて、進みを決めて描く）
      await page.evaluate(WATCH);
      const rows = await page.evaluate(() => { const g = window.__app.game, p = g.p, f = g.frame, keep = [p.ws.t]; g.frame = () => {}; const out = []; for (let u = 0.02; u < 1; u += 0.02) { p.ws.t = p.ws.rd * (1 - u); for (let k = 0; k < 2; k++) g._render(1 / 60, {}); out.push({ u: +u.toFixed(2), ...window.__seen.measure() }); } p.ws.t = keep[0]; window.__f0 = f; return out; });
      const pics = []; for (const u of [0.1, 0.4, 0.5, 0.64, 0.8, 0.94]) { await page.evaluate((u) => { const g = window.__app.game, p = g.p; p.ws.t = p.ws.rd * (1 - u); for (let k = 0; k < 3; k++) g._render(1 / 60, {}); }, u); await delay(120); const q = await page.screenshot(); pics.push(q.length); fs.writeFileSync(path.join(dir, `${name}-${String(Math.round(u * 100)).padStart(2, '0')}.png`), q); }
      const vis = rows.filter(r => r.rocket && r.u < 0.85), far = vis.filter(r => !(r.near < 0.012 && r.n >= 20)), none = rows.filter(r => !r.rocket && r.u >= 0.24);
      check(`${name}: 弾頭が見えている間は、いつも手が弾頭に触れている（描いた形で測る）`, vis.length >= 25 && !far.length, `${vis.length} 枚・手と弾頭の表面のすき間 最大 ${(Math.max(...vis.map(r => r.near ?? 9)) * 1000).toFixed(0)}mm・触れている点 ${Math.min(...vis.map(r => r.n ?? 0))} 個から${far.length ? '・離れた所 ' + far.slice(0, 4).map(r => r.u + ':' + (r.near * 100).toFixed(1) + 'cm').join(' ') : ''}`);
      check(`${name}: 左手が弾頭を取ってからは、最後まで弾頭が消えない`, !none.length, none.length ? none.map(r => r.u).join() : '途切れなし');
      // 差し込む所が画面に入っているか
      const fov = await page.evaluate(() => { const c = document.querySelector('#hud'), s = window.__app.stage; return { a: s.w / s.h }; }); const th = Math.tan(54 * Math.PI / 360), P = rows.filter(r => r.u > 0.5 && r.u < 0.8).map(r => [r.x / (r.z * th * fov.a), r.y / (r.z * th)]); const inx = P.every(q => Math.abs(q[0]) < 0.9 && Math.abs(q[1]) < 0.95); check(`${name}: 差し込む所は、画面の中に見える`, P.length > 10 && inx, `画面の真ん中から 横 ${P.map(q => q[0]).sort((x, y) => x - y)[P.length >> 1].toFixed(2)}・縦 ${P.map(q => q[1]).sort((x, y) => x - y)[P.length >> 1].toFixed(2)}（端が ±1）`);
      await page.evaluate(() => { const g = window.__app.game; g.frame = window.__f0; }); await page.waitForFunction(() => window.__app.game.p.inv.rpg.in === 1, null, { timeout: 120000 }); await delay(150); const f = await ws(), am2 = await page.evaluate(AMMO); check(`${name}: 終わると、込めた弾が 1、予備が 1`, f.in === 1 && f.n === 1 && f.st === 'long' && /\b1\b/.test(am2) && !/装填中/.test(am2), am2);
      await ev(); await tapAt(await btn('reload'), 80); await delay(400); check(`${name}: 込めてある時に押しても、何も始まらない`, (await ws()).st === 'long' && (await ev()) === '');
      const err = logs.filter(l => l.startsWith('pageerror')); check(`${name}: 画面の誤りがない`, err.length === 0, err.slice(0, 2).join(' ')); await ctx.close();
    });
  } finally { await env.close(); }
  return done();
}
