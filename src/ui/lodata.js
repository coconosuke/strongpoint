// LOADOUT の中身（出撃の画面とメニューの LOADOUT で同じ）: 枠（武器・付属品・副の道具・近接武器）の一覧と銃の数値。
//  profile.war（兵科ごとの銃・拳銃・付属品・副の道具・近接武器）を読む
import { WEAPONS, warW, ATTACH, attachOptions, BOOST_OK, cantOK } from '../engine/data/weapons.js';
import { GEAR } from '../engine/data/equipment.js';
import { MELEE_W, MELEE_IDS } from '../engine/data/melee.js';
import { makeWeapon, magCap } from '../engine/actor.js';
import { attMods, STOW } from '../engine/weapon.js';
import { warGun } from '../war/guns.js';
import { classGadgets, classGuns, classSecs, classLoadout } from '../war/classes.js';
import { weaponIcon, attIcon, gearIcon } from './icons.js';
import { attFx } from './attfx.js';

export function warPrefs(profile) {
  if (!profile.war || typeof profile.war !== 'object') profile.war = {};
  const W = profile.war; if (!W.guns) W.guns = {}; if (!W.secs) W.secs = {}; if (!W.att) W.att = {};
  return W;
}
const CAT = { rifle: 'RIFLE', sniper: 'SNIPER', smg: 'SMG', shotgun: 'SHOTGUN', pistol: 'PISTOL' };
const CAL = { '556': '5.56×45mm', '545': '5.45×39mm', '762x39': '7.62×39mm', '762x51': '7.62×51mm', '9mm': '9×19mm', '45': '.45 ACP', '46': '4.6×30mm', '57': '5.7×28mm', '357': '.357 Magnum', '12g': '12 ゲージ', '50ae': '.50 AE', '9x18': '9×18mm', '32': '.32 ACP', 'saw': '5.56×45mm' };
// 銃の枠（メイン・サブのいちばん上）: 説明の欄に、種類・口径・連射の速さ・装弾数と説明
export function gunRow(ids, sel, btn) {
  return { k: 'gun', lb: '武器', sel, btn, list: ids.map(id => { const x = warW(id); return { v: id, name: x.name, en: [CAT[x.cat] || '', CAL[x.cal] || ''].filter(Boolean).join(' · '), fx: `${x.rpm} RPM · 装弾数 ${x.mag}`, desc: x.desc || '', icon: weaponIcon(id), wide: true }; }) };
}
// 付属品の枠: 照準器・銃口・下・横。付けられる物だけ（attachOptions）。選んでいなければ makeWeapon の既定。sec: 拳銃
export function attRows(cls, gun, A, sec) {
  const ao = attachOptions(gun), lo = sec ? classLoadout(cls, null, gun, { [gun]: A }) : classLoadout(cls, gun, null, { [gun]: A }), w = makeWeapon(sec ? lo.secondary : lo.primary) || { att: {} };
  const L = [['sight', '照準器'], ['boost', 'ブースター'], ['cant', '横・上'], ['muzzle', '銃口'], ['grip', 'グリップ'], ['side', 'ライト類'], ['mag', '弾倉']];
  // ブースターはドット・ホロの時だけ、横・上の照準器は倍率の照準器の時だけ（実物の付け方。合わない時は枠を出さない）
  const fit = (k, v) => k === 'boost' ? (v === 'none' || BOOST_OK.has(w.att.sight)) : k === 'cant' ? (v === 'none' || cantOK(w.att.sight)) : true;
  return L.filter(([k]) => ao[k] && ao[k].filter(v => fit(k, v)).length > 1).map(([k, lb]) => ({ k, lb, sel: w.att[k] || 'none', list: ao[k].filter(v => fit(k, v)).map(v => ({ v, name: (ATTACH[k][v] || {}).name || v, en: (ATTACH[k][v] || {}).en || '', fx: attFx(k, v, gun), desc: (ATTACH[k][v] || {}).desc || '', icon: attIcon(k, v) })) }));
}
export function melRow(sel) { return { k: 'mel', lb: '近接武器', btn: 'dmel', list: MELEE_IDS.map(v => ({ v, name: MELEE_W[v].name, en: MELEE_W[v].en || '', desc: MELEE_W[v].desc, icon: gearIcon(v) })), sel: MELEE_W[sel] ? sel : 'knife' }; }
export function gadRow(cls, sel) {
  const gs = classGadgets(cls); if (!gs.length) return null;
  const list = gs.map(v => v === 'none' ? { v, name: 'なし', desc: '', icon: gearIcon('none') } : { v, name: `${GEAR[v].name} ×${GEAR[v].max || 1}`, en: GEAR[v].en || '', desc: GEAR[v].desc || '', icon: gearIcon(v) });
  return { k: 'gad', lb: '副の道具', btn: 'dgad', list, sel: gs.includes(sel) ? sel : gs[0] };
}
// 銃の数値（付属品で変わった分を色で）
export function gunStats(cls, gun, A, sec, war = true) {
  const W = war ? warW(gun) : WEAPONS[gun]; if (!W) return null;
  const lo = sec ? classLoadout(cls, null, gun, { [gun]: A || {} }) : classLoadout(cls, gun, null, { [gun]: A || {} }), wi = makeWeapon(sec ? lo.secondary : lo.primary); if (!wi) return null;
  const m = attMods(wi), g = warGun(gun), rc = W.rc || {}, stow = war && wi.mags ? STOW : 0;
  const row = (lb, base, v, max, lo2, fmt) => ({ lb, base, v, max, lo: !!lo2, t: fmt(v) });
  const f0 = (x) => String(Math.round(x)), f2 = (x) => x.toFixed(2);
  return [
    row('威力', g.dmg, g.dmg * m.dmg, 80, false, f0),
    row('連射速度', W.rpm || 0, W.rpm || 0, 1200, false, f0),
    row('弾速', W.vel || 0, (W.vel || 0) * m.vel, 1000, false, f0),
    row('縦反動', rc.v || 0, (rc.v || 0) * m.rcv, 2, true, f2),
    row('横反動', rc.h || 0, (rc.h || 0) * m.rch, 1.2, true, f2),
    row('ADS 時間', W.ads || 0, ((W.ads || 0) + m.ads) * m.adsK, 0.8, true, (x) => x.toFixed(2) + 's'),
    // 弾の残った弾倉を替える時間（しまう時間を含む）
    row('リロード時間', ((W.rl && W.rl.tac) || 0) + stow, ((W.rl && W.rl.tac) || 0) * m.reload + stow, 8, true, (x) => x.toFixed(1) + 's'),
    row('装弾数', W.mag || 0, magCap(wi), 100, false, f0),
  ];
}
// 兵科 cls の LOADOUT の中身（tab: pri メイン・sec サブ・gad 道具）
export function loData(profile, cls, tab) {
  const W = warPrefs(profile);
  const guns = classGuns(cls), secs = classSecs(cls);
  const gun = guns.includes(W.guns[cls]) ? W.guns[cls] : guns[0], sec = secs.includes(W.secs[cls]) ? W.secs[cls] : secs[0];
  return {
    guns, secs, gun, sec, gunName: WEAPONS[gun].name, secName: WEAPONS[sec].name,
    gunRow: gunRow(guns, gun, 'dgunr'), secRow: gunRow(secs, sec, 'dsecr'),
    att: attRows(cls, gun, W.att[gun] || {}), att2: attRows(cls, sec, W.att[sec] || {}, true),
    gad: gadRow(cls, (W.gad || {})[cls]), mel: melRow(W.mel),
    stats: tab === 'pri' ? gunStats(cls, gun, W.att[gun] || {}) : tab === 'sec' ? gunStats(cls, sec, W.att[sec] || {}, true) : null,
  };
}
// 押した物を prefs へ（出撃の画面とメニューで同じ）。b: ボタンの種類、sub: 押した物、cur: loData の結果
export function loApply(profile, cls, b, sub, cur) {
  const W = warPrefs(profile);
  if (b === 'dgunr') { W.guns[cls] = sub; return 'gun'; }
  if (b === 'dsecr') { W.secs[cls] = sub; return 'gun'; }
  if (b === 'dmel') { if (MELEE_W[sub]) W.mel = sub; return 'mel'; }
  if (b === 'dgad') { (W.gad || (W.gad = {}))[cls] = sub; return 'gad'; }
  if (b === 'datt' || b === 'datt2') { const [k, v] = String(sub).split(':'), id = b === 'datt2' ? cur.sec : cur.gun; const A = W.att[id] || (W.att[id] = {}); A[k] = v; return k; }
  return null;
}
