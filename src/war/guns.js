// 大規模戦の銃の効き方
// 体力 100。頭の倍率: SMG・拳銃 1.2（重い拳銃は 1.5）、狙撃 1.9、ほか 1.5。手足 0.75（独自）。
// 距離の減衰: 連射の速い銃ほど早く落ちる。DMR はほとんど落ちず、狙撃は遠いほど上がる。
import { WEAPONS } from '../engine/data/weapons.js';

const CAL = { '556': 30, '545': 31, '762x39': 34, '762x51': 40, '9mm': 27, '46': 25, '45': 33, '57': 24, '9x18': 24, '32': 21, '357': 48, '50ae': 70, '12g': 13, saw: 13 };
// 1 発の威力は口径の値に、銃口の速さ（銃身の長さ）の差を少し足す: 同じ口径の標準の速さ VREF との比の平方根（0.88〜1.1 倍）。
//  銃座の 12.7mm は 60（2 発で倒れる）・ボルトアクションの狙撃銃は 65（胴 2 発・頭 1 発）
const VREF = { '556': 880, '545': 880, '762x39': 715, '762x51': 820, '9mm': 380, '46': 720, '45': 270, '57': 715, '9x18': 315, '32': 300, '357': 440, '50ae': 470, '12g': 400, saw: 400 };
const RPM_REF = { rifle: 750, smg: 800, pistol: 900 };
function dmgOf(W) {
  if (W.mount) return 60;
  if (W.cat === 'sniper') return 65;
  const c = CAL[W.cal] ?? 28, v = W.vel && VREF[W.cal] ? Math.max(0.88, Math.min(1.1, Math.sqrt(W.vel / VREF[W.cal]))) : 1;
  // 連射の速さで釣り合わせる（速く撃てる銃ほど 1 発を少し軽く。倒すまでの時間を種類の中でそろえる）: 種類ごとの標準の毎分 RPM_REF との比の 0.35 乗（0.78〜1.12 倍）
  const ref = RPM_REF[W.cat], auto = (W.modes || []).includes('auto');
  const f = ref && auto && W.rpm ? Math.max(0.78, Math.min(1.12, Math.pow(ref / W.rpm, 0.35))) : 1;
  return Math.round(c * v * f);
}
const cache = new Map();
export function warGun(id) {
  let g = cache.get(id);
  if (g) return g;
  const W = WEAPONS[id] || {};
  const dmg = dmgOf(W);
  let f0 = 45, f1 = 150, fm = 0.7, head = 1.5, gain = 0;
  if (W.cat === 'smg') { f0 = 25; f1 = 75; fm = 0.6; head = 1.2; }
  else if (W.cat === 'pistol') { f0 = 15; f1 = 50; fm = 0.55; head = W.cal === '50ae' || W.cal === '357' ? 1.5 : 1.2; }
  else if (W.cat === 'shotgun') { f0 = 10; f1 = 40; fm = 0.3; }
  // 銃座の 12.7mm（12-04）: 2 発で倒れる（60）。遠くでもあまり弱まらない（推測）。頭はどの距離・どの兵科でも 1 発（60 × 2.5 × 0.85 = 127.5。体力がいちばん多い援護が 125）
  else if (W.mount) { f0 = 250; f1 = 900; fm = 0.85; head = 2.5; }
  else if (W.cat === 'sniper') { f0 = 1e9; f1 = 1e9; fm = 1; head = 1.95; gain = 0.54; } // 頭はどの兵科でも 1 発（65 × 1.95 = 126.75）
  else if (W.cat === 'rifle') {
    const semiOnly = (W.modes || []).length && !(W.modes || []).includes('auto');
    if (semiOnly) { f0 = 120; f1 = 400; fm = 0.9; }                 // DMR
    else if (W.cal === '762x51') { f0 = 70; f1 = 200; fm = 0.8; }   // バトルライフル
  }
  g = { dmg, f0, f1, fm, head, gain };
  cache.set(id, g);
  return g;
}
// 距離の倍率
export function warFall(g, dist) {
  if (g.gain) return 1 + g.gain * Math.min(1, dist / 800);
  if (dist <= g.f0) return 1;
  if (dist >= g.f1) return g.fm;
  return 1 - (1 - g.fm) * (dist - g.f0) / (g.f1 - g.f0);
}
