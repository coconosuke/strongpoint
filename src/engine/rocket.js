// RPG にロケットを込める動きの進み（0.1.161）: 一人称（viewmodel.js）・三人称（pose.js）・音（game.js）が、同じ物を見る。決まりは weapon.js の loadRocket
//  u: 込める時間の 0〜1。k 筒を下ろして先を左手の前へ向けた割合・h 左手の行き先（0 前の握り → 1 腰の後ろの袋 → 2 筒の先）・b 左手を前の握りへ戻した割合・
//  on 弾頭が左手にある・off 弾頭が、奥まで入った所からどれだけ前にあるか（m）・r 回して止めた割合
export const RLOAD = { off: 0.26, grip: 0.49, x: -0.042, grab: 0.2, mouth: 0.52, seat: 0.76, turn: 0.84 }; // grip・x: 左手が支える所（弾頭の太い所の真ん中。筒の座標の前後と左右 m）
export function rocketAt(u, o = {}) {
  const e = (a, b) => { const t = Math.max(0, Math.min(1, (u - a) / (b - a))); return t * t * (3 - 2 * t); }, R = RLOAD;
  o.k = e(0, 0.14) * (1 - e(0.86, 1)); o.h = e(0.02, 0.16) + e(0.26, 0.48); o.b = e(0.85, 0.97); o.on = u > R.grab && u < 0.85;
  o.off = R.off * (1 - e(R.mouth, R.seat)); o.r = e(R.seat + 0.01, R.turn); return o;
}
