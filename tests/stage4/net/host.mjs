// 主（ホスト）の側: 1 人の相手へ送る包みを作る。人の値は「相手が受け取った値」との差で、近い人から順に、決めた大きさまで入れる
import { BW, BR, quant, writeActor, writeSelf, readInput, PS, YS, YO } from './wire.mjs';
import { VB, RATE } from './recv.mjs';
import { packSnap } from '../../../src/net/snap.js';
import { pack } from '../../../src/engine/pack.js';

const TAU = Math.PI * 2, an = (v, n) => Math.round(((v % TAU + TAU) % TAU) / TAU * n) % n, c2 = (v) => Math.round(v * 100) / 100;
const eq = (x, y) => !!x && !!y && x[0][0] === y[0][0] && x[0][1] === y[0][1] && x[0][2] === y[0][2] && x[1] === y[1] && x[2] === y[2] && x[3] === y[3] && x[4] === y[4] && x[5] === y[5] && x[6] === y[6] && x[7] === y[7];
const near = (d) => d < 30 ? 1 : d < 80 ? 0.6 : d < 150 ? 0.3 : d < 300 ? 0.12 : 0.05;
// 乗り物の値（位置・向き・傾き・砲塔・傷み）
const vq = (v) => [Math.round(v.x * PS), Math.round((v.y + YO) * YS), Math.round(v.z * PS), an(v.yaw, 1024), an(v.pitch || 0, 256) * 256 + an(v.roll || 0, 256), v.tur ? an(v.tur.yaw || 0, 1024) * 256 + Math.max(0, Math.min(255, Math.round(((v.tur.pitch || 0) + 1.6) * 79))) : 0, (v.dead ? 1 : 0) * 128 + Math.max(0, Math.min(127, Math.round(v.hp / v.hp0 * 127)))];

// ---- 全員に同じ物（1 回だけ作って、みんなに使う）: 人と乗り物の詰めた値、変わった行、壊れた所、撃った知らせ
export class Shared {
  constructor(G, WID) { this.G = G; this.WID = WID; this.rows = new Map(); this.world = null; this.shots = []; this.Q = new Map(); this.VQ = []; this.ms = 0; this.damage([]); } // 壊れた所の始まりは、相手に渡した状態と同じ時点で決める（最初に送る時に決めると、その前の数こまで壊れた物が抜ける）
  // 毎こま: 撃った人（向きは撃った時の体の向き）と、爆発
  events(ev, out) { const S = this.G.S; for (const e of ev) { if (e.e === 'shot') { const a = S.byId[e.id]; if (a) this.shots.push([a.id, S.t, an(a.yaw, 4096), Math.max(0, Math.min(2047, Math.round((a.pitch + 1.6) / 3.2 * 2047))), a.x, a.z]); } else if (e.e === 'boom') out.push({ k: 'boom', v: [e.kind, c2(e.x), c2(e.y), c2(e.z)] }); } }
  // 変わった行だけを返す
  list(name, L, out) { const old = this.rows.get(name) || new Map(), cur = new Map(L.map(r => [String(r[0]), JSON.stringify(r)])), s = [], d = []; for (const [k, v] of cur) if (old.get(k) !== v) s.push(JSON.parse(v)); for (const k of old.keys()) if (!cur.has(k)) d.push(k); this.rows.set(name, cur); if (this.first) return; for (let i = 0; i < s.length; i += 6) out.push({ k: 'row', l: name, s: s.slice(i, i + 6) }); if (d.length) out.push({ k: 'row', l: name, d }); }
  tick(out) {
    const { S, w } = this.G, m = S.m, slow = S.t % 30 === 0;
    this.Q.clear(); for (const a of S.actors) this.Q.set(a.id, quant(S, a, this.WID)); this.VQ = (S.veh || []).map(v => [v.id, vq(v)]);
    this.first = !this.rows.size;
    this.list('box', (S.ammo || []).map(b => [b.id, b.team, Math.round(b.left * 10) / 10, b.kit ? 1 : 0, b.big ? 1 : 0, c2(b.x), c2(b.y), c2(b.z), b.aid, b.thr, b.gad, b.by, b.drop ? 1 : 0]), out);
    this.list('veh', (S.veh || []).map(v => [v.id, v.type, v.team]), out); // 出た・消えた・持ち主が変わった乗り物（作業6.10から、試合の途中で出入りする）
    this.list('lead', Object.entries(m.lead || {}).map(([k, L]) => [k, L.id, L.gen]), out);
    this.list('mine', (S.mines || []).map(q => [q.id, q.team ?? -1, q.kind || q.k || '', c2(q.x), c2(q.y), c2(q.z)]), out);
    this.list('rally', (S.rallies || []).map(q => [q.id, q.team, q.sq, c2(q.x), c2(q.y), c2(q.z), Math.round(q.hp)]), out);
    this.list('cloud', (S.clouds || []).map(c => [c2(c.x) + ':' + c2(c.z), c.type]), out);
    this.list('nade', (S.nades || []).map(n => [n.id ?? n._n ?? (n._n = this.nn = (this.nn || 0) + 1), n.type, n._q || (n._q = [n.x, n.y, n.z, n.vx, n.vy, n.vz].map(v => c2(v || 0)))]), out);
    this.list('flag', m.flags.map(f => [f.id, f.owner]), out);
    if (slow) { this.list('prog', m.flags.map(f => [f.id, Math.round((f.prog || 0) * 20)]), out); this.list('tk', [['t', ...(m.tickets || [])]], out); this.list('spot', (m.spots || []).map(q => [q.id + ':' + q.team]), out); this.list('air', (S.air || []).concat(S.drops || []).map(q => [q.id, q.k || q.kind || q.type || '', c2(q.x), c2(q.y), c2(q.z)]), out); }
    if (S.t % 6 === 0) this.damage(out);
  }
  // 壊れた所: 前に送った時から増えた物だけ。1 つの知らせは小さく分ける
  damage(out) {
    const ww = this.G.w, m = ww._mods, W = this.world || (this.world = { n: ww.boxes.length, dead: new Set(), set: new Map(), fl: (ww.fallen || []).length, first: true }), first = W.first; W.first = false;
    if (!m) return; const say = (o) => { if (!first) out.push({ k: 'world', ...o }); }, part = (name, L, n) => { for (let i = 0; i < L.length; i += n) say({ [name]: L.slice(i, i + n) }); };
    for (; W.n < ww.boxes.length; W.n++) { const b = ww.boxes[W.n]; say({ add: pack([b.alive ? b : { ...b, alive: true }]) }); }
    const d = []; for (const b of m.dead) if (!W.dead.has(b.id)) { W.dead.add(b.id); d.push(b.id); } part('dead', d, 60);
    const ch = (name, rows, n) => { const L = []; for (const r of rows) { const k = name + r[0], v = JSON.stringify(r); if (W.set.get(k) !== v) { W.set.set(k, v); L.push(r); } } part(name, L, n); };
    if (!W.ix) W.ix = [ww.decos, ww.ramps, ww.blds, ww.wires].map(L => new Map((L || []).map((x, i) => [x, i]))); const [dI, rI, bI, wI] = W.ix;
    ch('dmg', m.dmg.map(b => [b.id, b.dmg, b.chip ? 1 : 0]), 20); ch('decos', m.decos.map(x => [dI.get(x)]), 40); ch('ramps', m.ramps.map(x => [rI.get(x)]), 40); ch('cyls', m.cyls.map(c => [c.id]), 40);
    ch('blds', m.blds.map(b => [bI.get(b), b.down ? b.sdmg || 0 : 0, b.down ? 1 : 0]).filter(r => r[2]), 20); ch('wires', m.wires.map(q => [wI.get(q), q.a, q.b, q.sag]), 3); ch('cars', m.cars.map(c => [c.id, 0, c.st, 0]).filter(r => r[2]), 20);
    const F = ww.fallen || []; for (; W.fl < F.length; W.fl++) say({ fl: pack([F[W.fl]]) });
  }
  flush() { this.shots = this.shots.filter(s => this.G.S.t - s[1] < RATE); }
}

export class Peer {
  // id: 見る人（人でもボットでもよい）。hold: 入力をためるこま数。budget: 1 つの包みの大きさ。prio: 近い人を優先
  constructor(sh, id, o = {}) { this.sh = sh; this.G = sh.G; this.p = sh.G.S.byId[id]; this.o = { budget: 900, prio: true, self: true, hold: 3, ...o }; this.fr = 0; this.sent = new Map(); this.ack = new Map(); this.eqT = new Map(); this.last = new Map(); this.pr = new Map(); this.vack = new Map(); this.vEq = new Map(); this.rel = []; this.relN = 0; this.inp = new Map(); this.inTick = -1; this.lastInp = null; this.cmdN = 0; this.runCmd = []; this.srtt = 100; this.rvar = 30; this.invS = null; this.hold = this.o.hold; this.misT = [];
    this.stat = { frames: 0, head: 0, self: 0, rel: 0, shot: 0, veh: 0, actors: 0, full: 0, delta: 0, json: 0, n: 0, want: 0, miss: 0, skip: 0, dup: 0, relMax: 0, relSent: 0, ms: 0 }; }
  // 必ず届ける知らせ（順番どおりに 1 回だけ実行される）
  say(s) { this.rel.push({ n: ++this.relN, s, at: -1e9 }); }
  rto() { return Math.max(60, this.srtt + 2 * this.rvar + 20); }
  frame(now, measure) {
    const t0 = performance.now(), { S } = this.G, sh = this.sh, p = this.p, w = new BW(this.o.budget > 4000 ? 16384 : 4096), F = this.fr = (this.fr + 1) & 65535, st = this.stat, rto = this.rto(); st.frames++;
    let b0 = 0; const cut = (k) => { st[k] += w.p - b0; b0 = w.p; };
    w.u(F, 16); w.u(S.t, 24); w.u(this.inTick + 1, 24); w.u(this.cmdN, 12); w.u(this.o.self ? 1 : 0, 1); cut('head');
    if (this.o.self) {
      writeSelf(w, S, p); cut('self');
      const v = JSON.stringify({ k: 'inv', g: p.inv.gear.map(g => [g.id, g.n]), r: p.inv.rpg ? [p.inv.rpg.n, p.inv.rpg.in] : 0 }); if (v !== this.invS) { this.invS = v; this.say(v); }
    }
    // 届いていない知らせ（返事が来るはずの時間を過ぎたら送り直す）
    let room = 420; const L = []; for (const m of this.rel) { if (now - m.at < rto) continue; const n = Buffer.byteLength(m.s) + 4; if (n > room && L.length) break; L.push(m); room -= n; if (room <= 0 || L.length >= 60) break; } w.u(L.length, 6); for (const m of L) { w.u(m.n, 16); w.txt(m.s); m.at = now; } st.relSent += L.length; st.relMax = Math.max(st.relMax, this.rel.length); cut('rel');
    // 撃った知らせ: 近い順に 40 まで、300m まで（届かなくても送り直さない）
    const sx = []; for (const s of sh.shots) { if (s[0] === p.id) continue; const d = Math.hypot(s[4] - p.x, s[5] - p.z); if (d < 300) sx.push([d, s]); } sx.sort((a, b) => a[0] - b[0]); const sn = Math.min(40, sx.length); w.u(sn, 6); for (let i = 0; i < sn; i++) { const s = sx[i][1]; w.u(s[0], 8); w.u(Math.min(3, S.t - s[1]), 2); w.u(s[2], 12); w.u(s[3], 11); } cut('shot');
    // 乗り物: 変わった物だけ
    const vs = []; for (const [id, q] of sh.VQ) { const a = this.vack.get(id); if (a && q.every((x, i) => x === a.q[i])) this.vEq.set(id, S.t); else vs.push([id, q, a]); } w.u(vs.length, 6); const vsent = []; for (const [id, q, a] of vs) { const g = a ? (F - a.f) & 65535 : 99, d = g < 32 ? g : 0; w.u(id, 10); w.u(d, 5); w.u(Math.min(31, Math.ceil((S.t - (this.vEq.get(id) ?? S.t - 93)) / RATE)), 5); q.forEach((x, i) => { const ch = !d || x !== a.q[i]; w.u(ch ? 1 : 0, 1); if (ch) w.u(x, VB[i]); }); vsent.push([id, q]); } cut('veh');
    // 人: 相手が持っている値と違う人だけ。優先の点を足していき、大きい順に
    const C = [], out = []; for (const a of S.actors) {
      if (a === p) continue; const q = sh.Q.get(a.id), k = this.ack.get(a.id), g = k ? (F - k.f) & 65535 : 99, base = k && g > 0 && g < 32 ? k.q : null, l = this.last.get(a.id);
      if (measure) { st.full += 8 + writeActor(null, q, null); if (!eq(q, k && k.q)) st.delta += 18 + writeActor(null, q, base); }
      if (eq(q, k && k.q)) { this.pr.set(a.id, 0); this.eqT.set(a.id, S.t); continue; } if (l && eq(q, l.q) && now - l.at < rto) continue; // 送ったばかりで、返事を待っている
      const dist = Math.hypot(a.x - p.x, a.z - p.z), wt = this.o.prio ? near(dist) * (a.team === p.team && a.squad === p.squad ? 2 : 1) : 1, pr = (this.pr.get(a.id) || 0) + wt; this.pr.set(a.id, pr); C.push([pr, a.id, q, base, base ? g : 0]);
    }
    st.want += C.length; C.sort((x, y) => y[0] - x[0]); const cap = this.o.budget * 8, pick = []; let bits = w.p + 8; for (const c of C) { const n = 18 + writeActor(null, c[2], c[3]); if (bits + n > cap) break; bits += n; pick.push(c); }
    w.u(pick.length, 8); for (const [, id, q, base, d] of pick) { w.u(id, 8); w.u(d, 5); w.u(Math.min(31, Math.ceil((S.t - (this.eqT.get(id) ?? S.t - 93)) / RATE)), 5); writeActor(w, q, base); this.pr.set(id, 0); this.last.set(id, { q, at: now }); out.push([id, q]); } cut('actors'); st.n += pick.length;
    this.sent.set(F, { at: now, out, vsent }); if (this.sent.size > 64) this.sent.delete(this.sent.keys().next().value);
    const b = w.out(); st.ms += performance.now() - t0;
    if (measure) st.json += Buffer.byteLength(JSON.stringify(packSnap(S, this.G.w, [], { 0: p.id }, false)));
    return b;
  }
  got(F, now) { const s = this.sent.get(F); if (!s) return; const nw = (k) => !k || ((F - k.f) & 65535) < 32768; for (const [id, q] of s.out) if (nw(this.ack.get(id))) this.ack.set(id, { f: F, q }); for (const [id, q] of s.vsent) if (nw(this.vack.get(id))) this.vack.set(id, { f: F, q }); this.sent.delete(F); }
  recv(b, now) {
    const r = new BR(b), f = r.u(16), mask = r.u(32), relAck = r.u(16); this.rel = this.rel.filter(m => m.n > relAck); const s0 = this.sent.get(f); if (s0) { const x = now - s0.at; this.rvar += (Math.abs(x - this.srtt) - this.rvar) * 0.1; this.srtt += (x - this.srtt) * 0.1; }
    for (let i = 0; i < 33; i++) if (i === 0 || (Math.floor(mask / 2 ** (i - 1)) & 1)) this.got((f - i) & 65535, now);
    if (!r.u(1)) return;
    const t0 = r.u(24), n = r.u(5); let pq = null; for (let i = 0; i < n; i++) { const [q, inp] = readInput(r, pq); pq = q; if (t0 + i > this.inTick) this.inp.set(t0 + i, inp); }
    const c = r.u(4); for (let i = 0; i < c; i++) { const s = r.u(12), t = r.u(24), ac = JSON.parse(r.txt()); if (s === this.cmdN + 1) { this.cmdN = s; this.runCmd.push([t, ac, s]); } else if (s <= this.cmdN) this.stat.dup++; }
  }
  // このこまに使う入力。届いた順に 1 つずつ使い、足りなければ前のを続ける（0.25 秒まで。その後は手を離したことにする）。たまりすぎたら間を飛ばす。
  // 足りないことが続く回線では、ためるこま数を増やす（最大 10 こま）
  input(t) {
    if (this.inTick < 0) { if (this.inp.size < this.hold) return null; this.inTick = Math.min(...this.inp.keys()) - 1; }
    this.misT = this.misT.filter(x => t - x < 180); if (this.misT.length > 6 && this.hold < 10 && t - (this.holdT || 0) > 30) { this.hold++; this.holdT = t; this.wait = 1; } else if (!this.misT.length && this.hold > this.o.hold && t - (this.holdT || 0) > 600) { this.hold--; this.holdT = t; }
    let i = this.inp.get(this.inTick + 1); if (this.wait && i) { this.wait = 0; i = null; } // 1 こま待って、ためる分を増やす
    if (this.inp.size > this.hold + 6) { const L = [...this.inp.keys()].sort((a, b) => a - b), q = L[L.length - this.hold - 1]; for (const k of L) if (k < q) this.inp.delete(k); this.stat.skip += q - this.inTick - 1; this.inTick = q - 1; i = this.inp.get(q); }
    if (i) { this.inTick++; this.inp.delete(this.inTick); this.lastInp = i; this.lack = 0; } else { this.lack = (this.lack || 0) + 1; this.stat.miss++; this.misT.push(t); if (!this.lastInp) return null; i = this.lack < 15 ? { ...this.lastInp } : { ...this.lastInp, mx: 0, mz: 0, fire: false, sprint: false }; }
    // 操作（押した時）は、その入力のこまに着いてから 1 回だけ
    const act = []; while (this.runCmd.length && this.runCmd[0][0] <= this.inTick) { const [, ac, s] = this.runCmd.shift(); act.push(ac); this.ran?.(s, ac, t); } return { ...i, act: act.length ? act : null };
  }
}
