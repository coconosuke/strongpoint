// 弾薬箱（大規模戦）: 援護は大きい弾薬箱 ×2、突撃は小さい弾薬箱 ×1。手に持って引き金で足もとの前へ置く（拾えない）。
// 味方（人）が近く（2m）に立っていると、0.8 秒ごとに弾倉を1本ずつ補給する（スマホ向けに、見て押すのではなく近くにいれば補給）。
// 主の銃と拳銃はかわるがわる。包帯・投げ物・道具は 4 秒ごとに枠ごと1つ。
// 箱の中身は弾の数で数える: 大きい 244・小さい 150。
// 中身がなくなるか、4 分で消える。置いた人以外に補給すると、置いた人に点（1本 10。推測）。
import { magCap } from './actor.js';
import { vehPlace } from '../war/vehicles.js';

export const AMMOBOX = { big: 244, small: 150, r: 2.0, every: 0.8, life: 240, pts: 10, hp: 100, bullet: 25 };
// 壊れる（12-04 12:33「弾薬箱とかも破壊可能に」）: 敵の弾 4 発（1 発 25。推測）か、近くの爆発で壊れる。味方の弾では壊れない
export function ammoHitR(b) { return b.big ? 0.3 : 0.23; }
export function hitAmmo(S, b, dmg, by, ev, x, y, z) {
  if (!b || b.left <= 0) return;
  const sh = S.byId[by]; if (sh && sh.team === b.team) return;
  b.hp = (b.hp ?? AMMOBOX.hp) - dmg;
  if (b.hp > 0) return;
  const L = S.ammo || [], i = L.indexOf(b); if (i >= 0) L.splice(i, 1);
  if (ev) ev.push({ e: 'ammoBox', k: 'gone', id: b.id, broke: true, by, x: b.x, y: b.y, z: b.z });
}
export function blastAmmo(S, x, y, z, R, by, ev) {
  if (!S.ammo || !S.ammo.length) return;
  for (const b of S.ammo.slice()) if (Math.hypot(b.x - x, b.y + 0.17 - y, b.z - z) < Math.max(2.5, R)) hitAmmo(S, b, 999, by, ev);
}
// 置く医療キット（第4段階から。置けるのは衛生だけ）: 弾薬箱と同じ並び（S.ammo）に kit: true で入る（撃たれて壊れる・車に載る・4 分で消えるのは同じ）。
//  使い方は usebox.js。1 秒に 10（手持ちの半分）、中身は体力 400 分
export const AIDKIT = { hp: 400, rate: 10, pts: 10 };
// 救急（包帯）と投げ物・RPG の弾も補給する。
//  包帯・投げ物は 1つ 25、RPG は 1 発 40。4 秒に1つ
export const AIDBOX = { aid: 100, thr: 50, gad: 100, aidSmall: 40, cost: 25, rpg: 40, c4: 20, every: 4 };

export function placeAmmo(S, a, id, ev) {
  const big = id === 'ammobig', kit = id === 'aidkit';
  const L = S.ammo || (S.ammo = []);
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  const b = { id: (S.ammoN = (S.ammoN || 0) + 1), team: a.team, big, kit, aid: kit ? 0 : big ? AIDBOX.aid : AIDBOX.aidSmall, thr: big ? AIDBOX.thr : 0, gad: big ? AIDBOX.gad : 0, left: kit ? AIDKIT.hp : big ? AMMOBOX.big : AMMOBOX.small, x: a.x + fx * 0.75, y: a.y, z: a.z + fz * 0.75, yaw: a.yaw, t: S.t, by: a.id };
  if (S.veh && S.veh.length) vehPlace(S, b, a); // 車の上にも置ける（車といっしょに動く）
  L.push(b);
  if (ev) ev.push({ e: 'ammoBox', k: 'place', id: b.id, by: a.id, team: a.team, x: b.x, y: b.y, z: b.z, big, kit });
  return b;
}

// 1本補給する: 弾倉の数が初めより少なければ満タンを1本足す。そうでなければ、いちばん少ない途中の弾倉を満タンに。足した弾の数を返す
// 弾倉のない銃（散弾銃の筒・中折れ）は、1回に1つの装弾数ぶんの弾を予備へ（出撃した時の予備まで）
export function giveAmmo(wi, budget) {
  if (!wi || budget <= 0) return 0;
  if (!wi.mags) {
    const need = (wi.spare0 || 0) - (wi.res || 0);
    if (need <= 0) return 0;
    const n = Math.min(need, Math.max(1, magCap(wi)), budget); wi.res = (wi.res || 0) + n; return n;
  }
  const cap = magCap(wi);
  if (wi.mags.length < (wi.spare0 || 0)) { const n = Math.min(cap, budget); wi.mags.push(n); return n; }
  let bi = -1; for (let i = 0; i < wi.mags.length; i++) if (wi.mags[i] < cap && (bi < 0 || wi.mags[i] < wi.mags[bi])) bi = i;
  if (bi < 0) return 0;
  const n = Math.min(cap - wi.mags[bi], budget); wi.mags[bi] += n; return n;
}

export function stepAmmo(S, ev, award) {
  const L = S.ammo; if (!L || !L.length) return;
  const life = Math.round(AMMOBOX.life / S.dt), every = Math.max(1, Math.round(AMMOBOX.every / S.dt));
  for (let i = L.length - 1; i >= 0; i--) {
    const b = L[i];
    if (b.left <= 0 || S.t - b.t > (b.life ? Math.round(b.life / S.dt) : life)) { L.splice(i, 1); if (ev) ev.push({ e: 'ammoBox', k: 'gone', id: b.id }); continue; }
    if (b.kit) continue; // 医療キットは、近くにいるだけでは何も起きない（usebox.js）
    for (const a of S.actors) {
      // 人もボットも（ボットの弾も 11-27 から減る）
      // 乗り物に乗っている間は補給しない
      if (a.team !== b.team || !a.alive || a.down || a.sprint || a.veh) continue;
      if (Math.abs(a.y - b.y) > 1.6 || Math.hypot(a.x - b.x, a.z - b.z) > AMMOBOX.r) continue;
      const due = a._ammoT == null || S.t - a._ammoT >= every;
      if (!due) continue;
      // 救急・投げ物・道具: 4 秒ごとに、箱の中の別々の枠からそれぞれ1つ（包帯と手榴弾は一緒に戻る）。出撃した時の数まで
      if ((b.aid > 0 || b.thr > 0 || b.gad > 0) && (a._aidT == null || S.t - a._aidT >= Math.round(AIDBOX.every / S.dt))) {
        const gs = (a.inv && a.inv.gear) || [];
        const ban = gs.find(g => g.id === 'bandage' && g.n < (g.n0 || 0));
        const thr = gs.find(g => (g.id === 'frag' || g.id === 'impact' || g.id === 'smoke') && g.n < (g.n0 || 0));
        // 工兵の RPG の予備も
        const rp = a.inv && a.inv.rpg && a.inv.rpg.n + a.inv.rpg.in < (a.inv.rpg.n0 || 0) + 1 ? a.inv.rpg : null;
        const c4 = gs.find(g => (g.id === 'c4' || g.id === 'apmine' || g.id === 'clay' || g.id === 'atmine') && g.n < (g.n0 || 0));
        let got = false;
        const give = (g) => { got = true; if (ev) ev.push({ e: 'resupply', id: a.id, box: b.id, g }); };
        if (ban && b.aid >= AIDBOX.cost) { ban.n++; b.aid -= AIDBOX.cost; give('bandage'); }
        if (thr && b.thr >= AIDBOX.cost) { thr.n++; b.thr -= AIDBOX.cost; give(thr.id); }
        if (rp && (b.gad || 0) >= AIDBOX.rpg) { rp.n++; b.gad -= AIDBOX.rpg; give('rpg'); }
        // C4・地雷
        else if (c4 && (b.gad || 0) >= AIDBOX.c4) { c4.n++; b.gad -= AIDBOX.c4; give(c4.id); }
        if (got) a._aidT = S.t;
      }
      // 弾: 主の銃と拳銃を、かわるがわる（初めは手に持っている銃。
      //  スマホは近くに立つだけなので、足りない物を順に。
      const w = a.inv && a.inv.w || [];
      const fresh = a._ammoT == null || S.t - a._ammoT > every * 3;
      const s0 = !fresh && a._ammoNx != null ? a._ammoNx : (a.ws && a.ws.slot === 1 ? 1 : 0);
      let n = 0, k = s0;
      for (let j = 0; j < 2 && !n; j++) { k = (s0 + j) % 2; n = giveAmmo(w[k], b.left); }
      a._ammoNx = (k + 1) % 2;
      a._ammoT = S.t;
      if (!n) continue;
      b.left -= n;
      if (ev) ev.push({ e: 'resupply', id: a.id, box: b.id, n, left: b.left });
      if (award && b.by !== a.id) award(S.byId[b.by], AMMOBOX.pts, 'resupply', { v: a.id });
    }
  }
}
