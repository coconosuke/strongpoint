// 同期の試作（T82の中盤）: 詰めた写しの形。数はビット単位で詰め、相手が受け取ったと分かっている値との差だけを、近い人から順に 1 つの包みに入る分だけ送る。
// ゲーム本体には入っていない（端末の中だけで動く試作）。
import { ACT_POSE } from '../../../src/engine/data/acts.js';
import { WEAPONS } from '../../../src/engine/data/weapons.js';

export const WID = new Map(Object.keys(WEAPONS).map((k, i) => [k, i + 1])); // 武器の番号（両方の端末で同じ版なので同じ番号になる）

export class BW {
  constructor(n = 8192) { this.b = new Uint8Array(n); this.p = 0; }
  u(v, bits) { v = Math.max(0, Math.min(2 ** bits - 1, Math.round(v))); while (bits > 0) { const o = this.p & 7, n = Math.min(8 - o, bits), m = (1 << n) - 1; this.b[this.p >> 3] |= (Math.floor(v / 2 ** (bits - n)) & m) << (8 - o - n); this.p += n; bits -= n; } }
  s(v, bits) { this.u(v + 2 ** (bits - 1), bits); }
  f(v) { F[0] = v; for (let i = 0; i < 4; i++) this.u(FB[i], 8); }
  txt(s) { const e = Buffer.from(s); this.u(e.length, 16); for (const c of e) this.u(c, 8); }
  get bytes() { return Math.ceil(this.p / 8); }
  out() { return this.b.slice(0, this.bytes); }
}
export class BR {
  constructor(b) { this.b = b; this.p = 0; }
  u(bits) { let v = 0; while (bits > 0) { const o = this.p & 7, n = Math.min(8 - o, bits); v = v * 2 ** n + ((this.b[this.p >> 3] >> (8 - o - n)) & ((1 << n) - 1)); this.p += n; bits -= n; } return v; }
  s(bits) { return this.u(bits) - 2 ** (bits - 1); }
  f() { for (let i = 0; i < 4; i++) FB[i] = this.u(8); return F[0]; }
  txt() { const n = this.u(16), e = Buffer.alloc(n); for (let i = 0; i < n; i++) e[i] = this.u(8); return e.toString(); }
}
const F = new Float32Array(1), FB = new Uint8Array(F.buffer);

// ---- 1 人ぶんの値（整数にそろえたもの）。組ごとに、変わった時だけ送る
export const PS = 64, YS = 64, YO = 32; // 位置は 1/64m（1.6cm）
const TAU = Math.PI * 2, ang = (v, n) => Math.round(((v % TAU + TAU) % TAU) / TAU * n) % n;
export const WST = ['ready', 'reload', 'shell', 'consol', 'draw', 'holster', 'pump', 'gear'], POSE = ['', 'cuff', 'kneel', 'grab', 'place', 'radio', 'bandage', 'kick', 'knob', 'peek', 'drag'];
const CLS = ['assault', 'medic', 'engineer', 'support', 'recon'];
export function quant(S, a, WID) {
  const x = a.act, ws = a.ws, wi = a.inv.w[ws.slot] || null, pose = x ? x.pose || ACT_POSE[x.k] || '' : a.dragPt ? 'drag' : '';
  const L = S.m.lead && S.m.lead[a.team + ':' + a.squad];
  return [
    [Math.round(a.x * PS), Math.round((a.y + YO) * YS), Math.round(a.z * PS)],
    ang(a.yaw, 1024) * 256 + Math.max(0, Math.min(255, Math.round((a.pitch + (ws.rp || 0) * Math.PI / 180) / Math.PI * 255 + 128))),
    Math.round(Math.max(0, Math.min(2, a.st)) * 15) * 32 + Math.round((Math.max(-1, Math.min(1, a.lean || 0)) + 1) * 3.5) * 4 + (a.ads > 0.5 ? 2 : 0) + (a.sprint ? 1 : 0),
    ((a.alive ? (a.down ? 1 : 0) : 2) * 4 + Math.min(3, a.dbnoCount || 0)) * 256 + (a.bleed > 0 ? 128 : 0) + Math.max(0, Math.min(127, a.down ? Math.round((a.dbno || 0) / 20 * 127) : a.hp > 0 ? Math.max(1, Math.round(a.hp / a.maxHp * 127)) : 0)),
    ((ws.slot + 1) * 16 + Math.max(0, WST.indexOf(ws.st))) * 32 + (ws.st === 'reload' && ws.rd ? Math.round((1 - ws.t / ws.rd) * 31) : 0),
    Math.max(0, POSE.indexOf(pose)) * 32 + (x && x.dur ? Math.round(Math.min(1, x.t / x.dur) * 31) : 0),
    a.veh ? (a.veh.id + 1) * 16 + a.veh.seat : 0,
    (Math.max(0, CLS.indexOf(a.warCls)) * 2 + (L && L.id === a.id ? 1 : 0)) * 128 + (wi ? WID.get(wi.id) || 0 : 0),
  ];
}
export const GB = [0, 18, 10, 12, 12, 9, 12, 11]; // 組ごとのビット（0 番は位置で、差か全部か）
const same = (p, q) => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
// base: 相手が持っている値（なければ null）。戻り値: 使ったビット（書かずに見積もるだけなら w = null）
export function writeActor(w, q, base) {
  let bits = 0; const put = (v, n) => { bits += n; if (w) w.u(v, n); };
  for (let g = 0; g < 8; g++) {
    const ch = !base || (g ? q[g] !== base[g] : !same(q[0], base[0])); put(ch ? 1 : 0, 1); if (!ch) continue;
    if (g) { put(q[g], GB[g]); continue; }
    const d = base ? [q[0][0] - base[0][0], q[0][1] - base[0][1], q[0][2] - base[0][2]] : null, near = d && Math.abs(d[0]) < 128 && Math.abs(d[2]) < 128 && Math.abs(d[1]) < 32;
    put(near ? 1 : 0, 1); if (near) { put(d[0] + 128, 8); put(d[1] + 32, 6); put(d[2] + 128, 8); } else { put(q[0][0], 17); put(q[0][1], 14); put(q[0][2], 17); }
  }
  return bits;
}
export function readActor(r, base) {
  const q = base ? [base[0].slice(), ...base.slice(1)] : [[0, 0, 0], 0, 0, 0, 0, 0, 0, 0];
  for (let g = 0; g < 8; g++) { if (!r.u(1)) continue; if (g) { q[g] = r.u(GB[g]); continue; } if (r.u(1)) { q[0][0] += r.u(8) - 128; q[0][1] += r.u(6) - 32; q[0][2] += r.u(8) - 128; } else q[0] = [r.u(17), r.u(14), r.u(17)]; }
  return q;
}
export const posOf = (q) => [q[0][0] / PS, q[0][1] / YS - YO, q[0][2] / PS];
export const yawOf = (q) => Math.floor(q[1] / 256) / 1024 * TAU;

// ---- 自分の続き（先読みのやり直しに要る値。0.1.141 の moveActor と stepWeapon が前のこまから読む値）
export const SF = ['x', 'y', 'z', 'vx', 'vy', 'vz', '_sprYaw'], SN = ['st', 'lean', 'spd', 'trigT', 'sprT', 'fat', 'phase', 'stateT', 'fireK', 'throwT', 'low', 'ads', 'fallYaw', 'stepL', 'o2', 'swim', 'stun', 'flash', 'supp', 'mvx', 'mvz', 'dbno', 'dbnoCount', 'hp', 'bleed', 'airT', 'airTop'], SB = ['ground', 'air', 'sprint', 'down', 'alive', 'dead', 'adsOn', 'lowOn', 'jumped'];
export const WN = ['t', 'cd', 'rp', 'ry', 'bloom', 'br', 'gasp', 'hold', 'so', 'calm', 'rd', 'slot', 'next', 'burstLeft', 'shots', 'sx', 'sy'], WB = ['holding', 'sprWas', 'useHold', 'pend', 'trigWas', 'stopShell'], RK = [null, 'tac', 'fast', 'rev', 'break'];
export function writeSelf(w, S, a) {
  for (const k of SF) w.f(a[k] || 0); for (const k of SN) w.s((typeof a[k] === 'number' ? Math.max(-250, Math.min(250, a[k])) : a[k] ? 1 : 0) * 128, 16); for (const k of SB) w.u(a[k] ? 1 : 0, 1);
  for (const k of WN) w.s(Math.max(-30, Math.min(30, a.ws[k] || 0)) * 1024, 16); for (const k of WB) w.u(a.ws[k] ? 1 : 0, 1); w.u(Math.max(0, WST.indexOf(a.ws.st)), 3); w.u(Math.max(0, RK.indexOf(a.ws.rk ?? null)), 3); w.u(Math.min(1023, S.t - (a.ws.lastShot ?? -1e9)), 10);
  // 時刻で覚えている待ち（跳ぶ間・先押し）。これを戻さないと、やり直しの時に跳べず、跳んだ直後に 21cm ずれた
  w.u((a.jumpCd || 0) - S.t, 6); w.u((a.jumpBuf || 0) - S.t, 4);
  // 銃の弾（リロードと補給のやり直しに要る）
  for (let k = 0; k < 2; k++) { const x = a.inv.w[k]; w.u(x ? 1 : 0, 1); if (!x) continue; w.u(x.mag || 0, 9); w.u(x.ch || 0, 2); w.u(x.res || 0, 10); w.u(x.mags ? x.mags.length + 1 : 0, 5); for (const m of x.mags || []) w.u(m, 8); }
  // 乗り越えと手の動作はまれなので、そのまま文字で
  const o = {}; if (a.vault) o.v = a.vault; if (a.act) o.a = a.act; if (a.veh) o.h = a.veh; const s = Object.keys(o).length ? JSON.stringify(o) : ''; w.u(s ? 1 : 0, 1); if (s) w.txt(s);
}
export function readSelf(r) {
  const o = { a: {}, ws: {} }; for (const k of SF) o.a[k] = r.f(); for (const k of SN) o.a[k] = r.s(16) / 128; for (const k of SB) o.a[k] = !!r.u(1);
  for (const k of WN) o.ws[k] = r.s(16) / 1024; for (const k of WB) o.ws[k] = !!r.u(1); o.ws.st = WST[r.u(3)]; o.ws.rk = RK[r.u(3)]; o.shotAgo = r.u(10); o.jump = [r.u(6), r.u(4)];
  o.guns = [0, 1].map(() => { if (!r.u(1)) return null; const x = { mag: r.u(9), ch: r.u(2), res: r.u(10) }, n = r.u(5); x.mags = n ? Array.from({ length: n - 1 }, () => r.u(8)) : null; return x; });
  const x = r.u(1) ? JSON.parse(r.txt()) : {}; o.a.vault = x.v || null; o.a.act = x.a || null; o.a.veh = x.h || null; return o;
}
// ---- 入力 1 こまぶん（6.5 バイト。前のこまと同じなら 1 ビット）
export function writeInput(w, i, p) {
  const q = [Math.round(((i.mx || 0) + 1) * 31), Math.round(((i.mz || 0) + 1) * 31), ang(i.yaw, 65536), Math.round((i.pitch + 1.6) / 3.2 * 16383), (i.stance || 0) * 32 + ((i.lean || 0) + 1) * 8 + (i.sprint ? 4 : 0) + (i.fire ? 2 : 0) + (i.ads ? 1 : 0)], s = p && q.every((v, k) => v === p[k]);
  w.u(s ? 1 : 0, 1); if (!s) { w.u(q[0], 6); w.u(q[1], 6); w.u(q[2], 16); w.u(q[3], 14); w.u(q[4], 7); } return q;
}
export function readInput(r, p) { const q = r.u(1) ? p : [r.u(6), r.u(6), r.u(16), r.u(14), r.u(7)]; return [q, unq(q)]; }
export const unq = (q) => ({ mx: q[0] / 31 - 1, mz: q[1] / 31 - 1, yaw: q[2] / 65536 * TAU, pitch: q[3] / 16383 * 3.2 - 1.6, stance: q[4] >> 5, lean: ((q[4] >> 3) & 3) - 1, sprint: !!(q[4] & 4), fire: !!(q[4] & 2), ads: !!(q[4] & 1), act: null });
