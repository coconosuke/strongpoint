// 大規模戦の要請（11-27 16:51「弾薬箱をくれ等の指示や要請ができるボタン。アイテム選択同様ホイールで選ぶ。ai もそれに反応する」）
// スマホでは声を出しにくいので、
// 味方には頭の上の印と出来事の欄で伝わり、ボットは応える:
//  弾薬をくれ: 弾薬箱を持っている近くの味方（分隊を先に）が来て、足もとへ箱を置く（近くに箱があれば「そこにある」）。主副とも空のボットも頼む（ai.js の toAmmo）
//  衛生兵: 近くの衛生兵が来て治す・起こす（倒れていて衛生兵がいなければ分隊の近い人）
//  ついて来い: 分隊のボット（4 人まで）が 90 秒ついて来る（もう一度で解く）
//  ここを守れ: 分隊のボットが、その場所のまわりで 2 分守る
//  敵発見: 照準の先の敵に印（見えていなければ照準の先の場所）。分隊のボットがそちらを見て、向かう
//  ありがとう: 出来事に出るだけ
//  修理を頼む（0.1.160）: 傷んだ味方の乗り物が相手の時だけ、円の「ありがとう」の場所に出る。相手は 乗っている物 → 照準の先（60m まで）→ そば（12m まで）の順に 1 台。
//   近くの工兵のボット 1 人が来て直す。人の工兵には、乗り物の上の印・向き・距離。直る・壊れる・離れすぎる（200m）・60 秒で消える
import { eyeOf } from '../engine/combat.js';
import { raycast, heightAt, los } from './world.js';
import { vehById, rayVeh, VEH } from './vehicles.js';
import { heardBy } from './eyes.js';

export const REQ = {
  ammo: { label: '弾薬をくれ', say: '弾薬をくれ！' },
  medic: { label: '衛生兵！', say: '衛生兵！' },
  follow: { label: 'ついて来い', say: 'ついて来い！' },
  guard: { label: 'ここを守れ', say: 'ここを守れ！' },
  enemy: { label: '敵発見', say: '敵発見！' },
  thanks: { label: 'ありがとう', say: 'ありがとう！' },
  // 円の並び（REQ_ORDER）には入れない。場面が合う時だけ、ありがとうの場所に出す（game.js）
  repair: { label: '修理を頼む', say: '修理を頼む！' },
};
export const REQ_ORDER = ['ammo', 'medic', 'follow', 'guard', 'enemy', 'thanks'];
const SECS = { ammo: 45, medic: 60, follow: 90, guard: 120, repair: 60 };
export const FIX = { aim: 60, near: 12, reach: 150, far: 200, hot: 25, warm: 60 }; // 修理: 照準の先・そば・工兵の届く距離・離れすぎ・敵がいれば行かない / 遠回りとみなす距離（m）
const T = (S, s) => Math.round(s / S.dt);

const bots = (S, a) => S.actors.filter(b => b !== a && b.ai && b.ai.type === 'war' && b.team === a.team && b.alive && !b.down && b.deployed !== false && !b.dummy);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// 持っている弾薬箱の数
export const boxN = (b) => !b.inv || !b.inv.gear ? 0 : b.inv.gear.reduce((n, g) => n + (g.id === 'ammobig' || g.id === 'ammosmall' ? g.n : 0), 0);
const hasBox = (b) => boxN(b) > 0;
// 治療が要らない: 体力がほぼ満タンで、出血・脚の負傷・戻せるダウンの段階もない
const fine = (a, k) => a.hp >= a.maxHp * k && !(a.bleed > 0) && !(a.inj && a.inj.leg) && !(a.dbnoCount > 0 && a.stepOK);
// 近い順（分隊の人は近く見る。撃ち合っている人は後）
function pick(S, a, L, maxD) {
  let best = null, bs = Infinity;
  for (const b of L) {
    const d = dist(a, b); if (d > maxD) continue;
    if (b.ai.req && b.ai.req.id !== a.id && S.t <= b.ai.req.until) continue;
    const s = d * (b.squad === a.squad ? 1 : 1.6) + (b.ai.tgt != null ? 40 : 0);
    if (s < bs) { bs = s; best = b; }
  }
  return best;
}
const give = (S, b, a, k, o = {}) => {
  b.ai.req = { k, id: a.id, t: S.t, until: S.t + T(S, SECS[k] || 60), ...o };
  // 倒れた人の「衛生兵」: 起こしに行く（ai.js の tryRevive が続ける）
  if (k === 'medic' && a.down) b.ai.reviving = a.id;
};

// 直せる所のある、味方の使っている乗り物か（満ちていれば頼めない。足回りの故障も）
export const needsFix = (S, v) => !!v && !v.dead && (v.hp < v.hp0 * 0.995 || (v.trk != null && v.trk > S.t));
const ours = (S, v, team) => v.team === team && !v.seats.some(id => id != null && S.byId[id] && S.byId[id].team !== team);
// 修理を頼む相手の乗り物（なければ null）
export function fixTarget(S, w, a) {
  if (!S.veh || !S.veh.length) return null;
  const good = (v) => needsFix(S, v) && ours(S, v, a.team);
  if (a.veh) { const v = vehById(S, a.veh.id); return good(v) ? v : null; }
  const e = eyeOf(S, a), cp = Math.cos(a.pitch), dx = Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = Math.cos(a.yaw) * cp, h = rayVeh(S, e[0], e[1], e[2], dx, dy, dz, FIX.aim);
  if (h && good(h.v) && los(w, e[0], e[1], e[2], e[0] + dx * (h.t - 0.3), e[1] + dy * (h.t - 0.3), e[2] + dz * (h.t - 0.3))) return h.v;
  let best = null, bd = FIX.near;
  for (const v of S.veh) { if (!good(v) || Math.abs(v.y - a.y) > 4) continue; const d = Math.hypot(v.x - a.x, v.z - a.z) - VEH[v.type].L / 2; if (d < bd) { bd = d; best = v; } }
  return best;
}
// 直しに行く工兵のボット: 乗り物から 150m まで・手の空いている人。乗り物の 25m まで・60m までに敵がいると知っている人は、行かない・後回し
//  戻り値: { b } か { why: 'none' いない・'busy' 手が離せない・'hot' 敵が近い }
function pickFixer(S, v, a, L) {
  const E = L.filter(b => b.warCls === 'engineer' && b.inv && b.inv.gear.some(g => g.id === 'repair') && Math.hypot(b.x - v.x, b.z - v.z) <= FIX.reach);
  if (!E.length) return { why: 'none' };
  let best = null, bs = Infinity, hot = false;
  for (const b of E) {
    if (b.veh || b.ai.tgt != null || b.ai.reviving != null || (b.ai.req && S.t <= b.ai.req.until) || (b.ai.repV != null && b.ai.repV !== v.id)) continue;
    let near = 1e9; for (const p0 of (S.m.intel && S.m.intel[b.team] ? S.m.intel[b.team].values() : [])) { const p = heardBy(S, b, p0); if (p && S.t - p.t <= T(S, 8)) near = Math.min(near, Math.hypot(p.x - v.x, p.z - v.z)); }
    if (near < FIX.hot) { hot = true; continue; }
    const s = Math.hypot(b.x - v.x, b.z - v.z) + (b.squad === a.squad ? 0 : 20) + (near < FIX.warm ? 40 : 0); if (s < bs) { bs = s; best = b; }
  }
  return best ? { b: best } : { why: hot ? 'hot' : 'busy' };
}
// この乗り物の頼みを受けて、直しに行っている人（なければ undefined）
export const fixerOf = (S, team, vid) => S.actors.find(b => b.team === team && b.alive && !b.down && b.ai && b.ai.req && b.ai.req.k === 'repair' && b.ai.req.v === vid && S.t <= b.ai.req.until);
const b0 = (S, b) => b.ai.req && S.t <= b.ai.req.until; // 受けている用事がある
// 照準の先（建物・地面。300m まで。当たらなければ 150m 先）
export function aimPoint(S, w, a) {
  const e = eyeOf(S, a), cp = Math.cos(a.pitch), dx = Math.sin(a.yaw) * cp, dy = Math.sin(a.pitch), dz = Math.cos(a.yaw) * cp;
  let t = 300;
  try { for (const h of raycast(w, e[0], e[1], e[2], dx, dy, dz, 300)) if (h.t0 > 0.4 && h.t0 < t) t = h.t0; } catch (er) { /* なし */ }
  for (let s = 1; s < t; s += 1.5) { const x = e[0] + dx * s, z = e[2] + dz * s; if (e[1] + dy * s < heightAt(w, x, z)) { t = s; break; } }
  if (t >= 300) t = 150;
  return [e[0] + dx * t, Math.max(heightAt(w, e[0] + dx * t, e[2] + dz * t), e[1] + dy * t), e[2] + dz * t];
}

// 要請を出す（war.js の act から）。spot: 敵に印をつける関数（war.js の spotEnemy。循環の import を避けて渡す）
export function request(S, w, a, k, ev, spot, vid) {
  if (!REQ[k] || !a.alive || a.pid == null && !a.ai) return;
  // 倒れている間は「衛生兵」と「ありがとう」だけ
  if (a.down && k !== 'medic' && k !== 'thanks') return;
  if ((a.reqT || -1e9) > S.t) return;
  a.reqT = S.t + T(S, 1.5);
  const out = { e: 'req', id: a.id, team: a.team, sq: a.squad, k, to: [], x: a.x, y: a.y, z: a.z };
  const L = bots(S, a);
  if (k === 'ammo') {
    const box = (S.ammo || []).find(b => b.team === a.team && !b.kit && b.left > 0 && Math.hypot(b.x - a.x, b.z - a.z) < 12 && Math.abs(b.y - a.y) < 4);
    const cur = L.find(b => b.ai.req && b.ai.req.k === 'ammo' && b.ai.req.id === a.id && S.t <= b.ai.req.until);
    if (box) out.why = 'box';
    else if (cur) out.to.push(cur.id);
    else { const b = pick(S, a, L.filter(hasBox), 150); if (b) { give(S, b, a, 'ammo'); out.to.push(b.id); } else out.why = 'none'; }
  } else if (k === 'medic') {
    if (!a.down && fine(a, 0.95)) out.why = 'fine';
    else {
      const cur = L.find(b => b.ai.req && b.ai.req.k === 'medic' && b.ai.req.id === a.id && S.t <= b.ai.req.until);
      let b = cur || pick(S, a, L.filter(q => q.warCls === 'medic'), 150);
      // 倒れていて衛生兵がいない: 分隊の近い人が起こしに来る（包帯があれば、だれでも起こせる）
      if (!b && a.down) b = pick(S, a, L.filter(q => q.squad === a.squad && q.inv.gear.some(g => g.id === 'bandage' && g.n > 0)), 60);
      if (b) { if (!cur) give(S, b, a, 'medic'); out.to.push(b.id); } else out.why = 'none';
    }
  } else if (k === 'follow') {
    const sq = L.filter(b => b.squad === a.squad);
    const on = sq.filter(b => b.ai.req && b.ai.req.k === 'follow' && b.ai.req.id === a.id && S.t <= b.ai.req.until);
    if (on.length) { for (const b of on) b.ai.req = null; out.off = true; out.to = on.map(b => b.id); }
    else {
      const near = sq.filter(b => dist(a, b) < 150).sort((p, q) => dist(a, p) - dist(a, q)).slice(0, 4);
      near.forEach((b, i) => { give(S, b, a, 'follow', { n: i }); out.to.push(b.id); });
      if (!near.length) out.why = 'none';
    }
  } else if (k === 'guard') {
    const near = L.filter(b => b.squad === a.squad && dist(a, b) < 200).sort((p, q) => dist(a, p) - dist(a, q)).slice(0, 6);
    near.forEach((b, i) => { give(S, b, a, 'guard', { n: i, x: a.x, y: a.y, z: a.z, yaw: a.yaw }); out.to.push(b.id); });
    if (!near.length) out.why = 'none';
  } else if (k === 'repair') {
    const v0 = vid != null ? vehById(S, vid) : null, v = v0 && needsFix(S, v0) && ours(S, v0, a.team) && Math.hypot(v0.x - a.x, v0.z - a.z) < FIX.aim + 10 ? v0 : fixTarget(S, w, a); // 円を開いた時に見ていた物
    if (!v) out.why = 'noveh';
    else {
      const F = S.m.fix || (S.m.fix = []), cur = F.find(q => q.v === v.id && q.team === a.team && S.t <= q.until);
      out.v = v.id; out.x = v.x; out.y = v.y; out.z = v.z;
      // 同じ乗り物の頼みは 1 つだけ。もう向かっている・直している人がいれば、その人が返事をする
      const on = fixerOf(S, a.team, v.id) || L.find(b => b.ai.repV === v.id);
      if (on) { if (!(b0(S, on))) give(S, on, a, 'repair', { v: v.id }); out.to.push(on.id); }
      else { const r = pickFixer(S, v, a, L); if (r.b) { give(S, r.b, a, 'repair', { v: v.id }); out.to.push(r.b.id); } else out.why = r.why; }
      if (cur) { cur.by = a.id; cur.until = S.t + T(S, SECS.repair); out.again = true; } else F.push({ v: v.id, by: a.id, team: a.team, t: S.t, until: S.t + T(S, SECS.repair) });
    }
  } else if (k === 'enemy') {
    const e = spot ? spot(S, w, a, ev, { deg: 8, noFlag: true }) : null;
    const p = e ? [e.x, e.y, e.z] : aimPoint(S, w, a);
    out.x = p[0]; out.y = p[1]; out.z = p[2]; out.tgt = e ? e.id : -1;
    const m = S.m;
    if (m.intel && m.intel[a.team]) m.intel[a.team].set(e ? e.id : 'p' + a.id, { x: p[0], z: p[2], y: p[1], t: S.t, sq: a.squad });
    // 分隊のボット（150m まで）: そちらを見る
    for (const b of L) {
      if (b.squad !== a.squad || dist(a, b) > 150) continue;
      b.ai.look = [p[0], p[1] + 1.2, p[2]]; b.ai.lookT = S.t; out.to.push(b.id);
      if (b.ai.tgt == null) b.ai.threat = { x: p[0], z: p[2], y: p[1], t: S.t };
    }
  }
  if (ev) ev.push(out);
}

// 毎ステップ（war.js の step）: 着いたボットが箱を置き終えた・治し終えた・時間切れ
export function stepRequests(S, w, ev) {
  // 修理の頼み: 直った・壊れた・敵に取られた・頼んだ人と離れすぎた・時間切れで消す
  const F = S.m.fix; if (F && F.length) for (let i = F.length - 1; i >= 0; i--) {
    const q = F[i], v = vehById(S, q.v), a = S.byId[q.by], done = !!v && !v.dead && !needsFix(S, v);
    if (!done && v && !v.dead && ours(S, v, q.team) && S.t <= q.until && !(a && a.alive && Math.hypot(a.x - v.x, a.z - v.z) > FIX.far)) {
      // だれも向かっていない（手がふさがっていた・向かった人が倒れた）: 1 秒ごとに、手の空いた工兵を探し直す
      if (S.t % T(S, 1) === 0 && a && !fixerOf(S, q.team, q.v)) { const r = pickFixer(S, v, a, bots(S, a)); if (r.b) { give(S, r.b, a, 'repair', { v: v.id }); if (ev) ev.push({ e: 'reqTake', id: r.b.id, to: q.by, k: 'repair', team: q.team, v: q.v }); } }
      continue;
    }
    F.splice(i, 1); for (const b of S.actors) if (b.ai && b.ai.req && b.ai.req.k === 'repair' && b.ai.req.v === q.v) { b.ai.req = null; if (done && ev) ev.push({ e: 'reqDone', id: b.id, to: q.by, k: 'repair', team: b.team, v: q.v }); }
  }
  for (const b of S.actors) {
    const r = b.ai && b.ai.req; if (!r) continue;
    const a = S.byId[r.id];
    if (!b.alive || b.down || S.t > r.until || (r.k !== 'guard' && r.k !== 'repair' && (!a || !a.alive))) { b.ai.req = null; continue; }
    if (r.k === 'ammo' && r.n0 != null && boxN(b) < r.n0) {
      b.ai.req = null;
      if (ev) ev.push({ e: 'reqDone', id: b.id, to: a.id, k: 'ammo', team: b.team });
    } else if (r.k === 'medic' && !a.down && fine(a, 0.98) && dist(a, b) < 4) {
      b.ai.req = null;
      if (ev) ev.push({ e: 'reqDone', id: b.id, to: a.id, k: 'medic', team: b.team });
    }
  }
}
