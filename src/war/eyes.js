// ボットの目（0.1.159。遠くの敵への気づき方）: 線が通る → 何かいると気づく → 敵と分かる → 狙う → 撃つ、を別々に進める
//  前は、照準器の倍率ものぞいているかも見ず、距離だけの表で見つけていた。一度見つけた相手は忘れず、隠れて何分たっても、また見えた瞬間に気づいた。
//  見つけた敵の正確な場所が、その瞬間にチーム全員へ伝わった。相手の走る速さと跳びを、遅れなしで正確に追った。
//  ・見かけの大きさ（ミリラジアン）= 見えている体の大きさ（高さ×幅の平方根）÷ 距離 × 倍率。小さすぎる相手は「何かいる」までで、敵とは分からない
//  ・のぞいている間は、像の中だけがよく見える。ふだんは目の向き（体の向きから左右へ振れる）に近いほど早い
//  ・人ごとに、目の早さ・反応・遠くの得意・見越しのくせが違う（試合の種と人の番号で決まる）
//  ・見つけ方は 50m まで、狙いと反応は 30m まで、今までの決まりのまま。50〜90m（狙いは 30〜60m）で新しい決まりへなめらかに移る
import { curWeapon } from '../engine/actor.js';
import { zoomOf } from '../engine/data/weapons.js';
import { hrand } from '../engine/rng.js';
import { VEH, seatOf, vehById } from './vehicles.js';
import { heightAt } from './world.js';

export const EYE = {
  near: 50, far: 90,     // 見つけ方: 今までの決まり / 新しい決まり（m）。間は混ぜる
  rate: 2.4,             // まっすぐ前・近くの立っている人を見つける速さ（1 秒あたり）
  id0: 4.3, id1: 31,     // 敵と分かる大きさの下限 / いちばん早く分かる大きさ（ミリラジアン。立つ人の 217m / 30m）
  see0: 2,               // 何かいると気づく大きさの下限（立つ人の 467m）
  fire0: 2,              // 撃っている相手（炎と弾の筋）が敵と分かる大きさの下限
  hold: 8,               // 見えなくなって、これだけの秒は忘れない
  forget: 0.05,          // そのあと忘れていく速さ（1 秒あたり。はっきり見ていた相手も、合わせて 40 秒ほどで、初めて見る相手と同じになる）
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// 人ごとの違い（同じ試合の同じ人は、倒れて出直しても同じ）
export function eyesOf(S, a) {
  const ai = a.ai; if (ai.eyes) return ai.eyes;
  const s = (S.seed | 0) + a.id * 7;
  return ai.eyes = { see: 0.6 * Math.pow(2.2, hrand(s, 1, 301)), react: 0.85 + 0.4 * hrand(s, 2, 302), far: 0.8 + 0.4 * hrand(s, 3, 303), turn: 1.6 + 2.2 * hrand(s, 4, 304) };
}
// 目の向き（体の向きからのずれ、ラジアン）: 1.6〜3.8 秒ごとに左右 35° までの別の所を見る。走っている間は前の方だけ
//  大きく見える相手（50m まで）は、目のまん中でなくても気づくので、効き始めるのは 50m から、全部効くのは 80m から（gazeK）
export const gazeK = (d) => clamp((d - 50) / 30, 0, 1);
export function gazeOf(S, a) {
  const E = eyesOf(S, a), T = Math.max(1, Math.round(E.turn / S.dt)), n = Math.floor((S.t + a.id * 53) / T);
  return (hrand(a.id, n, 311) - 0.5) * 1.22 * (a.sprint ? 0.5 : 1);
}
// のぞいている照準器: z 倍率・half 像の半分の広さ（ラジアン。等倍の照準は 0 = 像の枠がない）・edge 視野の端の見えやすさ（構えた銃と照準の枠がふさぐ）
const NAKED = { z: 1, half: 0, edge: 1 };
export function lensOf(a) {
  if (!((a.ads || 0) > 0.7) || a.ws.slot > 1) return NAKED;
  const z = zoomOf(curWeapon(a));
  return z >= 1.9 ? { z, half: 0.48 / z, edge: 1 } : { z, half: 0, edge: 0.7 };
}
// 車の席の照準器（人がその席でのぞける倍率と同じ: 戦車の砲手 4 倍・車長 3 倍・装甲車の砲 3 倍）。屋根の上の銃座と荷台は、自分の目と銃の照準だけ
export function seatLens(S, a) {
  const s = a.veh ? seatOf(S, a) : null, v = s && vehById(S, a.veh.id); if (!v) return null;
  const z = s.cmdr ? 3 : s.gun && !s.open && (VEH[v.type].tank || s.drive || s.tps) ? (VEH[v.type].tank ? 4 : 3) : 0;
  return z ? { z, half: 0.48 / z, edge: 1 } : null;
}
// 持っている銃の照準器の倍率（のぞいていなくても）
export const glassOf = (a) => a.ws.slot <= 1 ? zoomOf(curWeapon(a)) : 1;
// 見えている大きさ（m。高さ×幅の平方根）: 立ち 1.75×0.5・しゃがみ 1.15×0.55・伏せ 0.45×0.55・頭だけ 0.28×0.2。part: 1 胸まで見える・それより小さければ頭だけ。車に乗っている人は、車の大きさ
export const bigOf = (S, b, part) => { const v = b.veh && vehById(S, b.veh.id), D = v && VEH[v.type]; return D ? Math.sqrt(D.W * D.H) * (part < 1 ? 0.6 : 1) : part < 1 ? 0.24 : b.st > 1.5 ? 0.5 : b.st > 0.5 ? 0.8 : 0.935; };

// 見つける速さ。[敵と分かる速さ, 何かいると気づく速さ]（1 秒あたり rate が最大）。d: 距離・off: 目の向きからの角度・fire: 撃っている
export function seeRate(S, E, L, b, d, off, part, fire) {
  const tube = L.half > 0, inLens = off < (tube ? L.half : 0.26), s = bigOf(S, b, part) / Math.max(1, d) * 1000 * (inLens ? L.z : 1) * E.far;
  const spd = b.spd || 0, run = clamp((spd - 1) / 4, 0, 1), W = EYE.id1 - EYE.id0;
  let id = clamp((s - EYE.id0) / W, 0, 1) * (spd > 1 ? 1.12 + 0.18 * run : 1);
  let any = clamp((s - EYE.see0) / W, 0, 1) * (spd > 1 ? 1.5 + 0.9 * run : 1);
  if (fire) { const f = 1 + clamp(1 - (d - 60) / 240, 0, 1); id = Math.max(id, clamp((s - EYE.fire0) / W, 0, 1)) * f; any = Math.max(any, 0.12) * (1 + f); }
  // 像の外は、もう片方の目の端でしか見ていない。のぞいていない時は、目のまん中（15°）から端（60° で 0.4、100° で 0.1）へ、だんだん見えにくい
  const e = tube ? (inLens ? 1 : 0.12) : off < 0.26 ? 1 : Math.max(0.1, off < 1.05 ? 1 - 0.76 * (off - 0.26) : 0.4 - 0.43 * (off - 1.05)) * L.edge;
  return [id * e * E.see, any * e * E.see];
}
// 景色へのとけこみ（迷彩）: 草・土の上で、動かず、撃っていない人は見つけにくい。舗装と床の上・動いている人は、そのまま見える
export function blendK(w, b) {
  if ((b.spd || 0) > 1 || (b.fireK || 0) > 0.2 || b.veh || b.y > heightAt(w, b.x, b.z) + 0.12 || (w.roadDist && w.roadDist(b.x, b.z) < 4)) return 1;
  return b.st > 0.5 ? 0.75 : 0.88;
}
// その時の運（0.65〜1.35）: 同じ人が同じ相手を見ても、目に入る時と入らない時がある（8 秒ごと・相手ごとに変わる）
export const luckOf = (S, a, b) => 0.65 + 0.7 * hrand(a.id * 131 + b.id, Math.floor((S.t + a.id * 37) * S.dt / 8), 312);
// もう何人の味方が狙っているか: ほかの人は自分の前を見ているので、気づくのが遅い（60m から先。3 人で半分、6 人で 3 割）
export const shareK = (n, d) => 1 - (n < 3 ? 0 : Math.min(0.7, 0.5 + 0.067 * (n - 3))) * clamp((d - 50) / 20, 0, 1);
// 見えなかった間に忘れる・思っていたのと違う所に出た: 見つけた度合い r.det・r.n を減らす
export function forget(S, r, b) {
  if (!(r.t > -1e8)) return;
  const gap = (S.t - r.t) * S.dt; if (gap < 0.25) return;
  const k = Math.max(0, gap - EYE.hold) * EYE.forget;
  r.det = Math.max(0, r.det - k); r.n = Math.max(0, (r.n || 0) - k);
  if (r.x != null && Math.hypot(b.x - r.x, b.z - r.z) > 10 + 3 * gap) { r.det = Math.min(r.det, 0.4); r.n = Math.min(r.n, 0.4); }
}

// 見失った敵の居場所の不確かさ（m）: 最後に見た所から、1 秒に 1.5m ずつ広がる（12m まで）
export const doubt = (S, ai) => Math.min(12, 1.5 * Math.max(0, S.t - (ai.seenT ?? S.t)) * S.dt);

// ---- 味方への知らせ（S.m.intel[チーム]: 敵の番号 → { x, z, y, t, sq }）
//  見つけた人が声と無線で「あっちの、あのくらい先」と伝える: 伝わるまで 0.7〜1.6 秒。伝わるのは、伝えた人から見たおおよその向きと、目で測った距離だけ
//  （30m までは向き ±4°・距離 ±10%、100m から先は向き ±12°・距離 ±30%）。同じ分隊には届き、ほかの分隊には伝えた人から 35m まで。
//  at（伝わる時）と from（伝えた人の場所）のない物（印を付けた・要請した）は、画面に出るのと同じに、すぐ全員が知る
export const TELL = { every: 1.2, late: [0.7, 1.6], turn: [0.07, 0.21], range: [0.1, 0.3], ear: 35 };
export function tell(S, a, b, wide = 1) {
  const I = S.m.intel[a.team], q = I.get(b.id), sec = (s) => Math.round(s / S.dt);
  if (q && (S.t - q.t < sec(TELL.every) || (q.at != null && S.t < q.at))) return; // 前の知らせが伝わるまでは、言い直さない
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), k = clamp((d - 30) / 70, 0, 1) * wide, mid = (q2) => q2[0] + (q2[1] - q2[0]) * k;
  const y = Math.atan2(dx, dz) + (hrand(a.id, S.t, 321) - 0.5) * 2 * mid(TELL.turn) * wide, r = d * (1 + (hrand(b.id, S.t, 322) - 0.5) * 2 * mid(TELL.range) * wide);
  const old = q ? (q.at == null || S.t >= q.at ? { ...q, old: undefined } : q.old) : undefined;
  I.set(b.id, { x: a.x + Math.sin(y) * r, z: a.z + Math.cos(y) * r, y: b.y, t: S.t, sq: a.squad, at: S.t + sec(TELL.late[0] + (TELL.late[1] - TELL.late[0]) * hrand(a.id, S.t, 323)), from: [a.x, a.z], by: a.id, old });
}
// a が知っている知らせ（まだ伝わっていない・聞こえない所なら、前の知らせか null）
export function heardBy(S, a, p) {
  for (let q = p; q; q = q.old) {
    if (q.at != null && S.t < q.at) continue;
    if (q.from && q.sq !== a.squad && Math.hypot(q.from[0] - a.x, q.from[1] - a.z) > TELL.ear) continue;
    return q;
  }
  return null;
}

// ---- 相手の動きを追う（狙い）: 場所・速さ・高さの見積もりは遅れて付いていく。走る向きを変える・跳ぶと、しばらく外れる
export const TRACK = { pos: 0.12, vel: 0.35, up: 0.22, lead: 0.24, near: 30, far: 60 };
// 狙いの揺れの大きさ: 今までは、相手のまわりを同じ半径で回り続けた（遠いと、まん中を一度も通らない）。人の狙いは、合ったり外れたりする。0.7 秒ごとの値をなめらかにつなぐ
export function drift(S, a) { const u = S.t / 42 + a.id * 0.37, n = Math.floor(u), k = u - n, h = (i) => hrand(a.id, i, 341), q = h(n) + (h(n + 1) - h(n)) * k * k * (3 - 2 * k); return 0.3 + 1.5 * q; }
export function track(S, a, b, dt) {
  const ai = a.ai, vx = b.vx || 0, vz = b.vz || 0; let q = ai.trk;
  if (!q || q.id !== b.id || S.t - q.t > 30) q = ai.trk = { id: b.id, t: S.t, x: b.x, y: b.y, z: b.z, vx: vx * 0.6, vz: vz * 0.6 };
  const h = Math.min(0.2, Math.max(dt, (S.t - q.t) * S.dt)), kv = 1 - Math.exp(-h / TRACK.vel), kp = 1 - Math.exp(-h / TRACK.pos), ky = 1 - Math.exp(-h / TRACK.up);
  q.t = S.t;
  q.vx += (vx - q.vx) * kv; q.vz += (vz - q.vz) * kv;
  q.x += q.vx * h; q.z += q.vz * h; q.x += (b.x - q.x) * kp; q.z += (b.z - q.z) * kp; q.y += (b.y - q.y) * ky;
  return q;
}
