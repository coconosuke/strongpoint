// 作業21（0.1.159）の画面の試験: ボタンを長押し・ドラッグして選ぶ円（投げ物・道具・要請・呼ぶ）を開いても、ゲームの画面も選択肢も暗くならない
//   node tests/stage4.mjs 21u
// 期待値は、本人の指示（01-01 14:23）から: 開いている間も背景を暗転させない・選んでいる選択肢も暗くしない・選択中は、明るい枠・拡大・色で分かる・名前と固有の絵の両方・指で隠れない・
//  選ぶ、やめる、ドラッグ中の反応は変えない。画面の明るさは、開く前と開いた後を点ごとに比べる
//  0.1.161（本人の指示 01-02 03:40、期待値の変更の承認 01-02 14:45）: 札の 3 項目だけを、ふだんの HUD にそろえた見た目の条件へ変えた（前の条件は STAGE4-BUILD の 33.1）
//   札は武器の枠と同じ面で、それより濃くしない・選んだ札は選ぶ前より 10 以上明るく 170 まで・面の明るさと枠の色で分かり、光と拡大はない
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const dir = path.join(ROOT, 'test-results/stage4/wheel');
const SIZES = [['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['iphone17pro-縦', 402, 874, { t: 62, b: 34 }, 0], ['小さい-横', 568, 320, {}, 90]];
// 円: [名前, ボタン, 指を動かす向き, 絵が付くか]
const WHEELS = [['投げ物', 'nade', [0, -1], true], ['投げ物（数が 0 の物）', 'nade', [-1, 0], true], ['道具', 'gad', [0, -1], true], ['要請', 'comm', [0, 1], false], ['呼ぶ', 'call', [0, -1], false]];
const f0 = (v) => v.toFixed(0), f1 = (v) => v.toFixed(1);

// 開く前と開いた後の画面を、点ごとに比べる。戻り値: 円と札とボタンの外・円の中（札の間）・札ごとの明るさ
const COMPARE = async ([a64, b64, L]) => {
  const px = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return { w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data }; };
  const A = await px(a64), B = await px(b64), lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2], out = { n: 0, dark: 0, a: 0, b: 0 }, mid = { n: 0, dark: 0, a: 0, b: 0 };
  const hit = (R, x, y, m = 0) => R.some(r => x >= r[0] - m && x <= r[2] + m && y >= r[1] - m && y <= r[3] + m), { c, r } = L.ring;
  for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
    const d = Math.hypot(x - c[0], y - c[1]); if (Math.abs(d - r) < 5 || hit(L.chips, x, y, 16) || hit(L.skip, x, y, 4)) continue;
    const i = (y * A.w + x) * 4, p = lum(A.d, i), q = lum(B.d, i), o = d < r ? mid : out; o.n++; o.a += p; o.b += q; if (q < p - 8) o.dark++;
  }
  // 札の明るさは、地の色（まん中の値。字と絵の濃い線は含めない）
  const chip = (R) => { const p = [], q = []; for (let y = Math.max(0, Math.ceil(R[1]) + 2); y < Math.min(A.h, R[3] - 2); y++) for (let x = Math.max(0, Math.ceil(R[0]) + 2); x < Math.min(A.w, R[2] - 2); x++) { const i = (y * A.w + x) * 4; p.push(lum(A.d, i)); q.push(lum(B.d, i)); } const med = (L) => L.sort((x, y) => x - y)[L.length >> 1]; return { a: med(p), b: med(q) }; };
  const end = (o) => ({ n: o.n, dark: o.n ? o.dark / o.n * 100 : 0, a: o.a / (o.n || 1), b: o.b / (o.n || 1) });
  return { out: end(out), mid: end(mid), chips: L.chips.map(chip) };
};
// ゲームの絵の中の向き → 画面の中の向き（縦に持つと、絵は 90° 回っている）
const TURN = ([x, y]) => { const t = window.__app.stage, o = t.toStage(0, 0), a = t.toStage(1, 0), b = t.toStage(0, 1); return [x * (a[0] - o[0]) + y * (a[1] - o[1]), x * (b[0] - o[0]) + y * (b[1] - o[1])]; };
// 画面の明るさ（平均）
const LIGHT = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return n / 4096; };
// 開いた円の形: 円・札・指の所
const READ = () => {
  const g = window.__app.game, e = document.querySelector('#hud .hud-radial'), R = (q) => { const r = q.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, rc = e.querySelector('.rc'); if (!rc) return null; const r = R(rc), cs = getComputedStyle(e), ri = [...e.querySelectorAll('.ri')], pk = [...e.querySelectorAll('.pk.sel')], wp = [...document.querySelectorAll('#hud .hb.hb-wpn')].find(q => !q.classList.contains('cur')), look = (q) => { const s = getComputedStyle(q), v = q.querySelector('svg'); return { bg: s.backgroundColor, over: s.backgroundImage, line: s.borderTopColor, glow: s.boxShadow, filter: s.filter + (v ? ' ' + getComputedStyle(v).filter : ''), op: +s.opacity, icon: v ? v.getBoundingClientRect().width : 0, pic: v ? v.innerHTML : '', name: (q.firstChild && q.firstChild.textContent || '').trim(), b: (q.querySelector('b') || { textContent: '' }).textContent.trim(), sel: q.classList.contains('sel'), dis: q.classList.contains('dis') }; };
  return { full: cs.backgroundColor, wpn: getComputedStyle(wp).backgroundColor, ring: { c: [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], r: (r[2] - r[0]) / 2 }, chips: [...ri, ...pk].map(R), ri: ri.map(look), pk: pk.map(look), pkR: pk.map(R), skip: [...[...e.querySelectorAll('.mid, .dz')].map(R), ...[...document.querySelectorAll('#hud [data-btn], #hud .hud-mm, #hud canvas')].map(R).filter(q => q[2] - q[0] < innerWidth * 0.8)], sel: g.app.input.radial ? g.app.input.radial.sel : null };
};

export default async function run() {
  const { check, attempt, done } = suite('21u', '選ぶ円を開いても、画面と選択肢が暗くならない（画面）');
  fs.mkdirSync(dir, { recursive: true });
  const env = await launch(['--disable-gpu-compositing']), rows = [];
  try {
    for (const [name, w, h, ins, orient] of SIZES) await attempt(name, async () => {
      const { page, logs, ctx } = await openPage(env, 'dist/claude/preview.html', { w, h, touch: true, mobile: true, init: INIT }); await waitTitle(page, 240000);
      await page.evaluate(([ins, o]) => { window.__testInsets = ins; window.__testOrient = o; window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'medium', team: 0 }); }, [ins, orient]);
      await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 240000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 120000 }); const { tapAt, center, touch } = await touchControls(page); await tapAt(await center('#hud .dps-go'), 70);
      await page.waitForFunction(() => window.__app.game.p.alive, null, { timeout: 180000 });
      // 持ち物をそろえる（煙 2・閃光 0・対戦車地雷など）。ボットは止める
      await page.evaluate(() => { const g = window.__app.game, p = g.p; window.__app.stage.layout(); window.__app.hud.layout(); const keep = p.inv.gear.filter(q => q.id === 'bandage'); p.inv.gear = [...keep, { id: 'frag', n: 2 }, { id: 'impact', n: 1 }, { id: 'smoke', n: 2 }, { id: 'flash', n: 0 }, { id: 'ammobig', n: 1 }, { id: 'atmine', n: 2 }]; p.inv.long = 'rpg'; p.inv.rpg = { in: 1, n: 2 }; g.gadSel = g.nadeSel = null; g._fixSlots(); g._hud(0); for (const a of g.S.actors) if (a !== p) { a.ai = null; } });
      await delay(1200); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.02, null, { timeout: 60000 }); const render = await page.evaluate(() => { const g = window.__app.game; window.__r0 = g._render; return typeof g._render === 'function'; }); if (!render) throw new Error('描く所がない');
      for (const pitch of [0.5, -0.5]) for (const [label, btn, dirV, pics] of WHEELS) {
        if (pitch < 0 && btn !== 'nade' && btn !== 'gad') continue;
        // 空と地面の、2 つの明るさの背景で。絵は 1 枚で止める（前と後の違いが、円だけになるように）
        let a = null; for (let t = 0; t < 6; t++) { await page.evaluate((v) => { const g = window.__app.game; g._render = window.__r0; g.pitch = v; }, pitch); await delay(700); await page.evaluate(() => { window.__app.game._render = () => {}; }); await delay(250); a = (await page.screenshot()).toString('base64'); if (await page.evaluate(LIGHT, a) > 50) break; } // 出撃の暗転が残っていれば、撮り直す
        const c = await center(`#hud [data-btn="${btn}"]`); if (!c) throw new Error('ボタンがない ' + btn);
        const u = await page.evaluate(TURN, dirV);
        const held0 = await page.evaluate(() => { const g = window.__app.game; return [g.nadeSel, g.gadSel, g.p.ws.slot, g.p.ws.gear].join(); }), to = { x: c.x + u[0] * 56, y: c.y + u[1] * 56 };
        await touch('touchStart', [{ x: c.x, y: c.y, id: 31 }]); await delay(60); for (let k = 1; k <= 4; k++) { await touch('touchMove', [{ x: c.x + (to.x - c.x) * k / 4, y: c.y + (to.y - c.y) * k / 4, id: 31 }]); await delay(40); } await delay(450);
        const L = await page.evaluate(READ); if (!L) { await touch('touchEnd', []); throw new Error('円が開かない ' + label); }
        const buf = await page.screenshot(), o = await page.evaluate(COMPARE, [a, buf.toString('base64'), L]); fs.writeFileSync(path.join(dir, `${name}-${label}-${pitch > 0 ? '空' : '地面'}.png`), buf);
        // やめる（ボタンへ戻して離す）: 何も変わらない。離す前の、何も選んでいない絵で、同じ札の選ぶ前の明るさを測る
        await touch('touchMove', [{ x: c.x, y: c.y, id: 31 }]); await delay(350); const off = await page.evaluate(COMPARE, [(await page.screenshot()).toString('base64'), buf.toString('base64'), L]), none = await page.evaluate(READ); await touch('touchEnd', []); await delay(150);
        const held1 = await page.evaluate(() => { const g = window.__app.game; return [g.nadeSel, g.gadSel, g.p.ws.slot, g.p.ws.gear].join() + (g.app.input.radial ? ' 開いたまま' : ''); });
        rows.push({ at: `${name}・${label}・${pitch > 0 ? '空' : '地面'}`, L, o, pics, off: off.chips, none: none && none.ri.every(q => !q.sel) ? none.ri : null, same: held0 === held1, held: `${held0} → ${held1}`, finger: to, size: [w, h] });
      }
      // 選ぶ: 円の上（1 つ目）へずらして離すと、その物を持つ
      await page.evaluate(() => { const g = window.__app.game; g._render = window.__r0; g.pitch = 0; }); const picks = [];
      for (const btn of ['nade', 'gad']) { const c = await center(`#hud [data-btn="${btn}"]`); await touch('touchStart', [{ x: c.x, y: c.y, id: 32 }]); await delay(60); const u = await page.evaluate(TURN, [0, -1]); for (let k = 1; k <= 4; k++) { await touch('touchMove', [{ x: c.x + u[0] * 14 * k, y: c.y + u[1] * 14 * k, id: 32 }]); await delay(40); } await delay(200); const want = await page.evaluate(() => { const r = window.__app.input.radial; return r && r.sel >= 0 ? r.items[r.sel].icon : null; }); await touch('touchEnd', []); await delay(200); await page.waitForFunction((id) => { const p = window.__app.game.p; return id === 'rpg' ? p.ws.slot === 3 || p.ws.next === 3 : p.ws.gear === id || p.ws.next === id; }, want, { timeout: 6000 }).catch(() => {}); const got = await page.evaluate(() => { const g = window.__app.game, p = g.p; return p.ws.slot === 3 ? 'rpg' : p.ws.gear; }); picks.push({ btn, want, got }); await page.evaluate(() => { const p = window.__app.game.p; Object.assign(p.ws, { slot: 0, next: -1, st: 'ready', t: 0, gear: null }); }); await delay(200); }
      check(`${name}: 投げ物と道具の円で、上へずらして離すと、その物を手に持つ（今までどおり）`, picks[0].want === 'frag' && picks[1].want === 'ammobig' && picks.every(q => q.want === q.got), picks.map(q => `${q.btn}: 選んだ ${q.want}・持った ${q.got}`).join('、'));
      const err = logs.filter(l => l.startsWith('pageerror')); if (err.length) check(`${name}: 画面の誤りがない`, false, err.slice(0, 2).join(' ')); await ctx.close();
    });
    const worst = (f) => rows.reduce((m, r) => !m || f(r) > f(m) ? r : m, null), n = rows.length, outs = worst(r => r.o.out.dark), mids = worst(r => r.o.mid.dark);
    check(`円を開いている間、ゲームの画面（円・札・ボタンの外）が暗くならない: ${n} 通り（3 つの画面の大きさ・空と地面）のどれでも、暗くなった点は 1% まで（前の版は、全体に黒を 38% 重ねていた）`, n >= 21 && outs.o.out.dark <= 1 && rows.every(r => r.o.out.n > 20000 && r.o.out.a > 50), n ? `いちばん多くて ${f1(outs.o.out.dark)}%（${outs.at}。明るさ ${f0(outs.o.out.a)} → ${f0(outs.o.out.b)}）・画面の明るさ ${f0(Math.min(...rows.map(r => r.o.out.a)))}〜${f0(Math.max(...rows.map(r => r.o.out.a)))}` : '測れない');
    check('円の中（札の間）も暗くならない: 暗くなった点は 6% まで（題の字の影と、細い輪の分）', n >= 21 && mids.o.mid.dark <= 6, n ? `いちばん多くて ${f1(mids.o.mid.dark)}%（${mids.at}。明るさ ${f0(mids.o.mid.a)} → ${f0(mids.o.mid.b)}）` : '測れない');
    const chips = rows.flatMap(r => r.L.ri.map((q, i) => ({ at: `${r.at} ${q.name}`, ...q, wpn: r.L.wpn, pre: r.off[i].a, b0: r.none && r.none[i], ...r.o.chips[i] }))), big = rows.flatMap(r => r.L.pk.map((q, i) => ({ at: `${r.at} 大きい札`, ...q, wpn: r.L.wpn, b: r.o.chips[r.L.ri.length + i].b }))), sel = chips.filter(q => q.sel), min = (L, f) => L.reduce((m, q) => !m || f(q) < f(m) ? q : m, null), lowS = min(sel, q => q.b - q.pre), hotS = min([...sel, ...big], q => -q.b);
    check('選択肢の札は、どれも（数が 0 の物も、大きい札も）、ふだんの武器の枠と同じ面を使い、それより不透明にしない（全体を薄くもしない）', chips.length >= 80 && big.length >= 18 && [...chips, ...big].every(q => q.bg === q.wpn && q.op >= 0.99) && chips.every(q => q.sel || q.over === 'none'), `${chips.length + big.length}枚・武器の枠の面 ${chips.length ? chips[0].wpn : '-'}・ちがう札 ${[...chips, ...big].filter(q => q.bg !== q.wpn || q.op < 0.99).length}`);
    check('選んでいる札は、選ぶ前の同じ札より 10 以上明るく、170（255 のうち）以下。大きい札（指に隠れない所の名前）も 170 以下', sel.length === n && sel.every(q => q.b0 && !q.b0.sel && q.b - q.pre >= 10 && q.b <= 170) && big.every(q => q.b <= 170), lowS ? `${sel.length}枚・いちばん差が小さい ${f0(lowS.pre)} → ${f0(lowS.b)}（${lowS.at}）・いちばん明るい ${f0(hotS.b)}（${hotS.at}）` : '');
    const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number), far = (p, q) => Math.hypot(...rgb(p).map((v, i) => v - rgb(q)[i])), diff = rows.flatMap(r => { const s = r.L.ri.find(q => q.sel); return r.L.ri.filter(q => !q.sel && q.dis === (s && s.dis)).map(q => ({ at: r.at, face: !!s && s.over !== q.over && s.over !== 'none', col: s ? far(s.line, q.line) : 0, glow: [s, q, ...r.L.pk].some(v => !v || v.glow !== 'none' || /blur|shadow|bright/.test(v.filter)), big: !s || (r.pics && s.icon > q.icon * 1.05) })); }), grow = Math.max(...sel.map(q => q.b0 && q.icon ? q.icon / q.b0.icon : 1));
    check('選んでいることが、面の明るさと枠の色の違いで分かる。光る影と拡大は使わない', diff.length >= 30 && diff.every(q => q.face && q.col >= 50 && !q.glow && !q.big) && grow <= 1.05, diff.length ? `${diff.length}組・枠の色の違い いちばん小さくて ${f0(Math.min(...diff.map(q => q.col)))}・面が同じ ${diff.filter(q => !q.face).length}・光る ${diff.filter(q => q.glow).length}・選ぶ前と比べた絵の大きさ 最大 ${grow.toFixed(2)}倍` : '');
    const P = rows.filter(r => r.pics), names = P.every(r => r.L.ri.every(q => q.name && q.pic && q.icon >= 15) && new Set(r.L.ri.map(q => q.pic)).size === r.L.ri.length), gap = (r) => { const [x0, y0, x1, y1] = r.L.pkR[0] || [0, 0, 0, 0], { x, y } = r.finger; return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); }, near = P.reduce((m, r) => !m || gap(r) < gap(m) ? r : m, null);
    check('投げ物と道具: どの札にも名前と、その物だけの絵がある。選んでいる物の大きい札は、指（半径 22 点）に隠れず、画面の中にある', P.length >= 18 && names && P.every(r => r.L.pkR.length === 1 && r.L.pk[0].pic && r.L.pk[0].b && gap(r) >= 22 && r.L.pkR[0][0] >= 0 && r.L.pkR[0][1] >= 0 && r.L.pkR[0][2] <= r.size[0] && r.L.pkR[0][3] <= r.size[1]), near ? `${P.length}通り・指からいちばん近い ${f0(gap(near))}点（${near.at}）` : '');
    check('ボタンへ戻して離すと、何も選ばずに閉じる（今までどおり）', n >= 21 && rows.every(r => r.same), rows.filter(r => !r.same).slice(0, 3).map(r => `${r.at} ${r.held}`).join(' / ') || `${n}回`);
  } finally { await env.close(); }
  return done();
}
