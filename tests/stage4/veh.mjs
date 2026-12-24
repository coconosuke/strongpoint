// 作業6.10: 乗り物の湧き方（枠・待ち時間・放置・奪う）と、ボットの運転。
//   node tests/stage4.mjs 6.10
// 期待値は STAGE4-RESEARCH-6.10.md の「決めたこと」と、本人の条件（12-24 11:25）から（実装の定数は読まない）
import { suite, sha } from './lib.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import { heightAt } from '../../src/war/world.js';
import { VEH, vehEnter, vehExit, takeVeh, slotSpot, damageVeh, repairVeh, vehFits } from '../../src/war/vehicles.js';
import { slotState, kindView, freeSlot, holdSlot } from '../../src/war/garage.js';
import { vehSpawnOK } from '../../src/engine/modes/war.js';
import { goalOf } from '../../src/war/ai.js';

const N = { medium: { tank: 1, apc: 1, armed: 1, car: 1, quad: 2 }, large: { tank: 1, apc: 1, armed: 1, car: 2, quad: 2 } };
const WAIT = { tank: 360, apc: 240, armed: 120, car: 60, quad: 60 }, IN = 30, OUT = 90, CAP = 180, LENT = 180, BASE = { medium: 130, large: 150 }, BOT = { tank: 60, apc: 60, armed: 20, car: 20, quad: 20 };
const KIND = { humvee: 'car', tigr: 'car', humvee_m2: 'armed', tigr_mg: 'armed', lav25: 'apc', btr82: 'apc', m1: 'tank', t90: 'tank', quad: 'quad' };
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);

// 試合を 1 つ作り、全員を操作できるようにする（ボットの考えは止める）
function arena(size, o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 4, ...o }), { S, w } = G; step(G, {});
  S.actors.forEach((a, i) => { a.ai = null; a.pid = 100 + i; });
  const go = (n, inp = {}, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (inp[a.id] || a.alive) { const q = inp[a.id]; I[a.id] = idle(a, (typeof q === 'function' ? q(i) : q) || {}); } L.push(...step(G, I)); } return L; };
  const put = (a, x, z) => Object.assign(a, { x, z, y: heightAt(w, x, z), vx: 0, vz: 0, vy: 0, air: false });
  const team = (t) => S.actors.filter(a => a.team === t);
  const kill = (a) => { a.alive = false; a.dead = true; a.deployAt = null; S.m.respawn = S.m.respawn.filter(r => r.id !== a.id); S.m.respawn.push({ id: a.id, at: S.t }); };
  // 出撃の画面で場所を選んで DEPLOY を押す（1 こま）
  const press = (a, at) => go(1, { [a.id]: { act: [{ a: 'warDeploy', at }] } });
  const out = (from, r, ang = 0) => { const h = S.m.hq[from], e = S.m.hq[1 - from], b = Math.atan2(e[0] - h[0], e[1] - h[1]) + ang; return [h[0] + Math.sin(b) * r, h[1] + Math.cos(b) * r]; };
  const park = (v, x, z) => { v.x = x; v.z = z; v.y = heightAt(w, x, z); v.wh = null; v.spd = 0; v.lat = 0; v.idleT = 0; };
  const boom = (v) => { const ev = []; v.prot = 0; damageVeh(S, v, 99999, -1, ev, 'c4'); return ev; };
  const all = () => { for (let t = 0; t < 2; t++) for (const g of S.m.gar[t]) takeVeh(S, w, t, g.k, null); };
  const slots = (t, k) => S.m.gar[t].filter(g => g.k === k);
  return { G, S, w, m: S.m, go, put, team, kill, press, out, park, boom, all, slots };
}
// どの時点でも守られる形: 1 台は 1 つの枠まで・枠の車は本当にある・種類ごとの生きている車は両軍の枠の合計まで（extra: 上限の時間が過ぎて増えてよい数）
function sane(S, extra = 0) {
  const use = new Map(); let bad = '';
  for (let t = 0; t < 2; t++) for (const g of S.m.gar[t]) if (g.v != null) { if (use.has(g.v)) bad += `車${g.v}が2つの枠に `; use.set(g.v, g); const v = S.veh.find(q => q.id === g.v); if (!v || v.dead) bad += `枠の車${g.v}がない `; else if (v.team !== t || KIND[v.type] !== g.k) bad += `枠の側か種類が違う `; }
  const n = {}; for (const v of S.veh) if (!v.dead) n[KIND[v.type]] = (n[KIND[v.type]] || 0) + 1;
  for (const [k, c] of Object.entries(n)) { const max = S.m.gar[0].concat(S.m.gar[1]).filter(g => g.k === k).length; if (c > max + extra) bad += `${k}が${c}台（枠は合計${max}） `; }
  for (const v of S.veh) if (!v.dead && !use.has(v.id) && !S.m.gar[0].concat(S.m.gar[1]).some(g => g.owe === v.id) && !extra) bad += `車${v.id}がどの枠にも数えられていない `;
  return bad;
}

export default async function () {
  const { check, attempt, done } = suite('6.10', '乗り物の枠・待ち・放置・奪う・ボットの運転');

  await attempt('枠', () => {
    for (const size of ['medium', 'large']) {
      const X = arena(size, { per: 6 }), { S, m, go, team, kill, press } = X, name = size === 'medium' ? '64人' : '128人';
      const cnt = [0, 1].map(t => Object.keys(N[size]).every(k => X.slots(t, k).length === N[size][k]) && m.gar[t].length === Object.values(N[size]).reduce((a, b) => a + b, 0));
      check(`${name}: 始まった時、乗り物は 1 台もない。枠の数は決めたとおり（両軍とも ${m.gar[0].length}）`, S.veh.length === 0 && cnt[0] && cnt[1]);
      go(60 * 100); check(`${name}: だれも選ばなければ、いつまでも現れない（100 秒）`, S.veh.length === 0);
      // 全部の種類を、ひとりずつ選んで出る
      for (const t of [0, 1]) {
        const P = team(t), h = m.hq[t], got = []; let i = 0;
        for (const [k, n] of Object.entries(N[size])) for (let c = 0; c < n && i < P.length; c++, i++) { const a = P[i]; kill(a); press(a, 'gar:' + k); go(8); got.push([k, a.veh && a.veh.seat, a.veh && KIND[S.veh.find(v => v.id === a.veh.id).type]]); }
        const V = S.veh.filter(v => v.team === t), R = m.rect;
        const far = V.map(v => Math.hypot(v.x - h[0], v.z - h[1])), clear = V.every(v => V.every(u => u === v || Math.hypot(u.x - v.x, u.z - v.z) > (VEH[u.type].L + VEH[v.type].L) / 2 - 1.5 || Math.abs(u.z - v.z) > 3.5));
        check(`${name}・${t ? '東' : '西'}: 選んだ種類の運転席に乗って出る。場所は本陣の後ろの置き場（戦場の中・${Math.round(Math.min(...far))}〜${Math.round(Math.max(...far))}m）で、重ならず、敵の方を向く`,
          got.every(([k, s, k2]) => s === 0 && k2 === k) && V.every(v => v.x > R[0] && v.x < R[2] && v.z > R[1] && v.z < R[3] && Math.sign(Math.sin(v.yaw)) === Math.sign(m.hq[1 - t][0] - h[0])) && Math.max(...far) < 56 && clear && V.every(v => v.prot === 1), JSON.stringify(got));
      }
      check(`${name}: 台数の数え方に狂いがない`, !sane(S), sane(S));
    }
    for (const wmode of ['domination', 'tdm']) { const G = createGame({ map: 'riverbend', mode: 'war', wmode, seed: 7, roster: [] }); for (let i = 0; i < 60; i++) step(G, {}); check(`${wmode}: 枠も乗り物もない`, !(G.S.veh || []).length && !(G.S.m.gar || []).flat().length); }
  });

  await attempt('押さえる・取り消す', () => {
    const X = arena('medium'), { S, m, go, team, kill, press } = X, [a, b, c] = team(0);
    for (const q of [a, b, c]) { kill(q); m.respawn.find(r => r.id === q.id).at = S.t + 300; }
    press(a, 'gar:tank'); const held = slotState(S, X.slots(0, 'tank')[0]) === 'held' && X.slots(0, 'tank')[0].by === a.id, seen = kindView(S, 0, 'tank', b.id).n === 0 && kindView(S, 0, 'tank', a.id).n === 1;
    const e2 = press(b, 'gar:tank').concat(go(2));
    check('DEPLOY を押すと、出るまでその枠を押さえる。ほかの人には選べない札になり、押しても断られる（先に押した人の物）', held && seen && e2.some(e => e.e === 'deployCancel' && e.id === b.id && e.why === 'veh') && !b.deployAt);
    press(a, 'gar:apc'); const moved = slotState(S, X.slots(0, 'tank')[0]) === 'ok' && slotState(S, X.slots(0, 'apc')[0]) === 'held';
    go(1, { [a.id]: { act: [{ a: 'warDeploy', cancel: true }] } }); const freed = m.gar[0].every(g => g.by == null);
    press(b, 'gar:tank'); const b2 = X.slots(0, 'tank')[0].by === b.id; press(b, 'hq'); const b3 = X.slots(0, 'tank')[0].by == null;
    check('ほかの種類・ほかの場所を選び直す、予約をやめると、枠を放す', moved && freed && b2 && b3);
    press(c, 'gar:tank'); go(310); const v = S.veh.find(q => q.type === 'm1');
    check('時間が来ると、押さえた人が乗り物といっしょに出る。押さえた印は消え、枠は「出ている」になる。チケットは 1 枚減る', c.alive && c.veh && v && c.veh.id === v.id && X.slots(0, 'tank')[0].v === v.id && X.slots(0, 'tank')[0].by == null && m.gar[0].every(g => g.by == null));
    check('敵の側の枠は変わらない', m.gar[1].every(g => slotState(S, g) === 'ok'));
    // 置き場が全部ふさがっている
    const Y = arena('medium'), d = Y.team(0)[0]; const real = Y.S.veh; Y.S.veh = []; const spots = []; for (const g of Y.m.gar[0]) if (g.k !== 'quad') { const h = slotSpot(Y.S, Y.w, 0, g); spots.push([h.x, h.z]); takeVeh(Y.S, Y.w, 0, g.k, null); } void real;
    // 4 つの置き場に、枠と関係のない車を置いておく（出ている車がまだどいていない形）
    for (const g of Y.m.gar[0]) if (g.k !== 'quad') { g.v = null; g.at = 0; }
    const tk0 = Y.m.tickets[0]; Y.kill(d); Y.press(d, 'gar:tank'); Y.go(120); const waited = !d.alive && d.deployAt === 'gar:tank' && Y.S.veh.length === 4, tk1 = Y.m.tickets[0];
    const q = Y.S.veh.find(v2 => Math.hypot(v2.x - spots[2][0], v2.z - spots[2][1]) < 1); Y.park(q, q.x + 60, q.z); Y.go(20);
    const nv = d.veh && Y.S.veh.find(v2 => v2.id === d.veh.id);
    check('置き場が全部ふさがっている間は待つ（重ねて出さない・チケットも減らない）。空いたら、そこに出る', waited && tk0 === tk1 && d.alive && nv && Math.hypot(nv.x - spots[2][0], nv.z - spots[2][1]) < 1, JSON.stringify({ waited, alive: d.alive, at: nv && [Math.round(nv.x), Math.round(nv.z)], spots: spots.map(p => p.map(Math.round)) }));
  });

  await attempt('枠が 2 つ空いている', () => {
    const { S, w } = arena('medium'), L = S.m.gar[0].filter(g => g.k === 'quad'); L[0].at = S.t - 60 * 4; L[1].at = S.t - 60 * 28;
    const g = freeSlot(S, 0, 'quad'), v = takeVeh(S, w, 0, 'quad', null); check('同じ種類が 2 つ空いていれば、長く空いている方から出る（ボットが待つ 20 秒・60 秒は、その枠で数える）', g === L[1] && L[1].v === v.id && L[0].v == null, `${L[0].v}/${L[1].v}`);
  });

  await attempt('待ち時間', () => {
    for (const t of [0, 1]) {
      const X = arena('large'), { S, m, go, all, boom } = X, T = {}; all();
      const V = Object.keys(WAIT).map(k => [k, S.veh.find(v => v.team === t && KIND[v.type] === k)]);
      const GS = Object.fromEntries(V.map(([k, v]) => [k, m.gar[t].find(g => g.v === v.id)])); for (const [, v] of V) boom(v); const t0 = S.t;
      const L0 = Object.fromEntries(V.map(([k]) => [k, kindView(S, t, k)]));
      for (let s = 1; s <= 365 * 10; s++) { go(6); for (const [k] of V) if (T[k] == null && slotState(S, GS[k]) === 'ok') T[k] = (S.t - t0) / 60; if (Object.keys(T).length === V.length) break; }
      check(`${t ? '東' : '西'}: 壊れた時から、戦車 6 分・装甲車 4 分・機関銃の車 2 分・LUV と AMV 1 分・バギー 1 分で、また選べる`, V.every(([k]) => Math.abs(T[k] - WAIT[k]) < 0.2), JSON.stringify(T));
      check(`${t ? '東' : '西'}: 待っている間は選べず、残りの時間が種類ごとに分かる。同じ種類が 2 台ある物は、残りの 1 台が選べない間も「出ている」と区別される`, V.every(([k]) => L0[k].wait === WAIT[k] && L0[k].n === 0 && L0[k].all === N.large[k]), JSON.stringify(L0));
    }
    const X = arena('large'), { S, boom } = X; for (const g of X.slots(0, 'quad')) { takeVeh(S, X.w, 0, 'quad', null); void g; }
    const [a, b] = S.veh.filter(v => v.type === 'quad' && v.team === 0); boom(a); X.go(60 * 20); boom(b); X.go(1);
    check('同じ種類が 2 台とも待っている時は、短い方の残り時間を出す', kindView(S, 0, 'quad').wait === 40, JSON.stringify(kindView(S, 0, 'quad')));
    X.go(60 * 41); check('1 台が選べるようになると、使える台数 1 と、もう 1 台の残り時間が両方出る', kindView(S, 0, 'quad').n === 1 && Math.abs(kindView(S, 0, 'quad').wait - 19) <= 1, JSON.stringify(kindView(S, 0, 'quad')));
  });

  await attempt('放置', () => {
    for (const size of ['medium', 'large']) {
      const X = arena(size, { per: 2 }), { S, go, all, park, out, put, team, slots } = X, t = 0; all(); const a = team(0)[0], f = team(1)[0];
      const time = (v, lim, each) => { const t0 = S.t; for (let i = 0; i < lim * 60 && S.veh.includes(v); i++) go(1, {}, each); return S.veh.includes(v) ? null : (S.t - t0) / 60; };
      const [fx, fz] = out(0, BASE[size] + 60, 1.2); put(a, ...out(0, 30, 2)); put(f, ...out(1, 30, 2));
      const tk = S.veh.find(v => v.type === 'm1'); tk.idleT = 0; const e0 = S.t; const T1 = time(tk, 40);
      check(`${size}: 本陣の中の空の車は ${IN} 秒で枠へ戻る。傷がなければ、すぐ選べる`, T1 != null && Math.abs(T1 - IN) < 0.2 && slotState(S, slots(0, 'tank')[0]) === 'ok', `${T1}秒 ${slotState(S, slots(0, 'tank')[0])}`); void e0;
      takeVeh(S, X.w, 0, 'tank', null); const tk2 = S.veh.find(v => v.type === 'm1'); tk2.hp = tk2.hp0 * 0.25; time(tk2, 40);
      check(`${size}: 傷んだ車（体力 25%）を本陣で乗り捨てると、待ち時間はその分だけ（6 分の 75%）。乗り捨てて新品にする手にならない`, Math.abs(kindView(S, 0, 'tank').wait - 270) <= 1, `${kindView(S, 0, 'tank').wait}秒`);
      const ap = S.veh.find(v => v.type === 'lav25') || (takeVeh(S, X.w, 0, 'apc', null), S.veh.find(v => v.type === 'lav25')); park(ap, fx, fz); const n0 = S.blasts ? S.blasts.length : 0; let bl = 0; const T2 = time(ap, 100, () => { bl += (S.blasts || []).length; });
      check(`${size}: 本陣の外の空の車は、そばにだれもいなければ ${OUT} 秒で消える（爆発しない）。枠はそこから待つ`, T2 != null && Math.abs(T2 - OUT) < 0.2 && bl === n0 && kindView(S, 0, 'apc').wait === WAIT.apc, `${T2}秒 待ち${kindView(S, 0, 'apc').wait}`);
      for (const [who, nm] of [[a, '味方'], [f, '敵']]) {
        const ar = S.veh.find(v => v.type === 'humvee_m2') || (slots(0, 'armed')[0].at = 0, takeVeh(S, X.w, 0, 'armed', null)); park(ar, fx, fz); ar.prot = 0;
        const T3 = time(ar, 200, () => { put(who, fx + 40, fz); who.oob = 0; who.hp = who.maxHp; });
        check(`${size}: 60m 以内に${nm}がいる間は残るが、${CAP} 秒で消える（空の車を守って、相手の枠を止め続けられない）`, T3 != null && Math.abs(T3 - CAP) < 0.2, `${T3}秒`); put(who, ...out(who.team, 30, 2)); void t;
      }
      // 乗れば数え直す・直している間は数えない
      const c1 = S.veh.find(v => v.type === 'humvee') || takeVeh(S, X.w, 0, 'car', null); park(c1, fx, fz); go(60 * 80); put(a, fx + 2, fz); vehEnter(S, X.w, a, [], { id: c1.id, spawn: true }); go(30); vehExit(S, X.w, a, []); put(a, ...out(0, 30, 2)); const T4 = time(c1, 100);
      const c2 = (slots(0, 'car')[0].at = 0, takeVeh(S, X.w, 0, 'car', null)); park(c2, fx, fz); c2.hp = 100; const T5 = time(c2, 160, (() => { let i = 0; return () => { if (i++ < 60 * 30) repairVeh(S, c2, a, 0.02, 1 / 60, []); }; })());
      check(`${size}: だれかが乗ると数え直す。直している間は数えない（30 秒直すと ${OUT + 30} 秒ほど残る）`, T4 != null && Math.abs(T4 - OUT) < 0.7 && T5 != null && Math.abs(T5 - OUT - 31) < 1, `${T4}秒 ${T5}秒`);
      check(`${size}: 台数の数え方に狂いがない`, !sane(S), sane(S));
    }
  });

  await attempt('奪う', () => {
    const mk = () => { const X = arena('medium', { per: 3 }), { S, w } = X; const take = (k, t) => { const g = X.slots(t, k)[0]; g.at = Math.min(g.at, S.t); return takeVeh(S, w, t, k, null); }; const steal = (v, a) => { v.prot = 0; v.seats.fill(null); X.put(a, v.x + 3, v.z); return vehEnter(S, w, a, [], { id: v.id, spawn: true }); }; const alive = (k) => S.veh.filter(v => !v.dead && KIND[v.type] === k).length; return { ...X, take, steal, alive }; };
    { const X = mk(), { S, m, go, team, slots, out, park } = X, [b] = team(1), v = X.take('tank', 0); park(v, ...out(0, 200)); const P0 = v.prot; X.steal(v, b); go(2);
      check('空いた枠がある側が奪う: 奪った車は、奪った側の同じ種類の枠を使う（その間、自分の戦車は出せない）。元の側は、奪われた時から 6 分待つ', v.team === 1 && slots(1, 'tank')[0].v === v.id && kindView(S, 1, 'tank').n === 0 && kindView(S, 0, 'tank').wait === WAIT.tank && slots(0, 'tank')[0].owe == null, JSON.stringify([slots(0, 'tank')[0], slots(1, 'tank')[0]])); void P0;
      slots(0, 'tank')[0].at = S.t; const n = X.take('tank', 0); check('元の側は、待ちが過ぎれば、奪われた車が残っていても次を出せる（両軍の合計は枠の合計まで）', !!n && X.alive('tank') === 2 && !sane(S), sane(S));
      X.boom(v); go(1); check('奪った車が壊れると、奪った側の枠が 6 分の待ちに入る', kindView(S, 1, 'tank').wait === WAIT.tank); void m; }
    { const X = mk(), { S, go, team, slots, out, park } = X, [b, b2] = team(1), v = X.take('tank', 0), o = X.take('tank', 1); park(o, ...out(1, 200)); vehEnter(S, X.w, b2, [], { id: o.id, spawn: true }); park(v, ...out(0, 200)); X.steal(v, b); go(2);
      const g = slots(0, 'tank')[0]; check('空いた枠がない側が奪う: 元の側の待ちは奪われた時から始まるが、待ちが過ぎても、奪われた車が消えるまで次を出せない', kindView(S, 0, 'tank').wait === WAIT.tank && g.owe === v.id);
      g.at = S.t; go(1); const st = slotState(S, g), no = takeVeh(S, X.w, 0, 'tank', null); check('その間、両軍の戦車は 2 台のまま（増えない）', st === 'lent' && !no && X.alive('tank') === 2 && !sane(S), `${st} ${X.alive('tank')}台`);
      X.boom(o); go(1); check('奪った側の元の戦車が壊れると、奪った車がその枠に入り、元の側は次を出せるようになる', slots(1, 'tank')[0].v === v.id && g.owe == null && slotState(S, g) === 'ok' && !sane(S), JSON.stringify([slots(1, 'tank')[0], g])); }
    { const X = mk(), { S, go, team, slots, out, park } = X, [b, b2] = team(1), v = X.take('tank', 0), o = X.take('tank', 1); vehEnter(S, X.w, b2, [], { id: o.id, spawn: true }); park(v, ...out(0, 200)); X.steal(v, b); go(1); const g = slots(0, 'tank')[0], t0 = S.t; let T = null;
      for (let i = 0; i < 60 * 560 && T == null; i++) { go(1, {}, () => { b.hp = b.maxHp; b2.hp = b2.maxHp; b.oob = 0; }); if (slotState(S, g) === 'ok') T = (S.t - t0) / 60; }
      check(`奪った車に乗ったまま隠し続けても、元の側は 待ち時間 + ${LENT} 秒で次を出せる（相手を止め続けられない）`, T != null && Math.abs(T - WAIT.tank - LENT) < 0.2 && b.veh && b.veh.id === v.id, `${T}秒`); }
    { const X = mk(), { S, go, team, slots, out, park } = X, [a] = team(0), [b] = team(1), v = X.take('car', 0); park(v, ...out(0, 200)); X.steal(v, b); go(1); vehExit(S, X.w, b, []); X.put(b, ...out(1, 30)); X.steal(v, a); go(1);
      check('取り返すと、元の側の枠に戻る（待ちは消える）。奪っていた側の枠は待ちに入る', v.team === 0 && slots(0, 'car')[0].v === v.id && kindView(S, 1, 'car').wait === WAIT.car && !sane(S), JSON.stringify([slots(0, 'car')[0], slots(1, 'car')[0]])); }
    { const X = mk(), { S, go, team, out, park, slots } = X, [b] = team(1), v = X.take('tank', 0); park(v, ...out(0, 200)); X.steal(v, b); vehExit(S, X.w, b, []); X.put(b, ...out(1, 30)); const t0 = S.t; for (let i = 0; i < 60 * 100 && S.veh.includes(v); i++) go(1);
      check('奪って乗り捨てた車も、90 秒で消える', !S.veh.includes(v) && Math.abs((S.t - t0) / 60 - OUT) < 0.3 && kindView(S, 1, 'tank').wait === WAIT.tank); void slots; }
    // でたらめに 1500 回: 出す・壊す・奪う・乗り捨てる・押さえる・時間を進める
    { const X = mk(), { S, w, go, team } = X; let s = 12345, worst = '', n = { 出す: 0, 壊す: 0, 奪う: 0, 消える: 0 }; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, KS = Object.keys(WAIT);
      for (let i = 0; i < 1500 && !worst; i++) {
        const r = rnd(), t = rnd() < 0.5 ? 0 : 1, k = KS[Math.floor(rnd() * 5)], V = S.veh.filter(v => !v.dead), v = V[Math.floor(rnd() * V.length)];
        if (r < 0.35) { const g = takeVeh(S, w, t, k, null); if (g) { n.出す++; g.x += (rnd() - 0.5) * 4; g.z += 400 * (rnd() - 0.5) + (rnd() < 0.5 ? 300 : -300); } }
        else if (r < 0.5 && v) { X.boom(v); n.壊す++; } else if (r < 0.75 && v) { const a = team(1 - v.team).find(q => !q.veh && q.alive); if (a) { X.steal(v, a); n.奪う++; vehExit(S, w, a, [], { force: true }); } }
        else if (r < 0.85) holdSlot(S, t, k, team(t)[0].id); else { for (const g of S.m.gar[0].concat(S.m.gar[1])) if (rnd() < 0.3 && g.owe == null) g.at = Math.min(g.at, S.t); S.t += 600; for (const q of S.veh) q.idleT = (q.idleT || 0) + 10; const c = S.veh.length; go(1, {}, () => { for (const a of S.actors) { a.hp = a.maxHp; a.oob = 0; } }); n.消える += Math.max(0, c - S.veh.length); }
        const over = S.m.gar[0].concat(S.m.gar[1]).some(g => g.owe != null && S.t >= g.cap); worst = sane(S, over ? 1 : 0); if (worst) worst += ` (${i}回目)`;
      }
      check(`でたらめに 1500 回（出す ${n.出す}・壊す ${n.壊す}・奪う ${n.奪う}・消える ${n.消える}）: どの時点でも、1 台は 1 つの枠まで・種類ごとの台数は両軍の枠の合計まで`, !worst && n.出す > 50 && n.壊す > 30 && n.奪う > 50, worst || ''); }
  });

  await attempt('保護がある時とない時', () => {
    for (const guard of [true, false]) {
      const X = arena('medium', guard ? {} : { rules: { guard: false } }), { S, go, kill, press, team, m } = X, a = team(0)[0], e = team(1)[0]; kill(a); press(a, 'gar:tank'); go(8); const v = S.veh[0], h0 = v.hp;
      S.blasts.push({ x: v.x, y: v.y + 1.3, z: v.z, r: 4.5, dmg: 140, fall: 1.2, kind: 'rpg', by: e.id, t: 0 }); go(3);
      check(guard ? '保護あり: 枠から出たばかりの車は、本陣では傷つかない' : '保護を切った試合: 同じ車が、同じ攻撃で傷つく', guard ? v.hp === h0 && a.veh && a.spawnProt > 0 : v.hp < h0 && a.veh, `${h0}→${v.hp}`); void m;
    }
  });

  await attempt('ボット: 選ぶ', () => {
    for (const [size, seed] of [['medium', 5], ['large', 5]]) {
      const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed, roster: [] }), { S } = G, m = S.m, bad = [], two = [], idleB = []; let n = 0; const prev = new Map();
      for (let i = 0; i < 60 * 60 * 6 && !m.over; i++) {
        for (let t = 0; t < 2; t++) for (const g of m.gar[t]) prev.set(g, [g.at, g.v, g.owe, g.cap]);
        const ev = step(G, {});
        for (const e of ev) if (e.e === 'vehSpawn') { n++; const g = m.gar[e.team].find(q => q.v === e.v), p = prev.get(g), a = S.byId[e.by]; if (!g || (S.t - 1 - p[0]) / 60 < BOT[e.k] - 0.05) bad.push([e.k, ((S.t - p[0]) / 60).toFixed(1)]); if (S.veh.some(v => !v.dead && v.id !== e.v && v.team === e.team && v.seats.some(q => q != null && S.byId[q].squad === a.squad))) two.push([e.k, a.squad]); }
        if (i % 60 === 0) for (const v of S.veh) if (!v.dead && (v.idleT || 0) > IN + 1 && Math.hypot(v.x - m.hq[v.team][0], v.z - m.hq[v.team][1]) < BASE[size]) idleB.push(v.type);
      }
      const nm = size === 'medium' ? '64人' : '128人';
      check(`${nm}（6 分・${n} 台）: ボットは、枠が空いてから、戦車と装甲車は 60 秒・ほかは 20 秒たってから選ぶ`, n >= 4 && !bad.length, JSON.stringify(bad.slice(0, 5)));
      check(`${nm}: 1 分隊が同時に出すのは 1 台まで`, !two.length, JSON.stringify(two.slice(0, 5)));
      check(`${nm}: だれも乗らない車が、本陣に溜まらない（30 秒より長く残らない）`, !idleB.length, `${idleB.length}`);
      check(`${nm}: 台数の数え方に狂いがない`, !sane(S, 1), sane(S, 1));
    }
    // 人が押さえている枠は、ボットに取られない。人の戦車には、分隊のボットが砲手に来る
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 9, roster: [{ pid: 0, name: 'A', team: 0 }] }), { S } = G, me = S.actors.find(a => a.pid === 0), g = S.m.gar[0].find(q => q.k === 'tank');
    me.alive = false; me.dead = true; S.m.respawn.push({ id: me.id, at: S.t + 60 * 100 }); step(G, { [me.id]: idle(me, { act: [{ a: 'warDeploy', at: 'gar:tank' }] }) }); let kept = true;
    for (let i = 0; i < 60 * 100; i++) { step(G, {}); if (!me.alive && g.by !== me.id) kept = false; }
    for (let i = 0; i < 60 * 45 && !(me.veh && S.veh.find(v => v.id === me.veh.id).seats[1] != null); i++) step(G, { [me.id]: idle(me) });
    const tv = me.veh && S.veh.find(v => v.id === me.veh.id);
    check('人が押さえた枠は、100 秒待っている間もボットに取られない。人が戦車で待っていると、味方のボットが砲手に乗る（45 秒以内）', kept && tv && tv.type === 'm1' && tv.seats[0] === me.id && tv.seats[1] != null, JSON.stringify(tv && tv.seats));
  });

  await attempt('ボット: 運転', async () => {
    const { askPath, driveAlong } = await import('../../src/war/drive.js');
    // 橋を渡る: 両方の向き・全部の種類。止まらず（4 秒より長く）・水に入らず・傷まない
    const B = []; const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 3, bots: false, roster: [{ pid: 0, name: 'A', team: 0 }, { pid: 1, name: 'B', team: 1 }] }), { S, w } = G;
    for (const [t, types] of [[0, ['humvee', 'quad', 'lav25', 'm1']], [1, ['tigr', 'quad', 'btr82', 't90']]]) for (const type of types) {
      const a = S.actors.find(q => q.team === t), o = S.actors.find(q => q !== a); S.veh.length = 0; Object.assign(a, { alive: true, dead: false, down: false, veh: null, hp: 100 });
      const v = takeOn(S, w, type, t, a), D = {}; const br = w.bridges[0], to = t === 0 ? br.x1 + 60 : br.x0 - 60; a.ai = { type: 'probe', drv: D }; D.q = askPath(S, { id: a.id, type, team: t, s: [v.x, v.z], t: [to, 700], gr: 8, av: [] });
      let stop = 0, worst = 0, fl = 0, end = false, n = 0, cr = 0; const hp0 = v.hp;
      for (; n < 60 * 90 && !end; n++) { const I = idle(a); if (D.path) end = driveAlong(S, w, v, D, I, S.dt, { stopR: 6 }) === 'end'; step(G, { [a.id]: I, [o.id]: idle(o) }); o.oob = 0; o.hp = 100; a.hp = 100; if (v.x > br.x0 - 45 && v.x < br.x1 + 45) cr++; if (D.path && Math.abs(v.spd) < 0.5 && n > 120) { stop += S.dt; worst = Math.max(worst, stop); } else stop = 0; if (v.flood > 0) fl++; if (v.dead) break; }
      B.push([type, t ? '東から' : '西から', end, +(cr / 60).toFixed(1), +worst.toFixed(1), fl, Math.round((1 - v.hp / hp0) * 100)]);
    }
    check('橋: 4 つの大きさの車が、西からも東からも渡り切る（4 秒より長く止まらない・水に入らない・傷は 1 割まで）', B.every(b => b[2] && b[4] < 4 && !b[5] && b[6] <= 10), JSON.stringify(B));
    const west = B.filter(b => b[1] === '西から').map(b => b[3]), east = B.filter(b => b[1] === '東から').map(b => b[3]);
    check('橋: 渡る時間（橋の両端の 45m 外まで）が、西からと東からで大きく違わない（種類ごとに 1.4 倍まで）', west.every((q, i) => Math.max(q, east[i]) / Math.min(q, east[i]) < 1.4), JSON.stringify([west, east]));
  });

  // 道の真ん中に立っている味方: 車の前に付いたまま運ばれない（最初の版は、ボットの車が味方を 100m 以上押していった）
  await attempt('道に立っている味方', async () => {
    const { driveAlong } = await import('../../src/war/drive.js'), R = [];
    for (const type of ['quad', 'humvee', 'lav25', 'm1']) for (const bot of [false, true]) {
      const X = arena('medium'), { S, w, go, put, team } = X, [d, a] = team(0), v = takeOn(S, w, type, 0, d), P = [], D = { i: 0 }; for (let x = 470; x < 640; x++) P.push([x, 698]); D.path = P;
      Object.assign(v, { x: 470, z: 698, y: heightAt(w, 470, 698), yaw: Math.PI / 2, spd: 0, wh: null }); put(a, 530, 698); const hp = a.hp; let vHit = null, out = null;
      go(60 * 14, { [d.id]: () => { const I = idle(d); if (bot) driveAlong(S, w, v, D, I, S.dt, {}); else I.mz = 1; return I; } }, (i) => { if (vHit == null && Math.hypot(a.x - 530, a.z - 698) > 0.02) vHit = v.spd; if (out == null && v.x > 545) out = i / 60; });
      R.push([type, bot ? 'ボット' : '人', +Math.hypot(a.x - 530, a.z - 698).toFixed(1), hp - a.hp, +(vHit ?? 0).toFixed(1), out && +out.toFixed(1)]);
    }
    check('走る車の前に立っている味方は、横へどく。動かされるのは 5m まで・傷つかない（4 つの大きさ・人の運転は踏み切ったまま）', R.every(r => r[2] > 0 && r[2] <= 5 && r[3] === 0), JSON.stringify(R));
    check('ボットは、前に味方が立っていると、当たる前に 7m/s より遅くする。止まったままにはならない', R.filter(r => r[1] === 'ボット').every(r => r[4] > 0 && r[4] < 7 && r[5] != null && r[5] < 13), JSON.stringify(R.filter(r => r[1] === 'ボット').map(r => [r[0], r[4], r[5]])));
  });

  await attempt('ボット: 試合の中で', () => {
    for (const [size, swap] of [['medium', false], ['medium', true], ['large', false], ['large', true]]) {
      const mk = () => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 11, roster: [] }); if (swap) mk().w.areas[size].hq.reverse();
      const G = mk(), { S } = G, m = S.m, name = `${size === 'medium' ? '64人' : '128人'}・${swap ? '東西を入れ替えた組' : 'そのまま'}`, inFoe = [], L = new Map(), nearBr = (v) => G.w.bridges.some(r => v.x > r.x0 - 45 && v.x < r.x1 + 45 && v.z > r.z0 - 16 && v.z < r.z1 + 16);
      let lock = 0, wet = 0; const br = [[0, 0], [0, 0]], still = new Map(), W = (t) => (m.hq[t][0] < m.hq[1 - t][0] ? 0 : 1);
      for (let i = 0; i < 60 * 60 * 8 && !m.over; i++) {
        for (const e of step(G, {})) {
          if (e.e === 'vehSpawn') L.set(e.v, { k: e.k, near: 1e9, moved: 0, t: S.t, foe: 0 }); if (e.e === 'locked') lock++;
          if (e.e === 'vehBoom') { const q = L.get(e.v), v = S.veh.find(x => x.id === e.v); if (q) { q.end = 1; if (e.by >= 0) q.foe = 1; } if (v && v.flood > 0) wet++; }
          if (e.e === 'kill' || e.e === 'down') { const a = S.byId[e.id]; for (const q of L.values()) if (q.crew && q.crew.has(a.id)) q.foe = 1; }
        }
        for (const v of S.veh) { const q = L.get(v.id); if (!q || v.dead) continue; const dr = v.seats[0] != null ? S.byId[v.seats[0]] : null, D = dr && dr.ai && dr.ai.drv; if (i % 10 === 0) { q.crew = new Set(v.seats.filter(p => p != null)); const h = m.hq[1 - v.team], own = m.hq[v.team]; if (dr && Math.hypot(v.x - h[0], v.z - h[1]) < BASE[size]) inFoe.push(v.type); q.moved = Math.max(q.moved, Math.hypot(v.x - own[0], v.z - own[1])); const g = dr && goalOf(S, dr), f = g && (g.via ? m.flags.find(x => x.id === g.via) : g); if (f) q.near = Math.min(q.near, Math.hypot(v.x - f.x, v.z - f.z)); if (D && (D.ph === 'hold' || D.ph === 'back')) q.foe = 1; if (D && (D.ph === 'drop' || D.ph === 'guard')) q.arr = 1; if (v.hp < v.hp0 * 0.6) q.foe = 1; }
          // 橋のそばで、進もうとしているのに 2 秒より長く止まっている時間
          if (D && D.ph === 'go' && D.path && nearBr(v)) { br[W(v.team)][0]++; const c = Math.abs(v.spd) < 0.5 ? (still.get(v.id) || 0) + 1 : 0; still.set(v.id, c); if (c > 120) br[W(v.team)][1]++; } else still.set(v.id, 0); }
      }
      if (swap) G.w.areas[size].hq.reverse();
      const A = [...L.values()].filter(q => S.t - q.t > 60 * 90 || q.end), out = A.filter(q => q.moved > BASE[size]).length, ok = (q) => q.arr || q.near < 90, got = A.filter(ok).length, foe = A.filter(q => !ok(q) && q.foe).length, bad = A.filter(q => !ok(q) && !q.foe);
      check(`${name}（8 分）: 本陣を出た車は、目標のそばまで行く（守る・降ろす）か、敵に止められる。運転のせいで着けない車は 1 割まで（出てから 90 秒たった ${A.length} 台のうち、本陣を出た ${out}・着いた ${got}・敵に止められた ${foe}・そのほか ${bad.length}）`, A.length >= 5 && out >= A.length * 0.9 && bad.length <= Math.ceil(A.length * 0.1), JSON.stringify(bad.map(q => [q.k, Math.round(q.near), Math.round(q.moved)])));
      check(`${name}: ボットの運転で敵の本陣に入らない。守られている間に撃とうとしない。水没しない`, !inFoe.length && !lock && !wet, `${inFoe.length} ${lock} ${wet}`);
      check(`${name}: 橋のそばで、進めずに 2 秒より長く止まる時間は、走る時間の 15% まで（西 ${(br[0][1] / 60).toFixed(0)}/${(br[0][0] / 60).toFixed(0)} 秒・東 ${(br[1][1] / 60).toFixed(0)}/${(br[1][0] / 60).toFixed(0)} 秒）`, br.every(([n, q]) => q <= Math.max(60 * 5, n * 0.15)));
    }
  });

  await attempt('保存と再開', () => {
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 11, roster: [] }), { S } = G; let at = 0;
    for (let i = 0; i < 60 * 60 * 6; i++) { step(G, {}); if (i > 60 * 100 && S.m.vq && S.m.vq.length && S.m.vq[0].exp > 3000 && S.veh.some(v => !v.dead && Math.abs(v.spd) > 5)) { at = i; break; } }
    const txt = JSON.stringify(dump(G)), run = (Q) => { for (let i = 0; i < 60 * 25; i++) step(Q, {}); const q = Q.S; return sha(JSON.stringify([q.t, q.m.tickets, q.m.gar, q.m.vq, q.veh.map(v => [v.id, v.x, v.z, v.yaw, v.hp, v.seats]), q.actors.map(a => [a.x, a.z, a.hp, a.alive])])); };
    const A = run(G), H = load(JSON.parse(txt)), B = run(H);
    check('道を探している途中・走っている途中で保存しても、再開した試合は同じに続く（枠・道・車・人。25 秒）', at > 0 && A === B, `${(at / 60).toFixed(0)}秒の所 ${A.slice(0, 8)} ${B.slice(0, 8)}`);
  });
  return done();
}
// 本陣の置き場に、種類 type の車を出して運転席に座らせる
function takeOn(S, w, type, t, a) {
  const k = KIND[type], g = S.m.gar[t].find(q => q.k === k); g.v = null; g.at = 0; g.by = null; const v = takeVeh(S, w, t, k, null); v.prot = 0; v.seats[0] = a.id; a.veh = { id: v.id, seat: 0 }; void vehFits; void vehSpawnOK; return v;
}
