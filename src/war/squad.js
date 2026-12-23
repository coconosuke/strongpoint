// 分隊長の役職（第4段階から。兵科ではない）
// 分隊ごとに { id: 人物の番号（誰もいなければ -1）, gen: 世代 } を 1 つだけ、S.m.lead['チーム:分隊'] に持つ。
//  - 始めは分隊の 1 人目。その人が分隊から抜けた時だけ、次の番号の人へ移る（最後の番号の次は先頭へ戻る）。
//    倒れた・死んだ・出撃を待っている・兵科を変えた時は移さない。次の人が倒れていても飛ばさない
//  - 移るたびに世代を進める。前の担当者が出した要請が通信で遅れて届いても、世代が違うので断れる（leadAct）
//  - 目標の指定・ビーコン・要請と、双眼鏡は、役職に付く（偵察は兵科で双眼鏡を持つので、偵察が分隊長でも 1 個）
// 隊内の番号（sqIdx）は、名前・並び・ボットの行動の分担に使う。権限の判定には使わない
import { CLASSES } from './classes.js';
import { switchTo } from '../engine/weapon.js';

export const leadKey = (a) => a.team + ':' + a.squad;
export function setLead(S, a) { (S.m.lead || (S.m.lead = {}))[leadKey(a)] = { id: a.id, gen: 1 }; }
const roleOf = (S, a) => a && a.squad != null && S.m && S.m.lead ? S.m.lead[leadKey(a)] || null : null;
export function isLead(S, a) { const L = roleOf(S, a); return !!L && L.id === a.id; }
export function leadOf(S, team, sq) { const L = S.m && S.m.lead && S.m.lead[team + ':' + sq]; return L && L.id >= 0 ? S.byId[L.id] || null : null; }
export function leadGen(S, a) { const L = roleOf(S, a); return L ? L.gen : 0; }
// 要請・ビーコン・目標の指定を受けてよいか。lg: 出した時の世代（なければ見ない）
export function leadAct(S, a, lg) { return isLead(S, a) && (lg == null || lg === leadGen(S, a)); }

// 役職の双眼鏡を装備の一覧（兵科と銃から作った物）に足す
export function leadLo(S, a, lo) {
  if (isLead(S, a) && !lo.gear.some(g => g[0] === 'binoc')) lo.gear.push(['binoc', 1]);
  return lo;
}
// 今の役職に合わせて、持っている物を直す（役職が移った時）。使っていた双眼鏡がなくなる時は銃に戻す
function fixGear(S, a, ev) {
  const cls = (CLASSES[a.warCls] || CLASSES.assault).gear.some(g => g[0] === 'binoc'), want = cls || isLead(S, a);
  if (a.warLo && a.warLo.gear) {
    if (want) leadLo(S, a, a.warLo); else a.warLo.gear = a.warLo.gear.filter(g => g[0] !== 'binoc');
  }
  if (!a.inv) return;
  const has = a.inv.gear.some(g => g.id === 'binoc');
  if (want && !has) a.inv.gear.push({ id: 'binoc', n: 1, n0: 1 });
  if (!want && has) {
    a.inv.gear = a.inv.gear.filter(g => g.id !== 'binoc');
    if (a.ws.slot === 2 && a.ws.gear === 'binoc') { a.adsOn = false; switchTo(S, a, a.inv.w[a.ws.prev ?? 0] ? a.ws.prev ?? 0 : a.inv.w[0] ? 0 : 1, ev); }
  }
}
// 分隊から抜けた（通信が切れた・部屋を出た）。役職を持っていれば、次の人へ移す。戻り値: 新しい分隊長（移らなければ null）
export function leaveSquad(S, a, ev) {
  a.left = true;
  const L = roleOf(S, a); if (!L || L.id !== a.id) return null;
  const mem = S.actors.filter(b => b !== a && !b.left && b.team === a.team && b.squad === a.squad).sort((p, q) => p.sqIdx - q.sqIdx);
  const next = mem.find(b => b.sqIdx > a.sqIdx) || mem[0] || null, key = leadKey(a);
  L.id = next ? next.id : -1; L.gen++;
  // 前の分隊長が決めた目標は、次がボットなら解く（ボットの分隊は自分で目標を選ぶ）
  if (S.m.sqOrder && S.m.sqOrder[key] && (!next || next.ai)) delete S.m.sqOrder[key];
  fixGear(S, a, ev); if (next) fixGear(S, next, ev);
  if (ev) ev.push({ e: 'lead', team: a.team, sq: a.squad, id: L.id, gen: L.gen });
  return next;
}
