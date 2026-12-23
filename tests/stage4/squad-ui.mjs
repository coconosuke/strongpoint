// 作業2の画面: 5つの兵科・分隊長の印・双眼鏡の選び方・役職がなくなった時のボタン。先に node tools/build.mjs
//   node tests/stage4.mjs 2u
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, touchControls, INIT, ROOT } from '../lib/browser.mjs';

const SAVES = path.resolve(import.meta.dirname, '../baselines/S4-0.1.134/saves.json');

export default async function () {
  const { check, attempt, done } = suite('2u', '5兵科と分隊長の役職（画面）');
  const dir = path.join(ROOT, 'test-results/stage4/2u'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const { samples, prefix } = JSON.parse(fs.readFileSync(SAVES, 'utf8'));
  const old = samples.find(s => s.id === 'leader-scarh').keys;
  const env = await launch();
  try {
    // 前の版で分隊長（SCAR-H）を使っていた人の保存で開く
    const init = `try { if (!localStorage.getItem('${prefix}profile')) { localStorage.setItem('${prefix}profile', ${JSON.stringify(old[prefix + 'profile'])}); } } catch (e) {}` + INIT;
    const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, touch: true, mobile: true, init });
    await waitTitle(page);
    const shot = (n) => page.screenshot({ path: path.join(dir, n + '.png') });
    const { tapAt, center } = await touchControls(page);

    await attempt('LOADOUT', async () => {
      const at = '.screen.warlo.on ', tap = async (q) => { const e = page.locator(q).first(); await e.scrollIntoViewIfNeeded(); await e.tap(); await page.waitForTimeout(150); };
      await tap('.screen.title.on [data-a="lo"]');
      const tabs = await page.evaluate(q => [...document.querySelectorAll(q + '[data-a="cls"]')].map(b => [b.dataset.v, b.textContent, b.classList.contains('on'), b.scrollWidth <= b.clientWidth + 1]), at);
      check('LOADOUT の兵科は5つ・突撃が選ばれている・名前が切れない', tabs.length === 5 && !tabs.some(t => t[0] === 'leader') && tabs.find(t => t[2])[0] === 'assault' && tabs.every(t => t[3]), tabs.map(t => t[1] + (t[2] ? '*' : '')).join(' '));
      await shot('LOADOUT-突撃');
      await tap(at + '[data-a="cls"][data-v="recon"]'); await tap(at + '[data-btn="dattf"][data-sub="gun"]'); await tap(at + '[data-btn="dgunr"][data-sub="scarh"]');
      const W = await page.evaluate(() => { const w = window.__app.profile.war; return { cls: w.cls, recon: w.guns.recon, old: w.guns.leader, att: w.att.scarh }; });
      const sight = await page.evaluate(q => [...document.querySelectorAll(q + '[data-btn="dattf"]')].map(e => e.textContent), at);
      check('偵察で SCAR-H を選べて、前に付けた付属品がそのまま付く', W.cls === 'recon' && W.recon === 'scarh' && W.old === 'scarh' && W.att.sight === 'lpvo' && W.att.grip === 'angled', JSON.stringify(W) + ' ' + sight.slice(0, 3).join('／'));
      await page.waitForTimeout(500); await shot('LOADOUT-偵察');
    });

    await page.evaluate(() => { window.__app._seed = () => 7; window.__app.startWar({ wmode: 'conquest', size: 'small', team: 0 }); });
    await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 180000 });
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('#fade')).opacity < 0.05);
    await attempt('出撃の画面', async () => {
      const seen = async () => page.evaluate(() => {
        const box = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
        const cls = [...document.querySelectorAll('#hud .dps-c')], sq = document.querySelector('#hud .dps-sq'), rows = [...document.querySelectorAll('#hud .dps-m')];
        const marks = rows.map((m, i) => { const e = m.querySelector('.ldm'); if (!e) return null; const a = box(e), c = box(e.nextElementSibling), row = box(m), name = box(m.querySelector('span')); return { i, inRow: a.t >= row.t - 1 && c.b <= row.b + 1, apart: a.b <= c.t + 1.5 && c.r <= name.l + 0.5, w: a.r - a.l }; }).filter(Boolean);
        return { n: cls.length, on: (document.querySelector('#hud .dps-c.on') || {}).dataset?.sub, cut: cls.filter(b => { const s = b.querySelector('span'), a = box(b), c = box(s); return getComputedStyle(s).display !== 'none' && (c.l < a.l || c.r > a.r); }).map(b => b.dataset.sub), shown: !!sq && getComputedStyle(sq).display !== 'none', rows: rows.length, marks };
      });
      for (const [w, h] of [[844, 390], [568, 320], [1280, 720]]) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900);
        const s = await seen();
        check(`${w}×${h}: 兵科の札が5つ・文字が切れない・分隊長の印は分隊の1人目だけ`, s.n === 5 && s.on === 'recon' && !s.cut.length && s.marks.length === 1 && s.marks[0].i === 0 && (!s.shown || s.marks[0].inRow && s.marks[0].apart), s);
        await shot(`出撃-${w}`);
      }
      await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(600);
      await tapAt(await center('#hud .dps-c[data-sub="assault"]'), 71); await page.waitForTimeout(400);
      await tapAt(await center('#hud .dps-lo'), 72); await page.waitForTimeout(700); await shot('出撃-LOADOUT');
      await tapAt(await center('#hud .dps-lo'), 73); await page.waitForTimeout(400);
    });

    await tapAt(await center('#hud .dps-p[data-sub="hq"]'), 75); await tapAt(await center('#hud .dps-go'), 76);
    await page.waitForFunction(() => { const g = window.__app.game; return g.p.alive && g.p.ws.st === 'ready' && document.querySelector('#hud [data-btn="call"]').offsetWidth > 0; }, null, { timeout: 90000 });
    // ここから先は試合の時間を止めて、状態を入れて画面を見る
    await page.evaluate(() => { window.__app.game.frame = () => {}; return document.fonts.ready.then(() => true); });

    await attempt('双眼鏡', async () => {
      const r = await page.evaluate(() => {
        const g = window.__app.game, { p, S } = g, L = S.m.lead[p.team + ':' + p.squad], keep = { gear: p.inv.gear, sel: g.gadSel }, out = [];
        const kit = { assault: 'ammosmall', medic: 'medkit', engineer: 'repair', support: 'ammobig', recon: null };
        const dir = g._slotIds('gad').indexOf('tool');
        // 道具の円を開いて、兵科の道具の方向に出ている物を見る・選ぶ
        const open = () => { g._slotMenu('gad', null, 300, 200); const it = g.app.input.radial.items[dir]; return { it, n: g.app.input.radial.items.length }; };
        for (const [cls, id] of Object.entries(kit)) for (const lead of [true, false]) {
          L.id = lead ? p.id : -1;
          const own = (id ? [{ id, n: 2, n0: 2 }] : []).concat(lead || cls === 'recon' ? [{ id: 'binoc', n: 1, n0: 1 }] : [], [{ id: 'c4', n: 4, n0: 4 }]);
          p.inv.gear = own; g.gadSel = null; g._fixSlots(); g.acts = g.acts || [];
          const seq = [g.gadSel];
          for (let k = 0; k < 3; k++) { const o = open(); if (o.n !== 4) seq.push('円の数 ' + o.n); if (o.it && !o.it.disabled) o.it.go(); g.app.input.closeRadial(); seq.push(g.gadSel); }
          // C4 を選んだ後は、兵科の道具から。使い切っていれば双眼鏡
          g.gadSel = 'c4'; const back = (open().it || {}).label; g.app.input.closeRadial();
          if (id) p.inv.gear.find(q => q.id === id).n = 0; const empty = open().it; g.app.input.closeRadial();
          out.push({ cls, lead, seq: seq.join('>'), back, empty: empty && empty.label + (empty.disabled ? '×' : '') });
        }
        L.id = p.id; p.inv.gear = keep.gear; g.gadSel = keep.sel; g.acts.length = 0;
        return out;
      });
      const T = { ammosmall: '弾薬箱', medkit: '医療キット', repair: 'リペアツール', ammobig: '重い弾薬箱' };
      const kit = { assault: 'ammosmall', medic: 'medkit', engineer: 'repair', support: 'ammobig', recon: null };
      const bad = r.filter(q => { const id = kit[q.cls], two = id && q.lead; const want = !id ? 'binoc>binoc>binoc>binoc' : two ? `${id}>binoc>${id}>binoc` : `${id}>${id}>${id}>${id}`;
        return q.seq !== want || (id && q.back === '双眼鏡') || (two ? q.empty !== '双眼鏡' : id ? !/×$/.test(q.empty) : q.empty !== '双眼鏡'); });
      check('道具の同じ方向を選び直すと、兵科の道具と双眼鏡が入れ替わる（方向は4つのまま・使い切った道具は飛ばす・分隊長でなければ双眼鏡は出ない）', r.length === 10 && !bad.length, (bad.length ? bad : r).map(q => `${q.cls}${q.lead ? '長' : ''} ${q.seq} ${q.back}/${q.empty}`).join('・'));
      void T;
    });

    await attempt('役職がなくなった時', async () => {
      const st = () => page.evaluate(() => {
        const g = window.__app.game; g._hud(0); const vis = q => { const e = document.querySelector('#hud ' + q); return !!e && e.offsetWidth > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.classList.contains('na'); };
        const rows = [...document.querySelectorAll('#hud .hud-squad .sq')];
        return { call: vis('[data-btn="call"]'), rally: vis('[data-btn="rally"]'), pts: (document.querySelector('#hud .sqp.on b') || {}).textContent, rows: rows.length, mark: rows.map((e, i) => e.querySelector('.ldm') ? i : -1).filter(i => i >= 0) };
      });
      await page.evaluate(() => { const g = window.__app.game; g.app.settings.squadList = true; g.S.m.sqp = { ...(g.S.m.sqp || {}), [g.p.team + ':' + g.p.squad]: 350 }; });
      const a = await st(); await shot('戦闘-分隊長');
      await page.evaluate(() => { const { S, p } = window.__app.game, L = S.m.lead[p.team + ':' + p.squad]; L.id = S.actors.find(b => b.team === p.team && b.squad === p.squad && b.sqIdx === 2).id; L.gen++; });
      const b = await st(); await shot('戦闘-分隊員');
      await page.evaluate(() => { const { S, p } = window.__app.game, L = S.m.lead[p.team + ':' + p.squad]; L.id = p.id; L.gen++; });
      const c = await st();
      check('役職がなくなると要請とビーコンのボタンが消え、分隊の一覧の印が新しい分隊長へ移る。分隊ポイントは出たまま。戻ると元に戻る', a.call && a.rally && a.pts === '350' && a.rows === 7 && !a.mark.length && !b.call && !b.rally && b.pts === '350' && b.mark.length === 1 && b.mark[0] === 1 && c.call && c.rally && !c.mark.length, { a, b, c });
    });

    const err = logs.filter(l => /pageerror/.test(l));
    check('画面の誤りなし', !err.length, err.slice(0, 3).join(' | '));
  } finally { await env.close(); }
  return done();
}
