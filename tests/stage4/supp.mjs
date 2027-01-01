// 作業22（0.1.160）: 制圧。弾がそばを通る・そばに当たる・近くで爆発すると押さえ込まれる（人もボットも同じ）
//   node tests/stage4.mjs 23        （SUPP_ONLY=ボット のように、名前の一部で絞れる）
// 期待値は、本人の指示（01-01 14:38）から: 通過と着弾の違い／口径・速さ・近さ・着弾の場所と材質／単発・連射・続けた射撃・砲弾・爆発／爆発の大きさ・距離・物陰・屋内外／
//  姿勢・ADS・倍率・乗り物の中／たまり方・最大・弱まり方・続く時間／命中率を一律に下げるだけにしない・操作不能にしない／
//  ボットも同じ制圧を受け、狙いのぶれ・反応の遅れ・隠れる・姿勢を下げる・撃つのをやめる、に表れる。正確に撃ち続けも、何もできなくもならない／自分と味方の弾では受けない（実装の定数は読まない）
import { suite, sha } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { WEAPONS, AMMO } from '../../src/engine/data/weapons.js';
import { M } from '../../src/engine/data/materials.js';
import { makeInventory } from '../../src/engine/actor.js';
import { spreadDeg } from '../../src/engine/weapon.js';
import { heightAt, los, raycast } from '../../src/war/world.js';
import { makeVehicle, damageVeh, VEH } from '../../src/war/vehicles.js';
import { classLoadout } from '../../src/war/classes.js';
import { bldOf } from '../../src/war/inav.js';
import { suppBullet, suppBlast, powerOf } from '../../src/war/suppress.js';
import { stage as duelStage } from './far.mjs';
import { dumpWar, loadWar } from '../../src/war/state.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: a.stance || 0, lean: 0, sprint: false, fire: false, ads: false, low: false, act: null }, o);
const f2 = (v) => v.toFixed(2), med = (A) => { const q = [...A].sort((a, b) => a - b); return q.length ? q[q.length >> 1] : 0; };
const KINDS = ['whiz', 'nearHit', 'press'];

// 人 1 人と、敵・味方のボット 1 人ずつ。空中（地面から 60m）に止めて、物の陰も地面の着弾も混ざらない所で測る
function stage(seed = 5) {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed, bots: true, roster: [{ pid: 'p1', name: 'P', team: 0 }] }), { S, w } = G; step(G, {});
  const me = S.actors.find(a => a.pid != null), foe = S.actors.find(a => a.team === 1), pal = S.actors.find(a => a.team === 0 && a !== me), bot = S.actors.find(a => a.team === 0 && a !== me && a !== pal);
  for (const a of S.actors) { if (a !== me) { a._ai = a.ai; a.ai = null; } a.alive = a === me; a.dead = a !== me; } S.m.respawn.length = 0; for (const v of S.veh) { v.dead = true; v.x = -900; }
  const R = S.m.rect, P = [(R[0] + R[2]) / 2, (R[1] + R[3]) / 2], UP = 60, gy = heightAt(w, P[0], P[1]) + UP;
  const pin = (a, x = P[0], y = gy, z = P[1], st = 0) => Object.assign(a, { alive: true, dead: false, deployed: true, down: false, x, y, z, vx: 0, vz: 0, vy: 0, hp: 100, bleed: 0, spawnProt: 0, hqProt: 0, st, stance: st, veh: null, vHide: false });
  const clean = (...A) => { for (const a of A) { a.supp = 0; a.supT = null; } S.bullets.length = 0; S.blasts.length = 0; S.t += 600; };
  // 弾 1 発: 40m 先から来て、体のわき off（m）・足から up（m）の高さを通る
  const shot = (wid, off, o = {}) => { const W = WEAPONS[wid], cal = o.cal || W.cal, am = AMMO[cal][(W.ammo || [])[0]] || Object.values(AMMO[cal])[0], v = o.v || W.vel; S.bullets.push({ x: P[0] - 40, y: gy + (o.up ?? 1.45) , z: P[1] + off, vx: v, vy: 9.8 * (40 / v) * 0.5, vz: 0, pen: am.pen, pen0: am.pen, k: 1, owner: (o.by || foe).id, team: (o.by || foe).team, wid, cal, am: (W.ammo || [])[0], t: 0, dist: 0, pellet: !!am.pellets, lag: 0, skip: (o.by || foe).id, less: false }); };
  // n ステップ進める（A: 止めておく人。f: 毎ステップ）
  const run = (n, A = [me], f) => { const top = A.map(() => 0), ev = []; for (let i = 0; i < n; i++) { if (f) f(i); for (const a of A) pin(a, a.x, a.y, a.z, a.stance || 0); S.m.respawn.length = 0; const inp = { [me.id]: idle(me) }; for (const e of step(G, inp)) if (KINDS.includes(e.e)) ev.push(e); A.forEach((a, k) => { top[k] = Math.max(top[k], a.supp || 0); }); } return { top, ev, end: A.map(a => a.supp || 0) }; };
  const one = (wid, off, o) => { pin(me, P[0], gy, P[1], (o && o.st) || 0); clean(me); shot(wid, off, o); return run(20).top[0]; };
  const burst = (wid, off, sec, o) => { const gap = Math.max(1, Math.round(3600 / WEAPONS[wid].rpm)), n = Math.round(sec * 60); pin(me, P[0], gy, P[1], (o && o.st) || 0); clean(me); return run(n + 10, [me], i => { if (i < n && i % gap === 0) shot(wid, off, o); }).top[0]; };
  const calm = (lv = 0.1) => { let n = 0; while ((me.supp || 0) > lv && n < 1200) { run(1); n++; } return n / 60; };
  return { G, S, w, me, foe, pal, bot, P, gy, pin, clean, shot, run, one, burst, calm, R };
}

// 当たった物の材質だけを変えた着弾（1m 手前・同じ弾・同じ向き）
function impOf(X, wid, m, d = 1) { const { S, w, me, foe, P, gy, pin, clean } = X; pin(me, P[0], gy, P[1]); clean(me); const W = WEAPONS[wid], b = { x: P[0] - d, y: gy + 1, z: P[1], vx: W.vel, vy: 0, vz: 0, owner: foe.id, team: 1, wid, cal: W.cal, less: false }, ev = [{ e: 'imp', x: P[0] - d, y: gy + 1, z: P[1], nx: -1, ny: 0, nz: 0, m }]; suppBullet(S, w, b, P[0] - 40, gy + 1, P[1], false, ev, 0); return me.supp || 0; }
// 爆発 1 つの強さ（距離 d）
function blastOf(X, o, d) { const { S, w, me, foe, P, gy, pin, clean } = X; pin(me, P[0], gy, P[1]); clean(me); suppBlast(S, w, { x: P[0] + d, y: gy + 1, z: P[1], by: foe.id, t: 0, ...o }, []); return me.supp || 0; }

const BLASTS = { 破片手榴弾: { kind: 'frag', src: 'frag', r: 8 }, RPG: { kind: 'rpg', r: 7 }, C4: { kind: 'c4', r: 8 }, クレイモア: { kind: 'mine', mk: 'clay', r: 8 }, 対人地雷: { kind: 'mine', mk: 'apmine', r: 3 }, 対戦車地雷: { kind: 'atmine', mk: 'atmine', r: 6 }, '25mm榴弾': { kind: 'he25', r: 2.4 }, '105mm榴弾': { kind: 'he105', r: 12 }, 爆撃: { kind: 'bomb', r: 17 }, 車の爆発: { kind: 'veh', r: 7 } };

export default async function () {
  const { check, attempt: at0, done } = suite('23', '制圧（弾と爆発・人とボット）'), only = process.env.SUPP_ONLY, attempt = (name, f) => only && !name.includes(only) ? null : at0(name, f);
  const X = stage(), { G, S, w, me, foe, pal, bot, P, gy, pin, clean, shot, run, one, burst, calm } = X;
  const ray1 = (x, y, z, dx, dy, dz, L) => { const q = raycast(w, x, y, z, dx, dy, dz, L).filter(h => h.kind !== 'bush').sort((a, b) => a.t0 - b.t0)[0]; return q ? { t: q.t0, mat: q.mat, kind: q.kind } : null; };

  await attempt('弾の通過と着弾', () => {
    const D = [0.3, 1, 1.5, 2.5, 6].map(d => one('m4a1', d));
    check('そばを通るほど強く、離れると弱い。6m 離れれば何も起きない', D[0] > D[1] && D[1] > D[2] && D[2] > 0 && D[3] <= D[2] && D[4] === 0, D.map((v, i) => `${[0.3, 1, 1.5, 2.5, 6][i]}m ${f2(v)}`).join('・'));
    const a = impOf(X, 'm4a1', M.EARTH), b = one('m4a1', 1);
    check('1m 先への着弾でも上がる。通過とは別に数える', a > 0.02 && a !== b, `着弾 ${f2(a)}・通過 ${f2(b)}`);
    // 本物の地面へ撃つ（足もとの 1m 横）
    const g = heightAt(w, P[0], P[1]); pin(me, P[0], g, P[1]); clean(me); S.bullets.push({ x: P[0] - 30, y: g + 12, z: P[1] + 1, vx: 860 * 0.928, vy: -860 * 0.371, vz: 0, pen: 1, pen0: 1, k: 1, owner: foe.id, team: 1, wid: 'm4a1', cal: '556', am: 'fmj', t: 0, dist: 0, lag: 0, skip: foe.id, less: false });
    const r = run(20); check('本物の弾が足もとの地面に当たると、着弾の出来事が出て上がる', r.ev.some(e => e.e === 'nearHit' && e.id === me.id) && r.top[0] > 0.03, `${f2(r.top[0])}・出来事 ${[...new Set(r.ev.map(e => e.e))].join('・')}`);
  });

  await attempt('口径と速さ', () => {
    const L = ['mp5', 'm4a1', 'hk417', 'm2hb', 'm242'].filter(k => WEAPONS[k]), V = L.map(k => one(k, 0.5)), T = L.map(k => `${WEAPONS[k].name || k} ${f2(one(k, 0.5))}`);
    check('大きく速い弾ほど強い（拳銃弾 < 5.56 < 7.62 < 12.7 ≦ 機関砲）', V.every((v, i) => i === 0 || v > V[i - 1] || (i === V.length - 1 && v >= V[i - 1])), T.join('・'));
    const wide = ['m4a1', 'm2hb'].map(k => one(k, 3)); check('大きい弾は、遠くを通っても届く（3m: 5.56 は届かず、12.7mm は届く）', wide[0] === 0 && wide[1] > 0.05, wide.map(f2).join('・'));
    const slow = one('m4a1', 0.5, { v: 300 }), fast = one('m4a1', 0.5, { v: 860 }); check('同じ弾でも、音より速い方が強い', fast > slow * 1.5, `300m/秒 ${f2(slow)}・860m/秒 ${f2(fast)}`);
    const pel = Object.keys(WEAPONS).find(k => WEAPONS[k].cat === 'shotgun' && WEAPONS[k].cal === '12g'); { pin(me, P[0], gy, P[1]); clean(me); for (let i = 0; i < 9; i++) shot(pel, 0.4 + i * 0.1); const s = run(20).top[0], r = one('hk417', 0.5); check('散弾の 1 発（9 粒）は、小銃の弾 9 発分にはならない', s < r * 2.2 && s > r * 0.3, `散弾 ${f2(s)}・7.62 の 1 発 ${f2(r)}`); }
    const all = Object.keys(WEAPONS).filter(k => WEAPONS[k].cal && WEAPONS[k].vel && !WEAPONS[k].less), K = all.map(k => powerOf(k, WEAPONS[k].cal, WEAPONS[k].vel)); check('どの銃・乗り物の武器にも強さが決まる（表に足さなくても。知らない口径でも）', K.every(p => p.k > 0 && p.R > 0 && p.cap <= 1) && powerOf('m4a1', '未知の口径', 800).k > 0, `${all.length}種`);
  });

  await attempt('着弾の材質と物陰', () => {
    const N = { コンクリート: M.CONCRETE, 金属: M.METAL, れんが: M.BRICK, 土: M.EARTH, 水: M.WATER, 布: M.FABRIC }, V = Object.fromEntries(Object.entries(N).map(([k, m]) => [k, impOf(X, 'hk417', m)]));
    check('硬い物（コンクリート・金属）への着弾は、土や布より強い', V.コンクリート > V.土 && V.金属 > V.土 && V.土 > V.布 && V.土 > V.水, Object.entries(V).map(([k, v]) => `${k} ${f2(v)}`).join('・'));
    // 本物の建物の壁: 外側への着弾を、壁の内側の人と、外側の人で比べる（壁から同じ 1m）
    let got = null; for (let z = X.R[1] + 40; z < X.R[3] - 40 && !got; z += 7) for (let x = X.R[0] + 40; x < X.R[2] - 40 && !got; x += 7) { if (bldOf(w, x, z)) continue; const y = heightAt(w, x, z); for (const [ux, uz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const h = ray1(x, y + 1.4, z, ux, 0, uz, 12); if (!h || h.t < 3 || !(h.mat === M.BRICK || h.mat === M.CONCRETE)) continue; const ix = x + ux * (h.t + 1.3), iz = z + uz * (h.t + 1.3), ox = x + ux * (h.t - 1), oz = z + uz * (h.t - 1); if (!bldOf(w, ix, iz) || los(w, x, y + 1.4, z, ix, y + 1.45, iz)) continue; got = { hx: x + ux * h.t, hy: y + 1.4, hz: z + uz * h.t, ux, uz, m: h.mat, ix, iz, ox, oz, y }; break; } }
    if (!got) return check('建物の壁を見つける', false); const wall = (x, z) => { pin(me, x, got.y, z); clean(me); const b = { x: got.hx, y: got.hy, z: got.hz, vx: got.ux * 780, vy: 0, vz: got.uz * 780, owner: foe.id, team: 1, wid: 'hk417', cal: WEAPONS.hk417.cal, less: false }; suppBullet(S, w, b, got.hx - got.ux * 20 + got.uz * 3, got.hy, got.hz - got.uz * 20 + got.ux * 3, false, [{ e: 'imp', x: got.hx, y: got.hy, z: got.hz, nx: -got.ux, ny: 0, nz: -got.uz, m: got.m }], 0); return me.supp || 0; };
    const inn = wall(got.ix, got.iz), out = wall(got.ox, got.oz); check('壁の向こう側への着弾は、こちら側への着弾より弱い。0 ではない', inn > 0.005 && inn < out * 0.75, `壁の内側 ${f2(inn)}・外側 ${f2(out)}`);
  });

  await attempt('単発・連射・続けた射撃', () => {
    const s1 = one('m4a1', 0.5), s3 = burst('m4a1', 0.5, 0.25), s10 = burst('m249', 0.5, 1), s30 = burst('m249', 0.5, 3), lim = burst('m249', 0.3, 10);
    check('1 発では小さく、続けるほど積み重なる', s1 < 0.35 && s3 > s1 * 1.3 && s10 > s3 && s30 >= s10 && s30 > 0.7, `1発 ${f2(s1)}・3発 ${f2(s3)}・1秒 ${f2(s10)}・3秒 ${f2(s30)}`);
    check('いくら撃たれても 1 を超えない', lim <= 1 && lim > 0.7, `10秒 ${f2(lim)}`);
    const snip = one('at308', 0.3), big = one('m2hb', 0.3); check('大きい弾の 1 発も、それだけで最大にはならない', snip < 0.7 && big < 0.7 && big > snip, `狙撃銃 ${f2(snip)}・12.7mm ${f2(big)}`);
    burst('m249', 0.5, 3); const t0 = me.supp, hold = run(18).end[0], back = calm(0.1) + 0.3; check('撃たれなくなってもすぐには消えず、数秒で戻る（2〜6 秒）', hold > t0 * 0.85 && back >= 2 && back <= 6, `やんで 0.3 秒後 ${f2(hold)}（${f2(t0)} から）・0.1 まで ${back.toFixed(1)}秒`);
    burst('m249', 0.5, 3, { st: 2 }); const low = calm(0.1); burst('m249', 0.5, 3); const up = calm(0.1); check('伏せている方が早く落ち着く', low < up, `伏せ ${low.toFixed(1)}秒・立ち ${up.toFixed(1)}秒`);
  });

  await attempt('爆発', () => {
    const T = Object.entries(BLASTS).map(([n, o]) => [n, [5, 10, 20, 40, 80].map(d => blastOf(X, o, d))]);
    check('どの爆発も、近いほど強い。1 を超えない', T.every(([, v]) => v.every((x, i) => x <= 1 && (i === 0 || x <= v[i - 1])) && v[0] > 0), T.map(([n, v]) => `${n} ${v.map(f2).join('/')}`).join('・'));
    const at = Object.fromEntries(T), q = (n) => at[n][2]; check('大きい爆発ほど、同じ距離で強い（20m: 手榴弾 < RPG < 105mm < 爆撃）', q('破片手榴弾') < q('RPG') && q('RPG') < q('105mm榴弾') && q('105mm榴弾') <= q('爆撃') && at.爆撃[4] > 0.3 && at.破片手榴弾[4] === 0, `80m の爆撃 ${f2(at.爆撃[4])}・手榴弾 ${f2(at.破片手榴弾[4])}`);
    const nw = [5, 10, 20].map(d => blastOf(X, { kind: '新しい爆発物', r: 10 }, d)), nw2 = blastOf(X, { kind: '新しい爆発物', r: 14 }, 20); check('表にない爆発物も、傷の届く距離から同じ決まりで働く', nw[0] > nw[1] && nw[1] > nw[2] && nw[2] > 0 && nw2 > nw[2], `${nw.map(f2).join('/')}・大きい物の 20m ${f2(nw2)}`);
    // 本物の建物: 物陰（壁の向こう）と、同じ建物の中
    let got = null; for (let z = X.R[1] + 40; z < X.R[3] - 40 && !got; z += 5) for (let x = X.R[0] + 40; x < X.R[2] - 40 && !got; x += 5) { const B = bldOf(w, x, z); if (!B) continue; const y = heightAt(w, x, z); const h = ray1(x, y + 3, z, 0, -1, 0, 4), fy = h ? y + 3 - h.t : y; if (!los(w, x, fy + 1.45, z, x + 3, fy + 0.4, z) || bldOf(w, x + 3, z) !== B) continue; for (const [ux, uz] of [[-1, 0], [0, 1], [0, -1]]) { const ox = x + ux * 9, oz = z + uz * 9; if (bldOf(w, ox, oz) || los(w, x, fy + 1.45, z, ox, heightAt(w, ox, oz) + 0.4, oz)) continue; got = { x, z, fy, ox, oz, oy: heightAt(w, ox, oz) }; break; } }
    if (!got) return check('建物の中と外を見つける', false); const o = BLASTS.RPG, blast = (x, y, z) => { pin(me, got.x, got.fy, got.z); clean(me); suppBlast(S, w, { ...o, x, y, z, by: foe.id, t: 0 }, []); return me.supp || 0; };
    const dO = Math.hypot(got.ox - got.x, got.oz - got.z), cover = blast(got.ox, got.oy, got.oz), open = blastOf(X, o, dO), rin = blast(got.x + 3, got.fy, got.z), same = blastOf(X, { ...BLASTS.破片手榴弾 }, 12), room = (() => { const k = { ...BLASTS.破片手榴弾, r: 8 }; pin(me, got.x, got.fy, got.z); clean(me); suppBlast(S, w, { ...k, x: got.x + 3, y: got.fy, z: got.z, by: foe.id, t: 0 }, []); return me.supp || 0; })();
    check('壁の向こうの爆発は、開けた所より弱い。0 ではない', cover > 0.03 && cover < open * 0.8, `壁の向こう ${f2(cover)}・開けた所 ${f2(open)}（${dO.toFixed(0)}m）`); check('同じ建物の中の爆発は、最大に近い', rin > 0.95 && room > 0.9, `RPG ${f2(rin)}・手榴弾 ${f2(room)}（3m）・開けた所の手榴弾 12m ${f2(same)}`);
    // 本物の手榴弾を足もとで爆発させ、離れた人に届く
    const g = heightAt(w, P[0], P[1]); pin(me, P[0], g, P[1]); clean(me); S.blasts.push({ x: P[0] + 14, y: heightAt(w, P[0] + 14, P[1]) + 0.3, z: P[1], r: 8, dmg: 100, fall: 1.5, kind: 'frag', src: 'frag', by: foe.id, t: 0, vr: 3 }); const r = run(3); check('試合の中の爆発でも、傷の届かない 14m の人に働く', r.top[0] > 0.1 && r.ev.some(e => e.e === 'press' && e.id === me.id), f2(r.top[0]));
  });

  await attempt('だれが受けるか', () => {
    pin(me, P[0], gy, P[1]); clean(me); for (let i = 0; i < 5; i++) shot('m249', 0.4, { by: pal }); const a = run(20).top[0]; clean(me); for (let i = 0; i < 5; i++) shot('m249', 0.4, { by: me }); const b = run(20).top[0];
    check('味方の弾・自分の弾では受けない', a === 0 && b === 0, `${a}・${b}`);
    const bl = (by, prot) => { pin(me, P[0], gy, P[1]); clean(me); if (prot) me[prot] = 5; suppBlast(S, w, { ...BLASTS.RPG, x: P[0] + 6, y: gy, z: P[1], by: by.id, t: 0 }, []); const v = me.supp || 0; me.spawnProt = 0; me.hqProt = 0; return v; };
    check('味方・自分の爆発でも受けない。守られている間（出撃した直後・本陣）も受けない', bl(pal) === 0 && bl(me) === 0 && bl(foe, 'spawnProt') === 0 && bl(foe, 'hqProt') === 0 && bl(foe) > 0.5, `敵の爆発なら ${f2(bl(foe))}`);
    // 人とボットで同じ値
    pin(me, P[0], gy, P[1]); pin(bot, P[0] + 0.01, gy, P[1]); clean(me, bot); const r = run(70, [me, bot], i => { if (i < 60 && i % 5 === 0) shot('m249', 0.6); }); bot.alive = false; bot.dead = true; check('人もボットも、同じ弾で同じだけ上がる', r.top[0] > 0.3 && Math.abs(r.top[0] - r.top[1]) < 0.02, r.top.map(f2).join('・'));
    // 体に当たった弾も、かすめた弾と同じだけ
    const hit = one('m4a1', 0.05, { up: 1.2 }), miss = one('m4a1', 0.45); check('体に当たった弾でも上がる（かすめた弾より小さくならない）', hit >= miss * 0.9, `当たった ${f2(hit)}・0.45m ${f2(miss)}`);
  });

  await attempt('乗り物の中', () => {
    const g = heightAt(w, P[0], P[1]), ride = (type, seat) => { S.veh.length = 0; const v = makeVehicle(S, type, 0, P[0], P[1], 0, w); v.noB = 1e9; v.prot = 0; v.seats[seat] = me.id; pin(me, P[0], g, P[1]); me.veh = { id: v.id, seat }; clean(me); return v; };
    const gs = VEH.humvee_m2.seats.findIndex(s => s.gun), fire = (v, n = 30) => { let top = 0; for (let i = 0; i < n + 10; i++) { if (i < n && i % 5 === 0) S.bullets.push({ x: me.x - 30, y: me.y + 1.3, z: me.z + 0.6, vx: 860, vy: 0, vz: 0, pen: 0.1, pen0: 0.1, k: 1, owner: foe.id, team: 1, wid: 'm4a1', cal: '556', am: 'fmj', t: 0, dist: 0, lag: 0, skip: foe.id, less: false }); me.hp = 100; me.spawnProt = me.hqProt = 0; v.hp = v.hp0; v.prot = 0; S.m.respawn.length = 0; step(G, { [me.id]: idle(me) }); top = Math.max(top, me.supp || 0); } return top; };
    const inT = fire(ride('m1', 1)), onG = fire(ride('humvee_m2', gs)); check('装甲の中では、小銃の弾で受けない。屋根の銃座では受ける', inT < 0.02 && onG > 0.1, `戦車の中 ${f2(inT)}・銃座 ${f2(onG)}`);
    const v = ride('m1', 1); step(G, { [me.id]: idle(me) }); damageVeh(S, v, v.hp0 * 0.15, foe.id, [], 'rpg'); const big = me.supp || 0; const v2 = ride('m1', 1); step(G, { [me.id]: idle(me) }); damageVeh(S, v2, v2.hp0 * 0.15, pal.id, [], 'rpg'); const own = me.supp || 0; check('乗り物に重い当たりを受けると、中の人も受ける（0.7 まで）。味方の誤射では受けない', big > 0.2 && big <= 0.71 && own === 0, `${f2(big)}・味方 ${f2(own)}`);
    S.veh.length = 0; me.veh = null;
  });

  await attempt('撃つ時の影響', () => {
    me.warCls = 'assault'; me.warLo = classLoadout('assault', 'm4a1'); me.inv = makeInventory(me.warLo); const wi = me.inv.w[0], W = WEAPONS[wi.id]; pin(me, P[0], gy, P[1]); me.ads = 1; me.spd = 0; me.supp = 0; const s0 = spreadDeg(S, me, W, wi); me.supp = 1; const s1 = spreadDeg(S, me, W, wi);
    check('弾の散りは、最大でも 2 割までしか増えない（命中率を一律に下げない）', s1 > s0 && s1 / s0 <= 1.2, `${(s1 / s0).toFixed(2)}倍`);
    // 構えて止まったまま、照準の動き（度）を 6 秒測る
    const sway = (lv, st = 0, gun = 'm4a1', cls = 'assault', sight) => { me.warCls = cls; me.warLo = classLoadout(cls, gun); me.inv = makeInventory(me.warLo); if (sight) me.inv.w[0].att.sight = sight; pin(me, P[0], gy, P[1], st); const q = []; let y0 = 0, maxV = 0, px = null; for (let i = 0; i < 480; i++) { pin(me, P[0], gy, P[1], st); me.supp = lv; me.supT = S.t + 60; S.m.respawn.length = 0; step(G, { [me.id]: idle(me, { ads: true, stance: st, yaw: 0.3 }) }); if (i > 120) { q.push([me.ws.sx, me.ws.sy]); if (px) maxV = Math.max(maxV, Math.hypot(me.ws.sx - px[0], me.ws.sy - px[1]) * 60); px = [me.ws.sx, me.ws.sy]; } y0 = me.yaw; } const r = Math.sqrt(q.reduce((s, [x, y]) => s + x * x + y * y, 0) / q.length), top = Math.max(...q.map(([x, y]) => Math.hypot(x, y))); return { r, top, maxV, yaw: y0 }; };
    const a = sway(0), b = sway(0.4), c = sway(0.9), d = sway(0.9, 2), e0 = sway(0, 0, 'at308', 'recon', 'sniper'), e = sway(0.9, 0, 'at308', 'recon', 'sniper');
    check('構えた照準が、強さに合わせて震える。伏せると小さい', b.r > a.r * 1.1 && c.r > b.r * 1.3 && d.r < c.r * 0.75, `震えの幅（平均・度） 0: ${a.r.toFixed(3)}・0.4: ${b.r.toFixed(3)}・0.9: ${c.r.toFixed(3)}・0.9で伏せ: ${d.r.toFixed(3)}`);
    check('震えは指で合わせ直せる大きさと速さ（1 度・1 秒に 10 度まで）。見ている向きは勝手に変えない', c.top < 1 && c.maxV < 10 && Math.abs(c.yaw - 0.3) < 1e-3, `いちばん大きくて ${c.top.toFixed(2)}度・速さ ${c.maxV.toFixed(1)}度/秒`);
    check('倍率の高い照準器でも、角度は大きくならない（像の中では大きく見えるので）', e.r - e0.r < (c.r - a.r) * 1.05, `狙撃スコープ ${(e.r - e0.r).toFixed(3)}・等倍 ${(c.r - a.r).toFixed(3)}`);
    // 動き・込め直し・撃つことは止めない
    const go = (lv) => { me.warCls = 'assault'; me.warLo = classLoadout('assault', 'm4a1'); me.inv = makeInventory(me.warLo); const g = heightAt(w, P[0], P[1]); pin(me, P[0], g, P[1]); me.inv.w[0].mag = 10; const x0 = me.x, z0 = me.z; let sh = 0, rl = null, t = 0; for (let i = 0; i < 360; i++) { me.supp = lv; me.supT = S.t + 60; me.hp = 100; me.alive = true; me.down = false; me.spawnProt = 0; S.m.respawn.length = 0; const ev = step(G, { [me.id]: idle(me, { mz: i < 120 ? 1 : 0, yaw: 0, sprint: i < 120, fire: i >= 130 && i < 160, act: i === 170 ? [{ a: 'reload' }] : null }) }); for (const q of ev) { if (q.id === me.id && q.e === 'shot') sh++; if (q.id === me.id && q.e === 'reloaded') rl = i; } if (i === 119) t = Math.hypot(me.x - x0, me.z - z0); } return { t, sh, rl }; };
    const g0 = go(0), g1 = go(1); check('最大でも、走る速さ・撃てること・込め直しの時間は変わらない（操作できなくならない）', Math.abs(g0.t - g1.t) < 0.3 && g1.sh === g0.sh && g0.sh > 3 && g1.rl === g0.rl && g0.rl != null, `走った ${g0.t.toFixed(1)}→${g1.t.toFixed(1)}m・撃った ${g0.sh}→${g1.sh}・込め直し ${g0.rl}→${g1.rl}ステップ`);
  });

  await attempt('ボット', () => {
    // 敵のボット 1 人と、撃ち返さない人（作業21と同じ場面）。ボットの制圧の値を決めた強さに固定して、撃ち方をくらべる
    const Y = duelStage(), duel = (L, lv, n = 40, mv = '止') => { let low = 0, k = 0; const r = Y.run(L, { sight: '等倍', sec: 15, mv, each: (i, F) => { F[0].supp = lv; F[0].supT = Y.S.t + 60; if (F[0].ai.tgt === Y.me.id) { k++; if (F[0].st > 0.5) low++; } } }, n); return { sh: r.sh, hit: r.h, react: r.shot, low: low / Math.max(1, k) }; };
    const z0 = duel(70, 0), z5 = duel(70, 0.5), z9 = duel(70, 0.95); const tx = (r) => `撃った ${r.sh}・当たり ${r.hit}・撃ち始め ${r.react.toFixed(1)}秒・低い姿勢 ${(100 * r.low).toFixed(0)}%`;
    check('強く押さえ込まれたボットは、撃つ数・当たりが減り、撃ち始めが遅く、姿勢が低い', z9.sh < z0.sh * 0.9 && z9.hit < z0.hit * 0.85 && z9.react > z0.react + 0.1 && z9.low >= z0.low, `0: ${tx(z0)}｜0.5: ${tx(z5)}｜0.95: ${tx(z9)}`);
    check('それでも、撃つのをやめきらない・当たりが 0 にならない', z9.sh > z0.sh * 0.2 && z9.hit > 0, `撃った数は ${(100 * z9.sh / z0.sh).toFixed(0)}%・当たりは ${(100 * z9.hit / Math.max(1, z0.hit)).toFixed(0)}%`);
  });

  await attempt('試合の中のボット', () => {
    // 64 人の試合 90 秒 × 2 回: 同じ種なら同じ結果・途中の保存から戻しても同じ・止まり続ける人がいない
    const sig = (S0) => sha(JSON.stringify(S0.actors.map(a => [a.id, +a.x.toFixed(3), +a.z.toFixed(3), a.hp, +(a.supp || 0).toFixed(4), a.stance]))), play = (n, G0) => { const C = { up: 0, n: 0, top: 0, ev: { whiz: 0, nearHit: 0, press: 0 }, pin: new Map(), long: 0 }; for (let i = 0; i < n; i++) { for (const e of step(G0, {})) if (KINDS.includes(e.e)) C.ev[e.e]++; if (i % 6 === 0) for (const a of G0.S.actors) { if (!a.alive || a.down || a.deployed === false) { C.pin.delete(a.id); continue; } C.n++; if ((a.supp || 0) > 0.1) C.up++; C.top = Math.max(C.top, a.supp || 0); if ((a.supp || 0) > 0.5) { const t = (C.pin.get(a.id) || 0) + 0.1; C.pin.set(a.id, t); C.long = Math.max(C.long, t); } else C.pin.delete(a.id); } } return C; };
    const mk = () => createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 7, bots: true, roster: [] }), A = mk(), c = play(60 * 110, A), h1 = sig(A.S); const B = mk(); play(60 * 100, B); const keep = JSON.parse(JSON.stringify(dumpWar(B))); play(60 * 10, B); const h2 = sig(B.S), C = loadWar(keep); play(60 * 10, C); const h3 = sig(C.S);
    check('試合の中で、弾の通過・着弾・爆発のどれでも起きている', c.ev.whiz > 50 && c.ev.nearHit > 20 && c.ev.press > 0, `通過 ${c.ev.whiz}・着弾 ${c.ev.nearHit}・爆発 ${c.ev.press}・0.1 より上の割合 ${(100 * c.up / c.n).toFixed(1)}%・最大 ${f2(c.top)}`);
    check('同じ種なら同じ試合になる。途中の保存から戻しても同じに続く', h1 === h2 && h2 === h3, `${h1}・${h2}・${h3}`);
  });
  return done();
}
