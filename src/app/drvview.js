// 運転席の一人称のカメラ（0.1.162）。座った運転手の目から見る。決まりは war/drvseat.js
//  ・目は車の中に固定した場所。首を回すと目も少し動き、加速・旋回・段差・衝突では頭が少し遅れて動く（席の箱を出ない）
//  ・見る向きは、車の向き × 首の向き。車が曲がる・傾くと、視界も車内もいっしょに動く（前は、曲がっても傾いても、視界だけが世界に残っていた）
//  ・照準をのぞく（装甲車の構えるボタン）・車長・砲手・車の外からの視点は、ここを通らない（game.js の _vehCam）
import { VEH, vehById, seatOf, vehToWorld, vehRot, kmh } from '../war/vehicles.js';
import { DRV, controlOf, eyeShift, headState, headStep } from '../war/drvseat.js';
import { vfovOf } from './settings.js';

const D = Math.PI / 180, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const HIDE = [3, 4, 7, 10]; // 見えない自分の部分: 首・頭（目の中）と、手（操縦装置に付けて描く）
// この人が、一人称で運転席にいるか（座っている車の決まりを返す）
export function driverSeat(S, p) { const s = p && p.veh && seatOf(S, p); if (!s || !s.drive) return null; const v = vehById(S, p.veh.id); return v ? DRV[v.type] || null : null; }

// 1 こまのカメラ。g: game（yaw・pitch は指で動く向き。世界の向きのまま持つ）。v0 今の車・v ステップの間を補間した車
export function driverCam(g, p, v0, v, dt) {
  const C = DRV[v0.type], DV = VEH[v0.type], st = g.app.settings, k = st.shakeK ?? 1, fresh = !g._drv || g._drv.id !== v0.id || g._drv.n < g._frameN - 1;
  const q = fresh ? (g._drv = { id: v0.id, H: headState(), yaw: v0.yaw, spd: v0.spd, y: v.y, vy: 0, acc: 0, u: 0, yr: 0, lp: v.pitch, lr: v.roll, rpm: 0.12, thr: 0, steer: v0.steer || 0 }) : g._drv;
  q.n = g._frameN; // 最後に使ったこま（間があいたら、始めから）
  // 車が曲がった分、首の向きも世界の中でいっしょに回る
  const turn = wrap(v0.yaw - q.yaw); q.yaw = v0.yaw; g.yaw += turn;
  const rel = wrap(g.yaw - v0.yaw), lim = clamp(rel, -C.yaw, C.yaw); if (lim !== rel) g.yaw += lim - rel;
  g.pitch = clamp(g.pitch, C.pitch[0], C.pitch[1]);
  // 頭にかかる力: 前後・横（遠心力）・上下。こまの速さによらないよう、少しならしてから使う
  if (dt > 1e-4) {
    const e = (t) => 1 - Math.exp(-dt / t), acc = clamp((v0.spd - q.spd) / dt, -40, 40), vy = clamp((v.y - q.y) / dt, -12, 12), uu = clamp((vy - q.vy) / dt, -40, 40);
    q.acc += (acc - q.acc) * e(0.06); q.yr += (turn / dt - q.yr) * e(0.1); q.u += (uu - q.u) * e(0.05); q.spd = v0.spd; q.y = v.y; q.vy = vy;
    headStep(q.H, { f: q.acc, s: clamp(v0.spd * q.yr, -12, 12), u: q.u }, dt, k, C.box);
    q.lp += (v.pitch - q.lp) * e(0.28); q.lr += wrap(v.roll - q.lr) * e(0.28);
    q.steer += ((v0.steer || 0) - q.steer) * e(0.05); q.thr += ((v0.thr || 0) - q.thr) * e(0.09);
    const sp = Math.min(1, Math.abs(v0.spd) / DV.vmax), want = v0.dead ? 0 : 0.14 + 0.2 * Math.max(0, q.thr) + 0.56 * (sp * 3.2 % 1) * Math.min(1, sp * 4) + 0.1 * sp; q.rpm += (want - q.rpm) * e(0.16);
  }
  // 速い段差だけ、首と目が半分ほど吸収する（ゆっくりした坂や横の傾きは、席と同じだけ傾く）
  const ap = clamp(v.pitch - q.lp, -0.08, 0.08) * 0.45 * (k > 0 ? 1 : 0), ar = clamp(v.roll - q.lr, -0.08, 0.08) * 0.45 * (k > 0 ? 1 : 0);
  const sh = g.shake * g.shake * k * 0.7, t = g.time, hum = (DV.tank ? 0.0011 : DV.apc ? 0.0008 : 0.0006) * k * (v0.dead ? 0 : 0.35 + 0.9 * q.rpm);
  const yaw = lim + Math.sin(t * 37) * 0.012 * sh + p.flinch * 0.02 * Math.sin(t * 23), pitch = clamp(g.pitch + C.gaze - ap + Math.sin(t * 41) * 0.012 * sh + p.flinch * 0.03, -1.45, 1.2), roll = -ar + Math.sin(t * 29) * 0.01 * sh + clamp(-q.H.x * 0.35, -0.02, 0.02);
  const o = eyeShift(C, lim, g.pitch + C.gaze, q.H, 1, q.o || (q.o = [0, 0, 0]));
  const vib = [Math.sin(t * 71) * hum * 0.6, Math.sin(t * 97 + 1) * hum, 0];
  const E = C.eye, P = vehToWorld(v, E[0] + o[0] + vib[0], E[1] + o[1] + vib[1], E[2] + o[2]);
  // 向き: 首の前と上を車の向きで回し、カメラの yaw・pitch・roll に直す
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
  const F = vehRot(v, sy * cp, sp, cy * cp), ux = -sy * sp, uy = cp, uz = -cy * sp; // 首の上の向き
  const U = vehRot(v, ux * cr - cy * sr, uy * cr, uz * cr + sy * sr); // 前の軸まわりの傾きを足す（右 = (-cos, 0, sin)）
  const wy = Math.atan2(F[0], F[2]), wp = Math.asin(clamp(F[1], -1, 1)), c1 = Math.cos(wp), s1 = Math.sin(wp);
  const r = Math.atan2(-U[0] * Math.cos(wy) + U[2] * Math.sin(wy), -U[0] * Math.sin(wy) * s1 + U[1] * c1 - U[2] * Math.cos(wy) * s1);
  // 描く側（renderer）は、上の向き = 右 × sin(roll) + 真上 × cos(roll)。見た目の傾きが r になる roll へ直す
  const cr2 = Math.atan2(Math.sin(r) * c1, Math.cos(r));
  const fov = clamp(vfovOf(st.hfov), C.fov || 52 * D, 66 * D);
  // 車の行列（体・手・車内を載せる）。潜望鏡の車は、目の中心が原点
  const M = q.M || (q.M = new Float32Array(16)), A = vehRot(v, 1, 0, 0), B = vehRot(v, 0, 1, 0), N = vehRot(v, 0, 0, 1), T = C.peri ? vehToWorld(v, E[0], E[1], E[2]) : [v.x, v.y, v.z];
  M.set([A[0], A[1], A[2], 0, B[0], B[1], B[2], 0, N[0], N[1], N[2], 0, T[0], T[1], T[2], 1]);
  q.K = controlOf(C, q.steer, q.thr, -q.steer * DV.steer * 0.8, q.K || { turn: 0, lev: [0, 0], L: { c: [0, 0, 0], a: [0, 0, 0], q: [0, 0, 0] }, R: { c: [0, 0, 0], a: [0, 0, 0], q: [0, 0, 0] } });
  const d = q.d || (q.d = { dial: [0, 0] });
  Object.assign(d, { id: v0.id, type: v0.type, C, peri: !!C.peri, alt: C.peri ? g.drvAlt || '' : '', K: q.K, M, steer: q.steer, thr: q.thr, hands: null, glove: g.vm.glove, sleeve: g.vm.sleeve });
  d.dial[0] = Math.abs(v0.spd) * 3.6 / 100; d.dial[1] = q.rpm;
  if (st.fpBody !== false) { g.av.hidden.delete(p.id); g.av.self = { id: p.id, hide: HIDE, noGun: true, noRadio: true, drv: d }; } else if (!g.av.hidden.has(p.id)) g.av.hidden.add(p.id);
  return { x: P[0], y: P[1], z: P[2], yaw: wy, pitch: wp, roll: cr2, fov, peri: C.peri ? (C.win.A.length > 1 ? 'three' : 'one') : null, drv: d, rel: lim };
}
