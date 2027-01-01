// 作業9: 実機で出た3点のうち、画面を使わずに確かめられる所。本陣から撃つと、当たりの判定より前に保護が終わる・弾倉は1発ずつ移る。
//   node tests/stage4.mjs 9
// 期待値は STAGE4-RESEARCH-9.md の「決めた形」から（実装の定数は読まない）
import { suite } from './lib.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import { makeInventory, makeWeapon, curWeapon, magCap } from '../../src/engine/actor.js';
import { WEAPONS } from '../../src/engine/data/weapons.js';
import { CLASSES, classLoadout, classGuns, classSecs } from '../../src/war/classes.js';
import { heightAt, los } from '../../src/war/world.js';
import { VEH, vehEnter, vehExit } from '../../src/war/vehicles.js';
import { pvpDamage } from '../../src/engine/combat.js';
import { dropMag } from '../../src/engine/weapon.js';
import { park } from '../lib/park.mjs';

const R = { medium: 130, large: 150 }, PROT = 3;                                    // 本陣の円・拠点などから出た時の保護
const OUT = 0.9, ROUND = 0.3, NEXT = 0.5, IN = 0.6, STOP = 0.35, GRACE = 0.25, SEAT = 0.75, BELT = 5, WALK = 0.8; // まとめる: 出す・1発・替える・しまう・やめて銃を上げる・始めの誤操作よけ・1発の中で押し込む所・ベルト・歩く速さ
const T1 = 1 / 60;
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);

function arena(size, o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 6, ...o }), { S, w } = G; park(G); step(G, {});
  S.actors.forEach((a, i) => { a.ai = null; a.pid = 100 + i; });
  const put = (a, x, z, yaw) => { Object.assign(a, { x, z, y: heightAt(w, x, z), vx: 0, vz: 0, vy: 0, air: false }); if (yaw != null) a.yaw = yaw; };
  const go = (n, inp = {}, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive) { const q = inp[a.id]; I[a.id] = idle(a, (typeof q === 'function' ? q(i) : q) || {}); } for (const v of S.veh) v.idleT = 0; L.push(...step(G, I)); } return L; };
  const from = (t, r, ang = 0) => { const h = S.m.hq[t], e = S.m.hq[1 - t], b = Math.atan2(e[0] - h[0], e[1] - h[1]) + ang; return [h[0] + Math.sin(b) * r, h[1] + Math.cos(b) * r]; };
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); Object.assign(a.ws, { slot: 0, next: -1, st: 'ready', t: 0, gear: null, so: 0, cs: null }); };
  const team = (t) => S.actors.filter(a => a.team === t), heal = (a) => Object.assign(a, { hp: a.maxHp, bleed: 0, down: false, dbno: 0, stun: 0, supp: 0 });
  const board = (v, seats) => seats.forEach(a => { if (a) { a.x = v.x; a.z = v.z; vehEnter(S, w, a, [], { id: v.id, spawn: true }); } });
  const bullet = (at, foe) => S.bullets.push({ x: at.x + 6, y: at.y + 1.2, z: at.z, vx: -800, vy: 0, vz: 0, pen: 900, pen0: 900, k: 1, owner: foe.id, team: foe.team, wid: 'm4a1', cal: '556', am: 'fmj', t: 0, dist: 0, pellet: false });
  return { G, S, w, m: S.m, put, go, from, cls, team, heal, board, bullet };
}

export default async function () {
  const { check, attempt, done } = suite('9', '本陣から撃つ・弾倉をまとめる');

  // ---- 1. 本陣から撃つ
  await attempt('本陣の中で攻撃する', () => {
    for (const size of ['medium', 'large']) for (const t of [0, 1]) {
      const X = arena(size), { S, put, go, from, cls, team, heal } = X, [a, b, c] = team(t), foe = team(1 - t)[0], at = (q, r, g) => put(q, ...from(t, r, g)), hit = (q) => { const h = q.hp; pvpDamage(S, q, 5, foe, 'chest', 0, 1, [], 'bullet'); const d = q.hp < h; heal(q); return d; }, nm = `${size === 'medium' ? 64 : 128}人・${t ? '東' : '西'}`;
      cls(a, 'assault'); at(a, 40); at(b, 45, 0.3); go(90, {}, () => { at(a, 40); at(b, 45, 0.3); }); const p0 = !hit(a), L = go(1, { [a.id]: { fire: true } }, () => at(a, 40)), shot = L.some(e => e.e === 'shot' && e.id === a.id), h1 = hit(a), other = !hit(b);
      go(60 * 70, {}, () => { at(a, 40); at(b, 45, 0.3); }); const h70 = hit(a), b70 = !hit(b); at(a, R[size] + 8); go(5, {}, () => at(a, R[size] + 8)); at(a, 40); go(30, {}, () => at(a, 40)); const back = hit(a);
      check(`${nm}: 本陣の中で撃てる。撃ったこまで保護が終わり、本陣の中でも傷つく。70秒たっても、出て戻っても戻らない。撃っていない味方の保護は続く`, p0 && shot && h1 && other && h70 && b70 && back && a.spawnProt === 0 && a.hqProt === 0, { 撃つ前: p0, 撃てた: shot, 傷つく: [h1, h70, back], 味方: [other, b70] }); void c;
    }
  });

  await attempt('判定より前に終わる', () => {
    const X = arena('medium'), { S, w, put, go, from, cls, team, heal, board, bullet } = X, [a, drv, gun, cmd] = team(0), foe = team(1)[0]; for (const q of S.actors) if (![a, drv, gun, cmd, foe].includes(q)) { q.alive = false; q.dead = true; } S.m.respawn.length = 0;
    const [x, z] = from(0, 60, 0.5), res = {}; for (const fire of [true, false]) { cls(a, 'assault'); Object.assign(a, { spawnProt: PROT, hqProt: 1 }); go(90, {}, () => put(a, x, z, 0)); heal(a); bullet(a, foe); put(a, x, z, 0); const L = go(1, { [a.id]: { yaw: 0, fire } }); res[fire ? '撃つ' : '撃たない'] = [L.some(e => e.e === 'shot' && e.id === a.id), a.hp < a.maxHp]; heal(a); }
    check('人: 撃ったのと同じこまに飛んできた弾が当たる。撃たなければ当たらない', res.撃つ[0] && res.撃つ[1] && !res.撃たない[0] && !res.撃たない[1], res);
    // 戦車: 砲手が撃ったこまの爆発が、車を傷つける
    const v = S.veh.find(q => q.team === 0 && q.type === 'm1'); board(v, [drv, gun, cmd]); go(60); const out = {}; for (const q of [drv, gun, cmd]) Object.assign(q, { spawnProt: PROT, hqProt: 1 }); v.prot = 1;
    for (const fire of [false, true]) { const h = v.hp; S.blasts.push({ x: v.x + VEH.m1.W / 2, y: v.y + 0.5, z: v.z, fall: 0.6, by: foe.id, t: 0, kind: 'c4', r: 7, dmg: 500 }); const L = go(1, { [gun.id]: { yaw: v.yaw, fire } }); out[fire ? '撃つ' : '撃たない'] = [L.some(e => e.e === 'shot'), v.hp < h, v.prot]; }
    check('戦車: 砲手が撃ったのと同じこまの爆発が、車を傷つける。撃たなければ傷つかない', out.撃つ[0] && out.撃つ[1] && out.撃つ[2] === 0 && !out.撃たない[1] && out.撃たない[2] === 1, out);
    check('戦車: 砲手が撃つと、運転する人と車長の本陣の保護も終わる（守られているのは誰もいない）', [drv, gun, cmd].every(q => q.spawnProt === 0 && q.hqProt === 0), [drv, gun, cmd].map(q => q.hqProt)); for (const q of [drv, gun, cmd]) vehExit(S, w, q, []);
  });

  await attempt('乗り物の武器', () => {
    const rows = [], keep = []; for (const [type, seats, who] of [['m1', 3, 1], ['m1', 3, 2], ['t90', 3, 1], ['lav25', 2, 0], ['btr82', 2, 0], ['humvee_m2', 5, 4], ['tigr_mg', 5, 4]]) {
      const own = ['t90', 'btr82', 'tigr_mg'].includes(type) ? 1 : 0, X = arena('medium'), { S, go, team, board } = X, T = team(own).slice(0, Math.min(6, seats)), v = S.veh.find(q => q.type === type && q.team === own), o = S.veh.find(q => q !== v && q.team === own); board(v, T); go(30); const prot = () => [v.prot, ...T.map(q => q.hqProt)].join(''); for (const q of T) Object.assign(q, { spawnProt: PROT, hqProt: 1 }); v.prot = 1;
      // 撃つ物のない席（運転・助手など）で撃つを押しても終わらない
      const passive = T.filter((q, i) => { const s = VEH[type].seats[q.veh.seat]; return !(s.gun || s.fire || (s.cmdr && VEH[type].cmg)); }); go(20, Object.fromEntries(passive.map(q => [q.id, { fire: true, yaw: v.yaw }]))); if (passive.length) keep.push([type, passive.map(q => VEH[type].seats[q.veh.seat].nm).join('・'), prot()]);
      const g = T.find(q => q.veh.seat === who), L = go(90, { [g.id]: { yaw: v.yaw, fire: true } }); rows.push([type, VEH[type].seats[who].nm, L.some(e => e.e === 'shot' && e.id === g.id), prot(), o.prot]);
    }
    check('戦車の砲と車長の機関銃・装甲車・銃座: 本陣の中で撃てて、撃つとその車と乗っている全員の保護が終わる。ほかの車は続く', rows.every(r => r[2] && !/1/.test(r[3]) && r[4] === 1), rows.map(r => r.join(' ')).join(' / '));
    check('撃つ物のない席で撃つを押しても、保護は終わらない', keep.length >= 4 && keep.every(r => !/0/.test(r[2])), keep.map(r => r.join(' ')).join(' / '));
    // 荷台から自分の銃で撃つ
    const X = arena('medium'), { S, go, team, board, cls } = X, T = team(0).slice(0, 6), v = S.veh.find(q => q.team === 0 && VEH[q.type].seats.some(s => s.fire)) || null; if (v) { for (const q of T) cls(q, 'assault'); board(v, T); go(30); for (const q of T) Object.assign(q, { spawnProt: PROT, hqProt: 1 }); v.prot = 1; const g = T.find(q => q.veh && VEH[v.type].seats[q.veh.seat].fire), L = go(90, { [g.id]: { yaw: v.yaw + VEH[v.type].seats[g.veh.seat].yaw, fire: true } }); check('荷台・後ろの席から自分の銃で撃っても同じ', L.some(e => e.e === 'shot' && e.id === g.id) && v.prot === 0 && T.every(q => q.hqProt === 0), [v.type, v.prot, T.map(q => q.hqProt).join('')]); } else check('荷台のある車がある', false);
    // 途中から乗った人: 守られた人が、もう撃った車に乗っても車は守られない。撃った人が守られた車に乗っても、車の保護はその人が車から撃つまで続く
    { const Y = arena('medium'), { S: s, go: g2, team: t2, board: b2 } = Y, [p, q, r] = t2(0), v2 = s.veh.find(k => k.type === 'm1' && k.team === 0); Object.assign(p, { spawnProt: 0, hqProt: 0 }); b2(v2, [p]); g2(20); const kept = v2.prot; b2(v2, [q]); Object.assign(q, { spawnProt: PROT, hqProt: 1 }); g2(40, { [q.id]: { yaw: v2.yaw, fire: true } }); const ended = v2.prot; Object.assign(r, { spawnProt: PROT, hqProt: 1 }); b2(v2, [r]); g2(20); check('撃った後の人が守られた車に乗っても、車の保護は続く。その車で撃てば終わり、後から守られた人が乗っても戻らない', kept === 1 && ended === 0 && v2.prot === 0, [kept, ended, v2.prot]); }
  });

  await attempt('ボットも同じ', () => {
    // 本陣の線の内側のボットから見える所（線の外）に、敵を立たせる: 撃つまで傷つかず、撃ったこまで終わる
    const X = arena('medium'), { S, w, go, team, put, from } = X, T = team(0).slice(0, 4), foe = team(1)[0]; for (const a of S.actors) if (a !== foe && !T.includes(a)) { a.alive = false; a.dead = true; } S.m.respawn.length = 0;
    let spot = null; for (let q = 0; q < 60 && !spot; q++) { const an = (q % 2 ? -1 : 1) * (q >> 1) * 0.06, f = from(0, R.medium + 14, an), P = T.map((_, i) => from(0, R.medium - 28, an + (i - 1.5) * 0.05)); if ([f, ...P].some(p => w.waterAt(p[0], p[1])) || P.some(p => !los(w, f[0], heightAt(w, ...f) + 1.5, f[1], p[0], heightAt(w, ...p) + 1.5, p[1]))) continue; spot = { f, P }; }
    const G = X.G; T.forEach((a, i) => { a.pid = null; a.ai = { type: 'war', skill: 'bot2' }; put(a, ...spot.P[i], Math.atan2(spot.f[0] - spot.P[i][0], spot.f[1] - spot.P[i][1])); Object.assign(a, { spawnProt: PROT, hqProt: 1 }); }); let first = null, bad = 0, n = 0, late = 0, hurt = 0;
    for (let i = 0; i < 60 * 20; i++) { put(foe, ...spot.f); Object.assign(foe, { hp: 100, alive: true, down: false, dead: false, spawnProt: 0, oob: 0 }); const P = T.map(a => a.hqProt), H = T.map(a => a.hp); for (const [k, a] of T.entries()) if (P[k]) pvpDamage(S, a, 3, foe, 'chest', 0, 1, [], 'bullet'); T.forEach((a, k) => { if (P[k] && a.hp < H[k]) hurt++; }); const L = step(G, { [foe.id]: idle(foe) }); for (const q of L) if (q.e === 'shot') { const a = S.byId[q.id], k = T.indexOf(a); if (k < 0) continue; const c = S.m.hq[0], inB = Math.hypot(a.x - c[0], a.z - c[1]) < R.medium; if (inB && P[k]) { n++; first ??= i / 60; if (a.hqProt || a.spawnProt > 0) bad++; } else if (inB) late++; } }
    check('ボットも本陣の中から撃つ。撃つまでは傷つかず、撃ったこまで自分の保護が終わる', n >= 2 && bad === 0 && hurt === 0 && late > 0, `守られたまま撃ち始めた ${n}人（始めは ${first == null ? '－' : first.toFixed(1)}秒）・撃っても終わらなかった ${bad}・撃つ前に傷ついた ${hurt}・終わった後の射撃 ${late}発`);
    // 始めの射撃を待つ時間は 90 秒（2027-01-01 18:48 の承認。前は 60 秒）。0.1.159 から、等倍で 220m 先は撃たないので、この種の始めの射撃は 59.1 秒から 78.4 秒になった。「撃てない」が出ないことの見方は変えていない
    const ev = new Set(); let shotAt = null; { const g = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 11, roster: [] }); for (let i = 0; i < 60 * 90; i++) for (const q of step(g, {})) { ev.add(q.e); if (q.e === 'shot') shotAt ??= i / 60; } } check('「撃てない」を知らせる出来事は、もう出ない', !ev.has('locked') && ev.has('shot'), `${[...ev].length}種類の出来事・始めの射撃 ${shotAt == null ? 'なし' : shotAt.toFixed(1) + '秒'}（90秒まで見る）`);
  });

  // ---- 2. 弾倉をまとめる
  const solo = () => { const G = createGame({ map: 'riverbend', mode: 'war', size: 'small', seed: 3, bots: false }), S = G.S; step(G, {}); const me = S.actors[0]; for (let i = 0; i < 90; i++) step(G, { [me.id]: idle(me) }); const tick = (o) => step(G, { [me.id]: idle(me, o) }); const set = (id, mags, mag, slot = 0) => { me.inv.w[slot] = makeWeapon({ id }); const g = me.inv.w[slot]; g.mags = mags.slice(); g.mag = mag ?? Math.max(1, Math.floor(magCap(g) / 2)); if (WEAPONS[id].chamber) g.ch = 1; Object.assign(me.ws, { slot, next: -1, st: 'ready', t: 0, rk: null, so: 0, cs: null, trigWas: false, pend: false, useHold: false }); Object.assign(me, { act: null, melee: null, vault: null, down: false, hp: 100 }); return g; }; return { G, S, me, tick, set }; };
  // 期待する移し方: いちばん多い弾倉へ、少ない弾倉から。[移した後の弾倉, 使う弾倉ごとの回数, 時間]
  const plan = (cap, mags, u) => { const M = mags.slice(), P = M.map((n, i) => [n, i]).filter(q => q[0] > 0 && q[0] < cap).sort((a, b) => b[0] - a[0]), to = P[0][1], seg = []; for (let k = P.length - 1; k >= 1 && M[to] < cap; k--) { const s = P[k][1], n = Math.min(cap - M[to], M[s]); M[s] -= n; M[to] += n; seg.push([s, n, Math.ceil(n / u)]); } return { M, to, seg, T: OUT + IN + (seg.length - 1) * NEXT + seg.reduce((s, q) => s + q[2], 0) * ROUND }; };
  const guns = [...new Set(Object.keys(CLASSES).flatMap(c => [...classGuns(c), ...classSecs(c)]))], withMags = guns.filter(id => makeWeapon({ id }).mags);

  await attempt('移し方と時間', () => {
    const { me, tick, set } = solo(), bad = [], one = [], rows = []; let n = 0;
    for (const id of withMags) { const cap = magCap(makeWeapon({ id })), u = id === 'm249' ? BELT : 1, f = (k) => Math.max(1, Math.min(cap - 1, Math.round(cap * k)));
      for (const mags of [[cap, f(0.6), f(0.4)], [f(0.9), f(0.8), 1], [f(0.3), f(0.25), f(0.2)]]) { if (mags.filter(q => q < cap).length < 2) continue; const g = set(id, mags, null, WEAPONS[id].cat === 'pistol' ? 1 : 0), mag0 = g.mag, ch0 = g.ch, P = plan(cap, mags, u), ev = tick({ act: [{ a: 'consol' }] }), dur = me.ws.rd; n++; if (me.ws.st !== 'consol') { bad.push(`${id} 始まらない`); continue; }
        // 1 こまごと: 移った弾は 1 回分まで・合計は変わらない・銃の弾倉は動かない
        let was = g.mags.slice(), k = 0, at = []; while (me.ws.st === 'consol' && k < 60 * 60) { const L = tick(); k++; ev.push(...L); if (me.ws.st !== 'consol') break; const d = g.mags[P.to] - was[P.to]; if (d) at.push([k * T1, d]); if (d > u || d < 0 || g.mags.reduce((a, b) => a + b, 0) !== mags.reduce((a, b) => a + b, 0) || g.mag !== mag0 || g.ch !== ch0) one.push(`${id} ${k}こま目 ${was} → ${g.mags}`); was = g.mags.slice(); }
        const want = P.M.filter(q => q > 0), t = k * T1, times = []; { let q = OUT; P.seg.forEach((s, i) => { for (let j = 0; j < s[2]; j++) times.push(q + (j + SEAT) * ROUND); q += s[2] * ROUND + (i < P.seg.length - 1 ? NEXT : 0); }); }
        if (g.mags.join() !== want.join() || Math.abs(dur - P.T) > 0.001 || Math.abs(t - P.T) > 0.035 || at.length !== times.length || at.some((q, i) => Math.abs(q[0] - times[i]) > 0.035) || ev.filter(e => e.e === 'magRd').length !== times.length || ev.filter(e => e.e === 'consoled').length !== 1) bad.push(`${id} ${mags} → ${g.mags}（${want}） ${t.toFixed(2)}秒（${P.T.toFixed(2)}）・音 ${ev.filter(e => e.e === 'magRd').length}/${times.length}`);
        if (['m4a1', 'g17', 'rpk', 'm249'].includes(id) && mags[0] === cap) rows.push(`${id} ${mags.slice(1).join('と')} → ${t.toFixed(1)}秒`); } }
    check(`弾倉のある銃 ${withMags.length} 丁で、いちばん多い弾倉へ少ない弾倉から移る。時間は 0.9 + 1発0.3 + 弾倉を替える0.5 + 0.6 秒（ベルトは5発ずつ）。移る時刻も合う（${n}通り）`, n > 90 && !bad.length, bad.slice(0, 4).join(' / ') || rows.join('・'));
    check('弾は 1 発ずつ（ベルトは 5 発ずつ）移り、途中のどのこまでも総数が変わらない。銃に入っている弾倉と薬室は変わらない', !one.length, one.slice(0, 3).join(' / ') || '全部のこま');
  });

  await attempt('途中でやめる', () => {
    const { S, me, tick, set } = solo(), bad = [], cap = 30, M = [18, 7, 9]; let n = 0;
    // どのこまでやめても、その時までに押し込んだ分だけが移っている
    const P = plan(cap, M, 1), times = []; { let q = OUT; P.seg.forEach((s, i) => { for (let j = 0; j < s[2]; j++) times.push([q + (j + SEAT) * ROUND, s[0]]); q += s[2] * ROUND + (i < P.seg.length - 1 ? NEXT : 0); }); }
    for (let k = 16; k * T1 < P.T - 0.05; k += 7) { const g = set('m4a1', M, 12); tick({ act: [{ a: 'consol' }] }); for (let i = 0; i < k; i++) tick(); const L = tick({ fire: true }), t = (k + 1) * T1, done = times.filter(q => q[0] <= t + 1e-6), edge = times.some(q => Math.abs(q[0] - t) < 0.02), w = M.slice(); for (const [, s] of done) { w[s]--; w[P.to]++; } n++; if (me.ws.st !== 'ready' || (!edge && g.mags.join() !== w.filter(q => q > 0).join()) || g.mags.reduce((a, b) => a + b, 0) !== 34 || !L.some(e => e.e === 'reloadx') || L.some(e => e.e === 'shot')) bad.push(`${t.toFixed(2)}秒 ${g.mags}（${w}）`); }
    check(`途中でやめると、そこまでに押し込んだ分だけが移っている（${n}か所で止めた）`, n > 40 && !bad.length, bad.slice(0, 4).join(' / ') || `7発と9発を18発の弾倉へ・${P.T.toFixed(1)}秒`);
    // やめ方ごと: 移した分は残る・総数は同じ・次に撃てるまで
    const how = { 撃つ: { fire: true }, 構える: { ads: true }, 走り直す: { sprint: true, mz: 1, act: [{ a: 'sprint' }] }, リロード: { act: [{ a: 'reload' }] }, 持ち替え: { act: [{ a: 'switch', slot: 1 }] }, 近接: { act: [{ a: 'melee' }] }, 包帯: { act: [{ a: 'gear', id: 'bandage' }] } }, rows = {};
    for (const [k, inp] of Object.entries(how)) { me.bleed = k === '包帯' ? 1 : 0; me.hp = k === '包帯' ? 60 : 100; const g = set('m4a1', [18, 12, 30], 12); if (k === '包帯') me.hp = 60; tick({ act: [{ a: 'consol' }] }); for (let i = 0; i < 120; i++) tick(); const before = g.mags.reduce((a, b) => a + b, 0); tick(inp); for (let i = 0; i < 3; i++) tick(k === '走り直す' ? { sprint: true, mz: 1 } : {}); const st = me.ws.st; rows[k] = [st, g.mags.reduce((a, b) => a + b, 0) === before + (0) && before === 60, g.mags[0] > 18 && g.mags[0] < 30, me.ws.cs == null]; me.act = null; me.melee = null; for (let i = 0; i < 90; i++) tick(); }
    check(`やめられる: ${Object.keys(how).join('・')}。どれも、移した分が残って総数は同じ`, Object.entries(rows).every(([k, r]) => (k === 'リロード' ? r[0] === 'reload' : r[0] !== 'consol') && r[1] && r[2] && r[3]), rows);
    // 倒れた・泳ぐ・乗り越える
    const st = {}; for (const [k, f] of [['倒れた', () => { me.down = true; me.dbno = 20; }], ['乗り越え', () => { me.vault = { t: 0, dur: 1, x0: me.x, z0: me.z, x1: me.x, z1: me.z, y0: me.y, y1: me.y, top: me.y }; }]]) { const g = set('m4a1', [18, 12, 30], 12); tick({ act: [{ a: 'consol' }] }); for (let i = 0; i < 120; i++) tick(); f(); tick(); tick(); st[k] = [me.ws.st !== 'consol', g.mags.reduce((a, b) => a + b, 0)]; me.down = false; me.dbno = 0; me.vault = null; me.hp = 100; for (let i = 0; i < 60; i++) tick(); }
    check('倒れる・乗り越えるでも止まり、弾は減らない', Object.values(st).every(q => q[0] && q[1] === 60), st); void S;
  });

  await attempt('撃てない・すぐ撃てる', () => {
    const { me, tick, set } = solo(), shots = (L) => L.filter(e => e.e === 'shot').length;
    // 始めの 0.25 秒は撃つを受けない（押し続ければ止まる）
    { set('m4a1', [18, 12, 30], 12); const L = tick({ act: [{ a: 'consol' }] }); let k = 0; while (me.ws.st === 'consol' && k < 60) { L.push(...tick({ fire: true })); k++; } const a = k * T1; set('m4a1', [18, 12, 30], 12); tick({ act: [{ a: 'consol' }] }); for (let i = 0; i < 12; i++) L.push(...tick({ fire: true })); for (let i = 0; i < 30; i++) L.push(...tick()); check(`始めの ${GRACE} 秒は、撃つを押しても止まらない（誤って触れた分）。押し続けていれば、そこで止まる。どちらも、その間に弾は出ない`, Math.abs(a - GRACE) < 0.04 && me.ws.st === 'consol' && shots(L) === 0, `押し続けて ${a.toFixed(2)}秒で止まる・0.2秒だけ押したら続く`); }
    // 引いたままなら、銃が上がってから撃つ。離したら撃たない。銃の弾倉は入ったまま
    const row = {}; for (const [k, hold] of [['引いたまま', true], ['離した', false]]) { const g = set('m4a1', [18, 12, 30], 12); tick({ act: [{ a: 'consol' }] }); for (let i = 0; i < 120; i++) tick(); let t = null, n = 0; for (let i = 0; i < 90; i++) { const s = shots(tick({ fire: hold || i < 3 })); n += s; if (s && t == null) t = (i) * T1; } row[k] = [t && +t.toFixed(2), n, g.mag]; }
    check(`撃つでやめると、銃を上げる ${STOP} 秒の後に、銃に残っている弾を撃てる（引いたままの時だけ）`, row.引いたまま[0] > STOP - 0.05 && row.引いたまま[0] < STOP + 0.06 && row.引いたまま[1] > 3 && row.離した[1] === 0 && row.離した[2] === 12, row);
    // 単発の銃でも、引いたままなら 1 発出る
    { set('hk417', [12, 5, 20], 9); tick({ act: [{ a: 'consol' }] }); for (let i = 0; i < 100; i++) tick(); let n = 0; for (let i = 0; i < 60; i++) n += shots(tick({ fire: true })); check('単発の銃も同じ（引き直さなくても、上がったら 1 発）', n === 1, `${n}発`); }
    // 終わりまで待てば、すぐ撃てる
    { set('m4a1', [18, 12, 30], 12); tick({ act: [{ a: 'consol' }] }); while (me.ws.st === 'consol') tick(); let t = null; for (let i = 0; i < 30 && t == null; i++) if (shots(tick({ fire: true }))) t = i * T1; check('終わりまで待てば、すぐ撃てる（しまう間に銃が上がっている）', t != null && t < 0.05, `${t}秒`); }
    // 構えたまま始めても止まらず、いったん構えが解ける。押し直すと止まる
    { set('m4a1', [18, 12, 30], 12); for (let i = 0; i < 60; i++) tick({ ads: true }); const a0 = me.ads; tick({ ads: true, act: [{ a: 'consol' }] }); for (let i = 0; i < 60; i++) tick({ ads: true }); const on = me.ws.st, a1 = me.ads; tick({ ads: false }); tick({ ads: true }); check('構えたまま始めると、構えが解けて続く。構え直すとやめる', a0 > 0.98 && on === 'consol' && a1 === 0 && me.ws.st === 'ready', [a0, on, a1, me.ws.st]); }
  });

  await attempt('歩く・乗り物・拾う', () => {
    const { G, S, me, tick, set } = solo(); const sp = (o, f) => { me.vx = me.vz = 0; for (let i = 0; i < 40; i++) tick({ ...o }); const x = me.x, z = me.z; if (f) f(); for (let i = 0; i < 40; i++) tick({ ...o }); return Math.hypot(me.x - x, me.z - z) / (40 * T1); };
    set('m4a1', [18, 5, 30], 12); const v0 = sp({ mz: 1 }), c0 = sp({ mz: 1, stance: 1 }); for (let i = 0; i < 60; i++) tick(); const m = (o) => { set('m4a1', [18, 5, 30], 12); tick({ act: [{ a: 'consol' }] }); const v = sp(o); return [v, me.ws.st, me.sprint]; }, v1 = m({ mz: 1 }), v2 = m({ mz: 1, sprint: true }), c1 = m({ mz: 1, stance: 1 });
    check(`まとめている間は歩ける（ふつうの ${WALK} 倍）・しゃがみも ${WALK} 倍・走れない`, Math.abs(v1[0] / v0 - WALK) < 0.03 && v1[1] === 'consol' && Math.abs(v2[0] / v0 - WALK) < 0.03 && !v2[2] && v2[1] === 'consol' && Math.abs(c1[0] / c0 - WALK) < 0.03, `歩き ${v0.toFixed(2)} → ${v1[0].toFixed(2)}・走ろうとして ${v2[0].toFixed(2)}・しゃがみ ${c0.toFixed(2)} → ${c1[0].toFixed(2)} m/秒`);
    // 途中で弾倉を拾っても、移す弾倉を取り違えない
    { const g = set('m4a1', [18, 12], 12); tick({ act: [{ a: 'consol' }] }); for (let i = 0; i < 100; i++) tick(); g.mags.push(22); while (me.ws.st === 'consol') tick(); check('途中で弾倉が増えても、始めに選んだ 2 本の間だけで移る', g.mags.slice().sort((a, b) => b - a).join() === '30,22', g.mags.join()); } void G; void dropMag; void S;
    // 乗り物: 運転・銃座・砲・車長ではできず、乗っていて始めた物も止まる。助手席・荷台ではできる
    const X = arena('medium'), rows = []; for (const [type, seat, ok] of [['humvee', 0, false], ['humvee', 1, true], ['humvee', 4, true], ['humvee_m2', 4, false], ['quad', 1, true], ['m1', 1, false], ['m1', 2, false], ['lav25', 0, false], ['lav25', 1, true]]) { const v = X.S.veh.find(q => q.type === type && q.team === 0), T = X.team(0).slice(0, 6); X.board(v, T.slice(0, Math.min(6, VEH[type].seats.length))); const a = T.find(q => q.veh && q.veh.seat === seat); X.cls(a, 'assault'); const g = a.inv.w[0]; g.mags = [18, 12, 30]; X.go(2, { [a.id]: (i) => ({ act: i ? null : [{ a: 'consol' }] }) }); const st = a.ws.st; for (const q of T) if (q.veh) vehExit(X.S, X.w, q, []); a.ws.st = 'ready'; a.ws.cs = null; rows.push([type, VEH[type].seats[seat].nm, st === 'consol', ok]); }
    check('乗り物では、手の空いている席だけでまとめられる', rows.every(r => r[2] === r[3]), rows.map(r => `${r[0]} ${r[1]} ${r[2] ? 'できる' : 'できない'}`).join('・'));
    { const v = X.S.veh.find(q => q.type === 'humvee' && q.team === 0), a = X.team(0)[0]; X.cls(a, 'assault'); a.inv.w[0].mags = [18, 12, 30]; X.go(100, { [a.id]: (i) => ({ act: i ? null : [{ a: 'consol' }] }) }); const s0 = a.ws.st; X.board(v, [a]); X.go(2); check('まとめている途中で運転席に乗ると止まり、弾は減らない', s0 === 'consol' && a.ws.st === 'ready' && a.inv.w[0].mags.reduce((p, q) => p + q, 0) === 60, [s0, a.ws.st, a.inv.w[0].mags]); }
  });

  await attempt('続けて押す・できない銃・保存', () => {
    const { me, tick, set } = solo(); { const g = set('m4a1', [20, 15, 8], 30); const seq = []; for (let k = 0; k < 3; k++) { tick({ act: [{ a: 'consol', hold: true }] }); while (me.ws.st === 'consol') tick(); seq.push(g.mags.slice().sort((a, b) => b - a).join('/')); } check('1 回で 1 本が満タン。もう 1 回押すと次の 1 本（残り 1 本になったら何も起きない）', seq.join(' → ') === '30/13 → 30/13 → 30/13', seq.join(' → ')); }
    { const g = set('m4a1', [20, 19, 18, 17, 6], 30); const seq = []; for (let k = 0; k < 4; k++) { tick({ act: [{ a: 'consol', hold: true }] }); while (me.ws.st === 'consol') tick(); seq.push(g.mags.slice().sort((a, b) => b - a).join('/')); } check('続けて押すと、1 本ずつ満タンになっていく', seq[0] === '30/19/18/13' && seq[1] === '30/30/18/2' && seq[2] === '30/30/20' && seq[3] === seq[2], seq.join(' → ')); }
    { const none = guns.filter(id => !makeWeapon({ id }).mags), r = none.map(id => { me.inv.w[0] = makeWeapon({ id }); const g = me.inv.w[0]; g.mag = 1; Object.assign(me.ws, { slot: 0, st: 'ready', t: 0, rk: null, cs: null }); tick({ act: [{ a: 'consol', hold: true }] }); return [id, me.ws.st]; }); check('弾倉のない銃（筒に 1 発ずつ込める散弾銃）では、まとめるは始まらない', r.length >= 1 && r.every(q => q[1] !== 'consol'), r.map(q => q[0]).join('・') || 'なし'); }
    // まとめている途中の試合を保存して戻すと、まったく同じに続く
    { const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 5, roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }] }), run = (g, n, first) => { const L = []; for (let i = 0; i < n; i++) { const p = g.S.actors.find(a => a.pid === 0); L.push(...step(g, { [p.id]: idle(p, { act: first && !i ? [{ a: 'consol' }] : null }) }).filter(e => e.id === p.id && /magRd|consol/.test(e.e)).map(e => e.e + g.S.t)); } return L; }; run(G, 120); const p = G.S.actors.find(a => a.pid === 0); p.inv.w[0].mags = [18, 12, 30]; p.ws.slot = 0; p.ws.st = 'ready'; run(G, 110, true); const data = JSON.parse(JSON.stringify(dump(G))), a = run(G, 240), m1 = p.inv.w[0].mags.join(), H = load(data), b = run(H, 240), q = H.S.actors.find(c => c.pid === 0); check('まとめている途中で保存して戻しても、残りの弾が同じ時刻に移る', a.length > 5 && a.join() === b.join() && m1 === q.inv.w[0].mags.join(), `${a.length}回・${m1}`); }
  });
  return done();
}
