// 運転席の一人称（0.1.162）: 目・首・向ける範囲・窓・操縦装置の決まり。車内の形（render/cockpit.js）・自分の体（render/actors.js）・カメラ（app/drvview.js）が、ここだけを見る
//  座標は車の中（+x 左・y は車の下の地面から・+z 前）。見た目だけで使う。動き・当たり・ボットの目（engine・war のほかの所）は、ここを読まない
//
//  見え方は 2 通り:
//   じかに見る車（四輪・バギー）: eye は、座った運転手の目の、ほんとうの場所
//   潜望鏡で見る車（戦車・装甲車。peri）: 潜望鏡は、目の位置を上へ移すだけの光学（等倍・像は回らない）なので、
//     eye は潜望鏡の頭（外の入口。車体の上面の少し上）。車内の形は、座った目のまわりの寸法のまま、その分だけ上へ動かして描く。
//     → 窓の中には、潜望鏡の入口から見た外が、窓のほかには、座った目から見た車内が見える。世界を描くのは 1 回だけ
const D = Math.PI / 180;

// 共通: 首の回る軸から目まで（上・前。m）と、体をひねり始める角度
const NECK = { up: 0.1, fwd: 0.085, twist: 65 * D };

// yaw: 左右に向けられる角度（片側）・pitch: 見下ろす・見上げる（指の上下）・gaze: 前を見ている時の目線の下がり・
// lean: 大きく横を向いた時に上体が寄る量（m）・box: 揺れと寄りで目が動いてよい箱（中心 eye からの x・y・z。m）・
// body: 自分の体の形（bend 背の倒れ・py 腰の高さ・leg 足を前へ・back 体を後ろへ・reach 腕の届く長さ）・ctl: 操縦装置（wheel 輪・tbar 横の棒・lever 2 本のてこ・bar バギーの棒）
const WHEEL = (c, hand = 30) => ({ k: 'wheel', c, hand, r: 0.19, w: [0, 0.862, 0.507], tube: 0.0185 });
export const DRV = {
  humvee: { eye: [0.5, 1.645, 0.08], yaw: 118 * D, pitch: [-0.75, 0.42], gaze: -7 * D, lean: 0.07, box: [0.1, 0.07, 0.1], body: { bend: -0.06, py: 0.47 }, ctl: WHEEL([0.5, 1.275, 0.5], 42) },
  tigr: { eye: [0.5, 1.83, 0.1], yaw: 118 * D, pitch: [-0.75, 0.42], gaze: -7 * D, lean: 0.07, box: [0.1, 0.07, 0.1], body: { bend: -0.06, py: 0.47 }, ctl: WHEEL([0.5, 1.46, 0.52], 42) },
  quad: { eye: [0, 1.53, -0.03], yaw: 135 * D, pitch: [-0.95, 0.5], gaze: -14 * D, fov: 62 * D, lean: 0.06, nod: 0.35, box: [0.12, 0.08, 0.12], body: { bend: 0.16, py: 0.44, back: 0.03, reach: 0.56 }, ctl: { k: 'bar', c: [0, 1.165, 0.445], grip: 0.33, tube: 0.0175 } },
  // 潜望鏡の車: rise 座った目から潜望鏡の頭までの高さ（m。座った目は eye より rise だけ下＝車体の上面の下）・d 目から出口の窓まで（m）・win 窓（az 向き・w 横・h 縦の、目から見た角度。度）。A 現実寄り（頭を動かさずに見える広さ）・B 折衷（頭を動かして得る広さを、少し一度に見せる）
  m1: { peri: true, eye: [0, 1.57, 2.9], rise: 0.2, yaw: 78 * D, pitch: [-0.5, 0.3], gaze: -4 * D, lean: 0, box: [0.05, 0.035, 0.035], peek: [0.02, 0.032], body: { bend: -0.62, py: 0.4, leg: 0.16 },
    ctl: { k: 'tbar', c: [0, -0.262, 0.47], grip: 0.17, tube: 0.019 }, d: 0.23,
    win: { A: [{ az: 0, w: 44, h: 14 }, { az: 43, w: 34, h: 14 }, { az: -43, w: 34, h: 14 }], B: [{ az: 0, w: 48, h: 26 }, { az: 45, w: 36, h: 26 }, { az: -45, w: 36, h: 26 }] } },
  t90: { peri: true, eye: [0, 1.45, 2.5], rise: 0.175, yaw: 72 * D, pitch: [-0.5, 0.3], gaze: -4 * D, lean: 0, box: [0.06, 0.035, 0.035], peek: [0.045, 0.032], body: { bend: -0.3, py: 0.42, leg: 0.1 },
    ctl: { k: 'lever', c: [0, -0.262, 0.43], grip: 0.17, tube: 0.018 }, d: 0.2,
    win: { A: [{ az: 0, w: 64, h: 14 }], B: [{ az: 0, w: 92, h: 26 }] } },
  lav25: { peri: true, eye: [0.55, 2.09, 2.2], rise: 0.2, yaw: 88 * D, pitch: [-0.5, 0.3], gaze: -4 * D, lean: 0, box: [0.05, 0.035, 0.035], peek: [0.02, 0.032], body: { bend: -0.1, py: 0.45 },
    ctl: WHEEL([0, -0.315, 0.42]), d: 0.23,
    win: { A: [{ az: 0, w: 50, h: 14 }, { az: 57, w: 50, h: 14 }, { az: -57, w: 50, h: 14 }], B: [{ az: 0, w: 52, h: 26 }, { az: 58, w: 50, h: 26 }, { az: -58, w: 50, h: 26 }] } },
  btr82: { peri: true, eye: [0.55, 2.12, 2.78], rise: 0.17, yaw: 88 * D, pitch: [-0.5, 0.3], gaze: -4 * D, lean: 0, box: [0.05, 0.035, 0.035], peek: [0.02, 0.032], body: { bend: -0.1, py: 0.45 },
    ctl: WHEEL([0, -0.315, 0.42]), d: 0.22,
    win: { A: [{ az: 0, w: 42, h: 14 }, { az: 50, w: 42, h: 14 }, { az: -50, w: 42, h: 14 }], B: [{ az: 0, w: 52, h: 26 }, { az: 55, w: 46, h: 26 }, { az: -55, w: 46, h: 26 }] } },
};
DRV.humvee_m2 = DRV.humvee; DRV.tigr_mg = DRV.tigr;
// 窓の広さ: 4 車種とも折衷（B。2027-01-02 22:16 に本人が決めた）。現実寄り（A）は、比べた時の記録と試験のためだけに残す
export const DRV_WIN = { m1: 'B', t90: 'B', lav25: 'B', btr82: 'B' };
export const winOf = (type, alt) => { const C = DRV[type]; return C && C.win ? C.win[alt || DRV_WIN[type]] : null; };

const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// 操縦装置の、今の形: turn 輪・棒の回り（ラジアン。+ 右へ切る）、左右の手の握り { c 握る所の真ん中・a 親指の側へ向く軸・q 手首の側へ向く向き }
//  steer: 切れ（-1〜1。+ 右）・thr: アクセル（+）とブレーキ・後ろ（-）
//  戻り値の座標は ctl.c と同じ（じかに見る車は車の中、潜望鏡の車は目が原点）
export const WHEEL_TURN = 75 * D, TBAR_TURN = 24 * D, LEVER_PULL = 21 * D;
const _g = { turn: 0, lev: [0, 0], L: { c: [0, 0, 0], a: [0, 0, 0], q: [0, 0, 0] }, R: { c: [0, 0, 0], a: [0, 0, 0], q: [0, 0, 0] } };
export function controlOf(C, steer, thr, barTurn, out = _g) {
  const K = C.ctl, c = K.c;
  if (K.k === 'wheel') {
    // 輪: 手は 10 時と 2 時（hand 度。真横が 0）をつかんだまま、輪といっしょに回る。手首は、手前・下・外へ
    const th = out.turn = steer * WHEEL_TURN, W = K.w, N = [0, W[2], -W[1]]; // N: 運転手の側へ向く、輪の面の向き
    for (const [h, a0, s] of [[out.L, K.hand * D, 1], [out.R, (180 - K.hand) * D, -1]]) {
      const a = a0 + th, ca = Math.cos(a), sa = Math.sin(a), rad = [ca, sa * W[1], sa * W[2]];
      for (let i = 0; i < 3; i++) { h.c[i] = c[i] + rad[i] * K.r; h.a[i] = (-sa * (i === 0 ? 1 : 0) + ca * (i === 1 ? W[1] : i === 2 ? W[2] : 0)) * s; h.q[i] = N[i] * 0.86 + rad[i] * 0.34 + (i === 1 ? -0.42 : 0); }
      h.q = nrm(h.q);
    }
  } else if (K.k === 'tbar' || K.k === 'bar') {
    // 横の棒: 真ん中の軸で回る。右へ切ると左手が前へ
    const th = out.turn = K.k === 'bar' ? barTurn : -steer * TBAR_TURN, ct = Math.cos(th), st = Math.sin(th);
    for (const [h, s] of [[out.L, 1], [out.R, -1]]) {
      h.c[0] = c[0] + s * K.grip * ct; h.c[1] = c[1]; h.c[2] = c[2] - s * K.grip * st;
      h.a[0] = -s * ct; h.a[1] = 0; h.a[2] = s * st;
      const q = K.k === 'bar' ? [s * 0.16, -0.1, -1] : [s * 0.22, -0.5, -0.86];
      h.q = nrm([q[0] * ct + q[2] * st, q[1], -q[0] * st + q[2] * ct]);
    }
  } else {
    // 2 本のてこ: 曲がる側を手前へ引く。止まる・下がる時は両方を引く
    const back = Math.max(0, -thr) * 0.55;
    for (const [h, s, k] of [[out.L, 1, 0], [out.R, -1, 1]]) {
      const p = (out.lev[k] = Math.min(1, Math.max(0, -s * steer) + back)) * LEVER_PULL, L = 0.62; // 支点は握りの 62cm 下
      h.c[0] = c[0] + s * K.grip; h.c[1] = c[1] - L * (1 - Math.cos(p)); h.c[2] = c[2] - L * Math.sin(p);
      h.a[0] = 0; h.a[1] = Math.cos(p); h.a[2] = -Math.sin(p);
      h.q = nrm([s * 0.36, -0.34, -0.87]);
    }
    out.turn = 0;
  }
  return out;
}
// 握りから手首まで（m）。手の形（cockpit.js の gripHand）も、この長さで作る
export const WRIST = 0.082;
// 手首の場所（車の中、または目が原点）
export const wristOf = (h, out = [0, 0, 0]) => { for (let i = 0; i < 3; i++) out[i] = h.c[i] + h.q[i] * WRIST; return out; };
// 手の向きの行列の列: z 手首から指先へ・x 親指の側（z に直交する、握る軸にいちばん近い向き）・y 手の甲の側
export function gripFrame(h, s) {
  const z = nrm([-h.q[0], -h.q[1], -h.q[2]]), d = h.a[0] * z[0] + h.a[1] * z[1] + h.a[2] * z[2], a = nrm([h.a[0] - z[0] * d, h.a[1] - z[1] * d, h.a[2] - z[2] * d]);
  const x = [a[0] * s, a[1] * s, a[2] * s], y = cross(z, x); // s: 左手 -1・右手 1（右手系のまま、親指の側が逆になる）
  return { x, y, z, c: h.c };
}

// ---- 頭の動き（見た目だけ）: 目は首の軸のまわりに動き、大きく横を向くと上体も少し寄る。車の加速・旋回・段差・衝突で、頭が少し遅れて動く
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const headState = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, p: 0, lp: null, lr: 0, v: null, t: 0 });
// 1 こまの頭の揺れ。m: { f 前後の加速・s 横の加速・u 上下の加速 }（m/s²。車の向き）。k: 画面の揺れの設定（0 で揺れなし）
//  ばねと抵抗（固有 2.1Hz・減衰 0.75）。ゆれ幅は最大でも前後 3.5cm・横 3cm・上下 2cm、衝突でも box を出ない
export function headStep(H, m, dt, k, box) {
  const w = 13.2, z = 0.75, h = Math.min(dt, 0.05), n = Math.max(1, Math.ceil(h / 0.0085)), q = h / n;
  const ax = clamp(-m.s, -14, 14) * 0.42, ay = clamp(-m.u, -18, 18) * 0.2, az = clamp(-m.f, -26, 26) * 0.44;
  for (let i = 0; i < n; i++) {
    H.vx += (ax - w * w * H.x - 2 * z * w * H.vx) * q; H.x += H.vx * q;
    H.vy += (ay - w * w * H.y - 2 * z * w * H.vy) * q; H.y += H.vy * q;
    H.vz += (az - w * w * H.z - 2 * z * w * H.vz) * q; H.z += H.vz * q;
  }
  for (const [a, b] of [['x', 0], ['y', 1], ['z', 2]]) { const L = box[b] * 0.62; if (Math.abs(H[a]) > L) { H[a] = clamp(H[a], -L, L); H['v' + a] *= 0.3; } }
  if (!(k > 0)) { H.x = H.y = H.z = H.vx = H.vy = H.vz = 0; }
  return H;
}
// 首の向き（yaw 左 +・pitch 上 +）で、目が中心（C.eye）からどれだけ動くか（車の向きの m）。揺れ H を足し、box に収める
export function eyeShift(C, yaw, pitch, H, k, out = [0, 0, 0]) {
  const pn = pitch * (C.nod ?? 1), cp = Math.cos(pn), sp = Math.sin(pn), sy = Math.sin(yaw), cy = Math.cos(yaw), b = C.box; // nod: 見下ろす角度のうち、首を倒す分（残りは目だけが動く）
  // 首の軸から目への腕を、向きの分だけ回した差
  const f = NECK.fwd * cp - NECK.up * sp, up = NECK.up * cp + NECK.fwd * sp;
  let x = f * sy, y = up - NECK.up, z = f * cy - NECK.fwd;
  if (C.peek) { // 潜望鏡: 首を回しても窓から離れない。見たい側の反対へ頭を少しずらして、窓の端まで見る（実物の運転手がする動き）
    x = -C.peek[0] * sy; y = -C.peek[1] * clamp(sp / 0.3, -1, 1); z = -0.01 * (1 - cy);
  } else {
    const t = Math.max(0, Math.abs(yaw) - NECK.twist) / (53 * D), e = Math.min(1, t) * C.lean; // 65 度より横は、上体をひねって窓の側へ寄る
    x += Math.sign(yaw) * e; z -= e * 0.35;
  }
  out[0] = clamp(x + H.x * k, -b[0], b[0]); out[1] = clamp(y + H.y * k, -b[1], b[1]); out[2] = clamp(z + H.z * k, -b[2], b[2]);
  return out;
}

// 潜望鏡の窓から見える広さ（度・m）。pitch: 指の上下（0 = 前を見ている）。戻り値: 真ん中の窓の上下の端・左右の端（全部の窓）・正面の地面が見え始める所（車の鼻先から）・高さ h の物が隠れ始める所
export function seen(type, alt, bow, pitch = 0, h = 0.6) {
  const C = DRV[type], W = winOf(type, alt), o = eyeShift(C, 0, pitch + C.gaze, headState(), 1), c = W.find(w => w.az === 0), hh = Math.tan(c.h / 2 * D) * C.d, z = C.d - o[2];
  const lo = Math.atan((-hh - o[1]) / z), up = Math.atan((hh - o[1]) / z), H = C.eye[1] + o[1], at0 = C.eye[2] - bow;
  return { up: up / D, lo: lo / D, left: Math.max(...W.map(w => w.az + w.w / 2)), gap: W.length > 1 ? (W[1].az - W[1].w / 2) - c.w / 2 : 0, center: c.w, ground: H / Math.tan(-lo) + at0, low: (H - h) / Math.tan(-lo) + at0 };
}
