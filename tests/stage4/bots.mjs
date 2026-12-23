// 作業6.8: ボットの動き。考える順番の公平・前線の分隊の分け方・負けている側の集め方・間に合う救助。
//   node tests/stage4.mjs 6.8
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { downActor, pvpDamage } from '../../src/engine/combat.js';
import { DBNO } from '../../src/engine/data/down.js';
import { classLoadout } from '../../src/war/classes.js';
import { makeInventory, magCap } from '../../src/engine/actor.js';
import { heightAt } from '../../src/war/world.js';
import { command } from '../../src/war/ai.js';

const match = (size, o = {}) => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], ...o });
const idle = (a) => ({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null });

// ---- 指揮だけを動かす場面: 全員を本陣に置き、拠点の持ち主を決める
function board(size, owner) {
  const G = match(size), { S, w } = G, m = S.m; m.flags.forEach((f, i) => { f.owner = owner[i]; f.prog = f.owner === 0 ? 1 : f.owner === 1 ? -1 : 0; }); m.intel = [new Map(), new Map()]; m.sqGoal = {}; m.sqT = {}; delete m.sqOrder;
  for (const a of S.actors) { a.x = m.hq[a.team][0]; a.z = m.hq[a.team][1]; a.alive = true; a.down = false; }
  const n = new Set(S.actors.filter(a => a.team === 0).map(a => a.squad)).size;
  const goals = (t) => Array.from({ length: n }, (_, i) => { const g = m.sqGoal[t + ':' + i]; return typeof g === 'object' && g ? g.via : g; }), front = (t) => goals(t).filter((_, i) => m.sqRole[t + ':' + i] === 'front');
  const cnt = (L) => { const o = {}; for (const id of L) o[id] = (o[id] || 0) + 1; return o; }, near = (t) => { const hq = m.hq[t], own = m.flags.filter(f => f.owner === t).map(f => [f.x, f.z]).concat([hq]); return m.flags.filter(f => f.owner !== t).map(f => [Math.min(...own.map(p => Math.hypot(p[0] - f.x, p[1] - f.z))), f.id]).sort((a, b) => a[0] - b[0]).map(q => q[1]); };
  return { G, S, w, m, n, go: () => command(S, w), goals, front, cnt, near };
}
// ---- 平らな所に、人 1 人（操作しない）とボットだけを置く
function field(cls) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 7, roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }] }), S = G.S, w = G.w; step(G, {});
  const T = S.actors.filter(a => a.team === 0).slice(0, cls.length), foe = S.actors.find(a => a.team === 1); for (const a of S.actors) { a.ai = null; a.spawnProt = 0; if (!T.includes(a) && a !== foe) { a.alive = false; a.dead = true; } } S.m.respawn.length = 0; if (S.veh) S.veh.length = 0;
  const solid = w.boxes.filter(b => b.alive && b.kind !== 'floor' && b.x1 > 150 && b.x0 < 650 && b.z1 > 300 && b.z0 < 1100); // 広く平らで、物のない所を探す
  let best = null; for (let dx = -300; dx <= 100 && !best; dx += 12) for (let dz = -300; dz <= 400; dz += 12) { const x = 500 + dx, z = 640 + dz, h = heightAt(w, x, z); let ok = !w.waterAt(x, z); for (let a = 0; a < 6.28 && ok; a += 0.4) for (const r of [3, 7, 12, 19]) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (Math.abs(heightAt(w, X, Z) - h) > 0.4 + r * 0.06 || w.waterAt(X, Z) || solid.some(b => b.x0 < X + 1.5 && b.x1 > X - 1.5 && b.z0 < Z + 1.5 && b.z1 > Z - 1.5 && b.y1 > h + 0.3) || w.cyls.some(c => c.alive && Math.hypot(c.x - X, c.z - Z) < 1.8)) { ok = false; break; } } if (ok) { best = [x, z]; break; } }
  if (!best) throw Error('平らな所がない');
  T.forEach((a, i) => { a.warCls = cls[i]; a.warLo = classLoadout(cls[i]); a.inv = makeInventory(a.warLo); a.maxHp = a.hp = 100; a.yaw = 0; a.pid = i ? null : 0; a.ai = i ? { type: 'war', skill: 'bot2' } : null; }); foe.pid = 99; foe.x = best[0] + 400; foe.z = best[1];
  const put = (a, dx, dz) => { a.x = best[0] + dx; a.z = best[1] + dz; a.y = heightAt(w, a.x, a.z); a.vx = a.vz = 0; };
  const go = (n, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive && a.pid != null) I[a.id] = idle(a); L.push(...step(G, I)); } return L; };
  const down = (a, sec) => { downActor(S, a, foe, []); if (!a.down) pvpDamage(S, a, 300, foe, 'chest', 0, 1, [], 'bullet'); a.down = true; a.dbno = DBNO * sec / 30; a.dbnoCount = 1; };
  return { G, S, w, T, foe, put, go, down };
}

export default async function () {
  const { check, attempt, done } = suite('6.8', 'ボットの動き（順番・前線・救助）');
  await attempt('考える順番', () => {
    const G = match('large'), { S } = G; for (let i = 0; i < 60; i++) step(G, {});
    const seq = [], N = S.actors.length; for (const a of S.actors) { const v = a.ai.type; Object.defineProperty(a.ai, 'type', { configurable: true, enumerable: true, get() { seq.push(a.id); return v; } }); }
    const firsts = new Set(), half = [0, 0]; let once = true; for (let k = 0; k < 256; k++) { seq.length = 0; step(G, {}); const L = seq.slice(0, N); if (new Set(L).size !== N) once = false; firsts.add(L[0]); for (const id of L.slice(0, N / 2)) half[S.byId[id].team]++; }
    const r = half[0] / (half[0] + half[1]); check('128人: 毎こま全員が 1 回ずつ考え、始めの人は毎こま変わる。前半に考える人は、どちらのチームも同じくらい', once && firsts.size === N && Math.abs(r - 0.5) < 0.02, `始めの人 ${firsts.size}種・チーム0の割合 ${(r * 100).toFixed(1)}%`);
  });
  await attempt('前線の分け方', () => {
    for (const [size, owner] of [['medium', [0, 0, -1, 1, 1]], ['large', [0, 0, -1, 1, -1, 1, 0, 1]]]) {
      const B = board(size, owner); B.go(); const N = B.near(0), nf = B.front(0).length, show = JSON.stringify(B.cnt(B.front(0)));
      const want = nf === 3 ? { [N[0]]: 2, [N[1]]: 1 } : null, hold = B.m.flags.filter(f => f.owner === 0).map(f => f.id), c = B.cnt(B.front(0));
      check(`${size}: 前線の分隊 ${nf} つは、攻め 2 : 2 : 守り 1 に分かれる`, want ? Object.entries(want).every(([k, v]) => c[k] === v) : c[N[0]] === 2 && c[N[1]] === 2 && hold.reduce((n, id) => n + (c[id] || 0), 0) === 1, `近い順 ${N.slice(0, 2).join('')}・${show}`);
      // 1 つずつ選び直しても崩れない（前は全部が同じ拠点になった）
      const c0 = JSON.stringify(Object.entries(c).sort()); for (let k = 0; k < 40; k++) { const i = k % B.n; B.m.sqGoal['0:' + i] = null; B.m.sqT['0:' + i] = 0; B.S.t += 120; B.go(); } check(`${size}: 1 分隊ずつ 40 回選び直しても、同じ割合のまま`, JSON.stringify(Object.entries(B.cnt(B.front(0))).sort()) === c0, JSON.stringify(B.cnt(B.front(0))));
    }
    { const B = board('large', [0, 0, 0, 1, -1, 1, 0, 1]), f = B.m.flags[1], foe = B.S.actors.filter(a => a.team === 1).slice(0, 3); for (const a of foe) { a.x = f.x + 3; a.z = f.z; } B.go(); const c = B.cnt(B.front(0)); check('敵が来ている自分の拠点には 1 分隊が行き、残りは攻める', c[f.id] === 1 && B.front(0).length === 5, `${f.id} ${JSON.stringify(c)}`); }
    { const B = board('large', [0, 0, -1, 1, -1, 1, 0, 1]); B.m.sqOrder = { '0:0': { f: 'H', by: 1, own: false } }; B.go(); check('分隊長（人）が決めた目標は、そのまま守る', B.goals(0)[0] === 'H', B.goals(0).join('')); }
  });
  await attempt('負けている側', () => {
    for (const [size, owner] of [['medium', [1, 1, 1, 0, 0]], ['large', [1, 1, 1, 1, 0, 1, 0, 0]]]) {
      const B = board(size, owner), N = B.near(0); B.go(); const c = B.cnt(B.front(0)), roles = Array.from({ length: B.n }, (_, i) => B.m.sqRole['0:' + i]);
      check(`${size}: 拠点が少ない側は、後ろの守りも前線に出し、前線の分隊がみんな近い 1 か所へ向かう`, c[N[0]] === B.front(0).length && !roles.includes('guard') && B.front(0).length >= 3, `${N[0]}へ ${c[N[0]]}分隊・役目 ${roles.join(' ')}`);
      { const H = board(size, owner), own = H.m.flags.filter(f => f.owner === 0), foes = H.S.actors.filter(a => a.team === 1); own.forEach((f, i) => { for (let k = 0; k < 3; k++) { const a = foes[i * 3 + k]; a.x = f.x + k; a.z = f.z; } }); H.go(); const c2 = H.cnt(H.front(0)), d2 = own.reduce((n, f) => n + (c2[f.id] || 0), 0); check(`${size}: 襲われている自分の拠点 ${own.length} つには 1 分隊ずつ、残りは 1 か所へ`, d2 === own.length && own.every(f => c2[f.id] === 1) && Object.keys(c2).length === own.length + 1, JSON.stringify(c2)); }
      const w = B.cnt(B.front(1)), W = board(size, owner.map(v => v === -1 ? -1 : 1 - v)); W.go(); check(`${size}: 勝っている側は 1 か所に集めない（2 : 2 : 1 のまま）`, Object.values(w).every(v => v <= 2) && Array.from({ length: B.n }, (_, i) => B.m.sqRole['1:' + i]).includes('guard') === (B.n >= 5), JSON.stringify(w));
      // 近い所に敵が多いと知っていれば、ほかを選ぶ。知らなければ（見ていなければ）選ばない
      const C = board(size, owner), f = C.m.flags.find(q => q.id === N[0]), foes = C.S.actors.filter(a => a.team === 1).slice(0, 12); foes.forEach((a, i) => { a.x = f.x + (i % 4); a.z = f.z + (i >> 2); }); C.go(); const blind = C.front(0)[0];
      C.m.sqGoal = {}; C.m.sqT = {}; for (const a of foes) for (let k = 0; k < 1; k++) C.m.intel[0].set(a.id, { x: a.x, z: a.z, y: a.y, t: C.S.t, sq: 0 }); C.go(); const seen = C.front(0)[0]; C.m.sqGoal = {}; C.m.sqT = {}; C.S.t += 60 * 9; C.go(); const old = C.front(0)[0];
      const d = (id) => { const q = C.m.flags.find(x => x.id === id), own = C.m.flags.filter(x => x.owner === 0).map(x => [x.x, x.z]).concat([C.m.hq[0]]); return Math.min(...own.map(p => Math.hypot(p[0] - q.x, p[1] - q.z))); };
      const should = N.length > 1 && d(N[1]) < d(N[0]) + 12 * 12 ? N[1] : N[0]; check(`${size}: 取りやすさは近さと「味方が 8 秒以内に見た敵」で決める（見ていない敵の数は使わない）`, blind === N[0] && seen === should && old === N[0], `見ていない ${blind}・12人見た ${seen}・9秒後 ${old}（近い順 ${N.map(id => id + Math.round(d(id))).join(' ')}）`);
    }
  });
  await attempt('救助', () => {
    const run = (sec, dist, o = {}) => { const X = field(['assault', o.cls || 'assault', 'support']), [p, a, b] = X.T; X.put(p, 0, 0); X.put(a, 0, dist); X.put(b, o.b ?? 60, 0); X.down(p, sec); let went = false, near = 1e9; const L = X.go(60 * (o.n ?? 14), (i) => { if (o.each) o.each(X, i); if (a.ai.reviving === p.id) went = true; near = Math.min(near, Math.hypot(a.x - p.x, a.z - p.z)); }); return { X, p, a, b, went, near, up: L.some(e => e.e === 'revive' && e.id === p.id), by: (L.find(e => e.e === 'revive' && e.id === p.id) || {}).by }; };
    const r1 = run(12, 18), r2 = run(3.4, 18), r3 = run(3.4, 5); check('残り時間に間に合う人だけが起こしに行く（18m: 残り 12 秒なら行って起こす・3.4 秒なら行かない。5m: 3.4 秒でも行って起こす）', r1.up && !r2.went && r3.up, `${r1.up}・${r2.went}・${r3.up}`);
    // 目安が実際と合っているか: 行くと決めた時は、いつも間に合う（平らな所。残り 1.5〜7 秒 × 3〜24m）
    { let n = 0, miss = 0, no = 0; for (const d of [3, 8, 14, 24]) for (const sec of [1.5, 2.5, 3.5, 4.5, 5.5, 7]) { const q = run(sec, d, { n: 12, b: 200 }); if (!q.went) no++; else { n++; if (!q.up) miss++; } } check('行くと決めたら間に合う（平らな所の 24 通り）', miss === 0 && n >= 10 && no >= 5, `行った ${n}・間に合わず ${miss}・行かなかった ${no}`); }
    // 覚えている敵（見えていない）と、見えている敵
    const see = (gap) => (X, i) => { const a = X.T[1]; a.ai.tgt = X.foe.id; a.ai.tgtId = X.foe.id; a.ai.tgtPos = [X.foe.x, X.foe.y, X.foe.z]; if (gap === 0) a.ai.seenT = X.S.t; else if (i === 0) a.ai.seenT = X.S.t - Math.round(gap * 60); };
    const s1 = run(25, 12, { each: see(2), n: 3.5 }), s2 = run(25, 12, { each: see(0), n: 3.5 }); check('敵を覚えていても、1.5 秒見えていなければ起こしに行く。見えている間は撃ち合いを続ける', s1.near < 4 && s2.near > 8, `見えなくなって 2 秒: ${s1.near.toFixed(1)}m まで・見えている: ${s2.near.toFixed(1)}m まで`);
    // 向かっていた人が撃ち合いで止まった: ほかの人が代わる
    const t1 = run(25, 14, { b: 16, each: (X, i) => { const a = X.T[1], b = X.T[2]; if (i === 0) { X._b = b.ai; b.ai = null; b.pid = 77; } if (i === 40) { b.ai = X._b; b.pid = null; } if (i > 40) { a.ai.tgt = X.foe.id; a.ai.tgtId = X.foe.id; a.ai.tgtPos = [X.foe.x, X.foe.y, X.foe.z]; a.ai.seenT = X.S.t; } } }); check('向かっていた人が撃ち合いで止まったら、ほかの人が代わりに起こす', t1.went && t1.up && t1.by === t1.b.id, `起こした人 ${t1.by === t1.b.id ? '代わりの人' : t1.by}`);
    // 途中で間に合わなくなったらやめる
    let gave = false; run(14, 20, { n: 4, each: (X, i) => { const [p, a] = X.T; if (i === 50) p.dbno = DBNO * 1 / 30; if (i > 60 && p.alive && a.ai.reviving == null) gave = true; } }); check('向かう途中で間に合わなくなったら、やめて次のことをする', gave);
    // 衛生: 倒れたことのある人を先に
    const pick = (flag) => { const X = field(['assault', 'medic', 'assault', 'assault']), [p, m, b1, b2] = X.T; X.put(p, 60, 0); X.put(m, 0, 0); X.put(b1, 5, 0); X.put(b2, -8, 0); for (const b of [b1, b2]) { b.ai = null; b.pid = 50 + b.id; b.hp = 50; } if (flag) { b2.dbnoCount = 1; b2.stepOK = true; } let c = null; X.go(40, () => { if (c == null && m.ai.care != null) c = m.ai.care; }); return c === b1.id ? '近い人' : c === b2.id ? '段階の進んだ人' : c; };
    const c0 = pick(false), c1 = pick(true); check('ボットの衛生は、同じくらいの近さなら、段階の進んだ人を先に診る', c0 === '近い人' && c1 === '段階の進んだ人', `${c0}・${c1}`);
  });
  const empty = (a) => { const g = a.inv.w[0]; g.mag = 0; g.ch = 0; if (g.mags) g.mags = []; g.res = 0; };
  await attempt('弾が尽きたら', () => {
    // 主の銃が空のボット a（敵がずっと見えている）。foe: 敵までの距離・box: 味方の箱までの距離・own: 自分の箱を持つか
    const run = (o) => { const X = field(['assault', o.own ? 'assault' : 'medic']), [p, a] = X.T, S = X.S; X.put(p, 150, 0); X.put(a, 0, 0); X.put(X.foe, 0, o.foe); X.foe.pid = 99; empty(a);
      if (o.box) { S.ammo = [{ id: 99, team: 0, big: true, kit: false, aid: 100, thr: 50, gad: 100, left: 244, hp: 100, x: a.x - o.box, y: heightAt(X.w, a.x - o.box, a.z), z: a.z, t: S.t, by: p.id }]; S.ammoN = 99; }
      const box = o.box ? S.ammo[0] : null; let near = 1e9, flip = 0, slot = a.ws.slot, went = false, k = 0; const w0 = a.inv.w[0], full = w0.spare0 * magCap(w0), L = X.go(60 * (o.n ?? 16), () => { k = Math.max(k, w0.mags.reduce((x, y) => x + y, 0) / full); a.ai.tgt = X.foe.id; a.ai.tgtId = X.foe.id; a.ai.tgtPos = [X.foe.x, X.foe.y, X.foe.z]; a.ai.seenT = S.t; X.foe.hp = X.foe.maxHp = 1e6; if (a.ai.boxGo != null) went = true; if (box) near = Math.min(near, Math.hypot(box.x - a.x, box.z - a.z)); if (a.ws.slot !== slot) { flip++; slot = a.ws.slot; } });
      const got = L.filter(e => e.e === 'resupply' && e.id === a.id && !e.g), put = L.filter(e => e.e === 'ammoBox' && e.k === 'place' && e.by === a.id).length; return { near, flip, went, k: +k.toFixed(2), got: got.length, put, shots: L.filter(e => e.e === 'shot' && e.id === a.id).length }; };
    const f = run({ foe: 60, box: 40 }), n = run({ foe: 20, box: 40 }), o1 = run({ foe: 60, own: true }), o2 = run({ foe: 60, own: true, box: 40 });
    check('主の銃が空で、敵が 30m より遠い: 見えていても、撃ち合いを切って 40m 先の箱へ行き、続けて予備の 1/4 まで足す', f.went && f.near < 2 && f.k >= 0.25, JSON.stringify(f));
    check('敵が 30m 以内なら、箱へ行かず拳銃で撃ち合う', !n.went && !n.got, JSON.stringify(n));
    check('自分の箱を持っていれば、その場に置いて足す。遠くの箱へは行かない。銃と箱を持ち替え続けない', o1.put === 1 && o1.k >= 0.25 && o1.flip <= 5 && o1.shots > 0 && o2.put === 1 && o2.near > 30 && o2.k >= 0.25, JSON.stringify(o1) + JSON.stringify(o2));
  });
  await attempt('弾を届ける', () => {
    const run = (o = {}) => { const X = field(['assault', 'support', 'support']), [p, s1, s2] = X.T; X.put(p, 0, 0); X.put(s1, 0, o.d ?? 26); X.put(s2, o.far ? 200 : 6, o.far ? 0 : 30); if (o.empty !== false) empty(p); if (o.pre) o.pre(X); let both = 0, req = 0; const L = X.go(60 * 24, () => { const n = [s1, s2].filter(b => b.ai.req && b.ai.req.id === p.id).length; if (n) req++; if (n > 1) both++; }); const b = (X.S.ammo || []).find(q => Math.hypot(q.x - p.x, q.z - p.z) < 5); return { box: b, both, req, ask: L.filter(e => e.e === 'req').length, n: (X.S.ammo || []).length }; };
    const r1 = run(), r2 = run({ empty: false }), r3 = run({ d: 60, far: true }), r4 = run({ pre: (X) => { const [p, s1] = X.T; X.S.ammo = [{ id: 99, team: 0, big: true, kit: false, aid: 100, thr: 50, gad: 100, left: 244, hp: 100, x: p.x + 30, y: p.y, z: p.z, t: X.S.t, by: s1.id }]; X.S.ammoN = 99; } });
    check('主の銃の弾が尽きた味方（人）へ、箱を持つボットが頼まれなくても 1 人だけ来て、足もとに置く', r1.box && r1.both === 0 && r1.req > 0 && r1.ask === 0 && r1.n === 1, `箱 ${r1.box ? 'あり' : 'なし'}・2人が向かったこま ${r1.both}・要請の声 ${r1.ask}`);
    check('弾が足りている人・45m より遠い人・45m 以内に使える箱がある人へは行かない', !r2.req && !r3.req && !r4.req, [r2.req, r3.req, r4.req].join('/'));
  });
  await attempt('人とボットで同じ規則', () => {
    // 1 試合ぶんの動き: 例外なく進み、起こす・頼む・補給するが起きる
    const G = match('medium'), n = {}; for (let i = 0; i < 60 * 240; i++) for (const e of step(G, {})) n[e.e] = (n[e.e] || 0) + 1; const bad = G.S.actors.filter(a => ![a.x, a.y, a.z, a.hp].every(Number.isFinite)).length; check('64人のボット戦を 4 分流して、壊れた値がない・救助と補給が起きる', !bad && n.revive > 0 && n.resupply > 0 && n.flag > 3, `起こした ${n.revive}・補給 ${n.resupply}・持ち主の変化 ${n.flag}`);
  });
  return done();
}
