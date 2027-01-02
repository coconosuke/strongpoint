import { tkPlan } from './tkpose.js';
import { RLOAD, rocketAt } from './rocket.js';
// 人の骨の位置（手続きアニメ）。当たり判定（エンジン）と描画（レンダラー）で同じものを使う。
// 体の向き: ローカルで +Z が前、+Y が上、+X が左。世界へは yaw で回す（前 = (sin yaw, 0, cos yaw)）。
// 関節の位置を直接決め（足と腕は2本の骨のIK）、骨の向きは「始点→終点」と前向きのヒントから作る。
export const BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
export const NBONE = BONES.length;
export const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));

// 当たりのカプセル: [骨, 始点の比率(骨の長さに対して), 終点の比率, 半径, 部位]
export const HITCAPS = [
  ['head', 0.05, 0.75, 0.105, 'head'],
  ['neck', 0.0, 1.0, 0.06, 'neck'],
  ['chest', 0.05, 0.95, 0.15, 'chest'],
  ['spine', 0.0, 1.0, 0.14, 'belly'],
  ['pelvis', -0.6, 0.2, 0.15, 'pelvis'],
  ['uarmL', 0.05, 0.95, 0.055, 'arm'], ['farmL', 0.0, 0.95, 0.045, 'arm'],
  ['uarmR', 0.05, 0.95, 0.055, 'arm'], ['farmR', 0.0, 0.95, 0.045, 'arm'],
  ['thighL', 0.0, 1.0, 0.075, 'leg'], ['shinL', 0.0, 1.0, 0.055, 'leg'],
  ['thighR', 0.0, 1.0, 0.075, 'leg'], ['shinR', 0.0, 1.0, 0.055, 'leg'],
];

// ---- 小さなベクトルの道具（配列 [x,y,z]）----
const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sm = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// 軸まわりの回転（ロドリゲス）
function rotAxis(v, ax, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), d = dot(ax, v), cr = cross(ax, v);
  return [v[0] * c + cr[0] * s + ax[0] * d * (1 - c), v[1] * c + cr[1] * s + ax[1] * d * (1 - c), v[2] * c + cr[2] * s + ax[2] * d * (1 - c)];
}
// 2本の骨のIK: 根元 a から目標 t へ、長さ l1, l2。曲がる向きのヒント pole。戻り値: 中間の関節
function ik2(a, t, l1, l2, pole) {
  let d = sub(t, a); let L = len(d);
  const maxL = (l1 + l2) * 0.999;
  if (L > maxL) { d = mul(d, maxL / L); L = maxL; }
  if (L < 1e-4) L = 1e-4;
  const dn = mul(d, 1 / L);
  // 余弦定理
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = sub(pole, mul(dn, dot(pole, dn)));
  if (len(p) < 1e-5) p = Math.abs(dn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  p = norm(p);
  return add(a, add(mul(dn, x), mul(p, h)));
}

// 骨の枠: 位置(3) + 列 X(3) Y(3) Z(3) = 12
function frame(out, i, start, end, hint) {
  let y = sub(end, start); const L = len(y) || 1e-4; y = mul(y, 1 / L);
  let z = sub(hint, mul(y, dot(hint, y)));
  if (len(z) < 1e-5) z = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
  z = norm(z);
  const x = cross(y, z);
  const o = i * 12;
  out[o] = start[0]; out[o + 1] = start[1]; out[o + 2] = start[2];
  out[o + 3] = x[0]; out[o + 4] = x[1]; out[o + 5] = x[2];
  out[o + 6] = y[0]; out[o + 7] = y[1]; out[o + 8] = y[2];
  out[o + 9] = z[0]; out[o + 10] = z[1]; out[o + 11] = z[2];
  return L;
}

// 体の寸法（身長1.8m のとき）。s で拡大縮小
export const DIM = { hip: 0.92, ps: 0.23, sn: 0.33, nh: 0.17, shW: 0.18, shD: -0.035, hipW: 0.09, thigh: 0.44, shin: 0.42, ankle: 0.075, foot: 0.17, uarm: 0.29, farm: 0.26, hand: 0.17, neck: 0.08 };

// 武器の持ち方: 右手（握り）と左手（前の握り）の位置。銃の枠で（前+Z、上+Y、左+X）
export const HOLD = {
  rifle: { r: [0, -0.04, 0], l: [0.0, -0.035, 0.27], stock: -0.2 },
  smg: { r: [0, -0.04, 0], l: [0.0, -0.035, 0.2], stock: -0.17 },
  shotgun: { r: [0, -0.04, 0], l: [0.0, -0.05, 0.3], stock: -0.22 },
  pistol: { r: [0, -0.03, 0], l: [-0.02, -0.04, 0.0], stock: 0 },
  less: { r: [0, -0.04, 0], l: [0.0, -0.035, 0.24], stock: -0.2 },
  none: null,
};
// RPG の握り（guns.js の gripR・gripL）と、弾頭を下から支える左の手首の位置
const RPG_HOLD = { r: [-0.042, -0.095, -0.065], l: [-0.042, -0.08, 0.09] }, _rk = {};
const rkWrist = (c, f, u, l) => add(add(add(c, mul(u, -0.06)), mul(l, 0.035)), mul(f, -0.055));

/**
 * 姿勢を計算する。
 * p: { x,y,z, yaw, pitch, h(身長), stance(0立ち..1しゃがみ..2伏せ、連続), lean(-1..1), moveX, moveZ（ローカルの速さ m/s）, phase（歩きの位相）,
 *      hold: 'rifle'|'pistol'|...|'none', ads(0..1), low(0..1 ローレディ), reload(0..1 or -1), fire(0..1 撃った直後の跳ね),
 *      state: 'normal'|'hands'|'kneel'|'cuffed'|'down'|'dead'|'stun'|'cower'|'shield'|'carry', stateT（その状態の経過）, fallYaw, seed, throwT }
 * out: Float32Array(NBONE*12)。null なら目の位置だけを出す（倒れていない時。腕と足は目に関わらないので計算しない。0.1.161）。戻り値: { eye:[x,y,z], gun: {p, x,y,z}, muzzle }
 */
export function computePose(p, out) {
  const s = (p.h || 1.8) / 1.8;
  const D = DIM;
  const state = p.state || 'normal';
  // 倒れて這う（12-03）: crawlK 0..1。うつ伏せへ返り、腕で引き・足で押す（倒す前の立った形で手足を決めて、前へ倒す）
  const ck = state === 'down' ? clamp(p.crawlK || 0, 0, 1) : 0;
  const st = clamp(p.stance || 0, 0, 2) * (1 - ck);
  const crouch = clamp(st, 0, 1), prone = clamp(st - 1, 0, 1);
  const T = p.stateT || 0;
  // テイクダウン（takedown.js・tkpose.js）: 型ごとの腰・胴・頭・手足の行き先
  const tkA = p.tk && p.tk.r === 'a' && state !== 'dead' && state !== 'down' ? p.tk : null, tkV = p.tk && p.tk.r === 'v' ? p.tk : null;
  const TP = tkA || tkV ? tkPlan(p.tk, s, state, D) : null;
  const pitch = clamp(p.pitch || 0, -1.4, 1.4);
  const lean = clamp((p.lean || 0) + (TP && TP.ln || 0), -1, 1); // TP.ln: テイクダウンの体の横の傾き（頭どうしが重ならないよう、掛けた側は右・相手は左へ）
  // 動作（拘束・作業・拾う・取りつけ・包帯・無線・蹴る）。両手を使う動作では銃を胸の前に吊る
  const act = state === 'normal' || state === 'shield' ? (p.act || null) : null;
  const actT = clamp(p.actT || 0, 0, 1);
  const aP = p.actP || null;
  const free = act === 'cuff' || act === 'kneel' || act === 'grab' || act === 'place' || act === 'bandage' || act === 'mag' || act === 'peek' || act === 'swim' || !!tkA; // テイクダウンを掛けている間は両手（長い銃は胸の前に吊る）
  const hold0 = state === 'normal' || state === 'shield' ? (p.hold || 'none') : 'none';
  const hold = free ? 'none' : hold0;
  const H = HOLD[hold] || null;
  // 動作の始めに手を伸ばし、終わりに戻す（拘束: 寄ってひざをつき、0.2で相手の手を取り、0.9で離す）
  const reachK = act === 'swim' ? 1 : act === 'cuff' ? sm((actT - 0.04) / 0.16) * (1 - sm((actT - 0.9) / 0.1)) : act === 'knob' ? sm(actT / 0.8) : act ? sm(actT / 0.16) * (1 - sm((actT - 0.93) / 0.07)) : 0;
  // ひざをつく（片ひざ）: 作業・のぞく・拘束（相手が低い）
  const kneelW = (act === 'kneel' || act === 'peek' || (act === 'cuff' && aP && aP[1] < 0.85 * s)) ? sm(actT / 0.12) : 0;
  // 蹴り: 0〜0.4 ひざを上げる、0.4〜0.6 伸ばす、0.6〜1 戻す
  const kickUp = act === 'kick' ? sm(actT / 0.35) * (1 - sm((actT - 0.62) / 0.3)) : 0;
  const kickExt = act === 'kick' ? Math.sin(Math.PI * clamp((actT - 0.3) / 0.38, 0, 1)) : 0;
  // ---- 下半身
  const spd = Math.hypot(p.moveX || 0, p.moveZ || 0);
  const ph = p.phase || 0;
  const walkAmt = clamp(spd / 1.2, 0, 1) * (1 - prone);
  const runAmt = clamp((spd - 2.6) / 1.8, 0, 1);
  const bob0 = -Math.abs(Math.cos(ph)) * 0.025 * walkAmt * s - runAmt * 0.04 * s; // 前の上下（目の高さはこれのまま: 一人称の揺れと弾の出所を変えない）
  // 歩きの周期（12-10 15:23「移動している姿は上下左右の揺れなどがなく、足も後ろ歩きのような動きで地面をスライドするように動いている」）:
  //  前は足が浮いている間に後ろへ・地面にある間に前へ動いていた（後ろ歩き）うえ、歩幅が体の進みより短く足が地面を滑っていた。
  //  今は 1 周期（2 歩）の中で、地面にある間（割合 β）は体の進みとちょうど同じ速さで後ろへ動き（滑らない）、浮いている間に前へ振り出す。
  //  β は歩幅から（足が地面にある間に足の下を体が通る長さを 0.85m まで: 歩き 0.5〜0.6・走り 0.35・全力 0.2。残りは両足が浮く）
  const stepL = Math.max(0.3, p.stepL || 0.8), gA = clamp(spd / 0.35, 0, 1) * (1 - prone);
  const beta = clamp(0.85 * s / (2 * stepL), 0.2, 0.62), Ls = beta * 2 * stepL;
  const uL = (((ph / (2 * Math.PI)) % 1) + 1) % 1, uR = (uL + 0.5) % 1;
  // 腰の上下: 歩きは片足で立つ真ん中で高く・両足の時に低い（2.2cm）。走りは逆に着いて沈み、宙で高い（4.8cm）。左右: 立っている足の側へ（±2cm）
  //  （歩きから走りへは山の位置をずらしてつなぐ: 足し合わせると途中で打ち消して揺れが消えた）
  const gc = Math.cos(4 * Math.PI * (uL - beta / 2) + Math.PI * runAmt);
  const bob = -gA * s * (0.022 + 0.026 * runAmt) * (1 - gc) / 2 - runAmt * 0.04 * s;
  const sway = gA * s * 0.02 * (1 - 0.55 * runAmt) * Math.cos(2 * Math.PI * (uL - beta / 2));
  let pelvisY = D.hip * s * (1 - crouch) + 0.6 * s * crouch + bob;
  let torsoBend = 0.05 + crouch * 0.28 + runAmt * 0.25; // 前かがみ（ラジアン）
  if (hold !== 'none') torsoBend += 0.04;
  const kneel = state === 'kneel' || state === 'cuffed';
  const down = state === 'down' || state === 'dead';
  if (kneel) { const k = sm(T / 0.8); pelvisY = lerpN(pelvisY, 0.62 * s, k); torsoBend = lerpN(torsoBend, -0.05, k); }
  if (state === 'cower' || state === 'stun') { const k = sm(T / 0.5); pelvisY = lerpN(pelvisY, 0.55 * s, k); torsoBend = lerpN(torsoBend, 0.75, k); }
  if (kneelW > 0 && crouch > 0.5) {
    // 片ひざ: 腰を下げ、手元（低いほど深く）へ体を傾ける
    pelvisY = lerpN(pelvisY, 0.5 * s, kneelW);
    const low = aP ? clamp((0.9 * s - aP[1]) / (0.8 * s), 0, 1) : 0.3;
    // 拘束は背すじを立てたまま（相手の背中に顔が近づきすぎない）
    // 作業: 手元が低いほど深く前へ（錠の高さならほぼ立てたまま）
    if (act === 'cuff') torsoBend = lerpN(torsoBend, 0.24, kneelW); else torsoBend = lerpN(torsoBend, 0.12 + 0.42 * low, kneelW);
  }
  if (act === 'grab') torsoBend += 0.45 * Math.sin(Math.PI * clamp((actT - 0.05) / 0.8, 0, 1));
  if (act === 'place') torsoBend += 0.08 * reachK;
  if (act === 'kick') torsoBend -= 0.16 * kickExt;
  // 引きずる: 腰を少し落として前かがみ（低い所の襟をつかむ）
  if (act === 'drag') { torsoBend += 0.3; pelvisY -= 0.1 * s; }
  // 車の席に座る（12-04）: 腰は床から 0.47m（座面）。背すじは少し後ろへ（荷台で銃を持つ席は少し前へ）
  //  番号: 1 車の運転・2 車の中・3 荷台（銃）・4 バギーの運転（またがって前かがみ）・5 バギーの後ろ（またがって銃）・6 銃座（立つ）
  const seat = state === 'normal' || state === 'shield' ? (p.seat | 0) : 0;
  const sitting = seat > 0 && seat !== 6, straddle = seat === 4 || seat === 5;
  if (sitting) { pelvisY = 0.47 * s; torsoBend = seat === 3 || seat === 5 ? 0.12 : seat === 4 ? 0.28 : -0.06; }
  // 自分が一人称で運転している時の、見える体だけ（render/actors.js が渡す。0.1.162）: 背の倒れ・腰の高さ・手首の場所を車種に合わせる。当たり・ボットの目の計算では渡さない
  const FP = sitting ? p.fp || null : null;
  if (FP) { pelvisY = FP.py * s; torsoBend = FP.bend; }
  if (TP) { pelvisY += TP.py; torsoBend += TP.bend; }
  // ローカルでの関節
  const fwd = v3(0, 0, 1), up = v3(0, 1, 0), left = v3(1, 0, 0);
  let P = v3(0, pelvisY, 0);
  if (TP) { P[0] += TP.px || 0; P[2] += TP.pz || 0; }
  const swayK = sitting || kneel || down ? 0 : 1;
  P[0] += sway * swayK; // 立っている足の側へ（ローカルの +x は左）
  // 伏せ: 体を前に倒す（腰を支点に）
  let tUp = rotAxis(up, left, torsoBend);
  // 体の傾き（リーン）: 前の軸まわり
  // lean > 0 は右へ（ローカルの +x は左なので、前の軸まわりに＋に回すと右へ倒れる）
  const leanAng = lean * 0.36;
  tUp = rotAxis(tUp, fwd, leanAng);
  P = madd(P, left, -lean * 0.07 * s);
  // 伏せの混ぜ: 胴が水平に近づく
  if (prone > 0) {
    const proneUp = norm(v3(0, 0.05, 1));
    tUp = norm(lerp3(tUp, proneUp, sm(prone)));
    P = lerp3(P, v3(0, 0.16 * s, -0.55 * s), sm(prone));
  }
  // 伏せへ（と伏せから）の途中: 胴をさらに前へ落として
  //  ひざをつき、左手を前の地面につく（体を支える）。途中の山 pb = sin(π·伏せの進み)。這っている時・倒れている時は使わない
  const pb = state === 'normal' && !ck && prone > 0.02 && prone < 0.98 ? Math.sin(Math.PI * prone) : 0;
  if (pb > 0) { tUp = norm(rotAxis(tUp, left, 0.55 * pb)); P = madd(P, v3(0, 1, 0), -0.18 * s * pb); }
  // 伏せたままのリーン: 腰を中心に胴を横へ振り、少し転がる（頭が横へ 0.3m ほど出る）
  if (prone > 0 && lean) {
    const pk = sm(prone);
    tUp = rotAxis(tUp, up, -lean * 0.5 * pk);
    P = madd(P, left, -lean * 0.1 * s * pk);
  }
  // 胸は狙いの上下に少しついていく
  const aimP = pitch * (hold !== 'none' ? 1 : 0.4);
  const spineUp = rotAxis(tUp, left, -aimP * 0.25 * (1 - prone));
  const S = madd(P, spineUp, D.ps * s);
  const chestUp = rotAxis(spineUp, left, -aimP * 0.3 * (1 - prone));
  let N = madd(S, chestUp, D.sn * s);
  // 頭: 狙いの向きを見る
  let headFwd = norm(v3(0, Math.sin(pitch), Math.cos(pitch)));
  if (prone > 0) headFwd = norm(lerp3(headFwd, norm(v3(0, Math.sin(pitch) + 0.2, 1)), prone));
  let headUp = norm(sub(up, mul(headFwd, dot(up, headFwd))));
  headUp = rotAxis(headUp, headFwd, leanAng * (0.6 + 0.4 * prone));
  // テイクダウン: 首の反り（上 +）と傾き。首の反りは実物の範囲（0.5 rad まで）
  if (TP && (TP.hp || TP.hr)) { headFwd = norm(rotAxis(headFwd, left, -clamp(TP.hp, -0.6, 0.55))); headUp = norm(sub(up, mul(headFwd, dot(up, headFwd)))); headUp = norm(rotAxis(headUp, headFwd, TP.hr)); }
  if (state === 'cuffed' || state === 'kneel') headFwd = norm(v3(0, -0.15, 1));
  if (state === 'cower' || state === 'stun') { headFwd = norm(v3(0, -0.6, 0.8)); headUp = norm(v3(0, 0.8, 0.6)); }
  // 這う: 前へ倒したあと前を見るように、立った形では上を向く
  if (ck > 0) { headFwd = norm(lerp3(headFwd, v3(0, 0.82, 0.57), ck)); headUp = norm(lerp3(headUp, v3(0, 0.57, -0.82), ck)); headUp = norm(sub(headUp, mul(headFwd, dot(headUp, headFwd)))); }
  const neckTop = madd(N, norm(lerp3(chestUp, headUp, 0.5)), D.neck * s);
  const Hc = madd(neckTop, headUp, (D.nh - D.neck) * s);
  const eye = madd(madd(Hc, headFwd, 0.085 * s), headUp, 0.025 * s);
  // 目は前の上下のまま（腰の新しい上下・左右の揺れは体の見た目と当たりだけ。一人称の画面と弾の出所は揺らさない）
  eye[0] -= sway * swayK; eye[1] -= bob - bob0;
  if (!out && !down) { // 目だけ（下の「床の傾き」「世界へ」と同じ式）
    const g = p.gp || 0, r = p.gr || 0, cy = Math.cos(p.yaw || 0), sy = Math.sin(p.yaw || 0); let v = eye;
    if (g || r) { const cp = Math.cos(g), sp = Math.sin(g), cr = Math.cos(r), sr = Math.sin(r), y1 = v[1] * cp + v[2] * sp, z1 = -v[1] * sp + v[2] * cp; v = [v[0] * cr - y1 * sr, v[0] * sr + y1 * cr, z1]; }
    return { eye: [v[0] * cy + v[2] * sy + p.x, v[1] + p.y, -v[0] * sy + v[2] * cy + p.z] };
  }
  // 肩・腰
  const chestLeft = norm(cross(chestUp, cross(left, chestUp)));
  const chestFwd = norm(cross(chestLeft, chestUp));
  const shL = madd(madd(N, chestLeft, D.shW * s), chestUp, D.shD * s);
  const shR = madd(madd(N, chestLeft, -D.shW * s), chestUp, D.shD * s);
  // 腰のひねり: 前へ出した足の側の腰が前へ（歩き ±0.08 rad・走り ±0.12）。進む向きの前後の成分だけ（横歩きはひねらない）。胸は狙いのまま（逆へひねる形）
  const twist = sitting || down || prone > 0.5 ? 0 : gA * (0.08 + 0.04 * runAmt) * Math.cos(2 * Math.PI * uL) * ((p.moveZ || 0) / Math.max(0.05, spd));
  const pelLeft = norm(madd(norm(cross(tUp, cross(left, tUp))), fwd, twist));
  const hipL = madd(madd(P, pelLeft, D.hipW * s), tUp, -0.03 * s);
  const hipR = madd(madd(P, pelLeft, -D.hipW * s), tUp, -0.03 * s);
  // ---- 足（IK）
  const legL = D.thigh * s, legS = D.shin * s;
  let ankL, ankR, kneeHintL = v3(0.1, 0, 1), kneeHintR = v3(-0.1, 0, 1);
  const mvx = p.moveX || 0, mvz = p.moveZ || 0;
  const mdir = spd > 0.05 ? norm(v3(-mvx, 0, mvz)) : v3(0, 0, 1); // moveX は右が +（move.js）。ここの +x は左
  const footY = D.ankle * s;
  // 片足の位置（o = 0 左・π 右）: 地面にある間は Ls/2 前から Ls/2 後ろへ一定の速さで（体の進みと同じ）、浮いている間に前へ振り出す（持ち上げは真ん中で最も高い）
  const gait = (o) => {
    const u = o ? uR : uL;
    let z, lift = 0;
    if (u < beta) z = Ls * (0.5 - u / beta);
    else { const v = (u - beta) / (1 - beta), e = v * v * (3 - 2 * v); z = Ls * (-0.5 + e); lift = Math.sin(Math.PI * v) * (0.08 + runAmt * 0.16) * s; }
    return add(mul(mdir, z * gA), v3(0, lift * gA, 0));
  };
  if (straddle) {
    // またがる: 足は左右の足台（少し前）。ひざは外と前へ
    ankL = v3(0.3 * s, footY, 0.1 * s); ankR = v3(-0.3 * s, footY, 0.1 * s);
    kneeHintL = v3(1, 0.5, 1); kneeHintR = v3(-1, 0.5, 1);
  } else if (sitting && seat === 1) {
    // 運転席の足（12-04 03:43「座っている体を作り込んで」）: 左足は左の足置き、右足はかかとを床につけてペダルへ。
    //  アクセル（右寄り）を踏むとつま先が前・下へ、ブレーキはアクセルの左へずらして踏む
    const th = p.thr || 0, gas = Math.max(0, th), brk = Math.max(0, -th);
    ankL = v3(D.hipW * s * 1.6, footY + 0.02 * s, 0.4 * s);
    ankR = v3((-D.hipW * 0.9 + 0.1 * brk) * s, footY + (0.03 - 0.03 * gas - 0.02 * brk) * s, (0.5 + 0.06 * gas + 0.05 * brk) * s);
    kneeHintL = v3(0.3, 0.6, 1); kneeHintR = v3(-0.05, 0.6, 1);
    if (FP && FP.leg) { ankL[2] += FP.leg * s; ankR[2] += FP.leg * s; }
  } else if (sitting) {
    // 座った足: ひざを曲げて足を前の床に
    ankL = v3(D.hipW * s * 1.25, footY, 0.44 * s); ankR = v3(-D.hipW * s * 1.25, footY, 0.44 * s);
    kneeHintL = v3(0.1, 0.6, 1); kneeHintR = v3(-0.1, 0.6, 1);
  } else if (prone > 0.01) {
    ankL = madd(madd(P, tUp, -0.95 * s), pelLeft, 0.16 * s); ankL[1] = 0.1 * s;
    ankR = madd(madd(P, tUp, -0.95 * s), pelLeft, -0.16 * s); ankR[1] = 0.1 * s;
    const crawl = act === 'swim' ? 0 : Math.sin(ph) * 0.12 * s * clamp(spd / 0.4, 0, 1);
    ankL = madd(ankL, tUp, crawl); ankR = madd(ankR, tUp, -crawl);
    // 泳ぐ（12-11）: 平泳ぎの足。腕を開いてかく間にかかとを腰へ寄せて開き（ひざを曲げる）、腕を前へ伸ばす時に後ろへけってそろえる
    if (act === 'swim') {
      const q = actT, rec = sm((q - 0.45) / 0.25) * (1 - sm((q - 0.82) / 0.14));
      ankL = madd(madd(P, tUp, (-0.95 + 0.34 * rec) * s), pelLeft, (0.11 + 0.2 * rec) * s); ankL[1] = (0.1 + 0.14 * rec) * s;
      ankR = madd(madd(P, tUp, (-0.95 + 0.34 * rec) * s), pelLeft, (-0.11 - 0.2 * rec) * s); ankR[1] = (0.1 + 0.14 * rec) * s;
      kneeHintL = v3(0.4, -1, 0); kneeHintR = v3(-0.4, -1, 0);
    }
    kneeHintL = v3(0, -1, 0); kneeHintR = v3(0, -1, 0);
    const standL = add(v3(D.hipW * s, footY, 0.03 * s), gait(0)), standR = add(v3(-D.hipW * s, footY, -0.03 * s), gait(Math.PI));
    const k = sm(prone);
    ankL = lerp3(standL, ankL, k); ankR = lerp3(standR, ankR, k);
  } else if (kneel) {
    const k = sm(T / 0.8);
    const stL = v3(D.hipW * s, footY, 0.02), stR = v3(-D.hipW * s, footY, -0.02);
    // ひざをついて、すねが床に
    const kL = v3(D.hipW * s, footY, -0.48 * s), kR = v3(-D.hipW * s, footY, -0.48 * s);
    ankL = lerp3(stL, kL, k); ankR = lerp3(stR, kR, k);
    kneeHintL = v3(0, -0.4, 1); kneeHintR = v3(0, -0.4, 1);
  } else if (crouch > 0.01) {
    // しゃがみ: 左足を前、右ひざを下げる
    // しゃがんで歩く: 前後に開いた足（止まっている時の形）は歩くほど閉じ、足は立って歩く時と同じ周期で運ぶ（滑らない）
    const stg = 1 - gA;
    const cL = add(v3(D.hipW * s * 1.1, footY, (0.04 + 0.3 * stg) * s), gait(0));
    const cR = add(v3(-D.hipW * s * 1.2, footY, (-0.04 - 0.32 * stg) * s), gait(Math.PI));
    const stL = add(v3(D.hipW * s, footY, 0.03 * s), gait(0)), stR = add(v3(-D.hipW * s, footY, -0.03 * s), gait(Math.PI));
    const k = sm(crouch);
    ankL = lerp3(stL, cL, k); ankR = lerp3(stR, cR, k);
    if (spd < 0.1) ankR[1] = lerpN(ankR[1], footY + 0.12 * s, k);
    // 片ひざ: 右ひざを床に、すねを後ろへ
    if (kneelW > 0) { ankR = lerp3(ankR, v3(-D.hipW * s * 1.15, footY * 0.8, -0.44 * s), kneelW); ankL = lerp3(ankL, v3(D.hipW * s * 1.15, footY, 0.4 * s), kneelW); kneeHintR = norm(lerp3(kneeHintR, v3(0, -0.9, 0.4), kneelW)); }
  } else {
    ankL = add(v3(D.hipW * s, footY, 0.03 * s), gait(0));
    ankR = add(v3(-D.hipW * s, footY, -0.03 * s), gait(Math.PI));
    if (spd < 0.1 && hold !== 'none') { ankL[2] += 0.1 * s; ankR[2] -= 0.08 * s; ankR[0] -= 0.03 * s; }
  }
  if (state === 'cower' || state === 'stun') { const k = sm(T / 0.5); ankL = lerp3(ankL, v3(D.hipW * s * 1.4, footY, 0.12 * s), k); ankR = lerp3(ankR, v3(-D.hipW * s * 1.4, footY, 0.0), k); }
  // 蹴り: 右ひざを上げてから、かかとで扉（腰より下）を前へ押し出す
  if (kickUp > 0) {
    const chamber = v3(-D.hipW * s, 0.42 * s, 0.12 * s), ext = v3(-D.hipW * s * 0.8, 0.5 * s, 0.78 * s);
    ankR = lerp3(ankR, lerp3(chamber, ext, kickExt), kickUp);
    kneeHintR = norm(lerp3(kneeHintR, v3(0, 0.6, 1), kickUp));
    ankL = madd(ankL, v3(0, 0, 1), -0.08 * s * kickUp);
  }
  // 跳んでいる: ひざを曲げて足を引き上げる（左を高く）。乗り越え: 越える弧の間、両足をそろえて右へ振り上げる（片手をついて横へ越える形）
  const airK = clamp(p.air || 0, 0, 1) * (1 - prone), vu = p.vaultU == null ? -1 : p.vaultU;
  const varc = vu >= 0 ? Math.sin(Math.PI * Math.min(1, vu * 1.15)) : 0;
  if (airK > 0) {
    ankL = madd(madd(ankL, up, 0.24 * s * airK), fwd, -0.05 * s * airK); ankR = madd(madd(ankR, up, 0.15 * s * airK), fwd, 0.05 * s * airK);
    kneeHintL = norm(lerp3(kneeHintL, v3(0, -0.2, 1), airK)); kneeHintR = norm(lerp3(kneeHintR, v3(0, -0.2, 1), airK));
  }
  if (varc > 0) {
    const swing = v3(-0.2 * s, 0.34 * s, 0.06 * s);
    ankL = madd(ankL, swing, varc); ankR = madd(ankR, swing, varc * 0.85);
    kneeHintL = norm(lerp3(kneeHintL, v3(-0.4, 0, 1), varc)); kneeHintR = norm(lerp3(kneeHintR, v3(-0.4, 0, 1), varc));
  }
  // 這う足: 片足ずつひざを横へ曲げて引き寄せ、床を押す（かきに合わせて左右交互）。止まっていれば伸ばしたまま
  const cmv = ck > 0 ? clamp(spd / 0.2, 0, 1) : 0;
  if (ck > 0) {
    const kL = (0.5 + 0.5 * Math.sin(ph)) * cmv, kR = (0.5 - 0.5 * Math.sin(ph)) * cmv;
    const cL = v3((D.hipW + 0.03 + 0.2 * kL) * s, footY + (-0.06 + 0.46 * kL) * s, 0.02 * s);
    const cR = v3(-(D.hipW + 0.03 + 0.2 * kR) * s, footY + (-0.06 + 0.46 * kR) * s, 0.02 * s);
    ankL = lerp3(ankL, cL, ck); ankR = lerp3(ankR, cR, ck);
    kneeHintL = norm(lerp3(kneeHintL, v3(1, 0, 0.7), ck)); kneeHintR = norm(lerp3(kneeHintR, v3(-1, 0, 0.7), ck));
  }
  if (TP && TP.lw > 0) {
    if (TP.ankL) { ankL = lerp3(ankL, TP.ankL, TP.lw); if (TP.khL) kneeHintL = norm(lerp3(kneeHintL, TP.khL, TP.lw)); }
    if (TP.ankR) { ankR = lerp3(ankR, TP.ankR, TP.lw); if (TP.khR) kneeHintR = norm(lerp3(kneeHintR, TP.khR, TP.lw)); }
  }
  const kneeL = ik2(hipL, ankL, legL, legS, kneeHintL);
  const kneeR = ik2(hipR, ankR, legL, legS, kneeHintR);
  // つま先
  let toeDirL = prone > 0.5 ? norm(v3(0, -1, -0.2)) : kneel ? norm(v3(0, 0.1, -1)) : v3(0, 0, 1);
  let toeDirR = prone > 0.5 ? norm(v3(0, -1, -0.2)) : kneel ? norm(v3(0, 0.1, -1)) : v3(-0.05, 0, 1);
  const toeL = madd(ankL, toeDirL, D.foot * s), toeR = madd(ankR, toeDirR, D.foot * s);
  // ---- 腕
  const ua = D.uarm * s, fa = D.farm * s;
  let wristL, wristR, handDirL = v3(0, -1, 0), handDirR = v3(0, -1, 0), elbowHintL = v3(0.6, -1, -0.2), elbowHintR = v3(-0.6, -1, -0.2);
  let gun = null, shield = null, RK = null, rocket = null;
  // 狙いの向き（ローカル）
  const aimDir = norm(v3(0, Math.sin(pitch), Math.cos(pitch)));
  if (H) {
    // 銃の位置: 右肩の前。ADSで目の高さへ。ローレディで下げる
    const ads = clamp(p.ads || 0, 0, 1), low = clamp(p.low || 0, 0, 1);
    const isPistol = hold === 'pistol';
    let gp = madd(madd(madd(shR, chestFwd, (isPistol ? 0.36 : 0.12) * s), chestUp, -0.03 * s), chestLeft, (isPistol ? 0.16 : 0.03) * s);
    // ADS: 銃の線を目の前へ
    const adsP = madd(madd(eye, aimDir, (isPistol ? 0.42 : 0.2) * s), headUp, -0.055 * s);
    gp = lerp3(gp, madd(adsP, chestLeft, isPistol ? 0 : -0.0), ads);
    let gf = aimDir;
    // ローレディ: 銃口を下げる
    if (low > 0) { gf = norm(lerp3(gf, norm(v3(0.15, -0.75, 0.6)), low)); gp = madd(gp, chestUp, -0.12 * s * low); }
    // 走り（ダッシュ）: 銃を斜めに
    if (runAmt > 0) { gf = norm(lerp3(gf, norm(v3(0.5, -0.35, 0.7)), runAmt * 0.8)); gp = madd(gp, chestUp, -0.1 * s * runAmt); }
    // リロード: 銃を傾けて下げる
    const rl = p.reload == null ? -1 : p.reload;
    // RPG（0.1.161）: 筒は右の肩に載せる。込める間は、肩から下ろして右の腰の横へ引き、先を左手の前へ上げて向ける（伏せている時は、床の近くで寝かせたまま）
    if (p.rocket && !isPistol) { gp = madd(madd(gp, chestUp, 0.115 * s * (1 - ads) * (1 - prone)), chestLeft, 0.042 * s * (1 - ads)); if (rl >= 0) RK = rocketAt(rl, _rk); }
    if (RK) { const k = RK.k; gp = lerp3(gp, add(shR, v3(lerpN(0.02, -0.06, prone) * s, lerpN(-0.4, -0.02, prone) * s, lerpN(-0.02, -0.24, prone) * s)), k); gf = norm(lerp3(gf, norm(v3(0.36, lerpN(0.62, 0.1, prone), 0.72)), k)); }
    let gUp = norm(sub(up, mul(gf, dot(up, gf))));
    if (RK) {
      // 左手が筒の先へ届かない姿勢では、届くところまで筒を引く
      const g0 = norm(cross(gUp, gf)), c = add(add(gp, mul(g0, RLOAD.x)), mul(gf, RLOAD.grip + RK.off)), w = rkWrist(c, gf, gUp, g0), d = sub(w, shL), l = len(d), m = (ua + fa) * 0.96;
      if (RK.h > 1 && l > m) gp = madd(gp, d, -(1 - m / l) * RK.k);
    } else if (rl >= 0) { const k = Math.sin(Math.PI * clamp(rl, 0, 1)); gp = madd(madd(gp, chestUp, -0.06 * s * k), chestFwd, -0.03 * k); gUp = rotAxis(gUp, gf, 0.5 * k); }
    // 撃った直後の跳ね
    const fk = clamp(p.fire || 0, 0, 1);
    gp = madd(gp, gf, -0.025 * fk * s);
    gf = norm(madd(gf, gUp, 0.08 * fk));
    if (state === 'shield') {
      // 盾: 左手で胸の前に。拳銃は盾の右の縁。ADSでは盾を少し下げて、拳銃を盾の上の角から
      const hipS = madd(madd(shR, chestFwd, 0.42 * s), chestLeft, -0.12 * s);
      gp = lerp3(hipS, madd(adsP, chestLeft, -0.05 * s), ads);
      shield = { p: madd(madd(madd(shL, chestFwd, 0.47 * s), chestLeft, -0.14 * s), chestUp, (-0.27 - 0.12 * ads) * s), f: chestFwd, u: chestUp, l: chestLeft };
    }
    const gl = norm(cross(gUp, gf)); // 銃の左
    gun = { p: gp, f: gf, u: gUp, l: gl };
    const toW = (o) => add(add(add(gp, mul(gl, o[0] * s)), mul(gUp, o[1] * s)), mul(gf, o[2] * s));
    wristR = toW(p.rocket && !isPistol ? RPG_HOLD.r : H.r); handDirR = norm(add(gf, mul(gUp, -0.6)));
    if (RK) {
      // 左手: 前の握り → 腰の後ろの袋 → 弾頭を下から支えて筒の先へ → 差し込む → 回して止める → 前の握りへ。弾頭の置き場所は手から決める
      const t = clamp(RK.h - 1, 0, 1), tip = add(add(gp, mul(gl, RLOAD.x)), mul(gf, RLOAD.grip + RK.off)), front = toW(RPG_HOLD.l);
      const bag = madd(madd(madd(N, chestUp, -0.34 * s), chestLeft, 0.2 * s), chestFwd, -0.17 * s), c = madd(madd(lerp3(bag, tip, t), chestLeft, (0.13 + 0.15 * prone) * s * Math.sin(Math.PI * t)), chestFwd, 0.04 * s * Math.sin(Math.PI * t)); // 伏せている時は、肩を避けて外を回す
      const rf = norm(lerp3(norm(madd(madd(chestUp, chestFwd, 0.35), chestLeft, 0.15)), gf, t)), ru = norm(sub(gUp, mul(rf, dot(gUp, rf)))), r0 = norm(cross(ru, rf)), w = rkWrist(c, rf, ru, r0);
      wristL = RK.h < 1 ? lerp3(front, bag, RK.h) : lerp3(w, front, RK.b); handDirL = norm(add(add(mul(rf, 0.75), mul(ru, 0.3)), mul(r0, -0.45)));
      if (RK.h < 1 || RK.b > 0) { const q = RK.h < 1 ? 1 - RK.h : RK.b; handDirL = norm(lerp3(handDirL, norm(add(gf, mul(gl, -0.4))), q)); }
      if (RK.on && act !== 'drag') rocket = { d: sub(c, w), f: rf, u: ru, l: r0 };
    } else if (rl >= 0 && rl < 0.75 && hold !== 'pistol') {
      // 左手は弾倉へ（下に下りて戻る）
      const k = Math.sin(Math.PI * clamp(rl / 0.75, 0, 1));
      wristL = lerp3(toW([0.02, -0.12, 0.1]), madd(madd(N, chestUp, -0.42 * s), chestLeft, 0.12 * s), k);
      handDirL = v3(0, -1, 0.3);
    } else if (state === 'shield') {
      wristL = madd(madd(madd(shL, chestFwd, 0.41 * s), chestUp, (-0.2 - 0.12 * clamp(p.ads || 0, 0, 1)) * s), chestLeft, -0.06 * s); handDirL = norm(v3(-0.3, 0.9, 0.2));
    } else { wristL = toW(p.rocket && !isPistol ? RPG_HOLD.l : H.l); handDirL = norm(add(gf, mul(gl, -0.4))); }
    elbowHintL = norm(v3(0.8, -1, -0.2)); elbowHintR = norm(v3(-1.0, -0.8, -0.4));
    // 弾頭を支えている左手は、無線・扉・壁へ伸ばさない（乗り越える間も、両手で持ったまま越える。一人称と同じ）
    const held = !!rocket;
    // 無線（TOCへ報告）: 左手を肩の無線へ
    if (act === 'radio' && !held) {
      const rp = madd(madd(madd(shL, chestUp, -0.04 * s), chestFwd, 0.07 * s), chestLeft, -0.05 * s);
      wristL = lerp3(wristL, rp, reachK); handDirL = norm(lerp3(handDirL, v3(-0.4, 0.8, 0.2), reachK)); elbowHintL = norm(lerp3(elbowHintL, v3(1, -0.2, 0.2), reachK));
    }
    // 扉: 左手をノブへ伸ばす（銃は右手のまま）
    if (act === 'knob' && aP && !held) {
      let tgt = v3(aP[0], aP[1], aP[2]);
      const off = sub(tgt, shL), dl = len(off), maxR = (ua + fa) * 0.97;
      if (dl > maxR) tgt = madd(shL, off, maxR / dl);
      wristL = lerp3(wristL, tgt, reachK); handDirL = norm(lerp3(handDirL, norm(off), reachK)); elbowHintL = norm(lerp3(elbowHintL, v3(1, -0.6, 0), reachK));
    }
    // 乗り越え: 越え始めから半ばまで、左手を物の上につく（銃は右手）
    if (vu >= 0 && p.vaultP && !held) {
      const k = sm((vu - 0.04) / 0.12) * (1 - sm((vu - 0.5) / 0.15));
      if (k > 0) {
        let tgt = v3(p.vaultP[0], p.vaultP[1], p.vaultP[2]);
        const off = sub(tgt, shL), dl = len(off), maxR = (ua + fa) * 0.97;
        if (dl > maxR) tgt = madd(shL, off, maxR / dl);
        wristL = lerp3(wristL, tgt, k); handDirL = norm(lerp3(handDirL, v3(0, -1, 0.3), k)); elbowHintL = norm(lerp3(elbowHintL, v3(1, 0.2, -0.3), k));
      }
    }
    // 引きずる: 左手を倒れた人の胸元へ（届く所まで伸ばす）。銃は右手で下げたまま
    if (act === 'drag' && aP) {
      let tgt = v3(aP[0], aP[1], aP[2]);
      const off = sub(tgt, shL), dl = len(off), maxR = (ua + fa) * 0.97;
      if (dl > maxR) tgt = madd(shL, off, maxR / dl);
      wristL = tgt; handDirL = norm(off); elbowHintL = norm(v3(1, -0.3, -0.5));
    }
    // 扉を開ける・閉める: 左手をノブへ伸ばして戻す（銃は右手）
    if ((p.gest === 'push' || p.gest === 'grab') && p.gestP && !held) {
      const g = Math.sin(Math.PI * clamp(p.gestT || 0, 0, 1));
      let tgt = v3(p.gestP[0], p.gestP[1], p.gestP[2]);
      const off = sub(tgt, shL), dl = len(off), maxR = (ua + fa) * 0.95;
      if (dl > maxR) tgt = madd(shL, off, maxR / dl);
      wristL = lerp3(wristL, tgt, g); handDirL = norm(lerp3(handDirL, norm(off), g));
    }
    // 近接武器を振る（12-04 16:38）: 右手を振りかぶり（突く時は引き）、前へ振り抜いて戻す。戦斧は左手も柄に添える
    if (p.gest === 'swing') {
      const u = clamp(p.gestT || 0, 0, 1), c = p.gestC || 'chop', sq = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
      const back = c === 'stab' ? madd(madd(shR, chestFwd, 0.05 * s), chestUp, -0.18 * s) : c === 'slash' ? madd(madd(madd(shR, chestUp, 0.1 * s), chestFwd, 0.05 * s), chestLeft, -0.2 * s) : madd(madd(shR, chestUp, 0.25 * s), chestFwd, -0.05 * s);
      const hit = c === 'stab' ? madd(madd(madd(shR, chestFwd, 0.62 * s), chestUp, -0.1 * s), chestLeft, 0.15 * s) : c === 'slash' ? madd(madd(madd(shR, chestFwd, 0.5 * s), chestUp, -0.25 * s), chestLeft, 0.45 * s) : madd(madd(madd(shR, chestFwd, 0.55 * s), chestUp, -0.3 * s), chestLeft, 0.18 * s);
      const hu = 0.32, k1 = sq(u / (hu * 0.6)), k2 = sq((u - hu * 0.6) / (hu * 0.4)), k3 = sq((u - hu - 0.1) / 0.5), on = Math.max(k1, k2) * (1 - k3);
      let t = lerp3(wristR, back, k1); t = lerp3(t, hit, k2); t = lerp3(t, wristR, k3);
      wristR = t; handDirR = norm(lerp3(handDirR, chestFwd, on));
      if (c === 'heavy') wristL = lerp3(wristL, madd(wristR, chestUp, -0.2 * s), on);
    }
  } else if (free) {
    // ---- 両手で行う動作
    let T0 = aP ? v3(aP[0], aP[1], aP[2]) : madd(madd(P, chestFwd, 0.45 * s), chestUp, 0.25 * s);
    // 届く所まで（肩から腕の長さ）
    const midSh = lerp3(shL, shR, 0.5), off0 = sub(T0, midSh), d0 = len(off0), maxR = (ua + fa) * 0.92;
    if (d0 > maxR) T0 = madd(midSh, off0, maxR / d0);
    const dirT = norm(v3(T0[0], 0, Math.abs(T0[2]) < 0.05 ? 0.3 : T0[2]));
    const sideT = v3(dirT[2], 0, -dirT[0]); // 目標に向かって左
    const restL = madd(madd(shL, chestUp, -0.46 * s), chestFwd, 0.12 * s), restR = madd(madd(shR, chestUp, -0.46 * s), chestFwd, 0.12 * s);
    const wig = (f, o) => Math.sin(actT * f + o) * 0.016 * s;
    let tL = T0, tR = T0;
    handDirL = handDirR = norm(add(dirT, v3(0, -0.35, 0)));
    if (act === 'cuff') {
      // 相手の手首を両手で取る（左手で押さえ、右手で結束バンドを回す）→ 締める（両手を引く）→ 離す
      const tie = clamp((actT - 0.62) / 0.2, 0, 1), loop = Math.sin(Math.PI * tie);
      const pull = Math.sin(Math.PI * clamp((actT - 0.82) / 0.1, 0, 1)) * 0.08 * s;
      const ang = tie * Math.PI * 2;
      tL = madd(madd(T0, sideT, 0.06 * s + pull), v3(0, 1, 0), 0.015 * s + wig(9, 0));
      tR = madd(madd(madd(T0, sideT, -0.05 * s - pull + Math.cos(ang) * 0.05 * s * loop), v3(0, 1, 0), Math.sin(ang) * 0.06 * s * loop - 0.01 * s), dirT, -0.04 * s * loop);
      handDirL = norm(add(dirT, add(mul(sideT, -0.5), v3(0, -0.4, 0)))); handDirR = norm(add(dirT, mul(sideT, 0.6)));
    } else if (act === 'kneel' || act === 'peek') {
      // 手元で細かく動かす（ピッキング・解除・手当て…）
      tL = madd(madd(T0, sideT, 0.07 * s), dirT, wig(23, 0)); tR = madd(madd(T0, sideT, -0.05 * s), v3(0, 1, 0), wig(31, 2));
    } else if (act === 'grab') {
      // 右手で拾って胸へ。左手はひざ
      const up1 = sm((actT - 0.5) / 0.4);
      tR = lerp3(T0, madd(madd(N, chestUp, -0.24 * s), chestFwd, 0.28 * s), up1);
      tL = madd(madd(madd(P, chestFwd, 0.3 * s), pelLeft, 0.14 * s), chestUp, 0.08 * s);
      handDirR = norm(lerp3(v3(0, -1, 0.3), v3(0, 0.3, 1), up1));
    } else if (act === 'place') {
      // 両手で取りつけ、最後に押さえる
      const push = actT > 0.72 ? Math.sin(Math.PI * clamp((actT - 0.72) / 0.22, 0, 1)) * 0.05 * s : 0;
      tL = madd(madd(T0, sideT, 0.13 * s), dirT, push - 0.04 * s); tR = madd(madd(T0, sideT, -0.13 * s), dirT, push - 0.04 * s);
      handDirL = handDirR = dirT;
    } else if (act === 'swim') {
      // 泳ぐ（12-11）: 平泳ぎの腕。前へ伸ばし（0〜0.35）、左右へ開いて水をかき（0.35〜0.65）、胸の前へ寄せて（0.65〜1）また前へ
      const q = actT, L = (a, b, u) => a + (b - a) * u;
      let fw, sd, dn;
      if (q < 0.35) { const u = sm(q / 0.35); fw = L(0.14, 0.62, u); sd = L(0.07, 0.05, u); dn = L(0.04, 0, u); }
      else if (q < 0.65) { const u = sm((q - 0.35) / 0.3); fw = L(0.62, 0.34, u); sd = L(0.05, 0.42, u); dn = L(0, 0.12, u); }
      else { const u = sm((q - 0.65) / 0.35); fw = L(0.34, 0.14, u); sd = L(0.42, 0.07, u); dn = L(0.12, 0.04, u); }
      const c = madd(N, chestUp, -0.14 * s);
      tL = madd(madd(madd(c, chestFwd, fw * s), chestLeft, sd * s), chestUp, -dn * s);
      tR = madd(madd(madd(c, chestFwd, fw * s), chestLeft, -sd * s), chestUp, -dn * s);
      handDirL = handDirR = chestFwd;
    } else if (act === 'bandage') {
      // 左の前腕を胸の前に出し、右手で巻く
      const c = madd(madd(N, chestUp, -0.24 * s), chestFwd, 0.3 * s), ang = actT * Math.PI * 8;
      tL = madd(c, chestLeft, 0.07 * s);
      tR = madd(madd(madd(c, chestLeft, 0.02 * s), chestUp, Math.sin(ang) * 0.06 * s), chestFwd, Math.cos(ang) * 0.05 * s);
      handDirL = norm(v3(-1, 0, 0.3)); handDirR = norm(v3(0.3, -0.5, 1));
    } else if (act === 'mag') {
      // 弾倉をまとめる: 左手の弾倉を胸の前に立て、右手の弾倉から 1 発ずつ押し込む（始めの 0.9 秒は腰のポーチから）
      const c = madd(madd(N, chestUp, -0.23 * s), chestFwd, 0.29 * s), q = (p.actS || 0) > 0.9 ? Math.max(0, Math.sin((p.actS - 0.9) / 0.3 * Math.PI * 2)) : 0;
      tL = madd(madd(c, chestLeft, 0.05 * s), chestUp, -0.05 * s); tR = madd(madd(c, chestLeft, (-0.07 + 0.018 * q) * s), chestUp, (0.03 - 0.022 * q) * s);
      handDirL = norm(v3(-0.5, 0.5, 0.7)); handDirR = norm(v3(0.8, 0.25, 0.5));
    }
    const rk = act === 'bandage' || act === 'peek' || act === 'swim' ? Math.max(reachK, act === 'bandage' ? 0 : 1) : reachK;
    wristL = lerp3(restL, tL, rk); wristR = lerp3(restR, tR, rk);
    elbowHintL = v3(1, -0.7, -0.3); elbowHintR = v3(-1, -0.7, -0.3);
    // 長い銃は胸の前に吊る（拳銃はホルスターへ）
    if (hold0 !== 'none' && hold0 !== 'pistol') {
      const gp = madd(madd(madd(N, chestUp, -0.36 * s), chestFwd, 0.17 * s), chestLeft, 0.03 * s);
      const gf = norm(add(mul(chestUp, -0.85), add(mul(chestLeft, 0.35), mul(chestFwd, 0.22))));
      const gu = norm(sub(chestFwd, mul(gf, dot(chestFwd, gf))));
      gun = { p: gp, f: gf, u: gu, l: norm(cross(gu, gf)) };
    }
  } else {
    // 素手の状態
    if (FP && FP.wl) { // 自分の一人称の運転: 手首は、操縦装置の握りの所（war/drvseat.js）
      wristL = v3(FP.wl[0], FP.wl[1], FP.wl[2]); wristR = v3(FP.wr[0], FP.wr[1], FP.wr[2]);
      handDirL = handDirR = v3(0, 0, 1); elbowHintL = v3(0.75, -1, -0.15); elbowHintR = v3(-0.75, -1, -0.15);
    } else if (seat === 1) {
      // 運転: 両手でハンドルの縁の 10 時と 2 時（12-04 03:43「ハンドルを持つ手やハンドルの動きを作り込んで」）。
      //  ハンドルは席の前（真ん中 0, 0.86, 0.4・半径 0.19・上へ傾いた輪）。切れ（p.steer）だけ回り、手もいっしょに縁の上を動く
      const th = (p.steer || 0) * 75 * Math.PI / 180, R = 0.19, rim = (a) => v3(Math.cos(a) * R * s, (0.86 + Math.sin(a) * R * 0.85) * s, (0.4 + Math.sin(a) * R * 0.5) * s);
      const aL = 30 * Math.PI / 180 + th, aR = 150 * Math.PI / 180 + th;
      wristL = rim(aL); wristR = rim(aR);
      // 手の向き: 縁に沿って握る（指は輪の外から内へ）
      const tng = (a) => norm(v3(-Math.sin(a), Math.cos(a) * 0.85, Math.cos(a) * 0.5));
      handDirL = norm(add(mul(tng(aL), 0.4), v3(0, 0.3, 0.9))); handDirR = norm(add(mul(tng(aR), -0.4), v3(0, 0.3, 0.9)));
      elbowHintL = v3(0.8, -1, -0.1); elbowHintR = v3(-0.8, -1, -0.1);
    } else if (seat === 4) {
      // バギーの運転: 広いハンドルの左右の握り。ハンドルは柱の上（前 0.38m・席の上 0.68m）で前輪と同じ角度だけ回り（vehicles.js の BAR・quad.steer 0.62 × 0.8）、
      //  手もいっしょに動く（右へ切ると左手が前へ・右手が手前へ）
      const qa = -(p.steer || 0) * 0.62 * 0.8, c = Math.cos(qa), sn = Math.sin(qa), G = 0.31;
      wristL = v3(G * c * s, 0.68 * s, (0.38 - G * sn) * s); wristR = v3(-G * c * s, 0.68 * s, (0.38 + G * sn) * s);
      handDirL = norm(v3(0.2 * c + sn, 0, c - 0.2 * sn)); handDirR = norm(v3(-0.2 * c + sn, 0, c + 0.2 * sn)); elbowHintL = v3(1, -0.6, -0.3); elbowHintR = v3(-1, -0.6, -0.3);
    } else if (seat === 6) {
      // 銃座: 両手で銃の後ろの取っ手（銃の上下の向きで動く）
      const gp = p.pitch || 0, gy = 1.33 * s - Math.sin(gp) * 0.22, gz = 0.5 * s - Math.cos(gp) * 0.22;
      wristL = v3(0.11 * s, gy, gz); wristR = v3(-0.11 * s, gy, gz);
      handDirL = norm(v3(0, Math.sin(gp), Math.cos(gp))); handDirR = handDirL; elbowHintL = v3(0.9, -1, -0.2); elbowHintR = v3(-0.9, -1, -0.2);
    } else if (seat === 2) {
      // 車の中: 手はひざの上
      wristL = v3(0.12 * s, 0.56 * s, 0.3 * s); wristR = v3(-0.12 * s, 0.56 * s, 0.3 * s);
      handDirL = norm(v3(-0.2, -0.3, 1)); handDirR = norm(v3(0.2, -0.3, 1)); elbowHintL = v3(0.7, -1, -0.4); elbowHintR = v3(-0.7, -1, -0.4);
    } else if (state === 'hands') {
      const k = sm(T / 0.45);
      const hiL = madd(madd(Hc, chestLeft, 0.24 * s), chestUp, 0.22 * s), hiR = madd(madd(Hc, chestLeft, -0.24 * s), chestUp, 0.22 * s);
      const relL = madd(madd(shL, chestUp, -0.5 * s), chestFwd, 0.05), relR = madd(madd(shR, chestUp, -0.5 * s), chestFwd, 0.05);
      wristL = lerp3(relL, hiL, k); wristR = lerp3(relR, hiR, k);
      handDirL = handDirR = v3(0, 1, 0); elbowHintL = v3(1, -0.2, -0.3); elbowHintR = v3(-1, -0.2, -0.3);
    } else if (state === 'kneel') {
      // 手を頭の後ろに。拘束されている間は、背中へ回される
      wristL = madd(madd(Hc, chestLeft, 0.09 * s), chestFwd, -0.1 * s); wristR = madd(madd(Hc, chestLeft, -0.09 * s), chestFwd, -0.1 * s);
      wristL[1] += 0.06 * s; wristR[1] += 0.06 * s;
      handDirL = v3(-1, 0.2, 0); handDirR = v3(1, 0.2, 0); elbowHintL = v3(1, 0.3, 0.6); elbowHintR = v3(-1, 0.3, 0.6);
      // 拘束されている最中: 0.2〜0.5 で手を頭の後ろから背中へ回される（警官の手が取って下ろす）
      const ck = sm(((p.cuffT || 0) - 0.18) / 0.32);
      if (ck > 0) {
        const bL = madd(madd(P, chestFwd, -0.18 * s), chestLeft, 0.04 * s), bR = madd(madd(P, chestFwd, -0.18 * s), chestLeft, -0.04 * s);
        bL[1] += 0.12 * s; bR[1] += 0.12 * s;
        wristL = lerp3(wristL, bL, ck); wristR = lerp3(wristR, bR, ck);
        handDirL = norm(lerp3(handDirL, v3(-1, -0.4, 0), ck)); handDirR = norm(lerp3(handDirR, v3(1, -0.4, 0), ck));
        elbowHintL = norm(lerp3(elbowHintL, v3(0.4, 0, -1), ck)); elbowHintR = norm(lerp3(elbowHintR, v3(-0.4, 0, -1), ck));
      }
    } else if (state === 'cuffed') {
      wristL = madd(madd(P, chestFwd, -0.18 * s), chestLeft, 0.04 * s); wristR = madd(madd(P, chestFwd, -0.18 * s), chestLeft, -0.04 * s);
      wristL[1] += 0.12 * s; wristR[1] += 0.12 * s;
      handDirL = v3(-1, -0.4, 0); handDirR = v3(1, -0.4, 0); elbowHintL = v3(0.4, 0, -1); elbowHintR = v3(-0.4, 0, -1);
    } else if (state === 'cower' || state === 'stun') {
      wristL = madd(madd(Hc, chestFwd, 0.12 * s), chestLeft, 0.06 * s); wristR = madd(madd(Hc, chestFwd, 0.12 * s), chestLeft, -0.06 * s);
      handDirL = handDirR = v3(0, 1, 0.2); elbowHintL = v3(0.6, -1, 0.4); elbowHintR = v3(-0.6, -1, 0.4);
    } else {
      // 歩くときの腕振り
      const sw = Math.sin(ph) * 0.22 * walkAmt * s;
      wristL = madd(madd(madd(shL, chestUp, -0.53 * s), chestFwd, -sw + 0.04 * s), chestLeft, 0.04 * s);
      wristR = madd(madd(madd(shR, chestUp, -0.53 * s), chestFwd, sw + 0.04 * s), chestLeft, -0.04 * s);
      if (p.throwT > 0) { const k = Math.sin(Math.PI * clamp(p.throwT, 0, 1)); wristR = lerp3(wristR, madd(madd(Hc, chestFwd, -0.1), chestLeft, -0.25 * s), k); }
    }
  }
  // 這う腕: 片腕ずつ頭の先へ伸ばして床をつかみ、胸の横まで引く（左右交互）。止まっていれば両ひじをついて頭の前に
  if (ck > 0) {
    const rL = 0.5 + 0.5 * Math.cos(ph), rR = 1 - rL;
    const tgtA = (sh, side, r) => {
      const mv = v3(side * (0.06 + 0.06 * r) * s, (0.1 + 0.48 * r) * s, (0.16 - 0.04 * r) * s);   // 上 = 倒したあとの前、前 = 床の側
      const rest = v3(side * 0.1 * s, 0.26 * s, 0.17 * s);
      return add(sh, lerp3(rest, mv, cmv));
    };
    wristL = lerp3(wristL, tgtA(shL, 1, rL), ck); wristR = lerp3(wristR, tgtA(shR, -1, rR), ck);
    handDirL = norm(lerp3(handDirL, v3(0.1, 0.6, 0.8), ck)); handDirR = norm(lerp3(handDirR, v3(-0.1, 0.6, 0.8), ck));
    elbowHintL = norm(lerp3(elbowHintL, v3(1, -0.2, 0.8), ck)); elbowHintR = norm(lerp3(elbowHintR, v3(-1, -0.2, 0.8), ck));
  }
  // 伏せへの途中: 左手を胸の前の地面へ（指先を前へ）。拳銃・銃とも右手は銃のまま
  if (pb > 0.05) {
    const plant = v3(D.hipW * s * 1.3, 0.05 * s, Math.max(0.2 * s, P[2] + 0.62 * s));
    const k = Math.min(1, pb * 1.25);
    wristL = lerp3(wristL, plant, k); handDirL = norm(lerp3(handDirL, v3(0.05, -0.4, 1), k)); elbowHintL = norm(lerp3(elbowHintL, v3(0.8, 0.2, -0.6), k));
  }
  // テイクダウン: 手首の行き先（腕の長さの 97% まで。届かない所は肩からその向きへ伸ばしきる）
  if (TP) {
    const reach = (tg, sh) => { const o = sub(tg, sh), l = len(o), m = (ua + fa) * 0.97; return l > m ? madd(sh, o, m / l) : tg; };
    if (TP.wL && TP.wLw > 0) { wristL = lerp3(wristL, reach(TP.wL, shL), TP.wLw); if (TP.hdL) handDirL = norm(lerp3(handDirL, TP.hdL, TP.wLw)); if (TP.ehL) elbowHintL = norm(lerp3(elbowHintL, TP.ehL, TP.wLw)); }
    if (TP.wR && TP.wRw > 0) { wristR = lerp3(wristR, reach(TP.wR, shR), TP.wRw); if (TP.hdR) handDirR = norm(lerp3(handDirR, TP.hdR, TP.wRw)); if (TP.ehR) elbowHintR = norm(lerp3(elbowHintR, TP.ehR, TP.wRw)); }
    // 始めの 0.16 秒は構えた銃を胸の前へ吊り下ろし、終わりの 0.3 秒で両手で構え直す（銃も手も同じ重みで動く。前後の銃の構えへそのままつながる）
    const Hh = tkA && TP.gunUp > 0 ? HOLD[hold0] : null;
    if (Hh) {
      const k = TP.gunUp, isP = hold0 === 'pistol';
      const gp = madd(madd(madd(shR, chestFwd, (isP ? 0.36 : 0.12) * s), chestUp, -0.03 * s), chestLeft, (isP ? 0.16 : 0.03) * s);
      const gf = aimDir, gu = norm(sub(up, mul(gf, dot(up, gf)))), gl = norm(cross(gu, gf));
      const toW = (o) => add(add(add(gp, mul(gl, o[0] * s)), mul(gu, o[1] * s)), mul(gf, o[2] * s));
      wristR = lerp3(wristR, toW(Hh.r), k); wristL = lerp3(wristL, toW(Hh.l), k);
      handDirR = norm(lerp3(handDirR, norm(add(gf, mul(gu, -0.6))), k)); handDirL = norm(lerp3(handDirL, norm(add(gf, mul(gl, -0.4))), k));
      elbowHintL = norm(lerp3(elbowHintL, norm(v3(0.8, -1, -0.2)), k)); elbowHintR = norm(lerp3(elbowHintR, norm(v3(-1.0, -0.8, -0.4)), k));
      if (gun && !isP) { const f = norm(lerp3(gun.f, gf, k)), u0 = lerp3(gun.u, gu, k), u = norm(sub(u0, mul(f, dot(u0, f)))); gun = { p: lerp3(gun.p, gp, k), f, u, l: norm(cross(u, f)) }; }
    }
    // 始め: 近接で振って当てた瞬間の手首から（瞬間で手が飛ばない）
    const W0 = tkA && TP.w0k > 0 && p.tk.w0;
    if (W0) { wristL = lerp3(wristL, v3(W0[0][0], W0[0][1], W0[0][2]), TP.w0k); wristR = lerp3(wristR, v3(W0[1][0], W0[1][1], W0[1][2]), TP.w0k); }
  }
  const elbowL = ik2(shL, wristL, ua, fa, elbowHintL), elbowR = ik2(shR, wristR, ua, fa, elbowHintR);
  const handTipL = madd(wristL, norm(handDirL), D.hand * s), handTipR = madd(wristR, norm(handDirR), D.hand * s);
  // ---- 骨の枠（ローカル）
  const L = out;
  frame(L, 0, P, S, chestFwd);
  frame(L, 1, P, S, chestFwd);
  frame(L, 2, S, N, chestFwd);
  frame(L, 3, N, neckTop, headFwd);
  frame(L, 4, neckTop, madd(neckTop, headUp, 0.2), headFwd);
  frame(L, 5, shL, elbowL, sub(wristL, shL));
  frame(L, 6, elbowL, wristL, cross(sub(wristL, elbowL), chestLeft));
  frame(L, 7, wristL, handTipL, chestFwd);
  frame(L, 8, shR, elbowR, sub(wristR, shR));
  frame(L, 9, elbowR, wristR, cross(chestLeft, sub(wristR, elbowR)));
  frame(L, 10, wristR, handTipR, chestFwd);
  frame(L, 11, hipL, kneeL, v3(0, 0, 1));
  frame(L, 12, kneeL, ankL, sub(kneeL, mul(add(hipL, ankL), 0.5)));
  frame(L, 13, ankL, toeL, v3(0, 1, 0));
  frame(L, 14, hipR, kneeR, v3(0, 0, 1));
  frame(L, 15, kneeR, ankR, sub(kneeR, mul(add(hipR, ankR), 0.5)));
  frame(L, 16, ankR, toeR, v3(0, 1, 0));
  // 腰の骨は向きを胴に合わせ、長さは短く
  // ---- 倒れる・横たわる: 足元を支点に回す
  let extra = null;
  let yawW = p.yaw || 0;
  if (down && !(TP && TP.noFall)) {
    // ローカルでの倒れる向き。這う間（ck）は頭の向き（yaw + fallYaw）を保ったまま、前へ倒れた形（うつ伏せ）へ寄せる
    const fy0 = Math.atan2(Math.sin(p.fallYaw || 0), Math.cos(p.fallYaw || 0)), fy = fy0 * (1 - ck);
    yawW += fy0 - fy;
    const fd = v3(Math.sin(fy), 0, Math.cos(fy));
    const axis = norm(cross(v3(0, 1, 0), fd));
    const u = state === 'dead' ? sm(T / 0.7) : sm(T / 0.9);
    const ang = u * (Math.PI / 2 - 0.06);
    const piv = v3(0, 0, 0);
    // 横たわったら床に沿わせる: 回したあと、いちばん低い点を床に
    let minY = Infinity;
    const tmp = [];
    for (let b = 0; b < NBONE; b++) {
      const o = b * 12;
      const pos = rotAxis(sub(v3(L[o], L[o + 1], L[o + 2]), piv), axis, ang);
      const X = rotAxis(v3(L[o + 3], L[o + 4], L[o + 5]), axis, ang), Y = rotAxis(v3(L[o + 6], L[o + 7], L[o + 8]), axis, ang), Z = rotAxis(v3(L[o + 9], L[o + 10], L[o + 11]), axis, ang);
      tmp.push([pos, X, Y, Z]);
      minY = Math.min(minY, pos[1]);
    }
    const lift = u > 0.5 ? (0.09 * s - minY) * sm((u - 0.5) * 2) : 0;
    for (let b = 0; b < NBONE; b++) {
      const o = b * 12, [pos, X, Y, Z] = tmp[b];
      L[o] = pos[0]; L[o + 1] = pos[1] + Math.max(0, lift); L[o + 2] = pos[2];
      L[o + 3] = X[0]; L[o + 4] = X[1]; L[o + 5] = X[2]; L[o + 6] = Y[0]; L[o + 7] = Y[1]; L[o + 8] = Y[2]; L[o + 9] = Z[0]; L[o + 10] = Z[1]; L[o + 11] = Z[2];
    }
    extra = { ang, axis };
  }
  // ---- 伏せた体を床の傾きに沿わせる（12-11 00:07「三角屋根に登って伏せるとややめり込む」）: 足もとの点（体の向きの原点＝床の上）を中心に、
  //  前後（p.gp: 前が高いと正）と左右（p.gr: 左が高いと正）に回す。目・銃も同じに回す（当たりのカプセルも見た目どおり）
  const tiltFloor = !down || p.corpseTilt;
  const gpT = tiltFloor ? (p.gp || 0) : 0, grT = tiltFloor ? (p.gr || 0) : 0;
  let tilt = null;
  if (gpT || grT) {
    const cp = Math.cos(gpT), sp = Math.sin(gpT), cr = Math.cos(grT), sr = Math.sin(grT);
    tilt = (v) => { const y1 = v[1] * cp + v[2] * sp, z1 = -v[1] * sp + v[2] * cp; return [v[0] * cr - y1 * sr, v[0] * sr + y1 * cr, z1]; };
    for (let b = 0; b < NBONE; b++) {
      const o = b * 12;
      for (let q = 0; q < 12; q += 3) { const r = tilt([L[o + q], L[o + q + 1], L[o + q + 2]]); L[o + q] = r[0]; L[o + q + 1] = r[1]; L[o + q + 2] = r[2]; }
    }
  }
  // ---- 世界へ（yaw と位置）
  const cy = Math.cos(yawW), sy = Math.sin(yawW);
  const tw = (v) => [v[0] * cy + v[2] * sy + p.x, v[1] + p.y, -v[0] * sy + v[2] * cy + p.z];
  const tr = (v) => [v[0] * cy + v[2] * sy, v[1], -v[0] * sy + v[2] * cy];
  for (let b = 0; b < NBONE; b++) {
    const o = b * 12;
    const P0 = tw([L[o], L[o + 1], L[o + 2]]), X = tr([L[o + 3], L[o + 4], L[o + 5]]), Y = tr([L[o + 6], L[o + 7], L[o + 8]]), Z = tr([L[o + 9], L[o + 10], L[o + 11]]);
    L[o] = P0[0]; L[o + 1] = P0[1]; L[o + 2] = P0[2];
    L[o + 3] = X[0]; L[o + 4] = X[1]; L[o + 5] = X[2]; L[o + 6] = Y[0]; L[o + 7] = Y[1]; L[o + 8] = Y[2]; L[o + 9] = Z[0]; L[o + 10] = Z[1]; L[o + 11] = Z[2];
  }
  // 骨の長さ（描画とカプセル用）
  const lens = POSE_LEN;
  lens[0] = 0.2 * s; lens[1] = D.ps * s; lens[2] = D.sn * s; lens[3] = D.neck * s; lens[4] = 0.2 * s;
  lens[5] = ua; lens[6] = fa; lens[7] = D.hand * s; lens[8] = ua; lens[9] = fa; lens[10] = D.hand * s;
  lens[11] = legL; lens[12] = legS; lens[13] = D.foot * s; lens[14] = legL; lens[15] = legS; lens[16] = D.foot * s;
  const tl = (v) => tilt ? tilt(v) : v;
  let eyeW = tw(tl(eye));
  if (down) { const o = 4 * 12; eyeW = [L[o] + L[o + 6] * 0.1, L[o + 1] + L[o + 7] * 0.1, L[o + 2] + L[o + 8] * 0.1]; }
  let gunW = null;
  if (gun && !down) gunW = { p: tw(tl(gun.p)), f: tr(tl(gun.f)), u: tr(tl(gun.u)), l: tr(tl(gun.l)) };
  // 左手が支えているロケット（0.1.161）: 手首からの位置で決める（手がほかの所へ動いても、手から離れない）
  if (gunW && rocket) { const c = add(wristL, rocket.d), o = add(add(c, mul(rocket.l, -RLOAD.x)), mul(rocket.f, -RLOAD.grip)); gunW.rk = { p: tw(tl(o)), f: tr(tl(rocket.f)), u: tr(tl(rocket.u)), l: tr(tl(rocket.l)) }; }
  const shieldW = shield && !down ? { p: tw(tl(shield.p)), f: tr(tl(shield.f)), u: tr(tl(shield.u)), l: tr(tl(shield.l)) } : null;
  // テイクダウンで持つ近接武器: 右手の位置と、刃（柄から先）の向き
  let melW = null;
  if (tkA && TP.blade && !(TP.gunUp > 0.45)) { const u = norm(TP.blade), x0 = Math.abs(u[2]) < 0.9 ? norm(cross(u, v3(0, 0, 1))) : norm(cross(u, v3(1, 0, 0))), f = cross(x0, u); melW = { p: tw(wristR), u: tr(u), x: tr(x0), f: tr(f) }; }
  return { eye: eyeW, gun: gunW, shield: shieldW, s, extra, mel: melW };
}
export const POSE_LEN = new Float32Array(NBONE);
function lerpN(a, b, t) { return a + (b - a) * t; }

// 当たりのカプセルを世界の座標で（骨の枠から）。out: [{a:[..], b:[..], r, part}]
export function hitCapsules(bones, lens, s = 1, out = []) {
  out.length = 0;
  for (const [bn, t0, t1, r, part] of HITCAPS) {
    const b = BI[bn], o = b * 12, L = lens[b];
    const px = bones[o], py = bones[o + 1], pz = bones[o + 2], yx = bones[o + 6], yy = bones[o + 7], yz = bones[o + 8];
    out.push({ a: [px + yx * L * t0, py + yy * L * t0, pz + yz * L * t0], b: [px + yx * L * t1, py + yy * L * t1, pz + yz * L * t1], r: r * s, part, bone: b });
  }
  return out;
}

// 線分とカプセルの交差。光線 o + d t (|d|=1), t∈[0, maxT]。戻り値 t か -1
export function rayCapsule(ox, oy, oz, dx, dy, dz, maxT, a, b, r) {
  // 線分 ab 上の点と光線の最短距離
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const oax = ox - a[0], oay = oy - a[1], oaz = oz - a[2];
  const baba = bax * bax + bay * bay + baz * baz, bard = bax * dx + bay * dy + baz * dz, baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = dx * oax + dy * oay + dz * oaz, oaoa = oax * oax + oay * oay + oaz * oaz;
  const A = baba - bard * bard, B = baba * rdoa - baoa * bard, Cc = baba * oaoa - baoa * baoa - r * r * baba;
  const h = B * B - A * Cc;
  if (h >= 0 && A > 1e-9) {
    const t = (-B - Math.sqrt(h)) / A;
    const y = baoa + t * bard;
    if (y > 0 && y < baba && t >= 0 && t <= maxT) return t;
  }
  // 端の球
  const sph = (cx, cy, cz) => {
    const ocx = ox - cx, ocy = oy - cy, ocz = oz - cz;
    const bq = ocx * dx + ocy * dy + ocz * dz, cq = ocx * ocx + ocy * ocy + ocz * ocz - r * r;
    const hq = bq * bq - cq; if (hq < 0) return -1;
    const t = -bq - Math.sqrt(hq); return t >= 0 && t <= maxT ? t : (cq < 0 ? 0 : -1);
  };
  const t0 = sph(a[0], a[1], a[2]), t1 = sph(b[0], b[1], b[2]);
  if (t0 >= 0 && t1 >= 0) return Math.min(t0, t1);
  return t0 >= 0 ? t0 : t1;
}
