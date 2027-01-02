// 1回の試合: エンジンを進め、入力を命令にし、出来事を音・効果・HUDへ。カメラ（一人称）と描画。
import { createGame, step, load } from '../engine/engine.js';
import { eyeOf, capsOf, meleeTakeable } from '../engine/combat.js';
import { curWeapon, curW, ammoCount, makeWeapon, magCap, createActor } from '../engine/actor.js';
import { contextOf, OP_NAME, doorOps, personOps, personPoint, chestRise, myC4 } from '../engine/interact.js';
import { WAR_DOWN_T } from '../engine/status.js';
import { DBNO, WAR_DOWN, downSec } from '../engine/data/down.js';
import { kitNear, supplyNear } from '../engine/usebox.js';
import { spreadDeg, magNear, depNear, attMods } from '../engine/weapon.js';
import { RLOAD } from '../engine/rocket.js';
import { warGun } from '../war/guns.js';
import { vaultPlan, PRONE_TURN, sprintFree, canRise } from '../engine/move.js';
import { depSpot, DEP_WHY } from '../engine/deploy.js';
import { PressMemo, already, sceneOf } from './press.js';
import { raycast, CS, LH, levelOfY, los } from '../engine/world.js';
import { smokeBetween, fuseOf, THROW_PW } from '../engine/nades.js';
import { adsSensK } from './settings.js';
import { TC } from '../ui/teamcol.js';
import { capDx } from '../ui/capfit.js';
// 大規模戦のエイムアシストの強さ: [体の上での見回しの速さ]（敵の見かけの動きには 1 - これ だけついていく）
// 双眼鏡を構えている時の倍率（構えきるまでは 1）
const BINOC_OPTIC = { kind: 'binoc', scope: true, zoom: 6 };
// 銃のライトの光の形（フラッシュライト 細く遠く・サーチライト 広く近く・タクティカル 構えている間だけ青）
function beamOf(wi) { const x = wi && wi.att && ATTACH.side[wi.att.side]; return (x && x.beam) || {}; }
function binocZoom(p) { const ws = p && p.ws; return ws && ws.slot === 2 && ws.gear === 'binoc' && GEAR.binoc ? (p.ads > 0.5 ? GEAR.binoc.zooms[ws.bz ?? GEAR.binoc.zi] : 1) : 0; }
const AA_WAR = { off: [1], weak: [0.85], mid: [0.75], strong: [0.65], max: [0.55] };
import { sideOf, isOpen } from '../engine/doors.js';
import { WEAPONS, warW, ATTACH, attachOptions, zoomOf, opticOf, auxIndex, zoomsOf, swayCamK, scopePip, BOOST_OK, cantOK } from '../engine/data/weapons.js';
import { GEAR, LONG } from '../engine/data/equipment.js';
import { MAPS } from '../engine/maps/index.js';
import { MISSIONS } from '../engine/data/missions.js';
import { M, MATS } from '../engine/data/materials.js';
import { ActorView, roomOf } from '../render/actors.js';
import { FX } from '../render/fx.js';
import { ViewModel } from '../render/viewmodel.js';
import { gunModel } from '../render/guns.js';
import { roomGraph } from '../engine/ai/nav.js';
import { LINES } from '../audio/lines.js';
import { vfovOf } from './settings.js';
import { driverCam, driverSeat } from './drvview.js';
import { gfxOf, WAR_SKY, WAR_GRADE } from '../render/renderer.js';
import { sunVisAt } from '../war/render.js';
import { carve, breakPane, collapseBld, knockBox, knockCyl, crushCar, fellPole, burnCar, addBuilt, removeBuilt } from '../war/destruct.js';
import { los as warLos, camClear, heightAt, raycast as warRay } from '../war/world.js';
// 目と壁の間（m）。近くを切る面（0.08m 先・画面の隅まで約 0.13m）が壁に入らないように
const CAM_CLR = 0.16;
import { OUT_LIMIT, canSpawnAt, canPick, squadEn, respawnT, WAR_MODES, sizeLabel, canSpawnOn, rallyBusy, vehSpawnOK, VEH_SPAWN_HQ, unsafeAt } from '../engine/modes/war.js';
import { classGadgets, CLASSES, CLASS_LIST, classGuns, classSecs, classLoadout } from '../war/classes.js';
import { WarFlags, FLAG_COL } from '../render/warflags.js';
import { AirRender } from '../render/air.js';
import { GhostRender } from '../render/ghost.js';
import { WarVehicles } from '../render/vehicles.js';
import { WarFallen } from '../render/fallen.js';
import { CALLIN, CALLIN_ORDER, callinOK, buildSpec, buildDim, BUILD_R, aimPoint } from '../war/callin.js';
import { isLead, leadGen } from '../war/squad.js';
import { leadIcon, srcIcon } from '../ui/icons.js';
import { warPrefs, gunRow, attRows, melRow, gadRow, gunStats } from '../ui/lodata.js';
import { MELEE_W, MELEE_SLOT, MELEE_IDS } from '../engine/data/melee.js';
import { VEH, gapToHull, outsideCar, canSwapSeat, vehById, vehNear, seatOf, seatView, kmh, vehToWorld, toLocal, rayVeh, turretMuzzle, cmgMuzzle, MAIN, MOUNTS, addCrack } from '../war/vehicles.js';
import { kindView } from '../war/garage.js';
import { TK } from '../engine/takedown.js';
const sm01 = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
import { profOf } from '../ui/hudlayout.js';
import { RALLY, rallyOf } from '../engine/rally.js';
import { foeBase } from '../war/base.js';
import { WAR_MAPS } from '../war/maps/index.js';

// 大規模戦の描く距離（画質ごと）: 低 550m・中 800m・高 1050m（遠くはもやに溶かす）
function warView(st) { const g = gfxOf(st); return { viewDist: { near: 550, mid: 800, far: 1050, max: 1200 }[st.viewDistSel] || { low: 550, medium: 800, high: 1050, max: 1200 }[g.detail] || 800, nearDist: g.detail === 'low' ? 120 : g.detail === 'medium' ? 150 : 180, shadowR: g.shadow === 'high' ? 48 : 40, grassDist: { low: 0, medium: 55, high: 80, max: 100 }[g.detail] ?? 55, grassDens: g.detail === 'low' ? 0.6 : 1, lite: g.detail === 'low' }; }

const DEG = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// 離した時に決まるボタン（短く押す・長押しで分かれる・指で送れる札）: 何も起きなかったかは、離した時に見る。ほかは押した時
const AT_UP = /^(ads|crouch|nade|gad|comm|call|veh|zoom|map|pause|melee|seat\d|dgunr|dsecr|dmel|dgad|dattf|datt2?)$/;
// 押している間だけ効くボタン（押したことが、そのまま入力になっている）
const HELD = new Set(['sprint', 'vL', 'vR', 'vF', 'vB', 'pvdrag', 'dscroll']);
const TEAMS = ['gold', 'red', 'blue'];
const TEAMCOL = { gold: '#e8b830', red: '#e5483f', blue: '#3d8cf0' };

// 手が届かない（遠い）ときは、調べるボタン・案内・メニューに何も出さない（11-12 14:23 の要望）。間に物があるときは出す
function tooFar(c) { return !!(c && c.def && c.def.far && c.def.why !== 'block'); }

// 乗り物ごとの音（12-04 03:46）: 機関の音・機関の場所（車の長さに対する前後。+ が前）・回転での高さ（r0 + rk × 回転）・大きさ
const VEH_SND = {
  humvee: { eng: 'vehEng', at: 0.3, r0: 1, rk: 1.7, vol: 1 }, humvee_m2: { eng: 'vehEng', at: 0.3, r0: 1, rk: 1.7, vol: 1 },
  tigr: { eng: 'engTigr', at: 0.32, r0: 1, rk: 1.6, vol: 1 }, tigr_mg: { eng: 'engTigr', at: 0.32, r0: 1, rk: 1.6, vol: 1 },
  quad: { eng: 'engQuad', at: 0, r0: 1, rk: 2.6, vol: 0.85 },
  lav25: { eng: 'engLav', at: 0.25, r0: 1, rk: 1.4, vol: 1.15 }, btr82: { eng: 'engBtr', at: -0.35, r0: 1, rk: 1.4, vol: 1.15 },
  m1: { eng: 'engTurbine', at: -0.4, r0: 0.85, rk: 0.55, vol: 1.2 }, t90: { eng: 'engT90', at: -0.4, r0: 1, rk: 1.2, vol: 1.3 },
};
// 一人称の自分の体で消す骨（pose.js の BONES の番号）: 首・頭／首・頭と両腕／胸から上と両腕
const FB_HEAD = [3, 4], FB_ARMS = [3, 4, 5, 6, 7, 8, 9, 10], FB_UP = [2, 3, 4, 5, 6, 7, 8, 9, 10];

export class Match {
  constructor(app, o) {
    this.app = app; this.o = o;
    this.r = app.renderer; this.au = app.audio; this.hud = app.hud;
    this.G = o.mirror ? { S: o.mirror.S, w: o.mirror.w } : o.dump ? load(o.dump) : createGame({ map: o.map, mode: o.mode, mission: o.mission, diff: o.diff, entry: o.entry, team: o.team, roster: o.roster, rules: o.rules, seed: o.seed, teams: o.teams, aiLoadouts: o.aiLoadouts, start: o.start, house: o.house, size: o.size, wmode: o.wmode, predeploy: o.predeploy });
    this.S = this.G.S; this.w = this.G.w;
    this.def = this.S.war ? null : MAPS[this.S.map];
    this.pid = o.pid ?? 0;
    this.p = this.S.actors.find(a => a.pid === this.pid) || this.S.actors[0];
    if (app.titleScene) app.titleScene.detach();
    this._setWorld();
    this.av = new ActorView(this.r); this.fx = new FX(this.r); this.vm = new ViewModel(this.r, this.av);
    this.fx.blood = app.settings.blood !== false;
    { const g = gfxOf(app.settings); this.fx.amount = { low: 0.5, normal: 1, high: 1.5 }[g.fx] || 1; this.fx.shells = g.shells !== false; }
    this.av.hidden.add(this.p.id);
    if (this.S.war) this.hud.setWarPlan(this.w, this.S.m); else this.hud.setPlan(this.w, this.def);
    this.hud.setMode({ pve: !this.S.pvp && !this.S.war, pvp: this.S.pvp && !this.S.war, drone: false, war: !!this.S.war, range: !!(this.S.war && this.S.m.mode === 'range') });
    this.yaw = o.cam ? o.cam.yaw : this.p.yaw; this.pitch = o.cam ? o.cam.pitch : 0;
    this.acc = 0; this.time = 0; this.dead = false; this.done = false;
    this.adsOn = false; this.leanSide = 0; this.stance = 0; this.team = 'gold'; this.nvgOn = false;
    this.gearSel = (this.p.inv.gear.find(g => GEAR[g.id].kind === 'nade') || this.p.inv.gear[0] || {}).id || null;
    // 大規模戦: 投げ物・道具のボタンで選んでいる物（円の並びの順で最初に持っている物）
    this.nadeSel = null; this.gadSel = null; this._fixSlots();
    // 投げ物・道具のボタンを指でずらしたら、その場で選ぶ円を出す（input.js）
    this.app.input.onDragMenu = (btn, pid, x, y) => { if (!this.p.alive) return; if (btn === 'comm') this._commMenu({ pid, x, y }); else if (btn === 'call') { if (this.S.war && !this.p.down && this._callBtn()) this._callMenu({ pid, x, y }); } else if (btn === 'gear') this._gearMenu({ pid, x, y }); else this._slotMenu(btn === 'nade' ? 'nade' : 'gad', pid, x, y); };
    this.acts = [];
    this.shake = 0; this.flashW = 0; this.dmgK = 0; this.suppK = 0; this.exposure = 1; this.blurK = 0;
    this.ctx = null; this.ctxT = 0;
    this.spec = null; // 倒れたあとに見る味方
    this.lastSub = {};
    this.mmZoom = 1;
    this.droneId = null;
    this.prevBul = new Map();
    this.pkYaw = 0; this.pkPitch = 0; this.pkEnd = false;
    // AI の隊員の色（服）
    this.vm.setColors(this.av.look(this.p).pal.slice(3, 6), [0.02, 0.02, 0.025]);
    this.net = o.net || null;
    if (this.net && this.net.role === 'host') this.netInitHost();
    if (this.net && this.net.role === 'guest') this.netInitGuest(o);
    // 押した 1 回を「した・少しの間覚えた・できない合図」のどれかにする（press.js。大規模戦）。通信の参加側は、動きを主が決めるので今までどおり 1 回送るだけ
    this.press = this.S.war && !(this.net && this.net.role === 'guest') ? new PressMemo({ cue: (b, q) => this._nope(b, q.el) }) : null;
    this._pd = new Map(); // 押している間のボタン → 何かが起きたか（_edge）
    this.presses = 0; if (this.hud) this.hud.cues = { nope: 0, nudge: 0 }; // 受け取った押し・出した合図（この試合で。fps の表示に出す。main.js _touchDiag）
    // 音: 壁ごしはこもる（視線が通らない）、屋内と屋外で残響、環境音とBGM
    // 音のこもり（間に壁があるか）: 同じ所（1m のマス）からの音は 0.2 秒・カメラが 0.5m 動くまで、調べた答えを使い回す
    //  （11-27 20:22 ボタンの反応: 大人数の足音・装備の音ごとに線を引いていた）
    this.au.occluder = (x, y, z) => {
      const c = this.cam; if (!c) return 0; const d = Math.hypot(x - c.x, z - c.z); if (d < 1.5) return 0;
      const O = this._occ || (this._occ = { m: new Map(), t: 0, x: 0, y: 0, z: 0 }), now = performance.now();
      if (now - O.t > 200 || Math.abs(c.x - O.x) + Math.abs(c.y - O.y) + Math.abs(c.z - O.z) > 0.5) { O.m.clear(); O.t = now; O.x = c.x; O.y = c.y; O.z = c.z; }
      const key = Math.floor(x) * 73856093 ^ Math.floor(y * 2) * 19349663 ^ Math.floor(z) * 83492791;
      let v = O.m.get(key);
      if (v == null) { v = los(this.w, c.x, c.y, c.z, x, y, z, this.S.doors) ? 0 : Math.min(1, 0.55 + d / 60); O.m.set(key, v); }
      return v;
    };
    this.fx.onClink = (x, y, z) => this.au.sfx('shell', [x, y, z], { vol: 0.35 });
    this.startT = performance.now();
    this.intro = o.dump ? 0 : 1.2;
    this.au.stopMusic(2.5);
    this.au.playMusic(this.S.pvp ? 'pvp' : this.S.mode === 'pve' ? 'op' : 'menu', { fade: 3, vol: this.S.pvp ? 0.55 : this.S.mode === 'pve' ? 0.6 : 0.35 });
    if (!o.dump && !this.S.pvp && this.S.mode === 'pve') setTimeout(() => this._say(null, 'toc_start', false, 'TOC'), 900);
  }
  // 世界を描く物を用意する（大規模戦は地形の塊、ほかは建物のマス）
  _setWorld() {
    if (this.S.war) {
      const v = warView(this.app.settings);
      if (this.S.m.mode === 'range') { v.viewDist = Math.max(v.viewDist, 1180); v.sky = { ...WAR_SKY, fogD: 0.0005 }; }
      this.r.setWar(this.w, v); this.r.warmWar(this.p.x, this.p.z);
      if (this.wf) this.wf.dispose();
      this.wf = new WarFlags(this.r); this.wf.set(this.S.m.flags, this.w, this.p.team); this.wf.S = this.S;
      if (this.wv) this.wv.dispose();
      this.wv = this.S.veh ? new WarVehicles(this.r) : null;
      // 要請の航空機・物資の箱・残骸（render/air.js）
      if (this.wair) this.wair.dispose();
      this.wair = new AirRender(this.r); this.wair.setState(this.S);
      if (this.wghost) this.wghost.dispose();
      this.wghost = new GhostRender(this.r); this.place = null;
      if (this.wfall) this.wfall.dispose();
      this.wfall = new WarFallen(this.r); this.wfall.lite = !!this.r.warLite;
    } else this.r.setMap(this.w, this.def, this.S);
  }
  destroy() { if (this.app.input.onDragMenu) this.app.input.onDragMenu = null; if (this.wf) { this.wf.dispose(); this.wf = null; } if (this.wv) { this.wv.dispose(); this.wv = null; } if (this.wair) { this.wair.dispose(); this.wair = null; } if (this.wghost) { this.wghost.dispose(); this.wghost = null; } this.place = null; if (this.hud.placeUI) this.hud.placeUI(null); if (this.wfall) { this.wfall.dispose(); this.wfall = null; } if (this.au.vehStopAll) this.au.vehStopAll(); this.hud.warMarks(null); this.hud.deploy(null); this.r.clearMap(); this.fx.clear(); this.av.dispose(); this.fx.dispose(); this.vm.dispose(); this.au.occluder = null; this.au.ambience(false); this.au.stopMusic(1.5); this.au.loop('heart', false, { fade: 0.3 }); this.au.setHurt(0); }
  rebind(r, restored = false) {
    // 喪失で旧リソースは無効。旧 renderer 専用のフックごと参照を放し、新しい GL で delete しない。
    if (restored) {
      this.av = this.fx = this.vm = null;
      this.wf = this.wv = this.wair = this.wghost = this.wfall = null;
    }
    if (r) { if (this.av) { this.av.dispose(); this.fx.dispose(); this.vm.dispose(); } this.r = r; this.av = new ActorView(r); this.fx = new FX(r); this.vm = new ViewModel(r, this.av); this.fx.blood = this.app.settings.blood !== false; { const g = gfxOf(this.app.settings); this.fx.amount = { low: 0.5, normal: 1, high: 1.5 }[g.fx] || 1; this.fx.shells = g.shells !== false; } this.av.hidden.add(this.p.id); this.vm.setColors(this.av.look(this.p).pal.slice(3, 6), [0.02, 0.02, 0.025]); this.fx.onClink = (x, y, z) => this.au.sfx('shell', [x, y, z], { vol: 0.35 }); }
    this._setWorld();
  }
  applySettings() { this.fx.blood = this.app.settings.blood !== false; }
  // 止まっている間の描き直し（画面の大きさが変わったときなど）
  redraw() { try { this._render(0, { lookDX: 0, lookDY: 0, edges: [] }); } catch (e) { this.app.diagnostics?.exception(e, 'render'); console.warn('redraw', e); } }

  // ---- 1こま
  frame(dt, fo = {}) {
    if (this.done) return;
    if (this.net && this.net.role === 'guest') return this.guestFrame(dt, fo);
    this.time += dt;
    const app = this.app, st = app.settings;
    const inp = fo.input === false ? { mx: 0, mz: 0, lookDX: 0, lookDY: 0, gyroX: 0, gyroY: 0, fire: false, sprint: false, hold: new Set(), edges: [] } : app.input.take();
    this.app.input.noSprint = !!(this.S.war && this.p && this.p.veh);
    this.app.input.noMove = !!(this.S.war && this.p && this.p.veh && this.p.alive && (!(seatOf(this.S, this.p) || {}).drive || this._arrowDrive()));
    this._look(inp, dt);
    this._edges(inp);
    // エンジンを進める（1/60秒ずつ。遅れたら最大4回）
    this.acc += Math.min(dt, 0.1);
    const step0 = this.S.dt, M = this.press;
    if (M && fo.input === false) M.clear(); // メニュー・地図を開いた: 覚えている操作を捨てる
    let n = 0;
    const ev = [];
    const hostNet = this.net && this.net.role === 'host';
    const waiting = hostNet && this.netWaiting();
    const tS = performance.now();
    // 引き金を引いたのに、このこまはステップが進まなかった（速いこま）: 次のこまへ持ち越す（素早いタップを捨てない。input.js の firePress）
    if (this._fireCarry) { inp.fire = true; this._fireCarry = false; }
    if (inp.fire && this.acc < step0 && !(inp.hold && (inp.hold.has('fire') || inp.hold.has('fireL'))) && !(this.app.input.mouseBtn && this.app.input.mouseBtn.l)) this._fireCarry = true;
    while (this.acc >= step0 && n < 4) {
      const cmd = this._command(inp);
      if (waiting) { if (M) M.clear(); this.acc -= step0; n++; continue; }
      if (M) M.before(cmd, this.p, this.S, this._scene());
      const inputs = { [this.p.id]: cmd, ...(this.droneId != null ? { [this.droneId]: this._droneCmd(inp) } : {}) };
      if (hostNet) this.netInputs(inputs);
      this._savePrev();
      const e = step(this.G, inputs);
      // 低FPSで同じ描画に次の更新も入る前に解除する。
      for (const x of e) {
        if (x.id===this.p.id && (x.e==='vehIn'||x.e==='vehOut'||x.e==='vehSeat')) this._rideReset();
        ev.push(x);
      }
      if (M) M.after(this.p, this.S, e, this._scene());
      this.acc -= step0; n++;
      if (this.S.m && this.S.m.phase === 'end') break;
    }
    if (n === 4) this.acc = 0;
    // 車の上に立っている間に車が回った分、見ている向きも回す（12-04 03:40。体は engine が回す）
    if (this.p && this.p.rideTurn) { this.yaw += this.p.rideTurn; this.p.rideTurn = 0; }
    const tE = performance.now();
    if (n) app.diagnostics?.updated(tE);
    // 描くのは「1ステップ前とこのステップの間」（こまの速さとエンジンの 60 回/秒 がずれても、動きがカクつかない）
    this._alpha = Math.max(0, Math.min(1, this.acc / step0));
    if (hostNet) this.netAfterSteps(ev);
    this._events(ev);
    // 描く間だけ、照準の揺れと反動をステップの間の値にする（エンジンの値は描いたあと元に戻す）
    const ws = this.p.ws, A = this._prevAim, kk = 1 - this._alpha;
    let keep = null;
    if (ws && A && kk > 0.001 && !this.done) { keep = [ws.sx, ws.sy, ws.ry, ws.rp]; ws.sx = (ws.sx || 0) + (A[0] - (ws.sx || 0)) * kk; ws.sy = (ws.sy || 0) + (A[1] - (ws.sy || 0)) * kk; ws.ry = (ws.ry || 0) + (A[2] - (ws.ry || 0)) * kk; ws.rp = (ws.rp || 0) + (A[3] - (ws.rp || 0)) * kk; }
    // まだエンジンに渡していない反動の押さえも、描く向きには先に入れる（指を引いた分がすぐ映るように）
    if (ws && this.rcComp > 0 && !this.done) { if (!keep) keep = [ws.sx, ws.sy, ws.ry, ws.rp]; ws.rp = Math.max(0, (ws.rp || 0) - this.rcComp); }
    const tR = performance.now();
    // 画面が隠れている間は 3D を描かない・減らす（11-27「重くなった・発熱」。0.1.60 から大規模戦はメニューを開いても試合が進み、
    //  画面いっぱいの出撃の画面の下でも毎こま描いていた）: 出撃の画面の間は描かない、メニューの間は 4 こまに 1 回
    this._rk = (this._rk || 0) + 1;
    const cover = this.hud.deployOn ? 2 : fo.input === false ? 1 : 0;
    //  出撃の画面でも LOADOUT を開いている間は、見本（兵士・銃）だけを描く（_render → _renderPreview）
    const drawNow = cover === 0 || (cover === 1 && this._rk % 4 === 0) || (cover === 2 && !!this.dlo && this.S.war);
    // 始まりの暗転（1.2 秒で明ける）は、描かないこまでも進める。出撃の画面ではすぐ明ける
    //  （11-27 13:23「ゲーム始めると真っ暗」: 0.1.61 で出撃の画面の下を描かなくした時、暗転を明けるのが描く処理の中にあって、出撃するまで黒い幕が残っていた）
    if (this.intro > 0) {
      if (cover === 2) this.intro = 0; else this.intro -= dt;
      this.app.fade(Math.max(0, this.intro / 1.2));
    }
    if (drawNow && app.diagnostics) app.diagnostics.phase = 'render';
    try { if (drawNow) this._render(dt, inp); } finally { if (keep) { ws.sx = keep[0]; ws.sy = keep[1]; ws.ry = keep[2]; ws.rp = keep[3]; } }
    const tH = performance.now();
    if (app.diagnostics) app.diagnostics.phase = 'hud';
    this._hud(dt);
    // 1こまの時間の内訳（fps の表示に出す。重い原因を探す）: 動き（エンジン、こまあたり）・回数・出来事（音・効果）・描く・HUD
    { const P = this.prof || (this.prof = { sim: 0, n: 0, ev: 0, rd: 0, hud: 0 }), k = 0.1, tN = performance.now();
      P.sim += (tE - tS - P.sim) * k; P.n += (n - P.n) * k; P.ev += (tR - tE - P.ev) * k; P.rd += (tH - tR - P.rd) * k; P.hud += (tN - tH - P.hud) * k; }
    // 終わり
    const m = this.S.m;
    if (m && (m.phase === 'end' || m.over) && !this.done) {
      this.endT = (this.endT || 0) + dt;
      if (this.endT > (m.over ? 3.5 : 2.2)) { this.done = true; if (hostNet) app.netGameOver(this.result()); else app.endGame(this.result()); }
    }
  }

  _look(inp, dt) {
    const st = this.app.settings, p = this.p;
    const W = curW(p), wi = curWeapon(p);
    let ads = p.ads, zoom = binocZoom(p) || zoomOf(wi);
    // 乗り物の銃・砲（12-05 00:18「砲台のエイム操作精度悪すぎる…細かい狙いも付けれない」）: 照準をのぞいている間（戦車の砲手 4 倍・車長 3 倍・
    //  銃座 2.5 倍）は、その倍率のスコープと同じ感度。外から見て撃つ時は少し遅く（0.8）。前は乗り物の照準でも持っている銃の感度のままだった
    const vsv = this.S.war && p.veh ? seatView(this.S, p) : null;
    if (vsv) { const vz = vsv === 'tgun' && this.adsOn ? 4 : vsv === 'cmdr' && this.adsOn ? 3 : vsv === 'gun' && this.adsOn ? 2.5 : 1; ads = vz > 1 ? 1 : 0; zoom = vz; }
    let k = (inp.mouse ? 0.0022 : 0.0052) * (st.sens || 1);
    if (vsv && (vsv === 'tgun' || vsv === 'cmdr' || vsv === 'gun') && zoom <= 1) k *= 0.8;
    // 倍率の照準器は「スコープ」の感度（4倍が基準）を倍率に合わせて変える（画面の上で同じ速さ。2倍は0.72・8倍は0.23）
    // 構えの途中（覗き込む 0.2〜0.8）は、腰だめと構えの感度の間をなめらかに移す（11-26: 前は半分を超えた瞬間に感度が跳んだ）
    //  11-27 16:37「40倍などで構える時に一気に視点が飛ぶ」: 倍率の照準器は、画面の倍率（構えの途中は 1〜倍率）に合わせて感度を下げる
    //  （対数でつなぐ: 倍率が半分まで来たら感度も対数で半分まで）。前は構え 0.2〜0.8 で感度を移していて、40 倍では画面が 20 倍に寄った時に感度がまだ半分ほど残り、指の少しの動きで大きく飛んだ
    k *= adsSensK(st, zoom, ads);
    if (inp.fire && !inp.mouse) k *= st.sensFire || 1;
    // エイムアシスト（タッチ）。対戦は部屋の設定（0なし・1弱い・2ふつう）
    let want = 1, track = null;
    const aa = this.S.war ? (st.aimAssist || 'mid') : this.S.pvp ? ['off', 'weak', 'strong'][this.S.rules.aimAssist ?? 1] : st.aimAssist;
    // 乗り物の中ではエイムアシストなし（12-05 00:18「勝手に動きすぎる」: 車が動くと、照準の下の敵の見かけの動きについていく分が大きく、照準が勝手に流れた）
    if (this.S.war && p.veh) {
      // 大規模戦も pvp が真。対戦用の減速に入らず、乗車直前の歩兵の減速も持ち越さない。
      this.aaK = 1;
    } else if (this.S.war) {
      // 大規模戦（11-19 23:27 の要望: オフ〜最大を選べる。最大でも撃ち合いが崩れない強さ）。照準を敵へ引き寄せることはしない
      //  ① 減速: 照準が敵の体の近くにある間、見回しをゆっくりに（体の見かけの大きさに合わせる。遠い敵ほど狭い）
      //  ② 追従: 照準が敵の体の上にあり、指で見回している・歩いている・構えている・撃っている時だけ、敵の見かけの動きの一部についていく
      const L = AA_WAR[aa] || AA_WAR.off;
      if (!inp.mouse && L[0] < 1) {
        const t = this._aaWar(ads > 0.5, zoom, dt);
        if (t) {
          if (t.k < 1.6) want = 1 - (1 - L[0]) * Math.min(1, (1.6 - t.k) / 0.6);
          // 追従は「敵に対しての動き」に減速をかけるのと同じ: 指の動きは遅く、敵の見かけの動きは (1 - 遅さ) だけ足す。
          //  指で正しく追えていれば速さは変わらず、追い足りない・追いすぎた分だけ助ける
          const busy = Math.hypot(inp.lookDX, inp.lookDY) > 0 || Math.hypot(p.vx || 0, p.vz || 0) > 0.6 || ads > 0.5 || inp.fire;
          if (busy && t.dy != null) track = { dy: t.dy, dp: t.dp };
        }
      }
    } else if (!inp.mouse && aa && aa !== 'off') {
      // 倍率が高いスコープでは、画面の上で同じくらいの範囲になるよう角度を狭める
      const near = this._nearTarget(0.06 / Math.max(1, (ads > 0.5 ? zoom : 1) / 2));
      if (near) want = aa === 'strong' ? 0.55 : 0.72;
    }
    // 急に遅く・速くならないように、0.12秒かけて寄せる（11-12: エイムがなめらかに動かない）
    this.aaK = this.aaK == null ? want : this.aaK + (want - this.aaK) * (1 - Math.exp(-dt / 0.12));
    if (track) { const f = 1 - this.aaK; track.dy *= f; track.dp *= f; }
    const slow = inp.mouse ? 1 : this.aaK;
    // タッチの見回し: 指の動きにそのまま比例（加速はしない）。なめらかさは入力の側で、指の位置を時刻で直線に求めて出す
    //  （11-19 23:27: 前の「20〜50ms のならし」は遅れ 7〜36ms・止めた後に尾。今は遅れ 2〜9ms・ぴたりと止まる。lookres.js）
    let dx = inp.lookDX * k * slow, dy = inp.lookDY * k * slow * 0.9;
    // ジャイロ
    const gy = st.gyro || 'off';
    if (gy === 'always' || (gy === 'ads' && ads > 0.5)) { const g = (st.gyroSens || 1) * DEG * (ads > 0.5 ? 0.7 : 1); dx -= inp.gyroX * g * (st.gyroInvX ? -1 : 1); dy -= inp.gyroY * g * (st.gyroInvY ? -1 : 1); }
    // テイクダウンの間は見回さない（カメラは _tkCam）
    if (p.tk) return;
    if (this.droneId != null) { const d = this.S.byId[this.droneId]; if (d && d.alive) { this.dyaw = (this.dyaw ?? d.yaw) - dx; this.dpitch = clamp((this.dpitch ?? 0) - dy * (st.invertY ? -1 : 1), -0.6, 0.6); return; } }
    // 監視カメラ: 向きは据え付けの向きから左右 60°・上下の範囲だけ
    if (this.camView != null) {
      const K = mapCams(this.w, this.def)[this.camView];
      if (K) { let d = this.camYaw - dx * 0.8 - K.yaw0; d = Math.atan2(Math.sin(d), Math.cos(d)); this.camYaw = K.yaw0 + clamp(d, -CAM_YAW, CAM_YAW); this.camPitch = clamp(this.camPitch - dy * 0.8 * (st.invertY ? -1 : 1), CAM_PITCH[0], CAM_PITCH[1]); }
      return;
    }
    // のぞいている（ミラー・オプティワンド）: 見回すのはカメラだけ。体は動かない
    if (p.peek) { const mx = p.peek.max || 1; this.pkYaw = clamp(this.pkYaw - dx * 0.8, -mx, mx); this.pkPitch = clamp(this.pkPitch - dy * 0.8 * (st.invertY ? -1 : 1), -0.55, 0.7); return; }
    let dYaw = -dx;
    let dP = -dy * (st.invertY ? -1 : 1);
    if (track) { dYaw += track.dy; dP += track.dp; }
    // 大規模戦の伏せ: 向きを変える速さに上限
    if (this.S.war && p.alive && !p.down && p.st > 1.5 && dt > 0) {
      const m = PRONE_TURN * dt; if (Math.abs(dYaw) > m) dYaw = Math.sign(dYaw) * m;
      const d = Math.atan2(Math.sin(this.yaw - p.yaw), Math.cos(this.yaw - p.yaw)), lim = 0.25; // 体より先へ行きすぎない
      if (Math.abs(d + dYaw) > lim && Math.sign(dYaw) === Math.sign(d + dYaw)) dYaw = Math.sign(dYaw) * Math.max(0, lim - Math.abs(d));
    }
    this.yaw += dYaw;
    if (dx || dy) this._lookAt = this.time; // 乗り物: 見回した時（しばらく放すとカメラが車の後ろへ戻る）
    // 反動の押さえ: 反動で上がっている間に下へ引いた分は、
    //  まず反動の分から引く（体の向きは下げない）。あとで反動が戻るときに二重に下がらない。エンジンへは cmd.rc（度）で渡す
    if (this.S.war && dP < 0 && p.ws && p.alive) {
      const left = (p.ws.rp || 0) - (this.rcComp || 0);
      if (left > 0) { const c = Math.min(left * DEG, -dP); this.rcComp = (this.rcComp || 0) + c / DEG; dP += c; }
    }
    this.pitch = clamp(this.pitch + dP, -1.4, 1.4);
    if (!p.alive || p.down && !this.S.pvp) return;
    // 手元の動作（拘束・作業・拾う・取りつけ）: 視線を手元へ寄せる（指で見回すのは続けられる）
    const x = p.act;
    if (x && (x.look || x.tgt) && !x.quick && x.kind !== 'self' && x.kind !== 'box' && x.k !== 'report' && x.k !== 'bash' && x.k !== 'kick') {
      const e = eyeOf(this.S, p), lk = x.look || x.tgt;
      const tx = lk[0] - e[0], ty = lk[1] - e[1], tz = lk[2] - e[2];
      const hd = Math.hypot(tx, tz);
      // 足もと（扉の下・床の物）は深く見下ろす。真下に近いときは向きはそのまま
      const wantP = clamp(Math.atan2(ty, Math.max(hd, 0.05)) + 0.12, ty < -0.6 ? -1.4 : -1.25, 0.6);
      const prog = x.t / Math.max(0.05, x.dur);
      const kk = 1 - Math.exp(-dt * (prog < 0.35 ? 6 : 2.5));
      if (hd > 0.12) { let dyaw = Math.atan2(tx, tz) - this.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); this.yaw += dyaw * kk; }
      this.pitch += (wantP - this.pitch) * kk;
    }
  }
  // 大規模戦のエイムアシストの相手: 見えている敵のうち、照準に一番近いもの（体の見かけの大きさで割った角度 k。1 で体の端）。
  //  見えるかどうか（壁・煙）は 0.2 秒ごとに調べ直す。前のこまからの敵の見かけの動き（dy・dp）も返す
  _aaWar(adsOn, zoom, dt) {
    const S = this.S, p = this.p; if (!p.alive || p.down) { this._aaPrev = null; return null; }
    const e = eyeOf(S, p), R = adsOn ? Math.min(400, 70 * Math.max(1, zoom)) : 45;
    const vis = this._aaVis || (this._aaVis = new Map());
    let best = null;
    for (const b of S.actors) {
      if (b === p || !b.alive || b.down || b.isDrone || b.team === p.team || b.staged) continue;
      const hh = b.stance === 2 ? 0.3 : b.stance === 1 ? 0.85 : 1.2;
      const dx = b.x - e[0], dy = b.y + hh - e[1], dz = b.z - e[2], hd = Math.hypot(dx, dz), d = Math.hypot(hd, dy);
      if (d > R || d < 0.5) continue;
      const yw = Math.atan2(dx, dz), pt = Math.atan2(dy, hd);
      const ay = Math.atan2(Math.sin(yw - this.yaw), Math.cos(yw - this.yaw)) * Math.cos(pt), ap = pt - this.pitch;
      // 体の見かけの半分の幅（伏せは低く横に長いので縦を狭める）+ 少しの余裕
      const half = Math.atan2(b.stance === 2 ? 0.45 : 0.32, d) + 0.004, halfV = Math.atan2(b.stance === 2 ? 0.25 : b.stance === 1 ? 0.5 : 0.75, d) + 0.004;
      const k = Math.hypot(ay / half, ap / halfV);
      if (k > 2.2 || (best && k >= best.k)) continue;
      let v = vis.get(b.id);
      if (!v || this.time - v.t > 0.2) { v = { t: this.time, ok: warLos(this.w, e[0], e[1], e[2], b.x, b.y + hh, b.z) && smokeBetween(S, e[0], e[1], e[2], b.x, b.y + hh, b.z) < 0.6 }; vis.set(b.id, v); }
      if (!v.ok) continue;
      best = { k, id: b.id, yw, pt };
    }
    if (vis.size > 64) vis.clear();
    const pv = this._aaPrev;
    this._aaPrev = best ? { id: best.id, yw: best.yw, pt: best.pt } : null;
    if (!best) return null;
    if (pv && pv.id === best.id) {
      // 1こまの見かけの動き（大きすぎるのは相手が入れ替わった・飛んだとみなして使わない）
      const dyw = Math.atan2(Math.sin(best.yw - pv.yw), Math.cos(best.yw - pv.yw)), dpt = best.pt - pv.pt;
      if (Math.abs(dyw) < 0.05 && Math.abs(dpt) < 0.05) { best.dy = dyw; best.dp = dpt; }
    }
    return best;
  }
  // 色の調整（大規模戦）: コントラストの強さは設定。変わった時だけ作り直す
  _grade(st) {
    const c = st.contrast ?? 1;
    if (!this._gr || this._grC !== c) { this._grC = c; this._gr = { ...WAR_GRADE, contrast: WAR_GRADE.contrast * c }; }
    return this._gr;
  }
  // 照準の近くの敵（エイムアシスト用）
  _nearTarget(cone) {
    const p = this.p; if (!p.alive) return null;
    const e = eyeOf(this.S, p);
    let best = null, bd = cone;
    for (const b of this.S.actors) {
      if (b === p || !b.alive || b.isDrone) continue;
      const enemy = this.S.pvp ? b.team !== p.team : (b.kind === 'sus' && !b.comply && !b.cuffed);
      if (!enemy) continue;
      const dx = b.x - e[0], dy = b.y + 1.2 - e[1], dz = b.z - e[2], d = Math.hypot(dx, dy, dz);
      if (d > 40) continue;
      const yw = Math.atan2(dx, dz), pt = Math.atan2(dy, Math.hypot(dx, dz));
      const da = Math.abs(Math.atan2(Math.sin(yw - this.yaw), Math.cos(yw - this.yaw))) + Math.abs(pt - this.pitch);
      if (da < bd) { bd = da; best = b; }
    }
    return best;
  }

  // ボタンの出来事 → 状態と命令
  _rideReset() {
    this.stance = this.leanSide = 0;
    this.adsOn = this._adsBeforePress = this._adsPress = this._adsBr = false;
    this.cmdrTh = this.breathOn = this._stPend = false;
    this._boardId = this._ridePress = this._seatPress = null;
    // 乗降前から押したままの指の解除・長押しを次の姿勢に渡さない。
    this._rideBlock = new Set(['ads','crouch','prone','leanL','leanR','breath']);
  }
  _boardCar() {
    const {S,p}=this, v=vehNear(S,p), other=outsideCar(S,p);
    if (!other || gapToHull(other,p)>2.2 || Math.abs(other.y-p.y)>2.2) return v;
    return v && gapToHull(v,p)<gapToHull(other,p) ? v : other;
  }
  // 押した操作を送る列へ積み、受け取られたかを見る（press.js）。b: 押したボタン（できない合図を出す所）・ok: まだ意味があるか（相手がいるか）を返す関数
  _act(b, act, ok) {
    this._hit = true;
    if (this.press) {
      const w = already(this.p, act);
      if (w === 'doing') this.hud.nudge(b, this._pel); // もうしている（リロード中のリロードなど）: 受け取ったことだけ分かるように、絵が小さく動く
      if (w === 'doing' && act.a === 'switch') return; // その物へ持ち替えている途中: 始めからやり直さない（前は、続けて押すとしまう動作が始めに戻った）
      if (w === 'idle') this._nope(b, this._pel);
      else if (!w) this.press.add(b, act, this.p, { el: this._pel, ok });
    }
    this.acts.push(act);
  }
  // 出撃の画面の選び: もう選んでいる物をもう一度押した時も、受け取ったことが分かるように、札の絵が小さく動く
  _chose(e, same) { this._hit = true; if (same) this.hud.nudge(e.b, e.el); }
  // 引き金を新しく引いた
  _pull(b, el) {
    const p = this.p; if (!this.press || !p || !p.alive) return;
    this._hit = true; this._plHoldFire = false; // 新しく引いた: 建てる物を置いた時の指とは別
    if (this.place) { this._plFire = b; return; } // 建てる物を置く（_command → _placeGo）
    if (p.ws.slot === 2 && p.ws.cook != null) return; // 投げ物のピンを抜いて握っている: もう 1 つの射撃のボタンに触れても、投げない
    this.press.shoot(b, p, el);
  }
  // 「押したのは受け取ったが、今はできない」の合図: 押したボタンを一瞬暗くする（文字は出さない。hud.js）
  _nope(b, el) { if (this.S.war) this.hud.nope(b, el); }
  // 場面の目印（変わったら、覚えている操作を捨てる。press.js）
  _scene() { return sceneOf(this.p, this.S, this.place); }
  // 押すと変わる、画面と手元の状態の目印（押す前と後を比べて、何かが起きたかを見る）
  _uiNow() {
    const i = this.app.input, q = this.place, r = i.radial;
    return [this.adsOn, this._adsBr, this.stance, this._stPend, this.leanSide, this.breathOn, this.boardOn, this.vehFP, this.psgFP, this.cmdrTh, this.nvgOn, this.team, this.droneId, this.camView, this.done,
      this.dsel, this.dcls, this.dlo, this.dloTab, this.dattF, this._boardId, this._guT, this.acts.length, q ? q.k + q.rel : '', r ? r.btn : '', i.enabled].join('|');
  }
  // ボタンの出来事 → 状態と命令
  _edges(inp) {
    const p = this.p;
    // ダッシュを入れ直した（押し直した・スティックを押し込み直した）: リロードの最中ならやめて走る（11-12。エンジンが決める。weapon.js）。
    //  しゃがみ・伏せなら、走れる時に立つ（0.1.158。_command）
    if (inp.sprPress && p && p.alive) { this.acts.push({ a: 'sprint' }); this._rise = true; }
    for (const e of inp.edges) Match.prototype._edge.call(this, e); // （this に項目だけを持たせて、ここを単独で呼ぶ試験がある: tests/touch-return.mjs）
  }
  // 1 つの出来事。押した 1 回に何も起きなかったら、受け取った合図を出す（0.1.158。前は、条件に合わない押し方・場面では黙って捨てていた）
  _edge(e) {
    const st = this.app.settings, p = this.p, k = e.k;
    // キーボード: 大規模戦の G は投げ物。ほかのモードの 3・4・5 は前の「投げ物・装備」
    const b = this.S.war ? (e.b === 'gear' ? 'nade' : e.b) : (e.b === 'heal' || e.b === 'gad' ? 'gear' : e.b);
    if (this._rideBlock?.has(b)) {
      if (k !== 'down') return;
      this._rideBlock.delete(b);
    }
    const s0 = this.press ? this._uiNow() : ''; this._hit = false; this._pel = e.el || null;
    Match.prototype._doEdge.call(this, e, b, k, st, p);
    this._pel = null;
    if (!this.press || b === 'radial') return;
    const D = this._pd, hit = this._hit || this._uiNow() !== s0;
    if (k === 'down') { this.presses++; D.set(b, hit || HELD.has(b)); if (!D.get(b) && !AT_UP.test(b)) { this._nope(b, e.el); D.set(b, true); } }
    else if (hit) D.set(b, true);
    if (k !== 'down' && k !== 'long') { if (D.get(b) === false) this._nope(b, e.el); D.delete(b); }
  }
  _doEdge(e, b, k, st, p) {
    const act = (...q) => Match.prototype._act.call(this, ...q);
      switch (b) {
        case 'fire': case 'fireL': if (k === 'down') this._pull(b, e.el); break;
        case 'ads': {
          // C4 を持っている: 構えのボタン（右クリック）で起爆。構えにはしない
          if (p && p.ws && p.ws.slot === 2 && GEAR[p.ws.gear] && GEAR[p.ws.gear].kind === 'c4') { if (k === 'down') this.acts.push({ a: 'c4det' }); this.adsOn = false; break; }
          // 近接武器を構えている: 構えられない（合図だけ）
          if (this.S.war && p && p.ws && p.ws.slot === MELEE_SLOT && p.ws.st !== 'holster') break;
          const mode = st.adsMode || 'tap';
          if (e.mouse) { this.adsOn = k === 'down'; break; }
          // 短く押した（押してすぐ、ボタンの外へ払って離したのも含む。0.1.158: 前は外へ出ると、構えをやめる操作が消えた）
          const quick = k === 'tap' || (k === 'up' && e.dur < 360); if (k === 'down') this._adsOut = null;
          // 乗り物の銃・砲の席には息止めがない: 押した瞬間に切り替える（0.1.158。前は 0.36 秒より長く押すと、息止めの分だけになって何も起きなかった）
          const seat = this.S.war && p && p.veh ? seatView(this.S, p) : null, breath = !(seat === 'gun' || seat === 'tgun' || seat === 'cmdr');
          // ADS 長押しで息止め（11-26 の要望・大規模戦）: 押したままにすると息を止め、離すと戻る。構えは切替のまま残す。
          //  切替: 構えている時に押すと、離した時（短押し）に構えをやめる（長押しなら息止めだけ）
          //  息止めの仕方（11-27 14:11）: 長押し＝押している間だけ止める・切替＝長押しで止め、もう一度長押しで戻す（離しても止めたまま）
          if (this.S && this.S.war && st.adsBreath !== false && breath) {
            const tgl = st.adsBreathMode === 'toggle';
            if (k === 'long') { this._adsBr = tgl ? !this._adsBr : true; this._adsBrT = this.time; break; }
            if (k !== 'down' && !tgl) this._adsBr = false;
            if (k === 'longup' && tgl) break;
            //  ボタンの外へ出た指がまだ触れている間は決めず、離れた時（offup。input.js）に長さで決める（_adsOut）: 狙おうとした指がボタンに触れて、そのまま動いただけの時に、構えが解けていた（0.1.161）
            if (mode === 'tap') { if (k === 'down') { this._adsPress = !this.adsOn; this.adsOn = true; } else if (quick && !this._adsPress) { if (e.slid) { this._adsOut = true; this._hit = true; } else this.adsOn = false; } else if (k === 'offup') { if (this._adsOut && e.dur < 360) this.adsOn = false; this._adsOut = null; } break; }
            if (mode === 'hold') { this.adsOn = k === 'down'; break; }
          }
          if (mode === 'hold') { if (k === 'down') this.adsOn = true; else if (k !== 'long') this.adsOn = false; }
          // 切替: 離したら切り替える（長めに押しても。重いこまで短押しが長押しに見えても切り替わる）
          // 切替: 押した瞬間に切り替える（離すのを待たない）
          else if (mode === 'tap') { if (k === 'down') this.adsOn = !this.adsOn; }
          else {
            // 「両方」の押下前の状態。効果音の _adsWas は毎フレーム更新されるので共用しない。
            if (k === 'down') { this._adsBeforePress = this.adsOn; this.adsOn = true; }
            else if (quick) this.adsOn = !this._adsBeforePress;
            else if (k === 'cancel') this.adsOn = !!this._adsBeforePress;
            else if (k === 'up' || k === 'longup') this.adsOn = false;
          }
          break;
        }
        // 押した瞬間に反応する（長押しの動作はそのあとで上書き）
        // リロード（大規模戦は第4段階から）: 1回押すと普通（弾倉を残す）、すばやく2回押すと弾倉を落として速く、押し続けると弾倉をまとめる。
        //  1 回目は押した瞬間に普通のリロードを始める（2 回目を待つ遅れはない）。押し続けた時は、その押し方で始めた普通のリロードだけをやめてまとめ、
        //  まとめられなければリロードを続ける。2 回目を押し続けても、まとめには移らない。
        //  まとめている途中で押すと、そこまでに移した分を残してやめ、普通のリロードを始める（weapon.js startReload）
        //  this._rl: 前の押し方 { pid, slot, own この押し方で始めた, t 押した時刻 ms, gt 試合の時刻, q 押した時のステップ }。OS に指を取られた・走ってやめた時は捨てる
        case 'reload': {
          if (k === 'down') {
            if (e.multi) { this._hit = true; break; } // もう 1 本の指で同じボタンを触った: 2 回押しと数えない（1 本目の指の操作が続いている）
            if (this.place) { this._placeRot(); this._rl = null; break; } // 建築の回転だけ。押している間に建築が終わっても、リロードへは渡さない
            // 2 回目: 1 回目を押してから、またはリロードが始まってから 0.4 秒以内（こまが遅い端末で、1 回目がリロードになるまでに窓が過ぎないように）。
            //  2 回とも同じこまに届いた時は、押した時刻だけで決める
            const win = st.rlDbl ?? 0.4, r = this._rl, t = e.t ?? performance.now(), soon = !!r && r.t != null && t - r.t < win * 1000;
            const dbl = !!r && r.own && (p.ws.st === 'reload' && p.ws.rk === 'tac' ? soon || this.time - r.gt < win || p.ws.rd - p.ws.t < win + 0.25 : soon && r.q === this.S.t);
            act(b, { a: 'reload', fast: dbl });
            this._rl = dbl ? null : { pid: e.pid, slot: p.ws.slot, own: p.ws.st === 'ready' || p.ws.st === 'pump' || p.ws.st === 'consol', t, gt: this.time, q: this.S.t };
          } else if (k === 'long' || (k === 'longup' && e.key)) {
            const r = this._rl;
            if (!this.S.war) this.acts.push({ a: 'reload', fast: true });
            else if (r && r.own && r.slot === p.ws.slot && (e.key || r.pid === e.pid)) { this.acts.push({ a: 'consol', hold: true }); this._rl = null; }
          } else if (k === 'cancel') this._rl = null;
          break;
        }
        // 姿勢（11-27 20:22「しゃがみから長押しで伏せたいのに、一度立ってからしゃがむ時がある。タップで立つ・長押しで伏せを、きっちり分けて」）:
        //  立ち → 押した時にしゃがむ（長押しでそのまま伏せ）。伏せ → 押した時にしゃがむ（長押しでそのまま立つ）。どちらも同じ向きへ動くだけ。
        //  しゃがみ → 押した時は動かさず、離した（短い）ら立つ・長押しで伏せ（前は押した時に立ち上がりかけてから伏せていた）
        case 'crouch':
          this._rise = false; // しゃがむのを押した: 走り続けていても、しゃがむ方が先（もう一度ダッシュを入れると立つ）
          if (e.key) { if (k === 'down') this.stance = this.stance === 1 ? 0 : 1; break; }
          if (k === 'down') { this._stWas = this.stance; this._stPend = this.stance === 1; if (!this._stPend) this.stance = 1; }
          else if (k === 'long') { this._stPend = false; this.stance = this._stWas === 2 ? 0 : 2; }
          else if (k === 'tap' || k === 'up') { if (this._stPend && this.stance === 1) this.stance = 0; this._stPend = false; }
          else if (k === 'cancel') this._stPend = false;
          break;
        case 'prone': if (k === 'down') { this._rise = false; this.stance = this.stance === 2 ? 0 : 2; } break;
        // 乗り越え・跳ぶ
        // ダウン中にあきらめる（大規模戦）: 2.5 秒以内にもう一度押すと、倒れたことにして出撃の画面へ
        case 'giveup': if (k === 'down' && this.S.war && p.alive && p.down) { if (this.time - (this._guT ?? -99) < 2.5) { this.acts.push({ a: 'warRedeploy' }); this._guT = -99; } else this._guT = this.time; this.au.ui('tap'); } break;
        // 跳ぶ: しゃがみ・伏せの間は、まず立つ（11-20 の要望。跳ばない）
        // 設定で「分ける」にすると乗り越えだけ（11-26）
        case 'vault': if (k === 'down') { if (this.stance > 0) { this.stance = 0; break; } act(b, this.S && this.S.war ? (st.jumpBtn ? { a: 'vault', over: 1 } : { a: 'vault', jump: 1 }) : { a: 'vault' }); } break;
        case 'jump': if (k === 'down' && this.S && this.S.war) { if (this.stance > 0) { this.stance = 0; break; } act(b, { a: 'jump' }); } break;
        // 息止め（11-19 13:31: 切り替えで）: 押すたびに入る・切れる。構えをやめる・息が切れると切れる（_command）
        case 'breath':
          if (k !== 'down' || (!this.breathOn && (!this.adsOn || p.ws.gasp > 0 || (p.ws.br ?? 1) <= 0.2))) break; // 構えていない・息が切れている: 止められない（合図だけ）
          if ((st.breathMode || 'toggle') === 'toggle') { this.breathOn = !this.breathOn; this._brT = this.time; } else this._hit = true;
          break;
        case 'leanL': case 'leanR': {
          const s = b === 'leanL' ? -1 : 1;
          if ((st.leanMode || 'toggle') === 'hold' || e.key) { if (k === 'down') this.leanSide = s; else if (k !== 'long' && this.leanSide === s) this.leanSide = 0; }
          else if (k === 'down') this.leanSide = this.leanSide === s ? 0 : s;
          break;
        }
        case 'shout': if (k === 'down') this.acts.push({ a: 'shout', line: this._shoutLine() }); break;
        case 'peekx': if (k === 'tap' || k === 'down') this._peekQuit(); break;
        // 落ちた弾倉を拾う（大規模戦。近くにある間だけボタンが出る。キーボードは V）
        // 11-27: 倒れた味方の近くでは「引きずる」、引きずっている間は「離す」
        case 'pick': if (k === 'down') this._ctxUse(b); break;
        case 'use':
          if (this.S.war) { if (k === 'down') this._ctxUse(b); break; }
          if (p.peek) { if (k === 'tap' || (k === 'down' && e.key)) this._peekQuit(); break; }
          if (k === 'tap' || (k === 'down' && e.key)) { if (!e.key || k === 'down') this._useDefault(); }
          else if (k === 'long') this._useMenu(e);
          break;
        case 'cmd': if (this.S.pvp) break; if (k === 'tap') this._cmdDefault(); else if (k === 'long') this._cmdMenu(e); break;
        case 'team': if (k === 'down') { if (this.S.pvp || this.S.war) this.boardOn = !this.boardOn; else this.team = TEAMS[(TEAMS.indexOf(this.team) + 1) % 3]; } break;
        case 'board': if (k === 'down') this.boardOn = !this.boardOn; break;
        case 'plRot': if (k === 'down') this._placeRot(); break;
        case 'plOk': if (k === 'down') this._placeGo(); break;
        case 'plNo': if (k === 'down') { this._placeEnd(); this.au.ui('tap'); } break;
        // 大規模戦: 投げ物（G）・包帯（3）・道具（4・5）のボタン
        case 'nade': if (k === 'tap') this._slotUse('nade'); else if (k === 'long' && !(this.app.input.radial)) this._slotMenu('nade', e.pid, e.x, e.y); break;
        case 'gad': if (k === 'tap') this._slotUse('gad'); else if (k === 'long' && !(this.app.input.radial)) this._slotMenu('gad', e.pid, e.x, e.y); break;
        // 包帯: 近くに倒れた味方がいれば起こす。いなければ自分に巻く
        //  押した瞬間に始める（0.1.158。前は短く押して離した時だけで、0.36 秒より長く押す・押したまま指がずれると、何も起きなかった）
        case 'heal': {
          if (k === 'down') this._healDn = true;
          else if (k !== 'tap' || this._healDn) { if (k !== 'long') this._healDn = false; break; }
          const g = p.inv.gear.find(x => x.id === 'bandage'); if (!g || g.n <= 0) break;
          const rt = this.S.war ? this._reviveTgt() : null;
          if (rt) act(b, { a: 'op', k: 'person', id: rt.id, op: 'revive' }, () => { const q = this._reviveTgt(); return !!q && q.id === rt.id; });
          else act(b, { a: 'gear', id: 'bandage' });
          break;
        }
        case 'gear':
          // 手に持った物（投げ物・RPG など）を持っていれば銃に戻す。選んだのが RPG（@long）なら構える
          if (k === 'tap') { if (p.ws.slot === 2 || p.ws.slot === 3) this.acts.push({ a: 'switch', slot: p.ws.prev >= 0 && p.ws.prev < 2 ? p.ws.prev : 0 }); else if (this.gearSel === '@long') this.acts.push({ a: 'long' }); else if (this.gearSel) this.acts.push({ a: 'gear', id: this.gearSel }); }
          else if (k === 'long' && !this.app.input.radial) this._gearMenu(e);
          break;
        case 'wpn1': if (k === 'down' || (k === 'tap' && e.wheel)) act(b, { a: 'switch', slot: 0 }); break;
        case 'wpn2': if (k === 'down' || (k === 'tap' && e.wheel)) act(b, { a: 'switch', slot: 1 }); break;
        // 倍率を切り替えるか（構えている間）は手元で決めて送る（オンラインでホストの構えの具合とずれないように）
        // 射撃モード（フル・バースト・単発）。倍率は別のボタン（11-19 14:03）
        // 戦車の砲手: 弾の切り替え（徹甲 → 榴弾 → 同軸の機関銃）
        case 'fmode': if (k === 'down') { if (this._tankGunner()) act(b, { a: 'vehAmmo' }); else act(b, { a: 'mode', zoom: false }); } break;
        case 'zoom': {
          const wi = p?.ws && p.ws.slot !== 2 && curWeapon(p);
          if (wi && auxIndex(wi.att) >= 0) {
            if (k === 'tap') act(b, { a: 'zoom' });
            if (k === 'long' || (k === 'longup' && e.key)) act(b, { a: 'zoom', aux: true });
          } else if (k === 'down') act(b, { a: 'zoom' });
          break;
        }
        // 敵に印をつける（大規模戦。PC は中ボタン）
        case 'spot': if (k === 'down' && this.S.war && p.alive && !p.down) act(b, { a: 'spot', lg: leadGen(this.S, p) }); break;
        // 指示・要請（土のう など）: ずらすか長押しで、その指で選ぶ（投げ物の円と同じ）。12-10 18:58「タップで全画面になるのなくていい」:
        //  前はタップで画面のまん中に大きな円が開いた。今はタップでは開かず、使い方を下に短く出す
        case 'comm': if (!this.S.war || !p.alive) break; if (k === 'tap') this._radialTip(b); else if (k === 'long' && !this.app.input.radial) this._commMenu({ pid: e.pid, x: e.x, y: e.y }); break;
        case 'rally': if (k === 'down' && this.S.war && p.alive && !p.down) { this.acts.push({ a: 'rally', lg: leadGen(this.S, p) }); this.au.ui('tap'); } break;
        case 'call': if (this.S.war && p.alive && !p.down && this._callBtn()) { if (k === 'tap') this._radialTip(b); else if (k === 'long' && !this.app.input.radial) this._callMenu({ pid: e.pid, x: e.x, y: e.y }); } break;
        // 乗り物（12-04）: 乗る・降りる・席を替える
        case 'veh': {
          if (!this.S.war || !p.alive || p.down) break;
          if (p.veh || e.key) {
            if (k === 'down') act(b, {a:p.veh ? 'vehOut' : 'vehIn'});
            break;
          }
          if (k === 'down') { this._ridePress = this._boardCar()?.id; break; }
          // 押した時の車で決める（0.1.158。前は離した時にいちばん近い車を選び直し、押している間に近い車が替わると何も起きなかった）
          const car = this._ridePress != null ? vehById(this.S, this._ridePress) : null; this._ridePress = null;
          if (!car) break;
          if (k === 'long') { if (this._boardCar() === car) this._boardId = this._boardId === car.id ? null : car.id; }
          else if (k === 'tap' && vehNear({ veh: [car] }, p) === car) act(b, {a:'vehIn',id:car.id});
          break;
        }
        // 席の一覧の札: その席へ
        case 'seat0': case 'seat1': case 'seat2': case 'seat3': case 'seat4': case 'seat5': case 'seat6': case 'seat7': case 'seat8':
          if (k === 'tap' && !p.veh && this._seatPress?.empty && this._seatPress.seat === +b.slice(4)) {
            const {seat,v}=this._seatPress;
            if (v===this._boardId && v===this._boardCar()?.id) act(b, {a:'vehIn',id:v,seat,direct:true});
            this._seatPress=null;
          }
          if (k === 'long' && !this._seatPress?.empty && this._seatPress?.seat === +b.slice(4) && this._seatPress.pid === e.pid) {
            const { seat, v, from, other } = this._seatPress;
            this.acts.push({ a: from < 0 ? 'callSeat' : 'vehSeat', seat, swap: true, v, from, other });
            this._seatPress = null;
          }
          if (k === 'down' && this.S.war && p.alive) {
            const i = +b.slice(4), v = p.veh ? vehById(this.S, p.veh.id) : this._boardCar();
            this._seatPress = null;
            if (!v || (!p.veh && this._boardId !== v.id)) break;
            if (!p.veh && v.seats[i] == null) this._seatPress={empty:true,seat:i,v:v.id};
            else if (v.seats[i] != null) {
              if (canSwapSeat(this.S, v, p, i)) {
                this._seatPress = { pid: e.pid, v: v.id, other: v.seats[i], from: p.veh?.seat ?? -1, seat: i };
                if (!p.veh) this.acts.push({ a:'callSeat', start:true, v:v.id, other:v.seats[i], seat:i });
              }
            } else if (p.veh && i !== p.veh.seat) act(b, { a: 'vehSeat', seat: i });
          }
          break;

        // 視点: 車の外から ↔ 自分の目（運転・車の中の席）
        // 視点: 車の外から・自分の目の切り替え。戦車の車長は熱線の像の切り替え
        case 'view': if (k === 'down' && this.S.war && p.alive && p.veh) { if (seatView(this.S, p) === 'cmdr') this.cmdrTh = !this.cmdrTh; else if (this._isDriver(p)) this.vehFP = !this.vehFP; else this.psgFP = !this._fpOn(p); this.au.ui('tap'); } break;
        case 'light': if (k === 'down') act(b, { a: 'light' }); break;
        case 'nvg': if (k === 'down' && p.armor.head === 'nvg') { this.nvgOn = !this.nvgOn; p.nvgOn = this.nvgOn; this.au.sfx('nvg', null, { vol: 0.5 }); } break;
        case 'map': if (k === 'tap' || (k === 'longup' && !e.key)) this.app.openTablet(); break;
        // 出撃の画面（大規模戦）
        //  予約をやめられた（選んだ場所が使えなくなった）あとに選び直した時は、自動で出撃の設定なら予約し直す
        case 'dsel': if (k === 'down' && this.S.war && !p.alive) { const re = this._dpick && this.app.settings.autoDeploy; this._chose(e, this.dsel === e.sub && !this._dpick); this.dsel = e.sub; this._dpick = null; if (p.deployAt || re) this.acts.push({ a: 'warDeploy', at: e.sub, ...this._warPick() }); } break;
        // 使える車がない・待ちの札: 選べない（合図だけ）
        case 'dwait': if (k === 'down' && this.S.war && !p.alive) this.au.ui('deny'); break;
        case 'dcls': if (k === 'down' && this.S.war && !p.alive && canPick(p, e.sub)) { this._chose(e, this.dcls === e.sub); this.dcls = e.sub; this._warPickSave(); } break;
        case 'dlo': if (k === 'down' && this.S.war) this.dlo = !this.dlo; break;
        case 'loadout': if (k === 'down' && this.S.war && this.S.m.mode === 'range' && p.alive) { this.acts.push({ a: 'warRedeploy' }); this.au.ui('tap'); } break;
        case 'dgun': case 'dsec': if (k === 'down' && this.S.war && !p.alive) { const W = this._warPrefs(); (b === 'dgun' ? W.guns : W.secs)[this.dcls] = e.sub; this._warPickSave(); } break;
        // 付属品（LOADOUT）: sub = 種類:物（例 grip:vert）。今の主の銃に付ける
        case 'dlotab': if (k === 'down' && this.S.war && !p.alive) { this._chose(e, this._loTab() === e.sub); this.dloTab = e.sub; this.dattF = null; this.au.ui('tap'); } break;
        // 銃の行（メイン・サブのいちばん上。12-03 21:09）: ◀ ▶ で銃を替える。行は指で送れるので離した時に決める
        case 'dgunr': case 'dsecr': if (k === 'tap' && !(e.moved > 10) && this.S.war && !p.alive) { const W = this._warPrefs(), G = b === 'dgunr' ? W.guns : W.secs, c = this.dcls || 'assault'; this._chose(e, G[c] === e.sub); G[c] = e.sub; this.dattF = 'gun'; this._warPickSave(); this.au.ui('tap'); } break;
        // 副の道具（LOADOUT の「道具」）
        //  一覧は指で上下に送れるので、離した時（ほとんど動かさずに）に決める
        case 'dmel': if (k === 'tap' && !(e.moved > 10) && this.S.war && !p.alive && MELEE_W[e.sub]) { this._chose(e, this._warPrefs().mel === e.sub); this._warPrefs().mel = e.sub; this.dattF = 'mel'; this._warPickSave(); this.au.ui('tap'); } break;
        case 'dgad': if (k === 'tap' && !(e.moved > 10) && this.S.war && !p.alive) { const W = this._warPrefs(), D = W.gad || (W.gad = {}), c = this.dcls || 'assault'; this._chose(e, D[c] === e.sub); D[c] = e.sub; this.dattF = 'gad'; this._warPickSave(); this.au.ui('tap'); } break;
        // 付属品の行の名前をタップ: その行の説明を右の欄に出す（12-03「説明文が見切れる・枠の大きさがコロコロ変わる」）
        // 付属品の行は指で上下に送れるので、◀ ▶・名前は離した時（ほとんど動かさずに）に決める
        case 'dattf': if (k === 'tap' && !(e.moved > 10) && this.S.war && !p.alive) { this._chose(e, this.dattF === e.sub); this.dattF = e.sub; this.au.ui('tap'); } break;
        case 'datt': case 'datt2': if (k === 'tap' && !(e.moved > 10) && this.S.war && !p.alive) { const W = this._warPrefs(), d = this._warDeployData(), [kk, v] = String(e.sub).split(':'), id = b === 'datt2' ? d.sec : d.gun; const A = W.att[id] || (W.att[id] = {}); this._chose(e, A[kk] === v); A[kk] = v; this.dattF = kk; this._warPickSave(); this.au.ui('tap'); } break;
        // 出撃の予約（待ちの間に押した）をもう一度押すとやめる（11-27 04:01）。自動で出撃の設定でも、やめたらこの死では予約し直さない
        case 'dgo': if (k === 'down' && this.S.war && !p.alive && !this.S.m.over && p.deployAt) { this.acts.push({ a: 'warDeploy', cancel: true }); this._adT = this.kiaT; this.au.ui('tap'); break; }
          if (k === 'down' && this.S.war && !p.alive && !this.S.m.over) { if (this.S.m.mode === 'conquest' && this.S.m.tickets[p.team] <= 0) break; if ((this._dpick && this.dsel == null && this._dpOpts) || unsafeAt(this.S, p, String(this.dsel))) { this.au.ui('deny'); break; } this.acts.push({ a: 'warDeploy', at: this.S.m.mode === 'conquest' || this.dsel === 'rally' || String(this.dsel).startsWith('sq:') ? (this.dsel || 'hq') : 'auto', ...this._warPick() }); this.au.ui('go'); } break;
        case 'pause': if (this.place && e.key && k === 'down') { this._placeEnd(); break; } /* 建てる物の置き場所を決めている間の Esc はやめる */ if (k === 'tap' || (k === 'longup' && !e.key) || (k === 'down' && e.key)) this.app.pauseGame(); break;
        case 'drone': if (k === 'down') this._droneToggle(); break;
        case 'zone': if (k === 'down') this._zoneNext(); break;
        case 'cams': if (k === 'down') this._camNext(); else if (k === 'long') this._camExit(); break;
        // 近接: 大規模戦は短く押して離すと近接武器で 1 回振って戻る。0.3 秒押し続けると近接武器を構える（振らない）
        case 'melee':
          if (this.droneId != null) break;
          if (!(this.S && this.S.war)) { if (k === 'down') this.acts.push({ a: 'melee' }); break; }
          if (k === 'down') { this._melT = this.time; this._melHeld = false; }
          // 離した: 指を短く離すと入力からは 'tap' が来る（12-04 21:48「近接、単押しでも構えになる」: 前は 'up' だけ見ていて、短く押すと
          //  押した時刻が残ったまま 0.3 秒後に「長押し」として持ち替えていた）。取り消し（指を横取りされた）は何もしない
          //  0.3 秒より長く押したのに、こまが遅くて押している間に決まらなかった（'longup' が先に届いた）: 離した時に構える
          else if (k === 'tap' || k === 'up' || k === 'slid' || k === 'longup' || k === 'cancel') { if (this._melHeld) this._hit = true; else if (this._melT != null && k !== 'cancel') act(b, k === 'longup' ? { a: 'melee', hold: true } : { a: 'melee' }); this._melT = null; }
          break;
        // 円から選んだ・選べない所（数が 0・何もない向き）で離した
        case 'radial': if (k === 'pick' && e.item && e.item.go) e.item.go(); else if (k === 'none') this._nope(e.from); break;
      }
  }
  _shoutLine() {
    // 見ている相手で台詞を変える
    const c = this.ctx;
    if (c && c.k === 'person') { const b = this.S.byId[c.id]; if (b && b.kind === 'civ') return 'swat_civ'; }
    const n = (this.shoutN = (this.shoutN || 0) + 1);
    return ['swat_police', 'swat_hands', 'swat_drop', 'swat_ground'][n % 4];
  }
  _command(inp) {
    const p = this.p;
    // 息止めの切り替え: 構えをやめた・倒れた・息が切れた（あえいでいる）ら切る。押しても止められなかった（息が戻っていない）ときも 0.35 秒で切る
    {
      const ws = p && p.ws;
      if (this.breathOn && (!this.adsOn || !p || !p.alive || p.down || (ws && ws.gasp > 0) || (!(ws && ws.holding) && this.time - (this._brT || 0) > 0.35))) this.breathOn = false;
    }
    // 走り出したらリーンをやめる（11-20 の要望。前はリーンしている間は走れず、スティックを押し込んでも歩いたまま）。
    //  走り出した時だけ（ダッシュの固定の間にリーンを押したときは、前と同じく走りを止めてリーンする）
    if (inp.sprint && !this._sprWas && this.leanSide && !this.adsOn) this.leanSide = 0;
    this._sprWas = !!inp.sprint;
    // ADS 長押しの息止め: 長押しの方式は離したら戻す。切替の方式は、構えをやめた・倒れた・息が切れた（止めているはずが止まっていない）時に戻す
    if (this._adsBr) {
      const tgl = this.app.settings.adsBreathMode === 'toggle', ws2 = p && p.ws;
      if (!this.adsOn || !p || !p.alive || p.down || (!tgl && !inp.hold.has('ads'))) this._adsBr = false;
      else if (tgl && ((ws2 && ws2.gasp > 0) || (!(ws2 && ws2.holding) && this.time - (this._adsBrT || 0) > 0.35))) this._adsBr = false;
    }
    const brBtn = ((this.app.settings.breathMode || 'toggle') === 'hold' ? inp.hold.has('breath') : !!this.breathOn) || !!this._adsBr;
    // 構える・構えをやめる: 銃を上げ下げする小さな音（自分だけ・大規模戦）
    if (this.adsOn !== this._adsWas) { if (this._adsWas != null && this.S && this.S.war && p && p.alive && !p.down) this.au.sfx('act', null, { vol: 0.1, rate: this.adsOn ? 1.4 : 1.2 }); this._adsWas = this.adsOn; }
    if (inp.under && !inp.fire) this._underUntil = performance.now() + 250;
    // 近接のボタンを押し続けた: 近接武器を構える
    if (this._melT != null && !this._melHeld && this.time - this._melT >= 0.3) { this._melHeld = true; this._act('melee', { a: 'melee', hold: true }); }
    // 近接武器を構えている間は構えない（構えのボタンは何もしない）
    if (p && p.ws && p.ws.slot === MELEE_SLOT) this.adsOn = false;
    // C4 を持っている間は構えない（構えのボタンは起爆）
    if (p && p.ws && p.ws.slot === 2 && GEAR[p.ws.gear] && GEAR[p.ws.gear].kind === 'c4') this.adsOn = false;
    // 矢印ボタンで運転（設定 vehCtl: 'arrows'。運転席の間）: 左右がハンドル、上がアクセル、下がブレーキ・後ろへ
    let mx = inp.mx, mz = inp.mz;
    if (this._arrowDrive()) { const H = inp.hold; mx = (H.has('vR') ? 1 : 0) - (H.has('vL') ? 1 : 0); mz = (H.has('vF') ? 1 : 0) - (H.has('vB') ? 1 : 0); }
    const cmd = {
      mx, mz, yaw: this.yaw, pitch: this.pitch,
      // ローレディは人の操作からはなくした（0.1.13。撃てなくなるだけで使う理由がない）。AI は今までどおり使う（銃を下げて歩く・投降など）
      //  円を開いている指とは別の指で、撃てる（0.1.158。前は、投げ物・要請の円を開いている間、射撃の指が効かなかった）。タップで選ぶ方式の円の間だけ撃たない
      fire: inp.fire && !(this.app.input.radial && this.app.input.radial.tapMode), ads: this.adsOn, low: false, stance: this.stance, lean: this.leanSide, sprint: inp.sprint,
      // 息止め: ボタン（構えている間だけ出る。切替か長押し）か、構えているときの Shift（押している間。走りにはならない）
      breath: brBtn || (this.adsOn && !!(this.app.input.keys && this.app.input.keys.has('ShiftLeft'))),
      act: this.acts.length ? this.acts.splice(0) : null, power: THROW_PW,
      // 装甲車の運転席（車の外から見て砲を撃つ）: 照準の真ん中の先（世界に当たる所）へ、砲の付け根からの向き
      ...(this.S.war && p && p.veh && this.cam && seatView(this.S, p) === 'tgun' ? this._tgunAim(p) : {}),
      // 下投げ: 離した後 0.25 秒は残す（オンラインで、離したのと一緒に届くように）
      under: !!inp.under || performance.now() < (this._underUntil || 0),
      rc: this.rcComp > 0 ? this.rcComp : 0,
    };
    this.rcComp = 0;
    if (cmd.breath && this.adsOn) cmd.sprint = false;
    if (this.droneId != null) { cmd.mx = 0; cmd.mz = 0; cmd.fire = false; }
    if (this.camView != null) {
      const S = this.S;
      if (!p.alive || p.down || !S.cams || !S.cams[this.camView] || !S.cams[this.camView].ok) { if (S.cams && S.cams[this.camView] && !S.cams[this.camView].ok) this.hud.showBanner('カメラが壊された', 1300, 'bad'); this.camView = null; if (p.alive) cmd.act = (cmd.act || []).concat([{ a: 'camuse', i: -1 }]); }
      else if (Math.hypot(cmd.mx, cmd.mz) > 0.5) this._camExit();
      else {
        if (cmd.fire && (this._pinT == null || this.time - this._pinT > 0.5)) { this._pinT = this.time; cmd.act = (cmd.act || []).concat([{ a: 'campin', i: this.camView, yaw: this.camYaw, pitch: this.camPitch }]); }
        cmd.mx = 0; cmd.mz = 0; cmd.fire = false; cmd.ads = false;
      }
    }
    // 荷台など撃てる席を三人称で見ている間は撃てない・構えられない（12-04 20:18「三人称にも切り替えれてもいいけど流石にその状態で銃は撃てないように」）
    if (this.S.war && p.veh && seatView(this.S, p) === 'arms' && !this._fpOn(p)) { cmd.fire = false; cmd.ads = false; }
    // のぞいている間: 撃つ・動くとやめる
    if (p.peek) { if (cmd.fire || Math.hypot(cmd.mx, cmd.mz) > 0.3) this._peekQuit(); cmd.fire = false; cmd.ads = false; }
    // 建てる物の置き場所を決めている間: 撃つボタンで置く（撃たない）。置いた・選んだ時に押していた指は、離すまで撃たない
    if (this._plHoldFire) { if (!inp.fire) this._plHoldFire = false; cmd.fire = false; }
    if (this.place) { if (cmd.fire) { this._placeGo(); if (this.place && this._plFire) this._nope(this._plFire); } this._plFire = null; cmd.fire = false; cmd.ads = false; }
    // ダッシュを入れた（押し直した・スティックを押し込み直した）: しゃがみ・伏せをやめて立ち、そのまま走る（0.1.158。前は、立つボタンを別に押すまで走れなかった）。
    //  立つのは走れる時だけ（sprintFree。構える・リーン・撃つ・リロード・包帯などの間は、そちらが先。終わった時にまだ入れていれば立つ）。天井が低い所では立たない。
    //  立ち上がる速さ・走り出せる高さは engine の今までの決まりどおり（しゃがみから 0.2 秒・伏せから 1 秒）。途中でダッシュを離しても、立った後はふつうに歩く
    if (!inp.sprint || !p.alive || p.down || p.veh) this._rise = false;
    else if (this._rise && !(this.stance > 0)) this._rise = false;
    else if (this._rise && sprintFree(this.S, p, cmd) && canRise(this.w, p)) { this.stance = cmd.stance = 0; this._rise = false; }
    return cmd;
  }

  // のぞいたときの見え方（11-12 22:05: 実際に沿って、程よく）。HUD へ渡す（hud.js）:
  //  ・等倍の照準器: 揺れのうち銃が受け持つ分だけ、照準の点が画面の真ん中からずれる（弾が飛ぶ所）
  //  ・スコープ: 目に寄せる途中（構え 0.7〜0.95）で接眼レンズの像が大きくなりながら現れる。目と筒の軸のずれで、
  //    丸い視界が少しずれて縁が暗く・ぼやける（スコープの影）: 反動で跳ね、向きを速く変えると遅れ、歩くと揺れ、揺れにもついていく
  // 目（カメラ）を壁から離す。起点: 体のまん中（足の上 = 体の当たりの円の中）を、目の高さで。ステップの間の補間も同じだけずらす
  _camOff(p, cam, e, q, kk) {
    const bx = q && kk > 0.001 ? p.x + (q[0] - p.x) * kk : p.x, bz = q && kk > 0.001 ? p.z + (q[2] - p.z) * kk : p.z;
    const o = camClear(this.w, bx, cam.y, bz, cam.x, cam.y, cam.z, CAM_CLR, this._cc || (this._cc = [0, 0, 0]));
    this.camPush = Math.hypot(o[0] - cam.x, o[1] - cam.y, o[2] - cam.z);
    cam.x = o[0]; cam.y = o[1]; cam.z = o[2];
  }
  // リロードの進み（0〜1。していなければ null）: 弾倉の入れ替え・まとめは残り時間から、1発ずつ込める銃は込めた数から
  _rlProg(p) {
    const ws = p && p.alive && p.ws; if (!ws) return null;
    if ((ws.st === 'reload' || ws.st === 'consol') && ws.rd > 0) return 1 - ws.t / ws.rd;
    if (ws.st === 'shell') { const wi = curWeapon(p), W = curW(p); if (!wi || !W || !W.rl) return null; const cap = magCap(wi) || 1, sh = W.rl.shell || 0.5; return Math.min(1, (wi.mag + Math.max(0, 1 - ws.t / sh)) / cap); }
    return null;
  }
  _aimFx(p, wi, cam, kc, swx, swy, cyaw, cpitch, dt) {
    const H = this.app.stage ? this.app.stage.h : 390, Wd = this.app.stage ? this.app.stage.w : 844;
    const ppr = (H / 2) / Math.tan(cam.fov / 2); // 画面の真ん中あたりの、1ラジアンあたりの画素
    const g = 1 - kc;
    this._retOff = [-g * swx * DEG * ppr, -g * swy * DEG * ppr];
    // 向きを変える速さ（ラジアン/秒。なめらかに）
    const lw = this._lastAim || [cyaw, cpitch];
    let wy = cyaw - lw[0]; wy = Math.atan2(Math.sin(wy), Math.cos(wy));
    const wp = cpitch - lw[1];
    this._lastAim = [cyaw, cpitch];
    const kk = 1 - Math.exp(-dt / 0.08), ww = this._aimW || [0, 0];
    ww[0] += ((dt > 0 ? wy / dt : 0) - ww[0]) * kk; ww[1] += ((dt > 0 ? wp / dt : 0) - ww[1]) * kk; this._aimW = ww;
    const o = binocZoom(p) ? BINOC_OPTIC : opticOf(wi);
    const a = Math.max(0, Math.min(1, (p.ads - 0.7) / 0.25)), k = a * a * (3 - 2 * a);
    if (!o.scope || k <= 0 || this._pipMode || o.flip) { this._scopeFx = null; return; }
    const R = Math.min(H, Wd) * (0.3 + 0.13 * k); // 接眼レンズの像の半径（目に寄るほど大きい）
    const m = Math.min(1, (p.spd || 0) / 2.4), ph = p.phase || 0;
    let dx = ww[0] * 0.05 * R + Math.sin(ph) * m * 0.05 * R + (swx / 0.5) * 0.06 * R;
    let dy = ww[1] * 0.05 * R + (Math.abs(Math.cos(ph)) - 0.5) * m * 0.06 * R - (swy / 0.5) * 0.06 * R;
    const fk = Math.max(0, Math.min(1, p.fireK || 0));
    dy += fk * 0.09 * R; dx += fk * 0.03 * R * ((p.stats.sh || 0) % 2 ? 1 : -1);
    const d = Math.hypot(dx, dy), mx = 0.14 * R;
    if (d > mx) { dx *= mx / d; dy *= mx / d; }
    const off = Math.min(d, mx) / R;
    // 拡大鏡では元の3D窓の見かけの大きさも変える。横に広い反射照準は控えめに寄せる。
    const magnify = o.boost ? 1 + k * (o.kind === 'srs' ? 0.48 : o.kind === 'holo' ? 0.55 : 0.98) : 1;
    this._scopeFx = { k, r: R, dx, dy, e: R * (0.02 + 0.22 * off), magnify };
  }

  // のぞくのをやめる（1回だけ送る）
  _peekQuit() { if (this.pkEnd || !this.p.peek) return; this.pkEnd = true; this.acts.push({ a: 'peekend' }); }

  // ---- 調べる（その時できること）
  _useDefault() {
    const c = contextOf(this.S, this.w, this.p);
    if (!c || tooFar(c)) { this.app.audio.ui('deny'); return; }
    this.acts.push({ a: 'use' });
  }
  _useMenu(e) {
    const c = contextOf(this.S, this.w, this.p);
    if (!c) return;
    if (tooFar(c)) return;
    const items = c.ops.map(o => ({ label: OP_NAME[o.op] || o.op, sub: o.far ? (o.why === 'block' ? '間に物' : '') : o.t ? o.t.toFixed(1) + '秒' : '', disabled: !!o.far, go: () => this.acts.push({ a: 'op', k: c.k, id: c.id, op: o.op }) }));
    if (!items.length) return;
    this.app.input.openRadial('use', items, e.pid, e.x, e.y);
    if (this.app.input.radial) this.app.input.radial.title = c.k === 'door' ? '扉' : c.k === 'person' ? '人' : c.k === 'item' ? '物' : '';
  }

  // ---- 命令
  _lookTarget() {
    const S = this.S, w = this.w, p = this.p;
    const e = eyeOf(S, p);
    const cp = Math.cos(this.pitch), dx = Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = Math.cos(this.yaw) * cp;
    const hits = raycast(w, e[0], e[1], e[2], dx, dy, dz, 40, S.doors, { out: [], seenProp: new Set(), seenDoor: new Set() });
    let door = -1, pt = null;
    for (const h of hits) {
      if (h.kind === 'door' || h.kind === 'bar') { if (h.t0 < 8) door = h.id; pt = [e[0] + dx * h.t0, e[1] + dy * h.t0, e[2] + dz * h.t0]; break; }
      if (h.mat === M.GLASS || h.mat === M.GLASSBROKEN) continue;
      pt = [e[0] + dx * h.t0, e[1] + dy * h.t0, e[2] + dz * h.t0];
      // 床に当たったら床の点、壁なら手前
      if (h.ny < 0.5) { pt[0] -= dx * 0.6; pt[2] -= dz * 0.6; }
      break;
    }
    // 近くの扉（見ている方向）
    if (door < 0) {
      let best = 4.5;
      for (const d of w.doors) {
        if (d.L !== levelOfY(p.y + 0.2)) continue;
        const ox = d.cx - p.x, oz = d.cz - p.z, dist = Math.hypot(ox, oz);
        if (dist > 4.5) continue;
        const f = (ox * dx + oz * dz) / Math.max(0.01, dist * Math.hypot(dx, dz));
        if (f < 0.8) continue;
        if (dist < best) { best = dist; door = d.id; }
      }
    }
    // 人
    let person = null;
    for (const b of S.actors) {
      if (b === p || b.kind === 'swat' || !b.alive) continue;
      const ox = b.x - e[0], oy = b.y + 1 - e[1], oz = b.z - e[2];
      const t = ox * dx + oy * dy + oz * dz;
      if (t < 0.3 || t > 12) continue;
      const perp = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - t * t));
      if (perp < 0.7 && los(w, e[0], e[1], e[2], b.x, b.y + 1, b.z, S.doors)) { person = b; break; }
    }
    return { door, pt, person };
  }
  _cmdDefault() {
    const t = this._lookTarget();
    if (t.person && (t.person.comply || t.person.down || t.person.stun > 0)) return this._order({ cmd: 'restrain', target: t.person.id });
    if (t.door >= 0) {
      const ds = this.S.doors[t.door];
      if (ds && !isOpen(ds) && !ds.broken) return this._order({ cmd: 'stack', door: t.door, side: 'split' });
      return this._order({ cmd: 'breach', door: t.door, method: 'open', nade: 'none' });
    }
    if (t.pt) return this._order({ cmd: 'move', x: t.pt[0], y: t.pt[1], z: t.pt[2], yaw: this.yaw });
    this._order({ cmd: 'fallin' });
  }
  _cmdMenu(e) {
    const t = this._lookTarget();
    const S = this.S;
    const teamHas = (fn) => S.actors.some(a => a.kind === 'swat' && a.ai && a.alive && !a.down && (this.team === 'gold' || a.ai.squad === this.team) && fn(a));
    const hasNade = (id) => teamHas(a => a.inv.gear.some(g => g.id === id && g.n > 0));
    let items = [];
    if (t.door >= 0) {
      const ds = S.doors[t.door];
      const closed = ds && !isOpen(ds) && !ds.broken;
      const breach = (nade) => () => this._methodMenu(t.door, nade, e);
      items = [
        { label: '突入', sub: closed ? '開け方を選ぶ' : '入って確保', go: closed ? breach('none') : () => this._order({ cmd: 'breach', door: t.door, method: 'open', nade: 'none' }) },
        { label: '閃光で突入', disabled: !hasNade('flash'), go: closed ? breach('flash') : () => this._order({ cmd: 'breach', door: t.door, method: 'open', nade: 'flash' }) },
        { label: 'スティンガーで突入', disabled: !hasNade('stinger'), go: closed ? breach('stinger') : () => this._order({ cmd: 'breach', door: t.door, method: 'open', nade: 'stinger' }) },
        { label: 'ガスで突入', disabled: !hasNade('cs'), go: closed ? breach('cs') : () => this._order({ cmd: 'breach', door: t.door, method: 'open', nade: 'cs' }) },
        { label: 'ミラーで見る', disabled: !closed, go: () => this._order({ cmd: 'mirror', door: t.door }) },
        { label: 'スタック', sub: '分割', go: () => this._stackMenu(t.door, e) },
        { label: ds && ds.wedge ? 'ウェッジを外す' : 'ウェッジ', disabled: !closed || (!ds.wedge && !teamHas(a => a.inv.gear.some(g => g.id === 'wedge' && g.n > 0))), go: () => this._order({ cmd: ds && ds.wedge ? 'unwedge' : 'wedge', door: t.door }) },
        { label: ds && ds.trapSeen ? '罠を外す' : 'ピッキング', disabled: !closed || (!(ds && ds.trapSeen) && !(ds && ds.locked && !ds.lockBroken)), go: () => this._order({ cmd: ds && ds.trapSeen ? 'disarm' : 'pick', door: t.door }) },
      ];
    } else if (t.person) {
      items = [
        { label: '拘束', go: () => this._order({ cmd: 'restrain', target: t.person.id }) },
        { label: '捜索して確保', go: () => this._order({ cmd: 'search' }) },
        { label: '援護', go: () => this._order({ cmd: 'cover', x: t.person.x, y: t.person.y, z: t.person.z }) },
        { label: '集合', go: () => this._order({ cmd: 'fallin' }) },
      ];
    } else {
      const pt = t.pt;
      items = [
        { label: '移動', disabled: !pt, go: () => pt && this._order({ cmd: 'move', x: pt[0], y: pt[1], z: pt[2], yaw: this.yaw }) },
        { label: '集合', go: () => this._order({ cmd: 'fallin' }) },
        { label: '待機', go: () => this._order({ cmd: 'hold' }) },
        { label: '援護', disabled: !pt, go: () => pt && this._order({ cmd: 'cover', x: pt[0], y: pt[1], z: pt[2] }) },
        { label: '捜索して確保', go: () => this._order({ cmd: 'search' }) },
        { label: '閃光を投げる', disabled: !pt || !hasNade('flash'), go: () => this._order({ cmd: 'deploy', nade: 'flash', x: pt[0], y: pt[1], z: pt[2] }) },
        { label: 'スティンガーを投げる', disabled: !pt || !hasNade('stinger'), go: () => this._order({ cmd: 'deploy', nade: 'stinger', x: pt[0], y: pt[1], z: pt[2] }) },
        { label: 'ガスを投げる', disabled: !pt || !hasNade('cs'), go: () => this._order({ cmd: 'deploy', nade: 'cs', x: pt[0], y: pt[1], z: pt[2] }) },
      ];
    }
    this.app.input.openRadial('cmd', items, e.pid, e.x, e.y);
    if (this.app.input.radial) this.app.input.radial.title = `<span style="color:${TEAMCOL[this.team]}">${{ gold: '全員', red: '赤', blue: '青' }[this.team]}</span>へ命令`;
  }
  _methodMenu(door, nade, e) {
    const S = this.S;
    const teamHas = (fn) => S.actors.some(a => a.kind === 'swat' && a.ai && a.alive && !a.down && (this.team === 'gold' || a.ai.squad === this.team) && fn(a));
    const items = [
      { label: '開ける', go: () => this._order({ cmd: 'breach', door, method: 'open', nade }) },
      { label: '蹴る', go: () => this._order({ cmd: 'breach', door, method: 'kick', nade }) },
      { label: '破城槌', disabled: !teamHas(a => a.inv.long === 'ram'), go: () => this._order({ cmd: 'breach', door, method: 'ram', nade }) },
      { label: '散弾で開ける', disabled: !teamHas(a => a.inv.long === 'breacher'), go: () => this._order({ cmd: 'breach', door, method: 'breach', nade }) },
      { label: 'C2で爆破', disabled: !teamHas(a => a.inv.gear.some(g => g.id === 'c2' && g.n > 0)), go: () => this._order({ cmd: 'breach', door, method: 'c2', nade }) },
    ];
    setTimeout(() => { this.app.input.openRadial('cmd2', items, null, this.app.input.lastRadialX ?? this.app.stage.w / 2, this.app.stage.h / 2); this.app.input.radial.title = '開け方'; }, 30);
  }
  _stackMenu(door, e) {
    const items = [['分割', 'split'], ['左', 'left'], ['右', 'right']].map(([l, s]) => ({ label: l, go: () => this._order({ cmd: 'stack', door, side: s }) }));
    setTimeout(() => { this.app.input.openRadial('cmd2', items, null, this.app.stage.w / 2, this.app.stage.h / 2); this.app.input.radial.title = 'スタック'; }, 30);
  }
  _order(o) {
    this.acts.push({ a: 'cmd', team: this.team, ...o });
    this.app.audio.ui('cmd');
  }
  // 要請の出来事: 自分の要請には返事（だれが・何 m）、味方の要請は出来事の欄と頭の上の印
  _onReq(e) {
    const S = this.S, p = this.p, hud = this.hud, au = this.au, A = S.byId[e.id];
    const nmA = (a) => (a && a.name) || '味方';
    (this._reqMarks = this._reqMarks || []).push({ id: e.id, k: e.k, sq: e.sq, x: e.x, y: e.y, z: e.z, until: this.time + 8 });
    if (this._reqMarks.length > 24) this._reqMarks.shift();
    const vq = e.k === 'repair' && e.v != null ? vehById(S, e.v) : null, vN = vq ? (VEH[vq.type].short || VEH[vq.type].name) : '';
    const say = (REQ[e.k] ? REQ[e.k].say : '') + (vq ? `（${vN}${A !== p && p.warCls === 'engineer' ? '・' + this._wayTo(vq) : ''}）` : '');
    if (e.k === 'repair') this._reqMarks.pop(); // 乗り物の上の印は S.m.fix から描く
    if (A !== p) { if (e.k !== 'thanks' || e.sq === p.squad) hud.feed(`<b style="color:${e.sq === p.squad ? '#6ee07a' : '#9cc8ff'}">${nmA(A)}</b>: ${say}`, 'cmd'); if (e.sq === p.squad && Math.hypot(A.x - p.x, A.z - p.z) < 200) au.ui('radio'); return; }
    hud.feed(`<b style="color:#6ee07a">自分</b>: ${say}`, 'cmd');
    const B = e.to && e.to.length ? S.byId[e.to[0]] : null, dB = B ? Math.round(Math.hypot(B.x - p.x, B.z - p.z)) : 0;
    let re = '';
    if (e.k === 'ammo') re = e.why === 'box' ? '近くに弾薬箱がある' : B ? `<b>${nmA(B)}</b>: 了解、弾薬箱を持っていく（${dB}m）` : '弾薬箱を持った味方が近くにいない';
    else if (e.k === 'medic') re = e.why === 'fine' ? 'けがはしていない' : B ? `<b>${nmA(B)}</b>: ${p.down ? '今起こしに行く' : '今行く'}（${dB}m）` : '近くに衛生兵がいない';
    else if (e.k === 'follow') { if (e.off) { this._follow = 0; re = '分隊: 了解、ここで離れる'; } else if (B) { this._follow = this.time + 90; re = `<b>${nmA(B)}</b>${e.to.length > 1 ? ` ほか ${e.to.length - 1} 人` : ''}: 了解、ついて行く`; } else re = '近くに分隊の仲間がいない'; }
    else if (e.k === 'guard') re = B ? `<b>${nmA(B)}</b>${e.to.length > 1 ? ` ほか ${e.to.length - 1} 人` : ''}: 了解、ここを守る` : '近くに分隊の仲間がいない';
    else if (e.k === 'repair') re = B ? `<b>${nmA(B)}</b>: 了解、${vN}を直しに行く（${dB}m）` : e.why === 'noveh' ? '直す所のある味方の乗り物がない' : e.why === 'hot' ? '敵が近くて、工兵が行けない' : e.why === 'busy' ? '工兵は手が離せない' : '近くに工兵がいない';
    else if (e.k === 'enemy') { re = e.tgt >= 0 ? '敵に印をつけた' : '照準の先を分隊に知らせた'; au.ui('spot'); }
    if (re) setTimeout(() => { if (this.hud) { hud.feed(re, B ? 'ok' : ''); if (B) au.ui('radio'); } }, B ? 650 : 250);
  }
  // 自分から見た向きと距離（前・右前・右・右後ろ・後ろ・左後ろ・左・左前）
  _wayTo(o) { const p = this.p; let r = Math.atan2(o.x - p.x, o.z - p.z) - this.yaw; r = Math.atan2(Math.sin(r), Math.cos(r)); const n = ((Math.round(-r / (Math.PI / 4)) % 8) + 8) % 8; return ['前', '右前', '右', '右後ろ', '後ろ', '左後ろ', '左', '左前'][n] + ' ' + Math.round(Math.hypot(o.x - p.x, o.z - p.z)) + 'm'; }
  // 要請の円（11-27 16:51「弾薬箱をくれ等の指示や要請ができるボタン。アイテム選択同様ホイールで選ぶ。ai もそれに反応するように」）
  //  弾薬をくれ・衛生兵・ついて来い・ここを守れ・敵発見・ありがとう（requests.js）。倒れている間は衛生兵とありがとうだけ
  // こする音（乗り物ごとのつながった音。0.3 秒こすらなければ止まる）
  // 水（12-11 05:19「人の動き、撃つ、爆発、建築物やアイテムを置くなどで波紋や水しぶきが起きるように」）: 物が水へ落ちた・置かれた所に
  //  しぶきと波紋（k: 大きさ）。水がない所・水面より高い所では何もしない。返り値: 水だったか
  _waterFx(x, y, z, k = 0.5, snd) {
    const w = this.w; if (!w || !w.waterAt) return false;
    const wl = w.waterAt(x, z); if (wl == null || y > wl + 0.6 || Math.hypot(x - this.cam.x, z - this.cam.z) > 80) return false;
    const fx = this.fx;
    if (fx.splash) fx.splash(x, wl, z, Math.min(1.4, 0.3 + k));
    if (fx.ripple) fx.ripple(x, wl, z, 0.4 + k, 2);
    if (snd) this.au.sfx(snd === true ? 'impWater' : snd, [x, wl, z], { vol: Math.min(1, 0.35 + k * 0.5), rate: 1.15 - Math.min(0.4, k * 0.25) });
    return true;
  }
  // 修理対象は処理側の選択に従う。破壊後も車体が一覧に残る場合がある。
  _repUI() {
    const p = this.p, ws = p && p.ws;
    if (!p?.alive || p.down || p.veh || p.swim || ws?.slot !== 2 || ws.gear !== 'repair' || ws.st !== 'gear' || ws.repV == null) return null;
    const v = vehById(this.S, ws.repV);
    return v && !v.dead && v.hp0 > 0 ? Math.round(v.hp / v.hp0 * 100) : null;
  }
  _scrapeSnd(e, dC) {
    const metal = e.mat === M.METAL || e.mat === M.CAR || e.mat === M.METALFURN, soft = e.mat === M.EARTH || e.kind === 'tree' || e.mat === M.WOOD || e.mat === M.FENCE;
    const k = Math.min(1, e.s / 14);
    this.au.veh('scr' + e.v, 'vehScrape', [e.x, e.y, e.z], (metal ? 1.15 : soft ? 0.7 : 0.9) * (0.85 + 0.3 * k), (soft ? 0.25 : 0.45) * (0.35 + 0.65 * k), { ref: 8, maxD: 160 });
  }
  // 円のボタンをタップした: 開き方を短く出す（はじめの 3 回だけ）
  // 要請・指示などのボタンを短くタップした時（12-11 11:46「タップした時の効果音と長押しでずらすのテキストいらない」）: 何も出さず鳴らさない
  //  押したのは受け取ったことが分かるように、ボタンの絵だけが小さく動く（0.1.158。文字・音・円は出さない）
  _radialTip(b) { this._hit = true; if (this.S.war) this.hud.nudge(b, this._pel); }
  _commMenu(e) {
    const p = this.p; if (!this.S.war || !p.alive) return;
    const fol = this._follow && this._follow > this.time;
    // 傷んだ味方の乗り物が相手の時だけ、「ありがとう」の場所が「修理を頼む」になる（0.1.160。ほかの 5 つの向きは変わらない）
    const fx = p.down ? null : fixTarget(this.S, this.w, p), nmV = (v) => (VEH[v.type] || {}).short || (VEH[v.type] || {}).name || '乗り物';
    const items = REQ_ORDER.map(k0 => k0 === 'thanks' && fx ? 'repair' : k0).map(k => ({
      label: k === 'follow' && fol ? 'ついて来なくていい' : REQ[k].label,
      sub: k === 'ammo' ? '弾薬箱' : k === 'medic' ? (p.down ? '起こして' : '治して') : k === 'follow' ? '分隊' : k === 'guard' ? '分隊・この場所' : k === 'enemy' ? '照準の先' : k === 'repair' ? `${nmV(fx)} ${Math.ceil(fx.hp / fx.hp0 * 100)}%` : '',
      disabled: p.down && k !== 'medic' && k !== 'thanks',
      go: () => { this.acts.push(k === 'repair' ? { a: 'req', k, v: fx.id } : { a: 'req', k }); this.au.ui('radio'); },
    }));
    this.app.input.openRadial('comm', items, e.pid, e.x, e.y);
    if (this.app.input.radial) this.app.input.radial.title = '要請';
  }
  _gearMenu(e) {
    const p = this.p;
    const det = myC4(this.S, p).length > 0;
    const items = p.inv.gear.filter(g => g.n > 0 || (g.id === 'c4' && det)).map(g => ({ label: GEAR[g.id].name.replace(/（.*）/, ''), sub: g.n > 0 ? '×' + g.n : '起爆', go: () => { this.gearSel = g.id; if (GEAR[g.id].kind === 'nade' || GEAR[g.id].kind === 'spray' || GEAR[g.id].kind === 'heal') this.acts.push({ a: 'gear', id: g.id }); } }));
    if (p.inv.long && p.inv.long !== 'none' && LONG[p.inv.long]) {
      const L = p.inv.long, on = L === 'shield' ? p.ws.slot === 1 : p.ws.slot === 3;
      const sub = L === 'm320' && p.inv.m320 ? '弾 ' + (p.inv.m320.flash + p.inv.m320.stinger + p.inv.m320.cs) : L === 'rpg' && p.inv.rpg ? '×' + (p.inv.rpg.in + p.inv.rpg.n) : on ? '銃に戻す' : '構える';
      // 大規模戦: 選ぶと装備のボタンの物になる（次からボタンを押すだけで構える）
      items.push({ label: LONG[L].name.replace(/（.*）/, '').replace(' グレネードランチャー', ''), sub, go: () => { if (this.S.war) this.gearSel = '@long'; if (!on) this.acts.push({ a: 'long' }); } });
    }
    if (!items.length) return;
    this.app.input.openRadial('gear', items, e.pid, e.x, e.y);
    if (this.app.input.radial) this.app.input.radial.title = '装備';
  }
  // ---- 大規模戦の投げ物・道具のボタン
  // 円の並びの1つ（設定の radNade・radGad の文字）→ 持っている物 { id, n, lb }（持っていなければ null）。
  // 'tool' 兵科の道具・'gad' 副の道具・'long' RPG など、ほかは道具の id そのもの
  _slotItem(c) {
    const p = this.p, G = p.inv.gear;
    const of = (id) => { const g = G.find(x => x.id === id); return g ? { id, n: g.n, lb: GEAR[id].name.replace(/（.*）/, '') } : null; };
    if (c === 'long') { const L = p.inv.long; if (!L || L === 'none' || !LONG[L]) return null; return { id: '@long', n: L === 'rpg' && p.inv.rpg ? p.inv.rpg.in + p.inv.rpg.n : null, lb: LONG[L].name.replace(/（.*）/, '') }; }
    // 兵科の道具。分隊長は双眼鏡も持つので 2 つになる: 同じ方向を選び直すたびに、もう片方を出す（方向は増やさない）。使い切った物は飛ばす
    if (c === 'tool') { const L = ['ammosmall', 'ammobig', 'medkit', 'repair', 'binoc'].map(of).filter(Boolean); return L.find(r => r.n > 0 && r.id !== this.gadSel) || L.find(r => r.id === this.gadSel) || L[0] || null; }
    if (c === 'gad') { for (const id of ['aidkit', 'atmine', 'c4', 'clay', 'apmine']) { const r = of(id); if (r) return r; } return null; }
    return c && GEAR[c] ? of(c) : null;
  }
  _slotIds(kind) { const st = this.app.settings; return (kind === 'nade' ? st.radNade : st.radGad) || []; }
  // 選んでいる物が持っていない物なら、並びの順で最初に持っている物（数が 0 でも）
  _fixSlots() {
    if (!this.S.war) return;
    for (const kind of ['nade', 'gad']) {
      const key = kind === 'nade' ? 'nadeSel' : 'gadSel', cur = this[key];
      const has = cur && (cur === '@long' ? this._slotItem('long') : this.p.inv.gear.some(g => g.id === cur));
      if (has) continue;
      let pick = null;
      for (const c of this._slotIds(kind)) { const it = this._slotItem(c); if (it) { pick = it.id; break; } }
      // 並びに入れていない物しか持っていない時
      if (!pick && kind === 'nade') { const g = this.p.inv.gear.find(x => GEAR[x.id].kind === 'nade'); pick = g ? g.id : null; }
      this[key] = pick;
    }
  }
  // 押した: 手に持っていれば銃に戻す。でなければ選んでいる物を持つ（数が 0 なら並びの次の物）
  _slotUse(kind) {
    const p = this.p; if (!p.alive) return;
    const held = p.ws.slot === 3 ? '@long' : p.ws.slot === 2 ? p.ws.gear : null;
    const isNade = (id) => id && id !== '@long' && GEAR[id] && GEAR[id].kind === 'nade';
    if (held && (kind === 'nade') === isNade(held) && held !== 'bandage') { this._act(kind, { a: 'switch', slot: p.ws.prev >= 0 && p.ws.prev < 2 ? p.ws.prev : 0 }); return; }
    let id = kind === 'nade' ? this.nadeSel : this.gadSel;
    // C4 は残りが 0 でも、貼った物があれば持てる（起爆装置）
    const nOf = (q) => q === '@long' ? 1 : q === 'c4' && myC4(this.S, p).length ? 1 : ((p.inv.gear.find(x => x.id === q) || { n: 0 }).n);
    if (!id || nOf(id) <= 0) { for (const c of this._slotIds(kind)) { const it = this._slotItem(c); if (it && (it.n == null || nOf(it.id) > 0)) { id = it.id; break; } } }
    if (!id || nOf(id) <= 0) return;
    if (kind === 'nade') this.nadeSel = id; else this.gadSel = id;
    this._act(kind, id === '@long' ? { a: 'long' } : { a: 'gear', id });
  }
  // 選ぶ円（上・右・下・左の決まった場所。持っていない所は空き・数が 0 は薄く）。選ぶと持つ
  _slotMenu(kind, pid, x, y) {
    const p = this.p; if (!p.alive) return;
    const items = this._slotIds(kind).map(c => {
      const it = this._slotItem(c); if (!it) return null;
      const det = it.id === 'c4' && it.n === 0 && myC4(this.S, p).length > 0;
      return { label: it.lb, icon: it.id === '@long' ? p.inv.long : it.id, sub: it.n == null ? '' : det ? '起爆' : '×' + it.n, disabled: it.n === 0 && !det, go: () => {
        if (kind === 'nade') this.nadeSel = it.id; else this.gadSel = it.id;
        if (it.id === '@long') { if (p.ws.slot !== 3) this._act(kind, { a: 'long' }); else this._nope(kind); } else this._act(kind, { a: 'gear', id: it.id });
      } };
    });
    if (!items.some(Boolean)) return;
    this.app.input.openRadial(kind, items, pid, x, y);
    if (this.app.input.radial) this.app.input.radial.title = kind === 'nade' ? '投げ物' : '道具';
  }
  // HUD のボタンの表示
  _slotView() {
    const p = this.p, held = p.ws.slot === 3 ? '@long' : p.ws.slot === 2 ? p.ws.gear : null, out = {};
    for (const kind of ['nade', 'gad']) {
      const id = kind === 'nade' ? this.nadeSel : this.gadSel;
      const it = id ? this._slotItem(id === '@long' ? 'long' : id) : null;
      const det = !!it && it.id === 'c4' && it.n === 0 && myC4(this.S, p).length > 0; // 残り 0 でも貼った C4 があれば押せる（起爆装置）
      out[kind] = it ? { icon: id === '@long' ? p.inv.long : it.id, lb: it.lb, n: it.n, dis: it.n === 0 && !det, on: held === id } : { lb: '', n: null, dis: true, on: false };
    }
    const b = p.inv.gear.find(x => x.id === 'bandage'), rt = b && b.n > 0 ? this._reviveTgt() : null;
    out.heal = { icon: rt ? 'revive' : 'bandage', lb: rt ? '起こす' : '包帯', n: b ? b.n : 0, dis: !b || b.n <= 0, on: held === 'bandage' || !!rt };
    return out;
  }
  // 「拾う」のボタン（キーボードの V）: そばにある物で中身が変わる。絵（_ctxView）と押した時の動作（_ctxUse）は、同じ選び方を通す。
  //  優先: 使っている箱をやめる・引きずっている人を離す → 倒れた味方を引きずる → 出血中の医療キット → 見ている自分の C4・地雷の回収（12-04 12:15）
  //   → 手に持っている銃の弾が 1 発もない時の補給 → 体力が減っている時の医療キット → 補給 → 落ちた弾倉 → 足もとの自分の C4・地雷
  _ctxPick() {
    const S = this.S, p = this.p; if (!S || !S.war || !p.alive || p.down) return null;
    if (p.act && p.act.kind === 'box') return { k: 'stop', act: { a: 'cancel' } };
    if (p.drag != null) return { k: 'drop', act: { a: 'op', k: 'person', id: p.drag, op: 'drag' } };
    const rt = this._reviveTgt(); if (rt) return { k: 'drag', act: { a: 'op', k: 'person', id: rt.id, op: 'drag' } };
    const kit = !p.act && kitNear(S, this.w, p), aid = kit && { k: p.bleed > 0 ? 'aidb' : 'aid', act: { a: 'usebox', k: 'aid', id: kit.id } };
    if (aid && p.bleed > 0) return aid;
    const dep = depNear(S, p), take = dep && { k: 'dep', act: { a: 'pickdep' } };
    if (take) { let d = Math.atan2(dep.o.x - p.x, dep.o.z - p.z) - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 0.6 && this.pitch < -0.25) return take; }
    const box = !p.act && supplyNear(S, this.w, p), sup = box && { k: 'supply', act: { a: 'usebox', k: 'supply', id: box.id } };
    if (sup && ammoCount(curWeapon(p) || p.inv.w[0]).every(n => !n)) return sup;
    if (aid) return aid;
    if (sup) return sup;
    if (magNear(S, p)) return { k: 'pick', act: { a: 'pickmag' } };
    return take || null;
  }
  _ctxUse(b) { const c = this._ctxPick(); if (c) this._act(b, c.act, () => { const q = this._ctxPick(); return !!q && q.act.a === c.act.a && q.act.id === c.act.id; }); }
  // テイクダウンできる相手が目の前にいるか（近接のボタンの絵と色を変える）。重くないよう 0.1 秒ごとに調べる
  _takeHint() {
    const S = this.S, p = this.p;
    if (!S || !S.war || !p || !p.alive || p.down || p.veh) return false;
    if (this._tkT != null && this.time - this._tkT < 0.1) return this._tk;
    this._tkT = this.time; this._tk = !!meleeTakeable(S, this.w, p);
    return this._tk;
  }
  _ctxView() { const c = this._ctxPick(); return c ? c.k : null; }
  // 起こせる倒れた味方（大規模戦）: 自分が立っていて、1.8m 以内（横たわった胴の点から。エンジンは 1.9m まで届く）の倒れた味方のうち、近くて前にいる人
  _reviveTgt() {
    const S = this.S, p = this.p;
    if (!S || !S.war || !p || !p.alive || p.down || (p.act && p.act.k !== 'revive')) return null;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let best = null, bs = 1e9;
    for (const b of S.actors) {
      if (b === p || !b.alive || !b.down || b.team !== p.team) continue;
      const tp = personPoint(S, b), dx = tp[0] - p.x, dz = tp[2] - p.z, d = Math.hypot(dx, dz);
      if (d > 1.8) continue;
      if (Math.abs(b.y - p.y) > 0.7) { const up = chestRise(S, this.w, b, tp); if (!up || Math.abs(b.y + up - p.y) > 0.7) continue; } // 坂の上の側へ倒れた人（interact.js の reachOK と同じ）
      const sc = d - 0.6 * (dx * fx + dz * fz) / (d || 1);
      if (sc < bs) { bs = sc; best = b; }
    }
    return best;
  }
  // ---- ドローン（対戦の攻撃側）
  _droneToggle() {
    if (this.droneId != null) { this.droneId = null; this.au.sfx('ui_back'); return; }
    // 自分のドローンがまだ動いていれば乗り移る（なければ新しく出す）
    const mine = this.S.actors.find(d => d.isDrone && d.owner === this.p.id && d.alive);
    if (mine) { this.droneId = mine.id; this.dyaw = mine.yaw; this.dpitch = 0; this.au.sfx('drone', null); return; }
    this.acts.push({ a: 'drone' });
  }
  // 監視カメラ（対戦の防衛側）: 押すたびに次のカメラ、最後の次（か長押し・移動）で戻る
  _camNext() {
    const S = this.S, m = S.m || {}, p = this.p;
    if (!S.pvp || m.kind === 'tdm' || p.team !== m.def || !p.alive || p.down || !S.cams || !S.cams.length) return;
    const n = S.cams.length;
    let i = this.camView == null ? (this._camLast ?? -1) : this.camView;
    for (let q = 0; q < n; q++) { i++; if (i >= n) { if (this.camView != null) return this._camExit(); i = 0; } if (S.cams[i].ok) break; if (q === n - 1) i = -1; }
    if (i < 0 || !S.cams[i] || !S.cams[i].ok) { this.hud.showBanner('使えるカメラがない', 1200); this.au.ui('deny'); return; }
    const K = mapCams(this.w, this.def)[i];
    this.camView = i; this._camLast = i; this.camYaw = K.yaw0; this.camPitch = K.pitch0;
    this.droneId = null; this.adsOn = false;
    this.acts.push({ a: 'camuse', i });
    this.au.sfx('drone', null, { vol: 0.4 });
  }
  _camExit() { if (this.camView == null) return; this.camView = null; this.acts.push({ a: 'camuse', i: -1 }); this.au.sfx('ui_back'); }
  // 出現地点（対戦の攻撃側・準備中）: 押すたびに次の地点
  _zoneNext() {
    const S = this.S, m = S.m || {};
    if (!S.pvp || m.kind === 'tdm' || this.p.team !== m.att || (m.phase !== 'pre' && m.phase !== 'prep')) return;
    const zs = attackZones(this.w, this.def);
    if (zs.length < 2) return;
    const z = ((this.p.zone ?? 0) + 1) % zs.length;
    this.p.zone = z;
    this.acts.push({ a: 'zone', z });
    this.au.ui('tap');
    this.hud.showBanner('出現地点: ' + zs[z].name, 1200);
  }
  _droneCmd(inp) {
    const d = this.S.byId[this.droneId];
    if (!d) return {}; // ゲスト: まだ写しに来ていない
    if (!d.alive) { this.droneId = null; return {}; }
    return { mx: inp.mx, mz: inp.mz, yaw: this.dyaw ?? d.yaw, pitch: this.dpitch ?? 0, fire: inp.fire, jump: inp.hold.has('vault') };
  }

  // ---- 出来事 → 音・効果・HUD
  _events(ev) {
    const S = this.S, p = this.p, hud = this.hud, fx = this.fx, au = this.au;
    const me = p.id;
    const war = !!(S && S.war && this.w && this.w.waterAt);
    for (const e of ev) {
      if (this.net && this.net.role!=='host' && e.id===me && ['vehIn','vehOut','vehSeat'].includes(e.e)) this._rideReset();
      // 水の上に置いた・落ちた（12-11 05:19）: 建てた物・弾薬箱・集合地点・車の着地・倒れた人 → しぶきと波紋
      if (war) {
        if (e.e === 'barset' || (e.e === 'ammoBox' && e.k === 'place') || (e.e === 'rally' && e.k === 'place')) this._waterFx(e.x, e.y - 0.3, e.z, 0.6, true);
        else if (e.e === 'vehLand' && e.k > 2) this._waterFx(e.x, e.y, e.z, Math.min(2, 0.6 + e.k * 0.12), true);
        else if (e.e === 'down' || e.e === 'kill') { const v = S.byId[e.id]; if (v && !v.isDrone && !v.veh) this._waterFx(v.x, v.y, v.z, 0.7, true); }
        else if (e.e === 'fall' && e.x != null) this._waterFx(e.x, e.y, e.z, Math.min(1.2, 0.35 + 0.25 * (e.h || 0)), (e.h || 0) > 0.6);
        else if (e.e === 'drop' && e.k === 'land') this._waterFx(e.x, e.y, e.z, 1.4, true);
      }
      switch (e.e) {
        case 'shot': {
          const a = S.byId[e.id]; if (!a) break;
          // 銃座の機関銃（12-04）: 銃口の光は銃の先、音は 12.7mm
          if (e.mount) {
            const far = Math.hypot(e.x - this.cam.x, e.z - this.cam.z);
            // 戦車の主砲: 大きな光と煙・砲口の前の土ぼこり、乗っている人は大きく揺れる。遠くまで聞こえる
            if (e.main) {
              if (far < 900) { fx.muzzle(e.x, e.y, e.z, e.dx, e.dy, e.dz, 5, false); for (let k = 0; k < 5; k++) fx.smoke(e.x + e.dx * (0.6 + k * 0.7), e.y + e.dy * (0.6 + k * 0.7), e.z + e.dz * (0.6 + k * 0.7), 0.9 + k * 0.25, [0.7, 0.68, 0.64], 0.35, 2.2); }
              if (far < 2000) au.gun(e.wid, a === p ? null : [e.x, e.y, e.z], { local: a === p, n: e.n });
              if (a === p || (p.veh && a.veh && p.veh.id === a.veh.id)) this.shake = Math.max(this.shake, 0.55);
              else this.shake = Math.max(this.shake, 0.3 * Math.max(0, 1 - far / 40));
              break;
            }
            if (far < 300) fx.muzzle(e.x, e.y, e.z, e.dx, e.dy, e.dz, 1.6, false);
            if (far < 900) au.gun(e.wid, a === p ? null : [e.x, e.y, e.z], { local: a === p, n: e.n });
            if (a === p) this.shake = Math.max(this.shake, 0.14);
            this._heatUp(a === p ? 0.12 : 0.35 * Math.max(0, 1 - far / 60));
            break;
          }
          const W = WEAPONS[e.wid];
          let mz;
          if (a === p && this.vm.on) { mz = this.vm.out.muzzle; fx.muzzle(mz[0], mz[1], mz[2], this.vm.out.fwd[0], this.vm.out.fwd[1], this.vm.out.fwd[2], W.cat === 'pistol' ? 0.7 : 1, e.supp); const ej = this.vm.out.eject, r = this.vm.out.right; if (W.cat !== 'shotgun' && !W.revolver && !W.bolt) fx.shell(ej[0], ej[1], ej[2], -r[0] * 1.6 + this.vm.out.up[0], 1.4, -r[2] * 1.6 + this.vm.out.up[2], W.cal === '762x51' || W.cal === '762x39'); }
          // 遠い人（250m より先）の銃口の光は見えないので、銃の形を探さず、光も出さない（11-26: 大人数の撃ち合いで重かった）
          else if (Math.hypot(a.x - this.cam.x, a.z - this.cam.z) > 250) mz = [e.x, e.y + 1.4, e.z];
          else { const g = this._gunFrame(a); if (g) { const L = gunModel(e.wid, (curWeapon(a) || {}).att || {}); const ml = L ? L.len : 0.4; mz = [g.p[0] + g.f[0] * ml, g.p[1] + g.f[1] * ml, g.p[2] + g.f[2] * ml]; fx.muzzle(mz[0], mz[1], mz[2], g.f[0], g.f[1], g.f[2], 1, e.supp); } else mz = [e.x, e.y + 1.4, e.z]; }
          // 大規模戦: 遠い銃声（700m より先）は鳴らさず、遠くの銃声は 0.25 秒に 10 発まで（大人数で音が詰まらないように）
          let hear = true;
          if (S.war && a !== p) { const dd = Math.hypot(a.x - this.cam.x, a.z - this.cam.z); if (dd > 700) { hear = false; if (dd < 1800 && !e.supp) this._farShot(e.wid, mz); } else if (dd > 60) { if (this.time - (this._gunW || 0) > 0.25) { this._gunW = this.time; this._gunN = 0; } hear = ++this._gunN <= 10; } }
          if (hear) au.gun(e.wid, a === p ? null : mz, { supp: e.supp, local: a === p, n: e.n });
          { const d = a === p ? 0 : Math.hypot(a.x - this.cam.x, a.z - this.cam.z); this._heatUp(a === p ? 0.1 : (e.supp ? 0.12 : 0.3) * Math.max(0, 1 - d / 45)); }
          break;
        }
        case 'imp': if (!e.exit) { fx.impact(e.x, e.y, e.z, e.nx, e.ny, e.nz, e.m); if (Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 25) au.sfx(impSound(e.m), [e.x, e.y, e.z], { vol: 0.5 }); } else fx.impact(e.x, e.y, e.z, e.nx, e.ny, e.nz, e.m); break;
        case 'blood': {
          fx.bloodHit(e.x, e.y, e.z, e.dx, e.dy, e.dz, e.n);
          // 後ろの壁や床に血の跡
          const hs = raycast(this.w, e.x, e.y, e.z, e.dx, e.dy - 0.3, e.dz, 2.2, S.doors, { out: [], seenProp: new Set(), seenDoor: new Set() });
          const h = hs.find(q => q.kind !== 'prop' || true);
          if (h) fx.bloodSplat(e.x + e.dx * h.t0, e.y + (e.dy - 0.3) * h.t0, e.z + e.dz * h.t0, h.nx || 0, h.ny || 0, h.nz || 0, 0.12 + 0.06 * e.n);
          break;
        }
        case 'prot': if (e.by === me) { hud.hit('guard'); au.ui('hitArmor'); } break; // 守られている相手（war/base.js）に当てた: 傷は入らない
        case 'hit': {
          const a = S.byId[e.id];
          // 当たりの印
          if (e.by === me && e.id !== me) { hud.hit(e.blocked ? 'armor' : e.hs || e.part === 'head' ? 'head' : ''); au.ui(e.blocked ? 'hitArmor' : 'hit'); }
          if (S.war && S.m.mode === 'range' && e.by === me && e.id !== me) {
            const PART = { head: '頭', neck: '首', chest: '胴', stomach: '腹', arm: '腕', leg: '脚' };
            this.rangeHit = { part: PART[e.part] || e.part, d: Math.round(e.d), m: Math.round(Math.hypot(e.x - p.x, e.y - p.y - 1.5, e.z - p.z)), t: this.time };
            hud.feed(`<b class="ally">${this.rangeHit.part}</b> ${this.rangeHit.d} ダメージ · ${this.rangeHit.m}m`, 'mine');
          }
          if (e.id === me) {
            const src = S.byId[e.by];
            if (src) hud.damageFrom(Math.atan2(src.x - p.x, src.z - p.z));
            this.dmgK = Math.min(1, this.dmgK + (e.d || 10) / 40); this.shake = Math.min(1, this.shake + (e.d || 10) / 60); this._heatUp(0.5);
            au.sfx(e.blocked ? 'plateHit' : 'fleshHit', null, { vol: 0.9 });
          } else if (a && Math.hypot(a.x - this.cam.x, a.z - this.cam.z) < 30) au.sfx(e.blocked ? 'plateHit' : 'fleshHit', [e.x, e.y, e.z], { vol: 0.5 });
          break;
        }
        // 近接: 振る音、当たった物の音（体・バリケードはそれぞれの出来事で）
        // 振る音（近接武器は重いほど低く長い風切り）
        case 'melee': { const a = S.byId[e.id], M = e.k && MELEE_W[e.k]; au.sfx('throw', e.id === me || !a ? null : [a.x, a.y + 1.3, a.z], { vol: e.id === me ? 0.75 : 0.55, rate: M ? (M.cut === 'heavy' ? 0.72 : M.cut === 'chop' ? 0.95 : M.cut === 'slash' ? 1.12 : 1.35) : 1.3 }); break; }
        // C4: 起爆の音・切り替えの音
        // 投げるは射撃のボタン・起爆は構えのボタン（11-26）。貼っていない時の起爆は音だけ（文字は出さない。11-27 04:13: いらない文字を消す）
        case 'c4': if (e.id === me) { if (e.k === 'gone' && e.why === 'base') { hud.feed('敵の本陣の近くには置けない', 'warn'); au.ui('deny'); } else if (e.k === 'det') au.sfx('beep', null, { vol: 0.8, rate: 1.4 }); else if (e.k === 'none') { au.sfx('dry', null, { vol: 0.5 }); this._nope('ads'); } } break;
        case 'mine': if (e.k === 'place') { if (S.byId[e.by]) this.av.minePose.set(S.byId[e.by], {kind:e.kind, t:S.t}); if (e.x != null) this._waterFx(e.x, e.y ?? 0, e.z, 0.3, true); if (e.by === me) au.sfx('cuffs', null, { vol: 0.5, rate: 0.8 }); } break;
        case 'stick': { au.sfx('nadeBounce', [e.x, e.y, e.z], { vol: 0.6, rate: 0.7 }); break; }
        // 大ハンマー: 振る音・当たった音と粉（壁は面の色の欠片）
        case 'swing': { const a = S.byId[e.id]; if (a) au.sfx('air', a === p ? null : [a.x, a.y + 1.4, a.z], { vol: 0.7, rate: 0.55 }); break; }
        case 'hammer': {
          if (e.k === 'wall' && e.x != null) { au.sfx(impSound(e.m), [e.x, e.y, e.z], { vol: 1, rate: 0.8 }); au.sfx('barricade', [e.x, e.y, e.z], { vol: 0.5, rate: 1.3 }); if (fx.impact) for (let i = 0; i < 2; i++) fx.impact(e.x, e.y, e.z, e.nx || 0, e.ny || 0, e.nz || 0, e.m); }
          else if (e.k === 'body' && e.x != null) au.sfx('fleshHit', [e.x, e.y, e.z], { vol: 1, rate: 0.7 });
          if (e.id === me && e.k !== 'air') this.shake = Math.min(1, this.shake + 0.35);
          break;
        }
        // 近接武器が人に当たった（12-04 16:38）: 肉の音・血・当てた側の手応え（後ろからの一撃は重く）
        // テイクダウン（takedown.js）: 組みつく音（装備の擦れ・息）・決まった音・止められた
        case 'tk': {
          const pos = e.x != null && e.id !== me && e.tgt !== me ? [e.x, e.y, e.z] : null;
          if (e.ph === 'start') { au.sfx('act', pos, { vol: 0.9, rate: 0.7 }); au.sfx('throw', pos, { vol: 0.5, rate: 0.6 }); if (e.id === me || e.tgt === me) this.shake = Math.min(1, this.shake + 0.25); }
          else if (e.ph === 'hit') { au.sfx('fleshHit', pos, { vol: 1, rate: 0.75 }); if (e.id === me) this.shake = Math.min(1, this.shake + 0.3); }
          else if (e.ph === 'cancel') { if (e.id === me) hud.feed('テイクダウンを止められた', 'warn'); else if (e.tgt === me) hud.feed('組みつきから逃れた', 'ok'); }
          break;
        }
        case 'meleehit': if (e.k === 'parry' && e.x != null) { au.sfx('impMetal', e.id === me || e.tgt === me ? null : [e.x, e.y, e.z], { vol: 1, rate: 1.3 }); fx.impact && fx.impact(e.x, e.y, e.z, 0, 1, 0, 6); if (e.id === me || e.tgt === me) { this.shake = Math.min(1, this.shake + 0.35); hud.feed('弾き合った', 'warn'); } break; }
        if ((e.k === 'body' || e.k === 'take') && e.x != null && e.c) { au.sfx('fleshHit', e.id === me ? null : [e.x, e.y, e.z], { vol: e.k === 'take' ? 1 : 0.85, rate: e.c === 'heavy' || e.c === 'chop' ? 0.8 : 1.05 }); const t = S.byId[e.tgt]; if (t && fx.bloodHit) fx.bloodHit(e.x, e.y, e.z, e.x - (S.byId[e.id] || t).x, 0, e.z - (S.byId[e.id] || t).z, e.k === 'take' ? 3 : 2); if (e.id === me) this.shake = Math.min(1, this.shake + (e.k === 'take' ? 0.5 : 0.3)); break; }
        if ((e.k === 'wall' || e.k === 'door') && e.x != null) { au.sfx(impSound(e.m), [e.x, e.y, e.z], { vol: 1 }); fx.impact && fx.impact(e.x, e.y, e.z, 0, 0, 0, e.m); } if (e.id === me && e.k !== 'air') this.shake = Math.min(1, this.shake + 0.3); break;
        case 'whiz': if (e.id === me && S.war) { this._heatUp(0.12 + 0.25 * e.k); if (this.time - (this._whizAt || 0) > 0.045) { this._whizAt = this.time; au.sfx(e.p > 1.8 ? 'crackBig' : e.sonic ? 'whiz' : 'zip', [e.x, e.y, e.z], { vol: 0.45 + 0.5 * e.k, rate: 0.9 + Math.random() * 0.2 }); } } else if (e.id === me) { this._heatUp(0.35); this.suppK = Math.min(1, this.suppK + e.k * 0.5); au.sfx('whiz', null, { vol: 0.4 + e.k * 0.5, rate: 0.9 + Math.random() * 0.2 }); } break;
        case 'kill': {
          const v = S.byId[e.id], k = S.byId[e.by];
          if (v && !v.isDrone) hud.feed(feedKill(k, v, e, p), k === p ? 'mine' : '');
          // 倒した印（赤）: 大規模戦では自分がダウンさせた相手には、ダウンの時に出す（あとで失血で死んだときに急に出さない）
          if (e.by === me && e.id !== me && !(this._downBy && this._downBy.get(e.id) > this.time - 120)) hud.hit('kill');
          if (this._downBy) this._downBy.delete(e.id);
          // 自分: 誰に何で倒されたか（12-05 12:22「自滅じゃないのに kia になることがある」）は、画面の下に短く出す（_killedBy。ダウンの時も同じ）
          if (v === p) { this._onDeath(); if (S.war) this._killedBy(e); }
          if (v && v.kind === 'swat' && v !== p && !S.pvp) this._say(this._anyOfficer(v), 'swat_mandown');
          if (v && v.kind === 'sus' && k && k.kind === 'swat' && !S.pvp) this._say(k === p ? this._anyOfficer() : k, 'swat_susdown');
          break;
        }
        case 'down': {
          const v = S.byId[e.id];
          if (v === p && !S.war) { hud.showBanner(S.pvp ? 'ダウン — 救助待ち' : '行動不能', 3000, 'bad'); } // 大規模戦は倒れた時の案内（残り時間）だけ
          if (v && S.pvp) hud.feed(`${nm(S.byId[e.by])} が ${nm(v)} を倒した（ダウン）`);
          if (S.war && e.by === me && e.id !== me) { hud.hit('kill'); (this._downBy = this._downBy || new Map()).set(e.id, this.time); }
          if (S.war && v === p) this._killedBy(e);
          break;
        }
        case 'cuffed': { const v = S.byId[e.id]; hud.feed(`${v.kind === 'sus' ? '容疑者' : '市民'}を拘束（${nm(S.byId[e.by])}）`, 'ok'); au.sfx('cuffs', [v.x, v.y + 0.8, v.z]); if (e.by !== me) this._say(S.byId[e.by], v.kind === 'sus' ? 'swat_cuffsus' : 'swat_cuffciv'); break; }
        case 'report': { const v = S.byId[e.id]; hud.feed(`TOCへ報告: ${v.kind === 'sus' ? '容疑者' : v.kind === 'civ' ? '市民' : '隊員'}（${e.st === 'dead' ? '死亡' : e.st === 'down' ? '行動不能' : '拘束'}）`, 'ok'); this._say(null, 'toc_copy', false, 'TOC'); break; }
        case 'evidence': hud.feed('証拠を回収', 'ok'); au.ui('pickup'); break;
        case 'bombdone': hud.feed('爆弾を解除', 'ok'); au.ui('ok'); this._say(null, 'toc_bomb', false, 'TOC'); break;
        case 'soft': hud.showBanner('主目的 達成<br><small>メニューから作戦終了、または続行</small>', 4500, 'ok'); au.ui('ok'); this._say(null, 'toc_soft', false, 'TOC'); break;
        case 'glass': {
          // 窓は1枚ぜんぶ割れる（マスごとに破片、音は1つ）
          const ks = e.ks && e.ks.length ? e.ks : [e.k], W = this.w.W, WD = this.w.W * this.w.D;
          for (const k of ks) { const i = k % W, j = Math.floor((k % WD) / W), L = Math.floor(k / WD); fx.glassBreak((i + 0.5) * CS, L * LH + 0.7, (j + 0.5) * CS); }
          { const k = e.k, i = k % W, j = Math.floor((k % WD) / W), L = Math.floor(k / WD); au.sfx('glass', [(i + 0.5) * CS, L * LH + 1.2, (j + 0.5) * CS], { vol: ks.length > 1 ? 1 : 0.85 }); }
          this.r.rebuildCells(ks, S); break;
        }
        case 'block': { const k = e.k, i = k % this.w.W, j = Math.floor((k % (this.w.W * this.w.D)) / this.w.W), L = Math.floor(k / (this.w.W * this.w.D)); fx.debris((i + 0.5) * CS, L * LH + e.q * 0.7 + 0.35, (j + 0.5) * CS, e.m === M.BRICK ? [0.45, 0.25, 0.2] : e.m === M.WOOD ? [0.5, 0.38, 0.25] : [0.82, 0.8, 0.76]); this._rebuild = this._rebuild || new Set(); this._rebuild.add(k); au.sfx('wallBreak', [(i + 0.5) * CS, L * LH + 1, (j + 0.5) * CS]); break; }
        case 'reinf': this._rebuild = this._rebuild || new Set(); this._rebuild.add(e.k); au.sfx('reinforce', null); break;
        case 'door': {
          const d = this.w.doors[e.d]; const pos = [d.cx, d.L * LH + 1, d.cz];
          const snd = { open: 'doorOpen', peek: 'doorOpen', close: 'doorClose', kickopen: 'doorKick', kickfail: 'doorKickFail', ram: 'doorRam', breach: 'doorBreach', locked: 'doorLocked', wedged: 'doorLocked', barred: 'doorLocked', unlock: 'lockPick', wedge: 'wedge', unwedge: 'wedge' }[e.k];
          if (snd) au.sfx(snd, pos);
          if (e.k === 'kickopen' || e.k === 'ram' || e.k === 'breach') { for (let i = 0; i < 3; i++) fx.smoke(d.cx, d.L * LH + 0.4, d.cz, 0.4, [0.7, 0.68, 0.64], 0.35, 1.5); }
          if (e.id === me && (e.k === 'locked' || e.k === 'wedged')) hud.showBanner(e.k === 'locked' ? '鍵がかかっている' : 'ウェッジで開かない', 1500);
          if (e.k === 'locked' && e.id !== me && S.byId[e.id] && S.byId[e.id].kind === 'swat') this._say(S.byId[e.id], 'swat_locked');
          break;
        }
        case 'deny': if (e.id === me) { const why = { swim: '泳いでいる間は使えない', locked: '鍵がかかっている', wedged: 'ウェッジで開かない', barred: 'バリケード', nogear: '残数なし', fullhp: '体力が満タン', nodet: '起爆対象なし', open: '開いている', broken: '破損', needdoor: '閉じた扉を見て使う', nolong: '特殊装備なし', noammo: '弾がない',  blocked: '間に物・人があって届かない', prepout: '準備中は建物の外に出られない', depspace: '前に置く場所がない', depfloor: '平らな床にしか置けない', depperson: '前に人がいる', depair: '立ってから置く' }[e.why]; if (why && !S.war) hud.showBanner(why, 1400); if (e.why === 'base') hud.feed('敵の本陣の近くには置けない', 'warn'); au.ui('deny'); } break; // 大規模戦は音だけ（11-27: いらない文字を消す）。敵の本陣のまわりだけは、地図を見ないと分からないので理由を出す
        case 'nade': { if (e.type === 'frag' || e.type === 'impact') break; if (e.type === 'smoke') { for (let i = 0; i < 6; i++) fx.smoke(e.x, e.y + 0.5, e.z, 0.9, [0.62, 0.63, 0.64], 0.6, 3); au.sfx('gasPop', [e.x, e.y, e.z], { rate: 0.8 }); break; } if (e.type === 'cs') { for (let i = 0; i < 8; i++) fx.smoke(e.x, e.y + 0.4, e.z, 1.2, [0.85, 0.85, 0.8], 0.5, 6); au.sfx('gasPop', [e.x, e.y, e.z]); } else { fx.explosion(e.x, e.y, e.z, 3, e.type === 'flash' ? 'flash' : 'stinger'); au.sfx(e.type === 'flash' ? 'flashbang' : 'stinger', [e.x, e.y, e.z]); } const d = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); this.shake = Math.max(this.shake, Math.max(0, 1 - d / 10) * 0.6); break; }
        // 建物が崩れた（大規模戦）: オンラインの参加側は自分の世界でも崩す。土ぼこり・がれき・低いとどろき・近いと揺れる
        case 'collapse': {
          let ks = e.ks || [];
          if (this.w && this.w.war) { const bd = (this.w.blds || []).find(q => q.id === e.bld); if (bd && !bd.down) ks = collapseBld(this.w, bd); }
          this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks);
          const n = Math.min(14, Math.max(6, Math.round((e.w * e.d) / 10)));
          for (let i = 0; i < n; i++) { const x = e.x + (Math.random() - 0.5) * e.w, z = e.z + (Math.random() - 0.5) * e.d; fx.debris(x, e.y + 0.5 + Math.random() * 3, z, [0.55, 0.5, 0.45]); for (let q = 0; q < 2; q++) fx.smoke(x, e.y + 1 + Math.random() * 3, z, 2.2, [0.62, 0.58, 0.52], 0.55, 6); }
          au.boom([e.x, e.y + 2, e.z], { size: 1.3 }); au.sfx('wallBreak', [e.x, e.y + 1, e.z], { vol: 1, rate: 0.6 });
          const d = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); this.shake = Math.max(this.shake, Math.max(0, 1 - d / 40) * 0.8);
          break;
        }
        // 大規模戦の窓ガラスが割れた（オンラインの参加側は、自分の世界でも同じ板を割る）
        // 乗り物の窓（12-04 03:41）: ひびが入る音、割れたらガラスが散る
        case 'vglass': {
          // 当たった所のひび（つないだ相手の画面でも同じ所に。自分が動かしている試合では同じ物なので重ならない）
          if (e.u != null && !e.broke && S.veh) { const v = S.veh.find(q => q.id === e.v); if (v) addCrack(v, e.i, e.u, e.w, e.s); }
          if (Math.hypot(e.x - this.cam.x, e.z - this.cam.z) > 160) break;
          if (e.broke) { if (fx.glassBreak) fx.glassBreak(e.x, e.y - 0.3, e.z); au.sfx('glass', [e.x, e.y, e.z], { vol: 0.8, rate: 1.1 }); }
          else au.sfx('glass', [e.x, e.y, e.z], { vol: 0.18 + 0.06 * e.k, rate: 1.6 });
          break;
        }
        // 乗り物に倒された物（柵・手すり・木箱・街灯など。12-04 03:43）
        case 'wbreak': {
          let ks = e.ks || [];
          if (this.w && this.w.war) { const gb = this.w.boxes[e.id]; if (gb && gb.alive) ks = knockBox(this.w, gb); }
          this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks);
          const metal = e.mat === M.METAL || e.mat === M.FENCE, col = metal ? [0.42, 0.43, 0.44] : e.kind === 'hedge' ? [0.2, 0.3, 0.14] : [0.42, 0.33, 0.22];
          if (fx.debris) for (let i = 0; i < 3; i++) fx.debris(e.cx + (Math.random() - 0.5) * 1.2, e.cy + (Math.random() - 0.5) * 0.6, e.cz + (Math.random() - 0.5) * 1.2, col);
          au.sfx(metal ? 'vehCrash' : 'barricade', [e.x, e.y, e.z], { vol: 0.8, rate: metal ? 1.25 : 1.05 });
          break;
        }
        // 乗り物が倒した木・円柱（12-04 15:19）: 葉と木くず・幹の折れる音。オンラインの参加側は同じ木をここで倒す
        case 'tbreak': {
          let ks = e.ks || [];
          if (this.w && this.w.war) { const c = this.w.cyls[e.id]; if (c && c.alive) ks = e.kind === 'pole' && c.pole ? fellPole(this.w, c, e.dx, e.dz) : knockCyl(this.w, c, e.dx, e.dz); }
          // 電柱: 根もとから倒れていく（render/fallen.js）
          if (e.kind === 'pole' && this.wfall) this.wfall.animate(e.id, e.w0 || 0.6);
          // 電柱も 'tree'（地面と木の側の形を作り直す）: 張った電線はそちらの形にあり、箱だけ作り直すと、柱が消えたあとも前の電線が
          //  柱のあった高さへ宙に伸びたまま残っていた（12-05 00:11「謎の空まで続く棒みたいなのある」）
          this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks, e.tree || e.kind === 'pole' ? 'tree' : undefined);
          if (fx.debris) { const n = e.tree ? 6 : 3; for (let i = 0; i < n; i++) fx.debris(e.x + (Math.random() - 0.5) * 1.6, e.y + Math.random() * (e.tree ? 3 : 0.8), e.z + (Math.random() - 0.5) * 1.6, e.tree && i % 2 ? [0.2, 0.32, 0.14] : [0.4, 0.3, 0.2]); }
          au.sfx(e.kind === 'barrel' ? 'impMetal' : 'barricade', [e.x, e.y, e.z], { vol: e.tree ? 1 : 0.7, rate: e.tree ? 0.62 : 1 });
          break;
        }
        // 戦車がつぶした車
        case 'wcrush': {
          let ks = e.ks || [];
          if (this.w && this.w.war) { const b = this.w.boxes[e.id]; if (b && b.alive) ks = crushCar(this.w, b); }
          this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks);
          if (fx.debris) for (let i = 0; i < 5; i++) fx.debris(e.x + (Math.random() - 0.5) * 2, e.y, e.z + (Math.random() - 0.5) * 2, [0.35, 0.35, 0.36]);
          au.sfx('vehCrash', [e.x, e.y, e.z], { vol: 1, rate: 0.8 });
          break;
        }
        case 'wglass': {
          let ks = e.ks || [];
          if (this.w && this.w.war) { const gb = this.w.boxes[e.id]; if (gb && gb.alive && gb.kind === 'glass') ks = breakPane(this.w, gb); }
          this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks, 'glass');
          if (fx.glassBreak) fx.glassBreak(e.cx ?? e.x, (e.cy ?? e.y) - 0.6, e.cz ?? e.z);
          au.sfx('glass', [e.x, e.y, e.z], { vol: 0.85 });
          break;
        }
        case 'carve': {
          // オンラインの参加側（エンジンを回していない）: 自分の世界にも同じ穴を開ける
          let ks = e.ks || [];
          if (this.w && this.w.war && (this.w._carveN || 0) < (e.cn || 0)) { ks = carve(this.w, e.x, e.y, e.z, e.r || 1.3, e.o || (e.ham ? { force: true, w: 1.1, h: 1.3, floor: 1.1 } : {})); this.w._carveN = e.cn; }
          this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks); const mat = [0.36, 0.31, 0.26]; if (fx.debris) for (let i = 0; i < (e.ham || e.shot ? 1 : 3); i++) fx.debris(e.x + (Math.random() - 0.5) * (e.shot ? 0.5 : 1.2), e.y + (Math.random() - 0.5) * (e.shot ? 0.4 : 1.0), e.z + (Math.random() - 0.5) * (e.shot ? 0.5 : 1.2), mat); au.sfx(e.shot ? 'wallBreak' : 'barricade', [e.x, e.y, e.z], { vol: e.shot ? 0.7 : 1, rate: e.shot ? 1.1 : 0.7 }); break; }
        // 乗り物（12-04）
        case 'vehIn': { const v = vehById(S, e.v); au.sfx(v && (VEH[v.type].tank || VEH[v.type].apc) ? 'vehHatch' : 'vehDoor', [e.x, e.y, e.z], { vol: 0.75, i: 0 }); if (e.id === me && v) { const s = VEH[v.type].seats[e.seat]; this.yaw = v.yaw + (s ? s.yaw : 0); this.pitch = -0.05; this._lookAt = this.time; } break; }
        case 'vehOut': { const v = vehById(S, e.v); au.sfx(v && (VEH[v.type].tank || VEH[v.type].apc) ? 'vehHatch' : 'vehDoor', [e.x, e.y, e.z], { vol: 0.75, i: 1 }); } if (e.id === me) this.pitch = 0; break;
        // 戦車: 弾の切り替え（込め直しが始まる）・込め終わり
        case 'vehAmmo': if (e.id === me) { au.sfx('fmode', null, { vol: 0.6 }); hud.showBanner(e.mode === 'ap' ? '徹甲 APFSDS' : e.mode === 'he' ? '榴弾 HE' : '同軸 機関銃', 800); } break;
        case 'mainReady': if (e.id === me) au.sfx('fmode', null, { vol: 0.4, rate: 0.7 }); break;
        case 'vehSeat': if (e.id === me) { au.ui('tap'); const v = vehById(S, e.v); if (v) { const s = VEH[v.type].seats[e.seat]; this.yaw = v.yaw + (s ? s.yaw : 0); this.pitch = -0.05; } } break;
        case 'vehHit': case 'vehLand': {
          const k = Math.max(0, Math.min(1, (e.k - 2) / 10)), dC = Math.hypot(e.x - this.cam.x, e.z - this.cam.z);
          if (dC < 150 && e.k > 2) au.sfx('vehCrash', [e.x, e.y, e.z], { vol: (e.e === 'vehLand' ? 0.15 : 0.25) + 0.7 * k, rate: 1.08 - 0.22 * k });
          // 火花・ほこり・破片（当たり方と材質で。12-11 00:15）
          if (e.e === 'vehHit' && e.mat != null && e.mat >= 0 && dC < 220) { fx.vehImpact(e.x, e.y, e.z, e.nx || 0, e.nz || 0, e.tx || 0, e.tz || 0, e.k, e.s || 0, e.mat, e.kind); if ((e.s || 0) > 3) this._scrapeSnd(e, dC); }
          if (p.veh && p.veh.id === e.v) this.shake = Math.max(this.shake, 0.25 + 0.6 * k); break; }
        // 壁・物をこすって進む（0.07 秒ごと）: 火花・ほこりと、こする音（鉄はきしむ高い音・コンクリートは擦れる低い音）
        // 泳ぐ（12-11 05:19・05:22）: ひとかきの音（速さ・水面か水の中かで種類と大きさが変わる）としぶき・波紋。潜る・水面へ出る・あえぐ
        case 'swim': {
          const dC = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); if (dC > 75) break;
          const mine = e.id === me, pos = mine ? null : [e.x, e.y, e.z];
          if (e.k === 'stroke') {
            const s = Math.min(1.6, e.s || 0);
            if (e.under) { au.sfx('swimUnder', pos, { vol: (0.18 + 0.35 * Math.min(1, s)) * (mine ? 0.9 : 0.55), rate: 0.9 + 0.15 * s }); if ((e.d || 0) < 1.1 && fx.ripple) fx.ripple(e.x, e.y, e.z, 0.3, 1); }
            else {
              au.sfx(e.fast ? 'swimFast' : 'swimStroke', pos, { vol: e.fast ? 0.75 : 0.18 + 0.5 * Math.min(1, s / 1.15), rate: 0.94 + 0.12 * Math.min(1, s) });
              if (fx.ripple) fx.ripple(e.x, e.y, e.z, 0.35 + 0.45 * s, s > 0.4 ? 2 : 1);
              if (s > 0.25 && fx.splash) { const a = S.byId[e.id], yw = a ? a.yaw : 0; fx.splash(e.x + Math.sin(yw) * 0.55, e.y, e.z + Math.cos(yw) * 0.55, (e.fast ? 0.5 : 0.18) + 0.25 * s); }
            }
          } else if (e.k === 'dive') { au.sfx('diveIn', pos, { vol: mine ? 0.6 : 0.75 }); if (fx.splash) fx.splash(e.x, e.y, e.z, 0.7); if (fx.ripple) fx.ripple(e.x, e.y, e.z, 0.9, 2); }
          else if (e.k === 'surf') {
            au.sfx('surface', pos, { vol: mine ? 0.55 : 0.6 });
            if (e.gasp) au.sfx('airGasp', pos, { vol: (0.3 + 0.6 * (1 - (e.o2 ?? 1))) * (mine ? 1 : 0.7), rate: 0.95 + 0.1 * Math.random() });
            if (fx.splash) fx.splash(e.x, e.y, e.z, 0.45); if (fx.ripple) fx.ripple(e.x, e.y, e.z, 0.7, 2);
          }
          break;
        }
        // 溺れる（息が切れて傷を受けた）: 口から漏れる泡の音（自分はそばで。脈の暗さは描く方）
        case 'drown': { const a = S.byId[e.id]; if (e.id === me) au.sfx('choke', null, { vol: 0.75, rate: 0.95 + Math.random() * 0.1 }); else if (a && this._nearCam(a, 25)) au.sfx('choke', [a.x, a.y + 0.3, a.z], { vol: 0.4 }); break; }
        // 車と水（12-11）: 水を切る音（速さで大きさと高さ）・車の前のしぶきと波。深い所の手前で止まった時の大きなしぶき
        case 'vehWater': {
          const dC = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); if (dC > 110) break;
          const s = e.s || 0;
          if (e.k === 'move') {
            this.au.veh('wade' + e.v, 'wadeLoop', [e.x, e.y, e.z], 0.8 + Math.min(0.5, s * 0.04), Math.min(1, 0.18 + 0.05 * s + (e.d || 0) * 0.35), { ref: 8, maxD: 140 });
            if (fx.splash) { const k = Math.min(1.5, 0.25 + 0.06 * s + (e.d || 0) * 0.4); for (const sd of [1, -1]) fx.splash(e.x + (e.nz || 0) * sd * 1.1, e.y, e.z - (e.nx || 0) * sd * 1.1, k); }
            if (fx.ripple) fx.ripple(e.x, e.y, e.z, 0.8 + Math.min(1.5, s * 0.12), 1);
          } else if (e.k === 'stall') {
            if (fx.splash) fx.splash(e.x, e.y, e.z, 1.2); if (fx.ripple) fx.ripple(e.x, e.y, e.z, 1.3, 2); au.sfx('impWater', [e.x, e.y, e.z], { vol: 0.8, rate: 0.6 });
          }
          break;
        }
        // 修理ツール（12-11 03:30）: 道具の先に火花・電動工具の音。熱くなって止まった・冷めた。火は遠くの敵からも見える（作業6.9）
        case 'repair': {
          if (e.k === 'work') { const dC = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); if (dC < 500 && fx.weld) fx.weld(e.x, e.y, e.z, dC); if (dC < 120) { if (fx.impact) fx.impact(e.x, e.y, e.z, 0, 0.6, 0, M.METAL); this.au.veh('rep' + e.id, 'repairLoop', [e.x, e.y, e.z], 1, e.id === me ? 0.5 : 0.4, { ref: 5, maxD: 120 }); } }
          else if (e.k === 'hot' && e.id === me) au.ui('deny');
          else if (e.k === 'cool' && e.id === me) au.ui('ok');
          break;
        }
        // 足回り（対戦車地雷）: 乗っている車が壊れた・直った
        // 文字は出さない（12-11 14:46「その手のテキストは基本的に今後もいらない」）: 壊れた・直った音だけ
        case 'vehTrk': { const v = vehById(S, e.v); if (v && p.veh === v.id) au.ui(e.k === 'broke' ? 'deny' : 'ok'); break; }
        case 'vehScrape': { const dC = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); if (dC < 160) { fx.vehImpact(e.x, e.y, e.z, e.nx, e.nz, e.tx, e.tz, 0, e.s * 0.55, e.mat, e.kind); this._scrapeSnd(e, dC); } break; }
        case 'runOver': { au.sfx('fleshHit', [e.x, e.y, e.z], { vol: 0.9 }); au.sfx('vehCrash', [e.x, e.y, e.z], { vol: 0.3, rate: 1.2 }); break; }
        case 'vehDmg': { if (e.by === me && e.why !== 'crash' && e.why !== 'land') hud.hit(''); if (p.veh && p.veh.id === e.v && e.d >= 40) this.shake = Math.max(this.shake, Math.min(1, e.d / 400)); break; }
        // 空の敵の車に乗って奪った
        case 'vehCapture': if (e.id === me) hud.showBanner('敵の車を奪った', 1400); break;
        case 'vehBoom': {
          const v = vehById(S, e.v), D = v ? VEH[v.type] : null;
          fx.explosion(e.x, e.y, e.z, 5, 'c4'); au.boom([e.x, e.y, e.z], { size: 1.6 });
          const d = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); this.shake = Math.max(this.shake, Math.max(0, 1 - d / 30));
          const k = S.byId[e.by];
          hud.feed(`${k ? `<b class="${k.team === p.team ? 'ally' : 'enemy'}">${nm(k)}</b> <i>撃破</i> ` : ''}<b class="${e.team === p.team ? 'ally' : 'enemy'}">${D ? D.name : '車'}</b>`, k === p ? 'mine' : '');
          if (e.by === me && e.team !== p.team) hud.hit('kill');
          break;
        }
        case 'boom': case 'c2': { const hv = e.kind === 'he105' || e.kind === 'he125';
          // 水の中・水面の爆発（12-11）: 水柱と大きな波紋
          { const wl = this.w.waterAt ? this.w.waterAt(e.x, e.z) : null; if (wl != null && e.y < wl + 1.2 && fx.waterBlast && Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 160) fx.waterBlast(e.x, wl, e.z, hv ? 2 : e.kind === 'frag' || e.kind === 'impact' ? 0.7 : 1.2); } fx.explosion(e.x, e.y, e.z, Math.min(5, e.r || 3), e.kind || 'c2'); au.boom([e.x, e.y, e.z], { size: hv ? 1.7 : e.kind === 'frag' ? 1 : e.kind === 'rpg' ? 1.2 : e.kind === 'c4' || e.kind === 'atmine' ? 1.35 : 1.1 }); const d = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); this.shake = Math.max(this.shake, Math.max(0, 1 - d / (hv ? 45 : 18))); this._heatUp(0.5 * Math.max(0, 1 - d / (hv ? 70 : 40))); break; }
        // 大きな爆発の爆風（傷の外。12-04 16:08）: 揺れ・耳鳴り・ぼやけ
        // 隠れている物の向こう側へ当たった（0.1.160）: 鈍い音。見えている側の着弾は、いつもの音と土煙
        case 'nearHit': if (e.id === me) { this._heatUp(0.08); if (!e.see && this.time - (this._covAt || 0) > 0.06) { this._covAt = this.time; au.sfx('coverHit', [e.x, e.y, e.z], { vol: 0.35 + 0.5 * e.k, rate: 0.9 + Math.random() * 0.2 }); } } break;
        // 近くの爆発（0.1.160）: 強さの分だけ揺れ、とても近ければ、少しの間だけ耳が遠くなる（2 秒まで）
        case 'press': if (e.id === me) { this._heatUp(0.3 * e.k); if (e.k > 0.3) this.shake = Math.max(this.shake, 0.3 * e.k * (1 - (p.ads || 0))); // 構えている間は、爆風で画面を揺らさない（弾の向きは変わらないのに、照準だけが跳ねる。0.1.161）
          if (e.k > 0.6 && (this.app.settings.suppFx ?? 1) > 0 && !(au.deafT > 0)) au.deafen(0.5 + 3.75 * (e.k - 0.6)); } break;
        case 'shock': if (e.id === me) { this.shake = Math.max(this.shake, 0.35 + 0.5 * e.k); this.blurK = Math.max(this.blurK, 0.5 * e.k); this.suppK = Math.max(this.suppK || 0, e.k); if (au.deafen) au.deafen(1 + 2.5 * e.k); } break;
        case 'flashed': if (e.id === me) { this.flashW = Math.max(this.flashW, Math.min(1, 0.4 + e.k * 1.2)); au.deafen(2 + 4 * e.k); } break;
        case 'stung': if (e.id === me) { this.shake = 1; this.blurK = Math.max(this.blurK, 0.8); } break;
        case 'tase': au.sfx('taser', S.byId[e.id] ? [S.byId[e.id].x, S.byId[e.id].y + 1, S.byId[e.id].z] : null); break;
        case 'spray': au.sfx('spray', S.byId[e.id] ? [S.byId[e.id].x, S.byId[e.id].y + 1.5, S.byId[e.id].z] : null); break;
        // リロード（弾倉の銃）: 手の動きに合わせて 抜く→ポーチから出す→差す→（空なら）ボルトを戻す を分けて鳴らす。途中でやめたら止める
        case 'reload': {
          const a = S.byId[e.id], W2 = a && curW(a), seqOK = W2 && e.k !== 'shell' && !W2.tube && !W2.breakAction && !W2.revolver && W2.cat !== 'less' && e.dur > 0.3;
          if (a && a.kind === 'swat' && !S.pvp && e.id !== me && Math.random() < 0.5) this._say(a, 'swat_reload');
          const mine = e.id === me; if (!mine && !(a && this._nearCam(a, 20))) break;
          const pos = mine ? null : [a.x, a.y + 1.2, a.z], vk = mine ? 1 : 0.65;
          // RPG（0.1.161）: 袋から出す → 筒の先へ当てる → 奥まで滑り込む → 止まる → 回して掛かる → 構え直す（動きの進みは engine/rocket.js）
          if (e.k === 'rocket' && e.dur > 0.5) {
            const hs = [], R = RLOAD; for (const [nm, f, v, rate] of [['rlPouch', 0.05, 0.4, 0.9], ['rlPouch', R.grab, 0.6, 0.75], ['rlOut', R.mouth, 0.5, 0.7], ['rlPouch', R.mouth + 0.05, 0.45, 0.6], ['rlIn', R.seat - 0.02, 1, 0.72], ['click', R.turn - 0.01, 0.55, 0.8], ['rlReady', 0.97, 0.65, 0.85]]) { const h = au.sfx(nm, pos, { vol: v * vk, rate, delay: e.dur * f, verb: mine ? 0.15 : 0.35 }); if (h) hs.push(h); }
            if (a) { if (a._rlSnd) for (const h of a._rlSnd) try { h.stop(0.02); } catch (er) { /* 済み */ } a._rlSnd = hs; a._rlSeq = true; }
            break;
          }
          if (!seqOK) { au.sfx(e.k === 'shell' ? 'shellStart' : 'magOut', pos, { vol: 0.7 * vk }); break; }
          // 手の動き（抜く 12〜35%・新しい弾倉 35〜58%・差す 58〜75%）に合わせる。12-10 19:06「リロード音が曖昧で音によるリロード完了の
          //  判別がつかない」: 差し込みの「カチャッ」を差しきる時（73%）へ移し、空からはボルトを戻す音（88%）、最後に構え直す音（97%）で終わりが分かる
          const T = e.dur, seq = [['rlOut', 0.1, 0.75], ['rlPouch', 0.36, 0.5], ['rlIn', Math.max(0.5, 0.73 - 0.085 / T), 0.95]];
          if (e.empty) seq.push(['rlBolt', Math.max(0.78, 0.88 - 0.06 / T), 0.9]);
          seq.push(['rlReady', 0.97, 0.6]);
          const hs = []; for (const [nm, f, v] of seq) { const h = au.sfx(nm, pos, { vol: v * vk, delay: T * f, verb: mine ? 0.15 : 0.35 }); if (h) hs.push(h); }
          if (a) { if (a._rlSnd) for (const h of a._rlSnd) try { h.stop(0.02); } catch (er) { /* 済み */ } a._rlSnd = hs; a._rlSeq = true; }
          break;
        }
        // ほかの人のリロード・持ち替え・ライトの音も近くなら聞こえる（11-20: 前は抜く音だけで、差す音・弾を込める音・持ち替えは自分だけ）
        case 'reloaded': { const a = S.byId[e.id]; if (a && a._rlSeq) { a._rlSeq = false; a._rlSnd = null; break; } /* 分けて鳴らした */ if (e.id === me) { au.sfx('magIn', null, { vol: 0.75 }); au.sfx('rlReady', null, { vol: 0.5, delay: 0.14 }); } else if (a && this._nearCam(a, 18)) au.sfx('magIn', [a.x, a.y + 1.2, a.z], { vol: 0.45 }); break; }
        // 込め終わり（チューブの散弾銃）: 構え直す音で終わりが分かる（12-10 19:06）
        case 'shellDone': if (e.id === me) au.sfx('rlReady', null, { vol: 0.5, delay: 0.08 }); else { const a = S.byId[e.id]; if (a && this._nearCam(a, 14)) au.sfx('rlReady', [a.x, a.y + 1.2, a.z], { vol: 0.3, delay: 0.08 }); } break;
        case 'shell': if (e.id === me) au.sfx('shellIn', null, { vol: 0.7 }); else { const a = S.byId[e.id]; if (a && this._nearCam(a, 14)) au.sfx('shellIn', [a.x, a.y + 1.2, a.z], { vol: 0.4 }); } break;
        case 'pumped': { const a = S.byId[e.id], wb = a && curWeapon(a); if (wb && WEAPONS[wb.id] && WEAPONS[wb.id].bolt) break; /* ボルトの音は 'bolt' で鳴らした */ if (e.id === me) au.sfx('pump', null, { vol: 0.75 }); else if (a) au.sfx('pump', [a.x, a.y + 1.2, a.z], { vol: 0.5 }); break; }
        // ボルトの操作の音（起こす・引く・押す・倒す。音の中の間合いは見た目の動きと同じ）
        case 'bolt': if (e.id === me) au.sfx('bolt', null, { vol: 0.8 }); else { const a = S.byId[e.id]; if (a) au.sfx('bolt', [a.x, a.y + 1.2, a.z], { vol: 0.55 }); } break;
        case 'zoom': if (e.id === me) { au.sfx('fmode', null, { vol: 0.5 }); if (!S.war) hud.showBanner(e.binoc ? `双眼鏡 ${e.z}倍` : e.sight === 'mag3' ? (e.z <= 1 ? 'ブースターを倒した（等倍）' : 'ブースター 3倍') : e.z <= 1 ? 'スコープ 等倍' : `スコープ ${e.z}倍`, 800); } break;
        case 'dry': if (e.id === me) au.sfx('dry', null, { vol: 0.6 }); break;
        case 'draw': if (e.id === me) au.sfx('draw', null, { vol: 0.45 }); else { const a = S.byId[e.id]; if (a && this._nearCam(a, 10)) au.sfx('draw', [a.x, a.y + 1.1, a.z], { vol: 0.3 }); } break;
        case 'fmode': if (e.id === me) { au.sfx('fmode', null, { vol: 0.5 }); if (!S.war) hud.showBanner(S.war ? (e.m === 'auto' ? 'AUTO' : e.m === 'burst' ? 'BURST' : 'SEMI') : e.m === 'auto' ? '連射' : '単発', 700); } break;
        case 'lightsw': if (e.id === me) au.sfx('click', null, { vol: 0.4 }); else { const a = S.byId[e.id]; if (a && this._nearCam(a, 6)) au.sfx('click', [a.x, a.y + 1.3, a.z], { vol: 0.25 }); } break;
        case 'step': { const a = S.byId[e.id]; if (a && a !== p) au.step(e.f, [e.x, e.y, e.z], e.loud); else if (a === p) au.step(e.f, null, e.loud * 0.6);
          // 川を歩く: 足もとの水しぶき（近くだけ）
          if (e.wet > 0.05 && fx.splash && Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 45) { const yaw = a ? a.yaw : 0, sd = e.foot ? 1 : -1; fx.splash(e.x - Math.cos(yaw) * 0.12 * sd, e.y + e.wet, e.z + Math.sin(yaw) * 0.12 * sd, Math.min(1, 0.3 + e.wet * 0.7) * (a && a.sprint ? 1.2 : 1)); if (fx.ripple) fx.ripple(e.x, e.y + e.wet, e.z, 0.3 + e.wet * 0.5 + (a && a.sprint ? 0.3 : 0), 1); }
          // 走っている（大規模戦）: 一歩ごとに装備が揺れて当たる音（自分は小さく、まわりは近くだけ）
          if (S.war && a && a.sprint) { if (a === p) au.sfx('gearRun', null, { vol: 0.22, verb: 0.08 }); else if (Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 14) au.sfx('gearRun', [e.x, e.y + 1, e.z], { vol: 0.4, verb: 0.25 }); }
          break; }
        case 'shout': { const a = S.byId[e.id]; if (a) this._say(a, e.line > -1 || typeof e.line === 'string' ? e.line : 'swat_police', a === p); break; }
        case 'cmd': {
          const by = S.byId[e.id];
          if (by === p) { hud.feed(`<span style="color:${TEAMCOL[e.team] || '#ddd'}">■</span> ${cmdName(e.cmd)}`, 'cmd'); setTimeout(() => this._say(this._anyOfficer(null, e.team), 'swat_copy'), 350); }
          break;
        }
        case 'mirror': if (e.id === me || (S.byId[e.id] && S.byId[e.id].kind === 'swat')) { hud.showMirror(mirrorHTML(e, S)); if (e.id !== me) this._say(S.byId[e.id], e.seen.length ? (e.seen.some(s => s.kind === 'sus') ? 'swat_mirror_sus' : 'swat_mirror_civ') : 'swat_mirror_clear'); } break;
        case 'act': if (e.id === me) { const k = e.k; au.sfx(k === 'restrain' ? 'cuffsStart' : k === 'mirror' ? 'mirror' : k === 'plant' || k === 'defuse' || k === 'bombdefuse' ? 'beep' : 'act', null, { vol: 0.5 }); } break;
        case 'trap': au.sfx('explosion', null); break;
        case 'trapset': case 'c2set': au.sfx('act', null, { vol: 0.6 }); break;
        // バリケード: 打つ音・殴る／崩れる音（遠くまで聞こえる）・弾で削れた木っ端
        case 'barset': au.sfx('barricade', e.x != null ? [e.x, e.y, e.z] : null, { vol: e.id === me ? 0.6 : 1 }); break;
        case 'barhit': if (e.x != null) { if (e.big) { fx.splinter(e.x, e.y, e.z, true); au.sfx('barBreak', [e.x, e.y, e.z], { vol: 0.8 }); } else if (e.cut) { fx.splinter(e.x, e.y, e.z, false); au.sfx('woodHit', [e.x, e.y, e.z], { vol: 0.7 }); } } break;
        case 'barbreak': if (e.x != null) { if (!e.pry) fx.splinter(e.x, e.y, e.z, true, 0.7); au.sfx(e.pry ? 'woodHit' : 'barBreak', [e.x, e.y, e.z]); } break;
        case 'plant': hud.feed('解除装置を設置した', 'warn'); hud.showBanner('解除装置を設置！', 2500, 'warn'); au.ui('alarm'); break;
        case 'disable': hud.feed('解除装置を外した', 'ok'); break;
        case 'defpick': if (e.id === me) hud.showBanner('解除装置を拾った', 1500); break;
        case 'defdrop': hud.feed(`${nm(S.byId[e.id])} が解除装置を落とした`, 'warn'); break;
        case 'spotted': if (S.byId[e.by] && S.byId[e.by].team === p.team) au.ui('spot'); break;
        case 'drone': if (e.owner === me) { this.droneId = e.id; this.dyaw = p.yaw; this.dpitch = 0; au.sfx('drone', null); } break;
        case 'dronedead': if (e.id === this.droneId) { this.droneId = null; hud.showBanner('ドローンが壊された', 1500, 'bad'); } break;
        case 'camdead': if (e.x != null) { fx.impact && fx.impact(e.x, e.y, e.z, 0, 0, 0, M.METAL); au.sfx('impMetal', [e.x, e.y, e.z], { vol: 0.8 }); } if (e.by === me) hud.feed('監視カメラを壊した', 'mine'); break;
        // 防衛側が建物の外に出た: 攻撃側には居場所、本人には警告
        case 'outside': { const a = S.byId[e.id]; if (!a) break; if (e.id === me) { hud.showBanner('建物の外 ― 居場所が知られた', 1800, 'bad'); au.ui('deny'); } else if (S.m && p.team === S.m.att) { hud.showBanner(`防衛側が外に出た（${a.name || ''}）`, 1600, 'warn'); au.ui('spot'); } break; }
        case 'phase': if (e.p === 'prep') hud.showBanner(S.m && p.team === S.m.att ? '準備フェーズ<br><small>ドローンで偵察・出現地点を選ぶ</small>' : '準備フェーズ<br><small>補強・バリケード（建物の外には出られない）</small>', 2600); else if (e.p === 'action') { hud.showBanner('行動開始', 1600, 'warn'); au.ui('go'); this.droneId = null; } break;
        case 'round': { const win = e.win; const mine = win === p.team; hud.showBanner(win < 0 ? '引き分け' : (mine ? 'ラウンド勝利' : 'ラウンド敗北') + `<br><small>${whyName(e.why)} ・ ${e.wins[p.team]} - ${e.wins[1 - p.team]}</small>`, 4000, win < 0 ? '' : mine ? 'ok' : 'bad'); au.ui(mine ? 'win' : 'lose'); break; }
        case 'roundstart': this.dead = false; this.spec = null; this._resetControls(); this.yaw = p.yaw; this.pitch = 0; this.av.hidden.add(me); this.fx.clear(); this.r.rebuildCells(Object.keys(this._lastBdiff || {}).map(Number).concat(this._allBroken()), S); this._lastBdiff = {}; this.r.setMap(this.w, this.def, S); { const st = S.m && S.m.sites && e.site >= 0 ? S.m.sites[e.site] : null; hud.showBanner(`ラウンド ${e.round}` + (st ? `　目標: ${st.name}` : ''), 2400); } break;
        case 'swap': hud.feed('攻守交代', 'warn'); break;
        case 'flag': {
          const f = S.m.flags.find(q => q.id === e.id), my = p.team;
          if (f) { const nm = `拠点${f.id}（${f.name}）`; if (e.owner === my) { hud.feed(`<b class="ally">${nm}</b> を確保`, 'mine'); au.ui('ok'); } else if (e.owner === 1 - my) { hud.feed(`<b class="enemy">${nm}</b> を奪われた`, ''); au.ui('deny'); } else if (e.prev === my) hud.feed(`${nm} が中立に戻された`, ''); else hud.feed(`${nm} を中立に戻した`, 'mine'); }
          break;
        }
        case 'matchend': if (S.war) { const win = e.win === p.team, draw = e.win < 0; const why = e.why === 'time' ? '時間切れ' : S.m.mode === 'conquest' ? (draw ? '両軍のチケットが尽きた' : win ? '敵のチケットが尽きた' : 'チケットが尽きた') : S.m.mode === 'tdm' ? `${S.m.limit} キルに到達` : `${S.m.limit} 点に到達`; hud.showBanner(`${draw ? 'DRAW' : win ? 'VICTORY' : 'DEFEAT'}<br><small>${draw ? '引き分け' : win ? '勝利' : '敗北'} ― ${why}</small>`, 4000, draw ? '' : win ? 'good' : 'bad'); au.ui(win ? 'win' : 'lose'); break; }
          { const mine = e.win === p.team; hud.showBanner(e.win < 0 ? '引き分け' : mine ? '勝利' : '敗北', 0, mine ? 'ok' : 'bad'); au.ui(mine ? 'win' : 'lose'); } break;
        case 'redeploy': if (e.id === me) { this.kiaT = -99; this.dlo = false; this._resetControls(); } break;
        // 予約した出撃の場所が使えなくなった（ビーコンが壊された・仲間が死んだ等）: 選びを消して、選び直すまで DEPLOY を押せない。自動で出撃もこの死では予約し直さない
        case 'deployCancel': if (e.id === me) { this.dsel = null; this._dpick = { why: e.why, at: e.at, t: this.time }; this._adT = this.kiaT; au.ui('deny'); } break;
        case 'respawn': if (e.id === me) { this.dlo = false; this._dpick = null; hud.deploy(null); if (S.war) this.r.warmWar(p.x, p.z); this.dead = false; this.spec = null; this.yaw = p.yaw; this.pitch = 0; this._resetControls(); this.av.hidden.add(me); if (e.zone == null) hud.hideBanner();
          // 工兵で初めて出た時: RPG-7 の出し方（1回だけ）
        } break;
        case 'end': hud.showBanner(e.res === 'fail' ? '作戦失敗' : e.res === 'abort' ? '撤収' : '作戦完了', 0, e.res === 'fail' ? 'bad' : 'ok'); au.ui(e.res === 'fail' ? 'lose' : 'win'); break;
        case 'spot': if (e.by === me) { if (e.id < 0) { au.ui('back'); this._nope('spot'); } else au.ui('spot'); } break;
        // 撃つと見つかる: 敵が消音器なしで撃つと 2.5 秒ミニマップに出る。フラッシュハイダー・マズルブレーキ
        //  （炎が小さい）でなければ、60m までは頭の上にも。消音器は 25m より近い時だけミニマップに
        case 'shot': if (S.war && e.id !== me) { const a = S.byId[e.id]; if (a && a.team !== p.team) { const d = Math.hypot(a.x - p.x, a.z - p.z); if (!e.supp || d < 25) { const R = this._reveal || (this._reveal = new Map()); R.set(a.id, { until: this.time + 2.5, world: !e.supp && (e.fl ?? 1) > 0.2 && d < 60 }); } } } break;
        // 要請（11-27 16:51。requests.js）: 出来事の欄に言葉と、応えたボットの返事（無線の音）。味方の頭の上に印
        case 'req': if (S.war && e.team === p.team) this._onReq(e); break;
        case 'reqTake': if (S.war && e.to === me) { const b = S.byId[e.id], v = vehById(S, e.v); if (b && v) { hud.feed(`<b>${nm(b)}</b>: 手が空いた。${VEH[v.type].short || VEH[v.type].name}を直しに行く（${Math.round(Math.hypot(b.x - p.x, b.z - p.z))}m）`, 'ok'); au.ui('radio'); } } break;
        case 'reqDone': if (S.war && e.to === me) { const b = S.byId[e.id]; hud.feed(`<b style="color:#8fe08a">${nm(b)}</b>: ${e.k === 'ammo' ? '弾薬箱を置いたぞ' : e.k === 'repair' ? '修理完了' : '治療完了'}`, 'ok'); au.ui('radio'); } break;
        case 'score': if (e.id === me && S.war) this._score(e); break;
        // 回収した C4・地雷（12-04 12:15）
        // 止めてある車が燃え始めた・焼け終わった（12-04。war/destruct.js）
        case 'carfire': { const c = this.w && this.w.cars && this.w.cars[e.id]; if (c && !c.st) { c.st = 1; c.t = S.t; } au.sfx('explosion', [e.x, e.y, e.z], { vol: 0.7, rate: 1.35 }); fx.flame(e.x, e.y, e.z, 1.4); fx.smoke(e.x, e.y + 0.8, e.z, 1.6, [0.15, 0.13, 0.12], 0.55, 6); break; }
        case 'carburnt': { let ks = e.ks || []; const c = this.w && this.w.cars && this.w.cars[e.id]; if (c && c.st !== 2) ks = burnCar(this.w, e.id); this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks); break; }
        // 分隊長の要請（war/callin.js）
        case 'callin': {
          const W = this.w, me2 = e.by === me, mate = e.team === p.team, nm2 = CALLIN[e.what] ? CALLIN[e.what].name : '';
          if (e.k === 'no') { if (me2) hud.feed({ pts: '分隊ポイントが足りない', place: 'ここには建てられない（平らで空いた所）', aim: '照準の先が遠すぎる', base: e.what === 'bomb' ? '敵の本陣の近くは狙えない' : '敵の本陣の近くには建てられない', cool: e.what === 'bomb' ? '爆撃は少し待つ（チームで 150 秒に 1 回）' : '補給の投下は少し待つ（分隊で 60 秒に 1 回）', who: '分隊長だけ', mode: 'このモードでは使えない' }[e.why] || 'できない', 'warn'); break; }
          if (e.k === 'build') { let ks = e.ks || []; if (W && (!W.boxes[e.spec.id] || W.boxes[e.spec.id].built !== e.spec.built)) ks = addBuilt(W, { ...e.spec }); this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks); au.sfx('boxDown', [e.spec.x0, e.spec.y1, e.spec.z0], { vol: 0.9, rate: 0.7 }); if (me2) hud.feed(`${nm2}を建てた`, 'ok'); break; }
          if (e.k === 'gone') { let ks = e.ks || []; if (W && W.boxes[e.id] && W.boxes[e.id].alive) ks = removeBuilt(W, e.id); this.r.rebuildWarChunks && this.r.rebuildWarChunks(ks); fx.debris(e.x, e.y, e.z, [0.55, 0.48, 0.36]); break; }
          if (e.k === 'call' && CALLIN[e.what]?.air) {
            // 補給の投下: 降りる所に緑の発煙（本物の降下地点の目印と同じで、敵にも見える）。爆撃は煙を出さない（味方の画面にだけ印）
            if (e.what === 'supply') (this._sig || (this._sig = [])).push({ x: e.x, y: e.y, z: e.z, t: this.time, life: 40 });
            if (mate) { hud.feed(`${me2 ? '' : (S.byId[e.by] ? S.byId[e.by].name + ': ' : '')}${nm2}を要請（${e.what === 'supply' ? '輸送機が約 30 秒で落とす' : '攻撃機が約 17 秒で来る'}）`, 'ok'); au.ui('radio'); }
            break;
          }
          break;
        }
        // 要請の航空機（war/air.js）
        case 'air': {
          const W = this.w, mate = e.team === p.team;
          if (e.k === 'spawn' && mate) hud.feed(e.what === 'cargo' ? '輸送機が向かっている' : '攻撃機が向かっている', 'ok');
          if (e.k === 'bomb') {
            // 落ちる爆弾の風切り音（地面に着く 2 秒ほど前から。落ちる所の上で）
            const P = (S.air || []).find(q => q.id === e.id), H = P ? P.y - (P.ty || 0) : 150, tf = Math.sqrt(2 * Math.max(20, H) / 9.81), ax = e.x + (P ? P.dx * P.v * tf : 0), az = e.z + (P ? P.dz * P.v * tf : 0);
            setTimeout(() => { if (this.au) this.au.sfx('bombFall', [ax, (P ? P.ty : e.y - 150) + 40, az], { vol: 1, ref: 40, maxD: 900 }); }, Math.max(0, (tf - 2.2) * 1000));
          }
          if (e.k === 'down') { fx.explosion(e.x, e.y, e.z, 4, 'rpg'); au.boom([e.x, e.y, e.z], { size: 1.3 }); hud.feed(`${e.what === 'cargo' ? '輸送機' : '攻撃機'}（${e.team === p.team ? '味方' : '敵'}）が撃ち落とされた`, e.team === p.team ? 'warn' : 'ok'); }
          if (e.k === 'crash') { fx.explosion(e.x, e.y, e.z, 6, 'crash'); au.boom([e.x, e.y, e.z], { size: 2 }); const d = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); this.shake = Math.max(this.shake, Math.max(0, 1 - d / 90)); this.r.rebuildWarChunks && this.r.rebuildWarChunks(e.ks || []); }
          if (e.k === 'wreckGone') this.r.rebuildWarChunks && this.r.rebuildWarChunks(e.ks || []);
          break;
        }
        // 物資の箱
        case 'drop': {
          if (e.k === 'out') au.sfx('boxDown', [e.x, e.y, e.z], { vol: 0.6, rate: 0.6, maxD: 600 });
          if (e.k === 'land') { au.sfx('boxDown', [e.x, e.y + 0.3, e.z], { vol: 1, rate: 0.55 }); fx.debris(e.x, e.y + 0.1, e.z, [0.45, 0.4, 0.32]); for (let i = 0; i < 6; i++) fx.smoke(e.x, e.y + 0.2, e.z, 1, [0.55, 0.5, 0.42], 0.35, 2.5); this.r.rebuildWarChunks && this.r.rebuildWarChunks(e.ks || []); if (e.team === p.team && Math.hypot(e.x - p.x, e.z - p.z) < 300) hud.feed('補給の箱が降りた', 'ok'); }
          if (e.k === 'gone') { fx.explosion(e.x, e.y, e.z, 2.5, 'frag'); fx.splinter && fx.splinter(e.x, e.y, e.z, true); fx.debris(e.x, e.y, e.z, [0.42, 0.38, 0.28]); au.sfx('impWood', [e.x, e.y, e.z], { vol: 1, rate: 0.7 }); this.r.rebuildWarChunks && this.r.rebuildWarChunks(e.ks || []); if (e.by === me) hud.feed('補給の箱を壊した', 'ok'); else if (e.team === p.team && !e.expire) hud.feed('補給の箱が壊された', 'warn'); }
          if (e.k === 'crush' && e.tgt === me) hud.feed('補給の箱の下敷きになった', 'warn');
          break;
        }
        case 'depPick': if (e.id === me) au.ui('pickup'); else if (S.byId[e.id] && this._nearCam(S.byId[e.id], 15)) au.sfx('draw', [e.x, e.y, e.z], { vol: 0.4 }); break;
        case 'ammoBox': if (e.k === 'gone' && e.broke) { fx.debris(e.x, e.y + 0.2, e.z, [0.3, 0.36, 0.2]); au.sfx('impMetal', [e.x, e.y + 0.2, e.z], { vol: 1, rate: 0.8 }); if (e.by === me) hud.feed('敵の弾薬箱を壊した', 'ok'); break; }
          if (e.k === 'place') { au.sfx('boxDown', [e.x, e.y + 0.2, e.z], { vol: 0.75 }); if (e.by === me) (S.war ? () => {} : hud.feed.bind(hud))(`${e.big ? '大きい' : '小さい'}弾薬箱を置いた（近くに立つと弾倉を補給）`, 'ok'); } break;
        case 'medkit': if (e.id === me) { au.sfx('bandage', null, { vol: 0.35, rate: 1.2 }); const t = S.byId[e.tgt]; (S.war ? () => {} : hud.feed.bind(hud))(t === p ? `自分を手当て（体力 ${e.hp}）` : `${t ? t.name : '仲間'} を手当て（体力 ${e.hp}）`, 'ok'); } else if (e.tgt === me) (S.war ? () => {} : hud.feed.bind(hud))(`${S.byId[e.id] ? S.byId[e.id].name : '衛生'} が手当てしている（体力 ${e.hp}）`, 'ok'); break;
        case 'resupply': if (e.id === me) { au.ui('pickup'); (S.war ? () => {} : hud.feed.bind(hud))(e.g ? `${e.g === 'rpg' ? 'RPG-7 の弾' : GEAR[e.g] ? GEAR[e.g].name.replace(/（.*）/, '') : ''}を補給した` : `弾倉を補給した（+${e.n}発）`, 'ok'); } break;
        case 'magDrop': if (!this._waterFx(e.x, e.y, e.z, 0.15, true)) au.sfx('magOut', [e.x, e.y + 0.1, e.z], { vol: 0.5, rate: 0.8 }); break;
        case 'magPick': if (e.id === me) { au.ui('pickup'); if (!S.war) hud.feed(e.swap != null ? `弾倉を取り替えた（${e.swap}発 → ${e.n}発）` : `弾倉を拾った（${e.n}発）`, 'ok'); } break;
        case 'magFull': if (e.id === me) { au.ui('deny'); if (!S.war) hud.feed('弾倉はいっぱい（持っている弾倉の方が多い）'); } break;
        // 弾倉をまとめる: ポーチから出す → 1 発ずつ押し込む（'magRd'）→ 空いた弾倉を替える → しまう → 銃を上げる（'consoled'）。途中でやめたら止める。近くの人にも小さく聞こえる
        case 'consol': { const a = S.byId[e.id], mine = e.id === me; if (!mine && !(a && this._nearCam(a, 10))) break;
          const pos = mine ? null : [a.x, a.y + 1.2, a.z], vk = mine ? 1 : 0.55, hs = [], put = (nm, vol, delay) => { const h = au.sfx(nm, pos, { vol: vol * vk, delay, verb: mine ? 0.15 : 0.35 }); if (h) hs.push(h); };
          put('magOut', 0.5, 0); if (e.dur > 0) { put('rlPouch', 0.5, 0.3); for (const t of e.nx || []) put('rlPouch', 0.4, t + 0.1); put('rlPouch', 0.4, e.dur - 0.55); }
          if (a) { if (a._rlSnd) for (const h of a._rlSnd) try { h.stop(0.02); } catch (er) { /* 済み */ } a._rlSnd = hs; }
          break; }
        case 'magRd': { const a = S.byId[e.id], mine = e.id === me; if (mine || (a && this._nearCam(a, 7))) au.sfx(e.b ? 'beltIn' : 'magRd', mine ? null : [a.x, a.y + 1.2, a.z], { vol: mine ? 0.6 : 0.35, vary: 0.05, verb: mine ? 0.1 : 0.3 }); break; }
        case 'consoled': { const a = S.byId[e.id]; if (e.none) { if (e.id === me) au.ui('back'); break; } if (a) a._rlSnd = null;
          if (e.id === me) au.sfx('rlReady', null, { vol: 0.5 }); else if (a && this._nearCam(a, 10)) au.sfx('rlReady', [a.x, a.y + 1.2, a.z], { vol: 0.25 }); break; }
        case 'order': if (S.war && e.team === p.team && e.sq === p.squad) { au.ui('spot'); hud.feed(`分隊の目標: 拠点 ${e.f} を${e.k === 'def' ? '守る' : '攻める'}`, 'ok'); } break;
        case 'sqp': if (S.war && e.team === p.team && e.sq === p.squad) hud.sqPoints(e.n, e.pts > 0 ? e.pts : 0); break;
        case 'rally': {
          if (!S.war) break;
          const mine = e.team === p.team && e.sq === p.squad;
          if (e.k === 'no' && e.by === me) { au.ui('back'); this._nope('rally'); if (e.why === 'base') hud.feed('敵の本陣の近くには置けない', 'warn'); else (S.war ? () => {} : hud.feed.bind(hud))(e.why === 'pts' ? `分隊ポイントが足りない（${RALLY.cost} 要る）` : e.why === 'cool' ? 'ビーコンはまだ置けない（壊されたばかり）' : e.why === 'ground' ? '地面に立って置く' : 'ビーコンは分隊長だけ', 'warn'); }
          else if (e.k === 'place') {  au.sfx('pump', [e.x, e.y + 0.3, e.z], { vol: 0.6, rate: 1.4 }); }
          else if (e.k === 'gone') { if (mine) hud.feed('ビーコンが壊された', 'warn'); fx.debris(e.x, e.y + 0.35, e.z, [0.29, 0.32, 0.21]); au.sfx('impMetal', [e.x, e.y + 0.3, e.z], { vol: 1 }); }
          break;
        }
        case 'revive': if (this._downBy) this._downBy.delete(e.id); if (e.id === me) this._kb = null; if (e.by === me || e.id === me) hud.feed(`${nm(S.byId[e.by])} が ${nm(S.byId[e.id])} を起こした`, 'ok'); break;
        case 'bandaged': if (e.id === me) au.sfx('bandage', null); else { const a = S.byId[e.id]; if (a && this._nearCam(a, 8)) au.sfx('bandage', [a.x, a.y + 0.9, a.z], { vol: 0.35 }); } break;
        // 息が切れた（あえぐ）: 近くの人にも小さく聞こえる
        case 'gasp': if (e.id === me) au.sfx('gasp', null, { vol: 0.8 }); else { const a = S.byId[e.id]; if (a && this._nearCam(a, 7)) au.sfx('gasp', [a.x, a.y + 1.5, a.z], { vol: 0.3 }); } break;
        case 'exhale': if (e.id === me) au.sfx('exhale', null, { vol: 0.6 }); break;
        case 'inhale': if (e.id === me) au.sfx('inhale', null, { vol: 0.6 }); break;
        // 跳ぶ: 踏み切りの体と装備の音（布・バックル・弾倉・銃）＋床の材質の足音
        case 'jump': { const a = S.byId[e.id]; if (!a) break; const mine = a === p;
          if (!mine && Math.hypot(a.x - this.cam.x, a.z - this.cam.z) > 26) break;
          au.sfx('jumpUp', mine ? null : [a.x, a.y + 1, a.z], { vol: mine ? 0.55 : 0.7, verb: mine ? 0.12 : 0.3 });
          au.step(e.f || 'hard', mine ? null : [a.x, a.y, a.z], mine ? 1.1 : 0.9); break; }
        // 置いた物（置ける盾・有刺鉄線）
        case 'depset': this._waterFx(e.x, e.y, e.z, 0.8, true); au.sfx(e.k === 'wire' ? 'impMetal' : 'barricade', [e.x, e.y + 0.3, e.z], { vol: e.id === me ? 0.55 : 0.8, rate: e.k === 'wire' ? 1.4 : 0.8 }); break;
        case 'depbreak': if (e.why !== 'pick') { fx.debris(e.x, e.y, e.z, e.k === 'wire' ? [0.55, 0.56, 0.54] : [0.24, 0.26, 0.25]); au.sfx('impMetal', [e.x, e.y, e.z], { vol: 1, rate: 0.7 }); } else au.sfx('draw', [e.x, e.y, e.z], { vol: 0.5 }); break;
        case 'dephit': au.sfx('impMetal', [e.x, e.y, e.z], { vol: 0.8, rate: 1.3 }); break;
        // ヘルメット・顔の盾で弾がはじかれた（金属の高い音。撃たれた本人には近く大きく）・防弾板に当たった（鈍い音）
        case 'rico': if (e.x != null) au.sfx('impMetal', e.id === me ? null : [e.x, e.y, e.z], { vol: e.id === me ? 0.9 : 0.7, rate: 1.7 }); break;
        case 'plate': if (e.x != null) au.sfx('plateHit', e.id === me ? null : [e.x, e.y, e.z], { vol: e.id === me ? 0.8 : 0.6 }); break;
        // 構えの切り替え: 服のこすれ（伏せるときは低く重め）。ほかの人のは近くだけ（伏せ 14m・しゃがむ/立つ 8m）
        // 構えの切り替え（11-27 14:29「音は重厚感とリアルさ」）: 伏せる（ひざと胸が地面に落ちる・装備が跳ねる）・伏せから起きる・しゃがむ・立つ
        case 'stance': {
          const a = S.byId[e.id], from = a && a._stPose != null ? a._stPose : 0; if (a) a._stPose = e.pose;
          const nm = e.pose === 2 ? 'stProne' : from === 2 ? 'stRise' : e.pose === 1 ? 'stCrouch' : 'stStand';
          if (e.id === me) au.sfx(nm, null, { vol: e.pose === 2 ? 0.6 : 0.42, verb: 0.12 });
          else if (e.x != null) {
            const dd = Math.hypot(e.x - this.cam.x, e.z - this.cam.z);
            if ((e.pose === 2 || from === 2) && dd < 16) au.sfx(nm, [e.x, e.y + 0.4, e.z], { vol: 0.65, verb: 0.3 });
            else if (dd < 9) au.sfx(nm, [e.x, e.y + 0.9, e.z], { vol: 0.45, verb: 0.3 });
          }
          break;
        }
        // バイポッドを立てた・たたんだ（11-27 16:35）
        case 'bipod': { const mine = e.id === me; if (!mine && Math.hypot(e.x - this.cam.x, e.z - this.cam.z) > 14) break; au.sfx(e.on ? 'bipOn' : 'bipOff', mine ? null : [e.x, e.y + 0.6, e.z], { vol: mine ? 0.5 : 0.55, verb: mine ? 0.12 : 0.3 }); break; }
        // 乗り越え: 手を縁につく・体を振り上げる布と装備・向こうへ足をつく
        case 'vault': { const a = S.byId[e.id]; if (!a) break; const mine = a === p; if (!mine && Math.hypot(e.x - this.cam.x, e.z - this.cam.z) > 22) break;
          au.sfx('vaultS', mine ? null : [e.x, e.y + 1, e.z], { vol: mine ? 0.6 : 0.7, verb: mine ? 0.12 : 0.3 }); break; }
        // リロードを途中でやめた（自分だけ。手を止める小さな音）
        case 'reloadx': { const a = S.byId[e.id]; if (e.id === me) this._rl = null; if (a && a._rlSnd) { for (const h of a._rlSnd) try { h.stop(0.03); } catch (er) { /* 済み */ } a._rlSnd = null; a._rlSeq = false; } if (e.id === me) { au.sfx('click', null, { vol: 0.25, rate: 0.9 }); if (e.c) au.sfx('rlPouch', null, { vol: 0.4, rate: 1.2 }); } break; }
        case 'wire': { const near = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); if (near < 30) au.sfx('impMetal', e.id === me ? null : [e.x, e.y, e.z], { vol: e.id === me ? 0.35 : 0.55, rate: 1.6 + Math.random() * 0.3 }); break; }
        // 着地: 自分なら画面が揺れる。高い所から落ちたほど重い音（まわりにも聞こえる）
        case 'fall': {
          const big = (e.h || 0) > 2;
          //  体の重さと装備がいっせいに跳ねる音＋床の材質の足音（11-27 14:29: 音は重厚感とリアルさを優先）
          if (e.id === me) { au.sfx(big ? 'fallLand' : 'jumpLand', null, { vol: big ? 1 : 0.62, verb: 0.15 }); au.step(e.f || 'hard', null, big ? 2.2 : 1.5); if (big) { this.shake = Math.min(1, this.shake + 0.25 + 0.1 * e.h); this._heatUp(0.3); } }
          else if (e.x != null) {
            // ほかの人の着地: 高いほど重く遠くまで（跳んだだけの軽い着地も近くなら聞こえる）
            const dd = Math.hypot(e.x - this.cam.x, e.z - this.cam.z);
            if (big && dd < 35) { au.sfx('fallLand', [e.x, e.y + 0.4, e.z], { vol: Math.min(1.1, 0.5 + e.h * 0.15), verb: 0.4 }); au.step(e.f || 'hard', [e.x, e.y, e.z], 1.6); }
            else if (!big && dd < 24) { au.sfx('jumpLand', [e.x, e.y + 0.4, e.z], { vol: 0.6, verb: 0.3 }); au.step(e.f || 'hard', [e.x, e.y, e.z], 1.1); }
          }
          break;
        }
        case 'throw': { if (e.hand) break; const a = S.byId[e.id]; au.sfx('throw', a === p ? null : [a.x, a.y + 1.5, a.z], { vol: e.under ? 0.4 : 0.6, rate: e.under ? 0.8 : 1 }); break; }
        // ピンを抜いた（投げ物を握った）: 自分だけ小さな金属の音
        case 'pin': if (e.id === me) au.sfx('click', null, { vol: 0.5, rate: 1.7 }); break;
        case 'bounce': if (!this._waterFx(e.x, e.y, e.z, Math.min(0.6, e.v / 12), e.v > 1 ? true : null) && e.v > 2) au.sfx('nadeBounce', [e.x, e.y, e.z], { vol: Math.min(1, e.v / 8) }); break;
        case 'launch': { const a = S.byId[e.id]; if (!a) break;
          if (e.type === 'rpg') {
            // RPG: 低い噴射の音と、後ろへ噴き出す煙（後方の噴射）
            au.sfx('launch', a === p ? null : [a.x, a.y + 1.4, a.z], { vol: 1, rate: 0.72 }); au.sfx('air', a === p ? null : [a.x, a.y + 1.4, a.z], { vol: 0.6, rate: 0.5 });
            const bx = -Math.sin(a.yaw), bz = -Math.cos(a.yaw);
            // 煙の尾の始まり（撃った所から）
            if (e.n != null) (this._rkL || (this._rkL = new Map())).set(e.n, [a.x + Math.sin(a.yaw) * 0.9, a.y + 1.5, a.z + Math.cos(a.yaw) * 0.9]);
            for (let i = 0; i < 6; i++) fx.smoke(a.x + bx * (0.8 + i * 0.35), a.y + 1.45 - i * 0.05, a.z + bz * (0.8 + i * 0.35), 0.5 + i * 0.08, [0.78, 0.77, 0.74], 0.4, 2.2);
            if (a === p) this.shake = Math.max(this.shake, 0.45);
            break;
          }
          au.sfx('launch', a === p ? null : [a.x, a.y + 1.4, a.z], { vol: 0.9 }); if (a === p) { this.shake = Math.max(this.shake, 0.3); if (this.vm.on) { const mz = this.vm.out.muzzle, f = this.vm.out.fwd; fx.smoke(mz[0] + f[0] * 0.1, mz[1], mz[2] + f[2] * 0.1, 0.25, [0.75, 0.74, 0.7], 0.25, 1.2); } } break; }
        case 'shieldhit': { const mine = e.id === me; au.sfx('plateHit', mine ? null : [e.x, e.y, e.z], { vol: mine ? 0.85 : 0.55 }); if (mine) { this.shake = Math.min(1, this.shake + (e.less ? 0.08 : 0.22)); const src = S.byId[e.by]; if (src) hud.damageFrom(Math.atan2(src.x - p.x, src.z - p.z)); } if (e.by === me) au.ui('hitArmor'); break; }
        case 'peek': if (e.id === me) { this.pkYaw = 0; this.pkPitch = e.door >= 0 ? 0.08 : 0; this.pkEnd = false; this.adsOn = false; au.sfx('mirror', null, { vol: 0.35 }); } break;
        case 'peekend': if (e.id === me) this.pkEnd = false; break;
        case 'longsel': if (e.id === me) au.sfx('draw', null, { vol: 0.5 }); break;
        case 'm320sel': if (e.id === me) { au.sfx('fmode', null, { vol: 0.5 }); hud.showBanner(`${ROUND_NAME[e.sel] || e.sel} ×${e.n ?? 0}`, 900); } break;
        case 'gearsel': if (e.id === me) au.sfx('draw', null, { vol: 0.3 }); break;
        case 'gearhint': if (e.id === me) hud.showBanner(`${GEAR[e.g] ? GEAR[e.g].name.replace(/（.*）/, '') : ''}<br><small>扉や壁を見て「調べる」を長押し</small>`, 2200); break;
      }
    }
    if (this._rebuild && this._rebuild.size) { this.r.rebuildCells([...this._rebuild], S); this._rebuild.clear(); }
  }
  _allBroken() { return []; }
  _gunFrame(a) { const e = this.av.list.find(x => x.a === a); return e && e.gun ? e.gun.f : null; }
  _anyOfficer(not, team) {
    const list = this.S.actors.filter(a => a.kind === 'swat' && a.ai && a.alive && !a.down && a !== not && (!team || team === 'gold' || a.ai.squad === team));
    return list[0] || null;
  }
  // 声と字幕
  _say(a, line, mine = false, who) {
    const L = LINES[line];
    if (!L) return;
    const now = performance.now();
    const key = (a ? a.id : 'x') + line;
    if (this.lastSub[key] && now - this.lastSub[key] < 2500) return;
    this.lastSub[key] = now;
    const v = L.v ? L.v[Math.floor(Math.random() * L.v.length)] : null;
    const speaker = who || (a ? (a === this.p ? (this.p.name || 'リード') : a.kind === 'swat' ? a.name : a.kind === 'sus' ? '容疑者' : a.kind === 'civ' ? '市民' : a.name) : '');
    const col = a && a.kind === 'sus' ? '#ff8a7a' : a && a.kind === 'civ' ? '#9fe0a0' : who === 'TOC' ? '#ffd27a' : '#9cd0ff';
    const idx = L.v ? L.v.indexOf(v) : 0;
    this.hud.subtitle(speaker, (L.ja && L.ja[idx]) || L.ja[0], col);
    const voice = a ? (a.kind === 'swat' ? (a === this.p ? 'p' : 'o' + ((a.ai && a.ai.slot) || 0)) : a.kind === 'sus' ? 's' + (a.id % 3) : 'c' + (a.id % 3)) : 'toc';
    this.au.voice(line, idx, voice, a && a !== this.p ? [a.x, a.y + 1.6, a.z] : null, { radio: !a || who === 'TOC' || (a.kind === 'swat' && a !== this.p && Math.hypot(a.x - this.p.x, a.z - this.p.z) > 12) });
  }
  // 倒れた・復帰した・ラウンドが変わった: 押しっぱなしの状態（リーン・しゃがみ・ADS・ダッシュの固定・カメラ）を戻す
  _resetControls() {
    this.adsOn = false; this.leanSide = 0; this.stance = 0;
    this.camView = null; this.droneId = null; this.pkEnd = false;
    const inp = this.app.input; if (inp) { inp.sprintLock = false; inp.sprintArm = false; if (inp.onStick) inp.onStick(null); if (inp.radial) inp.closeRadial(); }
    if (this.p) { this.p.lean = 0; this.p.ads = 0; this.p.low = 0; }
  }
  _onDeath() {
    this.dead = true; this._dc = null; this.deathK = 1;
    this._resetControls();
    this.kiaT = this.time;
    this.hud.showBanner(this.S.war ? 'KIA' : this.S.pvp ? (this.S.m.kind === 'tdm' ? 'KIA — 4秒後に復帰' : 'KIA — 観戦中') : 'KIA — 観戦中', 3000, 'bad');
    this.au.deafen(1.5);
  }

  // スコープのきらめき: 相手の銃の向きとこちらへの向きが近いほど強い（約 25° まで）。壁の向こうは光らない（0.25 秒ごとに見通しを調べる）
  _glints(dt) {
    const S = this.S, cam = this.cam, me = this.p;
    if (!cam) return;
    this._glT = (this._glT || 0) + dt;
    const recheck = this._glT > 0.25; if (recheck) this._glT = 0;
    const vis = this._glVis || (this._glVis = new Map());
    for (const a of S.actors) {
      if (a === me || !a.alive || a.down || (a.ads || 0) < 0.6 || a.team === me.team) continue;
      const wi = curWeapon(a); if (!wi) continue;
      const o = opticOf(wi); if (!o.scope) continue;
      const zs = zoomsOf(wi.att); if (Math.max(zoomOf(wi), ...(zs || [0])) < 6) continue; // 倍率を変えられるスコープは、いちばん高い倍率で決める
      const e = eyeOf(S, a), dx = cam.x - e[0], dy = cam.y - e[1], dz = cam.z - e[2], d = Math.hypot(dx, dy, dz);
      if (d < 4) continue;
      const cp = Math.cos(a.pitch), fx = Math.sin(a.yaw) * cp, fy = Math.sin(a.pitch), fz = Math.cos(a.yaw) * cp;
      const dot = (fx * dx + fy * dy + fz * dz) / d;
      if (dot < 0.9) { vis.delete(a.id); continue; }
      if (recheck || !vis.has(a.id)) vis.set(a.id, warLos(this.w, e[0], e[1], e[2], cam.x, cam.y, cam.z));
      if (!vis.get(a.id)) continue;
      // 大きさ（12-03 16:48「光で体全体隠れてる。ちゃんとスコープの反射にとどめて」）:
      //  前は見かけの角度で 芯 約 0.9°（半径。100m で 1.6m）・にじみ 2.6 倍 → 体より大きかった。
      //  いまは対物レンズの大きさ（半径 3cm）と、画面で 1.3 画素（半径）の大きいほう。にじみは芯の 2 倍・画面で 3 画素まで、うすく。
      //  のぞいて拡大すると画素が細かくなるので、レンズの大きさに近づく（体は大きく見え、光はレンズの所だけ）
      const k = Math.pow((dot - 0.9) / 0.1, 2), fl = 0.8 + 0.2 * Math.sin(this.time * 9 + a.id);
      const fov = cam.fov || 55 * DEG, pxW = glintPx(d, fov, this.app.stage ? this.app.stage.h : 390), pxB = this.r.canvas ? glintPx(d, fov, this.r.canvas.height) : pxW;
      // 置き場所: 描いている銃のスコープの対物レンズの前（銃の形の optic.zf）。遠くて銃を描いていなければ、目の 0.5m 前
      let x, y, z, lens;
      const gf = this._gunFrame(a), gm = gf && gunModel(wi.id, wi.att || {}), op = gm && gm.pts && gm.pts.optic;
      if (gf && op && op.scope) {
        const zf = (op.zf != null ? op.zf : op.z + (op.z - op.zb)) + 0.004, oy = op.y; lens = op.rf || op.r;
        x = gf.p[0] + gf.u[0] * oy + gf.f[0] * zf; y = gf.p[1] + gf.u[1] * oy + gf.f[1] * zf; z = gf.p[2] + gf.u[2] * oy + gf.f[2] * zf;
      } else { x = e[0] + fx * 0.5; y = e[1] + fy * 0.5 - 0.01; z = e[2] + fz * 0.5; }
      const { core, halo } = glintSize(d, pxW, k, lens, pxB);
      const life = Math.max(0.02, dt * 1.05);
      this.fx.add({ x, y, z, vx: 0, vy: 0, vz: 0, life, s0: core, s1: core, c: [14 * k * fl, 13.3 * k * fl, 11.2 * k * fl, 1], add: true, sh: 0 });
      this.fx.add({ x, y, z, vx: 0, vy: 0, vz: 0, life, s0: halo, s1: halo, c: [1.1 * k * fl, 1.04 * k * fl, 0.88 * k * fl, 1], add: true, sh: 0 });
    }
  }

  // ステップの前の位置（描くときの補間に使う）
  // 乗り物: 補間した様子（描く・カメラ）
  _vehLerp(v) {
    const q = this._prevVeh && this._prevVeh.get(v.id), k = 1 - (this._alpha ?? 1);
    if (!q || k <= 0.001 || Math.hypot(q[0] - v.x, q[2] - v.z) > 3) return v;
    const ang = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    let wh = q[6] - v.wheel; if (wh > Math.PI) wh -= Math.PI * 2; if (wh < -Math.PI) wh += Math.PI * 2;
    return { ...v, x: v.x + (q[0] - v.x) * k, y: v.y + (q[1] - v.y) * k, z: v.z + (q[2] - v.z) * k, yaw: ang(v.yaw, q[3]), pitch: ang(v.pitch, q[4]), roll: ang(v.roll, q[5]), wheel: v.wheel + wh * k };
  }
  // 矢印ボタンで運転しているか（地上の乗り物の運転席。空の乗り物はスティックのまま）
  _arrowDrive() { const S = this.S, p = this.p; if (!S || !S.war || !p || !p.veh || !p.alive || this.app.settings.vehCtl !== 'arrows') return false; const s = seatOf(S, p), v = vehById(S, p.veh.id); return !!(s && s.drive && v && (VEH[v.type].cat || 'ground') !== 'air'); }
  // 戦車の砲手か（弾の切り替え・照準のぞき）
  _tankGunner() { const S = this.S, p = this.p; if (!S.war || !p || !p.alive || !p.veh) return false; const v = vehById(S, p.veh.id), s = seatOf(S, p); return !!(v && s && s.gun && VEH[v.type].tank); }
  // 戦車の砲塔の上の点（砲塔の中心からの x・高さ・z。砲塔といっしょに回る）
  _turretPt(v, x, y, z) {
    const T = VEH[v.type].turret, t = v.tYaw || 0, c = Math.cos(t), s = Math.sin(t);
    return vehToWorld(v, T.x + x * c + z * s, T.y + y, T.z + z * c - x * s);
  }
  // 砲塔・銃座の見る向き（12-04 12:23「カメラ操作の滑らかさや緻密さが阻害される…引っかかるような感覚」）:
  //  前は試合のステップ（1/60 秒）ごとの砲塔の向きをそのまま使い、描くこまと合わず段々に動いた。描くこまごとに、試合と同じ速さの上限で
  //  指の向きへ寄せる（同じ式なので試合の砲塔と同じ所へ着く）。試合の向きから離れたら（ステップが遅れた・乗り直した）寄せ直す
  // 照準をのぞいて撃つ砲・銃座（見る向き＝砲の向き）: 指で回した向きが、砲より先へ 0.08 秒分（回る速さ × 0.08）より行かない。
  //  12-05 00:18「勝手に動きすぎるし細かい狙いも付けれない」: 前は指の向きが先へいくらでも行き、砲（見ている向き）が遅れて追いかけ、
  //  指を止めても視界が動き続けて行き過ぎた。今は指を止めればすぐ止まり、細かく動かせば細かく動く（回る速さの上限はそのまま）
  _leadClamp(gy, gp, rate) {
    const L = Math.max(0.02, rate * 0.08), d = Math.atan2(Math.sin(this.yaw - gy), Math.cos(this.yaw - gy));
    if (Math.abs(d) > L) this.yaw = gy + Math.sign(d) * L;
    const e = this.pitch - gp; if (Math.abs(e) > L) this.pitch = gp + Math.sign(e) * L;
  }
  _turretView(v, dt) {
    const T = VEH[v.type].turret, w = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const ty = v.tYaw || 0, tp = v.tPitch || 0;
    let q = this._tv;
    if (!q || q.id !== v.id) q = this._tv = { id: v.id, y: ty, p: tp };
    const want = w(this.yaw - v.yaw), wp = Math.max(T.pitch[0], Math.min(T.pitch[1], this.pitch)), r = T.rate * dt;
    q.y = w(q.y + Math.max(-r, Math.min(r, w(want - q.y))));
    q.p = q.p + Math.max(-r, Math.min(r, wp - q.p));
    const ey = w(ty - q.y), ep = tp - q.p, lim = T.rate * 0.03; // 1 ステップ半ほど
    if (Math.abs(ey) > lim) q.y = w(q.y + ey - Math.sign(ey) * lim);
    if (Math.abs(ep) > lim) q.p = q.p + ep - Math.sign(ep) * lim;
    return q;
  }
  // 運転席の一人称か（装甲車で照準をのぞいている間は、砲塔の照準器。運転手の目ではない）
  _drvOn(p) { return !!(p && p.veh && this.vehFP && this._isDriver(p) && driverSeat(this.S, p) && !(this.adsOn && seatView(this.S, p) === 'tgun')); }
  _drvCam(p, dt) {
    const v0 = vehById(this.S, p.veh.id); if (!v0) return null;
    const cam = driverCam(this, p, v0, this._vehLerp(v0), dt); this._wasVeh = true;
    if (this.wv) this.wv.ready(v0.type, cam.drv.alt, cam.drv.glove, cam.drv.sleeve);
    return cam;
  }
  _vehCam(p, dt) {
    const v0 = vehById(this.S, p.veh.id); if (!v0) return null;
    const v = this._vehLerp(v0), D = VEH[v.type], s = seatOf(this.S, p);
    // 運転席に座ったら、一人称の車内を先に作っておく（視点のボタンを押したこまを重くしない。試験機で 3〜13ms）
    if (s && s.drive && this.wv && this.wv.mesh[v.type] && !this.wv.mesh[v.type].hand) this.wv.ready(v.type, this.drvAlt || '', this.vm.glove, this.vm.sleeve);
    // 外からの視点の広さとカメラの距離（12-04 12:05「乗り物乗ってる時の視野角（カメラ距離？）変えれるようにして」。設定 vehFov・vehDist）
    const st0 = this.app.settings, vk = { f: (st0.vehFov ?? 100) / 100, d: (st0.vehDist ?? 100) / 100 };
    // 戦車の車長: 砲塔の上の覗き窓から（自分の目。見回しは自由）。構えのボタンで 3 倍、視点のボタンで熱線の像。撃つボタンで上の機関銃（見ている向きへ回る）
    if (s && s.cmdr) {
      // 上下は機関銃の届く範囲まで（12-05 03:24: 前は -0.5 まで見下ろせたが銃は -0.2 までで、下を狙うと弾が上へ外れた）
      const CP = (D.cmg && D.cmg.pitch) || [-0.5, 0.6];
      this.pitch = Math.max(Math.max(-0.5, CP[0]), Math.min(Math.min(0.6, CP[1]), this.pitch));
      const T = D.turret, P = this._turretPt(v, -0.55, T.top + 0.62, -0.45);
      return { x: P[0], y: P[1], z: P[2], yaw: this.yaw, pitch: this.pitch, roll: 0, fov: (this.adsOn ? 62 / 3 : 64) * DEG };
    }
    // 戦車の砲手の照準をのぞく（構えのボタン）: 砲の横の照準から、砲の向いている向き（砲は回る速さに上限があるので遅れてついてくる）。4 倍
    //  装甲車（砲塔の機関砲。運転しながら撃つ席。12-11 11:11「LAV もADSボタンでズームできるように」）も同じく照準をのぞく（3 倍）
    if (s && s.gun && D.turret && (D.tank || s.drive || s.tps) && this.adsOn) {
      const T = D.turret; this.pitch = Math.max(T.pitch[0], Math.min(T.pitch[1], this.pitch));
      const P = this._turretPt(v, 0.35, T.gy + 0.8, 1.0), tv = this._turretView(v0, dt); // 砲身が映らない高さ（砲の軸より 0.8m 上）
      this._leadClamp(v.yaw + tv.y, tv.p, T.rate);
      return { x: P[0], y: P[1], z: P[2], yaw: v.yaw + tv.y, pitch: tv.p, roll: 0, fov: 62 / (D.tank ? 4 : 3) * DEG, sight: true };
    }
    // 運転しながら上の砲を撃つ（装甲車）・戦車の砲手（外から）: 見る向きが狙う向き。カメラは車の後ろの上から、その向きのまま（照準の真ん中の先を砲が狙う）
    if (s && s.gun && (s.drive || s.tps)) {
      this.pitch = Math.max(-0.55, Math.min(0.6, this.pitch));
      // 12-05 03:24「距離が遠く視野が広すぎる」: 少し近く・低く・狭く（前は 車長の 1.25 倍・屋根の 1.0m 上・62°）
      const yaw = this.yaw, pt = this.pitch, dist = Math.max(6, D.L * 1.1) * vk.d;
      const tx = v.x, ty = v.y + D.H + 0.8, tz = v.z;
      let cx = tx - Math.sin(yaw) * Math.cos(pt) * dist, cy = ty - Math.sin(pt) * dist, cz = tz - Math.cos(yaw) * Math.cos(pt) * dist;
      cy = Math.max(cy, heightAt(this.w, cx, cz) + 0.6);
      const o = camClear(this.w, tx, ty, tz, cx, cy, cz, CAM_CLR); cx = o[0]; cy = o[1]; cz = o[2];
      return { x: cx, y: cy, z: cz, yaw, pitch: pt, roll: 0, fov: 58 * DEG * vk.f };
    }
    // 運転中に見回していない（1.2 秒）: 車の後ろへゆっくり戻す
    if (s && s.drive && this.time - (this._lookAt ?? -9) > 1.2 && Math.abs(v.spd) > 1.5) {
      const d = Math.atan2(Math.sin(v.yaw - this.yaw), Math.cos(v.yaw - this.yaw));
      this.yaw += d * Math.min(1, dt * 2.2);
      this.pitch += (-0.12 - this.pitch) * Math.min(1, dt * 1.5);
    }
    this.pitch = Math.max(-0.75, Math.min(0.55, this.pitch));
    const yaw = this.yaw, pt = this.pitch - 0.1, dist = Math.max(5, D.L * 1.35 + 0.5) * vk.d;
    const tx = v.x, ty = v.y + D.H + 0.25, tz = v.z;
    let cx = tx - Math.sin(yaw) * Math.cos(pt) * dist, cy = ty - Math.sin(pt) * dist, cz = tz - Math.cos(yaw) * Math.cos(pt) * dist;
    // 地面・壁に入らない
    cy = Math.max(cy, heightAt(this.w, cx, cz) + 0.5);
    const o = camClear(this.w, tx, ty, tz, cx, cy, cz, CAM_CLR); cx = o[0]; cy = o[1]; cz = o[2];
    return { x: cx, y: cy, z: cz, yaw, pitch: Math.atan2(ty - 0.4 - cy, Math.hypot(tx - cx, tz - cz)), roll: 0, fov: 60 * DEG * vk.f };
  }
  // 乗り物の音（エンジン・タイヤ）と、壊れた車の火と煙
  // 航空機の音（遠くから聞こえ、近づくと高く・離れると低く。プロペラのうなり・ジェットの轟き）
  _airSnd(dt) {
    const S = this.S, A = S.air; if (!A || !A.length || !this.au.veh) return;
    const c = this.cam;
    for (const p of A) {
      const dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z, d = Math.hypot(dx, dy, dz) || 1;
      if (d > 2600) continue;
      // 近づく速さ（音の高さのずれ）
      const vr = -((p.dx * p.v) * dx + (p.vy || 0) * dy + (p.dz * p.v) * dz) / d, dop = 343 / Math.max(120, 343 - vr);
      const vol = Math.min(1.4, 2.2 * Math.pow(Math.max(0, 1 - d / 2600), 1.6) + 140 / (d + 60)) * (p.st === 'fall' ? 0.8 : 1);
      this.au.veh('air' + p.id, p.k === 'cargo' ? 'airProp' : 'airJet', [p.x, p.y, p.z], dop * (p.st === 'fall' ? 0.85 : 1), vol, { ref: 60, maxD: 3000 });
    }
  }
  _vehFx(dt) {
    const S = this.S, R = this._rpm || (this._rpm = new Map()); this._tYawPrev = this._tYawPrev || new Map();
    this._vfxT = (this._vfxT || 0) - dt;
    const puff = this._vfxT <= 0; if (puff) this._vfxT = 0.09;
    for (const v of S.veh) {
      const D = VEH[v.type], dc = Math.hypot(v.x - this.cam.x, v.z - this.cam.z);
      if (v.dead) {
        if (puff && dc < 300 && v.deadT < 24) { const f = v.deadT < 14 ? 1 : Math.max(0, (24 - v.deadT) / 10); if (f > 0) { this.fx.flame(v.x, v.y + 1.1, v.z, 0.9 * f); this.fx.smoke(v.x, v.y + 1.8, v.z, 1.3, [0.12, 0.11, 0.1], 0.5 * f, 6); } }
        continue;
      }
      // 傷んだ車: 機関から煙（半分より下は白い煙、4 分の 1 より下は黒い煙と火。12-04 03:41「破壊進行の仕方も」）
      if (puff && dc < 250 && v.hp < v.hp0 * 0.25) { const p = [v.x + Math.sin(v.yaw) * D.L * (D.tank ? -0.38 : 0.32), v.y + (D.tank ? 1.5 : 1.3), v.z + Math.cos(v.yaw) * D.L * (D.tank ? -0.38 : 0.32)]; if (Math.random() < 0.5) this.fx.flame(p[0], p[1], p[2], 0.35); }
      if (puff && dc < 250 && v.hp < v.hp0 * 0.5) { const p = [v.x + Math.sin(v.yaw) * D.L * 0.32, v.y + 1.3, v.z + Math.cos(v.yaw) * D.L * 0.32]; this.fx.smoke(p[0], p[1], p[2], 0.7, v.hp < v.hp0 * 0.25 ? [0.16, 0.15, 0.14] : [0.62, 0.62, 0.62], 0.35, 3); }
      const on = v.seats[0] != null;
      if (!on || dc > 400) { R.delete(v.id); continue; }
      // エンジンの回り: 4 段の自動変速（段が上がると回転が下がる）。踏み込むと少し上がる
      const f = Math.min(1, Math.abs(v.spd) / D.vmax), g = Math.min(3, Math.floor(f * 4)), x = f * 4 - g;
      let rk = Math.abs(v.spd) < 0.3 ? 0 : 0.2 + 0.65 * x * (g === 3 ? 0.85 : 1);
      rk += 0.16 * Math.abs(v.thr || 0);
      let rpm = R.get(v.id) ?? rk; rpm += (rk - rpm) * Math.min(1, dt * 6); R.set(v.id, rpm);
      // 乗り物ごとの機関の音（12-04 03:46）: 機関の場所（戦車・装甲車は後ろ）、回転での高さの上がり方（単気筒は高く回る・タービンはなめらか）
      const SND = VEH_SND[v.type] || VEH_SND.humvee, fwd = [Math.sin(v.yaw), Math.cos(v.yaw)], ez = D.L * SND.at;
      this.au.veh('e' + v.id, SND.eng, [v.x + fwd[0] * ez, v.y + 0.9, v.z + fwd[1] * ez], SND.r0 + SND.rk * rpm, (0.32 + 0.3 * Math.abs(v.thr || 0) + 0.25 * rpm) * SND.vol);
      // 履帯（戦車）はガチャガチャ、車輪は路面の音
      if (D.tracked) { if (Math.abs(v.spd) > 0.3 || Math.abs(v.steer || 0) > 0.2) this.au.veh('r' + v.id, 'vehTracks', [v.x, v.y + 0.4, v.z], 0.45 + Math.max(Math.abs(v.spd) / D.vmax, Math.abs(v.steer || 0) * 0.35) * 1.1, Math.min(1, 0.3 + Math.abs(v.spd) / 8) * 0.7); }
      else if (Math.abs(v.spd) > 0.5) this.au.veh('r' + v.id, 'vehRoad', [v.x, v.y + 0.3, v.z], 0.8 + f * 0.5, Math.min(1, Math.abs(v.spd) / 12) * 0.5);
      // 砲塔・銃座を回す電動機（回っている間）
      if (D.turret) { const pt = this._tYawPrev.get(v.id) ?? (v.tYaw || 0), dyw = Math.abs(Math.atan2(Math.sin((v.tYaw || 0) - pt), Math.cos((v.tYaw || 0) - pt))) / Math.max(1e-3, dt); this._tYawPrev.set(v.id, v.tYaw || 0); if (dyw > 0.08 && (D.tank || D.apc)) this.au.veh('t' + v.id, 'vehTurret', [v.x, v.y + D.H * 0.8, v.z], 0.85 + Math.min(0.5, dyw * 0.5), Math.min(0.22, dyw * 0.3)); }
    }
    this.au.vehSweep();
  }
  _tgunAim(p) {
    const v = vehById(this.S, p.veh.id); if (!v) return {};
    if (this.cam && this.cam.sight) { this._gunAt = { id: v.id, yaw: this.yaw, pitch: this.pitch, t: this.time }; return { yaw: this.yaw, pitch: this.pitch }; } // 照準をのぞいている: 見る向きがそのまま砲の向き
    // 運転席の一人称（0.1.162）: 照準をやめても、砲は狙っていた向きのまま。見回すと、運転手の見ている先へ向く
    { const k = this._gunAt; if (k && this.cam && this.cam.drv && k.id === v.id && !(this._lookAt > k.t)) return { yaw: k.yaw, pitch: k.pitch }; this._gunAt = null; }
    // 外から: 照準の真ん中の線が最初に当たる物（地形・建物・車・人。前は地形と建物だけで、車や人を狙うと線がその向こうの地面まで抜け、
    //  カメラ（砲より 2m ほど上）と砲の高さの差で弾が狙った物の手前の下へ行った: 12-05 00:21「直撃しても何もダメージがない」）を砲が狙う
    const c = this.cam, cp = Math.cos(c.pitch), dx = Math.sin(c.yaw) * cp, dy = Math.sin(c.pitch), dz = Math.cos(c.yaw) * cp;
    const t = this._aimHit(c.x, c.y, c.z, dx, dy, dz, 900, v.id);
    const ax = c.x + dx * t, ay = c.y + dy * t, az = c.z + dz * t, T = VEH[v.type].turret;
    const P = vehToWorld(v, T.x, T.y + T.gy, T.z);
    const yaw = Math.atan2(ax - P[0], az - P[2]), pitch = Math.atan2(ay - P[1], Math.hypot(ax - P[0], az - P[2]));
    // 砲の上下の範囲の外を狙えない（12-05 03:24「砲台の上下とレクティルの上下の限界値が違うため向いてる方向に撃てない」）: 照準も戻す
    const cl = Math.max(T.pitch[0], Math.min(T.pitch[1], pitch));
    if (cl !== pitch) this.pitch += cl - pitch;
    return { yaw, pitch: cl };
  }
  // 乗り物の外からの視点で、車の中から見えない敵は描かない（12-05 03:24「距離が遠く視野が広すぎるせいか、低いオブジェクトなどであれば
  //  裏にいる敵が見えてしまう」）: 車の屋根の上（ハッチの高さ）から、敵の頭と胸のどちらにも見通しが無ければ隠す。300m まで・0.2 秒ごと
  _vehOccl() {
    const S = this.S, p = this.p;
    if (!p || !p.alive || p.down || !p.veh || !this.cam) return null;
    const sv = seatView(S, p), third = (sv === 'tgun' && !this.cam.sight && !this.cam.drv) || ((sv === 'third' || sv === 'arms') && !this._fpOn(p));
    if (!third) return null;
    const v = vehById(S, p.veh.id); if (!v) return null;
    const D = VEH[v.type], ey = v.y + D.H + 0.25, O = this._vocc || (this._vocc = { set: new Set(), t: new Map() });
    for (const a of S.actors) {
      if (a.team === p.team || !a.alive || a.isDrone || (a.veh && a.vHide)) { O.set.delete(a.id); continue; }
      const d = Math.hypot(a.x - v.x, a.z - v.z); if (d > 300 || d < 6) { O.set.delete(a.id); continue; }
      const last = O.t.get(a.id); if (last != null && this.time - last < 0.2) continue;
      O.t.set(a.id, this.time);
      const hh = a.st > 1.5 ? 0.35 : a.st > 0.5 ? 1.1 : 1.55;
      const ok = warLos(this.w, v.x, ey, v.z, a.x, a.y + hh, a.z) || warLos(this.w, v.x, ey, v.z, a.x, a.y + hh * 0.6, a.z);
      if (ok) O.set.delete(a.id); else O.set.add(a.id);
    }
    return O.set;
  }
  // テイクダウンのカメラ（12-04 21:17「没入感、クオリティの高さが伺えるモーション」・「ゲームの流れや快適性が損なわれない範囲で」）:
  //  始めの 0.3 秒で自分の目から、二人の横（掛けた側の左）の少し後ろ 2.3m・胸の高さの少し上へ寄り、終わりの 0.3 秒で目へ戻る。
  //  見るのは二人の真ん中（伏せ・倒れた相手は低く）。壁があれば手前へ。指の見回しは止める（終われば元の向き）
  _tkCam(p, dt) {
    const S = this.S, t = p.tk, o = S.byId[t.o], K = TK[t.k]; if (!K) return null;
    const A = t.r === 'a' ? p : o, yaw = A && A.tk ? A.tk.yaw : p.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw), lx = fz, lz = -fx;
    const low = t.k === 'prone' || t.k === 'down', ox = o ? o.x : p.x, oz = o ? o.z : p.z;
    const cx = (p.x + ox) / 2, cz = (p.z + oz) / 2, cy = Math.max(p.y, o ? o.y : p.y) + (low ? 0.45 : 1.15);
    let qx = cx + lx * 2.0 - fx * 1.1, qz = cz + lz * 2.0 - fz * 1.1, qy = cy + (low ? 0.75 : 0.4);
    qy = Math.max(qy, heightAt(this.w, qx, qz) + 0.5);
    const c = camClear(this.w, cx, cy, cz, qx, qy, qz, CAM_CLR); qx = c[0]; qy = c[1]; qz = c[2];
    // 入り（0.3 秒）は目から横へ。戻り（0.34 秒）は横から肩ごし（頭の後ろ上）を通って目へ（まっすぐ戻すと体の中を通る）
    const kIn = sm01(t.t / 0.3), kOut = sm01((t.t - (K.dur - 0.34)) / 0.34), k = kIn * (1 - kOut);
    const e = eyeOf(S, p), pf = Math.sin(p.yaw), pz = Math.cos(p.yaw);
    let x, y, z;
    if (kOut <= 0) { x = e[0] + (qx - e[0]) * kIn; y = e[1] + (qy - e[1]) * kIn; z = e[2] + (qz - e[2]) * kIn; }
    else {
      const os = camClear(this.w, e[0], e[1], e[2], e[0] - pf * 0.6, e[1] + 0.28, e[2] - pz * 0.6, CAM_CLR);
      if (kOut < 0.6) { const u = sm01(kOut / 0.6); x = qx + (os[0] - qx) * u; y = qy + (os[1] - qy) * u; z = qz + (os[2] - qz) * u; }
      else { const u = sm01((kOut - 0.6) / 0.4); x = os[0] + (e[0] - os[0]) * u; y = os[1] + (e[1] - os[1]) * u; z = os[2] + (e[2] - os[2]) * u; }
    }
    const lyaw = Math.atan2(cx - x, cz - z), lp = Math.atan2(cy - y, Math.hypot(cx - x, cz - z));
    const w = (a, b) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    this.yaw = p.yaw; this.pitch = p.pitch;
    return { x, y, z, yaw: w(p.yaw, lyaw), pitch: p.pitch + (lp - p.pitch) * k, roll: 0, fov: vfovOf(this.app.settings.hfov) };
  }
  // 見る線が最初に当たる所までの距離（地形・建物・車・人。自分の車は除く）
  _aimHit(x, y, z, dx, dy, dz, max, skipVeh = -1) {
    let t = max;
    for (const h of warRay(this.w, x, y, z, dx, dy, dz, max)) if (h.t0 > 1 && h.t0 < t) t = h.t0;
    const hv = rayVeh(this.S, x, y, z, dx, dy, dz, t, skipVeh); if (hv && hv.t > 1 && hv.t < t) t = hv.t;
    for (const a of this.S.actors) {
      if (!a.alive || a.isDrone || (a.veh && (a.vHide || a.veh.id === skipVeh))) continue;
      const ox = a.x - x, oy = a.y + 0.85 - y, oz = a.z - z, tc = ox * dx + oy * dy + oz * dz;
      if (tc < 1 || tc > t) continue;
      if (ox * ox + oy * oy + oz * oz - tc * tc < 0.36) t = tc;
    }
    return t;
  }
  // 乗り物の砲・銃が今向いている向きで撃った弾が落ちる所（弾の速さと重さで落ちる道を、30 分の 1 秒ずつ追う。3 秒まで）。照準の輪とは別の小さな印で出す
  _gunPoint(p) {
    const S = this.S, v = p.veh && vehById(S, p.veh.id), s = v && seatOf(S, p); if (!v || !s) return null;
    const D = VEH[v.type], o = [0, 0, 0], d = [0, 0, 0];
    let vel;
    if (s.cmdr && D.cmg) { cmgMuzzle(v, o, d); vel = (MOUNTS[D.cmg.gun] || {}).vel || 860; }
    else if (s.gun && D.turret) {
      const T = D.turret, mode = MAIN[T.gun] ? (v.gunMode || 'ap') : null;
      turretMuzzle(v, o, d);
      vel = mode && mode !== 'mg' ? MAIN[T.gun][mode].vel : (MOUNTS[mode === 'mg' ? T.coax : T.gun] || {}).vel || 890;
    } else return null;
    let x = o[0], y = o[1], z = o[2], vx = d[0] * vel, vy = d[1] * vel, vz = d[2] * vel;
    const h = 1 / 30;
    for (let i = 0; i < 90; i++) {
      const nvy = vy - 9.8 * h, sx = vx * h, sy = (vy + nvy) / 2 * h, sz = vz * h, L = Math.hypot(sx, sy, sz);
      const t = this._aimHit(x, y, z, sx / L, sy / L, sz / L, L, v.id);
      if (t < L) return [x + sx / L * t, y + sy / L * t, z + sz / L * t];
      x += sx; y += sy; z += sz; vy = nvy;
    }
    return [x, y, z];
  }
  // HUD: 乗る・降りるのボタンと、乗っている車の様子
  // 遠くの撃ち合い（12-04 16:16「戦争感、ライブ感…前線以外の各所で起こるゲリラ的戦闘」）: 700m より先の銃声は 1 発ずつ鳴らさず、向き（8 つ）ごとに数えて、
  //  0.3 秒ごとにいちばん多い向きから遠い銃声を 1 つ（そこで本当に撃ち合っている所から。音の速さで遅れて届く）。1.8km まで
  _farShot(wid, pos) {
    const F = this._farF || (this._farF = Array.from({ length: 8 }, () => ({ n: 0, pos: null, wid: null })));
    const c = this.cam, k = Math.floor(((Math.atan2(pos[0] - c.x, pos[2] - c.z) + Math.PI) / (2 * Math.PI)) * 8) % 8;
    F[k].n++; F[k].pos = pos; F[k].wid = wid;
  }
  _farTick(dt) {
    const F = this._farF; if (!F) return;
    this._farT = (this._farT || 0) - dt; if (this._farT > 0) return;
    this._farT = 0.22 + Math.random() * 0.16;
    let b = null; for (const q of F) if (q.n > 0 && (!b || q.n > b.n)) b = q;
    if (!b) return;
    this.au.gun(b.wid, b.pos, { n: 0 });
    for (const q of F) q.n = Math.floor(q.n * 0.6);
  }
  // 一人称か（12-04 16:29「運転席以外は基本一人称でいい」）: 運転席は vehFP（最初は三人称）、ほかの席は psgFP（最初は一人称）。どちらも「視点」で切り替え
  _isDriver(p) { const s = p && p.veh && seatOf(this.S, p); return !!(s && s.drive); }
  _fpOn(p) { return this._isDriver(p) ? !!this.vehFP : this.psgFP !== false; }
  _vehView() {
    const S = this.S, p = this.p;
    if (!p || !p.alive || p.down) { this._boardId=null; return null; }
    if (p.veh) {
      const v = vehById(S, p.veh.id); if (!v) return null;
      const D = VEH[v.type], s = D.seats[p.veh.seat];
      const g = s && s.gun ? (v.gun || { heat: 0, lock: false }) : s && s.cmdr && D.cmg ? (v.cg || { heat: 0, lock: false }) : null; // 車長は上の機関銃の熱
      // 戦車の砲手: 今の弾（徹甲・榴弾・同軸の機関銃）と込め直し
      const tm = s && s.gun && D.tank ? (v.gunMode || 'ap') : null, gg = v.gun || {};
      const ammo = !tm ? '' : tm === 'mg' ? '' : `${tm === 'ap' ? '徹甲 APFSDS' : '榴弾 HE'} ・ ${gg.rl > 0 ? '装填中 ' + gg.rl.toFixed(1) + '秒' : '発射可'}`;
      return { state: 'in', lb: '降りる', name: D.name, seat: s ? s.nm : '', kmh: kmh(v), hp: Math.max(0, v.hp / v.hp0), prot: !!v.prot, view: seatView(S, p) === 'arms' && !this._fpOn(p) ? 'third' : seatView(S, p), heat: g && (!tm || tm === 'mg') ? g.heat : null, hot: !!(g && g.lock && (!tm || tm === 'mg')), gunName: s && s.gun ? (WEAPONS[tm === 'mg' ? D.turret.coax : D.turret.gun] || {}).name : s && s.cmdr && D.cmg ? (WEAPONS[D.cmg.gun] || {}).name || '' : '',
        apcDriver: !!(D.apc && s?.drive), tank: !!D.tank, vads: !!(s && s.gun && D.turret && (D.tank || s.drive || s.tps)), ammo, mode: tm, arrows: this._arrowDrive(), sight: !!(this.cam && this.cam.sight), drvfp: !!(this.cam && this.cam.drv), zoom: !!(s && s.cmdr && this.adsOn), th: !!(s && s.cmdr && this.cmdrTh),
        prof: profOf(D.cat || 'ground', !!(s && s.drive)), drive: !!(s && s.drive),
        // 席の見取り図: 車の大きさ・席の場所（+x 左・+z 前）・役割（運転・撃つ・車長・自分の銃・守られる）・乗っている人
        L: D.L, W: D.W, vtype: v.type,
        seats: this._seatMap(v) };
    }
    const v = this._boardCar();
    if (!v || this._boardId !== v.id) this._boardId = null;
    if (!v) return null;
    const full = !v.seats.some(id=>id==null) || Math.abs(v.spd)>4;
    return {state:full?'swap':'near', lb:full?'交代':'乗る', name:VEH[v.type].name,
      vtype:v.type, seats:this._boardId===v.id ? this._seatMap(v) : null};
  }
  _seatMap(v) {
    const {S,p}=this;
    return VEH[v.type].seats.map((q,i)=>{
      const id = v.seats[i], b = id == null ? null : S.byId?.[id], mine = b === p;
      return { n:q.nm, x:q.x, z:q.z, mine, taken:!!b && !mine, sq:!!b && b.squad===p.squad,
        swap:!!b && canSwapSeat(S,v,p,i), braking:v.swap?.seat===i && v.swap.id===p.id,
        role:q.drive && q.gun ? 'dg' : q.drive ? 'd' : q.gun ? 'g' : q.cmdr ? 'c' : q.fire ? 'f' : 'p',
        who:b && !mine ? b.name || '' : '' };
    });
  }
  _savePrev() {
    const P = this._prev || (this._prev = new Map());
    for (const a of this.S.actors) { let q = P.get(a.id); if (!q) P.set(a.id, q = [0, 0, 0]); q[0] = a.x; q[1] = a.y; q[2] = a.z; }
    // 自分の照準の揺れと反動も、ステップの間を補間して描く（こまとステップのずれで、スコープの像が小さく跳ねないように）
    // 乗り物の位置・向き（描くときに補間）
    if (this.S.veh) { const V = this._prevVeh || (this._prevVeh = new Map()); for (const v of this.S.veh) { let q = V.get(v.id); if (!q) V.set(v.id, q = [0, 0, 0, 0, 0, 0, 0]); q[0] = v.x; q[1] = v.y; q[2] = v.z; q[3] = v.yaw; q[4] = v.pitch; q[5] = v.roll; q[6] = v.wheel; } }
    const ws = this.p && this.p.ws;
    if (ws) { const A = this._prevAim || (this._prevAim = [0, 0, 0, 0]); A[0] = ws.sx || 0; A[1] = ws.sy || 0; A[2] = ws.ry || 0; A[3] = ws.rp || 0; }
  }
  // 補間した位置へ一時的に動かす（戻すのは _unlerp）
  _lerpActors() {
    const P = this._prev, k = 1 - (this._alpha ?? 1);
    if (!P || k <= 0.001) return null;
    const keep = [];
    for (const a of this.S.actors) {
      const q = P.get(a.id); if (!q) continue;
      const dx = q[0] - a.x, dy = q[1] - a.y, dz = q[2] - a.z;
      if (dx * dx + dy * dy + dz * dz > 1) continue; // 飛んだ（出現・乗り越えの始まり）
      keep.push(a, a.x, a.y, a.z);
      a.x += dx * k; a.y += dy * k; a.z += dz * k;
    }
    return keep;
  }
  _unlerp(keep) { if (!keep) return; for (let i = 0; i < keep.length; i += 4) { const a = keep[i]; a.x = keep[i + 1]; a.y = keep[i + 2]; a.z = keep[i + 3]; } }
  // ---- カメラと描画
  _render(dt, inp) {
    const S = this.S, p = this.p, r = this.r, st = this.app.settings;
    // 出撃の画面が開いている間は 3D を描かない（地図が画面全体をおおう。電池のため）
    if (S.war && this.hud.deployOn && !p.alive) { if (this.intro > 0) { this.intro = 0; this.app.fade(0); } if (this.dlo) { try { this._renderPreview(dt); } catch (e) { console.warn('preview', e); } } return; }
    let cam; this._frameN = (this._frameN || 0) + 1;
    this._scopeFx = null; this._retOff = null; this._pipMode = false; // のぞいたときの見え方（生きて自分の目で見ているときだけ。_aimFx）
    this.av.self = null; // 一人称で見える自分の体（下の自分の目の視点で決める）
    const drone = this.droneId != null ? S.byId[this.droneId] : null;
    if (this._hidDrone != null && this._hidDrone !== this.droneId) { this.av.hidden.delete(this._hidDrone); this._hidDrone = null; }
    const CK = this.camView != null ? mapCams(this.w, this.def)[this.camView] : null;
    if (CK) {
      cam = { x: CK.x + Math.sin(this.camYaw) * 0.12, y: CK.y - 0.03, z: CK.z + Math.cos(this.camYaw) * 0.12, yaw: this.camYaw, pitch: this.camPitch, roll: 0, fov: 74 * DEG };
      this.av.hidden.delete(p.id);
    } else if (drone && drone.alive) {
      cam = { x: drone.x, y: drone.y + 0.14, z: drone.z, yaw: drone.yaw, pitch: drone.pitch, roll: 0, fov: 70 * DEG };
      this.av.hidden.delete(p.id); this.av.hidden.add(drone.id); this._hidDrone = drone.id;
    } else if (p.peek && p.alive && !(p.down && !S.pvp)) {
      // ミラー・オプティワンドの視点（扉の下・角の先）
      const pk = p.peek;
      cam = { x: pk.x, y: pk.y, z: pk.z, yaw: pk.yaw0 + this.pkYaw, pitch: this.pkPitch, roll: 0, fov: (pk.fov || 70) * DEG };
      if (!this.av.hidden.has(p.id)) this.av.hidden.add(p.id);
    } else if (p.staged) {
      // 準備中（攻撃側・体はまだ出ていない）: 味方のドローン、なければ出現地点から建物を見る
      const td = S.actors.find(d => d.isDrone && d.alive && d.team === p.team);
      if (td) { cam = { x: td.x, y: td.y + 0.14, z: td.z, yaw: td.yaw, pitch: td.pitch || 0, roll: 0, fov: 70 * DEG }; this.av.hidden.add(td.id); this._hidDrone = td.id; }
      else {
        const zs = attackZones(this.w, this.def), z = zs[p.zone ?? 0] || zs[0], tx = this.w.W * CS / 2, tz = this.w.D * CS / 2;
        cam = { x: z.x, y: 2.6, z: z.z, yaw: Math.atan2(tx - z.x, tz - z.z), pitch: -0.1, roll: 0, fov: 62 * DEG };
      }
      this.av.hidden.delete(p.id);
    } else if (S.war && p.tk && (cam = this._tkCam(p, dt))) {
      // テイクダウンの間（掛けた側・掛けられた側）: 二人を横の少し後ろから見る（自分の体を出す）
      this.av.hidden.delete(p.id);
    } else if (S.war && p.alive && !p.down && this._drvOn(p) && (cam = this._drvCam(p, dt))) {
      // 運転席の一人称: 座った運転手の目から（app/drvview.js。0.1.162）
    } else if (S.war && p.alive && !p.down && p.veh && (seatView(S, p) === 'tgun' || seatView(S, p) === 'cmdr' || ((seatView(S, p) === 'third' || seatView(S, p) === 'arms') && !this._fpOn(p))) && (cam = this._vehCam(p, dt))) {
      // 車の中（運転・中の席）: 車の後ろの上から（見回しは指で。運転中は放すと車の後ろへ戻る）
      this.av.hidden.delete(p.id);
    } else if (p.alive && !(p.down && !S.pvp)) {
      const e0 = eyeOf(S, p), q = this._prev && this._prev.get(p.id), kk = 1 - (this._alpha ?? 1);
      // 目の位置もステップの間を補間（大きく飛んだときはそのまま）
      let e = q && kk > 0.001 && Math.hypot(q[0] - p.x, q[2] - p.z) < 1 ? [e0[0] + (q[0] - p.x) * kk, e0[1] + (q[1] - p.y) * kk, e0[2] + (q[2] - p.z) * kk] : e0;
      // 屋根のある車の中の一人称（12-04 15:27「屋根に視点がめり込んでる」）: 目は屋根の内側より下（車の向きの座標の高さ eyeMax まで）
      if (S.war && p.veh) {
        const vv = vehById(S, p.veh.id), Dv = vv && VEH[vv.type], sv0 = vv && seatOf(S, p);
        if (Dv && Dv.eyeMax && sv0 && !sv0.open && !sv0.turret) { const l = toLocal(vv, e[0], e[1], e[2], [0, 0, 0]); if (l[1] > Dv.eyeMax) e = vehToWorld(vv, l[0], Dv.eyeMax, l[2]); }
        // 装甲車の兵員席の一人称: 車内の目の高さ（運転席は上の _drvCam）
        if (Dv && Dv.apc && sv0 && !sv0.drive && this._fpOn(p)) {
          e = vehToWorld(this._vehLerp(vv), sv0.x, sv0.y + .81, sv0.z);
        }
      }
      // 向きは指の動きをすぐ映す（エンジンのステップを待たない）。体が勝手に向く状態（電撃銃・拘束）だけは体の向き
      // 大規模戦で倒れている間: 体は倒れた時の向きのまま回らず、目（頭）の位置も動かない。向きはまわりをぐるっと見渡せる
      //  （11-27 03:53: 前の版で見回す角度を左右 ±75° に絞ったが、要望は「目が大きく動く・めり込む」を直すことだけだった）
      const lookFree = !p.tased && !p.cuffed && !p.vault;
      // 銃座: 見る向きは銃の向き（銃は回る速さに上限があるので、照準の真ん中と弾の向きをそろえる）。指の向きは銃の上下の範囲まで
      const gv = S.war && p.veh && seatView(S, p) === 'gun' ? vehById(S, p.veh.id) : null;
      if (gv) { const T = VEH[gv.type].turret; this.pitch = Math.max(T.pitch[0], Math.min(T.pitch[1], this.pitch)); }
      const gvl = gv ? this._vehLerp(gv) : null, tv = gv ? this._turretView(gv, dt) : null;
      if (gv) this._leadClamp(gvl.yaw + tv.y, tv.p, VEH[gv.type].turret.rate);
      const cyaw = gv ? gvl.yaw + tv.y : lookFree ? this.yaw : p.yaw, cpitch = gv ? tv.p : lookFree ? Math.max(-1.45, Math.min(1.45, this.pitch)) : p.pitch;
      const W = curW(p), wi = curWeapon(p);
      const zoom = binocZoom(p) || zoomOf(wi);
      const fov0 = vfovOf(st.hfov);
      // スコープ: どの倍率も画面ぜんたいを倍率どおりに寄せ、筒の黒い輪を重ねる。輪の外も同じ倍率で見える。
      //  前は 6倍未満だけ「レンズの中だけ拡大（外は寄せない）」で、倍率を変えると周りの見え方が変わっていた
      const pip = false;
      this._pipMode = pip; this._fov0 = fov0;
      // 銃座のズーム（12-04 12:21「銃座でのズーム、もしくは ads ほしい」）: 構えのボタンで 2.5 倍（照準器は無いので、寄せるだけ。0.12 秒で寄る）
      if (gv) this._gvZ = (this._gvZ ?? 1) + ((this.adsOn ? 2.5 : 1) - (this._gvZ ?? 1)) * Math.min(1, dt * 9); else this._gvZ = 1;
      const z = gv ? this._gvZ : pip ? 1 + 0.2 * p.ads : 1 + (zoom - 1) * p.ads;
      // 被弾のぶれ（エイムパンチ）と揺れ
      this.shake = Math.max(0, this.shake - dt * 1.8);
      const sh = this.shake * this.shake * (st.shakeK ?? 1);
      const t = this.time;
      // ボルトの操作中（スコープをのぞいたまま）: 像が少し跳ねて傾く（見た目だけ。狙いは変わらない）
      const bp = W && W.bolt && p.ws.st === 'pump' ? Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - p.ws.t / (W.pump || 1)))) * p.ads : 0;
      // 照準の揺れ（ws.sx/sy。弾も同じ向きに飛ぶ）のうち視界が受け持つ分: スコープをのぞききると全部、等倍の照準器は35%（残りは銃と点が動く）
      const kc = swayCamK(wi, p.ads, pip), swx = p.ws.sx || 0, swy = p.ws.sy || 0;
      cam = {
        x: e[0], y: e[1], z: e[2],
        yaw: cyaw + ((p.ws.ry + kc * swx) * DEG) + Math.sin(t * 37) * 0.012 * sh + p.flinch * 0.03 * Math.sin(t * 23),
        pitch: cpitch + ((p.ws.rp + kc * swy) * DEG) + Math.sin(t * 41) * 0.012 * sh + p.flinch * 0.04 - bp * 0.006,
        roll: p.lean * 0.16 + Math.sin(t * 29) * 0.01 * sh + bp * 0.03,
        fov: 2 * Math.atan(Math.tan(fov0 / 2) / z),
      };
      this._aimFx(p, wi, cam, kc, swx, swy, cyaw, cpitch, dt);
      // 歩く・走る時の画面の揺れ（12-10 18:15「一人称の画面の揺れは多少はあったほうがいい。メジャーな fps と同じ程度には揺らして」）:
      //  1 歩ごとに少し沈み（歩き 1.2cm・全力 2.6cm）、立っている足の側へ寄り（±0.8〜1.6cm）、わずかに傾く（±0.35〜0.8°）。
      //  向き（照準）は揺らさない: 弾の向きと照準の真ん中はそのまま。構えるほど小さく（のぞききると 2 割）。乗り物・伏せ・宙では揺らさない
      if (!p.veh && p.ground && !p.air && p.st < 1.5 && !p.vault) {
        const sp = Math.hypot(p.mvx || 0, p.mvz || 0), wk = Math.min(1, sp / 1.6), rk = Math.max(0, Math.min(1, (sp - 3) / 3)), ak = 1 - 0.8 * Math.min(1, p.ads || 0);
        this._bobK = (this._bobK || 0) + ((wk * ak) - (this._bobK || 0)) * Math.min(1, dt * 8);
        const bk = this._bobK * (st.bobK ?? 1), ph = p.phase || 0, lx = Math.cos(cyaw), lz = -Math.sin(cyaw);
        const dn = (0.012 + 0.014 * rk) * (1 - Math.cos(2 * ph)) / 2, lat = (0.008 + 0.008 * rk) * Math.sin(ph);
        cam.y -= dn * bk; cam.x += lx * lat * bk; cam.z += lz * lat * bk;
        cam.roll += (0.006 + 0.008 * rk) * Math.sin(ph) * bk;
      } else this._bobK = Math.max(0, (this._bobK || 0) - dt * 6);
      // 大規模戦: 目を壁・天井から離す（壁にくっつく・リーン・伏せで、近くを切る面が壁に入り、中や向こう側が見えていた。11-26）。
      //  起点は体のまん中（壁の外）の目の高さ。伏せは頭が体の前に出るので、腰の上から
      if (S.war && this.w && this.w.war) {
        // 倒れている: 目は地面から 0.3m より下げない（頭が地面・歩道の縁に入らないように）
        if (p.down) cam.y = Math.max(cam.y, p.y + 0.3);
        this._camOff(p, cam, e, q, kk);
      }
      // 自分の体（12-04 03:43「歩兵の時の自分の体がみえる仕様」・設定 fpBody）: 歩兵は下を見るとベルト・足・つま先が見える
      //  （胸から上と腕・銃は消す。腕と銃は一人称の腕が描く。腰は目の 0.2m 後ろ。actors.js の self）。
      //  運転・車の中の席は頭だけ消す（ハンドルを握る手とひざが見える）。荷台・銃座は腕も消す。倒れている間・伏せは出さない
      const sv = p.veh ? seatView(S, p) : null; this._wasVeh = !!p.veh;
      if (st.fpBody !== false && !p.down && !(p.st > 1.5 && !p.veh)) {
        this.av.hidden.delete(p.id);
        this.av.self = sv === 'third' ? { id: p.id, hide: FB_HEAD, noGun: true, noRadio: true } : p.veh ? { id: p.id, hide: FB_ARMS, noGun: true }
          : { id: p.id, hide: FB_UP, noGun: true, cam: [cam.x, cam.y, cam.z], back: 0.2, up: -0.3 };
      } else if (!this.av.hidden.has(p.id)) this.av.hidden.add(p.id);
    } else if (S.war && p.deployed && this.cam) { // 死んだ後（試合の始めの、まだ出撃していない間は下）
      cam = this._deadCam(); this.av.hidden.delete(p.id); this.av.self = null;
    } else {
      // 倒れた: 味方を見る（PvE は隊員、PvP は味方）
      const mates = S.actors.filter(a => a !== p && !a.isDrone && a.alive && !a.down && (S.pvp ? a.team === p.team : a.kind === 'swat'));
      if (!this.spec || !this.spec.alive || this.spec.down) this.spec = mates[0] || null;
      const t = this.spec;
      if (t) {
        const e = eyeOf(S, t);
        cam = { x: e[0] - Math.sin(t.yaw) * 1.6, y: e[1] + 0.35, z: e[2] - Math.cos(t.yaw) * 1.6, yaw: t.yaw, pitch: t.pitch - 0.1, roll: 0, fov: 60 * DEG };
        if (this.w && this.w.war) { const o = camClear(this.w, e[0], e[1], e[2], cam.x, cam.y, cam.z, CAM_CLR); cam.x = o[0]; cam.y = o[1]; cam.z = o[2]; }
      } else { const e = eyeOf(S, p); cam = { x: e[0], y: e[1] + 1.2, z: e[2], yaw: p.yaw, pitch: -0.6, roll: 0, fov: 60 * DEG }; }
      this.av.hidden.delete(p.id);
    }
    // 確かめ用の外からの視点（テストで動作の姿を横から撮る）
    // 試しの視点（関数なら毎こま計算する: 動く物を追う時）
    const dbc = typeof this.debugCam === 'function' ? this.debugCam(S) : this.debugCam;
    if (dbc) { cam = Object.assign({ roll: 0, fov: 60 * DEG }, dbc); this.av.hidden.delete(p.id); this.av.self = null; }
    this.cam = cam;
    // 音は体の位置で聞く（のぞいているときも）
    if (p.peek && p.alive) { const e = eyeOf(S, p); this.au.listen(e[0], e[1], e[2], p.yaw, p.pitch); } else this.au.listen(cam.x, cam.y, cam.z, cam.yaw, cam.pitch);
    // 屋内か屋外か（残響と環境音）
    this._envT = (this._envT || 0) - dt;
    if (this._envT <= 0) {
      this._envT = 0.3;
      const ci = Math.floor(cam.x / CS), cj = Math.floor(cam.z / CS), cL = Math.max(0, Math.min(this.w.NL - 1, Math.floor(cam.y / LH)));
      const ind = this.S.war ? (sunVisAt(this.w, cam.x, cam.y - 1.6, cam.z) < 0.5 ? 1 : 0) : ci >= 0 && cj >= 0 && ci < this.w.W && cj < this.w.D && this.w.indoor[this.w.idx(cL, ci, cj)] ? 1 : 0;
      this._ind = this._ind == null ? ind : this._ind + (ind - this._ind) * 0.5;
      this.au.setEnv(this._ind);
      this.au.ambience(true, this._ind);
    }
    // 人と効果（ステップの間を補間した位置で）
    if (S.veh) this._vehFx(dt);
    const keep = this._lerpActors();
    // 燃えている止めてある車: 炎と黒い煙（近くの車だけ）
    if (S.war && this.w && this.w.cars) { this._carFxT = (this._carFxT || 0) - dt; if (this._carFxT <= 0) { this._carFxT = 0.12; for (const c of this.w.cars) if (c.st === 1 && Math.hypot(c.x - this.cam.x, c.z - this.cam.z) < 350) { const k = 1 - Math.min(1, (S.t - c.t) * S.dt / 40) * 0.6; for (let q = 0; q < 2; q++) this.fx.flame(c.x + (Math.random() - 0.5) * c.L, c.y + 0.9 + q * 0.3, c.z + (Math.random() - 0.5) * c.W, 1.05 * k); if (Math.random() < 0.6) this.fx.smoke(c.x, c.y + 1.8, c.z, 1.4, [0.1, 0.09, 0.09], 0.5 * k, 7); } } }
    if (this.wv) this.wv.set(S.veh ? S.veh.map(v => this._vehLerp(v)) : null,
      p.alive && p.veh && p.veh.seat > 0 && this._fpOn(p) ? p.veh.id : null,
      p.alive && p.veh && (cam.peri || cam.sight || seatView(S,p)==='cmdr') ? p.veh.id : null, cam.drv || null);
    if (this.wair) { this.wair.setState(S); this.wair.fx(this.fx, dt, [this.cam.x, this.cam.y, this.cam.z]); this._airSnd(dt); }
    if (this.place) this._placeStep();
    // 補給の降下地点の緑の発煙筒（40 秒。近く 600m まで）
    if (this._sig && this._sig.length) { this._sigT = (this._sigT || 0) + dt; if (this._sigT > 0.09) { this._sigT = 0; for (let i = this._sig.length - 1; i >= 0; i--) { const g = this._sig[i], age = this.time - g.t; if (age > g.life) { this._sig.splice(i, 1); continue; } if (Math.hypot(g.x - this.cam.x, g.z - this.cam.z) < 600) this.fx.signal(g.x, g.y, g.z); } } }
    if (this.S.war) this._farTick(dt);
    if (this.wfall && this.w && this.w.war) { this.wfall.update(this.w, dt); if (this.wfall.thud) { const f = this.wfall.thud; this.wfall.thud = null; const tx = f.x + f.dx * f.h * 0.8, tz = f.z + f.dz * f.h * 0.8; this.au.sfx('barricade', [tx, f.top + 0.3, tz], { vol: 1, rate: 0.55 }); if (this.fx.debris) for (let i = 0; i < 5; i++) this.fx.debris(tx + (Math.random() - 0.5) * 2, f.top + 0.2, tz + (Math.random() - 0.5) * 2, [0.42, 0.36, 0.28]); } } // 倒れた電柱が地面に着いた音と土
    // 大規模戦: 遠すぎる人・画面の横より後ろの人は描かない（構えた倍率の分だけ遠くまで描く）
    let cull = null;
    if (S.war) {
      const zw = p.ads > 0.3 ? (binocZoom(p) || zoomOf(curWeapon(p)) || 1) : 1, asp = r.canvas.width / Math.max(1, r.canvas.height);
      const half = Math.atan(Math.tan((cam.fov || 60 * DEG) / 2) * asp);
      cull = { x: cam.x, z: cam.z, yaw: cam.yaw, d: 360 * Math.max(1, zw), cos: Math.cos(Math.min(Math.PI, half + 0.4)) };
    }
    this.av.occl = S.war ? this._vehOccl() : null;
    this.av.prepare(S, this.w, { cull });
    this._unlerp(keep);
    this.av.hideCam = this.camView; // 見ているカメラ自身は描かない
    const fp = !this.dead && p.alive && !(p.down && !S.pvp) && !(drone && drone.alive) && this.camView == null && !p.peek && !this.debugCam && !p.tk && !(p.veh && (seatView(S, p) !== 'arms' || !this._fpOn(p)));
    // 武器の投影だけを接眼倍率に合わせる。世界の画角・弾道・照準点の計算には使わない。
    let vmFov = (st.vmFov || 54) * DEG;
    if (this._scopeFx?.magnify > 1) vmFov = 2 * Math.atan(Math.tan(vmFov / 2) / this._scopeFx.magnify);
    if (fp) this.vm.update(p, cam, dt, { minePose: this.av.minePhase(S,p), pip: !!this._pipMode, vmFov, aspect: r.canvas.width / Math.max(1, r.canvas.height) }); else this.vm.on = false;
    // スコープの中の像: レンズの画面の上の位置と大きさ。像の向きは銃の向き（揺れ・反動の跳ねも映る）
    this._pip = null;
    { const L = fp && this._pipMode && p.ads > 0.3 ? this.vm.out.lens : null, wi2 = curWeapon(p);
      if (L && wi2) {
        const Hc = r.canvas.height, zm = zoomOf(wi2);
        this._pip = { c: [L.u, L.v], r: L.rf * Hc / 2, fov: 2 * Math.atan(L.rf * Math.tan(this._fov0 / 2) / zm), fwd: L.fwd, up: L.up, scale: st.quality === 'low' ? 0.6 : st.quality === 'high' ? 1 : 0.8,
          css: { x: L.u * (r.cssW || 1), y: (1 - L.v) * (r.cssH || 1), r: L.rf * (r.cssH || 1) / 2, k: Math.max(0, Math.min(1, (p.ads - 0.6) / 0.3)) } };
      }
    }
    // ボルトアクション: ボルトを引ききったところで薬莢が飛ぶ（一人称）
    if (fp && this.vm.on) {
      const Wb = curW(p);
      if (Wb && Wb.bolt && p.ws.st === 'pump') {
        const pr = 1 - p.ws.t / (Wb.pump || 1), n = p.stats.sh || 0;
        if (pr > 0.42 && this._boltEj !== n) { this._boltEj = n; const ej = this.vm.out.eject, r = this.vm.out.right, u = this.vm.out.up; this.fx.shell(ej[0], ej[1], ej[2], -r[0] * 1.3 + u[0] * 0.8, 1.6, -r[2] * 1.3 + u[2] * 0.8, true); }
      }
    }
    // 曳光弾
    for (const b of S.bullets) {
      if (!b.tr) continue;
      const sp = Math.hypot(b.vx, b.vy, b.vz) || 1;
      const L = Math.min(sp * 0.018, 7);
      this.fx.tracer(b.x - b.vx / sp * L, b.y - b.vy / sp * L, b.z - b.vz / sp * L, b.x, b.y, b.z, b.less ? [1.5, 1.5, 1.2] : [9, 5, 2]);
    }
    // 残っているガスの雲（CS・ペッパー）: ときどき煙を足す
    this._cloudT = (this._cloudT || 0) + dt;
    if (this._cloudT > 0.25) {
      this._cloudT = 0;
      for (const c of S.clouds || []) { if (c.type === 'smoke') continue; const R = c.r || 1; const a = Math.random() * 6.28, d = Math.random() * R; this.fx.smoke(c.x + Math.cos(a) * d, c.y + 0.3 + Math.random() * 0.8, c.z + Math.sin(a) * d, Math.max(0.6, R * 0.6), c.type === 'pepper' ? [0.9, 0.75, 0.6] : [0.88, 0.88, 0.84], 0.32, 3.5); }
    }
    // RPG のロケット: 後ろに白い煙の尾（こまごとに、前のこまからの間を埋める）
    const RL = this._rkL || (this._rkL = new Map());
    for (const n of S.nades || []) {
      if (n.type !== 'rpg') continue;
      const key = n.id ?? Math.round(n.x * 10) + ':' + Math.round(n.z * 10), q = RL.get(key); RL.set(key, [n.x, n.y, n.z]);
      if (RL.size > 24) RL.delete(RL.keys().next().value);
      if (!q) continue;
      const d = Math.hypot(n.x - q[0], n.y - q[1], n.z - q[2]), k = Math.min(10, Math.ceil(d / 0.8));
      for (let i = 0; i < k; i++) { const t = i / k; this.fx.smoke(q[0] + (n.x - q[0]) * t, q[1] + (n.y - q[1]) * t, q[2] + (n.z - q[2]) * t, 0.32, [0.88, 0.87, 0.84], 0.42, 2.2); }
    }
    // 発煙弾の煙: 大きく濃い粒を絶えず足して、玉の形の壁にする
    this._smokeT = (this._smokeT || 0) + dt;
    if (this._smokeT > 0.08) {
      this._smokeT = 0;
      for (const c of S.clouds || []) {
        if (c.type !== 'smoke') continue;
        const R = Math.max(0.4, c.r || 1);
        for (let q = 0; q < 2; q++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * R * 0.7, h = (Math.random() * 2 - 1) * R * 0.45; this.fx.smokeWall(c.x + Math.cos(a) * d, c.y + h - 0.2, c.z + Math.sin(a) * d, Math.max(0.6, R * 0.62), [0.58, 0.59, 0.6], 0.9, 3.6); }
      }
    }
    this.fx.update(dt);
    // スコープの反射: 6倍以上のスコープをのぞいている相手が、こちらを向いていると光って見える。
    //  このこまだけの光（進めたあとに足すので、描くときに薄まらない）
    if (S.war) this._glints(dt);
    // 銃ごとの銃声（12-03 21:09）: 試合にいる人の銃の音を、少しずつ前もって作る（3 秒ごとに見て、新しい銃だけ）
    if ((this._gwT = (this._gwT || 0) - dt) <= 0) { this._gwT = 3; const ids = new Set(); const W = this.S.war ? this._warPrefs() : null; if (W) { const c = this.dcls || 'assault'; if (W.guns[c]) ids.add(W.guns[c]); if (W.secs[c]) ids.add(W.secs[c]); } for (const a of S.actors) if (a.alive && a.inv) for (const w of a.inv.w) if (w) ids.add(w.id); if (S.veh) for (const v of S.veh) if (VEH[v.type].turret) ids.add(VEH[v.type].turret.gun); this.au.warmGuns([...ids]); }
    // 集合地点の雑音（近くにいると聞こえる。この作品の短い電子音を低く、2.4 秒ごと）
    if (S.war && S.rallies && S.rallies.length) { this._rlT = (this._rlT || 0) - dt; if (this._rlT <= 0) { this._rlT = 2.4; for (const r of S.rallies) if (Math.hypot(r.x - this.cam.x, r.z - this.cam.z) < 22) this.au.sfx('beep', [r.x, r.y + 0.4, r.z], { vol: 0.22, rate: 0.62, maxD: 22, verb: 0.2 }); } }
    this._lasers(fp, cam);
    this._tension(dt);
    // 動く光: 自分と隊員のライト、銃口・爆発
    const lights = [];
    const roomsFor = (x, y, z, R) => this._lightRooms(x, y, z, R);
    const bm0 = beamOf(curWeapon(p));
    if (fp && this.vm.out.light && !(bm0.ads && p.ads < 0.5)) { const o = this.vm.out.light, f = this.vm.out.fwd; lights.push({ x: o[0] + f[0] * 0.05, y: o[1], z: o[2] + f[2] * 0.05, r: bm0.r || 22, col: bm0.col ? bm0.col.map(v => v * 1.2) : [5.5, 5.2, 4.6], spot: { dx: f[0], dy: f[1], dz: f[2], cos: Math.cos(bm0.ang || 0.42) }, rooms: roomsFor(o[0], o[1], o[2], 22) }); }
    for (const e2 of this.av.list) {
      if (e2.drone || !e2.gun || !e2.gun.wi || !e2.gun.wi.lightOn || !e2.gun.wi.att.light || lights.length >= 6) continue;
      const bm = beamOf(e2.gun.wi); if (bm.ads && !(e2.a.ads > 0.5)) continue;
      const g = e2.gun.f, gm = gunModel(e2.gun.wi.id, e2.gun.wi.att);
      const lp = gm && gm.pts.lightPt ? gm.pts.lightPt : [0, 0, 0.3];
      const x = g.p[0] + g.l[0] * lp[0] + g.u[0] * lp[1] + g.f[0] * lp[2], y = g.p[1] + g.l[1] * lp[0] + g.u[1] * lp[1] + g.f[1] * lp[2], z = g.p[2] + g.l[2] * lp[0] + g.u[2] * lp[1] + g.f[2] * lp[2];
      if (Math.hypot(x - cam.x, z - cam.z) > 35) continue;
      lights.push({ x, y, z, r: (bm.r || 22) * 0.82, col: bm.col || [4.5, 4.3, 3.8], spot: { dx: g.f[0], dy: g.f[1], dz: g.f[2], cos: Math.cos(bm.ang || 0.42) }, rooms: roomsFor(x, y, z, 18) });
    }
    this.fx.lights(lights, roomsFor);
    lights.sort((a, b) => (a.spot ? 0 : 1) - (b.spot ? 0 : 1));
    // 明るさに目が慣れる（屋内と屋外）
    const sky = r.sky;
    // 目の慣れ（自動露出）: まわりの明るさに合わせて、暗い部屋では明るく、外では抑える（ゆっくり追う）
    const lb = this._localBright(cam);
    let tgtE = (sky ? sky.exposure : 1) * (lb == null ? 1 : Math.max(0.8, Math.min(1.9, Math.pow(0.45 / (lb + 0.05), 0.45))));
    // 大規模戦（12-10 22:14「太陽、日光、その他光源と光の発光と仕方、反射、視界の移り方、視界への影響もリアルに」）: 目の慣れと太陽のまぶしさ
    let glare = null;
    if (S.war && sky) {
      const wb = this._warEye(cam, dt, sky);
      // 息（12-11）: 酸素が 45% より減ると視野のふちから暗く色が抜け、溺れて傷を受けている間は脈に合わせて暗くなる。水の中では音がこもる
      { const me = this.p, o2 = me && me.alive && me.o2 != null ? me.o2 : 1;
        this._o2fx = Math.max(0, Math.min(1, (0.45 - o2) / 0.45));
        this._drownP = me && me.alive && me.drownT > 0 ? Math.min(1, 0.3 + me.drownT * 0.08) * (0.55 + 0.45 * Math.sin(this.time * 7.5)) : 0;
        this.au.underwater(this.r.riverLevel && cam.y < this.r.riverLevel(cam.x, cam.z) - 0.02 ? 1 : 0); }
      tgtE = sky.exposure * wb.e;
      glare = wb.g;
    }
    // 明るい所へ出ると速く（瞳が縮む。0.4 秒ほど）、暗い所へ入るとゆっくり（1 秒ほどで大きく、そのあと少しずつ）慣れる
    const adaptUp = S.war ? 0.9 : 1.2, adaptDn = S.war ? 2.6 : 2.2;
    this.exposure += (tgtE - this.exposure) * (1 - Math.exp(-dt * (tgtE > this.exposure ? adaptUp : adaptDn)));
    this.flashW = Math.max(0, this.flashW - dt * 0.35);
    this.dmgK = Math.max(0, this.dmgK - dt * 1.2);
    // 制圧（大規模戦。0.1.160）: 体の値（p.supp）に付いていく。見え方とこもりの強さは設定で変えられる（照準の震えは変わらない）
    if (S.war) { const k = p.alive ? Math.min(1, p.supp || 0) : 0; this.suppK += (k - this.suppK) * (1 - Math.exp(-dt * (k > this.suppK ? 14 : 5))); this.au.press(this.suppK * (st.suppFx ?? 1)); } else this.suppK = Math.max(0, this.suppK - dt * 0.8);
    this.blurK = Math.max(0, this.blurK - dt * 0.5);
    const gas = p.gas > 0 && p.armor.head !== 'gasmask' ? Math.min(1, p.gas / 4) : 0;
    const flash = Math.max(this.flashW, p.flash > 0 ? Math.min(1, p.flash / 3) : 0);
    const nvg = this.nvgOn && fp;
    // 煙の中にいる（カメラが煙の玉の中）
    let smk = 0;
    for (const c of S.clouds || []) { if (c.type !== 'smoke' || c.r < 0.6) continue; const d = Math.hypot(cam.x - c.x, (cam.y - c.y) * 1.4, cam.z - c.z); if (d < c.r) smk = Math.max(smk, Math.min(0.95, (c.r - d) / Math.max(0.4, c.r * 0.45))); }
    const lowHp = p.alive && p.hp < p.maxHp * 0.3 ? 0.35 : 0;
    // 範囲の外（大規模戦）: 色が抜けてざらつく
    const oobK = S.war && p.alive && (p.oob || 0) > 0 ? Math.min(1, 0.5 + p.oob / OUT_LIMIT) : 0;
    // 部屋（一人称の光の届き方）
    const room = roomOf(this.w, cam.x, cam.y - 1, cam.z);
    r.render({
      cam, doors: S.doors, lights, dt,
      post: { smoke: smk, exposure: this.exposure * (st.bright || 1) * (S.war ? 1 : 1), nvg: nvg && !p.peek, thermal: (fp && p.alive && p.ads > 0.7 && !binocZoom(p) && !!opticOf(curWeapon(p)).thermal) || (!!this.cmdrTh && S.war && p.alive && !!p.veh && seatView(S, p) === 'cmdr'), flash, damage: Math.max(this.dmgK * 0.8, lowHp), supp: Math.max(S.war ? 0 : this.suppK * 0.8, oobK * 0.7), press: S.war ? this.suppK * (st.suppFx ?? 1) : 0, gas, o2fx: this._o2fx, drown: this._drownP, blur: Math.max(this.blurK, gas * 0.5, (this._drownP || 0) * 0.35 + (this._o2fx || 0) * 0.12, p.stun > 0 ? 0.4 : 0, flash * 0.6), vig: (p.peek ? 0.15 : (st.vignette === false ? 0.08 : 0.32)) + 0.22 * (this.hpK || 0), grade: S.war ? this._grade(st) : null, glare, sat: (st.sat ?? 1.08) * (S.war ? WAR_GRADE.sat : 1) * (1 - 0.85 * oobK) * (1 - 0.45 * (this.hpK || 0)) * (1 - 0.7 * (this.deathK || 0)), peek: p.peek ? (p.peek.k === 'mirror' ? 2 : 1) : 0 },
      vm: fp ? { fov: vmFov, room } : null, pip: this._pip, shadows: st.shadows !== 'off' && st.quality !== 'low',
      ambMin: nvg ? 0.02 : 0,
    });
    if (this.app.diagnostics) this.app.diagnostics.drawn(performance.now());
  }
  // 撃ち合いの熱（0..1）: 近くの銃声・かすめた弾・当たった・爆発で上がり、14秒ほどで冷める
  _heatUp(k) { this.heat = Math.min(1, (this.heat || 0) + k); }
  // 緊張と重さ（毎こま）: 体力が少ない・最後の1人・撃ち合い → 心音・音のこもり・色・BGM の大きさ・準備の終わりの秒読み
  _tension(dt) {
    const S = this.S, p = this.p, m = S.m || {}, au = this.au;
    const alive = p.alive && !this.dead;
    const frac = (p.hp || 0) / (p.maxHp || 100);
    const hpK = alive ? Math.max(0, Math.min(1, (0.4 - frac) / 0.3)) : 0; // 体力40%から下で増え、10%で最大
    this.hpK = hpK;
    // 倒れた時の色の抜け: 生きている間は 0（12-04 12:24「リスポーンした直後色味が薄い…無くして」。出撃の画面の間は減らないので、出た直後に残っていた）
    this.deathK = alive ? 0 : Math.max(0, (this.deathK || 0) - dt / 2.5);
    this.heat = Math.max(0, (this.heat || 0) - dt / 14);
    // 最後の1人（攻守のモードの行動中。味方が全員倒れ、相手が残っている）
    let clutch = false;
    if (S.pvp && m.kind !== 'tdm' && m.phase === 'action' && alive && !p.down) {
      let mates = 0, foes = 0;
      for (const a of S.actors) { if (a.isDrone || !a.alive || a.down || a.staged) continue; if (a.team === p.team) mates++; else foes++; }
      clutch = mates === 1 && foes >= 1;
      if (clutch && !this.clutch) this.hud.showBanner(foes > 1 ? `最後の1人<br><small>相手は${foes}人</small>` : '最後の1人<br><small>1対1</small>', 2200, 'warn');
    }
    this.clutch = clutch;
    // 心音（速さは体力で）
    const hv = Math.max(hpK * 0.55, clutch ? 0.2 : 0);
    if (hv > 0.02) { au.loop('heart', true, { vol: hv, fadeIn: 0.6 }); au.loopVol('heart', hv, 0.4); const h = au.loops && au.loops.heart; if (h && h.src) h.src.playbackRate.value = 1 + 0.45 * hpK + (clutch ? 0.12 : 0); }
    else au.loop('heart', false, { fade: 0.8 });
    au.setHurt(Math.max(hpK * 0.5, this.deathK * 0.9));
    // BGM: 作戦は静かな時に小さく、撃ち合いで大きく。対戦は行動中ほとんど鳴らさず（足音を聞く）、最後の1人・解除装置・残り30秒で上げる
    const el = (S.t - (m.phaseT || 0)) * S.dt;
    let k;
    if (S.pvp) {
      if (m.kind === 'tdm') k = Math.max(0.3, this.heat * 0.85);
      else if (m.phase === 'action') {
        const planted = m.defuser && m.defuser.planted && !m.defuser.disabled, late = m.roundTime && m.roundTime - el < 30;
        k = Math.max(0.12, this.heat * 0.45, clutch ? 0.9 : 0, planted ? 1 : 0, late ? 0.65 : 0);
      } else k = m.phase === 'post' ? 0.8 : 0.5;
    } else k = S.mode === 'pve' ? 0.3 + 0.7 * this.heat : 1;
    const mv = (S.pvp ? 0.55 : S.mode === 'pve' ? 0.6 : 0.35) * k;
    // （BGM の読み込みが遅れて既定の大きさで鳴り始めても合わせるよう、2秒ごとにも送る）
    this._mvT = (this._mvT || 0) - dt;
    if (Math.abs(mv - (this._mv ?? -1)) > 0.03 || this._mvT <= 0) { this._mv = mv; this._mvT = 2; au.musicVol(mv, 2.4); }
    // 準備の終わり（攻守のモード）: 3・2・1 の音
    if (S.pvp && m.phase === 'prep' && m.prepTime) { const s = Math.ceil(m.prepTime - el); if (s >= 1 && s <= 3 && s !== this._cdS) { this._cdS = s; au.ui('tick'); } }
    else this._cdS = null;
  }
  // レーザー: 赤は誰にでも見える。赤外線は暗視装置を着けているときだけ見える
  // 自分の点は弾の向き（反動込み）の先、ほかの人は銃の向きの先
  // 人がカメラから R m 以内（ほかの人の小さな音を近くだけ鳴らす）
  _nearCam(a, R) { const c = this.cam; return !!c && Math.hypot(a.x - c.x, a.z - c.z) < R && Math.abs(a.y - c.y) < 6; }
  _lasers(fp, cam) {
    const S = this.S, p = this.p, fx = this.fx;
    const nvg = !!(this.nvgOn && fp);
    // 色: 赤・緑（緑は目に明るく、昼でも見やすい）・赤外線（暗視装置でだけ白く）
    const COL = { red: [10, 0.35, 0.22], green: [0.5, 9, 0.9], ir: [6, 6, 6] }, colOf = (k) => COL[k] || COL.red;
    // 届く距離（何にも当たらなければ点は出さない。前は 60m 先の宙に点が浮いた）
    const RANGE = S.war ? 150 : 60;
    const opt = this._lzOpt || (this._lzOpt = { stopOpaque: true, out: [], seenProp: new Set(), seenDoor: new Set() });
    const hitAt = (ox, oy, oz, dx, dy, dz, skip) => {
      const hits = raycast(this.w, ox, oy, oz, dx, dy, dz, RANGE, S.doors, opt);
      let t = RANGE;
      for (const h of hits) { const m = MATS[h.mat]; if (m && m.see) continue; t = h.t0; break; }
      // 人: 立った円柱（しゃがみ・伏せで低く）
      const A = dx * dx + dz * dz;
      if (A > 1e-6) for (const a of S.actors) {
        if (a === skip || a.isDrone || !a.alive || a.staged) continue;
        const fx0 = ox - a.x, fz0 = oz - a.z, B = 2 * (fx0 * dx + fz0 * dz), C = fx0 * fx0 + fz0 * fz0 - 0.05;
        const disc = B * B - 4 * A * C; if (disc < 0) continue;
        const t0 = (-B - Math.sqrt(disc)) / (2 * A);
        if (t0 < 0.05 || t0 >= t) continue;
        const y = oy + dy * t0, top = a.y + (a.h || 1.8) * (a.stance === 2 ? 0.3 : a.stance === 1 ? 0.68 : 1);
        if (y >= a.y && y <= top) t = t0;
      }
      return t;
    };
    // 自分
    if (fp && p.laser && !p.veh && this.vm.out.laser && (p.laser !== 'ir' || nvg)) {
      const yaw = this.yaw + p.ws.ry * DEG, pitch = Math.max(-1.45, Math.min(1.45, this.pitch)) + p.ws.rp * DEG;
      const cp = Math.cos(pitch);
      let dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp, ox = cam.x, oy = cam.y, oz = cam.z;
      // 向き: 銃が狙いの向き（照準）に近い間は、弾の飛ぶ向き（照準）。走る・リロード・持ち替えで銃を横や下へ向けたら、
      //  銃の向きへ（11-20: 前は銃を横にしても線と点が正面を向いたまま）。6°〜11° の間でなめらかに移す
      const o = this.vm.out.laser, f = this.vm.out.fwd;
      {
        const ca = Math.max(-1, Math.min(1, dx * f[0] + dy * f[1] + dz * f[2])), u = Math.max(0, Math.min(1, (Math.acos(ca) - 0.1) / 0.1)), k = u * u * (3 - 2 * u);
        if (k > 0) {
          dx += (f[0] - dx) * k; dy += (f[1] - dy) * k; dz += (f[2] - dz) * k;
          const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          ox += (o[0] - ox) * k; oy += (o[1] - oy) * k; oz += (o[2] - oz) * k;
        }
      }
      const t = hitAt(ox, oy, oz, dx, dy, dz, p);
      const hx = ox + dx * t, hy = oy + dy * t, hz = oz + dz * t;
      // 線は銃の少し先から（根元は見せない）。一人称の銃は別の画角（狭い）で描くので、その点を世界の画角で同じ画面の位置に移す
      //  （11-20: 前は線の始まりが銃から離れて見えた）
      let sx = o[0] + f[0] * 0.35, sy = o[1] + f[1] * 0.35, sz = o[2] + f[2] * 0.35;
      const C = this.vm.out.cam;
      if (C && cam.fov) {
        const kf = Math.tan(cam.fov / 2) / Math.tan(C.fov / 2), qx = sx - C.x, qy = sy - C.y, qz = sz - C.z;
        const lx = (qx * C.R[0] + qy * C.R[1] + qz * C.R[2]) * kf, ly = (qx * C.U[0] + qy * C.U[1] + qz * C.U[2]) * kf, lz = qx * C.F[0] + qy * C.F[1] + qz * C.F[2];
        sx = C.x + C.R[0] * lx + C.U[0] * ly + C.F[0] * lz; sy = C.y + C.R[1] * lx + C.U[1] * ly + C.F[1] * lz; sz = C.z + C.R[2] * lx + C.U[2] * ly + C.F[2] * lz;
      }
      fx.beam(sx, sy, sz, hx, hy, hz, colOf(p.laser), t < RANGE);
    }
    // ほかの人: 近い順に 10 人まで（大規模戦は 120m まで。赤い点と線は遠くからでも居場所が分かる）
    const far = S.war ? 120 : 45, cand = this._lzCand || (this._lzCand = []);
    cand.length = 0;
    for (const e2 of this.av.list) {
      if (e2.drone || !e2.gun || !e2.gun.wi || !e2.gun.wi.lightOn || !e2.gun.wi.att.laser) continue;
      // 乗り物の中の人（12-05 00:11「自陣側に謎の空まで続く棒みたいなのある」: 装甲車の中の隊員の銃のレーザーが、描かない体の銃の向き
      //  （上）のまま車体を抜けて空まで伸びていた）・倒れた人は描かない
      if (e2.a && (e2.a.veh || e2.a.down || !e2.a.alive)) continue;
      if (e2.gun.wi.att.laser === 'ir' && !nvg) continue;
      const d = Math.hypot(e2.x - cam.x, e2.z - cam.z);
      if (d <= far) cand.push([d, e2]);
    }
    if (cand.length > 10) cand.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < cand.length && i < 10; i++) {
      const e2 = cand[i][1], kind = e2.gun.wi.att.laser;
      const g = e2.gun.f, gm = gunModel(e2.gun.wi.id, e2.gun.wi.att);
      const lp = gm && gm.pts.laserPt ? gm.pts.laserPt : [0, 0, 0.3];
      const ox = g.p[0] + g.l[0] * lp[0] + g.u[0] * lp[1] + g.f[0] * lp[2], oy = g.p[1] + g.l[1] * lp[0] + g.u[1] * lp[1] + g.f[1] * lp[2], oz = g.p[2] + g.l[2] * lp[0] + g.u[2] * lp[1] + g.f[2] * lp[2];
      const L = Math.hypot(g.f[0], g.f[1], g.f[2]) || 1, dx = g.f[0] / L, dy = g.f[1] / L, dz = g.f[2] / L;
      const t = hitAt(ox, oy, oz, dx, dy, dz, e2.a);
      fx.beam(ox, oy, oz, ox + dx * t, oy + dy * t, oz + dz * t, colOf(kind), t < RANGE);
    }
    cand.length = 0;
  }
  // カメラのまわり（5×5マス、床のマスだけ）の焼いた明るさの平均
  // 大規模戦の目の慣れ（0.1 秒ごと）: 目のまわり（建物の中か）と、見ている先の 5 本の線（中か外か・空か）の明るさから。
  //  外で日なた 1・建物の中で 1.42 倍まで（暗い所の見えにくさは少し残す: 12-10 18:55「程よく暗所での視認性低下は設けたい」）。
  //  太陽: 太陽への線（3 本）が通るか（建物・木・地形）で見え方、向いている度合いでまぶしさ。太陽が視野にある間は瞳が縮んで少し暗くなる
  _warEye(cam, dt, sky) {
    const E = this._eye || (this._eye = { t: 0, lb: 0.58, sunV: 0, sunS: 0, rc: { out: [], seenProp: new Set(), seenDoor: new Set() } });
    E.t -= dt;
    const fwd = [Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)];
    const sd = sky.sunDir;
    if (E.t <= 0) {
      E.t = 0.1;
      const w = this.w, ray = (dx, dy, dz, L) => { const hs = warRay(w, cam.x, cam.y, cam.z, dx, dy, dz, L, E.rc); return hs.find(q => q.kind !== 'prop' || (w.cyls[q.cyl] && w.cyls[q.cyl].opaque !== false)); };
      const ind = sunVisAt(w, cam.x, cam.y - 1.6, cam.z) < 0.5;
      let sum = 0;
      for (const [oy, op] of [[0, 0], [0.22, 0.06], [-0.22, 0.06], [0, 0.2], [0, -0.16]]) {
        const yw = cam.yaw + oy, pt = cam.pitch + op, dx = Math.sin(yw) * Math.cos(pt), dy = Math.sin(pt), dz = Math.cos(yw) * Math.cos(pt);
        const h = ray(dx, dy, dz, 30);
        if (!h) sum += dy > 0.05 ? 0.9 : 0.6;
        else { const x = cam.x + dx * h.t0, y = cam.y + dy * h.t0, z = cam.z + dz * h.t0; sum += sunVisAt(w, x, y - 1.0, z) < 0.5 ? 0.11 : 0.56; }
      }
      E.lbT = 0.45 * (ind ? 0.11 : 0.56) + 0.55 * (sum / 5);
      // 太陽の見え方（太陽の円盤のあたり 3 本）
      let vis = 0;
      for (const [a, b] of [[0, 0], [0.006, 0.004], [-0.005, -0.004]]) { const h = ray(sd[0] + a, sd[1] + b, sd[2] - a, 400); if (!h) vis++; }
      E.sunT = vis / 3;
    }
    E.lb += ((E.lbT ?? E.lb) - E.lb) * Math.min(1, dt * 8);
    E.sunV += ((E.sunT ?? 0) - E.sunV) * Math.min(1, dt * 7);
    const cs = fwd[0] * sd[0] + fwd[1] * sd[1] + fwd[2] * sd[2];
    // 視野の中の太陽（画面の端の外 10° ほどまで弱く残る）・向いている度合い（真後ろは 0）
    const asp = this.r.canvas ? this.r.canvas.width / Math.max(1, this.r.canvas.height) : 1.8, half = Math.atan(Math.tan((cam.fov || 1.1) / 2) * asp), inView = Math.max(0, Math.min(1, (cs - Math.cos(half + 0.17)) / Math.max(0.02, 1 - Math.cos(half + 0.17))));
    const k = E.sunV * Math.pow(inView, 1.5), veil = E.sunV * Math.pow(Math.max(0, cs), 6);
    const e = Math.max(0.86, Math.min(1.42, Math.pow(0.61 / (E.lb + 0.05), 0.5))) * (1 - 0.18 * veil);
    return { e, g: k > 0.001 || veil > 0.001 ? { k, veil } : null };
  }
  _localBright(cam) {
    if (this.S.war) return null;
    const w = this.w, b = w._bright; if (!b) return null;
    const ci = Math.floor(cam.x / CS), cj = Math.floor(cam.z / CS), L = Math.max(0, Math.min(w.NL - 1, Math.floor((cam.y - 0.3) / LH)));
    let s = 0, n = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= w.W || j >= w.D) continue;
      const k = w.idx(L, i, j), t = w.cell[k];
      if (t !== 1 && t !== 2 && t !== 10) continue; // 床・屋外・階段
      s += b[k]; n++;
    }
    return n ? s / n : null;
  }
  _localDark(cam) {
    if (this.S.war) return false;
    const b = this.w._bright; if (!b) return false;
    const i = Math.floor(cam.x / CS), j = Math.floor(cam.z / CS), L = Math.max(0, Math.min(this.w.NL - 1, Math.floor(cam.y / LH)));
    if (i < 0 || j < 0 || i >= this.w.W || j >= this.w.D) return false;
    return b[this.w.idx(L, i, j)] < 0.25;
  }
  // 動く光が届く部屋（今いる部屋＋開いた扉・開口・窓でつながる部屋、2段まで）
  _lightRooms(x, y, z, R) {
    const w = this.w, S = this.S;
    if (S.war) return [0];
    const r0 = roomOf(w, x, y - 1, z);
    const out = [r0];
    const rg = roomGraph(w);
    const seen = new Set([r0]);
    let front = [r0];
    for (let depth = 0; depth < 2; depth++) {
      const nx = [];
      for (const r of front) for (const p of rg.adj[r] || []) {
        const other = p.a === r ? p.b : p.a;
        if (seen.has(other)) continue;
        if (Math.hypot(p.x - x, p.z - z) > R) continue;
        let open = p.type !== 'wall';
        if (p.type === 'door') { const ds = S.doors[p.door]; open = ds && (ds.broken || ds.ang.some(a => Math.abs(a) > 0.15)); }
        if (p.type === 'wall') { const k = p.k; open = false; for (let q = 0; q < 4; q++) if (!w.blocks[k * 4 + q] && w.blocks0[k * 4 + q]) open = true; }
        if (!open) continue;
        seen.add(other); out.push(other); nx.push(other);
      }
      front = nx;
    }
    return out;
  }

  // ---- HUD
  _hud(dt) {
    const S = this.S, p = this.p, hud = this.hud;
    this.ctxT -= dt;
    if (this.ctxT <= 0) {
      this.ctxT = 0.12; this.ctx = p.alive && !S.war ? contextOf(S, this.w, p) : null;
      // 乗り越えられるか（ボタンを明るくするだけ。文字は出さない）
      const vp = p.alive && !p.vault ? vaultPlan(S, this.w, p, this._vp || (this._vp = {}), S.war && this.app.settings.jumpBtn ? { noHop: true } : undefined) : null;
      this.vaultOK = !!vp;
      // 置く物を手に持っている: 前に置けるか
      const hg = p.alive && p.ws && p.ws.slot === 2 && p.ws.gear && GEAR[p.ws.gear] && GEAR[p.ws.gear].kind === 'deploy' ? GEAR[p.ws.gear] : null;
      this.depHint = hg ? (depSpot(S, this.w, p, hg.dep) ? `${hg.name}: 射撃で前に置く` : `${hg.name}: ここには置けない（${{ space: '前に物がある', floor: '平らな床だけ', person: '前に人がいる', air: '足元が不安定' }[DEP_WHY] || '場所がない'}）`) : '';
    }
    const c = this.ctx;
    const wi = curWeapon(p);
    // 選んでいた物を持っていない（兵科を替えた・RPG のない兵科）: 投げ物の最初に戻す
    if (this.gearSel === '@long' ? !(p.inv.long && p.inv.long !== 'none' && LONG[p.inv.long]) : this.gearSel && !p.inv.gear.some(g => g.id === this.gearSel)) this.gearSel = (p.inv.gear.find(g => GEAR[g.id].kind === 'nade') || p.inv.gear[0] || {}).id || null;
    if (S.war) this._fixSlots();
    // 投げ物を手に持っている（下投げのボタンを出す・握っている間の信管の輪）
    const nadeHeld = !!(p.alive && !p.down && p.ws && p.ws.slot === 2 && p.ws.gear && GEAR[p.ws.gear] && GEAR[p.ws.gear].kind === 'nade');
    // 射撃の指: 投げ物を持っている間は、ずらすと下投げ（見回さない）
    this.app.input.nadeHeld = nadeHeld;
    const v = {
      veh: S.war && S.veh ? this._vehView() : null,
      p, wi, pvp: S.pvp, war: !!S.war, yaw: this.cam ? this.cam.yaw : p.yaw, adsOn: this.adsOn, slots: S.war ? this._slotView() : null, pick: S.war ? this._ctxView() : null, take: S.war ? this._takeHint() : false, nadeHeld, underArm: nadeHeld && !!this.app.input.underArm,
      // ダッシュを押しているが、ほかの操作（構える・リーン・撃つ・リロード）が先で走っていない
      sprWait: !!(p.alive && !p.sprint && this.app.input && (this.app.input.sprintArm || this.app.input.sprintLock)), leanL: this.leanSide < 0, leanR: this.leanSide > 0, nvgOn: this.nvgOn, hasNvg: p.armor.head === 'nvg',
      gearSel: this.gearSel, gearId: p.ws.gear, team: this.team, c4n: S.war ? (S.nades || []).filter(n => n.type === 'c4' && n.by === p.id).length : 0,
      noFire: !!S.war && p.alive && !p.down && foeBase(S, p.team, p.x, p.z),
      c4: !!(p.alive && !p.down && p.ws.slot === 2 && GEAR[p.ws.gear] && GEAR[p.ws.gear].kind === 'c4'), c4left: (p.inv.gear.find(g => g.id === 'c4') || { n: 0 }).n,
      spread: wi ? spreadDeg(S, p, WEAPONS[wi.id], wi) : 2,
      nextDown: S.war && p.alive && !p.down && p.dbnoCount > 0 ? (WAR_DOWN[p.dbnoCount] || 0) / WAR_DOWN_T : null,
      giveup: S.war && S.m.mode !== 'range' && p.alive && p.down ? (this.time - (this._guT ?? -99) < 2.5 ? 2 : 1) : 0,
      rangeM: this._rangeM(), rep: this._repUI(),
      downInfo: S.war && S.m.mode !== 'range' && p.alive && p.down ? this._downInfo() : null, killedBy: this._kbView(),
      optic: p.ws && p.ws.slot === 2 && p.ws.gear === 'binoc' ? BINOC_OPTIC : null, canVault: this.vaultOK !== false, rally: this._rallyBtn(), call: this._callBtn(), rl: this._rlProg(p),
      ctxLabel: c && !tooFar(c) ? (c.def.far ? '回り込む' : (OP_NAME[c.def.op] || c.def.op)) : '',
      cmdLabel: '命令', mmZoom: this.mmZoom,
      droneOK: S.pvp && S.m.kind !== 'tdm' && p.team === S.m.att && (S.m.phase === 'prep' ? !!p.staged : S.m.phase === 'action' && p.alive && !p.down) && ((p.dronesLeft ?? 2) > 0 || S.actors.some(d => d.isDrone && d.owner === p.id && d.alive)),
      zoneOK: S.pvp && S.m.kind !== 'tdm' && p.team === S.m.att && (S.m.phase === 'pre' || S.m.phase === 'prep'),
      camsOK: S.pvp && S.m.kind !== 'tdm' && p.team === S.m.def && p.alive && !p.down && (S.m.phase === 'prep' || S.m.phase === 'action') && !!(S.cams && S.cams.some(c => c.ok)), camOn: this.camView != null,
    };
    if (v.zoneOK) { const zs = attackZones(this.w, this.def); v.zoneLabel = (zs[p.zone ?? 0] || zs[0] || {}).name || ''; if (zs.length < 2) v.zoneOK = false; }
    // 照準器の今の状態（倍率を切り替えると、模様・スコープの像・広い視野が変わる）
    if (wi) { const g = gunModel(wi.id, wi.att); if (g && g.pts.optic) { const o = opticOf(wi), key = wi.att.sight + o.kind + o.zoom; if (!this._opt || this._opt.key !== key || this._opt.base !== g.pts.optic) this._opt = { key, base: g.pts.optic, v: { ...g.pts.optic, kind: o.kind, scope: o.scope && !o.boost, wide: o.wide, zoom: o.zoom } }; v.optic = this._opt.v; } }
    v.boosterFx = this.vm?.on && this.vm.boostIn && this._scopeFx?.magnify > 1 ? this._scopeFx : null;
    v.retOff = this._retOff; v.scopeFx = this._scopeFx; v.pipFx = this._pip ? this._pip.css : null;
    if (this.droneId != null || this.camView != null) v.hideCross = true;
    // 案内
    let prompt = '';
    if (c && !tooFar(c)) prompt = `${ctxName(c, S)}: ${OP_NAME[c.def.op] || c.def.op}` + (c.def.far ? '（間に物がある）' : c.ops.length > 1 ? '（長押し: メニュー）' : '');
    if (!c && this.depHint) prompt = this.depHint;
    if (p.act) { v.prog = Math.min(1, p.act.t / p.act.dur); v.progLabel = S.war && p.act.k === 'revive' ? '起こす' : OP_NAME[p.act.k] || ''; prompt = ''; }
    // 衛生が手持ちのキットで処置している（脚の負傷・ダウンの段階。2 秒）
    else if (S.war && p.ws.slot === 2 && p.ws.gear === 'medkit' && p.ws.healT > 0 && p.ws.careK != null) { v.prog = p.ws.careK; v.progLabel = ''; }
    // 投げ物を握っている（ピンを抜いた）: 信管の残りを輪で（離すと投げる。0 で手の中で爆発）
    else if (nadeHeld && p.ws.cook != null && !GEAR[p.ws.gear].impact && !(S.war && GEAR[p.ws.gear].noCookWar)) { const fz = fuseOf(S, p.ws.gear), left = Math.max(0, fz - p.ws.cook); v.prog = Math.min(1, p.ws.cook / fz); v.progLabel = `${left.toFixed(1)}秒`; }
    if (this.droneId != null) prompt = S.m && S.m.phase === 'prep' && p.staged ? 'ドローン ― 射撃: 敵にマーク／乗り越え: ジャンプ（準備が終わると出現地点に出る）' : 'ドローン ― 射撃: マーク／乗り越え: ジャンプ／ドローン: 戻る';
    else if (p.staged) prompt = '準備中 ― ドローンで偵察できる' + (v.zoneOK ? '（出現地点のボタンで出る場所を選ぶ）' : '');
    if (this.camView != null) prompt = `監視カメラ ${this.camView + 1}/${(S.cams || []).length} ― 射撃: 印をつける／カメラ: 次（長押し・動く: 戻る）`;
    // 防衛側が建物の外にいる: 2.5秒で居場所が知られる
    if (S.pvp && S.m && S.m.kind !== 'tdm' && p.team === S.m.def && (p.outT || 0) > 0 && p.alive) prompt = (p.outT >= OUT_GRACE ? '建物の外 ― 攻撃側に居場所が見えている' : `建物の外 ― あと${Math.max(0, OUT_GRACE - p.outT).toFixed(1)}秒で居場所が知られる`);
    // 手に持った特殊装備の使い方
    if (!p.act && p.ws.slot === 3 && !p.peek && p.ws.st !== 'holster') {
      const L = p.inv.long, door = c && c.k === 'door';
      if (L === 'ram' || L === 'breacher') prompt = door && c.ops.some(o => o.op === (L === 'ram' ? 'ram' : 'breach')) ? `射撃: ${L === 'ram' ? '破城槌で開ける' : '散弾で開ける'}` : '閉じた扉を見て、射撃で使う';
      else if (L === 'wand') prompt = door && c.ops.some(o => o.op === 'wand') ? '射撃: 扉の下をのぞく' : '射撃: 角の先をのぞく';
    }
    if (S.war) { prompt = this._warPrompt(prompt); this._warOverlay(); this._warDeploy(); }
    // 加点通知と同じフレームに消費があっても、最終残高を要請ボタンと揃える。
    hud.sqPoints(S.war && S.m.mode !== 'range' && S.m.mode !== 'tdm' ? this._squadPoints() : null);
    v.prompt = prompt;
    // のぞいている間
    hud.setPeek(p.peek && p.alive ? p.peek.k : null);
    // 目的
    const ob = this._objectives();
    v.objKey = ob.key; v.objHTML = ob.html;
    // 分隊の欄: 兵科・名前・体力・状態（ダウン・出撃待ち・距離）
    if (S.war && S.m.mode !== 'range' && this.app.settings.squadList) {
      const team = S.actors.filter(a => a !== p && a.team === p.team && a.squad === p.squad && !a.isDrone);
      const stOf = (a) => !a.alive ? '出撃待ち' : a.down ? 'ダウン' : Math.round(Math.hypot(a.x - p.x, a.z - p.z)) + 'm';
      v.squadKey = team.map(a => `${a.id}${Math.round(a.hp / 10)}${stOf(a)}${a.warCls || ''}${isLead(S, a) ? 'L' : ''}`).join('|');
      v.squadHTML = team.map(a => `<div class="sq w${a.down || !a.alive ? ' dn' : ''}"><i></i><b>${(CLASSES[a.warCls] || {}).short || ''} ${a.name || ''}${isLead(S, a) ? leadIcon : ''}</b><em style="width:${a.alive ? Math.max(0, a.hp / a.maxHp * 100) : 0}%"></em><small>${stOf(a)}</small></div>`).join('');
    }
    // 隊員
    if (!S.pvp) {
      const team = S.actors.filter(a => a.kind === 'swat' && a !== p);
      v.squadKey = team.map(a => `${a.id}${Math.round(a.hp / 10)}${a.down ? 'd' : ''}${a.alive ? '' : 'x'}${a.ai && a.ai.order ? a.ai.order.cmd + (a.ai.order.stage || '') : ''}`).join('|');
      v.squadHTML = team.map(a => `<div class="sq ${a.ai ? a.ai.squad : 'p'}${a.down || !a.alive ? ' dn' : ''}"><i></i><b>${a.name}</b><em style="width:${Math.max(0, a.hp / a.maxHp * 100)}%"></em><small>${a.down || !a.alive ? '行動不能' : a.ai && a.ai.order ? cmdName(a.ai.order.cmd, a.ai.order.stage) : a.ai ? '追従' : ''}</small></div>`).join('');
    }
    // ミニマップの印
    const marks = [];
    for (const a of S.actors) {
      if (a === p || a.isDrone || (!a.alive && !a.dead)) continue;
      const mate = S.pvp ? a.team === p.team : a.kind === 'swat';
      if (mate) { marks.push({ x: a.x, z: a.z, col: a.alive ? (a.down ? '#ffaa33' : TC.ally) : '#666' }); continue; }
      // 見えている・印のついた相手
      const seenRecently = a.spot > 0 && (!S.pvp || a.spotTeam === p.team);
      // 大規模戦: スポットされた敵・撃って見えた敵はミニマップに赤い菱形（壁の向こうでも）
      if (S.war && a.alive && !a.down && a.team !== p.team && ((S.m.spots || []).some(q => q.id === a.id && q.team === p.team && q.until > S.t) || (this._reveal && (this._reveal.get(a.id) || {}).until > this.time))) { marks.push({ x: a.x, z: a.z, col: TC.enemy, r: 3.4, dia: true }); continue; }
      const vis = this._visCache(a);
      if (seenRecently || vis) marks.push({ x: a.x, z: a.z, col: a.kind === 'civ' ? '#7be07b' : a.cuffed || a.comply ? '#ffd24a' : '#ff4a3a', r: 3 });
    }
    if (S.m && S.m.bombs) for (const b of S.m.bombs) if (!b.done && b.found) marks.push({ x: b.x, z: b.z, col: '#ff9a20', r: 4, sq: true });
    if (S.m && S.m.sites && S.pvp) for (const s2 of S.m.sites) if (S.m.target == null || s2.id === S.m.target) marks.push({ x: s2.x, z: s2.z, col: 'rgba(255,255,255,0.9)', r: 5, sq: true });
    // 味方の置いた物（置ける盾・有刺鉄線）
    if (S.rallies) for (const r of S.rallies) if (r.team === p.team && r.sq === p.squad) marks.push({ x: r.x, z: r.z, col: '#9be37a', r: 3.4, sq: true });
    // 味方の乗り物（12-04）: 四角
    if (S.veh) for (const vv of S.veh) if (!vv.dead && vv.team === p.team && !(p.veh && p.veh.id === vv.id)) marks.push({ x: vv.x, z: vv.z, col: TC.ally, r: 4, sq: true });
    // 修理を頼まれた乗り物: 黄色い輪（頼んだ人と工兵。遠ければ、ミニマップのふちに向きだけ）
    if (S.m && S.m.fix) for (const q of S.m.fix) { const vv = q.team === p.team && (p.warCls === 'engineer' || q.by === p.id) ? vehById(S, q.v) : null; if (vv && !vv.dead && Math.hypot(vv.x - p.x, vv.z - p.z) < 200) marks.push({ x: vv.x, z: vv.z, col: '#ffd84a', ring: true }); }
    if (S.deps) for (const d of S.deps) if (d.team === p.team && Math.abs(d.y - p.y) < 1.6) marks.push({ x: d.x, z: d.z, col: d.k === 'wire' ? 'rgba(190,190,180,0.85)' : 'rgba(120,160,140,0.95)', r: d.k === 'wire' ? 2.4 : 2.8, sq: true });
    v.marks = marks;
    hud.update(v);
    // スコア表（対戦）: 開いている間は 0.5 秒ごとに作り直す
    if (((S.pvp && !S.war) || (S.war && S.m.mode !== 'range')) && this.boardOn) { this._bdT = (this._bdT || 0) - dt; if (this._bdT <= 0) { this._bdT = 0.5; hud.board(this._boardData()); } }
    else hud.board(null);
    this._mmT = (this._mmT || 0) - dt;
    if (this._mmT <= 0) { this._mmT = 0.066; hud.drawMinimap(v); }
  }
  // 倒れている間の表示（11-27 14:22「ダウン中の UI 見直して」）: 起こしてもらえる残りの時間（帯と秒）・起こしている人・いちばん近い味方
  // 倒された時の表示（第4段階）: 倒した相手の名前と、武器の絵・名前だけを画面の下に 2 秒。ダウンでも死亡でも同じ。触れたら消える。
  //  相手の居場所は教えない（相手を映すカメラ・光・印・距離は出さない。視点も相手の方へ動かさない）。倒れた直後の 0.4 秒に触れた分は、撃ち合いの指なので数えない
  _killedBy(e) {
    const S = this.S, p = this.p, k = S.byId[e.by], w = killSrc(k, e);
    if (e.kind === 'redeploy' || !w.n && !k) { this._kb = null; return; }
    const who = !k ? '' : k === p ? '<b>自分</b>' : `<b class="${k.team === p.team ? 'ally' : 'enemy'}">${esc(nm(k))}</b>`;
    this._kb = { t: this.time, n: this.app.input.downs || 0, html: who + (w.ic ? `<i>${w.ic}</i>` : '') + (w.n ? `<span>${esc(w.n)}</span>` : '') };
  }
  _kbView() {
    const q = this._kb; if (!q) return '';
    const n = this.app.input.downs || 0, t = this.time - q.t;
    if (t < 0.4) q.n = n; else if (n !== q.n || t > 2) { this._kb = null; return ''; }
    return q.html;
  }
  // 死んだ後、出撃の画面が出るまで（1.8 秒）: 自分の倒れた場所を、少し上の後ろから見下ろす。目の位置から 0.6 秒で上がる
  //  （前は、生きている味方のうち番号がいちばん若い人の背中が映っていた）。壁と天井の手前で止め、水の中なら水面の上から
  _deadCam() {
    const p = this.p, w = this.w, D = this._dc || (this._dc = { x: this.cam.x, y: this.cam.y, z: this.cam.z, yaw: this.cam.yaw, pitch: this.cam.pitch, roll: this.cam.roll || 0, fov: this.cam.fov, far: this._wasVeh ? 1.8 : 1 });
    const u = Math.min(1, Math.max(0, (this.time - (this.kiaT ?? -99)) / 0.6)), k = 1 - (1 - u) ** 3;
    const by = p.y + 0.35, wl = w.waterAt ? w.waterAt(p.x, p.z) : null, fx = Math.sin(D.yaw), fz = Math.cos(D.yaw);
    let T = [p.x - fx * 2.2 * D.far, by + 3 * D.far, p.z - fz * 2.2 * D.far]; if (wl != null && wl > by) T[1] = Math.max(T[1], wl + 2);
    T = camClear(w, p.x, p.y + 0.9, p.z, T[0], T[1], T[2], CAM_CLR, this._dcT || (this._dcT = [0, 0, 0]));
    const x = D.x + (T[0] - D.x) * k, y = D.y + (T[1] - D.y) * k, z = D.z + (T[2] - D.z) * k, h = Math.hypot(p.x - T[0], p.z - T[2]);
    // 向き: 体のまん中へ。真上で止まった時は、死んだ時の向きのまま見下ろす
    const ty = h > 0.3 ? Math.atan2(p.x - T[0], p.z - T[2]) : D.yaw, tp = Math.max(-1.35, Math.atan2(by - T[1], Math.max(0.05, h)));
    const dy = Math.atan2(Math.sin(ty - D.yaw), Math.cos(ty - D.yaw));
    return { x, y, z, yaw: D.yaw + dy * k, pitch: D.pitch + (tp - D.pitch) * k, roll: D.roll * (1 - k), fov: D.fov };
  }
  _downInfo() {
    const S = this.S, p = this.p;
    // full: この回に使える分（1 回目 1・2 回目 2/3・3 回目 1/3）、k: 残り（どちらも 30 秒を 1 とする）
    const T = downSec(p), full = T / WAR_DOWN_T, r = Math.max(0, Math.min(1, (p.dbno || 0) / DBNO)), k = r * full, sec = Math.ceil(r * T);
    const rev = p.revT != null && S.t - p.revT <= 2 ? ((S.byId[p.revBy] || {}).name || '味方') : null;
    let near = null, nm = '';
    for (const a of S.actors) { if (a === p || a.team !== p.team || !a.alive || a.down) continue; const d = Math.hypot(a.x - p.x, a.z - p.z); if (near == null || d < near) { near = d; nm = a.warCls === 'medic' ? '衛生' : '味方'; } }
    let med = null; for (const a of S.actors) { if (a === p || a.team !== p.team || !a.alive || a.down || a.warCls !== 'medic') continue; const d = Math.hypot(a.x - p.x, a.z - p.z); if (med == null || d < med) med = d; }
    return { k, full, sec, rev, drag: p.dragBy != null ? ((S.byId[p.dragBy] || {}).name || '味方') : null, near: near == null ? null : Math.round(near), nearK: nm, med: med == null ? null : Math.round(med) };
  }
  // 大規模戦: 拠点の中の案内（確保中・奪い合い・中立に戻している）
  _warPrompt(prompt) {
    const S = this.S, p = this.p, m = S.m;
    if (!p.alive) return '';
    // 倒れている: 起こしてもらえるまでの残り（起こされている間は止まる）
    // 倒れている: 案内の文字は出さない（倒れている間の表示 _downInfo が出す）
    if (p.down) return '';
    // 近くに倒れた味方: 包帯のボタンで起こす
    if (p.drag != null && !p.act) { const b = S.byId[p.drag]; return `${(b && b.name) || '味方'} を引きずっている ― 離すのボタン・包帯のボタンで起こす`; }
    if (!p.act) { const rt = this._reviveTgt(); if (rt) return p.inv.gear.some(x => x.id === 'bandage' && x.n > 0) ? `${rt.name} を起こす ― 包帯のボタン（引きずる ― 引きずるのボタン）` : `${rt.name} を起こすには包帯が要る（引きずる ― 引きずるのボタン）`; }
    // 道具の使い方・弾薬箱の説明の文字は出さない
    for (const f of m.flags) {
      if (Math.hypot(p.x - f.x, p.z - f.z) > f.r) continue;
      const my = p.team, mine = my === 0 ? f.prog : -f.prog, pct = Math.round(Math.abs(f.prog) * 100);
      const nm = f.id;
      if (f.contested && f.n[0] === f.n[1]) return `${nm} 奪い合い`;
      if (f.owner === my && mine >= 0.999) return '';
      if (f.owner === 1 - my) return `${nm} 中立へ ${100 - pct}%`;
      if (mine > 0) return `${nm} 確保中 ${pct}%`;
      return `${nm} 敵が確保中 ${pct}%`;
    }
    return prompt;
  }
  // 大規模戦: 世界の上の印（拠点の文字と距離・味方の頭の上の印）。画面の座標は描画の行列で求める
  _warOverlay() {
    const S = this.S, p = this.p, r = this.r, cam = this.cam;
    if (!cam || !r.vp) { this.hud.warMarks(null); return; }
    const vp = r.vp, W = this.hud.stage.w, H = this.hud.stage.h, list = [];
    const proj = (x, y, z) => { const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (cw < 0.1) return null; return [(cx / cw * 0.5 + 0.5) * W, (1 - (cy / cw * 0.5 + 0.5)) * H]; };
    const my = p.team, goal = S.m.sqGoal && S.m.sqGoal[my + ':' + p.squad];
    const colOf = (o) => o < 0 ? 'rgba(235,235,230,0.95)' : o === my ? TC.ally : TC.enemy;
    // 乗り物の砲・銃が今向いている先（弾が落ちる所。12-05 00:18・03:24）: 照準の真ん中とずれていれば、砲が追いついていない・届かない
    if (p.alive && !p.down && p.veh) {
      const sv = seatView(S, p);
      if (sv === 'tgun' || sv === 'cmdr' || sv === 'gun') {
        if (!this._gpT || this.time - this._gpT > 0.05) { this._gpT = this.time; this._gp = this._gunPoint(p); }
        const q = this._gp && proj(this._gp[0], this._gp[1], this._gp[2]);
        if (q && q[0] > -20 && q[0] < W + 20 && q[1] > -20 && q[1] < H + 20) list.push({ k: 'gunpt', x: q[0], y: q[1], on: Math.hypot(q[0] - W / 2, q[1] - H / 2) < 6 });
      }
    }
    for (const f of S.m.flags) {
      const q = proj(f.x, f.y + 11, f.z); if (!q) continue;
      const d = Math.hypot(f.x - cam.x, f.z - cam.z);
      const capping = Math.abs(f.prog) < 0.999 && (f.n[0] || f.n[1]);
      list.push({ k: 'flag', x: q[0], y: Math.max(14, Math.min(H - 14, q[1])), t: f.id, col: colOf(f.owner), d, prog: capping ? f.prog : null, pcol: f.prog > 0 ? (my === 0 ? TC.ally : TC.enemy) : (my === 1 ? TC.ally : TC.enemy), goal: f.id === goal ? (f.owner === my ? '防衛' : '攻撃') : '' });
    }
    if (S.rallies) for (const rl of S.rallies) {
      if (rl.team !== my || rl.sq !== p.squad) continue;
      const d = Math.hypot(rl.x - cam.x, rl.z - cam.z); if (d > 300) continue;
      const q = proj(rl.x, rl.y + 1.4, rl.z); if (!q || q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) continue;
      list.push({ k: 'sign', x: q[0], y: q[1], t: 'ビーコン ' + Math.round(d) + 'm', d });
    }
    if (this.w.signs) {
      const put = [];
      const sg2 = this.w.signs.map(sg => ({ sg, d: Math.hypot(sg.x - cam.x, sg.z - cam.z) })).sort((a, b) => a.d - b.d);
      for (const { sg, d } of sg2) {
        if (d > 1150) continue;
        const q = proj(sg.x, sg.y, sg.z); if (!q || q[0] < -30 || q[0] > W + 30 || q[1] < -20 || q[1] > H + 20) continue;
        if (put.some(o => Math.abs(o[0] - q[0]) < 50 && Math.abs(o[1] - q[1]) < 20)) continue;
        put.push(q);
        list.push({ k: 'sign', x: q[0], y: q[1], t: sg.d + 'm', d });
      }
    }
    // 倒れた味方:
    //  衛生は 150m 以内の倒れた味方すべてに十字と残りの輪。ほかの兵科は分隊の人（150m）と近くの味方（40m）に十字だけ
    const medic = p.warCls === 'medic' && p.alive && !p.down;
    for (const a of S.actors) {
      if (a === p || !a.alive || !a.down || a.team !== my) continue;
      const d = Math.hypot(a.x - cam.x, a.z - cam.z);
      if (d > 150 || (!medic && a.squad !== p.squad && d > 40)) continue;
      const q = proj(a.x, a.y + 0.9, a.z); if (!q || q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) continue;
      list.push({ k: 'downm', x: q[0], y: q[1], d, left: medic ? Math.max(0, Math.min(1, (a.dbno || 0) / DBNO)) * downSec(a) / WAR_DOWN_T : null, full: downSec(a) / WAR_DOWN_T, rev: a.revT != null && S.t - a.revT <= 2 });
    }
    for (const a of S.actors) {
      if (a === p || !a.alive || a.down || a.team !== my) continue;
      const d = Math.hypot(a.x - cam.x, a.z - cam.z); if (d > 140) continue;
      const q = proj(a.x, a.y + bodyH(a) + 0.45, a.z); if (!q || q[0] < -20 || q[0] > W + 20 || q[1] < -20 || q[1] > H + 20) continue;
      const sq = a.squad === p.squad;
      list.push({ k: sq ? 'squad' : 'ally', x: q[0], y: q[1], col: a.down ? '#ffaa33' : sq ? '#6ee07a' : TC.ally, t: sq ? a.name : '', d });
    }
    // 印をつけた敵（分隊の誰かがつけた。10 秒。頭の上の赤い印と距離）
    // 頭の上の赤い菱形は、自分から見通しがある時だけ
    //  撃って見えた敵（消音器もフラッシュハイダーもない銃で撃った・60m まで）も、同じ形で短く出る
    const spotIds = new Map();
    for (const q of this.app.settings.showPings === false ? [] : S.m.spots || []) if (q.team === my && q.until > S.t) spotIds.set(q.id, 'spot');
    if (this._reveal) for (const [id, r] of this._reveal) if (r.until > this.time && r.world && !spotIds.has(id)) spotIds.set(id, 'fire');
    for (const [id] of spotIds) {
      const a = S.byId[id]; if (!a || !a.alive || a.down) continue;
      const d = Math.hypot(a.x - cam.x, a.z - cam.z), hy = a.y + bodyH(a) * 0.85;
      if (!this._spotSeen(a, cam, hy)) continue;
      const pr = proj(a.x, a.y + bodyH(a) + 0.55, a.z); if (!pr || pr[0] < -20 || pr[0] > W + 20 || pr[1] < -20 || pr[1] > H + 20) continue;
      list.push({ k: 'spot', x: pr[0], y: pr[1], col: TC.enemy, d });
    }
    // 要請（11-27 16:51）: 味方の頭の上に「弾薬」「衛生兵」など（8 秒）。「敵発見」は照準の先の場所に赤い印（分隊・8 秒）
    if (this._reqMarks && this._reqMarks.length) {
      this._reqMarks = this._reqMarks.filter(r => r.until > this.time);
      for (const r of this._reqMarks) {
        if (r.k === 'enemy') {
          if (r.sq !== p.squad) continue;
          const pr = proj(r.x, r.y + 0.6, r.z); if (!pr || pr[0] < -20 || pr[0] > W + 20 || pr[1] < -20 || pr[1] > H + 20) continue;
          list.push({ k: 'ping', x: pr[0], y: pr[1], d: Math.hypot(r.x - cam.x, r.z - cam.z) });
        } else {
          const a = S.byId[r.id]; if (!a || a === p || !a.alive) continue;
          const d = Math.hypot(a.x - cam.x, a.z - cam.z); if (d > 200) continue;
          const pr = proj(a.x, a.y + bodyH(a) + 0.95, a.z); if (!pr || pr[0] < -20 || pr[0] > W + 20 || pr[1] < -20 || pr[1] > H + 20) continue;
          list.push({ k: 'req', x: pr[0], y: pr[1], t: REQ_TAG[r.k] || '', d });
        }
      }
    }
    // 修理の頼み（0.1.160。S.m.fix）: 乗り物の上に「修理 45%」と距離。頼んだ人と工兵には終わるまで、ほかの味方には 8 秒。画面の外の時は、ミニマップの黄色い輪（照準のまわりには出さない）
    if (S.m.fix && S.m.fix.length) for (const q of S.m.fix) {
      if (q.team !== p.team) continue; const v = vehById(S, q.v); if (!v || v.dead) continue;
      const eng = p.warCls === 'engineer', age = (S.t - q.t) * S.dt, d = Math.hypot(v.x - cam.x, v.z - cam.z); if (!(eng && d < 200) && q.by !== p.id && (age > 8 || d > 200)) continue; if (p.veh && p.veh.id === v.id) continue;
      const pr = proj(v.x, v.y + (VEH[v.type].H || 2) + 0.9, v.z);
      if (pr && pr[0] > 0 && pr[0] < W && pr[1] > 0 && pr[1] < H) list.push({ k: 'req', x: pr[0], y: pr[1], t: `修理 ${Math.ceil(v.hp / v.hp0 * 100)}%`, d });
    }
    // 要請の印（味方だけ。war/air.js）: 補給は緑の札「補給 ◯秒」、爆撃は危険の輪「爆撃 ◯秒」。着いた味方の補給の箱は緑の札（200m まで）
    if (S.war && S.marks && S.marks.length) for (const mk of S.marks) {
      if (mk.team !== p.team) continue;
      const left = Math.max(0, Math.ceil((mk.until - S.t) * S.dt)), pr = proj(mk.x, mk.y + 1.5, mk.z);
      if (!pr || pr[0] < -40 || pr[0] > W + 40 || pr[1] < -40 || pr[1] > H + 40) continue;
      list.push({ k: 'callm', x: pr[0], y: pr[1], t: (mk.k === 'bomb' ? '爆撃' : '補給') + (left > 0 ? ' ' + left + '秒' : ''), bomb: mk.k === 'bomb', d: Math.hypot(mk.x - cam.x, mk.z - cam.z) });
    }
    if (S.war && S.drops && S.drops.length) for (const q of S.drops) {
      if (q.team !== p.team || q.st !== 'land') continue;
      const d = Math.hypot(q.x - cam.x, q.z - cam.z); if (d > 200) continue;
      const pr = proj(q.x, q.y + 1.9, q.z); if (!pr || pr[0] < -20 || pr[0] > W + 20 || pr[1] < -20 || pr[1] > H + 20) continue;
      list.push({ k: 'callm', x: pr[0], y: pr[1], t: '補給', d });
    }
    this.hud.warMarks(list);
  }
  // 大規模戦: 兵科と銃の好み（プロフィールに残す）
  // LOADOUT の「道具」の行: 副の道具を「◀ 名前 ▶」で選ぶ
  // 近接武器の行（道具のタブ。12-04 16:38）
  _melRow(sel) { return melRow(sel); }
  _gadRow(cls, sel) { return gadRow(cls, sel); }
  _warPrefs() { return warPrefs(this.app.profile); }
  // スポットの頭の上の印を出してよいか: 自分（カメラ）から相手の胸まで見通しがあり、煙で隠れていない（0.15 秒ごとに調べ直す）
  _spotSeen(a, cam, hy) {
    const C = this._spotVis || (this._spotVis = new Map()), c = C.get(a.id);
    if (c && this.time - c.t < 0.15) return c.v;
    const v = warLos(this.w, cam.x, cam.y, cam.z, a.x, hy, a.z) && smokeBetween(this.S, cam.x, cam.y, cam.z, a.x, hy, a.z) < 0.6;
    C.set(a.id, { t: this.time, v }); return v;
  }
  // LOADOUT のタブ（メイン pri・サブ sec・道具 gad）。前の名前（gun・att → メイン、att2 → サブ）も読む
  _loTab() { const t = this.dloTab; return t === 'sec' || t === 'att2' ? 'sec' : t === 'gad' ? 'gad' : 'pri'; }
  _warPick() { const W = this._warPrefs(), c = this.dcls || 'assault'; return { cls: c, gun: W.guns[c], sec: W.secs[c], att: W.att, gad: (W.gad || {})[c], mel: W.mel || 'knife' }; }
  _warPickSave() {
    const W = this._warPrefs(); W.cls = this.dcls;
    this.app.saveProfile();
    this.acts.push({ a: 'warClass', ...this._warPick() });
    if (this.p.deployAt) this.acts.push({ a: 'warDeploy', at: this.p.deployAt, ...this._warPick() });
  }
  // 大規模戦: 倒れている間（倒れて 1.8 秒あと）と試合の始めに、出撃の画面を出す
  _warDeploy() {
    const S = this.S, p = this.p, m = S.m;
    const show = !p.alive && !m.over && (!p.deployed || this.time - (this.kiaT ?? -99) > 1.8);
    if (!show) { this.hud.deploy(null); return; }
    if (!this.dcls) { const W = this._warPrefs(); this.dcls = canPick(p, W.cls) ? W.cls : 'assault'; this.acts.push({ a: 'warClass', ...this._warPick() }); }
    // 倒れたら自動で出撃: 時間が来たら前に選んだ場所から出る（場所・兵科は変えられる）
    if (this.app.settings.autoDeploy && !p.deployAt && !m.over && m.mode !== 'range' && !(m.mode === 'conquest' && m.tickets[p.team] <= 0) && this._adT !== this.kiaT) {
      this._adT = this.kiaT;
      this.acts.push({ a: 'warDeploy', at: m.mode === 'conquest' || this.dsel === 'rally' || String(this.dsel).startsWith('sq:') ? (this.dsel || 'hq') : 'auto', ...this._warPick() });
    }
    this.hud.deploy(this._warDeployData());
  }
  _squadPoints() {
    return this.S.m.sqp?.[this.p.team + ':' + this.p.squad] ?? 0;
  }
  // 分隊長の要請のボタン（war/callin.js）: 分隊長で、要請のあるモードの時だけ
  _callBtn() {
    const S = this.S, p = this.p, m = S.m;
    if (!S.war || !m || !isLead(S, p) || !p.alive || p.down || p.veh || !CALLIN_ORDER.some(k => callinOK(S, k))) return null;
    return true;
  }
  _callMenu(e) {
    const S = this.S, p = this.p, m = S.m, pts = (m.sqp || {})[p.team + ':' + p.squad] || 0, cd = m.bombCd && m.bombCd[p.team] > S.t ? Math.ceil((m.bombCd[p.team] - S.t) * S.dt) : 0;
    const sct = (m.sqCd || {})[p.team + ':' + p.squad + 'supply'] || 0, sc = sct > S.t ? Math.ceil((sct - S.t) * S.dt) : 0;
    const items = CALLIN_ORDER.filter(k => callinOK(S, k)).map(k => ({
      label: CALLIN[k].name, sub: (k === 'bomb' && cd) ? cd + '秒' : (k === 'supply' && sc) ? sc + '秒' : CALLIN[k].cost + ' pt',
      disabled: pts < CALLIN[k].cost || (k === 'bomb' && cd > 0) || (k === 'supply' && sc > 0),
      go: () => { if (CALLIN[k].build) { this._placeStart(k); return; } this.acts.push({ a: 'callin', k, lg: leadGen(this.S, this.p) }); this.au.ui('radio'); },
    }));
    this.app.input.openRadial('call', items, e.pid, e.x, e.y);
    if (this.app.input.radial) this.app.input.radial.title = CALLIN.bomb && items.length > 2 ? '要請（照準の先・建てる物は置く所を決める）' : '要請';
  }
  // 建てる物を置く（12-10 19:02「選択した後半透明の表示が出て置き方（向きなど）置き場所を確認して調整してから決定したら置く」）:
  //  選ぶと半透明の形が照準の先（足もとから 0.9〜5m）の地面に出る。緑なら置ける・赤なら置けない（12-11 00:11 理由は出さない）。
  //  回す（リロードのボタン・R）: 見ている向きに横 ↔ 縦（90°。見回しても見る向きに対して同じ置き方のまま）。置く: 撃つボタン か「置く」。やめる:「やめる」
  //  分隊ポイントはここでは減らない（置いた時に払う）
  _placeStart(k) {
    const p = this.p; if (!p || !p.alive || p.down || p.veh) return;
    this.place = { k, rel: 0, x: p.x, z: p.z, ok: false, why: '', spec: null };
    this._plHoldFire = !!this.app.input.hold.has('fire');
    this.au.ui('tap');
  }
  _placeEnd(msg) { this.place = null; if (this.wghost) this.wghost.set(null); this.hud.placeUI(null); if (msg) this.hud.feed(msg, 'warn'); }
  _placeRot() { if (this.place) { this.place.rel ^= 1; this.au.ui('tap'); } }
  _placeGo() {
    const P = this.place; if (!P) return;
    if (!P.spec) { this.au.ui('deny'); return; } // 置けない時は理由を出さない（12-11 00:11）。形が赤いまま、押しても置かれない
    this.acts.push({ a: 'callin', k: P.k, pl: { x: P.x, z: P.z, yaw: P.th }, lg: leadGen(this.S, this.p) }); this.au.ui('radio');
    this._plHoldFire = true; this._placeEnd();
  }
  _placeStep() {
    const P = this.place, p = this.p, S = this.S, m = S.m; if (!P) return;
    const pts = m && m.sqp ? m.sqp[p.team + ':' + p.squad] || 0 : 0;
    if (!p.alive || p.down || p.veh || !isLead(S, p)) { this._placeEnd(); return; }
    if (pts < CALLIN[P.k].cost) { this._placeEnd('分隊ポイントが足りない'); return; }
    // 照準の先の地面（遠すぎ・空を見ている時は 5m 先、近すぎる時は 0.9m 先）
    const yaw = this.yaw, pitch = this.pitch, eye = eyeOf(S, p), R0 = BUILD_R[0] + 0.05, R1 = BUILD_R[1] - 0.05;
    const hp = aimPoint(S, this.w, { yaw, pitch }, eye, R1 + 2.5);
    let d = hp ? Math.hypot(hp[0] - p.x, hp[2] - p.z) : R1;
    d = Math.max(R0, Math.min(R1, d));
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    P.x = Math.round((p.x + fx * d) * 20) / 20; P.z = Math.round((p.z + fz * d) * 20) / 20;
    // 長い辺の向き（12-11「360° 回転」）: 見ている向きに横（rel 0）か縦（rel 1）。見回すとそのまま回る（どの角度でも。5° 刻み）
    const tv = Math.atan2(fz, fx), D5 = Math.PI / 36;
    P.th = Math.round((tv + (P.rel ? 0 : Math.PI / 2)) / D5) * D5;
    const out = {}; P.spec = buildSpec(S, this.w, p, P.k, { x: P.x, z: P.z, yaw: P.th }, out);
    // 置けない時も形は出す（どこに出ようとしているか分かるように）
    let box = P.spec, th = P.spec ? P.spec.th : P.th;
    if (!box) { const D = buildDim(P.k), g = heightAt(this.w, P.x, P.z); box = { x0: P.x, x1: P.x, z0: P.z, z1: P.z, y0: g - 0.15, y1: g + D.H }; }
    if (this.wghost) this.wghost.set({ k: P.k, box, th, ok: !!P.spec });
    this.hud.placeUI({ name: CALLIN[P.k].name, cost: CALLIN[P.k].cost, ok: !!P.spec });
  }
  // 集合地点のボタン: 分隊長（コンクエスト・ドミネーション）だけ。ポイントが足りない・待ち の間は薄く
  _rallyBtn() {
    const S = this.S, p = this.p, m = S.m;
    if (!S.war || !m || m.mode === 'range' || m.mode === 'tdm' || !isLead(S, p) || !p.alive || p.down) return null;
    const key = p.team + ':' + p.squad, pts = (m.sqp || {})[key] || 0, cd = m.rallyCd && m.rallyCd[key] > S.t ? Math.ceil((m.rallyCd[key] - S.t) * S.dt) : 0;
    return { ok: pts >= RALLY.cost && !cd, lb: cd ? cd + 's' : rallyOf(S, p.team, p.squad) ? '置き直す' : 'ビーコン' };
  }
  // LOADOUT の付属品の行: 照準器・銃口・下・横。付けられる物だけ（attachOptions）。選んでいなければ makeWeapon の既定
  // sec: 拳銃（副の銃）の付属品（11-27 16:33）
  _attRows(gun, A, sec) { return attRows(this.dcls || 'assault', gun, A, sec); }
  //  地図の代わりに左の空いた所へ、選んだ兵科・銃・付属品の兵士を描く（ゆっくり向きを変える）。付属品の欄では銃を横から大きく
  _renderPreview(dt) {
    const rc = this.hud.deployPreviewRect(); if (!rc) return false;
    const S = this.S, p = this.p, r = this.r, cv = r.canvas;
    const kx = cv.width / this.hud.stage.w, ky = cv.height / this.hud.stage.h;
    const R = [Math.round(rc.left * kx), Math.round((this.hud.stage.h - rc.bottom) * ky), Math.max(2, Math.round(rc.width * kx)), Math.max(2, Math.round(rc.height * ky))];
    const pk = this._warPick(), W = this._warPrefs();
    const lo = classLoadout(pk.cls, pk.gun, pk.sec, W.att, pk.gad, pk.mel);
    const lead = isLead(S, p), key = JSON.stringify([pk.cls, lo.primary, lo.secondary, p.team, lead]);
    let fa = this._pvA;
    if (!fa || this._pvK !== key) {
      const hq = S.m.hq[p.team] || [p.x, p.z], gy = heightAt(this.w, hq[0], hq[1]);
      fa = createActor({ nextId: -900, actors: [] }, { kind: 'soldier', team: p.team, x: hq[0], z: hq[1], y: Number.isFinite(gy) ? gy : p.y, lo, look: p.look });
      Object.assign(fa.ws, { st: 'idle', t: 0 }); fa.warCls = pk.cls; fa.asLead = lead; fa.low = 1; fa.stateT = 2; fa._lookV = key;
      this._pvA = fa; this._pvK = key; this._pvT = this._pvT || 0;
    }
    // 指で回す（11-27 16:32「触れたら動かせるように」）: 横に動かすと回り、縦に動かすと上下から見る。触っている間と離して 4 秒は自動で回らない
    // 付属品・武器の並びを指で送るのは input.js（.dps-scroll。押した物は離した時に決まる）
    { let dr = null; for (const q of this.app.input.ptr.values()) if (q.kind === 'btn' && q.btn === 'pvdrag') dr = q;
      if (dr) { if (this._pvLX != null) { this._pvU = (this._pvU || 0) + (dr.x - this._pvLX) * 0.011; this._pvV = Math.max(-0.35, Math.min(0.6, (this._pvV || 0) + (dr.y - this._pvLY) * 0.006)); } this._pvLX = dr.x; this._pvLY = dr.y; this._pvDT = this.time; }
      else this._pvLX = null;
      if (this.time - (this._pvDT ?? -99) > 4) this._pvT += dt; }
    const y0 = 0.6, T = this._pvT, gunTab = this._loTab() !== 'gad', U = this._pvU || 0, V = this._pvV || 0;
    const cx = fa.x, cz = fa.z, gy = fa.y;
    let cam, draw;
    const look = (px, py, pz, tx, ty, tz, fov) => ({ x: px, y: py, z: pz, yaw: Math.atan2(tx - px, tz - pz), pitch: Math.atan2(ty - py, Math.hypot(tx - px, tz - pz)), fov });
    if (gunTab) {
      // 銃だけを横から（銃口が右）。銃の長さに合わせて離れる
      const wi = this._loTab() === 'sec' ? fa.inv.w[1] : curWeapon(fa); if (!wi) return false;
      const bb = this.av.gunBox(wi.id, wi.att) || { z0: -0.4, z1: 0.5, y0: -0.15, y1: 0.12 };
      //  離れる距離: 長さが横に、高さ（上に数字の棒を重ねるので 1.7 倍）が縦に収まる方（拳銃は高さで決まる）
      const L = bb.z1 - bb.z0, Hh = bb.y1 - bb.y0, asp = R[2] / R[3], fov = 0.5, tf = 2 * Math.tan(fov / 2), D = Math.max(0.35, (L * 1.45) / (tf * Math.min(1.6, asp)), (Hh * 2.2) / tf);
      const gyaw = y0 + Math.PI / 2 + Math.sin(T * 0.5) * 0.18 + U, tx = cx, ty = gy + 1.3, tz = cz;
      const zc = (bb.z0 + bb.z1) / 2, yc = (bb.y0 + bb.y1) / 2;
      const g = { wi, yaw: gyaw, x: tx - Math.sin(gyaw) * zc, y: ty - yc, z: tz - Math.cos(gyaw) * zc };
      // 上に銃の数字の棒を出すので、銃は真ん中より少し下に
      const lift = 2 * D * Math.tan(fov / 2) * 0.24;
      const el2 = 0.12 + V, ch = Math.cos(el2);
      cam = look(tx + Math.sin(y0 + 0.12) * D * ch, ty + D * Math.sin(el2) + lift, tz + Math.cos(y0 + 0.12) * D * ch, tx, ty + lift, tz, fov);
      draw = (f) => this.av.studio(f, fa, { gun: g });
    } else {
      // 兵士の全身（斜め前から。ゆっくり向きを変える）
      fa.yaw = y0 + 0.75 + Math.sin(T * 0.3) * 1.25 + U; fa.pitch = -0.05; // 前から横・背中の方まで（背嚢・無線機が見える）
      const D = 3.7, fov = 0.62, el2 = 0.05 + V, ch = Math.cos(el2);
      cam = look(cx + Math.sin(y0) * D * ch, gy + 0.95 + D * Math.sin(el2), cz + Math.cos(y0) * D * ch, cx, gy + 0.95, cz, fov);
      draw = (f) => this.av.studio(f, fa);
    }
    // 明かり: 正面の左上（主）と後ろ（縁）。夜の地図でも見えるように
    const kxp = cam.x + Math.sin(y0 + 0.9) * 1.5, kzp = cam.z + Math.cos(y0 + 0.9) * 1.5;
    const kb = gunTab ? 2.4 : 1.5;
    const lights = [{ x: kxp, y: gy + (gunTab ? 2.0 : 2.6), z: kzp, r: 9, col: [kb, kb * 0.95, kb * 0.87] }, { x: cx - Math.sin(y0) * 2.5, y: gy + 2.2, z: cz - Math.cos(y0) * 2.5, r: 7, col: [0.55, 0.6, 0.7] }];
    const f = { dt, cam, rect: R, bg: [0.008, 0.01, 0.012], lights, ambMin: gunTab ? 0.5 : 0.32, fogMul: 0, post: { vig: 0.45, exposure: gunTab ? 1.25 : 1.05 } };
    f.draw = () => draw(f);
    r.renderStudio(f);
    if (this.app.diagnostics) this.app.diagnostics.drawn(performance.now());
    return true;
  }
  // レンジファインダー: 構えている間、狙った所（地面・建物・物）までの距離（m）。1 秒に 6 回はかる
  _rangeM() {
    const S = this.S, p = this.p, wi = curWeapon(p), c = this.cam;
    if (!S.war || !p.alive || p.down || !wi || wi.att.side !== 'range' || p.ads < 0.6 || !c || c.yaw == null) return null;
    if (this._rfT != null && this.time - this._rfT < 0.16) return this._rfM;
    const cp = Math.cos(c.pitch || 0), dx = Math.sin(c.yaw) * cp, dy = Math.sin(c.pitch || 0), dz = Math.cos(c.yaw) * cp;
    let t = Infinity;
    for (const h of warRay(this.w, c.x, c.y, c.z, dx, dy, dz, 1500)) if (h.t0 > 0.4 && h.t0 < t) t = h.t0;
    // 人（敵・味方）にも当てる（体の真ん中の 0.35m の球）
    for (const a of S.actors) { if (a === p || !a.alive) continue; const ox = a.x - c.x, oy = a.y + 1.1 - c.y, oz = a.z - c.z, along = ox * dx + oy * dy + oz * dz; if (along < 0.5 || along > t) continue; const px = ox - dx * along, py = oy - dy * along, pz = oz - dz * along; if (px * px + py * py * 0.25 + pz * pz < 0.35 * 0.35) t = along; }
    this._rfT = this.time; this._rfM = Number.isFinite(t) ? Math.round(t) : null;
    return this._rfM;
  }
  // LOADOUT の付属品の欄に出す銃の数字: 付属品を付けた値と、付けていない値（差を色で）
  _gunStats(gun, A, sec) { return gunStats(this.dcls || 'assault', gun, A, sec, !!this.S.war); }
  // 予約をやめた理由（DEPLOY の下に出す）
  _dpickMsg() {
    if (this._dpick.why === 'unsafe') return NO_SAFE;
    const d = this._dpick, b = typeof d.at === 'string' && d.at.startsWith('sq:') ? this.S.byId[+d.at.slice(3)] : null, nm = (b && b.name) || '仲間';
    const why = d.why === 'rally' ? 'ビーコンが壊された' : d.why === 'rallyBusy' ? 'ビーコンのそばに敵' : d.why === 'dead' ? `${nm} が死んだ` : d.why === 'down' ? `${nm} が倒れた` : d.why === 'busy' ? `${nm} が撃ち合いを始めた` : d.why === 'flag' ? `拠点 ${d.at} が使えない` : d.why === 'veh' ? '乗り物が使えない' : '出撃の場所が使えない';
    return why + ' ― 場所を選び直す';
  }
  _warDeployData() {
    const S = this.S, p = this.p, m = S.m, MD = WAR_MODES[m.mode] || WAR_MODES.conquest;
    const r = m.respawn.find(q => q.id === p.id);
    // 時間が来ても、置き場が空くのを待つ間・安全な所を探す間は、engine が 0.1 秒ごとに試し直す。その 0.1 秒は「残り」に数えない
    //  （0.1.158。数えると、残りの秒が出たり消えたりして、出撃のボタンの文字が点滅した）
    const left0 = r ? Math.max(0, (r.at - S.t) * S.dt) : 0, left = left0 <= 0.1001 ? 0 : left0;
    const opts = [];
    if (m.mode === 'conquest') {
      opts.push({ id: 'hq', label: 'HQ', x: m.hq[p.team][0], z: m.hq[p.team][1], hq: true });
      for (const f of m.flags) if (canSpawnAt(S, f, p.team)) opts.push({ id: f.id, label: f.id, x: f.x, z: f.z, ng: unsafeAt(S, p, f.id) }); // ng: 今は安全に出られる所がない（薄い印。modes/war.js）
      // 乗り物に乗って出る。地図の下の札で選ぶ
      // 1 台ずつ（12-05 00:08「この仕様だと特定の乗りたい個体（乗り物）に乗れない」: 前は同じ種類を 1 枚にまとめていた）。
      //  並びは場所（本陣が先・拠点の名前順）→ 種類（戦車・装甲車・銃の車・車・バギー）→ 番号。同じ場所に同じ種類が 2 台以上あれば番号を付ける
      const ORD = { tank: 0, apc: 1, armed: 2, car: 3, quad: 4 }, vl = [];
      for (const v of S.veh || []) {
        if (!vehSpawnOK(S, p.team, v)) continue;
        const D = VEH[v.type], h = m.hq[p.team], f = Math.hypot(v.x - h[0], v.z - h[1]) < VEH_SPAWN_HQ ? null : m.flags.find(q => canSpawnAt(S, q, p.team) && Math.hypot(v.x - q.x, v.z - q.z) < q.r + 15);
        const kind = D.tank ? 'tank' : D.apc ? 'apc' : D.small ? 'quad' : D.armed ? 'armed' : 'car';
        vl.push({ id: 'veh:' + v.id, vid: v.id, type: v.type, label: D.short || D.name, at: f ? f.id : 'HQ', free: v.seats.filter(q => q == null).length, n: v.seats.length, x: v.x, z: v.z, veh: true, kind });
      }
      // 枠の乗り物（war/garage.js）: 種類ごとに 1 枚。使える台数と、いちばん短い待ち。全部出ている種類も暗い札で出す
      const gar = [], seen = new Set();
      for (const g of (m.gar && m.gar[p.team]) || []) {
        if (seen.has(g.k)) continue; seen.add(g.k);
        const D = VEH[g.type], q = kindView(S, p.team, g.k, p.id), h = m.hq[p.team];
        gar.push({ id: 'gar:' + g.k, type: g.type, label: D.short || D.name, at: 'HQ', gar: true, free: q.n, n: q.all, wait: q.wait, x: h[0], z: h[1], veh: true, kind: g.k });
      }
      gar.sort((a, b) => ORD[a.kind] - ORD[b.kind]); opts.push(...gar);
      vl.sort((a, b) => (a.at === 'HQ' ? -1 : 0) - (b.at === 'HQ' ? -1 : 0) || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) || ORD[a.kind] - ORD[b.kind] || a.type.localeCompare(b.type) || a.vid - b.vid);
      const cnt = new Map(); for (const o of vl) { const k = o.at + '|' + o.type; cnt.set(k, (cnt.get(k) || 0) + 1); }
      const no = new Map(); for (const o of vl) { const k = o.at + '|' + o.type; if (cnt.get(k) > 1) { const i = (no.get(k) || 0) + 1; no.set(k, i); o.num = i; } opts.push(o); }
    }
    const rl = m.mode !== 'tdm' && m.mode !== 'range' ? rallyOf(S, p.team, p.squad) : null;
    const mates = m.mode !== 'range' && m.mode !== 'tdm' ? S.actors.filter(b => b !== p && b.team === p.team && b.squad === p.squad && b.alive && !b.down).sort((x, y) => (x.sqIdx || 0) - (y.sqIdx || 0)) : [];
    const mateOK = mates.filter(b => canSpawnOn(S, p, b));
    const rlOK = rl && !rallyBusy(S, rl);
    if ((rlOK || mateOK.length) && !opts.length) { const sp = m.spawns && m.spawns[p.team]; if (sp && sp.length) opts.push({ id: 'hq', label: '自陣', x: sp.reduce((s, q) => s + q[0], 0) / sp.length, z: sp.reduce((s, q) => s + q[1], 0) / sp.length, hq: true }); }
    if (rlOK) opts.push({ id: 'rally', label: 'ビーコン', x: rl.x, z: rl.z, ng: unsafeAt(S, p, 'rally') });
    // 仲間の印は、本陣・拠点・ビーコンの近く（40m）と、ほかの仲間の印の近く（12m）には出さない（11-27: 出撃のはじめは仲間が本陣に固まり、印が重なって読めなかった）
    const fixed = opts.slice();
    for (const b of mateOK) {
      if (fixed.some(o => Math.hypot(o.x - b.x, o.z - b.z) < 40)) continue;
      if (opts.some(o => o.mate && Math.hypot(o.x - b.x, o.z - b.z) < 12)) continue;
      opts.push({ id: 'sq:' + b.id, label: b.name || '仲間', x: b.x, z: b.z, mate: true, ng: unsafeAt(S, p, 'sq:' + b.id) });
    }
    // 選んでいた仲間が撃ち合いを始めた・倒れた: 選びを戻す（出撃の時もエンジンが確かめ、だめなら本陣から）
    //  予約をやめられたあと（_dpick）は、選び直すまで何も選ばない（場所を選ばせる）。選べる所が無ければ（自陣の側から出るだけ）やめる
    this._dpOpts = opts.length;
    if (!opts.length) this._dpick = null;
    if (opts.length && !opts.some(o => o.id === this.dsel && (!o.gar || o.free))) this.dsel = this._dpick ? null : 'hq';
    const ng = opts.some(o => o.id === this.dsel && o.ng) && !p.deployAt; // 選んでいる場所に、今は安全に出られる所がない
    const W = this._warPrefs(), cls = this.dcls || 'assault', C = CLASSES[cls];
    const CAT = { rifle: 'RIFLE', sniper: 'SNIPER', smg: 'SMG', shotgun: 'SHOTGUN', pistol: 'PISTOL' };
    const gi = (id) => { const x = warW(id); return { id, name: x.name, info: `${CAT[x.cat] || ''} · ${x.rpm} RPM · ${x.mag}` }; };
    const guns = classGuns(cls).map(gi), secs = classSecs(cls).map(gi);
    const gun = guns.some(g => g.id === W.guns[cls]) ? W.guns[cls] : guns[0].id, sec = secs.some(g => g.id === W.secs[cls]) ? W.secs[cls] : secs[0].id;
    const GN = { frag: '破片', impact: '衝撃', smoke: '発煙', flash: '閃光', bandage: '包帯' };
    // 投げ物と包帯は「投げ物」の行、弾薬箱・医療キット・双眼鏡・大ハンマーは「道具」の行（前は道具も投げ物の行に id のまま出ていた）
    const isThrow = (id) => !!GN[id];
    const toolTxt = (c, id0) => { const gs = classGadgets(id0), gd = gs.includes((W.gad || {})[id0]) ? (W.gad || {})[id0] : gs[0]; return (isLead(S, p) && !c.gear.some(g => g[0] === 'binoc') ? [...c.gear, ['binoc', 1]] : c.gear).filter(([id]) => !isThrow(id)).map(([id, n]) => `${GEAR[id] ? GEAR[id].name : id}${n > 1 ? '×' + n : ''}`).concat(c.long ? [`${LONG[c.long].name}×${LONG[c.long].rockets || 1}`] : []).concat(gd && gd !== 'none' && GEAR[gd] ? [`${GEAR[gd].name}×${GEAR[gd].max || 1}`] : []).join('・'); };
    const squad = S.actors.filter(a => a.team === p.team && a.squad === p.squad).sort((x, y) => (x.sqIdx || 0) - (y.sqIdx || 0))
      .map(a => ({ name: a.name || '?', cls: a.warCls || 'assault', lead: isLead(S, a), st: !a.alive ? (a.deployed === false ? 'wait' : 'dead') : a.down ? 'down' : 'alive', me: a === p }));
    const dots = [];
    for (const a of S.actors) if (a.team === p.team && a.alive && a !== p) dots.push({ x: a.x, z: a.z, sq: a.squad === p.squad });
    if (p.deployed) dots.push({ x: p.x, z: p.z, me: true });
    if (rl && !rlOK) dots.push({ x: rl.x, z: rl.z, rl: true }); // そばに敵がいて使えないビーコン（薄い印だけ。押せない）
    const ob = this._objectives();
    const tick = Math.floor(this.time * 2);
    return {
      board: m.mode !== 'range',
      title: (WAR_MAPS[this.w.mapId] || WAR_MAPS.riverbend).en, mode: m.mode === 'range' ? 'TRAINING' : `${MD.en} · ${sizeLabel(m.per)}`, scoreHtml: m.mode === 'range' ? '' : ob.html, scoreKey: m.mode === 'range' ? '' : ob.key, noSquad: m.mode === 'range',
      img: this.hud.plan && this.hud.plan.img, rect: m.rect, m, myTeam: p.team, mapKey: tick + '|' + m.flags.map(f => f.owner).join(','),
      opts, sel: this.dsel, pick: !!(this._dpick && this.dsel == null), dots, squad: { name: squadEn(p.squad, p.team), list: squad },
      cls, classes: CLASS_LIST.map(id => ({ id, en: CLASSES[id].en, short: CLASSES[id].short, name: CLASSES[id].name, hp: CLASSES[id].hp, desc: CLASSES[id].desc, tools: CLASSES[id].tools.join('・'), long: toolTxt(CLASSES[id], id), ok: canPick(p, id) })),
      lo: !!this.dlo, loTab: this._loTab(), attF: this.dattF || null, guns, secs, gun, sec, gunRow: gunRow(guns.map(g => g.id), gun, 'dgunr'), secRow: gunRow(secs.map(g => g.id), sec, 'dsecr'), att: this._attRows(gun, W.att[gun] || {}), stats: this.dlo && this._loTab() === 'pri' ? this._gunStats(gun, W.att[gun] || {}) : this.dlo && this._loTab() === 'sec' ? this._gunStats(sec, W.att[sec] || {}, true) : null, att2: this._attRows(sec, W.att[sec] || {}, true), gad: this._gadRow(cls, (W.gad || {})[cls]), mel: this._melRow(W.mel), gunName: WEAPONS[gun].name, secName: WEAPONS[sec].name, gear: C.gear.filter(([id]) => isThrow(id)).map(([id, n]) => `${GN[id] || id}×${n}`).join('・'),
      left, queued: !!p.deployAt, canGo: !(m.mode === 'conquest' && m.tickets[p.team] <= 0) && !(this._dpick && this.dsel == null) && !ng,
      msg: this._dpick && this.dsel == null ? this._dpickMsg() : ng ? NO_SAFE : p.deployAt ? 'もう一度押すとやめる' : m.mode === 'range' ? '射台から' : m.mode === 'conquest' && m.tickets[p.team] <= 0 ? 'NO TICKETS' : this.dsel === 'rally' ? 'ビーコンから' : String(this.dsel).startsWith('sq:') ? `${(S.byId[+String(this.dsel).slice(3)] || {}).name || '仲間'} のそばから` : String(this.dsel).startsWith('gar:') ? `${(opts.find(o => o.id === this.dsel) || {}).label || '乗り物'} に乗って` : String(this.dsel).startsWith('veh:') ? `${(VEH[(vehById(S, +String(this.dsel).slice(4)) || {}).type] || {}).name || '乗り物'} に乗って` : m.mode === 'conquest' ? (this.dsel === 'hq' ? 'HQ から' : `拠点 ${this.dsel} から`) : '自陣の側から',
    };
  }
  _visCache(a) {
    const k = 'v' + a.id;
    this._vc = this._vc || {};
    const c = this._vc[k];
    if (c && this.time - c.t < 0.25) return c.v;
    const e = this.cam;
    const v = !!e && Math.hypot(a.x - e.x, a.z - e.z) < 30 && los(this.w, e.x, e.y, e.z, a.x, a.y + 1.2, a.z, this.S.doors) && smokeBetween(this.S, e.x, e.y, e.z, a.x, a.y + 1.2, a.z) < 0.9;
    this._vc[k] = { t: this.time, v };
    return v;
  }
  // スコア表の中身: 自分のチームが先。キル×2＋アシストの順。爆弾・殲滅戦は倒れている人を薄く
  // 点の表示（照準の下）。倒した時は頭への上乗せを別の行に分ける
  _score(e) {
    const S = this.S, hud = this.hud, v = S.byId[e.v];
    const LB = { assist: '倒すのを支援', revive: '仲間を起こした', cap: '拠点を奪った', neut: '拠点を中立に戻した', resupply: '弾を補給した', heal: '仲間を手当てした', repair: '車を修理した' };
    if (e.why === 'kill') {
      const W = e.mel ? MELEE_W[e.w] : WEAPONS[e.w];
      const line = `${v ? (v.name || '敵') : '敵'} を倒した${W ? '　' + W.name : ''}${e.d ? '　' + e.d + 'm' : ''}`;
      hud.points({ pts: e.pts - (e.hs || 0), label: e.tk ? 'テイクダウン' : '敵を倒した', line });
      if (e.hs) hud.points({ pts: e.hs, label: 'ヘッドショット' });
      return;
    }
    hud.points({ pts: e.pts, label: LB[e.why] || '点', line: e.why === 'cap' || e.why === 'neut' ? `拠点 ${e.f}` : '' });
  }
  _boardData() {
    const S = this.S, m = S.m || {}, p = this.p;
    const MODE = { tdm: 'チームデスマッチ', elim: '殲滅戦', bomb: '爆弾', war: S.war ? (WAR_MODES[m.mode] || WAR_MODES.conquest).en : '大規模戦' };
    const sideName = (t) => { const a = S.actors.find(x => x.team === t && !x.isDrone); return a && a.pvpSide === 'swat' ? 'SWAT' : a && a.pvpSide === 'sus' ? '立てこもり犯' : 'チーム' + (t + 1); };
    const score = (t) => m.kind === 'war' ? S.actors.filter(a => a.team === t).reduce((s, a) => s + a.stats.k, 0) : m.kind === 'tdm' ? (m.score || [0, 0])[t] : (m.wins || [0, 0])[t];
    const rows = (t) => S.actors.filter(a => !a.isDrone && a.team === t).map(a => ({ name: a.name || '?', k: a.stats.k, d: a.stats.d, a: a.stats.a, sc: a.stats.sc || 0, me: a === p, bot: a.pid == null, out: m.kind !== 'tdm' && !a.staged && (!a.alive || a.down) })).sort(m.kind === 'war' ? ((x, y) => y.sc - x.sc || y.k - x.k || x.d - y.d) : ((x, y) => (y.k * 2 + y.a) - (x.k * 2 + x.a) || x.d - y.d));
    const mine = p.team, foe = 1 - p.team;
    const sub = m.kind === 'war' ? sizeLabel(m.per) : m.kind === 'tdm' ? `目標 ${m.limit} キル` : `ラウンド ${m.round || 1}・先に ${m.winsNeeded} 勝`;
    if (m.kind === 'war') {
      // 大規模戦: 上位 10 人（自分が入っていなければ足す）。数字はチケット・点・キル
      const top = (t) => { const r = rows(t), k = r.slice(0, 10); const me = r.find(x => x.me); if (me && !k.includes(me)) k.push(me); return k; };
      const sc = (t) => Math.ceil((m.mode === 'conquest' ? m.tickets : m.score)[t]);
      return { sc: true, title: `${MODE.war}　${sub}`, teams: [{ name: 'ALLY', score: sc(mine), cls: 'mine', rows: top(mine) }, { name: 'ENEMY', score: sc(foe), cls: 'foe', rows: top(foe) }] };
    }
    return { title: `${MODE[m.kind] || '対戦'}　${sub}`, teams: [{ name: sideName(mine) + '（味方）', score: score(mine), cls: 'mine', rows: rows(mine) }, { name: sideName(foe), score: score(foe), cls: 'foe', rows: rows(foe) }] };
  }
  _objectives() {
    const S = this.S, m = S.m || {};
    if (S.war && m.mode === 'range') {
      // 射撃場: 名前と、最後に当てた所（部位・ダメージ・距離）
      const h = this.rangeHit;
      const txt = h ? `${h.part} ${h.d} · ${h.m}m` : '標的を撃つ（弾は減らない）';
      return { key: 'rg|' + txt, html: `<div class="wb rg"><b>SHOOTING RANGE</b><span>${txt}</span></div>` };
    }
    if (S.war) {
      // 上の帯: 味方の数字（チケット・点・キル）・拠点（持ち主の色。奪い合いは点滅。分隊の目標に印）・相手の数字。ドミネーション・TDM は残り時間と目標
      const p = this.p, my = p.team;
      const oob = p.alive && (p.oob || 0) > 0 ? `${foeBase(S, my, p.x, p.z) ? '敵の本陣' : '範囲の外'} ${Math.max(0, OUT_LIMIT - Math.floor(p.oob))}` : '';
      const goal = m.sqGoal && m.sqGoal[my + ':' + p.squad];
      const fl = [...m.flags].sort((a, b) => a.id < b.id ? -1 : 1).map(f => `<i class="fl${f.owner < 0 ? '' : f.owner === my ? ' o0' : ' o1'}${f.contested || (f.owner >= 0 && Math.abs(f.prog) < 0.999) ? ' ct' : ''}${f.id === goal ? ' goal' : ''}" style="--dx:${capDx(f.id)}em">${f.id}</i>`).join('');
      const v = m.mode === 'conquest' ? m.tickets : m.score;
      const t0 = Math.ceil(v[my]), t1 = Math.ceil(v[1 - my]);
      const left = m.timeLimit ? Math.max(0, m.timeLimit - (S.t - m.startT) * S.dt) : 0;
      // コンクエストの残り時間は、残り 5 分から（それまでは出さない）
      const cq = m.mode === 'conquest', soon = !cq || (m.timeLimit && left <= 300);
      const mid = cq ? fl + (soon ? `<span class="wt end">${fmtT(left)}</span>` : '') : `${fl}<span class="wt">${fmtT(left)}<small>${m.mode === 'tdm' ? 'KILLS' : 'SCORE'} ${m.limit}</small></span>`;
      const key = t0 + '|' + t1 + '|' + fl + '|' + oob + '|' + (soon ? Math.ceil(left) : '');
      return { key, html: `<div class="wb${m.mode === 'conquest' ? '' : ' sc2'}"><b class="tk t0">${t0}</b>${mid}<b class="tk t1">${t1}</b>${oob ? `<span class="oob">${oob}</span>` : ''}</div>` };
    }
    if (S.pvp) {
      const p = this.p;
      const el = (S.t - m.phaseT) * S.dt;
      if (m.kind === 'tdm') { const left = Math.max(0, m.timeLimit - el); return { key: m.score.join() + Math.floor(left), html: `<div class="sc"><b class="t0">${m.score[p.team]}</b><span>${fmtT(left)}<small>目標 ${m.limit}</small></span><b class="t1">${m.score[1 - p.team]}</b></div>` }; }
      let left = m.phase === 'prep' ? m.prepTime - el : m.phase === 'action' ? m.roundTime - el : 0;
      let sub = m.phase === 'prep' ? '準備' : m.phase === 'pre' ? '開始まで' : m.phase === 'post' ? 'ラウンド終了' : '';
      if (m.defuser && m.defuser.planted && !m.defuser.disabled) { left = 45 - m.defuser.t; sub = '解除装置'; }
      const att = m.kind === 'bomb' ? (p.team === m.att ? '攻撃（SWAT）' : '防衛（立てこもり犯）') : '';
      return { key: m.wins.join() + Math.floor(left) + m.phase + sub, html: `<div class="sc"><b class="t0">${m.wins[p.team]}</b><span>${fmtT(Math.max(0, left))}<small>ラウンド${m.round}${sub ? '・' + sub : ''}${att ? '・' + att : ''}</small></span><b class="t1">${m.wins[1 - p.team]}</b></div>` };
    }
    if (m.kind !== 'pve') return { key: 'train', html: '<div class="ob"><b>訓練</b></div>' };
    const sus = m.sus.map(id => S.byId[id]).filter(Boolean), civ = m.civ.concat(m.hostages).map(id => S.byId[id]).filter(Boolean);
    const sDone = sus.filter(a => !a.alive || a.cuffed).length, cDone = civ.filter(a => !a.alive || a.cuffed).length;
    const lines = [`容疑者 ${sDone}/${sus.length}`, `市民 ${cDone}/${civ.length}`];
    if (m.bombs.length) lines.push(`爆弾 ${m.bombs.filter(b => b.done).length}/${m.bombs.length}・残り ${fmtT(m.bombT)}`);
    if (m.softDone) lines.push('主目的 達成');
    return { key: lines.join('|') + (m.bombs.length ? Math.floor(m.bombT) : ''), html: `<div class="ob"><b>${MISSIONS[m.mission].name}</b><span>${lines.join('　')}</span></div>` };
  }
  result() {
    const S = this.S, m = S.m, p = this.p;
    if (S.war) {
      const rows = S.actors.map(a => ({ name: a.name, team: a.team, k: a.stats.k, d: a.stats.d, a: a.stats.a, me: a === p, bot: a.pid == null, pid: a.pid }));
      rows.sort((x, y) => y.k * 2 + y.a - (x.k * 2 + x.a));
      return { pvp: true, war: true, mode: 'war', wmode: m.mode, why: m.why, win: m.winner, myTeam: p.team, score: (m.mode === 'conquest' ? m.tickets : m.score).map(t => Math.ceil(t)), rows, map: S.map, size: m.size, per: m.per, time: (S.t - (m.startT || 0)) * S.dt };
    }
    if (S.pvp) {
      const rows = S.actors.filter(a => !a.isDrone).map(a => ({ name: a.name, team: a.team, k: a.stats.k, d: a.stats.d, a: a.stats.a, me: a === p, bot: a.pid == null, pid: a.pid }));
      rows.sort((x, y) => y.k * 2 + y.a - (x.k * 2 + x.a));
      return { pvp: true, mode: m.kind, win: m.winner, myTeam: p.team, score: m.kind === 'tdm' ? m.score : m.wins, rows, map: S.map, time: (S.t - (m.startT || 0)) * S.dt };
    }
    const sc = m.score || {};
    return { pvp: false, mission: m.mission, res: m.result, why: m.why, score: sc, map: S.map, diff: m.diff, me: { k: p.stats.k, sh: p.stats.sh, hi: p.stats.hi, arrest: p.stats.arrest, rescue: p.stats.rescue } };
  }
  // 撤収（本部に戻る）
  abort() { step(this.G, { [this.p.id]: { act: [{ a: 'abortMission' }] } }); const m = this.S.m; if (m && m.kind === 'pve' && m.phase === 'play') { import_end(this.S); } }
}
import { endMission } from '../engine/modes/pve.js';
import { attackZones, OUT_GRACE, mapCams, CAM_YAW, CAM_PITCH } from '../engine/modes/pvp.js';
import { netMixin } from './netgame.js';
import { REQ, REQ_ORDER, fixTarget } from '../war/requests.js';
import { glintPx, glintSize } from './glint.js';
const NO_SAFE = '安全に出られる所がない'; // 出撃の画面: 敵から見えている・仕掛けや攻撃が近い（どれかは言わない）
const REQ_TAG = { ammo: '弾薬', medic: '衛生兵', follow: '集合', guard: '守れ', thanks: '感謝', repair: '修理' };
netMixin(Match);
function import_end(S) { endMission(S, S.m.softDone ? 'done' : 'abort', 'player', []); }

function bodyH(a) { return a.st < 1 ? 1.8 - 0.6 * a.st : 1.2 - 0.7 * (a.st - 1); }
function fmtT(s) { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function nm(a) { return a ? (a.pid != null ? a.name : a.kind === 'sus' ? '容疑者' : a.kind === 'civ' ? '市民' : a.name) : '?'; }
// 倒れた理由（武器・爆発・落下など）
function killWpn(k, e) {
  return e.kind === 'oob' ? (e.part === 'base' ? '敵の本陣' : '範囲の外') : k && k.mountW && (e.kind === 'bullet' || e.kind === 'head' || e.kind === 'blast') ? (WEAPONS[k.mountW] || {}).name || '機関銃' : e.kind === 'veh' ? 'はねた' : e.kind === 'vehboom' ? '車ごと撃破' : e.kind === 'melee' ? (k && k.inv && k.inv.mel && MELEE_W[k.inv.mel] ? MELEE_W[k.inv.mel].name : '近接') : e.kind === 'fall' ? '落下' : e.kind === 'fire' ? '火' : e.kind === 'blast' ? (k && k.inv && k.inv.long === 'rpg' && k.ws && k.ws.slot === 3 ? 'RPG-7' : '爆発') : k && curWeapon(k) ? WEAPONS[curWeapon(k).id].name : e.kind === 'bleed' ? '出血' : '';
}
// 倒した物の名前と絵: 当たった弾・物（知らせの src）から決める。撃った後で持ち替えていても変わらない。分からなければ理由（killWpn）
const BLAST_NAME = { rpg: 'RPG-7', bomb: '爆撃', crash: '墜落', veh: '車の爆発', carfire: '車の爆発', collapse: '倒壊', drop: '投下物資' };
function killSrc(k, e) {
  const s = typeof e.src === 'string' ? e.src : null, K = e.kind;
  if (K === 'oob' || K === 'fall' || K === 'fire' || K === 'vehboom') return { n: killWpn(k, e), ic: '' };
  if (K === 'drown') return { n: '溺死', ic: '' };
  if (s && s.startsWith('veh:')) { const V = VEH[s.slice(4)]; return { n: V ? V.name : 'はねた', ic: srcIcon('veh') }; }
  if (s && BLAST_NAME[s]) return { n: BLAST_NAME[s], ic: s === 'rpg' ? srcIcon(s) : '' };
  if (s && WEAPONS[s]) return { n: WEAPONS[s].name, ic: srcIcon(s) };
  if (s && MELEE_W[s]) return { n: MELEE_W[s].name, ic: srcIcon(s) };
  if (s && GEAR[s]) return { n: GEAR[s].name.replace(/（.*）/, ''), ic: srcIcon(s) };
  return { n: e.w === 'blast' ? '爆発' : e.w && WEAPONS[e.w] ? WEAPONS[e.w].name : killWpn(k, e), ic: e.w && WEAPONS[e.w] ? srcIcon(e.w) : '' };
}
function feedKill(k, v, e, p) {
  const kn = k ? nm(k) : '?', vn = nm(v);
  if (!k && e.kind === 'redeploy') return `<b class="${v.team === p.team ? 'ally' : 'enemy'}">${vn}</b> <i>再出撃</i>`;
  // 弾・爆発は、当たった物の名前（下の killedBy と同じ）。はねた・失血などは理由
  const wpn = (e.src && (e.kind === 'bullet' || e.kind === 'head' || e.kind === 'blast') ? killSrc(k, e).n : killWpn(k, e)) + (e.kind === 'melee' && v.tk && v.tk.r === 'v' ? '・テイクダウン' : '');
  return `<b class="${k && k.team === p.team ? 'ally' : 'enemy'}">${kn}</b> <i>${wpn}${e.hs ? '・頭' : ''}</i> <b class="${v.team === p.team ? 'ally' : 'enemy'}">${vn}</b>`;
}
function ctxName(c, S) { return c.k === 'bar' ? (c.ops && c.ops[0] && c.ops[0].op === 'bar' ? '窓' : 'バリケード') : c.k === 'door' ? (S.doors[c.id] && S.doors[c.id].bar > 0 ? 'バリケード' : '扉') : c.k === 'person' ? (S.byId[c.id] ? (S.byId[c.id].kind === 'sus' ? '容疑者' : S.byId[c.id].kind === 'civ' ? '市民' : '隊員') : '人') : c.k === 'item' ? '物' : c.k === 'bomb' ? '爆弾' : c.k === 'site' ? '爆弾の場所' : c.k === 'wall' ? '壁' : ''; }
export function cmdName(c, stage) {
  return ({ move: '移動', hold: '待機', cover: '援護', fallin: '集合', stack: 'スタック', breach: stage === 'clear' ? '確保' : stage === 'enter' ? '突入中' : stage === 'nade' ? '投げ物' : stage === 'open' ? '開ける' : '突入', mirror: 'ミラー', wedge: 'ウェッジ', unwedge: 'ウェッジを外す', disarm: '罠の解除', pick: 'ピッキング', restrain: '拘束', deploy: '投入', search: '捜索して確保' })[c] || c;
}
function whyName(w) { return ({ elim: '全滅', time: '時間切れ', defuse: '解除装置が作動', disable: '解除装置を外した' })[w] || ''; }
const ROUND_NAME = { flash: '閃光弾', stinger: 'スティンガー弾', cs: 'CSガス弾' };
function mirrorHTML(e, S) {
  if (!e.seen.length && !e.trap) return '<b>ミラー</b>扉の向こうに人は見えない' + (e.locked ? '・鍵がかかっている' : '');
  const k = (s) => s.kind === 'sus' ? (s.armed ? '武装した容疑者' : '容疑者') : s.kind === 'civ' ? '市民' : '隊員';
  return '<b>ミラー</b>' + e.seen.map(s => `${k(s)}（${s.dist}m）`).join('・') + (e.trap ? '<br><span class="bad">扉に罠！</span>' : '') + (e.locked ? '<br>鍵がかかっている' : '');
}
function impSound(m) { return m === M.WATER ? 'impWater' : m === M.METAL || m === M.METALFURN || m === M.CAR || m === M.DOORMETAL ? 'impMetal' : m === M.WOOD || m === M.DOORWOOD || m === M.FURN ? 'impWood' : m === M.GLASS ? 'impGlass' : 'impHard'; }
