// 作業22（0.1.160）: 定型文「修理を頼む」
//   node tests/stage4.mjs 24
// 期待値は、本人の指示（01-01 14:42）から: 傷んだ乗り物を見ている・乗っている・近くにいる時に、その乗り物を対象にする／近くの工兵へ伝える／
//  工兵のボットが、危険・距離・今の仕事を見て向かうか決める／終わった・壊れた・離れすぎた・時間が過ぎたら消す／連投や、全員が一斉に向かう形を避ける（実装の定数は読まない）
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, los } from '../../src/war/world.js';
import { makeVehicle, vehById, damageVeh } from '../../src/war/vehicles.js';
import { fixTarget, REQ, REQ_ORDER } from '../../src/war/requests.js';
import { bldOf } from '../../src/war/inav.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, low: false, act: null }, o);

function stage(seed = 5) {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed, bots: true, roster: [{ pid: 'p1', name: 'P', team: 0 }] }), { S, w } = G; step(G, {});
  const me = S.actors.find(a => a.pid != null), E = S.actors.filter(a => a.team === 0 && a.ai).slice(0, 5), foe = S.actors.find(a => a.team === 1 && a.ai), top = (x, z) => heightAt(w, x, z);
  for (const a of S.actors) if (a !== me) { a.alive = false; a.dead = true; a._ai = a.ai; if (!E.includes(a)) a.ai = null; } S.m.respawn.length = 0; S.veh.length = 0;
  // 平らで開けた所（まわり 16m に水・建物がなく、70m 四方に水がない）
  const R = S.m.rect, P = []; for (let z = R[1] + 90; z < R[3] - 90 && P.length < 6; z += 17) for (let x = R[0] + 90; x < R[2] - 90 && P.length < 6; x += 19) { let ok = !(S.m.hq || []).some(h => Math.hypot(h[0] - x, h[1] - z) < 150) && !P.some(q => Math.hypot(q[0] - x, q[1] - z) < 90); for (let k = 0; k < 25 && ok; k++) { const px = x - 16 + (k % 5) * 8, pz = z - 16 + Math.floor(k / 5) * 8; ok = w.waterAt(px, pz) == null && !bldOf(w, px, pz) && Math.abs(top(px, pz) - top(x, z)) < 2; } for (let k = 0; k < 49 && ok; k++) ok = w.waterAt(x - 72 + (k % 7) * 24, z - 72 + Math.floor(k / 7) * 24) == null; for (let k = 0; k < 12 && ok; k++) { const px = x + Math.sin(k * 0.5236) * 16, pz = z + Math.cos(k * 0.5236) * 16; ok = los(w, x, top(x, z) + 1.5, z, px, top(px, pz) + 1, pz); } if (ok) P.push([x, z]); }
  const put = (a, x, z, yaw = 0) => Object.assign(a, { x, z, y: top(x, z), vx: 0, vz: 0, vy: 0, alive: true, dead: false, deployed: true, down: false, hp: 100, bleed: 0, spawnProt: 0, hqProt: 0, veh: null, yaw, pitch: 0, st: 0, stance: 0, swim: false, lastHit: null, supp: 0, _eye: null, _caps: null, _capT: -1 });
  // 始めから: 人・工兵 n 人（人から d[i] m）・乗り物 1 台
  const set = (i, o = {}) => { const [x, z] = P[i % P.length]; S.t += 3600; S.veh.length = 0; S.m.fix = []; S.bullets.length = 0; S.blasts.length = 0; for (const I of S.m.intel || []) I.clear(); if (S.m.spots) S.m.spots.length = 0; me.reqT = -1e9; me.warCls = 'assault'; put(me, x, z); for (const a of E) { a.alive = false; a.dead = true; a.ai = null; } foe.alive = false; foe.dead = true;
    const D = o.d || [30, 45, 60]; D.forEach((d, k) => { const a = E[k], an = 1.3 + k * 0.5; put(a, x + Math.sin(an) * d, z + Math.cos(an) * d); a.ai = a._ai; a.warCls = o.cls || 'engineer'; a.warLo = classLoadout(a.warCls); a.inv = makeInventory(a.warLo); a.squad = me.squad; Object.assign(a.ai, { req: null, repV: null, repNo: null, reviving: null, tgt: null, tgtPos: null, tgtId: null, seen: null, boxGo: null, kitGo: null, glass: null, look: null, board: null, cov: null, threat: null }); });
    const v = o.noCar ? null : makeVehicle(S, o.type || 'humvee', 0, x + 8, z + 3, 0, w); if (v) { v.noB = 1e12; v.prot = 0; v.hp = v.hp0 * (o.hp ?? 0.8); me.yaw = Math.atan2(v.x - me.x, v.z - me.z); } return { x, z, v, A: E.slice(0, D.length) }; };
  // n ステップ進める。acts: { ステップ: [行動] }
  const run = (n, acts = {}, each) => { const ev = []; for (let i = 0; i < n; i++) { me.hp = 100; S.m.respawn.length = 0; const q = step(G, { [me.id]: idle(me, { act: acts[i] || null }) }); for (const e of q) if (e.e === 'req' || e.e === 'reqDone') ev.push({ ...e, t: i / 60 }); if (each && each(i) === false) break; } return ev; };
  const ask = (v) => [{ a: 'req', k: 'repair', ...(v ? { v: v.id } : {}) }], on = (A, v) => A.filter(b => b.ai && b.ai.req && b.ai.req.k === 'repair' && b.ai.req.v === v.id);
  return { G, S, w, me, E, foe, P, put, set, run, ask, on, top };
}

export default async function () {
  const { check, attempt, done } = suite('24', '定型文「修理を頼む」'), X = stage(), { G, S, w, me, foe, P, put, set, run, ask, on, top } = X;

  check('試す場所がそろっている', P.length >= 5, P.map(q => q.map(v => v.toFixed(0)).join('/')).join('・'));
  await attempt('相手の乗り物', () => {
    check('円の基本の 6 つと並びは変わらない。「修理を頼む」は別に持つ', REQ_ORDER.join() === 'ammo,medic,follow,guard,enemy,thanks' && REQ.repair.label === '修理を頼む', REQ_ORDER.map(k => REQ[k].label).join('・'));
    const { v, x, z } = set(0); const see = fixTarget(S, w, me) === v; me.yaw += 2.5; const near = fixTarget(S, w, me) === v;
    const look = (q) => { me.yaw = Math.atan2(v.x - q[0], v.z - q[1]); me.pitch = Math.atan2(v.y + 1 - (top(q[0], q[1]) + 1.62), Math.hypot(v.x - q[0], v.z - q[1])); }; put(me, x - 7, z + 30); look([x - 7, z + 30]); const far = fixTarget(S, w, me) === v; me.yaw += 1; const miss = fixTarget(S, w, me); put(me, x - 62, z); look([x - 62, z]); const out = fixTarget(S, w, me);
    check('見ている乗り物（60m まで）、そばの乗り物（向いていなくても）が相手になる。離れて見ていない・遠すぎる時は、ならない', see && near && far && miss == null && out == null, `8m で見る ${see}・8m で背を向ける ${near}・31m で見る ${far}・31m で見ない ${miss == null}・70m ${out == null}`);
    const { v: a } = set(0); const b = makeVehicle(S, 'lav25', 0, a.x + 14, a.z, 0, w); b.hp = b.hp0 * 0.5; a.seats[1] = me.id; me.veh = { id: a.id, seat: 1 }; me.yaw = Math.atan2(b.x - me.x, b.z - me.z); const ride = fixTarget(S, w, me) === a; a.hp = a.hp0; const full = fixTarget(S, w, me); me.veh = null; a.seats[1] = null;
    check('乗っている乗り物が先。乗っている物が傷んでいなければ、ほかの乗り物は選ばない', ride && full == null);
    const C = ['満ちている', '敵の物', '壊れた物', '敵が乗っている'].map((n, k) => { const { v: q } = set(0); if (k === 0) q.hp = q.hp0; if (k === 1) q.team = 1; if (k === 2) { q.dead = true; q.hp = 0; } if (k === 3) q.seats[0] = foe.id; const r = fixTarget(S, w, me); return [n, r == null]; }), { v: t } = set(0); t.hp = t.hp0; t.trk = S.t + 6000; const trk = fixTarget(S, w, me) === t;
    check('満ちている物・敵の物・壊れた物・敵が乗っている物は、相手にならない。体力が満ちていても、足回りの故障は頼める', C.every(q => q[1]) && trk, C.map(q => q.join(' ')).join('・') + `・足回り ${trk}`);
  });

  await attempt('工兵のボット', () => {
    const R = P.map((_, i) => { const { v, A } = set(i), h0 = v.hp; run(5); const ev = run(60 * 75, { 0: ask(v) }, () => !(S.m.fix.length === 0 && v.hp >= v.hp0 * 0.995)); const q = ev.find(e => e.e === 'req'), d = ev.find(e => e.e === 'reqDone'); return { to: q && q.to, near: A[0].id, done: d && d.t, h0, hp: v.hp / v.hp0, left: S.m.fix.length, req: on(A, v).length }; });
    check('頼むと、いちばん近い工兵 1 人だけが返事をして向かい、直し切って、頼みが消える', R.length >= 4 && R.every(r => r.to && r.to.length === 1 && r.to[0] === r.near && r.done != null && r.hp >= 0.99 && r.left === 0 && r.req === 0), R.map(r => r.done == null ? `直らない（${(100 * r.hp).toFixed(0)}%）` : r.done.toFixed(0) + '秒').join('・'));
    // 手がふさがっている人は選ばない
    const pickOf = (f, o) => { const s = set(1, o); run(5); f(s); const ev = run(3, { 0: ask(s.v) }), q = ev.find(e => e.e === 'req'); return { q, ids: s.A.map(a => a.id), s }; };
    const a = pickOf(({ A }) => { A[0].ai.req = { k: 'guard', id: me.id, t: S.t, until: S.t + 6000, x: A[0].x, y: A[0].y, z: A[0].z, yaw: 0, n: 0 }; }), b = pickOf(({ A }) => { A[0].ai.reviving = 99; }), c = pickOf(({ A, v }) => { const q = makeVehicle(S, 'humvee', 0, v.x + 25, v.z, 0, w); q.noB = 1e12; q.seats[0] = A[0].id; A[0].veh = { id: q.id, seat: 0 }; });
    check('ほかの頼みの途中・味方を起こしている途中・乗り物の席にいる人は選ばず、次に近い人へ', [a, b, c].every(r => r.q.to[0] === r.ids[1]), [a, b, c].map(r => r.ids.indexOf(r.q.to[0]) + 1 + '番目').join('・'));
    const none = pickOf(() => {}, { cls: 'assault' }), far = pickOf(({ A }) => A.forEach(q => put(q, q.x + 170, q.z))), busy = pickOf(({ A }) => A.forEach(q => { q.ai.req = { k: 'guard', id: me.id, t: S.t, until: S.t + 6000, x: q.x, y: q.y, z: q.z, yaw: 0, n: 0 }; }));
    check('工兵がいない・遠すぎる・みな手が離せない時は、だれも向かわず、理由が返る', none.q.to.length === 0 && none.q.why === 'none' && far.q.to.length === 0 && far.q.why === 'none' && busy.q.to.length === 0 && busy.q.why === 'busy', [none, far, busy].map(r => r.q.why).join('・'));
    const hot = pickOf(({ v }) => { S.m.intel[0].set(foe.id, { id: foe.id, x: v.x + 12, z: v.z + 5, y: v.y, t: S.t, by: me.id, at: S.t, sq: me.squad, n: 1 }); }), warm = pickOf(({ v }) => { S.m.intel[0].set(foe.id, { id: foe.id, x: v.x + 75, z: v.z, y: v.y, t: S.t, by: me.id, at: S.t, sq: me.squad, n: 1 }); });
    check('乗り物のすぐそばに敵がいると知っている時は、向かわず「敵が近い」と返る。75m 先なら向かう', hot.q.to.length === 0 && hot.q.why === 'hot' && warm.q.to.length === 1, `13m ${hot.q.why}・75m ${warm.q.to.length}人`);
  });

  await attempt('あとから受ける', () => {
    const { v, A } = set(1, { hp: 0.8 }); A.forEach(q => { q.ai.req = { k: 'guard', id: me.id, t: S.t, until: S.t + 300, x: q.x, y: q.y, z: q.z, yaw: 0, n: 0 }; }); const ev = []; for (let i = 0; i < 60 * 40; i++) { me.hp = 100; S.m.respawn.length = 0; for (const e of step(G, { [me.id]: idle(me, { act: i === 2 ? ask(v) : null }) })) if (e.e.startsWith('req')) ev.push({ ...e, t: i / 60 }); if (ev.some(e => e.e === 'reqDone')) break; }
    const q = ev.find(e => e.e === 'req'), t = ev.find(e => e.e === 'reqTake'), d = ev.find(e => e.e === 'reqDone'); check('頼んだ時はみな手が離せなくても、手が空いた工兵が、あとから引き受けて直す', q && q.why === 'busy' && t && d && d.id === t.id, `${q && q.why}・引き受け ${t ? t.t.toFixed(1) : '—'}秒・直った ${d ? d.t.toFixed(0) : '—'}秒`);
    const s = set(3, { hp: 0.5 }); run(5); run(30, { 0: ask(s.v) }); const first = on(s.A, s.v)[0]; if (first) { first.alive = false; first.dead = true; } const e2 = []; for (let i = 0; i < 150; i++) { S.m.respawn.length = 0; for (const e of step(G, { [me.id]: idle(me) })) if (e.e === 'reqTake') e2.push(e); } check('向かっていた工兵が倒れたら、次の人が引き受ける', !!first && e2.length === 1 && e2[0].id !== first.id, `${e2.length}人`);
  });

  await attempt('連投と人数', () => {
    const { v, A } = set(2); v.hp = v.hp0 * 0.3; run(5); let most = 0, list = 0; const acts = {}; for (let i = 0; i < 1200; i += 30) acts[i] = ask(v); const ev = run(1200, acts, () => { most = Math.max(most, on(A, v).length + A.filter(b => b.ai.repV === v.id && !(b.ai.req && b.ai.req.k === 'repair')).length); list = Math.max(list, S.m.fix.length); }), q = ev.filter(e => e.e === 'req');
    check('0.5 秒ごとに 20 秒押し続けても、届くのは 1.5 秒に 1 回まで。向かうのは同じ 1 人で、頼みは 1 つのまま', q.length <= 14 && q.length >= 8 && most === 1 && list === 1 && new Set(q.flatMap(e => e.to)).size === 1, `届いた ${q.length}回・向かった人 ${most}・頼み ${list}`);
    const s = set(3); const u = makeVehicle(S, 'humvee', 0, s.v.x + 9, s.v.z, 0, w); u.noB = 1e12; u.hp = u.hp0 * 0.5; s.v.hp = s.v.hp0 * 0.3; run(5); const e2 = run(130, { 0: ask(s.v), 100: ask(u) }).filter(e => e.e === 'req'); check('別の乗り物の頼みは、別の人が受ける', e2.length === 2 && e2[0].to[0] !== e2[1].to[0] && e2[1].to.length === 1 && S.m.fix.length === 2, e2.map(e => e.to.join()).join('・'));
  });

  await attempt('消える時', () => {
    const end = (f, n = 20, o = {}) => { const s = set(4, { hp: 0.4, ...o }); run(5); run(60, { 0: ask(s.v) }); const was = S.m.fix.length === 1 && on(s.A, s.v).length === 1; if (!was) console.log('  （前）', S.m.fix.length, s.A.map(b => JSON.stringify(b.ai.req) + b.ai.repV).join(' ')); f(s); run(n); return { was, gone: S.m.fix.length === 0 && on(s.A, s.v).length === 0 }; };
    const R = { 直った: end(({ v }) => { v.hp = v.hp0; }), 壊れた: end(({ v }) => damageVeh(S, v, v.hp0 * 2, foe.id, [], 'rpg')), 敵に取られた: end(({ v }) => { v.team = 1; }), 離れすぎた: end(({ x, z }) => put(me, x - 230, z)) };
    check('直った・壊れた・敵に取られた・頼んだ人が離れすぎた時に、頼みも、工兵の仕事も消える', Object.values(R).every(r => r.was && r.gone), Object.entries(R).map(([k, r]) => `${k} ${r.was && r.gone ? '○' : '×'}`).join('・'));
    // 時間切れ: 工兵は遠くに止めておく
    const s = set(4, { hp: 0.4 }); run(5); let t = null; const at = s.A.map(a => [a.x, a.z]); run(60 * 70, { 0: ask(s.v) }, (i) => { s.A.forEach((a, k) => { a.x = at[k][0]; a.z = at[k][1]; }); if (i > 10 && t == null && S.m.fix.length === 0) { t = i / 60; return false; } }); check('だれも直せないままなら、60 秒ほどで消える', t != null && t > 50 && t < 65, t == null ? '消えない' : t.toFixed(0) + '秒');
  });

  await attempt('ボットが運転する乗り物', () => {
    // 止まらず走っている乗り物: 直しに来た工兵がそばに来たら止まって待つ。撃たれている間は待たない
    const s = set(5, { type: 'humvee', hp: 0.6, d: [20, 35] }), dr = X.E[4]; put(dr, s.v.x, s.v.z); dr.ai = dr._ai; dr.warCls = 'assault'; dr.warLo = classLoadout('assault'); dr.inv = makeInventory(dr.warLo); dr.ai.drv = null; s.v.noB = 0; s.v.seats[0] = dr.id; dr.veh = { id: s.v.id, seat: 0 }; let moved = 0, stop = null, hp1 = 0; me.yaw = 0;
    const ev = run(60 * 60, { 60: ask(s.v) }, (i) => { if (i < 60) moved = Math.max(moved, Math.abs(s.v.spd)); put(me, s.x, s.z); if (stop == null && i > 60 && s.A.some(a => a.ws.gear === 'repair' && a.ws.slot === 2 && Math.hypot(a.x - s.v.x, a.z - s.v.z) < 6)) stop = i / 60; hp1 = Math.max(hp1, s.v.hp / s.v.hp0); if (hp1 > 0.99) return false; });
    check('ボットが運転する乗り物も、工兵が来れば止まって、直してもらえる', stop != null && hp1 > 0.8, `${stop == null ? '直し始めない' : `${stop.toFixed(0)}秒で直し始め`}・${(60)}% → ${(100 * hp1).toFixed(0)}%・返事 ${ev.filter(e => e.e === 'req').map(e => e.to.length || e.why).join()}`);
  });

  await attempt('ボットだけの試合', () => {
    const H = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 3, bots: true, roster: [] }); let n = 0; for (let i = 0; i < 60 * 60; i++) for (const e of step(H, {})) if (e.e === 'req' && e.k === 'repair') n++; check('ボットは自分からは頼まない（ボットだけの試合は変わらない）', n === 0 && !(H.S.m.fix && H.S.m.fix.length), `${n}回`);
  });
  return done();
}
