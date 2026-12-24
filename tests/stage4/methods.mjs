// 作業8（T82 の後半）: オンラインの 3 方式の比較。写しを配る（作業6.5の試作）／状態と入力を配る／入力だけを配る。合格条件はない（数を測るだけ）。
//   node tests/stage4/methods.mjs 64 [秒]   64 人（128 も同じ）。秒: わずかな違いを追う長さ（なければ 180）
//   node tests/stage4/methods.mjs 64 --ms   1 こまの重さと入力の量だけ（ほかの計測を止めて流す）
// 測る物: 入力の量、1 こまの重さ（ボットの考えとそれ以外）、全部をやり直す重さ、わずかな違いが広がる速さ、全員の入力を待つ方式の止まり方
import fs from 'node:fs';
import path from 'node:path';
import { load, step } from '../../src/engine/engine.js';
import war from '../../src/engine/modes/war.js';
import { prepare } from './sync.mjs';
import { BW, writeInput } from './net/wire.mjs';
import { NETS, Link, WRAP } from './net/link.mjs';

const n2 = (v) => Math.round(v * 100) / 100, TICK = 1000 / 60;
const fresh = (n) => load(JSON.parse(fs.readFileSync(prepare(n), 'utf8')));

// ---- 入力の量: 全員の入力を、試作と同じ形（前のこまと同じなら 1 ビット）で詰める。ボットの入力を、人の入力の代わりに使う
function inputs(n, secs = 60) {
  const G = fresh(n), S = G.S, last = new Map(), N = S.actors.length, think = war.think; let bits = 0, same = 0, all = 0, acts = 0, thinkMs = 0, ms = 0;
  war.think = (...a) => { const t = performance.now(), r = think(...a); thinkMs += performance.now() - t; return r; };
  try { for (let i = 0; i < 60 * secs; i++) { const t = performance.now(); step(G, {}); ms += performance.now() - t; for (const a of S.actors) { const w = new BW(32), q = writeInput(w, { ...a._inp, pitch: Math.max(-1.6, Math.min(1.6, a._inp.pitch || 0)) }, last.get(a.id)); last.set(a.id, q); bits += w.p; all++; if (w.p === 1) same++; for (const ac of a._inp.act || []) acts += JSON.stringify(ac).length + 4; } } } finally { war.think = think; }
  const per = bits / all; // 1 人 1 こまのビット
  // k 人ぶんの入力を、毎秒 hz 回の包みで配る。落ちても次で届くように、前の 1 回ぶんも付ける
  const rate = (k, hz) => n2((k * per * 60 * 2 + k * (acts * 8 / N / secs) * 2 + (WRAP + 6) * 8 * hz) / 1000);
  return { per: n2(per), same: n2(100 * same / all), step: n2(ms / (60 * secs)), think: n2(thinkMs / (60 * secs)), acts: n2(acts * 8 / N / secs), rate: { '8人': rate(8, 20), '16人': rate(16, 20), 全員: rate(N, 20), '全員・毎秒60回': rate(N, 60) } };
}
// ---- わずかな違い: 三角関数などの答えが、1 割の呼び出しで最後の 1 桁だけ違う端末をまねて、同じ続きを流す。
//  規格では、これらの答えは「近い値」でよく、ブラウザや機種で最後の桁が違ってもよいことになっている
const F64 = new Float64Array(1), U64 = new BigInt64Array(F64.buffer), FN = ['sin', 'cos', 'tan', 'atan2', 'atan', 'asin', 'acos', 'exp', 'pow', 'log', 'hypot'];
function other(share) { const old = {}; let n = 0, k = 0; for (const f of FN) { const g = old[f] = Math[f]; Math[f] = (...a) => { const v = g(...a); n++; if (!Number.isFinite(v) || v === 0) return v; F64[0] = v; const h = Number(BigInt.asUintN(32, (U64[0] ^ (U64[0] >> 32n)) * 2654435761n)) / 4294967296; if (h >= share) return v; k++; U64[0] += h < share / 2 ? 1n : -1n; return F64[0]; }; } return { off() { for (const f of FN) Math[f] = old[f]; }, get n() { return n; }, get k() { return k; } }; }
function drift(n, share, secs = 180) {
  const track = (sh) => { const G = fresh(n), S = G.S, out = [], M = sh ? other(sh) : null; try { for (let i = 0; i < 60 * secs; i++) { step(G, {}); if (i % 60 === 59) out.push(Float64Array.from(S.actors.flatMap(a => [a.x, a.z, a.alive ? 1 : 0]))); } } finally { if (M) M.off(); } return { out, end: S.m.tickets.map(v => Math.ceil(v)), calls: M ? Math.round(M.n / (60 * secs)) : 0 }; };
  const A = track(0), B = track(share), N = A.out[0].length / 3, off = A.out.map((p, k) => { let c = 0; for (let i = 0; i < N; i++) if (Math.hypot(p[i * 3] - B.out[k][i * 3], p[i * 3 + 1] - B.out[k][i * 3 + 1]) > 0.1 || p[i * 3 + 2] !== B.out[k][i * 3 + 2]) c++; return c; });
  const at = (k) => { const i = off.findIndex(c => c >= k); return i < 0 ? null : i + 1; };
  return { share, calls: B.calls, first: at(1), tenth: at(Math.ceil(N * 0.1)), half: at(Math.ceil(N * 0.5)), end: off[off.length - 1] + '/' + N, tickets: [A.end, B.end] };
}
// ---- 全員の入力がそろうまで進めない方式: D こま先の入力を送り、間に合わない間は全員が止まる。落ちた分は次の包み（20 回/秒・前の 5 回ぶん付き）で届く
function lockstep(k, net, D, secs = 90) {
  const L = Array.from({ length: k }, (_, i) => new Link({ ...NETS[net], rtt: NETS[net].rtt * 2 }, 1000 + i)), got = Array(k).fill(-1); let t = 0, sent = 0, stall = 0, longest = 0, run = 0; // 相手 → 主 → ほかの相手（片道 2 回ぶん）
  for (let i = 0; i < 60 * secs; i++) { const now = i * TICK; if (i % 3 === 0) { sent = t + D; for (const l of L) l.send(now, sent, 100); } L.forEach((l, j) => { for (const s of l.take(now)) got[j] = Math.max(got[j], s); }); if (t < Math.min(...got)) { t++; run = 0; } else { stall++; run++; longest = Math.max(longest, run); } }
  return { k, net, delay: Math.round(D * TICK), stall: n2(100 * stall / (60 * secs)), longest: Math.round(longest * TICK) };
}
const n = +process.argv[2] || 64, LONG = +process.argv[3] || 180, I = inputs(n);
if (process.argv.includes('--ms')) { console.log(JSON.stringify(I)); process.exit(0); }
const r = { n, inputs: I, whole: Object.fromEntries(Object.entries({ 通常: 6.92, 不安定: 24.2 }).map(([k, v]) => [k, { ticks: v, ms: n2(v * I.step), cpu: Math.round(v * I.step * 20 / 10) + '%' }])), long: LONG, drift: [drift(n, 0.1, LONG)], lock: [] };
for (const k of [8, 16, n]) for (const net of ['通常', '不安定']) for (const D of [6, 12, 18, 30]) r.lock.push(lockstep(k, net, D));
fs.mkdirSync(path.resolve(import.meta.dirname, '../../test-results/stage4'), { recursive: true }); fs.writeFileSync(path.resolve(import.meta.dirname, `../../test-results/stage4/methods-${n}.json`), JSON.stringify(r));
console.log(JSON.stringify({ ...r, lock: undefined }, null, 1)); for (const l of r.lock) console.log(`${l.k}人・${l.net}・入力の遅れ ${l.delay}ms: 止まっている時間 ${l.stall}%・いちばん長く ${l.longest}ms`);
