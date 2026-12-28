// 作業5: 補給の操作。立つだけでは何も起きない・量と速さは前と同じ・やめ方・撃つボタン・壁越し・投下物資・車の上・取り合い・ボット。
//   node tests/stage4.mjs 5
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { CASES, empty, snap } from './supply-base.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import { pvpDamage } from '../../src/engine/combat.js';
import { AMMOBOX, AIDBOX, placeAmmo, blastAmmo, canSupply } from '../../src/engine/ammobox.js';
import { supplyNear, USE_R } from '../../src/engine/usebox.js';
import { CLASS_LIST, classLoadout } from '../../src/war/classes.js';
import { makeInventory, magCap, ammoCount } from '../../src/engine/actor.js';
import { heightAt, touch } from '../../src/war/world.js';
import { DROP } from '../../src/war/air.js';
import { WEAPONS } from '../../src/engine/data/weapons.js';
import { park } from '../lib/park.mjs';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const EVERY = 48; // 0.8 秒
const kit = (a, cls) => { a.warCls = cls; a.warLo = classLoadout(cls); a.inv = makeInventory(a.warLo); for (const g of a.inv.gear) if (g.n0 == null) g.n0 = g.n; if (cls === 'engineer' && !a.inv.rpg) { a.inv.long = 'rpg'; a.inv.rpg = { in: 1, n: 5, n0: 5 }; } };
// 平らで何もない所に、人だけを置いた試合（みんなチーム 0・敵が 1 人）
function field(n = 2, cls = 'assault', o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 7, roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }], ...o }), S = G.S; step(G, {});
  const T = S.actors.filter(a => a.team === 0).slice(0, n), foe = S.actors.find(a => a.team === 1);
  for (const a of S.actors) { a.ai = null; a.spawnProt = 0; if (!T.includes(a) && a !== foe) { a.alive = false; a.dead = true; } }
  S.m.respawn.length = 0; if (S.veh && !o.keepVeh) S.veh.length = 0;
  let at = null; for (let dx = -60; dx <= 60 && !at; dx += 6) for (let dz = -60; dz <= 60; dz += 6) { const x = 500 + dx, z = 640 + dz, h = heightAt(G.w, x, z); let ok = !G.w.waterAt(x, z); for (let a = 0; a < 6.28 && ok; a += 0.4) for (const r of [2, 5, 8]) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (Math.abs(heightAt(G.w, X, Z) - h) > 0.25 || !touch(G.w, x, h + 1, z, X, heightAt(G.w, X, Z) + 1, Z)) { ok = false; break; } } if (ok) { at = [x, z]; break; } }
  T.forEach((a, i) => { a.pid = a.pid ?? 100 + i; kit(a, cls); a.maxHp = a.hp = 100; a.yaw = 0; }); foe.pid = 99; foe.x = at[0] + 300; foe.z = at[1];
  const put = (a, dx, dz) => { a.x = at[0] + dx; a.z = at[1] + dz; a.y = heightAt(G.w, a.x, a.z); a.vx = a.vz = 0; };
  T.forEach((a, i) => put(a, i * 1.4, 0));
  const tick = (inp = {}, each) => { if (each) each(); const I = {}; for (const a of T.concat(foe)) I[a.id] = idle(a, inp[a.id] || {}); return step(G, I); };
  const box = (big = true, dx = 0, dz = 0.9, by = null) => { const b = placeAmmo(S, by || { ...T[0], id: -5, team: 0 }, big ? 'ammobig' : 'ammosmall', []); b.x = at[0] + dx; b.z = at[1] + dz; b.y = heightAt(G.w, b.x, b.z); return b; };
  for (let i = 0; i < 90; i++) tick();
  return { G, S, w: G.w, T, foe, put, tick, box, at };
}
const use = (a, b) => ({ [a.id]: { act: [{ a: 'usebox', k: 'supply', id: b.id }] } });

export default async function () {
  const { check, attempt, done } = suite('5', '補給の操作（人とボット）');
  const base = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../baselines/S4-0.1.134/supply.json'), 'utf8'));

  await attempt('量と速さ', async () => {
    const rows = [], still = [];
    for (const [i, c] of CASES.entries()) {
      const X = field(1, c.cls), { S, T: [me], tick, box } = X; empty(me, c.k, magCap); const b = box(c.big), s0 = JSON.stringify(snap(me, b));
      if (i < 6) { for (let k = 0; k < 600; k++) tick(); still.push(JSON.stringify(snap(me, b)) === s0); }
      let last = 0, first = null, n = 0, pre = 0, mono = true, end = null; const t0 = S.t; const est0 = [];
      let ev = tick(use(me, b)); est0.push(me.act && me.act.dur);
      for (let k = 1; k <= 3600 && me.act; k++) { const r = me.act.t / me.act.dur; if (r < pre - 1e-9 || r > 1 + 1e-9) mono = false; pre = r; ev = tick(); if (ev.some(e => e.e === 'resupply')) { last = S.t - t0; if (first == null) first = last; n++; } if (ev.some(e => e.e === 'actdone')) end = S.t - t0; }
      const o = base.rows[i], now = JSON.parse(JSON.stringify(snap(me, b))); delete now.gear.aidkit; const same = ['w', 'gear', 'rpg', 'box'].every(k => JSON.stringify(now[k]) === JSON.stringify(o[k]));
      rows.push({ c, same, first, last: last / 60, old: o.last, end, est: est0[0], mono, now });
    }
    check('立つだけ（10 秒）では、弾も包帯も道具も箱の中身も変わらない', still.length === 6 && still.every(Boolean));
    const bad = rows.filter(r => !r.same); check('5 兵科 × 大小の箱 × 3 通りの足りなさで、満ちた時の中身は前の版と同じ', !bad.length && rows.length === 30, bad.length ? bad[0] : '30 通り一致');
    check('速さも前と同じ（初めの 1 本が 0.8 秒後になる分だけ遅い）', rows.every(r => r.first === EVERY && Math.abs(r.last - r.old - 0.8) < 0.03), rows.filter(r => !(r.first === EVERY && Math.abs(r.last - r.old - 0.8) < 0.03)).map(r => [r.c.cls, r.c.big, r.c.k, r.first, r.last, r.old])[0] || rows.slice(0, 3).map(r => `${r.old}→${r.last.toFixed(1)}秒`).join('・'));
    check('進みの輪: 戻らず、始めに見込んだ時間どおりに終わる', rows.every(r => r.mono && r.end != null && Math.abs(r.est * 60 - r.end) <= 2), rows.filter(r => !(r.mono && Math.abs(r.est * 60 - r.end) <= 2)).map(r => [r.c, r.est, r.end / 60, r.mono])[0] || rows.map(r => r.est.toFixed(1)).slice(0, 8).join('・'));
  });

  await attempt('順番と間隔', async () => {
    { const X = field(1), { T: [me], tick, box } = X; empty(me, 'all', magCap); const b = box(), L = []; tick(use(me, b)); for (let k = 1; k < 600 && me.act; k++) for (const e of tick()) if (e.e === 'resupply') L.push([k / 60, e.g || (e.n === 30 || e.n === 26 ? '主' : '副')]); const am = L.filter(q => q[1] === '主' || q[1] === '副').map(q => q[1]).join(''); check('手に持っている主の銃から、拳銃とかわるがわる', /^主副主副/.test(am), am); }
    { const X = field(1), { T: [me], tick, box } = X; empty(me, 'all', magCap); const b = box(); tick({ [me.id]: { act: [{ a: 'switch', slot: 1 }] } }); for (let i = 0; i < 90; i++) tick(); let first = null; tick(use(me, b)); for (let k = 1; k < 100 && first == null; k++) { tick(); if (me.inv.w[1].mags.length) first = '副'; else if (me.inv.w[0].mags.length) first = '主'; } check('拳銃を持っていれば拳銃から', first === '副', first); }
    { const X = field(1, 'engineer'), { T: [me], tick, box } = X; const c4 = me.inv.gear.find(g => ['c4', 'atmine', 'apmine', 'clay'].includes(g.id)); me.inv.rpg.n0 = 5; me.inv.rpg.in = 1; me.inv.rpg.n = 3; c4.n = 0; const b = box(), L = []; tick(use(me, b)); for (let k = 1; k < 3000 && me.act; k++) for (const e of tick()) if (e.e === 'resupply' && e.g) L.push([+(k / 60).toFixed(1), e.g]); check('道具の枠は RPG が先、足りた分が尽きたら C4・地雷。4 秒ごと', L.map(q => q[1]).join() === ['rpg', 'rpg', c4.id].join() && Math.abs(L[1][0] - L[0][0] - 4) < 0.05 && Math.abs(L[0][0] - 0.8) < 0.05, L); }
    // 押してすぐやめるのを繰り返しても、早くならない
    { const run = (hold) => { const X = field(1), { T: [me], tick, box } = X; empty(me, 'all', magCap); const b = box(); let n = 0, g = 0; for (let i = 0; i < 1200; i++) { const k = i % (hold + 2), ev = tick(k === 0 ? use(me, b) : k === hold ? { [me.id]: { act: [{ a: 'cancel' }] } } : {}); n += ev.filter(e => e.e === 'resupply' && !e.g).length; g += ev.filter(e => e.e === 'resupply' && e.g === 'bandage').length; } return [n, g]; }; const a = run(45), b = run(50); check('0.75 秒でやめるのを繰り返すと 1 本も入らない。0.83 秒ごとでも、包帯は 4 秒に 1 つより早くならない', a[0] === 0 && a[1] === 0 && b[0] > 0 && b[1] <= 5, { '0.75秒': a, '0.83秒': b }); }
  });

  await attempt('やめ方', async () => {
    const X = field(2), { S, w, T: [me, mate], foe, tick, box, put } = X, rows = [];
    const T0 = [['もう一度押す', () => tick({ [me.id]: { act: [{ a: 'cancel' }] } })], ['撃つ', () => tick({ [me.id]: { fire: true } })], ['走り出す', () => tick({ [me.id]: { sprint: true, mz: 1 } })], ['離れる', () => { for (let i = 0; i < 8; i++) tick({}, () => { me.x = X.at[0] + 2.6; }); }], ['倒れる', () => { pvpDamage(S, me, 999, null, 'chest', 0, 1, [], 'bullet'); tick(); Object.assign(me, { down: false, dbno: 0, hp: 100, dbnoCount: 0, bleed: 0, stateT: 0 }); }], ['持ち替える', () => { tick({ [me.id]: { act: [{ a: 'switch', slot: 1 }] } }); for (let i = 0; i < 40; i++) tick(); tick({ [me.id]: { act: [{ a: 'switch', slot: 0 }] } }); for (let i = 0; i < 80; i++) tick(); }], ['リロードする', () => { tick({ [me.id]: { act: [{ a: 'reload' }] } }); const on = me.ws.st === 'reload'; for (let i = 0; i < 300; i++) tick(); if (!on) throw Error('リロードが始まらない'); }], ['箱が壊れる', () => { blastAmmo(S, X.at[0], me.y, X.at[1], 3, foe.id, []); tick(); }]];
    for (const [n, f] of T0) { put(me, 0, 0); put(mate, 9, 0); kit(me, 'assault'); for (let i = 0; i < 80; i++) tick(); empty(me, 'half', magCap); const g = me.inv.w[0]; g.mag = 7; if (!(S.ammo || []).length) box(); const b = S.ammo[0]; for (let i = 0; i < 20; i++) tick(); const c0 = JSON.stringify(snap(me, b)), r0 = ammoCount(g); tick(use(me, b)); const on = !!me.act; for (let i = 0; i < 30; i++) tick(); const mid = JSON.stringify(snap(me, b)) === c0; f(); const off = !me.act, boxSame = !S.ammo.length || JSON.stringify([b.left, b.aid, b.thr, b.gad]) === JSON.stringify(JSON.parse(c0).box); void r0; rows.push([n, on && mid && off && boxSame]); }
    check('もう一度押す・撃つ・走り出す・離れる・倒れる・持ち替える・リロードする・箱が壊れると、そこでやめる。途中の分は箱からも減らない', rows.every(r => r[1]), rows.map(r => r.join(' ')).join('・'));
    // 使えない所・人
    const L = []; S.ammo.length = 0; put(me, 0, 0); empty(me, 'all', magCap); const b = box(); const can = (a) => { const h = !!supplyNear(S, w, a); tick(use(a, b)); const on = !!a.act; if (on) tick({ [a.id]: { act: [{ a: 'cancel' }] } }); return [h, on]; };
    L.push(['そば', can(me).join() === 'true,true']); kit(foe, 'assault'); empty(foe, 'all', magCap); foe.x = b.x + 0.8; foe.z = b.z; foe.y = b.y; L.push(['敵', can(foe).join() === 'false,false']); foe.x += 300;
    me.swim = 1; L.push(['泳ぎ', !supplyNear(S, w, me)]); me.swim = 0; me.y += 2.6; L.push(['上の階', !supplyNear(S, w, me)]); me.y -= 2.6; me.drag = mate.id; L.push(['引きずり中', !supplyNear(S, w, me)]); me.drag = null; me.veh = { id: 1, seat: 0 }; L.push(['乗車中', !supplyNear(S, w, me)]); me.veh = null; kit(me, 'assault'); L.push(['足りている', can(me).join() === 'false,false']); empty(me, 'all', magCap);
    { const q = w.boxes.find(q => { const x = (q.x0 + q.x1) / 2; return q.alive && q.kind === 'wall' && q.z1 - q.z0 < 0.4 && q.x1 - q.x0 > 3 && q.y1 - q.y0 > 2.2 && Math.abs(q.y0 - heightAt(w, x, q.z0 - 0.8)) < 0.4 && Math.abs(q.y0 - heightAt(w, x, q.z1 + 0.8)) < 0.4; }), x = (q.x0 + q.x1) / 2; Object.assign(b, { x, z: q.z1 + 0.6, y: heightAt(w, x, q.z1 + 0.6) }); Object.assign(me, { x, z: q.z0 - 0.6, y: heightAt(w, x, q.z0 - 0.6) }); L.push(['壁越し', can(me).join() === 'false,false']); }
    { put(me, 0, 0); S.ammo.length = 0; const k = placeAmmo(S, me, 'aidkit', []); k.x = me.x + 0.8; L.push(['医療キットでは補給できない', !supplyNear(S, w, me) && (tick(use(me, k)), !me.act)]); }
    check('敵・泳ぎ・上の階・引きずり中・乗車中・壁越し・足りている時・医療キットでは始まらない', L.every(q => q[1]), L.map(q => q.join(' ')).join('・'));
  });

  await attempt('撃つボタン', async () => {
    const X = field(1), { S, T: [me], tick, box, put } = X, g = me.inv.w[0], rows = [], modes = WEAPONS[g.id].modes, shot = (ev) => ev.some(e => e.e === 'shot' && e.id === me.id);
    const ready = () => { put(me, 0, 0); S.ammo = []; for (let i = 0; i < 60; i++) tick(); kitFill(); const b = box(); g.mags.length = 4; tick(use(me, b)); return !!me.act; }, kitFill = () => { g.mags = Array(6).fill(30); g.mag = 30; g.ch = 1; };
    for (const m of ['auto', 'semi']) { const M = g.mode; g.mode = modes.indexOf(m); let on = ready(); for (let i = 0; i < 20; i++) tick(); let first = null; for (let i = 0; i < 60; i++) if (shot(tick({ [me.id]: { fire: true } })) && first == null) first = i; rows.push([m + ' 押したまま', on && first >= 5 && first <= 20, first == null ? '撃たない' : (first / 60).toFixed(2) + '秒後']); on = ready(); for (let i = 0; i < 20; i++) tick(); let n = 0; for (let i = 0; i < 60; i++) if (shot(tick({ [me.id]: { fire: i < 3 } }))) n++; rows.push([m + ' 短く', on && n === 0, n + '発']); g.mode = M; }
    // 終わる頃（2 本ぶん = 1.6 秒）に押す
    let bad = 0, ok = 0; for (let d = -6; d <= 6; d++) { ready(); let end = null; for (let i = 1; i < 200; i++) { const ev = tick({ [me.id]: { fire: i >= 96 + d } }); if (end == null && !me.act) end = i; if (shot(ev)) { if (end == null || i - end < 5) bad++; else ok++; break; } } }
    rows.push(['終わる前後 13 通り', bad === 0 && ok === 13, `早すぎる発砲 ${bad}・撃てた ${ok}`]);
    check('補給している間と、やめた・終わった瞬間には発砲しない。押したままなら銃が上がってから撃つ。短く押すだけなら撃たない', rows.every(r => r[1]), rows.map(r => r.join(' ')).join('・'));
    // 弾が空の銃: 1 本もらってリロード
    ready(); g.mags.length = 0; g.mag = 0; g.ch = 0; tick({ [me.id]: { act: [{ a: 'cancel' }] } }); for (let i = 0; i < 20; i++) tick(); tick(use(me, S.ammo[0])); for (let i = 0; i < 50; i++) tick(); const got = g.mags.length; tick({ [me.id]: { act: [{ a: 'reload' }] } }); let n = 0; while (!(g.mag > 0) && n < 400) { tick(); n++; } check('弾が空の銃は、1 本もらってすぐリロードに移れる', got === 1 && g.mag === 29 && g.ch === 1, `${got}本 → ${(n / 60).toFixed(1)}秒で装填`);
  });

  await attempt('取り合い・点・保存', async () => {
    const X = field(4), { G, S, T, tick, box, put } = X; T.forEach((a, i) => { put(a, Math.sin(i * 1.57), Math.cos(i * 1.57)); empty(a, 'all', magCap); }); const b = box(true, 0, 0, T[3]), sum = () => T.reduce((n, a) => n + a.inv.w.reduce((m, w) => m + (w ? ammoCount(w)[1] : 0), 0), 0), s0 = sum(), l0 = b.left, it = () => T.reduce((n, a) => n + a.inv.gear.reduce((m, g) => m + g.n, 0), 0), i0 = it(); T[3].stats.sc = 0; T[0].stats.sc = 0;
    let I = {}; for (const a of T) Object.assign(I, use(a, b)); tick(I); const on = T.filter(a => a.act).length; let pts = 0, mags = 0; for (let k = 0; k < 900 && T.some(a => a.act); k++) for (const e of tick()) { if (e.e === 'resupply' && !e.g && e.id !== T[3].id) mags++; if (e.e === 'supplyPts') pts++; }
    check('4 人で同時に使っても、箱から出た弾と受け取った弾が合い、箱は 1 度だけ空になる', on === 4 && sum() - s0 === l0 - Math.max(0, b.left) && b.left === 0 && !S.ammo.length && T.every(a => !a.act), { 弾: sum() - s0, 箱: l0, 道具: it() - i0 });
    check('点は、ほかの人の弾倉 1 本につき 10（自分の分には付かない）', mags > 0 && pts === mags && T[3].stats.sc === mags * AMMOBOX.pts, `${mags}本・${T[3].stats.sc}点`);
    S.ammo.length = 0; empty(T[0], 'all', magCap); const c = box(true, 0, 0.9); put(T[0], 0, 0); tick(use(T[0], c)); for (let i = 0; i < 70; i++) tick(); const H = load(JSON.parse(JSON.stringify(dump(G)))), q = H.S.byId[T[0].id]; for (let i = 0; i < 200; i++) { tick(); const J = {}; for (const a of H.S.actors) if (a.pid != null) J[a.id] = idle(a); step(H, J); } check('途中で保存して読み込んでも、同じに続く', !!q.act && JSON.stringify(snap(q, H.S.ammo[0])) === JSON.stringify(snap(T[0], c)));
    // 落ちた弾倉は文脈ボタンで拾う
    { const Y = field(1), { S, T: [me], tick } = Y, g = me.inv.w[0]; g.mags.length = 2; S.mdrops = [{ id: 1, wid: g.id, n: 21, x: me.x, y: me.y, z: me.z, y0: me.y, yaw: 0, t: S.t - 60, by: -1, away: true }]; tick(); const stayed = g.mags.length === 2 && S.mdrops.length === 1; tick({ [me.id]: { act: [{ a: 'pickmag' }] } }); check('近づくだけでは拾わず、文脈ボタンで拾う', stayed && g.mags.length === 3 && g.mags.includes(21) && !S.mdrops.length); }
  });

  await attempt('投下物資と車の上', async () => {
    const X = field(1), { S, w, T: [me], tick, put } = X; const { addBuilt } = await import('../../src/war/destruct.js'); const g = heightAt(w, ...X.at), h = DROP.w / 2, [cx, cz] = X.at;
    addBuilt(w, { x0: cx - h, x1: cx + h, z0: cz - h, z1: cz + h, y0: g - 0.05, y1: g + DROP.h, mat: 4, kind: 'supply', col: '#5d6248', layer: 12, built: 'supply', opaque: true, hide: true });
    const crate = () => { S.ammo = [{ id: 900, team: 0, big: true, drop: true, hide: true, aid: AIDBOX.aid * 2, thr: AIDBOX.thr * 2, gad: AIDBOX.gad * 2, left: AMMOBOX.big * 2, x: cx, y: g + DROP.h, z: cz, yaw: 0, t: S.t, by: -1, hp: 1e9, life: DROP.life }]; }; const rows = [];
    for (let k = 0; k < 16; k++) for (const r of [1.15, 1.5, 1.95]) { const an = k * Math.PI / 8, dx = Math.sin(an) * r, dz = Math.cos(an) * r; if (Math.abs(dx) < h + 0.3 && Math.abs(dz) < h + 0.3) continue; crate(); put(me, dx, dz); empty(me, 'half', magCap); tick(use(me, S.ammo[0])); const on = !!me.act; for (let i = 0; i < 60; i++) tick(); rows.push([k, r, on && me.act && me.inv.w[0].mags.length > 3]); tick({ [me.id]: { act: [{ a: 'cancel' }] } }); kit(me, 'assault'); }
    check('投下された補給物資は、どの向きからでも使える（自分の箱に遮られない）', rows.length > 30 && rows.every(q => q[2]), `${rows.filter(q => q[2]).length}/${rows.length}`);
    { crate(); put(me, 1.9, 0); empty(me, 'half', magCap); addBuilt(w, { x0: cx + 1.25, x1: cx + 1.4, z0: cz - 2, z1: cz + 2, y0: g, y1: g + 2.4, mat: 1, kind: 'wall', built: 'test', opaque: true }); tick(use(me, S.ammo[0])); check('投下物資も、間に壁があれば使えない', !me.act && !supplyNear(S, w, me)); }
    // 車の荷台の箱: 横から使える・車が走り去ればやめる
    { const Y = field(1, 'assault', { size: 'medium', keepVeh: true }), { S, w, T: [me], tick } = Y; park(Y); const v = S.veh.find(q => q.type === 'humvee' && q.team === 0) || S.veh.find(q => q.team === 0 && !q.dead); const { vehToWorld, VEH } = await import('../../src/war/vehicles.js'); const D = VEH[v.type], o = [0, 0, 0]; vehToWorld(v, 0, 0, -D.L * 0.25, o); const b = placeAmmo(S, { x: o[0] - Math.sin(v.yaw) * 0.75, y: heightAt(w, o[0], o[2]) + D.H + 0.5, z: o[2] - Math.cos(v.yaw) * 0.75, yaw: v.yaw, team: 0, id: -5 }, 'ammobig', []); const c = Math.cos(v.yaw), s = Math.sin(v.yaw); Object.assign(me, { x: b.x + c * (D.W / 2 + 0.5), z: b.z - s * (D.W / 2 + 0.5) }); me.y = heightAt(w, me.x, me.z); empty(me, 'all', magCap); tick(); tick(use(me, b)); const on = !!me.act, dy = b.y - me.y; for (let i = 0; i < 60; i++) tick(); const got = me.inv.w[0].mags.length; for (let i = 0; i < 30; i++) { v.x += Math.sin(v.yaw) * 0.12; v.z += Math.cos(v.yaw) * 0.12; tick(); } check('車の上の箱も横から使え、車が走り去るとやめる', on ? got === 1 && !me.act : dy > 1.6, { 車: v.type, 高さ: +dy.toFixed(2), 使えた: on, 本数: got }); }
  });

  await attempt('ボット', async () => {
    const mk = (cls) => { const X = field(4); X.T.forEach((a, i) => { kit(a, cls[i]); a.pid = i ? null : a.pid; a.ai = i ? { type: 'war', skill: 'normal' } : null; }); return X; };
    const go = (X, n, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of X.T.concat(X.foe)) if (a.pid != null) I[a.id] = idle(a); L.push(...step(X.G, I)); } return L; };
    const strip = (a) => { a.inv.gear = a.inv.gear.filter(g => g.id !== 'ammobig' && g.id !== 'ammosmall'); }, dry = (a) => { for (const w of a.inv.w) if (w) { if (w.mags) w.mags.length = 0; else w.res = 0; w.mag = 0; w.ch = 0; } };
    { const X = mk(['assault', 'assault', 'medic', 'recon']), [p, b1, b2, b3] = X.T; [b1, b2, b3].forEach(strip); X.put(p, 60, 0); X.put(b1, 0, 0); X.put(b2, 70, 0); X.put(b3, 72, 0); b1.inv.w[0].mags.length = 1; const b = X.box(true, 20, 0); let n0 = null, used = false, stand = 0; const L = go(X, 60 * 25, () => { if (b1.act && b1.act.k === 'supply') used = true; }); void n0; void stand; check('弾の少ないボットは、人と同じ操作で補給する（かがんで使い、9 割まで満ちたら離れる）', used && L.some(e => e.e === 'act' && e.id === b1.id && e.k === 'supply') && b1.inv.w[0].mags.length >= 6 && !b1.act && b.left < AMMOBOX.big, `予備 ${b1.inv.w[0].mags.length}本`); }
    { const X = mk(['assault', 'medic', 'medic', 'recon']), [p, b1, b2, b3] = X.T; [b1, b2, b3].forEach(strip); X.put(p, 200, 0); X.put(b1, 0, 0); X.put(b2, 210, 0); X.put(b3, 212, 0); dry(b1); let max = 0; const L = go(X, 60 * 70, () => { max = Math.max(max, ammoCount(b1.inv.w[0])[0] + ammoCount(b1.inv.w[0])[1]); }); const ask = L.filter(e => e.e === 'req' && e.id === b1.id && e.k === 'ammo'); check('主副とも空のボットに、40 秒で弾が足される例外はない（70 秒）。代わりに味方へ頼む', max === 0 && ask.length >= 3 && ask.length <= 5, `${max}発・頼んだ ${ask.length}回`); }
    { const X = mk(['assault', 'medic', 'support', 'recon']), [p, b1, sup, b3] = X.T; [b1, b3].forEach(strip); X.put(p, 200, 0); X.put(b1, 0, 0); X.put(sup, 30, 0); X.put(b3, 210, 0); dry(b1); const n0 = sup.inv.gear.find(g => g.id === 'ammobig').n; let hand = false, placed = null; const L = go(X, 60 * 40, (i) => { if (sup.ws.slot === 2 && sup.ws.gear === 'ammobig') hand = true; if (placed == null && (X.S.ammo || []).length) { placed = i; if (!hand) placed = -1; } }); const [m, r] = ammoCount(b1.inv.w[0]); check('頼まれた援護のボットは、箱を手に持って足もとへ置き、空だったボットがそれで補給して銃を込め直す', n0 === 2 && placed > 0 && sup.inv.gear.find(g => g.id === 'ammobig').n === 1 && m > 0 && r > 0 && sup.ws.slot === 0 && L.some(e => e.e === 'reqDone' && e.id === sup.id), `置いた ${(placed / 60).toFixed(1)}秒・弾 ${m}/${r}・箱の残り ${sup.inv.gear.find(g => g.id === 'ammobig').n}・手 ${sup.ws.slot}・${L.filter(e => e.e === 'reqDone' || e.e === 'ammoBox').map(e => e.e + ':' + (e.k || '') + ':' + (e.by ?? e.id)).join(' ')}`); }
    { const X = mk(['assault', 'support', 'medic', 'recon']), [p, sup] = X.T; X.put(p, 0, 0); X.put(sup, 0, 5); X.put(X.T[2], 40, 0); X.put(X.T[3], 42, 0); p.inv.w[0].mags = p.inv.w[0].mags.map((m, i) => i < 5 ? 6 : m); let hand = false, placed = null; go(X, 60 * 8, (i) => { if (sup.ws.slot === 2 && sup.ws.gear === 'ammobig') hand = true; if (placed == null && (X.S.ammo || []).length) placed = i; }); check('近くの味方の弾が少ない（使いかけの弾倉ばかりでも）と、援護のボットは箱を手に持って置く', hand && placed != null, placed == null ? '置かない' : (placed / 60).toFixed(1) + '秒'); }
    { const X = mk(['assault', 'assault', 'medic', 'recon']), [p, b1] = X.T; X.T.slice(1).forEach(strip); X.put(p, 60, 0); X.put(b1, 0, 0); X.put(X.T[2], 70, 0); X.put(X.T[3], 72, 0); b1.inv.w[0].mags.length = 0; X.box(true, 1, 0.5); let on = false; for (let i = 0; i < 600 && !on; i++) { go(X, 1); on = !!(b1.act && b1.act.k === 'supply'); } pvpDamage(X.S, b1, 5, X.foe, 'chest', 0, 1, [], 'bullet'); go(X, 3); check('ボットも、撃たれると補給をやめる', on && !b1.act); }
  });
  void canSupply; void CLASS_LIST; void USE_R;
  return done();
}
