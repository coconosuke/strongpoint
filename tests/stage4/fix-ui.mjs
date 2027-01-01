// 作業22（0.1.160）の画面の試験: 定型文「修理を頼む」の円・返事・印
//   node tests/stage4.mjs 24u
// 期待値は、本人の指示（01-01 14:42）から: 既存の定型文へ無理なく足す・対象の乗り物が分かる・工兵に、頼んだ人・乗り物・方向・距離が伝わる・画面を邪魔しない
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const dir = path.join(ROOT, 'test-results/stage4/fix');
const SIZES = [['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['iphone17pro-縦', 402, 874, { t: 62, b: 34 }, 0]];
const TURN = ([x, y]) => { const t = window.__app.stage, o = t.toStage(0, 0), a = t.toStage(1, 0), b = t.toStage(0, 1); return [x * (a[0] - o[0]) + y * (a[1] - o[1]), x * (b[0] - o[0]) + y * (b[1] - o[1])]; };
const WHEEL = () => [...document.querySelectorAll('#hud .hud-radial .ri')].map(e => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), sel: e.classList.contains('sel'), x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
const BASE = ['弾薬をくれ', '衛生兵！', 'ついて来い', 'ここを守れ', '敵発見', 'ありがとう'];

export default async function run() {
  const { check, attempt, done } = suite('24u', '定型文「修理を頼む」（画面）');
  fs.mkdirSync(dir, { recursive: true });
  const env = await launch(['--disable-gpu-compositing']);
  try {
    for (const [name, w, h, ins, orient] of SIZES) await attempt(name, async () => {
      const { page, logs, ctx } = await openPage(env, 'dist/claude/preview.html', { w, h, touch: true, mobile: true, init: INIT }); await waitTitle(page, 240000);
      await page.evaluate(([ins, o]) => { window.__testInsets = ins; window.__testOrient = o; window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'medium', team: 0 }); }, [ins, orient]);
      await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 240000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 120000 }); const { tapAt, center, touch } = await touchControls(page); await tapAt(await center('#hud .dps-go'), 70);
      await page.waitForFunction(() => window.__app.game.p.alive, null, { timeout: 180000 });
      // 乗り物 1 台をそばに置き、ほかは遠くへ。工兵のボット 1 人だけを残す
      await page.evaluate(async () => { const { makeVehicle } = await import('/src/war/vehicles.js'), g = window.__app.game, S = g.S, p = g.p; window.__app.stage.layout(); window.__app.hud.layout(); S.veh.length = 0; const a = g.yaw, v = makeVehicle(S, 'humvee', p.team, p.x + Math.sin(a) * 14, p.z + Math.cos(a) * 14, a + 1.2, g.w); if (g._setWorld) g._setWorld(); v.noB = 1e12; v.prot = 0; v.hp = v.hp0 * 0.45; window.__v = v; const E = S.actors.filter(b => b.team === p.team && b.ai && b.alive); let e = E.find(b => b.warCls === 'engineer') || E[0]; for (const b of S.actors) if (b.ai && b !== e) { b.ai = null; b.alive = false; b.dead = true; } S.m.respawn.length = 0; window.__e = e; e.veh = null; e.x = p.x - Math.sin(a) * 20; e.z = p.z - Math.cos(a) * 20; e.ai.req = null; e.ai.repV = null; window.__keep = setInterval(() => { S.m.respawn.length = 0; p.hp = 100; }, 200); });
      await delay(1500); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.02, null, { timeout: 60000 });
      const c = await center('#hud [data-btn="comm"]'); if (!c) throw new Error('要請のボタンがない');
      const open = async (d, n = 4) => { const u = await page.evaluate(TURN, d); await touch('touchStart', [{ x: c.x, y: c.y, id: 41 }]); await delay(60); for (let k = 1; k <= n; k++) { await touch('touchMove', [{ x: c.x + u[0] * 14 * k, y: c.y + u[1] * 14 * k, id: 41 }]); await delay(40); } await delay(350); return page.evaluate(WHEEL); };
      const close = async () => { await touch('touchMove', [{ x: c.x, y: c.y, id: 41 }]); await delay(80); await touch('touchEnd', []); await delay(200); };
      // 満ちている時: いつもの 6 つ
      await page.evaluate(() => { window.__v.hp = window.__v.hp0; }); await delay(300); const full = await open([-0.866, -0.5]); await close();
      await page.evaluate(() => { window.__v.hp = window.__v.hp0 * 0.45; }); await delay(300); const feed0 = await page.evaluate(() => document.querySelector('#hud .hud-feed')?.textContent || ''); const bad = await open([-0.866, -0.5]); fs.writeFileSync(path.join(dir, `${name}-円.png`), await page.screenshot());
      const same = (A) => A.length === 6 && BASE.every((t, i) => i === 5 || A[i].t.startsWith(t));
      check(`${name}: 乗り物が傷んでいない時は、いつもの 6 つ。傷んでいる時だけ、「ありがとう」の場所が「修理を頼む」になり、乗り物の名前と残りが出る。ほかの 5 つと向きは同じ`, same(full) && full[5].t.startsWith('ありがとう') && same(bad) && bad[5].t.startsWith('修理を頼む') && /\d+%/.test(bad[5].t) && bad[5].sel && full.every((q, i) => Math.hypot(q.x - bad[i].x, q.y - bad[i].y) < 12), `${full[5] && full[5].t} → ${bad[5] && bad[5].t}`);
      // そのまま離す: 頼む
      await touch('touchEnd', []); await delay(1500); const sent = await page.evaluate(() => { const g = window.__app.game, S = g.S; return { fix: (S.m.fix || []).map(q => [q.v === window.__v.id, q.by === g.p.id]), req: window.__e.ai && window.__e.ai.req && window.__e.ai.req.k, feed: [...document.querySelectorAll('#hud .hud-feed > *')].map(e => e.textContent) }; });
      fs.writeFileSync(path.join(dir, `${name}-印.png`), await page.screenshot());
      check(`${name}: 離すと、その乗り物の修理を頼む。欄に、乗り物の名前と、引き受けた工兵の名前・距離が出る`, sent.fix.length === 1 && sent.fix[0].every(Boolean) && sent.req === 'repair' && sent.feed.some(t => /修理を頼む！（.+）/.test(t)) && sent.feed.some(t => /了解、.+を直しに行く（\d+m）/.test(t)), sent.feed.slice(-3).join(' / '));
      // 乗り物の上の印・ミニマップの輪（自分が頼んだ）
      const mark = async () => page.evaluate(() => { const g = window.__app.game, L = (g._ovLast || []).filter(m => m.k === 'req' && /修理/.test(m.t)), M = (g._marksLast || []).filter(m => m.ring); return { n: L.length, t: L[0] && L[0].t, at: L[0] && [L[0].x, L[0].y], ring: M.length }; });
      await page.evaluate(() => { const g = window.__app.game, hud = g.hud, f = hud.warMarks, u = hud.update; hud.warMarks = function (list, ...r) { g._ovLast = list ? [...list] : []; return f.call(this, list, ...r); }; hud.update = function (v) { g._marksLast = v.marks || []; return u.call(this, v); }; }); await delay(400);
      const face = (off) => page.evaluate((off) => { const g = window.__app.game, p = g.p, v = window.__v; g.yaw = Math.atan2(v.x - p.x, v.z - p.z) + off; g.pitch = -0.05; window.__e.x = v.x + 60; window.__e.z = v.z; }, off);
      await face(0); await delay(400); const on = await mark(); await face(Math.PI); await delay(400); const back = await mark();
      check(`${name}: 乗り物が画面に見えている時は、その上に「修理 ◯%」。背中側にある時は、画面には何も出さず、ミニマップの輪だけ`, on.n === 1 && /修理 \d+%/.test(on.t) && on.ring === 1 && back.n === 0 && back.ring === 1, `前 ${on.t}・輪 ${on.ring}｜後ろ 印 ${back.n}・輪 ${back.ring}`);
      if (name !== SIZES[0][0]) { const err = logs.filter(l => l.startsWith('pageerror')); if (err.length) check(`${name}: 画面の誤りがない`, false, err.slice(0, 2).join(' ')); return ctx.close(); }

      // 人の工兵に届く: 味方のボットが頼んだことにして、8 つの向きで言葉を確かめる
      const way = await page.evaluate(async () => { const g = window.__app.game, S = g.S, p = g.p, v = window.__v, b = window.__e, out = []; p.warCls = 'engineer'; const want = ['前', '右前', '右', '右後ろ', '後ろ', '左後ろ', '左', '左前'], to = Math.atan2(v.x - p.x, v.z - p.z); for (let i = 0; i < 8; i++) { g.yaw = to + i * Math.PI / 4; const n0 = document.querySelectorAll('#hud .hud-feed > *').length; g._onReq({ e: 'req', id: b.id, team: b.team, sq: b.squad, k: 'repair', v: v.id, x: v.x, y: v.y, z: v.z, to: [] }); await new Promise(r => setTimeout(r, 60)); const t = [...document.querySelectorAll('#hud .hud-feed > *')].map(e => e.textContent).filter(t => t.includes('修理を頼む')); out.push([want[i], t.at(-1) || t[0] || '', t]); } return { out, name: b.name }; });
      const okW = way.out.filter(([k, , all]) => all.some(t => t.includes(`・${k} `) && t.includes(way.name) && /\d+m/.test(t))).length;
      check('人の工兵には、頼んだ人の名前・乗り物・自分から見た向き・距離が、欄の 1 行で届く（8 つの向き）', okW === 8, way.out.map(([k, t]) => `${k}: ${t}`).slice(0, 3).join(' / '));
      // 乗り物の中
      await page.evaluate(() => { const g = window.__app.game, p = g.p, v = window.__v; g.S.m.fix = []; v.hp = v.hp0 * 0.5; v.seats[1] = p.id; p.veh = { id: v.id, seat: 1 }; }); await delay(600); const cc = await center('#hud [data-btn="comm"]'); const inn = cc ? await (async () => { const u = await page.evaluate(TURN, [-0.866, -0.5]); await delay(1600); await touch('touchStart', [{ x: cc.x, y: cc.y, id: 42 }]); await delay(60); for (let k = 1; k <= 4; k++) { await touch('touchMove', [{ x: cc.x + u[0] * 14 * k, y: cc.y + u[1] * 14 * k, id: 42 }]); await delay(40); } await delay(300); const q = await page.evaluate(WHEEL); await touch('touchEnd', []); await delay(900); return { q, fix: await page.evaluate(() => (window.__app.game.S.m.fix || []).length) }; })() : null;
      check('乗り物に乗っている時も、乗っている乗り物の修理を頼める', !!inn && inn.q.length === 6 && inn.q[5].t.startsWith('修理を頼む') && inn.fix === 1, inn ? `${inn.q[5] && inn.q[5].t}・頼み ${inn.fix}` : 'ボタンがない');
      const err = logs.filter(l => l.startsWith('pageerror')); check('画面の誤りがない', err.length === 0, err.slice(0, 2).join(' ')); await ctx.close();
    });
  } finally { await env.close(); }
  return done();
}
