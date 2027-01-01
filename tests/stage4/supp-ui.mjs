// 作業22（0.1.160）の画面の試験: 制圧の見え方と音
//   node tests/stage4.mjs 23u
// 期待値は、本人の指示（01-01 14:38）から: 画面を暗くするだけにしない・スマホの小さい画面でも状況が分からなくならない・操作不能にしない・強さを設定で変えられる・
//  画面のぼやけ、視野の狭まり、音のこもり、通過音、着弾音。シェーダーの値は読まず、同じ 1 枚の絵を、制圧の有り無しで点ごとに比べる
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const dir = path.join(ROOT, 'test-results/stage4/supp');
const SIZES = [['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['小さい-横', 568, 320, {}, 90], ['iphone17pro-縦', 402, 874, { t: 62, b: 34 }, 0]];
const f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2);

// 同じ場面の 2 枚: 明るさ（平均）・細かさ（隣との差）を、まん中・中ほど・ふちで比べる
const COMPARE = async ([a64, b64]) => {
  const px = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, im.width, im.height).data, L = new Float32Array(im.width * im.height); for (let i = 0; i < L.length; i++) L[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]; return { w: im.width, h: im.height, L }; };
  const A = await px(a64), B = await px(b64), Z = ['まん中', '中ほど', 'ふち'].map(n => ({ n, k: 0, a: 0, b: 0, ga: 0, gb: 0, diff: 0 })), W = A.w, H = A.h; let dark = 0, all = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, dx = (x + 0.5) / W - 0.5, dy = (y + 0.5) / H - 0.5, r = Math.hypot(dx, dy), z = Z[r < 0.17 ? 0 : r < 0.42 ? 1 : 2], p = A.L[i], q = B.L[i]; z.k++; z.a += p; z.b += q; z.ga += Math.abs(A.L[i + 1] - p) + Math.abs(A.L[i + W] - p); z.gb += Math.abs(B.L[i + 1] - q) + Math.abs(B.L[i + W] - q); z.diff += Math.abs(p - q); all++; }
  // 暗くなった所: 16×16 のます目ごとの平均で、1 割より暗い
  let cells = 0; for (let Y = 0; Y + 16 <= H; Y += 16) for (let X = 0; X + 16 <= W; X += 16) { let p = 0, q = 0; for (let y = Y; y < Y + 16; y++) for (let x = X; x < X + 16; x++) { p += A.L[y * W + x]; q += B.L[y * W + x]; } cells++; if (q < p * 0.9 - 256 * 2) dark++; }
  return { Z: Z.map(z => ({ n: z.n, a: z.a / z.k, b: z.b / z.k, sharp: z.gb / Math.max(1e-6, z.ga), diff: z.diff / z.k })), dark: dark / cells * 100 };
};

// 絵の明るさ（平均）。真っ黒な絵（出撃の暗転の残り・描く前）で比べないため
const LIGHT = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return n / 4096; };

export default async function run() {
  const { check, attempt, done } = suite('23u', '制圧の見え方と音（画面）');
  fs.mkdirSync(dir, { recursive: true });
  const env = await launch(['--disable-gpu-compositing']), rows = [], off = [], ads = [], half = [];
  try {
    for (const [name, w, h, ins, orient] of SIZES) await attempt(name, async () => {
      const { page, logs, ctx } = await openPage(env, 'dist/claude/preview.html', { w, h, touch: true, mobile: true, init: INIT }); await waitTitle(page, 240000);
      await page.evaluate(([ins, o]) => { window.__testInsets = ins; window.__testOrient = o; window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'medium', team: 0 }); }, [ins, orient]);
      await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 240000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 120000 }); const { tapAt, center } = await touchControls(page); await tapAt(await center('#hud .dps-go'), 70);
      await page.waitForFunction(() => window.__app.game.p.alive, null, { timeout: 180000 });
      await page.evaluate(() => { const g = window.__app.game; window.__app.stage.layout(); window.__app.hud.layout(); g.pitch = -0.04; for (const a of g.S.actors) if (a.ai) a.ai = null; }); await delay(1500); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.02, null, { timeout: 60000 });
      // 1 こまで止めて、同じ絵を、制圧の強さだけを変えて描き直す
      const shot = async (lv, fx, file) => { await page.evaluate(([v, f]) => { const g = window.__app.game; if (!window.__frame) { window.__frame = g.frame; g.frame = () => {}; } window.__app.settings.suppFx = f; g.p.supp = v; g.suppK = v; g.redraw(); }, [lv, fx]); await delay(250); let b = await page.screenshot(); for (let t = 0; t < 6 && await page.evaluate(LIGHT, b.toString('base64')) < 40; t++) { await page.evaluate(([v, f]) => { const g = window.__app.game; g.frame = window.__frame; window.__frame = null; }, [lv, fx]); await delay(600); await page.evaluate(([v, f]) => { const g = window.__app.game; window.__frame = g.frame; g.frame = () => {}; window.__app.settings.suppFx = f; g.p.supp = v; g.suppK = v; g.redraw(); }, [lv, fx]); await delay(300); b = await page.screenshot(); } if (file) fs.writeFileSync(path.join(dir, `${name}-${file}.png`), b); return b.toString('base64'); };
      const go = () => page.evaluate(() => { const g = window.__app.game; if (window.__frame) { g.frame = window.__frame; window.__frame = null; } g.p.supp = 0; window.__app.settings.suppFx = 1; });
      // HUD を隠して、ゲームの絵だけを比べる（HUD は別の層なので、見え方は変わらない。下で確かめる）
      const hide = (v) => page.evaluate((v) => { document.querySelector('#hud').style.visibility = v ? 'hidden' : ''; }, v);
      await hide(true); let a = await shot(0, 1, '0'), a2 = await shot(0, 1);
      // 出撃した直後の絵は、まだ変わり続けていることがある（重い試験機で、遠くの形が入れ替わるなど）。続けて撮った 2 枚が同じになってから比べる
      for (let t = 0; t < 12 && (await page.evaluate(COMPARE, [a, a2])).Z.some(z => z.diff > 0.45); t++) { await delay(400); a = await shot(0, 1, '0'); a2 = await shot(0, 1); }
      const b4 = await shot(0.4, 1, '40'), b = await shot(0.95, 1, '95'), z = await shot(0.95, 0), m = await shot(0.95, 0.5);
      rows.push({ name, same: await page.evaluate(COMPARE, [a, a2]), lo: await page.evaluate(COMPARE, [a, b4]), hi: await page.evaluate(COMPARE, [a, b]) }); off.push({ name, r: await page.evaluate(COMPARE, [a, z]) }); half.push({ name, r: await page.evaluate(COMPARE, [a, m]) });
      await hide(false); const look = () => page.evaluate(() => [...document.querySelectorAll('#hud, #hud .hud-hp, #hud .hud-mm, #hud [data-btn="fire"], #hud .hud-ammo')].map(e => { const s = getComputedStyle(e); return [s.opacity, s.filter, s.visibility].join(); }).join('|')); await shot(0, 1); const h0 = await look(); await shot(0.95, 1, '95-HUD'); const h1 = await look(); check(`${name}: 制圧されていても、HUD（体力・弾・ボタン・地図）の濃さは変わらない`, h0 === h1 && h0.length > 10, h0.split('|').length + '個');
      // 構えている時: 照準のまわりはそのまま
      await go(); await page.evaluate(() => { window.__app.game.adsOn = true; }); await page.waitForFunction(() => window.__app.game.p.ads > 0.98, null, { timeout: 60000 }); await delay(600); await hide(true); const c0 = await shot(0, 1, 'ADS-0'), c1 = await shot(0.95, 1, 'ADS-95'); ads.push({ name, r: await page.evaluate(COMPARE, [c0, c1]) }); await hide(false); await go(); await page.evaluate(() => { window.__app.game.adsOn = false; });
      if (name !== SIZES[0][0]) { const err = logs.filter(l => l.startsWith('pageerror')); if (err.length) check(`${name}: 画面の誤りがない`, false, err.slice(0, 2).join(' ')); return ctx.close(); }

      // 音: 本物の弾を、そばに通す・当てる。鳴らした音の名前と場所を記録する
      const snd = await page.evaluate(async () => {
        const g = window.__app.game, S = g.S, p = g.p, au = g.au, L = [], P = [], sfx = au.sfx, press = au.press; au.sfx = function (n, at, o) { L.push([n, at ? [at[0] - p.x, at[2] - p.z] : null, o && o.vol]); return sfx.call(this, n, at, o); }; au.press = function (k) { P.push(k); return press.call(this, k); };
        const foe = S.actors.find(a => a.team !== p.team), y = () => p.y + 60, wait = (ms) => new Promise(r => setTimeout(r, ms)), out = {};
        const { x, z } = p; const hold = setInterval(() => { p.spawnProt = 0; p.hqProt = 0; p.hp = 100; p.x = x; p.z = z; p.y = y0; p.vy = 0; }, 5), y0 = p.y + 60;
        await wait(300); const fire = (wid, cal, v, n, d) => { for (let i = 0; i < n; i++) S.bullets.push({ x: p.x - 40 - i * v * 0.1, y: y0 + 1.5, z: p.z + d, vx: v, vy: 9.8 * 20 / v, vz: 0, pen: 700, pen0: 700, k: 1, owner: foe.id, team: foe.team, wid, cal, am: 'fmj', t: 0, dist: 0, lag: 0, skip: foe.id, less: false }); };
        const take = async (f, ms) => { L.length = 0; P.length = 0; p.supp = 0; f(); let top = 0; const t0 = performance.now(); while (performance.now() - t0 < ms) { top = Math.max(top, g.suppK); await wait(30); } return { s: [...new Set(L.map(q => q[0]))], n: L.length, at: L.find(q => q[1]), top, low: P.length ? Math.max(...P) : 0 }; };
        out.fast = await take(() => fire('m4a1', '556', 860, 6, 0.6), 2500); out.slow = await take(() => fire('m4a1', '556', 300, 3, 0.6), 2500); out.big = await take(() => fire('m2hb', '50bmg', 880, 3, 0.8), 2500); out.none = await take(() => fire('m4a1', '556', 860, 3, 9), 2000);
        // やんだ後: 見え方が元へ戻る
        fire('m249', '556', 860, 24, 0.5); out.peak = 0; const t0 = S.t; while (S.t - t0 < 170) { out.peak = Math.max(out.peak, g.suppK); await wait(20); } const t1 = performance.now(), s1 = S.t; while (g.suppK > 0.1 && performance.now() - t1 < 60000) await wait(50); out.back = (S.t - s1) / 60; clearInterval(hold); au.sfx = sfx; au.press = press; return out;
      });
      const T = (q) => `${q.s.join('・') || 'なし'}（${q.n}回・強さ ${f2(q.top)}）`;
      check('弾がそばを通ると、通った所から音がする。音より速い弾・遅い弾・大きい弾で、音が違う。9m 離れた弾では鳴らない', snd.fast.s.length > 0 && snd.slow.s.length > 0 && snd.big.s.length > 0 && snd.fast.s[0] !== snd.slow.s[0] && snd.fast.s[0] !== snd.big.s[0] && !!snd.fast.at && snd.none.n === 0, `速い ${T(snd.fast)}・遅い ${T(snd.slow)}・大きい ${T(snd.big)}・9m ${T(snd.none)}`);
      check('続けて通ると、音がこもる。撃たれなくなれば 8 秒までに元へ戻る', snd.fast.low > 0.2 && snd.peak > 0.3 && snd.back < 8, `こもり ${f2(snd.fast.low)}・いちばん強い時 ${f2(snd.peak)}・戻るまで ${f1(snd.back)}秒`);

      // 設定: 「制圧の見え方」のつまみ
      const set = await page.evaluate(() => { const a = window.__app; return { def: a.settings.suppFx, kind: typeof a.settings.suppFx }; }); check('設定に「制圧の見え方」があり、はじめは 100%', set.def === 1, JSON.stringify(set));
      const err = logs.filter(l => l.startsWith('pageerror')); check('画面の誤りがない', err.length === 0, err.slice(0, 2).join(' ')); await ctx.close();
    });
    const n = rows.length, tx = (r) => r.Z.map(z => `${z.n} 明るさ ${z.a.toFixed(0)}→${z.b.toFixed(0)}・細かさ ${(100 * z.sharp).toFixed(0)}%`).join('、');
    check('絵を止めて比べられている（制圧なしどうしの差は、明るさ 255 のうち 0.5 まで。画面のざらつきの分）', n === SIZES.length && rows.every(r => r.same.Z.every(z => z.diff < 0.5)), rows.map(r => f2(Math.max(...r.same.Z.map(z => z.diff)))).join('・'));
    check('強く押さえ込まれても、画面は暗くならない: 1 割より暗くなった所は 2% まで、全体の明るさは 97% から 105%', n === SIZES.length && rows.every(r => { const A = r.hi.Z.reduce((s, z) => s + z.a, 0), B = r.hi.Z.reduce((s, z) => s + z.b, 0); return r.hi.dark <= 2 && B / A > 0.97 && B / A < 1.05; }), rows.map(r => `${r.name} 暗くなった所 ${f1(r.hi.dark)}%・${tx(r.hi)}`).join('｜'));
    check('まん中は、そのまま見える: 細かさが 9 割より残る。ふちほどぼける', rows.every(r => r.hi.Z[0].sharp > 0.9 && r.hi.Z[2].sharp < 0.75 && r.hi.Z[2].sharp < r.hi.Z[1].sharp), rows.map(r => r.hi.Z.map(z => (100 * z.sharp).toFixed(0) + '%').join('/')).join('・'));
    check('弱い時（0.4）は、強い時（0.95）より、ふちのぼけが小さい', rows.every(r => r.lo.Z[2].sharp > r.hi.Z[2].sharp + 0.05), rows.map(r => `${(100 * r.lo.Z[2].sharp).toFixed(0)}% > ${(100 * r.hi.Z[2].sharp).toFixed(0)}%`).join('・'));
    check('構えている時も、照準のまわり（まん中）はぼけない', ads.length === SIZES.length && ads.every(r => r.r.Z[0].sharp > 0.9 && r.r.dark <= 2), ads.map(r => `${(100 * r.r.Z[0].sharp).toFixed(0)}%・暗くなった所 ${f1(r.r.dark)}%`).join('｜'));
    check('設定を 0 にすると、見え方はまったく変わらない。50% なら、その間', off.every(r => r.r.Z.every(z => z.diff < 0.5)) && half.every((r, i) => r.r.Z[2].sharp > rows[i].hi.Z[2].sharp && r.r.Z[2].sharp < 0.99), `0%: 差 ${off.map(r => f2(Math.max(...r.r.Z.map(z => z.diff)))).join('・')}｜50%: ふちの細かさ ${half.map(r => (100 * r.r.Z[2].sharp).toFixed(0) + '%').join('・')}`);
  } finally { await env.close(); }
  return done();
}
