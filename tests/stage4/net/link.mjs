// 人工の回線: 遅れ・ばらつき・欠け・途切れ。乱数は種で決まる（同じ条件なら同じ欠け方）
export const NETS = {
  通常: { rtt: 50, jit: 10, loss: 0.005, cut: [] },
  不安定: { rtt: 200, jit: 80, loss: 0.05, cut: [[30000, 31500]] },
};
const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const WRAP = 93; // 1 つの包みに付く外側の分（IP・UDP 28、暗号 37、中継の決まり 28 バイト。WebRTC のデータの通り道の見積もり）
export class Link {
  constructor(net, seed) { this.n = net; this.r = rng(seed); this.q = []; this.sent = 0; this.bytes = 0; this.lost = 0; this.big = 0; }
  send(at, data, size) { this.sent++; this.bytes += size; this.big = Math.max(this.big, size); const cut = this.n.cut.some(([a, b]) => at >= a && at < b), r = this.r(), j = this.r(); if (cut || r < this.n.loss) { this.lost++; return; } this.q.push([at + this.n.rtt / 2 + (j - 0.5) * 2 * this.n.jit / 2 + this.n.jit / 2, data]); }
  take(now) { if (!this.q.length) return []; const L = this.q.filter(p => p[0] <= now).sort((a, b) => a[0] - b[0]); if (L.length) this.q = this.q.filter(p => p[0] > now); return L.map(p => p[1]); }
}
