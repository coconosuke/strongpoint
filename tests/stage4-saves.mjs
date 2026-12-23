// 第4段階の移行試験で使う保存見本。旧版の画面を実際に押して作る（装備の保存値を手で書かない）。
//   node tests/stage4-saves.mjs --root <ビルド済みの旧版の作業ツリー> --out tests/baselines/S4-0.1.134/saves.json
// HUDの位置だけは編集画面の試験（T22）と重なるので、起動前の保存値として与える。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, openPage, waitTitle, ROOT } from './lib/browser.mjs';
import { startServer } from '../tools/server.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const root = path.resolve(arg('--root', ROOT)), out = path.resolve(arg('--out', path.join(ROOT, 'test-results/stage4-saves.json')));
const { VERSION, COMPAT } = await import(pathToFileURL(path.join(root, 'src/engine/data/version.js')).href);
const { exportHud } = await import(pathToFileURL(path.join(root, 'src/ui/hudcode.js')).href);
const { loadSettings } = await import(pathToFileURL(path.join(root, 'src/app/settings.js')).href);

const light = { quality: 'low', fps: 30 };
const hud = { rally: { x: 300, y: 60, s: 1.2 }, call: { x: 150, y: 130, o: 0.6 }, i_ammo: { x: 40, y: 90, s: 1.3 }, reload: { x: 210, y: 40 }, gad: { hide: true } };
// 兵科ごとの選び方。pri 主の銃・att 主の銃の付属品・sec 拳銃・gad 副の道具・mel 近接武器
const samples = [
  { id: 'fresh', note: '何も選んでいない初回' },
  { id: 'leader-scarh', note: '分隊長だけを使い、突撃は未選択。SCAR-Hは残る5兵科に選択肢がなかった銃', picks: [{ cls: 'leader', pri: 'scarh', att: { sight: 'lpvo', grip: 'angled' }, sec: 'g19', gad: 'clay', mel: 'axe' }] },
  { id: 'leader-hk416', note: '突撃にも自分の選択がある。突撃の欄を上書きしてはいけない', picks: [{ cls: 'assault', pri: 'akm', sec: 'g17', gad: 'apmine' }, { cls: 'leader', pri: 'hk416', sec: 'm92', gad: 'c4' }] },
  { id: 'leader-sks', note: '突撃に選択肢がない銃（SKS）と拳銃（G19）', picks: [{ cls: 'leader', pri: 'sks', sec: 'g19' }] },
  { id: 'leader-mini14', note: '偵察の選択がある人が分隊長でMini14', picks: [{ cls: 'recon', pri: 'g3', sec: 'deagle' }, { cls: 'leader', pri: 'mini14' }] },
  { id: 'recon', note: '分隊長を使わない人', picks: [{ cls: 'recon', pri: 'hk417', sec: 'm1911', gad: 'clay' }] },
  { id: 'settings', note: '1回押しで落とす・2回押しの間・道具の円の並び・動かしたビーコン／無線機／弾の欄', hud, ui: true },
];

const env = await launch(), srv = await startServer(root, 0);
env.base = `http://127.0.0.1:${srv.port}/`;
const report = { version: VERSION, compat: COMPAT, made: new Date().toISOString().slice(0, 10), prefix: 'hardentry.v1.', samples: [] };
try {
  for (const s of samples) {
    const init = `try { if (!localStorage.getItem('hardentry.v1.settings')) localStorage.setItem('hardentry.v1.settings', ${JSON.stringify(JSON.stringify({ ...light, ...(s.hud ? { hud: s.hud } : {}) }))}); } catch (e) {}`;
    const { ctx, page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, touch: true, mobile: true, init });
    await waitTitle(page);
    const tap = async sel => { const e = page.locator(sel).first(); await e.scrollIntoViewIfNeeded(); await e.tap(); await page.waitForTimeout(120); };
    if (s.picks) {
      await tap('.screen.title.on [data-a="lo"]');
      const at = '.screen.warlo.on ';
      for (const p of s.picks) {
        await tap(`${at}[data-a="cls"][data-v="${p.cls}"]`);
        await tap(`${at}[data-a="tab"][data-v="pri"]`);
        await tap(`${at}[data-btn="dattf"][data-sub="gun"]`); await tap(`${at}[data-btn="dgunr"][data-sub="${p.pri}"]`);
        for (const [k, v] of Object.entries(p.att || {})) { await tap(`${at}[data-btn="dattf"][data-sub="${k}"]`); await tap(`${at}[data-btn="datt"][data-sub="${k}:${v}"]`); }
        if (p.sec) { await tap(`${at}[data-a="tab"][data-v="sec"]`); await tap(`${at}[data-btn="dattf"][data-sub="gun"]`); await tap(`${at}[data-btn="dsecr"][data-sub="${p.sec}"]`); }
        if (p.gad || p.mel) await tap(`${at}[data-a="tab"][data-v="gad"]`);
        if (p.gad) { await tap(`${at}[data-btn="dattf"][data-sub="gad"]`); await tap(`${at}[data-btn="dgad"][data-sub="${p.gad}"]`); }
        if (p.mel) { await tap(`${at}[data-btn="dattf"][data-sub="mel"]`); await tap(`${at}[data-btn="dmel"][data-sub="${p.mel}"]`); }
      }
    }
    if (s.ui) {
      // 画面の設定と同じ保存の道（値を変えて保存する）を通す
      await page.evaluate(() => { const a = window.__app; Object.assign(a.settings, { reloadDrop: true, rlDbl: 0.55, radGad: ['hammer', 'tool', '', 'gad'] }); });
    }
    // 引き継ぎコードの書き出しは、設定・名前を保存してから全体をまとめる（画面のボタンと同じ処理）
    const got = await page.evaluate(() => { const code = window.__app.exportCode(), keys = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('hardentry.')) keys[k] = localStorage.getItem(k); } return { code, keys }; });
    const war = JSON.parse(got.keys['hardentry.v1.profile']).war || null, last = s.picks && s.picks.at(-1);
    if (last) {
      assert.equal(war.cls, last.cls);
      for (const p of s.picks) { assert.equal(war.guns[p.cls], p.pri); if (p.sec) assert.equal(war.secs[p.cls], p.sec); if (p.gad) assert.equal(war.gad[p.cls], p.gad); for (const [k, v] of Object.entries(p.att || {})) assert.equal(war.att[p.pri][k], v); }
      if (last.mel) assert.equal(war.mel, last.mel);
    }
    const bad = logs.filter(l => /pageerror/.test(l));
    assert.deepEqual(bad, []);
    // 配置コードは同じ保存値から旧版の関数で作る
    globalThis.localStorage = { getItem: k => got.keys[k] ?? null, setItem() {} };
    report.samples.push({ id: s.id, note: s.note, keys: got.keys, transfer: got.code, layout: exportHud(loadSettings()) });
    delete globalThis.localStorage;
    console.log(s.id, war ? JSON.stringify({ cls: war.cls, guns: war.guns, secs: war.secs, gad: war.gad, mel: war.mel }) : '装備の保存なし', Object.keys(got.keys).length, 'キー');
    await ctx.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 1) + '\n');
  console.log(out, fs.statSync(out).size);
} finally { await srv.close(); await env.close(); }
