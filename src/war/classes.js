// 大規模戦の兵科
// 体力: 突撃・衛生・工兵 100、援護 125、偵察 90。分隊長は兵科ではなく役職（squad.js）
// 銃は兵科ごとの種類から選ぶ。投げ物と道具は兵科ごと。
// tools（道具）: まだ使えない物があれば出撃の画面で「準備中」と出す（いまはない）
import { MELEE_W } from '../engine/data/melee.js';
import { WEAPONS } from '../engine/data/weapons.js';
import { GEAR } from '../engine/data/equipment.js';

export const CLASSES = {
  assault: {
    name: '突撃', en: 'ASSAULT', short: 'ASSAULT', hp: 100,
    desc: '前に出て撃ち合う基本の兵科。リロードと持ち替えが 25%、近い照準器（2 倍まで）で構えるのが 20% 速い。小さい弾薬箱で仲間に弾を配る。大ハンマーで壁を壊せる。',
    guns: ['m4a1', 'akm', 'hk416', 'mk18', 'aks74u', 'vz58', 'g36c', 'scarl', 'aug', 'tavor', 'mcx'],
    sec: ['m17', 'g17', 'm1911'],
    // 手榴弾は1つ。包帯は wiki の表で突撃・援護・工兵 6、衛生 20、偵察 5
    gear: [['frag', 1], ['impact', 1], ['smoke', 2], ['bandage', 6], ['ammosmall', 1], ['hammer', 1]],
    tools: [],
  },
  medic: {
    name: '衛生', en: 'MEDIC', short: 'MEDIC', hp: 100,
    desc: '仲間を生かす。包帯を 20 持ち、巻くのが 2 倍速い。倒れた仲間を 2 倍の速さで起こし（起きた仲間の体力は 3/4）、引きずるのも速い。医療キットで仲間を治す。短機関銃・小銃。',
    guns: ['mp7', 'mp5', 'ump45', 'vector', 'p90', 'mpx', 'bizon', 'mk18', 'aks74u'],
    sec: ['m17', 'g19', 'makarov'],
    gear: [['frag', 1], ['smoke', 2], ['bandage', 20], ['medkit', 1]],
    tools: [],
  },
  engineer: {
    name: '工兵', en: 'ENGINEER', short: 'ENGINEER', hp: 100,
    desc: '乗り物の担当。RPG-7 と対戦車地雷で敵の車を止め、修理ツールで味方の車を直す。RPG は固まった敵や物陰の敵も吹き飛ばす。小銃・短機関銃・散弾銃・DMR。',
    guns: ['mk18', 'mp7', 'ump45', 'm4super', 'saiga', 'mini14', 'hk417'],
    sec: ['m17', 'g17', 'm92'],
    gear: [['frag', 1], ['smoke', 2], ['bandage', 6], ['repair', 1]],
    long: 'rpg',
    tools: [],
  },
  support: {
    name: '援護', en: 'SUPPORT', short: 'SUPPORT', hp: 125,
    desc: '機関銃で撃ち続けて敵を抑える。重い弾薬箱は弾だけでなく包帯・投げ物・RPG・C4 も補給する（道具を補給できるのは援護だけ）。手榴弾 2 つ・体力 125。',
    guns: ['m249', 'rpk'],
    sec: ['m17', 'm92', 'm1911'],
    gear: [['frag', 2], ['smoke', 2], ['bandage', 6], ['ammobig', 2]],
    tools: [],
  },
  recon: {
    name: '偵察', en: 'RECON', short: 'RECON', hp: 90,
    desc: '遠くから見張って撃つ。狙撃銃は 800m より遠いと胴に1発で倒せる。双眼鏡で敵をしるす。ヘルメットはかぶれず、包帯は 5・体力 90。',
    guns: ['at308', 'hk417', 'sks', 'mini14', 'g3', 'scarh'],
    sec: ['deagle', 'm17', 'm1911'],
    gear: [['frag', 1], ['smoke', 2], ['bandage', 5], ['binoc', 1], ['hammer', 1]],
    tools: [],
    noHelmet: true,
  },
};
// 出撃の画面の並び
export const CLASS_LIST = ['assault', 'medic', 'engineer', 'support', 'recon'];
// 照準器の既定（銃の種類で）
const SIGHT = { at308: null, hk417: 'prism4', sks: 'prism4', mini14: 'prism4', g3: 'prism4', scarh: 'prism4', m249: 'holo', rpk: 'reddot' };
// 兵科の銃（まだない銃は除く）
export const classGuns = (cls) => (CLASSES[cls] || CLASSES.assault).guns.filter(id => WEAPONS[id]);
export const classSecs = (cls) => (CLASSES[cls] || CLASSES.assault).sec.filter(id => WEAPONS[id]);
// 副の道具（出撃の画面の LOADOUT の「道具」で選ぶ）
// 既定は C4
export const GADGETS = ['c4', 'clay', 'apmine', 'none'];
// 工兵は対戦車地雷も選べる（既定。12-11 03:30）
export const ENG_GADGETS = ['atmine', 'c4', 'clay', 'apmine', 'none'];
// 衛生は置く医療キットで決まり（第4段階から）
export function classGadgets(cls) { return cls === 'medic' ? ['aidkit'] : cls === 'engineer' ? ENG_GADGETS : GADGETS; }
// 前の版の選び方の保存（profile.war）を今の兵科に直す（第4段階から。分隊長は兵科でなくなった）。直したら true
//  - 今はない兵科を選んでいた保存は突撃へ
//  - 分隊長の銃・拳銃・副の道具は消さずに残す（選ぶ対象からは外れる）。突撃の同じ欄がまだ空で、突撃でも使える物だけ、一度だけ写す（v: 2 が済んだ印）。
//    写せない物（SCAR-H・SKS など）は写さない。付属品（att）は銃ごとなので、その銃を選べる兵科でそのまま使える
export function migrateWar(W) {
  if (!W || typeof W !== 'object') return false;
  let ch = false;
  if (W.cls != null && !Object.hasOwn(CLASSES, W.cls)) { W.cls = 'assault'; ch = true; }
  if (!(W.v >= 2)) {
    const legal = { guns: classGuns('assault'), secs: classSecs('assault'), gad: classGadgets('assault') };
    for (const k of Object.keys(legal)) { const M = W[k]; if (M && typeof M === 'object' && M.assault === undefined && legal[k].includes(M.leader)) M.assault = M.leader; }
    W.v = 2; ch = true;
  }
  return ch;
}
// 兵科と銃から装備を作る（engine の makeInventory に渡す形）。gad: 副の道具
export function classLoadout(cls, gun, sec, att, gad, mel) {
  const C = CLASSES[cls] || CLASSES.assault;
  const G = classGuns(cls), Ss = classSecs(cls);
  const g = gun && G.includes(gun) ? gun : G[0];
  const s = sec && Ss.includes(sec) ? sec : Ss[0];
  const prim = { id: g, ammo: 'ap' };
  const sight = g in SIGHT ? SIGHT[g] : 'holo';
  if (sight) prim.sight = sight;
  // 付属品（出撃の画面の LOADOUT で選ぶ。付けられない物は makeWeapon が外す）
  const A = att && att[g];
  if (A) for (const k of ['sight', 'boost', 'cant', 'muzzle', 'grip', 'side', 'mag']) if (A[k]) prim[k] = A[k];
  // 拳銃の付属品（11-27 16:33「セカンダリのカスタムとプレビューも」）
  const secW = { id: s, ammo: 'ap' }, A2 = att && att[s];
  if (A2) for (const k of ['sight', 'muzzle', 'side', 'mag']) if (A2[k]) secW[k] = A2[k];
  const gear = C.gear.map(x => x.slice());
  const gs = classGadgets(cls), gd = gs.includes(gad) ? gad : gs[0];
  if (gd && gd !== 'none' && GEAR[gd]) gear.push([gd, GEAR[gd].max || 1]);
  return { war: true, primary: prim, secondary: secW, long: C.long || 'none', gear, melee: mel && MELEE_W[mel] ? mel : 'knife', vest: 'light', plate: 'ceramic', helmet: C.noHelmet ? 'none' : 'helmet', head: 'none' };
}
