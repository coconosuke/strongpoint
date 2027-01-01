// ボットの運転手（第4段階 作業6.10）: 乗り物を選ぶ・乗る人を待つ・目標へ走る・降ろす・撃ち合いで止まる・撃たれたら下がる
//  選ぶ決まりは人と同じ枠（garage.js）。違うのは選ぶ時機だけ: 枠が空いてから、戦車と装甲車は 60 秒・ほかは 20 秒たってから選ぶ（人が選ぶ間を残す）。1 分隊に 1 台
//  運ぶ車（LUV・AMV・バギー）: 目標の手前で止まり、みんな降りる。車はそこに残る（放置の決まりで消える）
//  戦う車（戦車・装甲車・機関銃の車）: 敵が見えたら止まって撃ち、いなくなったら進む。大きく傷んだら道を下がる。目標に着いたら、道路からどいた所で守る
//  橋とその前後、横に 1 台分の空きがない道では、止まって撃たない・下がらない・降ろさない（後ろの車が通れなくなる）
import { VEH, kindOf } from './vehicles.js';
import { garList, slotState, freeFor } from './garage.js';
import { askPath, askMan, driveAlong, followMan, parkSpot, inWay, stoppedCars, carBlock } from './drive.js';
import { homeArea } from './base.js';

const BOT_WAIT = { tank: 60, apc: 60, armed: 20, car: 20, quad: 20 };
export const FIGHTER = new Set(['tank', 'apc', 'armed']);
const KINDS = ['tank', 'apc', 'armed', 'car', 'quad'];
const sec = (S, s) => Math.round(s / S.dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const flagOf = (S, g) => g && g.via ? S.m.flags.find(f => f.id === g.via) || g : g; // 回り込みの中継点は通らない（道路を行く）

// 出撃する時に選ぶ乗り物: 'gar:種類'（枠から出す）・'veh:車'（分隊の車の空き席）・null（歩いて出る）
//  near: 出られるいちばん近い拠点から目標までの距離（なければ Infinity）。canRide: その車へ乗って出られるか（modes/war.js）
export function pickRide(S, a, goal, near, canRide) {
  if (!S.m.gar || !goal || !S.veh) return null;
  goal = flagOf(S, goal);
  const h = S.m.hq[a.team], dh = Math.hypot(h[0] - goal.x, h[1] - goal.z);
  let mine = false;
  // 人が運転している車と、本陣で乗る人を待っている車に、撃つ人がいない: どの分隊のボットでも乗る
  for (const v of S.veh) { const d = !v.dead && v.team === a.team && v.seats[0] != null ? S.byId[v.seats[0]] : null; if (d && (d.pid != null || (d.ai && d.ai.drv && d.ai.drv.ph === 'load')) && needGunner(v) && canRide(v)) return 'veh:' + v.id; }
  for (const v of S.veh) {
    if (v.dead || v.team !== a.team || !v.seats.some(q => q != null && S.byId[q] && S.byId[q].squad === a.squad)) continue;
    mine = true;
    if (canRide(v) && (homeArea(S, a.team, v.x, v.z) || needGunner(v)) && Math.hypot(v.x - goal.x, v.z - goal.z) > 90) return 'veh:' + v.id;
  }
  if (mine || dh < 140 || garList(S, a.team).some(g => g.by != null && S.byId[g.by] && S.byId[g.by].squad === a.squad)) return null;
  const no = S.m.noRoad || {};
  for (const k of KINDS) {
    if (!FIGHTER.has(k) && near < 130) continue; // 運ぶ車は、近い拠点から出られるなら要らない
    if ((no[a.team + k + goal.id] || 0) > S.t) continue;
    if (k === 'car' && waiting(S, a) < 2) continue; // 乗せる人がいない
    if (garList(S, a.team).some(g => g.k === k && slotState(S, g) === 'ok' && freeFor(S, g) >= BOT_WAIT[k])) return 'gar:' + k;
  }
  return null;
}
export const needGunner = (v) => VEH[v.type].seats.some((s, i) => i > 0 && s.gun && v.seats[i] == null);
// これから 8 秒のうちに出撃する分隊のボット
function waiting(S, a) { let n = 0; for (const r of S.m.respawn) { const b = S.byId[r.id]; if (b && b !== a && b.pid == null && b.team === a.team && b.squad === a.squad && b.dead && r.at - S.t < sec(S, 8)) n++; } return n; }

// 6m進んだら別の場所。切り返しと10秒判定が同時でも1回だけ数える。
function giveUpCar(S, v, D) {
  if (D.retryT === S.t) return false;
  D.retryT = S.t;
  D.tries = (D.tries || 0) + 1;
  if (!carBlock(S, v, D)) D.jam = null;
  else {
    if (!D.jam || Math.hypot(v.x - D.jam.x, v.z - D.jam.z) > 6) D.jam = {x: v.x, z: v.z, n: 0};
    D.jam.n++;
  }
  if (D.tries <= 9 && (!D.jam || D.jam.n < 3)) return false;
  v.noB = S.t + sec(S, 120);
  return true;
}

// 運転席のボットの 1 こま。goal: 分隊の目標・foe: 乗っている人が見ている敵 { d }（なければ null）。戻り値: 'exit' なら降りる
//  D（ai.drv）: { v 車, ph 今していること, t 始めた時刻, g 目標, path 道, i 道の上の所, q 頼んでいる道の番号 }
export function driverThink(S, w, a, v, inp, dt, goal, foe) {
  const ai = a.ai, k = kindOf(v), fight = FIGHTER.has(k), V = VEH[v.type];
  let D = ai.drv; if (!D || D.v !== v.id) D = ai.drv = { v: v.id, ph: homeArea(S, a.team, v.x, v.z) ? 'load' : 'go', t: S.t };
  inp.mx = 0; inp.mz = 0;
  const T = (S.t - D.t) * S.dt, to = (ph) => { D.ph = ph; D.t = S.t; D.progress = null; D.idleGuard = null; }, stop = () => { inp.mz = Math.abs(v.spd) > 0.5 ? -Math.sign(v.spd) : 0; };
  const g = flagOf(S, goal), dG = g ? Math.hypot(g.x - v.x, g.z - v.z) : 1e9, own = g && g.owner === a.team && !g.contested;
  if (!g) { stop(); return T > 20 ? 'exit' : null; }
  // 修理を頼まれていて、直しに来た工兵がそば（25m）にいる: 撃たれていなければ、20 秒まで止まって待つ（0.1.160）
  if (S.m.fix && S.m.fix.length && !foe && D.ph !== 'load' && !(v.hitT != null && (S.t - v.hitT) * S.dt < 4) && S.m.fix.some(q => q.v === v.id) && S.actors.some(b => b.alive && !b.down && b.ai && b.ai.req && b.ai.req.k === 'repair' && b.ai.req.v === v.id && Math.hypot(b.x - v.x, b.z - v.z) < 25)) { D.fixT = (D.fixT || 0) + dt; if (D.fixT < 20) { stop(); return null; } } else if (D.fixT && !(S.m.fix && S.m.fix.some(q => q.v === v.id))) D.fixT = 0;
  // 大きく傷んだ（1 秒に体力の 8%）: 戦う車は道を下がる・運ぶ車は、目標に近ければその場で降ろす
  const hit = v.hitT != null && (S.t - v.hitT) * S.dt < 0.2 && v.hitD > v.hp0 * 0.08;
  if (hit && D.ph !== 'load' && (S.t - (D.hurtT ?? -1e9)) * S.dt > 10) { D.hurtT = S.t; if (fight) { if (!inWay(S, w, v)) { D.back = 0; to('back'); } } else if (dG < 150 && D.ph === 'go' && !inWay(S, w, v)) to('drop'); }

  if (D.ph === 'load') {
    // 乗る人を待つ: 席が埋まるか、来る人がいなくなるまで。戦車と機関銃の車は撃つ人を長く待つ（本陣で 60 秒動かないと保護が終わるので、それより前に出る）
    stop();
    const full = v.seats.every(q => q != null), gun = needGunner(v), come = S.actors.some(b => b.ai && b.ai.board === v.id && b.alive && !b.down) || waiting(S, a) > 0;
    if ((full && T > 1) || (T > 2.5 && !come && !gun) || T > (gun ? 38 : 12)) to('go');
    return null;
  }
  // 目標が変わった・道がない: 道を頼む
  const key = D.ret ? 'ret' : g.id, gr = D.ret ? 40 : fight || own ? g.r * 0.7 : g.r + 34;
  const ask = () => {
    // 前に着けなかった所は、覚えてある「いちばん近づける所」へ
    const t = D.ret || g, rk = D.ret ? null : `${v.type}:${a.team}:${g.id}`, r = !D.reprobe && rk && S.m.reach && S.m.reach[rk], ps = !D.reprobe && !r && !D.ret && fight ? parkSpot(S, w, v, g) : null; D.g = key; D.i = 0; D.path = null; D.man = null; D.side = 0; D.part = !!r || !!(ps && ps[2]);
    D.q = askPath(S, { id: a.id, type: v.type, team: a.team, key: rk, s: [v.x, v.z], t: r ? r.slice() : ps ? ps.slice(0, 2) : [t.x, t.z], gr: r ? 6 : ps ? 2 : gr, av: (D.av || []).slice(-6), car: stoppedCars(S, v, D.tries > 0), nb: fight ? 0 : 1 }); D.qT = S.t; D.reprobe = false;
  };
  if (D.none) { (S.m.noRoad || (S.m.noRoad = {}))[a.team + k + g.id] = S.t + sec(S, 90); D.none = false; v.noB = S.t + sec(S, 120); return 'exit'; } // 道がない
  if (D.g !== key || (!D.path && D.q == null)) { if (D.g !== key) { D.av = null; D.again = 0; } ask(); if (D.ph === 'guard') to('go'); }

  if (D.ph === 'back') {
    // 道を後ろへ（25m まで・5 秒まで）。止まったら少し待って、また進む
    const P = D.path; D.back = (D.back || 0) + Math.max(0, -v.spd) * dt;
    if (T > 5 || D.back > 25 || (T > 1.2 && Math.abs(v.spd) < 0.3)) { if (v.hp < v.hp0 * 0.45 && !D.ret && (S.t - (D.retT ?? -1e9)) * S.dt > 60) retreat(S, a, v, D); to(D.ret ? 'go' : 'hold'); D.holdTo = 4; return null; }
    inp.mz = -1;
    if (P && P.length) { let j = Math.max(0, (D.i || 0) - 1), acc = 0; while (j > 0 && acc < 8) { acc += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]); j--; } D.i = j < (D.i || 0) - 4 ? (D.i || 0) - 1 : D.i; const e = wrap(Math.atan2(P[j][0] - v.x, P[j][1] - v.z) - (v.yaw + Math.PI)); inp.mx = clamp(e * 1.5, -0.7, 0.7); }
    return null;
  }
  if (D.ph === 'hold') {
    // 撃ち合い: 止まって撃つ。敵が見えなくなって 3 秒・同じ所に 20 秒で進む
    stop();
    if (foe && foe.d < 260) { D.foeT = S.t; }
    if (T > (D.holdTo || 20) || (S.t - (D.foeT ?? D.t)) * S.dt > 3) { D.holdTo = 0; D.goT = S.t; to('go'); }
    return null;
  }
  if (D.ph === 'drop') { stop(); if (Math.abs(v.spd) < 1) v.dropT = S.t; return Math.abs(v.spd) < 1 && T > 1.6 ? 'exit' : null; }
  // 守る: 円の外で止まってしまっていたら、2 回まで入り直す
  if (D.ph === 'guard') {
    stop();
    // 途中までの道を「到着」としたまま遠くで守り続けない。拠点周辺と交戦中は除外。
    if (foe || hit || dG <= g.r + 45) D.idleGuard = S.t;
    else if ((S.t - (D.idleGuard ?? D.t)) * S.dt > 15) {
      if (!D.post || Math.hypot(v.x - D.post.x, v.z - D.post.z) > 6)
        D.post = { x: v.x, z: v.z, n: 0 };
      if (++D.post.n >= 3) { v.noB = S.t + sec(S, 120); return 'exit'; }
      D.reprobe = true; ask(); to('go'); D.mk = null; D.idleGuard = null;
    } else if (!own && !D.part && dG > g.r * .95 && T > 6 && (D.again || 0) < 2) {
      D.again = (D.again || 0) + 1; ask(); to('go');
    }
    return null;
  }
  if (D.ph === 'rest') { stop(); if (T > 25 || v.hp > v.hp0 * 0.9) { D.ret = null; D.g = null; to('go'); } return null; }

  // ---- 走る
  if (!D.path) {
    stop();
    // 行列から消えた依頼だけを出し直す。探索中の順番を奪わない。
    if ((S.t - D.qT) * S.dt > 3 && !S.m.vq?.some(q => q.n === D.q && q.id === a.id)) {
      if (giveUpCar(S, v, D)) return 'exit';
      ask();
    }
    return null;
  }
  // 敵が見えた: 戦う車は止まって撃つ（止まった後 5 秒は進む）。運ぶ車は、60m より近くに敵が見えたらそこで降ろす
  if (foe && !D.ret && !inWay(S, w, v)) {
    if (fight && foe.d < (k === 'armed' ? 180 : 230) && (S.t - (D.goT ?? -1e9)) * S.dt > 5) { D.foeT = S.t; D.holdTo = 0; to('hold'); return null; }
    if (!fight && foe.d < 60 && dG < 170) { to('drop'); return null; }
  }
  // 切り返し: 計算を待つ間は止まる。できた動きをたどる
  // 切り返しと後退の早期returnでも、同じ6mの中で進めない時間には上限を設ける。
  if (!D.progress || Math.hypot(v.x - D.progress.x, v.z - D.progress.z) > 6 || foe || v.trk > S.t)
    D.progress = { x: v.x, z: v.z, t: S.t };
  else if ((S.t - D.progress.t) * S.dt > 30) {
    D.progress = null;
    if (D.ret) { D.ret = null; D.g = null; }
    if (giveUpCar(S, v, D)) return 'exit';
    D.mq = null; D.reprobe = true; ask(); stop(); return null;
  }
  if (D.mq != null) { stop(); if ((S.t - D.manT) * S.dt < 3) return null; D.mq = null; }
  if (D.man) { const q = followMan(S, v, D, inp, dt); if (q === 'fail') D.nst = (D.nst || 0) + 1; if (q === 'man') return null; }
  const r = driveAlong(S, w, v, D, inp, dt, { stopR: fight ? 2 : 6, man: true });
  if (r === 'tight') { D.manT = S.t; D.mq = askMan(S, w, v, D, a.id); return null; }
  if (r === 'end') { to(D.ret ? 'rest' : fight ? 'guard' : 'drop'); return null; }
  D.waitT = r === 'wait' ? (D.waitT || 0) + dt : 0;
  // 目標のすぐ近く（拠点の円の外 45m まで）で詰まったら、そこで着いたことにする
  if (!D.ret && dG < g.r + 45 && (D.nst || 0) > (D.nst0 || 0)) { D.part = true; D.nst0 = D.nst; to(fight ? 'guard' : 'drop'); return null; }
  if (r === 'lost' || D.waitT > 5 || (D.nst || 0) > (D.nst0 || 0) + 1) {
    if ((S.t - (D.qT ?? -1e9)) * S.dt > 2) { D.nst0 = D.nst || 0; D.waitT = 0; if (giveUpCar(S, v, D)) return 'exit'; ask(); }
  }
  // 10 秒で 6m も進めていなければ、詰まりと数える（下がっては同じ所へ戻る時）
  if (!D.mk || Math.hypot(v.x - D.mk[0], v.z - D.mk[1]) > 6) D.mk = [v.x, v.z, S.t]; else if ((S.t - D.mk[2]) * S.dt > 10 && !D.ret) { D.mk = null; if (giveUpCar(S, v, D)) return 'exit'; (D.av || (D.av = [])).push([v.x + Math.sin(v.yaw) * 5, v.z + Math.cos(v.yaw) * 5, 5, 14]); D.rev = 2; D.revS = S.t % 2 ? 1 : -1; ask(); }
  return null;
}
// 下がる先: いちばん近い、奪われかけていない自分の拠点（今の目標より後ろ）か、本陣
function retreat(S, a, v, D) {
  const h = S.m.hq[a.team]; let b = { x: h[0], z: h[1] }, bd = Math.hypot(h[0] - v.x, h[1] - v.z);
  for (const f of S.m.flags) { if (f.owner !== a.team || f.contested) continue; const d = Math.hypot(f.x - v.x, f.z - v.z); if (d > 60 && d < bd) { bd = d; b = { x: f.x, z: f.z }; } }
  D.ret = b; D.retT = S.t;
}
// 探し終わった道を、頼んだ運転手へ渡す
export function givePath(S, q, P) {
  const a = S.byId[q.id], D = a && a.ai && a.ai.drv; if (!D) return;
  if (q.man) { if (D.mq === q.n) { D.mq = null; D.man = P ? { p: P, i: 0 } : null; D.manT = S.t; } return; }
  if (D.q !== q.n) return;
  D.q = null; if (P) { D.path = P; D.i = 0; if (q.part) D.part = true; } else if (D.ret) { D.ret = null; D.g = null; } else D.none = true;
}
