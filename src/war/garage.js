// 乗り物の枠（第4段階 作業6.10。調べた物と数字の理由は STAGE4-RESEARCH-6.10.md）
//  ・大きさ（人数）と側ごとに、種類と台数の枠を持つ（S.m.gar[側]）。選ばれていない乗り物は、どこにもない
//  ・出撃の画面で種類を選ぶと、出るまで 1 枠を押さえる。出る時に、本陣の決まった置き場へ、乗り物と乗る人がいっしょに出る（vehicles.js の takeVeh）
//  ・壊れた・奪われた・放置で消えた時から、種類ごとの待ち時間。待ちは出撃の画面に出る
//  ・奪った車は、奪った側の同じ種類の空いた枠に入る。空いた枠がなければ、元の側は待ちが過ぎても、その車が消えるまで次を出せない。
//    奪った側の枠があとで空いたら、奪った車がそこへ入る。どちらでも、台数は両軍の枠の合計より増えない
//    ただし、乗ったまま隠されて出せないままにならないよう、待ち時間 + LENT_T 秒で出せるようになる
//  枠 { k 種類, type 車, p 置き場の番号, at 選べるようになる時刻（こま）, by 押さえている人, v この枠を使っている車, owe 消えるのを待っている車, cap 待つのをやめる時刻 }
const LENT_T = 180;
export const garList = (S, t) => (S.m && S.m.gar && S.m.gar[t]) || [];
export const newSlot = (S, k, type, p) => ({ k, type, p, at: S.t, by: null, v: null, owe: null, cap: 0 });

// 枠の様子: ok 選べる / held だれかが押さえた / out 出ている / lent 奪われた車がまだある / wait 待ち時間
export function slotState(S, g, id = null) {
  if (g.v != null) return 'out';
  if (g.by != null && g.by !== id) return 'held';
  if (S.t < g.at) return 'wait';
  return g.owe != null && S.t < g.cap ? 'lent' : 'ok';
}
// 種類 k の、今すぐ出せる枠（自分が押さえている枠が先。次に、いちばん長く空いている枠。ボットが待つ秒は、この枠で数える）
export function freeSlot(S, t, k, id = null) {
  let b = null;
  for (const g of garList(S, t)) { if (g.k !== k || slotState(S, g, id) !== 'ok') continue; if (id != null && g.by === id) return g; if (!b || freeFor(S, g) > freeFor(S, b)) b = g; }
  return b;
}
// 出撃の画面の 1 枚分: 使える台数 n・全部の台数 all・いちばん短い待ち（秒。待っている枠がなければ null）
export function kindView(S, t, k, id = null) {
  let n = 0, all = 0, w = null;
  for (const g of garList(S, t)) { if (g.k !== k) continue; all++; const s = slotState(S, g, id); if (s === 'ok') n++; else if (s === 'wait') { const q = Math.ceil((g.at - S.t) * S.dt); if (w == null || q < w) w = q; } }
  return { n, all, wait: w };
}
// 選べるようになってからの秒（ボットは、人が選ぶ間を残してから選ぶ）
export const freeFor = (S, g) => (S.t - (g.owe != null ? Math.max(g.at, g.cap) : g.at)) * S.dt;

// 押さえる・放す（1 人 1 枠）
export function dropHold(S, id) { for (let t = 0; t < 2; t++) for (const g of garList(S, t)) if (g.by === id) g.by = null; }
export function holdSlot(S, t, k, id) { const g = freeSlot(S, t, k, id); dropHold(S, id); if (g) g.by = id; return g; }

const usedBy = (S, id) => { for (let t = 0; t < 2; t++) for (const g of garList(S, t)) if (g.v === id) return g; return null; };
const start = (S, g, sec) => { g.v = null; g.by = null; g.at = S.t + Math.round(sec / S.dt); };
// 枠を持たない奪った車（同じ側・同じ種類）があれば、空いた枠へ入れる。元の側の枠は、その車を待たなくてよくなる
function fill(S, t, g, kindOf) {
  for (const v of S.veh || []) {
    if (v.dead || v.team !== t || kindOf(v) !== g.k || usedBy(S, v.id)) continue;
    g.v = v.id; clearOwe(S, v.id); return;
  }
}
const clearOwe = (S, id) => { for (let t = 0; t < 2; t++) for (const g of garList(S, t)) if (g.owe === id) { g.owe = null; g.at = Math.max(g.at, S.t); } };
// 車がなくなった（壊れた・放置で消えた）: 使っていた枠は sec 秒の待ちに入る
export function slotLeave(S, v, sec, kindOf) {
  const g = usedBy(S, v.id); clearOwe(S, v.id);
  if (!g) return;
  start(S, g, sec); fill(S, S.m.gar[0].includes(g) ? 0 : 1, g, kindOf);
}
// 車が側 to の物になった（奪った・取り返した）。sec: その種類の待ち時間
export function slotMove(S, v, to, sec, kindOf) {
  if (!S.m || !S.m.gar) return;
  const k = kindOf(v), g0 = usedBy(S, v.id), L = garList(S, to);
  if (g0) start(S, g0, sec);
  const g1 = L.find(g => g.owe === v.id) || L.find(g => g.k === k && g.v == null && g.by == null);
  clearOwe(S, v.id);
  if (g1) g1.v = v.id;
  else if (g0) { g0.owe = v.id; g0.cap = S.t + Math.round((sec + LENT_T) / S.dt); }
  if (g0) fill(S, 1 - to, g0, kindOf);
}
