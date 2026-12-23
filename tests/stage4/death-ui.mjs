// 作業6.3: 倒された時の表示。名前と武器だけ・2 秒・触れたら消える・ダウンも死亡も同じ・視点は動かさない・死んだ後は自分の倒れた場所を上から。先に node tools/build.mjs
//   node tests/stage4.mjs 6.3u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

export default async function () {
  const { check, attempt, done } = suite('6.3u', '倒された時の表示（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/6.3u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const env = await launch();
  try {
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, dpr: 2, touch: true, mobile: true, init: INIT });
    await waitTitle(page);
    const { tapAt, center, touch } = await touchControls(page), shot = (n) => page.screenshot({ path: path.join(dir, n + '.png') });
    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'small', team: 0 }); });
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await tapAt(await center('#hud .dps-c[data-sub="assault"]'), 74); await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready'; }, null, { timeout: 90000 });
    await page.evaluate(async () => {
      const g = window.__app.game, { S, p } = g; g._raw = g.frame.bind(g); g.frame = () => {};
      for (const a of S.actors) if (a !== p) { a.ai = null; if (a.team !== p.team) a.x += 260; } p.spawnProt = 0;
      const foe = window.__foe = S.actors.find(a => a.team !== p.team && a.alive); foe.name = '敵<b>1';
      window.__run = (n, each) => { for (let i = 0; i < n; i++) { if (each) each(i); g._raw(1 / 60); } };
      // 新しい命: その場で立て直す（出撃の手順は通さない）
      window.__live = () => { Object.assign(p, { alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, hp: 100, bleed: 0, swim: 0, stateT: 0, st: 0, act: null, veh: null, deployed: true, lastHit: null, dmgBy: {}, vx: 0, vy: 0, vz: 0 }); p.x = window.__home[0]; p.y = window.__home[1]; p.z = window.__home[2]; g.dead = false; g._kb = null; g.kiaT = -99; S.m.respawn.length = 0; if (S.m.scd) delete S.m.scd[p.id]; S.blasts.length = 0; g.yaw = p.yaw; g.pitch = 0; window.__run(3); };
      window.__home = [p.x, p.y, p.z];
      window.__view = () => { g._hud(0); const e = document.querySelector('#hud .hud-downw'), r = e.getBoundingClientRect(), on = getComputedStyle(e).display !== 'none', vis = (q) => [...document.querySelectorAll('#hud ' + q)].filter(x => x.offsetWidth && getComputedStyle(x).visibility !== 'hidden' && getComputedStyle(x).display !== 'none'); const over = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1; return { on, text: on ? e.innerText.replace(/\s+/g, ' ').trim() : '', b: on ? [...e.querySelectorAll('b')].map(x => [x.textContent, x.className]) : [], svg: on ? e.querySelectorAll('svg').length : 0, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && (innerHeight > innerWidth || r.top >= innerHeight / 2), hit: on ? ['.hud-downp.on', '.hud-giveup.on', '.hud-vitals', '.hb'].flatMap(q => vis(q).filter(x => over(r, x.getBoundingClientRect())).map(x => x.dataset.btn || x.className)) : [], banner: (document.querySelector('#hud .hud-banner') || {}).innerText || '', btns: vis('.hb').map(x => x.dataset.btn), yaw: g.yaw, pitch: g.pitch, cam: g.cam && { x: g.cam.x, y: g.cam.y, z: g.cam.z, yaw: g.cam.yaw, pitch: g.cam.pitch }, p: { alive: p.alive, down: p.down } }; };
      await document.fonts.ready;
    });
    // 当て方: 本物の弾を胴のすぐ前から撃ち込むか、本物の爆発を置く。cnt: 3 なら 4 回目なので、ダウンせずに死ぬ
    await page.evaluate(() => {
      const g = window.__app.game, { S, p } = g, foe = window.__foe;
      window.__kill = (o = {}) => { p.hp = o.hp ?? 5; if (o.cnt != null) p.dbnoCount = o.cnt; const ys = 1.15, src = o.wid || 'akm'; if (o.blast) S.blasts.push({ x: p.x + 0.8, y: p.y + 0.4, z: p.z, r: 8, dmg: 300, fall: 0.7, kind: o.blast.kind, src: o.blast.src, mk: o.blast.mk, by: o.self ? p.id : foe.id, t: 0 }); else { const B = S.bullets || (S.bullets = []); const tpl = window.__tpl; B.push({ ...JSON.parse(JSON.stringify(tpl)), wid: src, owner: o.none ? -1 : foe.id, team: foe.team, x: p.x, y: p.y + ys, z: p.z - 1.2, vx: 0, vy: 0, vz: 700, px: undefined }); } };
    });
    // 弾の形は、自分が実際に 1 発撃って取る
    const tpl = await page.evaluate(() => { const g = window.__app.game, { S, p } = g; p.inv.w[0].ch = 1; p.inv.w[0].mag = 20; window.__app.input.hold.add('fire'); let b = null; for (let i = 0; i < 30 && !b; i++) { g._raw(1 / 60); b = (S.bullets || []).find(q => q.owner === p.id); } window.__app.input.hold.delete('fire'); if (b) window.__tpl = JSON.parse(JSON.stringify(b)); for (let i = 0; i < 30; i++) g._raw(1 / 60); return b ? Object.keys(b) : null; });
    check('試験の準備: 本物の弾の形を取った', !!tpl, tpl);
    const go = (o, frames = 6) => page.evaluate(([o, n]) => { window.__live(); window.__kill(o); window.__run(n); return window.__view(); }, [o, frames]);

    await attempt('ダウン', async () => {
      const a = await go({}); await page.evaluate(() => window.__run(20)); await shot('ダウン'); check('撃たれてダウン: 相手の名前（敵の色）・武器の絵と名前だけが、画面の下に出る。ほかの表示と重ならない', a.p.down && a.on && a.b.length === 1 && a.b[0][0] === '敵<b>1' && a.b[0][1] === 'enemy' && a.svg === 1 && /AKM|AK/.test(a.text) && !/倒された|武器/.test(a.text) && a.inside && !a.hit.length, a);
      const y0 = [a.yaw, a.pitch]; const t = await page.evaluate(() => { const L = []; for (const n of [80, 20, 20]) { window.__run(n); L.push(window.__view().on); } window.__run(240); const v = window.__view(); return { L, yaw: v.yaw, pitch: v.pitch, on: v.on }; });
      check('2 秒で消える', t.L[0] === true && t.L[2] === false && !t.on, t.L); check('倒れている間、視点は自分のまま（相手の方へ勝手に向かない。5 秒）', Math.abs(t.yaw - y0[0]) < 1e-6 && Math.abs(t.pitch - y0[1]) < 1e-6, [y0, t.yaw, t.pitch]);
      await go({}, 10); await tapAt({ x: 560, y: 120 }, 41); const e0 = await page.evaluate(() => { window.__run(2); return window.__view().on; }); await page.evaluate(() => window.__run(20)); const e1 = await page.evaluate(() => window.__view().on); await tapAt({ x: 560, y: 120 }, 42); const e2 = await page.evaluate(() => { window.__run(2); return window.__view().on; });
      check('触れたら消える。倒れた直後（0.4 秒まで）に触れた分は、撃ち合いの指なので消さない', e0 && e1 && !e2, [e0, e1, e2]);
      await touch('touchStart', [{ x: 600, y: 200, id: 43 }]); await page.waitForTimeout(50); const h = await go({}, 40); await touch('touchEnd', []); check('倒れる前から触れていた指では消えない', h.on, h.on);
      const r = await page.evaluate(() => { window.__live(); window.__kill({}); window.__run(5); const g = window.__app.game; g._events([{ e: 'revive', id: g.p.id, by: -1 }]); return window.__view().on; }); check('起こしてもらうと消える', !r);
    });

    await attempt('死亡', async () => {
      const a = await go({ cnt: 3 }, 6); const b0 = await page.evaluate(() => { const g = window.__app.game; return { bx: g.p.x, by: g.p.y, bz: g.p.z }; }); await page.evaluate(() => window.__run(50)); const v = await page.evaluate(() => window.__view()); await shot('死亡');
      check('ダウンせずに死亡: ダウンと同じ形で出る。「KIA」の下に同じ事を二重に書かない', !a.p.alive && a.on && a.svg === 1 && a.b[0][1] === 'enemy' && /KIA/.test(a.banner) && !/敵/.test(a.banner), a);
      const d = Math.hypot(v.cam.x - b0.bx, v.cam.z - b0.bz), up = v.cam.y - b0.by, face = Math.atan2(b0.bx - v.cam.x, b0.bz - v.cam.z); check('死んだ後の視点は、自分の倒れた場所を少し上の後ろから見下ろす（味方の背中ではない）', d > 0.5 && d < 4 && up > 1.8 && up < 5 && v.cam.pitch < -0.6 && Math.abs(Math.atan2(Math.sin(face - v.cam.yaw), Math.cos(face - v.cam.yaw))) < 0.05, { d: +d.toFixed(2), up: +up.toFixed(2), pitch: +v.cam.pitch.toFixed(2) });
      check('押しても何も起きないボタンは隠し、一時停止は残す', v.btns.every(b => b === 'pause') && v.btns.length === 1, v.btns);
      const mv = await page.evaluate(() => { window.__live(); window.__kill({ cnt: 3 }); const L = []; for (let i = 0; i < 60; i++) { window.__run(1); const c = window.__app.game.cam; L.push([c.x, c.y, c.z]); } let m = 0; for (let i = 1; i < L.length; i++) m = Math.max(m, Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1], L[i][2] - L[i - 1][2])); return m; }); check('目の位置から、とばずに上がる（1 こまの動き 0.4m まで）', mv < 0.4, mv.toFixed(2) + 'm');
      const dep = await page.evaluate(() => { let n = 0; const g = window.__app.game; while (!g.hud.deployOn && n < 200) { window.__run(1); n++; } return n; }); check('出撃の画面が出るまでの時間は変わらない（死んでから 1.8 秒）', Math.abs(dep + 60 - 108) <= 3, ((dep + 60) / 60).toFixed(2) + '秒');
    });

    await attempt('いろいろな倒され方', async () => {
      const rows = [], T = [['破片手榴弾', { blast: { kind: 'frag', src: 'frag' } }, /破片/, 1, true], ['衝撃手榴弾', { blast: { kind: 'frag', src: 'impact' } }, /衝撃/, 1, true], ['RPG', { blast: { kind: 'rpg' } }, /RPG-7/, 1, true], ['C4', { blast: { kind: 'c4' } }, /C4/, 1, true], ['クレイモア', { blast: { kind: 'mine', mk: 'clay' } }, /クレイモア/, 1, true], ['対戦車地雷', { blast: { kind: 'atmine', mk: 'atmine' } }, /対戦車地雷/, 1, true], ['爆撃', { blast: { kind: 'bomb' } }, /爆撃/, 0, true], ['戦車砲', { blast: { kind: 'he105', src: 'm68' } }, /105|M68/i, 1, true], ['機関砲', { blast: { kind: 'he25', src: 'm242' } }, /M242/, 1, true], ['車の爆発', { blast: { kind: 'veh' } }, /車の爆発/, 0, true], ['狙撃銃', { wid: 'at308', part: 'head' }, /./, 1, true], ['散弾銃', { wid: 'm590' }, /./, 1, true], ['自分の手榴弾', { blast: { kind: 'frag', src: 'frag' }, self: true }, /^自分 .*破片/, 1, false]];
      for (const [n, o, re, svg, foe] of T) { const v = await go(o, 5); rows.push([n, v.on && re.test(v.text) && v.svg === svg && (foe ? v.b[0] && v.b[0][1] === 'enemy' : v.b[0] && v.b[0][0] === '自分'), v.text]); }
      const X = await page.evaluate(() => { const g = window.__app.game, p = g.p, out = {}; const f = (n, e) => { window.__live(); g._events([{ id: p.id, part: '', as: [], ...e }]); const v = window.__view(); out[n] = [v.on, v.text, v.svg]; }; const foe = window.__foe.id; f('落下', { e: 'kill', by: -1, kind: 'fall' }); f('範囲の外', { e: 'kill', by: -1, kind: 'oob' }); f('溺死', { e: 'kill', by: -1, kind: 'drown' }); f('車にはねられた', { e: 'down', by: foe, kind: 'veh', src: 'veh:humvee' }); f('失血', { e: 'kill', by: foe, kind: 'bleed', src: 'mp5' }); f('出撃し直し', { e: 'kill', by: -1, kind: 'redeploy' }); return out; });
      check('投げ物・地雷・砲・爆撃・車・自分の爆発も、何で倒されたかが分かる', rows.every(r => r[1]), rows.map(r => `${r[0]}${r[1] ? '' : '×'}「${r[2]}」`).join('・'));
      check('相手がいない時は理由だけ（落下・範囲の外・溺死）。車は車の名前、失血は元の武器。自分で出撃し直した時は出さない', X.落下[0] && /^落下$/.test(X.落下[1]) && /^範囲の外$/.test(X.範囲の外[1]) && /^溺死$/.test(X.溺死[1]) && /LUV/.test(X.車にはねられた[1]) && X.車にはねられた[2] === 1 && /RS-9/.test(X.失血[1]) && !X.出撃し直し[0], X);
      // 撃った後で持ち替えていても、当たった銃の名前
      const sw = await page.evaluate(() => { window.__live(); const foe = window.__foe, s0 = foe.ws.slot; foe.ws.slot = 1; window.__kill({ wid: 'akm' }); window.__run(5); const v = window.__view(); foe.ws.slot = s0; const f = document.querySelector('#hud .hud-feed .fi'); return [v.text, f ? f.innerText : '']; }); check('撃った後で相手が持ち替えていても、当たった銃の名前が出る', /AKM|AK/.test(sw[0]), sw);
    });

    await attempt('小さい画面・縦', async () => {
      const L = []; for (const [w, h] of [[568, 320], [390, 844], [932, 430], [1280, 720]]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(([w, h]) => { window.__testInsets = w > h ? { l: 47, r: 47, b: 21 } : { t: 47, b: 34 }; window.__testOrient = w > h ? 90 : 0; window.__app.stage.layout(); }, [w, h]); await page.waitForTimeout(250); await page.evaluate(() => { window.__foe.name = 'とても長い名前のプレイヤー12345'; }); const d = await go({ wid: 'at308' }, 8); if (w < 600) await shot(`ダウン-${w}`); const k = await go({ cnt: 3, wid: 'm249' }, 8); L.push([w + '×' + h, d.on && d.inside && !d.hit.length && k.on && k.inside, d.hit]); }
      check('568×320・縦・大きい画面でも、画面の中に収まり、倒れた時の帯や GIVE UP と重ならない', L.every(q => q[1]), L);
    });
    const err = logs.filter(l => /pageerror/.test(l)); check('画面の誤りなし', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
