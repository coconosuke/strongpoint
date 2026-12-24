// 作業6.10の画面: 出撃の画面の乗り物の札（使える台数・待ち時間・出ている種類）・選んで出る・取り消しの理由。先に node tools/build.mjs
//   node tests/stage4.mjs 6.10u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const ORDER = ['tank', 'apc', 'armed', 'car', 'quad'], N = { medium: { tank: 1, apc: 1, armed: 1, car: 1, quad: 2 }, large: { tank: 1, apc: 1, armed: 1, car: 2, quad: 2 } };
const SIZES = [[844, 390, '横'], [568, 320, '小さい横'], [390, 844, '縦'], [320, 568, '小さい縦'], [1280, 720, '大きい']];

export default async function () {
  const { check, attempt, done } = suite('6.10u', '乗り物の札（出撃の画面）');
  const dir = path.join(ROOT, 'test-results/stage4/6.10u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    for (const size of ['medium', 'large']) await attempt(size, async () => {
      const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 2, touch: true, mobile: true, init: INIT }), T = size === 'medium' ? '64人' : '128人';
      await waitTitle(page); const { tapAt, center } = await touchControls(page), shot = async (n) => { await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: path.join(dir, `${size}-${n}.png`), timeout: 120000 }); };
      await page.evaluate((size) => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size, team: 0 }); }, size);
      await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
      await page.evaluate(() => { const g = window.__app.game, { S } = g; for (const a of S.actors) a.ai = null; g._raw = g.frame.bind(g); g.frame = () => {};
        window.__run = (n, k = 1) => { const L = []; for (let i = 0; i < n; i += k) { const e0 = g._events; g._events = function (ev) { L.push(...ev); return e0.call(this, ev); }; g._raw(k / 60); g._events = e0; } return L; };
        // 札の様子
        window.__tiles = () => { g._hud(0); const V = document.querySelector('#hud .dps-vehs'), R = V.getBoundingClientRect(); return { on: V.classList.contains('on'), box: [R.left, R.top, R.right, R.bottom].map(Math.round), heads: [...V.querySelectorAll('.t, .g')].map(e => e.textContent), all: [...V.querySelectorAll('.dps-v')].map(e => { const b = e.querySelector('b'), s = e.querySelector('span'), r = e.getBoundingClientRect(), q = s.getBoundingClientRect(); return { sub: e.dataset.sub || '', btn: e.dataset.btn || '', cls: e.className.replace(/\b(dps-v|gar)\b/g, '').replace(/\s+/g, ' ').trim(), b: b.textContent, s: s.textContent, op: +getComputedStyle(e).opacity, bg: getComputedStyle(e).backgroundColor, w: Math.round(r.width), h: Math.round(r.height), cut: b.scrollWidth > b.clientWidth + 1, sfit: q.left >= r.left - 0.5 && q.right <= r.right + 0.5 && q.top >= r.top - 0.5 && q.bottom <= r.bottom + 0.5, xin: innerWidth > innerHeight ? r.left >= R.left - 1 && r.right <= R.right + 1 : r.top >= R.top - 1 && r.bottom <= R.bottom + 1, seen: r.left >= R.left - 1 && r.right <= R.right + 1 && r.top >= R.top - 1 && r.bottom <= R.bottom + 1, lines: Math.round(s.offsetHeight / parseFloat(getComputedStyle(s).lineHeight) || 1) }; }) }; };
        return document.fonts.ready.then(() => true); });
      await page.evaluate(() => window.__run(3));

      // 1. 始まり: 種類ごとに 1 枚・使える台数
      const t1 = await page.evaluate(() => window.__tiles()), v0 = await page.evaluate(() => window.__app.game.S.veh.length);
      check(`${T}: 出撃の画面に、種類ごとに 1 枚ずつ（戦車・装甲車・機関銃の車・車・バギーの順）と、使える台数が出る。乗り物はまだ 1 台もない`, t1.on && v0 === 0 && t1.all.length === 5 && t1.all.every((q, i) => q.sub === 'gar:' + ORDER[i] && q.btn === 'dsel' && q.s === '×' + N[size][ORDER[i]] && !q.cls), t1.all.map(q => `${q.sub} ${q.b} ${q.s}`)); await shot('1-始まり');
      const V = []; for (const [w, h, n] of SIZES) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); V.push([n, await page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.__run(2); const t = window.__tiles(), go = document.querySelector('#hud .dps-go').getBoundingClientRect(), bx = t.box, hit = !(bx[2] <= go.left || bx[0] >= go.right || bx[3] <= go.top || bx[1] >= go.bottom); return { ok: t.all.length === 5 && t.all.every(q => !q.cut && q.sfit && q.xin && q.lines <= 1), in: bx[0] >= -0.5 && bx[1] >= -0.5 && bx[2] <= innerWidth + 0.5 && bx[3] <= innerHeight + 0.5, hit, seen: t.all.filter(q => q.seen).length, w: t.all[0].w, h: t.all[0].h, box: bx }; })]); await shot('1-大きさ-' + n); }
      check(`${T}: 5 つの画面の大きさで、札の名前と数字が切れず、画面からはみ出さず、出撃のボタンと重ならない`, V.every(([, q]) => q.ok && q.in && !q.hit), V.map(([n, q]) => `${n} ${q.w}×${q.h}・${q.seen}枚 ${q.ok ? '' : '切れ'}${q.in ? '' : 'はみ出し'}${q.hit ? '重なり' : ''}`).join(' / '));
      check(`${T}: スマホを横にした大きさ（844×390）では、5 種類の札が送らずに全部見える（ほかの大きさでも 2 枚は見え、指で送れる）`, V.every(([n, q]) => q.seen >= (n === '横' || n === '大きい' ? 5 : 2)), V.map(([n, q]) => `${n} ${q.seen}枚`).join(' / '));
      await page.setViewportSize({ width: 844, height: 390 }); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.evaluate(() => { window.dispatchEvent(new Event('resize')); window.__run(2); });

      // 2. 選んで出る
      await tapAt(await center('#hud .dps-c[data-sub="engineer"]'), 60); await tapAt(await center('#hud .dps-v[data-sub="gar:tank"]'), 61); const s2 = await page.evaluate(() => { window.__run(2); const t = window.__tiles(), g = window.__app.game; return { t: t.all[0].cls, others: t.all.slice(1).every(q => !q.cls), hq: document.querySelector('#hud .dps-p.hq').classList.contains('on'), msg: (document.querySelector('#hud .dps-go small') || {}).textContent, dsel: g.dsel }; }); await shot('2-戦車を選んだ');
      check(`${T}: 札を押すと選ばれ、地図では本陣の印が選ばれた形になる。出撃のボタンに「（名前）に乗って」`, s2.t === 'on' && s2.others && s2.hq && s2.dsel === 'gar:tank' && /に乗って$/.test(s2.msg), s2);
      await page.evaluate(() => { const S = window.__app.game.S, R = S.m.respawn.find(q => q.id === window.__app.game.p.id); if (R) R.at = S.t + 180; }); await tapAt(await center('#hud .dps-go'), 62);
      const held = await page.evaluate(() => { window.__run(30); const S = window.__app.game.S, g = S.m.gar[0].find(q => q.k === 'tank'); return { by: g.by === window.__app.game.p.id, n: S.veh.length, tile: window.__tiles().all[0] }; });
      const out = await page.evaluate(() => { window.__run(240, 4); const g = window.__app.game, S = g.S, p = g.p, v = p.veh && S.veh.find(q => q.id === p.veh.id), h = S.m.hq[0]; return { alive: p.alive, type: v && v.type, seat: p.veh && p.veh.seat, d: v && Math.round(Math.hypot(v.x - h[0], v.z - h[1])), hud: document.querySelector('#hud .hud-veh').classList.contains('on'), dep: document.querySelector('#hud .hud-deploy').classList.contains('on') }; }); await shot('2-戦車で出た');
      check(`${T}: 待つ間は自分の札のまま（使える台数 1）。時間が来ると、本陣の置き場の戦車の運転席に乗って出る`, held.by && held.n === 0 && held.tile.s === '×1' && held.tile.cls === 'on' && out.alive && out.type === 'm1' && out.seat === 0 && out.d < 56 && out.hud && !out.dep, { held, out });

      // 3. 出ている種類は暗い札。味方の車の空いた席は、下に 1 台ずつ
      const s3 = await page.evaluate(() => { const g = window.__app.game, S = g.S, p = g.p; window.__tank = p.veh.id; const v = S.veh.find(q => q.id === window.__tank), a = S.actors.find(b => b.team === 0 && b !== p && b.alive) || S.actors.find(b => b.team === 0 && b !== p); v.seats[0] = a.id; Object.assign(a, { alive: true, dead: false, down: false }); a.veh = { id: v.id, seat: 0 }; p.veh = null; p.hp = 0; p.alive = false; p.dead = true; p.dropAt = null; S.m.respawn.push({ id: p.id, at: S.t + 60 * 60 * 9 }); p.deployAt = null; window.__run(60 * 9, 4); return { t: window.__tiles(), dep: document.querySelector('#hud .hud-deploy').classList.contains('on') }; }); await shot('3-出ている種類');
      const u = s3.t.all.find(q => q.b && q.s === '×0'), seat = s3.t.all.find(q => q.sub.startsWith('veh:'));
      check(`${T}: 全部出ている種類は、暗い札に ×0（押せない）。味方が乗っている車の空いた席は、下に別の札で出る（今までどおり）`, s3.dep && u && u.cls === 'used' && !u.btn && u.op < 0.7 && seat && seat.s === '2/3' && seat.btn === 'dsel' && s3.t.heads.includes('HQ'), s3.t.all.map(q => `${q.sub || '-'} ${q.b} ${q.s} ${q.cls}`));

      // 4. 壊れると残り時間。1 秒ずつ減り、押せない
      const s4 = await page.evaluate(() => { const g = window.__app.game, S = g.S, v = S.veh.find(q => q.id === window.__tank); for (const id of v.seats) if (id != null) { S.byId[id].veh = null; } v.seats = v.seats.map(() => null); v.prot = 0; v.hp = 0.5; S.blasts.push({ x: v.x, y: v.y + 1, z: v.z, r: 3, dmg: 900, fall: 1, kind: 'c4', by: -1, t: 0 }); window.__run(20); const a = window.__tiles().all[0]; window.__run(60 * 10, 4); const b = window.__tiles().all[0]; g.dsel = 'hq'; return { dead: v.dead, a, b }; }); await shot('4-待ち時間');
      const box = await page.evaluate(() => { const r = document.querySelector('#hud .dps-vehs .dps-v').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }); await tapAt(box, 63); const s4b = await page.evaluate(() => { window.__run(2); return { dsel: window.__app.game.dsel, cls: window.__tiles().all[0].cls }; });
      const secs = (q) => { const m = /^(\d+):(\d\d)$/.exec(q.s); return m ? +m[1] * 60 + +m[2] : -1; };
      check(`${T}: 壊れた種類は、暗い札に残りの時間（分:秒）。10 秒で 10 減る。押しても選ばれない`, s4.dead && s4.a.cls === 'wait' && !s4.a.btn && secs(s4.a) >= 358 && secs(s4.a) <= 360 && Math.abs(secs(s4.a) - secs(s4.b) - 10) <= 1 && s4b.dsel === 'hq' && s4b.cls === 'wait', { a: s4.a.s, b: s4.b.s, s4b });

      // 5. 2 台ある種類: 1 台が待っていれば「×1 と残り」、両方なら短い方
      const s5 = await page.evaluate(() => { const g = window.__app.game, S = g.S, L = S.m.gar[0].filter(q => q.k === 'quad'), at = () => window.__tiles().all.find(q => q.sub === 'gar:quad' || q.b === window.__q); window.__q = at().b; L[0].at = S.t + 60 * 45; window.__run(2); const a = at(); L[1].at = S.t + 60 * 20; window.__run(2); const b = at(); window.__run(60 * 21, 4); const c = at(); L[0].at = L[1].at = S.t; window.__run(2); return { a, b, c }; }); await shot('5-2台ある種類');
      check(`${T}: 2 台ある種類は、1 台が待っていれば使える台数 1 と残り時間、2 台とも待っていれば短い方の時間。時間が過ぎれば、押せる札に戻る`, /^×1 0:4[45]$/.test(s5.a.s) && !s5.a.cls && /^0:(19|20)$/.test(s5.b.s) && s5.b.cls === 'wait' && /^×1 0:2\d$/.test(s5.c.s) && s5.c.btn === 'dsel' && s5.a.sfit && !s5.a.cut && s5.a.lines <= 1, [s5.a.s, s5.b.s, s5.c.s]);

      // 6. 予約した枠が使えなくなった: 取り消して、理由を出撃のボタンに
      const s6 = await page.evaluate(() => { const g = window.__app.game, S = g.S, p = g.p; g._dpick = null; g.dsel = 'gar:apc'; g.acts.push({ a: 'warDeploy', at: 'gar:apc' }); window.__run(4); const q = p.deployAt, s = S.m.gar[0].find(x => x.k === 'apc'), o = S.actors.find(b => b.team === 0 && b !== p); s.by = o.id; window.__run(4); g._hud(0); const b = document.querySelector('#hud .dps-go'), r = b.getBoundingClientRect(); const R = { q, now: p.deployAt, msg: (b.querySelector('small') || {}).textContent, fit: [...b.children].every(c => { const k = c.getBoundingClientRect(); return k.top >= r.top - 0.5 && k.bottom <= r.bottom + 0.5 && k.left >= r.left - 0.5 && k.right <= r.right + 0.5; }), tile: window.__tiles().all[1] }; s.by = null; return R; }); await shot('6-取り消し');
      check(`${T}: 予約した乗り物が使えなくなったら、予約をやめ、理由を出撃のボタンの中に出す（はみ出さない）。その札は暗くなる`, s6.q === 'gar:apc' && !s6.now && /^乗り物が使えない ― 場所を選び直す$/.test(s6.msg) && s6.fit && s6.tile.cls === 'used', s6);
      check(`${T}: 画面の誤りなし`, !logs.some(l => l.startsWith('pageerror')), logs.filter(l => l.startsWith('pageerror')).slice(0, 2).join(' '));
      await page.close();
    });
  } finally { await env.close(); }
  return done();
}
