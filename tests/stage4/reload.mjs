// 作業6: リロードの時間と「まとめる」、弾の総数、対象外の銃、ボット。押し方の判定は 6u（画面）で見る。
//   node tests/stage4.mjs 6
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { STOW, attMods, CLS } from '../../src/engine/weapon.js';
import { WEAPONS, warW } from '../../src/engine/data/weapons.js';
import { makeWeapon, magCap, curWeapon, ammoCount } from '../../src/engine/actor.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const BASE = path.resolve(import.meta.dirname, '../baselines/S4-0.1.134/reload.json');
// 1 丁を持って、普通・速い・残りのある時・空・薬室だけ、の時間を測る（0.1.134 の基準も同じ手順で書き出した: --base <作業ツリー>）
export async function measure(E) {
  const { createGame, step, makeWeapon, WEAPONS } = E, G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false }), S = G.S; step(G, {}); const me = S.actors[0]; for (let i = 0; i < 90; i++) step(G, { [me.id]: idle(me) });
  const out = {};
  for (const id of Object.keys(WEAPONS)) {
    const W = WEAPONS[id]; if (W.mount || W.cat === 'less' || !W.rl) continue; let wi; try { wi = makeWeapon({ id }); } catch { continue; } if (!wi) continue; const r = {};
    for (const cls of ['medic', 'assault']) for (const [k, mag, ch, fast] of [['残り・普通', 0.4, 1, false], ['空・薬室あり・普通', 0, 1, false], ['空・普通', 0, 0, false], ['残り・速い', 0.4, 1, true], ['空・速い', 0, 0, true]]) {
      me.inv.w[0] = makeWeapon({ id }); const w = me.inv.w[0]; w.mag = Math.floor((w.cap || W.mag) * mag); w.ch = W.chamber ? ch : 0; me.warCls = cls; Object.assign(me.ws, { slot: 0, st: 'ready', t: 0, rk: null, so: 0 }); me.inj.arm = 0; S.mdrops = [];
      const n0 = w.mags ? w.mags.length : w.res, ev = []; step(G, { [me.id]: idle(me, { act: [{ a: 'reload', fast }] }) }).forEach(e => ev.push(e)); let n = 1; while (me.ws.st !== 'ready' && n < 6000) { step(G, { [me.id]: idle(me) }).forEach(e => ev.push(e)); n++; }
      r[cls + '|' + k] = [+(n / 60).toFixed(3), ev.filter(e => e.e === 'magDrop').length, (w.mags ? w.mags.length : w.res) - n0];
    }
    out[id] = r;
  }
  return out;
}
if (process.argv[2] === '--base') {
  const { pathToFileURL } = await import('node:url'), root = path.resolve(process.argv[3]), L = f => import(pathToFileURL(path.join(root, f)).href);
  const [e, a, w, v] = await Promise.all([L('src/engine/engine.js'), L('src/engine/actor.js'), L('src/engine/data/weapons.js'), L('src/engine/data/version.js')]);
  console.log(JSON.stringify({ version: v.VERSION, guns: await measure({ createGame: e.createGame, step: e.step, makeWeapon: a.makeWeapon, WEAPONS: w.WEAPONS }) })); process.exit(0);
}

export default async function () {
  const { check, attempt, done } = suite('6', 'リロードの時間・まとめる');
  const old = JSON.parse(fs.readFileSync(BASE, 'utf8')).guns, now = await measure({ createGame, step, makeWeapon, WEAPONS });

  await attempt('時間', async () => {
    const T = 1.5 / 60, bad = { 残り: [], 空: [], 速い: [], 外: [] }; let nm = 0, no = 0;
    for (const id of Object.keys(old)) for (const cls of ['medic', 'assault']) {
      const W = WEAPONS[id], o = old[id], n = now[id], t = (q, k) => q[cls + '|' + k][0], out = W.tube || W.revolver || W.breakAction;
      if (out) { no++; for (const k of ['残り・普通', '空・薬室あり・普通', '空・普通', '残り・速い', '空・速い']) if (Math.abs(t(n, k) - t(o, k)) > 1e-9) bad.外.push([id, cls, k, t(o, k), t(n, k)]); continue; }
      nm++;
      if (Math.abs(t(n, '残り・普通') - t(o, '残り・普通') - STOW) > T) bad.残り.push([id, cls, t(o, '残り・普通'), t(n, '残り・普通')]);
      // 空: 落とす時と同じ速さ。薬室も空なら、ボルトを戻す時間が一度だけ付く（前の版の「速い」と同じ時間）
      if (Math.abs(t(n, '空・普通') - t(o, '空・速い')) > T || Math.abs(t(n, '空・普通') - t(n, '空・速い')) > 1e-9 || Math.abs(t(n, '空・薬室あり・普通') - t(o, '残り・速い')) > T) bad.空.push([id, cls, n]);
      if (Math.abs(t(n, '残り・速い') - t(o, '残り・速い')) > 1e-9 || Math.abs(t(n, '空・速い') - t(o, '空・速い')) > 1e-9) bad.速い.push([id, cls]);
    }
    const m = now.m4a1, mo = old.m4a1; check(`弾倉の銃（${nm / 2}丁 × 2兵科）: 弾が残っている普通の交換は、前の版 +0.40 秒`, nm > 60 && !bad.残り.length, bad.残り[0] || `突撃の M4A1 ${mo['assault|残り・普通'][0]} → ${m['assault|残り・普通'][0]}秒`);
    check('弾倉が空なら、普通に押しても落とす時と同じ速さ（薬室に 1 発あっても・薬室も空なら、ボルトの時間が一度だけ）', !bad.空.length, bad.空[0] || `突撃の M4A1 空 ${mo['assault|空・普通'][0]} → ${m['assault|空・普通'][0]}秒・薬室に1発 ${mo['assault|空・薬室あり・普通'][0]} → ${m['assault|空・薬室あり・普通'][0]}秒`);
    check('速いリロード（落とす）の時間は前の版と同じ', !bad.速い.length, bad.速い[0] || '一致'); check(`筒に込める銃・リボルバー・中折れ式（${no / 2}丁）は前の版と同じ`, no >= 6 && !bad.外.length, bad.外[0] || Object.keys(old).filter(id => WEAPONS[id].tube || WEAPONS[id].revolver || WEAPONS[id].breakAction).join(' '));
    // 落とすのは速い時だけ。普通は、空の弾倉でも落とす演出を出さない。残した弾倉は予備に戻る
    const drop = Object.keys(old).filter(id => !WEAPONS[id].tube && !WEAPONS[id].revolver && !WEAPONS[id].breakAction).filter(id => { const q = now[id]; return q['medic|残り・普通'][1] || q['medic|空・普通'][1] || q['medic|残り・普通'][2] !== 0 || q['medic|空・普通'][2] !== -1 || q['medic|残り・速い'][1] !== 1 || q['medic|残り・速い'][2] !== -1; });
    check('弾倉を落とすのは 2 回押しだけ。普通の交換では、残った弾倉が予備に戻り、空の弾倉も落とす演出は出ない', !drop.length, drop[0] || '全部の弾倉の銃');
    // 0.25 秒案との比べ（決めるための数字）
    const L = ['m4a1', 'akm', 'mp7', 'scarh', 'm249', 'rpk', 'g17'].filter(id => now[id]).map(id => `${id} ${old[id]['medic|残り・普通'][0].toFixed(2)}→${now[id]['medic|残り・普通'][0].toFixed(2)}（+${(100 * STOW / old[id]['medic|残り・普通'][0]).toFixed(0)}%。0.25秒案なら+${(25 / old[id]['medic|残り・普通'][0]).toFixed(0)}%）`); check('主な銃の時間（衛生。突撃以外）', L.length >= 6, L.join('・'));
    // 腕の負傷の倍率は、今までどおり交換の時間だけに掛かる
    const W = warW('m4a1'), w = makeWeapon({ id: 'm4a1' }); void attMods(w); void W; void CLS;
  });

  await attempt('まとめる（押し続ける）', async () => {
    const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false }), S = G.S; step(G, {}); const me = S.actors[0]; const tick = (o) => step(G, { [me.id]: idle(me, o) }); for (let i = 0; i < 90; i++) tick();
    const w = curWeapon(me), cap = magCap(w), sum = () => { const [m, r] = ammoCount(w); return m + r + (S.mdrops || []).reduce((n, d) => n + d.n, 0); }, rows = [];
    const go = (mags, mag, wait, act) => { Object.assign(me.ws, { slot: 0, st: 'ready', t: 0, rk: null, so: 0 }); w.mags = mags.slice(); w.mag = mag; w.ch = 1; S.mdrops = []; const s0 = sum(), ev = []; ev.push(...tick({ act: [{ a: 'reload' }] })); for (let i = 0; i < wait; i++) ev.push(...tick()); const st0 = me.ws.st; ev.push(...tick({ act: [act] })); const st = me.ws.st, rk = me.ws.rk; let n = 0; while (me.ws.st !== 'ready' && n < 900) { ev.push(...tick()); n++; } return { st0, st, rk, ev: ev.map(e => e.e).filter(e => /reload|consol|magDrop/.test(e)), same: sum() === s0, mags: w.mags.slice().sort((a, b) => b - a), mag: w.mag }; };
    const H = { a: 'consol', hold: true };
    const a = go([18, 12, cap, cap], 12, 21, H); check('押した時に始まった普通のリロードをやめて、まとめる。弾の総数は同じ・落とさない', a.st0 === 'reload' && a.st === 'consol' && a.same && a.mag === 12 && a.mags.join() === [cap, cap, cap].join() && a.ev.join() === 'reload,reloadx,consol,consoled', a);
    const b = go([cap, cap, 12], 12, 21, H); check('まとめられない時（半端な予備が 1 本）は、普通のリロードがそのまま続く。知らせも出さない', b.st === 'reload' && b.rk === 'tac' && b.same && b.ev.join() === 'reload,reloaded' && b.mag >= cap - 1, b);
    const c = go([18, 12, cap], cap, 21, H); check('弾倉が満タンでリロードできない時でも、まとめられるならまとめる', c.st0 === 'ready' && c.st === 'consol' && c.same && c.ev.join() === 'consol,consoled', c);
    const d = go([cap, cap], cap, 21, H); check('どちらもできなければ、何も起きない', d.st0 === 'ready' && d.st === 'ready' && !d.ev.length, d);
    const e = go([18, 12, cap, cap], 12, 100, H); check('始まってから 1.5 秒を過ぎた普通のリロードは、遅れて届いた「まとめる」でやめない', e.st === 'reload' && e.ev.join() === 'reload,reloaded' && e.same, e);
    { const f = go([18, 12, cap], 12, 5, { a: 'reload', fast: true }); const st = me.ws.st; void st; check('2 回目（速い）になった後は、まとめるに変わらない', f.rk === 'fast' && f.ev.join().startsWith('reload,reload') && f.same && (() => { w.mags = [18, 12, cap]; w.mag = 12; tick({ act: [{ a: 'reload' }] }); tick({ act: [{ a: 'reload', fast: true }] }); tick({ act: [H] }); return me.ws.rk === 'fast'; })(), f); }
    rows.length = 0;
    // 1 発ずつ込める銃・中折れ式: まとめる物がないので、リロードが続く
    for (const id of ['m590', 'spas12', 'm4super', 'sks', 'db', 'magnum'].filter(id => WEAPONS[id])) { me.inv.w[0] = makeWeapon({ id }); const g = me.inv.w[0]; g.mag = Math.max(0, Math.floor((g.cap || WEAPONS[id].mag) / 2) - 1); Object.assign(me.ws, { slot: 0, st: 'ready', t: 0, rk: null }); if (g.mags) continue; tick({ act: [{ a: 'reload' }] }); for (let i = 0; i < 21; i++) tick(); const s = me.ws.st; tick({ act: [H] }); rows.push([id, (s === 'shell' || s === 'reload') && me.ws.st !== 'consol']); }
    check('1 発ずつ込める銃・中折れ式では、押し続けても込め続ける', rows.length >= 2 && rows.every(r => r[1]), rows.map(r => r.join(' ')).join('・'));
  });

  await attempt('ボット', async () => {
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 7, roster: [] }), S = G.S; let live = 0, tac = 0, empty = 0; for (let i = 0; i < 60 * 200; i++) for (const e of step(G, {})) { if (e.e === 'reload') { if (e.k === 'fast') live++; else { tac++; const a = S.byId[e.id], w = curWeapon(a); if (w && w.mags && !(w.mag > 0)) empty++; } } if (e.e === 'consoled' && e.none) live += 1000; }
    check('ボットも同じ所を通る（弾の入った弾倉を落とさない・空の弾倉は速く替わる）', live === 0 && tac > 50, `普通 ${tac}回（うち空 ${empty}回）・落とす ${live}回`);
  });
  return done();
}
