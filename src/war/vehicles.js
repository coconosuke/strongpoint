// 乗り物（12-04「各種乗り物、ビークルの実装もね」）。
//  第 1 段: 武器のない四輪の車。US は LUV・RU はAMV
//   運転席・助手席・後ろの 2 席は車の中（弾は車体と防弾ガラスで止まる。撃てない）。荷台の 2 席は外にいて、撃てる・撃たれる
//  座標: 車の向き（+z 前・+x 左・y は車の下の地面から）。世界へは 前 = (sin yaw, cos yaw)、左 = (cos yaw, -sin yaw)（体の向きと同じ）
//  動き: 前の車輪で曲がる（自転車の形）。加速・ブレーキ・坂・空気。曲がりの強さは横の加速度で上限（速いほど大回り）。
//   車輪 4 つの下の地面で高さ・前後・左右の傾き。0.55m までの段差は乗り越え、それより高い物・木は壁としてぶつかる
import { suppCrew } from './suppress.js';
import { groundAt, heightAt, pushOut, PO_HITS, probeHits, raycast, los } from './world.js';
import { knockDown, carve, shatter, knockCyl, crushCar, breakCyl, carDamage } from './destruct.js';
import { M } from '../engine/data/materials.js';
import { hrand } from '../engine/rng.js';
import { AMMO } from '../engine/data/weapons.js';
import { ownBase, foeBase, guarded, blockedHit, stillProt, homeArea } from './base.js';
import { newSlot, freeSlot, slotLeave, slotMove } from './garage.js';
// 倒す・傷つける関数は combat.js が入れる（combat.js がこのファイルを読むので、ここからは読まない）
export const VH = { kill: null, dmg: null };
const killActor = (...a) => VH.kill(...a), pvpDamage = (...a) => VH.dmg(...a);

const DEG = Math.PI / 180;
const G = 9.81;
// 席: x,y,z（座面の下の床の高さ y）・向き yaw（車の向きから）・降りる所 door（車の向きの x,z）。drive 運転・open 荷台（外）・fire 撃てる・arc 向けられる幅（片側）
const SEATS6 = (zf, zr, zb, yIn, yBed, side) => [
  { x: 0.5, y: yIn, z: zf, yaw: 0, drive: true, door: [side, zf], nm: '運転' },
  { x: -0.5, y: yIn, z: zf, yaw: 0, door: [-side, zf], nm: '助手' },
  { x: 0.5, y: yIn, z: zr, yaw: 0, door: [side, zr], nm: '後ろ左' },
  { x: -0.5, y: yIn, z: zr, yaw: 0, door: [-side, zr], nm: '後ろ右' },
  { x: 0.46, y: yBed, z: zb, yaw: Math.PI, open: true, fire: true, arc: 110 * DEG, door: [0.65, zb - 1.3], nm: '荷台左' },
  { x: -0.46, y: yBed, z: zb, yaw: Math.PI, open: true, fire: true, arc: 110 * DEG, door: [-0.65, zb - 1.3], nm: '荷台右' },
];
export const VEH = {
  // LUV（M1151 の大きさ: 長さ 4.9・幅 2.2・高さ 1.9・軸距 3.3m。37 インチのタイヤ）
  // cat: 大まかな種類（ground 地上・water 水上・air 空）。HUD の組を分ける（水上は地上と同じ HUD）
  humvee: {
    name: 'LUV', jp: '小型汎用車', cat: 'ground', L: 4.9, W: 2.2, H: 1.92, wb: 3.3, tr: 1.84, wr: 0.46,
    hp: 1000, vmax: 22, vrev: 6.5, acc: 4.4, brk: 10, steer: 0.54, lat: 10, respawn: 60,
    // 弾の当たる箱（車体の下・車室）。荷台（後ろ 1.1m）の上は空いている
    hull: [[-1.1, 0.38, -2.45, 1.1, 1.25, 2.45], [-1.06, 1.25, -1.38, 1.06, 1.92, 0.88]],
    circ: [[-1.35, 1.1], [0, 1.1], [1.35, 1.1]],
    seats: SEATS6(0.12, -0.86, -1.95, 0.58, 0.78, 1.75),
    eyeMax: 1.72, // 中の席の目の高さの上限（屋根の内側 1.84 の下。描く形 bodyLUV）
  },
  // AMV
  tigr: {
    name: 'AMV', short: 'AMV', jp: '装甲機動車', cat: 'ground', L: 5.3, W: 2.3, H: 2.15, wb: 3.3, tr: 1.9, wr: 0.48,
    hp: 1050, vmax: 22, vrev: 6.5, acc: 4.2, brk: 10, steer: 0.54, lat: 10, respawn: 60,
    hull: [[-1.15, 0.4, -2.65, 1.15, 1.3, 2.65], [-1.1, 1.3, -1.5, 1.1, 2.15, 0.95]],
    circ: [[-1.5, 1.15], [0, 1.15], [1.5, 1.15]],
    seats: SEATS6(0.16, -0.88, -2.1, 0.62, 0.82, 1.8),
    eyeMax: 1.92, // 屋根の内側 2.04 の下（bodyTigr）
  },
};
// 武器のある車。上の銃座の人が撃つ。中の 4 席は同じ。荷台の 2 席はない
//  RU の物はAMV に 12.7mm の機関銃。
const gunner = (zr, y) => ({ x: 0, y, z: zr, yaw: 0, open: true, gun: true, turret: true, door: [1.75, zr], nm: '銃座' });
// ハンドル（車の中の座標。運転席の前）: 真ん中・半径・輪の面の 2 つの向き（u: 横、w: 上へ傾いた向き）。
//  見た目のハンドルの回り = 切れ（-1〜1）× WHEEL_TURN。手はハンドルの縁の 10 時と 2 時をつかんで、いっしょに回る（pose.js）
export const WHEEL_TURN = 75 * DEG;
// バギーのハンドル（車の中の座標）: 柱の上の真ん中。前輪と同じ角度（切れ × steer × 0.8）で回り、運転する人の手は握り（左右 0.31m）をつかんだまま
//  高さは席（0.36）の上 0.68m（実物のバギーの、座面から握りまでの高さに近く。前は 0.9 で、手が 30cm 浮いていた）
export const BAR = { c: [0, 1.04, 0.38], grip: 0.31 };
export const wheelOf = (D) => { const s = D.seats[0]; return { c: [s.x, s.y + 0.86, s.z + 0.4], r: 0.19, u: [1, 0, 0], w: [0, 0.85, 0.5] }; };
// 窓（12-04 03:41「ガラスや車体の銃弾貫通、破壊進行の仕方も」）: 車の中の座標の四角（4 点・外向きの面の向き）。描く形も同じ
//  防弾ガラス: 小銃の弾は止めてひびが入り、GLASS.hp 発で割れる（12.7mm は 1 発で 3 発分）。割れた窓は弾が通り、中の人に当たる
//  榴弾・RPG・C4 の爆発が近いと割れる
const nfH = Math.hypot(0.1, 0.54), nfT = Math.hypot(0.34, 0.6);
//  窓は 1 枚ずつ別（12-04 15:56「前部座席と後部座席のガラスが繋がっていてどちらかを壊すと両方壊れる」）: 前の窓は真ん中の柱で左右 2 枚（実物の
//  LUVもAMVも平らな 2 枚の防弾ガラス）。横は前の扉と後ろの扉で別（LUVは真ん中の柱 z -0.44〜-0.3 で分ける）
const WIN_HUMVEE = [
  { p: [[0.03, 1.3, 0.8], [1.0, 1.3, 0.8], [1.0, 1.82, 0.7], [0.03, 1.82, 0.7]], n: [0, 0.1 / nfH, 0.54 / nfH] },
  { p: [[-1.0, 1.3, 0.8], [-0.03, 1.3, 0.8], [-0.03, 1.82, 0.7], [-1.0, 1.82, 0.7]], n: [0, 0.1 / nfH, 0.54 / nfH] },
];
for (const sx of [1, -1]) {
  WIN_HUMVEE.push({ p: [[sx * 1.05, 1.32, -0.3], [sx * 1.05, 1.32, 0.78], [sx * 1.05, 1.84, 0.7], [sx * 1.05, 1.84, -0.3]], n: [sx, 0, 0] });
  WIN_HUMVEE.push({ p: [[sx * 1.05, 1.32, -1.34], [sx * 1.05, 1.32, -0.44], [sx * 1.05, 1.84, -0.44], [sx * 1.05, 1.84, -1.34]], n: [sx, 0, 0] });
}
WIN_HUMVEE.push({ p: [[-0.7, 1.4, -1.41], [0.7, 1.4, -1.41], [0.7, 1.75, -1.41], [-0.7, 1.75, -1.41]], n: [0, 0, -1] });
const WIN_TIGR = [
  { p: [[0.03, 1.46, 0.95], [1.06, 1.46, 0.95], [1.06, 2.03, 0.63], [0.03, 2.03, 0.63]], n: [0, 0.34 / nfT, 0.6 / nfT] },
  { p: [[-1.06, 1.46, 0.95], [-0.03, 1.46, 0.95], [-0.03, 2.03, 0.63], [-1.06, 2.03, 0.63]], n: [0, 0.34 / nfT, 0.6 / nfT] },
];
// 横の小さい窓（12-11 10:45「一部車の横のガラス割れないよ?」: 鉄板の窓の穴は描いてあったが、窓の表に入っておらず、弾は車体に当たって割れなかった）:
//  前の扉（z 0.12〜0.72）と後ろの扉（z -1.0〜-0.2）。高さ 1.58〜1.9（render/vehicles.js bodyTigr の窓の穴）
for (const sx of [1, -1]) for (const [z0, z1] of [[0.12, 0.72], [-1.0, -0.2]]) WIN_TIGR.push({ p: [[sx * 1.1, 1.58, z0], [sx * 1.1, 1.58, z1], [sx * 1.1, 1.9, z1], [sx * 1.1, 1.9, z0]], n: [sx, 0, 0] });
VEH.humvee.win = WIN_HUMVEE; VEH.tigr.win = WIN_TIGR;
// 防弾ガラスの耐久（12-10 18:51「車の窓ガラスの割れ方、耐久の減り方も細かくこだわってね。スナイパーライフルでも数発撃たないと割れない」）:
//  前は弾の種類によらず 1 発 1（.50 だけ 3）で、狙撃銃も拳銃も 5 発だった。弾の強さ（重さと速さ・先の硬さ。実物の防弾ガラスの等級の考え方）で
//  減り方を変える。耐久 10: 拳銃 0.6〜1.6（7〜16 発）・5.45/5.56 2.0〜2.2（5 発）・7.62×39 3.0（4 発）・7.62×51（狙撃銃・機関銃）5.5（2 発）・
//  12.7mm 12（1 発）・機関砲 20。散弾は 1 粒 0.35。近接は武器ごと（ナイフ 0.5・なた・斧 1〜1.4・ハンマー 2.5）。
//  割れる 1 発は、余った勢いの分だけ中へ抜ける（12.7mm・狙撃銃の 2 発目は中の人に当たる）。ひびは当たった所から（窓ごとに 8 か所まで覚える）
export const GLASS = { hp: 10, nHit: 8 };
export const GLASS_DMG = { '32': 0.6, '9x18': 0.8, '9mm': 0.9, '45': 0.9, '57': 1.0, '46': 1.0, '357': 1.3, '50ae': 1.6, '12g': 0.35, '545': 2.0, '556': 2.2, '762x39': 3.0, '762x51': 5.5, '50bmg': 12, '25mm': 20, '30mm': 20 };
export const glassDmgOf = (cal) => GLASS_DMG[cal] ?? 2.2;
VEH.humvee_m2 = { ...VEH.humvee, name: 'LUV M2', short: 'LUV M2', jp: '小型汎用車（M2）', armed: true, respawn: 120,
  seats: [...VEH.humvee.seats.slice(0, 4), gunner(-0.42, 0.98)],
  // 銃座: 屋根の輪の中心（車の向き）・銃の軸の高さと前への距離・銃の長さ・上下の範囲・回る速さ（rad/s）
  turret: { gun: 'm2hb', shield: true, x: 0, y: 1.93, z: -0.42, gy: 0.42, gz: 0.5, len: 1.62, pitch: [-0.21, 0.7], rate: 2.6 } };
VEH.tigr_mg = { ...VEH.tigr, name: 'AMV MG', short: 'AMV MG', jp: '装甲機動車（機関銃）', armed: true, respawn: 120,
  seats: [...VEH.tigr.seats.slice(0, 4), gunner(-0.5, 1.2)],
  turret: { gun: 'kord', shield: true, x: 0, y: 2.15, z: -0.5, gy: 0.4, gz: 0.5, len: 1.68, pitch: [-0.21, 0.7], rate: 2.6 } };
// 四輪バギー。運転も後ろの席も外（撃たれる）。後ろの人は銃を撃てる。軽くて速いが弱い
VEH.quad = {
  name: 'QUAD BIKE', short: 'QUAD', jp: '四輪バギー', cat: 'ground', small: true, L: 2.05, W: 1.18, H: 1.15, wb: 1.28, tr: 0.96, wr: 0.3,
  hp: 320, vmax: 25, vrev: 6, acc: 6.8, brk: 10, steer: 0.62, lat: 11, respawn: 60,
  hull: [[-0.55, 0.22, -1.0, 0.55, 0.72, 1.0]],
  circ: [[-0.5, 0.62], [0.5, 0.62]],
  seats: [
    { x: 0, y: 0.36, z: 0.0, yaw: 0, drive: true, open: true, straddle: true, door: [1.05, 0.05], nm: '運転' },
    { x: 0, y: 0.5, z: -0.52, yaw: 0, open: true, fire: true, straddle: true, arc: 150 * DEG, door: [-1.05, -0.45], nm: '後ろ' },
  ],
};
// 9 席の兵員輸送車。上の機関砲は運転する人が撃つ。水に浮く）
//  大きさは実物（LAV-25 6.4×2.5×2.7m・BTR-82 7.65×2.9×2.8m。8 輪）。体力・速さ・弾は資料がないので推測（RPG 4 発で壊れる）
//  運転席は前の左（運転しながら機関砲を撃つ）。後ろの兵員室に 8 席（左右に向かい合って 4 つずつ。後ろの扉から降りる）
// inside: 装甲の中の席（外からは見えない。12-04 15:17「戦車はそもそも三人称視点でも車体から身体ごとはみ出してた」）
const apcSeats = (zd, zr, yIn, xs, back) => [
  { x: 0.55, y: yIn, z: zd, yaw: 0, drive: true, gun: true, inside: true, door: [1.7, zd], nm: '運転・砲' },
  ...[0, 1, 2, 3].flatMap(k => [1, -1].map(sx => ({ x: sx * xs, y: yIn, z: zr - k * 0.68, yaw: -sx * Math.PI / 2, inside: true, door: [sx * 0.55, back], nm: `兵員${k * 2 + (sx > 0 ? 1 : 2)}` }))),
];
VEH.lav25 = {
  name: 'LAV-25A1', short: 'LAV-25', jp: 'LAV-25', cat: 'ground', apc: true, L: 6.4, W: 2.5, H: 2.7, wb: 3.6, tr: 2.08, wr: 0.55, axles: [1.85, 0.62, -0.62, -1.85],
  hp: 2400, vmax: 20, vrev: 6, acc: 3.0, brk: 7, steer: 0.42, lat: 8, respawn: 240,
  hull: [[-1.25, 0.5, -3.2, 1.25, 2.02, 3.2], [-0.85, 2.02, -0.55, 0.85, 2.62, 1.05]],
  circ: [[-2.1, 1.25], [-0.7, 1.25], [0.7, 1.25], [2.1, 1.25]],
  seats: apcSeats(2.0, -0.55, 0.75, 0.68, -4.4),
  turret: { gun: 'm242', x: 0, y: 2.02, z: 0.25, gy: 0.36, gz: 0.62, len: 2.35, pitch: [-0.14, 0.78], rate: 1.25 },
};
VEH.btr82 = {
  name: 'BTR-82', jp: 'BTR-82', cat: 'ground', apc: true, L: 7.65, W: 2.9, H: 2.8, wb: 4.3, tr: 2.4, wr: 0.6, axles: [2.15, 0.75, -0.6, -2.0],
  hp: 2400, vmax: 20, vrev: 6, acc: 3.0, brk: 7, steer: 0.4, lat: 8, respawn: 240,
  hull: [[-1.45, 0.5, -3.8, 1.45, 2.05, 3.8], [-0.8, 2.05, -0.3, 0.8, 2.72, 1.2]],
  circ: [[-2.6, 1.45], [-0.9, 1.45], [0.9, 1.45], [2.6, 1.45]],
  seats: apcSeats(2.6, -0.4, 0.78, 0.8, -5.0),
  turret: { gun: 'kpb30', x: 0, y: 2.05, z: 0.45, gy: 0.34, gz: 0.66, len: 2.6, pitch: [-0.12, 0.85], rate: 1.25 },
};
// 主砲のほかは同じ。3 人: 運転・砲手・車長）
//  砲手: 主砲（徹甲 APFSDS と榴弾 HE を切り替え）と同軸の機関銃。車長: 熱線の像で見て印をつける
//  車長の機関銃（12-04 16:02「戦車についてるマシンガン使えない」）: 砲塔の上の機関銃は車長が撃つ（cmg。車長の見ている向きへ回る。中から撃つので体は出ない）。
// こちらは運転と砲手を分けたまま 3 人なので、実物（M1A2 も T-90A も上の 12.7mm は車長の物）に
//  合わせて車長に持たせる。M1 は M2、T-90 は 12.7mm の機関銃
//  大きさは実物（M1 7.9×3.66×2.44m・T-90A 6.9×3.78×2.22m）。体力・速さ・込め直しは資料がないので推測（RPG 6 発・徹甲 4 発で壊れる）
//  履帯: その場で回れる（turn rad/s）
const tankSeats = (zd, back) => [
  { x: 0, y: 0.55, z: zd, yaw: 0, drive: true, inside: true, door: [2.3, zd], nm: '運転' },
  { x: 0.5, y: 0.95, z: -0.3, yaw: 0, gun: true, tps: true, inside: true, door: [2.3, -0.3], nm: '砲手' },
  { x: -0.5, y: 1.25, z: -0.5, yaw: 0, cmdr: true, inside: true, door: [-2.3, -0.5], nm: '車長' },
];
VEH.m1 = {
  name: 'M1 MBT', short: 'M1', jp: 'M1 戦車', cat: 'ground', tank: true, tracked: true, L: 7.9, W: 3.66, H: 2.44, wb: 4.6, tr: 2.9, wr: 0.38,
  axles: [2.75, 1.85, 0.95, 0.05, -0.85, -1.75, -2.65],
  hp: 3600, vmax: 17, vrev: 6, acc: 2.8, brk: 8, steer: 0.5, turn: 0.62, lat: 7, respawn: 360,
  hull: [[-1.83, 0.42, -3.95, 1.83, 1.5, 3.95], [-1.25, 1.5, -2.2, 1.25, 2.44, 1.45]],
  circ: [[-2.9, 1.8], [-1.0, 1.8], [1.0, 1.8], [2.9, 1.8]],
  seats: tankSeats(2.7),
  turret: { gun: 'm68', coax: 'm2hb', x: 0, y: 1.5, z: -0.2, gy: 0.5, gz: 1.6, len: 4.0, top: 0.82, pitch: [-0.17, 0.35], rate: 0.7 },
  // 弾の当たり（12-04 12:05「戦車の砲台ダメージ判定…がない」）: hull の 2 つ目（砲塔の所）は動かない箱なので、弾には砲塔の向きで回る箱と砲身を使う
  tbox: [[-1.25, 0, -2.4, 1.25, 0.82, 1.75]], hullN: 1,
  // 車長の機関銃: 砲塔の上の台（砲塔の中心からの x・高さ・z。砲塔といっしょに回り、その上で車長の向きへ回る）・銃身の長さ・上下の範囲
  cmg: { gun: 'm2hb', x: -1.04, y: 0.96, z: -0.06, len: 0.92, pitch: [-0.2, 0.9], rate: 3.2 },
};
VEH.t90 = {
  name: 'T-90A', short: 'T-90', jp: 'T-90A 戦車', cat: 'ground', tank: true, tracked: true, L: 6.9, W: 3.78, H: 2.22, wb: 4.2, tr: 2.95, wr: 0.38,
  axles: [2.45, 1.6, 0.75, -0.1, -0.95, -1.8],
  hp: 3600, vmax: 17, vrev: 6, acc: 2.8, brk: 8, steer: 0.5, turn: 0.62, lat: 7, respawn: 360,
  hull: [[-1.89, 0.42, -3.45, 1.89, 1.38, 3.45], [-1.3, 1.38, -1.6, 1.3, 2.22, 1.5]],
  circ: [[-2.5, 1.85], [-0.85, 1.85], [0.85, 1.85], [2.5, 1.85]],
  seats: tankSeats(2.3),
  turret: { gun: 't125', coax: 'm2hb', x: 0, y: 1.38, z: 0.1, gy: 0.45, gz: 1.5, len: 4.3, top: 0.62, pitch: [-0.1, 0.3], rate: 0.7 },
  tbox: [[-1.35, -0.1, -1.4, 1.35, 0.62, 1.4]], hullN: 1,
  cmg: { gun: 'kord', x: -1.04, y: 0.76, z: -0.06, len: 0.92, pitch: [-0.2, 0.9], rate: 3.2 },
};
export const VEH_OF_TEAM = ['humvee', 'tigr'];
export const ARMED_OF_TEAM = ['humvee_m2', 'tigr_mg'];
export const APC_OF_TEAM = ['lav25', 'btr82'];
export const TANK_OF_TEAM = ['m1', 't90'];
// 戦車の主砲（1 発ずつ。込め直し）: 徹甲（速い・車を大きく傷める・人は当たれば倒れる・爆発しない）と榴弾（遅め・大きく爆発）
export const MAIN = {
  m68: { name: '105mm', reload: 5, ap: { vel: 1500, shell: 'ap105' }, he: { vel: 900, shell: 'he105' } },
  t125: { name: '125mm', reload: 5, ap: { vel: 1700, shell: 'ap125' }, he: { vel: 850, shell: 'he125' } },
};
// 銃座の銃（撃つ人の銃は使わない）: 1 分の発射数・弾の速さ・口径・ばらつき（度）・1 発で上がる熱（1 で焼けて止まる）・冷める速さ（/秒）
// 弾は尽きず、撃ち続けると熱で止まる（推測。M2 は 550 発/分・890m/s、RU の 12.7mm は 650 発/分・860m/s が実物）
export const MOUNTS = {
  // 装甲車の機関砲（実物: M242 は 200 発/分・1100m/s、2A72 は 330 発/分・970m/s）。榴弾（当たった所で小さく爆発）。
  m242: { name: 'M242', rpm: 200, vel: 1100, cal: '25mm', spread: 0.12, heat: 0.045, cool: 0.14, shell: 'he25' },
  kpb30: { name: '30mm', rpm: 300, vel: 970, cal: '30mm', spread: 0.15, heat: 0.034, cool: 0.14, shell: 'he30' },
  // 撃ち続けると 9 秒ほどで焼けて止まり、3 秒ほど冷ます
  m2hb: { name: 'M2', rpm: 550, vel: 890, cal: '50bmg', spread: 0.3, heat: 0.025, cool: 0.12 },
  kord: { name: '12.7mm', rpm: 650, vel: 860, cal: '50bmg', spread: 0.34, heat: 0.0213, cool: 0.12 },
};
// 爆発の、車への強さ（真上・中心での値。距離で弱まる）。LUV は RPG 2 発・C4 2 個
// 対戦車地雷（12-11 03:30）: 車体の下からの爆発。LUV・AMV・バギーは 1 個で壊れ、装甲車は 6 割・戦車は 4 割傷み、足回りが壊れる（ATMINE_TRK）
export const VDMG = { atmine: 1500, rpg: 620, c4: 760, frag: 110, mine: 70, veh: 320, nade: 60, he25: 70, he30: 85, he105: 320, he125: 360, bomb: 1400, crash: 700 };
// 機関砲・主砲の弾が当たった時（人へ）: 爆発の半径・中心の強さ・直撃。kinetic: 徹甲（爆発しない。車へ vdmg）
//  戦車の榴弾（12-04 16:08「戦車の砲弾の攻撃範囲や爆破、爆風をより作り込んで。現状弱いし当たってるのにダメージ判定なしの時がある」）:
//   実物の 105・125mm の榴弾は破片で 20m 以上まで人を傷つける。遊びやすさのため、倒れる範囲を 5m ほど（立っていて 105mm 5m で 107）・傷つく範囲を
//   12〜13m・爆風で怯んで耳が遠くなる範囲を 26〜28m（傷はない。shock）にする。車へ傷が入るのは 5〜5.5m まで（vr。装甲は破片では傷まない）
//   前は 6m・中心 170 で、3m 離れると 33 しか傷まなかった
//  徹甲（APFSDS）: 爆発しないが、地面や物に当たると土や破片が飛ぶ（apimp。2.2m・55。前は 1.2m・20 で、1m 外れると傷がなかった）
export const SHELL = {
  he25: { r: 2.4, dmg: 75, direct: 60, shock: 6 }, he30: { r: 2.7, dmg: 85, direct: 70, shock: 7 },
  he105: { r: 12, dmg: 240, fall: 1.5, direct: 250, vr: 5, shock: 26 }, he125: { r: 13, dmg: 260, fall: 1.5, direct: 250, vr: 5.5, shock: 28 },
  ap105: { kinetic: true, vdmg: 900, direct: 250 }, ap125: { kinetic: true, vdmg: 950, direct: 250 },
};
// 装甲と弾の強さ（12-04 16:18「戦車に対して普通の銃でゴリゴリ耐久削れたらかえってリアリティない…銃のパワー、口径などによって変わるように」）:
//  弾の貫く強さ（AMMO の apen: 拳銃 0〜3・5.56mm 4・7.62×51 5・12.7mm 6・機関砲 8）と車の装甲（ARMOR）を比べ、装甲より 2 以上弱い弾は車を傷めない。
//  そこから装甲と同じ強さまでで 0 → 1 倍。装甲: バギー 0（ない）・LUV とAMV 5（小銃の弾を止める防弾）・装甲車 7（12.7mm に耐える）・戦車 9
//   → 5.56mm は LUV を半分だけ・装甲車と戦車は傷めない。7.62×51 は LUV をそのまま。12.7mm は装甲車を半分・戦車は傷めない
//  爆発（BLAST_PEN）も同じ: 手榴弾・対人地雷 3.5（LUV は 4 分の 1・装甲車と戦車は傷めない）・機関砲の榴弾 7〜7.5（戦車には 25mm は効かず、30mm は 4 分の 1）。RPG・C4・戦車の砲弾・車の爆発は装甲を問わない
export const ARMOR = (D) => D.tank ? 9 : D.apc ? 7 : D.small ? 0 : 5;
const BLAST_PEN = { frag: 3.5, nade: 3.5, mine: 3.5, he25: 7, he30: 7.5, apimp: 6 };
export const penK = (pen, A) => pen >= A ? 1 : pen <= A - 2 ? 0 : (pen - (A - 2)) / 2;
export const blastK = (kind, D) => penK(BLAST_PEN[kind] ?? 99, ARMOR(D));
// 弾の、車への強さ（人への強さ × この値）。5.56mm 1 発で 1 ほど
export const VBULLET = 0.04;
// 人をはねる: 3.5m/s より速いと、速さに比例して（12m/s で倒れる強さ）
export const RUN_OVER = { v: 3.5, k: 15 };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _po = [0, 0, 0];

// 車の回転（yaw・前後の傾き pitch・左右の傾き roll）。車の向きの点 → 世界の点
export function vehToWorld(v, lx, ly, lz, out = [0, 0, 0]) {
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch || 0), sp = Math.sin(v.pitch || 0), cr = Math.cos(v.roll || 0), sr = Math.sin(v.roll || 0);
  // Rz(roll): 左（+x）が上がる向き
  const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr, z1 = lz;
  // Rx(-pitch): 前（+z）が上がる向き
  const y2 = y1 * cp + z1 * sp, z2 = -y1 * sp + z1 * cp;
  // Ry(yaw)
  out[0] = v.x + x1 * cy + z2 * sy; out[1] = v.y + y2; out[2] = v.z - x1 * sy + z2 * cy;
  return out;
}
// 回転だけ（位置なし）: 車の向きの向き → 世界の向き（描く行列の列）
export function vehRot(v, lx, ly, lz, out = [0, 0, 0]) { return vehToWorld({ yaw: v.yaw, pitch: v.pitch, roll: v.roll, x: 0, y: 0, z: 0 }, lx, ly, lz, out); }
// 世界の向き → 車の向き（回転だけ。vehToWorld の逆）
export function dirToLocal(v, dx, dy, dz, out) {
  const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch || 0), sp = Math.sin(v.pitch || 0), cr = Math.cos(v.roll || 0), sr = Math.sin(v.roll || 0);
  const x1 = dx * cy - dz * sy, z2 = dx * sy + dz * cy, y2 = dy;
  const y1 = y2 * cp - z2 * sp, z1 = y2 * sp + z2 * cp;
  out[0] = x1 * cr + y1 * sr; out[1] = -x1 * sr + y1 * cr; out[2] = z1;
  return out;
}
const _l0 = [0, 0, 0], _l1 = [0, 0, 0];
export function toLocal(v, x, y, z, out) { return dirToLocal(v, x - v.x, y - v.y, z - v.z, out); }

export const seatOf = (S, a) => { const v = a && a.veh ? vehById(S, a.veh.id) : null; return v ? VEH[v.type].seats[a.veh.seat] : null; };
export function vehById(S, id) { if (!S.veh) return null; for (const v of S.veh) if (v.id === id) return v; return null; }
// 人の座り方（体の形 computePose の p.seat）: 1 運転・2 車の中・3 荷台（撃てる）
// 座り方の番号（体の形・見え方）: 1 車の運転・2 車の中・3 荷台（銃を持つ）・4 バギーの運転（またがる）・5 バギーの後ろ（またがって銃）・6 銃座（立って銃座の取っ手）
export const seatCode = (s) => !s ? 0 : s.turret ? 6 : s.straddle ? (s.drive ? 4 : 5) : s.drive ? 1 : s.open ? 3 : 2;
export function seatKind(S, a) { return seatCode(seatOf(S, a)); }
// 見え方: 'third' 車の後ろの上から（運転・中の席）・'arms' 自分の目で自分の銃・'gun' 自分の目で銃座の銃
//  'tgun' 車の外から見て、運転しながら上の砲を撃つ（装甲車の運転席）
//  'cmdr' 戦車の車長（砲塔の上の覗き窓から。熱線の像に切り替えられる）
export function seatView(S, a) { const s = seatOf(S, a); return !s ? null : s.cmdr ? 'cmdr' : s.gun ? (s.drive || s.tps ? 'tgun' : 'gun') : s.fire ? 'arms' : 'third'; }
// 自分の銃を持つ席か（体の形で銃を持つ）
export const holdsGun = (code) => code === 3 || code === 5;
// 弾・爆発を車体で受ける席か（車の中）
export const covered = (S, a) => { const s = seatOf(S, a); return !!(s && !s.open); };

// ---- 置く
export function makeVehicle(S, type, team, x, z, yaw, w) {
  const D = VEH[type];
  const v = { id: S.vehN = (S.vehN || 0) + 1, type, team, x, z, y: 0, yaw, pitch: 0, roll: 0, spd: 0, vy: 0, steer: 0, thr: 0, hp: D.hp, hp0: D.hp, seats: D.seats.map(() => null), dead: false, deadT: 0, wheel: 0, home: { x, z, yaw }, homeTeam: team, idleT: 0, gl: D.win ? D.win.map(() => 0) : null, last: -1, lastT: -1e9, used: false };
  if (w) settleOn(w, v, true);
  (S.veh || (S.veh = [])).push(v);
  return v;
}
// 車輪の下の地面（4 つ: 前左・前右・後ろ左・後ろ右）。y0: 車輪ごとの今の高さ（配列）か、全部に同じ高さ（ここから 0.55m 上まで乗れる）
const _wh = [0, 0, 0, 0];
function wheelGround(w, v, x, z, yaw, y0, out = _wh) {
  const D = VEH[v.type], hw = D.tr / 2, hl = D.wb / 2, cy = Math.cos(yaw), sy = Math.sin(yaw);
  let k = 0;
  for (const lz of [hl, -hl]) for (const lx of [hw, -hw]) {
    const wx = x + lz * sy + lx * cy, wz = z + lz * cy - lx * sy, b = typeof y0 === 'number' ? y0 : y0[k];
    const t = heightAt(w, wx, wz);
    let g = groundAt(w, wx, wz, b + 0.2);
    if (g < -50 || (t > g && t <= b + 0.9)) g = Math.max(g, t);
    out[k++] = g;
  }
  return out;
}
function settleOn(w, v, snap) {
  const h = wheelGround(w, v, v.x, v.z, v.yaw, snap ? heightAt(w, v.x, v.z) + 0.4 : v.wh || v.y);
  const D = VEH[v.type];
  v.wh = h.slice();
  v.y = (h[0] + h[1] + h[2] + h[3]) / 4;
  v.pitch = Math.atan2((h[0] + h[1]) / 2 - (h[2] + h[3]) / 2, D.wb);
  v.roll = Math.atan2((h[0] + h[2]) / 2 - (h[1] + h[3]) / 2, D.tr);
}

// 車が置ける所か（地面が平ら・物にめり込まない・ほかの車・人と離れている）
export function vehFits(S, w, type, x, z, yaw, o = {}) {
  const D = VEH[type];
  if (x < 4 || z < 4 || x > w.sx - 4 || z > w.sz - 4) return false;
  const v = { type, x, z, yaw, y: 0 };
  const h = wheelGround(w, v, x, z, yaw, heightAt(w, x, z) + 0.3);
  const lo = Math.min(...h), hi = Math.max(...h);
  if (!(lo > -50) || hi - lo > 0.6) return false;
  const y = (h[0] + h[1] + h[2] + h[3]) / 4, fx = Math.sin(yaw), fz = Math.cos(yaw);
  for (const [cz, r] of D.circ) {
    pushOut(w, x + fx * cz, z + fz * cz, y + 0.2, y + D.H + 0.1, r + 0.15, _po);
    if (_po[2]) return false;
  }
  for (const u of S.veh || []) if (u !== o.skip && Math.hypot(u.x - x, u.z - z) < (D.L + VEH[u.type].L) / 2 + 1.2) return false;
  if (o.people !== false) for (const a of S.actors || []) if (a.alive && !a.veh && Math.hypot(a.x - x, a.z - z) < D.L / 2 + 1.2 && Math.abs(a.y - y) < 3) return false;
  return true;
}
// 本陣の車の置き場（k 番目）: 本陣のそばの道の路肩（道に沿って、戦場の向き）。道がなければ本陣のまわり
const inField = (S, x, z) => { const R = S.m.rect; return !R || (x > R[0] + 6 && x < R[2] - 6 && z > R[1] + 6 && z < R[3] - 6); };
// 地図に決めてある置き場（戦場の外の物は使わない。64 人は 4 つ・128 人は 5 つ）。地図に置き場がなければ、道の路肩から探す
function motorAt(S, w, t, k, type) {
  const [hx, hz] = S.m.hq[t], mp = (w.motor || []).find(q => Math.hypot(q.hq[0] - hx, q.hq[1] - hz) < 1);
  if (!mp) return vehHome(S, w, t, k, type);
  const p = (VEH[type].small ? mp.small : mp.spots)[k]; return p && inField(S, p.x, p.z) ? p : null;
}
export function vehHome(S, w, t, k, type) {
  const [hx, hz] = S.m.hq[t], [ex, ez] = S.m.hq[1 - t];
  const inRect = (x, z) => inField(S, x, z);
  // 本陣に近い道の区間
  let best = null;
  for (const L of w.roads || []) for (let i = 0; i + 1 < L.length; i++) {
    const [ax, az] = L[i], [bx, bz] = L[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const u = clamp(((hx - ax) * dx + (hz - az) * dz) / l2, 0, 1), px = ax + dx * u, pz = az + dz * u, d = Math.hypot(hx - px, hz - pz);
    if (d < 30 && (!best || d < best.d)) best = { d, px, pz, ux: dx / Math.sqrt(l2), uz: dz / Math.sqrt(l2) };
  }
  // マップに車の置き場があれば、そこ（本陣の後ろの道の上）
  const mp = (w.motor || []).find(q => Math.hypot(q.hq[0] - hx, q.hq[1] - hz) < 1);
  const L = mp && (VEH[type].small ? mp.small : mp.spots);
  if (L && L[k] && inRect(L[k].x, L[k].z) && vehFits(S, w, type, L[k].x, L[k].z, L[k].yaw, { people: false })) return L[k];
  const found = [];
  const tryAt = (x, z, yaw) => { if (!inRect(x, z) || !vehFits(S, w, type, x, z, yaw)) return false; for (const f of found) if (Math.hypot(f.x - x, f.z - z) < 6.5) return false; found.push({ x, z, yaw }); return true; };
  if (best) {
    // 戦場の向き（道の向きのうち、敵の本陣に近づく方）
    let ux = best.ux, uz = best.uz; if (ux * (ex - hx) + uz * (ez - hz) < 0) { ux = -ux; uz = -uz; }
    const yaw = Math.atan2(ux, uz), nx = -uz, nz = ux;
    for (let s = 0; s < 14 && found.length <= k; s++) for (const side of [1, -1]) for (const dd of [6.2, 7.4]) {
      if (found.length > k) break;
      // 本陣の後ろ（戦場と反対）から並べる: 出る人と重ならない 16m 先から
      const along = -16 - s * 7;
      tryAt(best.px + ux * along + nx * dd * side, best.pz + uz * along + nz * dd * side, yaw);
    }
    for (let s = 0; s < 14 && found.length <= k; s++) for (const side of [1, -1]) {
      if (found.length > k) break;
      tryAt(best.px + ux * (16 + s * 7) + nx * 6.6 * side, best.pz + uz * (16 + s * 7) + nz * 6.6 * side, yaw);
    }
  }
  for (let ring = 0; ring < 12 && found.length <= k; ring++) {
    const r = 18 + ring * 5, n = 10 + ring * 2;
    for (let i = 0; i < n && found.length <= k; i++) { const a = (i / n) * Math.PI * 2; tryAt(hx + Math.cos(a) * r, hz + Math.sin(a) * r, Math.atan2(ex - hx, ez - hz)); }
  }
  return found[k] || null;
}
// 試合の始め: 本陣ごとに車を置く（大きさで台数）。車は道の上、バギーは路肩
//  小: 車 1・バギー 1 / 中: 車 1・機関銃の車 1・バギー 2 / 大: 車 2・機関銃の車 1・バギー 2
//  装甲車（12-04 第 3 段）: 中・大に 1 台。戦車: 中・大に 1 台
// 本陣に置いた車の保護（base.js）: 本陣の区域を出るまで、敵に壊されない・窓も割られない・奪われない・押されない（その間は攻撃もできない）。一度終わると戻らない。
//  自分でぶつけた・落ちた・水に入った傷は、今までどおり入る
const OWN_HIT = new Set(['crash', 'land', 'drown']);
const guardVeh = (S, v) => { v.prot = ownBase(S, v.team, v.x, v.z) ? 1 : 0; return v; };
const shielded = (S, v, by, ev) => { if (!v.prot) return false; const k = S.byId[by]; if (ev && k && k.team !== v.team && !(S.t - (v._protT ?? -99) < 6)) { v._protT = S.t; ev.push({ e: 'prot', v: v.id, by }); } return true; };
export const VEH_LIST = { small: [['car', 1], ['quad', 1]], medium: [['car', 1], ['armed', 1], ['apc', 1], ['tank', 1], ['quad', 2]], large: [['car', 2], ['armed', 1], ['apc', 1], ['tank', 1], ['quad', 2]] };
const TYPE_OF = { car: (t) => VEH_OF_TEAM[t], armed: (t) => ARMED_OF_TEAM[t], apc: (t) => APC_OF_TEAM[t], tank: (t) => TANK_OF_TEAM[t], quad: () => 'quad' };
export const kindOf = (v) => { const D = VEH[v.type]; return D.tank ? 'tank' : D.apc ? 'apc' : D.small ? 'quad' : D.armed ? 'armed' : 'car'; };
// 試合の始め: 乗り物はまだどこにもない。大きさと側ごとの枠だけを作る（garage.js）
export function spawnVehicles(S, w) {
  S.veh = []; S.vehN = 0;
  const list = VEH_LIST[S.m.size] || VEH_LIST.small;
  S.m.gar = [0, 1].map(t => { let kc = 0, kq = 0; const L = []; for (const [k, n] of list) for (let i = 0; i < n; i++) L.push(newSlot(S, k, TYPE_OF[k](t), k === 'quad' ? kq++ : kc++)); return L; });
}
// 枠 g の車を出す所: その枠の置き場、ふさがっていれば同じ大きさのほかの置き場。人の立っていない所が先
const HOMES = { quad: 2, car: 5 };
export function slotSpot(S, w, t, g) {
  const n = g.k === 'quad' ? HOMES.quad : HOMES.car, L = [g.p]; for (let k = 0; k < n; k++) if (k !== g.p) L.push(k);
  for (const people of [true, false]) for (const k of L) { const h = motorAt(S, w, t, k, g.type); if (h && vehFits(S, w, g.type, h.x, h.z, h.yaw, { people })) return h; }
  return null;
}
// 種類 k の車を、本陣の置き場に出す（id: 出る人。押さえている枠が先）。枠がない・置き場が全部ふさがっている時は null
export function takeVeh(S, w, t, k, ev, id = null) {
  const g = freeSlot(S, t, k, id), h = g && slotSpot(S, w, t, g); if (!h) return null;
  const v = guardVeh(S, makeVehicle(S, g.type, t, h.x, h.z, h.yaw, w));
  g.v = v.id; g.by = null; g.owe = null;
  if (ev) ev.push({ e: 'vehSpawn', v: v.id, k, team: t, by: id, x: v.x, y: v.y, z: v.z });
  return v;
}

// ---- 車の上に立つ（12-04 03:40「乗り物にも乗り越えボタンやジャンプボタンで乗れるように」）
//  車の上面: 当たりの箱（hull）の上の面。人の足の高さ y から段差（0.36m）までの、いちばん高い面。VT.v にその車
export const VT = { v: null };
const _tl = [0, 0, 0], _tw = [0, 0, 0];
// 車の近くの升（8m）の表（毎ステップ作り直す）。人ごとの車の当たりは、この升に入っている時だけ調べる（重さ対策）
const VG = 8, vgKey = (x, z) => Math.floor(x / VG) * 8192 + Math.floor(z / VG);
export function vehGrid(S) {
  const g = S._vg || (S._vg = new Set()); g.clear();
  for (const v of S.veh || []) { const R = VEH[v.type].L / 2 + 2; for (let x = v.x - R; x <= v.x + R + VG; x += VG) for (let z = v.z - R; z <= v.z + R + VG; z += VG) g.add(vgKey(Math.min(x, v.x + R), Math.min(z, v.z + R))); }
}
export const nearVeh = (S, x, z) => !!(S._vg && S._vg.size && S._vg.has(vgKey(x, z)));
export function vehTopAt(S, x, z, y, r = 0) {
  let best = -Infinity; VT.v = null;
  if (!S.veh || !nearVeh(S, x, z)) return best;
  for (const v of S.veh) {
    const D = VEH[v.type];
    if (Math.abs(x - v.x) > D.L / 2 + 1 || Math.abs(z - v.z) > D.L / 2 + 1) continue;
    toLocal(v, x, v.y, z, _tl);
    for (const b of D.hull) {
      if (_tl[0] < b[0] - r || _tl[0] > b[3] + r || _tl[2] < b[2] - r || _tl[2] > b[5] + r) continue;
      vehToWorld(v, Math.max(b[0], Math.min(b[3], _tl[0])), b[4], Math.max(b[2], Math.min(b[5], _tl[2])), _tw);
      if (_tw[1] <= y + 0.38 && _tw[1] > best) { best = _tw[1]; VT.v = v; }
    }
  }
  return best;
}
// 車の上に置いた物（弾薬箱・地雷・クレイモア。12-04 15:23「弾薬箱とかも乗り物の上に設置できるように」）:
//  置く所（o.x, o.z）に、置く人の足もとから 1.2m 上までの車の上面があれば、その上に置き、車といっしょに動く（向きも）。
//  車の上に立って、車の外へ置いた物は下の地面へ落とす（o.fall。rideDeps が次のステップで地面の高さにする）
export function vehPlace(S, o, a) {
  const top = vehTopAt(S, o.x, o.z, a.y + 1.2, 0.1);
  if (top > -Infinity && VT.v && top >= (o.y ?? a.y) - 0.45) {
    const v = VT.v; o.y = top; o.onVeh = v.id; o.lp = toLocal(v, o.x, o.y, o.z, [0, 0, 0]); o.lyaw = (o.yaw || 0) - v.yaw; return true;
  }
  if (a.onVeh != null) o.fall = true;
  return false;
}
const _rp = [0, 0, 0];
export function rideDeps(S, w) {
  for (const L of [S.ammo, S.mines]) if (L) for (const o of L) {
    if (o.fall) { o.fall = false; const g = groundAt(w, o.x, o.z, o.y); o.y = g > -50 ? g : heightAt(w, o.x, o.z); continue; }
    if (o.onVeh == null) continue;
    const v = vehById(S, o.onVeh);
    // 車が消えた（出直し・置き去り）: その場の地面へ落ちる。壊れた車の残骸の上ならそのまま
    if (!v) { o.onVeh = null; const g = groundAt(w, o.x, o.z, o.y); o.y = g > -50 ? g : heightAt(w, o.x, o.z); continue; }
    vehToWorld(v, o.lp[0], o.lp[1], o.lp[2], _rp); o.x = _rp[0]; o.y = _rp[1]; o.z = _rp[2]; o.yaw = v.yaw + (o.lyaw || 0);
  }
}
// 人の体（円 r・高さ y0〜y1）が車の当たりの箱に入っているか。入っていれば押し出す向き（世界）を out に入れて true
//  （乗り越えの見通し・車の上を歩く時の壁）。足もとの段差（0.36m）より低い箱は見ない
export function vehPush(S, x, z, y0, y1, r, out) {
  out[0] = 0; out[1] = 0; out[2] = 0;
  if (!S.veh || !nearVeh(S, x, z)) return false;
  let px = x, pz = z, hit = 0;
  for (const v of S.veh) {
    const D = VEH[v.type];
    if (Math.abs(px - v.x) > D.L / 2 + r + 0.5 || Math.abs(pz - v.z) > D.L / 2 + r + 0.5) continue;
    for (const b of D.hull) {
      // 箱の上下（世界。傾きは小さいので真ん中の高さで見る）
      vehToWorld(v, (b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2, _tw); const by0 = _tw[1];
      vehToWorld(v, (b[0] + b[3]) / 2, b[4], (b[2] + b[5]) / 2, _tw); const by1 = _tw[1];
      if (by1 <= y0 + 0.36 || by0 >= y1) continue;
      toLocal(v, px, v.y, pz, _tl);
      const cx = Math.max(b[0], Math.min(b[3], _tl[0])), cz = Math.max(b[2], Math.min(b[5], _tl[2]));
      let dx = _tl[0] - cx, dz = _tl[2] - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      let lx, lz;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; lx = dx * k; lz = dz * k; }
      else {
        // 中: いちばん近い辺から外へ
        const e = [_tl[0] - b[0], b[3] - _tl[0], _tl[2] - b[2], b[5] - _tl[2]], m = Math.min(...e);
        lx = m === e[0] ? -(e[0] + r) : m === e[1] ? e[1] + r : 0; lz = m === e[2] ? -(e[2] + r) : m === e[3] ? e[3] + r : 0;
      }
      // ローカル（+x 左・+z 前）→ 世界
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      px += fz * lx + fx * lz; pz += -fx * lx + fz * lz; hit = 1;
    }
  }
  out[0] = px - x; out[1] = pz - z; out[2] = hit;
  return !!hit;
}

// ---- 乗る・降りる・席を替える
// 乗れる車: 2.2m 以内（車体の四角からの距離）・同じ側か、だれも乗っていない敵の車（奪う。12-04 03:50「鹵獲」）・壊れていない・ゆっくり（4m/s まで）
const canBoard = (v, a) => v.team === a.team || (!v.prot && v.seats.every(q => q == null));
export function vehNear(S, a, maxD = 2.2) {
  if (!S.veh || !a || !a.alive || a.down || a.veh) return null;
  let best = null, bd = maxD;
  for (const v of S.veh) {
    if (v.dead || !canBoard(v, a) || Math.abs(v.spd) > 4 || Math.abs(a.y - v.y) > 2.2) continue;
    const D = VEH[v.type];
    toLocal(v, a.x, v.y, a.z, _l0);
    const ex = Math.max(0, Math.abs(_l0[0]) - D.W / 2), ez = Math.max(0, Math.abs(_l0[2]) - D.L / 2), d = Math.hypot(ex, ez);
    if (d < bd && v.seats.some(s => s == null)) { bd = d; best = v; }
  }
  return best;
}
function resetRidePose(a) {
  a.st = a.stance = a.lean = a.ads = 0;
  a.adsOn = false;
  if (a._inp) a._inp={...a._inp,stance:0,lean:0,ads:false,breath:false};
}
export function vehEnter(S, w, a, ev, o = {}) {
  const v = o.id != null ? vehById(S, o.id) : vehNear(S, a);
  if (!v || v.dead || !canBoard(v, a) || a.veh || !a.alive || a.down || a.drag != null) return false;
  // 指定席が埋まっても別の席へは移さない。所属変更より先に再検査する。
  if (o.direct && (!Number.isInteger(o.seat) || o.seat < 0 || o.seat >= v.seats.length ||
      v.seats[o.seat] != null || gapToHull(v,a) > 2.2 || Math.abs(v.spd) > 4 ||
      Math.abs(a.y-v.y)>2.2 || !los(w,a.x,a.y+1,a.z,v.x,v.y+1,v.z))) return false;
  // 空の敵の車に乗った: その車はこちらの物。元の側の枠は、奪われた時から待ち時間に入る（garage.js）
  if (v.team !== a.team) { v.team = a.team; slotMove(S, v, a.team, VEH[v.type].respawn, kindOf); ev.push({ e: 'vehCapture', v: v.id, id: a.id, team: a.team, x: v.x, y: v.y, z: v.z }); }
  const D = VEH[v.type];
  // 車を名指しした時も、近く（車体から 2.6m）・ゆっくり（4m/s まで）でなければ乗れない（出撃の画面から乗って出る時は別）
  if (o.id != null && !o.spawn) { toLocal(v, a.x, v.y, a.z, _l0); const ex = Math.max(0, Math.abs(_l0[0]) - D.W / 2), ez = Math.max(0, Math.abs(_l0[2]) - D.L / 2); if (Math.hypot(ex, ez) > 2.6 || Math.abs(v.spd) > 4 || Math.abs(a.y - v.y) > 2.2) return false; }
  let seat = o.seat != null && v.seats[o.seat] == null ? o.seat : -1;
  if (seat < 0 && v.seats[0] == null) seat = 0;
  // 出撃して乗る: 運転 → 銃座・砲手 → 空いた最初の席
  if (seat < 0 && o.spawn) { seat = D.seats.findIndex((s, i) => s.gun && v.seats[i] == null); if (seat < 0) seat = v.seats.findIndex(q => q == null); }
  if (seat < 0) {
    // 空いている席のうち、乗る口がいちばん近い席
    let bd = 1e9; toLocal(v, a.x, v.y, a.z, _l0);
    D.seats.forEach((s, i) => { if (v.seats[i] != null) return; const d = Math.hypot(_l0[0] - s.door[0], _l0[2] - s.door[1]); if (d < bd) { bd = d; seat = i; } });
  }
  if (seat < 0) return false;
  v.seats[seat] = a.id; v.used = true;
  a.veh = { id: v.id, seat };
  resetRidePose(a);
  a.act = null; a.sprint = false; a.lean = 0; a.adsOn = false; a.ads = 0; a.peek = null;
  if (a.ws && (a.ws.st === 'reload' || a.ws.st === 'consol')) { /* 撃てない席でも、弾込めは続ける */ }
  placeSeat(S, v, seat, a, null, 0);
  ev.push({ e: 'vehIn', id: a.id, v: v.id, seat, x: a.x, y: a.y + 1, z: a.z });
  return true;
}
// 降りる所: その席の口 → ほかの口 → 屋根の横。立てる所がなければ降りない
export function vehExit(S, w, a, ev, o = {}) {
  const v = a.veh ? vehById(S, a.veh.id) : null;
  if (!v) { a.veh = null; return false; }
  const D = VEH[v.type], s0 = a.veh.seat;
  const order = [s0, ...D.seats.map((_, i) => i).filter(i => i !== s0)];
  let spot = null;
  for (const i of order) {
    const d = D.seats[i].door;
    for (const k of [1, 1.35]) {
      const p = vehToWorld(v, d[0] * k, 0, d[1], _l1), gy = heightAt(w, p[0], p[2]);
      const y = groundAt(w, p[0], p[2], Math.max(gy, v.y) + 0.6);
      if (!(y > -50)) continue;
      pushOut(w, p[0], p[2], y + 0.3, y + 1.8, 0.36, _po);
      if (_po[2] || hitsVeh(S, p[0], p[2], 0.4)) continue;
      if (o.safe) {
        if (Math.abs(d[0]*k)<D.W/2+.4 || Math.abs(y-v.y)>1 || (w.waterAt?.(p[0],p[2]) ?? -100)>y+.25 ||
            exposed(S,w,v,p[0],y,p[2]) || S.actors.some(b=>b.alive && !b.veh && Math.hypot(b.x-p[0],b.z-p[2])<.8)) continue;
      }
      spot = { x: p[0], y, z: p[2] }; break;
    }
    if (spot) break;
  }
  if (!spot && !o.force) return false;
  if (!spot) { const p = vehToWorld(v, 0, D.H + 0.05, 0, _l1); spot = { x: p[0], y: p[1], z: p[2] }; }
  v.seats[s0] = null;
  a.veh = null; a.seatK = 0; a.mountW = null; a.vHide = false;
  a.x = spot.x; a.y = spot.y; a.z = spot.z; a.yaw = v.yaw + D.seats[s0].yaw;
  // 走っている車から降りる（12-04 12:30）: 車の速さのまま地面へ出て、滑って止まる。7m/s（25km/h）より速いと体を打つ（推測。
  //  12m/s で 20・16m/s で 65・20m/s で 135。硬さを残す: 12-04 15:11「ミリタリシミュレーターチックな硬さも残したい」）。姿勢は立ちに戻す
  const sp = Math.hypot(...velOf(v)), [vx0, vz0] = velOf(v);
  a.vx = vx0 * 0.8; a.vz = vz0 * 0.8; a.vy = 0; a.ground = true;
  resetRidePose(a);
  ev.push({ e: 'vehOut', id: a.id, v: v.id, seat: s0, x: a.x, y: a.y + 1, z: a.z, k: sp });
  if (sp > 7 && a.alive) pvpDamage(S, a, Math.round((sp - 7) * (sp - 7) * 0.8), null, 'leg', 0, 0, ev, 'fall');
  return true;
}
export function vehSeat(S, a, ev, seat, swap) {
  const v = a.veh ? vehById(S, a.veh.id) : null;
  if (!v) return false;
  const n = v.seats.length, s0 = a.veh.seat;
  if (seat != null && (!Number.isInteger(seat) || seat < 0 || seat >= n)) return false;
  if (swap) {
    if (swap.v !== v.id || swap.from !== s0 || swap.other !== v.seats[seat] || !canSwapSeat(S, v, a, seat)) return false;
    v.swap = { id: a.id, from: s0, other: swap.other, seat };
    return true;
  }
  let to = seat != null && seat !== s0 && v.seats[seat] == null ? seat : -1;
  if (to < 0 && seat == null) for (let k = 1; k < n; k++) { const i = (s0 + k) % n; if (v.seats[i] == null) { to = i; break; } }
  if (to < 0) return false;
  v.seats[s0] = null; v.seats[to] = a.id; a.veh.seat = to;
  placeSeat(S, v, to, a, null, 0);
  ev.push({ e: 'vehSeat', id: a.id, v: v.id, seat: to });
  return true;
}
// 車の中の人の位置・向き（車が動いたあと毎ステップ）
const _sp = [0, 0, 0];
function placeSeat(S, v, i, a, inp, dt) {
  const s = VEH[v.type].seats[i];
  vehToWorld(v, s.x, s.y, s.z, _sp);
  a.x = _sp[0]; a.y = _sp[1]; a.z = _sp[2];
  a.vHide = !!s.inside; // 装甲の中の席: 描かない（render/actors.js）
  a.vSteer = s.drive ? v.steer || 0 : 0; // 運転する人の手がハンドルといっしょに回る（pose.js）
  // 右足: アクセル（+）・ブレーキ（-）を踏む強さ。進んでいる向きと逆に入れたらブレーキ、止まっている時はアクセル（後ろへ）
  const g = s.drive ? v.thr || 0 : 0, sp = v.spd || 0;
  a.vThr = Math.abs(sp) < 0.3 ? Math.abs(g) : g * Math.sign(sp);
  const base = v.yaw + s.yaw;
  if (s.fire && inp && Number.isFinite(inp.yaw)) {
    // 荷台: 席の向きから左右 arc まで向ける
    let d = Math.atan2(Math.sin(inp.yaw - base), Math.cos(inp.yaw - base));
    d = clamp(d, -s.arc, s.arc);
    a.yaw = base + d; a.pitch = clamp(inp.pitch || 0, -0.9, 1.1);
  } else if (s.gun) { a.yaw = v.yaw + (v.tYaw || 0); a.pitch = v.tPitch || 0; }
  // 戦車の車長: 覗き窓からぐるっと見渡す（見ている向きで印をつける）
  else if (s.cmdr && inp && Number.isFinite(inp.yaw)) { a.yaw = inp.yaw; a.pitch = clamp(inp.pitch || 0, -0.5, 0.6); }
  else if (!s.fire) { a.yaw = base; a.pitch = s.drive ? 0 : clamp((inp && inp.pitch) || 0, -0.5, 0.5); }
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  a.vx = fx * v.spd + fz * (v.lat || 0); a.vz = fz * v.spd - fx * (v.lat || 0); a.vy = 0; a.mvx = 0; a.mvz = 0;
  a.st = 0; a.stance = 0; a.lean = 0; a.sprint = false; a.ground = true; a.air = false; a.vault = null; a.spd = 0;
  a.seatK = seatCode(s);
  a.mountW = s.gun ? VEH[v.type].turret.gun : s.cmdr && VEH[v.type].cmg ? VEH[v.type].cmg.gun : null;
}
export function hitsVeh(S, x, z, r) {
  for (const v of S.veh || []) {
    const D = VEH[v.type];
    toLocal(v, x, v.y, z, _l0);
    if (Math.abs(_l0[0]) < D.W / 2 + r && Math.abs(_l0[2]) < D.L / 2 + r) return true;
  }
  return false;
}

// ---- 毎ステップ
// 放置: だれも乗っていない車。本陣の円の中では BASE_IDLE 秒で消えて枠へ戻る（待ち時間は、傷んだ分だけ。傷がなければすぐ選べる）。
//  外では ABANDON_T 秒で消え、枠はそこから待ち時間（近く 60m にだれかいる間は残るが、IDLE_MAX 秒まで）。工兵が直している間は数えない
export const ABANDON_T = 90, BASE_IDLE = 30, IDLE_MAX = 180;
// 車外の交代。長押し開始時に車と相手を固定する。走り去った車に遠隔で乗せない。
export function gapToHull(v, a) {
  const D = VEH[v.type], p = toLocal(v, a.x, v.y, a.z, _l0);
  return Math.hypot(Math.max(0, Math.abs(p[0]) - D.W / 2), Math.max(0, Math.abs(p[2]) - D.L / 2));
}
function outsidePair(S, v, a, i) {
  const b = S.byId[v.seats[i]], d = S.byId[v.seats[0]];
  return !v.dead && a?.alive && !a.down && a.pid != null && !a.veh && a.drag == null &&
    a.team === v.team && b?.alive && b.ai && b.pid == null && b.team === a.team && !b.down &&
    b.veh?.id === v.id && b.veh.seat === i &&
    ((d?.ai && d.pid == null && d.team === a.team) || Math.hypot(v.spd,v.lat || 0) <= .5);
}
export function outsideCar(S, a) {
  if (!a?.alive || a.veh || a.down || a.drag != null) return null;
  let best = null, dist = 2.2;
  for (const v of S.veh || []) {
    if (v.swap?.outside && v.swap.id === a.id) return v;
    if (v.dead || v.team !== a.team || v.swap || Math.abs(v.y - a.y) > 2.2 ||
        Math.abs(v.x - a.x) > 8 || Math.abs(v.z - a.z) > 8 || a.rideAfter > S.t) continue;
    const d = gapToHull(v, a);
    if (d < dist && v.seats.some((id,i) => id != null && outsidePair(S,v,a,i))) { best = v; dist = d; }
  }
  return best;
}
export function callSeat(S, w, a, ac) {
  const v = vehById(S, ac.v), i = ac.seat;
  if (!v || v.swap || a.rideAfter > S.t || !Number.isInteger(i) || !outsidePair(S,v,a,i) ||
      v.seats[i] !== ac.other || S.veh.some(c => c.swap?.id === a.id)) return false;
  if (ac.start) {
    if (outsideCar(S,a) !== v || !los(w,a.x,a.y+1,a.z,v.x,v.y+1,v.z)) return false;
    a.rideHold = { v:v.id, i, other:ac.other, t:S.t };
    return true;
  }
  const h = a.rideHold;
  a.rideHold = null;
  if (!h || h.v !== v.id || h.i !== i || h.other !== ac.other || (S.t-h.t)*S.dt > 2 ||
      gapToHull(v,a) > 24) return false;
  v.swap = { outside:true, id:a.id, other:ac.other, seat:i, driver:v.seats[0], t:S.t };
  a.rideAfter = S.t + Math.ceil(30/S.dt);
  return true;
}

// 橋と交差点には車体の端も掛けない。道路の折れ曲がりと交差を分ける。
function obstructs(w,x,z,r) {
  if (w.bridges?.some(b => x >= b.x0-r && x <= b.x1+r && z >= b.z0-r && z <= b.z1+r)) return true;
  if (w.ramps.some(b => b.kind === 'bridge' && !b.dead && x >= b.x0-r && x <= b.x1+r && z >= b.z0-r && z <= b.z1+r)) return true;
  let roads = 0;
  for (const L of w.roads || []) for (let i=1;i<L.length;i++) {
    const [ax,az] = L[i-1], dx=L[i][0]-ax, dz=L[i][1]-az;
    const t=clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz || 1),0,1);
    if (Math.hypot(x-ax-dx*t,z-az-dz*t) <= 4+r) {
      if (++roads > 1) return true;
      break;
    }
  }
  return false;
}
function exposed(S,w,v,x,y,z) {
  for (const b of S.actors) {
    if (b.team === v.team || !b.alive || b.down || b.isDrone) continue;
    const dx=x-b.x, dz=z-b.z, d=Math.hypot(dx,dz);
    if (d>450 || (d>15 && dx*Math.sin(b.yaw)+dz*Math.cos(b.yaw)<d*.94 && b.ai?.tgt!==v.seats[0])) continue;
    if (los(w,b.x,b.y+(b.veh ? 1 : b.st>1.5 ? .35 : b.st>.5 ? 1 : 1.55),b.z,x,y+1,z)) return true;
  }
  return false;
}
export function safePickup(S,w,v) {
  if (v.float || v.wd>.25 || Math.abs(v.pitch)>.35 || Math.abs(v.roll)>.35 ||
      (S.t-(v.hitT ?? -1e9))*S.dt < 3) return false;
  const D=VEH[v.type], dist=v.spd*Math.abs(v.spd)/(2*Math.max(1,D.brk+Math.sign(v.spd)*G*Math.sin(v.pitch)));
  const steps=Math.max(1,Math.ceil(Math.abs(dist)/3));
  for (let i=0;i<=steps;i++) {
    const x=v.x+Math.sin(v.yaw)*dist*i/steps, z=v.z+Math.cos(v.yaw)*dist*i/steps;
    if (obstructs(w,x,z,D.L/2) || exposed(S,w,v,x,v.y,z)) return false;
    if (!dist) break;
  }
  return true;
}
function preparePickup(S,w,v,q) {
  const a=S.byId[q.id], d=S.byId[q.driver];
  if (!outsidePair(S,v,a,q.seat) || v.seats[q.seat]!==q.other || v.seats[0]!==q.driver ||
      (S.t-(q.stop ?? q.t))*S.dt>=10 || gapToHull(v,a)>60) { v.swap=null; return; }
  // 要求のある車だけ調べる。危険が戻れば発進を妨げない。
  if (q.next == null || S.t>=q.next || (S.t-v.hitT)*S.dt<.1) {
    q.safe=safePickup(S,w,v);
    q.next=S.t+Math.ceil(.1/S.dt);
    if (!q.safe && q.stop!=null) { v.swap=null; return; }
  }
  q.brake=!!(q.safe && d?.ai && d.pid==null);
}
function finishPickup(S,w,v,q,ev) {
  const a=S.byId[q.id], b=S.byId[q.other];
  if (!q.safe || v.vy || Math.abs(v.spin||0)>.01 || Math.hypot(v.spd,v.lat||0)>(q.brake ? .01 : .5)) return;
  if (!outsidePair(S,v,a,q.seat) || v.seats[q.seat]!==q.other || v.seats[0]!==q.driver) { v.swap=null; return; }
  if (q.stop==null || gapToHull(v,a)<=2.2) {
    if (!safePickup(S,w,v)) { v.swap=null; return; }
    q.stop ??= S.t;
  }
  if (gapToHull(v,a)>2.2 || Math.abs(a.y-v.y)>2.2 || !los(w,a.x,a.y+1,a.z,v.x,v.y+1,v.z)) return;
  const free=v.seats.findIndex((id,i)=>i>0 && id==null);
  v.swap=null;
  if (free>0) {
    if (!vehSeat(S,b,ev,free)) return;
    b.ai.swappedAt=S.t;
  } else {
    if (!vehExit(S,w,b,ev,{safe:true})) return;
    b.ai.vehOutT=S.t;
  }
  b.ai.drv=null; b.ai.vehStill=0;
  vehEnter(S,w,a,ev,{id:v.id,seat:q.seat});
  for (const p of [a,b]) p._inp={...p._inp,fire:false,ads:false,act:null};
}

// 受付と停車時の両方で、運転手・同乗者・所属をホストが確認する。
function swapPair(S, v, a, seat) {
  const b = S.byId[v.seats[seat]];
  return !v.dead && a?.alive && !a.down && a.pid != null && a.veh?.id === v.id &&
    v.seats[a.veh.seat] === a.id && v.team === a.team && !!b?.ai && b.pid == null &&
    b.alive && !b.down && b.team === a.team && b.veh?.id === v.id && b.veh.seat === seat;
}
export function canSwapSeat(S, v, a, seat) {
  return !v.swap && (a.veh ? swapPair(S, v, a, seat) : outsidePair(S,v,a,seat));
}
function validSwap(S, v, q) {
  return v.seats[q.from] === q.id && v.seats[q.seat] === q.other && swapPair(S, v, S.byId[q.id], q.seat);
}
function finishSwap(S, v, ev) {
  const q = v.swap;
  if (!validSwap(S, v, q)) { v.swap = null; return; }
  // 運転席をもらう時だけ、接地して横滑り・旋回も止まるまで待つ。
  if (q.seat === 0 && (v.vy || Math.hypot(v.spd, v.lat || 0) > .01 ||
      Math.abs(v.spin || 0) > .01 || Math.abs(v.steer) > .01)) return;
  const a = S.byId[q.id], b = S.byId[q.other];
  for (const [actor, seat] of [[a, q.seat], [b, q.from]]) {
    v.seats[seat] = actor.id;
    actor.veh = { id: v.id, seat };
    // 交換前の射撃を別の銃座に引き継がない。
    actor._inp = { ...actor._inp, fire: false, ads: false, act: null };
    ev.push({ e: 'vehSeat', id: actor.id, v: v.id, seat });
  }
  b.ai.drv = null; b.ai.vehStill = 0; b.ai.swappedAt = S.t;
  v.swap = null;
}

export function stepVehicles(S, w, dt, ev) {
  if (!S.veh) return;
  // 乗っている人の確かめ: 倒れた・死んだ・いなくなった人は降ろす（倒れた人は車の横に）
  for (const v of S.veh) for (let i = 0; i < v.seats.length; i++) {
    const id = v.seats[i]; if (id == null) continue;
    const a = S.byId[id];
    if (!a || !a.veh || a.veh.id !== v.id || a.veh.seat !== i) { v.seats[i] = null; continue; }
    if (!a.alive || a.down) {
      if (a.alive && a.down) vehExit(S, w, a, ev, { force: true }); else { v.seats[i] = null; a.veh = null; a.seatK = 0; a.mountW = null; }
    }
  }
  for (const a of S.actors) if (a.veh && !vehById(S, a.veh.id)) { a.veh = null; a.seatK = 0; a.mountW = null; }
  for (const v of S.veh) {
    const q = v.swap;
    if (q?.outside) preparePickup(S,w,v,q);
    else if (q && !validSwap(S, v, q)) v.swap = null;
    stepOne(S, w, v, dt, ev);
    if (v.prot && !ownBase(S, v.team, v.x, v.z)) v.prot = 0; // 本陣の区域を出た（戻っても戻らない）
    stillProt(S, v); // 乗ったまま動かない
    // 濡れの強さ（描く方の uWet）: 水から出て 10 秒は濡れたまま、そこから 80 秒で乾く
    v.wetK = v.wetT != null && v.wetH ? Math.max(0, Math.min(1, 1 - ((S.t - v.wetT) * S.dt - 10) / 80)) : 0;
  }
  vehGrid(S);
  // 車どうし
  for (let i = 0; i < S.veh.length; i++) for (let j = i + 1; j < S.veh.length; j++) bump(S, S.veh[i], S.veh[j], ev);
  // 人とぶつかる（はねる・押しのける）
  for (const v of S.veh) pushPeople(S, w, v, dt, ev);
  for (const v of S.veh) if (v.swap) {
    if (v.swap.outside) finishPickup(S,w,v,v.swap,ev);
    else finishSwap(S,v,ev);
  }
  // 乗っている人を席へ
  for (const v of S.veh) for (let i = 0; i < v.seats.length; i++) { const a = v.seats[i] != null ? S.byId[v.seats[i]] : null; if (a) placeSeat(S, v, i, a, a._inp, dt); }
  for (let i = S.veh.length - 1; i >= 0; i--) {
    const v = S.veh[i]; if (v.dead) continue;
    if (!v.seats.every(q => q == null)) { v.idleT = 0; continue; }
    if (!((S.t - (v.repT ?? -1e9)) * S.dt < 1)) v.idleT = (v.idleT || 0) + dt;
    const home = homeArea(S, v.team, v.x, v.z);
    if (v.idleT < (home ? BASE_IDLE : ABANDON_T)) continue;
    if (!home && v.idleT < IDLE_MAX && S.actors.some(a => a.alive && Math.hypot(a.x - v.x, a.z - v.z) < 60)) continue;
    S.veh.splice(i, 1);
    ev.push({ e: 'vehGone', v: v.id, k: home ? 'base' : 'left', x: v.x, y: v.y, z: v.z });
    slotLeave(S, v, VEH[v.type].respawn * (home ? 1 - v.hp / v.hp0 : 1), kindOf);
  }
  // 壊れた車の残骸は 25 秒で消える
  for (let i = S.veh.length - 1; i >= 0; i--) { const v = S.veh[i]; if (v.dead && v.deadT > 25) S.veh.splice(i, 1); }
}
function stepOne(S, w, v, dt, ev) {
  const D = VEH[v.type];
  // 壊れた車の残骸も、押されたら滑って止まる（壁を抜けない）。運転はできない
  if (v.dead) v.deadT += dt;
  const drv = !v.dead && v.seats[0] != null ? S.byId[v.seats[0]] : null, inp = drv && drv._inp;
  let thr = 0, st = 0;
  // スティックの横: 斜め前（45°）に倒せばハンドルはいっぱい（12-04 03:45「若干小回りきかなすぎる」: 前は斜めに倒すと 7 割しか切れなかった）
  if (inp) { thr = clamp(inp.mz || 0, -1, 1); st = clamp(inp.mx || 0, -1, 1); if (Math.abs(thr) < 0.15) thr = 0; st = Math.abs(st) < 0.1 ? 0 : Math.sign(st) * Math.min(1, (Math.abs(st) - 0.1) / 0.6); }
  if (v.swap?.outside ? v.swap.brake : v.swap?.seat === 0) { st = 0; thr = Math.abs(v.spd) > .45 ? -Math.sign(v.spd) : 0; }
  // 足回りが壊れた車（対戦車地雷。v.trk まで）: 履帯は動けない（その場で回ることもできない）・車輪は 3 割の速さまで
  const brk = v.trk != null && v.trk > S.t;
  if (brk && D.tracked) { thr = 0; st = 0; }
  else if (v.trk != null && !brk) { v.trk = null; ev.push({ e: 'vehTrk', v: v.id, k: 'fixed' }); }
  // ハンドル: 2.6/s で寄せる（離すと戻る）
  v.steer += clamp(st - v.steer, -2.6 * dt, 2.6 * dt);
  v.thr = thr;
  const s = v.spd, air = v.vy !== 0;
  let acc = 0;
  if (!air) {
    // 傷んだ車（体力 25% より下。推測）: 機関が傷み、最高の速さ 3/4・加速 7 割
    const sick = v.hp < v.hp0 * 0.25;
    // 水の中（12-11）: 深いほど水の抵抗で遅い（渡れる深さで 4 割）。浮いた水陸両用は水の上の速さ（2.8m/s ほど）
    const wf = v.wd > 0.12 ? (v.float ? AMPH[v.type].vmax / D.vmax : Math.max(0.25, 1 - 0.6 * v.wd / (FORD[v.type] || 0.8))) : 1;
    const vmx = D.vmax * (sick ? 0.75 : 1) * (brk ? 0.3 : 1) * wf, acx = D.acc * (sick ? 0.7 : 1) * (brk ? 0.5 : 1) * (v.float ? 0.35 : wf > 0.99 ? 1 : 0.7);
    if (thr > 0) acc = s < -0.3 ? D.brk * thr : acx * thr * Math.max(0, 1 - (s / vmx) ** 2);
    else if (thr < 0) acc = s > 0.3 ? D.brk * thr : D.acc * 0.7 * thr * Math.max(0, 1 - (s / D.vrev) ** 2);
    else acc = -Math.sign(s) * Math.min(Math.abs(s) / dt, drv ? 1.4 : 6);
    // 坂（止まっていてアクセルを踏んでいなければ、ブレーキで止まったまま）
    const hold = thr === 0 && Math.abs(s) < 0.6 && Math.abs(v.pitch) < 0.45;
    if (hold) { v.spd = 0; }
    else {
      acc -= G * Math.sin(v.pitch);
      acc -= 0.0022 * s * Math.abs(s);
      let ns = s + acc * dt;
      // ブレーキで向きが逆になるまでは行かない
      if ((thr > 0 && s < -0.3 && ns > 0) || (thr < 0 && s > 0.3 && ns < 0)) ns = 0;
      v.spd = ns;
    }
  }
  // 横すべりと回り（12-04 03:06「乗り物の物理演算、挙動は慎重かつ細かくこだわって」）:
  //  速さは前後（spd）と横（lat。左が +）を持つ。向きが変わると、今の速さ（世界の向き）を新しい向きで分け直し、
  //  横の分はタイヤ（履帯）の横の摩擦で消える（1 秒に grip m/s まで）。ゆっくり曲がる間は毎こま消えきり、向いた方へ進む（前と同じ）。
  //  限界を超えて曲がる・横から押される・宙にいる間は消しきれず、滑る。回り（spin）はぶつかった所が真ん中から外れると生まれ、タイヤで止まる
  // 浮いている（水陸両用）: 水は横にもよく流れる（横の摩擦は 2 割）
  const grip = air ? 0 : D.lat * (D.tracked ? 1.6 : 1) * (v.float ? 0.2 : 1);
  const ox = Math.sin(v.yaw), oz = Math.cos(v.yaw), Vx = ox * v.spd + oz * (v.lat || 0), Vz = oz * v.spd - ox * (v.lat || 0);
  let r = 0;
  // 履帯（戦車）: その場でも回れる。速いほど少し回りにくい。下がる時は向きが逆
  if (!air && D.tracked) { if (v.steer) r = v.steer * D.turn * (1 - 0.35 * Math.min(1, Math.abs(v.spd) / D.vmax)) * (v.spd < -0.5 ? -1 : 1); }
  // 車輪: 前の車輪の角度で回る。速い時は、横の摩擦の 1.08 倍の回りまで（限界でほんの少し流れる。12-04 12:52「スリップしたいような動きが目立つ」:
  //  前は 1.5 倍で、速い時にハンドルを切るといつも後ろが流れていた）
  else if (!air && Math.abs(v.spd) > 0.05) {
    r = v.spd * v.steer * Math.tan(D.steer) / D.wb;
    const rMax = D.lat * 1.08 / Math.max(1, Math.abs(v.spd)); r = clamp(r, -rMax, rMax);
  }
  v.yaw += (v.spin || 0) * dt - r * dt;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = fz, lz = -fx;
  v.spd = Vx * fx + Vz * fz; v.lat = Vx * lx + Vz * lz;
  v.lat -= Math.sign(v.lat) * Math.min(Math.abs(v.lat), grip * dt);
  if (v.spin) v.spin -= Math.sign(v.spin) * Math.min(Math.abs(v.spin), (air ? 0 : grip * 0.45 + 0.6) * dt);
  const x0 = v.x, z0 = v.z, wx = fx * v.spd + lx * v.lat, wz = fz * v.spd + lz * v.lat;
  let nx = x0 + wx * dt, nz = z0 + wz * dt;
  // 壁・木・高い段差（車体の下 0.55m までの物は乗り越える）
  //  ぶつかった所（いちばん深く押し戻された車体の円）と、押し戻された向き（物の面の外向き）・物の材質を覚える（下の衝撃で使う）
  let ct = null;
  const push = () => {
    PO_HITS.on = true; PO_HITS.ids.length = 0; PO_HITS.cyls.length = 0;
    for (let pass = 0; pass < 2; pass++) for (const [cz, r] of D.circ) {
      pushOut(w, nx + fx * cz, nz + fz * cz, v.y + 0.2, v.y + D.H, r, _po);
      if (_po[2]) { const dl = Math.hypot(_po[0], _po[1]); nx += _po[0]; nz += _po[1]; if (dl > 1e-5 && (!ct || dl > ct.d)) ct = { cz, r, d: dl, ux: _po[0] / dl, uz: _po[1] / dl }; }
    }
    PO_HITS.on = false;
    if (ct) { const b = PO_HITS.ids.length ? w.boxes[PO_HITS.ids[0]] : null; ct.mat = b ? b.mat : PO_HITS.cyls.length ? (w.cyls[PO_HITS.cyls[0]] && w.cyls[PO_HITS.cyls[0]].mat) ?? M.WOOD : M.CONCRETE; ct.kind = b ? b.kind : 'tree'; }
  };
  // ぶつかった物を倒す・壁を破る（重さ×速さで。倒れた物の分は押し戻さずに通り、少し遅くなる）。
  //  12-10 12:12・12-05 03:19「同時に複数のオブジェクトにぶつかった時に一つしか壊れない」「おなじ当たり方なのに破壊できたりできなかったりで
  //  つっかえたり弾かれたり」: 前は押し出しながら当たった物を集めていたので、1 つ目で押し戻された分だけ隣の物が候補から漏れ、次のこまには
  //  もう遅くなっていて壊れずに当たって跳ね返った。今は押し出す前に、進んだ先で車体の円に重なる物を全部集め、同じ勢いで全部を調べてから
  //  押し出す（壊れた物は押し戻さない）。失う速さは壊した物の分を足す（7 割まで）
  if (!air && w.boxes) {
    const hb = _hb || (_hb = { ids: [], cyls: [], cb: [], cc: [] }); hb.ids.length = 0; hb.cyls.length = 0; hb.cb.length = 0; hb.cc.length = 0;
    for (const [cz, r] of D.circ) {
      const n0 = hb.ids.length, m0 = hb.cyls.length, px = nx + fx * cz, pz = nz + fz * cz;
      probeHits(w, px, pz, v.y + 0.2, v.y + D.H, r + 0.03, hb.ids, hb.cyls);
      for (let i = n0; i < hb.ids.length; i++) hb.cb.push(px, pz);
      for (let i = m0; i < hb.cyls.length; i++) hb.cc.push(px, pz);
    }
    if (hb.ids.length || hb.cyls.length) {
      // ぶつかる強さは、物の面へ向かう速さ（正面から当てれば全部・こすっただけなら少し。こすった分も 4 分の 1 は効く）
      const sp = Math.hypot(wx, wz), M0 = massOf(v), sg = v.spd < -0.3 ? -1 : 1, hx = x0 + wx * dt + fx * D.L * 0.5 * sg, hz = z0 + wz * dt + fz * D.L * 0.5 * sg;
      const Pn = (ox, oz, px, pz) => { let ux = px - ox, uz = pz - oz; const l = Math.hypot(ux, uz); if (l < 1e-3) return M0 * sp; ux /= l; uz /= l; const vn = Math.max(0, -(wx * ux + wz * uz)), vt = Math.sqrt(Math.max(0, sp * sp - vn * vn)); return M0 * (vn + 0.25 * vt); };
      let lost = 0;
      for (let i = 0; i < hb.ids.length; i++) { const b = w.boxes[hb.ids[i]], px = hb.cb[i * 2], pz = hb.cb[i * 2 + 1]; if (!b) continue; const qx = Math.max(b.x0, Math.min(px, b.x1)), qz = Math.max(b.z0, Math.min(pz, b.z1)); lost += breakByVeh(S, w, v, b, Pn(qx, qz, px, pz), ev, hx, v.y + 0.9, hz) || 0; }
      for (let i = 0; i < hb.cyls.length; i++) { const c = w.cyls[hb.cyls[i]]; if (!c) continue; lost += breakCylByVeh(S, w, v, c, Pn(c.x, c.z, hb.cc[i * 2], hb.cc[i * 2 + 1]), ev, wx / (sp || 1), wz / (sp || 1)) || 0; }
      if (lost) { lost = Math.min(0.7, lost); v.spd *= 1 - lost; v.lat *= 1 - lost; }
    }
  }
  push();
  // 渡れる深さより深い所へは進めない（水陸両用のほか。車の前の端で見て、今より深くなるなら止まる。泥と水の抵抗で速さが消える）
  if (!AMPH[v.type] && w.waterAt) {
    const sg = v.spd < -0.3 ? -1 : 1, F = FORD[v.type] || 0.8;
    waterUnder(w, nx + fx * D.L * 0.5 * sg, nz + fz * D.L * 0.5 * sg, _wf, v.y); waterUnder(w, x0 + fx * D.L * 0.5 * sg, z0 + fz * D.L * 0.5 * sg, _wu, v.y);
    if (_wf[0] > F + 0.25 && _wf[0] > _wu[0] + 1e-3) { nx = x0; nz = z0; v.spd *= 0.2; v.lat *= 0.2; if ((S.t - (v._wbT ?? -1e9)) * S.dt > 0.5) { v._wbT = S.t; ev.push({ e: 'vehWater', v: v.id, k: 'stall', x: x0 + fx * D.L * 0.5 * sg, y: _wf[1], z: z0 + fz * D.L * 0.5 * sg, s: 2 }); } }
  }
  const wh0 = v.wh || [v.y, v.y, v.y, v.y];
  let h = wheelGround(w, v, nx, nz, v.yaw, wh0);
  // 車輪の下が 0.62m より急に高くなった（段・塀の根もと）: 進めない
  let wall = false; for (let k = 0; k < 4; k++) if (h[k] > wh0[k] + 0.62) wall = true;
  if (wall && !air) { nx = x0; nz = z0; h = wheelGround(w, v, nx, nz, v.yaw, wh0); hitWall(S, v, Math.hypot(v.spd, v.lat), ev); v.spd *= -0.15; v.lat *= -0.15; v.spin = (v.spin || 0) * 0.5; }
  v.wh = h.slice();
  // ぶつかった（12-11 00:15「乗り物オブジェクトにあったときに角度次第で弾かれてやや横滑りみたいになる。現実的な物理反応にして」）:
  //  前は押し戻された向きの速さを消して少し跳ね返すだけで、壁に沿う速さはそのまま（滑らない壁）・車の向きも変わらず、斜めに当てると
  //  横向きのまま壁ぞいへ流れた。今は当たった点（車体の角・横）での衝撃（剛体の 2 次元の衝突）:
  //   当たった点の速さ = 車の速さ + 回り × 点までの腕。面へ向かう分を、はね返り 0.12（車体がつぶれて受ける）で返す衝撃と、
  //   こする向きの摩擦（材質ごと: 鉄 0.35・コンクリート/れんが 0.55・木 0.5・土のう/土 0.7。衝撃 × 摩擦まで）。
  //   重さ（t）と回りにくさ（重さ ×（長さ²＋幅²）/12）で分ける → 角を斜めに当てると車は壁に沿う向きへ回り、こすった分だけ遅くなる。
  //   そのあとは横の速さをタイヤが消す（上の grip）。回りもタイヤで止まる
  if (ct) {
    const m = massOf(v), I = m * (D.L * D.L + D.W * D.W) / 12, om = (v.spin || 0) - r;
    const rx = fx * ct.cz - ct.ux * ct.r, rz = fz * ct.cz - ct.uz * ct.r; // 真ん中から当たった点へ
    const cvx = wx + om * rz, cvz = wz - om * rx, vn = cvx * ct.ux + cvz * ct.uz;
    if (vn < 0) {
      const mu = FRICTION(ct.mat), e = 0.12;
      const pn = rz * ct.ux - rx * ct.uz, kn = 1 / m + pn * pn / I, jn = -(1 + e) * vn / kn;
      let tx = cvx - vn * ct.ux, tz = cvz - vn * ct.uz; const vt = Math.hypot(tx, tz);
      let jt = 0;
      if (vt > 1e-3) { tx /= vt; tz /= vt; const pt = rz * tx - rx * tz, kt = 1 / m + pt * pt / I; jt = -Math.min(vt / kt, mu * jn); }
      const Jx = jn * ct.ux + jt * tx, Jz = jn * ct.uz + jt * tz;
      const nvx = wx + Jx / m, nvz = wz + Jz / m;
      v.spin = (v.spin || 0) + (rz * Jx - rx * Jz) / I;
      v.spd = nvx * fx + nvz * fz; v.lat = nvx * lx + nvz * lz;
      ct.tx = vt > 1e-3 ? tx : 0; ct.tz = vt > 1e-3 ? tz : 0;
      hitWall(S, v, -vn, ev, ct, nx + rx, nz + rz, vt);
    }
    // 壁に沿ってこすっている（面へ向かう速さはないが、こする速さがある）: 火花・ほこり（0.07 秒ごと）
    else { const cs = Math.hypot(cvx, cvz); if (cs > 3 && (S.t - (v._scT ?? -1e9)) * S.dt > 0.07) { v._scT = S.t; ev.push({ e: 'vehScrape', v: v.id, s: Math.round(cs * 10) / 10, mat: ct.mat, kind: ct.kind, x: nx + rx, y: v.y + 0.5, z: nz + rz, nx: ct.ux, nz: ct.uz, tx: Math.round(cvx / cs * 100) / 100, tz: Math.round(cvz / cs * 100) / 100 }); } }
  }
  v.x = nx; v.z = nz;
  // 高さと傾き
  let ty = (h[0] + h[1] + h[2] + h[3]) / 4;
  let tp = Math.atan2((h[0] + h[1]) / 2 - (h[2] + h[3]) / 2, D.wb), tr = Math.atan2((h[0] + h[2]) / 2 - (h[1] + h[3]) / 2, D.tr);
  // 水（12-11）: 車の真ん中の深さ v.wd（濡れ・しぶき・音）。水陸両用は浮く深さより深いと浮いて（水面 − 喫水）、ゆっくり揺れる。
  //  ほかの車は渡れる深さを大きく越えて水に浸かる（押された・落ちた）と 4 秒で機関に水が入って止まる（壊れる）
  waterUnder(w, nx, nz, _wu, v.y); v.wd = _wu[0]; v.wl = _wu[1];
  const AM = AMPH[v.type];
  v.float = !!(AM && v.wd > AM.draft && !v.dead);
  if (v.float) { ty = Math.max(ty, v.wl - AM.draft); tp = 0.02 * Math.sin(S.t * S.dt * 1.3 + v.id); tr = 0.03 * Math.sin(S.t * S.dt * 0.9 + v.id * 2); }
  if (v.wd > 0.05) { if ((S.t - (v.wetT ?? -1e9)) * S.dt > 90) v.wetH = 0; v.wetH = Math.max(v.wetH || 0, Math.min(D.H, v.wd + (Math.abs(v.spd) > 3 ? 0.4 : 0.05))); v.wetT = S.t; }
  if (!AM && !v.dead && v.wd > (FORD[v.type] || 0.8) + 0.45) { v.flood = (v.flood || 0) + dt; if (v.flood > 4) damageVeh(S, v, v.hp + 1, -1, ev, 'drown'); } else if (v.flood) v.flood = Math.max(0, v.flood - dt * 0.5);
  // 水を切って進む（0.12 秒ごと）: しぶき・波（game.js → fx）と音
  if (v.wd > 0.15 && Math.abs(v.spd) > 0.8 && (S.t - (v._wsT ?? -1e9)) * S.dt > 0.12) { v._wsT = S.t; ev.push({ e: 'vehWater', v: v.id, k: 'move', x: nx + fx * D.L * 0.5 * Math.sign(v.spd), y: v.wl, z: nz + fz * D.L * 0.5 * Math.sign(v.spd), s: Math.round(Math.abs(v.spd) * 10) / 10, d: Math.round(v.wd * 100) / 100, nx: fx * Math.sign(v.spd), nz: fz * Math.sign(v.spd) }); }
  if (v.y > ty + 0.12 || v.vy > 0) {
    // 宙に浮いた（段差・丘の頂）: 落ちる
    v.vy -= G * dt; v.y += v.vy * dt;
    if (v.y <= ty) { const imp = -v.vy; v.y = ty; v.vy = 0; if (imp > 7) { damageVeh(S, v, (imp - 7) * (imp - 7) * 6 * Math.max(0.3, v.hp0 / 1000) * CRASH_K(VEH[v.type]), -1, ev, 'land'); if (imp > RIDER.land) riderHit(S, v, (imp - RIDER.land) * (imp - RIDER.land) * RIDER.landK, ev, 'fall'); } if (imp > 2.5) ev.push({ e: 'vehLand', v: v.id, k: imp, x: v.x, y: v.y, z: v.z }); }
  } else {
    // 坂を登る: 0.5m までの段差は 0.1 秒ほどで（一気に上がって見えないように）。下りは地面に沿う
    v.y = ty > v.y ? v.y + (ty - v.y) * Math.min(1, dt * 16) : ty;
    // 丘の頂を速く越えると浮く（下りの地面の傾きより、車の進む向きの方が上）
    v.vy = 0;
    if (v.spd > 9 && tp < v.pitch - 0.12) { v.vy = Math.sin(v.pitch) * v.spd * 0.6; if (v.vy <= 0.2) v.vy = 0; }
  }
  const kk = Math.min(1, dt * 10);
  v.pitch += (tp - v.pitch) * kk; v.roll += (tr - v.roll) * kk;
  // 車輪の回り（描く）
  v.wheel = (v.wheel + v.spd * dt / D.wr) % (Math.PI * 2);
  // 世界の外（端）: 押し戻されている
}
let _hb = null;
// 車体と物の摩擦（こする時）。鉄どうしは滑りやすく、土のう・土は食い込んで止まりやすい
const FRICTION = (m) => m === M.METAL ? 0.35 : m === M.CONCRETE || m === M.REINF || m === M.BRICK ? 0.55 : m === M.EARTH ? 0.7 : 0.5;
// ぶつかった時の合図: 強さ k（面へ向かう速さ m/s）・こする速さ s・物の材質と種類・当たった点と面の向き（火花・ほこり・破片は game.js → fx.vehImpact）
function hitWall(S, v, imp, ev, ct, cx, cz, vt = 0) {
  if (imp > 2 || (ct && vt > 3)) ev.push({ e: 'vehHit', v: v.id, k: Math.round(imp * 10) / 10, s: Math.round(vt * 10) / 10, mat: ct ? ct.mat : -1, kind: ct ? ct.kind : '', x: cx ?? v.x, y: v.y + 0.6, z: cz ?? v.z, nx: ct ? ct.ux : 0, nz: ct ? ct.uz : 0, tx: ct ? Math.round((ct.tx || 0) * 100) / 100 : 0, tz: ct ? Math.round((ct.tz || 0) * 100) / 100 : 0 });
  crash(S, v, imp, ev);
}
// ぶつかった時の傷み（壁・車どうし）: 6m/s（22km/h）より速く速さが変わると傷む。どの車も 22m/s の正面衝突で体力の 4 割ほど
//  （12-04 12:10「バギーとか…結構ダメージありすぎる」: 前は体力によらず同じ量で、体力 320 のバギーは 19m/s ほどで壊れ、乗っていた人も助からなかった）。
//  外に出ている席（バギー・荷台・銃座）の人は体も打つ: 11m/s（40km/h）から。60km/h の正面衝突で 15・80km/h で 50・100km/h で死ぬ（推測。
//  12-10 18:53「露出した乗り物だと衝突のダメージがでかいの理にかなっているがあまり極端にすると快適性が落ちる」: 前は 9m/s から・22m/s で 85）
//  車体の丈夫さ（12-04 16:00「自損の耐久の減り方は問題ない？」）: 前は体力に比例させていたので、どの車も同じ速さで同じ割合だけ傷んだ。
//  装甲の厚い車ほど同じ衝撃で傷まない（戦車 0.3・装甲車 0.5・ほかは 1）。60km/h の壁で LUV・バギー 2 割・装甲車 1 割・戦車 6%
export const CRASH_K = (D) => D.tank ? 0.3 : D.apc ? 0.5 : 1;
// 外の席の人が打つ傷（壁・車どうし crash、跳んで着いた時 land）: 速さ（m/s）がこれを越えた分の 2 乗 × K。
//  着地はサスペンションと座面が受ける: 10m/s（5m の高さから落ちた速さ）から（前は 8m/s・×2）
export const RIDER = { crash: 11, crashK: 0.42, land: 10, landK: 1.4 };
export function crash(S, v, imp, ev) {
  if (v.dead || imp <= 6) return;
  damageVeh(S, v, (imp - 6) * (imp - 6) * 1.6 * Math.max(0.3, v.hp0 / 1000) * CRASH_K(VEH[v.type]), -1, ev, 'crash');
  if (imp > RIDER.crash) riderHit(S, v, (imp - RIDER.crash) * (imp - RIDER.crash) * RIDER.crashK, ev, 'crash');
}
function riderHit(S, v, d, ev, why) {
  const D = VEH[v.type];
  for (let i = 0; i < v.seats.length; i++) {
    const s = D.seats[i], a = v.seats[i] != null ? S.byId[v.seats[i]] : null;
    if (!a || !a.alive || !(s.open || s.straddle)) continue;
    pvpDamage(S, a, Math.round(d), null, 'chest', 0, 0, ev, why);
  }
}
// 車どうし（12-04 03:06「他の車にぶつかったら急加速するバグ」）: 重さ（実物の t）で押し合う。
//  前は重なった円の組ごとに押していて（重なった数だけ強く）、押された側の速さを「今の向き」へ足していたので、
//  止まった車の前から当てると相手が前（こちら）へ走り出し、押し合いが続いて跳ね飛んでいた。
//  今: いちばん深く重なった組 1 つで、ぶつかる向きの速さだけを、重さに応じた衝撃で変える（はね返りは 0.15。勢いは増えない）。
//  車は前後にしか転がらないので、向きと直角に当たった分は「位置を押し戻す」だけ（重い車ほど動かない）
// 水（12-11 05:19・05:22）: 渡れる深さ（m。実物の渡渉の深さ）。水陸両用（amph: 浮く深さ draft）は浮いて水の上を進む
export const FORD = { humvee: 0.76, humvee_m2: 0.76, tigr: 1.2, tigr_mg: 1.2, quad: 0.45, lav25: 1.2, btr82: 1.3, m1: 1.22, t90: 1.2 };
export const AMPH = { lav25: { draft: 1.35, vmax: 2.9 }, btr82: { draft: 1.45, vmax: 2.8 } };
// 車の真ん中の水の深さ・水面（水がなければ深さ 0）
// yRef（車の今の高さ）があれば、その足もとの物の上（橋の床など）から測る（12-11 14:45「透明壁は橋にあった」: 前は川床から測っていて、
//  橋の上でも下の深い川の深さになり、渡れる深さより深いと止まった。浮く・水が入るも橋の上で起きた）
export function waterUnder(w, x, z, out, yRef) {
  const wl = w.waterAt ? w.waterAt(x, z) : null;
  if (wl == null) { out[0] = 0; out[1] = -1e9; return out; }
  const g = yRef != null ? Math.max(heightAt(w, x, z), groundAt(w, x, z, yRef + 0.3)) : heightAt(w, x, z);
  out[0] = Math.max(0, wl - g); out[1] = wl; return out;
}
const _wu = [0, 0], _wf = [0, 0];
const MASS = { humvee: 4.6, humvee_m2: 4.8, tigr: 7.2, tigr_mg: 7.4, quad: 0.45, lav25: 12.8, btr82: 15.4, m1: 62, t90: 46 };
const massOf = (v) => (MASS[v.type] || 5) * (v.dead ? 3 : 1); // 残骸は車輪が回らないので重く
const BOUNCE = 0.15;
// 乗り物が倒す・破る物（12-04 03:43・15:19「現実なら壊れるであろうものは全て壊れるように。壊れ方はオブジェクトの種類、乗り物の種類、
//  ぶつかり方（速度など）によって」。P: 重さ（t）× 速さ（m/s）。物ごとに要る P（need）があり、越えると倒れる・破れる。
//  失う速さの割合は need / P × 0.6（ぎりぎりで破ると 6 割落ち、勢いがあるほど落ちない。0.02〜0.6）。倒せなければ 0（壁としてぶつかる）
//   重さ: LUV 4.6t・AMV 7.2t・バギー 0.45t・装甲車 12.8〜15.4t・戦車 46〜62t。P の目安: LUV 60km/h ≈ 77・装甲車 40km/h ≈ 140・戦車 20km/h ≈ 340
//  軽い物（木や鉄の柵・手すり・生け垣・木箱・家具・つた・木や布の遮蔽物）: 10。窓ガラス: 4。鉄の手すり・給油機: 25〜30。柱（木）: 40・（鉄）: 60
//  木の柱（家の軒）: 60。鉄の遮蔽物: 60。土のう: 220。コンクリートやれんがの柵・手すり: 250。コンクリートの遮蔽物（ジャージー壁）: 300
//  壁: 木・石膏・鉄板 110、れんが 160、コンクリート 260（車の幅の穴）。止めてある車: 戦車（40t 以上）だけ P 120 で踏みつぶす
//  木（幹の太さ r m）: 2600 × r²（細い 0.18m で 84・ふつう 0.24m で 150・太い 0.31m で 250）。ドラム缶 3・干し草 30・円柱の柱 40
//  壊れない: 岩・土のうの山（HESCO）・コンテナ・建物の床と屋根・コンクリートの柱・サイロ
const LIGHT_K = new Set(['fence', 'rail', 'hedge', 'crate', 'furn', 'vine']);
const SOFT_M = new Set([M.WOOD, M.FABRIC, M.DRYWALL, M.FENCE, M.FURN]);
const lostOf = (need, P) => Math.max(0.02, Math.min(0.6, need / Math.max(P, 1e-3) * 0.6));
// 物 b を倒す・踏みつぶすのに要る勢い P（倒れない物は Infinity）。ボットの運転の道探し（drive.js）も、この表で通れる物を決める
export function breakNeed(b, mass = 0) {
  const m = b.mat, hard = m === M.CONCRETE || m === M.REINF || m === M.BRICK, metal = m === M.METAL;
  switch (b.kind) {
    case 'glass': return 4;
    case 'fence': case 'rail': case 'hedge': case 'crate': case 'furn': case 'vine': return hard ? 250 : metal && b.kind === 'rail' ? 25 : 10;
    case 'cover': case 'barrier': return hard ? 300 : metal ? 60 : 10;
    case 'sandbag': return 220;
    case 'pole': return metal ? 60 : 40;
    case 'pillar': return hard ? Infinity : 60;
    case 'pump': return 30;
    case 'car': return m === M.WOOD ? 20 : mass >= 40 ? 120 : Infinity;
  }
  return Infinity;
}
const cylTree = (c) => !c.col;
export const breakNeedCyl = (c) => cylTree(c) ? 2600 * c.r * c.r : c.kind === 'barrel' ? 3 : c.kind === 'hay' ? 30 : c.kind === 'pole' ? 40 : c.kind === 'cover' && c.mat !== M.CONCRETE ? 30 : Infinity;
export const vehMass = (type) => MASS[type] || 5;
function breakByVeh(S, w, v, b, P, ev, x, y, z) {
  if (!b || !b.alive) return 0;
  const m = b.mat, soft = SOFT_M.has(m), metal = m === M.METAL;
  const knock = (need) => P >= need && knockDown(S, w, b, ev, x, y, z) ? lostOf(need, P) : 0;
  switch (b.kind) {
    case 'glass': return P >= 4 && shatter(S, w, b, ev, x, y, z) ? 0.02 : 0;
    // 要請の物資の箱（war/air.js）: 戦車・装甲車、速く走る車がぶつかるとつぶれる（運動量 30 から。LUV なら時速 25km ほど）
    case 'supply': if (P >= 30) v._crush = b.id; return P >= 30 ? 0.1 : 0;
    case 'fence': case 'rail': case 'hedge': case 'crate': case 'furn': case 'vine': case 'cover': case 'barrier': case 'sandbag': case 'pole': case 'pillar': case 'pump':
      return knock(breakNeed(b));
    case 'car': {
      if (m === M.WOOD) return knock(20); // 荷車
      if (massOf(v) < 40 || P < 120) return 0;
      const ks = crushCar(w, b); if (!ks.length) return 0;
      ev.push({ e: 'wcrush', id: b.id, x, y, z, ks });
      return lostOf(120, P);
    }
    case 'wall': {
      const need = soft || metal ? 110 : m === M.BRICK ? 160 : m === M.CONCRETE ? 260 : 0;
      if (!need || P < need) return 0;
      const D = VEH[v.type], hy = v.y + D.H / 2, o = { only: b.id, force: true, w: D.W + 0.5, h: D.H + 0.5 };
      const ks = carve(w, x, hy, z, 1.6, o);
      if (!ks.length) return 0;
      (S.carves || (S.carves = [])).push([x, hy, z, 1.6, 4]); w._carveN = (w._carveN || 0) + 1;
      ev.push({ e: 'carve', x, y: hy, z, r: 1.6, ks, cn: w._carveN, o, veh: 1 });
      return lostOf(need, P) + 0.1;
    }
  }
  return 0;
}
// 円柱（木・ドラム缶・干し草・柱）を倒す。木は進む向きへ倒れ、横たわった幹が残る
function breakCylByVeh(S, w, v, c, P, ev, dx, dz) {
  if (!c || !c.alive) return 0;
  const need = breakNeedCyl(c);
  if (P < need) return 0;
  if (!breakCyl(w, c, dx, dz, ev, 0.3 + Math.min(1.2, (P - need) / (need * 6)))) return 0;
  return lostOf(need, P);
}
// 世界の向きの速さ（前後 spd・横 lat から）と、その逆
const velOf = (v) => { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), l = v.lat || 0; return [fx * v.spd + fz * l, fz * v.spd - fx * l]; };
const setVel = (v, x, z) => { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); v.spd = x * fx + z * fz; v.lat = x * fz - z * fx; };
function bump(S, a, b, ev) {
  if (a.dead && b.dead) return;
  const A = VEH[a.type], B = VEH[b.type];
  if (Math.hypot(a.x - b.x, a.z - b.z) > (A.L + B.L) / 2 + 0.5 || Math.abs(a.y - b.y) > 1.6) return;
  let ux = 0, uz = 0, o = 0, cx = 0, cz = 0;
  for (const [ca, ra] of A.circ) for (const [cb, rb] of B.circ) {
    const ax = a.x + Math.sin(a.yaw) * ca, az = a.z + Math.cos(a.yaw) * ca, bx = b.x + Math.sin(b.yaw) * cb, bz = b.z + Math.cos(b.yaw) * cb;
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), oo = ra + rb - d;
    if (oo <= o || d < 1e-4) continue;
    ux = dx / d; uz = dz / d; o = oo;
    // ぶつかった点: 2 つの円の重なりの真ん中
    cx = ax + ux * (ra - oo / 2); cz = az + uz * (ra - oo / 2);
  }
  if (o <= 0) return;
  // 守られている車（base.js）は、敵の車に押されない・傷つかない。敵の本陣に入った車も、ぶつけた相手を動かせない
  const firm = (x, y) => x.team !== y.team && (x.prot || foeBase(S, y.team, y.x, y.z));
  const ma = massOf(a), mb = massOf(b), ia = firm(a, b) ? 0 : 1 / ma, ib = firm(b, a) ? 0 : 1 / mb;
  if (ia + ib <= 0) return;
  // 位置: 重さで分けて離す
  const ka = ia / (ia + ib), kb = 1 - ka;
  a.x -= ux * o * ka; a.z -= uz * o * ka; b.x += ux * o * kb; b.z += uz * o * kb;
  // 速さ: ぶつかった点の速さ（車の速さ＋回り）の、近づく向きの分 vn を、重さと回りにくさ（I）で決まる衝撃で変える
  //  回り: 点の速さへの回りの分は ω×(r_z, -r_x)（向き yaw が増える＝左へ回る）
  const Ia = ia ? ma * (A.L * A.L + A.W * A.W) / 12 : 1e12, Ib = ib ? mb * (B.L * B.L + B.W * B.W) / 12 : 1e12;
  const rax = cx - a.x, raz = cz - a.z, rbx = cx - b.x, rbz = cz - b.z, wa0 = a.spin || 0, wb0 = b.spin || 0;
  const [vax, vaz] = velOf(a), [vbx, vbz] = velOf(b);
  const vn = (vax + wa0 * raz - vbx - wb0 * rbz) * ux + (vaz - wa0 * rax - vbz + wb0 * rbx) * uz;
  if (vn <= 0) return;
  const ta = raz * ux - rax * uz, tb = rbz * ux - rbx * uz;
  const J = (1 + BOUNCE) * vn / (ia + ta * ta / Ia + ib + tb * tb / Ib);
  setVel(a, vax - J * ia * ux, vaz - J * ia * uz); a.spin = wa0 - J * ta / Ia;
  setVel(b, vbx + J * ib * ux, vbz + J * ib * uz); b.spin = wb0 + J * tb / Ib;
  if (vn > 2) ev.push({ e: 'vehHit', v: a.id, k: vn, x: cx, y: a.y + 0.8, z: cz });
  // 傷み: 速さが急に変わった分（壁と同じ式。軽い車ほど大きく変わる）
  const da = J * ia, db = J * ib;
  if (a.team !== b.team && (a.prot || b.prot)) return; // 守られている間は、敵の車へぶつけても、どちらも傷つかない（base.js）
  crash(S, a, da, ev); crash(S, b, db, ev);
}
function pushPeople(S, w, v, dt, ev) {
  const D = VEH[v.type], fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = Math.cos(v.yaw), lz = -Math.sin(v.yaw);
  const R = 0.32, hw = D.W / 2 + R, hl = D.L / 2 + R;
  const drv = v.seats[0] != null ? S.byId[v.seats[0]] : null;
  for (const a of S.actors) {
    if (a.veh || a.isDrone || !a.alive || a.onVeh === v.id || a.vault) continue; // 車の上に立っている人・乗り越えている人は押さない
    const dx = a.x - v.x, dz = a.z - v.z;
    if (dx * dx + dz * dz > (hl + 1) * (hl + 1)) continue;
    if (a.y > v.y + D.H - 0.1 || a.y + 1.6 < v.y + 0.25) continue;
    const ax = dx * lx + dz * lz, az = dx * fx + dz * fz;
    if (Math.abs(ax) >= hw || Math.abs(az) >= hl) continue;
    // 足が車の上面（その場所のいちばん高い箱の上）の近くより上: 車の上に乗っている・乗りかけ（押さない）
    { let top = -1; for (const b of D.hull) if (ax >= b[0] - R && ax <= b[3] + R && az >= b[2] - R && az <= b[5] + R) top = Math.max(top, b[4]); if (top > 0 && a.y >= v.y + top - 0.3) continue; }
    const sp = Math.abs(v.spd), ahead = az * Math.sign(v.spd || 1) > D.L / 2 - 0.7;
    // はねる（敵だけ。味方は押しのける）。同じ人へは 0.5 秒に 1 回
    if (!v.dead && sp > RUN_OVER.v && ahead && a.alive && (a.runT == null || S.t - a.runT > 30)) {
      a.runT = S.t;
      const enemy = !drv || drv.team !== a.team || S.rules.ff;
      if (enemy && (guarded(S, a, drv, 'veh') || (drv && foeBase(S, drv.team, v.x, v.z)))) blockedHit(S, a, drv, ev); // 守られている人・敵の本陣の中では、はねても傷つかない（base.js）
      else if (enemy && !v.prot) { // 守られている車は、はねても傷つけない
        const d = (sp - 3) * RUN_OVER.k;
        ev.push({ e: 'runOver', id: a.id, v: v.id, by: drv ? drv.id : -1, k: sp, x: a.x, y: a.y + 0.9, z: a.z });
        if (d >= 100) { a.lastHit = { by: drv ? drv.id : -1, t: S.t, part: 'chest', kind: 'veh', w: 'veh:' + v.type }; killActor(S, a, drv, ev, 'veh', 'chest'); }
        else pvpDamage(S, a, d, drv, 'chest', fx * v.spd, fz * v.spd, ev, 'veh', 'veh:' + v.type);
      }
    }
    // 押しのける（近い辺の外へ）。走っている車の前にいる人は、前へ運ばれ続けないように、横へも流す（作業6.10: ボットの車が、立っている味方を 100m 以上押していった）
    const ex = hw - Math.abs(ax), ez = hl - Math.abs(az);
    let mx = 0, mz = 0;
    if (ex < ez) { const k = Math.sign(ax || 1) * ex; mx = lx * k; mz = lz * k; }
    else { const k = Math.sign(az || 1) * ez; mx = fx * k; mz = fz * k; if (sp > 0.5 && az * v.spd > 0) { const q = Math.min(ex + 0.02, (1 + sp * 0.5) * dt) * (Math.abs(ax) > 0.05 ? Math.sign(ax) : a.id % 2 ? 1 : -1); mx += lx * q; mz += lz * q; } }
    a.x += mx; a.z += mz;
    pushOut(w, a.x, a.z, a.y + 0.36, a.y + 1.7, 0.3, _po);
    if (_po[2]) { a.x += _po[0]; a.z += _po[1]; }
  }
}

// ---- 傷・壊れる
// 戦車の装甲の向き（Item Level Gaming の Vehicles Guide: 後ろは 200% 増し・前は 50% 減り）。横はそのまま。
//  当たった所（世界の x, z）が車の中の前 2 割より前なら前、後ろ 2 割より後ろなら後ろ
export function armorK(v, x, z) {
  const D = VEH[v.type]; if (!D.tank || x == null) return 1;
  toLocal(v, x, v.y, z, _l0);
  return _l0[2] > D.L * 0.2 ? 0.5 : _l0[2] < -D.L * 0.2 ? 3 : 1;
}
export function damageVeh(S, v, d, by, ev, why, hx, hz) {
  if (v.dead || !(d > 0) || (!OWN_HIT.has(why) && shielded(S, v, by, ev))) return;
  if (hx != null && why !== 'crash' && why !== 'land' && why !== 'atmine') d *= armorK(v, hx, hz); // 地雷は下から（前後の装甲の差はない）
  v.hp -= d;
  if (by >= 0) { v.last = by; v.lastT = S.t; if (v.hitT == null || (S.t - v.hitT) * S.dt > 1) v.hitD = 0; v.hitD += d; v.hitT = S.t; } // hitD: 1 秒ほどの間に受けた傷（ボットの運転手が下がるか決める）
  ev.push({ e: 'vehDmg', v: v.id, d: Math.round(d), by, why, hp: Math.max(0, Math.round(v.hp)) });
  if (v.hp > 0 && why !== 'crash' && why !== 'land') suppCrew(S, v, d, by, ev);
  if (v.hp > 0) return;
  v.hp = 0; v.dead = true; v.deadT = 0;
  // 壊したのは: 最後に傷つけた人（10 秒以内）
  const killer = v.last >= 0 && S.t - v.lastT < 600 ? S.byId[v.last] : null;
  const D = VEH[v.type];
  ev.push({ e: 'vehBoom', v: v.id, by: killer ? killer.id : -1, team: v.team, x: v.x, y: v.y + 1, z: v.z });
  // 乗っていた人は助からない
  for (let i = 0; i < v.seats.length; i++) {
    const a = v.seats[i] != null ? S.byId[v.seats[i]] : null;
    v.seats[i] = null;
    if (!a) continue;
    a.veh = null; a.seatK = 0; a.mountW = null; a.vHide = false;
    // 乗って出た直後で守られている人は、車の横へ放り出されるだけ
    if (a.alive && guarded(S, a, killer, 'vehboom')) { const k = (i % 2 ? 1 : -1) * (D.W / 2 + 0.8); a.x = v.x + Math.cos(v.yaw) * k; a.z = v.z - Math.sin(v.yaw) * k; a.y = v.y + 0.2; continue; }
    if (a.alive) { a.lastHit = { by: killer ? killer.id : -1, t: S.t, part: 'chest', kind: 'vehboom' }; killActor(S, a, killer && killer.team !== a.team ? killer : null, ev, 'vehboom', 'chest'); }
  }
  // 車の爆発（まわりの人へ。壊した人の手柄）
  S.blasts.push({ x: v.x, y: v.y + 0.9, z: v.z, r: 7, dmg: 110, fall: 1.4, kind: 'veh', by: killer ? killer.id : -1, t: 0, vskip: v.id });
  slotLeave(S, v, D.respawn, kindOf); // 枠は、種類ごとの待ち時間のあとにまた選べる
}
// 弾が車に当たるか: いちばん近い当たり { v, t, nx, ny, nz }（なければ null）
const _ro = [0, 0, 0], _rd = [0, 0, 0];
// 弾の出る所（目）が、乗っていない車の車体の中にあって、向きに 0.3m より長く車体を通るなら、その車。車に体を押し付けてかがむと、目だけが車体の面より数 cm 中へ入る。
//  rayVeh は箱の中からの線を当たりにしないので、前は自分の弾だけが車を抜け、敵の弾は止まった（撃つ側だけ当たらない。12-25）
const deep = (b, o, d) => { let t = 1e9; for (let k = 0; k < 3; k++) { if (o[k] <= b[k] || o[k] >= b[k + 3]) return 0; if (Math.abs(d[k]) > 1e-9) t = Math.min(t, ((d[k] > 0 ? b[k + 3] : b[k]) - o[k]) / d[k]); } return t; };
export function vehFrom(S, ox, oy, oz, dx, dy, dz, skip = -1) {
  if (!S.veh || !S.veh.length || !nearVeh(S, ox, oz)) return null;
  for (const v of S.veh) {
    const D = VEH[v.type]; if (v.id === skip || Math.hypot(v.x - ox, v.z - oz) > D.L / 2 + 1.5) continue;
    toLocal(v, ox, oy, oz, _ro); dirToLocal(v, dx, dy, dz, _rd);
    for (let i = 0; i < (D.hullN || D.hull.length); i++) if (deep(D.hull[i], _ro, _rd) > 0.3) return v;
    if (!D.tbox) continue;
    const T = D.turret, c = Math.cos(v.tYaw || 0), s = Math.sin(v.tYaw || 0), qx = _ro[0] - T.x, qz = _ro[2] - T.z;
    _tq[0] = qx * c - qz * s; _tq[1] = _ro[1] - T.y; _tq[2] = qx * s + qz * c; _td[0] = _rd[0] * c - _rd[2] * s; _td[1] = _rd[1]; _td[2] = _rd[0] * s + _rd[2] * c;
    for (const b of D.tbox) if (deep(b, _tq, _td) > 0.3) return v;
  }
  return null;
}
// 撃つ物が出る所: 付け根（目・砲塔の軸）から向きに L m 先まで。その間に壁・地面・ほかの車（own は除く）があれば、その 5cm 手前まで。
//  前は、口が壁の向こうへ出ていると、そこから弾が出て、撃つ側だけが壁に守られた（ロケットと、壁に突き刺した砲身。12-25 17:19）
const _ct = {};
export function clearTo(S, w, ox, oy, oz, dx, dy, dz, L, own = -1) {
  if (vehFrom(S, ox, oy, oz, dx, dy, dz, own)) return 0;
  let t = L; const v = rayVeh(S, ox, oy, oz, dx, dy, dz, L + 0.05, own); if (v) t = v.t - 0.05;
  if (w && w.war) for (const h of raycast(w, ox, oy, oz, dx, dy, dz, L + 0.05, _ct)) { if (h.mat === M.GLASSBROKEN) continue; t = Math.min(t, h.t0 - 0.05); break; }
  return Math.max(0, Math.min(L, t));
}
// 車の銃と砲の口 m を、付け根（向き d に L m 手前）から見て clearTo の所まで引く
function pullIn(S, w, v, m, d, L) { const x = m[0] - d[0] * L, y = m[1] - d[1] * L, z = m[2] - d[2] * L, t = clearTo(S, w, x, y, z, d[0], d[1], d[2], L, v.id); if (t < L) { m[0] = x + d[0] * t; m[1] = y + d[1] * t; m[2] = z + d[2] * t; } }
// 車の銃（cmg: 車長の銃）の前がふさがっているか: 砲口まで（爆発する弾は、その爆風が自分の車に届く所まで）に、壁・木・地面・ほかの車があるか。tv: 狙っている車の番号（これは数えない）
//  ボットはこの間、撃たない（人は、照準の前に壁が見える）。前は弾が壁の向こうから出たので、ふさがったまま撃てていた（12-25）
const _gb = [0, 0, 0], _gc = [0, 0, 0];
export function gunBlocked(S, w, v, cmg = false, tv = -1) {
  const D = VEH[v.type], T = D.turret, MG = MAIN[T.gun], mode = cmg || !MG ? null : v.gunMode || 'ap', sh = cmg ? null : MG ? MG[mode] && MG[mode].shell : MOUNTS[T.gun] && MOUNTS[T.gun].shell, P = sh && SHELL[sh], len = cmg ? D.cmg.len : T.len;
  if (cmg) cmgMuzzle(v, _gb, _gc); else turretMuzzle(v, _gb, _gc);
  const L = len + (P && !P.kinetic ? (P.vr || P.r) + 0.5 : 0.3), x = _gb[0] - _gc[0] * len, y = _gb[1] - _gc[1] * len, z = _gb[2] - _gc[2] * len;
  if (rayVeh(S, x, y, z, _gc[0], _gc[1], _gc[2], L, v.id, tv)) return true;
  if (w && w.war) for (const h of raycast(w, x, y, z, _gc[0], _gc[1], _gc[2], L, _ct)) if (h.mat !== M.GLASS && h.mat !== M.GLASSBROKEN) return true;
  return false;
}
// 目（o）から点（t）への線を、車の車体がふさいでいるか（ボットの見通し。壁の見通しは world.js の los）。own: 見る人の乗っている車、tv: 見られる人の乗っている車（どちらも数えない）
//  窓ごしは見える: 線の入る所も出る所も、窓（割れていても、いなくても）の車だけは通す。片方が車体なら、中は通れても向こう側は見えない。どちらの向きから見ても、答えは同じ
//  端の 0.3m は数えない（車に寄りかかった人の体は、車体の箱へ数 cm 入る）。目が車体の中へ入って、その車ごしに見る形は、弾と同じにふさがっている（vehFrom）
const _one = { veh: [null] };
export function vehHides(S, ox, oy, oz, tx, ty, tz, own = -1, tv = -1) {
  if (!S.veh || !S.veh.length) return false;
  const L = Math.hypot(tx - ox, ty - oy, tz - oz); if (L < 0.6) return false;
  const dx = (tx - ox) / L, dy = (ty - oy) / L, dz = (tz - oz) / L, clear = (h) => !h || h.glass != null;
  for (const v of S.veh) {
    if (v.id === own || v.id === tv) continue;
    const cx = v.x - ox, cy = v.y + 1 - oy, cz = v.z - oz, tc = cx * dx + cy * dy + cz * dz, r = VEH[v.type].L / 2 + 0.6;
    if (tc < -r || tc > L + r || cx * cx + cy * cy + cz * cz - tc * tc > r * r) continue;
    _one.veh[0] = v;
    if (!clear(rayVeh(_one, ox, oy, oz, dx, dy, dz, L - 0.3)) || !clear(rayVeh(_one, tx, ty, tz, -dx, -dy, -dz, L - 0.3))) return true;
  }
  const iv = vehFrom(S, ox, oy, oz, dx, dy, dz, own); return !!iv && iv.id !== tv;
}
export function rayVeh(S, ox, oy, oz, dx, dy, dz, maxT, skip = -1, skip2 = -1) {
  if (!S.veh || !S.veh.length) return null;
  let best = null;
  for (const v of S.veh) {
    if (v.id === skip || v.id === skip2) continue;
    const D = VEH[v.type];
    // おおまかに: 線と車の中心の距離
    const cx = v.x - ox, cy = v.y + 1 - oy, cz = v.z - oz, tc = cx * dx + cy * dy + cz * dz, r = D.L / 2 + 0.6;
    if (tc < -r || tc > maxT + r || cx * cx + cy * cy + cz * cz - tc * tc > r * r) continue;
    toLocal(v, ox, oy, oz, _ro); dirToLocal(v, dx, dy, dz, _rd);
    let vb = null;
    for (let bi = 0; bi < (D.hullN || D.hull.length); bi++) {
      const b = D.hull[bi];
      const h = slab(_ro, _rd, b, maxT);
      if (h && (!vb || h.t < vb.t)) {
        // 当たった面の向き（世界へ）
        const n = vehNormal(v, h.ax, h.sg);
        vb = { v, t: h.t, nx: n[0], ny: n[1], nz: n[2] };
      }
    }
    // 窓: 車体の面とほぼ同じ所で窓に当たれば窓。割れた窓は通り抜ける（中の人に当たる）
    if (vb && D.win && v.gl && !v.dead) {
      const wh = winHit(_ro, _rd, D.win, maxT);
      if (wh && wh.t <= vb.t + 0.45) {
        if (v.gl[wh.i] >= GLASS.hp) vb = null;
        else { const n = vehRot(v, D.win[wh.i].n[0], D.win[wh.i].n[1], D.win[wh.i].n[2]); vb = { v, t: wh.t, nx: n[0], ny: n[1], nz: n[2], glass: wh.i }; }
      }
    }
    // 戦車の砲塔と砲身: 砲塔の向きの座標で（回った砲塔の横・砲身にも当たる）
    if (D.tbox) {
      const T = D.turret, c = Math.cos(v.tYaw || 0), s = Math.sin(v.tYaw || 0);
      const qx = _ro[0] - T.x, qy = _ro[1] - T.y, qz = _ro[2] - T.z;
      _tq[0] = qx * c - qz * s; _tq[1] = qy; _tq[2] = qx * s + qz * c;
      _td[0] = _rd[0] * c - _rd[2] * s; _td[1] = _rd[1]; _td[2] = _rd[0] * s + _rd[2] * c;
      for (const b of D.tbox) { const h = slab(_tq, _td, b, maxT); if (h && (!vb || h.t < vb.t)) vb = { v, t: h.t, nx: -dx, ny: -dy, nz: -dz, tur: true }; }
      const bb = _bar; bb[0] = -0.14; bb[1] = T.gy - 0.14; bb[2] = T.gz; bb[3] = 0.14; bb[4] = T.gy + 0.14; bb[5] = T.gz + T.len;
      const h = slab(_tq, _td, bb, maxT); if (h && (!vb || h.t < vb.t)) vb = { v, t: h.t, nx: -dx, ny: -dy, nz: -dz, tur: true };
    }
    if (vb && (!best || vb.t < best.t)) best = vb;
    // 銃座の盾（銃と一緒に回る）: 銃座の向きの座標で
    if (D.turret && D.turret.shield && !v.dead) {
      const T = D.turret, c = Math.cos(v.tYaw || 0), s = Math.sin(v.tYaw || 0);
      const qx = _ro[0] - T.x, qy = _ro[1] - T.y, qz = _ro[2] - T.z;
      _tq[0] = qx * c - qz * s; _tq[1] = qy; _tq[2] = qx * s + qz * c;
      _td[0] = _rd[0] * c - _rd[2] * s; _td[1] = _rd[1]; _td[2] = _rd[0] * s + _rd[2] * c;
      for (const b of SHIELD) { const h = slab(_tq, _td, b, maxT); if (h && (!best || h.t < best.t)) best = { v, t: h.t, nx: -dx, ny: -dy, nz: -dz, shield: true }; }
    }
  }
  return best;
}
// 線（車の中の座標）と窓の四角: いちばん近い窓 { i, t }
function winHit(o, d, W, maxT) {
  let best = null;
  for (let i = 0; i < W.length; i++) {
    const [a, b, , c] = W[i].p, n = W[i].n;
    const dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (Math.abs(dn) < 1e-6) continue;
    const t = ((a[0] - o[0]) * n[0] + (a[1] - o[1]) * n[1] + (a[2] - o[2]) * n[2]) / dn;
    if (t < 0 || t > maxT || (best && t >= best.t)) continue;
    const px = o[0] + d[0] * t - a[0], py = o[1] + d[1] * t - a[1], pz = o[2] + d[2] * t - a[2];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const uu = ux * ux + uy * uy + uz * uz, vv = vx * vx + vy * vy + vz * vz;
    const s = (px * ux + py * uy + pz * uz) / uu, q = (px * vx + py * vy + pz * vz) / vv;
    if (s < 0 || s > 1 || q < 0 || q > 1.08) continue; // 前の窓は台形なので少しゆるく
    best = { i, t };
  }
  return best;
}
// 弾が窓に当たった: ひびが進み、GLASS.hp で割れる
// 窓の中の位置（u: 下の辺に沿って 0〜1、w: 下から上へ 0〜1）
export function winUV(v, i, x, y, z) {
  const D = VEH[v.type], W = D.win && D.win[i]; if (!W) return [0.5, 0.5];
  const l = toLocal(v, x, y, z, [0, 0, 0]), P = W.p, ax = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], ay = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]];
  const q = [l[0] - P[0][0], l[1] - P[0][1], l[2] - P[0][2]], la = ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2, lb = ay[0] ** 2 + ay[1] ** 2 + ay[2] ** 2;
  const u = (q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2]) / la, w = (q[0] * ay[0] + q[1] * ay[1] + q[2] * ay[2]) / lb;
  return [Math.max(0.02, Math.min(0.98, u)), Math.max(0.02, Math.min(0.98, w))];
}
// 当たった所のひびを覚える（u, w, 強さ）。8 か所を超えたら一番近いひびを強める
export function addCrack(v, i, u, w, s) {
  const gh = v.gh || (v.gh = []), L = gh[i] || (gh[i] = []);
  if (L.some(c => c[0] === u && c[1] === w)) return;
  if (L.length < GLASS.nHit) { L.push([u, w, s]); return; }
  let best = L[0], bd = 9; for (const c of L) { const d = Math.hypot(c[0] - u, c[1] - w); if (d < bd) { bd = d; best = c; } }
  best[2] = Math.min(2, best[2] + s * 0.6);
}
// 弾・近接が窓に当たった: 耐久が減ってひびが入り、GLASS.hp で割れる。戻り値: 割れた 1 発の余った勢い（0〜1。割れなければ 0）
export function glassHit(S, v, i, cal, ev, x, y, z, dmg) {
  if (!v.gl || v.gl[i] >= GLASS.hp || v.prot) return 0;
  const d = dmg ?? glassDmgOf(cal), before = v.gl[i];
  v.gl[i] = Math.min(GLASS.hp, before + d);
  const broke = v.gl[i] >= GLASS.hp, [u, w] = winUV(v, i, x, y, z), s = Math.round(Math.min(1.6, d / 3.5) * 100) / 100;
  if (!broke) addCrack(v, i, u, w, s); else if (v.gh) v.gh[i] = [];
  ev.push({ e: 'vglass', v: v.id, i, x, y, z, k: v.gl[i], broke, u, w, s });
  return broke ? Math.max(0, Math.min(1, (before + d - GLASS.hp) / d)) : 0;
}
// 爆発で窓が割れる（窓の真ん中が r 以内）
function blastGlass(S, v, x, y, z, r, ev) {
  const D = VEH[v.type]; if (!D.win || !v.gl || v.prot) return;
  for (let i = 0; i < D.win.length; i++) {
    if (v.gl[i] >= GLASS.hp) continue;
    const P = D.win[i].p, c = vehToWorld(v, (P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2, (P[0][2] + P[2][2]) / 2);
    if (Math.hypot(c[0] - x, c[1] - y, c[2] - z) > r) continue;
    v.gl[i] = GLASS.hp; if (v.gh) v.gh[i] = []; ev.push({ e: 'vglass', v: v.id, i, x: c[0], y: c[1], z: c[2], k: GLASS.hp, broke: true });
  }
}
// 銃座の盾（銃座の向きの座標。前の板と左右の斜めの板）。上は目の高さの下まで（銃の上から狙える）
export const SHIELD = [[-0.5, 0.04, 0.56, 0.5, 0.54, 0.62], [0.5, 0.04, 0.2, 0.62, 0.5, 0.6], [-0.62, 0.04, 0.2, -0.5, 0.5, 0.6]];
const _tq = [0, 0, 0], _td = [0, 0, 0], _bar = [0, 0, 0, 0, 0, 0];
function slab(o, d, b, maxT) {
  let t0 = 0, t1 = maxT, ax = -1, sg = 0;
  for (let k = 0; k < 3; k++) {
    const lo = b[k], hi = b[k + 3];
    if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo || o[k] > hi) return null; continue; }
    let ta = (lo - o[k]) / d[k], tb = (hi - o[k]) / d[k], s = -1;
    if (ta > tb) { const q = ta; ta = tb; tb = q; s = 1; }
    if (ta > t0) { t0 = ta; ax = k; sg = s; }
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  if (ax < 0) return null; // 箱の中から（車の中の人の弾は、車体に当たらない）
  return { t: t0, ax, sg };
}
function vehNormal(v, ax, sg) {
  const l = [0, 0, 0]; l[ax] = sg;
  const p = vehToWorld({ ...v, x: 0, y: 0, z: 0 }, l[0], l[1], l[2], [0, 0, 0]);
  return p;
}
// 爆発が車に届いた（車体の箱からの距離で弱まる）。中の人は車が守る
export const ATMINE_TRK = 45;
export function blastVeh(S, b, ev) {
  if (!S.veh) return;
  const base = VDMG[b.kind] ?? b.dmg * 0.3;
  if (!(base > 0)) return;
  for (const v of S.veh) {
    if (v.dead || v.id === b.vskip) continue;
    const D = VEH[v.type];
    toLocal(v, b.x, b.y, b.z, _l0);
    let d = 1e9;
    for (const h of D.hull) {
      const qx = clamp(_l0[0], h[0], h[3]), qy = clamp(_l0[1], h[1], h[4]), qz = clamp(_l0[2], h[2], h[5]);
      d = Math.min(d, Math.hypot(_l0[0] - qx, _l0[1] - qy, _l0[2] - qz));
    }
    const R = b.vr || b.r || 4, kA = blastK(b.kind, D);
    if (d >= R || kA <= 0) continue;
    const k = Math.pow(1 - d / R, b.fall || 1.3) * kA;
    const by = S.byId[b.by];
    // 味方の爆発では傷まない。自分の車は傷む
    if (by && by.team === v.team && S.war && !v.seats.includes(by.id) && b.kind !== 'veh') continue;
    if (v.prot) { shielded(S, v, b.by ?? -1, ev); continue; } // 落ちてきた飛行機の爆発（kind 'crash'）も含めて
    damageVeh(S, v, base * k, b.by ?? -1, ev, b.kind, b.x, b.z);
    blastGlass(S, v, b.x, b.y, b.z, Math.min(R, 3.5), ev);
    // 対戦車地雷を踏んだ車（真下で爆発）: 足回り（履帯・車輪）が壊れる。履帯は動けず・車輪は 3 割の速さ。修理ツールで直すか、45 秒で応急の修理
    if (b.kind === 'atmine' && !v.dead && !v.prot && (b.under === v.id || d < 0.6)) { v.trk = S.t + Math.round(ATMINE_TRK / S.dt); ev.push({ e: 'vehTrk', v: v.id, k: 'broke', x: b.x, y: b.y, z: b.z }); }
  }
}
// 修理ツール（12-11 03:30）: 目（eye）から見ている向き（dir）へ reach m までの間で、車体の箱に 0.3m まで近づく車。
//  敵の乗っている車は直せない（空いた車・味方の乗る車）。いちばん手前の物
export function repairTarget(S, a, eye, dir, reach) {
  if (!S.veh || a.veh) return null;
  let best = null, bt = 1e9;
  for (const v of S.veh) {
    if (v.dead || Math.abs(v.x - eye[0]) > 9 || Math.abs(v.z - eye[2]) > 9) continue;
    if (v.seats.some(id => id != null && S.byId[id] && S.byId[id].team !== a.team)) continue;
    const D = VEH[v.type];
    for (let t = 0.2; t <= reach + 1e-6 && t < bt; t += 0.1) {
      toLocal(v, eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t, _l0);
      let near = false;
      for (const h of D.hull) { const qx = clamp(_l0[0], h[0], h[3]), qy = clamp(_l0[1], h[1], h[4]), qz = clamp(_l0[2], h[2], h[5]); if (Math.hypot(_l0[0] - qx, _l0[1] - qy, _l0[2] - qz) < 0.3) { near = true; break; } }
      if (near) { bt = t; best = v; break; }
    }
  }
  return best;
}
// 直す: 1 秒に最大の体力の rate。壊れた足回り（対戦車地雷）は 3 秒の作業で直る。直した量 100 ごとに点（味方の車）
export const TRK_FIX = 3;
export function repairVeh(S, v, a, rate, dt, ev) {
  const add = Math.min(v.hp0 - v.hp, v.hp0 * rate * dt);
  if (add > 0) v.hp += add;
  let fixing = false;
  if (v.trk != null && v.trk > S.t) { fixing = true; v.trkFix = (v.trkFix || 0) + dt; if (v.trkFix >= TRK_FIX) { v.trk = S.t; v.trkFix = 0; } }
  if (add > 0 && v.team === a.team) { a._repGot = (a._repGot || 0) + add; if (a._repGot >= 100) { a._repGot -= 100; ev.push({ e: 'repairPts', id: a.id, v: v.id }); } }
  if (add > 0 || fixing) v.repT = S.t; // 直している間は、放置に数えない
  return add > 0 || fixing;
}
// 弾が車に当たった
export function bulletVeh(S, v, dmg, by, ev, cal, hx, hz) {
  const sh = S.byId[by];
  if (sh && sh.team === v.team && S.war && !S.rules.ff) return;
  // 装甲で止まる弾は傷めない（ARMOR）。12.7mm（銃座の機関銃）は抜ける車を 3 倍傷める
  const A = AMMO[cal], pen = A ? (A.ap || Object.values(A)[0]).apen ?? 0 : 0, k = penK(pen, ARMOR(VEH[v.type]));
  if (k <= 0) return;
  damageVeh(S, v, dmg * VBULLET * (cal === '50bmg' ? 3 : 1) * k, by, ev, 'bullet', hx, hz);
}
// 描く・HUD 用: 車の速さ km/h
export const kmh = (v) => Math.round(Math.abs(v.spd) * 3.6);
// 車の中でできる動作（ほかの動作は捨てる）
const VEH_OK = new Set(['vehOut', 'vehSeat', 'vehAmmo', 'reload', 'gear', 'long', 'switch', 'mode', 'light', 'zoom', 'spot', 'req', 'warRedeploy', 'warClass', 'cancel', 'det', 'm320', 'fmode']);
export function vehBlocks(S, a, ac) { return !VEH_OK.has(ac.a); }

// ---- 銃座（12-04 第 2 段）: 撃つ人の向きへ銃を回し（速さに上限）、引き金で撃つ。弾は尽きないが、撃ち続けると熱で止まる
export function turretMuzzle(v, out = [0, 0, 0], dir = [0, 0, 0]) {
  const T = VEH[v.type].turret, ty = v.tYaw || 0, tp = v.tPitch || 0;
  const px = T.x + Math.sin(ty) * T.gz, pz = T.z + Math.cos(ty) * T.gz, py = T.y + T.gy;
  vehToWorld(v, px, py, pz, out);
  const wy = v.yaw + ty;
  dir[0] = Math.sin(wy) * Math.cos(tp); dir[1] = Math.sin(tp); dir[2] = Math.cos(wy) * Math.cos(tp);
  out[0] += dir[0] * T.len; out[1] += dir[1] * T.len; out[2] += dir[2] * T.len;
  return out;
}
const _mz = [0, 0, 0], _md = [0, 0, 0];
export function stepMount(S, w, a, v, inp, dt, ev) {
  const D = VEH[v.type], T = D.turret;
  if (!T) return;
  // 戦車: 主砲（徹甲・榴弾）か同軸の機関銃か（v.gunMode）
  const mode = MAIN[T.gun] ? (v.gunMode || 'ap') : null;
  const M = mode === 'mg' ? MOUNTS[T.coax] : MOUNTS[T.gun], wid = mode === 'mg' ? T.coax : T.gun;
  if (!M && !mode) return;
  const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  // 向き（撃つ人の見ている向きへ。車の向きからの角度）
  const want = inp && Number.isFinite(inp.yaw) ? wrap(inp.yaw - v.yaw) : (v.tYaw || 0);
  const wp = clamp(inp && Number.isFinite(inp.pitch) ? inp.pitch : 0, T.pitch[0], T.pitch[1]);
  v.tYaw = wrap((v.tYaw || 0) + clamp(wrap(want - (v.tYaw || 0)), -T.rate * dt, T.rate * dt));
  v.tPitch = (v.tPitch || 0) + clamp(wp - (v.tPitch || 0), -T.rate * dt, T.rate * dt);
  a.yaw = v.yaw + v.tYaw; a.pitch = v.tPitch;
  const g = v.gun || (v.gun = { heat: 0, lock: false, cd: 0, n: 0 });
  if (mode && mode !== 'mg') { mainGun(S, w, a, v, T, MAIN[T.gun], mode, inp, dt, ev); coolOnly(g, MOUNTS[T.coax], dt, a, v, ev); return; }
  g.heat = Math.max(0, g.heat - (g.lock ? M.cool * 1.6 : M.cool) * dt);
  if (g.lock && g.heat < 0.35) { g.lock = false; ev.push({ e: 'mountCool', id: a.id, v: v.id }); }
  if (g.cd > 0) g.cd -= dt;
  if (!(inp && inp.fire) || g.lock) { if (g.cd < 0) g.cd = 0; return; }
  while (g.cd <= 0) {
    g.cd += 60 / M.rpm; g.n++;
    g.heat += M.heat;
    turretMuzzle(v, _mz, _md); pullIn(S, w, v, _mz, _md, T.len);
    // ばらつき（車が速いほど広い）
    const sp = (M.spread + Math.min(1.2, Math.abs(v.spd) * 0.05)) * Math.PI / 180;
    const ry = (hrand(a.id, S.t, 501 + g.n) - 0.5) * 2 * sp, rp = (hrand(a.id, S.t, 777 + g.n) - 0.5) * 2 * sp;
    const yy = v.yaw + v.tYaw + ry, pp = v.tPitch + rp;
    const dx = Math.sin(yy) * Math.cos(pp), dy = Math.sin(pp), dz = Math.cos(yy) * Math.cos(pp);
    S.bullets.push({ x: _mz[0], y: _mz[1], z: _mz[2], vx: dx * M.vel, vy: dy * M.vel, vz: dz * M.vel, pen: 2600, pen0: 2600, k: 1, owner: a.id, team: a.team, wid, cal: M.cal, am: 'ap', t: 0, dist: 0, pellet: false, tr: M.shell ? true : g.n % 3 === 0, lag: 0, skip: a.id, less: false, shell: M.shell || null });
    a.stats && (a.stats.sh = (a.stats.sh || 0) + 1);
    ev.push({ e: 'shot', id: a.id, wid, mount: v.id, x: _mz[0], y: _mz[1], z: _mz[2], dx, dy, dz, n: g.n });
    if (g.heat >= 1) { g.heat = 1; g.lock = true; ev.push({ e: 'mountHot', id: a.id, v: v.id }); break; }
  }
}

// 車長の機関銃（戦車の砲塔の上）: 台の位置は砲塔といっしょに回り、銃は車長の見ている向きへ回る（速さに上限）。弾は尽きず、熱で止まる（銃座と同じ）
//  v.cYaw: 車の向きからの角度（誰もいない時は砲塔の向き）・v.cPitch・v.cg: 熱と次の弾までの時間
export function cmgMuzzle(v, out = [0, 0, 0], dir = [0, 0, 0]) {
  const D = VEH[v.type], T = D.turret, C = D.cmg, ty = v.tYaw || 0, cy = Math.cos(ty), sy = Math.sin(ty);
  vehToWorld(v, T.x + C.x * cy + C.z * sy, T.y + C.y, T.z - C.x * sy + C.z * cy, out);
  const wy = v.yaw + (v.cYaw ?? ty), cp = v.cPitch || 0;
  dir[0] = Math.sin(wy) * Math.cos(cp); dir[1] = Math.sin(cp); dir[2] = Math.cos(wy) * Math.cos(cp);
  out[0] += dir[0] * C.len; out[1] += dir[1] * C.len; out[2] += dir[2] * C.len;
  return out;
}
const _cz = [0, 0, 0], _cd = [0, 0, 0];
export function stepCmg(S, w, a, v, inp, dt, ev) {
  const C = VEH[v.type].cmg; if (!C) return;
  const M = MOUNTS[C.gun], wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
  const cur = v.cYaw ?? (v.tYaw || 0);
  const want = inp && Number.isFinite(inp.yaw) ? wrap(inp.yaw - v.yaw) : cur;
  const wp = clamp(inp && Number.isFinite(inp.pitch) ? inp.pitch : 0, C.pitch[0], C.pitch[1]);
  v.cYaw = wrap(cur + clamp(wrap(want - cur), -C.rate * dt, C.rate * dt));
  v.cPitch = (v.cPitch || 0) + clamp(wp - (v.cPitch || 0), -C.rate * dt, C.rate * dt);
  const g = v.cg || (v.cg = { heat: 0, lock: false, cd: 0, n: 0 });
  g.heat = Math.max(0, g.heat - (g.lock ? M.cool * 1.6 : M.cool) * dt);
  if (g.lock && g.heat < 0.35) { g.lock = false; ev.push({ e: 'mountCool', id: a.id, v: v.id }); }
  if (g.cd > 0) g.cd -= dt;
  if (!(inp && inp.fire) || g.lock) { if (g.cd < 0) g.cd = 0; return; }
  while (g.cd <= 0) {
    g.cd += 60 / M.rpm; g.n++;
    g.heat += M.heat;
    cmgMuzzle(v, _cz, _cd); pullIn(S, w, v, _cz, _cd, C.len);
    const sp = (M.spread + Math.min(1.2, Math.abs(v.spd) * 0.05)) * Math.PI / 180;
    const ry = (hrand(a.id, S.t, 1501 + g.n) - 0.5) * 2 * sp, rp = (hrand(a.id, S.t, 1777 + g.n) - 0.5) * 2 * sp;
    const yy = v.yaw + v.cYaw + ry, pp = v.cPitch + rp;
    const dx = Math.sin(yy) * Math.cos(pp), dy = Math.sin(pp), dz = Math.cos(yy) * Math.cos(pp);
    S.bullets.push({ x: _cz[0], y: _cz[1], z: _cz[2], vx: dx * M.vel, vy: dy * M.vel, vz: dz * M.vel, pen: 2600, pen0: 2600, k: 1, owner: a.id, team: a.team, wid: C.gun, cal: M.cal, am: 'ap', t: 0, dist: 0, pellet: false, tr: g.n % 3 === 0, lag: 0, skip: a.id, less: false, shell: null });
    a.stats && (a.stats.sh = (a.stats.sh || 0) + 1);
    ev.push({ e: 'shot', id: a.id, wid: C.gun, mount: v.id, cmg: true, x: _cz[0], y: _cz[1], z: _cz[2], dx, dy, dz, n: g.n });
    if (g.heat >= 1) { g.heat = 1; g.lock = true; ev.push({ e: 'mountHot', id: a.id, v: v.id }); break; }
  }
}

// 機関砲の榴弾が当たった（combat.js の弾の当たりから）: 当たった人へ直撃の傷・その場で小さな爆発（車への傷は爆発の側で）
export function shellHit(S, b, h, x, y, z, ev, w) {
  const P = SHELL[b.shell]; if (!P) return;
  const sh = S.byId[b.owner];
  // 徹甲: 爆発しない。車へ大きな傷・人は倒れる・世界は当たった印だけ
  if (P.kinetic) {
    if (h && h.kind === 'veh' && h.v) { if (!(sh && sh.team === h.v.team && !S.rules.ff)) damageVeh(S, h.v, P.vdmg, b.owner, ev, b.shell, x, z); ev.push({ e: 'imp', x, y, z, nx: -b.vx, ny: 0, nz: -b.vz, m: 3, k: 'veh', pen: false, o: b.owner, w: b.wid }); }
    else if (h && h.kind === 'actor' && h.a && h.a.alive && (!sh || h.a.team !== sh.team)) VH.dmg(S, h.a, P.direct, sh, 'chest', b.vx * 0.001, b.vz * 0.001, ev, 'blast', b.wid);
    else { ev.push({ e: 'imp', x, y, z, nx: -b.vx, ny: 1, nz: -b.vz, m: 1, k: 'shell', pen: false, o: b.owner, w: b.wid }); const c = w && h && h.kind === 'prop' && w.cyls[h.cyl]; if (c && c.alive && (c.kind === 'pole' || (!c.col && c.r <= 0.3))) breakCyl(w, c, b.vx, b.vz, ev, 1.6); if (w && h && h.kind === 'box' && w.boxes[h.id] && w.boxes[h.id].car != null) carDamage(S, w, w.boxes[h.id].car, 800, b.owner, ev, x, y, z); } // 徹甲が電柱・細い木の幹に当たった: 折れる
    { const sp0 = Math.hypot(b.vx, b.vy, b.vz) || 1; S.blasts.push({ x: x - b.vx / sp0 * 0.15, y: y - b.vy / sp0 * 0.15, z: z - b.vz / sp0 * 0.15, r: 2.2, dmg: 55, fall: 1.2, kind: 'apimp', src: b.wid, by: b.owner, t: 0, shock: 7 }); } // 当たった面の少し手前（面の上だと見通しが地面でさえぎられた）
    return;
  }
  if (h && h.kind === 'actor' && h.a && h.a.alive && (!sh || h.a.team !== sh.team)) VH.dmg(S, h.a, P.direct, sh, h.part || 'chest', b.vx * 0.001, b.vz * 0.001, ev, 'blast', b.wid);
  // 爆発の点は当たった面の少し手前
  const sp = Math.hypot(b.vx, b.vy, b.vz) || 1;
  S.blasts.push({ x: x - b.vx / sp * 0.15, y: y - b.vy / sp * 0.15, z: z - b.vz / sp * 0.15, r: P.r, dmg: P.dmg, fall: P.fall || 1.4, kind: b.shell, src: b.wid, by: b.owner, t: 0, vr: P.vr, shock: P.shock });
}
// 機関銃の熱は、主砲を撃っている間も冷める
function coolOnly(g, M, dt, a, v, ev) {
  if (!M) return;
  g.heat = Math.max(0, g.heat - (g.lock ? M.cool * 1.6 : M.cool) * dt);
  if (g.lock && g.heat < 0.35) { g.lock = false; ev.push({ e: 'mountCool', id: a.id, v: v.id }); }
}
// 戦車の主砲: 1 発撃つと込め直し（reload 秒）。弾の種類を替えると込め直し
const _gm = [0, 0, 0], _gd = [0, 0, 0];
function mainGun(S, w, a, v, T, MG, mode, inp, dt, ev) {
  const g = v.gun;
  // 弾を替えると込め直し（最初は込めてある）
  if (g.mainMode !== mode) { if (g.mainMode != null) g.rl = Math.max(g.rl || 0, MG.reload); g.mainMode = mode; }
  if (g.rl > 0) { g.rl -= dt; if (g.rl <= 0) { g.rl = 0; ev.push({ e: 'mainReady', id: a.id, v: v.id }); } }
  if (!(inp && inp.fire) || g.rl > 0 || g.trigWas) { g.trigWas = !!(inp && inp.fire); return; }
  g.trigWas = true; g.rl = MG.reload; g.n++;
  const P = MG[mode];
  turretMuzzle(v, _gm, _gd); pullIn(S, w, v, _gm, _gd, T.len);
  S.bullets.push({ x: _gm[0], y: _gm[1], z: _gm[2], vx: _gd[0] * P.vel, vy: _gd[1] * P.vel, vz: _gd[2] * P.vel, pen: 9000, pen0: 9000, k: 1, owner: a.id, team: a.team, wid: T.gun, cal: '50bmg', am: 'ap', t: 0, dist: 0, pellet: false, tr: true, lag: 0, skip: a.id, less: false, shell: P.shell });
  ev.push({ e: 'shot', id: a.id, wid: T.gun, mount: v.id, main: true, x: _gm[0], y: _gm[1], z: _gm[2], dx: _gd[0], dy: _gd[1], dz: _gd[2], n: g.n });
}
// 戦車の弾の切り替え: 徹甲 → 榴弾 → 機関銃
export function vehAmmo(S, a, ev) {
  const v = a.veh ? vehById(S, a.veh.id) : null, s = seatOf(S, a);
  if (!v || !s || !s.gun || !MAIN[VEH[v.type].turret.gun]) return false;
  const L = ['ap', 'he', 'mg'], m = v.gunMode || 'ap';
  v.gunMode = L[(L.indexOf(m) + 1) % L.length];
  ev.push({ e: 'vehAmmo', id: a.id, v: v.id, mode: v.gunMode });
  return true;
}
