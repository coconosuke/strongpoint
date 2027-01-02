// 人（隊員・容疑者・市民・ボット・プレイヤー）。状態は関数を含まないデータだけ。
import { MELEE_W, MELEE_SLOT } from './data/melee.js';
import { WEAPONS, warW, attachOptions, capOf, ATTACH, BOOST_OK, cantOK, attAlias } from './data/weapons.js';
import { PLATE, HELMET, GEAR, LONG } from './data/equipment.js';

export const KIND = { SWAT: 'swat', SUS: 'sus', CIV: 'civ', BOT: 'bot' };

// 武器を1丁持たせる
export function makeWeapon(o) {
  if (!o || !o.id || !WEAPONS[o.id]) return null;
  const W = WEAPONS[o.id];
  const am = o.ammo && W.ammo.includes(o.ammo) ? o.ammo : W.ammo[0];
  // 付けられないアタッチメントは外す（通信で来た装備も同じ）
  const ao = attachOptions(o.id);
  // 前の版の名前（保存した装備）は今の名前へ読み替えてから調べる
  const okA = (k, v0, d) => { const v = attAlias(k, v0); return v && ao[k] && ao[k].includes(v) ? v : (ao[k] && ao[k].length ? (ao[k].includes(d) ? d : ao[k][0]) : d); };
  // ライト・レーザーの枠: 古い装備（light: true/false）からも作る
  const side0 = o.side != null ? o.side : (o.light === false ? 'none' : 'light');
  const att = { boost: okA('boost', o.boost, 'none'), cant: okA('cant', o.cant, 'none'), sight: okA('sight', o.sight, 'iron'), muzzle: W.integral ? W.integral : okA('muzzle', o.muzzle, 'none'), grip: okA('grip', o.grip, 'none'), side: okA('side', side0, 'none'), mag: okA('mag', o.mag, 'std'), stock: okA('stock', o.stock, 'std'), finish: okA('finish', o.finish, 'blk') };
  // ブースターはドット・ホロの後ろだけ、横・上の照準器は倍率の照準器と一緒の時だけ（実物の付け方）
  if (!BOOST_OK.has(att.sight)) att.boost = 'none';
  if (!cantOK(att.sight)) att.cant = 'none';
  const sd = ATTACH.side[att.side] || {};
  att.light = !!sd.light; att.laser = sd.laser || null;
  const cap = capOf(o.id, att.mag);
  const w = { id: o.id, att, am, mode: 0, lightOn: false, cap };
  if (W.tube || W.breakAction) { w.mag = cap; w.ch = W.chamber ? 1 : 0; w.res = W.spare; w.mags = null; }
  else { w.mag = cap; w.ch = W.chamber ? 1 : 0; w.mags = []; for (let i = 0; i < (o.spare ?? W.spare); i++) w.mags.push(cap); w.res = 0; }
  w.spare0 = w.mags ? w.mags.length : w.res;
  return w;
}

// 装弾数（弾倉のアタッチメント込み）
export function magCap(wi) { return wi ? (wi.cap || (WEAPONS[wi.id] ? WEAPONS[wi.id].mag : 0)) : 0; }
// 装備の定義から持ち物を作る
export function makeInventory(lo) {
  const inv = {
    w: [makeWeapon(lo.primary), makeWeapon(lo.secondary)],
    gear: [], long: lo.long && LONG[lo.long] ? lo.long : 'none', longN: 0,
    always: { cuffs: 99, chem: 8 },
    mel: lo.war ? (lo.melee && MELEE_W[lo.melee] ? lo.melee : 'knife') : null, // 近接武器（大規模戦）
  };
  // 大規模戦の兵科は数を兵科で決める（衛生の包帯 16 など）。ほかは道具ごとの上限まで
  for (const [id, n] of (lo.gear || [])) if (GEAR[id] && n > 0) { const k = lo.war ? n : Math.min(n, GEAR[id].max); inv.gear.push({ id, n: k, n0: k }); }
  if (inv.long === 'm320') inv.m320 = { ...LONG.m320.rounds, sel: 'flash' };
  // RPG-7: in = 込めてある（0/1）、n = 予備、n0 = 出撃した時の予備（弾薬箱はここまで）
  if (inv.long === 'rpg') inv.rpg = { in: 1, n: LONG.rpg.rockets - 1, n0: LONG.rpg.rockets - 1 };
  return inv;
}

export function makeArmor(lo) {
  const vest = lo.vest || 'none', plate = PLATE[lo.plate] ? lo.plate : 'ceramic';
  const P = PLATE[plate];
  return { vest, plate, pf: P.hits || 0, pb: P.hits || 0, helm: (HELMET[lo.helmet] || HELMET.none).dur, helmet: lo.helmet || 'none', head: lo.head || 'none', face: lo.head === 'facemask' ? 2 : 0 };
}

let _nextLook = 1;
export function createActor(S, o) {
  const a = {
    id: S.nextId++, kind: o.kind, team: o.team ?? 0, pid: o.pid ?? null, name: o.name || '', role: o.role || o.kind,
    look: o.look || { seed: (S.nextId * 7919 + _nextLook++) >>> 0 },
    x: o.x, y: o.y ?? 0, z: o.z, vx: 0, vy: 0, vz: 0, yaw: o.yaw || 0, pitch: 0, h: o.h || 1.8,
    ground: true, stance: 0, st: 0, lean: 0, leanIn: 0, phase: 0, mvx: 0, mvz: 0, spd: 0, vault: null, sprint: false,
    hp: o.hp ?? 100, maxHp: o.hp ?? 100, alive: true, dead: false, down: false, downT: 0, cuffed: false, comply: 0, // comply: 0 自由, 1 手を上げた, 2 ひざまずいた
    stun: 0, flash: 0, gas: 0, tased: 0, deaf: 0, supp: 0, bleed: 0, inj: { arm: 0, leg: 0, head: 0 }, flinch: 0,
    armor: makeArmor(o.lo || {}), inv: makeInventory(o.lo || {}),
    ws: { slot: 0, next: -1, st: 'draw', t: 0.4, cd: 0, trigWas: false, rp: 0, ry: 0, bloom: 0, shots: 0, lastShot: -99, rk: null, rd: 0, gear: -1, pumpNeed: false, barrel: 0, sk: 0 },
    ads: 0, adsOn: false, low: 0, lowOn: false, light: false, nvg: false,
    act: null, // 時間のかかる動作 { k, t, dur, tgt }
    stateT: 0, fallYaw: 0, throwT: 0, fireK: 0,
    stats: { k: 0, d: 0, a: 0, sh: 0, hi: 0, dmg: 0, arrest: 0, rescue: 0 },
    lastHit: null, dmgBy: {}, spawnProt: 0, dbno: 0, dbnoCount: 0, stepOK: false, revivedT: 0,
    ai: o.ai || null, tag: o.tag || null, carry: null, spot: 0, seenBy: 0,
    // 乗り物（12-04）: 初めから同じ形にしておく（途中で足すと人の物の形がばらばらになり、エンジン全体が遅くなった）
    veh: null, seatK: 0, mountW: null, onVeh: null, onL: null, onYaw: 0, rideTurn: 0, vSteer: 0, vThr: 0, vHide: false, burnDmg: 0, lastMel: null, runT: null, jumped: false, airTop: null, airT: 0, air: false, jumpCd: 0, jumpBuf: -1,
    // あとから付く物（入力・息・走り・二脚・光・目と当たりの形の覚え・弾のかすめ・這う・出血）も初めから
    _inp: null, fat: 0, trigT: 9, _sprYaw: null, sprT: 0, bip: false, laser: null, _eyeA: null, _caps: null, _eye: null, _shieldF: null, _wr: null, _capT: -1, _pin: null, _pinT: -1, _eyeAT: -1, _eyeA2: null,
    _whiz: 0, whizBy: null, whizT: null, crawlK: 0, bleedOut: 0,
  };
  if (!a.inv.w[0] && a.inv.w[1]) a.ws.slot = 1;
  if (!a.inv.w[0] && !a.inv.w[1]) a.ws.slot = -1;
  S.actors.push(a);
  return a;
}

export function curWeapon(a) { const s = a.ws.slot; return s >= 0 ? a.inv.w[s] : null; }
export function curW(a) { const w = curWeapon(a); return w ? (a.warCls ? warW(w.id) : WEAPONS[w.id]) : null; }
export function holdOf(a) {
  if (a.cuffed || a.comply || a.down || a.dead) return 'none';
  // 手に持った物（投げ物・道具）: 大規模戦は両手を胸の前に（拳銃と同じ構え。持った物が前に見える）
  if (a.ws.slot === 2) return a.warCls ? 'pistol' : 'none';
  // 特殊装備: オプティワンドは片手、ほかは両手で
  if (a.ws.slot === 3) return a.inv.long === 'wand' ? 'pistol' : 'rifle';
  // 近接武器: 右手に持つ（拳銃と同じ高さ）
  if (a.ws.slot === MELEE_SLOT) return 'pistol';
  const W = curW(a);
  if (!W) return 'none';
  return W.cat === 'pistol' || (W.cat === 'less' && W.model === 'taser') ? 'pistol' : W.cat === 'shotgun' ? 'shotgun' : W.cat === 'smg' ? 'smg' : 'rifle';
}
// 体の状態 → 姿勢の名前
export function poseState(a) {
  if (a.dead) return 'dead';
  if (a.down) return 'down';
  if (a.cuffed) return 'cuffed';
  if (a.comply === 2) return 'kneel';
  if (a.comply === 1) return 'hands';
  if (a.stun > 0 || a.flash > 0.4 || a.tased > 0) return 'stun';
  if (a.ai && a.ai.cower) return 'cower';
  if (a.inv.long === 'shield' && a.ws.slot === 1 && !a.vault) return 'shield';
  return 'normal';
}
// 立っている高さ
export function bodyHeight(a) { return a.st < 1 ? 1.8 - 0.6 * a.st : 1.2 - 0.7 * (a.st - 1); }
export function isThreatCapable(a) { return a.alive && !a.down && !a.cuffed && !a.comply; }
// 弾倉の合計
export function ammoCount(w) {
  if (!w) return [0, 0];
  if (w.mags) return [w.mag + (w.ch || 0), w.mags.reduce((s, m) => s + m, 0)];
  return [w.mag + (w.ch || 0), w.res];
}
