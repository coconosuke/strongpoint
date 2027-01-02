// 対人地雷とクレイモア（大規模戦の副の道具。対人地雷 人 400・クレイモア 人 200（線に触れると）。
// 手に持って引き金で足もとの前に置く（拾えない）。置いて 1.5 秒で使えるようになる。
//   対人地雷: 敵が 1m 以内に入ると爆発（半径 4m・2m までは倒れる）
//   クレイモア: 前の 3m・左右 35° に敵が入ると、前へ向けて爆発（前の 70° の扇の中だけ・9m まで）
// 置いた物は 10 分で消える。味方では作動しない。
// 11-27: 撃たれると爆発する（どちらの側の弾でも）。爆発の届く距離 対人地雷 人 5m・クレイモア 人 4m、
//  まわりの爆発物を誘爆させる距離（Triggerable）対人地雷 8m・クレイモア 4m・C4 5m。置いておけるのは 1 人 4 つまで（5 つ目で古い物が消える）。
//  クレイモアのダメージは人 200。置いた人が死んでも残る。作動までの時間・扇の角度は推測
import { toLocal, VEH } from '../war/vehicles.js';
import { putAt } from './ammobox.js';
const D = Math.PI / 180;
export const MINE = {
  apmine: { arm: 1.5, r: 1.0, trig: 8, blast: { r: 5, dmg: 400, fall: 2.0 } },
  clay: { arm: 1.5, reach: 3.0, cos: Math.cos(35 * D), trig: 4, blast: { r: 4, dmg: 200, fall: 0.5, cone: Math.cos(35 * D) } },
  // 対戦車地雷（12-11 03:30）: 置いて 3 秒で使えるようになる。敵の車の車体の下（車輪・履帯の幅）に入ると爆発。人では作動しない。
  //  人へ 半径 6m（2.5m ほどまでは倒れる）。車へは vehicles.js の VDMG.atmine（装甲を問わない）。弾では爆発しない（誘爆はする）
  atmine: { arm: 3, veh: true, trig: 5, blast: { r: 6, dmg: 320, fall: 1.5 } },
  life: 600, max: 4,
};
// 爆発物ごとの、まわりの爆発物を誘爆させる距離（wiki の Triggerable）。ほかの爆発（手榴弾・RPG）は推測で届く距離の半分（3m まで）
export const TRIG = { c4: 5 };

// 置く所は、弾薬箱と同じ決まり（ammobox.js の boxSpot。12-27 05:02）。前は足の高さのまま 0.8m 先へ置いていて、上り坂では土に埋まり、爆発しても傷つかなかった
export const MINE_D = 0.8;
export function placeMine(S, w, a, id, ev) {
  const m = { id: (S.mineN = (S.mineN || 0) + 1), kind: id, team: a.team, by: a.id, x: a.x + Math.sin(a.yaw) * MINE_D, y: a.y, z: a.z + Math.cos(a.yaw) * MINE_D, yaw: a.yaw, t: S.t, armAt: S.t + Math.round(MINE[id].arm / S.dt) };
  putAt(S, w, a, m, MINE_D, id === 'atmine');
  const L = S.mines || (S.mines = []);
  L.push(m);
  // 1 人 4 つまで（種類ごと）。5 つ目を置くと、いちばん古い物が消える
  const mine = L.filter(q => q.by === a.id && q.kind === id);
  if (mine.length > MINE.max) { const old = mine[0]; L.splice(L.indexOf(old), 1); if (ev) ev.push({ e: 'mine', k: 'gone', id: old.id, kind: id }); }
  if (ev) ev.push({ e: 'mine', k: 'place', id: m.id, by: a.id, kind: id, x: m.x, y: m.y, z: m.z });
  return m;
}

const _ml = [0, 0, 0];
// 車の側: 運転している人のチーム（空いた車は持ち主のチーム）
const vehTeam = (S, v) => { const d = v.seats && v.seats[0] != null ? S.byId[v.seats[0]] : null; return d ? d.team : v.team; };
// 作動を見る（毎ステップ）
export function stepMines(S, ev) {
  const L = S.mines; if (!L || !L.length) return;
  const life = Math.round(MINE.life / S.dt);
  for (let i = L.length - 1; i >= 0; i--) {
    const m = L[i];
    if (S.t - m.t > life) { L.splice(i, 1); continue; }
    if (S.t < m.armAt) continue;
    const P = MINE[m.kind], fx = Math.sin(m.yaw), fz = Math.cos(m.yaw);
    let hit = !!m.chain;
    // 対戦車地雷: 敵の車（壊れていない・地面にある）の車体の下（車輪・履帯の幅の中）に入ると
    if (!hit && P.veh) {
      for (const v of S.veh || []) {
        if (v.dead || vehTeam(S, v) === m.team) continue;
        if (Math.abs(v.x - m.x) > 6 || Math.abs(v.z - m.z) > 6) continue;
        const D = VEH[v.type]; toLocal(v, m.x, m.y, m.z, _ml);
        if (Math.abs(_ml[0]) < D.W / 2 + 0.05 && Math.abs(_ml[2]) < D.L / 2 - 0.1 && _ml[1] > -0.9 && _ml[1] < 0.6) { hit = true; m.under = v.id; break; }
      }
      if (!hit) continue;
    }
    const far = m.kind === 'apmine' ? P.r : P.reach; // 左右・前後にこれより離れた人は、先に飛ばす（0.1.161。結果は同じ）
    if (!hit) for (const b of S.actors) {
      const dx = b.x - m.x, dz = b.z - m.z; if (dx >= far || dx <= -far || dz >= far || dz <= -far) continue;
      if (!b.alive || b.down || b.isDrone || b.team === m.team || b.dummy) continue;
      const d = Math.hypot(dx, dz);
      if (Math.abs(b.y - m.y) > 1.4) continue;
      if (m.kind === 'apmine') { if (d < P.r) { hit = true; break; } }
      else if (d < P.reach && d > 0.05 && (dx * fx + dz * fz) / d > P.cos) { hit = true; break; }
    }
    if (!hit) continue;
    L.splice(i, 1);
    const B = P.blast;
    // 撃って爆発させた: 当てた人の手柄（敵の地雷を撃って敵を倒したら、撃った人の）
    const by = m.shotBy != null && m.shotTeam !== m.team ? m.shotBy : m.by;
    S.blasts.push({ x: m.x + fx * (m.kind === 'clay' ? 0.15 : 0), y: m.y + 0.25, z: m.z + fz * (m.kind === 'clay' ? 0.15 : 0), r: B.r, dmg: B.dmg, fall: B.fall, kind: m.kind === 'atmine' ? 'atmine' : 'mine', mk: m.kind, by, t: 0, dir: m.kind === 'clay' ? [fx, fz] : null, cone: B.cone, under: m.under });
    if (ev) ev.push({ e: 'mine', k: 'boom', id: m.id, kind: m.kind, x: m.x, y: m.y, z: m.z });
  }
}
// 爆発で、まわりの地雷・クレイモアも誘爆する（同じ側の物も）。trig: その爆発が誘爆させる距離（なければ届く距離の半分・3m まで）
export function blastMines(S, x, y, z, R, trig) {
  const L = S.mines; if (!L || !L.length) return;
  const T = trig ?? Math.min(3, R * 0.5);
  for (const m of L) if (m.kind && MINE[m.kind] && Math.hypot(m.x - x, m.y - y, m.z - z) < T) m.armAt = -1, m.chain = true;
}
// 弾が当たった: 次のステップで爆発する（作動前でも）
export function shootMine(S, m, b) {
  if (!m.kind || !MINE[m.kind] || MINE[m.kind].veh) return; // 対戦車地雷は弾では爆発しない
  m.armAt = -1; m.chain = true; m.shotBy = b.owner; m.shotTeam = b.team;
}
