// 作業21（0.1.159）: 遠くの敵への気づき方・記憶・知らせ・狙い
//   node tests/stage4.mjs 21
// 期待値は、本人の指示（01-01 14:18）から: 「線が通る・気づく・敵と分かる・狙う・撃つ」を分ける／距離・大きさ・姿勢・倍率・ADS・視野・露出時間が効く／等倍では遠い相手をすぐ撃たない／
//  あらかじめのぞいていた人は遠くでも分かる／人ごとにばらつく／知らせは時間・範囲・おおよその向きだけ／見失った敵は最後に見た所／60 秒隠れたら忘れる／走る・向きを変える・跳ぶと当たりにくいが 0% にはしない／
//  30m より近い速さと、条件がそろった偵察の危険さは保つ（実装の定数は読まない）。「前」の数字は、0.1.158 を同じ場面で測った値
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory, curWeapon } from '../../src/engine/actor.js';
import { zoomOf } from '../../src/engine/data/weapons.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, los } from '../../src/war/world.js';
import { makeVehicle, vehFits, VEH } from '../../src/war/vehicles.js';
import { tell, heardBy } from '../../src/war/eyes.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, low: false, act: null }, o);
const GUNS = { 等倍: ['m4a1', 'assault', 'holo'], '4倍': ['hk417', 'recon', 'prism4'], 狙撃: ['at308', 'recon', 'sniper'] };
const MV = { 止: {}, 歩: { mz: 1 }, 走: { mz: 1, sprint: true }, 曲: { mz: 1, sprint: true, turn: 1.1 }, 跳: { mz: 1, sprint: true, jump: true }, しゃがみ: { stance: 1 }, 伏せ: { stance: 2 } };
const qn = (a, p = 0.5) => { const q = a.map(v => v ?? 999).sort((x, y) => x - y); return q[Math.min(q.length - 1, Math.floor(q.length * p))]; }, f1 = (v) => v == null || v >= 999 ? '—' : v.toFixed(1), pc = (v) => (v * 100).toFixed(1) + '%', da = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// 人 1 人（相手の役）と、敵のボット 12 人（強さ 3 段階が混ざる）。ほかの人はいない
export function stage() {
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 5, bots: true, roster: [{ pid: 'p1', name: 'P', team: 0 }] }), { S, w } = G; step(G, {});
  const me = S.actors.find(a => a.pid != null), foes = S.actors.filter(a => a.team === 1 && a.ai && a.inv.w[0]).slice(0, 12), pals = S.actors.filter(a => a.team === 1 && a.ai && !foes.includes(a)), R = S.m.rect, mid = [(R[0] + R[2]) / 2, (R[1] + R[3]) / 2];
  for (const a of S.actors) if (a !== me) { a.alive = false; a.dead = true; } S.m.respawn.length = 0;
  const top = (x, z) => heightAt(w, x, z), wet = (x, z) => w.waterAt(x, z) != null, leaf = (x, z) => (w.bushes || []).some(b => Math.hypot(b.x - x, b.z - z) < b.r + 2) || (w.fields || []).some(f => f.kind === 'wheat' && x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1);
  const see = (x, z, x1, z1) => los(w, x, top(x, z) + 1.62, z, x1, top(x1, z1) + 0.35, z1) && los(w, x, top(x, z) + 1, z, x1, top(x1, z1) + 1.35, z1);
  // 見通しのよい線（相手は横へ 9m ずつ動ける）。width: 見る側も横へ 8 人並ぶ
  const lanes = (L, n, width = 0) => { const A = []; for (let z = R[1] + 40; z < R[3] - 40; z += 23) for (let x = R[0] + 40; x < R[2] - 40; x += 29) for (const [ux, uz] of [[1, 0], [0, 1], [0.707, 0.707], [0.707, -0.707], [-1, 0], [0, -1]]) { const x1 = x + ux * L, z1 = z + uz * L; if (x1 < R[0] + 30 || z1 < R[1] + 30 || x1 > R[2] - 30 || z1 > R[3] - 30 || wet(x, z) || leaf(x1, z1) || leaf(x, z)) continue;
    let ok = [-9, -4.5, 0, 4.5, 9].every(k => { const tx = x1 - uz * k, tz = z1 + ux * k; return !wet(tx, tz) && see(x, z, tx, tz) && Math.abs(top(tx, tz) - top(x1, z1)) <= 2.5; }); if (ok && width) for (let i = 0; i < 8 && ok; i++) { const k = (i - 3.5) * width, px = x - uz * k, pz = z + ux * k; ok = !wet(px, pz) && see(px, pz, x1, z1); }
    if (ok) A.push({ x, z, x1, z1, ux, uz, h: Math.hypot((x + x1) / 2 - mid[0], (z + z1) / 2 - mid[1]) }); } A.sort((p, q) => p.h - q.h); const B = []; for (const q of A) { if (B.length >= n) break; if (!B.some(p => Math.hypot(p.x - q.x, p.z - q.z) < 12 && p.ux === q.ux && p.uz === q.uz)) B.push(q); } return B; };
  const put = (a, x, z) => { a.x = x; a.z = z; a.y = top(x, z); a.vx = a.vz = a.vy = 0; a.air = false; a.ground = true; };
  const fresh = (a, sight = '等倍') => { const [gun, cls, si] = GUNS[sight]; Object.assign(a, { alive: true, dead: false, down: false, hp: 100, maxHp: 100, bleed: 0, warCls: cls, warLo: classLoadout(cls, gun), spawnProt: 0, hqProt: 0, lastHit: null, supp: 0, ads: 0, adsOn: false, act: null, st: 0, stance: 0, whizT: null }); a.inv = makeInventory(a.warLo); a.inv.w[0].att.sight = si; Object.assign(a.ws, { slot: 0, st: 'ready', rp: 0, ry: 0 });
    Object.assign(a.ai, { seen: null, tgt: null, tgtPos: null, tgtId: null, reactAt: 0, seenT: -1e9, see0: -1e9, look: null, lookT: -1e9, glass: null, watchZ: null, aimId: null, trk: null, cov: null, peek: null, threat: null, burst: 0, rpgUntil: 0, rpgT: S.t + 1e6, flank: null, clearing: null, hold: null, spyT: S.t + 1e6 }); for (const q of S.m.intel || []) q.clear(); };
  const human = (stance = 0) => Object.assign(me, { alive: true, dead: false, deployed: true, down: false, maxHp: 1e6, hp: 1e6, spawnProt: 0, hqProt: 0, st: stance, stance, lastHit: null, act: null, spd: 0 });
  // q 場所・F 見る人たち・o: sight・mv・off 体の向きのずれ・lens のぞいている（その向き）・sec・show(i) 見えている間か・keep 前の記憶のまま
  const trial = (q, F, o) => {
    const mv = MV[o.mv || '止'], face = Math.atan2(q.x1 - q.x, q.z1 - q.z), D = F.map(() => ({ any: null, id: null, shot: null, n: 0, hits: 0, iv: [] })); let dir = 1, hurt = 0, kill = null, away = 0; for (const f of foes) { f.alive = false; f.dead = true; } F.forEach(f => { if (!o.keep) fresh(f, o.sight); else Object.assign(f, { alive: true, dead: false }); });
    const s0 = F.map(f => f.stats.sh || 0), P = F.map((f, i) => { const k = (i - (F.length - 1) / 2) * (o.width || 0); return [q.x - q.uz * k, q.z + q.ux * k]; }); human(mv.stance); F.forEach((f, i) => { put(f, ...P[i]); f.yaw = face + (o.off || 0); f.pitch = 0; }); put(me, q.x1 + (mv.mz ? q.uz * 8 : 0), q.z1 - (mv.mz ? q.ux * 8 : 0)); S.bullets.length = 0;
    for (let i = 0; i < 60 * (o.sec || 20); i++) {
      F.forEach((f, k) => { const y0 = f.yaw, p0 = f.pitch, A = f.ai; put(f, ...P[k]); f.yaw = y0; f.pitch = p0; if (A.tgt == null && !(A.glass && S.t < A.glass.until) && !(A.look && S.t - A.lookT < 90)) f.yaw = face + (o.off || 0); if (o.lens != null && A.tgt == null) { f.ads = 1; f.adsOn = true; f.yaw = face + o.lens + 0.02 * Math.sin(S.t / 40 + k); f.pitch = Math.atan2(top(q.x1, q.z1) + 1.2 - f.y - 1.6, Math.hypot(q.x1 - q.x, q.z1 - q.z)); } });
      const show = !o.show || o.show(i); let yaw = 0; if (!show) { /* 隠れる: 始めの 0.25 秒は、その場で煙に隠れ、それから隠れ場所へ（煙は消す） */ if (++away === 1) S.clouds.push({ x: me.x - q.ux * 5, y: me.y + 1.6, z: me.z - q.uz * 5, r: 6, max: 6, t: 30, type: 'smoke', test: true }); if (away > 15) { S.clouds = S.clouds.filter(c => !c.test); put(me, ...(o.hide || [q.x - q.ux * 60, q.z - q.uz * 60])); } else put(me, me.x, me.z); } else if (mv.mz) { const s = (me.x - q.x1) * -q.uz + (me.z - q.z1) * q.ux, every = mv.turn ? Math.round(60 * mv.turn) : 1e9; if (s > 9) dir = -1; if (s < -9) dir = 1; if (mv.turn && i % every === every - 1 && Math.abs(s) < 8) dir = -dir; yaw = Math.atan2(-q.uz * dir, q.ux * dir); } else put(me, q.x1, q.z1);
      const ev = step(G, { [me.id]: idle(me, { yaw, mz: show ? mv.mz || 0 : 0, sprint: !!mv.sprint, stance: mv.stance || 0, act: mv.jump && i % 55 === 0 ? [{ a: 'jump' }] : null }) }), t = (i + 1) / 60; S.m.respawn.length = 0;
      F.forEach((f, k) => { const r = D[k], m = f.ai.seen && f.ai.seen[me.id], n = (f.stats.sh || 0) - s0[k]; Object.assign(f, { hp: 100, down: false, alive: true }); if (f.inv.w[0].mag < 3) f.inv.w[0].mag = 20; if (r.any == null && m && ((m.n || 0) >= 1 || m.det >= 1)) r.any = t; if (r.id == null && f.ai.tgt === me.id) { r.id = t; r.ang = Math.abs(da(Math.atan2(me.x - f.x, me.z - f.z), f.yaw)); } if (n > r.n) { r.n = n; r.iv.push(t); if (r.shot == null) r.shot = t; } });
      for (const e of ev) if (e.e === 'hit' && e.id === me.id) { const k = F.findIndex(f => f.id === e.by); if (k >= 0) D[k].hits++; } hurt += 1e6 - me.hp; if (kill == null && hurt >= 100) kill = t; Object.assign(me, { hp: 1e6, bleed: 0, down: false, alive: true, dead: false, act: null }); if (me.inj) for (const k in me.inj) me.inj[k] = 0; if (o.each) o.each(i, F, me, q);
    } return { D, kill }; };
  // 見る人の所から見えない（頭も足も、物や地形の陰）所: 相手のまわり 20〜90m・見える向きが 0.35 ラジアンより違う
  const hideAt = (q) => { for (let r = 20; r <= 90; r += 5) for (let k = 0; k < 24; k++) { const x = q.x1 + Math.sin(k * 0.2618) * r, z = q.z1 + Math.cos(k * 0.2618) * r; if (x < R[0] + 20 || z < R[1] + 20 || x > R[2] - 20 || z > R[3] - 20 || wet(x, z) || Math.hypot(x - q.x, z - q.z) < 30 || Math.abs(da(Math.atan2(x - q.x, z - q.z), Math.atan2(q.x1 - q.x, q.z1 - q.z))) < 0.35) continue; if ([0.2, 0.5, 1, 1.35, 1.7].every(h => !los(w, q.x, top(q.x, q.z) + 1.62, q.z, x, top(x, z) + h, z) && !los(w, q.x, top(q.x, q.z) + 0.4, q.z, x, top(x, z) + h, z))) return [x, z]; } return null; };
  const run = (L, o, n = 36) => { const Q = lanes(L, 40), A = []; for (let i = 0; i < n && Q.length; i++) A.push(trial(Q[i % Q.length], [foes[(i + Math.floor(i / Q.length) * 5) % 12]], { ...o, off: o.off ? (i % 2 ? 1 : -1) * o.off : 0 })); const d = A.map(r => r.D[0]), sh = d.reduce((s, r) => s + r.n, 0), h = d.reduce((s, r) => s + r.hits, 0), sec = o.sec || 20, on = d.reduce((s, r) => s + (r.shot == null ? 0 : sec - r.shot), 0); return { d, A, sh, h, rate: sh ? h / sh : 0, hps: on ? h / on : 0, on, any: qn(d.map(r => r.any)), id: qn(d.map(r => r.id)), shot: qn(d.map(r => r.shot)), got: d.filter(r => r.id != null).length, by: (t, k = 'id') => d.filter(r => r[k] != null && r[k] <= t).length / d.length, kills: A.filter(r => r.kill != null).length, n: d.length }; };
  return { G, S, w, me, foes, pals, lanes, trial, run, put, fresh, human, top, hideAt, R };
}

export default async function () {
  const { check, attempt: at0, done } = suite('21', '遠くの敵への気づき方・記憶・知らせ・狙い'), only = process.env.FAR_ONLY, attempt = (name, f) => only && !name.includes(only) ? null : at0(name, f), X = stage(), { G, S, w, me, foes, pals, lanes, trial, run, put, fresh, human, top, hideAt } = X;

  await attempt('近い所は前のまま', () => {
    // 前（0.1.158）: 10m 0.5・1.0 秒、20m 0.5・1.0、30m 0.6・1.1（敵と分かる・撃つ。まん中の値）、1 秒の当たり 0.93・0.80・0.42
    const A = [10, 20, 30].map(L => run(L, { sec: 12 })), old = [[0.5, 1.0, 0.93], [0.5, 1.0, 0.8], [0.6, 1.1, 0.42]], M = run(20, { sec: 12, mv: '走' });
    check('30m までは、気づくまで・撃つまでの速さが前と同じ（差 0.1 秒まで）。当たりも前の 8 割から 12 割', A.every((r, i) => Math.abs(r.id - old[i][0]) <= 0.11 && Math.abs(r.shot - old[i][1]) <= 0.11 && r.hps > old[i][2] * 0.8 && r.hps < old[i][2] * 1.25), A.map((r, i) => `${[10, 20, 30][i]}m ${f1(r.id)}秒・${f1(r.shot)}秒・1秒の当たり ${r.hps.toFixed(2)}`).join('、') + `・20m で走る相手 ${f1(M.id)}秒・${f1(M.shot)}秒`);
  });
  const R = {}; await attempt('等倍と距離', () => {
    for (const L of [60, 100, 150, 200]) R[L] = run(L, { sight: '等倍' });
    check('等倍: 遠いほど、敵と分かるまでが長い。100m で 2 秒より早く撃つ人は 1 割まで、150m で 3 秒より早く撃つ人はいない、200m で立っているだけの相手は 20 秒見ても撃たない（前は 100m の半分が 1.9 秒まで、150m は 5 秒、200m は半分が撃った）', R[60].id < R[100].id && R[100].id < R[150].id && R[100].by(2, 'shot') <= 0.1 && R[150].by(3, 'shot') === 0 && R[200].by(20, 'shot') <= 0.06, [60, 100, 150, 200].map(L => `${L}m 何かいる ${f1(R[L].any)}・敵と分かる ${f1(R[L].id)}・撃つ ${f1(R[L].shot)}秒`).join('、'));
    const all = [100, 150].flatMap(L => R[L].d).filter(r => r.id != null), gap = R[150].d.filter(r => r.id != null && r.id - r.any >= 1).length / Math.max(1, R[150].d.filter(r => r.id != null).length);
    check('「何かいる」「敵と分かる」「撃つ」は、この順に別々に進む。150m の等倍では、何かいると気づいてから敵と分かるまで、9 割の人が 1 秒より長くかかる', all.length > 40 && all.every(r => r.any <= r.id && (r.shot == null || r.shot > r.id)) && gap >= 0.9, `${all.length}回とも順番どおり・150m で 1 秒より長い ${pc(gap)}`);
  });
  await attempt('倍率とのぞき', () => {
    const H = run(150, { sight: '4倍' }), Z = run(150, { sight: '4倍', lens: 0 }), Z2 = run(200, { sight: '4倍', lens: 0 }), Z3 = run(300, { sight: '狙撃', lens: 0 }), out = run(150, { sight: '4倍', lens: 0.3, sec: 8 });
    check('150m の同じ相手: あらかじめ 4 倍でのぞいていた人（まん中 2 秒まで）、4 倍を持っているがのぞいていなかった人、等倍の人の順に、敵と分かるのが遅い（前はどれも同じ 1.4 秒）', Z.id < 2 && Z.id < H.id * 0.5 && H.id < R[150].id, `のぞいていた ${f1(Z.id)}秒・持っていただけ ${f1(H.id)}秒・等倍 ${f1(R[150].id)}秒`);
    check('あらかじめのぞいていた人は、遠くでも分かる: 4 倍の 200m・狙撃スコープの 300m で、8 秒までに 4 割より多くが敵と分かる（等倍の 200m は 0）', Z2.by(8) > 0.4 && Z3.by(8) > 0.4 && R[200].by(8) === 0, `4倍 200m ${pc(Z2.by(8))}・狙撃 300m ${pc(Z3.by(8))}・等倍 200m ${pc(R[200].by(8))}`);
    check('のぞいている間は、像の外（17° 横）の相手には、ほとんど気づかない: 2 秒までに敵と分かる人は、像の中の 1/4 まで', out.by(2) <= Z.by(2) / 4 && Z.by(2) > 0.5, `像の中 ${pc(Z.by(2))}・像の外 ${pc(out.by(2))}`);
  });
  await attempt('姿勢・向き・見えている時間', () => {
    const C = run(100, { mv: 'しゃがみ' }), P = run(100, { mv: '伏せ' }), W = run(100, { off: 0.95 }), E = [0.5, 1, 4].map(t => run(100, { sec: t, show: () => true })), E4 = run(100, { sec: 5, sight: '4倍', lens: 0 });
    check('100m の等倍: 立っている・しゃがんでいる・伏せている順に、敵と分かるのが遅い', R[100].id < C.id && C.id < P.id, `立ち ${f1(R[100].id)}・しゃがみ ${f1(C.id)}・伏せ ${f1(P.id)}秒`);
    check('100m の等倍: 体の正面にいる相手より、54° 横にいる相手の方が、3 割より長くかかる', W.id > R[100].id * 1.3, `正面 ${f1(R[100].id)}・横 ${f1(W.id)}秒`);
    check('見えている時間が短いと、敵と分からない: 100m の等倍で、0.5 秒・1 秒だけ見えた相手は 0〜5%、4 秒見えた相手は半分より多く。あらかじめ 4 倍でのぞいていれば、1 秒でも半分より多く', E[0].by(0.5) === 0 && E[1].by(1) <= 0.05 && E[2].by(4) > 0.5 && E4.by(1) > 0.5, `等倍 0.5秒 ${pc(E[0].by(0.5))}・1秒 ${pc(E[1].by(1))}・4秒 ${pc(E[2].by(4))}、4倍 1秒 ${pc(E4.by(1))}`);
  });
  await attempt('ばらつきと、同時に撃つ人数', () => {
    const d = R[100].d.map(r => r.id), sp = (qn(d, 0.9) - qn(d, 0.1)) / qn(d); const Q = lanes(100, 16, 4), A = Q.map((q, i) => trial(q, foes.slice(i % 5, i % 5 + 8), { mv: '走', width: 4, sec: 8 })), at = (t) => A.reduce((s, r) => s + r.D.filter(x => x.shot != null && x.shot <= t).length, 0) / A.length;
    check('同じ 100m でも、人によって気づくまでが違う（遅い 1 割と早い 1 割の差が、まん中の値の 6 割より大きい）', sp > 0.6, `早い1割 ${f1(qn(d, 0.1))}・まん中 ${f1(qn(d))}・遅い1割 ${f1(qn(d, 0.9))}秒`);
    check('8 人が同時に、100m 先を走る相手を見た時: 3 秒までに撃つのは、平均 4.5 人まで（前は 7.8 人）。5 秒たっても、全員は撃っていない', Q.length >= 10 && at(3) <= 4.5 && at(5) <= 7, `${Q.length}か所・撃っている人数 2秒 ${at(2).toFixed(1)}・3秒 ${at(3).toFixed(1)}・5秒 ${at(5).toFixed(1)}`);
  });
  await attempt('忘れる・最後に見た所', () => {
    const Q = lanes(100, 24), first = [], again = [], soon = [];
    for (const [i, q] of Q.entries()) { const hide = hideAt(q); if (!hide) continue; const f = [foes[i % 12]], a = trial(q, f, { sec: 14 }).D[0]; if (a.id == null) continue; first.push(a.id); const gone = (s) => { f[0].ai.tgt = null; trial(q, f, { sec: s, keep: true, hide, show: () => false }); f[0].ai.tgt = null; f[0].ai.reactAt = 0; f[0].ai.look = null; f[0].ai.threat = null; }; gone(4); soon.push(trial(q, f, { sec: 8, keep: true }).D[0].id); gone(60); again.push(trial(q, f, { sec: 14, keep: true }).D[0].id); }
    check('一度見た相手が 60 秒隠れて、また出た時: 初めて見た時の 7 割より短くは気づかない（前は 0.1 秒）。4 秒だけ隠れた相手は、初めての半分より早く気づく', first.length >= 18 && qn(again) >= qn(first) * 0.7 && qn(soon) < qn(first) * 0.5, `${first.length}か所・初めて ${f1(qn(first))}秒・60秒後 ${f1(qn(again))}秒・4秒後 ${f1(qn(soon))}秒`);
    // 見えなくなってから横へ 25m 動いた相手: ボットの銃の向きは、今の本当の所ではなく、最後に見た所の方
    let now = 0, last = 0, n = 0, lost = 0; for (const [i, q] of lanes(70, 40).entries()) { const f = foes[i % 12], hide = hideAt(q); if (!hide) continue; lost++; fresh(f); let gone = null, P0 = null; trial(q, [f], { sec: 9, hide, show: (k) => { if (gone == null && f.ai.tgt === me.id && (f.stats.sh || 0) > 0 && k > 90) { gone = k; P0 = [q.x1, q.z1]; } return gone == null; }, each: (k) => { if (gone == null || k < gone + 60 || k > gone + 200 || f.ai.tgt == null) return; const a = Math.abs(da(Math.atan2(P0[0] - f.x, P0[1] - f.z), f.yaw)), b = Math.abs(da(Math.atan2(me.x - f.x, me.z - f.z), f.yaw)); n++; if (a < 0.2) last++; if (b < 0.2) now++; } }); }
    check('撃ち合っていた相手が見えなくなって、別の所へ移った: 1〜3 秒後、銃は最後に見た所（±11°）を向いていて、今の本当の所は向いていない', n > 300 && last / n > 0.9 && now / n < 0.05, `${lost}か所・${n}こま・最後に見た所 ${pc(last / n)}・本当の所 ${pc(now / n)}`);
  });
  await attempt('知らせ', () => {
    const q = lanes(100, 1)[0], a = foes[0], [same, far, near] = pals.slice(0, 3), at = (b, d, sq) => { put(b, q.x - q.ux * d, q.z - q.uz * d); b.squad = sq; b.alive = true; }; let err = [], dir = [], t1 = [], lost = 0, early = 0;
    for (let k = 0; k < 40; k++) { S.t += 600; for (const I of S.m.intel) I.clear(); put(a, q.x, q.z); a.squad = 1; at(same, 90, 1); at(far, 60, 2); at(near, 20, 3); const b = { id: me.id, x: q.x1, z: q.z1, y: top(q.x1, q.z1) }, t0 = S.t; tell(S, a, b); const get = (c) => { const p = S.m.intel[a.team].get(me.id); return p ? heardBy(S, c, p) : null; }; if (get(same) || get(near)) early++; let t = null; for (let i = 0; i < 180; i++) { S.t++; if (get(far)) lost++; if (t == null && get(same) && get(near)) t = (S.t - t0) / 60; } t1.push(t ?? 99); const p = get(same); if (p) { err.push(Math.hypot(p.x - b.x, p.z - b.z)); dir.push(Math.abs(da(Math.atan2(p.x - a.x, p.z - a.z), Math.atan2(b.x - a.x, b.z - a.z)))); } }
    for (const b of [same, far, near]) { b.alive = false; b.dead = true; }
    check('100m 先の敵の知らせ: その瞬間には伝わらず、0.5〜2 秒で同じ分隊（離れていても）と、そばの味方へ届く。60m 離れたほかの分隊には届かない。伝わるのは、おおよその向き（±15° まで）と距離で、ちょうどの場所ではない', early === 0 && lost === 0 && t1.every(t => t >= 0.5 && t <= 2) && err.filter(e => e > 3).length >= 32 && dir.every(v => v < 0.27), `届くまで ${f1(Math.min(...t1))}〜${f1(Math.max(...t1))}秒・場所のずれ まん中 ${f1(qn(err))}m・向きのずれ 最大 ${(Math.max(...dir) * 57.3).toFixed(0)}°・早すぎた ${early}・届きすぎた ${lost}`);
    // 背中の向こうの銃声（線は通っている）: まず振り向き、目に入ってから敵と分かる
    let ids = 0, turned = 0, n = 0; for (const [i, l] of lanes(75, 16).entries()) { const f = foes[i % 12], r = trial(l, [f], { sec: 4, off: Math.PI * 0.9, each: (k, F, m) => { m.fireK = k > 10 && k % 20 < 4 ? 1 : 0; if (k === 130) { n++; if (Math.abs(da(Math.atan2(m.x - f.x, m.z - f.z), f.yaw)) < 1.05) turned++; } } }).D[0]; if (r.id != null && r.ang > 1.25) ids++; }
    check('背中の向こう 75m の銃声: 2 秒までに、8 割より多くが、そちらへ振り向く。視野に入る前に、敵と分かることはない（前は、向いていなくても音だけで正確に見つけた）', n >= 14 && turned / n > 0.8 && ids === 0, `${n}回・振り向いた ${turned}・見る前に分かった ${ids}`);
  });
  await attempt('狙い', () => {
    const A = Object.fromEntries(['止', '歩', '走', '曲', '跳'].map(k => [k, k === '止' ? run(100, { mv: k }, 72) : run(100, { mv: k }, 72)])), t = (k) => `${k} ${pc(A[k].rate)}（${A[k].h}/${A[k].sh}）`;
    check('100m の等倍の当たる割合: 止まっている → 歩く → 走る → 走って跳ぶ の順に下がり、走ると止まりの 7 割まで、跳ぶと 4 割まで。走りながら向きを変えても、走るだけより上がらない。どれも 0% ではない（前は 7.3・6.8・8.5・8.2% で、動いても下がらなかった）', A.歩.rate < A.止.rate && A.走.rate < A.止.rate * 0.7 && A.曲.rate < A.走.rate * 1.1 && A.跳.rate < A.止.rate * 0.4 && Object.values(A).every(r => r.h > 0), ['止', '歩', '走', '曲', '跳'].map(t).join('・'));
    check('100m で、1 人のボットに 20 秒撃たれて倒れる割合: 走って跳んでいれば 3 割まで（前は 7 割）', A.跳.kills / A.跳.n <= 0.3, `止まり ${A.止.kills}/${A.止.n}・走る ${A.走.kills}/${A.走.n}・跳ぶ ${A.跳.kills}/${A.跳.n}`);
    const S2 = [100, 200, 300].map(L => run(L, { sight: '狙撃', lens: 0 }, 108)), M = [100, 200, 300].map(L => run(L, { sight: '狙撃', lens: 0, mv: '走' }, 36 * L / 100)), J = [100, 200].map(L => run(L, { sight: '狙撃', lens: 0, mv: '跳' }, 72)), old = [0.0655, 0.0566, 0.0274], all3 = S2.reduce((n, r) => n + r.h, 0) / S2.reduce((n, r, i) => n + r.on * old[i], 0); // 前: 同じ場面を 180 回ずつ
    check('条件のそろった偵察（狙撃スコープであらかじめのぞいている・相手は止まっている）は危険なまま: 1 秒の当たりが、100・200・300m を合わせて前の 8 割より多く、どの距離でも前の半分より多い。走る・跳ぶ相手にも 0 ではない', all3 > 0.8 && S2.every((r, i) => r.hps > old[i] * 0.5) && M.every(r => r.h > 0) && J.every(r => r.h > 0), `合わせて前の ${pc(all3)}・` + [100, 200, 300].map((L, i) => `${L}m 止まり ${S2[i].hps.toFixed(3)}（前 ${old[i].toFixed(3)}）・走る ${M[i].hps.toFixed(3)}`).join('、') + `・跳ぶ ${J.map(r => r.h + '/' + r.sh).join('・')}`);
    const Z = run(100, { sight: '4倍', lens: 0 }), iv = (r) => qn(r.d.flatMap(x => x.iv.slice(1).map((v, i) => v - x.iv[i])).filter(v => v < 3)), N = run(20, { sight: '4倍', sec: 12 });
    check('単発の銃: 100m では、反動がおさまって狙い直してから次を撃つ（撃つ間のまん中の値が 0.45 秒より長い。前は 0.2 秒）。20m では前のまま速く撃つ', iv(Z) > 0.45 && iv(N) < 0.3, `100m ${iv(Z).toFixed(2)}秒・20m ${iv(N).toFixed(2)}秒`);
  });
  await attempt('車の砲', () => {
    const Q = lanes(150, 30).filter(q => vehFits(S, w, 'lav25', q.x, q.z, 0)).slice(0, 12), T = Object.keys(VEH).filter(k => VEH[k].apc), L = []; for (const [i, q] of Q.entries()) { const type = T[i % T.length], f = foes[i % 12]; for (const a of foes) { a.alive = false; a.dead = true; a.veh = null; } S.veh.length = 0; fresh(f); human(); const face = Math.atan2(q.ux, q.uz), v = makeVehicle(S, type, 1, q.x, q.z, face, w); Object.assign(v, { prot: 0, noB: 1e12 }); v.seats[0] = f.id; f.veh = { id: v.id, seat: 0 }; f.yaw = face; let id = null; for (let k = 0; k < 360 && id == null; k++) { Object.assign(v, { x: q.x, z: q.z, spd: 0, vx: 0, vz: 0, hp: v.hp0 }); put(me, q.x1, q.z1); me.hp = 1e6; step(G, { [me.id]: idle(me) }); S.m.respawn.length = 0; if (f.ai.tgt === me.id) id = k / 60; } f.veh = null; L.push(id); } S.veh.length = 0;
    check('装甲車の砲（照準をのぞける席）は、150m の歩兵に、まん中の値で 1.5 秒までに気づく（席の照準の倍率で見ている。前 0.8 秒ほどから遅くしない）', L.length >= 8 && qn(L) <= 1.5, `${L.length}回・${L.map(f1).join('・')}秒`);
  });
  await attempt('試合の中', () => {
    const rows = []; for (const [sd, swap] of [[5, false], [5, true], [11, false]]) { const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: sd, roster: [] }); if (swap) mk().w.areas.medium.hq.reverse(); const g = mk(), Z = g.S, fired = new Map(), sim = [0, 0, 0]; let naked = 0, shots = 0, down = 0, mem = 0, memT = 0;
      for (let i = 0; i < 60 * 240 && !Z.m.over; i++) { for (const e of step(g, {})) { if (e.e === 'down') { down++; fired.delete(e.id); } if (e.e !== 'shot') continue; const a = Z.byId[e.id], b = a && a.ai && !a.veh && a.ai.tgt != null ? Z.byId[a.ai.tgt] : null; if (!b) continue; const d = Math.hypot(b.x - a.x, b.z - a.z); shots++; if (d > 200 && zoomOf(curWeapon(a)) < 1.9 && !b.veh) naked++; if (d > 100) (fired.get(b.id) || fired.set(b.id, new Map()).get(b.id)).set(a.id, Z.t); }
        if (i % 6 === 0) { for (const M of fired.values()) { for (const [by, t] of M) if (Z.t - t > 60) M.delete(by); const n = M.size; if (n) { sim[0]++; if (n >= 2) sim[1]++; if (n >= 4) sim[2]++; } } for (const a of Z.actors) { const A = a.ai; if (!A || !a.alive || a.down || a.veh || A.tgt == null || !A.tgtPos || Z.t - (A.seenT ?? -1e9) < 30) continue; const b = Z.byId[A.tgt]; if (b && b.alive && (b.spd || 0) > 1) { mem++; if (Math.hypot(A.tgtPos[0] - b.x, A.tgtPos[2] - b.z) < 0.5) memT++; } } } }
      if (swap) mk().w.areas.medium.hq.reverse(); rows.push({ sd, swap, naked, shots, down, sim, mem, memT }); }
    const s = (k) => rows.reduce((n, r) => n + r[k], 0), s2 = (k) => rows.reduce((n, r) => n + r.sim[k], 0);
    check('64 人の試合 3 つ（4 分ずつ・東西の入れ替えも）: 等倍で 200m より先の歩兵を撃つ弾は 1% まで。100m より遠くから、4 人以上に同時に撃たれている場面は、遠くから撃たれている場面の 1 割まで', s('naked') / s('shots') <= 0.01 && s2(2) / Math.max(1, s2(0)) <= 0.1 && s('down') > 30, `弾 ${s('shots')}・等倍で 200m より先 ${s('naked')}（${pc(s('naked') / s('shots'))}）・遠くから撃たれている ${s2(0)}回のうち 2 人以上 ${pc(s2(1) / Math.max(1, s2(0)))}・4 人以上 ${pc(s2(2) / Math.max(1, s2(0)))}・倒れた ${s('down')}`);
    check('同じ試合: 見えなくなって動いている敵の、今の本当の所（0.5m まで）を知っているのは、25% まで（前は 32〜50%。最後に見た所にたまたまいる分は残る）', s('mem') > 300 && s('memT') / s('mem') <= 0.25, `${s('mem')}回のうち ${pc(s('memT') / s('mem'))}`);
  });
  return done();
}
