// エンジン: 状態（関数を含まないデータ）と1ステップの進め方。命令（入力）→ 出来事（イベント）。
// 固定ステップ 1/60 秒（シミュレーションでは 1/30 も可）。乱数はシード付き。dump/load で丸ごと保存・復元。
import { compileMap, CS, LH } from './world.js';
import { rngNew, rnd, setSalt } from './rng.js';
import { COMPAT } from './data/version.js';
import { moveActor, separateActors, tryVault, tryJump, bodyFreeAt } from './move.js';
import { stepWeapon } from './weapon.js';
import { stepBullets, hooks, stepMelee, pvpDamage, killActor, wristsLocal } from './combat.js';
import { TKH, tkInput, stepTakedowns } from './takedown.js';
import { makeDoorStates, stepDoors } from './doors.js';
import { stepNades, stepClouds, stepBlasts } from './nades.js';
import { stepActs, doAction } from './interact.js';
import { stepStatus } from './status.js';
import { MAPS } from './maps/index.js';
import { MODES } from './modes/index.js';
import { thinkAll, collectNoise } from './ai/brain.js';
import { buildNav } from './ai/nav.js';
import { bakeLight, HS } from './light.js';
import { initBars, barGlass, linkBars } from './barricade.js';
import { WAR_MAPS, warWorld } from '../war/maps/index.js';
import { restoreWorld, stepCars } from '../war/destruct.js';
import { dumpWar, loadWar } from '../war/state.js';
import { stepAir } from '../war/air.js';
import { stepDrag } from './drag.js';
import { stepVehicles, vehBlocks, seatOf, stepMount, stepCmg, vehById } from '../war/vehicles.js';
import { foeBase, lockInput, openFire } from '../war/base.js';

const worldCache = new Map();
// マップの組み立ては重いので1回だけ。試合ごとに壊れる物（ブロック）だけ写す
export function baseWorld(mapId) {
  let w = worldCache.get(mapId);
  if (!w) {
    const def = MAPS[mapId];
    if (!def) throw new Error('マップがない: ' + mapId);
    w = compileMap(def);
    if (w.errors.length) throw new Error(`マップ ${mapId} の誤り: ` + w.errors.slice(0, 5).join(' / '));
    lightForAI(w, def);
    // AI の歩ける所の格子も、マップを読むときに1回だけ作る（試合の最初のこまで作ると一瞬止まっていた）。試合ごとの w は元の w を引き継ぐ
    buildNav(w);
    worldCache.set(mapId, w);
  }
  return w;
}
// 光の格子を焼き、AI 用にマスごとの明るさ（胸の高さ）を作る。描画も同じ光の格子を使う
function lightForAI(w, def) {
  const lat = bakeLight(w, def, { sunSeparate: true });
  w._lat = lat;
  const br = new Float32Array(w.N);
  const { W1, D1, data, sunVis, sky } = lat;
  const sunL = 0.2126 * sky.sun[0] + 0.7152 * sky.sun[1] + 0.0722 * sky.sun[2];
  for (let L = 0; L < w.NL; L++) for (let j = 0; j < w.D; j++) for (let i = 0; i < w.W; i++) {
    let s = 0;
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const p = ((L * 3 + 1) * D1 + j + dj) * W1 + i + di;
      let l = 0;
      for (let a = 0; a < 6; a++) l += 0.2126 * data[p * 18 + a * 3] + 0.7152 * data[p * 18 + a * 3 + 1] + 0.0722 * data[p * 18 + a * 3 + 2];
      s += l / 6 + sunVis[p] * sunL * 0.35;
    }
    br[w.idx(L, i, j)] = s / 4;
  }
  w._bright = br;
}
export function instWorld(mapId) {
  const b = baseWorld(mapId);
  const w = Object.create(b);
  w.blocks = b.blocks0.slice();
  w.bhp = b.bhp.slice();
  return w;
}

// 試合を作る。o: { map, mode, mission, rules, seed, roster: [{pid?, name, team, kind, lo, bot?}] }
export function createGame(o) {
  const w = WAR_MAPS[o.map] ? warWorld(o.map) : instWorld(o.map);
  // 大規模戦のマップの形は試合をまたいで使い回す: 前の試合で壊れた壁・床を戻す
  if (w.war) restoreWorld(w);
  const S = {
    v: COMPAT, t: 0, dt: o.dt || 1 / 60, seed: o.seed ?? 1, rng: rngNew(o.seed ?? 1), map: o.map, mode: o.mode, mission: o.mission || null,
    rules: Object.assign({ cap: 44, diff: 'normal', ff: true, dbno: false, recoil: 1 }, o.rules || {}),
    pvp: o.mode !== 'pve' && o.mode !== 'train', nextId: 1, nextItem: 1,
    actors: [], byId: {}, doors: makeDoorStates(w), bdiff: {}, reinf: {}, bullets: [], nades: [], clouds: [], blasts: [], items: [], harms: [],
    orders: [], shouts: [], mines: [], ev: [], evSeq: 0, over: null, phase: 'play', m: {}, chems: [], notes: [], cmdSeq: 0, paused: false, deps: [], nextDep: 0,
  };
  const api = { S, w };
  const mod = MODES[o.mode];
  if (!mod) throw new Error('モードがない: ' + o.mode);
  setSalt(S.seed);
  initBars(S, w);
  mod.init(S, w, o);
  reindex(S);
  return api;
}
export function reindex(S) { S.byId = {}; for (const a of S.actors) S.byId[a.id] = a; }

// 1ステップ。inputs: { [actorId]: {mx,mz,yaw,pitch,fire,ads,low,stance,lean,sprint,act:[...]} }
export function step(G, inputs = {}) {
  const { S, w } = G;
  if (!TKH.kill) { TKH.free = bodyFreeAt; TKH.kill = killActor; TKH.wr = wristsLocal; }
  const dt = S.dt;
  const ev = [];
  if (S.paused) return ev;
  setSalt(S.seed);
  const mod = MODES[S.mode];
  hooks.canDown = mod.canDown || null;
  // AI の判断（入力を作る）
  // 大規模戦のボットは M3（それまで AI はいない）
  const aiIn = S.war ? (mod.think ? mod.think(S, w, dt, ev) : {}) : thinkAll(S, w, dt, ev);
  for (const a of S.actors) {
    if (a.isDrone) continue;
    let inp = a.pid != null ? (inputs[a.id] || idle(a)) : (aiIn[a.id] || idle(a));
    // 拘束されている最中: 動かず、警官に背中を向ける
    // テイクダウンを掛けている・掛けられている間（takedown.js）: 何もできない
    if (a.tk) { a._inp = tkInput(a); continue; }
    if (a.cuffBy != null) { const c = S.byId[a.cuffBy]; if (!c || !c.act || c.act.k !== 'restrain' || c.act.id !== a.id) { a.cuffBy = null; a.cuffYaw = null; } else inp = heldInput(a, inp, dt); }
    // AI が手元の動作をしている: その場で、手元（目標）を見続ける
    else if (a.pid == null && a.act && !a.act.quick && a.act.kind !== 'self' && a.act.k !== 'report') inp = actingInput(a, inp, dt);
    // 敵の本陣では攻撃できない。出撃した後の保護（本陣・3 秒）は、攻撃しようとした所で終わる（war/base.js）
    if (S.war && a.alive) { if (foeBase(S, a.team, a.x, a.z)) inp = lockInput(S, a, inp); else openFire(S, a, inp, a.veh ? seatOf(S, a) : null); }
    a._inp = inp;
    if (inp.act) for (const ac of inp.act) {
      // 車に乗っている間: 乗り越え・近接・調べるなどはできない（降りる・席を替える・リロード・印などだけ）
      if (a.veh && vehBlocks(S, a, ac)) continue;
      // 乗り越え（越える物がなければ、大規模戦では跳ぶ。人の操作だけ jump が付く）
      // 乗り越え（jump 付き: 越える物がなければ跳ぶ。over: 乗り越えだけ＝ジャンプのボタンを分けた時）。ジャンプ: 跳んで乗れる物があれば乗る、なければ跳ぶ
      if (ac.a === 'vault') { if (!tryVault(S, w, a, ev, ac.over ? { noHop: true } : undefined) && ac.jump && S.war) tryJump(S, w, a, ev); }
      if (ac.a === 'jump' && S.war) { if (!tryVault(S, w, a, ev, { hopOnly: true })) tryJump(S, w, a, ev); }
      else if (mod.act && mod.act(S, w, a, ac, ev)) { /* モードの動作（ドローン・出現地点） */ }
      else doAction(S, w, a, ac, ev);
    }
  }
  // 乗り物（大規模戦）: 運転する人の入力で動かし、乗っている人を席へ
  if (S.veh) stepVehicles(S, w, dt, ev);
  // 状態（怯み・閃光・ガス・出血など）
  stepStatus(S, w, dt, ev);
  // 動き・銃
  for (const a of S.actors) {
    if (a.isDrone) { if (mod.stepDrone) mod.stepDrone(S, w, a, a.pid != null ? inputs[a.id] : null, dt, ev); continue; }
    // 倒れた味方を引きずっている（大規模戦）: 走れず、撃てず、構えられない
    const inp = a.drag != null ? { ...a._inp, sprint: false, fire: false, ads: false } : a._inp;
    // 車に乗っている: 体は席（vehicles.js が置く）。撃てるのは荷台の席だけ
    //  銃座・戦車の車長（上の機関銃）: 自分の銃はしまったまま、車の銃を撃つ
    if (a.veh) {
      const s = seatOf(S, a);
      // busy: 手がふさがっている席（運転・銃座・砲・車長）。弾倉をまとめられない（weapon.js）
      if (s && s.gun) { stepWeapon(S, w, a, { ...inp, mx: 0, mz: 0, sprint: false, lean: 0, fire: false, ads: false, busy: true }, dt, ev); stepMount(S, w, a, vehById(S, a.veh.id), inp, dt, ev); }
      else if (s && s.cmdr) { stepWeapon(S, w, a, { ...inp, mx: 0, mz: 0, sprint: false, lean: 0, fire: false, ads: false, busy: true }, dt, ev); stepCmg(S, w, a, vehById(S, a.veh.id), inp, dt, ev); }
      else stepWeapon(S, w, a, s && s.fire ? { ...inp, mx: 0, mz: 0, sprint: false, lean: 0 } : { ...inp, mx: 0, mz: 0, sprint: false, lean: 0, fire: false, ads: false, busy: !!(s && s.drive) }, dt, ev);
      continue;
    }
    // テイクダウンの間: 体は takedown.js が置く（歩かない・撃たない）
    if (a.tk) { stepWeapon(S, w, a, { ...inp, fire: false, ads: false, mx: 0, mz: 0, sprint: false }, dt, ev); continue; }
    moveActor(S, w, a, inp, dt, ev);
    // 近接で振っている間は撃てず、構えられない
    stepWeapon(S, w, a, a.melee ? { ...inp, fire: false, ads: false } : inp, dt, ev);
    if (a.melee) stepMelee(S, w, a, dt, ev);
  }
  if (S.war) stepTakedowns(S, w, dt, ev);
  separateActors(S, w);
  if (S.war) stepDrag(S, w, ev);
  stepActs(S, w, dt, ev);
  stepDoors(S, w, dt, ev);
  stepBullets(S, w, dt, ev);
  stepNades(S, w, dt, ev);
  stepBlasts(S, w, dt, ev);
  // 航空機（輸送機・攻撃機）と物資の箱・残骸（war/air.js）。箱の下敷きになった人は助からない
  if (w.war && ((S.air && S.air.length) || (S.drops && S.drops.length) || (S.wrecks && S.wrecks.length))) {
    stepAir(S, w, dt, ev);
    for (const a of S.actors) if (a._crushBy != null) { const by = S.byId[a._crushBy] || null; a._crushBy = null; if (a.alive) pvpDamage(S, a, 400, by && by.team !== a.team ? by : null, 'chest', 0, 0, ev, 'crush', 'drop'); }
  }
  // 止めてある車が燃えている（war/destruct.js）: 火のそばの人は傷む
  if (w.war && w.cars) {
    stepCars(S, w, dt, ev);
    for (const a of S.actors) if (a.burnDmg >= 1) { const d = Math.floor(a.burnDmg); a.burnDmg -= d; if (a.alive && !a.down) pvpDamage(S, a, d, null, 'chest', 0, 0, ev, 'fire'); }
  }
  stepClouds(S, w, dt, ev);
  // 弾がそばを抜けた（制圧）
  for (const a of S.actors) {
    if (a._whiz) { a.supp = Math.min(1, Math.max(a.supp, a._whiz)); ev.push({ e: 'whiz', id: a.id, k: a._whiz }); a._whiz = 0; }
  }
  if (mod.step) mod.step(S, w, dt, ev);
  if (mod.onEvents) mod.onEvents(S, w, ev);
  collectNoise(S, ev);
  S.t++;
  for (const e of ev) e.s = ++S.evSeq;
  return ev;
}

function heldInput(a, inp, dt) {
  let yaw = a.yaw;
  if (a.cuffYaw != null) { let d = a.cuffYaw - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const st = 4.5 * dt; yaw = a.yaw + (Math.abs(d) <= st ? d : Math.sign(d) * st); }
  return { ...inp, mx: 0, mz: 0, yaw, fire: false, ads: false, low: false, sprint: false, lean: 0, act: null };
}
function actingInput(a, inp, dt) {
  const x = a.act, lk = x.look || x.tgt;
  let yaw = a.yaw;
  if (lk) { const tx = lk[0] - a.x, tz = lk[2] - a.z; if (Math.hypot(tx, tz) > 0.25) { let d = Math.atan2(tx, tz) - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const st = 6 * dt; yaw = a.yaw + (Math.abs(d) <= st ? d : Math.sign(d) * st); } }
  return { ...inp, mx: 0, mz: 0, yaw, fire: false, ads: false, sprint: false };
}
export function idle(a) { return { mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch, fire: false, ads: false, low: false, stance: a.stance, lean: 0, sprint: false, act: null }; }

// 保存と復元（壊れた壁は差分だけ）。大規模戦は war/state.js
export function dump(G) {
  const { S, w } = G;
  if (S.war) return dumpWar(G);
  const blocks = [];
  for (const k of Object.keys(S.bdiff)) { const b = +k * 4; blocks.push([+k, w.blocks[b], w.blocks[b + 1], w.blocks[b + 2], w.blocks[b + 3], w.bhp[b], w.bhp[b + 1], w.bhp[b + 2], w.bhp[b + 3]]); }
  const o = JSON.parse(JSON.stringify(S, (k, v) => (k === 'byId' || k === '_caps' || k === '_eye' || k === '_capT' || k === '_inp' || k === '_whiz' || k === '_shieldF' || k === '_wr' || k === '_pin' || k === '_pinT' ? undefined : v)));
  o.blocksDiff = blocks;
  return o;
}
export function load(o) {
  if (!o || o.v !== COMPAT) throw new Error('互換番号が違うセーブ');
  if (o.war) return loadWar(o);
  const w = instWorld(o.map);
  const S = JSON.parse(JSON.stringify(o));
  if (S.bars) barGlass(S, w); else initBars(S, w);
  linkBars(S);
  for (const [k, b0, b1, b2, b3, h0, h1, h2, h3] of (S.blocksDiff || [])) { const b = k * 4; w.blocks[b] = b0; w.blocks[b + 1] = b1; w.blocks[b + 2] = b2; w.blocks[b + 3] = b3; w.bhp[b] = h0; w.bhp[b + 1] = h1; w.bhp[b + 2] = h2; w.bhp[b + 3] = h3; }
  delete S.blocksDiff;
  reindex(S);
  return { S, w };
}
export { CS, LH };
