// 作業6.5（T82 の中盤）: 端末の中だけで、主（ホスト）と相手（ゲスト）を動かす同期の試作。ゲーム本体には入れていない。
//  人工の回線（通常: 往復 50ms・ばらつき 10ms・欠け 0.5%／不安定: 往復 200ms・ばらつき 80ms・欠け 5%・1.5 秒の途切れ）で、
//  1 人あたりの通信量、ほかの人の表示のずれ、操作から反映まで、自分の動きの直し、主の処理時間を 64 人と 128 人で測る。
//   node tests/stage4.mjs 6.5            全部（4 条件）
//   node tests/stage4/sync.mjs 64 通常    1 条件だけ
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { suite } from './lib.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import { VERSION } from '../../src/engine/data/version.js';
import { placeAmmo } from '../../src/engine/ammobox.js';
import { pvpDamage } from '../../src/engine/combat.js';
import { isLead, leadKey } from '../../src/war/squad.js';
import { packWorld } from '../../src/war/destruct.js';
import { VEH } from '../../src/war/vehicles.js';
import { unpack } from '../../src/engine/pack.js';
import { BW, WID, posOf, quant } from './net/wire.mjs';
import { Recv, TICK, RATE } from './net/recv.mjs';
import { Shared, Peer } from './net/host.mjs';
import { Link, NETS, WRAP } from './net/link.mjs';
import { worldText } from './net/same.mjs';

const self = fileURLToPath(import.meta.url), SIZE = { 64: 'medium', 128: 'large' }, JOIN = 7200, SEC = 90;
const q = (L, k) => { if (!L.length) return NaN; const a = Float64Array.from(L).sort(); return a[Math.min(a.length - 1, Math.floor(a.length * k))]; }, avg = (L) => L.length ? L.reduce((a, b) => a + b, 0) / L.length : NaN, n2 = (v) => Math.round(v * 100) / 100;

// 参加する時の状態（120 秒の時点）を作って、ファイルに置く
export function prepare(n) {
  const file = path.join(os.tmpdir(), `stage4-sync-${VERSION}-${n}.json`); if (fs.existsSync(file)) return file;
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: SIZE[n], seed: 7, roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }] }), p = G.S.actors.find(a => a.pid === 0);
  while (G.S.t < JOIN) step(G, !p.alive && G.S.t === JOIN - 900 ? { [p.id]: { mx: 0, mz: 0, yaw: 0, pitch: 0, act: [{ a: 'warDeploy', at: 'hq', cls: 'assault' }] } } : {});
  if (!p.alive) throw Error('台本の人が出撃できていない');
  fs.writeFileSync(file, JSON.stringify(dump(G))); return file;
}
// 試験の準備: 台本の時刻の前に、箱・傷・倒れた味方などを置く（ホストの側だけ）
function stage(S, w, p, sec, did, ev) {
  const at = (k, t, f) => { if (sec >= t && !did[k]) { did[k] = sec; f(); } }, foe = S.actors.find(a => a.team !== p.team); let mate = S.actors.find(a => a.team === p.team && a.squad === p.squad && a !== p);
  const drain = () => { const g = p.inv.w[0]; g.mags = g.mags.slice(0, 2); g.mag = Math.min(g.mag, 9); }, box = (id) => { placeAmmo(S, p, id, ev); S.ammo[S.ammo.length - 1].by = mate.id; };
  at('box1', 7.5, () => { drain(); box('ammobig'); }); at('box2', 16.5, () => { drain(); const b = S.ammo[S.ammo.length - 1]; if (!b || Math.hypot(b.x - p.x, b.z - p.z) > 1.8) box('ammobig'); });
  at('mag', 25.7, () => { const g = p.inv.w[0]; while (g.mags.length < 4) g.mags.push(30); g.mag = 12; }); at('part', 34.6, () => { const g = p.inv.w[0]; g.mags = [30, 11, 9, 14]; g.mag = 20; });
  at('kit', 39.5, () => { box('aidkit'); p.hp = 35; p.bleed = 1; });
  // 倒す前に、その味方を車から降ろし、出撃した直後の守りを外し、止める（2027-01-01 18:48 の承認。準備だけ。押す数・順番・ずれの基準は変えていない）。0.1.159 の 128 人では、ちょうど走り出した車に守られて乗っていて、倒れなかった
  // 128 人の場面で、倒す役の味方が、試合の中でもう死んでいた時だけ、生きている別の分隊員にする（2027-01-02 00:30 の承認。準備だけ。押す 11 個・順番・ずれの基準は変えていない）
  at('down', 47.5, () => { if (S.actors.length > 64 && !mate.alive) { mate = S.actors.find(a => a.team === p.team && a.squad === p.squad && a !== p && a.alive && !a.down) || mate; did.mateSwap = mate.id; } const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw); if (!mate.alive || mate.down) did.mateBad = 1; if (mate.veh) { const v = S.veh.find(q => q.id === mate.veh.id); if (v && v.seats[mate.veh.seat] === mate.id) v.seats[mate.veh.seat] = null; mate.veh = null; } Object.assign(mate, { spawnProt: 0, hqProt: 0, vx: 0, vy: 0, vz: 0 }); mate.x = p.x + fx * 0.6; mate.z = p.z + fz * 0.6; mate.y = p.y; mate.act = null; pvpDamage(S, mate, 300, foe, 'chest', 0, 1, ev, 'bullet'); did.mate = mate.id; });
  at('sqp', 54, () => { const k = leadKey(p); (S.m.sqp || (S.m.sqp = {}))[k] = 1000; if (!isLead(S, p)) { const L = S.m.lead[k]; L.id = p.id; L.gen++; } });
  // 相手が押すのと同じ頃に、役職をほかの人へ移す（相手はまだ知らない）
  at('steal', 58.99, () => { const L = S.m.lead[leadKey(p)]; L.id = mate.id; L.gen++; }); at('back', 61, () => { const L = S.m.lead[leadKey(p)]; L.id = p.id; L.gen++; });
}

// 1 条件。戻り値: 測った数
export async function run(n, netName, o = {}) {
  const net = NETS[netName], file = prepare(n), json = fs.readFileSync(file, 'utf8'), G = load(JSON.parse(json)), { S, w } = G, p = S.actors.find(a => a.pid === 0), N = S.actors.length, IX = new Map(S.actors.map((a, i) => [a.id, i])), SECS = o.sec || SEC;
  const wk = new Worker(new URL('./net/client.mjs', import.meta.url), { workerData: { file, net: netName } }); let res = null, bad = null; wk.on('message', (m) => { const r = res; res = null; r(m); }); wk.on('error', (e) => { bad = e; if (res) { const r = res; res = null; r(null); } });
  const ask = (m) => new Promise((r) => { res = r; if (m) wk.postMessage(m); if (bad) r(null); }), hello = await ask(null); if (!hello) throw bad;
  const sh = new Shared(G, WID), up = new Link(net, 11), down = new Link(net, 12), me = new Peer(sh, p.id), ran = []; me.ran = (s, ac, t) => ran.push([s, ac.a + (ac.k ? ':' + ac.k : ''), t]);
  // 見るだけの相手: 前線のボット（近くに人がいちばん多い）と、後ろのボット
  const crowd = (a) => S.actors.filter(b => b.alive && b !== a && Math.hypot(b.x - a.x, b.z - a.z) < 100).length, foot = S.actors.filter(a => a.ai && a.alive && !a.veh).sort((a, b) => crowd(b) - crowd(a)), front = foot[0], back = foot[foot.length - 1];
  const V = [['前線', front, {}], ['前線・優先なし', front, { prio: false }], ['前線・500B', front, { budget: 500 }], ['前線・500B優先なし', front, { budget: 500, prio: false }], ['前線・上限なし', front, { budget: 9000 }], ['後方', back, {}]].map(([name, a, op], i) => { const pe = new Peer(sh, a.id, op), rec = new Map(), rcv = new Recv(); let wrong = 0, seen = 0; rcv.check = (f, id, v) => { seen++; if (JSON.stringify(rec.get(f)?.get(id)) !== JSON.stringify(v)) wrong++; }; return { name, a, pe, rec, rcv, up: new Link(net, 100 + i), down: new Link(net, 200 + i), get wrong() { return wrong; }, get seen() { return seen; }, err: [], ek: 0 }; });
  const hist = [], did = {}, vis = [], evs = [], opEv = [], T0 = S.t; let shMs = 0, shN = 0, stMs = 0, froze = 0, cut = null; const errs = new Map([['本人', []], ...V.map(v => [v.name, []])]);
  const truth = (t) => { const k = t - T0, a = Math.max(0, Math.min(hist.length - 1, Math.floor(k))), b = Math.min(hist.length - 1, a + 1), f = Math.max(0, Math.min(1, k - a)); return (i) => { const A = hist[a], B = hist[b]; return [A[i * 3] + (B[i * 3] - A[i * 3]) * f, A[i * 3 + 1] + (B[i * 3 + 1] - A[i * 3 + 1]) * f, A[i * 3 + 2] + (B[i * 3 + 2] - A[i * 3 + 2]) * f]; }; };
  const snap = () => { const A = new Float32Array(N * 3); S.actors.forEach((a, i) => { A[i * 3] = a.x; A[i * 3 + 1] = a.y; A[i * 3 + 2] = a.z; }); hist.push(A); }; snap();
  const END = SECS * 60, TAIL = 240;
  // 自分の動きの直しの内訳（12-25 17:19「回数と内訳を毎回記録」。合否には使わない）: こまごとに、ホストの側で台本の人のそばに何があったか
  const NEAR = [], near = () => { const F = (v) => { const D = VEH[v.type], cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), dx = p.x - v.x, dz = p.z - v.z, l = dx * cy - dz * sy, f = dx * sy + dz * cy; return Math.hypot(Math.max(0, Math.abs(l) - D.W / 2), Math.max(0, Math.abs(f) - D.L / 2)); };
    NEAR.push(S.veh.some(v => !v.dead && Math.abs(v.y - p.y) < 2 && F(v) < 0.6) ? '車のそば' : S.actors.some(b => b !== p && b.alive && b.down && Math.hypot(b.x - p.x, b.z - p.z) < 1.6) ? '倒れた人のそば' : S.actors.some(b => b !== p && b.alive && !b.veh && Math.hypot(b.x - p.x, b.z - p.z) < 1) ? '人のそば' : ''); };
  const WHY = ['車のそば', '倒れた人のそば', '人のそば'], whyAt = (ms) => { const k = Math.round(ms / TICK) - 4, W = NEAR.slice(Math.max(0, k - 6), k + 3); return WHY.find(x => W.includes(x)) || '走り出しなど'; };
  for (let i = 0; i < END + TAIL; i++) {
    const now = i * TICK, sec = i / 60, ev = []; for (const b of up.take(now)) me.recv(b, now);
    if (i < END) {
      stage(S, w, p, sec, did, ev); const inp = me.input(S.t); let t = performance.now(); const e2 = step(G, inp ? { [p.id]: inp } : {}); stMs += performance.now() - t; ev.push(...e2); snap(); near();
      for (const e of e2) if ((e.e === 'deny' && e.id === p.id) || (e.e === 'revive' && e.by === p.id) || (e.e === 'actcancel' && e.id === p.id) || (e.e === 'rally' && e.by === p.id) || (e.e === 'act' && e.id === p.id) || (e.e === 'reload' && e.id === p.id)) opEv.push([now, e.e, e.k, e.why || '']);
      if (p.alive && p.hp < 30 && !did.kit) p.hp = 100; // 台本の途中で倒れないように
    } else froze++;
    // 送る（毎秒 20 回）
    const out = []; let t = performance.now(); sh.events(ev, out); if (S.t % RATE === 0 || froze) { if (froze) { S.t = Math.ceil(S.t / 30) * 30; } }
    if (froze ? froze % RATE === 1 : S.t % RATE === 0) {
      const base = S.t; if (froze) S.t = Math.ceil(S.t / 30) * 30; sh.tick(out); S.t = base; shMs += performance.now() - t; shN++;
      for (const m of out) { const s = JSON.stringify(m); me.say(s); for (const v of V) v.pe.say(s); }
      const meas = shN % 5 === 0, b = me.frame(now, meas); down.send(now, b, b.length + WRAP); if (meas) me.stat.mN = (me.stat.mN || 0) + 1;
      for (const v of V) { const f = v.pe.frame(now, meas && (v.name === '前線' || v.name === '後方')); if (meas) v.pe.stat.mN = (v.pe.stat.mN || 0) + 1; const s = v.pe.sent.get(v.pe.fr); v.rec.set(v.pe.fr, new Map(s.out)); if (v.rec.size > 400) v.rec.delete(v.rec.keys().next().value); v.down.send(now, f, f.length + WRAP); }
      sh.flush();
    } else shMs += performance.now() - t;
    // 相手: 受け取って 1 こま進み、入力を返す
    const view = i % 6 === 0, m = await ask({ now, pk: down.take(now), sec, view }); if (!m) throw bad; if (m.out) up.send(now, m.out, m.out.length + WRAP);
    if (m.view && i < END) vis.push(['本人', p, now, m.view.V, m.view.rt, m.view.buf, i]);
    for (const v of V) { for (const b of v.up.take(now)) v.pe.recv(b, now); for (const b of v.down.take(now)) v.rcv.frame(b, now); if (i % 2 === 0 && v.rcv.frames) { const a = new BW(64); v.rcv.ack(a); a.u(0, 1); const b = a.out(); v.up.send(now, b, b.length + WRAP); } if (view && i < END && v.rcv.frames) { const rt = v.rcv.renderT(now), A = new Float32Array(N * 3).fill(NaN); S.actors.forEach((a, k) => { const x = v.rcv.at(a.id, rt); if (x) A.set(x, k * 3); }); vis.push([v.name, v.a, now, A, rt, v.rcv.buf, i]); } }
    // 途切れの後: 自分の位置が戻るまで
    if (net.cut.length && i < END && now >= net.cut[0][1] && !cut && m.view) { const e = Math.hypot(m.view.me[0] - p.x, m.view.me[2] - p.z); if (e < 1.2) cut = now - net.cut[0][1]; }
    // 溜めた見え方を、起きた後の本当の位置と比べる（撃った入力が届く頃の位置もいるため、少し後で）
    while (vis.length && (vis[0][6] + 40 <= i || i >= END)) {
      const [name, a, , A, rt, buf, i0] = vis.shift(), F = truth(rt), H = truth(T0 + i0), L = truth(T0 + i0 + (net.rtt / 2) / TICK + 3), E = errs.get(name), va = H(IX.get(a.id));
      if (i0 < 180) continue; // 参加して 3 秒は数えない
      S.actors.forEach((b, k) => { if (b === a || Number.isNaN(A[k * 3])) return; const x = F(k), h = H(k), l = L(k), d = Math.hypot(h[0] - va[0], h[2] - va[2]), e1 = Math.hypot(A[k * 3] - x[0], A[k * 3 + 1] - x[1], A[k * 3 + 2] - x[2]), e2 = Math.hypot(A[k * 3] - h[0], A[k * 3 + 1] - h[1], A[k * 3 + 2] - h[2]), pr = truth(T0 + i0 - 6)(k), mv = Math.hypot(h[0] - pr[0], h[2] - pr[2]) > 0.1;
        // 撃つ人から見た横のずれ（巻き戻しなし: 入力が届いた時の位置と比べる。あり: 相手が見ていた時刻の位置と比べる）
        const nx = (h[2] - va[2]) / Math.max(1, d), nz = -(h[0] - va[0]) / Math.max(1, d), s0 = Math.abs((A[k * 3] - l[0]) * nx + (A[k * 3 + 2] - l[2]) * nz), s1 = Math.abs((A[k * 3] - x[0]) * nx + (A[k * 3 + 2] - x[2]) * nz); E.push([d, e1, e2, mv ? 1 : 0, s0, s1, buf, b.team !== a.team ? 1 : 0, b.veh ? 1 : 0]); });
    }
  }
  const G2 = await ask({ end: 1 }); wk.terminate();
  // 終わりの比べ: 届いた物を全部足すと、ホストと同じか
  const inv = [p.inv.w.map(x => x && [x.mag, x.ch || 0, x.res || 0, x.mags && x.mags.slice()]), p.inv.gear.map(g => [g.id, g.n])], T = (v) => JSON.stringify(v), hostBox = (S.ammo || []).map(b => [b.id, b.team, Math.round(b.left * 10) / 10]).sort((a, b) => a[0] - b[0]);
  const wt = worldText(packWorld(w), unpack), same = { box: T(hostBox) === T(G2.boxes), inv: T(inv) === T(G2.inv), lead: T(Object.entries(S.m.lead).map(([k, L]) => [k, L.id, L.gen]).sort()) === T(Object.entries(G2.lead).map(([k, L]) => [k, L.id, L.gen]).sort()), flag: T(S.m.flags.map(f => f.owner)) === T(G2.owner), tickets: T(S.m.tickets) === T(G2.tickets), world: Object.keys(wt).filter(k => T(wt[k]) !== T(G2.world[k])), end: 0 };
  { let ok = 0, all = 0; const Q = V[4]; for (const a of S.actors) { if (a === Q.a) continue; all++; if (JSON.stringify(Q.rcv.last(a.id)) === JSON.stringify(quant(S, a, WID))) ok++; } same.end = ok + '/' + all; if (!same.inv) same.invDiff = [inv, G2.inv]; if (same.world.length) same.worldDiff = same.world.map(k => [k, T(wt[k]).slice(0, 300), T(G2.world[k]).slice(0, 300)]); }
  const dur = END / 60, kb = (L) => n2((L.bytes * 8) / 1000 / ((END + TAIL) / 60)), cls = [[0, 30], [30, 80], [80, 150], [150, 300], [300, 9999]];
  const tab = (E) => cls.map(([a, b]) => { const L = E.filter(e => e[0] >= a && e[0] < b && e[3]); return { d: `${a}〜${b === 9999 ? '' : b}m`, n: L.length, at: [n2(q(L.map(e => e[1]), 0.5)), n2(q(L.map(e => e[1]), 0.95)), n2(q(L.map(e => e[1]), 0.99))], now: [n2(q(L.map(e => e[2]), 0.5)), n2(q(L.map(e => e[2]), 0.95)), n2(q(L.map(e => e[2]), 0.99))] }; });
  const aim = (E) => { const L = E.filter(e => e[7] && e[3] && !e[8] && e[0] < 100); return { n: L.length, no: n2(L.filter(e => e[4] > 0.25).length / L.length * 100), re: n2(L.filter(e => e[5] > 0.25).length / L.length * 100) }; };
  const part = (st) => ({ 頭: n2(st.head / 8 / st.frames), 自分: n2(st.self / 8 / st.frames), 知らせ: n2(st.rel / 8 / st.frames), 撃った: n2(st.shot / 8 / st.frames), 乗り物: n2(st.veh / 8 / st.frames), 人: n2(st.actors / 8 / st.frames), 送った人: n2(st.n / st.frames), 送りたい人: n2(st.want / st.frames) }), way = (st) => st.mN ? { JSON全部: n2(st.json / st.mN * 20 * 8 / 1000), 詰めるだけ: n2(st.full / st.mN * 20 / 1000), 変わった分だけ: n2(st.delta / st.mN * 20 / 1000) } : null;
  const inCut = (x) => net.cut.length && x[0] > net.cut[0][0] - 200 && x[0] < net.cut[0][1] + 1500, ok = (L) => L.filter(x => !inCut(x)).map(x => x[1]);
  const why = {}; for (const x of G2.stat.corr) if (x[1] > 0.05 && !inCut(x)) { const k = whyAt(x[0]); (why[k] = why[k] || []).push(`${(x[0] / 1000).toFixed(1)}秒${(x[1] * 100).toFixed(0)}cm`); }
  return { n: N, net: netName, version: VERSION, join: { kb: Math.round(json.length / 1024), gz: Math.round(zlib.gzipSync(json, { level: 6 }).length / 1024), ms: Math.round(hello.loadMs) },
    guest: { down: kb(down), up: kb(up), big: down.big, lost: [down.lost, down.sent, up.lost, up.sent], part: part(me.stat), way: way(me.stat), corr: [n2(q(ok(G2.stat.corr), 0.5) * 100), n2(q(ok(G2.stat.corr), 0.95) * 100), n2(Math.max(...ok(G2.stat.corr)) * 100)], corrAt: G2.stat.corr.filter(x => x[1] > 0.05).map(x => [Math.round(x[0]), n2(x[1])]), corrBig: ok(G2.stat.corr).filter(x => x > 0.05).length + '/' + ok(G2.stat.corr).length, corrWhy: why, cutMax: net.cut.length ? n2(Math.max(...G2.stat.corr.filter(x => x[0] > net.cut[0][0] && x[0] < net.cut[0][1] + 1500).map(x => x[1]))) : null, back: cut, ms: n2(G2.stat.ms / (END + TAIL)), replay: n2(G2.stat.replay / G2.stat.self), hold: me.hold, miss: me.stat.miss, skip: me.stat.skip, dupCmd: me.stat.dup, relDup: G2.relDup, relOrder: G2.stat.badBase, rel: [G2.relAck, me.relN], cmds: [G2.cmds, me.cmdN, ran.length], buf: n2(avg(errs.get('本人').map(e => e[6]))) },
    views: V.map(v => ({ name: v.name, down: kb(v.down), up: kb(v.up), big: v.down.big, part: part(v.pe.stat), way: way(v.pe.stat), err: tab(errs.get(v.name)), aim: aim(errs.get(v.name)), wrong: v.wrong, seen: v.seen, ms: n2(v.pe.stat.ms / v.pe.stat.frames), shots: v.rcv.shots, near: n2(avg(errs.get(v.name).filter(e => e[0] < 100).map(() => 1).length ? [errs.get(v.name).filter(e => e[0] < 100).length / Math.max(1, errs.get(v.name).length) * (N - 1)] : [0])) })), err: tab(errs.get('本人')),
    host: { step: n2(stMs / END), share: n2(shMs / shN), frame: n2(me.stat.ms / me.stat.frames) }, same, ran, log: G2.log, opEv, did };
}
// 読むための短い形
export function brief(r) {
  const J = JSON.stringify, g = r.guest, L = [`${r.n}人・${r.net}・${r.version}  途中参加 ${r.join.kb}KB（縮めて${r.join.gz}KB）・読み込み${r.join.ms}ms`, `本人: 下り${g.down}・上り${g.up}kbit/秒  いちばん大きい包み${g.big}B  落ちた包み 下り${g.lost[0]}/${g.lost[1]}・上り${g.lost[2]}/${g.lost[3]}  ためる時間${g.buf}ms`, `  中身(B/回) ${J(g.part)}`, `  作り方の比べ(kbit/秒) ${J(g.way)}`,
    `  自分の動きの直し cm 中央・95%・最大 ${J(g.corr)}  5cm超${g.corrBig}（${Object.entries(g.corrWhy).map(([k, L]) => k + L.length).join('・') || 'なし'}）  途切れの間の最大${g.cutMax}m・戻るまで${g.back}ms  1回のやり直し${g.replay}こま  相手の処理${g.ms}ms/こま`, `  入力: ためる${g.hold}こま・足りない${g.miss}・飛ばした${g.skip}  操作 押した${g.cmds[0]}・受けた${g.cmds[1]}・実行${g.cmds[2]}（重ねて届いた${g.dupCmd}）  知らせ ${g.rel[0]}/${g.rel[1]}（重ねて届いた${g.relDup}・順番違い${g.relOrder}）`];
  const E = (e) => e.map(x => `${x.d} 見ている時刻${x.at.join('/')} 今${x.now.join('/')}（${x.n}）`).join('\n      ');
  L.push('  表示のずれ m（動いている人。中央/95%/99%）\n      ' + E(r.err));
  for (const v of r.views) { L.push(`${v.name}: 下り${v.down}・上り${v.up}kbit/秒 最大${v.big}B 作る${v.ms}ms 100m以内${v.near}人 撃った知らせ${v.shots} 食い違い${v.wrong}/${v.seen} 敵への横のずれ25cm超: 巻き戻しなし${v.aim.no}%・あり${v.aim.re}%（${v.aim.n}）`, `  中身(B/回) ${J(v.part)}${v.way && v.way.JSON全部 ? '\n  作り方の比べ(kbit/秒) ' + J(v.way) : ''}\n      ` + E(v.err)); }
  L.push(`主: 1こま${r.host.step}ms・全員に共通の用意${r.host.share}ms/回・1人ぶん${r.host.frame}ms/回`, '終わりの比べ ' + J(r.same), '実行 ' + J(r.ran), '記録 ' + r.log.map(x => x.map((v, i) => i === 1 ? Math.round(v) : v).join(' ')).join(' | '), 'ホスト ' + r.opEv.map(x => [Math.round(x[0]), ...x.slice(1)].join(' ')).join(' | '), J(r.did));
  return L.join('\n');
}
// 全員ぶんの包みを作る時間（1 回の送り＝ 50ms ごと）。返事は 100ms 後に全部届いたことにする
export function crowdCost(n) {
  const G = load(JSON.parse(fs.readFileSync(prepare(n), 'utf8'))), { S } = G, sh = new Shared(G, WID), P = S.actors.map(a => new Peer(sh, a.id)), Lm = [], Ls = [], q2 = []; let bytes = 0, fr = 0;
  for (let i = 0; i < 600; i++) { const ev = step(G, {}), out = []; let t = performance.now(); sh.events(ev, out); if (S.t % RATE) continue; sh.tick(out); const T = out.map(m => JSON.stringify(m)); const a = performance.now() - t; t = performance.now(); const now = i * TICK; for (const pe of P) { for (const s of T) pe.say(s); const b = pe.frame(now, false); bytes += b.length + WRAP; fr++; } if (i > 120) { Ls.push(a); Lm.push(performance.now() - t); } sh.flush(); q2.push(P.map(pe => [pe, pe.fr, pe.relN])); if (q2.length > 2) for (const [pe, F, rn] of q2.shift()) { pe.got(F, now); pe.rel = pe.rel.filter(m => m.n > rn); } }
  return { n, people: P.length, share: n2(avg(Ls)), all: n2(avg(Lm)), p95: n2(q(Lm, 0.95)), cpu: n2((avg(Lm) + avg(Ls)) * 20 / 10), upMbit: n2(bytes * 8 / 1e6 / 10), avgB: Math.round(bytes / fr) };
}
// 押してから: 手元に出るまで・ホストが行うまで・相手が結果を知るまで（ms）
export function times(r) {
  const P = Object.fromEntries(r.log.filter(x => x[0] === 'press').map(x => [x[2], x[1]])), first = (t, f) => { const x = r.log.find(y => y[1] > t && f(y)); return x ? Math.round(x[1] - t) : null; }, loc = (t) => { const x = r.log.find(y => y[0] === 'local' && y[1] >= t && y[1] < t + 20); return x ? Math.round(x[1] - t) : null; }, host = (t, f) => { const x = r.opEv.find(y => y[0] >= t && f(y)); return x ? Math.round(x[0] - t) : null; }, act = (k) => (y) => y[0] === 'host.act' && y[2] === k, st = (k) => (y) => y[0] === 'host.st' && y[2] === k;
  return { 補給: [loc(P.補給), host(P.補給, e => e[2] === 'supply'), first(P.補給, act('supply'))], 交換: [loc(P.交換), host(P.交換, e => e[2] === 'tac'), first(P.交換, st('reload:tac'))], '2回目（落とす）': [loc(P.交換2度目), host(P.交換2度目, e => e[2] === 'fast'), first(P.交換2度目, st('reload:fast'))], まとめる: [loc(P.詰め替え), null, first(P.詰め替え, st('consol'))], 手当て: [loc(P.手当て), host(P.手当て, e => e[2] === 'aid'), first(P.手当て, act('aid'))], 起こす: [loc(P.起こす), host(P.起こす, e => e[2] === 'revive'), first(P.起こす, act('revive'))], ビーコン: [loc(P.ビーコン), host(P.ビーコン, e => e[1] === 'rally'), first(P.ビーコン, y => y[0] === 'rally')] };
}
// 合否の目安は、試作の最初の数字を見た後に決めた。後の版で悪くなっていないかを見るための物で、実機や本物の回線の合格ではない
export default async function () {
  const { check, attempt, done } = suite('6.5', '端末の中の同期の試作');
  const dir = path.resolve(import.meta.dirname, '../../test-results/stage4'); fs.mkdirSync(dir, { recursive: true });
  const src = path.resolve(import.meta.dirname, '../../src'), files = fs.readdirSync(src, { recursive: true }).filter(f => String(f).endsWith('.js'));
  check('試作はゲーム本体から読まれていない', !files.some(f => fs.readFileSync(path.join(src, String(f)), 'utf8').includes('stage4/')), `${files.length}ファイル`);
  for (const n of [64, 128]) for (const net of ['通常', '不安定']) await attempt(`${n}人・${net}`, async () => {
    const r = await run(n, net), g = r.guest, T = `${n}人・${net}: `, bad = net === '不安定'; r.times = times(r); fs.writeFileSync(path.join(dir, `sync-${n}-${net}.json`), JSON.stringify(r));
    const lost = g.lost[0] + g.lost[2];
    check(T + '押した操作は、落ちた包みがあっても、順番どおりに 1 回ずつ行われる', g.cmds[0] >= 11 && g.cmds[0] === g.cmds[1] && g.cmds[1] === g.cmds[2] && r.ran.every((x, i) => x[0] === i + 1) && lost > 0, `押した${g.cmds[0]}・行った${g.cmds[2]}・重ねて届いた${g.dupCmd}・落ちた包み${lost}`);
    check(T + '必ず届ける知らせは、全部・順番どおり', g.rel[0] === g.rel[1] && g.relOrder === 0 && g.rel[1] > 100, `${g.rel[0]}/${g.rel[1]}・重ねて届いた${g.relDup}`);
    const s = r.same; check(T + '終わった時、箱・持ち物・役職・拠点・チケット・壊れた地図・全員の値が主と同じ', s.box && s.inv && s.lead && s.flag && s.tickets && !s.world.length && s.end === `${r.n - 1}/${r.n - 1}`, { ...s, world: s.world.length });
    check(T + '差だけを送っても、開いた値は送った値とすべて同じ', r.views.every(v => v.wrong === 0 && v.seen > 1000), r.views.map(v => `${v.wrong}/${v.seen}`).join(' '));
    const V = r.views.filter(v => v.name === '前線' || v.name === '後方'); check(T + '1 つの包みは 1,200 バイト以下、1 人あたり 下り 256kbit/秒 以下', Math.max(g.big, ...V.map(v => v.big)) <= 1200 && Math.max(g.down, ...V.map(v => v.down)) <= 256, `最大${Math.max(g.big, ...V.map(v => v.big))}B・下り 本人${g.down} 前線${V[0].down} 後方${V[1].down}・上り${g.up}`);
    const e = V[0].err.slice(0, 3); check(T + (bad ? '前線で 150m 以内の動く人のずれ（見ている時刻）は、95% が 0.3m 以下' : '前線で 150m 以内の動く人のずれ（見ている時刻）は、95% が 0.05m 以下'), e.every(x => x.n > 300 && x.at[1] <= (bad ? 0.3 : 0.05)), e.map(x => `${x.d} ${x.at.join('/')}`).join('  '));
    check(T + '撃った時に、相手が見ていた時刻へ巻き戻せば、敵への横のずれ 25cm 超は ' + (bad ? '5%' : '1%') + ' 以下', V[0].aim.re <= (bad ? 5 : 1), `巻き戻しなし${V[0].aim.no}%・あり${V[0].aim.re}%`);
    const big = g.corrBig.split('/').map(Number); check(T + '自分の動きの直しは、95% が 1cm 以下、5cm 超は 0.5% 以下' + (bad ? '（途切れの間を除く）。1.5 秒の途切れからは 1 秒以内に戻る' : ''), g.corr[1] <= 1 && big[0] / big[1] <= 0.005 && (!bad || g.back <= 1000), `cm ${g.corr.join('/')}・5cm超${g.corrBig}・内訳 ${Object.entries(g.corrWhy).map(([k, L]) => `${k}${L.length}（${L.slice(0, 3).join(' ')}${L.length > 3 ? ' ほか' : ''}）`).join('・') || 'なし'}` + (bad ? `・途切れの間の最大${g.cutMax}m・戻るまで${Math.round(g.back)}ms` : ''));
    check(T + '役職が移った後に届いた、前の世代の要請は断られる', r.opEv.some(x => x[0] > 59000 && x[1] === 'rally' && x[2] === 'no' && x[3] === 'who') && !r.opEv.some(x => x[0] > 58500 && x[1] === 'rally' && x[2] === 'place'), r.opEv.filter(x => x[1] === 'rally').map(x => [Math.round(x[0]), ...x.slice(2)].join(' ')).join(' | '));
    const t = r.times; check(T + '手元で先に動かす操作（補給・交換・落とす・まとめる・手当て）は、押したこまで始まる', ['補給', '交換', '2回目（落とす）', 'まとめる', '手当て'].every(k => t[k][0] === 0), Object.entries(t).map(([k, v]) => `${k} ${v[0] ?? '-'}→${v[2]}ms`).join('・'));
  });
  return done();
}
if (process.argv[1] && path.resolve(process.argv[1]) === self) { const [n, net, sec] = process.argv.slice(2); const r = net === '全員' ? crowdCost(+n) : await run(+n, net || '通常', { sec: +sec || SEC }); fs.mkdirSync('test-results/stage4', { recursive: true }); if (net !== '全員') fs.writeFileSync(`test-results/stage4/sync-${n}-${net}.json`, JSON.stringify(r)); console.log(net === '全員' ? JSON.stringify(r) : brief(r)); process.exit(0); }
