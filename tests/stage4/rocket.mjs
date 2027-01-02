// 作業23（0.1.161）: RPG を、通常の銃と同じ手動リロードへ
//   node tests/stage4.mjs 25
// 期待値は、本人の指示（引き継ぎ 11・01-01 02:29・01-02 03:33）から: 自動装填をやめ、通常の銃と同じ手動リロードにする／歩く・走る・跳ぶ・持ち替える・構える・撃つ・倒れる・乗るなどで
//  続くか、やめるかを、ほかの武器とそろえる／装填 4.2 秒を出発点に、重さを反映する／ボットも同じ決まりで、ボットだけの例外は作らない／一人称でも三人称でも、手が弾頭を支えたまま装填する。
//  「銃と同じか」は、小銃・拳銃を同じ入力で動かした結果と比べる（決まりの定数は読まない）
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory, curWeapon } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { computePose, NBONE } from '../../src/engine/pose.js';
import { heightAt } from '../../src/war/world.js';
import { makeVehicle, vehEnter } from '../../src/war/vehicles.js';
import { fatal } from '../../src/engine/combat.js';
import { already } from '../../src/app/press.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const RL = { act: [{ a: 'reload' }] }, KINDS = [['小銃', 'assault', 0], ['拳銃', 'engineer', 1], ['RPG', 'engineer', 3]];

// 射撃場に 1 人。武器を空にして手に持つ
function one([, cls, slot], o = {}) {
  const G = createGame({ map: 'range', mode: 'war', wmode: 'range', seed: 3, bots: false }); step(G, {});
  const S = G.S, me = S.actors[0]; me.warCls = cls; me.warLo = classLoadout(cls); me.inv = makeInventory(me.warLo); me.ws.slot = 0; me.ws.st = 'ready'; me.ws.t = 0; me.yaw = 0;
  const ev = [], run = (n, q = {}, each) => { let i = 0; for (; i < n; i++) { for (const e of step(G, { [me.id]: idle(me, typeof q === 'function' ? q(i) : q) }) || []) if (e.id === me.id) ev.push({ ...e, t: S.t }); if (each && each(i) === false) break; } return i; };
  run(30); if (slot === 3) run(1, { act: [{ a: 'long' }] }); else if (slot) run(1, { act: [{ a: 'switch', slot }] }); run(120);
  const r = slot === 3; if (!o.full) { if (r) { run(1, { fire: true }); run(2); } else { const w = curWeapon(me); w.mag = 0; w.ch = 0; run(1); } }
  const X = { G, S, me, run, ev, slot, r, on: () => me.ws.st === 'reload' || me.ws.lt > 0, loaded: () => r ? me.inv.rpg.in : curWeapon(me) ? curWeapon(me).mag + (curWeapon(me).ch ? 1 : 0) : 0, spare: () => r ? me.inv.rpg.n : curWeapon(me).mags.length };
  ev.length = 0; return X;
}
// 1 つの入力の並びに、何が起きたか（銃とくらべるための短い言葉）
const TRY = {
  '空のまま待つ（1 秒）': (X) => { X.run(60); return X.on() || X.loaded() ? '勝手に込める' : '込めない'; },
  '空で引き金': (X) => { X.run(1, { fire: true }); X.run(30); return (X.ev.some(e => e.e === 'dry') ? '空撃ちの音' : '音なし') + (X.on() || X.loaded() ? '・勝手に込める' : '・込めない'); },
  'リロードを押す': (X) => { X.run(1, RL); X.run(2); return X.on() ? '始まる' : '始まらない'; },
  '走っている時に押す': (X) => { X.run(70, { mz: 1, sprint: true }); const s = X.me.sprint; X.run(1, { mz: 1, sprint: true, ...RL }); X.run(12, { mz: 1, sprint: true }); return `${s ? '走っていた' : '走っていない'}→${X.on() ? '込める' : '込めない'}・${X.me.sprint ? '走り続ける' : '走るのをやめる'}`; },
  'ダッシュを押したまま込め続ける': (X) => { X.run(1, RL); X.run(60, { mz: 1, sprint: true }); return X.on() && !X.me.sprint ? '走らずに込め続ける' : 'ちがう'; },
  'ダッシュを入れ直す': (X) => { X.run(1, RL); X.run(30, { mz: 1, sprint: true }); X.run(1, { mz: 1, sprint: true, act: [{ a: 'sprint' }] }); X.run(25, { mz: 1, sprint: true }); return `${X.on() ? '続ける' : 'やめる'}・${X.me.sprint ? '走る' : '走らない'}・${X.loaded() ? '入った' : '入っていない'}`; },
  '引き金': (X) => { X.run(1, RL); X.run(30); const n = X.ev.filter(e => e.e === 'shot' || e.e === 'launch').length; X.run(24, (i) => ({ fire: i % 6 < 3 })); return `${X.ev.filter(e => e.e === 'shot' || e.e === 'launch').length > n ? '撃てる' : '撃てない'}・${X.on() ? '続く' : 'やめる'}`; },
  '跳ぶ': (X) => { X.run(1, RL); X.run(30); X.run(1, { act: [{ a: 'jump' }] }); let up = false; X.run(20, {}, () => { up = up || !X.me.ground; }); return `${up ? '跳べる' : '跳べない'}・${X.on() ? '続く' : 'やめる'}`; },
  'しゃがむ・伏せる': (X) => { X.run(1, RL); X.run(40, { stance: 1 }); const c = X.me.st > 0.9; X.run(55, { stance: 2 }); return `${c ? 'しゃがめる' : 'しゃがめない'}・${X.me.st > 1.9 ? '伏せられる' : '伏せられない'}・${X.on() ? '続く' : 'やめる'}`; },
  '持ち替える': (X) => { const n = X.spare(); X.run(1, RL); X.run(60); X.run(1, { act: [{ a: 'switch', slot: X.slot === 1 ? 0 : 1 }] }); X.run(90); X.run(1, { act: [X.r ? { a: 'long' } : { a: 'switch', slot: X.slot }] }); X.run(100); return `${X.on() ? '自動で続きから' : '始めから押し直す'}・${X.spare() === n && !X.loaded() ? '弾は減らない' : '弾が減る'}`; },
  '近接': (X) => { X.run(1, RL); X.run(30); X.run(1, { act: [{ a: 'melee' }] }); X.run(60); return X.on() ? '続く' : 'やめる'; },
  '倒れる': (X) => { const n = X.spare(), a = X.me; X.run(1, RL); X.run(30); a.down = true; a.hp = 1; X.run(5); const d = X.loaded() === 0 && X.spare() === n; return d ? '弾は減らない' : '弾が減る'; },
};
export const tries = TRY, person = one;

export default async function () {
  const { check, attempt, done } = suite('25', 'RPG の手動リロード');

  await attempt('決まりを銃とくらべる', () => {
    for (const [name, f] of Object.entries(TRY)) { const R = KINDS.map(k => f(one(k))); check(`${name}: RPG は、小銃・拳銃と同じ`, R[2] === R[0] && R[0] === R[1], KINDS.map((k, i) => `${k[0]} ${R[i]}`).join('｜')); }
  });

  await attempt('時間と弾', () => {
    const T = KINDS.map(k => { const X = one(k), n = X.spare(), t0 = X.S.t; let used = -1, end = -1; X.run(1, RL); X.run(900, {}, () => { if (used < 0 && X.r && X.spare() < n) used = X.S.t; if (!X.on()) { end = X.S.t; return false; } }); return { k: k[0], s: (end - t0) / 60, used: (used - t0) / 60, in: X.loaded(), dn: n - X.spare(), X }; });
    const R = T[2]; check('RPG は、リロードを押してから 4.2 秒で入る（小銃・拳銃より長い）', Math.abs(R.s - 4.2) < 0.06 && R.in === 1 && R.s > T[0].s && R.s > T[1].s, T.map(t => `${t.k} ${t.s.toFixed(2)} 秒`).join('・'));
    check('予備が減るのは、入った時に 1 発だけ', R.dn === 1 && Math.abs(R.used - R.s) < 0.05, `押してから ${R.used.toFixed(2)} 秒で ${R.dn} 発`);
    const Y = one(KINDS[2]); Y.me.inj.arm = 1; const t0 = Y.S.t; Y.run(1, RL); Y.run(900, {}, () => Y.on()); const s = (Y.S.t - t0) / 60; const Z = one(KINDS[0]), u0 = Z.S.t; Z.me.inj.arm = 1; Z.run(1, RL); Z.run(900, {}, () => Z.on()); check('腕のけがで遅くなる割合も、銃と同じ', Math.abs(s / R.s - ((Z.S.t - u0) / 60) / T[0].s) < 0.03 && s > R.s * 1.1, `RPG ${(s / R.s).toFixed(2)} 倍・小銃 ${(((Z.S.t - u0) / 60) / T[0].s).toFixed(2)} 倍`);
    const E = one(KINDS[2]); for (let i = 0; i < 2; i++) { E.run(1, RL); E.run(260); E.run(1, { fire: true }); E.run(3); } const last = E.loaded() + E.spare(); E.run(1, RL); E.run(60); check('持っている 3 発を撃ち切ると、リロードを押しても始まらない', last === 0 && !E.on(), `残り ${last}`);
    const F = one(KINDS[2]); F.me.inv.rpg.n = 0; F.run(60); F.me.inv.rpg.n = 2; F.run(120); check('弾薬箱などで予備が増えても、勝手には込めない', F.loaded() === 0 && !F.on());
  });

  await attempt('重い武器としての制限', () => {
    const V = KINDS.map(k => { const A = one(k), dist = (X, o) => { const x = X.me.x, z = X.me.z; X.run(60, o); return Math.hypot(X.me.x - x, X.me.z - z); }; A.run(60, { mz: 1 }); const w = dist(A, { mz: 1 }); const B = one(k); B.run(1, RL); B.run(45, { mz: 1 }); const l = dist(B, { mz: 1 }); const C = one(k); C.run(1, RL); C.run(45, { mz: 1, stance: 1 }); const c = dist(C, { mz: 1, stance: 1 }); return { k: k[0], w, l, c, on: B.on() }; });
    const [g, p, r] = V; check('込めながらの歩きは、銃では遅くならず、RPG では遅くなる（止まりはしない）', Math.abs(g.l / g.w - 1) < 0.02 && Math.abs(p.l / p.w - 1) < 0.02 && r.l < r.w * 0.85 && r.l > 1.5 && r.on, V.map(v => `${v.k} ${v.w.toFixed(2)}→${v.l.toFixed(2)}m/s（しゃがみ ${v.c.toFixed(2)}）`).join('・'));
    const A = KINDS.map(k => { const X = one(k); X.run(1, RL); X.run(60, { ads: true }); const a = X.me.ads, on = X.on(); X.run(900, { ads: true }, () => X.on()); X.run(2, { ads: true }); return { k: k[0], a, on, b: X.me.ads, in: X.loaded() }; });
    check('構えながら込められる（銃と同じ）。込め終わった時も、構えたまま', A.every(q => q.a > 0.95 && q.on && q.b > 0.95 && q.in > 0), A.map(q => `${q.k} 込めている間 ${q.a.toFixed(2)}・後 ${q.b.toFixed(2)}`).join('・'));
    const M = one(KINDS[2]); M.run(1, RL); M.run(30); M.run(1, { act: [{ a: 'melee' }] }); M.run(80); M.run(45, { ads: true }); check('近接で途中でやめた後も、ふつうに構えられる（込めている扱いが残らない）', !M.on() && M.me.ads > 0.95, `構え ${M.me.ads.toFixed(2)}`);
    const fresh = one(KINDS[2], { full: true }); fresh.run(40, { ads: true }); check('込めてある時の構え・歩き・走りは、今までどおり', fresh.me.ads > 0.95);
  });

  await attempt('途中でほかの事が起きた時', () => {
    // 大きな地図で、低い壁を乗り越える・深い川で泳ぐ・倒れる・乗る・味方を起こす・引きずる。込めている途中から始めて、続くか・やめるかが、銃と同じか
    const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 5, bots: true, roster: [{ pid: 'p1', name: 'P', team: 0 }] }), { S, w } = G; step(G, {}); const me = S.actors.find(a => a.pid != null); for (const a of S.actors) if (a !== me) { a.alive = false; a.dead = true; a.ai = null; } S.veh.length = 0;
    const run = (n, o = {}, each) => { for (let i = 0; i < n; i++) { S.m.respawn.length = 0; me.spawnProt = 0; step(G, { [me.id]: idle(me, o) }); if (each && each(i) === false) break; } }, on = () => me.ws.st === 'reload';
    const put = (x, y, z, yaw, k) => { Object.assign(me, { x, y, z, yaw, vx: 0, vy: 0, vz: 0, alive: true, dead: false, deployed: true, down: false, hp: 100, bleed: 0, veh: null, vault: null, swim: 0, st: 0, stance: 0, act: null }); me.warCls = k[1]; me.warLo = classLoadout(k[1]); me.inv = makeInventory(me.warLo); me.ws.slot = k[2]; me.ws.st = 'ready'; me.ws.t = 0; me.ws.rk = null; if (k[2] === 3) me.inv.rpg = { in: 0, n: 2, n0: 2 }; else { const g = curWeapon(me); g.mag = 0; g.ch = 0; } run(2); };
    const left = (k) => k[2] === 3 ? me.inv.rpg.in === 0 && me.inv.rpg.n === 2 : (curWeapon(me).mag || 0) === 0;
    // 低い壁: 高さ 0.6〜1.0m・厚み 0.5m まで・長さ 2m から
    let wall = null, tries = 0; for (const b of w.boxes) { const gy = heightAt(w, (b.x0 + b.x1) / 2, b.z0 - 0.8), hh = b.y1 - gy; if (wall || tries > 400 || !(hh > 0.6 && hh < 1) || b.x1 - b.x0 < 2 || b.z1 - b.z0 > 0.5) continue; tries++; put((b.x0 + b.x1) / 2, gy, b.z0 - 0.45, 0, KINDS[0]); run(1, { mz: 1, act: [{ a: 'vault', jump: 1 }] }); let v = false; run(20, { mz: 1 }, () => { v = v || !!me.vault; return !v; }); if (v) wall = [(b.x0 + b.x1) / 2, gy, b.z0 - 0.45]; }
    let deep = null; const R = S.m.rect; for (let z = R[1]; z < R[3] && !deep; z += 6) for (let x = R[0]; x < R[2] && !deep; x += 6) { const wl = w.waterAt && w.waterAt(x, z); if (wl != null && wl - heightAt(w, x, z) > 1.9) deep = [x, wl - 1.3, z]; }
    const h0 = (S.m.hq || [])[0], P0 = h0 ? [h0[0], heightAt(w, h0[0], h0[1]), h0[1]] : [R[0] + 60, heightAt(w, R[0] + 60, R[1] + 60), R[1] + 60];
    const T = KINDS.map(k => { const o = { k: k[0] };
      if (wall) { put(wall[0], wall[1], wall[2], 0, k); run(1, RL); run(5); let v = false; run(1, { mz: 1, act: [{ a: 'vault', jump: 1 }] }); run(20, { mz: 1 }, () => { v = v || !!me.vault; return !v; }); run(3, { mz: 1 }); o.v = [v, on(), left(k)]; }
      if (deep) { put(P0[0], P0[1], P0[2], 0, k); let s = false; run(1, RL); run(5); const was = on(); Object.assign(me, { x: deep[0], y: deep[1], z: deep[2] }); run(30, {}, () => { s = s || !!me.swim; }); o.s = [s, was, on(), left(k)]; }
      put(P0[0], P0[1], P0[2], 0, k); run(1, RL); run(30); fatal(S, me, null, 'chest', 0, 1, [], 'bullet'); o.down = me.down; run(30, {}, () => { me.dbno = 60; }); o.d = [on(), left(k)]; run(600, {}, () => { me.dbno = 60; return on(); }); o.d2 = !left(k); me.down = false; me.dbno = 0; me.hp = 100;
      for (const [key, type, seat] of [['r1', 'humvee', 1], ['r2', 'quad', 1], ['r3', 'humvee', 0]]) { put(P0[0], P0[1], P0[2], 0, k); run(1, RL); run(20); const v = makeVehicle(S, type, me.team, P0[0] + 2, P0[2], 0, w); v.noB = 1e12; const ok = vehEnter(S, w, me, [], { id: v.id, seat, spawn: true }); run(20); const a = on(), l = left(k); run(600, {}, () => on()); o[key] = [!!ok && !!me.veh, a, l, !left(k)]; me.veh = null; S.veh.length = 0; }
      const mate = S.actors.find(b => b !== me && b.team === me.team), down = () => Object.assign(mate, { alive: true, dead: false, deployed: true, down: true, dbno: 60, hp: 1, x: P0[0], z: P0[2] + 1.1, y: P0[1], veh: null, st: 0 });
      for (const [key, op] of [['a', 'revive'], ['g', 'drag']]) { put(P0[0], P0[1], P0[2], 0, k); down(); run(1, RL); run(10); run(1, { act: [{ a: 'op', k: 'person', op, id: mate.id }] }); run(3); const in2 = op === 'drag' ? me.drag != null : !!me.act; run(20); o[key] = [in2, on(), left(k)]; if (me.drag != null) run(1, { act: [{ a: 'op', k: 'person', op: 'drag', id: mate.id }] }); me.act = null; mate.alive = false; mate.dead = true; mate.down = false; mate.x = -500; run(2); }
      return o; });
    const K = T[2], same = (q) => T.every(t => JSON.stringify(t[q]) === JSON.stringify(T[0][q])), say = (q) => T.map(t => `${t.k} ${t[q] ? t[q].join('/') : '試せない'}`).join('・');
    check('乗り越えても続く（銃と同じ）', !!wall && K.v[0] && K.v[1] && same('v'), say('v'));
    check('深い水で泳ぎ始めても続く（銃と同じ）', !!deep && K.s[0] && K.s[1] && K.s[2] && same('s'), say('s'));
    check('倒れても続き、倒れたまま入る（銃と同じ）', T.every(t => t.down) && K.d[0] && K.d2 && same('d') && same('d2'), T.map(t => `${t.k} 倒れて ${t.d[0] ? '続く' : 'やめる'}・${t.d2 ? '入る' : '入らない'}`).join('・'));
    check('乗り物に乗っても続き、席で入る（助手席・荷台・運転席。銃と同じ）', ['r1', 'r2', 'r3'].every(q => K[q][0] && K[q][1] && K[q][3] && same(q)), ['r1', 'r2', 'r3'].map(say).join(' ／ '));
    check('味方を起こす・引きずるのを始めても続く（銃と同じ）', ['a', 'g'].every(q => K[q][0] && K[q][1] && same(q)), ['a', 'g'].map(say).join(' ／ '));
  });

  await attempt('込め終わった直後に撃つ', () => {
    // 引き金: 込め終わる前に引いて押し続けた・終わった次のステップで引いた。拳銃（1 発ずつ）とくらべる
    const Q = [KINDS[1], KINDS[2]].map(k => { const shot = (X) => X.ev.filter(e => e.e === 'shot' || e.e === 'launch').length, A = one(k); A.run(1, RL); A.run(30); let n = 0; A.run(900, { fire: true }, () => { n++; return A.on(); }); A.run(20, { fire: true }); const held = shot(A); A.run(2); A.run(3, { fire: true }); const B = one(k), t0 = B.S.t; B.run(1, RL); B.run(900, {}, () => B.on()); const t1 = B.S.t; B.run(1, { fire: true }); B.run(2); return { k: k[0], held, again: shot(A), now: shot(B), wait: (t1 - t0) / 60 }; });
    check('込めている間から引き金を押し続けても、終わった瞬間に勝手には出ない。離して引き直すと撃てる（拳銃と同じ）', Q.every(q => q.held === 0 && q.again === 1), Q.map(q => `${q.k} 押し続け ${q.held} 発・引き直し ${q.again} 発`).join('・'));
    check('入った次のステップで引けば、すぐ撃てる', Q.every(q => q.now === 1), Q.map(q => `${q.k} ${q.now} 発（押してから ${q.wait.toFixed(2)} 秒）`).join('・'));
    const C = one(KINDS[2], { full: true }), L = []; let prev = C.me.inv.rpg.in; C.run(2400, () => { const r = C.me.inv.rpg; return r.in ? { fire: C.S.t % 2 === 0, ads: true } : { ads: true, ...(C.on() ? {} : RL) }; }, () => { if (prev && !C.me.inv.rpg.in) L.push(C.S.t); prev = C.me.inv.rpg.in; }); const g = L.slice(1).map((v, i) => (v - L[i]) / 60);
    check('いちばん早く押し続けても、次の 1 発までは 4.2 秒より短くならない', L.length === 3 && g.every(v => v >= 4.2 && v < 4.5), `${L.length} 発・間 ${g.map(v => v.toFixed(2)).join('・')} 秒`);
  });

  await attempt('ボタンの受け取り', () => {
    const X = one(KINDS[2]), q = (f, o = {}) => already(X.me, { a: 'reload', ...o }); const empty = q(); X.run(1, RL); const doing = q(), dbl = q(0, { fast: true }); X.run(300); const full = q(); X.me.inv.rpg = { in: 0, n: 0, n0: 2 }; const none = q();
    check('空なら受け取る・込めている途中（2 回押しても）は「している」・込めてある・予備がない時は「することがない」', empty === null && doing === 'doing' && dbl === 'doing' && full === 'idle' && none === 'idle', [empty, doing, dbl, full, none].join('・'));
    const Y = one(KINDS[2]); Y.run(1, RL); Y.run(20); Y.run(1, { act: [{ a: 'consol', hold: true }] }); Y.run(5); check('押し続けても（銃では弾倉をまとめる操作）、込めるのは続く', Y.on());
  });

  await attempt('手と弾頭（三人称の体）', () => {
    const B = new Float32Array(NBONE * 12), bone = (i) => [B[i * 12], B[i * 12 + 1], B[i * 12 + 2]], tip = (i, L) => [0, 1, 2].map(k => B[i * 12 + k] + B[i * 12 + 6 + k] * L), D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    let n = 0, far = 0, hand = 0, axis = 0, arm = 0, seen = 0, jump = 0; const bad = [];
    for (const h of [1.68, 1.8, 1.9]) for (const stance of [0, 1, 2]) for (const pitch of [-1, 0, 0.9]) for (const lean of [-1, 0, 1]) for (const mz of [0, 2.3]) {
      let pc = null;
      for (let t = 0; t <= 4.2; t += 1 / 30) {
        const u = Math.min(0.999, t / 4.2), r = computePose({ x: 3, y: 1, z: -2, yaw: 0.7, pitch, h, stance, lean, moveX: 0, moveZ: mz, phase: 1.3, hold: 'rifle', rocket: true, ads: 0, low: 0, reload: u, state: 'normal', stateT: 0 }, B); n++;
        // 弾頭の太い所（筒の座標で前 0.455〜0.53m・右 0.042m）から、左手（手首〜指先）までの近さ。太い所の半径は 4.25cm
        const q = r.gun.rk, w = bone(7), e = bone(6), s = bone(5); arm = Math.max(arm, D(s, e) - 0.291 * h / 1.8, D(e, w) - 0.261 * h / 1.8);
        if (!q) { pc = null; continue; } seen++; const P = (z) => [0, 1, 2].map(k => q.p[k] - q.l[k] * 0.042 + q.f[k] * z), A = P(0.455), C = P(0.53); let m = 9; for (let i = 0; i <= 8; i++) { const H = tip(7, 0.17 * h / 1.8 * i / 8); for (let j = 0; j <= 6; j++) m = Math.min(m, D(H, [0, 1, 2].map(k => A[k] + (C[k] - A[k]) * j / 6))); }
        hand = Math.max(hand, m); if (m > 0.085) { far++; bad.push([h, stance, pitch, lean, mz, u.toFixed(2), m.toFixed(3)].join('/')); }
        if (pc) jump = Math.max(jump, D(A, pc)); pc = A;
        if (u > 0.5) { const d = [0, 1, 2].map(k => q.p[k] - r.gun.p[k]), al = d[0] * r.gun.f[0] + d[1] * r.gun.f[1] + d[2] * r.gun.f[2]; axis = Math.max(axis, Math.hypot(...d.map((v, k) => v - r.gun.f[k] * al)) + Math.max(0, -al)); }
      }
    }
    // ほかの動作が重なった時: 弾頭を描くなら、手に触れている。両手が別の事をしている時は、筒を吊るので描かない
    let on2 = 0, off2 = 0; const bad2 = []; for (const [nm, o, show] of [['乗り越え', { vaultU: 0.3, vaultP: [0, 0.9, 0.5] }, 1], ['無線', { act: 'radio', actT: 0.5 }, 1], ['扉', { act: 'knob', actT: 0.8, actP: [0.2, 1, 0.6] }, 1], ['扉を押す', { gest: 'push', gestT: 0.5, gestP: [0, 1.2, 0.7] }, 1], ['走りかけ', { moveZ: 5, air: 0.6 }, 1], ['引きずる', { act: 'drag', actT: 0.5, actP: [0.1, 0.3, 0.6], low: 1 }, 0], ['手当て', { act: 'kneel', actT: 0.5 }, 0], ['包帯', { act: 'bandage', actT: 0.5 }, 0], ['泳ぐ', { act: 'swim', actT: 0.3, hold: 'none' }, 0]]) for (const u of [0.25, 0.4, 0.55, 0.7, 0.8]) {
      const r = computePose({ x: 3, y: 1, z: -2, yaw: 0.7, pitch: 0, h: 1.8, stance: 0, lean: 0, moveX: 0, moveZ: 0, phase: 1.3, hold: 'rifle', rocket: true, ads: 0, low: 0, reload: u, state: 'normal', stateT: 0, ...o }, B), q = r.gun && r.gun.rk; if (!!q !== !!show) bad2.push(`${nm} ${u} ${q ? '描く' : '描かない'}`); if (!q) { off2++; continue; } on2++;
      const P = (z) => [0, 1, 2].map(k => q.p[k] - q.l[k] * 0.042 + q.f[k] * z), A = P(0.455), C = P(0.53); let m = 9; for (let i = 0; i <= 8; i++) { const H = tip(7, 0.17 * i / 8); for (let j = 0; j <= 6; j++) m = Math.min(m, D(H, [0, 1, 2].map(k => A[k] + (C[k] - A[k]) * j / 6))); } if (m > 0.085) bad2.push(`${nm} ${u} 手から ${(m * 100).toFixed(0)}cm`);
    }
    check('ほかの動作が重なっても、弾頭は手から離れない（乗り越え・無線・扉・跳ぶ）。両手を別に使う間は描かない（起こす・包帯・泳ぐ・引きずる）', !bad2.length, bad2.slice(0, 4).join('・') || `持っている ${on2}・描かない ${off2}`);
    check(`弾頭が見えている間、左手は弾頭に触れている（${n.toLocaleString()} 通り。姿勢・向き・体格・歩き）`, seen > n * 0.5 && far === 0, `弾頭の軸と手のいちばん遠い時 ${(hand * 100).toFixed(1)}cm（太い所の半径 4.25cm）${bad.length ? '・外れ ' + bad.slice(0, 3).join(' ') : ''}`);
    check('差し込む間、弾頭は筒の軸の上を動き、筒の後ろへ突き抜けない', axis < 0.01, `ずれ 最大 ${(axis * 1000).toFixed(1)}mm`);
    check('腕は伸びすぎない（骨の長さのまま届く）', arm < 0.005, `長すぎ 最大 ${(arm * 1000).toFixed(1)}mm`); check('弾頭が急に飛ばない（1/30 秒に 15cm まで）', jump < 0.15, `最大 ${(jump * 100).toFixed(1)}cm`);
  });

  await attempt('ボット', () => {
    const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 5, bots: true, roster: [] }), { S, w } = G; step(G, {});
    const E = S.actors.find(a => a.team === 0 && a.ai), foe = S.actors.find(a => a.team === 1 && a.ai); for (const a of S.actors) if (a !== E && a !== foe) { a.alive = false; a.dead = true; a.ai = null; } S.m.respawn.length = 0; S.veh.length = 0;
    const R = S.m.rect; let P = null; for (let z = R[1] + 120; z < R[3] - 220 && !P; z += 17) for (let x = R[0] + 120; x < R[2] - 120 && !P; x += 19) { let ok = !(S.m.hq || []).some(h => Math.hypot(h[0] - x, h[1] - z) < 170); for (let d = 0; d <= 110 && ok; d += 5) { const y = heightAt(w, x, z + d); if (Math.abs(y - heightAt(w, x, z)) > 1.2 || (w.waterAt && w.waterAt(x, z + d) != null)) ok = false; } if (ok && !w.boxes.some(b => b.x1 > x - 12 && b.x0 < x + 12 && b.z1 > z - 12 && b.z0 < z + 115 && b.y1 > heightAt(w, x, z) + 0.4)) P = [x, z]; }
    check('試す場所がある', !!P, P && P.join('/')); if (!P) return;
    const put = (a, x, z, yaw) => Object.assign(a, { x, z, y: heightAt(w, x, z), vx: 0, vz: 0, vy: 0, alive: true, dead: false, deployed: true, down: false, hp: 100, bleed: 0, spawnProt: 0, hqProt: 0, veh: null, yaw, pitch: 0, st: 0 });
    put(E, P[0], P[1], 0); E.warCls = 'engineer'; E.warLo = classLoadout('engineer'); E.inv = makeInventory(E.warLo); E.ws.slot = 0; E.ws.st = 'ready'; E.ws.t = 0; foe.ai = null; foe.alive = false; foe.dead = true;
    const log = []; let loadV = 0, loadN = 0, early = 0, prev = E.inv.rpg.in, t0 = -1; const run = (sec, each) => { for (let i = 0; i < sec * 60; i++) { E.hp = 100; E.bleed = 0; S.m.respawn.length = 0; for (const e of step(G, {}) || []) if (e.id === E.id && (e.e === 'launch' || e.e === 'reload' && e.k === 'rocket' || e.e === 'reloaded' && E.ws.slot === 3 || e.e === 'dry')) log.push([e.e, S.t / 60]); if (E.ws.st === 'reload' && E.ws.slot === 3) { if (t0 < 0) t0 = S.t; loadV = Math.max(loadV, S.t - t0 > 40 ? E.spd || 0 : 0); loadN++; } else if (t0 >= 0) { if (E.inv.rpg.in > prev && (S.t - t0) / 60 < 4.1) early++; t0 = -1; } if (E.inv.rpg.in > prev && !log.some(q => q[0] === 'reload')) early++; prev = E.inv.rpg.in; if (each && each(i) === false) break; } };
    // 敵が見えない: 空の RPG を、自分で持ち替えて込め、銃へ戻す
    E.inv.rpg = { in: 0, n: 2, n0: 2 }; prev = 0; run(25, () => !(E.inv.rpg.in && E.ws.slot === 0 && E.ws.st === 'ready')); check('空のまま戦いが静かになると、ボットは持ち替えてリロードを押し、込めてから銃へ戻す', E.inv.rpg.in === 1 && E.inv.rpg.n === 1 && E.ws.slot === 0 && log.filter(q => q[0] === 'reload').length === 1 && loadN >= 245, log.map(q => q[0] + ' ' + q[1].toFixed(1)).join('・') + `・込めていた ${(loadN / 60).toFixed(1)} 秒・その間の速さ 最大 ${loadV.toFixed(2)}m/s`);
    check('込めている間のボットの速さは、人と同じ（走らない）', loadV < 2.6, loadV.toFixed(2) + 'm/s');
    // 離れた乗り物が相手: 撃つ → その場で込める → また撃つ
    log.length = 0; put(E, P[0], P[1], 0); E.inv.rpg = { in: 1, n: 2, n0: 2 }; prev = 1; const v = makeVehicle(S, 't90', 1, P[0], P[1] + 90, Math.PI / 2, w); v.noB = 1e12; v.prot = 0; foe.alive = true; foe.dead = false; put(foe, v.x, v.z, 0); const inV = vehEnter(S, w, foe, [], { id: v.id, seat: 0, spawn: true }); v.hp = v.hp0 = 1e6;
    // 相手がどこにいるかは、知っていることにする（気づく早さは、ここでは試さない）
    const know = () => { if (E.ai.tgt !== foe.id) { E.ai.tgt = E.ai.tgtId = foe.id; E.ai.seenT = S.t; E.ai.tgtPos = [foe.x, foe.y, foe.z]; E.yaw = Math.atan2(foe.x - E.x, foe.z - E.z); } }; know();
    run(60, (i) => { if (i % 30 === 0) know(); return log.filter(q => q[0] === 'launch').length < 3; }); const f = log.filter(q => q[0] === 'launch').map(q => q[1]), ld = log.filter(q => q[0] === 'reload').length;
    check('離れた乗り物には、撃つたびに自分で込めて、3 発を撃つ。人がいちばん早く撃つ時（4.2 秒）より早くはならない', f.length === 3 && ld === 2 && f[1] - f[0] >= 4.2 && f[2] - f[1] >= 4.2 && f[2] - f[0] < 30, log.map(q => q[0] + ' ' + q[1].toFixed(1)).join('・') + `・相手は乗っている ${!!inV}・見つけた ${E.ai.tgt === foe.id}`);
    check('ボットも、押さずに入ったり、4.2 秒より早く入ったりしない', early === 0);
  });
  return done();
}
