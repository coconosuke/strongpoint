// 英字・数字を、見た目のまん中に置く（0.1.158。上の帯の拠点の字が、円の中でやや上へずれて見えた）
//  文字は「行の箱」のまん中にそろうが、英大文字・数字は箱の上寄りにある（下は g や y の足の分が空く）。空きの割合は書体で違い、
//  iPhone の DIN Condensed では大きい。そこで、その端末で実際に使う書体の「行の箱のまん中」と「大文字のまん中」の差を測り、その分だけ下げる。
//  左右も、字ごとの左右の空き（L・F・C など）の差を測って直す。測った値は CSS の変数で渡し、部品の大きさ・場所は変えない
//    --capN（N = 12・14・18。点）: その大きさの字を下げる量 ・ --dx（em。拠点の字ごと）: 右へ動かす量
const SIZES = [12, 14, 18], F = 'var(--f-head)';
let ctx = null, fam = '', ep = 0; const DX = new Map();
const cv = () => ctx || (ctx = document.createElement('canvas').getContext('2d'));
// 書体の寸法（大きい字で測る。小さい字のままだと端末が点に丸める）
function ink(ch) {
  const c = cv(); c.font = `900 200px ${fam || 'sans-serif'}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  const m = c.measureText(ch); return { w: m.width / 200, l: -m.actualBoundingBoxLeft / 200, r: m.actualBoundingBoxRight / 200, up: m.actualBoundingBoxAscent / 200, dn: m.actualBoundingBoxDescent / 200 };
}
export function measureCaps() {
  try {
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;pointer-events:none';
    // 行の箱のまん中と、字の足の線（高さ 0 の印の下の端）を、その大きさで実際に並べて測る
    box.innerHTML = SIZES.map(n => `<div style="font:900 ${n}px ${F}">H<i style="display:inline-block;width:0;height:0"></i></div>`).join('');
    document.body.appendChild(box);
    fam = getComputedStyle(box.firstChild).fontFamily;
    const cap = ink('H').up, st = document.documentElement.style;
    [...box.children].forEach((e, i) => {
      const r = e.getBoundingClientRect(), base = e.lastChild.getBoundingClientRect().bottom - (r.top + r.height / 2);
      const d = cap * SIZES[i] / 2 - base; // 正: 字が上にあるので下げる
      if (Number.isFinite(d) && Math.abs(d) < SIZES[i] / 2) st.setProperty('--cap' + SIZES[i], d.toFixed(2) + 'px');
    });
    box.remove(); DX.clear(); ep++;
  } catch (e) { /* 測れなければ、今までどおり行の箱のまん中 */ }
}
// 拠点の字を右へ動かす量（em）。字の黒い所のまん中が、字の幅のまん中に来るように
export function capDx(ch) {
  let v = DX.get(ch);
  if (v == null) { v = 0; try { const m = ink(ch); v = m.w / 2 - (m.l + m.r) / 2; if (!Number.isFinite(v) || Math.abs(v) > 0.3) v = 0; } catch (e) { /* なし */ } DX.set(ch, v = +v.toFixed(3)); }
  return v;
}
// 始めと、書体が読み込まれた後に測る
export function initCaps() {
  measureCaps();
  const F0 = document.fonts; if (!F0) return;
  try { F0.load('900 12px "SP Head"').then(measureCaps, () => {}); F0.ready.then(measureCaps); if (F0.addEventListener) F0.addEventListener('loadingdone', measureCaps); } catch (e) { /* なし */ }
}
