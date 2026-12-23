// 装備の一覧の小さな絵（12-11 03:25「武器もその他装備、アタッチメント全て名前＋アイコンの一覧で表示してその中から直感的に選べるように」）
//  どれもこの作品の形（線と面で組んだ横向きの影絵）。色は currentColor（選んだ物は CSS でカーキに）
//  銃: 横 64 × 縦 24。銃口が右。長さは実物の全長に合わせる（拳銃は大きめに描く）
//  付属品・道具: 24 × 24
import { ICONS } from './hudlayout.js';
import { WEAPONS } from '../engine/data/weapons.js';

const f = (n) => Math.round(n * 10) / 10;
const R = (x, y, w, h) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`;
const P = (...pts) => 'M' + pts.map(([x, y]) => f(x) + ' ' + f(y)).join('L') + 'z';
const svg = (vb, body) => `<svg viewBox="${vb}" aria-hidden="true">${body}</svg>`;
const fill = (d) => `<path d="${d}" fill="currentColor"/>`;
const line = (d, w = 1.6) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

// ---- 銃
// 長い銃の部品の型（model と mdl から）: 銃床・弾倉・前の覆い・ブルパップ
function longParts(W) {
  const m = W.model, d = W.mdl || {};
  const o = { stock: 'crane', mag: 'str', bp: false, hg: 0.3, tube: false, bipod: false, scope: false, wood: false, carry: false, top: false, helix: false, dbl: false, sd: false };
  if (m === 'ak') { o.mag = d.saiga ? 'box' : d.rpk ? 'curveL' : d.bizon ? 'none' : 'curve'; o.stock = d.fold ? 'fold' : 'wood'; o.helix = !!d.bizon; if (d.bizon) o.stock = 'fold'; }
  if (m === 'g36') { o.stock = 'fold'; o.carry = true; }
  if (m === 'scar' || m === 'fal' || m === 'g3') o.stock = m === 'g3' ? 'fixed' : 'crane';
  if (m === 'aug' || m === 'tavor' || m === 'ksg') o.bp = true;
  if (m === 'bolt') { o.scope = true; o.stock = 'fixed'; o.mag = 'small'; o.hg = 0.42; }
  if (m === 'sks' || m === 'mini14') { o.wood = true; o.stock = 'wood'; o.mag = m === 'sks' ? 'none' : 'small'; o.hg = 0.36; }
  if (m === 'm249') { o.mag = 'boxL'; o.bipod = true; o.stock = 'fixed'; o.carry = true; }
  if (d.rpk) o.bipod = true;
  if (W.cat === 'shotgun' || W.cat === 'less') { o.mag = m === 'ak' ? 'box' : 'none'; o.tube = m !== 'ak' && m !== 'pepper'; o.stock = d.spas ? 'fold' : m === 'pepper' ? 'crane' : 'fixed'; if (m === 'pepper') o.mag = 'hopper'; }
  if (m === 'sawedoff') { o.dbl = true; o.stock = 'stub'; o.mag = 'none'; o.tube = false; o.hg = 0.25; }
  if (W.cat === 'smg') {
    o.hg = 0.2;
    if (m === 'mp5') { o.stock = d.k ? 'none' : 'fold'; o.mag = 'curve'; o.sd = !!d.sd; }
    if (m === 'ump' || m === 'mpx' || m === 'evo' || m === 'mp9') { o.stock = 'fold'; o.mag = m === 'evo' ? 'curve' : 'str'; }
    if (m === 'mp7' || m === 'uzi' || m === 'mac10' || m === 'tec9') { o.mag = 'grip'; o.stock = m === 'tec9' || m === 'mac10' ? 'none' : 'fold'; }
    if (m === 'vector') { o.mag = 'str'; o.stock = 'fold'; o.vec = true; }
    if (m === 'skorpion') { o.mag = 'curveF'; o.stock = 'fold'; }
    if (m === 'p90') { o.bp = true; o.top = true; o.mag = 'none'; }
  }
  return o;
}
function longGun(W) {
  const o = longParts(W);
  const Lp = Math.max(30, Math.min(60, (W.len || 0.8) / 1.1 * 60)), x0 = (64 - Lp) / 2, x1 = x0 + Lp;
  const p = [];
  const yT = 8, yB = 13; // 機関部の上と下
  if (o.bp) {
    // ブルパップ: 銃床から機関部が一体。握りは前、弾倉は握りの後ろ
    const gx = x0 + Lp * 0.5;
    p.push(P([x0, yT + 1], [x0 + 2, yT], [gx + Lp * 0.22, yT], [gx + Lp * 0.22, yB], [x0 + 1.5, yB + 3.5], [x0, yB + 3.5]));
    p.push(P([gx, yB], [gx + 4, yB], [gx + 2.5, yB + 7], [gx - 1, yB + 7]));
    if (o.top) p.push(R(x0 + Lp * 0.2, yT - 2.5, Lp * 0.5, 2.5)); // 上に寝かせた弾倉
    else if (W.model === 'ksg') { p.push(R(gx + Lp * 0.22, yT + 3, x1 - gx - Lp * 0.22 - 3, 2.6)); p.push(R(gx + Lp * 0.2, yB - 0.5, x1 - gx - Lp * 0.2 - 6, 2.4)); }
    else p.push(P([gx - Lp * 0.2, yB], [gx - Lp * 0.2 + 4.2, yB], [gx - Lp * 0.2 + 5, yB + 7.5], [gx - Lp * 0.2 + 0.8, yB + 7.5]));
    p.push(R(gx + Lp * 0.22, yT + 1.5, x1 - gx - Lp * 0.22, 2)); // 銃身
    p.push(R(gx - 2, yT - 1.6, Lp * 0.18, 1.6)); // 上の台
    return p.map(fill).join('');
  }
  // 銃床
  const Ls = o.stock === 'none' ? 0 : o.stock === 'stub' ? Lp * 0.12 : Lp * 0.24, xr = x0 + Ls;
  if (o.stock === 'crane') p.push(P([x0, yT], [x0 + 2, yT], [xr, yT + 1], [xr, yB - 1], [x0 + 2.5, yB + 1], [x0 + 2.5, yB + 3.5], [x0, yB + 3.5]));
  else if (o.stock === 'fixed') p.push(P([x0, yT - 0.5], [xr, yT + 0.5], [xr, yB - 0.5], [x0 + 3, yB + 4], [x0, yB + 4]));
  else if (o.stock === 'wood') p.push(P([x0, yT], [xr, yT + 1], [xr, yB], [x0 + 2, yB + 4.5], [x0, yB + 4.5]));
  else if (o.stock === 'fold') p.push(line(`M${f(xr)} ${yT + 1}L${f(x0)} ${yT + 1}L${f(x0)} ${yB + 2.5}L${f(xr)} ${yB - 1}`, 1.5));
  else if (o.stock === 'stub') p.push(P([x0, yT + 1], [xr, yT + 1], [xr, yB], [x0 + 2, yB + 3], [x0, yB + 3]));
  // 機関部
  const Lr = Lp * (W.cat === 'smg' ? 0.34 : 0.27), xh = xr + Lr;
  p.push(R(xr, yT, Lr, yB - yT));
  // 握り
  const gx = xr + (o.stock === 'none' ? 4 : 2.5);
  if (!o.dbl || true) p.push(P([gx, yB], [gx + 4, yB], [gx + 2.2, yB + 7], [gx - 1.4, yB + 7]));
  // 弾倉
  const mx = xr + Lr * 0.62;
  if (o.mag === 'str') p.push(o.vec ? P([mx - 2, yB], [mx + 2, yB], [mx + 0.5, yB + 8], [mx - 3.5, yB + 8]) : P([mx, yB], [mx + 4, yB], [mx + 4.8, yB + 8], [mx + 0.8, yB + 8]));
  else if (o.mag === 'curve' || o.mag === 'curveL') { const h = o.mag === 'curveL' ? 10 : 8; p.push(fill(`M${f(mx)} ${yB}h4.2c0.6 ${f(h * 0.5)} 1.6 ${f(h * 0.8)} 3.4 ${h}l-3.6 1.6c-2.2 ${f(-h * 0.3)} -3.6 ${f(-h * 0.6)} -4 ${f(-h - 1.6)}z`)); }
  else if (o.mag === 'curveF') p.push(fill(`M${f(xh - 4)} ${yB}h3.4c0.6 3 2 6 4 8l-3 1.4c-2.4-2.4-3.8-5.4-4.4-9.4z`));
  else if (o.mag === 'box') p.push(R(mx, yB, 4.5, 5));
  else if (o.mag === 'small') p.push(R(mx, yB, 4, 3));
  else if (o.mag === 'boxL') { p.push(R(mx - 2, yB, 7.5, 6.5)); }
  else if (o.mag === 'hopper') p.push(`<circle cx="${f(xr + Lr * 0.5)}" cy="${yT - 3}" r="3.4" fill="currentColor"/>`);
  if (o.helix) p.push(R(xh - 2, yB, Lp * 0.26, 3.6));
  // 前の覆いと銃身
  const Lh = Lp * o.hg, xb = xh + Lh;
  if (o.dbl) { p.push(R(xh, yT + 0.6, x1 - xh, 2.2)); p.push(R(xh, yT + 3, x1 - xh, 2.2)); p.push(R(xh, yT + 5.4, Lh, 2)); }
  else if (o.sd) { p.push(R(xh, yT + 0.5, x1 - xh, 4.2)); }
  else {
    p.push(R(xh, yT + 0.5, Math.min(Lh, x1 - xh - 2), o.wood ? 4.5 : 4));
    p.push(R(Math.min(xb, x1 - 2) - 0.2, yT + 1.6, x1 - Math.min(xb, x1 - 2) + 0.2, 1.8));
    if (o.tube) p.push(R(xh, yT + 4.8, (x1 - xh) * 0.86, 2.2));
  }
  if (o.carry) p.push(R(xr + Lr * 0.2, yT - 2.2, Lr * 0.65, 2.2));
  else if (o.scope) { p.push(R(xr + Lr * 0.1, yT - 3.6, Lr * 1.1, 2.4)); p.push(R(xr + Lr * 0.02, yT - 4.2, 2.6, 3.6)); p.push(R(xr + Lr * 1.0, yT - 4.4, 3, 4)); }
  else if (W.cat !== 'shotgun' && W.cat !== 'less' && !o.dbl) p.push(R(xr + 1, yT - 1.4, Lr + Lh * 0.7, 1.4)); // 上のレール
  if (o.bipod) p.push(line(`M${f(xb - 2)} ${yB - 1}l-2.5 6.5M${f(xb - 2)} ${yB - 1}l2.5 6.5`, 1.3));
  if (W.model === 'bolt') p.push(`<circle cx="${f(xh - 1)}" cy="${yB + 1.2}" r="1.3" fill="currentColor"/>`);
  return p.map((s) => s.startsWith('<') ? s : fill(s)).join('');
}
function pistol(W) {
  const m = W.model, d = W.mdl || {}, p = [];
  if (m === 'python') { // 回転式: 長い銃身・丸い筒・木の握り
    p.push(R(22, 7, 26, 3.4)); p.push(R(22, 6, 26, 1.4)); p.push(`<circle cx="25" cy="11.2" r="3.6" fill="currentColor"/>`); p.push(R(18, 8, 8, 5.5));
    p.push(P([18, 12], [24, 12], [21, 21], [15.5, 21])); p.push(line('M24 14.5q2 3 -1 3.5', 1.2));
    return p.map((s) => s.startsWith('<') ? s : fill(s)).join('');
  }
  if (m === 'taser') { p.push(R(18, 6, 26, 6)); p.push(R(42, 5, 4, 8)); p.push(P([20, 12], [27, 12], [25, 21], [18.5, 21])); p.push(line('M27 13.5q2 3 -1 3.5', 1.2)); return p.map((s) => s.startsWith('<') ? s : fill(s)).join(''); }
  const L = m === 'deagle' ? 32 : m === 'makarov' ? 22 : d.short ? 24 : 27, x0 = 32 - L / 2 - 2, h = m === 'deagle' ? 5 : 4.2;
  p.push(R(x0, 6, L, h)); // スライド
  p.push(R(x0 + 2, 6 + h, L - 6, 2.8)); // 枠
  p.push(P([x0 + 1, 6 + h], [x0 + 8.5, 6 + h], [x0 + 6.5, 21], [x0 - 1.5, 21])); // 握り
  p.push(line(`M${f(x0 + 9)} ${f(8.8 + h)}q2.5 3.4 -1 3.8`, 1.2));
  if (d.comp) p.push(R(x0 + L, 6.4, 3.4, h - 0.8));
  if (W.id === 'g18') p.push(R(x0 + 4, 21, 3, 2.5));
  return p.map((s) => s.startsWith('<') ? s : fill(s)).join('');
}
const _gun = {};
export function weaponIcon(id) {
  if (_gun[id]) return _gun[id];
  const W = WEAPONS[id]; if (!W) return '';
  const body = W.cat === 'pistol' || W.model === 'taser' ? pistol(W) : longGun(W);
  return (_gun[id] = svg('0 0 64 24', body));
}

// ---- 付属品（24×24）
const none = line('M5 12a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M7 17L17 7', 1.6);
const lbl = (t) => `<text x="23" y="23" text-anchor="end" font-size="7.5" font-weight="800" fill="currentColor" font-family="system-ui,sans-serif">${t}</text>`;
const scope = (L, big) => fill(R(12 - L / 2, 6, L, 4)) + fill(R(12 - L / 2 - 1, 5 - (big ? 1 : 0), 3, 6 + (big ? 2 : 0))) + fill(R(12 + L / 2 - 3, 4.5 - (big ? 1.5 : 0), 4, 7 + (big ? 3 : 0))) + fill(R(10.5, 3, 3, 3)) + fill(R(8, 10, 2, 3)) + fill(R(14, 10, 2, 3)) + fill(R(5, 13, 14, 1.6));
const prism = (n) => fill(R(6, 4, 11, 7)) + fill(R(16, 5, 3, 5)) + fill(R(8, 11, 7, 2.5)) + `<path d="M9 6.2l2.5 2.5 2.5-2.5" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1.3"/>` + lbl(n + '×');
const ATT_ICON = {
  sight: {
    iron: fill(P([4, 14], [20, 14], [20, 16], [4, 16])) + fill(R(5, 9, 4, 5)) + `<path d="M6.3 9h1.4v2h-1.4z" fill="#000" fill-opacity=".6"/>` + fill(R(17, 8, 1.6, 6)),
    srs: line('M7 16L3.5 9.5Q3 6 7 4.8Q12 3 17 4.8Q21 6 20.5 9.5L17 16', 1.8) + fill(R(4, 15, 16, 2.5)) + '<circle cx="12" cy="11" r="1.5" fill="currentColor"/>',
    reddot: '<circle cx="12" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/>' + fill(R(5, 15, 14, 2.5)) + '<circle cx="12" cy="10" r="1.6" fill="currentColor"/>',
    holo: line('M4.5 6.5h15v8h-15z', 1.8) + fill(R(4, 14.5, 16, 3)) + line('M12 8.2a2.3 2.3 0 1 0 0.01 0', 1.1) + '<circle cx="12" cy="10.5" r=".9" fill="currentColor"/>',
    prism2: prism(2), prism3: prism(3), prism4: prism(4),
    mag3: line('M2.5 4h9v7h-9z', 1.5) + fill(R(13, 5, 9, 5)) + fill(R(2, 11, 20, 2.5)) + lbl('3×'),
    lpvo: scope(18) + lbl('1-4'), lpvo8: scope(19) + lbl('1-8'), scope6: scope(19, true) + lbl('6×'), sniper: scope(20, true) + lbl('4-8'),
    scope15: scope(21, true) + lbl('15'), scope20: scope(21, true) + lbl('20'), scope40: scope(22, true) + lbl('40'),
    thermal: fill(R(4, 6, 16, 9)) + fill(R(2.5, 8, 2, 5)) + `<path d="M8 13c1-2 0-3 1-5M11.5 13c1-2 0-3 1-5M15 13c1-2 0-3 1-5" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1.2"/>` + fill(R(6, 15, 12, 2.5)),
    side3: fill(R(4, 4, 16, 5)) + fill(R(3, 3, 3, 7)) + fill(R(11, 9, 7, 2)) + fill(R(16, 10, 2, 4)) + lbl('2.8×'),
    pdot: fill(P([5, 15], [7, 9], [16, 9], [19, 15])) + line('M8 9.5L9.5 6h6l1 3.5', 1.4) + '<circle cx="12.5" cy="12" r="1.3" fill="#000" fill-opacity=".6"/>',
    pdotw: fill(P([4, 15], [6, 8], [18, 8], [20, 15])) + line('M6.5 8.5L8 5h9l1.5 3.5', 1.4) + '<circle cx="12.5" cy="11.5" r="1.3" fill="#000" fill-opacity=".6"/>',
  },
  muzzle: {
    none: none,
    flash: fill(R(2, 10, 9, 4)) + fill(R(11, 9, 3, 6)) + fill(R(14, 9, 8, 1.6)) + fill(R(14, 11.2, 8, 1.6)) + fill(R(14, 13.4, 8, 1.6)),
    comp: fill(R(2, 10, 8, 4)) + fill(R(10, 8.5, 11, 7)) + '<path d="M13 8.5v3M16 8.5v3M19 8.5v3" stroke="#000" stroke-opacity=".6" stroke-width="1.3"/>',
    brake: fill(R(2, 10, 7, 4)) + fill(R(9, 7, 13, 10)) + '<path d="M12 7v10M15.5 7v10M19 7v10" stroke="#000" stroke-opacity=".6" stroke-width="1.4"/>',
    supp: fill(R(2, 10, 6, 4)) + fill(R(8, 7.5, 12, 9)) + fill(R(20, 9, 2, 6)),
    suppL: fill(R(1, 10, 4, 4)) + fill(R(5, 7.5, 17, 9)) + '<path d="M10 7.5v9" stroke="#000" stroke-opacity=".45" stroke-width="1"/>',
    long: fill(R(1, 10, 22, 3)) + fill(R(1, 9, 6, 5)) + fill(R(20, 9.5, 3, 4)),
    psupp: fill(R(2, 10, 5, 4)) + fill(R(7, 8, 14, 8)),
    choke: fill(R(2, 9.5, 11, 5)) + fill(P([13, 9.5], [22, 10.8], [22, 13.2], [13, 14.5])),
  },
  grip: {
    none: none,
    vert: fill(R(3, 5, 18, 3)) + fill(R(9, 8, 5, 12)) + fill(R(8.5, 19, 6, 2)),
    angled: fill(R(3, 5, 18, 3)) + fill(P([6, 8], [19, 8], [17, 13], [9, 11])),
    stubby: fill(R(3, 5, 18, 3)) + fill(R(9.5, 8, 5, 6)),
    handstop: fill(R(3, 5, 18, 3)) + fill(P([14, 8], [18, 8], [18, 12], [15, 11])),
    bipod: fill(R(3, 5, 18, 3)) + fill(R(10, 8, 4, 3)) + line('M11 11L6 21M13 11l5 10', 1.8),
  },
  side: {
    none: none,
    light: fill(R(3, 9, 9, 6)) + fill(R(12, 8, 3, 8)) + '<path d="M15 8l8-3v14l-8-3z" fill="currentColor" fill-opacity=".35"/>',
    tacl: fill(R(3, 9, 9, 6)) + fill(R(12, 8, 3, 8)) + '<path d="M15 8l8-3v14l-8-3z" fill="currentColor" fill-opacity=".35"/>' + fill(R(5, 15, 3, 4)),
    search: fill(R(2, 8, 8, 8)) + fill(R(10, 6, 3, 12)) + '<path d="M13 6l10-4v20l-10-4z" fill="currentColor" fill-opacity=".35"/>',
    laser: fill(R(3, 9, 10, 6)) + '<path d="M13 12h10" stroke="#ff5a4a" stroke-width="1.6"/>',
    green: fill(R(3, 9, 10, 6)) + '<path d="M13 12h10" stroke="#5be36a" stroke-width="1.6"/>',
    combo: fill(R(2, 8, 11, 8)) + '<path d="M13 9l9-3v7l-9-2z" fill="currentColor" fill-opacity=".35"/><path d="M13 14.5h10" stroke="#ff5a4a" stroke-width="1.5"/>',
    ir: fill(R(3, 9, 10, 6)) + '<path d="M13 12h10" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/>',
    range: fill(R(3, 8, 11, 8)) + '<circle cx="8.5" cy="12" r="2.2" fill="#000" fill-opacity=".55"/>' + line('M15 12h7M19 9.5l3 2.5-3 2.5', 1.3),
  },
  mag: {
    std: fill(P([8, 3], [15, 3], [16.5, 21], [9.5, 21])),
    ext: fill(P([8, 1], [15, 1], [17.5, 23], [10.5, 23])) + '<path d="M9 16h8" stroke="#000" stroke-opacity=".5" stroke-width="1.2"/>',
    drum: fill(R(9, 2, 6, 6)) + '<circle cx="12" cy="14" r="7.5" fill="currentColor"/><circle cx="12" cy="14" r="2.2" fill="#000" fill-opacity=".5"/>',
    fast: fill(P([4, 3], [10.5, 3], [11.5, 21], [5, 21])) + fill(P([13, 3], [19.5, 3], [20.5, 21], [14, 21])) + fill(R(4, 11, 17, 3)),
  },
  boost: {
    none: none,
    b3x: fill(R(4, 4, 16, 6)) + fill(R(17, 3, 4, 8)) + line('M6 10v4h4', 1.4) + lbl('3×'),
    b6x: fill(R(3, 3.5, 18, 7)) + fill(R(18, 2, 4, 10)) + line('M5 10.5v4h4', 1.4) + lbl('6×'),
  },
  cant: {
    none: none,
    cIron: fill(R(2, 15, 14, 3)) + `<g transform="rotate(45 16 12)">${fill(R(13, 9, 3, 6))}</g>`,
    cDot: fill(R(2, 15, 12, 3)) + `<g transform="rotate(45 16 11)">${line('M12 7h8v7h-8z', 1.6)}<circle cx="16" cy="10.5" r="1.2" fill="currentColor"/></g>`,
    tDot: fill(R(3, 14, 18, 3)) + line('M8 6h8v8H8z', 1.6) + '<circle cx="12" cy="10" r="1.3" fill="currentColor"/>',
  },
  stock: {
    std: fill(P([2, 6], [20, 8], [20, 14], [5, 19], [2, 19])),
    short: fill(P([7, 6], [20, 8], [20, 14], [9, 19], [7, 19])),
    heavy: fill(P([1, 4], [21, 7], [21, 15], [4, 21], [1, 21])),
    fold: line('M21 8H4v10h4l13-6', 2),
  },
};
const FIN = { blk: '#2b2d2c', fde: '#b49a6c', od: '#5d6648', gry: '#7c8084' };
export function attIcon(k, v) {
  if (k === 'finish') return svg('0 0 24 24', `<rect x="4" y="4" width="16" height="16" rx="3" fill="${FIN[v] || '#555'}" stroke="currentColor" stroke-width="1.4"/>`);
  const s = ATT_ICON[k] && ATT_ICON[k][v];
  return svg('0 0 24 24', s || (v === 'none' ? none : fill(R(6, 6, 12, 12))));
}

// ---- 道具・近接
const GAD_ICON = {
  none: none,
  c4: fill(R(3, 8, 18, 9)) + '<path d="M8 8v9M16 8v9" stroke="#000" stroke-opacity=".5" stroke-width="1.2"/>' + line('M12 8V4l4-1', 1.3),
  clay: fill('M3 9q9-5 18 0v7q-9-4-18 0z') + line('M7 15v5M17 15v5', 1.6),
  atmine: line('M2 12l3-4h14l3 4v5H2zM2 12h20M8 8V5h8v3M6 15h2M16 15h2', 1.8),
  apmine: '<ellipse cx="12" cy="14" rx="9" ry="4" fill="currentColor"/>' + fill(R(10, 7, 4, 4)),
  knife: fill(P([3, 14], [8, 14], [8, 11], [21, 12], [8, 15.5], [8, 16])) + fill(R(2, 13, 6, 4)),
  machete: fill('M8 11h12q3 0 3 2t-4 3H8z') + fill(R(2, 12, 6, 4)),
  tomahawk: fill(R(3, 11, 18, 2.6)) + fill('M15 5h4v3q-2 2 0 5v1h-4z'),
  shovel: fill(R(2, 11, 13, 2.4)) + fill('M15 7h6q2 5 0 10h-6z') + line('M2 9v6', 1.8),
  axe: fill(R(2, 11, 19, 2.6)) + fill('M13 3q5 0 8 3v12q-3 3-8 3q2-9 0-18z'),
};
export function gearIcon(v) { return svg('0 0 24 24', GAD_ICON[v] || fill(R(6, 6, 12, 12))); }

// 戦闘用は24角。既存の絵は形を変えず、図形の外接矩形が中央に来るよう原点だけを補正。
const shift = (body, x, y) => `<g transform="translate(${x} ${y})">${body}</g>`;
export const ITEM_ICONS = {
  frag: shift(ICONS.gear, -1, 1),
  impact: '<circle cx="12" cy="12" r="5" fill="currentColor"/>' + line('M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5', 2),
  smoke: line('M7 10h10v11H7zM7 14h10M10 7C6 5 14 5 10 3M14 7C10 5 18 5 14 3', 2),
  flash: fill('M12 1l2.1 7.2L20 4l-4.2 5.9L23 12l-7.2 2.1L20 20l-5.9-4.2L12 23l-2.1-7.2L4 20l4.2-5.9L1 12l7.2-2.1L4 4l5.9 4.2z'),
  bandage: ICONS.heal,
  revive: '<circle cx="8" cy="7" r="4" fill="currentColor"/>' + fill('M2 21v-3a6 6 0 0 1 12 0v3z') + line('M18 16V6m-4 4 4-4 4 4', 2.4),
  ammosmall: shift(ICONS.gad, 0, -0.5),
  ammobig: line('M2 5h20v14H2zM2 9h20M6 5v14M18 5v14', 1.8) + fill(R(9, 12, 6, 3)),
  aidkit: line('M3 7h18v13H3zM8 7V4h8v3M3 11h4M17 11h4', 2) + fill('M10.5 9.5h3V12H16v3h-2.5v2.5h-3V15H8v-3h2.5z'),
  medkit: line('M3 7h18v13H3zM8 7V4h8v3', 2) + fill('M10.5 9.5h3V12H16v3h-2.5v2.5h-3V15H8v-3h2.5z'),
  repair: shift(fill('M21 7a6 6 0 0 1-7 7L7 21a3 3 0 0 1-4-4l7-7a6 6 0 0 1 7-7l-4 4 4 4z'), 0.0954, -0.0954),
  binoc: shift(line('M2 15l3-9h5l1 9m2 0 1-9h5l3 9M11 12h2', 2) + '<g fill="none" stroke="currentColor" stroke-width="2"><circle cx="6.5" cy="15" r="4.5"/><circle cx="17.5" cy="15" r="4.5"/></g>', 0, -0.75),
  hammer: fill('M10 3h12v7H10zM14.5 10l-9 11H2l9-11z'),
  rpg: fill('M2 10h12l2-2h2l4 4-4 4h-2l-2-2H2zM6 14h3l-1 4H5zM10 10V6h2v4z'),
  c4: shift(GAD_ICON.c4, 0, 2),
  clay: shift(GAD_ICON.clay, 0, -1.25),
  apmine: shift(GAD_ICON.apmine, 0, -0.5),
  atmine: shift(GAD_ICON.atmine, 0, 1),
};
// 倒された時の表示の絵: 銃は横からの形、投げ物・道具・近接・乗り物は小さな印。なければ空
const SRC_VEH = '<path d="M3 15v-3l2-4h9l3 4h3a1 1 0 0 1 1 1v2z" fill="currentColor"/><circle cx="7" cy="16" r="2" fill="currentColor"/><circle cx="17" cy="16" r="2" fill="currentColor"/>';
export function srcIcon(id) { return id === 'veh' ? svg('0 0 24 24', SRC_VEH) : WEAPONS[id] ? weaponIcon(id) : ITEM_ICONS[id] ? svg('0 0 24 24', ITEM_ICONS[id]) : GAD_ICON[id] ? gearIcon(id) : ''; }
// 分隊長の印（兵科ではなく役職なので、分隊の欄で兵科の絵の上に重ねて出す）
export const leadIcon = '<svg class="ldm" viewBox="3 4.5 18 15" role="img" aria-label="分隊長"><path d="M4 18h16M6 18l-1-9 4 3 3-6 3 6 4-3-1 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
