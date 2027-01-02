// 作業24（0.1.161）: ドラッグして選ぶ円（投げ物・道具・要請・呼ぶ）の見た目を、ふだんの HUD とそろえる
//   node tests/stage4.mjs 25m
// 期待値は、本人の指示（01-02 03:40）から: 選んでいると分かるが、光って見えるほど強くしない（光・強い明るさ・大きな拡大は使わない）・面を少しだけ明るくして細い枠・
//  面、線、角丸、字はふだんの HUD と同じ（下に並ぶ武器の枠とくらべる）・背景は暗くしない・名前と絵の両方・指で隠れない・屋外、暗い室内、空、地面のどれでも見分けられる・選ぶ、やめる反応は変えない
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const dir = path.join(ROOT, 'test-results/stage4/wheel-look'), f0 = (v) => v.toFixed(0), f1 = (v) => v.toFixed(1);
const SIZES = [['iphone17pro-横', 874, 402, { l: 62, r: 62, b: 20 }, 90], ['iphone17pro-縦', 402, 874, { t: 62, b: 34 }, 0]];
const WHEELS = [['投げ物', 'nade', [0, -1], 1], ['投げ物（数が 0）', 'nade', [-1, 0], 1], ['道具', 'gad', [0, -1], 1], ['要請', 'comm', [0, 1], 0], ['呼ぶ', 'call', [0, 1], 0]];
const TURN = ([x, y]) => { const t = window.__app.stage, o = t.toStage(0, 0), a = t.toStage(1, 0), b = t.toStage(0, 1); return [x * (a[0] - o[0]) + y * (a[1] - o[1]), x * (b[0] - o[0]) + y * (b[1] - o[1])]; };
// 開いた円と、くらべるふだんの HUD（持っていない方の武器の枠・ふつうのボタン）の形
const READ = () => {
  const e = document.querySelector('#hud .hud-radial'); if (!e.querySelector('.rc')) return null; const R = (q) => { const r = q.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const look = (q) => { const s = getComputedStyle(q), v = q.querySelector('svg'); return { face: s.backgroundColor, img: s.backgroundImage, line: s.borderTopColor, lw: parseFloat(s.borderTopWidth), ls: s.borderTopStyle, r: parseFloat(s.borderTopLeftRadius), glow: s.boxShadow, filter: s.filter, op: +s.opacity, color: s.color, font: s.fontFamily, sel: q.classList.contains('sel'), dis: q.classList.contains('dis'), name: (q.querySelector('b') || q.firstChild).textContent.trim(), sub: (q.querySelector('small') || { textContent: '' }).textContent, icon: v ? v.getBoundingClientRect().width : 0, pic: v ? v.innerHTML : '', rect: R(q) }; };
  const wp = [...document.querySelectorAll('#hud .hb.hb-wpn')], B = (q) => { const s = getComputedStyle(q); return { face: s.backgroundColor, line: s.borderTopColor, lw: parseFloat(s.borderTopWidth), r: parseFloat(s.borderTopLeftRadius), font: getComputedStyle(q.querySelector('.lb')).fontFamily }; };
  return { ri: [...e.querySelectorAll('.ri')].map(look), pk: [...e.querySelectorAll('.pk.sel')].map(look), wpn: B(wp.find(q => !q.classList.contains('cur'))), cur: B(wp.find(q => q.classList.contains('cur'))), ring: R(e.querySelector('.rc')), mid: [e, ...e.querySelectorAll('*')].filter(q => !q.closest('.ri, .pk')).flatMap(q => [...q.childNodes].filter(n => n.nodeType === 3 && n.data.trim()).map(n => n.data.trim())).join(' '), skip: [...document.querySelectorAll('#hud .hud-radial .mid, #hud .hud-radial .dz, #hud [data-btn], #hud .hud-mm, #hud canvas')].map(R).filter(q => q[2] - q[0] < innerWidth * 0.8), sel: window.__app.input.radial ? window.__app.input.radial.sel : null };
};
// 2 枚の絵の、札ごとの面の明るさ（まん中の値）と、線の所の平均の色。out: 札とボタンの外で、暗くなった点の割合
const PIX = async ([a64, b64, chips, skip, ring]) => {
  const px = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return { w: im.width, h: im.height, d: x.getImageData(0, 0, im.width, im.height).data }; };
  const A = await px(a64), B = await px(b64), L = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2], med = (q) => q.sort((x, y) => x - y)[q.length >> 1];
  const one = (P, R) => { const f = []; for (let y = Math.ceil(R[1]) + 3; y < R[3] - 3; y++) for (let x = Math.ceil(R[0]) + 3; x < R[2] - 3; x++) { if (x < 0 || y < 0 || x >= P.w || y >= P.h) continue; f.push(L(P.d, (y * P.w + x) * 4)); } return med(f); };
  const edge = (P, R) => { const s = [0, 0, 0]; let n = 0; const add = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= P.w || y >= P.h) return; const i = (y * P.w + x) * 4; s[0] += P.d[i]; s[1] += P.d[i + 1]; s[2] += P.d[i + 2]; n++; }; for (let x = R[0] + 8; x < R[2] - 8; x++) { add(x, R[1]); add(x, R[3] - 1); } for (let y = R[1] + 8; y < R[3] - 8; y++) { add(R[0], y); add(R[2] - 1, y); } return s.map(v => v / (n || 1)); };
  let n = 0, dark = 0; const c = [(ring[0] + ring[2]) / 2, (ring[1] + ring[3]) / 2], r = (ring[2] - ring[0]) / 2, hit = (x, y, M) => [...chips, ...skip].some(q => x >= q[0] - M && x <= q[2] + M && y >= q[1] - M && y <= q[3] + M);
  for (let y = 0; y < A.h; y += 2) for (let x = 0; x < A.w; x += 2) { if (Math.abs(Math.hypot(x - c[0], y - c[1]) - r) < 5 || hit(x, y, 5)) continue; const i = (y * A.w + x) * 4; n++; if (L(B.d, i) < L(A.d, i) - 8) dark++; }
  return { a: chips.map(R => one(A, R)), b: chips.map(R => one(B, R)), ea: chips.map(R => edge(A, R)), eb: chips.map(R => edge(B, R)), n, dark: dark / (n || 1) * 100 };
};
// 背景を 1 枚で止める: 描くのをやめるだけでは、画面の合成し直しで、止めた絵が変わることがある（2 回目の実行で、背景だけが全体に暗くなった）。描いた絵を写し、同じ場所へ置く
const STILL = async () => {
  const g = window.__app.game, c = g.r.gl.canvas; g._render = window.__r0; g._render(1 / 60, {}); const u = c.toDataURL('image/png'); g._render = () => {};
  const im = new Image(), q = getComputedStyle(c); im.id = '__still'; im.src = u; im.style.cssText = `position:absolute;left:${c.offsetLeft}px;top:${c.offsetTop}px;width:${c.offsetWidth}px;height:${c.offsetHeight}px;transform:${q.transform};transform-origin:${q.transformOrigin};z-index:${q.zIndex};pointer-events:none`;
  await im.decode(); c.parentNode.insertBefore(im, c.nextSibling);
};
const LUM = async (s) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return n / 4096; };

export default async function run() {
  const { check, attempt, done } = suite('25m', '選ぶ円の見た目を、ふだんの HUD とそろえる（画面）');
  fs.mkdirSync(dir, { recursive: true }); const env = await launch(['--disable-gpu-compositing']), rows = [];
  try {
    for (const [name, w, h, ins, orient] of SIZES) await attempt(name, async () => {
      const { page, logs, ctx } = await openPage(env, 'dist/claude/preview.html', { w, h, touch: true, mobile: true, init: INIT }); await waitTitle(page, 240000);
      await page.evaluate(([ins, o]) => { window.__testInsets = ins; window.__testOrient = o; window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'medium', team: 0 }); }, [ins, orient]);
      await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 240000 }); await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05, null, { timeout: 120000 }); const { tapAt, center, touch } = await touchControls(page); await tapAt(await center('#hud .dps-go'), 70);
      await page.waitForFunction(() => window.__app.game.p.alive, null, { timeout: 180000 }); await delay(2000);
      await page.evaluate(() => { const g = window.__app.game, p = g.p; window.__app.stage.layout(); window.__app.hud.layout(); const keep = p.inv.gear.filter(q => q.id === 'bandage'); p.inv.gear = [...keep, { id: 'frag', n: 2 }, { id: 'impact', n: 1 }, { id: 'smoke', n: 2 }, { id: 'flash', n: 0 }, { id: 'ammobig', n: 1 }, { id: 'atmine', n: 2 }]; p.inv.long = 'rpg'; p.inv.rpg = { in: 1, n: 2 }; g.gadSel = g.nadeSel = null; g._fixSlots(); g._hud(0); for (const a of g.S.actors) if (a !== p) { a.ai = null; a.alive = false; a.dead = true; a.x = -500; } window.__r0 = g._render; });
      // 4 つの背景: 屋外（前）・空・地面・屋根の下のいちばん暗い所。絵は 1 枚で止める
      const shot = async () => (await page.screenshot()).toString('base64'), home = await page.evaluate(() => { const g = window.__app.game, p = g.p; return [p.x, p.y, p.z, g.yaw]; });
      const hold = async ([x, y, z, yaw], pitch) => { let a; for (let t = 0; t < 5; t++) { await page.evaluate(([x, y, z, yaw, pitch]) => { const g = window.__app.game; const o = document.getElementById('__still'); if (o) o.remove(); g._render = window.__r0; Object.assign(g.p, { x, y, z, vx: 0, vy: 0, vz: 0, hp: 100 }); g.yaw = yaw; g.pitch = pitch; }, [x, y, z, yaw, pitch]); await delay(800); await page.evaluate(STILL); await delay(200); a = await shot(); if (await page.evaluate(LUM, a) > 20) break; } return a; };
      const rooms = await page.evaluate(() => { const g = window.__app.game, w = g.w || g.G.w, R = []; for (const b of w.boxes) { if (b.x1 - b.x0 < 5 || b.z1 - b.z0 < 5 || b.y1 - b.y0 > 0.6) continue; const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2; R.push([x, b.y0 - 2.6, z]); } const n = Math.max(1, Math.floor(R.length / 8)); return R.filter((q, i) => i % n === 0).slice(0, 8); });
      let room = null, low = 1e9; for (const q of rooms) { const l = await page.evaluate(LUM, await hold([...q, 2.4], -0.05)); if (l < low) { low = l; room = [...q, 2.4]; } }
      for (const [bg, at, pitch] of [['屋外', home, 0], ['暗い室内', room, -0.05], ['空', home, 0.75], ['地面', home, -0.75]]) {
        const a = await hold(at, pitch), lum = await page.evaluate(LUM, a);
        for (const [label, btn, dv, pics] of WHEELS) {
          const c = await center(`#hud [data-btn="${btn}"]`); if (!c) throw new Error('ボタンがない ' + btn);
          const u = await page.evaluate(TURN, dv), held = () => page.evaluate(() => { const g = window.__app.game; return [g.nadeSel, g.gadSel, g.p.ws.slot, g.p.ws.gear, !!g.app.input.radial, document.querySelectorAll('#hud .hb.under').length].join(); }), h0 = await held(), to = { x: c.x + u[0] * 56, y: c.y + u[1] * 56 };
          const go = async (p, q) => { for (let k = 1; k <= 4; k++) { await touch('touchMove', [{ x: p.x + (q.x - p.x) * k / 4, y: p.y + (q.y - p.y) * k / 4, id: 31 }]); await delay(30); } await delay(350); };
          await touch('touchStart', [{ x: c.x, y: c.y, id: 31 }]); await delay(60); await go(c, to); const S = await page.evaluate(READ); if (!S) { await touch('touchEnd', []); throw new Error('円が開かない ' + label); }
          const on = await page.screenshot(); fs.writeFileSync(path.join(dir, `${name}-${bg}-${label}.png`), on);
          // 指をボタンへ戻す（何も選んでいない）→ 同じ札の、選ぶ前の明るさ
          await go(to, c); const N = await page.evaluate(READ), off = await shot(); await touch('touchEnd', []); await delay(150);
          const i = S.ri.findIndex(q => q.sel), R = S.ri.map(q => q.rect), P = await page.evaluate(PIX, [off, on.toString('base64'), R, S.skip, S.ring]), D = await page.evaluate(PIX, [a, on.toString('base64'), [...R, ...S.pk.map(q => q.rect)], S.skip, S.ring]);
          rows.push({ at: `${name}・${bg}・${label}`, bg, lum, pics, S, N, i, from: P.a[i], to: P.b[i], line: [P.ea[i], P.eb[i]], rest: P.b.filter((_, k) => k !== i && !S.ri[k].dis), dark: D.dark, n: D.n, same: h0 === await held(), finger: to, size: [w, h] });
        }
      }
      const err = logs.filter(l => l.startsWith('pageerror')); if (err.length) check(`${name}: 画面の誤りがない`, false, err.slice(0, 2).join(' ')); await ctx.close();
    });
    const n = rows.length, sel = rows.map(r => ({ at: r.at, ...r.S.ri[r.i], from: r.from, to: r.to, line2: r.line })), chips = rows.flatMap(r => [...r.S.ri, ...r.S.pk].map(q => ({ at: `${r.at} ${q.name}`, ...q, wpn: r.S.wpn, cur: r.S.cur }))), worst = (L, f) => L.reduce((m, q) => !m || f(q) < f(m) ? q : m, null);
    check('4 つの背景・5 通りの円・2 つの向きで開き、どれも 1 つだけ選ばれる', n === 40 && rows.every(r => r.i >= 0 && r.S.ri.filter(q => q.sel).length === 1 && r.N.ri.every(q => !q.sel)), `${n}通り・背景の明るさ ${[...new Set(rows.map(r => r.bg))].map(b => b + ' ' + f0(rows.find(r => r.bg === b).lum)).join('・')}`);
    const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number), nose = chips.filter(q => q.glow !== 'none' || q.filter !== 'none');
    check('光る影・光らせる効果が、どの札にもない', chips.length > 150 && !nose.length, nose.length ? nose[0].at + ' ' + nose[0].glow : `${chips.length}枚`);
    check('札の面・角丸・線の太さは、ふだんの武器の枠と同じ。線の色も、選んでいない札は同じ', chips.every(q => q.face === q.wpn.face && q.r === q.wpn.r && Math.abs(q.lw - q.wpn.lw) < 0.3 && (q.sel || q.line === q.wpn.line)) && chips.every(q => rgb(q.face)[3] < 0.9), `面 ${chips[0].wpn.face}・角丸 ${chips[0].wpn.r}・線 ${chips[0].wpn.lw} ${chips[0].wpn.line}`);
    check('選んでいる札に重ねる色は、持っている武器の枠の面と同じ 1 色だけ', sel.every((q, k) => { const c = rgb(rows[k].S.cur.face).join(), s = [...new Set((q.img.match(/rgba?\([^)]*\)/g) || []).map(v => rgb(v).join()))]; return s.length === 1 && s[0] === c; }), sel[0].img + ' ／ 武器の枠 ' + rows[0].S.cur.face);
    const up = sel.map(q => ({ ...q, d: q.to - q.from })), lo = worst(up, q => q.d), hi = worst(up, q => -q.d);
    check('選ぶと、面が少しだけ明るくなる（同じ札の前後で、255 のうち 10〜60）。どの背景でも', up.length === 40 && lo.d >= 10 && hi.d <= 60, `いちばん小さい ${f0(lo.d)}（${lo.at} ${f0(lo.from)}→${f0(lo.to)}）・大きい ${f0(hi.d)}（${hi.at}）`);
    const far = (q) => Math.hypot(...q.line2[0].map((v, i) => v - q.line2[1][i])), ln = worst(up, far);
    check('選ぶと、枠の色も変わる（細い線のまま）', up.every(q => far(q) >= 12 && q.lw <= 1.5), `色の違い いちばん小さくて ${f0(far(ln))}（${ln.at}）`);
    const hot = worst(up, q => -q.to); check('選んでいる札も、光って見えるほど明るくない（明るい空の前でも、255 のうち 170 まで）', hot.to <= 170, `いちばん明るい ${f0(hot.to)}（${hot.at}）`);
    const big = rows.filter(r => r.pics).map(r => ({ at: r.at, k: r.S.ri[r.i].icon / r.N.ri[r.i].icon })), sz = rows.map(r => { const a = r.S.ri[r.i].rect, b = r.N.ri[r.i].rect; return Math.max(...a.map((v, i) => Math.abs(v - b[i]))); }); check('選んでも、絵も札も大きくならない・動かない', big.length === 24 && big.every(q => q.k < 1.06) && Math.max(...sz) < 0.6, `絵の倍率 最大 ${Math.max(...big.map(q => q.k)).toFixed(2)}・札のずれ 最大 ${Math.max(...sz).toFixed(1)} 点`);
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, Y = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]), con = (c, g) => (Math.max(Y(rgb(c)), lin(g)) + 0.05) / (Math.min(Y(rgb(c)), lin(g)) + 0.05), txt = rows.flatMap(r => [{ at: r.at, c: con(r.S.ri[r.i].color, r.to) }, ...r.rest.map(g => ({ at: r.at + '（選んでいない札）', c: con('rgb(255,255,255)', g) }))]), tl = worst(txt, q => q.c);
    check('字と面の明るさの比は、どの背景でも 3 倍より大きい（字には、ふだんの HUD と同じ影も付く）', txt.length > 100 && tl.c >= 3, `いちばん小さい ${f1(tl.c)} 倍（${tl.at}）`);
    check('円のまん中に、字が出ない（見出しも、代わりの説明も。01-02 03:57）', rows.every(r => r.S.mid === '' && r.N.mid === ''), rows.filter(r => r.S.mid || r.N.mid).slice(0, 2).map(r => `${r.at} ${r.S.mid}`).join() || `${rows.length}通り`);
    const dk = worst(rows, r => -r.dark); check('札とボタンの外は、暗くならない（暗くなった点は 1% まで）', rows.every(r => r.n > 5000 && r.dark <= 1), `いちばん多くて ${f1(dk.dark)}%（${dk.at}）`);
    const P = rows.filter(r => r.pics), gap = (r) => { const [x0, y0, x1, y1] = r.S.pk[0] ? r.S.pk[0].rect : [0, 0, 0, 0], { x, y } = r.finger; return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); }, near = worst(P, gap);
    check('投げ物と道具は、名前と、その物だけの絵の両方が出る。選んでいる物の大きい札は、指（半径 22 点）に隠れず、画面の中', P.every(r => r.S.ri.every(q => q.name && q.pic && q.icon >= 15) && new Set(r.S.ri.map(q => q.pic)).size === r.S.ri.length && r.S.pk.length === 1 && r.S.pk[0].name === r.S.ri[r.i].name && gap(r) >= 22 && r.S.pk[0].rect[0] >= 0 && r.S.pk[0].rect[1] >= 0 && r.S.pk[0].rect[2] <= r.size[0] && r.S.pk[0].rect[3] <= r.size[1]), near ? `指からいちばん近い ${f0(gap(near))}点（${near.at}）` : '');
    check('ボタンへ戻して離すと、何も選ばずに閉じ、下のボタンの絵の濃さも元に戻る', rows.every(r => r.same), `${n}回`);
  } finally { await env.close(); }
  return done();
}
