// HUD: ボタン、ミニマップ、方位、目的、出来事、隊員、体力、弾、字幕、照準、命中、被弾の向き、円形メニュー、HUDの編集
import { STICK_DEF, BTN, INFO, ICONS, VEH_BTNS, DRIVE_BTNS, DRIVE_HIDE_INFO, VBTN, VEH_PROFILES, SYNC_KEYS, isCommon, isSynced, isVSynced, VALL, infOv, vehOv, editIds, copyLayout, syncAllLayouts } from './hudlayout.js';
import { VEH } from '../war/vehicles.js';
import { shareLayout } from './hudshare.js';
import { onTap } from './input.js';
import { C, CS, LH, isWallish } from '../engine/world.js';
import { M } from '../engine/data/materials.js';
import { WEAPONS, zoomsOf, zoomOf, opticOf } from '../engine/data/weapons.js';
// 今ののぞき方の短い名前（倍率・等倍・横の照準器・上の照準器）
const zlab = (wi, en) => { const o = opticOf(wi); return o.cant ? (o.roll ? (en ? 'CANT' : '横') : (en ? 'TOP' : '上')) : o.zoom <= 1.06 ? (en ? '1x' : '等倍') : (en ? o.zoom + 'x' : o.zoom + '倍'); };
import { GEAR, LONG } from '../engine/data/equipment.js';
import { MELEE_W, MELEE_SLOT } from '../engine/data/melee.js';
import { ammoCount } from '../engine/actor.js';
import { warPlanImage, drawWarMarks, WAR_PX } from './warplan.js';
import { DeployScreen } from './deployscreen.js';
import { initCaps } from './capfit.js';
import { ITEM_ICONS, weaponIcon } from './icons.js';
import { setTeamCols, TC, tcA } from './teamcol.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const svg = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] || ''}</svg>`;
const TEAMCOL = { gold: '#e8b830', red: '#e5483f', blue: '#3d8cf0' };
const TEAMJA = { gold: '全員', red: '赤', blue: '青' };

// 席の役割の印（d 運転・dg 運転して撃つ・g 撃つ席・c 車長・f 自分の銃で撃てる・p 守られる席）
const SEAT_ICON = {
  d: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M4.5 12h15M12 12v7.5" stroke="currentColor" stroke-width="2.2"/>',
  dg: '<circle cx="9" cy="14" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3.5 14h11" stroke="currentColor" stroke-width="2"/><path d="M13 6h9v2.6h-9z" fill="currentColor"/>',
  g: '<path d="M3 13h9v-3h4v3h6v2.6h-6v3h-4v-3H3z" fill="currentColor"/>',
  c: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/>',
  f: '<path d="M3 13h13l2-2h3v3h-3l-1 1H9l-2 4H5l1-4H3z" fill="currentColor"/>',
  p: '<path d="M12 3l7 3v5.5c0 4.6-3 8-7 9.5-4-1.5-7-4.9-7-9.5V6z" fill="none" stroke="currentColor" stroke-width="2.2"/>',
};
const seatIco = (r) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SEAT_ICON[r] || SEAT_ICON.p}</svg>`;
const SEAT_ROLE = { d: '運転', dg: '運転・砲', g: '射撃', c: '車長', f: '銃が撃てる', p: '守られる' };
// 席の見取り図（12-04 10:53「1 と 2 の組み合わせ」）: 車を上から見た図（前が上）に席を並べ、役割の印を付ける。いつも出しておく。
//  並びは実物の左右・前後の順（近い席は同じ列・段）で、席の間は SM_G px あける（実物の比だと LUV の席が重なって押しにくかった）
const SM_G = 31;
const smRanks = (vals) => { const u = []; for (const v of [...vals].sort((a, b) => a - b)) if (!u.length || v - u[u.length - 1] > 0.3) u.push(v); return (v) => { let k = 0; for (let i = 0; i < u.length; i++) if (u[i] <= v + 1e-6) k = i; return k; }; };
const swapMark = '<svg class="sm-swap" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5h11l-3-3M14 11H3l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function seatMapHTML(V, outside = false) {
  // 列: 左（車の +x）から。段: 前（+z）から
  const cx = smRanks(V.seats.map(q => -q.x)), cz = smRanks(V.seats.map(q => -q.z));
  const nx = Math.max(...V.seats.map(q => cx(-q.x))) + 1, nz = Math.max(...V.seats.map(q => cz(-q.z))) + 1;
  // 車外の一時表示は最大3列。長い車体でも編集枠の中に収める。
  const cols = outside ? Math.min(3,V.seats.length) : nx;
  const rows = outside ? Math.ceil(V.seats.length / cols) : nz;
  const w = (cols - 1) * SM_G + 38, h = (rows - 1) * SM_G + 40;
  const seats = V.seats.map((q, i) => `<div class="sm-s${q.swap ? ' swap' : ''}${q.braking ? ' braking' : ''}${q.mine ? ' me' : q.taken ? ' tk' : ''}${q.sq ? ' sq' : ''}" data-btn="seat${i}" role="button" aria-label="${i + 1} ${q.n}（${SEAT_ROLE[q.role] || ''}${q.who ? '・' + q.who : ''}）${q.braking ? '停車待ち' : q.swap ? '長押しで交代' : ''}" style="left:${19 + (outside ? i % cols : cx(-q.x)) * SM_G}px;top:${21 + (outside ? Math.floor(i / cols) : cz(-q.z)) * SM_G}px">${seatIco(q.role)}${q.swap || q.braking ? swapMark : ''}<b>${i + 1}</b></div>`).join('');
  return `<div class="sm-map"><div class="sm-car" style="width:${w}px;height:${h}px"><i class="sm-front"></i>${seats}</div></div>`;
}
export class Hud {
  constructor(stage, root) {
    this.stage = stage; this.root = root;
    this.S = {}; this.on = false; this.mode = { pve: true, pvp: false };
    this.btn = {}; this.info = {};
    this.cache = {};
    this.feedItems = [];
    this.dmgArcs = [];
    this.stickHome = null;
    this._build(); initCaps();
    stage.onLayout(() => { this.layout(); this._placeEditBar?.(); });
  }
  _build() {
    const r = this.root;
    r.innerHTML = '';
    // スコープの像（外側の黒）はいちばん下に置く。上に置くと、ミニマップ・体力・弾数・味方・方位などが黒に隠れていた（11-12 22:05）
    this.scope = el('div', 'hud-scope', '<div class="ret"></div>'); r.appendChild(this.scope);
    this.booster = el('div', 'hud-booster', '<i class="foot"></i><i class="hinge"></i><i class="dial"></i>');
    r.appendChild(this.booster);
    // 大規模戦: 世界の上の印（拠点・味方）を描く透明な画面と、出撃の場所を選ぶ板
    this.ov = document.createElement('canvas'); this.ov.className = 'hud-ov'; r.appendChild(this.ov); this.ovCtx = this.ov.getContext('2d');
    this.deployEl = el('div', 'hud-deploy'); r.appendChild(this.deployEl);
    // 情報
    // ミニマップ: タップで地図を開く（地図のボタンの代わり）
    const mm = el('div', 'hud-mm'); const mc = document.createElement('canvas'); mc.width = 240; mc.height = 240; mm.appendChild(mc); mm.appendChild(el('div', 'hud-mm-n', 'N')); mm.appendChild(el('div', 'hud-mm-x', svg('expand')));
    mm.dataset.btn = 'map'; mm.setAttribute('role', 'button'); mm.setAttribute('aria-label', '地図を開く');
    this.info.minimap = mm; this.mmCanvas = mc; this.mmCtx = mc.getContext('2d');
    this.info.compass = el('div', 'hud-compass', '<div class="hud-compass-in"></div><div class="hud-compass-tick"></div>');
    this.info.obj = el('div', 'hud-obj');
    this.info.feed = el('div', 'hud-feed');
    this.info.squad = el('div', 'hud-squad');
    this.info.vitals = el('div', 'hud-vitals', '<div class="sqp"><span>分隊ポイント</span><b>0</b><em></em></div><div class="hp"><i></i><b></b></div><div class="stg"><u></u></div><div class="plates"></div><div class="st"></div>');
    this.info.ammo = el('div', 'hud-ammo', '<div class="mode"></div><div class="row"><div class="cnt"><b>0</b><span>/0</span></div></div><div class="mags"></div>');
    this.info.subs = el('div', 'hud-subs'); this.subs = this.info.subs;
    // 乗り物の様子（12-04）: 車の名前・席・速さ（銃座は銃の熱）・車の傷み。乗り物の HUD で動かせる
    this.info.vehp = el('div', 'hud-veh', '<div class="nm"><b></b><span></span></div><div class="row"><span class="sp"></span><div class="bar"><i></i></div></div>'); this.vehEl = this.info.vehp;
    // 席の一覧: 押せる札（data-btn="seat0"〜）
    this.info.board = el('div', 'hud-seats outside hidden');
    this.info.seats = el('div', 'hud-seats'); this.seatsEl = this.info.seats;
    for (const [id, e] of Object.entries(this.info)) { e.dataset.info = id; r.appendChild(e); }
    // 中央の物
    // 戦車の照準（砲手がのぞいた時・車長が 3 倍にした時）: 細い十字と距離の目盛り
    this.tsight = el('div', 'hud-tsight', '<i class="h"></i><i class="v"></i><i class="m m1"></i><i class="m m2"></i><i class="m m3"></i>'); r.appendChild(this.tsight);
    // 潜望鏡の枠（戦車・装甲車の中の一人称）: 黒い面に窓の穴（three: 3 つ並び・one: 横長 1 つ）
    // 潜望鏡の枠（12-05 00:13「戦車の運転席の一人称視点おかしいよ。これだとヘルメット被ってるみたいなもんじゃん」: 前は画面の 3 割ほどの
    //  小さな窓 3 つで、残りは黒かった）。今は画面のほとんどが見え、並んだ 3 つの潜望鏡の細い仕切りと、角の丸いふちの影だけ（T-90 は横長の 1 つ）
    const rr = (x, y, w, h, r) => `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
    const p3 = 'M0 0H1000V460H0Z ' + rr(14, 22, 318, 418, 26) + ' ' + rr(341, 14, 318, 432, 22) + ' ' + rr(668, 22, 318, 418, 26), p1 = 'M0 0H1000V460H0Z ' + rr(14, 34, 972, 392, 34);
    this.peri = el('div', 'hud-peri', `<svg viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true"><path class="p3" fill-rule="evenodd" d="${p3}"/><path class="p1" fill-rule="evenodd" d="${p1}"/></svg><i class="pv"></i>`); r.insertBefore(this.peri, r.firstChild); // ほかの HUD の下に
    this.cross = el('div', 'hud-cross', '<i class="c"></i><i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i>'); r.appendChild(this.cross);
    this.reticle = el('div', 'hud-reticle'); r.appendChild(this.reticle);
    // 息の残り（息止めの間と、戻るまで。構えているときだけ）
    this.breathEl = el('div', 'hud-breath', '<i></i>'); r.appendChild(this.breathEl);
    // バイポッドが立っている印
    this.rfEl = el('div', 'hud-rf'); r.appendChild(this.rfEl);
    // 照準の下には修理対象の耐久率だけを出す。
    this.repEl = el('div', 'hud-rep'); r.appendChild(this.repEl);
    // バイポッドを立てている間だけ、残弾の数字の右に小さな印（11-27 20:22「『バイポット』の文字は邪魔。残弾の横に展開時のみ小さいアイコン」）
    this.bipEl = el('i', 'bipi', '<svg viewBox="0 0 24 24"><path d="M2 7.5h20" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><rect x="12" y="6" width="5" height="4" rx="1" fill="currentColor"/><path d="M14.5 10l-4.5 10M14.5 10l4.5 10M8.5 20h3M18 20h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>');
    this.info.ammo.querySelector('.row').appendChild(this.bipEl);
    this.hitm = el('div', 'hud-hit', '<i></i><i></i><i></i><i></i>'); r.appendChild(this.hitm);
    // 点（大規模戦）: 照準の下に合計と内訳。続けて入ると足していく
    this.ptsEl = el('div', 'hud-pts', '<div class="kl"></div><div class="tot"></div><div class="rs"></div>'); r.appendChild(this.ptsEl);
    // ダウン中にあきらめて出撃の画面へ（大規模戦。指だと2回押す。11-19 18:16）
    this.giveup = el('div', 'hud-giveup', '<b>GIVE UP</b><span>出撃の画面へ</span>'); this.giveup.dataset.btn = 'giveup'; this.giveup.setAttribute('role', 'button'); r.appendChild(this.giveup);
    // 倒れている間の表示（大規模戦）: 「倒れた」・残りの帯と秒・起こしている人／近い味方と衛生
    this.downP = el('div', 'hud-downp', '<b class="t">倒れた</b><div class="bar"><i></i><s></s><u></u></div><div class="s"><span class="sec"></span><span class="sub"></span></div>'); r.appendChild(this.downP);
    // 倒された武器
    this.downW = el('div', 'hud-downw'); r.appendChild(this.downW);
    this.dmg = el('div', 'hud-dmg'); r.appendChild(this.dmg);
    this.prog = el('div', 'hud-prog', '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" class="bg"/><circle cx="32" cy="32" r="26" class="fg"/></svg><div class="lb"></div>'); r.appendChild(this.prog);
    this.prompt = el('div', 'hud-prompt'); r.appendChild(this.prompt);
    this.banner = el('div', 'hud-banner'); r.appendChild(this.banner);
    this.mirror = el('div', 'hud-mirror'); r.appendChild(this.mirror);
    // のぞいている間（ミラー・オプティワンド）
    this.peekEl = el('div', 'hud-peek', '<div class="pk-hint">スワイプで見回す・動くと戻る</div><div class="pk-x" data-btn="peekx" role="button">戻る</div>'); r.appendChild(this.peekEl);
    // ダッシュの印（12-11 12:02「ジョイスティックの上のダッシュは消して。HUD 設定のダッシュの範囲設定のときだけダッシュアイコン」）:
    //  遊んでいる間は出さず、HUD の設定でスティックを選んでいる時だけ走る人の絵で出す
    this.stickEl = el('div', 'hud-stick', '<div class="knob"></div><div class="spr" aria-label="ダッシュ"><svg viewBox="0 0 24 24" width="18" height="18"><circle cx="14.5" cy="4.2" r="2.1" fill="currentColor"/><path d="M8 21l3.2-5.6 2.6 2.2V22M11.2 15.4l1.4-6.1-3.4 1.4-2 3.3M12.6 9.3l2.4 2.9 3.4.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg></div>'); this.stickEl.dataset.edit = 'stick'; r.appendChild(this.stickEl);
    // スコア表（対戦）: 画面上部のスコアをタップ（PC は Tab）で開く。表をタップで閉じる
    this.boardEl = el('div', 'hud-board'); this.boardEl.dataset.btn = 'board'; r.appendChild(this.boardEl);
    this.radialEl = el('div', 'hud-radial'); r.appendChild(this.radialEl);
    // ボタン
    for (const [id, b] of Object.entries(BTN)) {
      const e = el('div', 'hb' + (b.group ? ' hb-' + b.group : ''), (b.icon && b.icon !== 'wpn' ? svg(b.icon) : '') + '<span class="lb"></span><span class="ct"></span>');
      e.dataset.btn = id;
      e.setAttribute('role', 'button'); e.setAttribute('aria-label', b.name);
      r.appendChild(e);
      this.btn[id] = e;
    }
    this.btn.team.querySelector('.lb').textContent = '全員';
    // リロードの進み（11-26 22:56）: ボタンのまわりの矢印の輪が、リロードが終わるまでに一周する（銃・リロードの種類ごとの時間どおり）
    this.btn.reload.insertAdjacentHTML('beforeend', '<svg class="rl-prog" viewBox="-3 -3 46 46" aria-hidden="true"><circle cx="20" cy="20" r="18" class="t"/><circle cx="20" cy="20" r="18" class="f" transform="rotate(-90 20 20)"/><g class="h"><path d="M24.6 2 L19.4 -1.6 L19.4 5.6z"/></g></svg>');
  }
  // 編集を開き直した際に、以前の操作・確認待ちのイベントを引き継がない。
  _createEditBar() {
    this.editBar = el('div', 'hud-editbar', `<div class="r1"><button class="prof" data-p="prof" hidden aria-label="編集する HUD（歩兵・乗り物）を切り替える">歩兵</button><div class="grip" role="button" aria-label="この欄を動かす"><i></i><i></i><i></i></div><select class="nm" aria-label="編集する項目"></select><button data-a="sync" hidden aria-label="この項目の場所・大きさ・濃さを歩兵の HUD と同じにする">歩兵と同期</button><button data-a="hide">隠す</button></div>
      <div class="r2"><label>大きさ <input type="range" min="0.6" max="1.8" step="0.05" data-k="s"></label>
      <label>濃さ <input type="range" min="0.15" max="1" step="0.05" data-k="o"></label></div>
      <label class="sprl" hidden>ダッシュの位置 <input type="range" min="1" max="2.4" step="0.05" data-k="spr"></label>
      <div class="r4" aria-label="配置の共有・選んだ項目の位置調整"><button data-a="copy" aria-label="配置をコピー">配置コピー</button><button data-a="paste" aria-label="配置を読み込む">配置読込</button><button data-n="l" aria-label="左へ 1">◀</button><button data-n="u" aria-label="上へ 1">▲</button><button data-n="d" aria-label="下へ 1">▼</button><button data-n="r" aria-label="右へ 1">▶</button></div>
      <div class="r3"><button data-a="reset1">元に戻す</button><button data-a="syncAll" hidden aria-label="乗り物のどの組でも、同じ項目を一度にそろえる（歩兵と共通の物は歩兵と、乗り物だけの物は乗り物どうしで）">すべて同期</button><button data-a="resetAll">すべて初期化</button><button data-a="discard" aria-label="保存せずに戻る">戻る</button><button data-a="done" class="pri">保存</button></div>`);
    this.root.appendChild(this.editBar);
  }
  setSettings(s) {
    this.S = s; this.root.style.setProperty('--subbg', String(s.subBg ?? 0.42));
    // 照準の大きさ・濃さ・ヒットマーカーの色（設定）
    setTeamCols(s);
    const R = this.root.style, hc = s.hitCol || {};
    R.setProperty('--cs', String(s.crossSize ?? 1)); R.setProperty('--co', String(s.crossOpacity ?? 1));
    R.setProperty('--hit-body', hc.body || '#ffffff'); R.setProperty('--hit-head', hc.head || '#ff6200'); R.setProperty('--hit-armor', hc.armor || '#3d7dff'); R.setProperty('--hit-kill', hc.kill || '#ff2a1f');
    this.layout();
  }
  setMode(m) {
    this.mode = m;
    // 対戦: 画面上部のスコア（目的の欄）をタップするとスコア表（専用のボタンはない）
    // 弾の欄は見るだけ（弾数と、予備の弾倉ごとの残り）。指は通して、上から動かし始めても見回せる
    if (this.info.obj) { if (m && (m.pvp || (m.war && !m.range))) { this.info.obj.dataset.btn = 'board'; this.info.obj.setAttribute('role', 'button'); this.info.obj.setAttribute('aria-label', 'スコア表を開く'); } else { delete this.info.obj.dataset.btn; this.info.obj.removeAttribute('role'); } }
    this.layout();
  }
  show(on) { this.on = on; this.root.classList.toggle('on', on); }
  // 押したのは受け取ったが、今はできない（0.1.158）: ボタンを一瞬暗くする。文字・音は出さない。続けて押しても、押すたびに見える
  //  e: 押した部品（席の札・出撃の画面の札など）。なければ、その名前のボタン
  nope(b, e) { this._cue(e && e.isConnected ? e : this.btn[b] || this.root.querySelector(`[data-btn="${b}"]`), 'nope'); }
  // 押したのは受け取った（要請を短く押した時など、押し方が違って何も起きない）: ボタンの絵が小さく動く
  nudge(b, e) { this._cue(e && e.isConnected ? e : this.btn[b], 'nudge'); }
  //  ボタンの濃さ（設定）を変えても見えるよう、濃さではなく明るさを変える。部品の class には触らない（表示の状態と混ざらない）
  _cue(e, k) {
    const C = this.cues || (this.cues = { nope: 0, nudge: 0 }); C[k]++;
    const t = e && e.isConnected && (k === 'nudge' ? e.querySelector('svg') || e : e); if (!t || !t.animate) return;
    if (t._cue) t._cue.cancel();
    t._cue = k === 'nudge' ? t.animate([{ transform: 'none' }, { transform: 'translateY(-3px)', offset: 0.3 }, { transform: 'translateY(1.5px)', offset: 0.65 }, { transform: 'none' }], { duration: 220 })
      : t.animate([{ filter: 'none' }, { filter: 'brightness(.25) saturate(.4)', offset: 0.35 }, { filter: 'none' }], { duration: 280, easing: 'ease-out' });
  }

  k() { return Math.max(0.8, Math.min(1.35, this.stage.h / 390)) * (this.S.hudScale || 1); }
  posOf(def, ov, raw = false) {
    const st = this.stage, sf = st.safe, k = this.k();
    // 置き場所の基準（左・真ん中・右）を変えた項目（def.axv）: 前の基準で動かした場所は使わない（12-04 15:21「座席の hud 見切れてる…hud 設定にも出てこない」:
    //  0.1.90 で席の見取り図の基準を真ん中から左へ替え、前に真ん中から動かした数が左の端からの数になって画面の外へ出ていた）
    if (ov && ov.x != null && def.axv && ov.ax0 !== def.ax) ov = { ...ov, x: null, y: null };
    const x = (ov && ov.x != null) ? ov.x : def.x, y = (ov && ov.y != null) ? ov.y : def.y;
    if (ov && ov.ay) def = { ...def, ay: ov.ay };
    let px, py;
    const left = this.S.handed === 'left' ? (def.ax === 'l' ? 'r' : def.ax === 'r' ? 'l' : 'c') : def.ax;
    if (left === 'l') px = sf.l + x * k; else if (left === 'r') px = st.w - sf.r - x * k; else px = st.w / 2 + (this.S.handed === 'left' ? -x : x) * k;
    if (def.ay === 't') py = Math.max(sf.t, 6) + y * k; else if (def.ay === 'b') py = st.h - Math.max(sf.b, 4) - y * k; else py = st.h / 2 + y * k;
    if (raw) return [px, py];
    // 真ん中の点は画面の中に（動かした場所が画面の大きさの違いで外へ出ても、押せて見える）
    px = Math.max(sf.l + 12, Math.min(st.w - sf.r - 12, px)); py = Math.max(12, Math.min(st.h - 12, py));
    return [px, py];
  }
  // 乗り物の HUD の組（乗っている間・編集で選んだ間。'g.d' 地上・運転 など。歩兵なら null）。設定は hud（歩兵）と hudVeh[組]
  get profL() { return this.editing ? (this.editProf && this.editProf !== 'inf' ? this.editProf : null) : (this.vehProf || null); }
  get vehL() { return !!this.profL; }
  // 画面に応じて変わる既定値は、通常表示と編集を開始する位置で共用する。
  _layoutDef(id, def, ov) {
    const { w, h, safe } = this.stage, k = this.k();
    if (id === 'nade' && ov.y == null) {
      const height = (h - Math.max(6, safe.t) - Math.max(4, safe.b)) / k;
      return { ...def, y: Math.min(def.y, height - 138) };
    }
    if (id === 'i_board' && ov.x == null) {
      // 車外だけ。歩兵の操作列と照準の間へ寄せ、乗車中の保存位置は使わない。
      const room = (w / 2 - Math.max(safe.l, safe.r)) / k;
      return { ...def, x: Math.max(65, Math.min(294, room - 65)) };
    }
    if (id === 'i_feed' && ov.x == null && ov.y == null) {
      const room = (w / 2 - Math.max(safe.l, safe.r)) / k;
      const width = Math.min(def.w, Math.max(144, room - 186));
      return { ...def, w: width, x: 52 + width / 2 };
    }
    if (id === 'i_ammo' && ov.x == null && ov.y == null) {
      // 保存済みの中央基準を変えず、既定時は近接としゃがむの間に置く。
      const edge = this.S.handed === 'left' ? safe.l : safe.r;
      return { ...def, x: (w / 2 - edge) / k - 106, y: 34 };
    }
    return def;
  }
  layout() {
    if (!this.stage.w) return;
    const prof = this.profL, vehL = !!prof;
    const pq0 = vehL && VEH_PROFILES.find(q => q.id === prof), arrowsP = !!(pq0 && pq0.drive && pq0.cat !== 'air' && this.S.vehCtl === 'arrows');
    const k = this.k(), H = (vehL ? (this.S.hudVeh || {})[prof] : this.S.hud) || {};
    const { w, safe } = this.stage;
    const room = (w / 2 - Math.max(safe.l, safe.r)) / k;
    const editable = this.editing && new Set(editIds(pq0, this.S.vehCtl));
    const op = this.S.hudOpacity ?? 0.85;
    for (const [id, def0] of Object.entries(BTN)) {
      // 投げ物のボタン（大規模戦）は、前の「投げ物・装備」のボタンを動かしていればその場所を引き継ぐ
      const e = this.btn[id], ov = vehL ? vehOv(this.S, prof, id) : infOv(H, id);
      const vb = vehL && VBTN[prof] && VBTN[prof][id], def = vb ? { ...def0, ...vb } : def0;
      let hide = !!ov.hide;
      // 乗り物の HUD: 乗り物で使わないボタンは出さない。歩兵の HUD: 乗り物だけのボタン（席・視点）は出さない
      if (vehL ? !VEH_BTNS.has(id) : def.vehOnly) hide = true;
      const driveP = !!(pq0 && pq0.drive);
      if (driveP && !DRIVE_BTNS.has(id)) hide = true; // 運転の組: 自分の銃の道具は出さない
      // 運転の矢印: 運転の HUD（地上）で、設定が矢印ボタンの時だけ
      if (def.arrow && !(vehL && arrowsP)) hide = true;
      if (def.pve && !this.mode.pve) hide = true;
      if (def.pvpOnly && !this.mode.pvp) hide = true;
      if (def.pvp && !this.mode.drone) hide = true;
      if (def.noWar && this.mode.war) hide = true;
      if (def.rangeOnly && !this.mode.range) hide = true;
      if (def.warOnly && !this.mode.war) hide = true;
      // 設定で消したボタン（左の射撃）: 配置を動かしたことがあっても消す（動かすと設定が効かなくなっていた）
      const offBySetting = (!!def.opt && this.S[def.opt] === false) || (!!def.optOn && this.S[def.optOn] !== true); // 左の射撃・息止め・ジャンプ（11-26）
      if (offBySetting) hide = true;
      if (editable) hide = !editable.has(id);
      e.classList.toggle('hidden', hide);
      // 上端に余白があると上基準の包帯と下基準の投げ物が近づく。
      const pos = this._layoutDef(id, def, ov);
      const [x, y] = this.posOf(pos, ov);
      const s = (ov.s || 1) * def.s * k;
      const wdt = def.w ? def.w * (ov.s || 1) * k : s;
      e.style.left = (x - wdt / 2) + 'px'; e.style.top = (y - s / 2) + 'px'; e.style.width = wdt + 'px'; e.style.height = s + 'px';
      e.style.opacity = this.editing && (ov.hide || offBySetting) ? 0.25 : (ov.o ?? op);
      e.style.setProperty('--bs', s + 'px');
    }
    for (const [id, def] of Object.entries(INFO)) {
      const e = this.info[id], ov = vehL ? vehOv(this.S, prof, 'i_' + id) : H['i_' + id] || {};
      // 中央基準で保存済みの弾数欄はそのまま。既定だけ右下の近接としゃがむの間へ置く。
      const auto = ov.x == null && ov.y == null;
      const pos = this._layoutDef('i_' + id, def, ov);
      const [x, y] = this.posOf(pos, ov);
      if (id === 'feed') e.style.width = auto ? pos.w + 'px' : '';
      if (id === 'ammo') e.classList.toggle('auto-ammo', auto);
      if (id === 'compass' || id === 'obj') {
        // 丸ボタンに見えないタップ領域もかぶせない。目盛りの中心は動かさない。
        e.style.width = auto ? Math.max(160, Math.min(def.w, 2 * (room - 226))) + 'px' : '';
        e.classList.toggle('compact-score', id === 'obj' && auto && room < 374);
      }
      const sc = (ov.s || 1) * k;
      e.style.left = x + 'px'; e.style.top = y + 'px';
      e.style.transform = `translate(-50%,-50%) scale(${sc})`;
      e.classList.toggle('hidden', editable ? !editable.has('i_' + id) : id === 'board' || !!ov.hide || (!!(pq0 && pq0.drive) && DRIVE_HIDE_INFO.has(id)) || (id === 'squad' && !((this.mode.pve && !this.editing) || (this.mode.war && !this.mode.range && this.S.squadList))) || (id === 'minimap' && this.S.minimap === false) || (id === 'subs' && (this.mode.war || (this.S.subtitles === false && !this.editing))) || ((id === 'vehp' || id === 'seats') && !vehL));
      // 未設定の情報欄は既存の濃さ。指定時は編集・プレイ両方に適用する。
      e.style.opacity = this.editing && ov.hide ? 0.25 : (ov.o ?? '');
    }
    // 移動スティック: 位置（固定のとき・待っているときの場所）・大きさ・濃さ・ダッシュの判定位置は HUD の設定（H.stick）
    const so = vehL ? vehOv(this.S, prof, 'stick') : H.stick || {};
    const [sx, sy] = this.posOf(STICK_DEF, so);
    this.stickHome = { x: sx, y: sy, s: k * (so.s || 1), o: so.o ?? 0.55, spr: so.spr ?? 1.25 };
    this.stickEl.classList.toggle('sel', this.editing && this.sel === 'stick');
    // 乗り物の同乗の HUD（運転しない席）: 移動スティックは使わない（03:42）
    const pq = vehL && VEH_PROFILES.find(q => q.id === prof);
    this.stickEl.classList.toggle('hidden', !!(pq && (!pq.drive || arrowsP)));
    if (!this.stickActive) this._stickIdle();
  }
  // ダッシュの印: スティックの中心から spr×半径 だけ上（指がそこより上へ行くとダッシュ）
  _sprMark(R) {
    const h = this.stickHome, m = this.stickEl.lastChild;
    m.style.top = (R - (h ? h.spr : 1.25) * R) + 'px';
  }
  _stickIdle() {
    const h = this.stickHome; if (!h) return;
    const R = 60 * h.s;
    const e = this.stickEl;
    e.style.left = (h.x - R) + 'px'; e.style.top = (h.y - R) + 'px'; e.style.width = e.style.height = (R * 2) + 'px';
    e.classList.remove('act');
    e.classList.toggle('show-spr', !!this.editing || !!this.sprLocked);
    e.classList.toggle('spr-on', !!this.sprLocked);
    e.style.opacity = h.o;
    this._sprMark(R);
    e.firstChild.style.transform = this.sprLocked ? `translate(-50%, calc(-50% - ${R * 0.8}px))` : 'translate(-50%,-50%)';
  }
  stick(st, dx, dy, spr, lock) {
    this.sprLocked = !!lock;
    if (!st) { this.stickActive = false; this._stickIdle(); if (!lock) this.stickEl.classList.remove('spr-on'); return; }
    this.stickActive = true;
    const h = this.stickHome || { s: this.k(), o: 0.55, spr: 1.25 };
    const R = 60 * h.s;
    const e = this.stickEl;
    e.classList.add('act'); e.classList.add('show-spr');
    e.style.opacity = Math.min(1, h.o + 0.45);
    e.style.left = (st.ox - R) + 'px'; e.style.top = (st.oy - R) + 'px'; e.style.width = e.style.height = (R * 2) + 'px';
    e.firstChild.style.transform = `translate(calc(-50% + ${(dx || 0) * R}px), calc(-50% + ${(dy || 0) * R}px))`;
    this._sprMark(R);
    e.classList.toggle('spr-on', !!spr);
  }

  // ---- スコア表: d = { title, teams: [{ name, score, cls, rows: [{ name, k, d, a, me, bot, out }] }] } か null
  board(d) {
    const e = this.boardEl;
    if (!d) { if (this._boardKey) { this._boardKey = ''; e.classList.remove('on'); e.innerHTML = ''; } return; }
    const key = JSON.stringify(d);
    if (key === this._boardKey) return;
    this._boardKey = key;
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    let h = `<div class="bd"><div class="bh">${esc(d.title)}<small>タップで閉じる</small></div><div class="bt">`;
    for (const t of d.teams) {
      h += `<div class="tm ${t.cls}"><div class="tn"><b>${esc(t.name)}</b><em>${t.score}</em></div><table><tr><th class="nm">名前</th>${d.sc ? '<th>スコア</th>' : ''}<th>キル</th><th>デス</th><th>アシスト</th><th>K/D</th></tr>`;
      for (const r of t.rows) h += `<tr class="${r.me ? 'me' : ''}${r.out ? ' out' : ''}"><td class="nm">${esc(r.name)}${r.bot ? '<i>BOT</i>' : ''}</td>${d.sc ? `<td class="sc">${r.sc || 0}</td>` : ''}<td>${r.k}</td><td>${r.d}</td><td>${r.a}</td><td>${r.d ? (r.k / r.d).toFixed(2) : r.k.toFixed(2)}</td></tr>`;
      h += '</table></div>';
    }
    h += '</div></div>';
    e.innerHTML = h;
    e.classList.add('on');
  }

  // 建てる物の置き場所（12-10 19:02）: 画面の下のまん中に名前・ポイントと「回す・置く・やめる」（置けない時は「置く」が薄い。理由は出さない）。o: null で隠す
  placeUI(o) {
    if (!this.placeEl) { const d = el('div', 'hud-place', '<div class="pl-h"><b></b><span></span></div><div class="pl-b"><i data-btn="plRot">回す<small>リロード</small></i><i data-btn="plOk" class="ok">置く<small>射撃</small></i><i data-btn="plNo">やめる<small>&nbsp;</small></i></div>'); this.root.appendChild(d); this.placeEl = d; this._plK = ''; }
    const e = this.placeEl;
    if (!o) { if (this._plK) { e.classList.remove('on'); this._plK = ''; } return; }
    const key = o.name + '|' + o.ok;
    if (key === this._plK) return;
    this._plK = key;
    e.querySelector('.pl-h b').textContent = o.name; e.querySelector('.pl-h span').textContent = o.cost + ' pt';
    e.classList.add('on'); e.classList.toggle('bad', !o.ok);
  }
  // ---- 円形メニュー
  // 下投げの境目（11-26 22:29）: 投げ物を持って射撃を押している間、指を置いた所に点線の輪。輪の外へ出すと
  //  輪が橙の線になり「離すと下投げ」。輪の中で離すと上投げ。o: null で隠す
  underRing(o) {
    const e = this.underEl || (this.underEl = (() => { const d = el('div', 'hud-under', '<i></i><b></b>'); this.root.appendChild(d); return d; })());
    if (!o) { e.classList.remove('on', 'arm'); return; }
    e.style.left = o.x + 'px'; e.style.top = o.y + 'px'; e.style.width = e.style.height = (o.r * 2) + 'px';
    e.querySelector('b').textContent = o.arm ? '離すと下投げ' : '外で離すと下投げ';
    e.classList.add('on'); e.classList.toggle('arm', !!o.arm);
  }
  radial(r) {
    const e = this.radialEl;
    if (!r) { this._wheel = null; e.classList.remove('on'); e.innerHTML = ''; this._wheelUnder(null); return; }
    const rs = this.S.radialScale || 1, k = this.k(), R = 92 * k * rs;
    r.scale = k * rs;
    const { safe } = this.stage;
    const fixed = r.anchor && ['comm', 'call', 'nade', 'gad'].includes(r.btn);
    // 開いている間の指移動では札を作り直さず、選択状態だけを更新する。
    if (fixed && this._wheel === r && this._wheelTitle === r.title && this._wheelSafe === safe) {
      for (const item of e.querySelectorAll('.ri, .pk')) item.classList.toggle('sel', +item.dataset.index === r.sel);
      this._wheelUnder(r);
      return;
    }
    e.classList.add('on');
    let cx = r.x, cy = r.y;
    // ボタンから開いた円（11-26 22:51）: 円はボタンのまん中に置いたまま（選ぶ向きもそこから測るので、ずらさない）。名前の札だけ画面の内へ寄せる。
    //  タップで選ぶ円（ボタン以外から開く）は今までどおり円ごと画面の内へ
    if (!r.anchor) { cx = Math.max(R + 40, Math.min(this.stage.w - R - 40, cx)); cy = Math.max(R + 30, Math.min(this.stage.h - R - 30, cy)); if (r.x !== cx || r.y !== cy) { r.x = cx; r.y = cy; } }
    const n = r.items.length, W = this.stage.w, Hh = this.stage.h;
    let h = `<div class="rc" style="left:${cx}px;top:${cy}px;width:${R * 2}px;height:${R * 2}px;--rs:${(k * rs).toFixed(3)}">${r.anchor && r.dz ? `<i class="dz" style="width:${r.dz * 2}px;height:${r.dz * 2}px"></i>` : ''}<div class="mid"></div>`; // mid: 円の真ん中の点（札を並べる基準）。見出しの文字は出さない（01-02 03:57）
    // 投げ物・道具の絵（0.1.158）: ふだんのボタンに出る絵と同じ物を、名前の上に出す
    const pic = (it) => it.icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ITEM_ICONS[it.icon] || ICONS[BTN[r.btn] ? BTN[r.btn].icon : 'gear'] || ''}</svg>` : '';
    let pk = '';
    r.items.forEach((it, i) => {
      if (!it) return; // 空きの場所（並びを決めた円で、その物を持っていない）
      const a = (i / n) * Math.PI * 2;
      let x = Math.sin(a) * R * 0.86, y = -Math.cos(a) * R * 0.86;
      if (r.anchor) { x = Math.max(46 * k * rs, Math.min(W - 46 * k * rs, cx + x)) - cx; y = Math.max(20 * k * rs, Math.min(Hh - 20 * k * rs, cy + y)) - cy; }
      h += `<div data-index="${i}" class="ri${it.icon ? ' ic' : ''}${i === r.sel ? ' sel' : ''}${it.disabled ? ' dis' : ''}" style="left:${R + x}px;top:${R + y}px">${it.label}${it.sub ? `<small>${it.sub}</small>` : ''}${pic(it)}</div>`;
      if (it.icon) pk += `<div data-index="${i}" class="pk${i === r.sel ? ' sel' : ''}${it.disabled ? ' dis' : ''}">${pic(it)}<b>${it.label}</b>${it.sub ? `<small>${it.sub}</small>` : ''}</div>`;
    });
    h += pk + '</div>';
    e.innerHTML = h;
    if (!fixed) { this._wheelUnder(r, true); return; }
    this._wheel = r; this._wheelTitle = r.title; this._wheelSafe = safe;
    // 4・6方向の札を実寸で配置。円と指の起点には触れず、札のまとまりを安全領域に収める。
    const labels = [...e.querySelectorAll('.mid,.ri')].map(node => {
      const angle = Number(node.dataset.index || 0) * Math.PI * 2 / n;
      return { node, rx: node.offsetWidth / 2, ry: node.offsetHeight / 2,
        col: Math.round(Math.sin(angle)), row: node.dataset.index == null ? 0 : -Math.cos(angle) };
    });
    const mid = labels[0];
    const centerWidth = Math.max(...labels.filter(q => !q.col).map(q => q.rx));
    const side = labels.filter(q => q.col);
    const dx = Math.max(R * 0.86, ...side.map(q => centerWidth + q.rx + 4));
    const dy = Math.max(R * 0.86, ...side.map(q => 2 * q.ry + 4),
      ...labels.filter(q => !q.col && q !== mid).map(q => mid.ry + q.ry + 4));
    const shift = (origin, low, high, axis, radius) => {
      const start = Math.min(...labels.map(q => q[axis] - q[radius]));
      const end = Math.max(...labels.map(q => q[axis] + q[radius]));
      return Math.max(low + 2 - origin - start, Math.min(0, high - 2 - origin - end));
    };
    for (const q of labels) { q.x = q.col * dx; q.y = q.row * dy; }
    const sx = shift(cx, safe.l, W - safe.r, 'x', 'rx'), sy = shift(cy, safe.t, Hh - safe.b, 'y', 'ry');
    for (const q of labels) {
      q.node.style.left = R + q.x + sx - 1 + 'px';
      q.node.style.top = R + q.y + sy - 1 + 'px';
    }
    // 選んでいる物の札（絵・名前・数。0.1.158）: 指と手のひらに隠れない所に、もう 1 つ出す。親指は近い方の画面の端から伸びるので、画面の真ん中の側へ。
    //  上の札のとなり → 下の札のとなり → 横の札の外 → 上の札の上 の順に、安全領域に入って、ほかの札と重ならない所。入る所がなければ出さない（円の札はそのまま）
    const P = [...e.querySelectorAll('.pk')]; if (!P.length) { this._wheelUnder(r, true); return; }
    const pw = Math.max(...P.map(q => q.offsetWidth)), ph = Math.max(...P.map(q => q.offsetHeight)), d = cx > W / 2 ? -1 : 1, G = 6 * k * rs;
    const B = labels.map(q => ({ x0: cx + q.x + sx - q.rx, x1: cx + q.x + sx + q.rx, y0: cy + q.y + sy - q.ry, y1: cy + q.y + sy + q.ry, up: !q.col && q !== mid && q.row < 0, dn: !q.col && q !== mid && q.row > 0, far: q.col === d }));
    const up = B.find(q => q.up), dn = B.find(q => q.dn), far = B.find(q => q.far), x0 = (q) => d < 0 ? (q ? q.x0 : cx) - G - pw : (q ? q.x1 : cx) + G, my = (q, s) => (q ? (q.y0 + q.y1) / 2 : cy + s * dy + sy) - ph / 2;
    const top = Math.min(...B.map(q => q.y0));
    const spot = [[x0(up), my(up, -1)], [x0(dn), my(dn, 1)], [x0(far), cy + sy - ph / 2], [cx - pw / 2 + (d < 0 ? Math.min(0, W - safe.r - 2 - cx - pw / 2) : Math.max(0, safe.l + 2 - cx + pw / 2)), top - G - ph]]
      .find(([x, y]) => x >= safe.l + 2 && x + pw <= W - safe.r - 2 && y >= safe.t + 2 && y + ph <= Hh - safe.b - 2 && !B.some(q => x < q.x1 + 2 && x + pw > q.x0 - 2 && y < q.y1 + 2 && y + ph > q.y0 - 2));
    for (const q of P) { if (!spot) { q.remove(); continue; } q.style.left = R - cx + spot[0] + (d < 0 ? pw - q.offsetWidth : 0) - 1 + 'px'; q.style.top = R - cy + spot[1] + (ph - q.offsetHeight) / 2 - 1 + 'px'; }
    this._wheelUnder(r, true);
  }
  // 選ぶ円の札の下に来たボタン（0.1.161）: 札が半透明になったので、下の絵が透けて名前・数と重ならないよう、絵だけ薄くする（.hb.under）。
  //  ボタンの働き・大きさ・場所は変えない。read: 札を並べ直した（重なりを測り直す）。選んでいる物の大きい札は、出ている間だけ数える
  _wheelUnder(r, read) {
    const U = this._under || (this._under = []);
    if (!r || read) { for (const q of U) q.b.classList.remove('under'); U.length = 0; }
    if (!r) return;
    if (read) {
      const R = (q) => q.getBoundingClientRect(), ri = [...this.radialEl.querySelectorAll('.ri')].map(R), pk = [...this.radialEl.querySelectorAll('.pk')].map(q => [+q.dataset.index, R(q)]), hit = (p, q) => p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top;
      for (const b of Object.values(this.btn)) { const v = b.firstElementChild, g = R(v && v.tagName === 'svg' ? v : b); if (!g.width) continue; const on = ri.some(q => hit(g, q)), by = pk.filter(q => hit(g, q[1])).map(q => q[0]); if (on || by.length) U.push({ b, on, by }); }
    }
    for (const q of U) q.b.classList.toggle('under', q.on || q.by.includes(r.sel));
  }

  // ---- 毎こま
  update(v) {
    if (!this.on) return;
    const p = v.p;
    // 大規模戦で倒れている間: 撃つ・動かす類のボタン・照準・弾の数を隠し、
    //  見回し・GIVE UP・メニュー・地図・スコアだけにする（倒れている間は撃てない）
    { const dn = !!(this.mode.war && p && p.alive && p.down && !this.editing); if (this.cache.downed !== dn) { this.cache.downed = dn; this.root.classList.toggle('downed', dn); } }
    if (this.stickEl && this.cache.sprWait !== !!v.sprWait) { this.cache.sprWait = !!v.sprWait; this.stickEl.classList.toggle('spr-wait', !!v.sprWait); }
    // 照準
    const ads = p ? p.ads : 0;
    const optic = v.optic;
    // 照準の十字: 構え始め・やめの途中で出たり消えたりしないよう、消す 0.6・出す 0.45 の幅を持たせる。
    // 開きはなめらかに追い、1px 単位で変える（小数の位置で線がにじんで点滅して見えないように。11-13 20:50）
    const hideNow = this.cache.crossHid ? ads > 0.45 : ads > 0.6;
    this.cache.crossHid = hideNow;
    // 十字が点滅していた本当の原因: 最後の v.hideCross が undefined のとき toggle が「切り替え」になり、毎こま出たり消えたりしていた（!! で真偽に）
    this.cross.classList.toggle('hidden', !!(!p || hideNow || this.S.crosshair === 'none' || v.hideCross));
    if (p && !hideNow) {
      const gt = Math.max(3, Math.min(40, (v.spread || 2) * 5)), now = performance.now(), dtc = Math.min(0.1, Math.max(0, (now - (this.cache.gapT || now)) / 1000));
      this.cache.gapT = now;
      this.cache.gapS = this.cache.gapS == null ? gt : this.cache.gapS + (gt - this.cache.gapS) * (1 - Math.exp(-dtc * 14));
      const g = Math.round(this.cache.gapS);
      if (this.cache.gap !== g) { this.cache.gap = g; this.cross.style.setProperty('--gap', g + 'px'); }
      this.cross.classList.toggle('dot', this.S.crosshair === 'dot');
    }
    {
      const di = v.downInfo, key = di ? [Math.round(di.k * 200), di.full, di.sec, di.rev, di.drag, di.near, di.med].join('|') : '';
      if (this.cache.downP !== key) {
        this.cache.downP = key; this.downP.classList.toggle('on', !!di);
        if (di) {
          this.downP.querySelector('.bar i').style.transform = `scaleX(${di.k.toFixed(3)})`;
          // 切り込み（u）: この回の始まりの位置。その右（s）は、この回では使えない分
          this.downP.querySelector('.bar').style.setProperty('--f', (di.full * 100).toFixed(1) + '%');
          this.downP.classList.toggle('rev', !!di.rev); this.downP.classList.toggle('low', !di.rev && di.k < 0.3);
          this.downP.querySelector('.t').textContent = di.rev ? '起こされている' : '倒れた';
          this.downP.querySelector('.sec').textContent = di.rev ? '' : di.sec + ' 秒';
          this.downP.querySelector('.sub').textContent = di.rev ? di.rev : di.drag ? di.drag + ' が引きずっている' : (di.med != null ? '衛生 ' + di.med + 'm' : di.near != null ? '味方 ' + di.near + 'm' : '近くに味方がいない');
        }
      }
    }
    // 倒した相手の名前と武器（倒された時・死んだ時に 2 秒。game.js の _killedBy）
    { const kb = v.killedBy || ''; if (this.cache.killedBy !== kb) { this.cache.killedBy = kb; this.downW.classList.toggle('on', !!kb); if (kb) this.downW.innerHTML = kb; } }
    // 死んだ後（出撃の画面が出るまで）: 押しても何も起きないボタンと照準を隠す
    { const ka = !!(this.mode.war && p && !p.alive && p.deployed && !this.editing); if (this.cache.kia !== ka) { this.cache.kia = ka; this.root.classList.toggle('kia', ka); } }
    { const gk = v.giveup || 0; if (this.cache.giveup !== gk) { this.cache.giveup = gk; this.giveup.classList.toggle('on', gk > 0); this.giveup.classList.toggle('arm', gk === 2); this.giveup.lastChild.textContent = gk === 2 ? 'もう一度押すと出撃の画面へ' : '出撃の画面へ'; } }
    // 拾う: 近くに拾える弾倉がある間だけ出す
    //  11-27: 倒れた味方の近くでは「引きずる」、引きずっている間は「離す」（絵と文字を変える）
    if (this.btn.pick) {
      const k = v.pick && p && p.alive ? (v.pick === true ? 'pick' : v.pick) : '';
      if (this.cache.pickOn !== k && !this.editing) {
        this.cache.pickOn = k; this.btn.pick.classList.toggle('ads-off', !k);
        if (k) { const sv = this.btn.pick.querySelector('svg'), lb = this.btn.pick.querySelector('.lb'), ic = { drop: 'drag', drag: 'drag', dep: 'drag' }[k] || k; if (sv) sv.innerHTML = ICONS[ic] || ''; if (lb) lb.textContent = { drop: '離す', drag: '引きずる', dep: '回収', pick: '拾う' }[k] || ''; this.btn.pick.classList.toggle('on', k === 'drop' || k === 'stop'); }
      }
    }
    // 近接: テイクダウンできる相手が目の前にいる間は、絵（短剣）と色（薄い赤）を変える（12-07 15:16）
    if (this.btn.melee) {
      const tk = !!(v.take && !this.editing);
      if (this.cache.take !== tk) { this.cache.take = tk; this.btn.melee.classList.toggle('take', tk); const sv = this.btn.melee.querySelector('svg'); if (sv) sv.innerHTML = ICONS[tk ? 'take' : 'melee'] || ''; }
    }
    // 手に持つ物でボタンの絵を変える（11-26）:
    //  C4: 射撃のボタンは「投げる」、構えのボタンは「起爆」（貼った C4 が無い間は起爆を薄く）
    //  投げ物: 射撃のボタンは「投げる」の絵。押したままボタンの外へ指をずらすと「下投げ」の絵と文字（そこで離すと下投げ）
    { const ck = v.c4 ? 'c4|' + (v.c4n > 0 ? 1 : 0) + '|' + (v.c4left > 0 ? 1 : 0) : v.nadeHeld ? 'nd|' + (v.underArm ? 1 : 0) : '';
      if (this.cache.c4k !== ck && !this.editing) {
        this.cache.c4k = ck;
        const sw = (id, icon, lb) => { const e = this.btn[id]; if (!e) return; const sv = e.querySelector('svg'); if (sv) sv.innerHTML = ICONS[icon] || ''; const l = e.querySelector('.lb'); if (l && !(this.mode.war && v.slots && v.slots[id])) l.textContent = lb; };
        if (v.c4) { sw('fire', 'c4throw', '投げる'); sw('ads', 'c4det', ''); this.btn.ads && this.btn.ads.classList.toggle('dis', !(v.c4n > 0)); this.btn.fire && this.btn.fire.classList.toggle('dis', !(v.c4left > 0)); }
        else {
          if (v.nadeHeld) sw('fire', v.underArm ? 'under' : 'nadeThrow', v.underArm ? '下投げ' : ''); else sw('fire', 'fire', '');
          sw('ads', 'ads', ''); this.btn.ads && this.btn.ads.classList.remove('dis'); this.btn.fire && this.btn.fire.classList.remove('dis');
        }
        if (this.btn.fire) { this.btn.fire.classList.toggle('c4', !!v.c4); this.btn.fire.classList.toggle('nade', !!v.nadeHeld); this.btn.fire.classList.toggle('under', !!(v.nadeHeld && v.underArm)); }
        if (this.btn.ads) this.btn.ads.classList.toggle('c4', !!v.c4);
      } }
    // 撃てない間（敵の本陣の中。war/base.js）は、撃つボタンと近接を薄くする
    if (this.cache.noFire !== !!v.noFire && !this.editing) { this.cache.noFire = !!v.noFire; for (const id of ['fire', 'fireL', 'melee']) if (this.btn[id]) this.btn[id].classList.toggle('nof', !!v.noFire); }
    // 息止め: ボタンは構えている間だけ出す。息の残りの棒は、止めている間と戻るまで
    {
      const ws = p && p.ws, on = !!(p && p.alive && ads > 0.6);
      const bk = on ? 1 : 0;
      if (this.btn.breath && this.cache.brOn !== bk && !this.editing) { this.cache.brOn = bk; this.btn.breath.classList.toggle('ads-off', !on); }
      if (this.btn.breath) this._flag('breath', !!(ws && ws.holding));
      const br = ws && ws.br != null ? ws.br : 1, show = !!(on && (br < 0.995 || (ws && ws.holding)));
      const key = show ? Math.round(br * 100) + (ws.gasp > 0 ? 'g' : '') : '';
      if (this.cache.brKey !== key) { this.cache.brKey = key; this.breathEl.classList.toggle('on', show); this.breathEl.classList.toggle('gasp', !!(ws && ws.gasp > 0)); if (show) this.breathEl.firstChild.style.width = (br * 100).toFixed(0) + '%'; }
    }
    { const bo = !!(p && p.alive && p.bip && ads > 0.3); if (this.cache.bip !== bo) { this.cache.bip = bo; this.bipEl.classList.toggle('on', bo); } }
    if (this.cache.rep !== v.rep) {
      this.cache.rep = v.rep;
      this.repEl.textContent = v.rep == null ? '' : v.rep + '%';
      this.repEl.classList.toggle('on', v.rep != null);
    }
    // レンジファインダー: 照準の下に距離
    { const rm = v.rangeM == null ? '' : v.rangeM + ' m'; if (this.cache.rf !== rm) { this.cache.rf = rm; this.rfEl.textContent = rm; this.rfEl.classList.toggle('on', !!rm); } }
    // 拡大鏡は目のずれに少し追従。前方の照準器の点・ホロは独立して残す。
    const bf = v.boosterFx;
    if (bf) {
      const x = (bf.dx * 0.4).toFixed(1), y = (bf.dy * 0.4).toFixed(1), k = bf.k.toFixed(3);
      const key = x + ',' + y + ',' + k;
      if (this.cache.booster !== key) {
        this.cache.booster = key;
        this.booster.style.transform = 'translate(-50%,-50%) translate(' + x + 'px,' + y + 'px) scale(' + (0.7 + 0.3 * bf.k) + ')';
        this.booster.style.opacity = k;
        this.booster.classList.add('on');
      }
    } else if (this.cache.booster) {
      this.cache.booster = null;
      this.booster.classList.remove('on');
    }
    const retOn = !!(optic && ads > 0.85 && !optic.scope);
    { const rc = 'hud-reticle' + (retOn ? ' on ' + optic.kind : ''); if (this.cache.retC !== rc) { this.cache.retC = rc; this.reticle.className = rc; } }
    // 等倍の照準器: 揺れのうち銃が受け持つ分だけ、点が真ん中からずれる（弾が飛ぶ所。game.js _aimFx）
    const ro = retOn && v.retOff ? 'translate(' + v.retOff[0].toFixed(1) + 'px,' + v.retOff[1].toFixed(1) + 'px)' : '';
    if (this.cache.retT !== ro) { this.cache.retT = ro; this.reticle.style.transform = ro; }
    // スコープ: 目に寄せる途中（構え 0.7〜0.95）で接眼レンズの像が大きくなりながら現れ、目と筒のずれで丸い視界がずれて縁が暗くなる
    // スコープの中の像（大規模戦・倍率 6 未満）: 照準の模様はレンズの丸の上だけに（外は銃と世界がそのまま見える）
    const pf = optic && optic.scope ? v.pipFx : null;
    const fx = optic && optic.scope && !pf ? v.scopeFx : null;
    const sk = pf ? 'hud-scope on pip ' + optic.kind : fx ? 'hud-scope on ' + optic.kind + (optic.wide ? ' wide' : '') : 'hud-scope';
    if (this.cache.scope !== sk) { this.cache.scope = sk; this.scope.className = sk; }
    if (pf) {
      const key = 'p' + Math.round(pf.r * 2) + ',' + Math.round(pf.x * 2) + ',' + Math.round(pf.y * 2) + ',' + Math.round(pf.k * 20);
      if (this.cache.sfx !== key) {
        this.cache.sfx = key;
        const st = this.scope.style, W2 = this.scope.clientWidth || 0, H2 = this.scope.clientHeight || 0;
        st.setProperty('--sr', pf.r.toFixed(1) + 'px'); st.setProperty('--scx', (pf.x - W2 / 2).toFixed(1) + 'px'); st.setProperty('--scy', (pf.y - H2 / 2).toFixed(1) + 'px');
        st.opacity = pf.k >= 0.99 ? '' : pf.k.toFixed(2);
      }
    } else if (fx) {
      const key = Math.round(fx.r) + ',' + Math.round(fx.dx * 2) + ',' + Math.round(fx.dy * 2) + ',' + Math.round(fx.e) + ',' + Math.round(fx.k * 50);
      if (this.cache.sfx !== key) {
        this.cache.sfx = key;
        const st = this.scope.style;
        st.setProperty('--sr', fx.r.toFixed(1) + 'px'); st.setProperty('--scx', fx.dx.toFixed(1) + 'px'); st.setProperty('--scy', fx.dy.toFixed(1) + 'px'); st.setProperty('--se', fx.e.toFixed(1) + 'px');
        st.opacity = fx.k >= 0.99 ? '' : fx.k.toFixed(2);
      }
    } else if (this.cache.sfx) { this.cache.sfx = null; this.scope.style.opacity = ''; }
    // 体力・防具
    if (p) {
      const hp = p.hp > 0 ? Math.max(1, Math.round(p.hp)) : 0, max = p.maxHp || 100;
      const key = hp + '|' + max + '|' + (p.bleed > 0) + '|' + p.inj.arm + p.inj.leg + '|' + (p.armor ? p.armor.pf + ',' + p.armor.pb + ',' + p.armor.helm : '') + '|' + (p.down ? 1 : 0) + '|' + v.nextDown;
      if (this.cache.vit !== key) {
        this.cache.vit = key;
        const vt = this.info.vitals;
        // ダウンの段階: 倒れている間の帯（.hud-downp）と同じ切り込みを、体力の枠の下の縁に出す。位置は「次に倒れた時の始まり」。
        //  まだ倒れていなければ出さない。右から 2/3・1/3、左の端（赤）は次に倒れると死ぬ。衛生の処置で右へ戻って消える
        const nd = v.nextDown; vt.querySelector('.stg').classList.toggle('on', nd != null);
        if (nd != null) { vt.querySelector('.stg').style.setProperty('--f', (nd * 100).toFixed(1) + '%'); vt.querySelector('.stg').classList.toggle('end', nd <= 0); }
        vt.querySelector('.hp i').style.width = (100 * hp / max) + '%';
        vt.querySelector('.hp b').textContent = p.down ? 'ダウン' : hp;
        vt.classList.toggle('low', hp < max * 0.35);
        const pl = [];
        if (p.armor && p.armor.vest !== 'none' && !v.pvp) {
          const P = p.armor.plate;
          if (P === 'ceramic') pl.push(`<span class="pl" title="前の板">前${'▮'.repeat(p.armor.pf)}${'▯'.repeat(Math.max(0, 4 - p.armor.pf))}</span>`, `<span class="pl">後${'▮'.repeat(p.armor.pb)}${'▯'.repeat(Math.max(0, 4 - p.armor.pb))}</span>`);
          else pl.push(`<span class="pl">${P === 'steel' ? 'スチール' : 'ケブラー'}</span>`);
        }
        if (p.armor && p.armor.helmet !== 'none' && !v.pvp) pl.push(`<span class="pl">兜${p.armor.helm > 0 ? '▮'.repeat(p.armor.helm) : '×'}</span>`);
        vt.querySelector('.plates').innerHTML = pl.join('');
        const st = [];
        if (p.bleed > 0) st.push('<span class="bad">出血</span>');
        if (p.inj.arm) st.push('<span class="warn">腕の負傷</span>');
        if (p.inj.leg) st.push(`<span class="warn">脚の負傷×${p.inj.leg}</span>`);
        vt.querySelector('.st').innerHTML = st.join('');
      }
      // 出撃した直後の保護（war/base.js）の間は、体力の枠を白く光らせる（文字は出さない）
      const gd = !!v.war && p.alive && p.spawnProt > 0;
      if (this.cache.grd !== gd) { this.cache.grd = gd; this.info.vitals.classList.toggle('guard', gd); }
      // 弾
      const wi = v.wi, W = wi ? WEAPONS[wi.id] : null;
      let akey = '';
      if (p.ws.slot === 2 && v.gearId) { const g = p.inv.gear.find(x => x.id === v.gearId); akey = 'g|' + v.gearId + '|' + (g ? g.n : 0) + '|' + (p.ws.c4m || '') + '|' + (v.c4n || 0); }
      else if (p.ws.slot === MELEE_SLOT && p.inv.mel) akey = 'M|' + p.inv.mel;
      else if (p.ws.slot === 3 && p.inv.long) { const m = p.inv.m320, rp = p.inv.rpg; akey = 'L|' + p.inv.long + '|' + (m ? [m.sel, m.flash, m.stinger, m.cs].join(',') : rp ? rp.in + ',' + rp.n : '') + '|' + (p.ws.lt > 0 || p.ws.st === 'reload' ? 1 : 0); }
      else if (wi && W) { const [m, r] = ammoCount(wi); akey = wi.id + '|' + m + '|' + r + '|' + wi.mode + '|' + (wi.zi || 0) + '|' + (wi.mags ? wi.mags.join(',') : '') + '|' + p.ws.st; }
      if (this.cache.ammo !== akey) {
        this.cache.ammo = akey;
        const am = this.info.ammo;
        if (akey.startsWith('L|')) {
          const L = p.inv.long, m = p.inv.m320;
          const RN = { flash: '閃光弾', stinger: 'スティンガー弾', cs: 'CSガス弾' };
          if (L === 'm320' && m) {
            am.querySelector('.mode').textContent = (RN[m.sel] || '') + (p.ws.lt > 0 ? '・装填中' : '');
            am.querySelector('.cnt').innerHTML = `<b class="${m[m.sel] ? '' : 'empty'}">${m[m.sel] || 0}</b><span>/${m.flash + m.stinger + m.cs}</span>`;
            am.querySelector('.mags').innerHTML = ['flash', 'stinger', 'cs'].map(k => `<em class="${k === m.sel ? 'on' : ''}">${RN[k].slice(0, 2)}${m[k]}</em>`).join('');
          } else if (L === 'rpg' && p.inv.rpg) {
            // RPG-7: 込めた弾（0/1）と予備
            const rp = p.inv.rpg;
            am.querySelector('.mode').textContent = 'RPG-7' + (p.ws.lt > 0 || p.ws.st === 'reload' ? '・装填中' : '');
            am.querySelector('.cnt').innerHTML = `<b class="${rp.in ? '' : 'empty'}">${rp.in}</b><span>/${rp.n}</span>`;
            am.querySelector('.mags').innerHTML = '';
          } else {
            am.querySelector('.mode').textContent = '';
            am.querySelector('.cnt').innerHTML = `<b class="lname">${LONG[L] ? LONG[L].name : ''}</b>`;
            am.querySelector('.mags').innerHTML = '';
          }
        } else if (akey.startsWith('M|')) {
          // 近接武器を構えている（12-04 16:38）: 名前だけ
          am.querySelector('.mode').textContent = v.war ? 'MELEE' : '近接';
          am.querySelector('.cnt').innerHTML = `<b class="lname">${MELEE_W[p.inv.mel] ? MELEE_W[p.inv.mel].name : ''}</b>`;
          am.querySelector('.mags').innerHTML = '';
        } else if (akey.startsWith('g|')) {
          const g = p.inv.gear.find(x => x.id === v.gearId);
          am.querySelector('.mode').textContent = (GEAR[v.gearId] ? GEAR[v.gearId].name : '') + (v.gearId === 'c4' ? `・貼った ${v.c4n || 0}` : '');
          am.querySelector('.cnt').innerHTML = `<b>${g ? g.n : 0}</b><span>個</span>`;
          am.querySelector('.mags').innerHTML = '';
        } else if (wi && W) {
          const [m, r] = ammoCount(wi);
          am.querySelector('.mode').textContent = v.war
            ? (W.bolt ? 'BOLT' : W.modes[wi.mode] === 'auto' ? 'AUTO' : W.modes[wi.mode] === 'burst' ? 'BURST' : 'SEMI') + (zoomsOf(wi.att) ? ' · ' + zlab(wi, true) : '') + (p.ws.st === 'reload' ? ' · RELOAD' : p.ws.st === 'shell' ? ' · LOAD' : '')
            : (W.bolt ? 'ボルト' : W.modes[wi.mode] === 'auto' ? '連射' : W.modes[wi.mode] === 'burst' ? '3点' : '単発') + (zoomsOf(wi.att) ? '・' + zlab(wi, false) : '') + (p.ws.st === 'reload' ? '・リロード中' : p.ws.st === 'shell' ? '・装填中' : '');
          // 対戦は予備が減らない（∞）
          // 大規模戦は弾倉の数
          const inf = v.pvp && !v.war;
          am.querySelector('.cnt').innerHTML = `<b class="${m === 0 ? 'empty' : m <= (wi.cap || W.mag) * 0.25 ? 'lowa' : ''}">${m}</b><span>/${inf ? '∞' : wi.mags ? (v.war ? '×' + wi.mags.length : wi.mags.length + '本') : r}</span>`;
          // 弾倉ごとの残り
          am.querySelector('.mags').innerHTML = wi.mags && !inf ? wi.mags.slice().sort((a, b) => b - a).map(n => `<i style="--f:${n / (wi.cap || W.mag)}"></i>`).join('') : '';
        } else { am.querySelector('.mode').textContent = ''; am.querySelector('.cnt').innerHTML = '<b>-</b>'; am.querySelector('.mags').innerHTML = ''; }
      }
      // 武器の切り替え
      const wkey = (p.inv.w[0] ? p.inv.w[0].id : '') + '|' + (p.inv.w[1] ? p.inv.w[1].id : '') + '|' + p.ws.slot;
      if (this.cache.wpn !== wkey) {
        this.cache.wpn = wkey;
        for (const [i, id] of [[0, 'wpn1'], [1, 'wpn2']]) {
          const w2 = p.inv.w[i];
          const e = this.btn[id];
          // 12-11 05:30: 名前ではなく銃の絵（名前は読み上げ用に）
          e.querySelector('.lb').innerHTML = w2 ? weaponIcon(w2.id) : '';
          e.setAttribute('aria-label', w2 ? WEAPONS[w2.id].name : 'なし');
          e.classList.toggle('cur', p.ws.slot === i || (p.ws.next === i && p.ws.st === 'holster'));
          e.classList.toggle('dis', !w2);
        }
      }
      // ボタンの状態
      this._flag('ads', v.adsOn); this._flag('crouch', p.stance >= 1); this._flag('leanL', v.leanL); this._flag('leanR', v.leanR);
      this._flag('light', !!(wi && wi.lightOn)); this._flag('nvg', !!v.nvgOn);
      this.btn.nvg.classList.toggle('dis', !v.hasNvg);
      this.btn.light.classList.toggle('dis', !(wi && wi.att && (wi.att.light || wi.att.laser)));
      const m320 = p.ws.slot === 3 && p.inv.long === 'm320';
      // 射撃モードのボタン: 射撃モードだけ（フル・バースト・単発）。倍率は別のボタン（倍率を切り替えられる照準器の時だけ出す。11-19 14:03）
      const bino = p.ws.slot === 2 && p.ws.gear === 'binoc' && GEAR.binoc;
      const zs = bino ? GEAR.binoc.zooms : !m320 && W && wi ? zoomsOf(wi.att) : null;
      // C4 を持っている: 射撃のボタンで投げ、構えのボタンで起爆（射撃モードのボタンは使わない）
      const c4 = p.ws.slot === 2 && GEAR[p.ws.gear] && GEAR[p.ws.gear].kind === 'c4';
      const fm = c4 ? '' : m320 ? '弾種' : W ? (W.bolt ? 'BOLT' : W.modes[wi.mode] === 'auto' ? 'AUTO' : W.modes[wi.mode] === 'burst' ? 'BURST' : 'SEMI') : '';
      const zl = bino ? `×${GEAR.binoc.zooms[p.ws.bz ?? GEAR.binoc.zi]}` : zs ? (opticOf(wi).cant ? zlab(wi, false) : zoomOf(wi) <= 1.06 ? '×1' : `×${zoomOf(wi)}`) : '';
      const fk = fm + '|' + zl + '|' + (zs ? 1 : 0) + (m320 || (!c4 && W && W.modes.length > 1) ? 1 : 0);
      if (this.cache.fmk !== fk) {
        this.cache.fmk = fk;
        this.btn.fmode.querySelector('.lb').textContent = fm;
        this.btn.fmode.classList.toggle('dis', !c4 && !m320 && !(W && W.modes.length > 1));
        this.btn.zoom.querySelector('.lb').textContent = zl;
        this.btn.zoom.classList.toggle('na', !zs);
      }
      // '@long' は手に持つ特殊装備（大規模戦の工兵の RPG-7）
      const lg = v.gearSel === '@long' && LONG[p.inv.long] ? p.inv.long : null;
      const gtxt = lg ? LONG[lg].name : v.gearSel ? (GEAR[v.gearSel] ? GEAR[v.gearSel].name.replace(/（.*）/, '') : '') : '';
      const gn = lg ? (p.inv.rpg ? p.inv.rpg.in + p.inv.rpg.n : 1) : v.gearSel ? (p.inv.gear.find(x => x.id === v.gearSel) || { n: 0 }).n : 0;
      const gk = gtxt + gn;
      if (this.cache.gear !== gk) { this.cache.gear = gk; this.btn.gear.querySelector('.lb').textContent = this.mode.war ? '' : gtxt; this.btn.gear.querySelector('.ct').textContent = v.gearSel ? gn : ''; }
      // 戦闘中は品ごとの絵と残数。名前はHUD編集時にだけ入れる。
      if (this.mode.war && v.slots) {
        for (const [id, o] of Object.entries(v.slots)) {
          const e = this.btn[id]; if (!e) continue;
          const icon = o.icon || '';
          if (e.dataset.item !== icon) {
            e.dataset.item = icon;
            e.querySelector('svg').innerHTML = ITEM_ICONS[icon] || ICONS[BTN[id].icon];
          }
          const key = icon + '|' + o.n + '|' + (o.dis ? 1 : 0) + '|' + (o.on ? 1 : 0);
          if (this.cache['sl_' + id] === key) continue;
          this.cache['sl_' + id] = key;
          e.classList.add('hb-item');
          this.cache['editName_' + id] = o.lb;
          e.querySelector('.ct').textContent = o.n == null ? '' : o.n;
          e.classList.toggle('dis', !!o.dis); e.classList.toggle('on', !!o.on);
        }
      }
      // 乗り物（12-04）: 乗る・降りるのボタンと席のボタン。乗っている間は、席に合わせて歩く・撃つボタンを隠す
      {
        const V = v.veh, vk = V ? V.state + '|' + V.lb + '|' + (V.view || '') + '|' + (V.th ? 1 : 0) : '';
        if (this.cache.veh !== vk) {
          this.cache.veh = vk;
          if (this.btn.veh) { this.btn.veh.classList.toggle('na', !V || !V.state); const lb = this.btn.veh.querySelector('.lb'); if (lb) lb.textContent = V ? V.lb : ''; }
          // 視点のボタン: 中の席は車の外から・自分の目の切り替え。戦車の車長は熱線の像の切り替え
          if (this.btn.view) { this.btn.view.classList.toggle('na', !V || V.state !== 'in' || (V.view !== 'third' && V.view !== 'cmdr' && !V.apcDriver)); this.btn.view.classList.toggle('on', !!(V && V.th)); const lb = this.btn.view.querySelector('.lb'); if (lb) lb.textContent = V && V.state === 'in' ? (V.view === 'cmdr' ? '熱線' : '視点') : ''; }
        }
        const rk = V && V.state === 'in' ? V.view + (V.tank ? '+t' : '') + (V.vads ? '+v' : '') + (V.sight ? '+s' : '') + (V.zoom ? '+z' : '') + (V.arrows ? '+a' : '') + (V.drvfp ? '+d' : '') : '';
        const pk = V && V.state === 'in' ? V.prof : null;
        if (this.vehProf !== pk) { this.vehProf = pk; if (!this.editing) this.layout(); }
        if (this.cache.vehRoot !== rk) {
          this.cache.vehRoot = rk; const vw = V && V.state === 'in' ? V.view : '';
          this.root.classList.toggle('inveh', vw === 'third' || vw === 'tgun' || vw === 'cmdr'); this.root.classList.toggle('tgunveh', vw === 'tgun'); this.root.classList.toggle('openveh', vw === 'arms' || vw === 'gun'); this.root.classList.toggle('gunveh', vw === 'gun');
          // 戦車: 砲手は弾の切り替えと照準のぞき、車長はのぞき（3 倍）と熱線と印。のぞいている間は照準の絵
          this.root.classList.toggle('tankveh', vw === 'tgun' && !!V.tank); this.root.classList.toggle('cmdrveh', vw === 'cmdr');
          this.root.classList.toggle('arrowveh', !!(V && V.state === 'in' && V.arrows));
          this.root.classList.toggle('sightveh', !!(V && (V.sight || V.zoom)));
          this.root.classList.toggle('vadsveh', !!(V && V.state === 'in' && V.vads));
          this.root.classList.toggle('drvveh', !!(V && V.state === 'in' && V.drvfp)); // 運転席の一人称（車内は 3D。render/cockpit.js）
        }
        const on = !!(V && V.state === 'in');
        if (this.cache.vehOn !== on) { this.cache.vehOn = on; this.vehEl.classList.toggle('on', on); }
        if (on) {
          const t = V.name + '|' + V.seat + '|' + V.kmh + '|' + Math.round(V.hp * 100) + '|' + (V.heat == null ? '' : Math.round(V.heat * 20) + (V.hot ? 'h' : '')) + V.view + '|' + (V.ammo || '') + (V.mode || '') + (V.prot ? '|P' : '');
          if (this.cache.vehT !== t) {
            this.cache.vehT = t;
            this.vehEl.querySelector('.nm b').textContent = V.name; this.vehEl.querySelector('.nm span').textContent = V.seat;
            // 銃座: 速さの代わりに銃の熱（焼けて止まっている間は「冷却中」）
            const gt = V.ammo ? `${V.gunName} ${V.ammo}` : V.heat != null ? (V.hot ? `${V.gunName} 冷却中` : `${V.gunName} 熱 ${Math.round(V.heat * 100)}%`) : '';
            this.vehEl.querySelector('.sp').textContent = V.view === 'tgun' && !V.tank ? `${V.kmh} km/h ・ ${gt}` : gt || V.kmh + ' km/h';
            this.vehEl.classList.toggle('hot', !!V.hot); this.vehEl.classList.toggle('guard', !!V.prot);
            const bi = this.vehEl.querySelector('.bar i'); bi.style.width = Math.round(V.hp * 100) + '%'; bi.classList.toggle('low', V.hp < 0.35);
          }
        }
        // 車外の図は乗車ボタンを長押しした時だけ。非表示側には操作札を残さない。
        const outside = !on && !!V?.seats;
        if (!this.editing) {
          this.info.board.classList.toggle('hidden', !outside);
          if (!outside && this.info.board.firstChild) this.info.board.replaceChildren();
          if (!on && this.seatsEl.firstChild) this.seatsEl.replaceChildren();
          if (!V?.seats) this.cache.seatsT = null;
        }
        const map = outside ? this.info.board : this.seatsEl;
        if (V?.seats) {
          // 席の見取り図（12-04 10:53）: 自分の席は明るく、人のいる席は青（分隊は緑）。味方AIの席だけ長押し可。空いた席を押すとその席へ
          const sk = (outside ? 'out:' : 'in:') + V.vtype + '|' + V.seats.map(q => q.n + (q.swap ? 'a' : '') + (q.braking ? 'b' : '') + (q.mine ? 'm' : q.taken ? 't' + q.who + (q.sq ? 's' : '') : 'f')).join('|');
          if (this.cache.seatsT !== sk) { this.cache.seatsT = sk; map.innerHTML = seatMapHTML(V, outside); }
        }
      }
      // 残高は体力の上の sqPoints だけに表示する。
      if (this.cache.call !== v.call) {
        this.cache.call = v.call;
        this.btn.call.classList.toggle('na', !v.call);
      }
      if (this.btn.rally) { const rk = (v.rally ? 1 : 0) + '|' + (v.rally && v.rally.ok ? 1 : 0) + '|' + (v.rally ? v.rally.lb : ''); if (this.cache.rally !== rk) { this.cache.rally = rk; this.btn.rally.classList.toggle('na', !v.rally); this.btn.rally.classList.toggle('dis', !!v.rally && !v.rally.ok); this.btn.rally.querySelector('.lb').textContent = v.rally ? v.rally.lb : ''; } }
      // 乗り越えのボタンは文字を出さない（11-12 の要望）。大規模戦は越える物がなくても跳ぶ。
      //  ジャンプを分けた時（11-26）: 乗り越えのボタンは乗り越えの絵で、越える物がない間は薄く
      const split = this.mode.war && this.S.jumpBtn === true;
      if (this.cache.vaultSplit !== split) { this.cache.vaultSplit = split; const sv = this.btn.vault.querySelector('svg'); if (sv) sv.innerHTML = ICONS[split ? 'vault' : 'jump'] || ''; }
      this.btn.vault.classList.toggle('dis', !v.canVault && (!this.mode.war || split));
      this.btn.reload.classList.toggle('dis', false);
      {
        const f = v.rl == null ? -1 : Math.max(0, Math.min(1, v.rl)), key = f < 0 ? -1 : Math.round(f * 200);
        if (this.cache.rl !== key) {
          this.cache.rl = key; this.btn.reload.classList.toggle('rl-on', f >= 0);
          if (f >= 0) { const e = this.btn.reload.querySelector('.rl-prog'); e.querySelector('.f').style.strokeDashoffset = (113.1 * (1 - f)).toFixed(1); e.querySelector('.h').setAttribute('transform', `rotate(${(f * 360).toFixed(1)} 20 20)`); }
        }
      }
      // 調べる: その時できること
      const ukey = v.ctxLabel || '';
      if (this.cache.use !== ukey) { this.cache.use = ukey; this.btn.use.querySelector('.lb').textContent = ukey ? ukey.split('|')[0] : ''; this.btn.use.classList.toggle('dis', !ukey); }
      const ck = v.cmdLabel || '';
      if (this.cache.cmd !== ck) { this.cache.cmd = ck; this.btn.cmd.querySelector('.lb').textContent = ck; }
      const tk = v.team || 'gold';
      if (this.cache.team !== tk) { this.cache.team = tk; this.btn.team.style.color = TEAMCOL[tk]; this.btn.team.querySelector('.lb').textContent = TEAMJA[tk]; this.btn.cmd.style.color = TEAMCOL[tk]; }
      // 編集の間は配置（layout）の決めた見え方のまま（12-04: 編集の間に対戦のボタンが出ていた）
      if (!this.editing) this.btn.drone.classList.toggle('hidden', !v.droneOK);
      if (this.btn.cams) { if (!this.editing) this.btn.cams.classList.toggle('hidden', !v.camsOK); this.btn.cams.classList.toggle('on', v.camOn === true); }
      if (this.btn.zone) {
        if (!this.editing) this.btn.zone.classList.toggle('hidden', !v.zoneOK);
        const zl = v.zoneOK ? '出現: ' + (v.zoneLabel || '') : '出現地点';
        if (this.cache.zone !== zl) { this.cache.zone = zl; this.btn.zone.querySelector('.lb').textContent = zl; }
      }
    }
    // 案内の文字
    const pr = v.prompt || '';
    if (this.cache.prompt !== pr) { this.cache.prompt = pr; this.prompt.textContent = pr; this.prompt.classList.toggle('on', !!pr); }
    // 進みの輪
    if (v.prog != null) {
      this.prog.classList.add('on');
      this.prog.querySelector('.fg').style.strokeDashoffset = String(163.4 * (1 - v.prog));
      const pl = v.progLabel || '';
      if (this.cache.progL !== pl) { this.cache.progL = pl; this.prog.querySelector('.lb').textContent = pl; }
    } else this.prog.classList.remove('on');
    // 方位
    const deg = (((Math.PI - (v.yaw || 0)) * 180 / Math.PI) % 360 + 360) % 360;
    // 11-26: 目盛りの帯は一度だけ作り、向きが変わったら横にずらすだけ（前は向きが 0.5° 変わるたびに中身を作り直していた＝見回すあいだ毎こま）
    const ck = Math.round(deg * 2);
    if (this.cache.comp !== ck) {
      this.cache.comp = ck;
      const inn = this.info.compass.firstChild;
      if (!this._compStrip) { inn.innerHTML = compassStrip(); this._compStrip = inn.firstChild; }
      this._compStrip.style.transform = `translate3d(${(130 - (ck / 2 + 90) * 2).toFixed(0)}px,0,0)`;
    }
    // 目的
    const ok = v.objKey || '';
    if (this.cache.obj !== ok) { this.cache.obj = ok; this.info.obj.innerHTML = v.objHTML || ''; }
    // 隊員
    const sq = v.squadKey || '';
    if (this.cache.squad !== sq) { this.cache.squad = sq; this.info.squad.innerHTML = v.squadHTML || ''; }
    // 被弾の向き
    const now = performance.now();
    this.dmgArcs = this.dmgArcs.filter(a => now - a.t < 1200);
    const dk = this.dmgArcs.length ? this.dmgArcs.map(a => Math.round(a.ang * 10)).join(',') + '|' + Math.floor(now / 100) : '';
    if (this.cache.dmg !== dk) {
      this.cache.dmg = dk;
      this.dmg.innerHTML = this.dmgArcs.map(a => { const rel = a.ang - (v.yaw || 0); const op = 1 - (now - a.t) / 1200; return `<i style="transform:translate(-50%,-50%) rotate(${-rel}rad) translateY(-70px);opacity:${op}"></i>`; }).join('');
    }
  }
  // のぞいている間の表示（カメラの映像だけ。戻るボタンと短い案内）。k: 'mirror' | 'wand' | null
  setPeek(k) {
    const key = k || '';
    if (this.cache.peek === key) return;
    this.cache.peek = key;
    this.peekEl.classList.toggle('on', !!k);
    this.root.classList.toggle('peeking', !!k);
  }
  _flag(id, on) { const e = this.btn[id]; if (e && (e._on !== !!on)) { e._on = !!on; e.classList.toggle('on', !!on); } }

  // ---- 出来事
  feed(html, kind = '') {
    const e = el('div', 'fi ' + kind, html);
    this.info.feed.prepend(e);
    while (this.info.feed.children.length > 6) this.info.feed.lastChild.remove();
    setTimeout(() => { e.classList.add('old'); setTimeout(() => e.remove(), 600); }, 5200);
  }
  subtitle(who, text, col) {
    if (this.S.subtitles === false) return;
    const e = el('div', 'si', `<b style="color:${col || '#9cd0ff'}">${who}</b>${text}`);
    this.subs.appendChild(e);
    while (this.subs.children.length > 2) this.subs.firstChild.remove();
    setTimeout(() => { e.classList.add('old'); setTimeout(() => e.remove(), 500); }, 3600);
  }
  // 当たりの印: 照準の真ん中は空けた4本の斜めの線。倒した印（赤）は大きく長く。続けて当たると出し直す
  hit(kind) {
    if (this._hitKind === 'kill' && kind !== 'kill' && this.hitm.classList.contains('on')) return;
    this._hitKind = kind || '';
    this.hitm.className = 'hud-hit ' + (kind || ''); void this.hitm.offsetWidth; this.hitm.className = 'hud-hit on ' + (kind || '');
    clearTimeout(this._hitT); this._hitT = setTimeout(() => { this.hitm.className = 'hud-hit fade ' + (kind || ''); this._hitKind = ''; }, kind === 'kill' ? 420 : kind === 'guard' ? 260 : 150);
  }
  // 点: o = { pts, label, line }。3 秒の間に続けて入ると合計を足し、同じ内訳はまとめる
  points(o) {
    const e = this.ptsEl, now = performance.now();
    const P = this._pts && now - this._pts.t < 3000 ? this._pts : (this._pts = { tot: 0, rows: [], line: '' });
    P.t = now; P.tot += o.pts;
    if (o.line) P.line = o.line;
    const r = P.rows.find(x => x[0] === o.label);
    if (r) { r[1] += o.pts; r[2]++; } else { P.rows.push([o.label, o.pts, 1]); if (P.rows.length > 4) P.rows.shift(); }
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    e.children[0].innerHTML = P.line ? esc(P.line) : '';
    e.children[1].textContent = '+' + P.tot;
    e.children[2].innerHTML = P.rows.map(x => `<div><span>${esc(x[0])}${x[2] > 1 ? ' ×' + x[2] : ''}</span><b>${x[1]}</b></div>`).join('');
    e.className = 'hud-pts'; void e.offsetWidth; e.className = 'hud-pts on';
    clearTimeout(this._ptsT); this._ptsT = setTimeout(() => { e.className = 'hud-pts on fade'; }, 2600);
  }
  // 分隊ポイント（大規模戦）: 体力の上に数と、増えた分を少しの間
  sqPoints(n, add) {
    if (this.cache.sqp === n && !add) return;
    this.cache.sqp = n;
    const e = this.info.vitals.querySelector('.sqp'); if (!e) return;
    if (n == null) { e.classList.remove('on'); return; }
    e.classList.add('on'); e.children[1].textContent = n;
    if (add) { const x = e.children[2]; x.textContent = '+' + add; x.className = ''; void x.offsetWidth; x.className = 'on'; clearTimeout(this._sqpT); this._sqpT = setTimeout(() => { x.className = ''; }, 2400); }
  }
  damageFrom(ang) { this.dmgArcs.push({ ang, t: performance.now() }); }
  showBanner(html, ms = 2600, cls = '') { this.banner.innerHTML = html; this.banner.className = 'hud-banner on ' + cls; clearTimeout(this._banT); if (ms > 0) this._banT = setTimeout(() => { this.banner.className = 'hud-banner'; }, ms); }
  hideBanner() { this.banner.className = 'hud-banner'; }
  showMirror(html) { this.mirror.innerHTML = html; this.mirror.classList.add('on'); clearTimeout(this._mirT); this._mirT = setTimeout(() => this.mirror.classList.remove('on'), 6000); }

  // ---- 大規模戦: 世界の上の印。list: [{ x, y（画面）, k: 'flag'|'ally'|'squad'|'enemy', t: 文字, col, d: 距離m }]
  warMarks(list) {
    const cv = this.ov, st = this.stage, dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.round(st.w * dpr), H = Math.round(st.h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; cv.style.width = st.w + 'px'; cv.style.height = st.h + 'px'; this._ovEmpty = true; }
    // 印が無く、もう空なら何もしない（画面いっぱいの絵を毎こま消して描き直さない）
    if ((!list || !list.length) && this._ovEmpty) return;
    const c = this.ovCtx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, st.w, st.h);
    this._ovEmpty = !list || !list.length;
    if (this._ovEmpty) return;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    // 印の大きさ: 拠点の印と、ほかの印（仲間・敵・集合など）を別に
    const fS = this.S.flagMarkSize ?? 1, mS = this.S.markSize ?? 1;
    // 味方の名前の文字（px。印の大きさで縮めない）
    this._nameF = `700 ${Math.round((this.S.nameSize ?? 10) / mS * 10) / 10}px "Noto Sans JP", sans-serif`;
    // 味方の印の濃さ（設定）と、照準（画面のまん中）の近くで薄くする
    this._mA = Math.max(0.3, Math.min(1, this.S.markAlpha ?? 0.8)); this._cx = st.w / 2; this._cy = st.h / 2;
    for (const m of list) {
      const sc = m.k === 'flag' ? fS : mS;
      if (sc !== 1) { c.save(); c.translate(m.x, m.y); c.scale(sc, sc); c.translate(-m.x, -m.y); }
      this._mark(c, m, sc);
      if (sc !== 1) c.restore();
    }
    c.globalAlpha = 1;
  }
  // 印の座標は投影点のまま。文字と背景だけをまとめて移す。
  // 拡大の原点が各印なので、端までの距離を描画前の単位に戻す。
  _mark(c, m, sc = 1) {
    const { w, h, safe } = this.stage;
    let x = m.x, y = m.y;
    if (m.k !== 'gunpt' && m.k !== 'ally') {
      const left = (safe.l - x) / sc, right = (w - safe.r - x) / sc;
      const top = (safe.t - y) / sc, bottom = (h - safe.b - y) / sc;
      const flag = m.k === 'flag', request = m.k === 'req' || m.k === 'callm';
      const above = flag ? (m.goal ? 34 : 9) : request ? 24 : m.k === 'sign' ? 10 : m.k === 'squad' ? 14 + 11 / sc : 22;
      const below = flag || m.k === 'ping' || m.k === 'downm' ? 28 : 10;
      y += Math.max(top + above, Math.min(0, bottom - below));
      let half = 22;
      if (m.k === 'squad' && m.t) {
        c.font = this._nameF;
        half = c.measureText(m.t).width / 2 + 3;
      } else if (request || m.k === 'sign') {
        c.font = m.k === 'sign' ? '800 11px Inter, sans-serif' : '800 10px "Noto Sans JP", sans-serif';
        half = Math.max(half, c.measureText(m.t).width / 2 + 6);
      }
      // もともと画面外にある拠点を、画面端の目標として新たに出さない。
      if (x >= -half * sc && x <= w + half * sc) x += Math.max(left + half, Math.min(0, right - half));
    }
    {
      // 乗り物の砲・銃が今向いている先（弾が落ちる所）: 小さな輪と十字の切れ目。照準の真ん中に重なっている間は薄く
      if (m.k === 'gunpt') {
        c.globalAlpha = m.on ? 0.45 : 0.95; c.lineWidth = 1.6; c.strokeStyle = '#ffe48a';
        c.beginPath(); c.arc(m.x, m.y, 7, 0, Math.PI * 2); c.stroke();
        c.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(m.x + a * 9, m.y + b * 9); c.lineTo(m.x + a * 13, m.y + b * 13); } c.stroke();
        c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 0.8; c.beginPath(); c.arc(m.x, m.y, 8.3, 0, Math.PI * 2); c.stroke();
        return;
      }
      if (m.k === 'flag') {
        // 照準（画面のまん中）に重なる拠点の印は薄く（12-11: のぞいた照準器の点・窓を隠さない）
        { const dc = Math.hypot(m.x - this._cx, m.y - this._cy); c.globalAlpha = dc < 56 ? 0.25 + 0.67 * Math.max(0, (dc - 24) / 32) : 0.92; }
        c.beginPath(); c.arc(m.x, m.y, 11, 0, Math.PI * 2); c.fillStyle = 'rgba(8,12,18,0.6)'; c.fill();
        c.lineWidth = 2.5; c.strokeStyle = m.col; c.stroke();
        if (m.prog != null) { c.beginPath(); c.arc(m.x, m.y, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.abs(m.prog)); c.strokeStyle = m.pcol || m.col; c.lineWidth = 3.5; c.stroke(); }
        c.fillStyle = m.col; c.font = '900 12px Inter, sans-serif'; c.fillText(m.t, x, y + 0.5);
        if (m.goal) {
          // 分隊の目標: 輪の外に黄色の角と、上に「攻撃」「防衛」
          c.strokeStyle = '#ffd84a'; c.lineWidth = 2;
          for (let i = 0; i < 4; i++) { const a0 = i * Math.PI / 2 + Math.PI / 4; c.beginPath(); c.arc(m.x, m.y, 15, a0 - 0.32, a0 + 0.32); c.stroke(); }
          c.font = '800 10px "Noto Sans JP", sans-serif'; const tw = c.measureText(m.goal).width + 8;
          c.fillStyle = 'rgba(8,12,18,0.7)'; c.fillRect(x - tw / 2, y - 33, tw, 14);
          c.fillStyle = '#ffd84a'; c.fillText(m.goal, x, y - 25.5);
        }
        if (m.d != null) { c.font = '700 10px Inter, sans-serif'; c.fillStyle = 'rgba(235,240,245,0.9)'; c.fillText(Math.round(m.d) + 'm', x, y + 20); }
      } else if (m.k === 'req') {
        // 味方の要請（11-27 16:51）: 頭の上に小さな札（黄色）と距離
        c.globalAlpha = this._mA; c.font = '800 10px "Noto Sans JP", sans-serif';
        const tw = c.measureText(m.t).width + 10;
        c.fillStyle = 'rgba(8,12,18,0.72)'; c.fillRect(x - tw / 2, y - 9, tw, 15);
        c.fillStyle = '#ffd84a'; c.fillRect(x - tw / 2, y + 6, tw, 1.5);
        c.beginPath(); c.moveTo(m.x - 4, m.y + 7.5); c.lineTo(m.x + 4, m.y + 7.5); c.lineTo(m.x, m.y + 12); c.closePath(); c.fill();
        c.fillStyle = '#ffe9a0'; c.fillText(m.t, x, y - 1);
        if (m.d != null) { c.font = '700 9px Inter, sans-serif'; c.fillStyle = 'rgba(235,240,245,0.85)'; c.fillText(Math.round(m.d) + 'm', x, y - 16); }
      } else if (m.k === 'callm') {
        // 要請の印（味方だけ）: 爆撃は危険の輪（点線）と札、補給は緑の札と下向きの三角
        c.globalAlpha = 0.95; c.font = '800 10px "Noto Sans JP", sans-serif';
        const col = m.bomb ? '#ff7a45' : '#86e07a', tw = c.measureText(m.t).width + 10;
        if (m.bomb) { c.setLineDash([4, 3]); c.lineWidth = 2; c.strokeStyle = col; c.beginPath(); c.arc(m.x, m.y + 16, 12, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); c.beginPath(); c.moveTo(m.x - 5, m.y + 16); c.lineTo(m.x + 5, m.y + 16); c.moveTo(m.x, m.y + 11); c.lineTo(m.x, m.y + 21); c.stroke(); }
        c.fillStyle = 'rgba(8,12,18,0.74)'; c.fillRect(x - tw / 2, y - 9, tw, 15);
        c.fillStyle = col; c.fillRect(x - tw / 2, y + 6, tw, 1.5);
        if (!m.bomb) { c.beginPath(); c.moveTo(m.x - 4, m.y + 7.5); c.lineTo(m.x + 4, m.y + 7.5); c.lineTo(m.x, m.y + 12); c.closePath(); c.fill(); }
        c.fillText(m.t, x, y - 1);
        if (m.d != null) { c.font = '700 9px Inter, sans-serif'; c.fillStyle = 'rgba(235,240,245,0.85)'; c.fillText(Math.round(m.d) + 'm', x, y - 16); }
      } else if (m.k === 'ping') {
        // 「敵発見」の場所（分隊）: 赤いひし形と距離
        c.globalAlpha = 0.95; c.strokeStyle = TC.enemy; c.lineWidth = 2;
        c.beginPath(); c.moveTo(m.x, m.y - 9); c.lineTo(m.x + 7, m.y); c.lineTo(m.x, m.y + 9); c.lineTo(m.x - 7, m.y); c.closePath();
        c.fillStyle = tcA(TC.enemy, 0.25); c.fill(); c.stroke();
        c.font = '800 9px "Noto Sans JP", sans-serif'; c.fillStyle = TC.enemy; c.fillText('敵', x, y + 0.5);
        if (m.d != null) { c.font = '700 10px Inter, sans-serif'; c.fillStyle = 'rgba(235,240,245,0.9)'; c.fillText(Math.round(m.d) + 'm', x, y + 19); }
      } else if (m.k === 'sign') {
        // 射撃場の距離の札
        c.globalAlpha = 0.9; c.font = '800 11px Inter, sans-serif';
        const w = c.measureText(m.t).width + 10;
        c.fillStyle = 'rgba(8,12,18,0.62)'; c.fillRect(x - w / 2, y - 9, w, 18);
        c.fillStyle = '#f2f4f5'; c.fillText(m.t, x, y + 0.5);
      } else if (m.k === 'downm') {
        // 倒れた味方: 白い十字（起こされている間は緑）と距離。衛生には残りの輪（減っていく。少ないと赤）
        c.globalAlpha = 0.95; const r = 8;
        c.beginPath(); c.arc(m.x, m.y, r + 2, 0, Math.PI * 2); c.fillStyle = 'rgba(8,12,18,0.55)'; c.fill();
        if (m.left != null) {
          c.beginPath(); c.arc(m.x, m.y, r + 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * m.left); c.lineWidth = 2.5; c.strokeStyle = m.left < 0.3 ? '#ff5a4a' : '#f2f4f5'; c.stroke();
          // 切り込み: この回の始まりの位置（2 回目は 2/3・3 回目は 1/3。1 回目は真上）
          const th = Math.PI * 2 * m.full - Math.PI / 2, tx = Math.cos(th), ty = Math.sin(th);
          c.beginPath(); c.moveTo(m.x + tx * (r - 1), m.y + ty * (r - 1)); c.lineTo(m.x + tx * (r + 6), m.y + ty * (r + 6)); c.lineWidth = 2; c.strokeStyle = '#f2f4f5'; c.stroke();
        }
        c.fillStyle = m.rev ? '#6ee07a' : '#ff5a4a'; const a = 2.2, b = 5.5;
        c.fillRect(m.x - a, m.y - b, a * 2, b * 2); c.fillRect(m.x - b, m.y - a, b * 2, a * 2);
        c.font = '700 10px Inter, sans-serif'; c.fillStyle = 'rgba(235,240,245,0.92)'; c.fillText(Math.round(m.d) + 'm', x, y + r + 10);
      } else if (m.k === 'spot') {
        // 印をつけた敵: 赤い菱形と距離
        c.globalAlpha = 0.95; const s = 6;
        c.fillStyle = m.col; c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(m.x, m.y - s); c.lineTo(m.x + s * 0.8, m.y); c.lineTo(m.x, m.y + s); c.lineTo(m.x - s * 0.8, m.y); c.closePath(); c.fill(); c.stroke();
        c.font = '700 10px Inter, sans-serif'; c.fillStyle = 'rgba(255,215,210,0.95)'; c.fillText(Math.round(m.d) + 'm', x, y - s - 7);
      } else {
        // 味方: 頭の上の小さな山形（分隊は緑・ほかは青）。近いほど大きく
        //  黒い細い縁で、明るい空や壁の前でも見える。照準の近く（まん中から 70px）の味方は薄く（その先の相手を隠さない）
        const s = Math.max(3, Math.min(5.5, 5.5 - (m.d || 0) / 50));
        let al = m.k === 'enemy' ? 0.95 : (this._mA ?? 0.8);
        if (m.k !== 'enemy' && this._cx != null) { const r = Math.hypot(m.x - this._cx, m.y - this._cy); if (r < 70) al *= 0.35 + 0.65 * (r / 70); }
        c.globalAlpha = al;
        c.fillStyle = m.col; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 1;
        // 分隊でない味方は小さな点。分隊は山形と名前
        if (m.k === 'ally') { c.beginPath(); c.arc(m.x, m.y - s * 0.3, Math.max(2, s * 0.5), 0, Math.PI * 2); c.fill(); c.stroke(); }
        else { c.beginPath(); c.moveTo(m.x - s, m.y - s * 0.9); c.lineTo(m.x + s, m.y - s * 0.9); c.lineTo(m.x, m.y + s * 0.5); c.closePath(); c.fill(); c.stroke(); }
        if (m.t && (m.d || 0) < 30) { c.font = this._nameF || '700 11px "Noto Sans JP", sans-serif'; c.lineWidth = 2.5; c.lineJoin = 'round'; c.strokeText(m.t, x, y - s - 6); c.fillStyle = m.col; c.fillText(m.t, x, y - s - 6); }
      }
    }
    c.globalAlpha = 1;
  }
  // 出撃の画面（倒れている間・試合の始め）。d: null で隠す / game.js の _warDeployData()
  // 出撃の画面の LOADOUT の見本を描く所（なければ null）
  deployPreviewRect() { return this.deployOn && this.dps ? this.dps.previewRect() : null; }
  deploy(d) {
    if (!d) { if (this.deployOn) { this.deployOn = false; this.deployEl.classList.remove('on', 'lo'); this.root.classList.remove('dps-lo-on'); if (this.dps) this.dps.cache = {}; } return; }
    if (!this.dps) this.dps = new DeployScreen(this.deployEl);
    if (!this.deployOn) { this.deployOn = true; this.deployEl.classList.add('on'); this.dps.cache = {}; }
    this.dps.update(d);
  }

  // ---- ミニマップ
  setPlan(w, def) {
    this.plan = buildPlan(w, def);
    this.planW = w;
  }
  // 大規模戦: 地図全体の絵（1画素 2m）を回して切り出す
  setWarPlan(ww, m) { this.plan = { war: true, img: warPlanImage(ww, m), m }; this.planW = ww; }
  _drawWarMinimap(v) {
    const ctx = this.mmCtx, Wc = 240, p = v.p, P = this.plan;
    // 向き（12-07 15:16「ミニマップ回転式と固定選べるように」）: 回す（自分の向きが上）か、北が上で自分の矢印が回る
    const fixed = this.S.mmRot === 'fixed', ppm = 1.25 * (v.mmZoom || 1), a = fixed ? 0 : Math.PI + (v.yaw || 0), c = Math.cos(a), s = Math.sin(a);
    ctx.save();
    ctx.clearRect(0, 0, Wc, Wc);
    ctx.beginPath(); ctx.arc(Wc / 2, Wc / 2, Wc / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(10,14,18,0.78)'; ctx.fillRect(0, 0, Wc, Wc);
    ctx.translate(Wc / 2, Wc / 2); ctx.rotate(a); ctx.scale(ppm * WAR_PX, ppm * WAR_PX);
    ctx.globalAlpha = 0.92; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(P.img, -p.x / WAR_PX, -p.z / WAR_PX);
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const toXY = (x, z) => { const u = (x - p.x) * ppm, w = (z - p.z) * ppm; return [Wc / 2 + u * c - w * s, Wc / 2 + u * s + w * c]; };
    drawWarMarks(ctx, P.m, p.team, toXY, 1);
    for (const mk of v.marks || []) { let [x, y] = toXY(mk.x, mk.z);
      if (mk.ring) { const dx = x - Wc / 2, dy = y - Wc / 2, d = Math.hypot(dx, dy), R = Wc / 2 - 13; if (d > R) { x = Wc / 2 + dx / d * R; y = Wc / 2 + dy / d * R; } ctx.strokeStyle = mk.col; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(x, y, 8.5, 0, Math.PI * 2); ctx.stroke(); continue; }
      ctx.fillStyle = mk.col; ctx.beginPath(); if (mk.sq) ctx.rect(x - 3, y - 3, 6, 6); else ctx.arc(x, y, mk.r ? Math.min(4, mk.r) : 3.2, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    this._mmArrow(ctx, Wc, fixed ? -(Math.PI + (v.yaw || 0)) : 0);
    const n = this.info.minimap.querySelector('.hud-mm-n'), yw = fixed ? Math.PI : v.yaw || 0;
    n.style.transform = `translate(-50%,-50%) translate(${-Math.sin(yw) * 54}px, ${Math.cos(yw) * 54}px)`;
  }
  // 自分の矢印（真ん中。rot: 画面の上からの回り）
  _mmArrow(ctx, Wc, rot) {
    ctx.save(); ctx.translate(Wc / 2, Wc / 2); ctx.rotate(rot);
    ctx.fillStyle = '#ffd34a';
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 6); ctx.lineTo(0, 2); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  drawMinimap(v) {
    if (!this.plan || !v.p || this.S.minimap === false) return;
    if (this.plan.war) return this._drawWarMinimap(v);
    const ctx = this.mmCtx, Wc = 240, s = this.plan.s;
    const p = v.p, L = Math.max(0, Math.min(this.planW.NL - 1, Math.floor((p.y + 0.4) / LH)));
    ctx.save();
    ctx.clearRect(0, 0, Wc, Wc);
    ctx.beginPath(); ctx.arc(Wc / 2, Wc / 2, Wc / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(10,14,18,0.78)'; ctx.fillRect(0, 0, Wc, Wc);
    const f = 4.6 * (v.mmZoom || 1) * CS / s; // 1m = 4.6画素（半径およそ26m）
    ctx.translate(Wc / 2, Wc / 2);
    const fixed = this.S.mmRot === 'fixed';
    ctx.rotate(fixed ? 0 : Math.PI + (v.yaw || 0)); // 自分の向きが上（固定なら北が上）
    ctx.scale(f, f);
    const px = p.x / CS * s, pz = p.z / CS * s;
    ctx.globalAlpha = 0.95;
    ctx.drawImage(this.plan.levels[L], -px, -pz);
    ctx.globalAlpha = 1;
    // 印
    // 印の形: 丸・四角（sq）・菱形
    const dot = (x, z, col, r = 3.2, sq = false, dia = false) => { ctx.fillStyle = col; const X = x / CS * s - px, Z = z / CS * s - pz; ctx.beginPath(); if (dia) { ctx.moveTo(X, Z - r * 1.3); ctx.lineTo(X + r, Z); ctx.lineTo(X, Z + r * 1.3); ctx.lineTo(X - r, Z); ctx.closePath(); } else if (sq) ctx.rect(X - r, Z - r, r * 2, r * 2); else ctx.arc(X, Z, r, 0, Math.PI * 2); ctx.fill(); if (dia) { ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1; ctx.stroke(); } };
    for (const m of v.marks || []) dot(m.x, m.z, m.col, m.r || 3.2, m.sq, m.dia);
    ctx.restore();
    // 自分（真ん中の矢印）
    this._mmArrow(ctx, Wc, fixed ? -(Math.PI + (v.yaw || 0)) : 0);
    // 北の印の位置
    const n = this.info.minimap.querySelector('.hud-mm-n');
    const yw = fixed ? Math.PI : v.yaw || 0;
    n.style.transform = `translate(-50%,-50%) translate(${-Math.sin(yw) * 54}px, ${Math.cos(yw) * 54}px)`;
  }

  // ---- HUD の編集
  // 編集中に画質などが自動保存されても、未確定の配置は含めない。
  savedSettings(settings) {
    return this._savedHud ? { ...settings, ...this._savedHud } : settings;
  }
  edit(settings, onSave, onDone) {
    const snapshot = () => structuredClone({ hud: settings.hud, hudVeh: settings.hudVeh, hudBarPos: settings.hudBarPos });
    this._savedHud = snapshot();
    this.editBar?.remove();
    this._createEditBar();
    this.editing = true; this.sel = null;
    // 編集は大規模戦の配置で見せる（タイトルの設定から開いても、作り直す前のモードのボタンを出さない）
    this._modeBak = this.mode; if (!this.mode || !this.mode.war) this.mode = { war: true, edit: true };
    this.root.classList.add('editing');
    for (const id of ['nade', 'heal', 'gad']) this.btn[id].querySelector('.lb').textContent = this.cache['editName_' + id] || '';
    // 乗り物に乗ったまま開いた時（12-10 15:18「乗り物乗ってる時に hud 設定開くと本来の hud が出ずに乗り物乗ってる時のしか出ない」）:
    //  乗っている間の見せ方（歩兵のボタンを隠す組・のぞき窓・乗り物の札）を外して、選んだ組（始めは歩兵）の HUD を見せる。閉じたら次のこまで戻す
    for (const c of ['inveh', 'tgunveh', 'openveh', 'gunveh', 'tankveh', 'cmdrveh', 'arrowveh', 'sightveh', 'vadsveh']) this.root.classList.remove(c);
    if (this.peri) this.peri.className = 'hud-peri';
    this.vehEl.classList.remove('on');
    // 編集する HUD の組: 歩兵 → 地上・運転 → 地上・同乗 →（空の乗り物があれば）空・操縦 → 空・同乗（押すたびに次へ）
    const cats = new Set(Object.values(VEH).map(d => d.cat || 'ground'));
    const PROFS = [{ id: 'inf', name: '歩兵' }, ...VEH_PROFILES.filter(q => cats.has(q.cat))];
    this.editProf = 'inf';
    this.layout();
    const HH = () => { if (this.editProf === 'inf') return settings.hud || (settings.hud = {}); const V = settings.hudVeh || (settings.hudVeh = {}); return V[this.editProf] || (V[this.editProf] = {}); };
    // 歩兵と同期している乗り物の項目: 場所・大きさ・濃さは歩兵の HUD へ書く（両方が変わる）。隠す・ダッシュの位置はその HUD だけ
    const vehE = () => this.editProf !== 'inf';
    const syncedNow = (id) => vehE() && isSynced(id, settings.hudVeh[this.editProf]?.[id] || {});
    const vsyncNow = (id) => vehE() && isVSynced(id, settings.hudVeh[this.editProf]?.[id] || {});
    const own = (id) => {
      const H = HH();
      if (!vehE() && id === 'nade' && !H.nade && H.gear) H.nade = { ...H.gear };
      return H[id] || (H[id] = {});
    };
    const allOf = (id) => { const V = settings.hudVeh || (settings.hudVeh = {}), A = V[VALL] || (V[VALL] = {}); return A[id] || (A[id] = {}); };
    const TW = (id) => { if (vsyncNow(id)) return allOf(id); if (!syncedNow(id)) return own(id); const h = settings.hud || (settings.hud = {}); return h[id] || (h[id] = id === 'nade' && h.gear ? { ...h.gear } : {}); };
    const OV = (id) => vehE() ? vehOv(settings, this.editProf, id) : (id === 'nade' ? infOv(HH(), id) : HH()[id] || {});
    const bar = this.editBar;
    const prof = bar.querySelector('.prof');
    const item = bar.querySelector('.nm');
    const showProf = () => {
      const q = PROFS.find(x => x.id === this.editProf) || PROFS[0], veh = q.id !== 'inf';
      prof.textContent = q.name; prof.classList.toggle('on', veh); this.vehEl.classList.toggle('on', veh);
      bar.querySelector('[data-a="syncAll"]').hidden = !veh;
      bar.querySelector('[data-a="sync"]').hidden = true;
      bar.querySelector('.sprl').hidden = true;
      bar.querySelector('[data-a="hide"]').hidden = true;
      item.replaceChildren(new Option('項目を選択', ''));
      item.firstChild.disabled = true;
      for (const id of editIds(veh ? q : null, settings.vehCtl)) item.add(new Option(defOf(id).name, id));
      item.value = '';
      if (veh) {
        const drive = !!q.drive;
        this.vehEl.querySelector('.nm b').textContent = q.cat === 'air' ? 'HELICOPTER' : VEH.humvee.name; this.vehEl.querySelector('.nm span').textContent = drive ? '運転' : '助手';
        this.vehEl.querySelector('.sp').textContent = '42 km/h'; this.vehEl.querySelector('.bar i').style.width = '80%';
        const D = VEH.humvee; this.seatsEl.innerHTML = seatMapHTML({ open: false, L: D.L, W: D.W, seats: D.seats.map((q, i) => ({ n: q.nm, mine: drive ? i === 0 : i === 1, taken: i === 2, x: q.x, z: q.z, role: q.drive ? 'd' : q.fire ? 'f' : 'p', who: '' })) }); this.cache.seatsT = null;
      } else {
        this.info.board.innerHTML = seatMapHTML({seats:VEH.lav25.seats.map((s,i)=>({
          n:s.nm, role:i ? 'p' : 'dg', taken:!i, swap:!i
        }))}, true);
        this.cache.seatsT = null;
      }
    };
    onTap(prof, () => {
      cancelConfirm(); nudgeStop();
      const i = PROFS.findIndex(x => x.id === this.editProf);
      this.editProf = PROFS[(i + 1) % PROFS.length].id;
      this.sel = null;
      for (const e of this.root.querySelectorAll('.sel')) e.classList.remove('sel');
      showProf(); this.layout(); placeBar();
    });
    prof.hidden = false;
    const defOf = (id) => id === 'stick' ? STICK_DEF : id.startsWith('i_') ? INFO[id.slice(2)] : this.profL && VBTN[this.profL] && VBTN[this.profL][id] ? { ...BTN[id], ...VBTN[this.profL][id] } : BTN[id];
    const pick = (id, reposition = true) => {
      this.sel = id;
      for (const e of this.root.querySelectorAll('.sel')) e.classList.remove('sel');
      const e = id === 'stick' ? this.stickEl : id.startsWith('i_') ? this.info[id.slice(2)] : this.btn[id];
      if (e) e.classList.add('sel');
      item.value = id;
      const ov = OV(id);
      bar.querySelector('[data-k="s"]').value = ov.s || 1;
      // 歩兵と同期（乗り物の HUD の共通の項目だけ）
      // 同期: 歩兵と同期 → 乗り物で同期（運転・同乗・空のどれも同じ）→ この組だけ（乗り物だけの項目は後ろの 2 つ）
      const sb = bar.querySelector('[data-a="sync"]'), sy = syncedNow(id), vs = vsyncNow(id);
      sb.hidden = !vehE(); sb.classList.toggle('on', sy || vs);
      sb.textContent = sy ? '歩兵と同期' : vs ? '乗り物で同期' : 'この組だけ';
      sb.setAttribute('aria-label', sy ? '歩兵の HUD と同じ（押すと乗り物どうしで同期）' : vs ? 'どの乗り物の HUD でも同じ（押すとこの組だけ）' : 'この組だけの場所（押すと' + (isCommon(id) ? '歩兵と同期' : '乗り物で同期') + '）');
      bar.querySelector('[data-k="o"]').value = ov.o ?? (id === 'stick' ? 0.55 : id.startsWith('i_') ? 1 : (settings.hudOpacity ?? 0.85));
      bar.querySelector('[data-k="spr"]').value = ov.spr ?? 1.25;
      bar.querySelector('.sprl').hidden = id !== 'stick';
      bar.querySelector('[data-a="hide"]').hidden = id === 'stick';
      bar.querySelector('[data-a="hide"]').textContent = ov.hide ? '表示' : '隠す';
      if (reposition) placeBar();
    };
    // 設定の欄の場所: 自分で動かした時はそこ。動かしていなければ、選んだ項目が上半分なら下・下半分なら上に出す（上の方の HUD が欄に隠れて設定しにくかった。11-19 23:27）
    const placeBar = () => {
      const P = settings.hudBarPos;
      bar.classList.add('free');
      const { w: W, h: Hh, safe } = this.stage;
      const bw = bar.offsetWidth, bh = bar.offsetHeight;
      const left = safe.l + 4, right = W - safe.r - bw - 4;
      const top = safe.t + 4, bottom = Hh - safe.b - bh - 4;
      if (P) {
        const x = Math.max(left, Math.min(right, P.x * W)), y = Math.max(top, Math.min(bottom, P.y * Hh));
        bar.style.left = x + 'px'; bar.style.top = y + 'px';
        return;
      }
      // 自動: 上から下まで何段か試し、見えている HUD の項目に重ならない（重なりが一番小さい）所に置く。選んでいる項目には重ねない
      const rects = [];
      const selEl = !this.sel ? null : this.sel === 'stick' ? this.stickEl : this.sel.startsWith('i_') ? this.info[this.sel.slice(2)] : this.btn[this.sel];
      for (const e of this.root.querySelectorAll('[data-btn], [data-info], .hud-stick')) {
        if (e.closest('.hud-editbar') || e.classList.contains('hidden') || getComputedStyle(e).display === 'none') continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const [x0, y0] = this.stage.toStage(this.stage.rotated ? r.right : r.left, r.top);
        rects.push({ x0, y0, x1: x0 + (this.stage.rotated ? r.height : r.width), y1: y0 + (this.stage.rotated ? r.width : r.height), w: e === selEl ? 50 : 1 });
      }
      const x = Math.max(left, Math.min(right, (W - bw) / 2));
      let best = null;
      for (let t = 0; t <= 20; t++) {
        const y = top + Math.max(0, bottom - top) * t / 20;
        let cost = Math.abs(y + bh / 2 - Hh / 2) * 0.02;
        for (const q of rects) { const ox = Math.min(x + bw, q.x1) - Math.max(x, q.x0), oy = Math.min(y + bh, q.y1) - Math.max(y, q.y0); if (ox > 0 && oy > 0) cost += ox * oy * q.w; }
        if (!best || cost < best.cost) best = { y, cost };
      }
      bar.style.left = x + 'px'; bar.style.top = best.y + 'px';
    };
    this._placeEditBar = placeBar;
    item.onchange = () => { if (item.value) pick(item.value); };
    showProf();
    const grip = bar.querySelector('.grip');
    let gd = null;
    grip.onpointerdown = (e) => {
      e.preventDefault(); e.stopPropagation();
      const r = bar.getBoundingClientRect(), [bx, by] = this.stage.toStage(this.stage.rotated ? r.right : r.left, r.top), [sx, sy] = this.stage.toStage(e.clientX, e.clientY);
      gd = { pid: e.pointerId, dx: sx - bx, dy: sy - by };
      try { grip.setPointerCapture(e.pointerId); } catch (er) { /* なし */ }
    };
    grip.onpointermove = (e) => {
      if (!gd || e.pointerId !== gd.pid) return;
      e.preventDefault(); e.stopPropagation();
      const [sx, sy] = this.stage.toStage(e.clientX, e.clientY);
      settings.hudBarPos = { x: (sx - gd.dx) / this.stage.w, y: (sy - gd.dy) / this.stage.h };
      placeBar();
    };
    grip.onpointerup = grip.onpointercancel = (e) => { if (gd && e.pointerId === gd.pid) { gd = null; } };
    // 2回続けて押すと、自動の場所に戻す
    grip.ondblclick = () => { delete settings.hudBarPos; placeBar(); };
    placeBar();
    let drag = null;
    this._editDown = (e) => {
      let t = e.target, id = null;
      while (t && t !== this.root) { if (t.dataset && t.dataset.edit) { id = t.dataset.edit; break; } if (t.dataset && t.dataset.info) { id = 'i_' + t.dataset.info; break; } if (t.dataset && t.dataset.btn && BTN[t.dataset.btn]) { id = t.dataset.btn; break; } if (t === bar) return; t = t.parentNode; }
      if (!id || !Array.from(item.options).some(option => option.value === id)) return;
      e.preventDefault(); e.stopPropagation();
      pick(id);
      const [sx, sy] = this.stage.toStage(e.clientX, e.clientY);
      const ov = OV(id);
      const def = this._layoutDef(id, defOf(id), ov);
      const stale = def.axv && ov.x != null && ov.ax0 !== def.ax; // 前の基準の場所は使わない（posOf）
      drag = { id, sx, sy, x0: stale ? def.x : ov.x ?? def.x, y0: stale ? def.y : ov.y ?? def.y, pid: e.pointerId, def };
      try { this.root.setPointerCapture(e.pointerId); } catch (er) { /* なし */ }
    };
    this._editMove = (e) => {
      if (!drag || e.pointerId !== drag.pid) return;
      const [sx, sy] = this.stage.toStage(e.clientX, e.clientY);
      const k = this.k(), d = drag.def;
      let dx = (sx - drag.sx) / k, dy = (sy - drag.sy) / k;
      const lr = this.S.handed === 'left' ? (d.ax === 'l' ? 'r' : d.ax === 'r' ? 'l' : 'c') : d.ax;
      const ov = TW(drag.id);
      ov.x = Math.round(drag.x0 + (lr === 'r' ? -dx : lr === 'c' && this.S.handed === 'left' ? -dx : dx)); ov.ax0 = d.ax; // 動かした時の基準
      ov.y = Math.round(drag.y0 + ((ov.ay || d.ay) === 'b' ? -dy : dy));
      delete ov.preset;
      this.layout();
    };
    this._editUp = (e) => { if (drag && e.pointerId === drag.pid) { drag = null; } };
    this.root.addEventListener('pointerdown', this._editDown, true);
    this.root.addEventListener('pointermove', this._editMove, true);
    this.root.addEventListener('pointerup', this._editUp, true);
    this.root.addEventListener('pointercancel', this._editUp, true);
    const inputs = bar.querySelectorAll('input');
    inputs.forEach(inp => { inp.oninput = () => { if (!this.sel) return; const ov = inp.dataset.k === 'spr' ? own(this.sel) : TW(this.sel); ov[inp.dataset.k] = +inp.value; this.layout(); }; });
    // 矢印で少しずつ動かす（12-04 11:55「hud は上下左右の矢印を押して少しずつ調整できるように」）: 1 回で 1（画面の点）。
    //  押し続けると 0.35 秒後から続けて動き、だんだん速く（1 秒で 4 ずつ）
    const nudge = (dir) => {
      const id = this.sel; if (!id) return;
      const cur = OV(id), d = this._layoutDef(id, defOf(id), cur);
      const ov = TW(id), stale = d.axv && cur.x != null && cur.ax0 !== d.ax;
      const lr = this.S.handed === 'left' ? (d.ax === 'l' ? 'r' : d.ax === 'r' ? 'l' : 'c') : d.ax;
      const sx = dir === 'l' ? -1 : dir === 'r' ? 1 : 0, sy = dir === 'u' ? -1 : dir === 'd' ? 1 : 0, st = nudgeN >= 8 ? 4 : nudgeN >= 3 ? 2 : 1;
      const x0 = stale ? d.x : cur.x ?? d.x, y0 = stale ? d.y : cur.y ?? d.y;
      // 自動配置の小数部分を維持する。拡大率によらず画面上の1pxずつ。
      const delta = st / this.k();
      ov.x = x0 + (lr === 'r' || (lr === 'c' && this.S.handed === 'left') ? -sx : sx) * delta;
      ov.y = y0 + ((cur.ay || d.ay) === 'b' ? -sy : sy) * delta;
      ov.ax0 = d.ax;
      delete ov.preset;
      this.layout();
    };
    let nudgeT = null, nudgeN = 0;
    const nudgeStop = () => { if (nudgeT) { clearTimeout(nudgeT); nudgeT = null; } nudgeN = 0; };
    bar.querySelectorAll('.r4 button[data-n]').forEach(b => {
      b.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); nudgeStop(); nudgeN = 0; nudge(b.dataset.n); const rep = () => { nudgeN++; nudge(b.dataset.n); nudgeT = setTimeout(rep, 70); }; nudgeT = setTimeout(rep, 350); };
      b.onpointerup = b.onpointercancel = b.onpointerleave = (e) => { e.stopPropagation(); nudgeStop(); };
    });
    const btns = {};
    bar.querySelectorAll('button').forEach(b => { btns[b.dataset.a] = b; });
    for (const action of ['copy', 'paste']) onTap(btns[action], () => {
      cancelConfirm(); nudgeStop();
      shareLayout(this, settings, action === 'copy', onSave, () => {
        this._savedHud = snapshot(); // 一括適用は保存が成功している
        this.layout();
        if (this.sel) pick(this.sel);
        else placeBar();
      }, id => defOf(id).name);
    });
    onTap(btns.hide, () => { if (!this.sel) return; const ov = own(this.sel); ov.hide = !ov.hide; pick(this.sel); this.layout(); });
    // 同期の入・切: 切ると、今の歩兵の値を写してから別々に。入れると、乗り物の HUD で動かした値を捨てて歩兵の値に
    onTap(btns.sync, () => {
      const id = this.sel; if (!id || !vehE()) return;
      const v = own(id);
      // 歩兵と同期 → 乗り物で同期: 今の場所を乗り物の共通の値へ写す（乗り物の共通の値をまだ持っていなければ）
      if (syncedNow(id)) { const a = allOf(id); if (!SYNC_KEYS.some(k => a[k] != null)) copyLayout(infOv(settings.hud, id), a); for (const k of SYNC_KEYS) delete v[k]; v.sync = false; v.vsync = true; }
      // 乗り物で同期 → この組だけ: 共通の値をこの組へ写す
      else if (vsyncNow(id)) { copyLayout(allOf(id), v); v.sync = false; v.vsync = false; }
      // この組だけ → 歩兵と同期（共通の項目）／乗り物で同期（乗り物だけの項目）
      else { for (const k of SYNC_KEYS) delete v[k]; if (isCommon(id)) { v.sync = true; delete v.vsync; } else { v.vsync = true; } }
      pick(id); this.layout();
    });
    // 元に戻す: 同期している項目は、歩兵の HUD の場所・大きさ・濃さも元に戻す（同じ物なので）
    onTap(btns.reset1, () => {
      if (!this.sel) return;
      if (syncedNow(this.sel)) { const i = (settings.hud || {})[this.sel]; if (i) for (const k of SYNC_KEYS) delete i[k]; }
      if (vsyncNow(this.sel)) { const A = (settings.hudVeh || {})[VALL]; if (A) delete A[this.sel]; }
      delete HH()[this.sel]; pick(this.sel); this.layout();
    });
    // すべて同期（12-04 15:45「歩兵時と乗り物間でも同じやつは全て同期できるように。一括でもできるようにして」）: 乗り物のどの組（地上・空、運転・同乗）でも、
    //  歩兵と共通の項目は歩兵と同期、乗り物だけの項目は乗り物どうしで同期にする（その組だけで動かした場所は捨てる。隠すはそのまま）。2 回押すと実行
    // 二度押しの確認は現在の組・操作に限定する。
    let pending = null, confirmTimer;
    const cancelConfirm = () => {
      clearTimeout(confirmTimer);
      if (pending) pending.button.textContent = pending.label;
      pending = null;
    };
    const bindDoubleTap = (button, message, apply) => onTap(button, () => {
      const ready = pending?.button === button;
      cancelConfirm();
      if (ready) { apply(); return; }
      pending = { button, label: button.textContent };
      button.textContent = message;
      confirmTimer = setTimeout(cancelConfirm, 2500);
    });
    bindDoubleTap(btns.syncAll, 'もう一度押して同期', () => {
      if (!vehE()) return;
      syncAllLayouts(settings, PROFS.slice(1), this.editProf);
      if (this.sel) pick(this.sel);
      this.layout();
    });
    bindDoubleTap(btns.resetAll, 'もう一度押して初期化', () => {
      const H = HH();
      for (const k of Object.keys(H)) delete H[k];
      // 保存を押すまで編集欄を動かさない。次回編集時に自動配置へ戻す。
      delete settings.hudBarPos;
      if (this.sel) pick(this.sel, false);
      this.layout();
    });
    const stop = () => { cancelConfirm(); nudgeStop(); drag = gd = null; };
    const finish = () => {
      this._savedHud = null;
      this._placeEditBar = null;
      this.editing = false; this.editProf = 'inf'; this.vehEl.classList.toggle('on', !!this.vehProf); this.cache.seatsT = null;
      this.cache.vehRoot = null; this.cache.vehOn = null; this.cache.vehT = null; // 乗っている間の見せ方を次のこまで付け直す
      if (this._modeBak) { this.mode = this._modeBak; this._modeBak = null; }
      this.root.classList.remove('editing');
      for (const id of ['nade', 'heal', 'gad']) this.btn[id].querySelector('.lb').textContent = '';
      for (const e of this.root.querySelectorAll('.sel')) e.classList.remove('sel');
      this.root.removeEventListener('pointerdown', this._editDown, true);
      this.root.removeEventListener('pointermove', this._editMove, true);
      this.root.removeEventListener('pointerup', this._editUp, true);
      this.root.removeEventListener('pointercancel', this._editUp, true);
      this.layout();
      onDone();
    };
    const showEditDialog = (message, discard) => {
      const panel = el('dialog', 'tm-panel hud-share hud-leave', `<div class="tm-title">${message}</div>
        <div class="tm-row"><button class="btn ghost tm-cancel">編集を続ける</button></div>`);
      panel.onclose = () => panel.remove();
      onTap(panel.querySelector('.tm-cancel'), () => panel.close());
      if (discard) {
        const ok = el('button', 'btn primary tm-ok', '破棄して戻る');
        panel.querySelector('.tm-row').appendChild(ok);
        onTap(ok, () => {
          panel.close();
          Object.assign(settings, this._savedHud);
          if (settings.hudBarPos === undefined) delete settings.hudBarPos;
          finish();
        });
      }
      document.body.appendChild(panel);
      panel.showModal();
    };
    onTap(btns.discard, () => {
      stop();
      if (JSON.stringify(snapshot()) === JSON.stringify(this._savedHud)) finish();
      else showEditDialog('保存していない変更を破棄しますか？', true);
    });
    onTap(btns.done, () => {
      stop();
      if (onSave(settings) === false) showEditDialog('保存できませんでした', false);
      else finish();
    });
  }
}

// 方位の帯: -90°〜450° を 15° ごと（1° = 2px。帯の左端が -90°）。見る向き deg を真ん中（130px）に置くには translateX(130 - (deg + 90) * 2)
function compassStrip() {
  const out = [], lbl = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let a = -90; a <= 450; a += 15) { const n = ((a % 360) + 360) % 360; out.push(`<span style="left:${(a + 90) * 2}px" class="${lbl[n] ? (n % 90 ? 'm' : 'M') : ''}">${lbl[n] || '|'}</span>`); }
  return `<div class="hud-compass-strip">${out.join('')}</div>`;
}

// 見取り図（ミニマップと地図の画面で使う）: 1マス = s 画素
export function buildPlan(w, def, s = 4) {
  const levels = [];
  for (let L = 0; L < w.NL; L++) {
    const c = document.createElement('canvas');
    c.width = w.W * s; c.height = w.D * s;
    const x = c.getContext('2d');
    for (let j = 0; j < w.D; j++) for (let i = 0; i < w.W; i++) {
      const k = w.idx(L, i, j), t = w.cell[k];
      let col = null;
      if (t === C.FLOOR || (t === C.STAIR && w.indoor[k])) col = '#57606a';
      else if (t === C.OUT) col = '#2e3a33';
      else if (t === C.STAIR) col = '#4a5650';
      else if (t === C.DOOR) col = '#a0643a';
      else if (t === C.WINDOW || t === C.GLASSWALL) col = '#4aa3d8';
      else if (t === C.OPEN) col = '#57606a';
      else if (t === C.LOW || t === C.FENCE) col = '#6d7a72';
      else if (t === C.WALL) col = '#d8dde2';
      if (!col) continue;
      x.fillStyle = col;
      if (isWallish(t) && t !== C.OPEN) {
        x.fillStyle = (t === C.FLOOR) ? col : (w.indoor[k] ? '#57606a' : '#2e3a33');
        x.fillRect(i * s, j * s, s, s);
        x.fillStyle = col;
        for (let n = 0; n < w.nbox[k]; n++) { const o = k * 8 + n * 4; x.fillRect(w.boxes[o] / CS * s, w.boxes[o + 1] / CS * s, Math.max(1, (w.boxes[o + 2] - w.boxes[o]) / CS * s), Math.max(1, (w.boxes[o + 3] - w.boxes[o + 1]) / CS * s)); }
      } else x.fillRect(i * s, j * s, s, s);
    }
    x.fillStyle = 'rgba(200,190,160,0.55)';
    for (const p of w.props) if (p.L === L && p.solid) x.fillRect((p.x - p.w / 2) / CS * s, (p.z - p.d / 2) / CS * s, p.w / CS * s, p.d / CS * s);
    levels.push(c);
  }
  return { levels, s };
}
