// 大規模戦の出撃の画面
// 上の帯（マップ・モード・人数・点）、地図（範囲・拠点・本陣・分隊の仲間。出撃の場所を押して選ぶ）、左に分隊の欄、
// 下に兵科5つ、左下に LOADOUT（銃を選ぶ）、右下に DEPLOY（数秒待つ。先に押すと時間が来たら出る）。
// ボタンは HUD と同じ data-btn（押した瞬間に game.js へ届く）: dsel（場所）・dcls（兵科）・dlo（装備の板）・dgun・dsec・dgo・pause
import { drawWarMarks, WAR_PX } from './warplan.js';
import { TC, tcA } from './teamcol.js';
import { leadIcon } from './icons.js';
import { esc } from './widgets.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
// 兵科の印（小さな絵。独自の形）
const CLS_ICON = {
  assault: '<path d="M3 13h13l2-2h3v3h-3l-1 1H9l-2 4H5l1-4H3z" fill="currentColor"/>',
  medic: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="currentColor"/>',
  engineer: '<path d="M14 3l-2 4 2 2 4-2 1 1-3 5-3-1-6 7-3-3 7-6-1-3 5-3z" fill="currentColor"/>',
  support: '<path d="M2 11h14l3-2h3v4h-3l-2 1H8l1 5H6l-1-5H2z M16 9V6h2v3" fill="currentColor"/>',
  recon: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6" stroke="currentColor" stroke-width="2"/>',
};
// 乗り物の印（小さな横向きの絵。独自の形）
const VEH_ICON = {
  car: '<path d="M3 15v-3l2-4h9l3 4h3a1 1 0 0 1 1 1v2z" fill="currentColor"/><circle cx="7" cy="16" r="2" fill="currentColor"/><circle cx="17" cy="16" r="2" fill="currentColor"/>',
  armed: '<path d="M3 15v-3l2-4h9l3 4h3a1 1 0 0 1 1 1v2z" fill="currentColor"/><path d="M10 8V5h2v3M11 5h7" stroke="currentColor" stroke-width="1.6" fill="none"/><circle cx="7" cy="16" r="2" fill="currentColor"/><circle cx="17" cy="16" r="2" fill="currentColor"/>',
  quad: '<path d="M6 13l3-4h5l2 2h3l1 2z" fill="currentColor"/><circle cx="6" cy="16" r="2.6" fill="currentColor"/><circle cx="18" cy="16" r="2.6" fill="currentColor"/>',
  apc: '<path d="M2 15v-3l3-4h14l3 4v3z" fill="currentColor"/><path d="M10 8V6h4v2M14 7h7" stroke="currentColor" stroke-width="1.6" fill="none"/><circle cx="6" cy="16.5" r="1.8" fill="currentColor"/><circle cx="10.5" cy="16.5" r="1.8" fill="currentColor"/><circle cx="14.5" cy="16.5" r="1.8" fill="currentColor"/><circle cx="19" cy="16.5" r="1.8" fill="currentColor"/>',
  tank: '<rect x="2" y="13" width="20" height="5" rx="2.5" fill="currentColor"/><path d="M5 13l2-3h9l2 3z" fill="currentColor"/><path d="M8 10V8h6v2M14 8.6h8" stroke="currentColor" stroke-width="1.6" fill="none"/>',
};
export const clsIcon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true">${CLS_ICON[id] || ''}</svg>`;


// 中身だけ差し替える（0.1.158）: 今ある部品を作り直さずに、文字・色分け（class）・場所だけを新しい形に合わせる。
//  前は、待ちの秒や印が変わるたびに、欄の中の部品を全部作り直していた。押している札が消えて押したことが届かず（80 回に 10 回）、
//  ボタンは秒が変わるたびに別の物になって、ちらついた。押せる部品（data-btn・data-sub）は、同じ物どうしを合わせる
const pkey = (n) => n.nodeType === 1 && n.dataset && (n.dataset.btn || n.dataset.no) ? (n.dataset.no ? 'dsel' : n.dataset.btn) + '|' + (n.dataset.sub || '') : null;
const RUN = ['down']; // 押している間の印は、差し替えても残す
function patchNode(o, n) {
  if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
  for (const a of [...n.attributes]) {
    let v = a.value;
    if (a.name === 'class') { const keep = RUN.filter(c => o.classList.contains(c)); if (keep.length) v += ' ' + keep.join(' '); }
    if (o.getAttribute(a.name) !== v) o.setAttribute(a.name, v);
  }
  for (const a of [...o.attributes]) if (a.name !== 'style' && !n.hasAttribute(a.name)) { if (a.name === 'class') { const keep = RUN.filter(c => o.classList.contains(c)); if (keep.length) { o.className = keep.join(' '); continue; } } o.removeAttribute(a.name); }
  patchKids(o, n);
}
function patchKids(o, n) {
  const by = new Map(); for (const c of o.childNodes) { const k = pkey(c); if (k && !by.has(k)) by.set(k, c); }
  let at = o.firstChild;
  for (const c of [...n.childNodes]) {
    const k = pkey(c);
    let q = k ? by.get(k) : at;
    if (q && k) by.delete(k);
    if (q && !k && (pkey(q) || q.nodeType !== c.nodeType || q.nodeName !== c.nodeName)) q = null;
    if (q && k && q.nodeName !== c.nodeName) q = null;
    if (!q) { o.insertBefore(c, at); continue; }
    if (q === at) at = at.nextSibling; else o.insertBefore(q, at);
    patchNode(q, c);
  }
  while (at) { const x = at.nextSibling; at.remove(); at = x; }
}
export function patchHTML(root, html) { const t = document.createElement(root.tagName); t.innerHTML = html; patchKids(root, t); }

// 兵科の名前の字幅（字の大きさを 1 とした幅）を測って --w に入れる。CSS がボタンの幅（cqi）に合わせて、入らない時だけ字を小さくする（「…」で切らない。12-03）
let _fitCtx = null;
function fitLabels(list) {
  try {
    _fitCtx = _fitCtx || document.createElement('canvas').getContext('2d');
    for (const sp of list) { const cs = getComputedStyle(sp); _fitCtx.font = `${cs.fontWeight} 100px ${cs.fontFamily}`; const w = _fitCtx.measureText(sp.textContent).width / 100; if (w > 0) sp.style.setProperty('--w', (w * 1.015 + 0.01).toFixed(3)); }
  } catch (e) { /* 測れなければ CSS の見積もり（文字数）のまま */ }
}

// LOADOUT の 3 つの欄（枠・一覧・説明）。出撃の画面とメニューの LOADOUT で同じ（12-11 03:25）
// 銃の数値の行（出撃の画面とメニューの LOADOUT で同じ）: 付属品で良くなった分は緑、悪くなった分は赤
export function statsHtml(st) {
  return st.map(r => { const k = Math.max(0, Math.min(1, r.v / r.max)), kb = Math.max(0, Math.min(1, r.base / r.max)), d2 = r.v - r.base, good = Math.abs(d2) < 1e-6 ? '' : (d2 < 0) === r.lo ? ' up' : ' dn';
    return `<div class="sr${good}"><span>${esc(r.lb)}</span><i><b style="width:${(Math.min(k, kb) * 100).toFixed(1)}%"></b><em style="left:${(Math.min(k, kb) * 100).toFixed(1)}%;width:${(Math.abs(k - kb) * 100).toFixed(1)}%"></em></i><small>${esc(r.t)}</small></div>`; }).join('');
}
export function loLists(rows, btn, attF, tab, extra) {
  rows = (rows || []).filter(Boolean); if (!rows.length) return '';
  const fr = rows.find(r => r.k === attF) || rows[0];
  const S = rows.map(r => { const cur = r.list.find(o => o.v === r.sel) || r.list[0];
      return `<div class="dps-s${r === fr ? ' on' : ''}" data-btn="dattf" data-sub="${r.k}" role="button" aria-label="${esc(r.lb)}: ${esc(cur.name)}"><span>${esc(r.lb)}</span><i class="${cur.wide ? 'w' : ''}">${cur.icon || ''}</i><b>${esc(cur.name)}</b></div>`; }).join('') + (extra || '');
  const bb = fr.btn || btn, pre = fr.btn ? '' : fr.k + ':', wide = fr.list.some(o => o.wide);
  const G = fr.list.map(o => `<div class="dps-it${o.v === fr.sel ? ' on' : ''}" data-btn="${bb}" data-sub="${pre}${o.v}" role="button" aria-label="${esc(o.name)}"><i>${o.icon || ''}</i><b>${esc(o.name)}</b></div>`).join('');
  const c0 = fr.list.find(o => o.v === fr.sel) || fr.list[0];
  const det = `<div class="dps-ad scroller"><div class="dps-adi"><span>${esc(fr.lb)}</span><b>${esc(c0.name)}</b>${c0.en ? `<em>${esc(c0.en)}</em>` : ''}${c0.fx ? `<small>${esc(c0.fx)}</small>` : ''}${c0.desc ? `<p>${esc(c0.desc)}</p>` : (c0.v === 'none' ? '<p>付けない。</p>' : '')}</div></div>`;
  return `<div class="dps-lw"><div class="dps-sl dps-scroll scroller" data-btn="dscroll">${S}</div><div class="dps-gr dps-scroll scroller${wide ? ' w' : ''}" data-btn="dscroll" data-k="${esc(tab + ':' + fr.k)}">${G}</div>${det}</div>`;
}

export class DeployScreen {
  constructor(root) {
    this.root = root; this.cache = {};
    root.innerHTML = '';
    this.top = el('div', 'dps-top'); root.appendChild(this.top);
    this.mapw = el('div', 'dps-mapw'); root.appendChild(this.mapw);
    this.cv = document.createElement('canvas'); this.cv.className = 'dps-cv'; this.mapw.appendChild(this.cv);
    this.pts = el('div', 'dps-pts'); this.mapw.appendChild(this.pts);
    // 乗り物に乗って出る（12-04 03:05）: 地図の右に札を並べる（本陣の乗り物は地図の上で重なって押せないので）
    this.vehs = el('div', 'dps-vehs dps-scroll'); this.mapw.appendChild(this.vehs);
    this.sq = el('div', 'dps-sq'); root.appendChild(this.sq);
    this.card = el('div', 'dps-card'); root.appendChild(this.card);
    this.bot = el('div', 'dps-bot'); root.appendChild(this.bot);
    // LOADOUT を開いている間の見本（兵士・銃）の下に出す名前（3D は game.js が後ろの画面に描く）
    // 見本を指で回す所（data-btn: 押している指の動きを game.js が読む）
    this.pvt = el('div', 'dps-pvt'); this.pvt.dataset.btn = 'pvdrag'; root.appendChild(this.pvt);
    this.pvcap = el('div', 'dps-pvcap'); root.appendChild(this.pvcap);
    // 付属品の欄の銃の数字。見本の上の方に重ねる
    this.stats = el('div', 'dps-stats'); root.appendChild(this.stats);
  }
  // 見本を描く所（画面の座標）: 上の帯の下〜下の帯の上、左の端〜LOADOUT の板の左
  previewRect() {
    if (!this.root.classList.contains('lo')) return null;
    // 回転後の端末座標をステージ内のCSS座標として再利用しない。
    const left = parseFloat(getComputedStyle(this.top).paddingLeft);
    const right = this.card.offsetLeft - 6, top = this.top.offsetHeight + 4, bottom = this.bot.offsetTop - 4;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }
  // d: game.js の _warDeployData()
  update(d) {
    const C = this.cache;
    const k1 = d.title + '|' + d.mode + '|' + d.scoreKey + '|' + (d.board ? 1 : 0);
    if (C.top !== k1) {
      C.top = k1;
      patchHTML(this.top, `<div class="dps-t"><b>${esc(d.title)}</b><span>${esc(d.mode)}</span></div><div class="dps-score">${d.scoreHtml}</div>${d.board ? '<div class="dps-sb" data-btn="board" role="button" aria-label="スコア表">スコア</div>' : ''}<div class="dps-menu" data-btn="pause" role="button" aria-label="メニュー"><i></i><i></i><i></i></div>`);
    }
    const k2 = d.squad.name + '|' + d.squad.list.map(m => m.name + m.cls + (m.lead ? 'L' : '') + m.st).join(',') + '|' + !!d.noSquad;
    if (C.sq !== k2) {
      C.sq = k2;
      this.sq.style.display = d.noSquad ? 'none' : '';
      patchHTML(this.sq, `<div class="dps-h"><span>SQUAD</span><b>${esc(d.squad.name)}</b><em>${d.squad.list.filter(m => m.st !== 'dead').length}/${d.squad.list.length}</em></div>` +
        d.squad.list.map(m => `<div class="dps-m ${m.st}${m.me ? ' me' : ''}"><i${m.lead ? ' class="dps-ld"' : ''}>${m.lead ? leadIcon : ''}${clsIcon(m.cls)}</i><span>${esc(m.name)}</span><small>${m.st === 'dead' ? 'KIA' : m.st === 'down' ? 'DOWN' : m.st === 'wait' ? 'READY' : ''}</small></div>`).join(''));
    }
    const k3 = d.cls + '|' + d.lo + '|' + d.gun + '|' + d.sec + '|' + d.classes.map(c => c.ok ? 1 : 0).join('') + '|' + (d.att || []).map(r => r.sel).join(',') + '|' + (d.att2 || []).map(r => r.sel).join(',') + '|' + d.loTab + '|' + (d.gad ? d.gad.sel : '') + '|' + (d.mel ? d.mel.sel : '') + '|' + d.classes.map(c => c.long).join(',') + '|' + (d.attF || '');
    if (C.card !== k3) {
      C.card = k3;
      // 送った位置を残す（左の枠の並び・右の一覧。一覧は枠ごと）
      const sl0 = this.card.querySelector('.dps-sl'), gr0 = this.card.querySelector('.dps-gr');
      if (sl0) C.slTop = sl0.scrollTop;
      if (gr0) (C.grTop || (C.grTop = {}))[gr0.dataset.k] = gr0.scrollTop;
      const c = d.classes.find(q => q.id === d.cls) || d.classes[0];
      if (d.lo) {
        this.card.className = 'dps-card dps-lop';
        // 12-03 21:09「武器、カスタム、サブウェポン、道具の順だけど、メイン武器とサブのカスタム画面が分かれてるのは UI として違和感ある」:
        //  タブは「メイン」「サブ」「道具」。メイン・サブは 1 つの画面で、いちばん上の枠で銃を選び、その下の枠で付属品を付ける
        const tab = d.loTab === 'sec' || d.loTab === 'gad' ? d.loTab : 'pri';
        const tabs = `<div class="dps-tabs"><div class="dps-tab${tab === 'pri' ? ' on' : ''}" data-btn="dlotab" data-sub="pri" role="button">メイン</div><div class="dps-tab${tab === 'sec' ? ' on' : ''}" data-btn="dlotab" data-sub="sec" role="button">サブ</div>${d.gad || d.mel ? `<div class="dps-tab${tab === 'gad' ? ' on' : ''}" data-btn="dlotab" data-sub="gad" role="button">道具</div>` : ''}</div>`;
        // 12-11 03:25「現状左右に一つずつタップして装備を選択しているが面倒くさい。武器もその他装備、アタッチメント全て名前＋アイコンの一覧で表示して
        //  その中から直感的に選べるように」: 左に枠（武器・照準器・銃口…。今の物の絵と名前）、真ん中にその枠の物を全部（絵と名前。押すとすぐ付く）、
        //  右に選んでいる物の数値と説明（欄の大きさは決まっている。入りきらない時は欄の中をゆっくり流す）。並びは指で上下に送れる
        const lists = (rows, btn, extra) => loLists(rows, btn, d.attF, tab, extra);
        if (tab === 'gad' && (d.gad || d.mel)) {
          // 副の道具（C4 など）と近接武器。兵科の道具（弾薬箱・医療キット・双眼鏡・大ハンマー・RPG）は兵科で決まり（左の枠の下に出す）
          const r = d.gad;
          const fixed = (c.long || '').split('・').filter(x => x && !(r && r.list.some(o => o.v !== 'none' && x.startsWith(o.name.split(' ')[0])))).join('・');
          this.card.innerHTML = `<div class="dps-h"><span>LOADOUT</span><b>${esc(c.en)}</b><div class="dps-x" data-btn="dlo" role="button" aria-label="閉じる">×</div></div>${tabs}` +
            lists([d.gad, d.mel], 'dgad', fixed ? `<div class="dps-s fx"><span>兵科の道具</span><b>${esc(fixed)}</b></div>` : '');
        } else {
          const sec = tab === 'sec', rows = [sec ? d.secRow : d.gunRow].concat((sec ? d.att2 : d.att) || []);
          this.card.innerHTML = `<div class="dps-h"><span>LOADOUT</span><b>${esc(sec ? d.secName : d.gunName)}</b><div class="dps-x" data-btn="dlo" role="button" aria-label="閉じる">×</div></div>${tabs}` +
            lists(rows, sec ? 'datt2' : 'datt');
        }
      } else {
        this.card.className = 'dps-card';
        this.card.innerHTML = `<div class="dps-h"><span>CLASS</span><b>${esc(c.en)}</b><em>${esc(c.name)} · HP ${c.hp}</em></div>
          <p>${esc(c.desc)}</p>
          <div class="dps-kv"><span>主</span><b>${esc(d.gunName)}</b></div><div class="dps-kv"><span>副</span><b>${esc(d.secName)}</b></div>
          <div class="dps-kv"><span>投げ物</span><b>${esc(d.gear)}</b></div>${c.long ? `<div class="dps-kv"><span>道具</span><b>${esc(c.long)}</b></div>` : ''}${c.tools ? `<div class="dps-kv soon"><span>${c.long ? '' : '道具'}</span><b>${esc(c.tools)}（準備中）</b></div>` : ''}`;
      }
      // 並びの送った位置を戻し、選んでいる物が見えるように送る（一覧は枠を替えたら選んでいる物の所から）
      const into = (box, on) => { if (!box || !on) return; const t = on.offsetTop - box.offsetTop; if (t < box.scrollTop) box.scrollTop = t; else if (t + on.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = t + on.offsetHeight - box.clientHeight; };
      const sl = this.card.querySelector('.dps-sl'), gr = this.card.querySelector('.dps-gr');
      if (sl) { sl.scrollTop = C.slTop || 0; into(sl, sl.querySelector('.dps-s.on')); }
      if (gr) { const t0 = C.grTop && C.grTop[gr.dataset.k]; gr.scrollTop = t0 || 0; into(gr, gr.querySelector('.dps-it.on')); }
    }
    // 説明の欄に入りきるかは、見えてから測る（隠れている間は高さが 0）
    const adi = d.lo ? this.card.querySelector('.dps-adi') : null;
    if (adi && !adi.dataset.m && adi.parentNode.clientHeight > 0) {
      adi.dataset.m = '1';
      const over = adi.scrollHeight - (adi.parentNode.clientHeight - 12);
      if (over > 2) { adi.style.setProperty('--ov', -Math.ceil(over) + 'px'); adi.style.animationDuration = (4 + over / 12).toFixed(1) + 's'; adi.classList.add('roll'); }
    }
    const k4 = d.cls + '|' + d.classes.map(c => c.ok ? 1 : 0).join('') + '|' + d.lo + '|' + Math.ceil(d.left) + '|' + d.queued + '|' + d.canGo + '|' + (d.msg || '');
    if (C.bot !== k4) {
      C.bot = k4;
      // 予約している間は、出るまで READY のまま（0.1.158。前は、置き場が空くのを待つ間に READY 1 と DEPLOY が 1 秒に 10 回入れ替わった）
      const go = (d.queued ? 'READY' : 'DEPLOY') + (d.left > 0 ? ' ' + Math.ceil(d.left) : '');
      patchHTML(this.bot, `<div class="dps-lo${d.lo ? ' on' : ''}" data-btn="dlo" role="button">LOADOUT</div>
        <div class="dps-cls">${d.classes.map(c => `<div class="dps-c${c.id === d.cls ? ' on' : ''}${c.ok ? '' : ' dis'}" data-btn="dcls" data-sub="${c.id}" role="button" aria-label="${esc(c.name)}">${clsIcon(c.id)}<span>${esc(c.short)}</span></div>`).join('')}</div>
        <div class="dps-go${d.canGo ? '' : ' dis'}${d.queued ? ' queued' : ''}" data-btn="dgo" role="button"><b>${go}</b>${d.msg ? `<small>${esc(d.msg)}</small>` : ''}</div>`);
      fitLabels(this.bot.querySelectorAll('.dps-c span'));
    }
    // LOADOUT: 地図と分隊の欄を隠し、後ろに描く見本（兵士・銃）を見せる
    if (C.lo !== !!d.lo) { C.lo = !!d.lo; this.root.classList.toggle('lo', !!d.lo); if (this.root.parentElement) this.root.parentElement.classList.toggle('dps-lo-on', !!d.lo); }
    { const cap = d.lo ? `<b>${esc(d.loTab === 'sec' ? d.secName : d.loTab === 'gad' ? ((d.classes.find(q => q.id === d.cls) || {}).en || '') : d.gunName)}</b><span>${esc(d.loTab === 'sec' ? 'サブ' : d.loTab === 'gad' ? '道具' : 'メイン')}</span>` : '';
      if (C.cap !== cap) { C.cap = cap; this.pvcap.innerHTML = cap; }
      if (d.lo) { const r = this.previewRect(); if (r) { const l = Math.round(r.left) + 'px', w = Math.round(r.width) + 'px', tp = Math.round(r.bottom - 34) + 'px'; if (this.pvcap.style.left !== l) this.pvcap.style.left = l; if (this.pvcap.style.width !== w) this.pvcap.style.width = w; if (this.pvcap.style.top !== tp) this.pvcap.style.top = tp;
        const T = this.pvt.style, t2 = Math.round(r.top) + 'px', h2 = Math.round(r.height) + 'px'; if (T.left !== l) T.left = l; if (T.width !== w) T.width = w; if (T.top !== t2) T.top = t2; if (T.height !== h2) T.height = h2; } } }
    { const st = d.lo && d.stats ? d.stats : null, k5 = st ? st.map(r => r.t + (r.base !== r.v ? '*' : '')).join('|') : '';
      if (C.st !== k5) {
        C.st = k5; this.stats.classList.toggle('on', !!st);
        this.stats.innerHTML = st ? statsHtml(st) : '';
      }
      if (st) { const r = this.previewRect(); if (r) { const l = Math.round(r.left + 4) + 'px', tp = Math.round(r.top + 2) + 'px', w = Math.round(Math.min(252, r.width - 8)) + 'px'; if (this.stats.style.left !== l) this.stats.style.left = l; if (this.stats.style.top !== tp) this.stats.style.top = tp; if (this.stats.style.width !== w) this.stats.style.width = w; } } }
    // 予約をやめられた（選んだ場所が使えなくなった）: 地図の上に「場所を選び直す」・印を点滅
    if (C.pick !== d.pick) { C.pick = d.pick; this.mapw.classList.toggle('pick', !!d.pick); }
    if (!d.lo) this._map(d);
  }
  // 地図: 範囲に合わせて大きさを決め、拠点・本陣・仲間を描く。出撃の場所は押せる印（DOM）
  _map(d) {
    const vo = d.opts.filter(o => o.veh), po = d.opts.filter(o => !o.veh);
    const kv = vo.map(o => o.id + ':' + o.free + '/' + (o.wait ?? '') + (o.id === d.sel ? '*' : '')).join(',');
    if (this.cache.vehs !== kv) {
      this.cache.vehs = kv;
      this.vehs.classList.toggle('on', vo.length > 0);
      // 枠の乗り物（種類ごとに 1 枚。使える台数と、いちばん短い待ち）が先。その下に、もう出ている味方の車が 1 台ずつ（場所の見出しごと・空いた席の数）。指で上下にずらせる（input.js の dps-scroll）
      const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; let last = null;
      const card = (o) => {
        const head = !o.gar && o.at !== last ? `<span class="g">${o.at === 'HQ' ? 'HQ' : '拠点 ' + esc(o.at)}</span>` : ''; if (!o.gar) last = o.at;
        const st = !o.gar ? `${o.free}/${o.n}` : o.free ? `×${o.free}${o.wait != null ? ` <i>${mmss(o.wait)}</i>` : ''}` : o.wait != null ? mmss(o.wait) : '×0';
        const cls = (o.id === d.sel ? ' on' : '') + (o.gar ? ' gar' + (o.free ? '' : o.wait != null ? ' wait' : ' used') : o.free ? '' : ' full'), press = !o.gar || o.free ? `data-btn="dsel" data-sub="${o.id}" role="button" ` : `data-no="dwait" data-sub="${o.id}" `; // data-no: 今は選べない（押すと、受け取った合図だけ。input.js・game.js）
        const say = o.gar ? `${esc(o.label)}に乗って出る（使える ${o.free}/${o.n} 台${o.wait != null ? '・あと ' + mmss(o.wait) : ''}）` : `${esc(o.label)}${o.num ? ' ' + o.num : ''}に乗って出る（${o.at === 'HQ' ? '本陣' : '拠点 ' + esc(o.at)}・空き ${o.free}/${o.n} 席）`;
        return head + `<div class="dps-v${cls}" ${press}aria-label="${say}"><svg viewBox="0 0 24 24" aria-hidden="true">${VEH_ICON[o.kind] || VEH_ICON.car}</svg><b>${esc(o.label)}${o.num ? `<small>${o.num}</small>` : ''}</b><span>${st}</span></div>`;
      };
      patchHTML(this.vehs, vo.length ? '<span class="t">乗り物</span>' + vo.filter(o => o.gar).map(card).join('') + vo.filter(o => !o.gar).map(card).join('') : '');
      // 選んでいる札が見える所まで送る
      const on = this.vehs.querySelector('.dps-v.on'); if (on && (on.offsetTop < this.vehs.scrollTop || on.offsetTop + on.offsetHeight > this.vehs.scrollTop + this.vehs.clientHeight)) this.vehs.scrollTop = on.offsetTop - 30;
    }
    // 車両の列も先に実測し、残りの領域だけで戦域全体と出撃ボタンを収める。
    const L = this.sq.offsetWidth ? this.sq.offsetLeft + this.sq.offsetWidth + 6 : Math.ceil(parseFloat(getComputedStyle(this.top).paddingLeft));
    const edge = this.card.offsetLeft - 6, vx = edge - this.vehs.offsetWidth;
    if (vo.length && this.vehs.style.left !== vx + 'px') this.vehs.style.left = vx + 'px';
    const Rx = vo.length ? vx - 6 : edge;
    const W = Rx - L, H = this.mapw.clientHeight;
    const R = d.rect, pad = 23; // 出撃ボタンの半径（CSS px）
    if (W <= pad * 2 || H <= pad * 2) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const ppm = Math.min((W - 2 * pad) / (R[2] - R[0]), (H - 2 * pad) / (R[3] - R[1]));
    const ox = W / 2 - ((R[0] + R[2]) / 2) * ppm, oz = H / 2 - ((R[1] + R[3]) / 2) * ppm;
    const toXY = (x, z) => [ox + x * ppm, oz + z * ppm];
    const key = W + 'x' + H + '|' + L + '|' + Rx + '|' + R.join(',') + '|' + d.mapKey;
    if (this.cache.map !== key) {
      this.cache.map = key;
      this.cv.style.left = this.pts.style.left = L + 'px';
      this.pts.style.width = W + 'px';
      this.mapw.style.setProperty('--map-center', (L + W / 2) + 'px');
      const cv = this.cv;
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      const c = cv.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = '#0d1012'; c.fillRect(0, 0, W, H);
      c.imageSmoothingEnabled = true;
      c.drawImage(d.img, ox, oz, d.img.width * WAR_PX * ppm, d.img.height * WAR_PX * ppm);
      // 格子（100m）
      c.strokeStyle = 'rgba(255,255,255,0.07)'; c.lineWidth = 1;
      for (let x = Math.ceil(R[0] / 100) * 100; x <= R[2]; x += 100) { const [px] = toXY(x, 0); c.beginPath(); c.moveTo(px, 0); c.lineTo(px, H); c.stroke(); }
      for (let z = Math.ceil(R[1] / 100) * 100; z <= R[3]; z += 100) { const [, pz] = toXY(0, z); c.beginPath(); c.moveTo(0, pz); c.lineTo(W, pz); c.stroke(); }
      drawWarMarks(c, d.m, d.myTeam, toXY, 1.15);
      // 分隊の仲間（緑）・味方（青）・自分の倒れた所（×）
      for (const q of d.dots) {
        const [x, y] = toXY(q.x, q.z);
        if (q.me) { c.strokeStyle = '#ffd34a'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x - 5, y - 5); c.lineTo(x + 5, y + 5); c.moveTo(x + 5, y - 5); c.lineTo(x - 5, y + 5); c.stroke(); continue; }
        if (q.rl) { c.strokeStyle = 'rgba(210,216,220,.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 6, y + 6); c.lineTo(x, y - 6); c.lineTo(x + 6, y + 6); c.moveTo(x, y - 6); c.lineTo(x, y - 11); c.stroke(); continue; } // 使えないビーコン
        c.fillStyle = q.sq ? '#6ee07a' : tcA(TC.ally, 0.85);
        c.beginPath(); if (q.sq) c.rect(x - 3.5, y - 3.5, 7, 7); else c.arc(x, y, 2.6, 0, Math.PI * 2); c.fill();
      }
    }
    // 出撃の場所の印（押せる）は、場所と選び方が変わったときだけ作り直す（押している間に消えないように）
    //  仲間の印は動くので、作り直さずに位置だけ動かす（11-27: 仲間が動くたびに作り直して、本陣を押した指が消えた印に当たり、
    //  重なった仲間の印が選ばれて本陣から離れた所に出ていた）。仲間の印は下に（本陣・拠点・ビーコンの印が上で、押せる）
    // 選んだ乗り物の場所（地図の上の小さな印。押せない）
    const sv = vo.find(o => o.id === d.sel && !o.gar), byGar = String(d.sel).startsWith('gar:');
    const k2 = W + 'x' + H + '|' + L + '|' + Rx + '|' + d.rect.join(',') + '|' + po.map(o => o.id + (o.id === d.sel ? '*' : '') + (o.ng ? '-' : '')).join(',') + '|' + (sv ? sv.id : byGar ? 'gar' : '');
    const ord = po.filter(o => o.mate).concat(po.filter(o => !o.mate)).concat(sv ? [{ ...sv, vm: true }] : []);
    if (this.cache.pts !== k2) {
      this.cache.pts = k2;
      patchHTML(this.pts, ord.map(o => { const [x, y] = toXY(o.x, o.z); if (o.vm) return `<div class="dps-p vm" style="left:${x}px;top:${y}px"><i></i></div>`; return `<div class="dps-p${o.id === d.sel || (o.hq && byGar) ? ' on' : ''}${o.hq ? ' hq' : ''}${o.mate ? ' mate' : ''}${o.id === 'rally' ? ' bcn' : ''}${o.ng ? ' ng' : ''}" data-btn="dsel" data-sub="${o.id}" role="button" style="left:${x}px;top:${y}px"><b>${esc(o.label)}</b></div>`; }).join(''));
    } else {
      for (const o of ord) {
        if (!o.mate) continue;
        const e = this.pts.querySelector(`[data-sub="${o.id}"]`); if (!e) continue;
        const [x, y] = toXY(o.x, o.z), l = Math.round(x) + 'px', t = Math.round(y) + 'px';
        if (e.style.left !== l) e.style.left = l;
        if (e.style.top !== t) e.style.top = t;
      }
    }
  }
}
