// 受け取る側の共通部分: 包みを開き、人ごとの値の並びを作り、少し前の時刻で間を埋めて見せる
import { BR, readActor, readSelf, posOf } from './wire.mjs';

export const VB = [17, 14, 17, 10, 16, 18, 8]; // 乗り物の値のビット
export const TICK = 1000 / 60, RATE = 3;       // 写しは 3 こまに 1 回（毎秒 20 回）
const fd = (a, b) => ((a - b + 98304) & 65535) - 32768;
const byF = (h, f) => { for (let i = h.length - 1; i >= 0; i--) if (h[i].f === f) return h[i]; return null; };
const put = (h, e) => { let k = h.length; while (k > 0 && h[k - 1].t > e.t) k--; h.splice(k, 0, e); if (h.length > 90) h.shift(); };

export class Recv {
  // on.rel(文, こま): 必ず届く知らせ（順番どおりに 1 回ずつ）
  constructor(on = {}) { Object.assign(this, { on, H: new Map(), V: new Map(), maxF: null, mask: 0, relAck: 0, relQ: new Map(), off: null, late: [], buf: 100, frames: 0, dup: 0, relDup: 0, shots: 0, check: null }); }
  frame(b, now) {
    const r = new BR(b), f = r.u(16), t = r.u(24), ackIn = r.u(24) - 1, cmdAck = r.u(12);
    if (this.maxF == null) this.maxF = f;
    else { const d = fd(f, this.maxF); if (d > 0) { this.mask = d > 32 ? 0 : (this.mask * 2 ** d + 2 ** (d - 1)) % 2 ** 32; this.maxF = f; } else if (d < 0 && d >= -32 && !(Math.floor(this.mask / 2 ** (-d - 1)) & 1)) this.mask += 2 ** (-d - 1); else { this.dup++; return null; } }
    this.frames++;
    const self = r.u(1) ? readSelf(r) : null;
    const nr = r.u(6); for (let i = 0; i < nr; i++) { const n = r.u(16), s = r.txt(); if (n > this.relAck && !this.relQ.has(n)) this.relQ.set(n, s); else this.relDup++; }
    while (this.relQ.has(this.relAck + 1)) { this.relAck++; const s = this.relQ.get(this.relAck); this.relQ.delete(this.relAck); this.on.rel?.(JSON.parse(s), t, this.relAck); }
    const ns = r.u(6); this.shots += ns; for (let i = 0; i < ns; i++) { const id = r.u(8), age = r.u(2), yaw = r.u(12), pit = r.u(11); this.on.shot?.(id, t - age, yaw, pit); }
    const nv = r.u(6); for (let i = 0; i < nv; i++) { const id = r.u(10), d = r.u(5), h = this.V.get(id) || (this.V.set(id, []), this.V.get(id)), base = d ? byF(h, (f - d) & 65535) : null; if (d && !base) throw Error('乗り物の基準がない'); const w = r.u(5), q = base ? base.q.slice() : Array(7).fill(0); for (let k = 0; k < 7; k++) if (r.u(1)) q[k] = r.u(VB[k]); put(h, { f, t, w: w * RATE, q }); }
    const na = r.u(8); for (let i = 0; i < na; i++) { const id = r.u(8), d = r.u(5), h = this.H.get(id) || (this.H.set(id, []), this.H.get(id)), base = d ? byF(h, (f - d) & 65535) : null; if (d && !base) throw Error('人の基準がない ' + id + ' ' + d); const w = r.u(5), q = readActor(r, base ? base.q : null); this.check?.(f, id, q); put(h, { f, t, w: w * RATE, q }); }
    // 時計: いちばん早く届いた時の差を、ゆっくり追う。遅れのばらつきから、ためる時間を決める（足りない時はすぐ増やし、余る時はゆっくり減らす）
    const o = now - t * TICK; this.off = this.off == null ? o : o < this.off ? this.off + (o - this.off) * 0.3 : this.off + (o - this.off) * 0.004;
    this.late.push(o - this.off); if (this.late.length > 60) this.late.shift(); const L = this.late.slice().sort((x, y) => x - y), want = Math.max(80, Math.min(400, L[Math.floor(L.length * 0.95)] + 70)); this.buf += (want - this.buf) * (want > this.buf ? 0.2 : 0.01);
    return { f, t, ackIn, cmdAck, self };
  }
  ack(w) { w.u(this.maxF ?? 0, 16); w.u(this.mask, 32); w.u(this.relAck, 16); }
  renderT(now) { return (now - this.off - this.buf) / TICK; }
  // 時刻 rt（ホストのこま）の位置。動き始めの時刻（w こま前）が付いているので、止まっていた間は動かさない
  at(id, rt) {
    const h = this.H.get(id); if (!h || !h.length) return null; let j = h.length - 1; while (j > 0 && h[j].t > rt) j--; const p = h[j], n = h[j + 1], A = posOf(p.q); if (!n || rt <= p.t) return A;
    const B = posOf(n.q), t0 = Math.max(p.t, n.t - n.w), k = Math.max(0, Math.min(1, (rt - t0) / (n.t - t0))); if (Math.hypot(B[0] - A[0], B[2] - A[2]) > 8) return k >= 1 ? B : A; for (let i = 0; i < 3; i++) A[i] += (B[i] - A[i]) * k; return A;
  }
  last(id) { const h = this.H.get(id); return h && h.length ? h[h.length - 1].q : null; }
}
