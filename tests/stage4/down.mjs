// 作業3: ダウンの段階・失血・止め・頭への銃弾。致死の判定を同じ所で検査する。
//   node tests/stage4.mjs 3
import fs from 'node:fs';
import path from 'node:path';
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import war from '../../src/engine/modes/war.js';
import { applyBulletHit, pvpDamage, capsOf } from '../../src/engine/combat.js';
import { stepStatus } from '../../src/engine/status.js';
import { WAR_DOWN, DBNO, downSec } from '../../src/engine/data/down.js';
import { warGun, warFall } from '../../src/war/guns.js';
import { WEAPONS } from '../../src/engine/data/weapons.js';
import { CLASS_LIST, CLASSES } from '../../src/war/classes.js';
import { heightAt } from '../../src/war/world.js';
import { park } from '../lib/park.mjs';

const OLD = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../baselines/S4-0.1.134/guns.json'), 'utf8')).guns;
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const game = (o = {}) => {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 7, roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }], ...o }), S = G.S; step(G, {});
  for (const a of S.actors) { a.ai = null; a.spawnProt = 0; }
  const p = S.actors[0], bot = S.actors.find(a => a.pid == null && a.team === 0), foe = S.actors.find(a => a.team === 1);
  return { G, S, w: G.w, m: S.m, p, bot, foe };
};
const fresh = (a, o = {}) => Object.assign(a, { alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, hp: a.maxHp, bleed: 0, swim: 0, veh: null, act: null, dmgBy: {}, lastHit: null, spawnProt: 0, stateT: 0, downT: 0, deployed: true, inj: { arm: 0, leg: 0, head: 0 }, revT: null }, o);
const bullet = (wid, owner, o = {}) => ({ wid, owner, k: 1, pellet: false, ...o });
const shoot = (X, v, wid, part, dist, ev, o) => applyBulletHit(X.S, X.w, v, bullet(wid, X.foe.id, o), part, v.x, v.y + 1.2, v.z, 0, 0, 1, dist, ev);

export default async function () {
  const { check, attempt, done } = suite('3', 'ダウンの段階・失血・止め・頭への銃弾');

  await attempt('倍率', async () => {
    const diff = [], ids = Object.keys(OLD);
    for (const id of ids) { const g = warGun(id), o = OLD[id]; for (const k of ['dmg', 'f0', 'f1', 'fm', 'head', 'gain']) if (g[k] !== o[k]) diff.push([id, k, o[k], g[k]]); }
    const want = ids.filter(id => OLD[id].mount || OLD[id].cat === 'sniper');
    check('変わった倍率は、狙撃銃の頭 1.9→1.95 と銃座の頭 1.5→2.5 だけ', diff.length === want.length && diff.every(d => d[1] === 'head' && (OLD[d[0]].mount ? d[2] === 1.5 && d[3] === 2.5 : d[2] === 1.9 && d[3] === 1.95)), `${ids.length}丁・${diff.map(d => d.join(' ')).join('、')}`);
    // 頭だけで倒す弾の数（体力・距離ごと）
    const n = (g, hp, d) => Math.ceil(hp / (g.dmg * g.head * warFall(g, d)) - 1e-9), far = [0, 10, 18, 50, 100, 200, 400, 800, 1200], bad = [], one = [];
    for (const id of ids) for (const hp of [90, 100, 125]) for (const d of far) { const a = n(warGun(id), hp, d), b = n(OLD[id], hp, d); if (want.includes(id)) { if (a !== 1) bad.push([id, hp, d, a]); } else if (a !== b) bad.push([id, hp, d, b, a]); else if (a === 1 && d >= 10) one.push(id); }
    check('頭 1 発で倒れるのは狙撃銃と銃座（どの兵科・どの距離でも）。ほかの銃の発数は変わらない', !bad.length, bad.length ? bad.slice(0, 5) : `${ids.length}丁 × 体力3 × 距離${far.length}。前から1発の銃: ${[...new Set(one)].join(',') || 'なし'}`);
  });

  await attempt('致死の境目', async () => {
    const X = game(), { S, m } = X, bad = []; let n = 0;
    const guns = ['m4a1', 'akm', 'mp5', 'g17', 'at308', 'deagle', ...Object.keys(WEAPONS).filter(id => WEAPONS[id].mount).slice(0, 1)], sg = Object.keys(WEAPONS).find(id => WEAPONS[id].cat === 'shotgun');
    const f = { head: g => g.head, neck: () => 1.2, chest: () => 1, arm: () => 0.75, leg: () => 0.75 };
    // 期待: 体力が残れば立っている。尽きたら、頭・泳いでいる・4 回目は死亡、ほかはダウン（段階が 1 つ進む）。倒れている間は残りを削るだけ
    for (const v of [X.p, X.bot]) for (const cls of CLASS_LIST) for (const [wid, pellet] of [...guns.map(g => [g, false]), [sg, true]]) for (const part of Object.keys(f)) for (const st of [0, 1, 2, 3]) for (const how of ['full', 'edge', 'over', 'swim', 'down']) {
      const g = warGun(wid), hp0 = CLASSES[cls].hp, d = g.dmg * f[part](g) * warFall(g, 30);
      const hp = how === 'full' ? hp0 : how === 'edge' ? Math.min(hp0, d + 0.5) : Math.min(hp0, d);
      if (how === 'down' && !st) continue;
      fresh(v, { warCls: cls, maxHp: hp0, hp, dbnoCount: st, swim: how === 'swim' ? 1 : 0 });
      const left = 13; if (how === 'down') Object.assign(v, { down: true, hp: 0, dbno: left });
      const ev = []; shoot(X, v, wid, part, 30, ev, { pellet }); n++;
      let want;
      if (how === 'down') want = d >= left ? 'dead' : 'down'; else if (hp - d > 1e-9) want = 'up'; else want = part === 'head' || how === 'swim' || st >= 3 ? 'dead' : 'down';
      const got = v.dead ? 'dead' : v.down ? 'down' : 'up', N = k => ev.filter(e => e.e === k).length;
      const evOK = want === 'dead' ? N('kill') === 1 && N('down') === 0 : want === 'down' && how !== 'down' ? N('down') === 1 && N('kill') === 0 : N('down') + N('kill') === 0;
      const stOK = v.dbnoCount === (want === 'down' && how !== 'down' ? st + 1 : st) && (want !== 'down' || (v.hp === 0 && (how === 'down' ? Math.abs(v.dbno - (left - d)) < 1e-9 : v.dbno === DBNO)));
      if (got !== want || !evOK || !stOK) bad.push([v.pid != null ? '人' : 'ボット', cls, wid, part, st, how, hp.toFixed(1), d.toFixed(1), want, got]);
      m.scd = null;
    }
    check('部位×銃×体力の境目×段階×（満タン・ちょうど・残り0.5・泳ぎ・倒れている間）×兵科×人とボットが、決めた規則どおり', !bad.length, bad.length ? bad.slice(0, 4) : n + '通り');
    // 頭が決め手でなければダウンできる（頭に当たった後、胴で倒れる）
    fresh(X.p, { hp: 100, maxHp: 100 }); const e1 = []; shoot(X, X.p, 'm4a1', 'head', 10, e1); for (let i = 0; i < 6 && !X.p.down && X.p.alive; i++) shoot(X, X.p, 'm4a1', 'chest', 10, e1);
    check('頭に当たっていても、決め手が胴ならダウンする', X.p.down && X.p.alive && e1.filter(e => e.e === 'down').length === 1);
  });

  await attempt('倒れていられる時間', async () => {
    const { G, S, m, p, foe } = game(), got = [];
    for (const st of [0, 1, 2]) {
      fresh(p, { dbnoCount: st }); m.respawn = []; m.scd = null;
      const ev = []; pvpDamage(S, p, 500, foe, 'chest', 0, 1, ev, 'bullet');
      const T = downSec(p); let n = 0; const seen = []; while (p.alive && n < 4000) { for (const e of step(G, { [p.id]: idle(p) })) if (e.id === p.id && (e.e === 'kill' || e.e === 'down')) seen.push(e.e + ':' + e.kind); n++; }
      got.push([p.dbnoCount, T, n, seen.join()]);
    }
    check('1 回目 30 秒・2 回目 20 秒・3 回目 10 秒で死ぬ（1 こまのずれまで）', got.every(([c, T, n, s], i) => c === i + 1 && T === WAR_DOWN[i] && Math.abs(n - T * 60) <= 1 && s === 'kill:bleed'), got.map(g => `${g[0]}回目 ${(g[2] / 60).toFixed(2)}秒`).join('・'));
    // 4 回目は、頭でなくても倒れずに死ぬ
    const r = []; for (const kind of ['bullet', 'melee', 'fall', 'fire', 'bleed']) { fresh(p, { dbnoCount: 3 }); const ev = []; if (kind === 'bleed') { p.hp = 0.001; p.bleed = 1; stepStatus(S, G.w, 1 / 60, ev); } else pvpDamage(S, p, 500, foe, 'chest', 0, 1, ev, kind); r.push([kind, p.dead && !p.down && ev.filter(e => e.e === 'kill').length === 1 && !ev.some(e => e.e === 'down')]); }
    check('4 回目はダウンせずに死ぬ（銃・近接・落下・火・失血）', r.every(q => q[1]), r.map(q => q.join(' ')).join('・'));
    // 止め: どの段階でも残りは 20 から。同じ弾数で止めを刺せる
    const k = []; for (const st of [0, 1, 2]) { fresh(p, { dbnoCount: st }); const ev = []; pvpDamage(S, p, 500, foe, 'chest', 0, 1, ev, 'bullet'); let c = 0; while (p.alive && c < 9) { shoot({ S, w: G.w, foe }, p, 'm4a1', 'leg', 10, ev); c++; } k.push(c); }
    check('止めに要る弾の数は、どの段階でも同じ', new Set(k).size === 1 && k[0] >= 1, 'M4A1 の脚 ' + k.join('・') + ' 発');
  });

  await attempt('段階が戻る時・戻らない時', async () => {
    const { G, S, m, p, foe } = game(), mate = S.actors.find(a => a.team === 0 && a !== p);
    fresh(p); pvpDamage(S, p, 500, foe, 'chest', 0, 1, [], 'bullet');
    mate.pid = 50; fresh(mate, { warCls: 'medic' }); if (!mate.inv.gear.some(g => g.id === 'bandage')) mate.inv.gear.push({ id: 'bandage', n: 5, n0: 5 });
    p.yaw = 0; p.fallYaw = 0; mate.x = p.x + 0.6; mate.z = p.z + 0.4; mate.y = p.y; mate.yaw = Math.atan2(p.x - mate.x, p.z - mate.z);
    const t0 = m.tickets[0]; step(G, { [mate.id]: idle(mate, { act: [{ a: 'op', k: 'person', id: p.id, op: 'revive' }] }) });
    const d0 = p.dbno; for (let i = 0; i < 60; i++) step(G, { [mate.id]: idle(mate) }); const held = p.dbno === d0;
    for (let i = 0; i < 400 && p.down; i++) step(G, { [mate.id]: idle(mate) });
    check('衛生が起こしても段階は戻らない。起こしている間は残りが減らない。チケットは減らない', !p.down && p.alive && p.dbnoCount === 1 && held && Math.abs(m.tickets[0] - t0) < 1e-9 + 0.5, `段階 ${p.dbnoCount}・体力 ${p.hp}・チケット ${t0}→${m.tickets[0]}`);
    pvpDamage(S, p, 500, foe, 'chest', 0, 1, [], 'bullet'); check('起きた後にまた倒れると 2 回目（20 秒）', p.down && p.dbnoCount === 2 && downSec(p) === 20);
    // 死んで出直すと 0 から。チケットは出た時に 1 減る
    m.flags.forEach(f => { f.owner = -1; f.prog = 0; }); m.respawn = []; const ev = []; pvpDamage(S, p, 500, foe, 'chest', 0, 1, ev, 'bullet'); war.onEvents(S, G.w, ev);
    const t1 = m.tickets[0]; let t2 = null; for (let i = 0; i < 900 && !p.alive; i++) { step(G, { [p.id]: idle(p, i === 5 ? { act: [{ a: 'warDeploy', at: 'hq', cls: 'assault' }] } : {}) }); if (!p.alive) t2 = m.tickets[0]; }
    check('出撃し直すと段階は 0。チケットは死んだ時ではなく、出撃が成立した時に 1 減る', p.alive && p.dbnoCount === 0 && t2 === t1 && m.tickets[0] === t1 - 1, `${t1}→${t2}→${m.tickets[0]}`);
  });

  await attempt('失血', async () => {
    const { G, S, w, m, p, bot, foe } = game();
    for (const v of [p, bot]) {
      fresh(v, { hp: 1.5, bleed: 1 }); v.lastHit = { by: foe.id, t: S.t, part: 'leg', kind: 'bullet' }; v.dmgBy = { [foe.id]: 60 }; m.scd = null; foe.stats = { ...foe.stats, sc: 0, k: 0 }; const d0 = v.stats.d;
      const seen = []; let n = 0; while (!v.down && v.alive && n < 200) { for (const e of step(G, {})) if (e.id === v.id && ['down', 'kill', 'score'].includes(e.e)) seen.push(e); n++; }
      const sc = foe.stats.sc, ok1 = v.down && v.alive && v.dbnoCount === 1 && v.hp === 0 && v.bleed === 0 && v.dbno > 19.9 && Math.abs(n - 90) <= 2;
      let k = 0; while (v.alive && k < 2000) { for (const e of step(G, {})) if (e.id === v.id && ['down', 'kill'].includes(e.e)) seen.push(e); k++; }
      check(`${v === p ? '人' : 'ボット'}: 失血で体力が尽きるとダウン（段階が 1 つ進む・出血は止まる）。30 秒後に死ぬ。記録・点・キルは 1 回だけ`, ok1 && seen.map(e => e.e + ':' + e.kind + ':' + e.by).join() === `down:bleed:${foe.id},kill:bleed:${foe.id}` && sc === 200 && foe.stats.sc === 200 && foe.stats.k === 1 && v.stats.d === d0 + 1 && Math.abs(k - 1800) <= 1, `${n}こまで倒れ、${k}こまで死亡・点 ${foe.stats.sc}・キル ${foe.stats.k}`);
      m.respawn = [];
    }
    fresh(p, { hp: 0.001, bleed: 1, swim: 1 }); const e1 = []; stepStatus(S, w, 1 / 60, e1);
    check('泳いでいる間の失血は、今までどおり死亡（体力 0 で泳ぎ続けない）', p.dead && !p.down && e1.filter(e => e.e === 'kill').length === 1);
    // 同じこまに失血と直撃（どちらが先でも、段階は 1 つ・点は 1 回）
    const rows = [];
    for (const [name, first, dmg] of [['失血が先', 'bleed', 'm4a1'], ['直撃が先', 'hit', 'm4a1'], ['失血が先・強い弾', 'bleed', 'at308']]) {
      fresh(p, { hp: 0.01, bleed: 1 }); p.lastHit = { by: foe.id, t: S.t, part: 'leg', kind: 'bullet' }; m.scd = null; m.respawn = []; foe.stats = { ...foe.stats, sc: 0, k: 0 }; const d0 = p.stats.d, ev = [];
      const B = () => stepStatus(S, w, 1 / 60, ev), H = () => shoot({ S, w, foe }, p, dmg, 'chest', 10, ev);
      if (first === 'bleed') { B(); H(); } else { H(); B(); }
      war.onEvents(S, w, ev); const c = k => ev.filter(e => e.e === k && e.id === p.id).length;
      rows.push([name, p.dbnoCount, c('down'), c('kill'), foe.stats.sc, foe.stats.k, p.stats.d - d0, p.alive]);
    }
    check('失血と直撃が同じこまでも、段階・点・記録は 1 回だけ', rows.every(([, st, d, k, sc, kk, dd, al]) => st === 1 && d === 1 && k === (al ? 0 : 1) && sc === 200 && kk === (al ? 0 : 1) && dd === (al ? 0 : 1)), rows.map(r => r.join(' ')).join('／'));
    // ダウン中に出血の値が残っていても、もう一度倒れない
    fresh(p); pvpDamage(S, p, 500, foe, 'chest', 0, 1, [], 'bullet'); p.bleed = 1; const e3 = []; for (let i = 0; i < 300; i++) stepStatus(S, w, 1 / 60, e3); check('ダウン中は失血で二重に倒れない', p.dbnoCount === 1 && p.hp === 0 && !e3.length);
  });

  await attempt('乗り物の中', async () => {
    const { G, S, m, p } = game({ size: 'medium', bots: true }); park(G); const v = S.veh.find(q => q.team === 0 && q.type === 'humvee');
    const put = () => { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); p.x = v.x + c * 2.2; p.z = v.z - s * 2.2; p.y = heightAt(G.w, p.x, p.z); };
    fresh(p); put(); step(G, { [p.id]: idle(p, { act: [{ a: 'vehIn' }] }) }); const inV = !!p.veh;
    p.hp = 0.5; p.bleed = 1; const ev = []; for (let i = 0; i < 60; i++) ev.push(...step(G, { [p.id]: idle(p) }));
    check('乗り物の中で失血しても 1 回だけダウンし、車から降ろされる', inV && p.down && !p.veh && p.dbnoCount === 1 && ev.filter(e => e.e === 'down' && e.id === p.id).length === 1, `乗った ${inV}・降りた ${!p.veh}`);
    void m;
  });

  await attempt('射撃場', async () => {
    const G = createGame({ map: 'range', mode: 'war', wmode: 'range', seed: 3, bots: false }); step(G, {}); const S = G.S, p = S.actors[0]; fresh(p, { hp: 0.001, bleed: 1 }); const ev = []; stepStatus(S, G.w, 1 / 60, ev);
    check('射撃場はダウンなし（今までどおり）', p.dead && !p.down);
  });

  await attempt('実際の弾', async () => {
    // 引き金を引いて当てる: 頭が決め手なら倒れずに死に、KIA の記録は「頭」が 1 つ
    const { G, S, p, foe } = game({ rules: { guard: false } }); for (const a of S.actors) if (a !== p && a !== foe) { a.alive = false; a.dead = true; } // 2 人とも本陣の中なので、作業6.9 の保護を切る
    foe.pid = 60; foe.x = p.x + 12; foe.z = p.z; foe.y = heightAt(G.w, foe.x, foe.z); fresh(p, { hp: 20 }); fresh(foe); const all = [];
    for (let i = 0; i < 90; i++) step(G, { [foe.id]: idle(foe), [p.id]: idle(p) });
    for (let i = 0; i < 240 && p.alive && !p.down; i++) { const hd = capsOf(S, p).find(c => c.part === 'head'), ex = foe.x, ey = foe.y + 1.6, ez = foe.z, tx = (hd.a[0] + hd.b[0]) / 2, ty = (hd.a[1] + hd.b[1]) / 2, tz = (hd.a[2] + hd.b[2]) / 2; const yaw = Math.atan2(tx - ex, tz - ez), pitch = Math.atan2(ty - ey, Math.hypot(tx - ex, tz - ez)); all.push(...step(G, { [foe.id]: idle(foe, { yaw, pitch, ads: true, fire: i > 40 && i % 30 === 0 }), [p.id]: idle(p) })); }
    const hit = all.filter(e => e.e === 'hit' && e.id === p.id), k = all.filter(e => e.e === 'kill' && e.id === p.id);
    check('実際に撃って頭で仕留めると、ダウンを経ずに死亡（ヘッドショットの記録が 1 つ）', hit.length && hit.at(-1).part === 'head' && p.dead && k.length === 1 && k[0].hs && !all.some(e => e.e === 'down'), `当たり ${hit.map(e => e.part).join(',')}`);
  });
  return done();
}
