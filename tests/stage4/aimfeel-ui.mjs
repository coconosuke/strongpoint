// 作業25（0.1.161）の画面の試験: 構えるボタン（本物の指）と、近くの爆発の画面の揺れ
//   node tests/stage4.mjs 26u
// 期待値は、本人の指示（01-02 03:52）から: 構えるボタンの反応を悪くしない・押した物を受け取る仕組みはそのまま。狙う指がボタンの上を通っただけで、構えが解けない
import { setTimeout as delay } from 'node:timers/promises';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT } from '../lib/browser.mjs';

const SIZES = [['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['小さい-横', 568, 320, {}, 90]];
export default async function run() {
  const { check, attempt, done } = suite('26u', '構えるボタンと、構えている間の揺れ（画面）'); const env = await launch(['--disable-gpu-compositing']);
  try {
    for (const [name, w, h, ins, orient] of SIZES) await attempt(name, async () => {
      const { page, logs, ctx } = await openPage(env, 'dist/claude/preview.html', { w, h, touch: true, mobile: true, init: INIT }); await waitTitle(page, 240000);
      await page.evaluate(([ins, o]) => { window.__testInsets = ins; window.__testOrient = o; window.__app._seed = () => 7; window.__app.startWar({ wmode: 'range' }); }, [ins, orient]);
      await page.waitForFunction(() => window.__app.game && window.__app.game.p && window.__app.game.p.alive && +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 240000 }); const { touch, center } = await touchControls(page); await page.evaluate(() => { window.__app.stage.layout(); window.__app.hud.layout(); }); await delay(900);
      const ads = () => page.evaluate(() => !!window.__app.game.adsOn), set = (v) => page.evaluate((v) => { const g = window.__app.game; g.adsOn = v; }, v), c = await center('#hud [data-btn="ads"]'), nope = () => page.evaluate(() => { const g = window.__app.game; if (!g.__np) { g.__np = { n: 0 }; const f = g._nope; g._nope = function (...a) { g.__np.n++; return f.apply(this, a); }; } const n = g.__np.n; g.__np.n = 0; return n; }); await nope();
      // 指: 押して、dx だけ動かし（ms ごと）、hold 待って離す
      const go = async (dx, hold) => { await touch('touchStart', [{ x: c.x, y: c.y, id: 61 }]); await delay(30); for (let k = 1; k <= 4 && dx; k++) { await touch('touchMove', [{ x: c.x + dx * k / 4, y: c.y, id: 61 }]); await delay(12); } await delay(hold); const mid = await ads(); await touch('touchEnd', []); await delay(200); return [mid, await ads()]; };
      // 払う: 待たずに続けて送る（重い試験機では、1 つずつ待つと 0.36 秒を超える）。押していた長さは、受け取った出来事の時刻で確かめる
      const flk = async (dx) => { await page.evaluate(() => { const L = window.__tm = []; if (!window.__tw) { window.__tw = 1; for (const t of ['pointerdown', 'pointerup']) window.addEventListener(t, e => window.__tm.push(e.timeStamp), true); } }); const P = [touch('touchStart', [{ x: c.x, y: c.y, id: 62 }])]; await delay(25); P.push(touch('touchMove', [{ x: c.x + dx / 2, y: c.y, id: 62 }])); await delay(15); P.push(touch('touchMove', [{ x: c.x + dx, y: c.y, id: 62 }])); await delay(15); P.push(touch('touchEnd', [])); await Promise.all(P); await delay(300); return [await page.evaluate(() => window.__tm.at(-1) - window.__tm[0]), await ads()]; };
      await set(false); await delay(150); const on = await go(0, 40); check(`${name}: 構えていない時に短く押すと、押している間に構え、離しても構えたまま`, on[0] && on[1], on.join('→')); await delay(300);
      let off; for (let t = 0; t < 5; t++) { await set(true); await delay(200); off = await flk(0); if (off[0] < 330) break; } check(`${name}: 構えている時に短く押すと、離した時に構えをやめる`, off[0] < 360 && !off[1], `押していた ${off[0].toFixed(0)}ms → 構え ${off[1]}`); await set(true); await delay(400); await nope();
      const drag = await go(-90, 700), n1 = await nope(); check(`${name}: 構えている時に、狙う指がボタンに触れてそのまま動いても、構えは解けない`, drag[0] && drag[1] && n1 === 0, `${drag.join('→')}・できない合図 ${n1}`);
      await set(true); await delay(300); let flick; for (let t = 0; t < 5; t++) { await set(true); await delay(200); await nope(); flick = await flk(-90); if (flick[0] < 330) break; } const n2 = await nope(); check(`${name}: 押してすぐ外へ払って離すと、短く押したのと同じ（構えをやめる。0.1.158 のまま）`, flick[0] < 360 && !flick[1] && n2 === 0, `押していた ${flick[0].toFixed(0)}ms → 構え ${flick[1]}・できない合図 ${n2}`);
      await set(true); await delay(300); const long = await go(0, 700); check(`${name}: 押し続けるのは息止めで、構えは解けない（今までどおり）`, long[0] && long[1], long.join('→'));
      // 近くの爆発: 同じ強さの出来事を、構えている時と構えていない時に
      const sh = await page.evaluate(() => { const g = window.__app.game, p = g.p, one = (v) => { p.ads = v; g.shake = 0; g._events([{ e: 'press', id: p.id, k: 0.9, d: 20, x: p.x + 20, y: p.y, z: p.z, see: 1 }]); const r = g.shake; g.shake = 0; return r; }; return [one(0), one(1)]; }); check(`${name}: 近くの爆発の画面の揺れは、構えていない時だけ`, sh[0] > 0.2 && sh[1] === 0, sh.map(v => v.toFixed(2)).join('・'));
      const err = logs.filter(l => l.startsWith('pageerror')); check(`${name}: 画面の誤りがない`, err.length === 0, err.slice(0, 2).join(' ')); await ctx.close();
    });
  } finally { await env.close(); }
  return done();
}
