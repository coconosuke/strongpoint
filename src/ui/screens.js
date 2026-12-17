// 画面: 読み込み・タイトル・PLAY（モードと人数）・一時停止・地図（タブレット）・結果・設定。
// 旧 HARD ENTRY の画面（作戦・対戦・訓練・ロビー・資料室）はメニューから外した（11-13 03:10・03:15 の要望）。中身は後で消す
import { onTap } from './input.js';
import { brandLogo as warLogo } from './brand.js';
import { TC } from './teamcol.js';
import { Scroller, slider, chips, confirmTap, textModal, copyText, esc } from './widgets.js';
import { MAPS, MAP_LIST, PVE_MAPS, PVP_MAPS } from '../engine/maps/index.js';
import { MISSIONS, MISSION_LIST, DIFFS } from '../engine/data/missions.js';
import { MODE_INFO, PVP_MODES } from '../engine/modes/index.js';
import { VERSION, COMPAT, TITLE } from '../engine/data/version.js';
import { baseWorld } from '../engine/engine.js';
import { buildPlan } from './hud.js';
import { CS } from '../engine/world.js';
import { LoadoutEditor } from './loadout.js';
import { Book } from './book.js';
import { QUALITY, GFX_PRESET, gfxOf } from '../render/renderer.js';
import { WAR_MAPS } from '../war/maps/index.js';
import { warPlanImage, drawWarMarks } from './warplan.js';
import { WAR_MODES, WAR_MODE_LIST, sizeLabel } from '../engine/modes/war.js';
import { CLASSES, CLASS_LIST } from '../war/classes.js';
import { loData, loApply, warPrefs } from './lodata.js';
import { loLists, statsHtml } from './deployscreen.js';
import { FACES_M, FACES_F, FACE_KEYS } from '../render/face.js';
import { SKINS, HAIRS, IRIS } from '../render/people.js';

// 大規模戦 のロゴ・アイコンの形は brand.js（12-10 18:48 の刷新。前は 5×7 の升目のブロック文字）
export { warLogo };
// 顔の形の目盛りの名前（LOADOUT の見た目）
const FACE_LB = { jaw: 'あごの幅', chin: 'あご先', nose: '鼻', brow: '眉の骨', cheek: '頬', lip: '唇', eye: '目の大きさ' };
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="4" fill="currentColor"/><path d="M4 21c0-4.5 3.6-7.5 8-7.5s8 3 8 7.5z" fill="currentColor"/></svg>';
export function fmtTime(t) { t = Math.max(0, Math.floor(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
const BACK = `<button class="back" data-back aria-label="戻る"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>戻る</span></button>`;
const TIME_JA = { day: '昼', dusk: '夕方', night: '夜', dawn: '明け方' };
const GRADE_COL = { S: '#ffd34a', A: '#7fe08a', B: '#7cc4ff', C: '#d8d8d8', D: '#ffb070', F: '#ff6a5a' };

export class Screens {
  constructor(app, root) {
    this.app = app; this.root = root; this.stage = app.stage;
    this.cur = null; this.stack = []; this.el = {}; this.args = [];
    this.sel = { map: 'gasstation', mission: 'barricade', diff: 'normal', team: 4, entry: 0 };
    this.pv = { mode: 'tdm', map: 'gasstation', teams: [4, 4], side: 0, botLevel: 2, wins: 3, time: 8, aimAssist: 1, ff: false };
  }
  _mk(name, html, cls = '') {
    let el = this.el[name];
    if (!el) { el = document.createElement('div'); el.className = 'screen ' + name + ' ' + cls; this.root.appendChild(el); this.el[name] = el; }
    // 同じ画面を描き直すとき（選んだだけ）はスクロールの位置を保つ
    const keep = this.cur === name && !this._noKeep; this._noKeep = false;
    const old = keep ? [...el.querySelectorAll('.scroll')].map(q => [q.scrollTop, q.scrollLeft]) : null;
    el.innerHTML = html;
    const b = el.querySelector('[data-back]');
    if (b) onTap(b, () => { this.app.audio.ui('back'); this.back(); });
    el.querySelectorAll('.scroll').forEach(s => new Scroller(this.stage, s));
    // タブの列は横にスクロール（狭い画面で右のタブが切れないように）
    el.querySelectorAll('.tabs').forEach(t => { t._sc = new Scroller(this.stage, t, { x: true }); requestAnimationFrame(() => t._sc.reveal(t.querySelector('.tab.on'))); });
    this._restoreScroll = null;
    if (old) { const restore = () => el.querySelectorAll('.scroll').forEach((q, i) => { if (old[i]) { q.scrollTop = old[i][0]; q.scrollLeft = old[i][1]; } }); restore(); requestAnimationFrame(restore); this._restoreScroll = restore; }
    return el;
  }
  show(name) {
    for (const [k, e] of Object.entries(this.el)) e.classList.toggle('on', k === name);
    this.cur = name;
    if (this.app.onScreen) this.app.onScreen(name);
  }
  hide() { for (const e of Object.values(this.el)) e.classList.remove('on'); this.cur = null; if (this.app.onScreen) this.app.onScreen(null); }
  flash(msg) {
    if (!this.flashEl) { this.flashEl = document.createElement('div'); this.flashEl.className = 'sc-flash'; this.flashEl.setAttribute('role', 'status'); this.root.appendChild(this.flashEl); }
    this.flashEl.textContent = msg; this.flashEl.classList.add('on');
    clearTimeout(this.flashT); this.flashT = setTimeout(() => this.flashEl.classList.remove('on'), 1900);
  }
  open(name, ...args) { if (this.cur) this.stack.push([this.cur, this.args || []]); this.args = args; this['_' + name](...args); }
  back() { const [name, args] = this.stack.pop() || ['title', []]; this.args = args; this['_' + name](...args); }
  reset(name, ...args) { this.stack = []; this.args = args; this['_' + name](...args); }
  _acts(el, act) { el.querySelectorAll('[data-a]').forEach(b => onTap(b, (e) => { if (b.classList.contains('dis')) { this.app.audio.ui('deny'); return; } this.app.audio.ui('tap'); act[b.dataset.a] && act[b.dataset.a](b, e); })); }

  // ---- 読み込み・エラー
  loading(msg, p) {
    if (!this.el.loading) this._mk('loading', `<div class="ld"><div class="ld-name" aria-label="${TITLE}">${warLogo()}</div><div class="ld-bar"><i></i></div><div class="ld-msg"></div></div>`);
    const el = this.el.loading;
    el.querySelector('.ld-msg').textContent = msg || '';
    el.querySelector('.ld-bar i').style.width = Math.round((p || 0) * 100) + '%';
    if (this.cur !== 'loading') this.show('loading');
  }
  error(msg, detail) {
    this._mk('loading', `<div class="ld"><div class="ld-name" aria-label="${TITLE}">${warLogo()}</div><p class="ld-err">${esc(msg)}${detail ? `<small>${esc(detail)}</small>` : ''}</p></div>`);
    this.show('loading');
  }

  // ---- タイトル
  _title() {
    const a = this.app;
    const el = this._mk('title', `
      <div class="wt-logo">${warLogo()}</div>
      <div class="wt-me" data-a="me" role="button"><span>${PERSON}</span><b>${esc(a.profile.name)}</b></div>
      <nav class="wt-menu" aria-label="メニュー">
        <button class="wm main" data-a="play"><b>PLAY</b></button>
        <button class="wm" data-a="lo"><b>LOADOUT</b></button>
        <button class="wm" data-a="range"><b>SHOOTING RANGE</b></button>
        <button class="wm" data-a="settings"><b>SETTINGS</b></button>
      </nav>
      <div class="t-foot"><span class="ver">互換${COMPAT} · v${VERSION}</span></div>`);
    this._acts(el, {
      play: () => this.open('play'),
      lo: () => this.open('warlo'),
      range: () => a.startWar({ wmode: 'range' }),
      settings: () => this.open('settings', 'ctrl'),
      me: () => this.open('settings', 'etc'),
    });
    this.show('title');
    a.scene('title');
  }
  // ---- PLAY: モードを選び、人数を押すとすぐ始まる
  _play() {
    const a = this.app, M = WAR_MAPS.riverbend, last = a.lastWar || {};
    const card = (id) => {
      const MD = WAR_MODES[id];
      const sizes = Object.entries(MD.sizes).filter(([, z]) => !z.hidden);
      return `<div class="wp-card"><div class="wp-h"><b>${MD.en}</b></div>
        <div class="wp-sizes">${sizes.map(([k, z]) => `<button class="wp-size${last.wmode === id && last.size === k ? ' last' : ''}" data-a="go" data-m="${id}" data-k="${k}"><b>${sizeLabel(z.per)}</b><small>${id === 'conquest' ? `${z.tickets} TICKETS` : id === 'tdm' ? `${z.kills} KILLS` : `${MD.score} POINTS`}</small></button>`).join('')}</div></div>`;
    };
    const el = this._mk('play', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>PLAY</h2><span class="hint">MAP · ${esc(M.en)}</span></header>
      <div class="wp-modes">${WAR_MODE_LIST.map(card).join('')}</div></div>`, 'dim');
    el.querySelectorAll('[data-a="go"]').forEach(b => onTap(b, () => { a.audio.ui('go'); a.startWar({ wmode: b.dataset.m, size: b.dataset.k }); }));
    this._acts(el, {});
    this.show('play'); a.scene('menu');
  }
  _warSetup() { this._play(); }

  // ---- LOADOUT（12-11 02:36「メインメニューに LOADOUT を作って、出撃前にロードアウトやアタッチメントを…キャラメイク」）:
  //  兵科ごとの武器・付属品・道具（出撃の画面と同じ一覧。profile.war）と、自分の見た目（profile.me: 性別・顔の型と形・肌・髪・目）。
  //  左は背景の兵士（タイトルの場面の分隊長の場所。選んだ物と見た目で描く）
  _warlo() {
    const a = this.app, W = warPrefs(a.profile);
    const st = this.wlo || (this.wlo = { cls: CLASSES[W.cls] ? W.cls : 'assault', tab: 'pri', f: {} });
    const cls = st.cls, tab = st.tab, d = loData(a.profile, cls, tab);
    const me = this._me();
    let body = '';
    if (tab === 'look') body = this._lookHtml(me);
    else {
      const rows = tab === 'pri' ? [d.gunRow, ...d.att] : tab === 'sec' ? [d.secRow, ...d.att2] : [d.gad, d.mel];
      const lists = loLists(rows, tab === 'sec' ? 'datt2' : 'datt', st.f[tab], tab).replace(/dps-scroll scroller/g, 'scroll');
      body = `<div class="wlo-pane">${lists}</div>${d.stats ? `<div class="wlo-stats dps-stats on">${statsHtml(d.stats)}</div>` : ''}`;
    }
    const TABS = [['pri', 'メイン'], ['sec', 'サブ'], ['gad', '道具'], ['look', '見た目']];
    const el = this._mk('warlo', `<div class="sc-wrap wlo"><header class="sc-head">${BACK}<h2>LOADOUT</h2><span class="hint">${esc(CLASSES[cls].name)}${tab === 'pri' ? ' · ' + esc(d.gunName) : tab === 'sec' ? ' · ' + esc(d.secName) : ''}</span></header>
      <div class="wlo-top"><div class="tabs wlo-cls" role="tablist">${CLASS_LIST.map(c => `<button class="tab${c === cls ? ' on' : ''}" data-a="cls" data-v="${c}" role="tab" aria-selected="${c === cls}">${esc(CLASSES[c].name)}</button>`).join('')}</div>
      <div class="wlo-sub" role="tablist">${TABS.map(([k, lb]) => `<button class="wlo-t${k === tab ? ' on' : ''}" data-a="tab" data-v="${k}" role="tab" aria-selected="${k === tab}">${lb}</button>`).join('')}</div></div>
      <div class="wlo-body wlo-b-${tab}">${body}</div></div>`, 'wlo-s');
    this._acts(el, {
      cls: (b) => { st.cls = b.dataset.v; W.cls = st.cls; a.saveProfile(); this._warlo(); },
      tab: (b) => { st.tab = b.dataset.v; this._warlo(); },
    });
    // 一覧の札: 枠を選ぶ（dattf）・物を選ぶ（出撃の画面と同じ loApply）
    el.querySelectorAll('.wlo-body [data-btn]').forEach(b => { const k = b.dataset.btn; if (k === 'dscroll') return; onTap(b, () => {
      a.audio.ui('tap');
      if (k === 'dattf') { st.f[tab] = b.dataset.sub; this._warlo(); return; }
      if (loApply(a.profile, cls, k, b.dataset.sub, d)) { a.saveProfile(); this._warlo(); }
    }); });
    if (tab === 'look') this._lookBind(el, me);
    this._wloScene();
    this.show('warlo'); a.scene('menu');
  }
  // 背景の兵士を、いま選んでいる物と見た目に
  _wloScene() {
    const a = this.app, st = this.wlo; if (!a.titleScene || !st) return;
    const W = warPrefs(a.profile), d = loData(a.profile, st.cls, st.tab), me = this._me();
    a.titleScene.setLo({ cls: st.cls, gun: d.gun, sec: d.sec, att: { [d.gun]: W.att[d.gun] || {}, [d.sec]: W.att[d.sec] || {} }, gad: (W.gad || {})[st.cls], mel: W.mel, me: { ...me, face: { ...me.face } }, slot: st.tab === 'sec' ? 1 : 0, focus: st.tab === 'look' ? 'face' : 'body' });
  }
  // 自分の見た目（profile.me）。なければ既定（男性・顔の型 1・肌 2・髪 1・目 1）
  _me() {
    const p = this.app.profile;
    if (!p.me || typeof p.me !== 'object') p.me = { sex: 'm', fi: 0, face: { ...FACES_M[0] }, skin: 1, hair: 0, eye: 0 };
    const m = p.me; if (!m.face) m.face = { ...(m.sex === 'f' ? FACES_F : FACES_M)[m.fi || 0] };
    return m;
  }
  _lookHtml(me) {
    const css = (c) => `rgb(${c.map(v => Math.round(Math.pow(v, 1 / 2.2) * 255)).join(',')})`;
    const F = me.sex === 'f' ? FACES_F : FACES_M;
    return `<div class="wlo-look scroll"><div class="wlo-lk">
      <div class="lk-row"><span>性別</span><div class="lk-c" data-k="sex"></div></div>
      <div class="lk-row"><span>顔の型</span><div class="lk-c" data-k="fi"></div></div>
      ${FACE_KEYS.map(k => `<div class="lk-row"><span>${FACE_LB[k] || k}</span><div class="lk-s" data-k="f:${k}"></div></div>`).join('')}
      <div class="lk-row"><span>肌</span><div class="lk-c" data-k="skin"></div></div>
      <div class="lk-row"><span>髪</span><div class="lk-c" data-k="hair"></div></div>
      <div class="lk-row"><span>目</span><div class="lk-c" data-k="eye"></div></div>
      <input type="hidden" data-css="${esc(JSON.stringify([SKINS.map(css), HAIRS.map(css), IRIS.map(css), F.length]))}">
    </div></div>`;
  }
  _lookBind(el, me) {
    const a = this.app, save = () => { a.saveProfile(); this._warlo(); };
    const [sk, hr, ir, nF] = JSON.parse(el.querySelector('[data-css]').dataset.css);
    const q = (k) => el.querySelector(`[data-k="${k}"]`);
    chips(q('sex'), [['m', '男性'], ['f', '女性']], me.sex || 'm', (v) => { me.sex = v; me.fi = 0; me.face = { ...(v === 'f' ? FACES_F : FACES_M)[0] }; save(); });
    chips(q('fi'), Array.from({ length: nF }, (_, i) => [i, `型 ${i + 1}`]), me.fi || 0, (v) => { me.fi = v; me.face = { ...(me.sex === 'f' ? FACES_F : FACES_M)[v] }; save(); });
    // 顔の形の目盛り: 動かしている間は背景の兵士だけ描き直す（画面を作り直すと指が離れる）
    for (const k of FACE_KEYS) slider(this.stage, q('f:' + k), { min: -1, max: 1, step: 0.25, value: me.face[k] || 0, label: FACE_LB[k] || k, fmt: (v) => (v > 0 ? '+' : '') + Math.round(v * 4), onInput: (v) => { me.face[k] = v; a.saveProfile(); this._wloScene(); } });
    chips(q('skin'), sk.map((c, i) => [i, `肌 ${i + 1}`, c]), me.skin ?? 1, (v) => { me.skin = v; save(); }, { swatch: true });
    chips(q('hair'), hr.map((c, i) => [i, `髪 ${i + 1}`, c]), me.hair ?? 0, (v) => { me.hair = v; save(); }, { swatch: true });
    chips(q('eye'), ir.map((c, i) => [i, `目 ${i + 1}`, c]), me.eye ?? 0, (v) => { me.eye = v; save(); }, { swatch: true });
  }

  // ---- 作戦の準備（ひとり／ホストのロビーでも使う）
  _mission(opt = {}) {
    const a = this.app, s = opt.sel || this.sel;
    if (!PVE_MAPS.includes(s.map)) s.map = PVE_MAPS[0];
    const def = MAPS[s.map];
    const entries = (def.spawn.swat || []).map((e, i) => [i, e.name]);
    if (s.entry >= entries.length) s.entry = 0;
    const net = !!opt.net;
    const el = this._mk('mission', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>${net ? '作戦設定' : '作戦準備'}</h2><span class="hint">${esc(def.name)}</span></header>
      <div class="split">
        <div class="pane maps scroll">${PVE_MAPS.map(id => { const m = MAPS[id]; return `<button class="mapcard${id === s.map ? ' on' : ''}" data-map="${id}"><b>${esc(m.name)}</b><small>${esc(m.en)} · ${TIME_JA[m.time] || ''}${m.levels.length > 1 ? ` · ${m.levels.length}階` : ''}</small></button>`; }).join('')}</div>
        <div class="pane rows scroll">
          <div class="row"><div class="rl"><b>作戦</b></div><div class="rc" data-k="mission"></div></div>
          <p class="note mdesc">${esc(MISSIONS[s.mission].desc)}</p>
          <div class="row"><div class="rl"><b>難易度</b></div><div class="rc" data-k="diff"></div></div>
          <p class="note ddesc">${esc(DIFFS[s.diff].desc)}</p>
          ${net ? '' : `<div class="row"><div class="rl"><b>人数</b><small>自分＋AI隊員</small></div><div class="rc" data-k="team"></div></div>`}
          <div class="row"><div class="rl"><b>突入口</b></div><div class="rc" data-k="entry"></div></div>
          <p class="note">${esc(def.desc)}</p>
        </div>
      </div>
      <div class="sc-foot"><button class="btn ghost" data-a="lo">装備</button><button class="btn primary" data-a="go">${net ? '決定' : 'ブリーフィング'}</button></div></div>`, 'dim');
    el.querySelectorAll('[data-map]').forEach(b => onTap(b, () => { s.map = b.dataset.map; s.entry = 0; this.app.audio.ui('tap'); this._mission(opt); }));
    chips(el.querySelector('[data-k="mission"]'), MISSION_LIST.filter(m => !def.missions || def.missions[m]).map(m => [m, MISSIONS[m].name]), s.mission, (v) => { s.mission = v; el.querySelector('.mdesc').textContent = MISSIONS[v].desc; });
    chips(el.querySelector('[data-k="diff"]'), Object.keys(DIFFS).map(d => [d, DIFFS[d].name]), s.diff, (v) => { s.diff = v; el.querySelector('.ddesc').textContent = DIFFS[v].desc; });
    if (!net) chips(el.querySelector('[data-k="team"]'), [[1, '1名'], [2, '2名'], [3, '3名'], [4, '4名']], s.team, (v) => { s.team = v; });
    chips(el.querySelector('[data-k="entry"]'), entries, s.entry, (v) => { s.entry = v; });
    this._acts(el, {
      lo: () => this.open('loadout', { kind: 'pve', team: net ? 1 : s.team }),
      go: () => { if (net) { if (opt.onDone) opt.onDone(s); this.back(); } else this.open('brief', s); },
    });
    this.show('mission'); a.scene('menu');
  }
  _brief(s) {
    const a = this.app, def = MAPS[s.map], M = MISSIONS[s.mission];
    const el = this._mk('brief', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>ブリーフィング</h2><span class="hint">${esc(def.name)} · ${esc(M.name)} · ${esc(DIFFS[s.diff].name)}</span></header>
      <div class="split brief">
        <div class="pane planbox"><canvas class="plan"></canvas><div class="plan-lv"></div></div>
        <div class="pane rows scroll">
          <h3>状況</h3><p>${esc(M.desc)}</p>
          <h3>目的</h3><ul class="obj">${objectives(s.mission).map(o => `<li>${esc(o)}</li>`).join('')}</ul>
          <h3>交戦規定</h3><p class="note">実弾は、相手が銃を向けた・撃った・抜こうとしたとき、または武装したまま警告に従わないときのみ。投降者・拘束者・丸腰の者・市民への発砲は重大な違反。警告 → 拘束 → TOCへ報告。</p>
          <h3>突入口</h3><p>${esc(def.spawn.swat[s.entry].name)}</p>
        </div>
      </div>
      <div class="sc-foot"><button class="btn ghost" data-a="lo">装備</button><button class="btn primary" data-a="go">出動</button></div></div>`, 'dim');
    this._drawPlan(el.querySelector('.planbox'), s.map, { entry: s.entry, showEntries: true });
    this._acts(el, { lo: () => this.open('loadout', { kind: 'pve', team: s.team }), go: () => a.startPve({ ...s }) });
    this.show('brief'); a.scene('menu');
  }
  // 見取り図（階の切り替えつき）
  _drawPlan(box, mapId, o = {}) {
    const def = MAPS[mapId];
    let w;
    try { w = baseWorld(mapId); } catch (e) { box.innerHTML = '<p class="note">見取り図なし</p>'; return; }
    const plan = buildPlan(w, def, 5);
    const cv = box.querySelector('canvas'), lv = box.querySelector('.plan-lv');
    let L = o.level ?? 0;
    const draw = () => {
      const src = plan.levels[L];
      cv.width = src.width; cv.height = src.height;
      const x = cv.getContext('2d');
      x.drawImage(src, 0, 0);
      const s = plan.s / CS;
      x.font = 'bold 11px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const r of def.rooms || []) { const [nm, en, ri, rj, rL = 0] = r; if (rL !== L) continue; x.fillStyle = 'rgba(0,0,0,0.55)'; const t = nm; const tw = x.measureText(t).width + 8; x.fillRect(ri * plan.s - tw / 2, rj * plan.s - 8, tw, 16); x.fillStyle = '#f2f4f6'; x.fillText(t, ri * plan.s, rj * plan.s); }
      if (o.showEntries) (def.spawn.swat || []).forEach((e, i) => { if ((e.L || 0) !== L) return; x.fillStyle = i === o.entry ? '#ffd34a' : 'rgba(255,211,74,0.45)'; x.beginPath(); x.arc(e.x * plan.s, e.z * plan.s, i === o.entry ? 8 : 6, 0, Math.PI * 2); x.fill(); x.fillStyle = '#111'; x.fillText(String(i + 1), e.x * plan.s, e.z * plan.s + 0.5); });
      if (o.marks) for (const m of o.marks) { if ((m.L || 0) !== L) continue; x.fillStyle = m.col; x.beginPath(); if (m.sq) x.rect(m.x * s - 5, m.z * s - 5, 10, 10); else x.arc(m.x * s, m.z * s, m.r || 5, 0, Math.PI * 2); x.fill(); if (m.me) { x.strokeStyle = '#000'; x.lineWidth = 2; x.stroke(); } }
    };
    lv.innerHTML = plan.levels.length > 1 ? plan.levels.map((_, i) => `<button class="chip${i === L ? ' on' : ''}" data-l="${i}">${i + 1}階</button>`).join('') : '';
    lv.querySelectorAll('[data-l]').forEach(b => onTap(b, () => { L = +b.dataset.l; lv.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b)); draw(); }));
    draw();
  }

  // ---- 装備
  _loadout(o = {}) {
    const a = this.app;
    const el = this._mk('loadout', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>装備</h2><span class="hint">${o.kind === 'pvp' ? '対戦（陣営ごと）' : '自分とAI隊員'}</span></header><div class="lo-host"></div></div>`, 'dim');
    this.lo = new LoadoutEditor(a, el.querySelector('.lo-host'), o);
    this.show('loadout'); a.scene('menu');
  }

  // ---- 対戦の準備（ひとり／ホストのロビー）
  _pvpSetup(opt) {
    opt = opt || {};
    const a = this.app, s = opt.sel || this.pv, net = !!opt.net;
    const maps = MAP_LIST.filter(id => (PVP_MAPS.includes(id) || PVE_MAPS.includes(id)) && id !== 'training');
    if (!maps.includes(s.map)) s.map = maps[0];
    const def = MAPS[s.map];
    const el = this._mk('pvpSetup', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>${net ? 'ルーム設定' : '対戦設定'}</h2><span class="hint">${esc(MODE_INFO[s.mode].name)} · ${esc(def.name)}</span></header>
      <div class="split">
        <div class="pane maps scroll">${maps.map(id => { const m = MAPS[id]; return `<button class="mapcard${id === s.map ? ' on' : ''}" data-map="${id}"><b>${esc(m.name)}</b><small>${PVP_MAPS.includes(id) && !PVE_MAPS.includes(id) ? '対戦用' : '作戦と共用'} · ${TIME_JA[m.time] || ''}</small></button>`; }).join('')}</div>
        <div class="pane rows scroll">
          <div class="row"><div class="rl"><b>モード</b></div><div class="rc" data-k="mode"></div></div>
          <p class="note modedesc">${esc(MODE_INFO[s.mode].desc)}</p>
          ${net ? '' : `<div class="row"><div class="rl"><b>自チーム</b><small>自分を含む</small></div><div class="rc" data-k="t0"></div></div>
          <div class="row"><div class="rl"><b>敵チーム</b></div><div class="rc" data-k="t1"></div></div>
          <div class="row"><div class="rl"><b>陣営</b><small>前半</small></div><div class="rc" data-k="side"></div></div>`}
          <div class="row"><div class="rl"><b>ボットの強さ</b></div><div class="rc" data-k="bot"></div></div>
          <div class="row tdm-only"><div class="rl"><b>時間</b></div><div class="rc" data-k="time"></div></div>
          <div class="row rnd-only"><div class="rl"><b>勝利ラウンド</b><small>先に取った方の勝ち</small></div><div class="rc" data-k="wins"></div></div>
          <div class="row"><div class="rl"><b>エイムアシスト</b><small>タッチ操作のみ</small></div><div class="rc" data-k="aa"></div></div>
          <div class="row"><div class="rl"><b>味方撃ち</b></div><div class="rc" data-k="ff"></div></div>
        </div>
      </div>
      <div class="sc-foot"><button class="btn ghost" data-a="lo">装備</button><button class="btn primary" data-a="go">${net ? '決定' : '開始'}</button></div></div>`, 'dim');
    const vis = () => { el.querySelector('.tdm-only').style.display = s.mode === 'tdm' ? '' : 'none'; el.querySelector('.rnd-only').style.display = s.mode === 'tdm' ? 'none' : ''; };
    el.querySelectorAll('[data-map]').forEach(b => onTap(b, () => { s.map = b.dataset.map; this.app.audio.ui('tap'); this._pvpSetup(opt); }));
    chips(el.querySelector('[data-k="mode"]'), PVP_MODES.map(m => [m, MODE_INFO[m].name]), s.mode, (v) => { s.mode = v; el.querySelector('.modedesc').textContent = MODE_INFO[v].desc; vis(); });
    if (!net) {
      chips(el.querySelector('[data-k="t0"]'), [1, 2, 3, 4].map(n => [n, n + '名']), s.teams[0], (v) => { s.teams[0] = v; });
      chips(el.querySelector('[data-k="t1"]'), [1, 2, 3, 4].map(n => [n, n + '名']), s.teams[1], (v) => { s.teams[1] = v; });
      chips(el.querySelector('[data-k="side"]'), [[0, 'SWAT'], [1, '立てこもり犯']], s.side, (v) => { s.side = v; });
    }
    chips(el.querySelector('[data-k="bot"]'), [[1, '弱'], [2, '標準'], [3, '強']], s.botLevel, (v) => { s.botLevel = v; });
    chips(el.querySelector('[data-k="time"]'), [[5, '5分'], [8, '8分'], [10, '10分'], [15, '15分']], s.time, (v) => { s.time = v; });
    chips(el.querySelector('[data-k="wins"]'), [[2, '2'], [3, '3'], [4, '4'], [5, '5']], s.wins, (v) => { s.wins = v; });
    chips(el.querySelector('[data-k="aa"]'), [[0, 'オフ'], [1, '弱'], [2, '標準']], s.aimAssist, (v) => { s.aimAssist = v; });
    chips(el.querySelector('[data-k="ff"]'), [[false, 'オフ'], [true, 'オン']], s.ff, (v) => { s.ff = v; });
    vis();
    this._acts(el, {
      lo: () => this.open('loadout', { kind: 'pvp' }),
      go: () => { if (net) { if (opt.onDone) opt.onDone(s); this.back(); } else a.startPvp({ ...s, teams: s.teams.slice() }); },
    });
    this.show('pvpSetup'); a.scene('menu');
  }

  // ---- オンライン: ルームを作る／参加
  _multi(kind) {
    const a = this.app;
    const el = this._mk('multi', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>${kind === 'pvp' ? 'オンライン対戦' : '協力（オンライン）'}</h2></header>
      <div class="big-choice">
        <button class="bc" data-a="host"><b>ルーム作成</b><span>5文字のコードと招待リンクを発行。</span></button>
        <button class="bc" data-a="join"><b>コードで参加</b><span>5文字のコードを入力。招待リンクなら自動で参加。</span></button>
      </div>
      <p class="note center">${esc(a.netNote())}</p></div>`, 'dim');
    this._acts(el, {
      host: () => a.hostRoom(kind),
      join: async () => { const v = await textModal({ title: 'ルームコード', note: '5文字（例: KX7QM）', maxLength: 8, validate: (t) => a.normCode(t) ? '' : '5文字のコードを入力（使えない文字があります）' }); if (v) a.joinRoom(a.normCode(v)); },
    });
    this.show('multi'); a.scene('menu');
  }
  _join(code) { this.app.joinRoom(code); }
  netWait(msg, onCancel) {
    const el = this._mk('netwait', `<div class="ld"><div class="ld-name">${TITLE}</div><p class="nw-msg">${esc(msg)}</p><div class="spin"></div><button class="btn ghost" data-a="cancel">中止</button></div>`);
    this._acts(el, { cancel: () => onCancel && onCancel() });
    this.show('netwait');
  }
  netError(msg) {
    const el = this._mk('neterr', `<div class="ld"><div class="ld-name">${TITLE}</div><p class="ld-err">${esc(msg)}</p><button class="btn primary" data-a="ok">タイトルへ</button></div>`);
    this._acts(el, { ok: () => this.app.toTitle() });
    this.show('neterr');
  }
  // ロビー（ホストとゲスト共通。ホストだけ設定を変えられる）
  _lobby() {
    const a = this.app, N = a.net;
    if (!N) { this.reset('title'); return; }
    const host = N.role === 'host';
    const el = this._mk('lobby', `<div class="sc-wrap"><header class="sc-head"><button class="back" data-a="leave"><span>退出</span></button><h2>ロビー</h2><span class="hint code">ルーム <b>${esc(N.code)}</b></span><button class="btn small" data-a="share">招待</button></header>
      <div class="split lobby">
        <div class="pane roster scroll"></div>
        <div class="pane rows scroll lob-set"></div>
      </div>
      <div class="sc-foot"><span class="conn"></span>${host ? '<button class="btn ghost" data-a="set">設定</button><button class="btn primary" data-a="start">開始</button>' : '<span class="wait">ホストの開始待ち…</span>'}<button class="btn ghost" data-a="lo">装備</button></div></div>`, 'dim');
    this._acts(el, {
      leave: () => a.leaveRoom(),
      share: () => a.shareRoom(),
      set: () => { const S = N.sess; if (S.kind === 'pvp') this.open('pvpSetup', { net: true, sel: S.cfg, onDone: (v) => S.setCfg(v) }); else this.open('mission', { net: true, sel: S.cfg, onDone: (v) => S.setCfg(v) }); },
      start: () => a.hostStart(),
      lo: () => this.open('loadout', { kind: N.sess.kind === 'pvp' ? 'pvp' : 'pve', team: 1 }),
    });
    this.show('lobby'); a.scene('menu');
    this.netRoster();
  }
  netRoster() {
    if (this.cur !== 'lobby') return;
    const a = this.app, N = a.net; if (!N) return;
    const el = this.el.lobby, S = N.sess, host = N.role === 'host';
    const cfg = S.cfg || {};
    const pvp = S.kind === 'pvp';
    const ro = S.roster || [];
    const teamOf = (r) => r.team || 0;
    const rowHTML = (r) => `<div class="pl${r.on ? '' : ' off'}"><b>${esc(r.name)}</b>${r.host ? '<em>ホスト</em>' : ''}${r.cid === S.cid ? '<em class="me">自分</em>' : ''}${r.on ? '' : '<em class="bad">応答なし</em>'}${pvp && host ? `<button class="chip small" data-team="${esc(r.cid)}">${teamOf(r) ? '赤へ' : '青へ'}</button>` : ''}</div>`;
    let html;
    if (pvp) {
      const sizes = cfg.teams || [4, 4];
      html = [0, 1].map(t => { const list = ro.filter(r => teamOf(r) === t); return `<div class="team t${t}"><h4>${t === 0 ? '青チーム' : '赤チーム'} <small>${list.length}名＋ボット${Math.max(0, sizes[t] - list.length)}</small></h4>${list.map(rowHTML).join('')}</div>`; }).join('');
      if (host) html += `<div class="row"><div class="rl"><b>人数</b><small>空き枠はボット</small></div><div class="rc"><span class="mini">青</span><span data-k="s0"></span><span class="mini">赤</span><span data-k="s1"></span></div></div>`;
    } else html = `<h4>隊員 <small>${ro.length}名＋AI${Math.max(0, 4 - ro.length)}</small></h4>` + ro.map(rowHTML).join('');
    el.querySelector('.roster').innerHTML = html;
    if (pvp && host) {
      el.querySelectorAll('[data-team]').forEach(b => onTap(b, () => S.setTeam(b.dataset.team, teamOf(ro.find(r => r.cid === b.dataset.team)) ? 0 : 1)));
      const sizes = cfg.teams || [4, 4];
      chips(el.querySelector('[data-k="s0"]'), [1, 2, 3, 4].map(n => [n, String(n)]), sizes[0], (v) => { const c = { ...cfg, teams: [v, sizes[1]] }; S.setCfg(c); });
      chips(el.querySelector('[data-k="s1"]'), [1, 2, 3, 4].map(n => [n, String(n)]), sizes[1], (v) => { const c = { ...cfg, teams: [sizes[0], v] }; S.setCfg(c); });
    }
    // 設定の要約
    const set = el.querySelector('.lob-set');
    if (pvp) set.innerHTML = `<h3>${esc(MODE_INFO[cfg.mode] ? MODE_INFO[cfg.mode].name : '')}</h3><p>${esc(MAPS[cfg.map] ? MAPS[cfg.map].name : '')}</p><dl class="kv"><dt>ボット</dt><dd>${['', '弱', '標準', '強'][cfg.botLevel || 2]}</dd>${cfg.mode === 'tdm' ? `<dt>時間</dt><dd>${cfg.time}分</dd>` : `<dt>勝利ラウンド</dt><dd>${cfg.wins}</dd>`}<dt>エイムアシスト</dt><dd>${['オフ', '弱', '標準'][cfg.aimAssist ?? 1]}</dd><dt>味方撃ち</dt><dd>${cfg.ff ? 'オン' : 'オフ'}</dd></dl>`;
    else set.innerHTML = `<h3>${esc(MISSIONS[cfg.mission] ? MISSIONS[cfg.mission].name : '')}</h3><p>${esc(MAPS[cfg.map] ? MAPS[cfg.map].name : '')}</p><dl class="kv"><dt>難易度</dt><dd>${esc(DIFFS[cfg.diff] ? DIFFS[cfg.diff].name : '')}</dd><dt>突入口</dt><dd>${esc(MAPS[cfg.map] && MAPS[cfg.map].spawn.swat[cfg.entry || 0] ? MAPS[cfg.map].spawn.swat[cfg.entry || 0].name : '')}</dd></dl><p class="note">空き枠（最大4名）はAI隊員。</p>`;
    el.querySelector('.conn').textContent = a.connText(N.link.info && N.link.info());
    const st = el.querySelector('[data-a="start"]');
    if (st) st.classList.toggle('dis', !S.canStart());
  }

  // ---- 一時停止
  _pause() {
    const a = this.app, g = a.game;
    if (g && g.S.war) return this._warPause();
    const pve = g && !g.S.pvp && g.S.m && g.S.m.kind === 'pve';
    const net = !!(g && g.net);
    const el = this._mk('pause', `<div class="pz"><h2>一時停止${net ? '<small>オンライン中は停止しません</small>' : ''}</h2>
      <nav class="t-menu">
        <button class="mi main" data-a="resume"><span class="mi-l">再開</span></button>
        <button class="mi" data-a="tablet"><span class="mi-l">地図・目的</span></button>
        <button class="mi" data-a="settings"><span class="mi-l">設定</span></button>
        <button class="mi" data-a="book"><span class="mi-l">資料室</span></button>
        ${pve && (!net || a.net.role === 'host') ? `<button class="mi" data-a="abort"><span class="mi-l">${g.S.m.softDone ? '作戦終了' : '撤収'}</span></button>` : ''}
        <button class="mi danger" data-a="quit"><span class="mi-l">${net ? '退出' : 'タイトルへ'}</span></button>
      </nav></div>`, 'dim');
    this._acts(el, {
      resume: () => a.resumeGame(),
      tablet: () => this.open('tablet'),
      settings: () => this.open('settings', 'ctrl'),
      book: () => this.open('book', 'play'),
    });
    const ab = el.querySelector('[data-a="abort"]');
    if (ab) confirmTap(ab, () => a.confirmMode(), () => a.abortMission(), '<span class="mi-l">もう一度押すと終える</span>');
    confirmTap(el.querySelector('[data-a="quit"]'), () => a.confirmMode(), () => net ? a.leaveRoom() : a.quitToTitle(), '<span class="mi-l">もう一度押すと出る</span>');
    this.show('pause'); a.scene('pause');
  }
  // 大規模戦 の一時停止
  _warPause() {
    const a = this.app, g = a.game, m = g.S.m, range = m.mode === 'range';
    const MD = WAR_MODES[m.mode] || WAR_MODES.conquest;
    const line = range ? 'SHOOTING RANGE' : `${MD.en} · ${sizeLabel(m.per)} · ${(WAR_MAPS[g.S.map] || {}).en || ''}`;
    const el = this._mk('pause', `<div class="pz"><h2>PAUSED<small>${esc(line)}</small></h2>
      <nav class="wt-menu pz-menu">
        <button class="wm main" data-a="resume"><b>RESUME</b><span>再開</span></button>
        ${range ? '<button class="wm" data-a="loadout"><b>LOADOUT</b><span>兵科・銃を変える</span></button>' : `${g.p.alive ? '<button class="wm" data-a="redeploy"><b>REDEPLOY</b><span>再出撃（倒れたことになる）</span></button>' : ''}<button class="wm" data-a="tablet"><b>MAP</b><span>地図・状況</span></button>`}
        <button class="wm" data-a="settings"><b>SETTINGS</b><span>設定</span></button>
        <button class="wm danger" data-a="quit"><b>QUIT</b><span>${range ? '射撃場を出る' : '試合を出る'}</span></button>
      </nav></div>`, 'dim');
    this._acts(el, {
      resume: () => a.resumeGame(),
      tablet: () => this.open('tablet'),
      settings: () => this.open('settings', 'ctrl'),
      loadout: () => { a.resumeGame(); if (a.game && a.game.p.alive) a.game.acts.push({ a: 'warRedeploy' }); },
    });
    confirmTap(el.querySelector('[data-a="quit"]'), () => a.confirmMode(), () => a.quitToTitle(), '<b>QUIT</b><span>もう一度押すと出る</span>');
    // 再出撃（11-19 18:16）: 生きていても倒れていても、倒れたことにしてすぐ出撃の画面へ。やり直せないので指だと2回押す
    const rd = el.querySelector('[data-a="redeploy"]');
    if (rd) confirmTap(rd, () => a.confirmMode(), () => { a.resumeGame(); if (a.game && a.game.p.alive) a.game.acts.push({ a: 'warRedeploy' }); }, '<b>REDEPLOY</b><span>もう一度押すと再出撃</span>');
    this.show('pause'); a.scene('pause');
  }
  // ---- 地図（タブレット）
  _tablet() {
    const a = this.app, g = a.game;
    if (!g) { this.back(); return; }
    if (g.S.war) return this._warTablet();
    const S = g.S, p = g.p, def = MAPS[S.map];
    const ob = g._objectives();
    const el = this._mk('tablet', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>地図</h2><span class="hint">${esc(def.name)}</span></header>
      <div class="split brief"><div class="pane planbox"><canvas class="plan"></canvas><div class="plan-lv"></div></div>
      <div class="pane rows scroll"><h3>目的</h3><div class="tab-obj">${ob.html}</div>${!S.pvp && S.m.kind === 'pve' ? `<ul class="obj">${objectives(S.m.mission).map(o => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
      <p class="note">黄: 自分　青: 味方　赤: 容疑者　緑: 市民　黄土: 投降・拘束</p></div></div></div>`, 'dim');
    const marks = [];
    for (const b of S.actors) {
      if (b.isDrone || (!b.alive && !b.dead)) continue;
      const L = Math.max(0, Math.floor((b.y + 0.4) / 3));
      if (b === p) { marks.push({ x: b.x, z: b.z, L, col: '#ffd34a', r: 6, me: true }); continue; }
      const mate = S.pvp ? b.team === p.team : b.kind === 'swat';
      if (mate) marks.push({ x: b.x, z: b.z, L, col: b.alive ? TC.ally : '#666', r: 5 });
      else if (b.spot > 0 || g._visCache(b)) marks.push({ x: b.x, z: b.z, L, col: b.kind === 'civ' ? '#7be07b' : b.cuffed || b.comply ? '#d8b44a' : '#ff4a3a', r: 5 });
    }
    if (S.m && S.m.bombs) for (const b of S.m.bombs) if (b.found && !b.done) marks.push({ x: b.x, z: b.z, L: b.L || 0, col: '#ff9a20', sq: true });
    this._drawPlan(el.querySelector('.planbox'), S.map, { marks, level: Math.max(0, Math.floor((p.y + 0.4) / 3)) });
    this.show('tablet');
  }

  // 大規模戦の地図: 全体の絵・拠点・本陣・自分と味方
  _warTablet() {
    const a = this.app, g = a.game, S = g.S, p = g.p;
    const ob = g._objectives();
    const el = this._mk('tablet', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>MAP</h2><span class="hint">${esc(WAR_MAPS[S.map].en)}（${esc(WAR_MAPS[S.map].name)}）</span></header>
      <div class="split brief"><div class="pane planbox"><canvas class="plan"></canvas></div>
      <div class="pane rows scroll"><h3>状況</h3><div class="tab-obj">${ob.html}</div>
      <p class="note">黄: 自分　青: 味方　赤: 敵　四角: 本陣（取れない出撃地点）　丸: 拠点　赤い点線: 範囲（外に10秒いると死亡）</p></div></div></div>`, 'dim');
    const box = el.querySelector('.planbox'), cv = box.querySelector('canvas');
    const img = this._warImg && this._warImg.w === g.w && this._warImg.size === S.m.size ? this._warImg.img : (this._warImg = { w: g.w, size: S.m.size, img: warPlanImage(g.w, S.m) }).img;
    requestAnimationFrame(() => {
      const r = box.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), side = Math.max(120, Math.min(r.width, r.height) - 8);
      cv.width = Math.round(side * dpr); cv.height = Math.round(side * dpr); cv.style.width = side + 'px'; cv.style.height = side + 'px';
      const ctx = cv.getContext('2d');
      // 範囲（少し外まで）を切り出して描く
      const R = S.m.rect, pad = 60, x0 = Math.max(0, R[0] - pad), z0 = Math.max(0, R[1] - pad), span = Math.max(R[2] - R[0], R[3] - R[1]) + pad * 2;
      const k = cv.width / span;
      ctx.drawImage(img, x0 / 2, z0 / 2, span / 2, span / 2, 0, 0, cv.width, cv.height);
      const toXY = (x, z) => [(x - x0) * k, (z - z0) * k];
      drawWarMarks(ctx, S.m, p.team, toXY, dpr * 1.2);
      for (const b of S.actors) {
        if (!b.alive) continue;
        const [x, y] = toXY(b.x, b.z);
        ctx.fillStyle = b === p ? '#ffd34a' : b.team === p.team ? TC.ally : TC.enemy;
        if (b !== p && b.team !== p.team && !(b.spot > 0 || g._visCache(b))) continue;
        ctx.beginPath(); ctx.arc(x, y, (b === p ? 5 : 3.5) * dpr, 0, Math.PI * 2); ctx.fill();
        if (b === p) { ctx.strokeStyle = '#ffd34a'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(b.yaw) * 14 * dpr, y + Math.cos(b.yaw) * 14 * dpr); ctx.stroke(); }
      }
    });
    this.show('tablet');
  }

  // ---- 結果
  _result(res) {
    const a = this.app;
    if (res.pvp) return this._resultPvp(res);
    const sc = res.score || { parts: [], total: 0, grade: 'F', viol: [], stats: {} };
    const M = MISSIONS[res.mission] || { name: '' };
    const why = { wiped: '部隊全滅', hostages: '人質全員死亡', bomb: '爆弾爆発', player: '', ai: 'AI部隊が任務終了' }[res.why] || '';
    const VN = { kill_unjust: '不当な殺傷', civkill: '市民の死亡', civhurt: '市民の負傷', civforce: '市民への実力行使', force: '不当な実力行使', ff: '味方への発砲' };
    const st = sc.stats || {};
    const acc = res.me && res.me.sh ? Math.round(100 * res.me.hi / res.me.sh) : 0;
    const el = this._mk('result', `<div class="sc-wrap"><header class="sc-head"><h2>${res.res === 'fail' ? '作戦失敗' : res.res === 'abort' && !res.soft ? '撤収' : '作戦完了'}</h2><span class="hint">${esc(MAPS[res.map].name)} · ${esc(M.name)} · ${esc(DIFFS[res.diff] ? DIFFS[res.diff].name : '')}${why ? ' · ' + why : ''}</span></header>
      <div class="split result">
        <div class="pane gradebox"><div class="grade" style="color:${GRADE_COL[sc.grade]}">${sc.grade}</div><div class="total">${sc.total}<small>/100</small></div>
          <dl class="kv"><dt>時間</dt><dd>${fmtTime(st.time || 0)}</dd><dt>逮捕</dt><dd>${st.arrested || 0}/${st.susTotal || 0}</dd><dt>容疑者の死亡</dt><dd>${st.killed || 0}</dd><dt>救出</dt><dd>${st.rescued || 0}/${st.civTotal || 0}</dd><dt>命中率</dt><dd>${acc}%</dd></dl></div>
        <div class="pane rows scroll"><table class="score"><tbody>${sc.parts.map(p => `<tr><th>${esc(p.name)}<small>${esc(p.note || '')}</small></th><td>${p.got}<small>/${p.max}</small></td></tr>`).join('')}</tbody></table>
          ${sc.viol.length ? `<h3>違反</h3><ul class="viol">${sc.viol.map(v => `<li><b>${esc(VN[v.v] || v.v)}</b>${v.byName ? `（${esc(v.byName)}）` : ''} −${v.pen}</li>`).join('')}</ul>` : '<p class="good">交戦規定違反なし</p>'}</div>
      </div>
      <div class="sc-foot">${res.net ? (a.net && a.net.role === 'host' ? '<button class="btn primary" data-a="again">ロビーへ</button>' : '<span class="wait">ホスト待ち…</span>') : '<button class="btn ghost" data-a="lo">装備</button><button class="btn primary" data-a="again">再出動</button>'}<button class="btn ghost" data-a="title">${res.net ? '退出' : 'タイトルへ'}</button></div></div>`, 'dim');
    this._acts(el, {
      again: () => res.net ? a.netAgain() : a.startPve(a.lastPve),
      lo: () => this.open('loadout', { kind: 'pve', team: a.lastPve ? a.lastPve.team : 4 }),
      title: () => res.net ? a.leaveRoom() : a.toTitle(),
    });
    this.show('result'); a.scene('pause');
  }
  // 大規模戦 の結果
  _warResult(res) {
    const a = this.app, my = res.myTeam, win = res.win === my, draw = res.win < 0;
    const MD = WAR_MODES[res.wmode] || WAR_MODES.conquest;
    const WHY = { tickets: win ? '敵のチケットが尽きた' : '味方のチケットが尽きた', score: res.wmode === 'tdm' ? 'キルの数が目標に届いた' : '点が目標に届いた', time: '時間切れ' };
    const unit = res.wmode === 'conquest' ? 'TICKETS' : res.wmode === 'tdm' ? 'KILLS' : 'SCORE';
    const rows = (t) => (res.rows || []).filter(r => r.team === t);
    const me = (res.rows || []).find(r => r.me) || { k: 0, d: 0, a: 0 };
    const mvp = (res.rows || [])[0];
    const table = (t, cls, name) => `<div class="wr-team ${cls}"><div class="wr-th"><b>${name}</b><span>${res.score[t]}</span></div>
      <table class="board"><thead><tr><th></th><th>K</th><th>D</th><th>A</th></tr></thead><tbody>${rows(t).slice(0, 32).map(r => `<tr class="${r.me ? 'me' : ''}"><th>${r === mvp ? '<em>MVP</em>' : ''}${esc(r.name || '?')}${r.bot ? '' : '<small>YOU</small>'}</th><td>${r.k}</td><td>${r.d}</td><td>${r.a}</td></tr>`).join('')}</tbody></table></div>`;
    const el = this._mk('result', `<div class="sc-wrap wr">
      <header class="wr-head"><h2 class="${draw ? '' : win ? 'good' : 'bad'}">${draw ? 'DRAW' : win ? 'VICTORY' : 'DEFEAT'}</h2>
        <div class="wr-sub"><b>${draw ? '引き分け' : win ? '勝利' : '敗北'} ― ${esc(WHY[res.why] || '')}</b><span>${[MD.en, sizeLabel(res.per || 16), esc((WAR_MAPS[res.map] || {}).en || ''), fmtTime(res.time || 0)].map(x => `<i>${x}</i>`).join(' · ')}</span></div>
        <div class="wr-me"><span>YOU</span><b>${me.k}</b><small>K</small><b>${me.d}</b><small>D</small><b>${me.a}</b><small>A</small></div></header>
      <div class="wr-score"><b class="t0">${res.score[my]}</b><span>${unit}</span><b class="t1">${res.score[1 - my]}</b></div>
      <div class="wr-teams scroll">${table(my, 'ally', 'ALLY')}${table(1 - my, 'enemy', 'ENEMY')}</div>
      <div class="sc-foot"><button class="btn primary" data-a="again">PLAY AGAIN<small>同じモードと人数</small></button><button class="btn ghost" data-a="menu">MENU</button></div></div>`, 'dim');
    this._acts(el, { again: () => a.startWar(a.lastWar), menu: () => a.toTitle() });
    this.show('result'); a.scene('pause');
  }
  _resultPvp(res) {
    const a = this.app;
    if (res.war) return this._warResult(res);
    const mine = res.win === res.myTeam;
    const MODE = res.war ? { name: 'コンクエスト（大規模戦）' } : MODE_INFO[res.mode] || { name: '' };
    const mapName = res.war ? (WAR_MAPS[res.map] || {}).name || '' : MAPS[res.map].name;
    const rows = (res.rows || []).slice(0, res.war ? 40 : 99);
    const el = this._mk('result', `<div class="sc-wrap"><header class="sc-head"><h2 class="${res.win < 0 ? '' : mine ? 'good' : 'bad'}">${res.win < 0 ? '引き分け' : mine ? '勝利' : '敗北'}</h2><span class="hint">${esc(MODE.name)} · ${esc(mapName)} · ${fmtTime(res.time || 0)}${res.war ? ' · 残りチケット' : ''}</span></header>
      <div class="pvp-score"><b class="t0">${res.score[res.myTeam]}</b><span>—</span><b class="t1">${res.score[1 - res.myTeam]}</b></div>
      <div class="pane scroll"><table class="board"><thead><tr><th>名前</th><th>キル</th><th>デス</th><th>アシスト</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.team === res.myTeam ? 'ally' : 'enemy'}${r.me ? ' me' : ''}"><th>${i === 0 ? '<em>MVP</em>' : ''}${esc(r.name)}${r.bot ? '<small>ボット</small>' : ''}</th><td>${r.k}</td><td>${r.d}</td><td>${r.a}</td></tr>`).join('')}</tbody></table></div>
      <div class="sc-foot">${res.net ? (a.net && a.net.role === 'host' ? '<button class="btn primary" data-a="again">ロビーへ</button>' : '<span class="wait">ホスト待ち…</span>') : '<button class="btn primary" data-a="again">再戦</button>'}<button class="btn ghost" data-a="title">${res.net ? '退出' : 'タイトルへ'}</button></div></div>`, 'dim');
    this._acts(el, { again: () => res.net ? a.netAgain() : res.war ? a.startWar(a.lastWar) : a.startPvp(a.lastPvp), title: () => res.net ? a.leaveRoom() : a.toTitle() });
    this.show('result'); a.scene('pause');
  }

  // ---- 設定
  _settings(tab = 'ctrl') {
    const a = this.app, S = a.settings;
    const TABS = [['ctrl', '操作'], ['sens', '感度'], ['hud', 'HUD'], ['gfx', '画質'], ['snd', '音'], ['etc', 'その他']];
    const el = this._mk('settings', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>SETTINGS</h2><div class="tabs">${TABS.map(([k, n]) => `<button class="tab${k === tab ? ' on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div></header><div class="pane rows scroll set-body"></div></div>`, 'dim');
    el.querySelectorAll('[data-tab]').forEach(b => onTap(b, () => { this.app.audio.ui('tap'); this.args = [b.dataset.tab]; this._noKeep = true; this._settings(b.dataset.tab); }));
    const body = el.querySelector('.set-body');
    const save = () => a.applySettings();
    const R = [];
    const row = (label, sub, k) => { R.push(`<div class="row"><div class="rl"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</div><div class="rc" data-k="${k}"></div></div>`); };
    const note = (t) => R.push(`<p class="note">${t}</p>`);
    const binds = [];
    const ch = (k, list, path) => binds.push(() => chips(body.querySelector(`[data-k="${k}"]`), list, getP(S, path || k), (v) => { setP(S, path || k, v); save(); }));
    const sl = (k, min, max, step, fmt, path) => binds.push(() => slider(this.stage, body.querySelector(`[data-k="${k}"]`), { min, max, step, value: getP(S, path || k), fmt, label: k, onInput: (v) => { setP(S, path || k, v); save(); } }));
    const pct = (v) => Math.round(v * 100) + '%';
    const pct1 = (v) => (Math.round(v * 1000) / 10) + '%'; // 小さい値（15 倍より上の感度）は小数 1 けた
    if (tab === 'ctrl') {
      row('ADS', '照準ボタン', 'adsMode'); ch('adsMode', [['tap', '切替'], ['hold', '長押し'], ['mixed', '両方']]);
      row('リーン', '', 'leanMode'); ch('leanMode', [['toggle', '切替'], ['hold', '長押し']]);
      row('息止め', '大規模戦・構えている間', 'breathMode'); ch('breathMode', [['toggle', '切替'], ['hold', '長押し']]);
      row('ADS 長押しで息止め', '構えのボタンを長押しすると息を止める（構えはそのまま）', 'adsBreath'); ch('adsBreath', [[true, 'オン'], [false, 'オフ']]);
      row('ADS 長押しの息止め', '長押し: 押している間だけ止める／切替: 長押しで止め、もう一度長押しで戻す', 'adsBreathMode'); ch('adsBreathMode', [['hold', '長押し'], ['toggle', '切替']]);
      row('息止めボタン', 'ADS 長押しだけで使うなら消せる', 'breathBtn'); ch('breathBtn', [[true, '表示'], [false, '非表示']]);
      row('乗り越えとジャンプ', '1つのボタンでは、越える物がなければ跳び、跳んで届く低い台には乗る。分けると乗り越えのボタンは越えるだけになり、ジャンプのボタンが別に出る', 'jumpBtn'); ch('jumpBtn', [[false, 'まとめる'], [true, '分ける']]);
      row('移動スティック', '', 'stickMode'); ch('stickMode', [['float', '可変'], ['fixed', '固定']]);
      // 12-04 03:30: 地上の乗り物（と、あとで船）の運転: スティック か 矢印の 4 つのボタン（左右でハンドル・上でアクセル・下でブレーキと後ろへ）
      row('乗り物の運転（地上・水上）', '矢印: 左右でハンドル、上でアクセル、下でブレーキ・後ろへ', 'vehCtl'); ch('vehCtl', [['stick', 'スティック'], ['arrows', '矢印ボタン']]);
      row('乗り物の視野の広さ', '外から見る時の画面の広さ（100% が標準）', 'vehFov'); sl('vehFov', 80, 130, 5, (v) => v + '%');
      row('乗り物のカメラの距離', '外から見る時の車からの遠さ（100% が標準）', 'vehDist'); sl('vehDist', 60, 180, 10, (v) => v + '%');
      row('スティックでダッシュ', '上へ押し込む', 'stickSprint'); ch('stickSprint', [[true, 'オン'], [false, 'オフ']]);
      row('ダッシュの固定', 'ダッシュの所で指を離すと走り続ける（撃つ・構える・リーン・リロードの間は止まり、終わるとまた走る。スティックかほかのボタンでやめる）', 'stickLock'); ch('stickLock', [[false, 'オフ'], [true, 'オン']]);
      row('射撃ボタン（左）', '', 'leftFire'); ch('leftFire', [[true, '表示'], [false, '非表示']]);
      row('射撃ボタンで視点移動', '押したままドラッグ', 'fireLook'); ch('fireLook', [[true, 'オン'], [false, 'オフ']]);
      row('利き手', 'ボタンの左右を反転', 'handed'); ch('handed', [['right', '右'], ['left', '左']]);
      note('キーボード: WASD 移動／Shift 走る（構えている間は押している間だけ息止め）／マウス 視点（画面をクリック）／左クリック 射撃／右クリック ADS／Q・E リーン／C しゃがみ／Z 伏せ／Space 乗り越え（大規模戦では越える物がなければ跳ぶ）／R リロード（長押しで高速）／G 投げ物／1・2 武器／X 射撃モード／T ライト／Y 近接（銃床）／Tab スコア表／M 地図／Esc 一時停止');
    } else if (tab === 'sens') {
      row('視点', '', 'sens'); sl('sens', 0.2, 3, 0.05, (v) => v.toFixed(2));
      row('ADS', '等倍', 'sensAds'); sl('sensAds', 0.2, 1.5, 0.05, pct);
      // 倍率ごと
      for (const [z, lb] of [[2, '2倍'], [3, '3倍'], [4, '4倍'], [6, '6倍'], [8, '8倍'], [15, '15倍'], [20, '20倍'], [40, '40倍']]) { row('スコープ ' + lb, z === 2 ? '構えている時（倍率ごと）' : '', 'sz' + z); sl('sz' + z, z >= 15 ? 0.01 : 0.05, 1.5, z >= 15 ? 0.005 : 0.01, z >= 15 ? pct1 : pct, 'sensZ.' + z); }
      row('射撃中', '射撃ボタンで視点移動', 'sensFire'); sl('sensFire', 0.3, 1.5, 0.05, pct);
      row('上下反転', '', 'invertY'); ch('invertY', [[false, 'オフ'], [true, 'オン']]);
      row('エイムアシスト', '照準が敵の体の近くでゆっくりに・敵の動きに少しついていく（タッチだけ。引き寄せはしない）', 'aimAssist'); ch('aimAssist', [['off', 'オフ'], ['weak', '弱'], ['mid', '中'], ['strong', '強'], ['max', '最大']]);
      row('リロード（1回押し）', '2回押すと、いつも弾倉を落として速くリロード。落とした弾倉は上を歩くと拾える', 'reloadDrop'); ch('reloadDrop', [[false, '弾倉を残す'], [true, '弾倉を落とす（速い）']]);
      row('2回押しの間', 'リロードを2回押しとみなす間（短いと誤って落としにくい）', 'rlDbl'); sl('rlDbl', 0.25, 0.6, 0.05, (v) => v.toFixed(2) + '秒');
      row('ジャイロ', '端末の傾きで照準', 'gyro'); ch('gyro', [['off', 'オフ'], ['ads', 'ADS時'], ['always', '常時']]);
      row('ジャイロ感度', '', 'gyroSens'); sl('gyroSens', 0.2, 3, 0.05, (v) => v.toFixed(2));
      row('ジャイロ 左右', '', 'gyroInvX'); ch('gyroInvX', [[false, '標準'], [true, '反転']]);
      row('ジャイロ 上下', '', 'gyroInvY'); ch('gyroInvY', [[false, '標準'], [true, '反転']]);
      R.push('<div class="row"><div class="rl"><b>ジャイロの許可</b><small>iPhoneは初回に許可が必要</small></div><div class="rc"><button class="btn small" data-a="gyroPerm">許可</button></div></div>');
    } else if (tab === 'hud') {
      R.push('<div class="row"><div class="rl"><b>HUDの配置</b><small>ボタン・ミニマップ・弾などの位置・大きさ・濃さ</small></div><div class="rc"><button class="btn small" data-a="editHud">配置を編集</button></div></div>');
      row('全体の濃さ', '', 'hudOpacity'); sl('hudOpacity', 0.2, 1, 0.05, pct);
      row('全体の大きさ', '', 'hudScale'); sl('hudScale', 0.75, 1.3, 0.05, pct);
      // 移動スティック（位置は「配置を編集」でスティックをドラッグ）
      const stk = () => { const H = S.hud || (S.hud = {}); return H.stick || (H.stick = {}); };
      row('移動スティックの大きさ', '位置は「配置を編集」でドラッグ', 'stickS'); binds.push(() => slider(this.stage, body.querySelector('[data-k="stickS"]'), { min: 0.6, max: 1.8, step: 0.05, value: (S.hud && S.hud.stick && S.hud.stick.s) || 1, fmt: pct, label: '移動スティックの大きさ', onInput: (v) => { stk().s = v; save(); } }));
      row('移動スティックの濃さ', '', 'stickO'); binds.push(() => slider(this.stage, body.querySelector('[data-k="stickO"]'), { min: 0.15, max: 1, step: 0.05, value: (S.hud && S.hud.stick && S.hud.stick.o) ?? 0.55, fmt: pct, label: '移動スティックの濃さ', onInput: (v) => { stk().o = v; save(); } }));
      row('ダッシュの判定位置', 'スティックの中心からの距離（半径の何倍か）', 'stickSpr'); binds.push(() => slider(this.stage, body.querySelector('[data-k="stickSpr"]'), { min: 1, max: 2.4, step: 0.05, value: (S.hud && S.hud.stick && S.hud.stick.spr) ?? 1.25, fmt: (v) => v.toFixed(2) + '倍', label: 'ダッシュの判定位置', onInput: (v) => { stk().spr = v; save(); } }));
      row('選ぶ円の大きさ', '投げ物・道具を選ぶ円', 'radialScale'); sl('radialScale', 0.8, 1.6, 0.05, pct);
      // 大規模戦の 投げ物・道具 のボタンで出る円の並び（上・右・下・左）。同じ物を選ぶと入れ替わる。数が変わっても場所は変わらない（11-20）
      {
        const RN = [['frag', '破片'], ['impact', '衝撃'], ['smoke', '発煙'], ['flash', '閃光'], ['', 'なし']];
        const RG = [['tool', '兵科の道具'], ['gad', 'C4・地雷'], ['hammer', 'ハンマー'], ['long', 'RPG'], ['', 'なし']];
        const POS = ['上', '右', '下', '左'];
        for (const [key, list, nm] of [['radNade', RN, '投げ物の円'], ['radGad', RG, '道具の円']]) for (let i = 0; i < 4; i++) {
          row(`${nm}・${POS[i]}`, i === 0 ? '大規模戦。同じ物を選ぶと入れ替わる' : '', key + i);
          binds.push(() => chips(body.querySelector(`[data-k="${key}${i}"]`), list, (S[key] || [])[i] ?? '', (v) => {
            const A = (S[key] || ['', '', '', '']).slice(), j = A.indexOf(v);
            if (v && j >= 0 && j !== i) A[j] = A[i];
            A[i] = v; S[key] = A; save(); this.args = ['hud']; this._settings('hud');
          }));
        }
      }
      row('照準', '腰だめ', 'crosshair'); ch('crosshair', [['cross', '十字'], ['dot', '点'], ['none', 'なし']]);
      row('照準の色', '', 'crossColor'); binds.push(() => chips(body.querySelector('[data-k="crossColor"]'), [['#ffffff', '白'], ['#7dff7a', '緑'], ['#ffe14a', '黄'], ['#4ae8ff', '水色'], ['#ff5ad2', '桃']], S.crossColor, (v) => { S.crossColor = v; save(); }, { swatch: true }));
      row('ミニマップ', 'タップで地図', 'minimap'); ch('minimap', [[true, '表示'], [false, '非表示']]);
      row('ミニマップの向き', '', 'mmRot'); ch('mmRot', [['rot', '自分の向きが上'], ['fixed', '北が上']]);
      row('照準の大きさ', '', 'crossSize'); sl('crossSize', 0.6, 2, 0.05, pct);
      row('照準の濃さ', '', 'crossOpacity'); sl('crossOpacity', 0.2, 1, 0.05, pct);
      row('ヒットマーカー', '', 'hitMarker'); ch('hitMarker', [[true, '表示'], [false, '非表示']]);
      const HC = [['#ffffff', '白'], ['#ffe600', '黄'], ['#3d7dff', '青'], ['#ff2a1f', '赤'], ['#7dff7a', '緑'], ['#ff5ad2', '桃'], ['#4ae8ff', '水色']];
      for (const [k, lb] of [['body', '体'], ['head', '頭'], ['armor', '防具'], ['kill', '倒した']]) {
        const colors = k === 'head' ? [...HC, ['#ff6200', '橙']] : HC;
        row('ヒットマーカーの色（' + lb + '）', '', 'hc_' + k);
        binds.push(() => chips(body.querySelector(`[data-k="hc_${k}"]`), colors, (S.hitCol || {})[k], (v) => {
          S.hitCol = { ...(S.hitCol || {}), [k]: v }; save();
        }));
      }
      row('味方の色', '地図・印・拠点', 'allyCol'); ch('allyCol', [['#5ec8ff', '水色'], ['#4aa8ff', '青'], ['#6ee07a', '緑'], ['#ffffff', '白']]);
      row('敵の色', '地図・印・拠点', 'enemyCol'); ch('enemyCol', [['#ff8a24', '橙'], ['#ff4b3e', '赤'], ['#ff5ad2', '桃'], ['#ffe14a', '黄']]);
      row('分隊の欄', '分隊の仲間の兵科・名前・体力・状態（位置は「配置を編集」で動かす）', 'squadList'); ch('squadList', [[false, '非表示'], [true, '表示']]);
      row('拠点の印の大きさ', '画面の上の A・B・C などの丸', 'flagMarkSize'); sl('flagMarkSize', 0.7, 1.6, 0.05, pct);
      row('印の大きさ', '仲間・分隊・敵の印・ビーコン・距離の札', 'markSize'); sl('markSize', 0.7, 1.6, 0.05, pct);
      row('味方の名前の大きさ', '分隊の仲間の頭の上の名前（30m 以内）', 'nameSize'); sl('nameSize', 9, 16, 1, (v) => v + 'px');
      row('味方の印の濃さ', '仲間の頭の上の印と名前（照準の近くではさらに薄く）', 'markAlpha'); sl('markAlpha', 0.3, 1, 0.05, pct);
      row('敵の印', '分隊がつけた敵の印（赤い菱形）を出す', 'showPings'); ch('showPings', [[true, '表示'], [false, '非表示']]);
      row('倒れたら自動で出撃', '出撃の画面で待たずに、時間が来たら前に選んだ場所から出る（場所と兵科は変えられる）', 'autoDeploy'); ch('autoDeploy', [[false, 'オフ'], [true, 'オン']]);
    } else if (tab === 'gfx') {
      // まとめて選ぶ（低・中・高）と、細かい設定（変えるとカスタム）
      const G = gfxOf(S);
      row('画質', 'まとめて選ぶ。下の項目を変えるとカスタム', 'quality');
      binds.push(() => chips(body.querySelector('[data-k="quality"]'), Object.keys(QUALITY).map(k => [k, QUALITY[k].name]), S.quality, (v) => { S.quality = v; if (v !== 'custom') S.gfx = { ...GFX_PRESET[v] }; else S.gfx = { ...G }; save(); this._settings('gfx'); }));
      const gc = (k, label, sub, list) => { row(label, sub, 'g_' + k); binds.push(() => chips(body.querySelector(`[data-k="g_${k}"]`), list, G[k], (v) => { S.gfx = { ...gfxOf(S), [k]: v }; if (S.quality !== 'custom') { S.quality = 'custom'; save(); this._settings('gfx'); return; } save(); })); };
      gc('detail', '描画の細かさ', '画面の細かさの上限。高いほど重い', [['low', '低'], ['medium', '中'], ['high', '高'], ['max', '最高']]);
      row('解像度', '描画の細かさに対する割合', 'scale'); sl('scale', 0.5, 1, 0.05, pct);
      row('解像度の自動調整', '重いときに下げる', 'autoRes'); ch('autoRes', [[true, 'オン'], [false, 'オフ']]);
      row('フレームレート上限', '', 'fps'); ch('fps', [[30, '30'], [60, '60']]);
      gc('shadow', '影', '日の光の影（夜のマップでは出ない）', [['off', 'なし'], ['low', '低'], ['high', '高']]);
      gc('bloom', '光のにじみ', '明るい所がにじむ（ブルーム）', [[false, 'オフ'], [true, 'オン']]);
      gc('aa', 'アンチエイリアス', '輪郭のギザギザを減らす', [['off', 'なし'], ['fxaa', 'FXAA'], ['msaa', 'MSAA 4x']]);
      gc('lights', '動く光の数', 'ライト・銃口の炎・爆発の光', [[2, '2'], [4, '4'], [6, '6'], [8, '8']]);
      gc('fx', 'エフェクトの量', '粉じん・火花・煙', [['low', '少なめ'], ['normal', '標準'], ['high', '多め']]);
      gc('shells', '薬莢', '飛び出す薬莢', [[true, '表示'], [false, '非表示']]);
      row('描画距離', '大規模戦。遠いほど重い（自動は描画の細かさで決める）', 'viewDistSel'); ch('viewDistSel', [['auto', '自動'], ['near', '近い'], ['mid', '標準'], ['far', '遠い'], ['max', '最大']]);
      row('視野角', '横の角度（16:9の画面で）。横長の画面ではもっと広く見える', 'hfov'); sl('hfov', 70, 110, 1, (v) => v + '°');
      row('武器の視野角', '手と銃の見え方。小さいほど大きく見える', 'vmFov'); sl('vmFov', 38, 70, 1, (v) => v + '°');
      row('自分の体', '一人称で下を見ると胸と足が見える。運転中はハンドルを握る手も', 'fpBody'); ch('fpBody', [[true, '表示'], [false, '非表示']]);
      row('明るさ', '', 'bright'); sl('bright', 0.6, 1.6, 0.05, pct);
      row('色の鮮やかさ', '', 'sat'); sl('sat', 0.6, 1.5, 0.02, pct);
      row('コントラスト', '大規模戦の色の締まり', 'contrast'); sl('contrast', 0.5, 1.5, 0.05, pct);
      row('周辺減光', '画面のふちを暗く', 'vignette'); ch('vignette', [[true, 'オン'], [false, 'オフ']]);
      row('流血表現', '', 'blood'); ch('blood', [[true, 'オン'], [false, 'オフ']]);
      row('画面の揺れ', '被弾・爆発・着地で画面が揺れる強さ', 'shakeK'); sl('shakeK', 0, 1, 0.05, pct);
      row('歩きの揺れ', '歩く・走る時に画面が上下左右に揺れる強さ（照準の向きは揺れない）', 'bobK'); sl('bobK', 0, 1.5, 0.05, pct);
      row('FPS表示', '', 'showFps'); ch('showFps', [[false, 'オフ'], [true, 'オン']]);
    } else if (tab === 'snd') {
      row('全体', '', 'vm'); sl('vm', 0, 1, 0.05, pct, 'vol.master');
      row('効果音', '', 'vs'); sl('vs', 0, 1, 0.05, pct, 'vol.sfx');
      row('BGM', '', 'vb'); sl('vb', 0, 1, 0.05, pct, 'vol.bgm');
      row('UI', 'ボタン・ヒット音', 'vu'); sl('vu', 0, 1, 0.05, pct, 'vol.ui');
      row('消音モードでも再生', 'オンでロック画面に再生中と表示', 'playSilent'); ch('playSilent', [[false, 'オフ'], [true, 'オン']]);
      note('ヘッドホン推奨（足音と銃声の方向が分かる）');
    } else {
      R.push(`<div class="row"><div class="rl"><b>コールサイン</b><small>分隊の欄と結果に表示</small></div><div class="rc"><span class="nmv">${esc(a.profile.name)}</span><button class="btn small" data-a="rename">変更</button></div></div>`);
      R.push('<div class="row"><div class="rl"><b>引き継ぎコード</b><small>設定・コールサイン・装備・記録を移す</small></div><div class="rc"><button class="btn small" data-a="exp">書き出し</button><button class="btn small" data-a="imp">読み込み</button></div></div>');
      R.push('<div class="row"><div class="rl"><b>記録の消去</b></div><div class="rc"><button class="btn small danger" data-a="clr">消去</button></div></div>');
      R.push('<div class="row"><div class="rl"><b>診断記録</b><small>再読み込みで消えます</small></div><div class="rc"><button class="btn small" data-a="diagnostics">表示・コピー</button></div></div>');
      note(`版: 互換${COMPAT} · v${VERSION}`);
    }
    body.innerHTML = R.join('');
    for (const f of binds) f();
    if (this._restoreScroll) this._restoreScroll();
    this._acts(body, {
      diagnostics: async () => {
        const value = JSON.stringify(a.diagnostics.report());
        const ok = await copyText(value);
        await textModal({ title: '診断記録', note: ok ? 'コピーしました' : '下の記録を選択してコピーしてください',
          value, readonly: true, multiline: true, ok: '閉じる' });
      },
      gyroPerm: async () => { const ok = await a.input.requestGyro(); this.flash(ok ? 'ジャイロ有効' : '許可されませんでした'); },
      editHud: () => a.editHud(() => this._settings('hud')),
      rename: async () => { const v = await textModal({ title: 'コールサイン', value: a.profile.name, maxLength: 12, validate: (t) => t.trim() ? '' : '入力してください' }); if (v) { a.profile.name = v.trim().slice(0, 12); a.saveProfile(); this._settings('etc'); } },
      exp: async () => { const code = a.exportCode(); const ok = await copyText(code); await textModal({ title: '引き継ぎコード', note: ok ? 'コピーしました。移行先の「読み込み」に貼り付け。' : 'コードを選択してコピー。', value: code, readonly: true, multiline: true, ok: '閉じる' }); },
      imp: async () => { const v = await textModal({ title: '引き継ぎコード', multiline: true, validate: (t) => a.checkCode(t) ? '' : 'コードが正しくありません' }); if (v && a.importCode(v)) { this.flash('読み込み完了'); this._settings('etc'); } },
    });
    const clr = body.querySelector('[data-a="clr"]');
    if (clr) confirmTap(clr, () => a.confirmMode(), () => { a.clearRecords(); this.flash('記録を消去'); }, 'もう一度押して消去');
    this.show('settings');
  }

  // ---- 資料室（手順書と資料）
  _book(tab = 'play') {
    const el = this._mk('book', `<div class="sc-wrap"><header class="sc-head">${BACK}<h2>資料室</h2><div class="tabs book-tabs"></div></header><div class="pane rows scroll book-body"></div></div>`, 'dim');
    this.bk = new Book(this.app, el, tab, (t) => { this.args = [t]; });
    this.show('book');
  }
}
function getP(o, p) { return p.split('.').reduce((x, k) => x && x[k], o); }
function setP(o, p, v) { const ks = p.split('.'); let x = o; for (let i = 0; i < ks.length - 1; i++) x = x[ks[i]] = x[ks[i]] || {}; x[ks[ks.length - 1]] = v; }
export function objectives(mission) {
  const base = ['容疑者を全員、逮捕または無力化する', '市民を全員、拘束して保護する'];
  const extra = { hostage: ['人質を生きたまま救出する'], bomb: ['制限時間までに爆弾をすべて解除する'], raid: ['証拠をすべて回収する'], active: ['乱射犯を一刻も早く止める'], barricade: [] }[mission] || [];
  return base.concat(extra, ['（副目的）拘束した人・倒れた人をTOCへ報告する', '（副目的）落ちた武器と証拠を回収する']);
}
