// アプリ全体: 起動・画面の切り替え・試合の開始と終了・保存・画面の作り直し（WebGLが落ちたとき）
import { Diagnostics } from './diagnostics.js';
import { Stage } from '../ui/stage.js';
import { Input, tapHooks } from '../ui/input.js';
import { Hud } from '../ui/hud.js';
import { Screens } from '../ui/screens.js';
import { AudioSys } from '../audio/audio.js';
import { Renderer, QUALITY, gfxOf } from '../render/renderer.js';
import { loadSettings, saveSettings, loadProfile, saveProfile, loadLoadouts, saveLoadouts } from './settings.js';
import { load, save, remove, purgeOld, exportCode, importCode, parseCode } from './save.js';
import { getAsset } from './assets.js';
import { Match } from './game.js';
import { TitleScene } from './scenes.js';
import { COMPAT, VERSION } from '../engine/data/version.js';
import { MAPS } from '../engine/maps/index.js';
import { MISSIONS } from '../engine/data/missions.js';
import { MODE_INFO } from '../engine/modes/index.js';
import { netMixin } from './netapp.js';

const $ = (s) => document.querySelector(s);
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
const QORDER = ['low', 'medium', 'high'];
// 遊んでいる間に描くのが遅れたら（端末が熱くなると遅れる）、段階的に軽くする。遅れがなくなれば少しずつ戻す。
// [解像度, 軽くする段]: 段 1 = にじみ（bloom）と草を省く、段 2 = それに加えて影を省き、近い形の距離を 3/4 に
const DYN = [[1, 0], [0.86, 0], [0.86, 1], [0.74, 1], [0.74, 2], [0.64, 2], [0.56, 2]];

class App {
  constructor() {
    this.game = null; this.mode = 'boot'; this.paused = false;
    this.last = performance.now(); this.fpsT = 0; this.fpsN = 0;
    this.lossTimes = []; this.ctxLost = false; this.hidden = false;
    this.wake = null; this.net = null;
    this.dyn = { i: 0, ema: 0, slowT: 0, fastT: 0, cool: 0, cap: 0 };
    this.lastPve = null; this.lastPvp = null;
  }
  _dynStep(raw) {
    const D = this.dyn;
    if (this.settings.autoRes === false) { D.i = 0; D.cap = 0; return; }
    D.t = (D.t || 0) + raw;
    const target = 1 / this.fpsCap();
    // 1こまだけの遅れ（読み込み・ごみ集め）は数えない
    D.ema = D.ema ? D.ema + (Math.min(raw, target * 3) - D.ema) * 0.08 : raw;
    D.cool -= raw;
    D.slowT = D.ema > target * 1.22 ? D.slowT + raw : 0;
    D.fastT = D.ema < target * 1.06 ? D.fastT + raw : 0;
    if (D.cool > 0) return;
    // 解像度を変えると画面を作り直すので一瞬止まる。行ったり来たりしないように:
    //  下げるのは3秒遅れが続いたとき。上げるのは20秒速いままのときだけで、上げてすぐ（30秒以内）また下げたら、それから 90 秒は上げない
    //  （前は試合の終わりまで上げなかった: 一度重い場面があると、そのあと軽くなっても粗いまま。端末が冷えたら戻す）
    //  （11-12 まで: 遅れが続くと毎秒30こまに固定して戻さなかった → エイムがなめらかでなくなる。もう固定しない）
    if (D.slowT > 3 && D.i < DYN.length - 1) {
      if (D.upAt != null && D.t - D.upAt < 30) D.noUpUntil = D.t + 90;
      D.i++; D.cool = 3; D.slowT = 0; D.fastT = 0; D.ema = 0; this._resize();
    } else if (D.fastT > 20 && D.i > 0 && !(D.noUpUntil && D.t < D.noUpUntil)) { D.i--; D.cool = 5; D.fastT = 0; D.upAt = D.t; this._resize(); }
  }
  // 1こまの内訳（動き＝エンジン×回数・音と効果・描く・HUD。ms）
  _profTxt() { const P = this.game && this.game.prof; if (!P) return ''; const f = (v) => v.toFixed(1); return `（動き${f(P.sim)}・${P.n.toFixed(1)}回 音${f(P.ev)} 描${f(P.rd)} 表${f(P.hud)}）`; }
  // タッチの取り消しなど（あれば fps の表示に。指 取消 a/b・外れ c・残り d）
  //  押 n: この試合で受け取ったボタンの押し・合図 m: そのうち「今はできない」の合図を出した数（0.1.158。実機で、押した回数と合うかを見る）
  _touchDiag() { const g = this.game, n = g && g.presses ? ` · 押${g.presses} 合図${(this.hud.cues || { nope: 0 }).nope}` : '', d = this.input && this.input.diag; if (!d || !(d.cancel + d.tcancel + d.lost + d.stale + (d.adopt || 0))) return n; return n + ` · 指 取消${d.cancel}/${d.tcancel} 外れ${d.lost} 残り${d.stale} 受け直し${d.adopt || 0}`; }
  renderScale() { return (this.settings.scale || 1) * DYN[this.dyn.i][0]; }
  fpsCap() { return this.dyn.cap ? Math.min(this.dyn.cap, this.settings.fps) : this.settings.fps; }
  _dynReset() { this.dyn = { i: 0, ema: 0, slowT: 0, fastT: 0, cool: 1, cap: 0 }; }
  _resize() {
    if (!this.renderer || !this.stage.w) return;
    this.renderer.dynLite = DYN[this.dyn.i][1]; this.renderer.renderScaleK = DYN[this.dyn.i][0];
    const dpr = Math.min(window.devicePixelRatio || 1, 3) * this.renderScale();
    this.renderer.resize(this.stage.w, this.stage.h, dpr);
  }

  async boot(hot) {
    purgeOld();
    remove('run'); // 「続きから」はなくした（11-12 21:59 の要望。どのモードでも）。前の版の遊びかけの保存を捨てる
    this.stageEl = $('#stage'); this.canvas = $('#gl');
    this.stage = new Stage(this.stageEl);
    this.settings = loadSettings(); this.profile = loadProfile(); this.loadouts = loadLoadouts();
    this.audio = new AudioSys();
    this.audio.setSession(this.settings.playSilent);
    tapHooks.push(() => this.audio.unlock());
    this.screens = new Screens(this, $('#screens'));
    this.hud = new Hud(this.stage, $('#hud'));
    this.hud.setSettings(this.settings);
    this.input = new Input(this.stage, this.stageEl, this.audio);
    this.input.setSettings(this.settings);
    this.diagnostics = new Diagnostics(this);
    this.input.diagnostics = this.diagnostics;
    this.stageEl.addEventListener('pointerdown', e => this.diagnostics.press(e), { capture: true, passive: true });
    this.input.onStick = (st, dx, dy, spr, lock) => this.hud.stick(st, dx, dy, spr, lock);
    this.input.onRadial = (r) => this.hud.radial(r);
    this.input.onUnderRing = (o) => this.hud.underRing(o);
    this.input.getStickHome = () => this.hud.stickHome;
    this.fpsEl = $('#fps'); this.fadeEl = $('#fade'); this.ctxEl = $('.ctxlost');
    this.stage.onLayout(() => { this._resize(); if (this.game && (this.mode === 'pause' || this.mode === 'result')) this.game.redraw(); });
    this.screens.loading('準備中…', 0.05);
    await nextFrame();
    try {
      this.renderer = new Renderer(this.canvas, { gfx: gfxOf(this.settings) });
      // 喪失中は getExtension が null を返す。使える間に確保しておく。
      this._loseContext = this.renderer.gl.getExtension('WEBGL_lose_context');
    } catch (e) {
      this.screens.error('この端末は3D表示に対応していません。WebGL2対応のブラウザ（iPhoneはiOS 15以降のSafari）で開いてください。', String(e.message || e));
      return;
    }
    this._resize();
    try {
      this.screens.loading('無線を調整中…', 0.4); await nextFrame();
      try {
        const vidx = JSON.parse(new TextDecoder().decode(await getAsset('voices/index.json')));
        this.audio.loadVoices(vidx, (spk) => getAsset('voices/' + spk + '.m4a'));
      } catch (e) { console.warn('声がない', e && e.message); }
      try {
        const mm = JSON.parse(new TextDecoder().decode(await getAsset('music/music.json')));
        this.audio.loadMusic(mm, (name) => getAsset('music/' + name + '.m4a'));
      } catch (e) { console.warn('BGMがない', e && e.message); }
      this.screens.loading('現場を準備中…', 0.7); await nextFrame();
      this.titleScene = new TitleScene(this);
      this.titleScene.prepare();
    } catch (e) {
      console.error(e);
      this.screens.error('読み込みに失敗しました。再読み込みしてください。', String(e.message || e));
      return;
    }
    this.applySettings(false);
    this._events();
    requestAnimationFrame(this.loop);
    this.screens.reset('title');
    this.netBoot && this.netBoot();
  }

  _events() {
    document.addEventListener('visibilitychange', () => {
      this.diagnostics.visibilityChanged();
      if (document.visibilityState === 'hidden') { this.hidden = true; if (this.game && this.mode === 'game' && !this.game.net) this.pauseGame(); this.audio.suspend(); this._releaseWake(); }
      else { this.hidden = false; this.audio.resume(); this.last = performance.now(); this._due = null; if (this.net || this.mode === 'game') this._requestWake(); }
    });
    // 背景化だけでは実行停止と決めつけない。停止通知のある区間だけを別計測する。
    document.addEventListener('freeze', () => {
      const loss = this._loss;
      if (!loss || loss.freeze) return;
      loss.freeze = { ms: performance.now(), wall: Date.now() };
      clearTimeout(this._ctxT);
    });
    document.addEventListener('resume', () => {
      const loss = this._loss;
      if (!loss?.freeze) return;
      const { ms, wall } = loss.freeze;
      const pausedMs = performance.now() - ms, wallMs = Date.now() - wall;
      loss.pausedMs += pausedMs;
      loss.freeze = null;
      this.diagnostics.record('webgl-suspension', { fromMs: ms, pausedMs, wallMs });
      if (loss.requestMs == null) this._scheduleRestore(loss);
    });
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      const ms = performance.now();
      this._loss = { ms, pausedMs: 0, requestMs: null };
      this.diagnostics.restoredAt = null;
      this.ctxLost = true; this.ctxEl.textContent = '画面を準備し直しています…'; this.ctxEl.classList.add('on');
      this.lossTimes.push(ms);
      this.diagnostics.record('webgl-lost', { ms, event: e.type, message: (e.statusMessage || '').slice(0, 200) });
      this.diagnostics.interrupt();
      this._scheduleRestore(this._loss);
      if (this.game && this.mode === 'game' && !this.game.net) this.pauseGame();
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      const ms = performance.now(), loss = this._loss;
      clearTimeout(this._ctxT);
      this._loss = null;
      this.diagnostics.record('webgl-restored', { ms, lostMs: loss?.ms, requestMs: loss?.requestMs, pausedMs: loss?.pausedMs });
      this.diagnostics.restoredAt = ms;
      this._rebuildGL(true);
    });
  }

  _scheduleRestore(loss) {
    clearTimeout(this._ctxT);
    const due = loss.ms + loss.pausedMs + 3000;
    this._ctxT = setTimeout(() => {
      if (this._loss !== loss || loss.freeze || !this.renderer.gl.isContextLost()) return;
      const ms = performance.now();
      const timing = { ms, lostMs: loss.ms, pausedMs: loss.pausedMs, activeMs: ms - loss.ms - loss.pausedMs, lateMs: ms - due };
      if (!this._loseContext) {
        this.diagnostics.record('webgl-restore-unavailable', timing);
        return;
      }
      loss.requestMs = ms;
      try {
        this._loseContext.restoreContext();
        this.diagnostics.record('webgl-restore-request', timing);
      } catch (e) {
        this.diagnostics.record('webgl-restore-error', { ...timing, message: String(e).slice(0, 200) });
      }
    }, Math.max(0, due - performance.now()));
  }

  // 画面が落ちたら作り直す。続けて落ちたら画質を1段下げる
  _rebuildGL(restored = false) {
    const now = performance.now();
    this.lossTimes = this.lossTimes.filter(t => now - t < 120000);
    if (this.lossTimes.length >= 2) {
      const i = QORDER.indexOf(this.settings.quality);
      if (i > 0) { this.settings.quality = QORDER[i - 1]; saveSettings(this.hud.savedSettings(this.settings)); }
      this.lossTimes = [];
    }
    try {
      this.renderer = new Renderer(this.canvas, { gfx: gfxOf(this.settings) });
      // 喪失中は getExtension が null を返す。使える間に確保しておく。
      this._loseContext = this.renderer.gl.getExtension('WEBGL_lose_context');
      this._resize();
      if (this.game) this.game.rebind(this.renderer, restored);
      if (restored && this.titleScene) this.titleScene.av = this.titleScene.fx = null;
      if (this.titleScene) this.titleScene.entered = false;
      this.ctxLost = false; this.ctxEl.classList.remove('on');
      if (this.game) this.game.redraw();
    } catch (e) { this.diagnostics.exception(e, 'render'); console.error(e); }
  }

  loop = (now) => {
    requestAnimationFrame(this.loop);
    if (this.ctxLost || this.hidden || this.freeze) { this.last = now; this._due = null; return; }
    const raw = (now - this.last) / 1000;
    let cap = this.fpsCap();
    if (this.mode === 'title' || this.mode === 'menu') cap = 30;
    // 直前の実時刻だけで間引くと、長短が交互のとき短いこまを毎回捨ててしまう。
    // 上限の周期を基準に判定。長い停止の負債は追わない。dt は実際の経過時間のまま。
    const period = 1000 / cap;
    const due = this._cap === cap && this._due != null ? this._due : this.last + period;
    if (now < due - 3) return;
    this._cap = cap;
    this._due = (now - due >= period ? now : due) + period;
    this.last = now;
    const dt = Math.min(0.1, raw);
    if (this.mode === 'game' && !this.paused && raw < 0.5) this._dynStep(raw);
    try {
      // オンライン・大規模戦: メニューを開いても試合は止めない（11-26 22:33。手元の操作だけ止める）
      const netRun = this.game && (this.game.net || this._liveMenu()) && !this.game.done && (this.mode === 'game' || this.mode === 'pause');
      const tf = performance.now();
      this.diagnostics.begin(tf);
      if (netRun) this.game.frame(dt, { input: this.mode === 'game' });
      else if (this.mode === 'game' && this.game && !this.paused) this.game.frame(dt);
      else if (this.mode === 'title' || this.mode === 'menu') this.titleScene.frame(dt, this.mode === 'menu');
      // 1こまの計算の時間（描く命令を出すまで。画面の右上の fps の表示に出す）
      const cpu = performance.now() - tf; this.cpuMs = this.cpuMs ? this.cpuMs + (cpu - this.cpuMs) * 0.1 : cpu;
      // メニューなどで描画を間引いたこまを、描画例外からの回復と誤認しない。
      if (!this._failure?.render || this.diagnostics.drawnAt >= tf) {
        if (this._failure?.guided && !this.ctxLost) this.ctxEl.classList.remove('on');
        this._failure = null;
        this._errN = 0;
      }
      this.diagnostics.finish();
    } catch (e) {
      const ms = performance.now();
      console.error(e); this._lastErr = String(e && e.stack || e);
      this.diagnostics.exception(e);
      this._errN = (this._errN || 0) + 1;
      // 最初の失敗を起点に、各期限に達した最初の描画機会で一度だけ処理する。
      const f = this._failure || (this._failure = { start: ms, render: this.diagnostics.phase === 'render' });
      const elapsedMs = ms - f.start;
      if (!f.rebuilt && elapsedMs >= 1000) {
        f.rebuilt = true;
        this.diagnostics.record('render-rebuild', { ms, elapsedMs, startMs: f.start });
        this._rebuildGL();
      }
      if (!f.guided && elapsedMs >= 3000) {
        f.guided = true;
        this.ctxEl.textContent = '表示が止まりました。画面を再読み込みしてください（' + String(e && e.message || e).slice(0, 80) + '）';
        this.ctxEl.classList.add('on');
        this.diagnostics.record('render-guide', { ms, elapsedMs, startMs: f.start, shownMs: performance.now() });
      }
    }
    if (this.settings.showFps) {
      this.fpsN++; this.fpsT += raw;
      if (this.fpsT > 0.5) { const r = this.renderer.stats; this.fpsEl.textContent = `${Math.round(this.fpsN / this.fpsT)}fps · CPU ${(this.cpuMs || 0).toFixed(1)}ms${this._profTxt()} · ${r.draws} · ${(r.tris / 1000).toFixed(0)}k · ${Math.round(DYN[this.dyn.i][0] * 100)}%${DYN[this.dyn.i][1] ? ' 軽' + DYN[this.dyn.i][1] : ''}${this.dyn.cap ? ' · 上限' + this.dyn.cap : ''}${this._touchDiag()}`; this.fpsN = 0; this.fpsT = 0; }
    }
  };

  // ---- 背景
  scene(name) {
    if (name === 'title' || name === 'menu') {
      if (this.game && !this.game.done && this.mode !== 'result') return; // 試合中のメニュー（一時停止の下の画面など）
      if (this.mode !== 'title' && this.mode !== 'menu') { this.titleScene.entered = false; this.audio.playMusic('menu', { fade: 1.5 }); this.audio.ambience(false); }
      this.mode = name;
    } else if (name === 'pause') {
      if (this.game) { this.mode = this.game.done ? 'result' : 'pause'; this.game.redraw(); }
    }
  }
  onScreen(name) { if (name !== 'warlo' && this.titleScene && this.titleScene.lo) this.titleScene.setLo(null); }

  // ---- 設定
  applySettings(persist = true) {
    const S = this.settings;
    const key = [S.quality, JSON.stringify(gfxOf(S)), S.scale, S.fps, S.autoRes].join(':');
    if (key !== this._gfxKey) { this._gfxKey = key; this._dynReset(); this.renderer.setQuality(gfxOf(S)); this._resize(); }
    if (this.game && this.game.fx) { this.game.fx.amount = { low: 0.5, normal: 1, high: 1.5 }[gfxOf(S).fx] || 1; this.game.fx.shells = gfxOf(S).shells !== false; }
    this.input.setSettings(S);
    this.hud.setSettings(S);
    this.stageEl.style.setProperty('--cross', S.crossColor || '#fff');
    this.audio.setVolumes(S.vol);
    this.audio.setSession(S.playSilent);
    this.fpsEl.hidden = !S.showFps;
    if (this.game) this.game.applySettings && this.game.applySettings();
    if (persist) saveSettings(this.hud.savedSettings(S));
    if (this.game && this.mode === 'pause') this.game.redraw();
  }
  saveProfile() { saveProfile(this.profile); }
  saveLoadouts() { saveLoadouts(this.loadouts); if (this.net && this.netLoadoutChanged) this.netLoadoutChanged(); }
  // 試合を出るなどの確認: 設定の項目はなくした（11-13 14:35）。タッチは2回押し、マウスは1回
  confirmMode() { return 'auto'; }
  editHud(onDone) {
    this.screens.hide();
    const prevMode = this.hud.mode;
    this.hud.setMode({ pve: false, pvp: false, drone: false, war: true });
    this.hud.show(true);
    this.hud.edit(this.settings, (s) => saveSettings(s), () => { this.hud.show(this.mode === 'game'); this.hud.setMode(prevMode); onDone(); });
  }
  exportCode() { saveSettings(this.hud.savedSettings(this.settings)); saveProfile(this.profile); saveLoadouts(this.loadouts); return exportCode(); }
  checkCode(code) { return !!parseCode(code); }
  importCode(code) {
    if (!importCode(code)) return false;
    this.settings = loadSettings(); this.profile = loadProfile(); this.loadouts = loadLoadouts();
    this.applySettings(false);
    return true;
  }
  records() { return load('records', {}) || {}; }
  clearRecords() { remove('records'); }

  // ---- 試合の開始
  _seed() { return (Math.floor(Math.random() * 2 ** 31) ^ Date.now()) >>> 0; }
  async _start(o, label) {
    this.destroyGame();
    this.screens.loading(label || '現場へ向かっています…', 0.5);
    this.mode = 'loading';
    await nextFrame();
    try { this.game = new Match(this, o); }
    catch (e) { console.error(e); this.screens.error('開始できませんでした。', String(e && e.message || e)); return; }
    this._play();
  }
  startPve(sel) {
    if (!sel) return;
    this.lastPve = { ...sel };
    const roster = [{ pid: 0, name: this.profile.name, lo: this.loadouts.player }];
    return this._start({ mode: 'pve', map: sel.map, mission: sel.mission, diff: sel.diff, team: sel.team, entry: sel.entry, roster, aiLoadouts: this.loadouts.ai, seed: this._seed(), sel: { ...sel } }, '現場へ向かっています…');
  }
  startPvp(cfg) {
    if (!cfg) return;
    this.lastPvp = { ...cfg, teams: cfg.teams.slice() };
    const side = cfg.side || 0;
    const teams = side === 0 ? [cfg.teams[0], cfg.teams[1]] : [cfg.teams[1], cfg.teams[0]];
    const L = this.loadouts.pvp || {};
    const lo = { swat: L.swat, sus: L.sus, armor: ((side === 0 ? L.swat : L.sus) || {}).armor || 'medium' };
    const roster = [{ pid: 0, name: this.profile.name, team: side, lo }];
    const rules = { botLevel: cfg.botLevel, wins: cfg.wins, time: (cfg.time || 8) * 60, aimAssist: cfg.aimAssist, ff: cfg.ff };
    return this._start({ mode: cfg.mode, map: cfg.map, teams, roster, rules, seed: this._seed() }, '準備中…');
  }
  // 大規模戦: モード（コンクエスト・ドミネーション・TDM・射撃場）と人数を選んで始める。足りない人数はボット。
  // 兵科と銃は前に選んだもの（プロフィール）。試合の始めは出撃の画面から（射撃場はすぐ立つ）
  startWar(cfg) {
    if (!cfg) return;
    this.lastWar = { ...cfg };
    const W = (this.profile.war && typeof this.profile.war === 'object') ? this.profile.war : {};
    const cls = W.cls || 'assault';
    const range = cfg.wmode === 'range';
    // 入るチーム（陣地）は試合ごとにくじ。
    //  チームで陣地・乗り物・隊の名前が決まる。射撃場は 0（標的が 1）。cfg.team で決められる（テスト）
    const team = range ? 0 : cfg.team === 0 || cfg.team === 1 ? cfg.team : (Math.random() < 0.5 ? 0 : 1);
    const roster = [{ pid: 0, name: this.profile.name, team, cls, gun: W.guns && W.guns[cls], sec: W.secs && W.secs[cls], me: this.profile.me || null }];
    return this._start({ mode: 'war', map: range ? 'range' : (cfg.map || 'riverbend'), wmode: cfg.wmode || 'conquest', size: cfg.size || 'small', roster, predeploy: !range, seed: this._seed() }, range ? '射撃場へ移動中…' : '戦場へ向かっています…');
  }
  startTrain(o) {
    const roster = [{ pid: 0, name: this.profile.name, lo: this.loadouts.player }];
    return this._start({ mode: 'train', map: 'training', start: o.start, house: o.start === 'house', team: o.start === 'house' ? 3 : 1, roster, seed: this._seed() }, '訓練場へ移動中…');
  }
  _play() {
    this.mode = 'game'; this.paused = false;
    this.screens.hide();
    this.hud.show(true);
    this.diagnostics.interrupt();
    this.input.reset(); this.input.enabled = true;
    this.last = performance.now(); this._due = null;
    this._requestWake();
  }
  pauseGame() {
    if (!this.game || this.game.done) return;
    if (this.game.intro > 0) { this.game.intro = 0; this.fade(0); }
    this.paused = !this.game.net && !this._liveMenu(); this.mode = 'pause';
    this.audio.loop('heart', false, { fade: 0.3 }); this.audio.setHurt(0);
    this.input.enabled = false; this.input.reset();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* なし */ } }
    this.hud.show(false);
    if (!this.game.net && !this._liveMenu()) this._releaseWake();
    this.screens.reset('pause');
  }
  resumeGame() { if (this.game) this._play(); }
  // メニューの間も試合が進むか: オンラインと大規模戦（ボットとの試合も、オンラインと同じく止まらない）。射撃場は止める
  _liveMenu() { const g = this.game; return !!(g && g.S && g.S.war && g.S.m && g.S.m.mode !== 'range'); }
  openTablet() { if (!this.game) return; this.pauseGame(); this.screens.open('tablet'); }
  abortMission() {
    if (!this.game) return;
    this.game.abort();
    this.resumeGame();
  }
  endGame(res) {
    // 記録
    const rec = this.records();
    if (!res.pvp && res.mission) {
      const k = res.map + ':' + res.mission + ':' + res.diff;
      const r = rec[k] || { plays: 0, best: null, bestGrade: null };
      r.plays++;
      if (res.score && (r.best == null || res.score.total > r.best)) { r.best = res.score.total; r.bestGrade = res.score.grade; res.newBest = true; }
      rec[k] = r;
    } else if (res.pvp) {
      const k = 'pvp:' + res.mode;
      const r = rec[k] || { plays: 0, wins: 0 };
      r.plays++; if (res.win === res.myTeam) r.wins++;
      rec[k] = r;
    }
    save('records', rec);
    this.mode = 'result'; this.paused = true;
    this.input.enabled = false; this.input.reset();
    this.hud.show(false);
    this.fade(0);
    this._releaseWake();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* なし */ } }
    this.audio.ambience(false); this.audio.loop('heart', false, { fade: 0.5 }); this.audio.setHurt(0);
    this.screens.reset('result', res);
  }
  quitToTitle() { this.toTitle(); }
  toTitle() {
    if (this.net) { try { this.leaveRoom(true); } catch (e) { /* なし */ } }
    this.destroyGame();
    this.hud.show(false); this.input.enabled = false;
    this.fade(0);
    this.mode = 'none';
    this.screens.reset('title');
  }
  destroyGame() {
    this.diagnostics.resetScene();
    if (this.game) { try { this.game.destroy(); } catch (e) { /* なし */ } this.game = null; }
    this.audio.stopAll();
    if (this.titleScene) this.titleScene.entered = false;
  }

  // ---- 演出
  fade(v, col) { this.fadeEl.style.opacity = v; if (col) this.fadeEl.style.background = col; }
  _requestWake() {
    try { if (navigator.wakeLock && !this.wake) navigator.wakeLock.request('screen').then(l => { this.wake = l; l.addEventListener('release', () => { this.wake = null; }); }).catch(() => {}); } catch (e) { /* なし */ }
  }
  _releaseWake() { try { if (this.wake) this.wake.release(); } catch (e) { /* なし */ } this.wake = null; }
}
netMixin(App);

const app = new App();
globalThis.__app = app;
const start = (data) => app.boot(data || {}).catch(e => { console.error(e); });
const hot = globalThis.claude && globalThis.claude.hot;
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data ? hot.data : {});
