// 作業14: ボットも、人と同じ強さで投げる（角度で届かせる。どの角度でも届かなければ投げない）。弾倉と拳銃で、撃たないまま止まらない。
//  ボルト・ポンプの銃は、弾を送っている間にやめても、銃が戻れば撃てる（人もボットも）
//   node tests/stage4.mjs 14
// 期待値は、本人の答え（12-26 14:57）から: 人と同じ強さ・届かなければ投げない・自分も味方も巻き込まない・今より 5 発より多く入っている予備がある時だけ込め直す・拳銃が空なら敵が見えていても主の銃へ戻す（実装の定数は読まない）。
//  人の投げる強さと、届く所は、この試験の中で、人の操作で投げて測る
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory, ammoCount } from '../../src/engine/actor.js';
import { classLoadout, classGuns, CLASSES } from '../../src/war/classes.js';
import { WEAPONS } from '../../src/engine/data/weapons.js';
import { heightAt, groundAt, los, pushOut } from '../../src/war/world.js';
import * as N from '../../src/engine/nades.js';
import { park } from '../lib/park.mjs';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const _t = [0, 0, 0], sec = (n) => +(n / 60).toFixed(2), f1 = (v) => (v == null ? '-' : v.toFixed(1)), DEG = Math.PI / 180;

function arena(size = 'medium') {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 6 }), { S, w } = G; park(G); step(G, {});
  const AI = new Map(); S.actors.forEach((a, i) => { AI.set(a.id, [a.ai, a.pid]); a.ai = null; a.pid = 100 + i; });
  const full = (a) => Object.assign(a, { hp: 100, maxHp: 100, alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, bleed: 0, stun: 0, flinch: 0, supp: 0, deaf: 0, spawnProt: 0, hqProt: 0, act: null, vault: null, oob: 0, pitch: 0, st: 0, stance: 0, stateT: 0 });
  const put = (a, x, z, yaw, y = heightAt(w, x, z)) => { Object.assign(a, { x, z, y, vx: 0, vz: 0, vy: 0, air: false, swim: false, _capT: -1, _eyeAT: null }); if (yaw != null) a.yaw = yaw; }; // 目の位置の控えも消す（前の場所の目のまま投げないように）
  const go = (n, each, inp = {}) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive && !a.ai) I[a.id] = idle(a, inp[a.id] ? inp[a.id](i) : {}); for (const e of step(G, I)) { e.at = i; L.push(e); } } return L; };
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); Object.assign(a.ws, { slot: 0, next: -1, st: 'ready', t: 0, gear: null, so: 0, cs: null, lt: 0, longTrig: false, cook: null }); };
  const only = (...K) => { for (const q of S.actors) if (!K.includes(q)) { q.alive = false; q.dead = true; } S.m.respawn.length = 0; };
  const wake = (a) => { [a.ai, a.pid] = AI.get(a.id); Object.assign(a.ai, { seen: {}, tgt: null, tgtPos: null, tgtId: null, seenT: undefined, reactAt: 0, cov: null, peek: null, hold: null, flank: null, clearing: null, path: null, pathTo: null, esc: null, prog: null, mv: null, nadeT: 0, nadeOk: null, nadeS: null, nadeRe: 0, nadeUse: undefined, smokePlan: null, smokeT: 1e9, suppT: 0, reviving: null, noRev: null, rpgUntil: 0, look: null, req: null, drv: null, board: null, blkT: undefined, selT: 0 }); for (const I of S.m.intel || []) I.clear(); };
  const sleep = (a) => { a.ai = null; a.pid = 100 + a.id; };
  const clear = () => { S.nades.length = 0; S.bullets.length = 0; S.blasts.length = 0; S.clouds.length = 0; S.m.respawn.length = 0; S.veh.length = 0; for (const a of S.actors) a.veh = null; };
  clear(); return { G, S, w, m: S.m, put, go, cls, full, only, wake, sleep, clear, R: w.areas[size].rect };
}
const far = (X, x, z) => X.m.hq.every(h => Math.hypot(h[0] - x, h[1] - z) >= 190), inR = (X, x, z, k = 30) => x > X.R[0] + k && x < X.R[2] - k && z > X.R[1] + k && z < X.R[3] - k;
const clearAt = (X, x, z, r = 0.5) => { const { w } = X, y = heightAt(w, x, z); if (!inR(X, x, z) || !far(X, x, z) || w.waterAt(x, z) != null) return false; pushOut(w, x, z, y + 0.4, y + 3, r, _t); return !_t[2]; };
function lane(X, x, z, k, len, fl) {
  const { w } = X, y = heightAt(w, x, z), ux = Math.sin(k), uz = Math.cos(k);
  for (let r = 0; r <= len + 5; r += 1.5) for (const q of [-2, 0, 2]) { const px = x + ux * r + uz * q, pz = z + uz * r - ux * q; if (!clearAt(X, px, pz, 0.6) || Math.abs(heightAt(w, px, pz) - y) > fl) return null; }
  for (const h of [1.6, 4, 9]) if (!los(w, x, y + h, z, x + ux * len, heightAt(w, x + ux * len, z + uz * len) + h, z + uz * len)) return null;
  return { x, z, y, ux, uz };
}
// 投げ始めの速さ（向きと、上向きの足し 1.2m/s を除いた強さ）。投げた瞬間の投げ物から逆算する
const speedOf = (n, a) => { const vx = n.vx - a.vx * 0.5, vz = n.vz - a.vz * 0.5; return Math.hypot(vx, vz) / Math.cos(a.pitch + 0.12); };

export default async function () {
  const { check, attempt, done } = suite('14', 'ボットの投げ方を人と同じに・弾倉と拳銃で止まらない');
  const X = arena(), { S, w } = X, T0 = S.actors.filter(a => a.team === 0), A = T0[0], C = T0[1], B = S.actors.find(a => a.team === 1);
  const find = (n, len, fl, gap = 60) => { const L = [], { R } = X; for (let z = R[1] + 35; z < R[3] - 35 && L.length < n; z += 9) for (let x = R[0] + 35; x < R[2] - 35 && L.length < n; x += 9) { if (L.some(q => Math.hypot(q.x - x, q.z - z) < gap)) continue; for (let k = 0; k < 8; k++) { const q = lane(X, x, z, k * Math.PI / 4, len, fl); if (q) { L.push(q); break; } } } return L; };
  const flat = find(3, 44, 0.5);
  // 人の操作で投げる: 上投げのボタンを押して離す。返す物: 投げ始めの速さ・止まった所まで
  const human = (s, type, pitch) => { X.clear(); X.only(A); X.full(A); X.cls(A, 'assault'); X.sleep(A); X.put(A, s.x, s.z, Math.atan2(s.ux, s.uz), s.y); if (!A.inv.gear.some(g => g.id === type)) A.inv.gear.push({ id: type, n: 1, n0: 1 }); let v = null, end = null; X.go(60 * 8, (i) => { X.put(A, s.x, s.z, Math.atan2(s.ux, s.uz), s.y); A.pitch = pitch; A.hp = 100; }, { [A.id]: (i) => ({ yaw: Math.atan2(s.ux, s.uz), pitch, act: i === 0 ? [{ a: 'gear', id: type }] : null, fire: i > 60 && i < 66 }) }).forEach(e => { if (e.e === 'throw' && e.id === A.id) v = e.n; if (e.e === 'nade' && e.type === type && !end) end = e; }); return end ? Math.hypot(end.x - s.x, end.z - s.z) : null; };
  // ボットに投げさせる: 見失った敵が (bx, bz) にいる。返す物: 投げたか・狙いとの差・自分との距離
  const bot = (s, bx, bz, o = {}) => { X.clear(); X.cls(A, 'assault'); X.only(A); X.full(A); X.wake(A); A.inv.gear.forEach(g => { if (g.id === 'smoke') g.n = 0; }); X.full(B); const by = o.by ?? heightAt(w, bx, bz); let thrown = null, boom = null, near = null, stun = 0, sp = null, top = 0, back = false; if (o.mate) { X.full(C); X.cls(C, 'assault'); X.sleep(C); }
    X.go(60 * 16, (i) => { Object.assign(A.ai, { tgt: null, tgtPos: [bx, by, bz], tgtId: B.id, seenT: S.t - 120, flank: null }); X.put(B, X.R[0] + 5, X.R[1] + 5); X.full(B); if (thrown == null) X.put(A, s.x, s.z, i === 0 ? Math.atan2(bx - s.x, bz - s.z) : null, s.y); if (o.mate) { stun = Math.max(stun, C.stun || 0); X.full(C); X.put(C, ...o.mate); } A.hp = 100; A.supp = 0; for (const n of S.nades) if (n.by === A.id && n.type === 'frag') { if (sp == null) { thrown = i; sp = 1; } top = Math.max(top, n.y - s.y); } })
      .forEach(e => { if (e.e === 'nade' && e.type === 'frag' && e.by === A.id && !boom) { boom = e; near = Math.hypot(e.x - s.x, e.z - s.z); } });
    X.sleep(A); return { thrown: thrown != null, miss: boom ? Math.hypot(boom.x - bx, boom.z - bz) : null, near, stun, top, slot: A.ws.slot }; };

  // ---- 1. 人と同じ強さ
  let reach = 0;
  await attempt('人と同じ強さ', () => {
    const s = flat[0], F = []; for (let p = 10; p <= 55; p += 5) F.push([p, human(s, 'frag', p * DEG)]); reach = Math.max(...F.map(q => q[1] ?? 0));
    const D = [Math.floor(reach) - 1, Math.floor(reach) - 4, Math.ceil(reach) + 5, Math.ceil(reach) + 7], Q = flat.flatMap(s => D.map(d => ({ d, ...bot(s, s.x + s.ux * d, s.z + s.uz * d) })));
    const inn = Q.filter(q => q.d < reach), out = Q.filter(q => q.d > reach);
    check('人が全部の角度で投げて、いちばん遠くへ届く所を測る。ボットは、その 1〜4m 手前の敵へは投げて 2m までに落とし、5〜7m 先の敵へは投げない', flat.length === 3 && reach > 25 && reach < 36 && inn.every(q => q.thrown && q.miss <= 2) && out.every(q => !q.thrown && q.slot === 0), `人のいちばん遠い所 ${f1(reach)}m（上へ ${F.find(q => q[1] === reach)[0]}°）。手前 ${inn.length}回: 差は ${f1(Math.max(...inn.map(q => q.miss ?? 99)))}m まで。先 ${out.length}回: 投げた ${out.filter(q => q.thrown).length}`);
  });

  // ---- 2. 壁を越える・どの角度でも届かなければ投げない
  // 人が 3° ずつ全部の角度で投げた時の、狙った所からの外れのいちばん小さい値（自分から 9m より近い所・高さが 2m より違う所は数えない）
  const byHand = (s, bx, bz) => { X.clear(); X.only(A); X.full(A); X.cls(A, 'assault'); X.sleep(A); X.go(2, () => X.put(A, s.x, s.z, 0, s.y)); X.put(A, s.x, s.z, 0, s.y); let best = 99; const yaw = Math.atan2(bx - s.x, bz - s.z), by = heightAt(w, bx, bz); for (let p = -40; p <= 78; p += 3) { const e = N.nadeLand(S, w, A, 'frag', yaw, p * DEG, 0.75); if (Math.abs(e.y - by) <= 2 && Math.hypot(e.x - s.x, e.z - s.z) >= 9.2) best = Math.min(best, Math.hypot(e.x - bx, e.z - bz)); } return best; };
  await attempt('壁の向こう', () => {
    const W = []; for (const b of w.boxes) { if (W.length >= 10) break; if (!b || !b.alive || b.y1 - b.y0 < 2.4 || !far(X, b.x0, b.z0)) continue; const tx = b.x1 - b.x0, tz = b.z1 - b.z0; if (Math.max(tx, tz) < 4 || Math.min(tx, tz) > 1) continue; const nx = tx < tz ? 1 : 0, nz = 1 - nx, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, k = Math.min(tx, tz) / 2;
      for (const sg of [1, -1]) { const g = 6 + (W.length % 5) * 2, x = cx + nx * sg * (k + g), z = cz + nz * sg * (k + g), bx = cx - nx * sg * (k + 6), bz = cz - nz * sg * (k + 6); if (W.some(q => Math.hypot(q.x - x, q.z - z) < 12) || !clearAt(X, x, z) || !clearAt(X, bx, bz) || Math.abs(heightAt(w, x, z) - b.y0) > 0.6 || Math.abs(heightAt(w, bx, bz) - b.y0) > 0.6) continue; const y = heightAt(w, x, z); if (los(w, x, y + 1.6, z, bx, y + 1.6, bz)) continue; W.push({ x, z, y, bx, bz, g }); break; } }
    const Q = W.map(s => ({ g: s.g, best: byHand(s, s.bx, s.bz), ...bot(s, s.bx, s.bz) })), T = Q.filter(q => q.thrown), can = Q.filter(q => q.best <= 2), cant = Q.filter(q => q.best > 5);
    check('見通しをふさぐ壁の 6〜14m 手前から、壁の 6m 向こうの敵へ: 人がどれかの角度で届かせられる所では、壁を越えて投げ、狙った所から 3.5m までに落とす。どの角度でも届かない所では投げず、手に銃がある', W.length >= 6 && can.length >= 3 && cant.length >= 1 && can.every(q => q.thrown) && cant.every(q => !q.thrown) && T.every(q => q.miss != null && q.miss <= 3.5 && q.near > 8) && Q.every(q => q.slot === 0), `${W.length} か所・届かせられる ${can.length}（投げた ${can.filter(q => q.thrown).length}）・届かない ${cant.length}（投げた ${cant.filter(q => q.thrown).length}）・差は ${f1(Math.max(0, ...T.map(q => q.miss ?? 99)))}m まで・いちばん高い所 ${f1(Math.max(0, ...T.map(q => q.top)))}m`);
  });
  await attempt('ばらばらの場所', () => {
    // ばらばらの場所: 人が 3° ずつ全部の角度で投げて届く所と、ボットが投げるかどうかが合う
    let s = 4242; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, L = [], { R } = X; let tried = 0;
    while (L.length < 70 && tried++ < 6000) { const x = R[0] + 40 + rnd() * (R[2] - R[0] - 80), z = R[1] + 40 + rnd() * (R[3] - R[1] - 80), k = rnd() * 6.283, d = 9 + rnd() * 27, bx = x + Math.sin(k) * d, bz = z + Math.cos(k) * d; if (!clearAt(X, x, z) || !clearAt(X, bx, bz) || !w.blds.some(q => Math.hypot(Math.max(q.rect[0] - x, 0, x - q.rect[2]), Math.max(q.rect[1] - z, 0, z - q.rect[3])) < 25)) continue; L.push({ x, z, y: heightAt(w, x, z), bx, bz, d }); }
    const O = L.map(s => ({ ...bot(s, s.bx, s.bz), best: byHand(s, s.bx, s.bz), d: s.d }));
    const can = O.filter(q => q.best <= 2), cant = O.filter(q => q.best > 5), th = O.filter(q => q.thrown);
    check('建物のそばの、ばらばらの 70 か所: 人がどの角度で投げても 5m までに届かない敵へは、投げない。人が 2m までに届かせられる敵へは、9 割より多く投げる。投げた物は、みな 3.5m までに落ちる', O.length === 70 && cant.length >= 5 && can.length >= 20 && cant.every(q => !q.thrown) && can.filter(q => q.thrown).length / can.length > 0.9 && th.every(q => q.miss != null && q.miss <= 3.5 && q.near > 8), `届かせられる ${can.length}・うち投げた ${can.filter(q => q.thrown).length}。どの角度でも届かない ${cant.length}・うち投げた ${cant.filter(q => q.thrown).length}。投げた ${th.length} の差は ${f1(Math.max(...th.map(q => q.miss ?? 99)))}m まで（まん中 ${f1(th.map(q => q.miss ?? 99).sort((a, b) => a - b)[th.length >> 1])}m）`);
  });

  // ---- 3. 味方: 狙う所からは 8m より離れているが、落ちる所の 8m の中にいる時
  await attempt('味方', () => {
    const d = Math.ceil(reach) + 2, Q = flat.map(s => ({ a: bot(s, s.x + s.ux * d, s.z + s.uz * d), b: bot(s, s.x + s.ux * d, s.z + s.uz * d, { mate: [s.x + s.ux * (d - 9), s.z + s.uz * (d - 9), 0] }), c: bot(s, s.x + s.ux * d, s.z + s.uz * d, { mate: [s.x + s.ux * (d - 14), s.z + s.uz * (d - 14), 0] }) }));
    check(`人の届く所より少し先（${d}m）の敵へ投げると、少し手前に落ちる。落ちる所の 8m の中に味方がいたら投げない（狙う所からは 9m）。14m 手前の味方なら投げて、ひるまない`, Q.length === 3 && Q.every(q => q.a.thrown && !q.b.thrown && q.b.stun === 0 && q.c.thrown && q.c.stun === 0), Q.map(q => `味方なし ${q.a.thrown ? '投げる（差 ' + f1(q.a.miss) + 'm）' : '投げない'}・9m ${q.b.thrown ? '投げる' : '投げない'}・14m ${q.c.thrown ? '投げる' : '投げない'}`).join('／'));
  });

  // ---- 4. 弾倉
  const load = (a, mag, mags, ch = 0) => { const wi = a.inv.w[0]; wi.mag = mag; wi.ch = ch; wi.mags = [...mags]; return wi; };
  await attempt('弾倉', () => {
    const s = flat[1], rel = (mag, mags, o = {}) => { X.clear(); X.cls(A, 'assault'); X.cls(B, 'assault'); X.only(A, B); X.full(A); X.full(B); X.wake(A); X.sleep(B); A.inv.gear.length = 0; const wi = load(A, mag - (mag > 0 ? 1 : 0), mags, mag > 0 ? 1 : 0); Object.assign(A.inv.w[1], { mag: 0, ch: 0, mags: [] }); let n = 0, shots = 0, first = null, was = false; const bt = [s.x + s.ux * 40, s.z + s.uz * 40];
      X.go(60 * (o.secs || 12), (i) => { X.full(B); X.put(B, ...(o.see ? bt : [X.R[0] + 5, X.R[1] + 5]), Math.atan2(-s.ux, -s.uz)); X.put(A, s.x, s.z, i ? null : Math.atan2(s.ux, s.uz), s.y); A.hp = 100; if (o.see) { if (i === 0) Object.assign(A.ai, { tgt: B.id, tgtPos: [bt[0], heightAt(w, ...bt), bt[1]], tgtId: B.id, seenT: S.t, reactAt: S.t }); A.ai.cov = { x: s.x, z: s.z, y: A.y, win: true, n: [s.ux, s.uz], key: 'test' }; } const on = A.ws.st === 'reload'; if (on && !was) n++; was = on; }).forEach(e => { if (e.e === 'shot' && e.id === A.id) { shots++; if (first == null) first = e.at; } });
      X.sleep(A); return { n, shots, first, mag: wi.mag + wi.ch, mags: wi.mags }; };
    // 弾倉に 10 発（薬室の 1 発と合わせて 11 発）
    const T = [[11, [11, 3], 0, '使いかけどうし'], [11, [15], 0, '5 発多い'], [11, [16], 1, '6 発多い'], [11, [30, 11], 1, '満ちた予備'], [0, [3], 1, '空で、3 発の予備']].map(([m, L, want, name]) => ({ name, want, ...rel(m, L) }));
    check('敵がいない時、30 発の弾倉に 10 発: 今より 5 発より多く入っている予備がある時だけ、1 回込め直す。空なら、3 発の予備でも込める', T.every(q => q.n === q.want), T.map(q => `${q.name}: ${q.n}回（終わりに ${q.mag} 発）`).join('、'));
    const E = rel(11, [11, 3], { see: true, secs: 20 });
    check('遮蔽物で隠れたり撃ったりしている時（銃に 11 発・予備 11 発と 3 発・40m 先に敵）: 3 秒までに撃ち始め、撃ち切ってから込め直す（20 秒で、込め直しは 2 回まで。持っている 25 発の 8 割より多く撃つ）', E.first != null && E.first <= 180 && E.n <= 2 && E.shots >= 20, `始めて撃った ${E.first == null ? 'なし' : sec(E.first) + '秒'}・撃った ${E.shots}発・込め直し ${E.n}回`);
  });

  // ---- 5. 拳銃が空の時
  await attempt('拳銃', () => {
    const s = flat[2], Q = [25, 40].map(d => { X.clear(); X.cls(A, 'assault'); X.cls(B, 'assault'); X.only(A, B); X.full(A); X.full(B); X.wake(A); X.sleep(B); A.inv.gear.length = 0; load(A, 0, [30, 30, 30]); Object.assign(A.inv.w[1], { mag: 0, ch: 0, mags: [] }); A.ws.slot = 1; let main = null, shot = null; const bt = [s.x + s.ux * d, s.z + s.uz * d];
      X.go(60 * 15, (i) => { if (i === 0) Object.assign(A.ai, { tgt: B.id, tgtPos: [bt[0], heightAt(w, ...bt), bt[1]], tgtId: B.id, seenT: S.t, reactAt: S.t }); X.full(B); X.put(B, ...bt, Math.atan2(-s.ux, -s.uz)); X.put(A, s.x, s.z, i ? null : Math.atan2(s.ux, s.uz), s.y); A.hp = 100; A.supp = 0; if (main == null && A.ws.slot === 0) main = i; }).forEach(e => { if (e.e === 'shot' && e.id === A.id && shot == null) shot = e.at; }); X.sleep(A); return { d, main, shot }; });
    check('拳銃が空で、主の銃に弾がある時: 敵が見えていても（25m・40m）、1 秒までに主の銃へ替え、込め直して、5 秒までに撃ち始める', Q.every(q => q.main != null && q.main <= 60 && q.shot != null && q.shot <= 300), Q.map(q => `${q.d}m: 替えた ${q.main == null ? 'なし' : sec(q.main) + '秒'}・撃った ${q.shot == null ? 'なし' : sec(q.shot) + '秒'}`).join('、'));
  });

  // ---- 6. ボルト・ポンプの銃: 次の弾を送っている間にやめても、銃が戻れば送り直して撃てる（人もボットも）
  await attempt('ボルトの途中', () => {
    const s = flat[0], ids = [...new Set(Object.keys(CLASSES).flatMap(c => classGuns(c)))].filter(id => WEAPONS[id].pump), K = [['拳銃へ替えて戻す', (i) => i === 24 ? [{ a: 'switch', slot: 1 }] : i === 84 ? [{ a: 'switch', slot: 0 }] : null], ['近接', (i) => i === 24 ? [{ a: 'melee' }] : null], ['手榴弾を出して戻す', (i) => i === 24 ? [{ a: 'gear', id: 'frag' }] : i === 84 ? [{ a: 'switch', slot: 0 }] : null]], out = [];
    for (const id of ids) for (const [name, act] of K) { X.clear(); X.only(A); X.full(A); X.cls(A, 'recon'); const lo = classLoadout('recon'); A.inv = makeInventory({ ...lo, primary: { id, ammo: WEAPONS[id].ammo[0] } }); if (!A.inv.gear.some(g => g.id === 'frag')) A.inv.gear.push({ id: 'frag', n: 1, n0: 1 }); X.sleep(A); X.put(A, s.x, s.z, 0, s.y); const wi = A.inv.w[0]; let shots = [], dry = 0, back = null;
      // 0.17 秒に 1 発目、0.4 秒にやめる。銃が戻ってから、0.3 秒おきに引き金を引く
      X.go(60 * 5, (i) => { if (back == null && i > 90 && A.ws.slot === 0 && !A.melee && A.ws.st !== 'draw' && A.ws.st !== 'holster') back = i; }, { [A.id]: (i) => ({ yaw: 0, act: act(i), fire: (i >= 10 && i < 13) || (back != null && (i - back) % 18 < 3) }) }).forEach(e => { if (e.id !== A.id) return; if (e.e === 'shot') shots.push(e.at); if (e.e === 'dry') dry++; });
      out.push({ id, got: wi && wi.id, name, dry, next: shots[1] != null && back != null ? shots[1] - back : null, n: shots.length }); }
    check(`ボルト・ポンプで弾を送る銃（${ids.length} 種）を撃ち、次の弾を送り終える前に、拳銃・近接・手榴弾へ替えて戻す（人の操作）: 込め直さずに、1.5 秒までに次の弾を撃てる`, ids.length >= 1 && out.length === ids.length * 3 && out.every(q => q.got === q.id && q.next != null && q.next <= 90 && q.dry === 0), out.map(q => `${q.id}・${q.name} ${q.next == null ? '撃てない' : sec(q.next) + '秒'}`).join('、'));
  });

  // ---- 7. 試合の中（64 人・東西の組を入れ替えた 2 試合）
  await attempt('試合の中', () => {
    const T = [], sp = []; let near = 0, self = 0, hurt = 0, mates = 0, fr = 0, rel = 0, small = 0, empty = 0, eMax = 0, hold = 0, dry = 0; const per = [];
    for (const [seed, swap, mins] of [[13, false, 8], [21, true, 6]]) {
      const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed, roster: [] }); if (swap) mk().w.areas.medium.hq.reverse(); const G = mk(), { S, w } = G, plan = new Map(), live = new Map(), hp = new Map(), R = new Map(), P = new Map(), H = new Map(), n0 = T.length;
      const see = (a) => { const b = a.ai.tgt != null ? S.byId[a.ai.tgt] : null; return !!(b && b.alive && !b.down && S.t - (a.ai.seenT ?? -1e9) < 24); }, rounds = (q) => { if (!q) return 0; const [m, r] = ammoCount(q); return m + r; };
      for (let i = 0; i < 3600 * mins && !S.m.over; i++) {
        for (const a of S.actors) { if (a.ai) plan.set(a.id, [a.ai.tgtPos ? [a.ai.tgtPos[0], a.ai.tgtPos[2]] : null, a.ai.smokePlan ? [a.ai.smokePlan.x, a.ai.smokePlan.z] : null]); hp.set(a.id, [a.hp, a.stun || 0, a.alive]); }
        for (const e of step(G, {})) { const a = e.id != null ? S.byId[e.id] : null;
          if (e.e === 'throw' && a && a.ai && (e.type === 'frag' || e.type === 'smoke')) { const t = plan.get(a.id)[e.type === 'frag' ? 0 : 1], n = S.nades.find(q => q.id === e.n); if (n) sp.push(speedOf(n, a)); if (t) live.set(e.n, { type: e.type, by: a.id, t, veh: S.veh.map(v => [v.id, v.x, v.z]), car: false }); }
          // 投げた後に 0.3m より動いた車のそばで跳ねた（投げる前には見えない）
          if (e.e === 'bounce' && live.has(e.n)) { const f = live.get(e.n); for (const v of S.veh) { const q = f.veh.find(q => q[0] === v.id); if (Math.hypot(v.x - e.x, v.z - e.z) < 6 && (!q || Math.hypot(q[1] - v.x, q[2] - v.z) > 0.3)) f.car = true; } }
          if (e.e === 'dry' && a && a.ai && a.ws.slot < 2 && a.inv.w[a.ws.slot] && a.inv.w[a.ws.slot].mag > 0) dry++;
          if (e.e !== 'nade' || (e.type !== 'frag' && e.type !== 'smoke')) continue; const b = S.byId[e.by]; if (!b || !b.ai) continue;
          for (const [k, f] of live) if (f.by === e.by && f.type === e.type && !S.nades.some(n => n.id === k)) { live.delete(k); T.push({ type: e.type, car: f.car, miss: Math.hypot(e.x - f.t[0], e.z - f.t[1]) }); break; }
          if (e.type !== 'frag') continue; fr++; if (b.alive && Math.hypot(b.x - e.x, b.z - e.z) < 8 && Math.abs(b.y - e.y) < 4) near++;
          for (const q of S.actors) { const p = hp.get(q.id); if (!p || !p[2] || Math.hypot(q.x - e.x, q.y + 0.9 - e.y, q.z - e.z) > 8.2) continue; if (q === b) { if (q.hp < p[0] || !q.alive) self++; } else if (q.team === b.team) { if (q.stun > p[1] + 0.2) mates++; if (q.hp < p[0] - 0.5) hurt++; } } }
        // 撃たないまま止まる形: 得にならない込め直し・空の拳銃・投げ物を持ったまま（後の 2 つは、敵が見えている時）
        for (const a of S.actors) { if (!a.ai) continue; const on = a.alive && !a.down && !a.veh, wi = on && a.ws.slot <= 1 ? a.inv.w[a.ws.slot] : null; let r = R.get(a.id);
          if (wi && a.ws.st === 'reload' && wi.mags && !a.ws.cs) { if (!r) { R.set(a.id, true); rel++; if (ammoCount(wi)[0] > 0 && !(Math.max(0, ...wi.mags) > wi.mag + 5)) small++; } } else if (r) R.delete(a.id);
          const ep = on && a.ws.slot === 1 && rounds(a.inv.w[1]) === 0 && rounds(a.inv.w[0]) > 0 && see(a) ? (P.get(a.id) || 0) + 1 : 0; P.set(a.id, ep); if (ep === 120) empty++; eMax = Math.max(eMax, ep); const h = on && a.ws.slot === 2 && (a.ws.gear === 'frag' || a.ws.gear === 'smoke') && see(a) ? (H.get(a.id) || 0) + 1 : 0; H.set(a.id, h); hold = Math.max(hold, h); }
      }
      if (swap) mk().w.areas.medium.hq.reverse(); const L = T.slice(n0); per.push(`種${seed}${swap ? '・入れ替え' : ''}の${mins}分: 破片 ${L.filter(q => q.type === 'frag').length}・発煙 ${L.filter(q => q.type === 'smoke').length}`); }
    const M = T.filter(q => !q.car).map(q => q.miss).sort((a, b) => a - b), ok = M.filter(v => v <= 5).length, v0 = Math.min(...sp), v1 = Math.max(...sp);
    check('64 人の試合 2 つ: ボットの投げ始めの強さは、みな人と同じ（秒速 15m）。投げた後に動いてきた車に当たった物を除いて、みな狙った所から 5m までに落ちる', T.length >= 12 && M.length / T.length > 0.8 && Math.abs(v0 - 15) < 0.05 && Math.abs(v1 - 15) < 0.05 && ok === M.length, `強さ 秒速 ${v0.toFixed(2)}〜${v1.toFixed(2)}m・${T.length}発（うち動いてきた車に当たった ${T.length - M.length}）。5m まで ${ok}/${M.length}（まん中 ${f1(M[M.length >> 1])}m・いちばん遠い ${f1(M.at(-1))}m）。${per.join('、')}`);
    check('同じ試合: 自分の手榴弾の 8m の中にいる人・傷ついた人・傷ついた味方はいない', fr > 0 && near === 0 && self === 0 && hurt === 0, `破片 ${fr}・8m の中 ${near}・傷ついた ${self}・傷ついた味方 ${hurt}・ひるんだ味方 ${mates}`);
    check('同じ試合: 弾倉を込め直すのは、今より 5 発より多く入っている予備がある時だけ（銃が空の時を除く）。敵が見えているのに、空の拳銃のまま 2 秒・投げ物を持ったまま 2 秒より長く立っていない。弾倉に弾があるのに、引き金を引いて何も起きないことがない', rel > 100 && small === 0 && empty === 0 && eMax <= 120 && hold <= 120 && dry === 0, `込め直し ${rel}回のうち、5 発より多い予備がないのに込め直した ${small}回・空の拳銃 最長 ${sec(eMax)}秒・投げ物 最長 ${sec(hold)}秒・何も起きない ${dry}回`);
  });
  return done();
}
