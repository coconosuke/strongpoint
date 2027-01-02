// 大規模戦のモード。足りない人数はボット（src/war/ai.js）
// - CONQUEST: 拠点を奪い合い、相手のチケットを 0 にする。人数で範囲が変わる（16・32・64 対）。チケットは出撃のたびに1減り、
//   拠点を過半数持つ側が相手を（拠点の差×0.3）/秒 減らす
// - DOMINATION: 乗り物なし。狭い範囲に拠点3つ。奪うのはコンクエストの倍の速さ。持っている拠点1つにつき 3 秒ごとに1点。
//   先に 200 点か、15 分で多い方の勝ち。拠点には出撃できない（自陣の側の出撃の場所から）
// - TEAM DEATHMATCH: 乗り物なし。町の中。倒した数が先に 50（8対8）・100（16対16）か、10 分で多い方の勝ち
// 共通: 拠点は範囲に立つと奪える（味方が多いほど速く 4 人分まで、同数なら止まる。敵の拠点はまず中立に戻す）。
// 範囲の外に 10 秒いると死ぬ。倒されたら数秒で出撃し直す（人は出撃の画面で兵科と場所を選ぶ）
import { callIn, aimPoint, CALLIN } from '../../war/callin.js';
import { createActor, makeInventory, makeArmor } from '../actor.js';
import { killActor, eyeOf } from '../combat.js';
import { los as warLos } from '../../war/world.js';
import { smokeBetween } from '../nades.js';
import { groundAt, pushOut } from '../world.js';
import { heightAt, groundAt as wGround, ceilAt as wCeil } from '../../war/world.js';
import { warThink, warPrep, botSpawnList, goalOf, SQUAD } from '../../war/ai.js';
import { pickRide } from '../../war/drivers.js';
import { CLASSES, classLoadout, classGuns } from '../../war/classes.js';
import { setLead, isLead, leadAct, leadLo } from '../../war/squad.js';
import { hrand } from '../rng.js';
import { WEAPONS } from '../data/weapons.js';
import { RALLY, rallyOf, rallyKey } from '../rally.js';
import { expireMags } from '../weapon.js';
import { stepAmmo, AMMOBOX } from '../ammobox.js';
import { startProt, endProt, attackerOf, foeBase, ownBase, keepOut } from '../../war/base.js';
import { startUse } from '../usebox.js';
import { stepMines } from '../mines.js';
import { request, stepRequests } from '../../war/requests.js';
import { spawnVehicles, callSeat, vehEnter, vehExit, vehSeat, hitsVeh, vehAmmo, vehById, rideDeps, slotSpot, takeVeh } from '../../war/vehicles.js';
import { freeSlot, holdSlot, dropHold } from '../../war/garage.js';

export const OUT_LIMIT = 10;
// 落ちた弾倉の落ちる先（11-20）: 前は落とした人の足の高さに置いていて、坂や段の上では地面に埋まった。
//  手の高さから真下のいちばん上の面（地面・床・台）へ。前の 0.5m が壁の向こうなら、足もと寄りへ
function settleDrops(S, w) {
  for (const d of S.mdrops) {
    if (d.gy) continue;
    d.gy = 1;
    const o = S.byId[d.by], hy = d.y0 != null ? d.y0 : d.y + 1.15;
    if (o && !warLos(w, o.x, hy - 0.4, o.z, d.x, hy - 0.4, d.z)) { d.x = o.x + (d.x - o.x) * 0.2; d.z = o.z + (d.z - o.z) * 0.2; }
    const g = wGround(w, d.x, d.z, hy - 0.3);
    if (g > -50) d.y = g;
  }
}
// 点（自分の点。頭への一発は上乗せ（長距離の狙撃で 400 の例。距離で増える形は推測）。
export const PTS = { kill: 200, assist: 100, revive: 100, cap: 200, neut: 100 };
export function hsBonus(d) { return Math.max(100, Math.min(500, Math.round(d / 10) * 10)); }
function award(S, a, pts, why, ev, extra) {
  if (!a || !a.stats || pts <= 0) return;
  a.stats.sc = (a.stats.sc || 0) + pts;
  if (a.pid != null) ev.push({ e: 'score', id: a.id, pts, why, ...(extra || {}) });
}
// 倒した点: ダウンさせた時に入る（起こされても取り消さない）。ダウンを経ずに死んだ時は死んだ時に入る
// kind: 倒した手段（近接なら近接武器の名前で出す。テイクダウンは別の札）
function creditKill(S, v, k, part, ev, kind) {
  const m = S.m, cr = m.scd || (m.scd = {});
  if (cr[v.id]) return;
  cr[v.id] = 1;
  if (k && k.team !== v.team) {
    const d = Math.round(Math.hypot(k.x - v.x, (k.y || 0) - (v.y || 0), k.z - v.z));
    const wi = k.ws && k.ws.slot >= 0 && k.inv && k.inv.w ? k.inv.w[k.ws.slot] : null;
    const hs = part === 'head' ? hsBonus(d) : 0;
    const mel = kind === 'melee' && k.inv && k.inv.mel;
    award(S, k, PTS.kill + hs, 'kill', ev, { v: v.id, d, hs, w: mel ? k.inv.mel : wi ? wi.id : '', mel: mel ? 1 : 0, tk: v.tk && v.tk.r === 'v' ? 1 : 0 });
    const gid = m.sqGoal && k.squad != null && m.sqGoal[k.team + ':' + k.squad], gf = gid && m.flags.find(f => f.id === gid);
    if (gf && (Math.hypot(v.x - gf.x, v.z - gf.z) <= gf.r || Math.hypot(k.x - gf.x, k.z - gf.z) <= gf.r)) sqPoints(S, k.team, k.squad, SQP.objKill, 'objKill', ev, gf.id);
  }
  for (const [id, dmg] of Object.entries(v.dmgBy || {})) {
    const x = S.byId[id];
    if (!x || x === k || x.team === v.team || dmg < 30) continue;
    award(S, x, PTS.assist, 'assist', ev, { v: v.id });
  }
}
export const TICKETS = { small: 300, medium: 500, large: 800 };
export const CAP_T = 10;        // 1人で中立→自軍（敵の拠点はこれを2回）。ドミネーションは半分
export const BLEED = 0.3;       // 拠点の差1つあたり、毎秒
export const DOM_RATE = 3;      // ドミネーション: 拠点1つにつき何秒ごとに1点
export const WAR_MODES = {
  conquest: { name: 'コンクエスト', en: 'CONQUEST', desc: '拠点を奪い合い、相手のチケットを 0 にする。人数で戦場の広さが変わる。',
    //  少人数（32 人）は 12-04 16:22「少人数のコンクエストがなくていい。64 人と…最大規模…の二つでいい」で選べなくした（試験と動作確認のために残す。hidden）
    sizes: { small: { per: 16, area: 'small', tickets: 300, hidden: true }, medium: { per: 32, area: 'medium', tickets: 500 }, large: { per: 64, area: 'large', tickets: 800 } },
    // 時間切れ（第4段階から）: 膠着しても必ず終わる。普通の試合は当たらない長さ（ボット戦で測って決めた）。残り 5 分から上の帯に出す
    time: 35 * 60, capT: CAP_T, respawn: 7 },
  domination: { name: 'ドミネーション', en: 'DOMINATION', desc: '乗り物なし。狭い範囲の拠点3つ。持っている数だけ点が入り、先に 200 点。',
    sizes: { small: { per: 16 }, medium: { per: 32 } }, area: 'dom', score: 200, time: 15 * 60, capT: CAP_T / 2, respawn: 5 },
  tdm: { name: 'チームデスマッチ', en: 'TEAM DEATHMATCH', desc: '乗り物なし。町の中で、倒した数を先に決まった数まで。',
    sizes: { small: { per: 8, kills: 50 }, medium: { per: 16, kills: 100 } }, area: 'tdm', time: 10 * 60, respawn: 5 },
  // 射撃場（訓練）: 弾は減らない。標的の人形は倒れて 3 秒で起き上がる。兵科と銃はいつでも変えられる
  range: { name: '射撃場', en: 'SHOOTING RANGE', desc: '10m〜1000m の標的で銃を試す。弾は減らない。', sizes: { small: { per: 0 } }, area: 'range', respawn: 3, training: true },
};
export const WAR_MODE_LIST = ['conquest', 'domination', 'tdm'];
export const sizeLabel = (per) => `${per} vs ${per}`;
export const RESPAWN_T = 7;
export const respawnT = (m) => (WAR_MODES[m.mode] || WAR_MODES.conquest).respawn;
export const modeName = (m) => (WAR_MODES[m.mode] || WAR_MODES.conquest).en;

// ボットの兵科（重みつきの抽選。分隊長になる 1 人目も同じ）
const BOT_CLS = [['assault', 34], ['medic', 20], ['support', 14], ['engineer', 16], ['recon', 16]];
const SKILLS = ['bot1', 'bot2', 'bot2', 'bot2', 'bot3'];
function botClass(S, t, k) {
  const tot = BOT_CLS.reduce((s, x) => s + x[1], 0);
  let r = hrand(S.seed + t * 7, k, 63) * tot;
  for (const [c, wgt] of BOT_CLS) { r -= wgt; if (r <= 0) return c; }
  return 'assault';
}
function botGun(S, cls, t, k) {
  const L = classGuns(cls);
  return L[Math.floor(hrand(S.seed + t * 11, k, 61) * L.length) % L.length];
}
// 分隊の名前（フォネティックコード。チーム 0 は A〜H、チーム 1 は O〜V で、結果の表で見分けられるように）
const SQ_NAME = [['アルファ', 'ブラボー', 'チャーリー', 'デルタ', 'エコー', 'フォックストロット', 'ゴルフ', 'ホテル'], ['オスカー', 'パパ', 'ケベック', 'ロメオ', 'シエラ', 'タンゴ', 'ユニフォーム', 'ビクター']];
const SQ_EN = [['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL'], ['OSCAR', 'PAPA', 'QUEBEC', 'ROMEO', 'SIERRA', 'TANGO', 'UNIFORM', 'VICTOR']];
export const squadName = (sq, t = 0) => { const L = SQ_NAME[t ? 1 : 0]; return L[sq % L.length] + (sq >= L.length ? Math.floor(sq / L.length) + 1 : ''); };
export const squadEn = (sq, t = 0) => { const L = SQ_EN[t ? 1 : 0]; return L[sq % L.length] + (sq >= L.length ? ' ' + (Math.floor(sq / L.length) + 1) : ''); };

// 立って出られる所か（11-26 22:35: 変な隙間に出て、伏せ・しゃがみから始まることがあった）:
//  頭の上 1.95m まで何もない・体（半径 0.38）が物にめり込まない・急な斜面でない・ほかの人と重ならない・建物の中でない（out: false で建物の中も可）
const _po = [0, 0, 0];
export function standOK(S, w, x, z, y, o = {}) {
  if (!isFinite(y)) return false;
  if (o.out !== false && (w.blds || []).some(b => x > b.rect[0] - 0.5 && x < b.rect[2] + 0.5 && z > b.rect[1] - 0.5 && z < b.rect[3] + 0.5)) return false;
  if (wCeil(w, x, z, y + 0.2) - y < 1.95) return false;
  pushOut(w, x, z, y + 0.25, y + 1.9, 0.38, null, -1, _po);
  if (_po[2]) return false;
  // 足もとの段差（隙間にはまる）: まわり 0.5m の地面の高さが大きく違わない
  for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { const g = groundAt(w, x + dx, z + dz, y + 0.6); if (!isFinite(g) || Math.abs(g - y) > 0.45) return false; }
  for (const b of S.actors) if (b.alive && b.id !== o.skip && Math.hypot(b.x - x, b.z - z) < 0.8 && Math.abs(b.y - y) < 1.5) return false;
  if (S.veh && hitsVeh(S, x, z, 0.6)) return false;
  return true;
}
// (x, z) のまわりで立って出られる所を探す（まず r の中を乱数で、なければ外へ渦巻きに 40m まで）
function safeAround(S, w, cx, cz, r, seed, k, o = {}) {
  const tryAt = (x, z) => { const g = heightAt(w, x, z), y = groundAt(w, x, z, g + 0.3); if (y > g + 0.5) return null; return standOK(S, w, x, z, y, o) ? { x, z, y } : null; };
  // まず決まった所（本陣の並び）そのもの。立てるならそこ
  if (o.center) { const q = tryAt(cx, cz); if (q) return q; }
  for (let t = 0; t < 24; t++) {
    const a = hrand(seed, k * 13 + t, 71) * Math.PI * 2, rr = r * (0.2 + 0.6 * hrand(seed, k * 13 + t, 72));
    const q = tryAt(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr); if (q) return q;
  }
  for (let ring = 1; ring <= 20; ring++) {
    const R = r + ring * 2, n = 8 + ring * 2;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + hrand(seed, k, 75 + ring); const q = tryAt(cx + Math.cos(a) * R, cz + Math.sin(a) * R); if (q) return q; }
  }
  return null;
}
// 本陣のまわりの出撃位置（チーム t、k 番目）
export function hqSpot(S, w, t, k) {
  const [hx, hz] = S.m.hq[t];
  const toward = S.m.hq[1 - t][0] > hx ? 1 : -1; // 本陣から戦場の向き（x）
  const a = (k * 2.399) % (Math.PI * 2), r = 3 + (k % 9) * 1.5;
  const x = hx + Math.cos(a) * r + toward * 4, z = hz + Math.sin(a) * r;
  const yaw = toward > 0 ? Math.PI / 2 : -Math.PI / 2;
  const q = (S.actors ? safeAround(S, w, x, z, 2, t * 17 + 3, k, { center: true }) : null);
  return q ? { ...q, yaw } : { x, z, y: groundAt(w, x, z, heightAt(w, x, z) + 0.3), yaw };
}
// (x, z) のまわり r の中で、立って出られる所（建物の外）
export function freeSpot(S, w, cx, cz, r, seed, k) {
  const q = safeAround(S, w, cx, cz, r, seed, k);
  if (q) return { ...q, yaw: hrand(seed, k, 73) * Math.PI * 2 };
  return { x: cx, z: cz, y: groundAt(w, cx, cz, heightAt(w, cx, cz) + 0.3), yaw: 0 };
}
// 分隊の仲間の上に出撃
//  撃ち合いの最中: 6 秒以内に撃った・撃たれた、または 25m 以内に見える敵がいる
export const SQ_SPAWN_CALM = 6;
export function canSpawnOn(S, a, b) {
  if (!b || b === a || !b.alive || b.down || b.team !== a.team || b.squad !== a.squad || S.m.mode === 'range' || S.m.mode === 'tdm') return false;
  const calm = Math.round(SQ_SPAWN_CALM / S.dt);
  if (b.lastHit && S.t - b.lastHit.t < calm) return false;
  if (b.ws && b.ws.lastShot != null && b.ws.lastShot >= 0 && S.t - b.ws.lastShot < calm) return false; // -99 はまだ撃っていない
  if (b.vault || b.air || foeBase(S, b.team, b.x, b.z)) return false;
  // 乗り物に乗っている仲間（12-04 03:48「リスポーン位置が酷い時が増えた」: ボットが車に乗るようになり、走る車の横の道に出ていた）:
  //  空いた席があれば、その車に乗って出る（乗り物に乗って出撃と同じ）。満席なら出られない
  if (b.veh) { const v = vehById(S, b.veh.id); if (!v || v.dead || !v.seats.some(q => q == null)) return false; }
  for (const e of S.actors) if (e.alive && !e.down && e.team !== b.team && e.team >= 0 && Math.hypot(e.x - b.x, e.z - b.z) < 25) return false;
  return true;
}
// ビーコンのそば（25m）に敵がいる間は、そこから出られない（分隊の仲間の上と同じ決まり。第4段階 作業6.9）
export const rallyBusy = (S, r) => S.actors.some(e => e.alive && !e.down && e.team >= 0 && e.team !== r.team && Math.hypot(e.x - r.x, e.z - r.z) < 25);
// 出る所を選ぶ（第4段階 作業6.9）: 候補 pick(i) を順に見て、安全な最初の所を返す。どこも安全でなければ null
//  安全: 生きている敵の全員（遠さで切らない）の目から、そこに立った人の頭も胸も腰も見えない・敵の地雷と C4 と飛んでいる投げ物と爆撃の的から離れている・
//   8 秒以内に味方が攻撃を受けた所から 10m より離れている
//  any: 安全な所がなくても、いちばんましな所を返す（本陣のないモードは、必ずどこかへ出るため）
const HOT_T = 8, HOT_D = 10, TRAP_D = { c4: 8, frag: 8, impact: 8 };
function threats(S, team) {
  const hot = [], trap = [];
  for (const b of S.actors) if (b.team === team && b.lastHit && b.lastHit.by >= 0 && S.t - b.lastHit.t < HOT_T / S.dt) hot.push([b.x, b.z]);
  for (const m of S.mines || []) if (m.team !== team && m.kind !== 'atmine') trap.push([m.x, m.z, 6]);
  for (const n of S.nades || []) if (n.team !== team && TRAP_D[n.type]) trap.push([n.x, n.z, TRAP_D[n.type]]);
  for (const q of S.marks || []) if (q.k === 'bomb' && q.team !== team) trap.push([q.x, q.z, 55]);
  return { foes: S.actors.filter(e => e.alive && !e.down && !e.dummy && e.team === 1 - team), hot, trap, smoke: !!(S.clouds && S.clouds.length) };
}
function safeSpot(S, w, team, n, pick, any = false) {
  let T = null, best = null, bs = 1e9;
  for (let i = 0; i < n; i++) {
    const p = pick(i); if (!p) continue;
    if (ownBase(S, team, p.x, p.z)) return p; // 自分の本陣の中: 出た人は区域を出るまで守られる
    if (!T) { T = threats(S, team); T.foes.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z)); }
    let s = 0;
    for (const [x, z] of T.hot) if (Math.hypot(x - p.x, z - p.z) < HOT_D) { s = 500; break; }
    for (const [x, z, r] of T.trap) if (Math.hypot(x - p.x, z - p.z) < r) { s += 2000; break; }
    if (s && !any) continue;
    for (let k = 0; k < T.foes.length; k++) {
      if (s >= bs) break;
      const e = T.foes[k];
      if (![1.6, 1.2, 0.8].some(h => warLos(w, e.x, e.y + 1.5, e.z, p.x, p.y + h, p.z))) continue;
      if (T.smoke && smokeBetween(S, e.x, e.y + 1.5, e.z, p.x, p.y + 1.6, p.z) >= 0.9) continue;
      s += 1 + Math.max(0, 200 - Math.hypot(e.x - p.x, e.z - p.z)) / 20;
      if (k) { T.foes.splice(k, 1); T.foes.unshift(e); } // となりの候補も、同じ敵に見えることが多い
      if (!any) break;
    }
    if (s <= 0) return p;
    if (s < bs) { bs = s; best = p; }
  }
  return any ? best : null;
}
// 仲間の後ろ（1.5〜3m）で、仲間が見える立てる所。後ろがどこも安全でなければ、横と前も
function mateSpot(S, w, b, k) {
  return safeSpot(S, w, b.team, 40, (i) => {
    const an = b.yaw + Math.PI + (hrand(b.id, k, 81 + i) - 0.5) * (i < 20 ? 2.2 : 6.28), d = 1.4 + hrand(b.id, k, 91 + i) * 1.8;
    const x = b.x + Math.sin(an) * d, z = b.z + Math.cos(an) * d, y = groundAt(w, x, z, b.y + 0.6);
    if (!isFinite(y) || Math.abs(y - b.y) > 0.8) return null;
    if (!standOK(S, w, x, z, y, { out: false, skip: b.id })) return null;
    if (!warLos(w, b.x, b.y + 1.2, b.z, x, y + 1.2, z)) return null;
    return { x, z, y, yaw: b.yaw };
  });
}
const FLAG_N = 48;
export const flagSpot = (S, w, f, k) => safeSpot(S, w, f.owner, FLAG_N, (i) => freeSpot(S, w, f.x, f.z, f.r, f.id.charCodeAt(0), k + i * 131));
// 選んだ場所の、出る所（at: 拠点の id・'rally'・'sq:人'）。安全な所がなければ null
function placeOf(S, w, a, at, k) {
  if (at === 'rally') { const r = rallyOf(S, a.team, a.squad); return r && !rallyBusy(S, r) ? rallySpot(S, w, r, k) : null; }
  if (at.startsWith('sq:')) { const b = S.byId[+at.slice(3)]; return !b || !canSpawnOn(S, a, b) ? null : b.veh ? { x: b.x, z: b.z, y: b.y, yaw: b.yaw } : mateSpot(S, w, b, k); }
  const f = S.m.flags.find(q => q.id === at); return f && canSpawnAt(S, f, a.team) ? flagSpot(S, w, f, k) : null;
}
// ボットの出たい場所の順: 目標に近い拠点の順。ビーコンの方が 20m より近ければ先に、そうでなければ拠点の次に。最後は本陣
function botPlaces(S, a) {
  const L = botSpawnList(S, a), rl = rallyOf(S, a.team, a.squad), g = rl && goalOf(S, a);
  if (rl && g) {
    const f0 = L.length ? S.m.flags.find(q => q.id === L[0]) : null, hq = S.m.hq[a.team], dr = Math.hypot(rl.x - g.x, rl.z - g.z), dh = Math.hypot(hq[0] - g.x, hq[1] - g.z);
    if (dr < (f0 ? Math.hypot(f0.x - g.x, f0.z - g.z) : dh) - 20) L.unshift('rally'); else if (dr < dh - 20) L.push('rally');
  }
  // 乗り物（war/drivers.js）: 選べる枠か、分隊の車の空き席があれば先に
  if (S.m.gar) { const gl = goalOf(S, a), f0 = L.length && L[0] !== 'rally' ? S.m.flags.find(q => q.id === L[0]) : null, r = gl && pickRide(S, a, gl, L[0] === 'rally' ? 0 : f0 ? Math.hypot(f0.x - gl.x, f0.z - gl.z) : Infinity, (v) => vehSpawnOK(S, a.team, v)); if (r) L.unshift(r); }
  L.push('hq'); return L;
}
// 出撃の画面の人がいる間: 選べる場所を 6 こまに 1 つずつ調べ、安全な所がない場所を覚える（m.unsafe[場所] = 調べた時刻）。画面と予約が見る。
//  候補は毎回ちがう所を試すので、安全な所が少ない場所では、答えが調べるたびに変わる。前は 1 回の答えで切り替えていて、印と出撃のボタンが
//  点いたり消えたりした（3 分に 89 回・短い時は 0.2 秒）。0.1.158: 続けて同じ答えになった時だけ切り替える（m.safeN[場所] = 続いた回数。安全が + ・ない が −）。
//  実際の出撃は 1 秒の間に 10 回試すので、「ない」は 10 回、「安全」は 2 回続いた時。答えが変わりかけた場所を先に続けて調べる（1 秒ほどで決まる）
const UNSAFE_T = 3, NG_N = 10, OK_N = 2, NG_MIN = 1;
const placeKey = (a, at) => at === 'rally' ? 'r' + a.team + ':' + a.squad : at.startsWith('sq:') ? at : at + a.team;
export const unsafeAt = (S, a, at) => { const t = S.m.unsafe && S.m.unsafe[placeKey(a, at)]; return t != null && (S.t - t) * S.dt < UNSAFE_T; };
function watchPlaces(S, w) {
  const m = S.m, who = S.actors.filter(a => a.pid != null && !a.alive && (a.team === 0 || a.team === 1)); if (!who.length) return;
  const n = (m.watchN = (m.watchN || 0) + 1), q = m.watchAt, a = (q && who.find(b => b.id === q.id)) || who[n % who.length], L = m.flags.filter(f => canSpawnAt(S, f, a.team)).map(f => f.id);
  const r = rallyOf(S, a.team, a.squad); if (r && !rallyBusy(S, r)) L.push('rally');
  for (const b of S.actors) if (b.team === a.team && b.squad === a.squad && canSpawnOn(S, a, b)) L.push('sq:' + b.id);
  if (!L.length) { m.watchAt = null; return; }
  // 印の付いた場所は、3 秒で古くなる前に調べ直す（0.1.159。★27）: 場所が多いと番が回ってこず、印が一度消えて、0.6 秒でまた付くことがあった
  const old = (s) => L.find(k => { const t = m.unsafe && m.unsafe[placeKey(a, k)], g = t != null ? (S.t - t) * S.dt : 0; return g > s && g < UNSAFE_T; });
  const at = old(2) ?? (q && q.id === a.id && L.includes(q.at) ? q.at : old(1.2) ?? L[Math.floor(n / who.length) % L.length]), key = placeKey(a, at);
  m.watchAt = notePlace(S, key, !!placeOf(S, w, a, at, n)) ? { id: a.id, at } : null;
}
// 調べた答えを足す。返り値: 答えが変わりかけていて、まだ決まらない（続けて調べる）
function notePlace(S, key, safe) {
  const m = S.m, U = m.unsafe || (m.unsafe = {}), N = m.safeN || (m.safeN = {}), ng = U[key] != null && (S.t - U[key]) * S.dt < UNSAFE_T, n0 = N[key] || 0;
  const n = N[key] = safe ? Math.max(0, n0) + 1 : Math.min(0, n0) - 1;
  // 付いた印は、1 秒は消さない（0.1.159。★27）: 付いてすぐに安全な所が 2 回続けて見つかると、0.6 秒で消えることがあった
  const F = m.unsafeT0 || (m.unsafeT0 = {});
  if (ng) { if (n >= OK_N && (S.t - (F[key] ?? -1e9)) * S.dt >= NG_MIN) { delete U[key]; delete F[key]; return false; } U[key] = S.t; return safe; }
  if (n <= -NG_N) { U[key] = F[key] = S.t; return false; }
  return !safe;
}
// ドミネーション・TDM: 出撃の場所の候補から、敵が近くにいない所（ボットは分隊の目標に近い所、人は少しばらつく）
function zoneSpot(S, w, a, k) {
  const m = S.m, cand = m.spawns[a.team];
  const g = a.ai ? goalOf(S, a) : null;
  let best = cand[0], bs = 1e9;
  for (let i = 0; i < cand.length; i++) {
    const [x, z] = cand[i];
    let s = 0;
    for (const b of S.actors) if (b.alive && !b.down && b.team !== a.team && b.team >= 0) { const d = Math.hypot(b.x - x, b.z - z); if (d < 60) s += (60 - d) * 10; }
    s += g ? Math.hypot(g.x - x, g.z - z) * 0.2 : hrand(S.seed + a.id, k, 74 + i) * 40;
    if (s < bs) { bs = s; best = cand[i]; }
  }
  return safeSpot(S, w, a.team, 12, (i) => freeSpot(S, w, best[0], best[1], 7, a.id * 31 + 5, k + i * 131), true);
}
export function inArea(S, x, z) { const r = S.m.rect; return x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]; }
// 出撃できる拠点（コンクエストだけ。自軍の物で、敵が奪いかけていない）
export function canSpawnAt(S, f, team) { return S.m.mode === 'conquest' && f.owner === team && !f.contested && !(team === 0 ? f.prog < 0.999 : f.prog > -0.999); }
// 乗り物に乗って出撃できるか:
// 公式の資料はない）: 出撃できる所の範囲にある味方の乗り物へ、乗った状態で出られる。本陣は安全地帯の全体、
//  拠点はその拠点の範囲。拠点を奪い合っている（点滅している）間は出られない。大規模戦: 本陣から 75m・拠点の範囲 +15m。空いた席があること
export const VEH_SPAWN_HQ = 75;
export function vehSpawnOK(S, team, v) {
  const m = S.m;
  if (!m || m.mode !== 'conquest' || !v || v.dead || v.team !== team || !v.seats.some(q => q == null)) return false;
  const h = m.hq[team];
  if (Math.hypot(v.x - h[0], v.z - h[1]) < VEH_SPAWN_HQ) return true;
  return m.flags.some(f => canSpawnAt(S, f, team) && Math.hypot(v.x - f.x, v.z - f.z) < f.r + 15);
}
// 予約した出撃の場所が使えなくなったか（理由を返す。使えるなら null）: ビーコンが壊された・仲間が死んだ／倒れた／撃ち合いを始めた・拠点を奪われかけている
export function deployLost(S, a, at) {
  if (!at || at === 'hq' || at === 'auto') return null;
  if (at === 'rally') { const r = rallyOf(S, a.team, a.squad); return !r ? 'rally' : rallyBusy(S, r) ? 'rallyBusy' : null; }
  if (typeof at === 'string' && at.startsWith('veh:')) return vehSpawnOK(S, a.team, vehById(S, +at.slice(4))) ? null : 'veh';
  if (typeof at === 'string' && at.startsWith('gar:')) return freeSlot(S, a.team, at.slice(4), a.id) ? null : 'veh';
  if (typeof at === 'string' && at.startsWith('sq:')) {
    const b = S.byId[+at.slice(3)];
    if (!b || !b.alive) return 'dead';
    if (b.down) return 'down';
    return canSpawnOn(S, a, b) ? null : 'busy';
  }
  if (S.m.mode !== 'conquest') return null;
  const f = S.m.flags.find(q => q.id === at);
  return f && !canSpawnAt(S, f, a.team) ? 'flag' : null;
}
const m0over = (S) => !!(S.m && S.m.over);
// 兵科を選べるか（前の版の「分隊長」など、ない兵科は選べない）
export function canPick(a, cls) { return Object.hasOwn(CLASSES, cls); }

// 兵科と銃を決める（次の出撃から）。分隊長には双眼鏡が付く
function setClass(S, a, cls, gun, sec, att, gad, mel) {
  if (!canPick(a, cls)) cls = 'assault';
  a.warCls = cls;
  a.warLo = leadLo(S, a, classLoadout(cls, gun, sec, att, gad, mel));
}

// 出撃し直す（at: 'hq' か拠点の id。ドミネーション・TDM は出撃の場所から）
function redeploy(S, w, a, at, ev, p0 = null) {
  const m = S.m, k = (m.spawnN = (m.spawnN || 0) + 1);
  let p = p0;
  if (p) { /* 決まった */ }
  else if (a.dummy) p = { x: a.dummy.x, z: a.dummy.z, y: groundAt(w, a.dummy.x, a.dummy.z, heightAt(w, a.dummy.x, a.dummy.z) + 0.3), yaw: a.dummy.yaw };
  else if (m.mode === 'conquest') { at = typeof at === 'string' && (at.startsWith('veh:') || at.startsWith('gar:')) ? at : 'hq'; p = hqSpot(S, w, a.team, k); }
  else p = (at === 'rally' && placeOf(S, w, a, at, k)) || zoneSpot(S, w, a, k);
  const onMate = typeof at === 'string' && at.startsWith('sq:') && p && canSpawnOn(S, a, S.byId[+at.slice(3)]);
  const C = CLASSES[a.warCls] || CLASSES.assault;
  Object.assign(a, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0, vx: 0, vy: 0, vz: 0, alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, stepOK: false, hp: C.hp, maxHp: C.hp, oob: 0,
    stun: 0, flash: 0, gas: 0, tased: 0, deaf: 0, supp: 0, bleed: 0, flinch: 0, act: null, st: 0, stance: 0, vault: null, air: false, airTop: null, lean: 0, ads: 0, low: 0, adsOn: false, lowOn: false, sprint: false, sprT: 0, fat: 0, peek: null, melee: null, gest: null, spot: 0,
    // 再出撃で前の命の潜水・酸欠・濡れを引き継がない。
    swim: 0, dive: false, swimWl: null, swimPh: 0, wet: 0, wetH: 0, wetT: null,
    o2: 1, underT: 0, surfT: null, drownT: 0, _drownAcc: 0, _downUnder: 0,
    inj: { arm: 0, leg: 0, head: 0 }, spawnProt: 0, hqProt: 0, stateT: 0, dmgBy: {}, lastHit: null, deployAt: null, deployed: true, drag: null, dragBy: null, dragOff: null, veh: null, seatK: 0 });
  // 向き: 敵の本陣の方（仲間の上に出た時は仲間と同じ向き）
  const eh = m.hq[1 - a.team]; a.yaw = onMate ? p.yaw : Math.atan2(eh[0] - a.x, eh[1] - a.z);
  const lo = a.warLo || classLoadout('assault');
  a.inv = makeInventory(lo); a.armor = makeArmor(lo);
  a.ws = { slot: a.inv.w[0] ? 0 : 1, next: -1, st: 'draw', t: 0.4, cd: 0, trigWas: false, rp: 0, ry: 0, bloom: 0, shots: 0, lastShot: -99, rk: null, rd: 0, gear: -1, pumpNeed: false, barrel: 0 };
  // 出撃し直しても発煙弾の間（1 人 60 秒）は残す（12-03: 死んで出直した直後に、前の命の 59 秒後に投げていた）
  if (a.ai) { const keep = { type: a.ai.type, skill: a.ai.skill, smokeT: a.ai.smokeT }; a.ai = keep; }
  if (m.mode === 'conquest') m.tickets[a.team] = Math.max(0, m.tickets[a.team] - 1);
  // 乗り物に乗って出る（出る時にもう一度確かめ、だめなら本陣に立つ）
  if (typeof at === 'string' && at.startsWith('veh:') && ev) { const v = vehById(S, +at.slice(4)); if (vehSpawnOK(S, a.team, v)) vehEnter(S, w, a, ev, { id: v.id, spawn: true }); }
  // 枠の乗り物を選んだ: 本陣の置き場に、その乗り物といっしょに出る（war/garage.js）
  if (typeof at === 'string' && at.startsWith('gar:') && ev) { const v = takeVeh(S, w, a.team, at.slice(4), ev, a.id); if (v) vehEnter(S, w, a, ev, { id: v.id, spawn: true }); }
  if (m.gar) dropHold(S, a.id);
  // 車に乗っている仲間の上に出る: その車の空いた席へ
  if (onMate && ev) { const b = S.byId[+at.slice(3)]; if (b && b.veh) { const v = vehById(S, b.veh.id); if (v && !v.dead && v.seats.some(q => q == null)) vehEnter(S, w, a, ev, { id: v.id, spawn: true }); } }
  startProt(S, a); // 立つ所・乗る席が決まってから（war/base.js）
}

// 印: S.m.spots = [{ id, team, sq, by, until }]。チームのボットも場所を知る（ai の intel）
export const SPOT_T = 7;
// 分隊長の目標
// 印の向きに敵がいなければ、狙っている向きの拠点（左右 6° か、拠点の範囲が見える角度の内）を分隊の目標にする。分隊長だけ
// 分隊ポイント: 目標を中立に戻す・奪うと 1000、目標の範囲で敵を倒すと 50（分隊みんなで1つ）
export const SQP = { obj: 1000, objKill: 50 };
export function orderFlag(S, a, ev, lg = null) {
  const m = S.m;
  if (!leadAct(S, a, lg) || !m.flags || !m.flags.length || m.mode === 'range' || m.mode === 'tdm') return null;
  let best = null, bk = 1;
  for (const f of m.flags) {
    const dx = f.x - a.x, dz = f.z - a.z, d = Math.hypot(dx, dz);
    let da = Math.atan2(dx, dz) - a.yaw; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
    const tol = Math.max(6 * Math.PI / 180, Math.atan2(f.r, Math.max(1, d)));
    if (da / tol < bk) { bk = da / tol; best = f; }
  }
  if (!best) return null;
  const key = a.team + ':' + a.squad;
  (m.sqOrder || (m.sqOrder = {}))[key] = { f: best.id, by: a.id, own: best.owner === a.team };
  (m.sqGoal || (m.sqGoal = {}))[key] = best.id;
  if (ev) ev.push({ e: 'order', team: a.team, sq: a.squad, f: best.id, by: a.id, k: best.owner === a.team ? 'def' : 'atk' });
  return best;
}
// 集合地点を置く（分隊長。分隊ポイント 200。立って地面の上。置き直すと前の物は消える）。置けない時は理由の出来事
export function placeRally(S, w, a, ev, lg = null) {
  const m = S.m, key = rallyKey(a.team, a.squad), P = m.sqp || (m.sqp = {});
  const no = (why) => { if (ev) ev.push({ e: 'rally', k: 'no', why, by: a.id, team: a.team, sq: a.squad }); return null; };
  if (!a.alive || a.down || !leadAct(S, a, lg) || m.mode === 'range' || m.mode === 'tdm') return no('who');
  if ((P[key] || 0) < RALLY.cost) return no('pts');
  if (m.rallyCd && (m.rallyCd[key] || 0) > S.t) return no('cool');
  if (a.air || Math.abs(a.vy || 0) > 0.5 || a.climb) return no('ground');
  if (keepOut(S, a.team, a.x, a.z)) return no('base'); // 敵の本陣とそのまわりには置けない（war/base.js）
  const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
  let x = a.x + fx * 0.7, z = a.z + fz * 0.7;
  if (!warLos(w, a.x, a.y + 0.5, a.z, x, a.y + 0.5, z)) { x = a.x; z = a.z; }
  const y = groundAt(w, x, z, a.y + 0.6);
  if (!isFinite(y) || Math.abs(y - a.y) > 0.8) return no('ground');
  const L = S.rallies || (S.rallies = []);
  const old = L.findIndex(r => r.team === a.team && r.sq === a.squad);
  if (old >= 0) L.splice(old, 1);
  const r = { id: (m.rallyN = (m.rallyN || 0) + 1), team: a.team, sq: a.squad, x, y, z, yaw: a.yaw, hp: RALLY.hp, t: S.t, by: a.id };
  L.push(r);
  P[key] -= RALLY.cost;
  if (ev) { ev.push({ e: 'rally', k: 'place', id: r.id, team: a.team, sq: a.squad, by: a.id, x, y, z }); ev.push({ e: 'sqp', team: a.team, sq: a.squad, pts: -RALLY.cost, why: 'rally', n: P[key] }); }
  return r;
}
// 集合地点の近くの、安全な空いた所（集合地点のまわり 1.5〜3m。safeSpot）
function rallySpot(S, w, r, k) {
  return safeSpot(S, w, r.team, 32, (i) => {
    const an = hrand(r.id, k, 81 + i) * Math.PI * 2, d = 1.5 + hrand(r.id, k, 91 + i) * 1.5;
    const x = r.x + Math.sin(an) * d, z = r.z + Math.cos(an) * d, y = groundAt(w, x, z, r.y + 0.6);
    if (!isFinite(y) || Math.abs(y - r.y) > 1.2) return null;
    if (!standOK(S, w, x, z, y, { out: false })) return null;
    if (!warLos(w, r.x, r.y + 0.6, r.z, x, y + 0.6, z)) return null;
    return { x, z, y, yaw: r.yaw };
  });
}
function sqPoints(S, team, sq, pts, why, ev, f) {
  const m = S.m, key = team + ':' + sq, P = m.sqp || (m.sqp = {});
  P[key] = (P[key] || 0) + pts;
  ev.push({ e: 'sqp', team, sq, pts, why, f, n: P[key] });
}
export function spotEnemy(S, w, a, ev, o = {}) {
  if (!a.alive || a.down || (a.spotT || -1e9) > S.t) return null;
  a.spotT = S.t + Math.round(0.4 / S.dt);
  const e = eyeOf(S, a), cp = Math.cos(a.pitch), fx = Math.sin(a.yaw) * cp, fy = Math.sin(a.pitch), fz = Math.cos(a.yaw) * cp;
  let best = null, bc = Math.cos((o.deg || 5) * Math.PI / 180);
  for (const b of S.actors) {
    if (!b.alive || b.down || b.team === a.team || b.team < 0 || b.team > 1 || b.dummy && false) continue;
    const ty = b.y + (b.st > 1.5 ? 0.3 : b.st > 0.5 ? 0.9 : 1.3), dx = b.x - e[0], dy = ty - e[1], dz = b.z - e[2], d = Math.hypot(dx, dy, dz);
    if (d > (o.range || 450) || d < 0.5) continue;
    const c = (dx * fx + dy * fy + dz * fz) / d;
    if (c <= bc) continue;
    if (!warLos(w, e[0], e[1], e[2], b.x, ty, b.z) || smokeBetween(S, e[0], e[1], e[2], b.x, ty, b.z) >= 0.6) continue;
    bc = c; best = b;
  }
  if (!best) { if (o.noFlag) return null; const f = orderFlag(S, a, ev, o.lg); if (!f && ev) ev.push({ e: 'spot', id: -1, by: a.id }); return null; }
  const m = S.m, L = m.spots || (m.spots = []);
  const old = L.find(q => q.id === best.id && q.team === a.team);
  const until = S.t + Math.round(SPOT_T / S.dt);
  if (old) { old.until = until; old.sq = a.squad; old.by = a.id; } else L.push({ id: best.id, team: a.team, sq: a.squad, by: a.id, until });
  if (m.intel && m.intel[a.team]) m.intel[a.team].set(best.id, { x: best.x, z: best.z, y: best.y, t: S.t, sq: a.squad });
  if (ev) ev.push({ e: 'spot', id: best.id, by: a.id });
  return best;
}

function stepFlags(S, w, dt, ev) {
  const m = S.m;
  const rate = dt / m.capT;
  for (const f of m.flags) {
    let n0 = 0, n1 = 0;
    for (const a of S.actors) { const dx = a.x - f.x, dz = a.z - f.z; if (dx > f.r || dx < -f.r || dz > f.r || dz < -f.r || !a.alive || a.down || a.isDrone) continue; if (Math.hypot(dx, dz) > f.r || Math.abs(a.y - f.y) > 12) continue; if (a.team === 0) n0++; else if (a.team === 1) n1++; }
    f.n = [n0, n1];
    f.contested = n0 > 0 && n1 > 0;
    const before = f.owner;
    if (n0 !== n1) {
      const s = Math.sign(n0 - n1), k = Math.min(4, Math.abs(n0 - n1));
      f.prog = Math.max(-1, Math.min(1, f.prog + s * k * rate));
    } else if (!n0 && f.owner >= 0) {
      // 誰もいない: 持ち主の側へゆっくり戻る
      const tgt = f.owner === 0 ? 1 : -1; f.prog += Math.sign(tgt - f.prog) * Math.min(Math.abs(tgt - f.prog), rate * 0.25);
    } else if (!n0 && f.owner < 0 && f.prog !== 0) {
      f.prog -= Math.sign(f.prog) * Math.min(Math.abs(f.prog), rate * 0.25);
    }
    // 持ち主: 端まで行けばその側、0 を越えたら中立
    if (f.prog >= 1) f.owner = 0; else if (f.prog <= -1) f.owner = 1;
    else if ((f.owner === 0 && f.prog <= 0) || (f.owner === 1 && f.prog >= 0)) f.owner = -1;
    if (f.owner !== before) {
      ev.push({ e: 'flag', id: f.id, owner: f.owner, prev: before });
      // 拠点の点: 奪った（自軍になった）・中立に戻した 時に、範囲にいた側の全員へ
      const t = f.owner >= 0 ? f.owner : (before === 0 ? 1 : 0);
      const pts = f.owner >= 0 ? PTS.cap : PTS.neut, why = f.owner >= 0 ? 'cap' : 'neut';
      const sqs = new Set();
      if (m.mode !== 'range') for (const a of S.actors) { if (a.team !== t || !a.alive || a.down || a.isDrone) continue; if (Math.hypot(a.x - f.x, a.z - f.z) > f.r || Math.abs(a.y - f.y) > 12) continue; award(S, a, pts, why, ev, { f: f.id }); if (a.squad != null) sqs.add(a.squad); }
      for (const sq of sqs) {
        const key = t + ':' + sq;
        if (m.sqGoal && m.sqGoal[key] === f.id) sqPoints(S, t, sq, SQP.obj, why, ev, f.id);
        // 攻める目標を奪い終えたら、分隊長の目標は解く（次の目標は分隊長が決める。ボットの分隊は自動）
        if (f.owner === t && m.sqOrder && m.sqOrder[key] && m.sqOrder[key].f === f.id && !m.sqOrder[key].own) delete m.sqOrder[key];
      }
    }
  }
  const c = [0, 0]; for (const f of m.flags) if (f.owner >= 0) c[f.owner]++;
  if (m.mode === 'conquest') {
    // チケットの減り（拠点を過半数持つ側が、相手を減らす）
    const half = m.flags.length / 2;
    for (let t = 0; t < 2; t++) if (c[t] > half) m.tickets[1 - t] = Math.max(0, m.tickets[1 - t] - (c[t] - c[1 - t]) * BLEED * dt);
  } else if (m.mode === 'domination') {
    // 点: 持っている拠点1つにつき DOM_RATE 秒ごとに1点
    m.domAcc = (m.domAcc || 0) + dt;
    while (m.domAcc >= DOM_RATE) { m.domAcc -= DOM_RATE; for (let t = 0; t < 2; t++) m.score[t] += c[t]; }
  }
}
// 射撃場: 人の予備の弾倉と投げ物を、兵科の数まで戻す（撃ちっぱなしで試せる）
function refill(S) {
  for (const a of S.actors) {
    if (a.pid == null || !a.alive || !a.inv) continue;
    for (const wi of a.inv.w) {
      if (!wi) continue;
      const W = WEAPONS[wi.id]; if (!W) continue;
      if (wi.mags) { const cap = wi.cap || W.mag; for (let i = 0; i < wi.mags.length; i++) wi.mags[i] = cap; while (wi.mags.length < (W.spare || 3)) wi.mags.push(cap); }
      else if (W.spare != null) wi.res = W.spare;
    }
    const want = new Map((a.warLo && a.warLo.gear || []).map(([id, n]) => [id, n]));
    for (const g of a.inv.gear) if (want.has(g.id)) g.n = Math.max(g.n, want.get(g.id));
  }
}
function finish(S, ev, win, why) {
  const m = S.m;
  m.over = true; m.winner = win; m.endT = S.t; m.why = why;
  ev.push({ e: 'matchend', win, why });
}

export default {
  init(S, w, o) {
    const mode = WAR_MODES[o.wmode] ? o.wmode : 'conquest', MD = WAR_MODES[mode];
    const size = MD.sizes[o.size] ? o.size : Object.keys(MD.sizes)[0], SZ = MD.sizes[size];
    const A = w.areas[SZ.area || MD.area];
    S.war = true;
    S.rules.ff = false; S.rules.dbno = true;
    const T = SZ.tickets || 0;
    S.m = { kind: 'war', mode, size, per: SZ.per, rect: A.rect.slice(), hq: A.hq.map(p => p.slice()), spawns: A.spawns ? A.spawns.map(l => l.map(p => p.slice())) : null,
      tickets: [T, T], tickets0: T, score: [0, 0], limit: mode === 'domination' ? MD.score : mode === 'tdm' ? SZ.kills : 0, timeLimit: MD.time || 0, capT: MD.capT || CAP_T,
      over: false, winner: -1, startT: S.t, spawnN: 0,
      flags: (A.flags || []).map(id => { const d = w.flagDefs[id]; return { id, name: d.name, x: d.x, z: d.z, r: d.r, y: heightAt(w, d.x, d.z), owner: -1, prog: 0, contested: false, n: [0, 0] }; }),
      respawn: [], sqGoal: {} };
    const roster = o.roster || [{ pid: 0, name: 'あなた', team: 0 }];
    const per = o.bots === false ? 0 : (o.per ?? SZ.per ?? 16);
    const cnt = [0, 0];
    const add = (t, r, isBot) => {
      const k = cnt[t]++, p = S.m.mode === 'conquest' ? hqSpot(S, w, t, k) : freeSpot(S, w, S.m.spawns[t][k % S.m.spawns[t].length][0], S.m.spawns[t][k % S.m.spawns[t].length][1], 8, t * 97 + 3, k);
      const sq = Math.floor(k / SQUAD), sqIdx = k % SQUAD;
      const name = r.name || `${squadName(sq, t)}${sqIdx + 1}`;
      const a = createActor(S, { kind: 'soldier', team: t, pid: r.pid ?? null, name, x: p.x, y: p.y, z: p.z, yaw: p.yaw, hp: 100, lo: r.lo || classLoadout('assault'), h: 1.72 + hrand(S.seed, k * 3 + t, 81) * 0.16 });
      a.role = 'soldier'; a.oob = 0; a.squad = sq; a.sqIdx = sqIdx;
      if (sqIdx === 0) setLead(S, a); // 始めの分隊長は分隊の 1 人目
      if (r.me) a.me = r.me;
      // 向き: 敵の本陣の方
      { const eh = S.m.hq[1 - t]; a.yaw = Math.atan2(eh[0] - a.x, eh[1] - a.z); }
      if (r.lo) { a.warCls = canPick(a, r.cls) ? r.cls : 'assault'; a.warLo = r.lo; }
      // ボットの副の道具: クレイモア 4 割・対人地雷 3 割・C4 3 割（守る拠点に地雷を置く。C4 はまだ使わない）。工兵は対戦車地雷 6 割・クレイモア 2 割・C4 2 割
      else if (isBot) { const c = botClass(S, t, k), r = hrand(S.seed, t * 100 + k, 91); setClass(S, a, c, botGun(S, c, t, k), null, null, c === 'engineer' ? (r < 0.6 ? 'atmine' : r < 0.8 ? 'clay' : 'c4') : r < 0.4 ? 'clay' : r < 0.7 ? 'apmine' : 'c4', ['knife', 'knife', 'machete', 'tomahawk', 'shovel', 'axe'][Math.floor(hrand(S.seed, t * 100 + k, 93) * 6)]); }
      else setClass(S, a, r.cls || 'assault', r.gun, r.sec);
      a.inv = makeInventory(a.warLo); a.armor = makeArmor(a.warLo);
      a.ws.slot = a.inv.w[0] ? 0 : 1;
      a.hp = a.maxHp = (CLASSES[a.warCls] || CLASSES.assault).hp;
      if (isBot) a.ai = { type: 'war', skill: SKILLS[Math.floor(hrand(S.seed, k * 5 + t, 82) * SKILLS.length)] };
      // 出撃の画面から始める（人だけ）: 倒れた扱いで、場所を選ぶまで待つ
      if (!isBot && o.predeploy) { a.alive = false; a.dead = true; a.deployed = false; S.m.respawn.push({ id: a.id, at: S.t }); }
      else { a.deployed = true; startProt(S, a); }
      return a;
    };
    for (const r of roster) add(r.team ?? 0, r, false);
    for (let t = 0; t < 2; t++) while (cnt[t] < per) add(t, {}, true);
    if (mode === 'range') {
      // 標的の人形（敵の服・ヘルメットと胴の防具。動かない）。倒れずにそのまま倒れる（ダウンなし）
      S.rules.dbno = false;
      const [lx, lz] = S.m.hq[0];
      for (const t of w.rangeTargets || []) {
        const y = groundAt(w, t.x, t.z, heightAt(w, t.x, t.z) + 0.3), yaw = Math.atan2(lx - t.x, lz - t.z);
        const a = createActor(S, { kind: 'soldier', team: 1, pid: null, name: `TARGET ${t.d}m`, x: t.x, y, z: t.z, yaw, hp: 100, lo: classLoadout('assault'), h: 1.78 });
        a.role = 'soldier'; a.oob = 0; a.squad = null; a.dummy = { x: t.x, z: t.z, yaw, d: t.d };
        a.warCls = 'assault'; a.warLo = classLoadout('assault'); a.inv = makeInventory(a.warLo); a.armor = makeArmor(a.warLo);
        a.ws.slot = a.inv.w[0] ? 0 : 1; a.hp = a.maxHp = 100; a.ai = null; a.deployed = true;
      }
    }
    // ボットの目で使う表（木の葉・茂み・道）を最初に作る（11-26: 前は最初に敵を見つけた時に作って、そのステップが 25〜50ms 止まった）
    if (S.m.mode !== 'range') warPrep(S, w);
    // 乗り物: 本陣のそばの道に、武器のない車
    if (mode === 'conquest' && o.vehicles !== false) spawnVehicles(S, w);
  },
  canDown() { return true; },
  think(S, w, dt, ev) { return S.m.mode === 'range' ? {} : warThink(S, w, dt, ev); },
  // 出撃の画面から（倒れている間）: 兵科・銃を変える、出撃する場所を選ぶ
  act(S, w, a, ac, ev) {
    if (ac.a === 'warClass') { if (!a.alive) setClass(S, a, ac.cls, ac.gun, ac.sec, ac.att, ac.gad, ac.mel); return true; }
    // 敵に印をつける: 狙っている向きから 5° 以内・450m 以内・見えている敵のうち一番まっすぐの1人
    if (ac.a === 'spot') { spotEnemy(S, w, a, ev, { lg: ac.lg }); return true; }
    // 要請（11-27 16:51。弾薬・衛生兵・ついて来い・ここを守れ・敵発見・ありがとう）
    if (ac.a === 'req') { request(S, w, a, ac.k, ev, spotEnemy, ac.v); return true; }
    // 置いた箱を使う（engine/usebox.js）
    if (ac.a === 'usebox') { startUse(S, w, a, ac, ev); return true; }
    if (ac.a === 'rally') { placeRally(S, w, a, ev, ac.lg); return true; }
    // 分隊長の要請（war/callin.js）: 照準の先はホストが目から決める
    if (ac.a === 'callin') { const T = CALLIN[ac.k] && !CALLIN[ac.k].build ? (a.ai && Array.isArray(ac.tgt) ? ac.tgt : aimPoint(S, w, a, eyeOf(S, a))) : null; const pl = ac.pl && typeof ac.pl === 'object' ? { x: +ac.pl.x, z: +ac.pl.z, o: ac.pl.o === 1 ? 1 : 0, yaw: Number.isFinite(+ac.pl.yaw) && ac.pl.yaw != null ? +ac.pl.yaw : undefined } : null; callIn(S, w, a, ac.k, T, ev, pl, ac.lg); return true; }
    // 乗り物（12-04）: 乗る（近くの車の空いた席。運転席が空いていれば運転席）・降りる・席を替える
    if (ac.a === 'callSeat') { if (!m0over(S)) callSeat(S,w,a,ac); return true; }
    if (ac.a === 'vehIn') { if (a.alive && !a.down && !m0over(S)) vehEnter(S, w, a, ev, { id: ac.id, seat: ac.seat, direct: ac.direct }); return true; }
    if (ac.a === 'vehOut') { if (a.veh) vehExit(S, w, a, ev); return true; }
    if (ac.a === 'vehSeat') { if (a.veh) vehSeat(S, a, ev, ac.seat, ac.swap ? ac : null); return true; }
    if (ac.a === 'vehAmmo') { if (a.veh) vehAmmo(S, a, ev); return true; }
    if (ac.a === 'warRedeploy') {
      if (!a.alive) return true;
      // 射撃場: その場で出撃の画面へ（倒されたことにはしない）
      if (S.m.mode === 'range') {
        Object.assign(a, { alive: false, dead: true, down: false, deployed: false, deployAt: null, act: null, ads: 0, adsOn: false, sprint: false });
        S.m.respawn.push({ id: a.id, at: S.t });
        ev.push({ e: 'redeploy', id: a.id });
        return true;
      }
      // 試合: ダウン中にあきらめる・メニューの再出撃（11-19 18:16）。倒れたことになり（チケットも減る）、すぐ出撃の画面へ。
      //  ダウンさせた相手・最後に撃った相手の手柄になる（killActor が lastHit を見る）
      killActor(S, a, null, ev, a.down ? 'bleed' : 'redeploy');
      ev.push({ e: 'redeploy', id: a.id });
      return true;
    }
    if (ac.a !== 'warDeploy') return false;
    if (a.alive) return true;
    // 出撃の予約をやめる（11-27。待ちの間にもう一度押した）
    if (ac.cancel) { a.deployAt = null; if (S.m.gar) dropHold(S, a.id); return true; }
    if (ac.cls) setClass(S, a, ac.cls, ac.gun, ac.sec, ac.att, ac.gad, ac.mel);
    a.deployAt = ac.at || 'hq';
    // 枠の乗り物: 出るまで 1 枠を押さえる（ほかの所を選び直したら放す）。同じ時なら、先に押した人
    if (S.m.gar) { if (typeof a.deployAt === 'string' && a.deployAt.startsWith('gar:')) holdSlot(S, a.team, a.deployAt.slice(4), a.id); else dropHold(S, a.id); }
    { const r = S.m.respawn.find(q => q.id === a.id); if (r) r.no = undefined; }
    return true;
  },
  step(S, w, dt, ev) {
    const m = S.m;
    if (m.over) return;
    if (m.spots && m.spots.length && S.t % 30 === 0) m.spots = m.spots.filter(q => q.until > S.t && S.byId[q.id] && S.byId[q.id].alive && !S.byId[q.id].down);
    stepFlags(S, w, dt, ev);
    if (S.mdrops && S.mdrops.length) { settleDrops(S, w); expireMags(S); }
    if (S.veh && S.veh.length && ((S.ammo && S.ammo.length) || (S.mines && S.mines.length))) rideDeps(S, w); // 車の上に置いた物
    if (S.ammo && S.ammo.length) stepAmmo(S, ev);
    if (S.mines && S.mines.length) stepMines(S, ev);
    if (m.mode !== 'range') stepRequests(S, w, ev);
    // ボットの分隊長: 分隊ポイントがたまり、目標の手前（35〜110m）で敵を追っていない時に集合地点を置く（2 秒ごとに調べる）
    if (m.mode !== 'range' && m.mode !== 'tdm' && S.t % Math.max(1, Math.round(2 / S.dt)) === 0) {
      for (const a of S.actors) {
        if (!a.ai || !isLead(S, a) || !a.alive || a.down || a.ai.tgt != null) continue;
        const key = rallyKey(a.team, a.squad);
        if (((m.sqp || {})[key] || 0) < RALLY.cost || (m.rallyCd && (m.rallyCd[key] || 0) > S.t)) continue;
        const g = goalOf(S, a); if (!g) continue;
        const d = Math.hypot(a.x - g.x, a.z - g.z); if (d < 35 || d > 110) continue;
        const cur = rallyOf(S, a.team, a.squad);
        if (cur && Math.hypot(cur.x - g.x, cur.z - g.z) < 150) continue;
        placeRally(S, w, a, ev);
      }
    }
    if (m.mode !== 'range' && S.t % 6 === 0) watchPlaces(S, w);
    // 出撃を予約して待っている間に、選んだ場所（ビーコン・分隊の仲間・拠点）が使えなくなった: 予約をやめて、場所を選び直してもらう
    //  （11-27 14:27「ビーコンや分隊長が破壊、死亡した場合は必ずキャンセルしてもう一度出撃地点を選ぶ」。前は出る時に本陣へ回していた）
    for (const a of S.actors) {
      if (a.pid == null || a.alive || !a.deployAt) continue;
      const why = deployLost(S, a, a.deployAt);
      if (!why) continue;
      ev.push({ e: 'deployCancel', id: a.id, why, at: a.deployAt });
      a.deployAt = null; if (m.gar) dropHold(S, a.id);
    }
    // 出撃し直す: ボットは時間が来たら、人は場所を選んでから
    for (let i = m.respawn.length - 1; i >= 0; i--) {
      const r = m.respawn[i]; if (S.t < r.at) continue;
      const a = S.byId[r.id]; if (!a || !a.dead) { m.respawn.splice(i, 1); continue; }
      if (m.mode === 'conquest' && m.tickets[a.team] <= 0) continue;
      if (a.pid != null && !a.deployAt) continue;
      // 出る所: 人は選んだ場所。ボットは出たい順に、安全な所がある最初の場所（なければ本陣）
      const L = a.pid != null ? [a.deployAt] : botPlaces(S, a), k = (m.spawnN || 0) + 1;
      let at = null, p = null;
      let full = false;
      for (const q of L) {
        // 枠の乗り物: 置き場が全部ふさがっていたら、人は空くまで待つ。ボットは次の場所へ
        if (typeof q === 'string' && q.startsWith('gar:')) { const g = freeSlot(S, a.team, q.slice(4), a.id); if (g && slotSpot(S, w, a.team, g)) { at = q; break; } if (a.pid != null) { full = true; break; } continue; }
        if (a.pid == null && typeof q === 'string' && q.startsWith('veh:') && !vehSpawnOK(S, a.team, vehById(S, +q.slice(4)))) continue;
        if (typeof q !== 'string' || !(q === 'rally' || q.startsWith('sq:') || (m.mode === 'conquest' && m.flags.some(f => f.id === q)))) { at = q; break; } // 本陣・乗り物・狭いモードの自陣
        p = placeOf(S, w, a, q, k); if (p) { at = q; break; }
      }
      if (full) { r.at = S.t + 6; continue; }
      if (at == null) { // 人の選んだ場所に、安全な所がない: 1 秒は待ち、だめなら予約をやめて選び直してもらう
        r.no = r.no ?? S.t; { const key = placeKey(a, a.deployAt); (m.unsafe || (m.unsafe = {}))[key] = S.t; (m.safeN || (m.safeN = {}))[key] = -NG_N; }
        if ((S.t - r.no) * S.dt < 1) { r.at = S.t + 6; continue; }
        r.no = undefined; ev.push({ e: 'deployCancel', id: a.id, why: 'unsafe', at: a.deployAt }); a.deployAt = null; continue;
      }
      m.respawn.splice(i, 1);
      redeploy(S, w, a, at, ev, p);
      ev.push({ e: 'respawn', id: a.id, at });
    }
    if (m.mode === 'range' && S.t % 30 === 0) refill(S);
    // 範囲の外と、敵の本陣（war/base.js）: 10秒で死ぬ（戻れば消える）
    for (const a of S.actors) {
      if (!a.alive) continue;
      if (inArea(S, a.x, a.z) && !foeBase(S, a.team, a.x, a.z)) { if (a.oob) { a.oob = 0; if (a.pid != null) ev.push({ e: 'oob', id: a.id, t: 0 }); } continue; }
      const was = a.oob || 0;
      a.oob = was + dt;
      if (a.pid != null && Math.floor(was) !== Math.floor(a.oob)) ev.push({ e: 'oob', id: a.id, t: OUT_LIMIT - Math.floor(a.oob) });
      if (a.oob >= OUT_LIMIT) { a.oob = 0; a.lastHit = null; killActor(S, a, null, ev, 'oob', foeBase(S, a.team, a.x, a.z) ? 'base' : ''); }
    }
    // 勝ち負け
    if (m.mode === 'conquest') {
      // 両軍が同じこまで 0 になったら引き分け（前はチーム 0 から順に調べていて、必ずチーム 1 の勝ちになった）
      const [z0, z1] = m.tickets.map(v => v <= 0);
      if (z0 || z1) finish(S, ev, z0 && z1 ? -1 : z0 ? 1 : 0, 'tickets');
      // 時間切れ: 残りの多い側の勝ち。画面の数字（小数は切り上げ）が同じなら引き分け
      else if (m.timeLimit && (S.t - m.startT) * S.dt >= m.timeLimit) { const [a, b] = m.tickets.map(v => Math.ceil(v)); finish(S, ev, a === b ? -1 : a > b ? 0 : 1, 'time'); }
      return;
    }
    if (m.mode === 'range') return;
    const s = m.score;
    if (s[0] >= m.limit || s[1] >= m.limit) { finish(S, ev, s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1, 'score'); return; }
    if (m.timeLimit && (S.t - m.startT) * S.dt >= m.timeLimit) finish(S, ev, s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1, 'time');
  },
  onEvents(S, w, evs) {
    const m = S.m;
    const n0 = evs.length;
    for (let i = 0; i < n0; i++) {
      const e = evs[i];
      const at = attackerOf(e); if (at != null) endProt(S, S.byId[at]); // 攻撃したら、出撃した直後の保護は終わる
      // 双眼鏡の印（射撃場でも）
      if (e.e === 'binocSpot') { const a = S.byId[e.id]; if (a && !m.over) spotEnemy(S, w, a, evs, { range: 800, deg: 2.5 }); continue; }
      if (m.mode === 'range' || m.over) { if (e.e === 'kill' && m.scd) delete m.scd[e.id]; if (e.e !== 'kill') continue; }
      else if (e.e === 'down') { const v = S.byId[e.id]; if (v) creditKill(S, v, S.byId[e.by], e.part, evs, e.kind); continue; }
      else if (e.e === 'healPts') { award(S, S.byId[e.id], 10, 'heal', evs, { v: e.v }); continue; }
      else if (e.e === 'supplyPts') { award(S, S.byId[e.id], AMMOBOX.pts, 'resupply', evs, { v: e.v }); continue; }
      else if (e.e === 'repairPts') { award(S, S.byId[e.id], 10, 'repair', evs, { veh: e.v }); continue; }
      else if (e.e === 'revive') { const v = S.byId[e.id], b = S.byId[e.by]; if (m.scd) delete m.scd[e.id]; if (b && v && b !== v) award(S, b, PTS.revive, 'revive', evs, { v: v.id }); continue; }
      if (e.e !== 'kill') continue;
      const v = S.byId[e.id], k = S.byId[e.by];
      if (!v) continue;
      if (m.mode !== 'range' && !m.over) creditKill(S, v, k, e.part, evs, e.kind);
      if (m.scd) delete m.scd[v.id];
      v.stats.d++;
      if (k && k.team !== v.team) { k.stats.k++; if (m.mode === 'tdm' && !m.over) m.score[k.team]++; }
      for (const as of e.as || []) { const x = S.byId[as]; if (x && x.team !== v.team) x.stats.a++; }
      v.deployAt = null;
      m.respawn.push({ id: v.id, at: S.t + Math.round(respawnT(m) / S.dt) });
    }
  },
};
