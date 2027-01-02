// 大規模戦のボット
// 分隊: 目標の拠点へ、2人組ごとに少しずつ違う道で進む（ときどき横へ回り込む道）。仲間と 3m より近づかない。
// 撃ち合い: 見えた敵へ、近くの遮蔽物の後ろへ移りながら撃つ。遮蔽物の後ろでは「のぞいて撃つ・隠れる」をくり返す
//   （低い物は立って撃ちしゃがんで隠れる、高い物は横へ身を出す）。近い（18m まで）ときは横に動きながら撃つ。遠い（55m〜）と伏せる。
//   撃たれたら遮蔽物へ。隠れている間に弾を込める。
// 見失ったら: 最後に見た所を見張る・隠れた敵へ手榴弾・組の片方が横から回り込む。分隊で見つけた敵を分け合う。
// 倒れた仲間を起こす（近くに敵が見えないとき。衛生兵と近い者が先）。体力が減ったら隠れて包帯。
// 拠点: 中の遮蔽物の後ろに散って、敵の来る方を見張る（ときどき場所を変える）。
// 茂みと麦畑の伏せは見つけにくい。考える重い処理（見る・道・遮蔽物探し）は数ステップに1回、交代で。
// 建物（11-27）: 中の道（inav.js）と出入り口で外の道とつなぐ。拠点の近くの建物の窓から見張る・中で撃ち合う時は窓を遮蔽物に・
//   建物の中に隠れた敵は中へ入って探す。
import { baseInput, pushAct, steerToward, turnToward, trigger, SKILL, angDiff, yawTo } from '../engine/ai/common.js';
import { eyeAI } from '../engine/combat.js';
import { curW, curWeapon, ammoCount, magCap } from '../engine/actor.js';
import { CALLIN, callinOK } from './callin.js';
import { isLead } from './squad.js';
import { DBNO, downSec } from '../engine/data/down.js';
import { los as wLos, heightAt, ceilAt, groundAt, pushOut } from './world.js';
import { buildWarNav, findWarPath, navCellOf, navCenter, walk, NS } from './nav.js';
import { bldOf, bldNav, navStep, navReady, cellOf, stairAt, findInPath, cellPt, packNavs, unpackNavs } from './inav.js';
import { hrand } from '../engine/rng.js';
import { smokeBetween, ROCKET, nadeLand, nadePitch, THROW_PW } from '../engine/nades.js';
import { waterHere, SWIM } from '../engine/swim.js';
import { needsCare, medReach, personPoint, reachOK } from '../engine/interact.js';
import { canUse, needsKit } from '../engine/usebox.js';
import { canSupply } from '../engine/ammobox.js';
import { boxN, fixerOf } from './requests.js';
import { VEH, vehById, seatOf, toLocal, vehToWorld, kindOf, gunBlocked, clearTo, vehHides, vehPush } from './vehicles.js';
import { foeBase, zoneOf, keepOut } from './base.js';
import { vehGround, stepPaths, canDepart } from './drive.js';
import { driverThink, givePath, needGunner, FIGHTER } from './drivers.js';
import { pressOf } from './suppress.js';
import { EYE, eyesOf, gazeOf, gazeK, lensOf, seatLens, glassOf, seeRate, blendK, luckOf, shareK, forget, doubt, tell, heardBy, TRACK, track, drift } from './eyes.js';

export const SQUAD = 8; // 分隊の人数
const SCAN_EVERY = 6;             // 見回す間隔（ステップ）
const KEEP_D = 2 / 3, KEEP_T = 0.3; // 狙う相手を替えない決まり（scan）: 近さの割合・見えなくなってからの秒
const G = 9.81;
// 武器の種類ごとの交戦距離 [近い, ちょうどよい, 遠い]
const RANGE = { smg: [0, 40, 110], pistol: [0, 25, 70], shotgun: [0, 15, 40], rifle: [0, 70, 220], lmg: [0, 70, 240], dmr: [20, 120, 320], sniper: [40, 220, 500] };
const SEC = (S, s) => Math.round(s / S.dt);

function rangeOf(a) { const W = curW(a); return RANGE[W ? W.cat : 'rifle'] || RANGE.rifle; }
const flagById = (S, id) => S.m.flags.find(f => f.id === id);
// 目標（拠点、TDM は場所）。TDM は分隊を4人ずつの組に分けて別々に動く
const goalKey = (S, a) => S.m.mode === 'tdm' ? a.team + ':' + a.squad + ':' + ((a.sqIdx || 0) >> 2) : a.team + ':' + a.squad;
export function goalOf(S, a) {
  const g = S.m.sqGoal && S.m.sqGoal[goalKey(S, a)];
  return typeof g === 'string' ? flagById(S, g) : g || null;
}

// ---- 指揮: チームごとに分隊へ目標を割り当てる（2 秒ごと）
//  前線と、前線の外の小競り合い（12-04 16:16「人の集まる前線と前線以外の各所で起こるゲリラ的戦闘という要素たちに欠けている」）:
//   ・前線（残りの分隊）: 自分の陣地にいちばん近い取れていない拠点 2 つ（攻める）と、敵にいちばん近い自分の拠点 1 つ（守る）。
//     攻めを厚く（攻め 2 : 2 : 守り 1 の割り）。敵が来ている自分の拠点には、まず 1 分隊ずつ
//     （第4段階で直した: 前は、選び直すたびに並びの先頭を選んでいて、前線の分隊がみんな同じ拠点へ向かい、ほかの拠点は空いたままだった。
//      今は、ほかの分隊が向いている先を数えて、足りない所から埋める）
//   ・負けている側（持っている拠点が相手より少ない）: 敵が来ていない拠点には守りを置かず、後ろの守りも前線に出して、残りをいちばん取りやすい 1 か所へ集める。
//     取りやすさは、自分の拠点か本陣からの近さと、そこにいると味方が知っている敵（8 秒以内に見た）の数。勝っている側の動きは変えない
//   ・回り込み（分隊が 3 つ以上で 1 つ、7 つ以上で 2 つ）: 前線から遠い、敵の後ろの拠点を少人数で襲う。前線を避けて横へ大きく回る中継点を通ってから向かう
//   ・後ろの守り（分隊が 5 つ以上で 1 つ）: 前線から遠い自分の拠点に残り、回り込んで来る敵を迎える
//   目標は 45〜75 秒は変えない（行ったり来たりしない）。攻めの目標を取り終えた・守る必要がなくなった時は選び直す
//  役目は分隊の並び（i 番目・全部で n）で決める: 最後が回り込み（3 つ以上）、その前が後ろの守り（5 つ以上）、その前がもう 1 つ回り込み（7 つ以上）
const ROLE = (i, n) => n >= 3 && i === n - 1 ? 'raid' : n >= 5 && i === n - 2 ? 'guard' : n >= 7 && i === n - 3 ? 'raid' : 'front';
export function command(S, w) {
  const m = S.m;
  if (m.mode === 'tdm') return commandTdm(S, w);
  m.sqGoal = m.sqGoal || {}; m.sqT = m.sqT || {}; m.sqRole = m.sqRole || {};
  const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  for (let t = 0; t < 2; t++) {
    const hq = { x: m.hq[t][0], z: m.hq[t][1] }, ehq = { x: m.hq[1 - t][0], z: m.hq[1 - t][1] };
    const squads = new Map();
    for (const a of S.actors) if (a.team === t && a.squad != null) { if (!squads.has(a.squad)) squads.set(a.squad, []); squads.get(a.squad).push(a); }
    const near = (f, team) => S.actors.some(b => b.team === team && b.alive && !b.down && Math.hypot(b.x - f.x, b.z - f.z) < f.r * 2.2);
    const own = m.flags.filter(f => f.owner === t), notOwn = m.flags.filter(f => f.owner !== t), eOwn = m.flags.filter(f => f.owner === 1 - t);
    const mine = own.concat([hq]), theirs = eOwn.concat([ehq]);
    const dMin = (f, L) => Math.min(...L.map(q => dist(f, q)));
    // 前線: 攻める 2 つ（自分の陣地に近い順）・守る 1 つ（敵に近い自分の拠点）・敵が来ている自分の拠点
    const atk = notOwn.slice().sort((p, q) => dMin(p, mine) - dMin(q, mine)).slice(0, 2);
    const threatened = own.filter(f => near(f, 1 - t));
    const hold = own.slice().sort((p, q) => dMin(p, theirs) - dMin(q, theirs)).slice(0, 1);
    const frontC = atk.length ? atk[0] : hold.length ? hold[0] : ehq;
    const losing = eOwn.length > own.length, seen = (f) => { let c = 0; if (m.intel) for (const p0 of m.intel[t].values()) { const p = p0.at != null && S.t < p0.at ? p0.old : p0; if (p && S.t - p.t <= SEC(S, 8) && Math.hypot(p.x - f.x, p.z - f.z) < f.r * 2.2) c++; } return c; };
    const ease = (f) => dMin(f, mine) + 12 * seen(f), easy = losing && notOwn.length ? notOwn.map(f => [ease(f), f]).sort((p, q) => p[0] - q[0])[0][1] : null;
    const cycle = easy ? [easy] : (atk.length ? [atk[0], atk[1] || atk[0], atk[0], atk[1] || atk[0]] : []).concat(hold);
    // 回り込み: 敵の拠点のうち前線から遠い順（前線の攻める目標は除く）。後ろの守り: 自分の拠点のうち前線から遠い順（敵が来ていればそこ）
    const raidT = eOwn.filter(f => !atk.includes(f)).sort((p, q) => dist(q, frontC) - dist(p, frontC));
    const guardT = threatened.filter(f => !hold.includes(f)).concat(own.filter(f => !hold.includes(f)).sort((p, q) => dist(q, frontC) - dist(p, frontC)));
    const ids = [...squads.keys()].sort((p, q) => p - q), n = ids.length, roleOf = (i) => { const r = ROLE(i, n); return losing && r === 'guard' ? 'front' : r; };
    // 前線の分隊 key の行き先: ほかの前線の分隊が向かっている分を除いて、まだ足りない所
    const front = (key) => {
      const c = new Map(); for (const [i, q] of ids.entries()) { const g = m.sqGoal[t + ':' + q]; if (t + ':' + q === key || roleOf(i) !== 'front' || !g) continue; const id = typeof g === 'object' ? g.via : g; c.set(id, (c.get(id) || 0) + 1); }
      const want = threatened.slice(); for (let i = 0; cycle.length && want.length < n; i++) want.push(cycle[i % cycle.length]);
      for (const f of want) { const k = c.get(f.id) || 0; if (k > 0) c.set(f.id, k - 1); else return f; }
      return want[0] || m.flags[0];
    };
    for (const [si, sq] of ids.entries()) {
      const key = t + ':' + sq, cur = m.sqGoal[key], role = roleOf(si);
      m.sqRole[key] = role;
      // 分隊長（人）が決めた目標はそのまま（攻める目標は奪い終えると解ける）
      const od = m.sqOrder && m.sqOrder[key];
      if (od && flagById(S, od.f)) { m.sqGoal[key] = od.f; continue; }
      const mem = squads.get(sq).filter(a => a.alive && !a.down);
      const cx = mem.length ? mem.reduce((s2, a) => s2 + a.x, 0) / mem.length : hq.x, cz = mem.length ? mem.reduce((s2, a) => s2 + a.z, 0) / mem.length : hq.z;
      // 回り道の中継点に着いた（25m）か、時間が過ぎた: 本当の目標へ
      if (cur && typeof cur === 'object' && cur.via) { if (Math.hypot(cx - cur.x, cz - cur.z) < 25 || S.t > cur.until || mem.length === 0) { m.sqGoal[key] = cur.via; m.sqT[key] = S.t + SEC(S, 60); } continue; }
      const curF = typeof cur === 'string' ? flagById(S, cur) : null;
      const done = !curF || (role !== 'guard' && curF.owner === t && !threatened.includes(curF) && !hold.includes(curF));
      if (!done && S.t < (m.sqT[key] || 0)) continue;
      let tg = null;
      if (role === 'raid' && raidT.length) tg = raidT[(sq >> 3) % raidT.length];
      else if (role === 'guard' && guardT.length) tg = guardT[0];
      else tg = front(key);
      if (!tg) continue;
      m.sqT[key] = S.t + SEC(S, 45 + 30 * hrand(S.seed + t, sq, 77));
      // 回り込み: 前線を避けて横へ大きく回る中継点（目標までの 55% の所から、前線と反対の横へ 40〜90m）
      if (role === 'raid' && tg !== frontC) {
        const dx = tg.x - cx, dz = tg.z - cz, L = Math.hypot(dx, dz) || 1;
        if (L > 120) {
          let px = -dz / L, pz = dx / L;
          const mx = cx + dx * 0.55, mz = cz + dz * 0.55;
          if ((mx + px - frontC.x) ** 2 + (mz + pz - frontC.z) ** 2 < (mx - px - frontC.x) ** 2 + (mz - pz - frontC.z) ** 2) { px = -px; pz = -pz; }
          const off = Math.min(90, Math.max(40, L * 0.35)), R = m.rect;
          const [x, z] = outOfBase(S, t, Math.max(R[0] + 15, Math.min(R[2] - 15, mx + px * off)), Math.max(R[1] + 15, Math.min(R[3] - 15, mz + pz * off)));
          const [lx, lz] = onLand(S, w, x, z, t);
          m.sqGoal[key] = { id: 'wp' + key + ':' + tg.id, x: lx, z: lz, r: 14, via: tg.id, until: S.t + SEC(S, 90) };
          continue;
        }
      }
      m.sqGoal[key] = tg.id;
    }
  }
}

// 敵の本陣（base.js）の中の点を、その 25m 外へ出す。まっすぐ外が戦場の外なら、戦場の中へ向くまで回す
export function outOfBase(S, team, x, z) {
  if (!foeBase(S, team, x, z, 25)) return [x, z];
  const h = S.m.hq[1 - team], own = S.m.hq[team], R = zoneOf(S).r + 25, r = S.m.rect, home = Math.atan2(own[0] - h[0], own[1] - h[1]);
  const a0 = Math.hypot(x - h[0], z - h[1]) < 1 ? home : Math.atan2(x - h[0], z - h[1]), turn = Math.sin(home - a0) >= 0 ? 1 : -1;
  for (let k = 0; k <= 12; k++) { const a = a0 + turn * k * Math.PI / 12, X = h[0] + Math.sin(a) * R, Z = h[1] + Math.cos(a) * R; if (X > r[0] + 10 && X < r[2] - 10 && Z > r[1] + 10 && Z < r[3] - 10) return [X, Z]; }
  return [h[0] + Math.sin(home) * R, h[1] + Math.cos(home) * R];
}
// ---- 水（12-25 17:19）: 水の中では撃てず、手も使えない（人と同じ）。ボットは、待つ所・隠れる所を水の中に選ばず、泳いでいる間は止まらない
const WADE = 0.5; // この深さまでは、しゃがんでも撃てる（人は 0.55m より深いとしゃがめない: move.js）
const deepAt = (w, x, z) => { const q = waterHere(w, x, z); return !!q && q.d > WADE; };
// (x, z) が水の中なら、いちばん近い岸の点（戦場の中で、敵の本陣でない所。80m までになければそのまま）
function onLand(S, w, x, z, team) {
  if (!deepAt(w, x, z)) return [x, z];
  const r = S.m.rect;
  for (let d = 4; d <= 80; d += 4) for (let k = 0; k < 16; k++) { const X = x + Math.sin(k * Math.PI / 8) * d, Z = z + Math.cos(k * Math.PI / 8) * d; if (X > r[0] + 8 && X < r[2] - 8 && Z > r[1] + 8 && Z < r[3] - 8 && !deepAt(w, X, Z) && !foeBase(S, team, X, Z, 25)) return [X, Z]; }
  return [x, z];
}
// いちばん近い岸（16 の向き。同じくらいなら、敵 foe に近づかない方）。70m までになければ null
function shoreOf(S, w, a, foe) {
  const r = S.m.rect, d0 = foe ? Math.hypot(foe.x - a.x, foe.z - a.z) : 0; let best = null, bs = 1e9;
  for (let k = 0; k < 16; k++) {
    const ux = Math.sin(k * Math.PI / 8), uz = Math.cos(k * Math.PI / 8);
    for (let d = 1.5; d <= 70 && d < bs; d += 1.5) {
      const x = a.x + ux * d, z = a.z + uz * d; if (deepAt(w, x, z)) continue;
      const s = d + (foe ? 0.5 * Math.max(0, d0 - Math.hypot(foe.x - x, foe.z - z)) : 0);
      if (s < bs && x > r[0] + 4 && x < r[2] - 4 && z > r[1] + 4 && z < r[3] - 4 && !foeBase(S, a.team, x, z, 4)) { bs = s; best = { x: x + ux * 1.5, z: z + uz * 1.5 }; }
      break;
    }
  }
  return best;
}
const wasShot = (S, a) => !!a.lastHit && a.lastHit.by >= 0 && S.t - a.lastHit.t < SEC(S, 4);
// 水の中の動き。敵が見える・撃たれた（4 秒）: いちばん近い岸へ泳ぎ、足がついたら撃ちながら上がる。前は、撃てないのに泳ぐのをやめて、敵の方を向いて止まっていた
//  1: この入力で決まり・2: 泳いでいて、敵は見えない（向かう先へ泳ぎ続ける）・0: 水の中でない
function inWater(S, w, a, inp, tgt, ctx, sk, dt, rEff, rMax, stop = false) {
  const ai = a.ai; if (!a.swim && !ai.shore) return 0;
  const q = waterHere(w, a.x, a.z); if (!q || q.d <= WADE) { ai.shore = null; return 0; }
  const hot = tgt || wasShot(S, a);
  if (a.swim) { ai.cov = null; ai.peek = null; ai.bound = null; if (!hot && !stop) { ai.shore = null; return 2; } }
  if (!ai.shore || S.t > ai.shore.until) { const p = shoreOf(S, w, a, tgt || ai.threat); ai.shore = p ? { ...p, until: S.t + SEC(S, 6) } : null; }
  if (!ai.shore) return a.swim ? 2 : 0;
  if (a.swim) {
    // 前の行き先の道が、岸の近くで終わっている時も、岸への道を作り直す（moveToPoint は 4m までを同じ行き先と見るので、前の道の終わりで止まった。12-26）
    if (ai.pathTo && Math.hypot(ai.pathTo[0] - ai.shore.x, ai.pathTo[1] - ai.shore.z) > 1) ai.repath = true;
    moveToPoint(S, w, a, inp, [ai.shore.x, ai.shore.z], ctx, sk, dt, { sprint: true, face: true });
  }
  else {
    if (tgt) fight(S, w, a, inp, tgt, ctx, sk, dt, rEff, rMax); else inp.yaw = turnToward(a.yaw, yawTo(ai.shore.x - a.x, ai.shore.z - a.z), sk.turn * Math.PI / 180 * dt);
    steerToward(a, inp, ai.shore.x, ai.shore.z, 1);
  }
  inp.stance = 0;
  return 1;
}
// TDM: 組ごとに、いちばん近い敵のあたり（少しずらす）へ。着いたか 10 秒で選び直す
function commandTdm(S, w) {
  const m = S.m, R = m.rect;
  const groups = new Map();
  for (const a of S.actors) if (a.team >= 0 && a.team < 2 && a.squad != null && a.alive && !a.down) { const k = goalKey(S, a); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(a); }
  m.sqGoal = m.sqGoal || {};
  for (const [key, mem] of groups) {
    const cur = m.sqGoal[key];
    if (cur && S.t < cur.until && !mem.some(a => Math.hypot(a.x - cur.x, a.z - cur.z) < cur.r)) continue;
    const t = mem[0].team;
    let cx = 0, cz = 0; for (const a of mem) { cx += a.x; cz += a.z; } cx /= mem.length; cz /= mem.length;
    let best = null, bd = 1e9;
    for (const e of S.actors) if (e.team === 1 - t && e.alive && !e.down) { const d = Math.hypot(e.x - cx, e.z - cz); if (d < bd) { bd = d; best = e; } }
    const n = key.length * 7 + S.t;
    let x = best ? best.x + (hrand(S.seed, n, 91) - 0.5) * 40 : R[0] + (R[2] - R[0]) * hrand(S.seed, n, 92);
    let z = best ? best.z + (hrand(S.seed, n, 93) - 0.5) * 40 : R[1] + (R[3] - R[1]) * hrand(S.seed, n, 94);
    x = Math.max(R[0] + 8, Math.min(R[2] - 8, x)); z = Math.max(R[1] + 8, Math.min(R[3] - 8, z));
    [x, z] = onLand(S, w, x, z, t);
    m.sqGoal[key] = { id: 'pt' + S.t + key, x, z, r: 12, until: S.t + 600 };
  }
}

// 出撃する場所（ボット。コンクエストだけ）: 分隊の目標に一番近い、自分の持っている拠点（敵が近くにいない）。なければ本陣
export function botSpawnPoint(S, a) { const L = botSpawnList(S, a); return L.length ? { flag: L[0] } : null; }
// 出たい順（分隊の目標に近い順。本陣より近い物だけ）。先の物が安全でなければ次へ（modes/war.js）
export function botSpawnList(S, a) {
  const m = S.m;
  if (m.mode !== 'conquest') return [];
  const goal = m.sqGoal && flagById(S, m.sqGoal[a.team + ':' + a.squad]); if (!goal) return [];
  const [hx, hz] = m.hq[a.team], d0 = Math.hypot(hx - goal.x, hz - goal.z), dOf = (f) => Math.hypot(f.x - goal.x, f.z - goal.z);
  return m.flags.filter(f => f.owner === a.team && !f.contested && dOf(f) < d0).sort((p, q) => dOf(p) - dOf(q)).map(f => f.id);
}

// ---- 遮蔽物の表（道の格子と同じ 2m のマス）: マスの中の一番高い物の、地面からの高さ（0.1m 単位）と、茂み
function coverOf(w, nav) {
  if (nav.cover) return nav.cover;
  const { W, D } = nav, H = new Uint8Array(W * D), bush = new Uint8Array(W * D);
  const put = (x0, z0, x1, z1, h) => {
    const i0 = Math.max(0, Math.floor(x0 / NS)), i1 = Math.min(W - 1, Math.floor(x1 / NS)), j0 = Math.max(0, Math.floor(z0 / NS)), j1 = Math.min(D - 1, Math.floor(z1 / NS));
    const v = Math.max(0, Math.min(255, Math.round(h * 10)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (H[j * W + i] < v) H[j * W + i] = v;
  };
  for (const b of w.boxes) {
    if (!b.alive || b.hide && b.kind !== 'wall') continue;
    const g = heightAt(w, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    if (b.y0 > g + 0.6) continue; // 地面から離れた物（屋根・窓の上）
    const h = b.y1 - g;
    if (h < 0.5) continue;
    // 細い柱・柵の横木は遮蔽物にしない
    if (Math.min(b.x1 - b.x0, b.z1 - b.z0) < 0.12 && Math.max(b.x1 - b.x0, b.z1 - b.z0) < 0.5) continue;
    put(b.x0, b.z0, b.x1, b.z1, Math.min(3, h));
  }
  for (const c of w.cyls) if (c.alive && c.r > 0.15) put(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r, Math.min(3, c.y1 - heightAt(w, c.x, c.z)));
  for (const b of w.bushes || []) {
    const i0 = Math.max(0, Math.floor((b.x - b.r * 0.8) / NS)), i1 = Math.min(W - 1, Math.floor((b.x + b.r * 0.8) / NS)), j0 = Math.max(0, Math.floor((b.z - b.r * 0.8) / NS)), j1 = Math.min(D - 1, Math.floor((b.z + b.r * 0.8) / NS));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) bush[j * W + i] = Math.max(bush[j * W + i], Math.min(255, Math.round(b.h * 10)));
  }
  // 地形の段（壕の縁・土手）: となりのマスの地面が 0.8m 以上高いと、その向きの遮蔽物
  const gh = new Float32Array(W * D);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) gh[j * W + i] = heightAt(w, (i + 0.5) * NS, (j + 0.5) * NS);
  nav.cover = { H, bush, gh };
  return nav.cover;
}
// マス k から敵（tx, tz）の向きの遮蔽物: 0 なし・1 低い（しゃがむと隠れる・立つと撃てる）・2 高い（立っても隠れる。横へ身を出して撃つ）
const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
function coverAgainst(nav, cv, k, tx, tz) {
  const W = nav.W, i = k % W, j = (k - i) / W, cx = (i + 0.5) * NS, cz = (j + 0.5) * NS;
  const ang = Math.atan2(tz - cz, tx - cx), o = Math.round(ang / (Math.PI / 4)) & 7;
  let best = 0;
  for (const s of [0, -1, 1]) {
    const [di, dj] = DIRS[(o + s + 8) & 7], ii = i + di, jj = j + dj;
    if (ii < 0 || jj < 0 || ii >= W || jj >= nav.D) continue;
    const q = jj * W + ii;
    let h = cv.H[q] / 10;
    const step = cv.gh[q] - cv.gh[k];
    if (step > h) h = step;
    const v = h >= 1.45 ? 2 : h >= 0.75 ? 1 : 0;
    // まっすぐ前の物を一番に見る（斜めは半分）
    if (s === 0) best = Math.max(best, v); else if (v === 2 && best === 0) best = 1;
  }
  return best;
}
function bushAt(nav, cv, k) { return cv.bush[k] / 10; }

// 試合の始めに作っておく表（重い物。最初の見回しで作ると、そのステップが止まる）
export function warPrep(S, w) {
  const nav = buildWarNav(w, S.m.rect); coverOf(w, nav);
  treeGrid(w); bushGrid(w);
  if (S.m.mode === 'conquest') vehGround(S, w); // 乗り物の道の地図
}
// ---- 1ステップ: 全部のボットの入力
export function warThink(S, w, dt) {
  const out = {};
  const m = S.m;
  if (!m.cmdT || S.t - m.cmdT >= 120) { m.cmdT = S.t; command(S, w); }
  const nav = buildWarNav(w, m.rect), cv = coverOf(w, nav);
  // 見る相手の一覧（チームごと・生きていて倒れていない）と、場所を取ったマス（同じ所へ集まらない）
  const live = [[], []];
  for (const b of S.actors) if (b.alive && !b.down && !b.isDrone && b.team >= 0 && b.team < 2) live[b.team].push(b);
  m.claim = m.claim || new Map();
  if (S.t % 60 === 0) for (const [k, v] of m.claim) if (S.t > v.until || !S.byId[v.id] || !S.byId[v.id].alive) m.claim.delete(k);
  m.intel = m.intel || [new Map(), new Map()];
  // 味方から離れるための近所の表（4m のマス。毎ステップ1回）
  const near = [new Map(), new Map()];
  for (let t = 0; t < 2; t++) for (const b of live[t]) { const k = Math.floor(b.x / 4) * 8192 + Math.floor(b.z / 4); let L = near[t].get(k); if (!L) near[t].set(k, L = []); L.push(b); }
  // 道を作る予算（11-26）: 1 ステップで調べるマスは合わせて 16000 まで（前は 4 本まで・1 本 24000 マスで、長い道が重なると
  //  1 ステップ 12〜24ms 止まった。予算を超えた分は次のステップへ回す）
  // inavN: 建物の中の道を作り進めるのは 1 ステップ 12 区切りまで（パソコンで 2〜3ms。アパートは全部で 100ms ほど）
  // 同じ敵を狙っている味方の数（チームごと）: 遠くの 1 人に全員が一度に気づいて撃ち込まない（12-04 12:51）
  const focus = [new Map(), new Map()];
  for (let t = 0; t < 2; t++) for (const b of live[t]) if (b.ai && b.ai.tgt != null) focus[t].set(b.ai.tgt, (focus[t].get(b.ai.tgt) || 0) + 1);
  const ctx = { nav, cv, live, near, focus, paths: 4, pathBudget: 16000, covers: 6, inavN: 12, M: matchMem(S) };
  // 乗り物の道を探し進める（1 こまに決まったマス数まで）
  if (m.vq && m.vq.length) { const r = stepPaths(S, w, ctx.M); if (r) givePath(S, r[0], r[1]); }
  // 考える順番は毎ステップずらす（第4段階）: 道探しと遮蔽物探しの予算は、先に考えた人から使う。前はいつもチーム 0 の人からで、
  //  128 人では、予算が尽きた後に考える回数がチーム 1 で約 3 倍だった
  const L = S.actors, nL = L.length, off = (S.t * 37) % nL;
  for (let i = 0; i < nL; i++) {
    const a = L[(i + off) % nL];
    if (a.pid != null || !a.ai || a.ai.type !== 'war') continue;
    if (!a.alive) continue;
    out[a.id] = think(S, w, a, dt, ctx);
    if (S.nades.length && !a.veh && !a.down && !a.act) nadeKeep(S, a, out[a.id]);
  }
  return out;
}

// ボットの分隊長の要請（12-04 16:22）: 分隊ポイントがたまっていれば
//  砲撃: 攻める敵の拠点（60〜250m）に敵が 3 人以上いて、味方が 30m 以内にいない / 土のう: 自分の拠点を守っていて、まだ建てていない /
//  補給の投下: 分隊の 2 人以上の弾が 3 割より少ない（90 秒に 1 回）
function leaderCalls(S, w, a, inp, ctx) {
  const m = S.m, ai = a.ai, P = (m.sqp || {})[a.team + ':' + a.squad] || 0, foes = ctx.live[1 - a.team], mates = ctx.live[a.team];
  if (P < 100 || ai.tgt != null) return;
  const g = goalOf(S, a);
  // 爆撃（攻撃機が約 90m の列で落とす）: 敵の拠点に敵が多く、味方が 70m 以内にいない時
  if (callinOK(S, 'bomb') && P >= CALLIN.bomb.cost && !((m.bombCd || [0, 0])[a.team] > S.t) && g && g.owner === 1 - a.team) {
    const dG = Math.hypot(g.x - a.x, g.z - a.z);
    const nE = foes.filter(b => Math.hypot(b.x - g.x, b.z - g.z) < 30).length, nF = mates.some(b => Math.hypot(b.x - g.x, b.z - g.z) < 70);
    if (dG > 90 && dG < 250 && nE >= 3 && !nF) { pushAct(inp, { a: 'callin', k: 'bomb', tgt: [g.x, g.y || 0, g.z] }); return; }
  }
  if (callinOK(S, 'supply') && P >= 600 && S.t > (ai.supT || 0) && !(((m.sqCd || {})[a.team + ':' + a.squad + 'supply'] || 0) > S.t)) {
    const low = mates.filter(b => b.squad === a.squad && Math.hypot(b.x - a.x, b.z - a.z) < 40 && (() => { const wi = curWeapon(b); if (!wi) return false; const [inMag, res] = ammoCount(wi); const cap = wi.cap || (curW(b) || {}).mag || 30; return inMag + res < cap * 3 * 0.3; })()).length;
    // 箱は 30 秒ほどで降りる。自分の 15m ほど後ろ（敵から離れた側）へ
    if (low >= 2) { ai.supT = S.t + SEC(S, 90); pushAct(inp, { a: 'callin', k: 'supply', tgt: [a.x - Math.sin(a.yaw) * 15, a.y, a.z - Math.cos(a.yaw) * 15] }); return; }
  }
  if (callinOK(S, 'sandbag') && ai.hold && g && g.owner === a.team && ai.builtFor !== ai.hold.until && Math.hypot(ai.hold.x - a.x, ai.hold.z - a.z) < 1.5 && ai.hold.y == null) {
    ai.builtFor = ai.hold.until; pushAct(inp, { a: 'callin', k: P >= 400 && hrand(a.id, S.t, 61) < 0.3 ? 'hesco' : 'sandbag' });
  }
}

// 分隊で分け合う敵の場所（見えた・撃ってきた。8秒で古くなる）。伝わるまでの間・おおよその場所・届く範囲は eyes.js
const tellSquad = tell;
// at: 測るまん中（倒れた味方など）。知っているかどうかは a で決める
function nearestIntel(S, a, maxD = 140, at = a) {
  const I = S.m.intel[a.team], ai = a.ai;
  let best = null, bd = maxD;
  // 自分で見た敵は、自分で見た所のまま覚えている（知らせのような、おおよそではない）
  const mine = ai.tgtPos && ai.tgtId != null && S.t - (ai.seenT ?? -1e9) <= SEC(S, 8) ? { x: ai.tgtPos[0], y: ai.tgtPos[1], z: ai.tgtPos[2], t: ai.seenT, sq: a.squad } : null;
  if (mine) { const d = Math.hypot(mine.x - at.x, mine.z - at.z); if (d < bd) { bd = d; best = mine; } }
  for (const [id, p0] of I) {
    if (S.t - p0.t > SEC(S, 8)) { I.delete(id); continue; }
    if (mine && id === ai.tgtId) continue;
    const p = heardBy(S, a, p0); if (!p || S.t - p.t > SEC(S, 8)) continue;
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function think(S, w, a, dt, ctx) {
  const ai = a.ai, sk = SKILL[ai.skill || 'bot2'];
  const inp = baseInput(a);
  inp.stance = 0;
  if (a.down) return downThink(S, w, a, inp, ctx, sk, dt);
  // 乗り物（12-04 第 2 段）: 乗っている間は席で（銃座・荷台なら撃つ）。降りる時を決める
  if (a.veh) return rideThink(S, w, a, inp, ctx, sk, dt);
  if (a.act) {
    inp.mx = 0; inp.mz = 0; inp.stance = a.act.k === 'revive' || a.act.kind === 'box' ? 1 : a.stance;
    // 起こしている間は手元を向く（目をそらすと手当てが止まる。人と同じ）
    if (a.act.k === 'revive' && a.act.tgt) { const x = a.act.tgt[0] - a.x, z = a.act.tgt[2] - a.z; if (Math.hypot(x, z) > 0.3) inp.yaw = turnToward(a.yaw, yawTo(x, z), sk.turn * Math.PI / 180 * dt); }
    // 置いた箱を使っている間も交代で見回し、敵が見えた・撃たれたらやめる（人が撃つか走ってやめるのと同じ）。
    //  弾の補給は、敵が遠ければ（30m より）見えていても、主の銃の予備が 1/4 になるまでは続ける（第4段階）
    if (a.act.kind === 'box') {
      if ((S.t + a.id) % SCAN_EVERY === 0) scan(S, w, a, ctx, sk);
      const b = ai.tgt != null && S.t - (ai.seenT ?? -1e9) < SEC(S, 1) ? S.byId[ai.tgt] : null, sup = a.act.k === 'supply', k = sup ? spareK(a.inv.w[0]) : 1;
      //  弾の箱へ向かう時と同じく、遠い敵が一瞬見えただけ・遠すぎて撃たない時も続ける（やめてはまた使い始める、のくり返しにしない）
      if ((b && !(k < 0.25 && farFoe(a, b)) && !(sup ? onBox(S, a, b) && (glimpse(S, a) || tooFar(S, a, b)) : brief(S, a, b))) || (a.lastHit && a.lastHit.by >= 0 && S.t - a.lastHit.t < 3) || (sup && k >= 0.9)) pushAct(inp, { a: 'cancel' });
    }
    return inp;
  }
  // 敵の本陣に入りかけた・入った: まっすぐ外へ走って出る（人と同じ 10 秒の決まり。base.js）
  if (foeBase(S, a.team, a.x, a.z, 4)) { const [x, z] = outOfBase(S, a.team, a.x, a.z); moveToPoint(S, w, a, inp, [x, z, a.y], ctx, sk, dt, { sprint: true, face: true }); return inp; }
  // 地雷を置いた: 銃へ戻す
  if (ai.mineBack && S.t >= ai.mineBack) { ai.mineBack = 0; pushAct(inp, { a: 'switch', slot: 0 }); }
  // RPG を持ったまま（撃ち終えた・敵を見失った）: 銃へ戻す
  if (a.ws.slot === 3 && !(ai.rpgUntil && S.t < ai.rpgUntil) && !(ai.rpgLd && S.t < ai.rpgLd && ai.tgt == null && a.inv.rpg && !a.inv.rpg.in) && a.ws.st !== 'holster' && a.ws.st !== 'draw' && (!ai.selT || S.t - ai.selT > SEC(S, 1))) { ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); }
  // 見回す（交代で）
  if ((S.t + a.id) % SCAN_EVERY === 0) scan(S, w, a, ctx, sk);
  // 医療キット・弾薬箱などを手にしている時に敵が見えた: 銃へ戻す（主の銃が空で敵が遠い時の弾薬箱は、置き終えるまで持つ）
  if (ai.tgt != null && a.ws.slot === 2 && (a.ws.gear === 'medkit' || a.ws.gear === 'aidkit' || (isBox(a.ws.gear) && !noAmmo(a, S.byId[ai.tgt]))) && handsFree(a)) { ai.care = null; ai.putBox = null; pushAct(inp, { a: 'switch', slot: 0 }); }
  // 投げ物を手にしたまま、投げる途中ではなくなった（取り出している間に敵がまた見えた・投げるのをやめた）: 銃へ戻す。前は戻す所がなく、敵の前で撃たないまま立ち止まっていた（12-26）
  //  対人地雷・クレイモアも同じ（置く前に敵が見えた・行き先が変わった）
  if (a.ws.slot === 2 && ((a.ws.gear === 'frag' || a.ws.gear === 'smoke') ? S.t - (ai.nadeUse ?? -1e9) > 6 : (a.ws.gear === 'apmine' || a.ws.gear === 'clay') && S.t - (ai.mineUse ?? -1e9) > 6) && handsFree(a) && (!ai.selT || S.t - ai.selT > SEC(S, 0.5))) { ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); }
  // 分隊長の要請（8 秒ごと。war/callin.js）
  if ((S.t + a.id * 7) % SEC(S, 8) === 0 && isLead(S, a)) leaderCalls(S, w, a, inp, ctx);
  let tgt = ai.tgt != null ? S.byId[ai.tgt] : null;
  if (tgt && (!tgt.alive || tgt.down || S.t - (ai.seenT ?? -1e9) >= SEC(S, 6))) { if (!tgt.alive || tgt.down) { ai.tgtPos = null; ai.tgtId = null; ai.flank = null; ai.boxFirst = null; } ai.tgt = null; tgt = null; }
  const [, rEff, rMax] = rangeOf(a);
  // 撃たれた: 撃った方を覚えて、遮蔽物へ
  if (a.lastHit && a.lastHit.by >= 0 && S.t - a.lastHit.t < 3 && ai.hitSeen !== a.lastHit.t) {
    ai.hitSeen = a.lastHit.t;
    const b = S.byId[a.lastHit.by];
    if (b && b.team !== a.team) {
      // 人は撃たれた向きはおおよそ分かるが、居場所までは分からない（11-20。前は撃った相手のちょうどの位置を知り、分隊にも伝えていた）。
      //  向きは ±4〜11°（遠いほどずれる）、距離は ±20% ずれた所を「あのあたり」として見る・遮蔽物を選ぶ・分隊に伝える
      const dd = Math.hypot(b.x - a.x, b.z - a.z), err = (hrand(a.id, S.t, 41) - 0.5) * (0.14 + Math.min(0.24, dd / 400));
      const ang = yawTo(b.x - a.x, b.z - a.z) + err, r0 = dd * (0.8 + 0.4 * hrand(a.id, S.t, 42));
      const gx = a.x + Math.sin(ang) * r0, gz = a.z + Math.cos(ang) * r0;
      ai.threat = { x: gx, z: gz, y: b.y, t: S.t }; ai.wantCover = true;
      tell(S, a, { id: b.id, x: gx, z: gz, y: b.y }, 0.5); // ずらした「あのあたり」を伝える
      if (!tgt) { ai.look = [gx, b.y + 1.3, gz]; ai.lookT = S.t; }
    }
  }
  // 弾がかすめた（当たっていない）: 来た方へ、おおよそ（±8〜16°）目を向ける。居場所は分からない（0.1.159）
  else if (a.whizT != null && S.t - a.whizT < 3 && !tgt && S.t - (ai.lookT ?? -1e9) > SEC(S, 1.5)) {
    const b = S.byId[a.whizBy], dd = b ? Math.hypot(b.x - a.x, b.z - a.z) : 0; if (b && b.team !== a.team && dd > TRACK.near) { const y = yawTo(b.x - a.x, b.z - a.z) + (hrand(a.id, S.t, 48) - 0.5) * (0.28 + Math.min(0.28, dd / 400)); ai.look = [a.x + Math.sin(y) * 60, b.y + 1.3, a.z + Math.cos(y) * 60]; ai.lookT = S.t; }
  }
  // 続けて撃たれて押さえ込まれている（0.1.160。suppress.js）: 来る向きはおおよそ分かる（±10〜20°・距離 ±35%）。物陰へ。相手が見えていなければ、味方にも伝える
  if (pressOf(S, a) > 0.5 && a.whizT != null && S.t - a.whizT < 30 && S.t - (ai.pressT ?? -1e9) > SEC(S, 1.5)) {
    ai.pressT = S.t; ai.wantCover = true; const b = S.byId[a.whizBy];
    if (!tgt && b && b.alive && b.team !== a.team) { const dd = Math.hypot(b.x - a.x, b.z - a.z), y = yawTo(b.x - a.x, b.z - a.z) + (hrand(a.id, S.t, 352) - 0.5) * (0.35 + Math.min(0.35, dd / 400)), r0 = dd * (0.65 + 0.7 * hrand(a.id, S.t, 353)), gx = a.x + Math.sin(y) * r0, gz = a.z + Math.cos(y) * r0; ai.threat = { x: gx, z: gz, y: b.y, t: S.t }; tell(S, a, { id: b.id, x: gx, z: gz, y: b.y }); }
  }
  // 弾が尽きる（11-27 からボットの弾も減る）: 主の銃が空なら拳銃へ、戻ったら主の銃へ。少なくなったら近くの弾薬箱へ
  ammoSwitch(S, a, inp, tgt);
  // 弾倉（敵が見えていないときに込める）
  const wi = curWeapon(a);
  const lowMag = wi ? (() => { const [inMag] = ammoCount(wi); const cap = wi.cap || (curW(a) || {}).mag || 30; return inMag < cap * 0.45 && worthLoad(wi); })() : false;

  // ---- 倒れた仲間を起こす・自分の手当て（敵が見えていないとき）
  //  敵を覚えていても、1.5 秒見えていなければ起こしに行く（前は 6 秒たつまで待ち、向かう人が決まっていても、ほとんど間に合わなかった）
  //  弾が尽きた人（out）の用事は 1 つずつ（12-27。★19）: 起こしに行く途中は、遠い敵が一瞬見えただけで箱へ替えない。敵が見えて箱へ向かい始めたら（boxFirst）、その敵が倒れるか、弾を足すまで、起こしに戻らない。
  //   前は、敵が見え隠れするたびに行き先が入れ替わり、箱にも、倒れた味方にも着けなかった
  const out = !!tgt && noAmmo(a, tgt), toBox = ai.boxFirst != null && ai.boxFirst === ai.boxGo && S.t <= ai.boxTo && rounds(a.inv.w[0]) === 0;
  if (tgt && !toBox && (!fighting(S, a) || (ai.reviving != null && brief(S, a, tgt))) && tryRevive(S, w, a, inp, ctx, sk, dt)) return inp;
  //  主の銃が空で敵が遠い: 撃ち合いを切って弾を足す（自分の箱を置くか、箱へ行く。前は、遠くの敵と拳銃で撃ち合い続けていた。第4段階）
  if (out && !a.swim && (toPlace(S, a, inp, ctx) || toAmmo(S, w, a, inp, ctx, sk, dt))) { if (ai.boxGo != null) { ai.reviving = null; ai.boxFirst = ai.boxGo; } return inp; } // 泳いでいる間は、岸へ（inWater）
  //  弾の箱へ向かい始めていたら、遠い敵が一瞬見えただけでは戻らない（12-27 05:02。onBox）。前は、物陰へ戻って 3〜6 秒待ち、また一歩出て同じ敵が見える、をくり返した
  if (tgt && onBox(S, a, tgt) && glimpse(S, a) && toAmmo(S, w, a, inp, ctx, sk, dt)) return inp;
  // 敵を見てから新しい用事は始めない。向かっていた要請・置いたキットだけを続ける。
  if (tgt && !toBox && ai.reviving == null && brief(S, a, tgt)) {
    if (ai.req?.walking && serveReq(S, w, a, inp, ctx, sk, dt, true)) return inp;
    if (ai.kitGo != null && toKit(S, w, a, inp, ctx, sk, dt)) return inp;
  }
  if (!tgt) {
    if (!toBox && tryRevive(S, w, a, inp, ctx, sk, dt)) return inp;
    // 味方の要請（11-27 16:51。requests.js）: 弾薬箱を届ける・治しに行く・ついて行く・守る
    if (!ai.req) bringAmmo(S, a, ctx);
    if (ai.req && serveReq(S, w, a, inp, ctx, sk, dt)) return inp;
    // 治療（人と同じ道具と規則。11-27 からの「そばにいるだけで治す」はやめた）: 衛生は手持ちのキットで治す・置く。診られている人は待つ。
    //  傷ついた人は、近くに置いたキットがあれば使い、なければ包帯
    if (S.t - (ai.seenT ?? -1e9) > SEC(S, 2)) {
      if (toHeal(S, w, a, inp, ctx, sk, dt)) return inp;
      if (ai.nurse && S.t - ai.nurse.t <= 2) { inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.stance = 1; return inp; }
      if (toKit(S, w, a, inp, ctx, sk, dt)) return inp;
    }
    if ((a.hp < a.maxHp * 0.5 || a.bleed > 0) && S.t - (ai.seenT ?? -1e9) > SEC(S, 3) && a.inv.gear.some(g => g.id === 'bandage' && g.n > 0) && a.ws.st === 'ready' && !ai.reviving && !a.swim) { pushAct(inp, { a: 'gear', id: 'bandage' }); inp.stance = 1; return inp; } // 水の中では使えない（前は、断られ続けて水の中で止まった）
    if (toPlace(S, a, inp, ctx)) return inp;
    if (lowMag && a.ws.st === 'ready') pushAct(inp, { a: 'reload' });
    else loadRpg(S, a, inp);
    if ((S.t - (ai.seenT ?? -1e9) > SEC(S, 3) || noAmmo(a)) && toAmmo(S, w, a, inp, ctx, sk, dt)) return inp;
    if (S.t - (ai.seenT ?? -1e9) > SEC(S, 4) && toRepair(S, w, a, inp, ctx, sk, dt)) return inp;
  } else if (ai.repV != null) { ai.repV = null; ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); }

  // ---- 水の中: 止まらない
  const wet = inWater(S, w, a, inp, tgt, ctx, sk, dt, rEff, rMax);
  if (wet === 1) return inp;
  // ---- 撃ち合い
  if (wet) { /* 泳いでいる: 撃てないので、向かう先へ泳ぎ続ける */ }
  else if (tgt) { if (fight(S, w, a, inp, tgt, ctx, sk, dt, rEff, rMax) || (onBox(S, a, tgt) && toAmmo(S, w, a, inp, ctx, sk, dt))) return inp; } // 遠すぎて撃たずに進む時は、目標の拠点より先に、向かっていた箱へ
  else if (ai.tgtPos && S.t - (ai.seenT ?? -1e9) < SEC(S, ai.clearing != null ? 22 : 9) && ai.tgtId != null) { if (lost(S, w, a, inp, ctx, sk, dt)) return inp; }
  // 何かいる所を、倍率のある照準器でのぞいて確かめる（足を止める。最大 3 秒。見つけた・撃たれた・時間が過ぎたらやめる）
  else if (ai.glass && S.t < ai.glass.until && !((a.supp || 0) > 0.15) && a.ws.st === 'ready' && a.ws.slot === 0 && a.ground !== false) {
    const e = eyeAI(S, a), g = ai.glass, h = Math.hypot(g.x - e[0], g.z - e[2]), st = sk.turn * Math.PI / 180 * dt;
    inp.yaw = turnToward(a.yaw, yawTo(g.x - e[0], g.z - e[2]) + (g.sweep ? g.sweep * Math.sin((S.t - g.t) * dt * 1.6) : 0), st); inp.pitch = a.pitch + Math.max(-st, Math.min(st, Math.atan2(g.y - e[1], h) - a.pitch));
    inp.ads = true; inp.mx = inp.mz = 0; inp.stance = Math.max(1, a.stance | 0); return inp;
  }
  else if (ai.look && S.t - ai.lookT < SEC(S, 1.5)) { const e = eyeAI(S, a); inp.yaw = turnToward(a.yaw, yawTo(ai.look[0] - e[0], ai.look[2] - e[2]), sk.turn * Math.PI / 180 * dt); inp.pitch = a.pitch * 0.9; ai.lookLock = true; }

  // ---- 味方の運転する車が近くに止まっていれば乗る（目標の拠点が遠い時）
  if (!tgt && boardThink(S, w, a, inp, ctx, sk, dt)) return inp;
  // ---- 目標の拠点へ（または拠点で守る）。音の方へ振り向いている間は、向きを変えずに歩く（振り向きを道の向きで消さない）
  objective(S, w, a, inp, ctx, sk, dt);
  if (wet && !(Math.hypot(inp.mx, inp.mz) > 0.3)) inWater(S, w, a, inp, tgt, ctx, sk, dt, rEff, rMax, true); // 行き先で止まる所だった: 岸へ
  ai.lookLock = false;
  return inp;
}

// ---- 乗り物
// 乗る: 味方が運転席にいて、ゆっくり（2m/s まで）、空いた席がある車が 30m 以内。目標の拠点が車から 90m より遠い。
//  銃座が空いていれば銃座、なければ運転席のほかの空いた席。降りてから 20 秒は乗らない
//  ボットが運転する車: 人を待っている間（drivers.js の load）と、撃つ人のいない戦う車だけ（行き先が同じ向きの時）
//  だれも乗っていない車（第4段階 作業6.10）: 25m 以内にあり、目標が遠ければ（戦う車なら近くても）運転する。敵の車でもよい。人が乗っていた車は 60 秒は取らない
function boardThink(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai;
  if (!S.veh || !S.veh.length || S.t - (ai.vehOutT ?? -1e9) < SEC(S, 20)) return false;
  if (ai.board == null || (S.t + a.id) % 30 === 0) {
    ai.board = null; ai.wheel = false;
    const g = goalOf(S, a), hy = Math.max(a.y, heightAt(w, a.x, a.z)); // 自分のいる所の高さ
    let best = null, bd = Infinity, wheel = false;
    for (const v of S.veh) {
      if (v.dead || Math.abs(v.spd) > 2) continue;
      const far = Math.hypot(v.x - a.x, v.z - a.z); if (far > 45 || Math.abs(v.y - hy) > 1.5 + far * 0.15) continue; // 橋の上の車へ、下から乗ろうとしない（真下で押し続けて止まっていた）
      if (v.seats[0] == null) {
        const d = far + 5; if (far < 25 && d < bd && canTake(S, w, a, v, g)) { bd = d; best = v; wheel = true; }
        continue;
      }
      if (v.team !== a.team) continue;
      const dr = S.byId[v.seats[0]], bot = !!(dr && dr.ai);
      // 戦車の乗員（12-04 15:11: 運転手は撃てない 3 人乗りのまま。代わりに、止まった戦車の空いた砲手・車長の席へ 45m 以内のボットが乗る。
      //  目標の遠さは見ない。運転する人の分隊の仲間を先に（近さを 0.6 倍で見る））
      const crew = crewFree(v);
      // 空いた席の数より多くは向かわない（みんなで 1 台へ走らない）
      const free = crew || v.seats.filter((q, i) => i > 0 && q == null).length;
      if (free <= 0 || S.actors.filter(b => b.ai && b.ai.board === v.id).length >= free) continue;
      if (bot) {
        const dg = goalOf(S, dr), load = dr.ai.drv && dr.ai.drv.ph === 'load', same = dr.squad === a.squad || (g && dg && Math.hypot(g.x - dg.x, g.z - dg.z) < 150);
        if (!same || !(load || (FIGHTER.has(kindOf(v)) && needGunner(v)))) continue;
      }
      if (!crew && g && Math.hypot(g.x - v.x, g.z - v.z) < 90) continue;
      const sq = dr && dr.squad != null && dr.squad === a.squad ? 0.6 : 1;
      const d = far * sq; if (d < (crew ? 45 : 30) && d < bd) { bd = d; best = v; wheel = false; }
    }
    if (best) { ai.board = best.id; ai.wheel = wheel; }
  }
  const v = ai.board != null ? vehById(S, ai.board) : null;
  if (!v || v.dead || (ai.wheel && (v.noB || 0) > S.t) || (v.seats[0] == null) !== !!ai.wheel || Math.abs(v.spd) > 2) { ai.board = null; return false; }
  const exit = !ai.wheel || canDepart(S, w, v);
  if (exit === false) { ai.board = null; return false; }
  const D = VEH[v.type];
  let seat = ai.wheel ? 0 : D.seats.findIndex((s, i) => s.gun && v.seats[i] == null);
  if (seat < 0) seat = D.seats.findIndex((s, i) => i > 0 && v.seats[i] == null);
  if (seat < 0) { ai.board = null; return false; }
  //  乗る口の前がほかの車でふさがっていれば、反対側・前・後ろから（車体から 2.6m までなら、人もどこからでも乗れる。12-27。★21）。前は、着けない口の近くで、車がいなくなるまで立っていた
  const s = D.seats[seat], at = (dx, dz) => [v.x + dz * Math.sin(v.yaw) + dx * Math.cos(v.yaw), v.z + dz * Math.cos(v.yaw) - dx * Math.sin(v.yaw)];
  const DP = [at(s.door[0], s.door[1]), at(-s.door[0], s.door[1]), at(0, D.L / 2 + 0.6), at(0, -D.L / 2 - 0.6)], [px, pz] = DP.find(p => !underCar(S, p[0], p[1], v)) || DP[0];
  if (Math.hypot(px - a.x, pz - a.z) < 1.6 || Math.hypot(v.x - a.x, v.z - a.z) < D.L / 2 + 0.9) {
    if (exit == null) return true;
    pushAct(inp, { a: 'vehIn', id: v.id, seat }); ai.board = null; return true;
  }
  moveToPoint(S, w, a, inp, [px, pz, v.y], ctx, sk, dt, { sprint: Math.hypot(px - a.x, pz - a.z) > 8, face: true });
  return true;
}
// 空の車を運転してよいか: 守られている敵の車・ひどく傷んだ車・足回りの壊れた車・道のなかった車は取らない。人が乗っていた車は 60 秒おく。1 分隊に 1 台・1 台に 1 人
function canTake(S, w, a, v, g) {
  if (!v.seats.every(q => q == null) || !g || v.prot && v.team !== a.team || v.hp < v.hp0 * 0.4 || (v.trk != null && v.trk > S.t) || (v.noB || 0) > S.t || S.t - (v.hdr ?? -1e9) < SEC(S, 60) || Math.abs(v.spd) > 1) return false;
  if (Math.hypot(g.x - v.x, g.z - v.z) < (FIGHTER.has(kindOf(v)) ? 60 : 160)) return false;
  if (S.actors.some(b => b.ai && b !== a && b.ai.board === v.id && b.ai.wheel)) return false;
  return !S.veh.some(u => !u.dead && u.team === a.team && u.seats.some(q => q != null && S.byId[q] && S.byId[q].squad === a.squad)) && canDepart(S, w, v) !== false;
}
// 戦車の空いた乗員の席（砲手・車長）の数
function crewFree(v) {
  const D = VEH[v.type]; if (!D.tank) return 0;
  let n = 0; for (let i = 1; i < D.seats.length; i++) if ((D.seats[i].gun || D.seats[i].cmdr) && v.seats[i] == null) n++;
  return n;
}
// 乗っている人が見ている敵のうち、いちばん近い人までの距離。撃つ人が人（プレイヤー）なら、味方が 3 秒以内に見た敵
function crewFoe(S, v) {
  let b = null;
  for (const q of v.seats) { const c = q != null ? S.byId[q] : null; if (!c || !c.ai || c.ai.tgt == null || S.t - (c.ai.seenT ?? -1e9) > SEC(S, 1.5) || S.t - (c.ai.blkT ?? -1e9) < SEC(S, 1)) continue; const e = S.byId[c.ai.tgt]; if (!e || !e.alive || e.down) continue; const d = Math.hypot(e.x - v.x, e.z - v.z); if (!b || d < b.d) b = { d }; }
  if (!b && v.seats.some((q, i) => i > 0 && q != null && S.byId[q].pid != null)) for (const p of S.m.intel[v.team].values()) { if (S.t - p.t > SEC(S, 3) || (p.at != null && S.t < p.at)) continue; const d = Math.hypot(p.x - v.x, p.z - v.z); if (d < 150 && (!b || d < b.d)) b = { d }; }
  return b;
}
// 乗っている間: 降りる（車がひどく傷んだ・運転する人がいない・止まったまま・目標の拠点の近くで止まった・運転するボットが降ろした）。銃座と荷台は敵を撃つ。
//  戦車の乗員（砲手・車長）は、運転する人がいる間は降りない。運転する人がいなくなったら、ボットが運転席へ移る（人が降りた車は 60 秒おく）
function rideThink(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai, v = vehById(S, a.veh.id), s = seatOf(S, a);
  inp.mx = 0; inp.mz = 0; inp.stance = 0;
  if (!v || !s) return inp;
  const V = VEH[v.type], drv = v.seats[0] != null ? S.byId[v.seats[0]] : null, bot = !!(drv && drv.ai), fgt = FIGHTER.has(kindOf(v));
  if (drv && drv.pid != null) v.hdr = S.t;
  ai.vehStill = Math.abs(v.spd) < 1 ? (ai.vehStill || 0) + dt : 0;
  const out = () => { pushAct(inp, { a: 'vehOut' }); ai.vehOutT = S.t; ai.drv = null; return inp; };
  const g = goalOf(S, a), dGoal = g ? Math.hypot(g.x - v.x, g.z - v.z) : 1e9, gunS = VEH[v.type].seats.findIndex(q => q.gun);
  const crewS = (V.tank && (s.gun || s.cmdr)) || (bot && fgt && (s.gun || s.drive));
  // 交代を受理した運転手は、降車や砲手への移動をせず、車両側の制動に任せる。
  if (s.drive && (v.swap?.outside ? v.swap.brake : v.swap?.seat === 0 && v.swap.other === a.id)) {
    // 交代のために待った時間を立ち往生として数えない。
    if (ai.drv) { ai.drv.mk = null; ai.drv.progress = null; ai.drv.waitT = 0; }
    inp.mx = inp.mz = 0;
    return inp;
  }
  if (v.hp < v.hp0 * 0.25) return out();
  if (!drv && ai.vehStill > 1.5) {
    // 運転する人がいない: いちばん前の席のボットが運転席へ（撃つ人は、敵が見えている間は撃つ。砲口がふさがっていて撃てない間は、運転席へ移って車を進める）
    const seen = ai.tgt != null && S.t - (ai.seenT ?? -1e9) < SEC(S, 4) && S.t - (ai.blkT ?? -1e9) >= SEC(S, 1), first = v.seats.find(q => q != null && S.byId[q] && S.byId[q].ai) === a.id;
    const drive = S.t - (v.hdr ?? -1e9) > SEC(S, 60) && v.hp > v.hp0 * 0.35 && !((v.noB || 0) > S.t) && !(v.trk != null && v.trk > S.t) && g && (fgt || dGoal > 120);
    if (!drive) return out();
    // 砲手の席へ移ってからの 4 秒は、敵をさがす。運転席へ戻ったら、5 秒は進む（行ったり来たりしない）
    if (first && !(s.gun && (seen || S.t - (ai.gunT ?? -1e9) < SEC(S, 4)))) { if ((S.t + a.id) % 30 === 0) { pushAct(inp, { a: 'vehSeat', seat: 0 }); const D = ai.drv; if (D && D.ph === 'hold') { D.ph = 'go'; D.t = D.goT = S.t; } } return inp; }
  } else if (drv && !s.drive && !crewS && v.swap?.other !== a.id && S.t - (ai.swappedAt ?? -1e9) > SEC(S, 5) && ((ai.vehStill > 1.2 && dGoal < 70) || (bot && v.dropT != null && S.t - v.dropT < SEC(S, 1)) || (ai.vehStill > 15 && !(bot && drv.ai.drv && drv.ai.drv.ph === 'load')))) return out();
  // 運転席のボット（drivers.js）
  if (s.drive) {
    if (!v.seats.some((q, i) => i > 0 && q != null && S.byId[q].ai && (V.seats[i].gun || V.seats[i].fire || V.seats[i].cmdr)) && (S.t + a.id) % SCAN_EVERY === 0) scan(S, w, a, ctx, sk);
    const r = driverThink(S, w, a, v, inp, dt, g, crewFoe(S, v));
    if (r === 'exit') return out();
    // 撃つ人がいない戦う車: 止まって撃つ間は、自分が砲手の席へ
    if (fgt && gunS > 0 && ai.drv && ai.drv.ph === 'hold' && v.seats[gunS] == null && Math.abs(v.spd) < 0.5) { ai.gunT = S.t; pushAct(inp, { a: 'vehSeat', seat: gunS }); return inp; }
  }
  const cmg = !!(s.cmdr && VEH[v.type].cmg); // 戦車の車長は上の機関銃で撃つ
  if (!s.gun && !s.fire && !cmg) return inp;
  // 撃つ: 見回して敵を見つけ、狙えたら撃つ（銃座は 350m まで）
  if ((S.t + a.id) % SCAN_EVERY === 0) scan(S, w, a, ctx, sk);
  let tgt = ai.tgt != null ? S.byId[ai.tgt] : null;
  if (tgt && (!tgt.alive || tgt.down || S.t - (ai.seenT ?? -1e9) >= SEC(S, 3))) { ai.tgt = null; tgt = null; }
  if (!tgt) { inp.yaw = a.yaw; inp.pitch = a.pitch * 0.95; return inp; }
  const visible = S.t - ai.seenT < SCAN_EVERY * 2, at = visible || !ai.tgtPos ? tgt : ghostOf(ai, tgt), d = Math.hypot(at.x - a.x, at.z - a.z);
  // 戦車の砲手: 乗り物の敵には徹甲、人には榴弾（近くの 1 人なら同軸の機関銃）。替えるのは 0.6 秒に 1 回
  if (VEH[v.type].tank && s.gun) {
    const want = tgt.veh ? 'ap' : d < 40 ? 'mg' : 'he';
    if ((v.gunMode || 'ap') !== want && S.t - (ai.ammoT ?? -1e9) >= SEC(S, 0.6)) { pushAct(inp, { a: 'vehAmmo' }); ai.ammoT = S.t; }
  }
  const err = aimAtTgt(S, a, inp, visible ? tgt : null, sk, dt, visible);
  // 砲口の前がふさがっている（壁のすぐ横に止まった・味方の車が並んでいる）: 撃たない。運転する人は、撃てる所まで車を進める（crewFoe）
  if ((s.gun || cmg) && visible && gunBlocked(S, w, v, cmg, tgt.veh ? tgt.veh.id : -1)) { ai.blkT = S.t; return inp; }
  if (visible && S.t >= (ai.reactAt || 0) && d < (s.gun || cmg ? 350 : 220)) trigger(S, a, inp, s.gun || cmg ? { ...sk, burst: [4, 9], mount: true } : sk, err < (d > 60 ? 0.025 : 0.07));
  // 戦車の主砲は 1 発ごとに引き金を引き直す: 込めている間は離しておく（引いたままだと、込め終わっても次が出ない。人と同じ）
  if (inp.fire && s.gun && V.tank && (v.gunMode || 'ap') !== 'mg' && v.gun && (v.gun.rl > 0 || v.gun.trigWas)) inp.fire = false;
  return inp;
}

// ---- 弾
const rounds = (wi) => { if (!wi) return 0; const [m, r] = ammoCount(wi); return m + r; };
// 込め直すと得か: 今の弾倉より 5 発より多く入っている予備がある時だけ（12-26 14:57）。前は、使いかけの弾倉どうし（10 発と 11 発など）を替え続けて、撃たなかった。
//  銃が空なら、1 発でも入っている予備があればよい。弾倉のない銃（管・中折れ）は 1 発ずつ足すので、今までどおり
const worthLoad = (wi) => { if (!wi.mags) return true; let m = 0; for (const n of wi.mags) if (n > m) m = n; return m > wi.mag + 5 || (m > 0 && ammoCount(wi)[0] === 0); };
// 予備の弾がどれだけ残っているか（出撃した時を 1）。弾倉の本数ではなく弾の数で見る（使いかけばかりの弾倉を、多いと見なさない）
const spareK = (wi) => !wi ? 1 : wi.mags ? wi.mags.reduce((n, m) => n + m, 0) / Math.max(1, (wi.spare0 || 1) * magCap(wi)) : (wi.res || 0) / Math.max(1, wi.spare0 || 1);
// 敵が拳銃の届く距離（30m）より遠い。noAmmo: 主の銃の弾が 1 発もなく、敵がいないか遠い（撃ち合いより、弾を足すのが先）
const farFoe = (a, b) => !b || Math.hypot(b.x - a.x, b.z - a.z) > 30;
const noAmmo = (a, b) => !!a.inv.w[0] && rounds(a.inv.w[0]) === 0 && farFoe(a, b);
function ammoSwitch(S, a, inp, tgt) {
  const ai = a.ai, w0 = a.inv.w[0], w1 = a.inv.w[1];
  if (a.ws.st !== 'ready' || (ai.selT && S.t - ai.selT < SEC(S, 1))) return;
  if (a.ws.slot === 0 && w0 && rounds(w0) === 0 && w1 && rounds(w1) > 0) { ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 1 }); }
  // 拳銃のまま: 主の銃に弾が戻ったら、撃ち合っていない時に戻す。拳銃が空なら、敵が見えていても戻す（12-26 14:57。前は、空の拳銃を持ったまま敵の前に立っていた）
  else if (a.ws.slot === 1 && w0 && rounds(w0) > 0 && (!tgt || rounds(w1) === 0)) { ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); }
}
// 弾を補給する（人と同じ操作。usebox.js）: 予備が半分以下なら 12m、1/4 以下なら 45m、主の銃が空なら 100m、主副とも空なら 150m までの味方の弾薬箱・補給物資へ行き、
//  そばで使って 9 割まで満ちたら離れる（自分の箱がある人は 12m まで。遠ければ自分の箱を置く）。主副とも空で箱がなければ、味方に「弾薬をくれ」と頼み（20 秒ごと。人の要請と同じ）、届けに来る人が近くまで来たら止まって待つ
//  川に沈んで、そば（1.6m）に足のつく所もない箱（川へ落ちた補給物資）は選ばない（12-27。★20）: 泳いでいる間は手が使えず、だれも使えない。前は、上に浮かんだまま、時間切れまで止まった
const sunk = (w, b) => {
  const deep = (x, z) => { const q = waterHere(w, x, z); return !!q && q.d >= SWIM.leave && b.y < q.wl + 0.5; }; // 橋の上の箱は、川に沈んでいない
  if (!deep(b.x, b.z)) return false;
  for (let k = 0; k < 8; k++) if (!deep(b.x + Math.sin(k * Math.PI / 4) * 1.6, b.z + Math.cos(k * Math.PI / 4) * 1.6)) return false;
  return true;
};
function toAmmo(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai, w0 = a.inv.w[0], w1 = a.inv.w[1];
  if (!w0) return false;
  const k = spareK(w0), empty = rounds(w0) === 0, dry = empty && rounds(w1) === 0;
  if (k >= 0.9) { ai.boxGo = null; return false; }
  if (a.swim && (ai.boxGo == null || wasShot(S, a))) return false; // 泳いでいる間は、新しい箱は選ばず、向かっていた箱へ泳ぎ続ける（前は箱を忘れて引き返し、岸でまた同じ箱を選ぶ、のくり返しだった。12-26）
  let box = ai.boxGo != null ? (S.ammo || []).find(b => b.id === ai.boxGo && b.left > 0) : null;
  // 時間がかかりすぎた（道がない・手が届かない）: その箱はしばらくあきらめる
  if (box && S.t > ai.boxTo) { ai.boxNo = box.id; ai.boxNoT = S.t + SEC(S, 30); box = null; }
  if (!box) {
    ai.boxGo = null;
    let bd = dry ? 150 : empty ? 100 : k <= 0.25 ? 45 : k <= 0.5 ? 12 : 0;
    if (boxN(a)) bd = Math.min(bd, 12); // 自分の箱があれば、それを置く（toPlace）
    if (!bd) return false;
    for (const b of S.ammo || []) { if (b.team !== a.team || b.kit || (b.id === ai.boxNo && S.t < ai.boxNoT) || !canSupply(a, b)) continue; const d = Math.hypot(b.x - a.x, b.z - a.z); if (d < bd && Math.abs(b.y - a.y) < 6 && !sunk(w, b)) { bd = d; box = b; } }
    if (!box) {
      if (!dry) return false;
      if (!(S.t < ai.askT)) { ai.askT = S.t + SEC(S, 20); pushAct(inp, { a: 'req', k: 'ammo' }); }
      if (!S.actors.some(b => b.ai && b.ai.req && b.ai.req.k === 'ammo' && b.ai.req.id === a.id && b.alive && !b.down && Math.hypot(b.x - a.x, b.z - a.z) < 15)) return false;
      inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.stance = 1; return true;
    }
    ai.boxGo = box.id; ai.boxTo = S.t + SEC(S, 15 + bd / 2);
  }
  const d = Math.hypot(box.x - a.x, box.z - a.z), P = ai.path, e = P && P[P.length - 1];
  // ★26 道の終わりまで来たのに、箱はまだ先（止まっている車や生け垣でふさがれ、行ける道がない）: そこで立って待たず、その箱はしばらくあきらめる（0.1.159）
  if (e && d > 2.5 && ai.pathTo && Math.hypot(ai.pathTo[0] - box.x, ai.pathTo[1] - box.z) < 1 && !ai.repath && (ai.pi || 0) >= P.length - 1 && Math.hypot(e[0] - a.x, e[1] - a.z) < 0.4 && (a.spd || 0) < 0.5) { ai.boxNo = box.id; ai.boxNoT = S.t + SEC(S, 30); ai.boxGo = null; return false; }
  if (d > 1.6 || !canUse(w, a, box)) { moveToPoint(S, w, a, inp, [box.x, box.z, box.y], ctx, sk, dt, { sprint: d > 12, face: true }); return true; }
  // 着いた: かがんで使う
  inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.stance = 1;
  if (handsFree(a)) pushAct(inp, { a: 'usebox', k: 'supply', id: box.id });
  return true;
}
// 箱を置く（人と同じ: 手に持って、引き金で足もとの前へ）。近くの味方の弾が少ない時と、頼まれた時（serveReq）
const isBox = (id) => id === 'ammobig' || id === 'ammosmall';
const boxHeld = (a) => a.inv.gear.find(g => isBox(g.id) && g.n > 0);
function putDown(a, inp, id) {
  inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.stance = 1;
  if (a.ws.slot === 2 && a.ws.gear === id) inp.fire = a.ws.st === 'gear'; else if (handsFree(a)) pushAct(inp, { a: 'gear', id });
}
// 8m 以内の味方（人もボットも自分も）の予備が 4 割より少なく、そばに弾薬箱がなければ置く（もう別の箱へ向かっているボットは除く）
function toPlace(S, a, inp, ctx) {
  const ai = a.ai, g = boxHeld(a);
  if (a.swim) { ai.putBox = null; return false; } // 水の中では置けない
  if (ai.putBox) { if (S.t > ai.putBox.until || !g || boxN(a) < ai.putBox.n) ai.putBox = null; else { putDown(a, inp, g.id); return true; } }
  if (a.ws.slot === 2 && isBox(a.ws.gear)) { if (handsFree(a)) pushAct(inp, { a: 'switch', slot: 0 }); return false; }
  if (!g || (S.t + a.id * 7) % SEC(S, 1) !== 0) return false;
  for (const c of ctx.live[a.team]) {
    if (c.veh || c.swim || (c.ai && c.ai.boxGo != null) || Math.hypot(c.x - a.x, c.z - a.z) >= 8 || Math.abs(c.y - a.y) > 2.5 || !(spareK(c.inv && c.inv.w[0]) < 0.42)) continue;
    if ((S.ammo || []).some(q => q.team === a.team && !q.kit && Math.hypot(q.x - c.x, q.z - c.z) < 10)) continue;
    ai.putBox = { n: boxN(a), until: S.t + SEC(S, 4) }; putDown(a, inp, g.id); return true;
  }
  return false;
}

// 弾の尽きかけた味方（人もボットも）へ、頼まれなくても箱を届けに行く（第4段階）: 主の銃の弾が、込めてある分も入れて出撃した時の 15% より少ない人。
//  45m 以内で、その人のそば（45m）に箱がなく、ほかの人がまだ向かっていない時だけ。2 秒ごとに探す。届け方は要請（弾薬をくれ）と同じ
function bringAmmo(S, a, ctx) {
  const ai = a.ai; if ((S.t + a.id * 11) % SEC(S, 2) !== 0 || ai.boxGo != null || S.t - (ai.seenT ?? -1e9) < SEC(S, 3) || !boxN(a)) return;
  let b = null, bd = 45;
  for (const c of ctx.live[a.team]) {
    const w0 = c.inv && c.inv.w[0]; if (c === a || c.veh || c.swim || !w0 || rounds(w0) >= 0.15 * magCap(w0) * (1 + (w0.mags ? w0.spare0 || 0 : (w0.spare0 || 0) / Math.max(1, magCap(w0))))) continue;
    const d = Math.hypot(c.x - a.x, c.z - a.z); if (d >= bd || Math.abs(c.y - a.y) > 4) continue;
    if ((S.ammo || []).some(q => q.team === a.team && !q.kit && q.left > 0 && Math.hypot(q.x - c.x, q.z - c.z) < 45)) continue;
    if (S.actors.some(q => q.ai && q.ai.req && q.ai.req.k === 'ammo' && q.ai.req.id === c.id && q.alive && !q.down)) continue;
    bd = d; b = c;
  }
  if (b) ai.req = { k: 'ammo', id: b.id, t: S.t, until: S.t + SEC(S, 45) };
}

// ---- 工兵のボット: 近く（35m）の止まっている味方の車が傷んでいる（7 割より下・足回りが壊れた）時、そばへ行って修理ツールで直す（12-11 03:30）
//  車の横（車体の箱から 0.8m の所）へ歩き、車の胸の高さを向いて引き金を押し続ける。直りきったら（か、敵が見えたら）銃へ戻す
const _rl = [0, 0, 0], _rw = [0, 0, 0];
// 車の横の立つ所: 自分のいる側の、車体の箱の外 0.8m（_rw へ）
function repairSpot(v, a) {
  const D = VEH[v.type]; toLocal(v, a.x, a.y, a.z, _rl);
  const hx = D.W / 2 + 0.8, hz = D.L / 2 + 0.8;
  let lx = Math.max(-hx, Math.min(hx, _rl[0])), lz = Math.max(-hz, Math.min(hz, _rl[2]));
  if (Math.abs(lx) < hx && Math.abs(lz) < hz) { if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = Math.sign(lx || 1) * hx; else lz = Math.sign(lz || 1) * hz; }
  vehToWorld(v, lx, 0, lz, _rw); return _rw;
}
function toRepair(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai;
  if (a.warCls !== 'engineer' || !a.inv.gear.some(g => g.id === 'repair')) return false;
  // 立つ所が水の中の車（橋の上の車は除く）は選ばない。着いても手が使えない・高さが違う（橋の上と下）車は、あきらめて 30 秒は選ばない（12-25。前は、出せない修理ツールを出そうとして、川の中で止まった）
  const wet = (v) => { const p = repairSpot(v, a), q = waterHere(w, p[0], p[2]); return !!q && q.d > WADE && v.y < q.wl + 0.5; };
  const need = (v) => v && !v.dead && v.team === a.team && !(v.id === ai.repNo && S.t < ai.repNoT) && Math.abs(v.spd) < 0.5 && !v.seats.some(id => id != null && S.byId[id] && S.byId[id].team !== a.team) && (v.hp < v.hp0 * (ai.repV === v.id ? 0.995 : 0.7) || (v.trk != null && v.trk > S.t));
  let v = ai.repV != null ? vehById(S, ai.repV) : null;
  if (!need(v)) {
    v = null;
    if (S.t % SEC(S, 1) === a.id % SEC(S, 1)) { let bd = 35; for (const q of S.veh || []) { if (!need(q)) continue; if (S.m.fix && S.m.fix.length) { const f = fixerOf(S, a.team, q.id); if (f && f !== a) continue; } const d = Math.hypot(q.x - a.x, q.z - a.z); if (d < bd && Math.abs(q.y - a.y) < 4 && !wet(q)) { bd = d; v = q; } } }
    if (!v) { if (ai.repV != null) { ai.repV = null; ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); } return false; }
  }
  ai.repV = v.id;
  const D = VEH[v.type]; repairSpot(v, a);
  const d = Math.hypot(_rw[0] - a.x, _rw[2] - a.z);
  if (d > 0.7) { moveToPoint(S, w, a, inp, [_rw[0], _rw[2], v.y], ctx, sk, dt, { sprint: d > 10, face: true }); return true; }
  if (a.swim || Math.abs(v.y - a.y) > 2.5) { ai.repNo = v.id; ai.repNoT = S.t + SEC(S, 30); ai.repV = null; if (a.ws.slot === 2 && a.ws.gear === 'repair') { ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); } return false; }
  // 着いた: 車の真ん中（胸の高さ）を向いて、修理ツールを持って押し続ける
  inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.stance = 0;
  const eye = eyeAI(S, a), want = yawTo(v.x - a.x, v.z - a.z);
  inp.yaw = turnToward(a.yaw, want, sk.turn * Math.PI / 180 * dt);
  const pt = Math.atan2(v.y + 0.9 - eye[1], Math.max(0.5, Math.hypot(v.x - a.x, v.z - a.z) - D.W / 2));
  inp.pitch = a.pitch + Math.max(-0.1, Math.min(0.1, pt - a.pitch));
  if (a.ws.slot !== 2 || a.ws.gear !== 'repair') { if (!ai.selT || S.t - ai.selT > SEC(S, 1)) { ai.selT = S.t; pushAct(inp, { a: 'gear', id: 'repair' }); } return true; }
  inp.fire = Math.abs(angDiff(a.yaw, want)) < 0.5;
  return true;
}

// 撃たずに進む敵: 交戦距離の外（ときどき止まって撃つ）。遠い敵（ちょうどよい距離の 2 倍より先）は、撃たれていなければ、3秒ごとに半分だけ止まって撃ち、ほかは目標へ進む
//  （遠くの敵に足を止めて撃ち合い続けると、拠点の取り合いが進まず当たりも少ない。11-19 の調整）
function tooFar(S, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), [, rEff, rMax] = rangeOf(a);
  return d > rMax || (d > rEff * 2 && !(a.lastHit && S.t - a.lastHit.t < SEC(S, 4)) && hrand(a.id, Math.floor(S.t / SEC(S, 3)), 5) >= 0.5);
}
// quiet: 見えた敵が遠く（30m より）、撃たれていない（当たった・弾がそばを通った）。glimpse: 敵が見えているのが、まだ 1 秒より短い。onBox: 弾の箱へ向かう途中（時間切れの前・起こしに行く途中ではない）で、敵は quiet
const quiet = (S, a, b) => farFoe(a, b) && !wasShot(S, a) && !((a.supp || 0) > 0.15);
const glimpse = (S, a) => a.ai.seenT - (a.ai.see0 ?? -1e9) < SEC(S, 1);
// 見え続けている間は、射程外でも救助の交代を妨げない。遠すぎる敵の記憶で足を止めない。
const brief = (S, a, b) => !a.swim && quiet(S, a, b) && (glimpse(S, a) || (!fighting(S, a) && tooFar(S, a, b)));
const onBox = (S, a, b) => a.ai.boxGo != null && S.t <= a.ai.boxTo && a.ai.reviving == null && !a.swim && quiet(S, a, b);
// ---- 撃ち合い（見えている敵）。true: この入力で決まり
function fight(S, w, a, inp, tgt0, ctx, sk, dt, rEff, rMax) {
  const ai = a.ai;
  const visible = S.t - ai.seenT < SCAN_EVERY * 2;
  // 見えていない間は、最後に見た所にいると思って動く（0.1.159）。前は 6 秒の間、見えない相手の本当の今の場所を知っていて、狙いも物陰もそれに合わせていた
  if (visible || !ai.tgtPos || ai.tgtId !== tgt0.id) ai.tgtPos = [tgt0.x, tgt0.y, tgt0.z];
  const tgt = visible ? tgt0 : ghostOf(ai, tgt0);
  const d = Math.hypot(tgt.x - a.x, tgt.z - a.z);
  const ready = S.t >= (ai.reactAt || 0), press = pressOf(S, a);
  ai.tgtId = tgt.id; ai.clearing = null;
  if (tooFar(S, a, tgt)) return false;
  const err = aimAtTgt(S, a, inp, visible ? tgt : null, sk, dt, visible);
  // 遮蔽物: 撃たれた・開けた所に立っている・前の遮蔽物が向きに合わない → 探す（2.5秒ごと）
  const cvNow = ai.cov && (ai.cov.win ? covAt(ai.cov, a) : ai.cov.k === navCellOf(ctx.nav, a.x, a.z)) ? covKind(ctx, ai.cov, tgt.x, tgt.z) : 0;
  // 建物の中: 外の遮蔽物を探すと外へ出てしまうので、同じ建物の近い窓（敵の方へ向いた）を遮蔽物にする
  const inB = bldOf(w, a.x, a.z);
  if ((ai.wantCover || !ai.cov || covKind(ctx, ai.cov, tgt.x, tgt.z) === 0) && S.t >= (ai.covT || 0) && ctx.covers > 0 && d > 9) {
    ctx.covers--; ai.covT = S.t + SEC(S, 2.5); ai.wantCover = false;
    const c = inB ? windowSpot(S, w, a, ctx, tgt.x, tgt.z, { blds: [inB], near: [a.x, a.z, 9] }) : findCover(S, w, a, ctx, tgt.x, tgt.z, { R: d < 25 ? 9 : 14, pref: rEff * 0.7, goal: goalOf(S, a) });
    if (c) { if (c.win) S.m.claim.set(c.key, { id: a.id, until: S.t + SEC(S, 12) }); else claimCell(S, a, c.k, SEC(S, 12)); ai.cov = c; ai.peek = null; }
  }
  const inCover = ai.cov && covAt(ai.cov, a);
  // 発煙弾（11-27 20:22「AI のスモークの使い方・使うタイミングをもっと賢く。むやみに使いすぎ」）: 開けた所で撃たれ続けていて（1 秒）、
  //  離れた遮蔽物（12m より先）へ移るか、体力が減っている時だけ、自分と敵の間に。敵が近すぎる（30m まで）・遠すぎる（150m より先）・
  //  建物の中・もう煙がある時は投げない。1 人 60 秒・分隊 25 秒に 1 回（smokeOK）
  if (!inCover && !inB) { if ((a.supp || 0) > 0.4) ai.suppT = (ai.suppT || 0) + dt; else ai.suppT = 0; }
  if (ai.smokePlan || (!inCover && !inB && (ai.suppT || 0) > 1.0 && d > 30 && d < 150
    && ((ai.cov && Math.hypot(ai.cov.x - a.x, ai.cov.z - a.z) > 12) || (!ai.cov && a.hp < a.maxHp * 0.7)))) {
    const ux = (tgt.x - a.x) / d, uz = (tgt.z - a.z) / d;
    if (!ai.smokePlan && smokeOK(S, a, a.x + ux * 8, a.z + uz * 8)) ai.smokePlan = { x: a.x + ux * 8, z: a.z + uz * 8, until: S.t + SEC(S, 3), r: 'move' };
    if (ai.smokePlan && smokeGo(S, w, a, inp, dt)) return true;
  }
  // 工兵の RPG
  if (rpgAt(S, w, a, inp, tgt, d, visible && ready, sk, dt)) return true;
  // 撃つ・のぞく（戦車・装甲車の中の人へは、銃では撃たない）
  let canShoot = visible && ready && a.ws.slot !== 3 && !(tgt.veh && hardVeh(S, tgt));
  if (inCover) {
    const kind = cvNow || covKind(ctx, ai.cov, tgt.x, tgt.z);
    // のぞく（撃つ）と隠れるをくり返す。撃たれている（制圧）と隠れる時間が長い
    //  押さえ込まれている（press）ほど、隠れている時間が長く、のぞいていられる時間が短い。隠れ続けるのは 3 秒まで（そこで一度は顔を出す。0.1.160）
    if (!ai.peek || S.t >= ai.peek.until) {
      const out = !ai.peek || !ai.peek.out, hid = ai.peek && !ai.peek.out ? S.t - ai.peek.t : 0;
      if (out && press > 0.6 && d > 20 && hid < SEC(S, 3)) ai.peek = { out: false, t: ai.peek && !ai.peek.out ? ai.peek.t ?? S.t : S.t, until: S.t + SEC(S, 0.3) };
      else ai.peek = { out, t: S.t, until: S.t + SEC(S, out ? (1.6 + 1.6 * hrand(a.id, S.t, 51)) * (1 - 0.5 * Math.min(1, press)) : 0.4 + 0.6 * hrand(a.id, S.t, 52) + Math.min(1, press) * 1.4) };
    } else if (ai.peek.out && press > 0.75 && d > 20 && S.t - (ai.peek.t ?? 0) > SEC(S, 0.6)) ai.peek = { out: false, t: S.t, until: S.t + SEC(S, 0.6 + 0.8 * hrand(a.id, S.t, 354)) };
    const out = ai.peek.out;
    // 低い遮蔽物: 立って撃ち・しゃがんで隠れる（伏せとの行き来は遅く、その間撃てないので使わない）
    if (kind === 1) inp.stance = out ? 0 : 1;
    else if (kind === 2) { inp.stance = 0; inp.lean = out ? (ai.cov.side || 1) : 0; }
    else inp.stance = d > 45 ? 1 : 0;
    if (!out) canShoot = false;
    // 隠れている間に弾を込める（半分より少ないとき）
    const wi2 = curWeapon(a);
    if (!out && wi2 && a.ws.st === 'ready') { const [inMag] = ammoCount(wi2); const cap = wi2.cap || (curW(a) || {}).mag || 30; if (inMag < cap * 0.5 && worthLoad(wi2)) pushAct(inp, { a: 'reload' }); }
    inp.mx = 0; inp.mz = 0;
  } else if (ai.cov && Math.hypot(ai.cov.x - a.x, ai.cov.z - a.z) < 16) {
    // 遮蔽物へ移りながら撃つ（遠いときは走る）
    moveToPoint(S, w, a, inp, ptOf(ai.cov), ctx, sk, dt, { sprint: d > 60 && !visible, face: false });
    inp.stance = 0;
  } else if (d < 20) {
    // 近い: 横へ動きながら撃つ（ときどき前後）
    if (!ai.strafeT || S.t > ai.strafeT) { ai.strafeT = S.t + SEC(S, 0.5 + 0.8 * hrand(a.id, S.t, 7)); ai.strafe = hrand(a.id, S.t, 8) < 0.5 ? -1 : 1; ai.fwd = hrand(a.id, S.t, 6) < 0.3 ? (d > 10 ? 0.5 : -0.4) : 0; }
    inp.mx = ai.strafe * 0.85; inp.mz = ai.fwd || 0;
    separate(S, a, inp, ctx, 2.5);
  } else {
    // 開けた所: 遠いと伏せ・しゃがみ、中くらいはしゃがんで少し動く
    // 遠い（90m〜）と伏せ・中くらいはしゃがむ。伏せたら起きない（行き来の間は撃てない）
    //  押さえ込まれていれば、中くらいの距離でも伏せ、強ければ 0.7 秒ずつ撃つのをやめて頭を下げる（0.1.160）
    inp.stance = d > 90 || (a.st > 1.5 && d > 55) || (press > 0.6 && d > 40) ? 2 : d > 30 || press > 0.5 ? 1 : 0;
    if (press > 0.9 && d > 40 && (Math.floor(S.t / SEC(S, 0.7)) + a.id) % 2) canShoot = false;
    if (inp.stance < 2) { if (!ai.strafeT || S.t > ai.strafeT) { ai.strafeT = S.t + SEC(S, 0.8 + 1.0 * hrand(a.id, S.t, 7)); ai.strafe = hrand(a.id, S.t, 8) < 0.5 ? -1 : 1; } inp.mx = ai.strafe * 0.5; }
  }
  // 近接（12-04 16:38）: 1.6m 以内の前の敵へ。弾がない・込めている・後ろを取った時は振る（ほかもときどき）。振っている間は撃たない
  if (d < 1.6 && a.inv.mel && !a.melee && !a.veh) {
    const wi3 = curWeapon(a), empty = !wi3 || ammoCount(wi3)[0] === 0, fx = Math.sin(tgt.yaw), fz = Math.cos(tgt.yaw), back = ((a.x - tgt.x) * fx + (a.z - tgt.z) * fz) / Math.max(0.1, d) < -0.35;
    if (empty || a.ws.st === 'reload' || back || hrand(a.id, Math.floor(S.t / 20), 41) < 0.06) { pushAct(inp, { a: 'melee' }); inp.fire = false; ai.stuckT = 0; return true; }
  }
  inp.ads = d > 12 && canShoot;
  if (canShoot) trigger(S, a, inp, d > TRACK.near ? { ...sk, burst: d > rEff ? [2, 4] : sk.burst, rest: Math.min(1, (d - TRACK.near) / 70), rest2: Math.max(0, Math.min(1, (d - 100) / 80)) } : sk, err < (d > 60 ? 0.02 : 0.06));
  ai.stuckT = 0;
  return true;
}

// 見えなくなった相手（最後に見た所に、立っていると思う）
const ghostOf = (ai, b) => ({ id: b.id, x: ai.tgtPos[0], y: ai.tgtPos[1], z: ai.tgtPos[2], st: 0, lean: 0, yaw: b.yaw, veh: b.veh, team: b.team, spd: 0 });
const hardVeh = (S, b) => { const v = vehById(S, b.veh.id), s = v && seatOf(S, b); return !!s && !s.open && (!!VEH[v.type].tank || !!VEH[v.type].apc); };
// ---- 工兵の RPG（11-20）: 15〜150m の見えている敵が、しゃがむ・伏せる・身を出している（物陰）か、5m 以内に2人以上固まっている、
//  または 3 割の運で、構えて撃つ（考えるのは 4 秒ごと、撃ったら 20〜35 秒は使わない）。味方が敵の 7m 以内にいれば撃たない。
//  ロケットは遅く落ちるので、体のまん中を狙い、落ちる分だけ上へ。撃ったら銃へ戻す。true: この入力で決まり
//  目の前（爆風が自分に届く ROCKET.r まで）に車・壁・木・地面・人がある間は撃たない（12-25）: ボットは車を透かして敵を見つけるので、撃つ前に確かめる。
//   ロケットは、体を付けた車（0.1.148）も壁（0.1.149）も抜けない。確かめないと、味方の車のすぐ後ろから撃って自爆する
function rocketBlocked(S, w, a, yaw, pitch) {
  const e = eyeAI(S, a), R = ROCKET.r, sx = Math.sin(yaw), cx = Math.cos(yaw);
  for (const k of [0, -0.01]) { const c = Math.cos(pitch + k); if (clearTo(S, w, e[0], e[1] - 0.02, e[2], sx * c, Math.sin(pitch + k), cx * c, R) < R) return true; }
  for (const b of S.actors) {
    if (b === a || !b.alive || b.veh || b.isDrone) continue;
    const ox = b.x - e[0], oz = b.z - e[2], k = ox * sx + oz * cx, y = e[1] + Math.tan(pitch) * k;
    if (k > 0 && k < R && Math.abs(ox * cx - oz * sx) < 0.6 && y > b.y - 0.1 && y < b.y + (b.down || b.st > 1.5 ? 0.7 : b.st > 0.5 ? 1.4 : 1.95)) return true;
  }
  return false;
}
// 落ち着いて込められるか: 離れた乗り物が相手で、押さえ込まれていない
const rpgCalm = (a, tgt, d) => !!tgt.veh && d > 40 && !((a.supp || 0) > 0.5);
// 撃った後: 敵が見えていない間に、持ち替えて次を込め、銃へ戻す（0.1.161）
function loadRpg(S, a, inp) {
  const ai = a.ai, rp = a.inv && a.inv.rpg;
  if (!rp || rp.in || !(rp.n > 0) || a.veh || a.swim) { ai.rpgLd = 0; return; }
  if (a.ws.slot === 3) { if (a.ws.st === 'long' && ai.rpgLd) pushAct(inp, { a: 'reload' }); return; }
  if (S.t - (ai.seenT ?? -1e9) > SEC(S, 4) && !((a.supp || 0) > 0.1) && a.ws.slot === 0 && a.ws.st === 'ready' && !ai.glass && !(S.t - (ai.selT ?? -1e9) < SEC(S, 1))) { ai.rpgLd = S.t + SEC(S, 9); ai.selT = S.t; pushAct(inp, { a: 'long' }); }
}
function rpgAt(S, w, a, inp, tgt, d, canShoot, sk, dt) {
  const ai = a.ai, rp = a.inv && a.inv.rpg;
  if (!rp) return false;
  if (!(ai.rpgUntil && S.t < ai.rpgUntil)) {
    if (S.t < (ai.rpgT || 0) || rp.in + rp.n <= 0 || !canShoot || d < 15 || d > (tgt.veh ? 200 : 150)) return false;
    if (!rp.in && !rpgCalm(a, tgt, d)) return false; // 空: 敵の前で込め始めるのは、落ち着いて込められる時だけ（0.1.161。前は、構えれば勝手に込められていた）
    ai.rpgT = S.t + SEC(S, tgt.veh ? 1 : 4);
    let crowd = 0, ally = false;
    for (const b of S.actors) {
      if (!b.alive || b.down || b === a || Math.hypot(b.x - tgt.x, b.z - tgt.z) > 7) continue;
      if (b.team === a.team) ally = true; else if (Math.hypot(b.x - tgt.x, b.z - tgt.z) < 5) crowd++;
    }
    const covered = tgt.st > 0.5 || Math.abs(tgt.lean || 0) > 0.3;
    if (ally || !(tgt.veh || crowd >= 2 || covered || hrand(a.id, S.t, 61) < 0.3)) return false;
    if (rocketBlocked(S, w, a, yawTo(tgt.x - a.x, tgt.z - a.z), Math.atan2(tgt.y + 1 - eyeAI(S, a)[1], d))) return false;
    ai.rpgUntil = S.t + SEC(S, 7); ai.rpgShot = false;
  }
  // 撃った（空になった）: 乗り物がまだ相手で、落ち着いて込められるなら次の 1 発を込める。ほかは銃へ
  if (!rp.in && a.ws.slot === 3 && (ai.rpgShot || !(rp.n > 0) || !rpgCalm(a, tgt, d))) {
    if (!(ai.rpgShot && rp.n > 0 && rpgCalm(a, tgt, d))) { ai.rpgUntil = 0; ai.rpgT = S.t + (tgt.veh ? SEC(S, 3) : SEC(S, 20 + 15 * hrand(a.id, S.t, 62))); ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); return true; }
    ai.rpgShot = false; ai.rpgUntil = S.t + SEC(S, 12);
  }
  // 込める: 人と同じボタン・同じ時間・同じ決まり。込めている間は、ふだんどおり隠れる・動く（走れない・撃てない）
  if (!rp.in && a.ws.slot === 3) { if (a.ws.st === 'long') pushAct(inp, { a: 'reload' }); return false; }
  inp.mx = 0; inp.mz = 0; inp.stance = a.st > 1.5 ? 2 : a.st > 0.5 ? 1 : 0;
  // 体のまん中へ（aimAtTgt は胸か頭）・ロケットの落ちる分（弾の分は aimAtTgt が足している）・走る車の先（弾の分は aimAtTgt が足している）
  const tofR = d / 170, tofB = d / 800, up = Math.atan2(0.5 * G * ROCKET.g * tofR * tofR - 0.5 * G * tofB * tofB - 0.35, d);
  const side = tgt.veh ? Math.atan2(((tgt.vx || 0) * (tgt.z - a.z) - (tgt.vz || 0) * (tgt.x - a.x)) / d * (tofR - tofB), d) : 0;
  const err = aimAtTgt(S, a, inp, tgt, sk, dt, true, { up, side });
  if (a.ws.slot !== 3) { if (!ai.selT || S.t - ai.selT > SEC(S, 1)) { ai.selT = S.t; pushAct(inp, { a: 'long' }); } return true; }
  inp.ads = true;
  if (rp.in && a.ws.st === 'long' && !(a.ws.lt > 0) && a.ads > 0.8 && err < 0.035) {
    // 構えている間に、前がふさがった: 撃たずに銃へ戻す
    if (!ai.rpgPress && rocketBlocked(S, w, a, inp.yaw, inp.pitch)) { ai.rpgUntil = 0; ai.rpgT = S.t + SEC(S, 4); ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); return true; }
    inp.fire = !ai.rpgPress; ai.rpgPress = !ai.rpgPress; if (inp.fire) ai.rpgShot = true;
  }
  else ai.rpgPress = false;
  return true;
}

// ---- 見失った（最後に見た所がある）: 見張る・手榴弾・回り込む。false なら目標へ進む
function lost(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai, [tx, ty, tz] = ai.tgtPos, since = (S.t - ai.seenT) * S.dt, d = Math.hypot(tx - a.x, tz - a.z);
  // 手榴弾（8〜38m の隠れた敵。近くに味方がいない。15秒に1回）
  if (since > 0.8 && since < 8 && d > 8 && d < 38 && S.t >= (ai.nadeT || 0) && a.inv.gear.some(g => g.id === 'frag' && g.n > 0)
    && !S.actors.some(b => b.team === a.team && b.alive && Math.hypot(b.x - tx, b.z - tz) < 8)) {
    if (throwAt(S, w, a, inp, dt, 'frag', tx, tz, ty)) return true;
  }
  // 回り込む（組の片方。敵が 25〜90m で、3秒より長く見えない）
  if (!ai.flank && since > 3 && d > 25 && d < 90 && (a.sqIdx % 2 === 1) && hrand(a.id, ai.seenT, 61) < 0.6) {
    const side = hrand(a.id, ai.seenT, 62) < 0.5 ? -1 : 1, ux = (tx - a.x) / d, uz = (tz - a.z) / d;
    const fx = tx - ux * 22 + -uz * side * 26, fz = tz - uz * 22 + ux * side * 26;
    ai.flank = { x: fx, z: fz, until: S.t + SEC(S, 25) };
  }
  // 建物の中に隠れた敵: 中へ入って探す（組の片方か近い者。最後に見た所まで行って、いなければ忘れる）。11-27
  //  （11-27 16:51「自分が建物に入った時だけ極端に複数人入ってくる」: 自分で見た・撃ち合った相手だけ。建物ごとにチームで 2 人まで、ほかは外から見張る）
  const tb = bldOf(w, tx, tz);
  if (tb && since > 1.5 && d < 45 && (a.sqIdx % 2 === 0 || d < 20) && huntSlot(S, a, tb.id)) {
    ai.clearing = tb.id;
    if (Math.hypot(tx - a.x, tz - a.z) < 1.5 && Math.abs(ty - a.y) < 1.2) { ai.tgtPos = null; ai.tgtId = null; ai.clearing = null; return false; }
    moveToPoint(S, w, a, inp, [tx, tz, ty], ctx, sk, dt, { sprint: false, face: true });
    inp.stance = 0; inp.ads = d < 18;
    // 同じ建物の中で 10m より近い: 歩く向きではなく、最後に見た所（同じ階なら）へ銃を向けて進む（角の先を見ながら）
    if (d < 10 && bldOf(w, a.x, a.z) === tb && Math.abs(ty - a.y) < 1.5 && !ai.lookLock) {
      const e = eyeAI(S, a);
      inp.yaw = turnToward(a.yaw, yawTo(tx - e[0], tz - e[2]), sk.turn * 0.7 * Math.PI / 180 * dt); inp.pitch = a.pitch * 0.85;
    }
    return true;
  }
  ai.clearing = null;
  if (ai.flank) {
    if (S.t > ai.flank.until || Math.hypot(ai.flank.x - a.x, ai.flank.z - a.z) < 3) { ai.flank = null; }
    else { moveToPoint(S, w, a, inp, [ai.flank.x, ai.flank.z], ctx, sk, dt, { sprint: true, face: true }); return true; }
  }
  // 遮蔽物の後ろなら見張る（最後に見た所へ向く）
  const inCover = ai.cov && covAt(ai.cov, a);
  if (inCover && since < 7) {
    const e = eyeAI(S, a);
    // 出てきそうな範囲（時間で広がる）を、左右に見回す
    inp.yaw = turnToward(a.yaw, yawTo(tx - e[0], tz - e[2]) + Math.sin(S.t / 50 + a.id) * Math.min(0.5, doubt(S, ai) / Math.max(4, d)), sk.turn * 0.5 * Math.PI / 180 * dt);
    inp.pitch = a.pitch * 0.9;
    const kind = covKind(ctx, ai.cov, tx, tz);
    inp.stance = kind === 1 ? 1 : 0;
    inp.ads = since < 3;
    return true;
  }
  return false;
}

// ---- 目標の拠点へ進む・拠点の中で守る
function objective(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai, goalF = goalOf(S, a);
  if (!goalF) return;
  const threat = nearestIntel(S, a, 120);
  const inside = Math.hypot(a.x - goalF.x, a.z - goalF.z) < goalF.r;
  // 分隊が見つけた敵が建物の中（40m まで・8 秒以内）: 組の片方は中へ探しに行く（建物にこもった敵を放っておかない。11-27）
  //  11-27 16:51: 自分の分隊が見た・撃ち合った敵だけ（チームのほかの分隊の知らせでは入らない）、新しい知らせ（5 秒）だけ、建物ごとにチームで 2 人まで
  if (threat && threat.y != null && a.sqIdx % 2 === 0 && threat.sq === a.squad && S.t - threat.t < SEC(S, 5)) {
    const tb = bldOf(w, threat.x, threat.z), dT = Math.hypot(threat.x - a.x, threat.z - a.z);
    if (tb && dT < 40 && dT > 1.5 && huntSlot(S, a, tb.id)) { moveToPoint(S, w, a, inp, [threat.x, threat.z, threat.y], ctx, sk, dt, { sprint: false, face: true }); inp.stance = 0; return; }
  }
  // 拠点の中: 遮蔽物の後ろに散る（敵の来る方へ向けて）。20〜40秒で場所を変える。
  //  建物の窓・中の場所へ向かっている間も守る側のまま（窓は拠点の円の外のこともある）
  const toIn = ai.hold && ai.hold.y != null && ai.hold.f === goalF.id && S.t <= ai.hold.until;
  if (inside || toIn || Math.hypot(a.x - goalF.x, a.z - goalF.z) < goalF.r + 6) {
    const tz0 = threat || (() => { const h = S.m.hq[1 - a.team]; return { x: h[0], z: h[1] }; })();
    // 建物の中の場所へ向かっている間は、敵の場所が変わっても選び直さない（着く前に行き先が変わり続ける）
    if (!ai.hold || ai.hold.f !== goalF.id || S.t > ai.hold.until || (threat && ai.hold.tx !== threat.x && !(ai.hold.y != null && !ai.hold.at))) {
      if (ctx.covers > 0) {
        ctx.covers--;
        // 拠点の近くに建物があれば、建物を使う:
        //  守る（自分の拠点）: 4 割ほどは敵の来る方へ向いた窓から見張る（円から 15m まで・2 階も）、2 割ほどは円の中の建物にこもる
        //  取りに来た: 3 割ほどは円の中の建物に入る（取る数に入る）、1 割ほどは円の中の窓
        const bl = bldsNear(S, w, goalF), r = hrand(a.id, Math.floor(S.t / SEC(S, 20)), 73), own = goalF.owner === a.team;
        let wn = null;
        if (bl.length) {
          // 11-27 16:51「普段からも自然に出入りして建物や屋上を利用する」: 少し多めに（守る: 窓 42%・中 26%、取りに来た: 窓 15%・中 30%）
          const pw = own ? 0.42 : 0.15, pi2 = own ? 0.68 : 0.45;
          if (r < pw) wn = windowSpot(S, w, a, ctx, tz0.x, tz0.z, { blds: bl, f: goalF, fR: own ? 15 : 2, maxD: 40 });
          else if (r < pi2) wn = insideSpot(S, w, a, ctx, goalF, bl);
        }
        const c = wn || findCover(S, w, a, ctx, tz0.x, tz0.z, { R: goalF.r * 0.9, center: [goalF.x, goalF.z], pref: 0, spread: 4 });
        const sp = c ? [c.x, c.z] : spotIn(S, w, a, goalF);
        if (wn) S.m.claim.set(wn.key, { id: a.id, until: S.t + SEC(S, 40) }); else if (c) claimCell(S, a, c.k, SEC(S, 40));
        // 建物の中は着くまでが長い（階段・遠回り）ので、歩く時間の分だけ長く守る
        const trip = wn ? Math.hypot(wn.x - a.x, wn.z - a.z) / 2.5 + Math.abs(wn.y - a.y) * 1.5 + 6 : 0;
        ai.hold = { f: goalF.id, x: sp[0], z: sp[1], y: wn ? wn.y : null, win: wn && wn.win ? wn.n : null, k: c && !wn ? c.k : -1, side: c ? c.side : 1, until: S.t + SEC(S, 20 + 20 * hrand(a.id, S.t, 71) + trip), tx: threat ? threat.x : null, lx: tz0.x, lz: tz0.z };
        if (c && (!wn || wn.win)) ai.cov = { ...c };
      }
    }
    if (ai.hold) {
      const dh = Math.hypot(ai.hold.x - a.x, ai.hold.z - a.z), ind = ai.hold.y != null;
      const far = ind ? dh > 0.6 || Math.abs(ai.hold.y - a.y) > 1.2 : dh > 1.0;
      if (far) { moveToPoint(S, w, a, inp, ind ? [ai.hold.x, ai.hold.z, ai.hold.y] : [ai.hold.x, ai.hold.z], ctx, sk, dt, { sprint: dh > 18 && !threat, face: true }); return; }
      // 建物の中の場所に着いた: そこから 20 秒は守る
      if (ind && !ai.hold.at) { ai.hold.at = S.t; ai.hold.until = Math.max(ai.hold.until, S.t + SEC(S, 20)); }
      // 着いた: 敵の来る方へクレイモア・対人地雷を1つ置く（守る場所ごとに1回。敵が近い時は置かない。窓ではしない）
      if (!ind && !a.swim && !threat && !ai.tgt && ai.mineAt !== ai.hold.until && placeMineAt(S, a, inp, ai.hold.lx, ai.hold.lz, sk, dt)) return;
      // 着いた: 敵の来る方を見張る（しゃがむ・ときどき向きを少し変える）
      if (!ai.watchT || S.t > ai.watchT) { ai.watchT = S.t + SEC(S, 2.5 + 3 * hrand(a.id, S.t, 15)); ai.watchOff = (hrand(a.id, S.t, 16) - 0.5) * 1.4; }
      const lx = threat ? threat.x : ai.hold.lx, lz = threat ? threat.z : ai.hold.lz;
      inp.yaw = turnToward(a.yaw, yawTo(lx - a.x, lz - a.z) + (threat ? 0 : ai.watchOff), sk.turn * 0.4 * Math.PI / 180 * dt);
      inp.pitch = a.pitch * 0.9;
      if (!threat && glassOf(a) >= 1.9 && a.ws.st === 'ready' && a.ws.slot === 0) { if (!ai.watchZ || S.t > ai.watchZ.until) { const on = !(ai.watchZ && ai.watchZ.on); ai.watchZ = { on, until: S.t + SEC(S, on ? 3 + 3 * hrand(a.id, S.t, 17) : 1.5 + 1.5 * hrand(a.id, S.t, 18)) }; } inp.ads = ai.watchZ.on; }
      inp.stance = ai.hold.win ? 0 : ind ? (hrand(a.id, Math.floor(S.t / SEC(S, 8)), 14) < 0.6 ? 1 : 0) : ai.hold.k >= 0 && coverAgainst(ctx.nav, ctx.cv, ai.hold.k, lx, lz) === 1 ? 1 : (hrand(a.id, Math.floor(S.t / SEC(S, 8)), 14) < 0.5 ? 1 : 0);
      // 窓: 窓の外を見る（敵の来る方が窓の向きから外れていたら、窓の向きのまま少し振る）
      if (ai.hold.win && !threat) { const n = ai.hold.win; inp.yaw = turnToward(a.yaw, yawTo(n[0], n[1]) + ai.watchOff * 0.8, sk.turn * 0.4 * Math.PI / 180 * dt); }
      return;
    }
  }
  // 拠点へ: 2人組ごとに違う道（回り込みの中継点）。敵が近いと走らず、ときどき遮蔽物で止まって見回す
  const dg = Math.hypot(goalF.x - a.x, goalF.z - a.z);
  const lane = ai.lane && ai.lane.f === goalF.id ? ai.lane : null;
  if (!lane) {
    const pair = (a.squad * 8 + (a.sqIdx >> 1)), r = hrand(S.seed + a.team * 3, pair, 81);
    let via = null;
    if (dg > 90 && r < 0.65) {
      const ux = (goalF.x - a.x) / dg, uz = (goalF.z - a.z) / dg, side = r < 0.33 ? -1 : 1, off = 25 + 40 * hrand(S.seed, pair, 82);
      const t = 0.55 + 0.2 * hrand(S.seed, pair, 83);
      via = [a.x + ux * dg * t - uz * side * off, a.z + uz * dg * t + ux * side * off];
      const R = S.m.rect; via[0] = Math.max(R[0] + 10, Math.min(R[2] - 10, via[0])); via[1] = Math.max(R[1] + 10, Math.min(R[3] - 10, via[1])); { const q = outOfBase(S, a.team, via[0], via[1]); via[0] = q[0]; via[1] = q[1]; }
    }
    // 町の中を通る時は、ときどき途中の建物の中（2 階・屋上も）を通り抜ける（11-27 16:51「普段から自然に出入りして建物や屋上を使う」）
    if (!via && dg > 40 && hrand(S.seed + a.id, pair, 84) < 0.3) via = bldVia(S, w, a, ctx, a.x + (goalF.x - a.x) * 0.5, a.z + (goalF.z - a.z) * 0.5, pair);
    ai.lane = { f: goalF.id, via };
  }
  let to = ai.lane.via || spotIn(S, w, a, goalF);
  //  建物の中の中継点（高さつき）は、そこまで行ってから次へ
  const viaIn = ai.lane.via && ai.lane.via.length > 2;
  if (ai.lane.via && (viaIn ? Math.hypot(ai.lane.via[0] - a.x, ai.lane.via[1] - a.z) < 1.2 && Math.abs(ai.lane.via[2] - a.y) < 1.2 : Math.hypot(ai.lane.via[0] - a.x, ai.lane.via[1] - a.z) < 12 || Math.hypot(goalF.x - a.x, goalF.z - a.z) < Math.hypot(goalF.x - ai.lane.via[0], goalF.z - ai.lane.via[1]))) { ai.lane.via = null; to = spotIn(S, w, a, goalF); }
  // 押さえ込まれた（0.1.160）: 開けた所を進んでいて、すぐ行ける物陰がなければ、1〜2 秒だけ伏せてから、また進む（6 秒に 1 回まで。動けなくはならない）
  if (!a.swim && !bldOf(w, a.x, a.z) && !(ai.bound && S.t < ai.bound.until)) {
    if (pressOf(S, a) > 0.65 && S.t - (ai.duckT ?? -1e9) > SEC(S, 6)) ai.duckT = S.t;
    if (S.t - (ai.duckT ?? -1e9) < SEC(S, 0.9 + 0.9 * hrand(a.id, ai.duckT, 355))) { inp.mx = 0; inp.mz = 0; inp.stance = 2; if (threat) inp.yaw = turnToward(a.yaw, yawTo(threat.x - a.x, threat.z - a.z), sk.turn * 0.5 * Math.PI / 180 * dt); return; }
  }
  // 敵が近い: 跳び跳びに進む（遮蔽物まで進み、2〜3秒見回してまた進む）
  if (threat && !a.swim && Math.hypot(threat.x - a.x, threat.z - a.z) < 110 && !bldOf(w, a.x, a.z)) {
    if (ai.bound && S.t < ai.bound.until) {
      if (Math.hypot(ai.bound.x - a.x, ai.bound.z - a.z) > 1.0) { moveToPoint(S, w, a, inp, [ai.bound.x, ai.bound.z], ctx, sk, dt, { sprint: false, face: true }); return; }
      const e = eyeAI(S, a); inp.yaw = turnToward(a.yaw, yawTo(threat.x - e[0], threat.z - e[2]), sk.turn * 0.5 * Math.PI / 180 * dt); inp.pitch = a.pitch * 0.9; inp.stance = 1;
      return;
    }
    if ((!ai.bound || S.t > ai.bound.until + SEC(S, 3)) && ctx.covers > 0) {
      const center = routeAhead(a, to);
      if (center) ctx.covers--;
      const c = center && findCover(S, w, a, ctx, threat.x, threat.z, { R: 10, center, route: true, pref: 0 });
      if (c) { claimCell(S, a, c.k, SEC(S, 8)); ai.bound = { x: c.x, z: c.z, until: S.t + SEC(S, 4 + 3 * hrand(a.id, S.t, 72)) }; ai.cov = { ...c }; return; }
      ai.bound = { x: a.x, z: a.z, until: S.t - 1 };
    }
  }
  if (dg > 60 && !threat && scout(S, w, a, goalF)) return;
  moveToPoint(S, w, a, inp, to, ctx, sk, dt, { sprint: !!a.swim || (dg > 30 && !threat && !a.ai.tgt), face: !!a.swim || !a.ai.tgt });
}
// 倍率の高い照準器（3.5 倍から）を持つ人: 進む途中で、ときどき足を止めて、行く手の遠くをのぞいて探す（0.1.159。14〜26 秒ごとに 2.5〜4 秒。160m 先まで開けている向きだけ）
function scout(S, w, a, f) {
  const ai = a.ai; if (ai.spyT == null) ai.spyT = S.t + SEC(S, 4 + 14 * hrand(a.id, S.seed, 49));
  if (S.t < ai.spyT || glassOf(a) < 3.5 || a.ws.slot !== 0 || a.ws.st !== 'ready' || a.swim || a.ground === false || (a.supp || 0) > 0.15) return false;
  const e = eyeAI(S, a), y0 = yawTo(f.x - a.x, f.z - a.z);
  for (let k = 0; k < 2; k++) {
    const y = y0 + (hrand(a.id, S.t, 50 + k) - 0.5) * 0.9, x = a.x + Math.sin(y) * 160, z = a.z + Math.cos(y) * 160, h = heightAt(w, x, z) + 1.5;
    if (!wLos(w, e[0], e[1], e[2], x, h, z)) continue;
    ai.glass = { x, y: h, z, t: S.t, sweep: 0.14, until: S.t + SEC(S, 2.5 + 1.5 * hrand(a.id, S.t, 53)) }; ai.spyT = S.t + SEC(S, 14 + 12 * hrand(a.id, S.t, 54));
    return true;
  }
  ai.spyT = S.t + SEC(S, 3); return false;
}

// クレイモア・対人地雷を、敵の来る方（lx, lz）へ向けて足もとの前に置く。置き終えたら（か、持っていなければ）false
function placeMineAt(S, a, inp, lx, lz, sk, dt) {
  const ai = a.ai, g = a.inv.gear.find(x => (x.id === 'clay' || x.id === 'apmine') && x.n > 0);
  if (!g) { ai.mineAt = ai.hold.until; return false; }
  if (keepOut(S, a.team, a.x, a.z)) { ai.mineAt = ai.hold.until; return false; } // 敵の本陣のまわりには置けない
  ai.mineUse = S.t;
  const want = yawTo(lx - a.x, lz - a.z);
  inp.yaw = turnToward(a.yaw, want, sk.turn * Math.PI / 180 * dt); inp.pitch = a.pitch * 0.9; inp.mx = 0; inp.mz = 0; inp.stance = 1;
  if (a.ws.slot !== 2 || a.ws.gear !== g.id) { if (!ai.selT || S.t - ai.selT > SEC(S, 1)) { ai.selT = S.t; pushAct(inp, { a: 'gear', id: g.id }); } return true; }
  if ((a.ws.st === 'gear' || a.ws.st === 'ready') && Math.abs(angDiff(a.yaw, want)) < 0.15) {
    const n0 = g.n; inp.fire = !ai.minePress; ai.minePress = !ai.minePress;
    if (inp.fire && n0 > 0) { ai.mineAt = ai.hold.until; ai.selT = S.t; ai.mineBack = S.t + SEC(S, 0.4); }
  }
  return true;
}

// 拠点の中の自分の場所（ボットごとに違う向き・距離。遮蔽物が見つからないとき）
function spotIn(S, w, a, f) {
  const ang = hrand(a.id, Math.floor(S.t / SEC(S, 10)), 11) * Math.PI * 2, rr = f.r * (0.25 + 0.5 * hrand(a.id, Math.floor(S.t / SEC(S, 10)), 12));
  // 水の中なら、向きを変える（まわりが全部水なら、真ん中）
  for (let k = 0; k < 8; k++) { const q = ang + k * Math.PI / 4, x = f.x + Math.cos(q) * rr, z = f.z + Math.sin(q) * rr; if (!deepAt(w, x, z)) return [x, z]; }
  return [f.x, f.z];
}

// (x, z) が、止まっている車（not のほか）の下か、体が立てないほど近い所か
const underCar = (S, x, z, not = null) => (S.veh || []).some(v => {
  if (v === not || Math.abs(v.spd) > 1) return false; const D = VEH[v.type], dx = x - v.x, dz = z - v.z, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  return Math.abs(dx * fz - dz * fx) < D.W / 2 + 0.3 && Math.abs(dx * fx + dz * fz) < D.L / 2 + 0.3;
});
// ---- 遮蔽物を探す: まわりのマスを点数で比べる（敵の向きの遮蔽物・近さ・ちょうどよい距離・仲間から離れる・取られていない）
// o: { R: 探す半径, center: 探す中心（なければ自分）, pref: ちょうどよい距離（0 で見ない）, goal: 進む先（近づく方が少しよい）, spread: 仲間との間 }
// 次の物陰は行き先への道に沿って14m先から。前の物陰への道しかない時は通常の移動で道を作り直す。
export function routeAhead(a, to) {
  const { path, pathTo: goal, pi, repath } = a.ai;
  if (!path?.length || repath || !goal || Math.hypot(goal[0] - to[0], goal[1] - to[1]) > (to[2] == null ? 4 : 1)
      || (to[2] != null && Math.abs((goal[2] ?? -99) - to[2]) > 1)) return null;
  let x = a.x, z = a.z, left = 14;
  for (let i = pi || 0; i < path.length; i++) {
    const [px, pz] = path[i], d = Math.hypot(px - x, pz - z);
    if (d >= left) return [x + (px - x) * left / d, z + (pz - z) * left / d];
    x = px; z = pz; left -= d;
  }
  return [x, z];
}

function findCover(S, w, a, ctx, tx, tz, o = {}) {
  const { nav, cv } = ctx, W = nav.W, R = o.R || 12, [cx, cz] = o.center || [a.x, a.z];
  const ci = Math.floor(cx / NS), cj = Math.floor(cz / NS), rr = Math.ceil(R / NS);
  const friends = ctx.live[a.team];
  const claim = S.m.claim;
  const cand = [];
  for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
    const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= W || j >= nav.D) continue;
    if (di * di + dj * dj > rr * rr) continue;
    const k = j * W + i; if (nav.block[k]) continue;
    const c = claim.get(k); if (c && c.id !== a.id && S.t < c.until) continue;
    const kind = coverAgainst(nav, cv, k, tx, tz);
    const bush = bushAt(nav, cv, k) > 1.0 ? 1 : 0;
    if (!kind && !bush) continue;
    const x = (i + 0.5) * NS, z = (j + 0.5) * NS;
    const dMe = Math.hypot(x - a.x, z - a.z), dT = Math.hypot(tx - x, tz - z);
    let s = (kind === 1 ? 1.0 : kind === 2 ? 0.8 : 0.35) - dMe * 0.045;
    if (o.pref) s -= Math.min(0.6, Math.abs(dT - o.pref) / o.pref * 0.35);
    if (o.goal) s += (Math.hypot(o.goal.x - a.x, o.goal.z - a.z) - Math.hypot(o.goal.x - x, o.goal.z - z)) * 0.015;
    // 敵より向こう（敵の後ろ）へ回るのは遠い
    if (dT < 6) s -= 1;
    let near = 0; for (const b of friends) if (b !== a && Math.hypot(b.x - x, b.z - z) < (o.spread || 3)) near++;
    s -= near * 0.45;
    cand.push({ s, k, x, z, kind });
  }
  if (!cand.length) return null;
  cand.sort((p, q) => q.s - p.s);
  // 上位3つだけ、撃てるか（低い物は立って上から・高い物は横から）を見通しで確かめる
  const ty = heightAt(w, tx, tz) + 1.3; let first = null, tried = 0;
  for (const c of cand) {
    if (deepAt(w, c.x, c.z) || underCar(S, c.x, c.z)) continue; // 水の中の物陰は選ばない（撃てない）。止まっている車の下も（着けない。12-27。★21）
    if (o.route && walk(w, cx, cz, heightAt(w, cx, cz), c.x, c.z, 0.26) == null) continue;
    if (++tried > 3) break; first = first || c;
    const gy = heightAt(w, c.x, c.z);
    if (c.kind === 1 || c.kind === 0) { if (wLos(w, c.x, gy + 1.55, c.z, tx, ty, tz)) return { ...c, side: 1 }; continue; }
    // 高い物: 左右へ 0.8m 身を出して見えるか
    const d = Math.hypot(tx - c.x, tz - c.z) || 1, px = -(tz - c.z) / d, pz = (tx - c.x) / d;
    // (px, pz) は敵を向いたときの右。見えた側へ身を出す（リーン +1 が右）
    for (const sd of [1, -1]) if (wLos(w, c.x + px * sd * 0.8, gy + 1.5, c.z + pz * sd * 0.8, tx, ty, tz)) return { ...c, side: sd };
  }
  // 撃てる所がなければ、一番よい隠れ場所（撃たずに隠れる）
  return first && first.s > 0.3 ? { ...first, side: 1 } : null;
}
function claimCell(S, a, k, dur) { S.m.claim.set(k, { id: a.id, until: S.t + dur }); }

// ---- 倒れた仲間を起こす（25m まで。衛生兵は 40m）。true: この入力で決まり
// 撃ち合いの最中（狙っている敵が 1.5 秒以内に見えた）
const fighting = (S, a) => a.ai.tgt != null && S.t - (a.ai.seenT ?? -1e9) <= SEC(S, 1.5);
// 起こし始める前に時間が切れるか（倒れていられる時間は 30・20・10 秒。起こし始めれば止まる）。
//  平らな所で測ると、決めてから起こし始めるまで 5m 2.1 秒・12m 3.2 秒・24m 5.1 秒。回り道の分を少し足す。going: もう走り出している
const tooLate = (S, b, d, going) => S.t - (b.revT ?? -9) > 1 && b.dbno / DBNO * downSec(b) < (going ? 0.1 + Math.max(0, d - 1.3) * 0.17 : 1.3 + d * 0.18);
const hasBand = (a) => a.inv.gear.some(g => g.id === 'bandage' && g.n > 0);
// 任せてよい: ほかの人がもう起こしている・さっきあきらめた人
const leaveIt = (S, a, b) => (b.revBy !== a.id && S.t - (b.revT ?? -9) <= 2) || (a.ai.noRev && a.ai.noRev.id === b.id && S.t < a.ai.noRev.until);
// 倒れた人の胸のまわりで、立てて手が届く、いちばん近い所（間に物や人がある時に回り込む先）
const _rs = [0, 0, 0];
function reviveSpot(S, w, a, b, tp) {
  const x0 = a.x, y0 = a.y, z0 = a.z; let best = null, bd = 1e9;
  for (const r of [1.1, 1.6]) for (let k = 0; k < 12; k++) {
    const x = tp[0] + Math.sin(k * Math.PI / 6) * r, z = tp[2] + Math.cos(k * Math.PI / 6) * r, d = Math.hypot(x - x0, z - z0); if (d >= bd) continue;
    const g = groundAt(w, x, z, b.y + 0.6); if (!(Math.abs(g - b.y) < 1.2) || Math.abs(g - y0) > 0.6 + d * 0.9) continue; // 高さの違う所（橋の上と下など）は選ばない
    pushOut(w, x, z, g + 0.3, g + 1.6, 0.25, _rs); if (_rs[2]) continue;
    a.x = x; a.y = g; a.z = z; const ok = reachOK(S, w, a, 'person', b.id, 'revive'); a.x = x0; a.y = y0; a.z = z0;
    if (ok) { bd = d; best = { id: b.id, x, z }; }
  }
  return best;
}
function tryRevive(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai, R = a.warCls === 'medic' ? 40 : 25;
  if (!hasBand(a)) { ai.reviving = null; return false; } // 包帯がなければ起こせない（人と同じ）
  let b = ai.reviving != null ? S.byId[ai.reviving] : null;
  if (b && (!b.alive || !b.down || leaveIt(S, a, b) || tooLate(S, b, Math.hypot(b.x - a.x, b.z - a.z), true))) { b = null; ai.reviving = null; }
  if (!b && (S.t + a.id) % 30 === 0) {
    let bd = R;
    for (const c of S.actors) {
      if (c === a || c.team !== a.team || !c.alive || !c.down || leaveIt(S, a, c)) continue;
      const d = Math.hypot(c.x - a.x, c.z - a.z); if (d > bd || tooLate(S, c, d)) continue;
      // ほかの仲間がもう向かっている（撃ち合いで足が止まっている人は数えない）
      if (S.actors.some(q => q !== a && q.ai && q.ai.reviving === c.id && q.alive && !q.down && !fighting(S, q))) continue;
      bd = d; b = c;
    }
    if (b) ai.reviving = b.id;
  }
  if (!b) return false;
  // 手を当てる所は胸（足の位置から 1.3m ほど先）。人と同じ判定（胸まで 1.8m で起こすボタンが出る。間に物も人もなければ始まる: interact.js の reachOK）で届いてから押す。
  //  前は足の位置から 1.3m で止まり、足の側から近づくと、届かないまま押し続けた（12-25）
  const tp = Math.hypot(b.x - a.x, b.z - a.z) < 5 ? personPoint(S, b) : [b.x, b.y, b.z], d = Math.hypot(tp[0] - a.x, tp[2] - a.z), face = yawTo(tp[0] - a.x, tp[2] - a.z);
  if (ai.revFor !== b.id) { ai.revFor = b.id; ai.revNear = 0; ai.revTry = 0; ai.revGo = null; }
  const giveUp = () => { ai.noRev = { id: b.id, until: S.t + SEC(S, 15) }; ai.reviving = null; ai.revFor = null; return false; };
  // 起こしに行く間、倒した敵（分隊が知っている・8 秒以内）から見える所なら、敵との間に発煙弾
  if (ai.smokePlan && smokeGo(S, w, a, inp, dt)) return true;
  //  衛生だけ・新しい知らせ（4 秒）・敵が 20〜100m（近すぎると煙より撃ち合い、遠いと煙が届かない）・半分ほど（人によって使わない）
  if (a.warCls === 'medic' && !ai.smokePlan && d > 3 && d < 35 && (S.t + a.id) % 10 === 0 && hrand(S.seed + a.id, b.id, 88) < 0.5) {
    const th = nearestIntel(S, a, 100, b);
    if (th && S.t - th.t < SEC(S, 4) && Math.hypot(th.x - b.x, th.z - b.z) > 20 && wLos(w, th.x, (th.y ?? heightAt(w, th.x, th.z)) + 1.5, th.z, b.x, b.y + 0.4, b.z) && smokeBetween(S, th.x, (th.y ?? b.y) + 1.5, th.z, b.x, b.y + 0.4, b.z) < 0.5) {
      const L = Math.hypot(th.x - b.x, th.z - b.z), sx = b.x + (th.x - b.x) / L * 5, sz = b.z + (th.z - b.z) / L * 5;
      if (Math.hypot(sx - a.x, sz - a.z) < 30 && smokeOK(S, a, sx, sz)) { ai.smokePlan = { x: sx, z: sz, until: S.t + SEC(S, 3), r: 'revive' }; if (smokeGo(S, w, a, inp, dt)) return true; }
    }
  }
  const ok = d <= 1.8 && !a.swim && reachOK(S, w, a, 'person', b.id, 'revive');
  // 近すぎる: 始めると 0.7m まで下がる（interact.js の立ち位置）ので、そこで人や物にさえぎられて止まることがある。先に、空いた側へ立つ
  if (ok && d < 0.6 && !ai.revGo) { ai.revGo = reviveSpot(S, w, a, b, tp); if (ai.revGo) ai.repath = true; }
  if (ok && (d >= 0.6 || !ai.revGo)) {
    inp.stance = 1; inp.yaw = turnToward(a.yaw, face, sk.turn * Math.PI / 180 * dt);
    if (!(d < 0.3 || Math.abs(angDiff(face, a.yaw)) < 1) || a.stun > 0.3 || a.flash > 0.5) return true; // 向いてから。ひるんでいる間は押さない（始めてもすぐ止まる）
    if (++ai.revTry > 5) return giveUp();
    pushAct(inp, { a: 'op', k: 'person', id: b.id, op: 'revive' });
    return true;
  }
  // そばまで来ても届かない（間に物や人がある）: 届く所を探して回り込む。6 秒続いたら 15 秒あきらめる（ほかの味方が来られるように）
  if (d < 3) {
    ai.revNear += dt;
    if (ai.revNear > 6) return giveUp();
    if (d <= 1.8 && (S.t + a.id) % 15 === 0) { ai.revGo = reviveSpot(S, w, a, b, tp); if (ai.revGo) ai.repath = true; }
  }
  const go = ai.revGo; moveToPoint(S, w, a, inp, go ? [go.x, go.z, b.y] : [tp[0], tp[2], b.y], ctx, sk, dt, { sprint: d > 6, face: true });
  return true;
}

// ---- 治療（第4段階から）: ボットも医療キットを手に持ち、相手の方を向いて、引き金を押し続ける（interact.js の同じ処理を通る）
const holdsKit = (a) => a.ws.slot === 2 && a.ws.gear === 'medkit';
const handsFree = (a) => a.ws.st === 'ready' || a.ws.st === 'gear';
function useKit(a, inp, b, sk, dt) {
  inp.mx = 0; inp.mz = 0; inp.sprint = false; inp.stance = 1;
  if (b !== a) { inp.yaw = turnToward(a.yaw, yawTo(b.x - a.x, b.z - a.z), sk.turn * Math.PI / 180 * dt); inp.pitch = a.pitch * 0.9; }
  if (holdsKit(a)) inp.fire = handsFree(a); else if (handsFree(a)) pushAct(inp, { a: 'gear', id: 'medkit' });
  return true;
}
// 診る相手: 12m 以内の、体力 85% まで・出血・脚の負傷・戻せるダウンの段階がある味方（近い順。ほかの衛生が診ている人・走っている人（ボットは止まって待つ）は除く）。
//  いなければ自分。治りきるまで診る（12 秒まで・離れたらやめる）。傷ついた人が 3 人以上いて、近くに置いたキットがなければ、先に置く
const CARE = { see: 12, keep: 16, sec: 12 };
const sick = (b, self) => b.hp < b.maxHp * 0.85 || b.bleed > 0 || b.inj.leg > 0 || (!self && b.dbnoCount > 0 && b.stepOK);
function toHeal(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai;
  if (a.warCls !== 'medic' || !a.inv.gear.some(g => g.id === 'medkit' && g.n > 0) || a.swim) return false;
  let b = ai.care != null ? S.byId[ai.care] : null;
  if (b && (S.t > ai.careTo || !needsCare(b, b === a) || !b.alive || b.down || b.veh || (b.sprint && b.pid != null && b !== a) || Math.hypot(b.x - a.x, b.z - a.z) > CARE.keep)) { ai.care = null; b = null; }
  if (!b && (S.t + a.id) % 15 === 0) {
    let bd = CARE.see + 0.01, n = 0;
    for (const c of ctx.live[a.team]) {
      if (c === a || c.veh || c.swim || !sick(c, false) || Math.abs(c.y - a.y) > 2.5) continue;
      const d0 = Math.hypot(c.x - a.x, c.z - a.z); if (d0 > CARE.see) continue; n++;
      const d = d0 - (c.dbnoCount > 0 && c.stepOK ? 6 : 0); // 倒れたことのある人（段階を戻せる）を先に
      if (d >= bd || (c.sprint && c.pid != null) || (c.ai && c.ai.nurse && c.ai.nurse.id !== a.id && S.t - c.ai.nurse.t < 30)) continue;
      bd = d; b = c;
    }
    if (n >= 3 && ai.putKit == null && a.inv.gear.some(g => g.id === 'aidkit' && g.n > 0) && !(S.ammo || []).some(q => q.kit && q.team === a.team && Math.hypot(q.x - a.x, q.z - a.z) < 20)) ai.putKit = S.t + SEC(S, 4);
    if (!b && sick(a, true)) b = a;
    if (b) { ai.care = b.id; ai.careTo = S.t + SEC(S, CARE.sec); }
  }
  // 置くキット: 手に持って、引き金で足もとへ
  if (ai.putKit != null) {
    if (S.t > ai.putKit || !a.inv.gear.some(g => g.id === 'aidkit' && g.n > 0)) ai.putKit = null;
    else { putDown(a, inp, 'aidkit'); return true; }
  }
  if (!b) { if (holdsKit(a) && handsFree(a)) pushAct(inp, { a: 'switch', slot: 0 }); return false; }
  if (b.ai && b !== a) b.ai.nurse = { id: a.id, t: S.t };
  if (b !== a && !medReach(w, a, b, -1)) { moveToPoint(S, w, a, inp, [b.x, b.z, b.y], ctx, sk, dt, { sprint: false, face: true }); return true; }
  return useKit(a, inp, b, sk, dt);
}
// 傷ついた人（体力 70% まで・包帯のない出血）: 15m 以内に味方の置いたキットがあれば、そこへ行って使う
function toKit(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai;
  if (!needsKit(a)) { ai.kitGo = null; return false; }
  if (a.swim && (ai.kitGo == null || wasShot(S, a))) return false; // toAmmo と同じ
  let k = ai.kitGo != null ? (S.ammo || []).find(b => b.id === ai.kitGo && b.left > 0) : null;
  if (!k) {
    ai.kitGo = null;
    if (ai.tgt != null || !S.ammo || !S.ammo.length || !(a.hp < a.maxHp * 0.7 || (a.bleed > 0 && !a.inv.gear.some(g => g.id === 'bandage' && g.n > 0)))) return false;
    let bd = 15; for (const b of S.ammo) { if (!b.kit || b.team !== a.team || b.left <= 0 || Math.abs(b.y - a.y) > 3) continue; const d = Math.hypot(b.x - a.x, b.z - a.z); if (d < bd) { bd = d; k = b; } }
    if (!k) return false; ai.kitGo = k.id; ai.kitTo = S.t + SEC(S, 12);
  }
  if (S.t > ai.kitTo) { ai.kitGo = null; return false; }
  if (Math.hypot(k.x - a.x, k.z - a.z) > 1.6 || !canUse(w, a, k)) { moveToPoint(S, w, a, inp, [k.x, k.z, k.y], ctx, sk, dt, { sprint: false, face: true }); return true; }
  inp.mx = 0; inp.mz = 0; inp.stance = 1; ai.kitTo = S.t + SEC(S, 12);
  if (handsFree(a)) pushAct(inp, { a: 'usebox', k: 'aid', id: k.id });
  return true;
}

// ---- 倒れている（11-27 20:22「ダウン中の AI 全く動かない。賢く戦況に合わせて蘇生しやすい位置に移動するなど」）:
// 倒した敵（見ている・分隊が知っている）から見えていれば、近く（6m まで）の遮蔽物の陰へ。
//  見えていなければ、近くの衛生（なければ味方）の方へ少し（5m まで）寄る。起こされている・引きずられている・
//  起こしに来る味方がすぐそば（6m）にいる時は動かない（起こす人が追いかけなくてよいように）
function downThink(S, w, a, inp, ctx, sk, dt) {
  const ai = a.ai;
  inp.mx = 0; inp.mz = 0; inp.fire = false; inp.ads = false;
  if (a.dragBy != null || (a.revT != null && S.t - a.revT < SEC(S, 1))) { ai.dgo = null; return inp; }
  const helper = S.actors.find(q => q !== a && q.ai && q.ai.reviving === a.id && q.alive && !q.down);
  if (helper && Math.hypot(helper.x - a.x, helper.z - a.z) < 6) { ai.dgo = null; return inp; }
  if (ai.dgo && (S.t > ai.dgo.until || Math.hypot(ai.dgo.x - a.x, ai.dgo.z - a.z) < 0.6)) ai.dgo = null;
  if (!ai.dgo && (S.t + a.id) % 20 === 0) {
    const tb = ai.tgt != null ? S.byId[ai.tgt] : null;
    const th = tb && tb.alive && !tb.down ? (ai.tgtPos ? { x: ai.tgtPos[0], y: ai.tgtPos[1], z: ai.tgtPos[2] } : tb) : nearestIntel(S, a, 150); // 最後に見た所から逃げる
    let goal = null;
    if (th && wLos(w, th.x, (th.y ?? heightAt(w, th.x, th.z)) + 1.5, th.z, a.x, a.y + 0.35, a.z)) {
      if (ctx.covers > 0) { ctx.covers--; const c = findCover(S, w, a, ctx, th.x, th.z, { R: 6, pref: 0 }); if (c) goal = [c.x, c.z]; }
    } else {
      let best = null, bs = 40;
      for (const q of ctx.live[a.team]) { if (q === a) continue; const sc = Math.hypot(q.x - a.x, q.z - a.z) * (q.warCls === 'medic' ? 0.6 : 1); if (sc < bs) { bs = sc; best = q; } }
      if (best) {
        const d = Math.hypot(best.x - a.x, best.z - a.z);
        if (d > 5) { const k = Math.min(5, d - 3) / d, gx = a.x + (best.x - a.x) * k, gz = a.z + (best.z - a.z) * k; if (!th || !wLos(w, th.x, (th.y ?? heightAt(w, th.x, th.z)) + 1.5, th.z, gx, heightAt(w, gx, gz) + 0.35, gz)) goal = [gx, gz]; }
      }
    }
    if (goal) ai.dgo = { x: goal[0], z: goal[1], until: S.t + SEC(S, 14) };
  }
  // 這う: 行きたい方を見て前へ（倒れている時の這う向きは見ている向き。move.js）
  if (ai.dgo) { inp.yaw = yawTo(ai.dgo.x - a.x, ai.dgo.z - a.z); inp.mz = 1; }
  return inp;
}

// ---- 味方の要請に応える（requests.js が ai.req を置く）。true: この入力で決まり
//  行き先は人が 3m 動くまで変えない（動く人を追うたびに道を作り直さない）
function serveReq(S, w, a, inp, ctx, sk, dt, walkingOnly = false) {
  const ai = a.ai, r = ai.req, R = S.byId[r.id];
  if (S.t > r.until || (r.k !== 'guard' && r.k !== 'repair' && (!R || !R.alive))) { ai.req = null; return false; }
  const goTo = (x, z, y, run, near) => {
    if (r.gx == null || Math.hypot(r.gx - x, r.gz - z) > 3 || Math.abs((r.gy ?? y) - y) > 1.5) { r.gx = x; r.gz = z; r.gy = y; }
    const d = Math.hypot(r.gx - a.x, r.gz - a.z), dy = Math.abs(r.gy - a.y);
    if (d <= near && dy < 2) { r.walking = false; return false; }
    r.walking = true;
    moveToPoint(S, w, a, inp, [r.gx, r.gz, r.gy], ctx, sk, dt, { sprint: run || d > 12, face: true });
    return true;
  };
  // 泳いでいる間は、箱もキットも手に持てない: 頼んだ人のすぐそばまで行き（1）、まだ足がつかなければやめる（2）
  const afloat = () => { if (!a.swim) return 0; if (goTo(R.x, R.z, R.y, false, 0.8)) return 1; ai.req = null; return 2; };
  if (r.k === 'ammo') {
    const g = boxHeld(a); if (!g) { ai.req = null; return false; }
    if (r.n0 == null && goTo(R.x, R.z, R.y, false, 2.6)) return true;
    if (walkingOnly) return false;
    const wet = afloat(); if (wet) return wet === 1;
    // 着いた: 人の方を向き、箱を手に持って足もとの前へ置く（置き終わりは requests.js の stepRequests が見る）
    if (r.n0 == null) r.n0 = boxN(a);
    putDown(a, inp, g.id); inp.yaw = turnToward(a.yaw, yawTo(R.x - a.x, R.z - a.z), sk.turn * Math.PI / 180 * dt);
    return true;
  }
  // 修理を頼まれた（0.1.160。requests.js の repair）: 乗り物まで行き、止まっていれば直す（toRepair。直り切るまで）。動いている間は、そばまで追って待つ
  if (r.k === 'repair') {
    const v = vehById(S, r.v); if (!v || v.dead) { ai.req = null; return false; }
    if (Math.abs(v.spd) >= 0.5) { if (ai.repV === v.id) ai.repV = null; if (goTo(v.x, v.z, v.y, true, 9)) return true; if (walkingOnly) return false; inp.mx = 0; inp.mz = 0; inp.stance = 1; return true; }
    if (walkingOnly && Math.hypot(v.x - a.x, v.z - a.z) < 6) return false;
    ai.repV = v.id; r.walking = true; if (toRepair(S, w, a, inp, ctx, sk, dt)) return true;
    ai.req = null; return false; // 水の中・高さが違うなど、手が届かない
  }
  if (r.k === 'medic') {
    if (R.down) { ai.reviving = R.id; return tryRevive(S, w, a, inp, ctx, sk, dt); }
    if (goTo(R.x, R.z, R.y, false, 1.6)) return true;
    if (walkingOnly) return false;
    const wet = afloat(); if (wet) return wet === 1;
    // 着いた: 医療キットを手に持って治す
    return useKit(a, inp, R, sk, dt);
  }
  if (r.k === 'follow') {
    // 人の後ろに扇に並ぶ（3.5m + 1.3m × 順番）。人が走れば走る、しゃがめばしゃがむ。人の見ている方を見る
    const n = r.n || 0, side = (n % 2 ? 1 : -1) * (0.5 + 0.25 * Math.floor(n / 2)), D = 3.5 + 1.3 * n;
    const ang = R.yaw + Math.PI + side;
    const gx = R.x + Math.sin(ang) * D, gz = R.z + Math.cos(ang) * D;
    if (goTo(gx, gz, R.y, !!R.sprint, 2.2)) return true;
    if (walkingOnly) return false;
    inp.mx = 0; inp.mz = 0; inp.stance = R.stance === 2 ? 1 : R.stance || 0;
    if (!lookSound(S, a, inp, sk, dt)) inp.yaw = turnToward(a.yaw, R.yaw + side * 0.6, sk.turn * 0.5 * Math.PI / 180 * dt);
    inp.pitch = a.pitch * 0.9;
    return true;
  }
  if (r.k === 'guard') {
    // 言われた場所のまわり（2.5〜5m の輪）に散って、言った人が見ていた方を見張る
    const n = r.n || 0, ang = r.yaw + (n - 2.5) * 0.7, D = 2.5 + (n % 3) * 1.2;
    const gx = r.x + Math.sin(ang) * D, gz = r.z + Math.cos(ang) * D;
    if (goTo(gx, gz, r.y, false, 1.4)) return true;
    if (walkingOnly) return false;
    inp.mx = 0; inp.mz = 0; inp.stance = 1;
    if (!ai.watchT || S.t > ai.watchT) { ai.watchT = S.t + SEC(S, 2.5 + 3 * hrand(a.id, S.t, 15)); ai.watchOff = (hrand(a.id, S.t, 16) - 0.5) * 1.4; }
    if (!lookSound(S, a, inp, sk, dt)) inp.yaw = turnToward(a.yaw, r.yaw + (n - 2.5) * 0.35 + ai.watchOff, sk.turn * 0.4 * Math.PI / 180 * dt);
    inp.pitch = a.pitch * 0.9;
    return true;
  }
  ai.req = null; return false;
}

// 音・撃たれた向き・「敵発見」の方を見る（1.5 秒）。true: 見ている
function lookSound(S, a, inp, sk, dt) {
  const ai = a.ai; if (!ai.look || S.t - ai.lookT >= SEC(S, 1.5)) return false;
  const e = eyeAI(S, a); inp.yaw = turnToward(a.yaw, yawTo(ai.look[0] - e[0], ai.look[2] - e[2]), sk.turn * Math.PI / 180 * dt);
  return true;
}

// 発煙弾を投げてよいか: 持っている・自分（60 秒）と分隊（25 秒）の間をあけた・その場所の近く（14m）にもう煙（立っている・飛んでいる）がない
function smokeOK(S, a, x, z) {
  const ai = a.ai;
  if (S.t < (ai.smokeT || 0) || !a.inv.gear.some(g => g.id === 'smoke' && g.n > 0)) return false;
  const Q = matchMem(S).sqSmoke || (matchMem(S).sqSmoke = new Map());
  if (S.t < (Q.get(a.team + ':' + a.squad) || 0)) return false;
  // 同じ分隊の誰かがもう投げようとしている（同じこまで 2 人が決めて、続けて投げないように）
  for (const b of S.actors) if (b !== a && b.team === a.team && b.squad === a.squad && b.ai && b.ai.smokePlan && S.t <= b.ai.smokePlan.until) return false;
  for (const c of S.clouds || []) if (c.type === 'smoke' && Math.hypot(c.x - x, c.z - z) < 14) return false;
  for (const n of S.nades || []) if (n.type === 'smoke' && n.team === a.team && Math.hypot(n.x - x, n.z - z) < 20) return false;
  return true;
}
// 決めた発煙弾を投げる（持ち替え → 向く → 投げる）。投げたら自分と分隊の間をあける。3 秒で投げられなければやめる
function smokeGo(S, w, a, inp, dt) {
  const ai = a.ai, P = ai.smokePlan;
  if (!P || a.swim || S.t > P.until || !a.inv.gear.some(g => g.id === 'smoke' && g.n > 0)) { ai.smokePlan = null; return false; }
  if (!throwAt(S, w, a, inp, dt, 'smoke', P.x, P.z)) return false; // 角度を探している・どの角度でも届かない: ほかの動きを続ける
  if (inp.fire) {
    const M = matchMem(S); (M.smokeWhy || (M.smokeWhy = {}))[P.r] = (M.smokeWhy[P.r] || 0) + 1;
    ai.smokePlan = null; ai.smokeT = S.t + SEC(S, 60);
    const Q = matchMem(S).sqSmoke || (matchMem(S).sqSmoke = new Map()); Q.set(a.team + ':' + a.squad, S.t + SEC(S, 25));
  }
  return true;
}

// 投げ物を点へ（角度を探す → 持ち替え → 向く → 投げる）。true: 投げている途中。false: 投げない（まだ角度を探している間も）
//  人と同じ強さで、角度を変えて投げる（12-26 14:57）。前は、上へ 24° の 1 つの角度で強さを変えていて、間の建物や壁に当たって届かず、人より 5m ほど遠くへ投げられた。
//  投げる前に、本当の飛び方と同じ計算で、爆発する所を見る。狙った所から 3m まで（高さは 2m まで）に落ちる角度だけで投げ、どの角度でも届かなければ投げない。
//  破片手榴弾は、爆発する所が自分から 9m（爆風の 8m＋1m）・味方から 8m より近い時も投げない。探す時と、投げる直前に見る。投げないと決めたら、破片は 3 秒・煙は 1 秒は考えない
const NADE_SAFE = 9, NADE_HIT = 3, NADE_GOOD = 2;
// 自分の投げた破片手榴弾がまだ爆発しておらず、(x, z) へ進むと爆風の届く所へ近づくか
const nadeAhead = (S, a, x, z) => S.nades.some(n => n.by === a.id && n.type === 'frag' && Math.hypot(n.x - a.x, n.z - a.z) < NADE_SAFE && (n.x - a.x) * (x - a.x) + (n.z - a.z) * (z - a.z) > 0);
// 自分の投げた破片手榴弾が爆発するまで、どの動き方（道・撃ち合いの横歩き・抜け出し・詰まりの横ずれ）でも、爆風の届く所へ近づかない。もう中にいるなら、離れる（12-26 10:19）。
//  前は道を歩く時だけ止まり、ほかの動きで近づいた後は、爆風の中で立って待っていた。飛んで行く途中（2m/s より速く離れて行く間）は、近づかないだけ
function nadeKeep(S, a, inp) {
  let n = null, nd = NADE_SAFE;
  for (const q of S.nades) if (q.by === a.id && q.type === 'frag') { const d = Math.hypot(q.x - a.x, q.z - a.z); if (d < nd) { nd = d; n = q; } }
  if (!n || nd < 0.05) return;
  const ux = (n.x - a.x) / nd, uz = (n.z - a.z) / nd, sy = Math.sin(inp.yaw), cy = Math.cos(inp.yaw), f = ux * sy + uz * cy, r = -ux * cy + uz * sy; // 手榴弾の向き（前・右）
  if (nd < 8.5 && n.vx * ux + n.vz * uz < 2) { inp.mz = -f; inp.mx = -r; inp.sprint = false; inp.stance = 0; return; }
  const k = inp.mz * f + inp.mx * r; if (k > 0) { inp.mz -= k * f; inp.mx -= k * r; inp.sprint = false; }
}
// (yaw, pitch) の向きへ投げた時の、狙った所からの外れ m（自分か味方を巻き込む・高さが違う所に落ちるなら 99）。_nt.e: 手前（＋）か先（−）へ外れた分
const _nt = { m: 99, e: 0 };
function nadeTry(S, w, a, nade, yaw, pitch, tx, tz, ty) {
  const p = nadeLand(S, w, a, nade, yaw, pitch, THROW_PW), sx = Math.sin(yaw), sz = Math.cos(yaw);
  _nt.m = Math.hypot(p.x - tx, p.z - tz); _nt.e = (tx - p.x) * sx + (tz - p.z) * sz;
  if (Math.abs(p.y - ty) > 2 || (nade === 'frag' && (Math.hypot(p.x - a.x, p.z - a.z) < NADE_SAFE || S.actors.some(b => b !== a && b.team === a.team && b.alive && Math.hypot(b.x - p.x, b.z - p.z) < 8)))) _nt.m = 99;
  return _nt;
}
// 投げる角度を探す: 1 こまに 1 つずつ、本当の世界で飛ばして見る（重さを分ける）。平らな所の答え（低い山・高い山）から始め、少し外れたら、外れた分だけ直して見る。
//  2m までに落ちる角度があれば、それで投げる。なければ低い方から 6° ずつ見て、3m までの中でいちばん近い角度。返す物: 角度。null = まだ探している。false = どの角度でも届かない
function nadeAim(S, w, a, nade, yaw, d, tx, tz, ty) {
  const ai = a.ai; let q = ai.nadeS;
  if (!q || q.n !== nade || Math.hypot(q.x - tx, q.z - tz) > 1.5 || S.t - q.t > 30) q = ai.nadeS = { n: nade, x: tx, z: tz, i: 0, best: null, m: NADE_HIT, pt: null, L: nadePitch(S, a, nade, yaw, d, ty).map((p, k) => [p, k]) };
  q.t = S.t; if (q.pt != null) return q.pt;
  if (q.i >= q.L.length) {
    if (q.i && !q.all) { q.all = true; for (let p = -0.45; p < 1.35; p += 0.1) q.L.push([p, -1]); } // 平らな所の答えがどれもだめ
    else return q.best != null ? q.pt = q.best : false;
  }
  const [pt, k] = q.L[q.i++], r = nadeTry(S, w, a, nade, yaw, pt, tx, tz, ty), e = r.e;
  if (r.m <= q.m) { q.m = r.m; q.best = pt; }
  if (q.m <= NADE_GOOD) return q.pt = q.best;
  if (k >= 0 && Math.abs(e) > 1 && Math.abs(e) < 8) { const L = nadePitch(S, a, nade, yaw, d + e, ty); if (L.length > k) q.L.splice(q.i, 0, [L[k], -1]); }
  return null;
}
function throwAt(S, w, a, inp, dt, nade, tx, tz, ty = Math.max(heightAt(w, tx, tz), groundAt(w, tx, tz, a.y + 1.5))) {
  const ai = a.ai, d = Math.hypot(tx - a.x, tz - a.z), yw = yawTo(tx - a.x, tz - a.z), held = a.ws.slot === 2 && a.ws.gear === nade;
  ai.nadeUse = S.t;
  const stop = () => { ai.nadeS = null; ai.nadeRe = 0; if (nade === 'frag') ai.nadeT = S.t + SEC(S, 3); else { ai.smokePlan = null; ai.smokeT = Math.max(ai.smokeT || 0, S.t + SEC(S, 1)); } if (held) { ai.selT = S.t; pushAct(inp, { a: 'switch', slot: 0 }); } return false; };
  const pt = nadeAim(S, w, a, nade, yw, d, tx, tz, ty);
  if (pt === false) return stop();
  if (pt == null && !held) return false; // 探している間は、ほかの動きを続ける
  inp.yaw = turnToward(a.yaw, yw, 7 * dt);
  if (pt != null) inp.pitch = turnToward(a.pitch, pt, 3 * dt);
  if (!held) { if (!ai.selT || S.t - ai.selT > SEC(S, 1)) { ai.selT = S.t; pushAct(inp, { a: 'gear', id: nade }); } return true; }
  if (pt != null && (a.ws.st === 'gear' || a.ws.st === 'ready') && Math.abs(angDiff(inp.yaw, yw)) < 0.03 && Math.abs(inp.pitch - pt) < 0.02) {
    // 投げる直前: 今の場所と向きで、もう一度見る（探した時は歩いていて、止まると少しずれる）。始めは 2m まで、探し直した後は 3m までで投げる。外れるなら、2 回までは探し直す
    if (nadeTry(S, w, a, nade, inp.yaw, inp.pitch, tx, tz, ty).m > (ai.nadeRe ? NADE_HIT : NADE_GOOD)) { ai.nadeRe = (ai.nadeRe || 0) + 1; if (ai.nadeRe > 2) return stop(); ai.nadeS = null; return true; }
    inp.fire = true; ai.nadeS = null; ai.nadeRe = 0;
    ai.nadeT = S.t + SEC(S, 15);
  }
  return true;
}

// 仲間から離れる（近すぎると横へ押す）
function separate(S, a, inp, ctx, R = 3) {
  let px = 0, pz = 0;
  const G = ctx.near ? ctx.near[a.team] : null, ci = Math.floor(a.x / 4), cj = Math.floor(a.z / 4);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    const list = G ? G.get((ci + di) * 8192 + cj + dj) : (di === 0 && dj === 0 ? ctx.live[a.team] : null);
    if (!list) continue;
    for (const b of list) {
      if (b === a) continue;
      const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
      if (d < R && d > 1e-3) { const k = (R - d) / R; px += dx / d * k; pz += dz / d * k; }
    }
  }
  if (!px && !pz) return;
  const sy = Math.sin(inp.yaw), cy = Math.cos(inp.yaw);
  inp.mz += (px * sy + pz * cy) * 0.8; inp.mx += (px * -cy + pz * sy) * 0.8;
  const L = Math.hypot(inp.mx, inp.mz); if (L > 1) { inp.mx /= L; inp.mz /= L; }
}

// ---- 建物（11-27「AI が建物の中に入ってこない」）
// 建物の中の道（作ってあるか、このステップの予算で作れるなら）
//  まだなら 1 ステップに 12 区切り（マス 200〜400 個）まで作り進める（アパートは 30 ステップほど。その間は null）
const _ns = { used: 0 };
function navFor(w, bd, ctx) {
  if (navReady(ctx.M, bd)) return bldNav(w, bd);
  if (ctx.inavN > 0) { const nav = navStep(w, bd, ctx.inavN, _ns, ctx.M); ctx.inavN -= _ns.used; return nav; }
  return null;
}
// 試合ごとの覚え（建物の道の進み・拠点の近くの建物）。S.m の中に置くと dump で JSON にされるので、外の WeakMap に
const MST = new WeakMap();
export function matchMem(S) { let o = MST.get(S.m); if (!o) MST.set(S.m, o = {}); return o; }
// 保存と復元（T82）。拠点の近くの建物（fbld）は作り直せるので書かない
export function packMem(S, w) {
  const M = matchMem(S);
  return { navs: packNavs(w, M), smoke: [...(M.sqSmoke || [])], why: M.smokeWhy || null, hunt: [...(M.hunt || [])] };
}
export function unpackMem(S, w, o) {
  const M = matchMem(S);
  unpackNavs(w, o.navs, M);
  if (o.smoke.length) M.sqSmoke = new Map(o.smoke);
  if (o.why) M.smokeWhy = { ...o.why };
  if (o.hunt.length) M.hunt = new Map(o.hunt.map(([k, L]) => [k, L.map(q => ({ ...q }))]));
}
// 出入り口を選ぶ: 外の点 (px, pz) に近く、中の点 (qx, qz) にも近い所
function pickExit(nav, px, pz, qx, qz) {
  let best = null, bs = Infinity;
  for (const e of nav.exits) { const s = Math.hypot(e.x - px, e.z - pz) + Math.hypot(e.ix - qx, e.iz - qz) * 0.7; if (s < bs) { bs = s; best = e; } }
  return best;
}
// よけて歩く車: 止まっている車と残骸のうち、自分か行き先の 60m の中の物（橋の上と下は別）。道が長くても、近づけば作り直すので足りる
function parked(S, a, to) {
  const L = [];
  for (const v of S.veh || []) {
    const d = Math.hypot(v.x - a.x, v.z - a.z); if (Math.abs(v.spd) > 1 || Math.min(d, Math.hypot(v.x - to[0], v.z - to[1])) > 60 || Math.abs(v.y - a.y) > 3 + d * 0.15) continue;
    L.push({ x: v.x, y: v.y, z: v.z, fx: Math.sin(v.yaw), fz: Math.cos(v.yaw), hw: VEH[v.type].W / 2, hl: VEH[v.type].L / 2 });
  }
  return L;
}
// 今いる所からの、建物の中の道。階段の途中なら、まず階段の上か下の端へ（着くまでが短い方）。
//  前は、高さのいちばん近い階の、いちばん近い所から始めていて、手すりの向こうの点へまっすぐ押し続けた（12-26）
//  今いるマスのまん中から見通せても、今いる所からは壁の角に当たる時は、まずマスのまん中へ（12-27。★22）
function fromHere(w, ns, a, k) {
  const E = stairAt(ns, a.x, a.y, a.z);
  if (!E) { const c = cellOf(ns, a.x, a.y, a.z), P = findInPath(ns, c, k); if (P && walk(w, a.x, a.z, a.y, P[0][0], P[0][1], 0.26) == null) P.unshift([...cellPt(ns, c), 1]); return P; }
  let best = null, bl = 1e9;
  for (const e of E) { const P = e.k === k ? [] : findInPath(ns, e.k, k); if (!P) continue; let l = e.d, [x, z] = e.p; for (const q of P) { l += Math.hypot(q[0] - x, q[1] - z); [x, z] = q; } if (l < bl) { bl = l; best = [[e.p[0], e.p[1], 1], [...cellPt(ns, e.k), 1], ...P]; } }
  return best;
}
// 道を作る: 外どうしは外の格子。始まりか終わりが建物の中なら、中の格子と出入り口でつなぐ（出る→外→入る）。
//  to: [x, z] か [x, z, 高さ]（2 階の窓など）。null: 建物の中の道がまだ作れない（次のステップで）
function planPath(S, w, a, to, ctx) {
  const cars = parked(S, a, to);
  const outP = (sx, sz, tx, tz) => { const me = sx === a.x && sz === a.z, q = findWarPath(ctx.nav, sx, sz, tx, tz, Math.min(24000, ctx.pathBudget), me ? a.y : null, tx === to[0] && tz === to[1] ? to[2] ?? null : null, cars); ctx.pathBudget -= ctx.nav.lastExp || 0; return q || [[tx, tz]]; };
  const bs = bldOf(w, a.x, a.z), bt = bldOf(w, to[0], to[1]);
  if (!bs && !bt) return outP(a.x, a.z, to[0], to[1]);
  const ns = bs ? navFor(w, bs, ctx) : null, nt = bt ? (bt === bs ? ns : navFor(w, bt, ctx)) : null;
  if ((bs && !ns) || (bt && !nt)) return null;
  const ty = to.length > 2 && to[2] != null ? to[2] : bt ? bt.y : 0;
  if (bs && bs === bt) return fromHere(w, ns, a, cellOf(ns, to[0], ty, to[1])) || [[to[0], to[1], 1]];
  const P = [];
  let sx = a.x, sz = a.z;
  if (bs) {
    const e = pickExit(ns, to[0], to[1], a.x, a.z);
    if (e) { const ip = fromHere(w, ns, a, e.k); if (ip) P.push(...ip); P.push([e.ix, e.iz, 1], [e.x, e.z, 1]); sx = e.x; sz = e.z; }
  }
  if (bt) {
    const e = pickExit(nt, sx, sz, to[0], to[1]);
    if (!e) { P.push(...outP(sx, sz, to[0], to[1])); return P; }
    const op = outP(sx, sz, e.x, e.z); op[op.length - 1] = [e.x, e.z, 1]; P.push(...op, [e.ix, e.iz, 1]);
    const ip = findInPath(nt, e.k, cellOf(nt, to[0], ty, to[1]));
    if (ip) P.push(...ip); else P.push([to[0], to[1], 1]);
  } else P.push(...outP(sx, sz, to[0], to[1]));
  return P;
}
// 建物の中の敵を探しに入る人: チームで建物ごとに 2 人まで（3 秒ごとに入り直す。倒れた・離れた人の枠は空く）
function huntSlot(S, a, bid) {
  const mm = matchMem(S), H = mm.hunt || (mm.hunt = new Map()), key = a.team + ':' + bid;
  const L = (H.get(key) || []).filter(q => q.until > S.t && q.id !== a.id && S.byId[q.id] && S.byId[q.id].alive && !S.byId[q.id].down);
  if (L.length >= 2) { H.set(key, L); return false; }
  L.push({ id: a.id, until: S.t + SEC(S, 3) }); H.set(key, L);
  return true;
}
// 通り抜ける建物の中の点（x, z の近く 30m までの建物。立てるマスから運で。上の階・屋上も 4 割）。中の道がまだなければ null
function bldVia(S, w, a, ctx, x, z, pair) {
  let bd = null, bdD = 30;
  for (const b of w.blds || []) { if (b.down) continue; const r = b.rect, dd = Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3])); if (dd < bdD) { bdD = dd; bd = b; } }
  if (!bd) return null;
  const nav = navFor(w, bd, ctx); if (!nav || !nav.open.length) return null;
  const up = hrand(S.seed + a.id, pair, 85) < 0.4;
  for (let n = 0; n < 30; n++) {
    const k = Math.floor(hrand(S.seed + a.id + n, pair, 86) * nav.open.length);
    if (!nav.open[k]) continue;
    const l = Math.floor(k / nav.NC); if (up !== (l > 0)) continue;
    const c = k % nav.NC, i = c % nav.W, j = (c - i) / nav.W;
    return [nav.cx(i), nav.cz(j), nav.lv[l]];
  }
  return null;
}
// 拠点の近くの建物（拠点の円から 8m まで）。拠点ごとに覚えておく
function bldsNear(S, w, f) {
  const mm = matchMem(S), C = mm.fbld || (mm.fbld = new Map());
  let L = C.get(f.id);
  if (!L) {
    L = [];
    for (const bd of w.blds || []) { const r = bd.rect, dx = Math.max(r[0] - f.x, 0, f.x - r[2]), dz = Math.max(r[1] - f.z, 0, f.z - r[3]); if (Math.hypot(dx, dz) < f.r + 8) L.push(bd); }
    C.set(f.id, L);
  }
  return L.filter(bd => !bd.down);
}
// 窓の場所を選ぶ: 敵の来る方 (tx, tz) へ向いた窓（取られていない・仲間と離れる）。
//  o: { blds: 探す建物, near: [x, z, 半径]（この近くだけ）, f: 拠点（近いほどよい） }
function windowSpot(S, w, a, ctx, tx, tz, o) {
  let best = null, bsc = -Infinity;
  for (const bd of o.blds) {
    const nav = navFor(w, bd, ctx); if (!nav) continue;
    for (const wn of nav.wins) {
      if (o.near && Math.hypot(wn.x - o.near[0], wn.z - o.near[1]) > o.near[2]) continue;
      // 拠点を守る窓は拠点の円から o.fR（守る時 15m・取りに来た時 2m）まで。向かう間も「守る」のまま（objective）。遠すぎる窓は着くまでが長い
      if (o.f && Math.hypot(wn.x - o.f.x, wn.z - o.f.z) > o.f.r + (o.fR ?? 15)) continue;
      if (o.maxD && Math.hypot(wn.x - a.x, wn.z - a.z) > o.maxD) continue;
      const dx = tx - wn.x, dz = tz - wn.z, d = Math.hypot(dx, dz) || 1;
      const face = (wn.n[0] * dx + wn.n[1] * dz) / d; if (face < 0.35 || d < 6) continue;
      const key = 'w' + bd.id + ':' + wn.k, c = S.m.claim.get(key); if (c && c.id !== a.id && S.t < c.until) continue;
      // 2 階はよい・高すぎる（塔の上など）は上るのに長くかかるので少し悪い
      const up = wn.y - bd.y;
      let sc = face + (up > 2 && up < 8 ? 0.25 : 0) - Math.max(0, up - 8) * 0.05 - Math.hypot(wn.x - a.x, wn.z - a.z) * 0.02 + hrand(a.id, wn.k, 74) * 0.3;
      if (o.f) sc -= Math.hypot(wn.x - o.f.x, wn.z - o.f.z) / (o.f.r + 15) * 0.5;
      for (const b of ctx.live[a.team]) if (b !== a && Math.hypot(b.x - wn.x, b.z - wn.z) < 2.5 && Math.abs(b.y - wn.y) < 1.5) sc -= 0.6;
      if (sc > bsc) { bsc = sc; best = { x: wn.x, z: wn.z, y: wn.y, n: wn.n, key, win: true, k: -1, kind: 1, side: 1 }; }
    }
  }
  return best;
}
// 拠点の円の中にある建物の中の場所（立てるマスから運で選ぶ。仲間から離れる・取られていない）。拠点を取る数に入る
function insideSpot(S, w, a, ctx, f, bl) {
  let best = null, bsc = -Infinity;
  for (const bd of bl) {
    const nav = navFor(w, bd, ctx); if (!nav) continue;
    for (let n = 0; n < 24; n++) {
      const k = Math.floor(hrand(a.id + bd.id * 31, Math.floor(S.t / SEC(S, 20)), 90 + n) * nav.open.length);
      if (!nav.open[k]) continue;
      const l = Math.floor(k / nav.NC), c = k % nav.NC, i = c % nav.W, j = (c - i) / nav.W, x = nav.cx(i), z = nav.cz(j), y = nav.lv[l];
      if (Math.hypot(x - f.x, z - f.z) > f.r - 1 || Math.abs(y - f.y) > 10) continue;
      const key = 'i' + bd.id + ':' + k, cl = S.m.claim.get(key); if (cl && cl.id !== a.id && S.t < cl.until) continue;
      let sc = hrand(a.id, k, 91) - Math.hypot(x - a.x, z - a.z) * 0.01;
      for (const b of ctx.live[a.team]) if (b !== a && Math.hypot(b.x - x, b.z - z) < 3 && Math.abs(b.y - y) < 1.5) sc -= 0.6;
      if (sc > bsc) { bsc = sc; best = { x, z, y, key, k: -1, kind: 0, side: 1 }; }
    }
  }
  return best;
}
// 遮蔽物の向きの強さ（窓: 外へ向いて敵の方なら低い物と同じ 1）
function covKind(ctx, c, tx, tz) {
  if (c.win) return (c.n[0] * (tx - c.x) + c.n[1] * (tz - c.z)) / (Math.hypot(tx - c.x, tz - c.z) || 1) > 0.2 ? 1 : 0;
  return c.k >= 0 ? coverAgainst(ctx.nav, ctx.cv, c.k, tx, tz) : 0;
}
const covAt = (c, a) => Math.hypot(c.x - a.x, c.z - a.z) < (c.win ? 0.6 : 1.0) && (c.y == null || Math.abs(c.y - a.y) < 1.2);
const ptOf = (c) => c.y != null ? [c.x, c.z, c.y] : [c.x, c.z];
// 窓の見張りの場所に着いている

// 抜け出す向き: 8 方向へ 1m ずつ 8m まで、足元が今の高さ ±0.6m のまま・壁に当たらない所までの長さ。いちばん長い向きの先
function escapeDir(S, w, a) {
  let best = null, bl = 2;
  for (let k = 0; k < 8; k++) {
    const an = k * Math.PI / 4 + 0.3, dx = Math.sin(an), dz = Math.cos(an);
    let L = 0, y = a.y;
    for (let r = 1; r <= 8; r++) {
      const x = a.x + dx * r, z = a.z + dz * r, g = groundAt(w, x, z, y + 0.7);
      if (!isFinite(g) || Math.abs(g - y) > 0.6) break;
      pushOut(w, x, z, g + 0.3, g + 1.6, 0.3, _esc); if (_esc[2] || vehPush(S, x, z, g, g + 1.6, 0.3, _esc)) break;
      L = r; y = g;
    }
    if (L > bl) { bl = L; best = [a.x + dx * L, a.z + dz * L]; }
  }
  return best;
}
const _esc = [0, 0, 0];

// 点へ歩く（道を作り、詰まったら乗り越え・横へずれる・作り直す）
function moveToPoint(S, w, a, inp, to, ctx, sk, dt, o = {}) {
  const ai = a.ai;
  // 遮蔽物で止まっていた間などは、「歩こうとしているのに進めない時間」に数えない（12-26）: 前は数えていて、4 秒より長く止まった後に歩き出すたびに、
  //  すぐ「抜け出し」になり、行き先と関係のない、いちばん長く歩ける向きへ 2.5 秒歩いていた（抜け出しの 8 割。囲まれた所へ入りこむ元）
  if (S.t - (ai.mvT ?? -1e9) > SEC(S, 0.5)) { ai.mv = null; ai.prog = null; } ai.mvT = S.t;
  // 抜け出し中（橋の下の溝など、道の点が上の段にあって進めない時）: 同じ高さで歩ける向きへ少し歩いてから道を作り直す
  if (ai.esc && S.t < ai.esc.until) {
    steerToward(a, inp, ai.esc.x, ai.esc.z, 1);
    if (o.face && !ai.lookLock) inp.yaw = turnToward(a.yaw, yawTo(ai.esc.x - a.x, ai.esc.z - a.z), sk.turn * Math.PI / 180 * dt);
    inp.sprint = false;
    if (Math.hypot(ai.esc.x - a.x, ai.esc.z - a.z) > 1) return;
  }
  if (ai.esc) { ai.esc = null; ai.repath = true; }
  const need = !ai.path || !ai.pathTo || Math.hypot(ai.pathTo[0] - to[0], ai.pathTo[1] - to[1]) > (to[2] != null ? 1 : 4) || (to[2] != null && Math.abs((ai.pathTo[2] ?? -99) - to[2]) > 1) || S.t - ai.pathT > 900 || ai.repath;
  if (need && ctx.paths > 0 && ctx.pathBudget > 1500) {
    ctx.paths--;
    const np = planPath(S, w, a, to, ctx);
    // 建物の中の道がまだない（このステップでは作れない）: 前の道のまま、次のステップで作り直す
    if (np) { ai.path = np; ai.pi = 0; ai.pathTo = to.slice(); ai.pathT = S.t; ai.repath = false; } else ai.repath = true;
  }
  // ★23 生け垣の手前などで、探索が途中までの道を返したまま終点に着いた時。
  // 同じ升目・同じ予算で行き先側から探す。今いる所までつながった時だけ使う。
  const end = ai.path?.[ai.pi];
  if (!need && end && ai.pi === ai.path.length - 1 && !end[2] && to[2] == null
      && Math.hypot(end[0] - a.x, end[1] - a.z) < 0.2 && Math.hypot(to[0] - a.x, to[1] - a.z) > 4
      && S.t >= (ai.backPathT || 0) && ctx.paths > 0 && ctx.pathBudget > 8000
      && !bldOf(w, a.x, a.z) && !bldOf(w, to[0], to[1])) {
    ctx.paths--;
    ai.backPathT = S.t + SEC(S, 3);
    const back = findWarPath(ctx.nav, to[0], to[1], a.x, a.z, ctx.pathBudget, null, a.y, parked(S, a, to));
    ctx.pathBudget -= ctx.nav.lastExp || 0;
    const last = back?.at(-1);
    if (last && Math.hypot(last[0] - a.x, last[1] - a.z) < 0.2 && back.length > 1) {
      back.pop(); back.reverse(); back.push(to.slice());
      ai.path = back; ai.pi = 0; ai.pathT = S.t; ai.pathTo = to.slice();
    }
  }
  const P = ai.path || [to];
  // 中の点（3つめが 1: 建物の中・出入り口・塀のすき間）は 0.45m まで寄ってから次へ（角を切ると壁に引っかかる）。
  //  それでも角に引っかかって進めなかった後（6 秒の間）は、0.2m まで寄る（階段の上の手すりの角で、押し続けていた。12-26）
  //  0.2〜0.45m では、次の点の方へまっすぐ歩ける時だけ、次へ移る（踊り場の壁の端をこすって止まっていた。12-26）
  while (ai.pi < P.length - 1) {
    const q = P[ai.pi], n = P[ai.pi + 1], d = Math.hypot(q[0] - a.x, q[1] - a.z); if (d >= (q[2] ? 0.45 : q[3] || 2.0)) break; // q[3]: 車のそばの点
    if (q[2] && d >= 0.2) { const l = Math.hypot(n[0] - a.x, n[1] - a.z), f = Math.min(1, 1.2 / Math.max(0.01, l)); if (S.t < (ai.tight || 0) || walk(w, a.x, a.z, a.y, a.x + (n[0] - a.x) * f, a.z + (n[1] - a.z) * f, 0.26) == null) break; }
    ai.pi++;
  }
  const p = P[Math.min(ai.pi || 0, P.length - 1)];
  if (o.face && !ai.lookLock) { inp.yaw = turnToward(a.yaw, yawTo(p[0] - a.x, p[1] - a.z), sk.turn * Math.PI / 180 * dt); inp.pitch = a.pitch * 0.85; }
  steerToward(a, inp, p[0], p[1], 1);
  // 自分の投げた手榴弾が爆発するまで、爆風の届く所へは進まない（待っている間は、詰まりに数えない）
  if (S.nades.length && nadeAhead(S, a, p[0], p[1])) { inp.mx = 0; inp.mz = 0; inp.sprint = false; ai.prog = null; ai.mv = null; return; }
  separate(S, a, inp, ctx, p[2] ? 1.2 : 2.8);
  inp.sprint = !!o.sprint && !p[2] && Math.abs(angDiff(inp.yaw, a.yaw)) < 0.3 && inp.mz > 0.5;
  // 詰まり: 進みたいのに遅い
  const want = Math.hypot(inp.mx, inp.mz) > 0.3;
  if (want && a.spd < 0.4) ai.stuckT = (ai.stuckT || 0) + dt; else ai.stuckT = Math.max(0, (ai.stuckT || 0) - dt * 2);
  if (ai.stuckT > 0.8 && ai.stuckT - dt <= 0.8) pushAct(inp, { a: 'vault' });
  if (ai.stuckT > 1.6) { inp.mx = (a.id % 2 ? 1 : -1); inp.mz = -0.2; }
  if (ai.stuckT > 3) { ai.stuckT = 0; ai.repath = true; ai.pi = Math.min((ai.pi || 0) + 1, P.length - 1); }
  // 進んでいない（横へずれると速さは出るので、上の数え方では詰まりと分からない。溝の底など）: 4 秒、点へ 0.4m も近づけなければ、
  //  乗り越えを試して、次の点へ・道を作り直す（11-27）
  const dNow = Math.hypot(p[0] - a.x, p[1] - a.z);
  // 中の点のすぐそば（1m 以内）で 1.5 秒進めない（壁ぎわ・階段の端で 0.45m まで寄れない）: 次の点へ
  if (p[2] && dNow < 1.0 && ai.prog && ai.prog.P === P && ai.prog.pi === ai.pi && S.t - ai.prog.t > SEC(S, 1.5) && ai.pi < P.length - 1) { ai.pi++; ai.prog = null; }
  if (!want || (dNow < 0.8 && !p[2]) || !ai.prog || ai.prog.P !== P || ai.prog.pi !== ai.pi || dNow < ai.prog.d - 0.4) ai.prog = { P, pi: ai.pi, d: dNow, t: S.t };
  else if (S.t - ai.prog.t > SEC(S, 4)) { ai.prog = null; ai.repath = true; if (p[2]) ai.tight = S.t + SEC(S, 6); ai.pi = Math.min((ai.pi || 0) + 1, P.length - 1); pushAct(inp, { a: 'vault' }); }
  // 道が作り直され続けても、4 秒で 1.2m も動けていなければ（橋脚の角に向かって押し続ける など）: 抜け出す向きへ 2.5 秒歩く
  //  （8 方向で、同じ高さのまま歩ける距離がいちばん長い向き）
  if (!want) ai.mv = null;
  else if (!ai.mv || Math.hypot(a.x - ai.mv.x, a.z - ai.mv.z) > 1.2) ai.mv = { x: a.x, z: a.z, t: S.t };
  else if (S.t - ai.mv.t > SEC(S, 4)) { ai.mv = null; ai.repath = true; const e = escapeDir(S, w, a); if (e) ai.esc = { x: e[0], z: e[1], until: S.t + SEC(S, 2.5) }; }
}

// 乗り物の中の敵を狙う意味があるか: 外に出ている席は撃てる。中の席は、その車を傷められる物を持つ時だけ（RPG・銃座・砲。12.7mm と 25mm は戦車に効かない）。
//  LUV と AMV は、60m までなら小銃でも窓が割れる
function worth(S, a, b, d) {
  const v = vehById(S, b.veh.id), s = v && seatOf(S, b); if (!v || !s || s.open) return true;
  const D = VEH[v.type], me = a.veh ? seatOf(S, a) : null;
  if (me && (me.gun || me.cmdr)) { const M = VEH[vehById(S, a.veh.id).type]; return (M.tank && me.gun) || !D.tank || (!!me.gun && M.turret.gun === 'kpb30'); }
  if (!a.veh && a.inv.rpg && a.inv.rpg.in + a.inv.rpg.n > 0 && d < 250) return true;
  return !D.tank && !D.apc && d < 60;
}
// 見回す: 近い敵から順に、視野・音・見通しで探す。見つけたら反応の遅れを置いて狙う。茂みの向こう・麦畑の伏せは見つけにくい
function scan(S, w, a, ctx, sk) {
  const ai = a.ai, foes = ctx.live[1 - a.team];
  const e = eyeAI(S, a);
  const maxD = rangeOf(a)[2] * 1.1;
  // 目（eyes.js）: 人ごとの違い・目の向き・のぞいている照準器。戦車の砲手と車長・装甲車の砲は、席の倍率のある照準器で見ているので、今までの速さより遅くしない
  const E = eyesOf(S, a), sighted = a.veh ? seatLens(S, a) : null, Ls = sighted || lensOf(a), gaze = ai.tgt != null || (ai.look && S.t - ai.lookT < SEC(S, 1.5)) || (a.ads || 0) > 0.7 || Ls.half ? 0 : gazeOf(S, a), busy = (a.spd || 0) > 3.5 ? 0.75 : 1; // 走りながらは、遠くを見つけにくい
  const cand = [];
  for (const b of foes) {
    const bx = b.x - a.x, bz = b.z - a.z; if (bx > maxD || bx < -maxD || bz > maxD || bz < -maxD) continue; // 遠すぎる人は、距離を測る前に飛ばす（0.1.161。結果は同じ）
    const d = Math.hypot(bx, bz);
    if (d > maxD) continue;
    // 出撃した直後で守られている人（base.js）は狙わない。見つけている時間もためない（保護が切れる瞬間を待ち構えない）
    if (b.spawnProt > 0 || (b.veh && (vehById(S, b.veh.id) || {}).prot)) { if (ai.seen) delete ai.seen[b.id]; if (ai.tgt === b.id) ai.tgt = null; continue; }
    if (b.veh && !worth(S, a, b, d)) { if (ai.tgt === b.id) ai.tgt = null; continue; }
    cand.push([d, b]);
  }
  // のぞいている時は、像の中の人を先に調べる
  if (Ls.half) for (const c of cand) if (Math.abs(angDiff(yawTo(c[1].x - a.x, c[1].z - a.z), a.yaw)) < Ls.half) c[0] *= 0.1;
  cand.sort((p, q) => p[0] - q[0]);
  // 今の相手（c0）が見えている間は、近さが同じくらいの敵（今の相手までの 2/3 より近くはない）が見えても、狙う相手を替えない（12-27 05:02）。
  //  前は、いつも見えた中でいちばん近い敵へ替えていた: 身を乗り出す・向きを変えるだけで見える敵が入れ替わり、替えるたびに撃ち始めるまでの待ち（reactAt）が
  //  やり直しになって、撃たないまま止まることがあった。見えなくなって 0.3 秒までも、替えない。
  //  銃で撃てない相手（戦車・装甲車の中）と、足を止めて撃つには遠い相手（ちょうどよい距離の 2 倍より先）からは、撃てる敵へ替える。砲口がふさがっている間は、前のとおり近い順
  const c0 = ai.tgt != null ? S.byId[ai.tgt] : null, p0 = c0 && ai.tgtPos && S.t - (ai.seenT ?? -1e9) >= SCAN_EVERY * 2 ? { x: ai.tgtPos[0], z: ai.tgtPos[2] } : c0, dc = p0 ? Math.hypot(p0.x - a.x, p0.z - a.z) : 0, dF2 = rangeOf(a)[1] * 2;
  const keep = !!c0 && c0.alive && !c0.down && S.t - (ai.blkT ?? -1e9) > SEC(S, 0.5), hard = (b) => !!b.veh && hardVeh(S, b);
  const better = (b, d) => d < dc * KEEP_D || (!a.veh && ((dc > dF2 && d <= dF2) || (hard(c0) && !hard(b))));
  let found = null, alt = null, n = 0, odd = null;
  for (const [, b] of cand) {
    if (n >= 4 || alt) { if (!keep) break; if (b !== c0) continue; }
    const d = Math.hypot(b.x - a.x, b.z - a.z), turn = angDiff(yawTo(b.x - a.x, b.z - a.z), a.yaw), ang = Math.abs(turn);
    // 聞こえる: 撃った音（90m まで）・走る足音（16m まで）
    const heard = (b.fireK || 0) > 0.2 && d < 90, steps = !heard && d < 16 && (b.spd || 0) > 3.2 && b.ground !== false;
    const fov = ai.tgt === b.id ? 2.0 : 1.05;
    // 視野の端（60°〜100°）: 走っている相手の動きだけ目に入る（人の目は端で動きに気づく。見つけるのは遅い。11-20）
    const edge = ang > fov && ang < 1.75 && d < 60 && (b.spd || 0) > 2.5;
    if (ang > fov && d > 20 && !heard && !edge && !steps) continue;
    n++;
    const by = b.y + (b.st > 1.5 ? 0.35 : b.st > 0.5 ? 0.95 : 1.35);
    const mem = ai.seen || (ai.seen = {});
    const r = mem[b.id] || (mem[b.id] = { det: 0, n: 0, t: -1e9 });
    // 胸が隠れていても、頭が出ていれば（低い壁・窓の下・土のうの向こう）見える。体の一部だけなので見つけにくい（11-20）
    //  見通しの結果は 0.3 秒・どちらも 0.6m 動かない間は使い回す（11-26: 撃ち合いの間、同じ相手を何度も遠くまで調べて重かった）
    let part;
    const L = r.los;
    if (L && S.t - L.t < 18 && Math.abs(L.ax - a.x) + Math.abs(L.az - a.z) < 0.6 && Math.abs(L.bx - b.x) + Math.abs(L.bz - b.z) < 0.6 && L.st === b.st && L.ast === a.st) part = L.part;
    else {
      // 車の陰も、壁の陰と同じ（12-26）: 前は車だけを透かして見ていて、車の向こうに全部隠れた敵を狙い続けた。窓ごしは見える（vehHides）
      const sees = (y) => wLos(w, e[0], e[1], e[2], b.x, y, b.z) && !vehHides(S, e[0], e[1], e[2], b.x, y, b.z, a.veh ? a.veh.id : -1, b.veh ? b.veh.id : -1);
      part = sees(by) ? 1 : sees(b.y + (b.st > 1.5 ? 0.45 : b.st > 0.5 ? 1.15 : 1.62)) ? 0.45 : 0;
      r.los = { t: S.t, ax: a.x, az: a.z, bx: b.x, bz: b.z, st: b.st, ast: a.st, part };
    }
    // 見えないが聞こえた（壁・角の向こうの銃声や足音）: 人と同じく、音のしたおおよその向き（±8°・遠いほどずれる）へ振り向く（11-26）。
    //  狙う相手がいるとき・振り向いてすぐ（1.5 秒）はしない。振り向けば、見回しで見つけられる
    //  50m より遠い銃声は、線が通っていても、視野の外なら同じ（back。0.1.159）。前は、背中の向こうの遠い敵も、音だけで正確に見つけた
    const back = ang > fov && d > EYE.near && !edge;
    if ((!part || back) && (heard || steps) && ai.tgt == null && S.t - (ai.lookT ?? -1e9) > SEC(S, 1.5)) {
      const err = (hrand(a.id, S.t, 43) - 0.5) * (0.28 + Math.min(0.3, d / 300)), ang2 = yawTo(b.x - a.x, b.z - a.z) + err;
      ai.look = [a.x + Math.sin(ang2) * d, b.y + 1.3, a.z + Math.cos(ang2) * d]; ai.lookT = S.t;
    }
    if (!part) continue;
    // 煙（発煙弾）の向こうは見えない。薄いところは見つけにくい（11-19 18:16）
    const sm = smokeBetween(S, e[0], e[1], e[2], b.x, by, b.z);
    if (sm >= 0.6) continue;
    forget(S, r, b); // 見えなかった間に忘れた分
    // 遠い・伏せ・しゃがみ・茂みの向こう・麦畑の伏せは見つけにくい（見ている時間をためる）
    // 遠くの相手を見つける速さ（12-04 12:51「高所で一方的に撃っているときに…遠い距離から多数の敵が一瞬で見つけて集中砲火するのはおかしい」）:
    //  遠いほど遅い（30m まで 1・100m 0.6・200m 0.3・その先 0.18）。撃っている相手の光と音で見つけやすいのは近い時だけ（60m で 2 倍 → 300m で 1 倍）。
    //  高い所（6m 以上上・60m より先）は見上げないので 0.7 倍。撃っていても 150m より先は茂み・葉の隠れが効く
    const fire = (b.fireK || 0) > 0.2, fireK = fire ? 1 + Math.max(0, Math.min(1, 1 - (d - 60) / 240)) : 1;
    //  50m までは、この表のまま。50〜90m で、見かけの大きさ・倍率・目の向きの決まり（eyes.js の seeRate）へ移る（0.1.159）
    let k = (d < 30 ? 1 : d < 100 ? 0.6 : d < 200 ? 0.3 : 0.18) * (b.st > 1.5 ? 0.45 : b.st > 0.5 ? 0.75 : 1) * ((b.spd || 0) > 1 ? 1.3 : 1) * fireK * (ang < 0.5 ? 1 : ang <= fov || heard ? 0.6 : 0.35) * part, kn = k;
    const mix = Math.max(0, Math.min(1, (d - EYE.near) / (EYE.far - EYE.near)));
    if (mix > 0) {
      const [ki0, ka0] = seeRate(S, E, Ls, b, d, Math.abs(turn - gaze * gazeK(d)), part, fire), bl = back ? 0 : blendK(w, b) * busy * luckOf(S, a, b), ki = ki0 * bl, ka = ka0 * bl;
      k = sighted ? Math.max(k, ki) : k * (1 - mix) + ki * mix; kn = Math.max(kn * (1 - mix) + ka * mix, k);
      // 撃ち合っている間は、ほかの遠い相手（60m から）に気づきにくい（目の前の相手に集中している）
      if (!sighted && d > 60 && ai.tgt != null && ai.tgt !== b.id && S.t - (ai.seenT ?? -1e9) < SEC(S, 1)) { const q = 1 - 0.5 * Math.min(1, (d - 60) / 30); k *= q; kn *= q; }
    }
    let hid = 1;
    if (d > 60 && b.y - a.y > 6 && ai.tgt !== b.id) hid *= 0.7;
    //  もう何人も狙っている遠くの相手は、ほかの人は気づくのが遅い（それぞれ自分の前を見ている。前は 120m より先・3 人から半分だけ）
    if (d > 50 && ai.tgt !== b.id && ctx.focus) hid *= shareK(ctx.focus[a.team].get(b.id) || 0, d);
    if (d > 12 && (!fire || d > 150)) {
      const ck = concealK(w, e, b, by); if (ck < 0.07) continue; hid *= ck;
      // 明るい外から、屋根の下（建物の中の影）にいる相手は見えにくい（撃てば光で分かる）
      if (d > 8 && underRoof(w, b.x, b.y, b.z) && !underRoof(w, a.x, a.y, a.z)) hid *= 0.55;
    }
    // 撃たれて頭を下げている（制圧）と、見回しが鈍る
    hid *= (1 - 0.5 * Math.min(1, a.supp || 0)) * (1 - sm);
    r.det = Math.min(1.5, r.det + k * hid * SCAN_EVERY * S.dt * EYE.rate); r.n = Math.min(1.5, (r.n || 0) + kn * hid * SCAN_EVERY * S.dt * EYE.rate);
    r.t = S.t; r.x = b.x; r.z = b.z;
    // 何かいる（敵とは、まだ分からない）: そちらを見る。倍率のある照準器を持っていれば、のぞいて確かめる（glance）
    if (r.det < 1 && r.n >= 1 && !odd && S.t - (r.g ?? -1e9) > SEC(S, 8)) odd = [b, d, r];
    if (r.det >= 1) { if (b === c0 || !keep || better(b, d)) { found = b; break; } alt = b; }
  }
  if (alt && !found && S.t - (ai.seenT ?? -1e9) > SEC(S, KEEP_T)) found = alt;
  else if (alt && found !== alt) tellSquad(S, a, alt); // 狙わなくても、見えた敵は分隊に伝える
  if (found) {
    if (S.t - (ai.seenT ?? -1e9) > SEC(S, 0.5)) ai.see0 = S.t; // 敵が見え始めた時（だれでも。0.5 秒より長くとぎれたら、始めから）
    // 撃ち返すまで: 人ごとの反応に、遠いほど長い間（狙いを合わせる。200m で +0.5 秒）
    if (ai.tgt !== found.id) { const dF = Math.hypot(found.x - a.x, found.z - a.z), slow = 1 + (E.react - 1) * Math.max(0, Math.min(1, (dF - TRACK.near) / 30)); ai.tgt = found.id; ai.reactAt = S.t + Math.round(((sk.react[0] + (sk.react[1] - sk.react[0]) * hrand(a.id, S.t, 21)) * slow + Math.min(1.2, Math.max(0, dF - 60) / 280) + 0.45 * Math.min(1, pressOf(S, a)) * Math.max(0, Math.min(1, (dF - 15) / 15))) / S.dt); }
    ai.seenT = S.t; ai.tgtPos = [found.x, found.y, found.z]; ai.tgtId = found.id;
    tellSquad(S, a, found);
  } else if (ai.tgt == null && !a.veh) {
    if (odd) glance(S, a, odd[0], odd[1], odd[2]);
    // そばの味方が撃っている: 撃っている方へ、おおよそ目をやる（敵の場所は分からない）
    else if ((S.t + a.id * 11) % SEC(S, 1) < SCAN_EVERY && S.t - (ai.lookT ?? -1e9) > SEC(S, 3)) {
      const m = ctx.live[a.team].find(q => q !== a && (q.fireK || 0) > 0.2 && Math.hypot(q.x - a.x, q.z - a.z) < 30);
      if (m && hrand(a.id, S.t, 45) < 0.5) { const y = m.yaw + (hrand(a.id, S.t, 46) - 0.5) * 0.4; ai.look = [m.x + Math.sin(y) * 80, a.y + 1.3, m.z + Math.cos(y) * 80]; ai.lookT = S.t; }
    }
  }
}
// 何かいる: おおよその向き（±2°）を見る。倍率のある照準器があれば、足を止めて 3 秒までのぞく（think の glass）
function glance(S, a, b, d, r) {
  const ai = a.ai; if (S.t - (ai.lookT ?? -1e9) <= SEC(S, 1.5)) return;
  r.g = S.t; // 同じ相手を確かめ直すのは 8 秒たってから（分からない物を見つめて、止まり続けない）
  const y = yawTo(b.x - a.x, b.z - a.z) + (hrand(a.id, S.t, 47) - 0.5) * 0.07;
  ai.look = [a.x + Math.sin(y) * d, b.y + 1.2, a.z + Math.cos(y) * d]; ai.lookT = S.t;
  if (glassOf(a) >= 1.9 && !((a.supp || 0) > 0.15) && !a.swim && S.t - (ai.glass ? ai.glass.until : -1e9) > SEC(S, 4)) ai.glass = { x: ai.look[0], y: ai.look[1], z: ai.look[2], until: S.t + SEC(S, 3) };
}
// 屋根の下（頭の上 4m までに天井・床がある）
function underRoof(w, x, y, z) { return ceilAt(w, x, z, y + 0.5) < y + 4; }
// 隠れ具合（1 は丸見え）: 間の茂み（目の高さの線が茂みを通る）・木の葉のかさ（11-20）・麦畑で伏せ・しゃがみ
function concealK(w, e, b, by) {
  let k = 1;
  // 木の葉のかさ（だ円の玉で見る。まん中を通ると葉が厚く、ほぼ見えない・縁は半分）。幹は見通し（los）がふさぐ
  const T = w.trees;
  if (T && T.length) {
    const gi = treeGrid(w), dx = b.x - e[0], dy = by - e[1], dz = b.z - e[2], L = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(L / 8));
    const seen = new Set(); let last = null;
    for (let s = 0; s <= n; s++) {
      const key = Math.floor((e[0] + dx * s / n) / 16) * 8192 + Math.floor((e[2] + dz * s / n) / 16); if (key === last) continue; last = key; // 同じマスを続けて調べない（0.1.161。結果は同じ）
      const L2 = gi.get(key); if (!L2) continue;
      for (const q of L2) {
        if (seen.has(q)) continue; seen.add(q);
        const c = crownOf(q);
        // だ円をまるい玉にのばした空間で、線分のいちばん近い所
        const ox = (e[0] - c[0]) / c[3], oy = (e[1] - c[1]) / c[4], oz = (e[2] - c[2]) / c[3];
        const ux = dx / c[3], uy = dy / c[4], uz = dz / c[3], uu = ux * ux + uy * uy + uz * uz;
        if (uu < 1e-9) continue;
        const t = Math.max(0.03, Math.min(0.97, -(ox * ux + oy * uy + oz * uz) / uu));
        const r = Math.hypot(ox + ux * t, oy + uy * t, oz + uz * t);
        if (r < 0.75) k *= 0.15; else if (r < 1) k *= 0.5;
        if (k < 0.05) return k;
      }
    }
  }
  const B = w.bushes;
  if (B && B.length) {
    const gi = bushGrid(w), dx = b.x - e[0], dz = b.z - e[2], L = Math.hypot(dx, dz);
    const n = Math.ceil(L / 8);
    const seen = new Set(); let last = null;
    for (let s = 0; s <= n; s++) {
      const x = e[0] + dx * s / n, z = e[2] + dz * s / n, key = Math.floor(x / 16) * 8192 + Math.floor(z / 16); if (key === last) continue; last = key;
      const L2 = gi.get(key); if (!L2) continue;
      for (const q of L2) {
        if (seen.has(q)) continue; seen.add(q);
        const t = Math.max(0, Math.min(1, ((q.x - e[0]) * dx + (q.z - e[2]) * dz) / (L * L)));
        if (t < 0.03 || t > 0.97) continue;
        const px = e[0] + dx * t, pz = e[2] + dz * t, py = e[1] + (by - e[1]) * t;
        if (Math.hypot(px - q.x, pz - q.z) < q.r * 0.85 && py < q.y + q.h && py > q.y) k *= 0.25;
      }
    }
  }
  if (b.st > 1.5 && w.fields) for (const f of w.fields) if (f.kind === 'wheat' && b.x > f.x0 && b.x < f.x1 && b.z > f.z0 && b.z < f.z1) { k *= 0.3; break; }
  return k;
}
// 木の葉のかさ [中心 x, y, z, 横の半径, 縦の半径]（render.js の遠くの形と同じ大きさ）
const _crowns = new WeakMap();
function crownOf(q) {
  let c = _crowns.get(q);
  if (c) return c;
  const s = q.s || 1;
  const birch = q.kind !== 'pine' && ((q.cyl ?? 0) * 7919) % 100 < 22;
  c = q.kind === 'pine' ? [q.x, q.y + 4.0 * s, q.z, 1.6 * s, 3.0 * s] : birch ? [q.x, q.y + 4.6 * s, q.z, 1.6 * s, 1.9 * s] : [q.x, q.y + 4.3 * s, q.z, 2.6 * s, 2.1 * s];
  _crowns.set(q, c);
  return c;
}
function treeGrid(w) {
  if (w._treeGrid) return w._treeGrid;
  const m = new Map();
  for (const q of w.trees || []) {
    if (q.cyl != null && w.cyls && w.cyls[q.cyl] && !w.cyls[q.cyl].alive) continue; // 倒れた木の葉は隠さない
    const c = crownOf(q);
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const key = Math.floor((c[0] + ox * c[3]) / 16) * 8192 + Math.floor((c[2] + oz * c[3]) / 16);
      if (!m.has(key)) m.set(key, new Set());
      m.get(key).add(q);
    }
  }
  const out = new Map(); for (const [k, s] of m) out.set(k, [...s]);
  w._treeGrid = out;
  return out;
}
function bushGrid(w) {
  if (w._bushGrid) return w._bushGrid;
  const m = new Map();
  for (const q of w.bushes || []) {
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const key = Math.floor((q.x + ox * q.r) / 16) * 8192 + Math.floor((q.z + oz * q.r) / 16);
      if (!m.has(key)) m.set(key, new Set());
      m.get(key).add(q);
    }
  }
  const out = new Map(); for (const [k, s] of m) out.set(k, [...s]);
  w._bushGrid = out;
  return out;
}

// 狙う（弾の落ちと、相手の動きの見越しを足す）。戻り値: 狙いのずれ（ラジアン）
function aimAtTgt(S, a, inp, b0, sk, dt, visible, o = {}) {
  const ai = a.ai, e = eyeAI(S, a);
  const b = b0 || { id: ai.tgt, x: ai.tgtPos[0], y: ai.tgtPos[1], z: ai.tgtPos[2], st: 0, vx: 0, vz: 0 };
  const head = Math.hypot(b.x - a.x, b.z - a.z) < 20 && hrand(a.id, Math.floor(S.t / 120), 22) < 0.35;
  // 川の中の相手（12-10）: 水の下は弾が届かないので、水面より上（胸の上・頭）を狙う
  const ty = Math.max(b.y + (b.st > 1.5 ? 0.3 : b.st > 0.5 ? (head ? 1.15 : 0.85) : (head ? 1.62 : 1.25)), b.wet > 0.05 ? b.y + b.wet + 0.3 : -1e9);
  const W = curW(a), v = (W && W.vel) || 800;
  const dx0 = b.x - e[0], dz0 = b.z - e[2], d = Math.hypot(dx0, dz0), tof = d / v;
  // 相手の場所・速さ・高さは、目で追って見積もる（eyes.js の track）。30m までは今までどおり、60m から先は見積もりだけ。
  //  見越しは人ごと・2 秒ごとに ±24% ずれる。走る向きを変える・跳ぶと、追いつくまで外れる（前は遅れなしで、走っても跳んでも同じだけ当たった）
  //  戦車の砲手と車長・装甲車の砲は、今までどおり（砲の照準が、相手の速さと距離から狙う先を決める）
  const eyeZ = a.veh ? seatLens(S, a) : null, far = b0 && !eyeZ ? Math.max(0, Math.min(1, (d - TRACK.near) / (TRACK.far - TRACK.near))) : 0, q = b0 && b0.id != null ? track(S, a, b0, dt) : null, E = eyesOf(S, a);
  const z = Math.max(1, a.mountW ? 4 : (a.ads || 0) > 0.7 ? glassOf(a) : 1), fine = Math.pow(z, -0.3); // 倍率の高い照準器で見ているほど、動きを読み違えにくい
  const mixed = (x, y) => q ? x + (y - x) * far : x, lead = 1 + far * TRACK.lead * fine * 2 * (hrand(a.id, Math.floor(S.t / 120), 331) - 0.5) / E.far;
  const px = mixed(b.x, q && q.x), pz = mixed(b.z, q && q.z), py = mixed(b.y, q && q.y) - b.y, vx = mixed(b.vx || 0, q && q.vx), vz = mixed(b.vz || 0, q && q.vz);
  const tx = px + vx * tof * lead, tz = pz + vz * tof * lead;
  const dx = tx - e[0], dy = ty + py - e[1], dz = tz - e[2], h = Math.hypot(dx, dz);
  let wantYaw = yawTo(dx, dz), wantPitch = Math.atan2(dy + 0.5 * G * tof * tof, h);
  // ぶれ: 目標が変わったら大きく、狙い続けると小さく。遠いと少し大きい（体が小さく見える）。動きながらは大きい
  if (ai.aimId !== b.id) { ai.aimId = b.id; ai.aimErr = sk.err * (0.7 + 0.6 * hrand(a.id, S.t, 31)) * Math.PI / 180; ai.aimT = 0; ai.aimDir = hrand(a.id, S.t, 32) * Math.PI * 2; }
  ai.aimT += dt;
  // 急に向きを変えた・跳んだ: 狙い直し（ずれが大きくなり、また 1 秒ほどで合っていく。遠いほど効く）
  if (far > 0) { const swerve = Math.hypot((b0.vx || 0) - q.vx, (b0.vz || 0) - q.vz) > 2.5, hop = b0.ground === false || Math.abs(b0.vy || 0) > 1.2, lim = hop ? 0.7 : 1.0; if ((swerve || hop) && ai.aimT > lim) ai.aimT += (lim - ai.aimT) * far; }
  const settle = Math.exp(-ai.aimT * 1.4);
  //  遠い相手への角度のずれは、照準器の倍率で決まる（0.1.159。前は、等倍でも 150m で 0.35 倍まで小さくなった）
  const rk0 = h < 20 ? 1 : Math.max(0.35, 1 - (h - 20) / 200);
  const rk = rk0 + ((z > 1.5 ? Math.max(0.7 / Math.sqrt(z), 1 - (h - 20) / 200) : Math.max(0.6, 1 - (h - 20) / 320)) / E.far - rk0) * far;
  const mv = Math.min(1, (a.spd || 0) / 4);
  // 横へ動く相手は、追いながら撃つので外しやすい（見かけの速さに比例）
  const run = b0 ? far * fine * Math.min(0.03, Math.abs(vx * dz - vz * dx) / Math.max(1, h * h) * 0.09) : 0;
  let err = (ai.aimErr * (0.22 + 0.78 * settle) * rk + run + 0.004 * Math.pow(a.supp || 0, 1.3) * (1 - (a.ads || 0))) * (1 + 0.8 * (a.supp || 0)) * (visible ? 1 : 2) * (1 + mv * 0.6);
  if (far > 0) err *= 1 + far * (drift(S, a) - 1);
  if (!b0 && h > TRACK.near) err += doubt(S, ai) / h; // 見えない間: 最後に見た所から、時間で広がる範囲のどこか
  const wob = ai.aimDir + ai.aimT * 0.9;
  wantYaw += Math.cos(wob) * err; wantPitch += Math.sin(wob) * err * 0.6;
  if (W) { wantPitch -= (a.ws.rp * Math.PI / 180) * sk.comp; wantYaw -= (a.ws.ry * Math.PI / 180) * sk.comp; }
  wantPitch += o.up || 0; wantYaw += o.side || 0;
  // 振り向く速さ: 30m までは今までどおり一定。遠い相手には、合うほどゆっくり（追いながら、細かく合わせる）。前は、遠くても一定の速さで向き、ぴたりと止まった
  const full = sk.turn * Math.PI / 180 * dt, flow = far > 0 ? Math.abs(vx * dz - vz * dx) / Math.max(1, h * h) : 0, pace = (x) => far > 0 ? full + (Math.min(full, (Math.max(0.03, Math.abs(x) * 8) + flow) * dt) - full) * far : full;
  const sp = pace(wantPitch - a.pitch);
  inp.yaw = turnToward(a.yaw, wantYaw, pace(angDiff(wantYaw, a.yaw)));
  inp.pitch = a.pitch + Math.max(-sp, Math.min(sp, wantPitch - a.pitch));
  return Math.abs(angDiff(inp.yaw, wantYaw)) + Math.abs(inp.pitch - wantPitch);
}

// 見る線が通る茂みの数（テスト・ほかの処理用。2つ以上で見えない）
export function bushesBetween(w, ax, ay, az, bx, by, bz) {
  const k = concealK(w, [ax, ay, az], { x: bx, z: bz, st: 0 }, by);
  return k >= 0.99 ? 0 : k > 0.2 ? 1 : 2;
}

// テスト用（中の決まりを直接確かめる）
export const _aiT = { planPath, windowSpot, insideSpot, bldsNear };
