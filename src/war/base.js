// 本陣の区域と、出撃した直後の保護（第4段階 作業6.9。調べた物と数字の理由は STAGE4-RESEARCH-6.9.md）
//  ・区域は本陣から r m の円 1 つ。敵は入れない: 範囲の外と同じ扱い（10 秒で死ぬ）。入っている間は、撃つ・投げる・置く・起爆・要請・敵の車に乗ることができない
//  ・本陣で出撃した人と、本陣に置いてある乗り物は、区域を出るまで守られる（敵の攻撃で傷つかない・壊れない・奪われない）。守られている間は攻撃できない
//    （12-24 11:25: 撃つ・車の武器・投げ物・起爆・体当たり。撃ちたければ区域を出る。1 発目だけ無敵で撃てる形をなくした）
//  ・人が乗ったまま STILL_T 秒動かない車は、区域の中でも保護が終わる（乗っている人も）
//  ・拠点・分隊の仲間・ビーコン・乗り物から出た人は、出てから SPAWN_PROT 秒か、攻撃しようとするまで守られる（当たりの判定より前に終わる）
//  ・終わった保護は戻らない（区域に戻っても、攻撃をやめても）
//  ・区域の外 keep m までは、敵は地雷・C4・ビーコン・建てる物を置けず、爆撃も狙えない（出口に仕掛けて待てないように）
//  敵が入れない線と守られる線は同じ: 間に敵が立てると、守られた人は撃てないのに、区域を出た所を後ろから撃たれる
//  規則の入り切り: S.rules.guard === false なら、区域も保護もない（味方撃ち ff・ダウン dbno と同じ、試合を作る時の規則）
//  人: spawnProt = 守られている残りの秒（0 で終わり）・hqProt = 1 の間は本陣の保護（秒は減らない）。乗り物: prot = 1 の間は守られる
export const BASE = { small: { r: 40, keep: 15 }, medium: { r: 130, keep: 30 }, large: { r: 150, keep: 30 } };
export const SPAWN_PROT = 3;
export const STILL_T = 60, STILL_D = 10; // 乗ったまま、この秒のあいだ、この m より動かなければ保護が終わる

// 区域があるのはコンクエストだけ（ドミネーション・TDM に本陣はない）
export const zoneOf = (S) => S.m && S.m.mode === 'conquest' && S.m.hq && S.rules.guard !== false ? BASE[S.m.size] || null : null;
const near = (S, t, x, z, r) => { const h = S.m.hq[t], dx = x - h[0], dz = z - h[1]; return dx * dx + dz * dz < r * r; };
// (x, z) は、チーム team にとって入れない敵の本陣か
export function foeBase(S, team, x, z, gap = 0) { const B = team === 0 || team === 1 ? zoneOf(S) : null; return !!B && near(S, 1 - team, x, z, B.r + gap); }
// 自分の本陣の、守られる区域の中か
export function ownBase(S, team, x, z) { const B = team === 0 || team === 1 ? zoneOf(S) : null; return !!B && near(S, team, x, z, B.r); }
// 自分の本陣の円の中か（保護を切った試合でも同じ。空の車を枠へ戻すのに使う）
export function homeArea(S, team, x, z) { const B = S.m && S.m.mode === 'conquest' && (team === 0 || team === 1) ? BASE[S.m.size] : null; return !!B && near(S, team, x, z, B.r); }
// チーム team が、仕掛け（地雷・C4・ビーコン・建てる物）を置けず、爆撃も狙えない所か: 敵の本陣と、その外 keep m まで
export const keepOut = (S, team, x, z) => { const B = zoneOf(S); return !!B && foeBase(S, team, x, z, B.keep); };

// 出撃した（試合の始めも）: 本陣の区域の中なら、離れるまで。ほかは秒で
export function startProt(S, a) { a.spawnProt = S.rules.guard === false ? 0 : S.m.mode === 'range' ? 2 : SPAWN_PROT; a.hqProt = ownBase(S, a.team, a.x, a.z) ? 1 : 0; } // 射撃場は前のまま
// 毎こま（status.js）: 本陣の保護の間は秒を減らさない。区域を出たら、そこで終わる
export function holdProt(S, a) {
  if (!a.hqProt) return false;
  if (a.spawnProt > 0 && ownBase(S, a.team, a.x, a.z)) return true;
  a.hqProt = 0; a.spawnProt = 0; return false;
}
// 保護を終わらせる。車に乗っていたら、その車の保護も
export function endProt(S, a) {
  if (!a) return;
  if (a.spawnProt > 0) a.spawnProt = 0;
  a.hqProt = 0;
  if (a.veh && S.veh) for (const v of S.veh) if (v.id === a.veh.id) v.prot = 0;
}
// 人の乗った車が動いているか（毎こま。vehicles.js）: STILL_T 秒のあいだ STILL_D m より動かなければ、車と乗っている人の保護が終わる
export function stillProt(S, v) {
  if (!v.prot || v.seats.every(q => q == null)) { v.anc = null; return; }
  if (!v.anc || Math.hypot(v.x - v.anc[0], v.z - v.anc[1]) > STILL_D) { v.anc = [v.x, v.z, S.t]; return; }
  if ((S.t - v.anc[2]) * S.dt < STILL_T) return;
  v.prot = 0; v.anc = null;
  for (const q of v.seats) if (q != null) endProt(S, S.byId[q]);
}

// ---- 守られている間は攻撃できない
const vehOf = (S, a) => { if (a.veh && S.veh) for (const v of S.veh) if (v.id === a.veh.id) return v; return null; };
// 本陣の保護の中か（守られている車に乗っている人も）
export function held(S, a) { if (a.hqProt && a.spawnProt > 0) return true; const v = vehOf(S, a); return !!(v && v.prot); }
// 手に持っている物の引き金が攻撃になるか。煙・手当て・弾薬箱・双眼鏡・修理は攻撃ではない
const CALM = new Set(['smoke', 'bandage', 'medkit', 'aidkit', 'ammobig', 'ammosmall', 'binoc', 'repair']);
const armed = (a) => !(a.ws && a.ws.slot === 2 && CALM.has(a.ws.gear));
const ATK = new Set(['melee', 'c4det', 'det']);
const atkAct = (ac) => ATK.has(ac.a) || (ac.a === 'callin' && ac.k === 'bomb');
// 本陣の保護の間: 攻撃の引き金と動作を入力から外す（動く・見る・構える・手当て・箱を置く・煙・車の運転はそのまま）。押し始めに 'locked' を知らせる
export function holdFire(S, a, inp, ev) {
  if (!held(S, a)) { if (a.tryF) a.tryF = false; return inp; }
  const cut = !!inp.fire && armed(a), act = inp.act && inp.act.some(atkAct) ? inp.act.filter(ac => !atkAct(ac)) : inp.act;
  if ((cut && !a.tryF) || act !== inp.act) ev.push({ e: 'locked', id: a.id });
  a.tryF = cut;
  return cut || act !== inp.act ? { ...inp, fire: cut ? false : inp.fire, act } : inp;
}
// 今、撃つボタンが効かないか（画面でボタンを薄くする）
export const cantFire = (S, a) => foeBase(S, a.team, a.x, a.z) || (armed(a) && held(S, a));
// 3 秒の保護の間に攻撃しようとした: 弾・爆発・近接の判定より前に、保護を終わらせる
export function openFire(S, a, inp) {
  if (!(a.spawnProt > 0) || a.hqProt) return;
  const st = a.ws && a.ws.st;
  if ((inp.fire && armed(a) && (a.veh || st === 'ready' || st === 'gear')) || (inp.act && inp.act.some(atkAct))) endProt(S, a);
}
// 攻撃に入る出来事と、した人（openFire で見落とした攻撃があっても、出た時に保護を終わらせる）。煙・包帯・医療キット・弾薬箱・双眼鏡・無線は入らない
export function attackerOf(e) {
  switch (e.e) {
    case 'shot': case 'launch': case 'melee': return e.id;
    case 'throw': return e.type === 'smoke' ? null : e.id;
    case 'c4': return e.k === 'det' || e.k === 'throw' ? e.id : null;
    case 'mine': return e.k === 'place' ? e.by : null;
    case 'tk': return e.ph === 'start' ? e.id : null;
    case 'hammer': return e.k === 'body' ? e.id : null;
    case 'runOver': return e.by;
    case 'callin': return e.k === 'call' && e.what === 'bomb' ? e.by : null;
  }
  return null;
}
// 敵の攻撃から守られているか。落下・溺れ・火・失血・自分の車をぶつけた傷は守らない
const OWN_FAULT = new Set(['fall', 'drown', 'fire', 'bleed', 'oob', 'redeploy', 'crash', 'land']);
export const guarded = (S, a, by, kind) => !!S.war && a.spawnProt > 0 && !(by && by.team === a.team) && !OWN_FAULT.has(kind);
// 守られている相手に当てた（撃った人の画面の印だけに使う。1 人へ 0.1 秒に 1 回）
export function blockedHit(S, a, by, ev) { if (by && ev && !(S.t - (a._protT ?? -99) < 6)) { a._protT = S.t; ev.push({ e: 'prot', id: a.id, by: by.id }); } }

// 敵の本陣に入っている間の入力: 引き金（撃つ・投げる・置く）と構え・近接・起爆・要請・敵の車に乗ることを外す。移動・見回し・包帯・持ち替え・降りるはそのまま
const LOCK = new Set(['melee', 'c4det', 'det', 'rally', 'callin']);
export function lockInput(S, a, inp) {
  const act = inp.act ? inp.act.filter(ac => !LOCK.has(ac.a) && !(ac.a === 'vehIn' && !(S.veh || []).some(v => v.id === ac.id && v.team === a.team))) : inp.act;
  return { ...inp, fire: false, ads: false, act };
}
