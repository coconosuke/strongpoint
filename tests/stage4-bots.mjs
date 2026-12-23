// 第4段階の比較用観測。ボットだけのコンクエストを同じ条件で進め、弾・負傷・ダウン・補給・分隊の数を数える。
// 合格条件はない。同じ試験で別の版を測れるよう、--src に別の作業ツリーを渡せる（読むのは src/ だけ）。
//   node tests/stage4-bots.mjs                         全条件（64人・128人 × シード5種、各600秒）
//   node tests/stage4-bots.mjs --src ../old --jobs 2   別の版を2並列で
//   node tests/stage4-bots.mjs --swap                  東西の陣地を入れ替えて（チーム0が東）
//   node tests/stage4-bots.mjs --one medium 7 36000    1条件だけ（標準出力に JSON）
import { execFile, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = path.resolve(import.meta.dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const src = path.resolve(arg('--src', here)), swap = process.argv.includes('--swap');
export const SEEDS = [7, 3, 11, 19, 29];
export const SIZES = { medium: 64, large: 128 };
const STEPS = 36000, WINDOW = 7200;

// 状態の指紋: 全員の位置・向き・体力・弾を、丸めずに並べた値の SHA-256。変えていないつもりの変更で動きが変わらないことを確かめる
function fingerprint(S) {
  const v = [S.t, ...(S.m.tickets || []), ...(S.m.score || [])];
  for (const a of S.actors) {
    v.push(a.id, a.x, a.y, a.z, a.yaw, a.pitch, a.hp, a.dbno, a.alive ? 1 : 0, a.down ? 1 : 0, a.stats.k, a.stats.d, a.stats.sc || 0);
    for (const w of a.inv.w) if (w) v.push(w.mag, w.ch || 0, w.res || 0, ...(w.mags || []));
  }
  return crypto.createHash('sha256').update(Buffer.from(new Float64Array(v).buffer)).digest('hex').slice(0, 16);
}

async function observe(size, seed, steps) {
  const load = f => import(pathToFileURL(path.join(src, f)).href);
  const { createGame, step } = await load('src/engine/engine.js');
  const { ammoCount } = await load('src/engine/actor.js');
  const { VERSION, COMPAT } = await load('src/engine/data/version.js');
  const make = () => createGame({ mode: 'war', map: 'riverbend', wmode: 'conquest', size, seed, roster: [] });
  // 地図は試合で共有しているので、本陣の並びを入れ替えてから作り直すと、東西が入れ替わる（ゲームのコードは変えない）
  if (swap) make().w.areas[size].hq.reverse();
  const G = make(), S = G.S;
  if (S.dt !== 1 / 60 || S.actors.some(a => a.pid != null)) throw Error('条件が違う');
  const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const out = { version: VERSION, compat: COMPAT, size, seed, swap, players: S.actors.length, steps: 0, classes: {}, leaders: {}, total: {}, byClass: {}, byGun: {}, side: {}, dead: {}, down: { n: 0, by: {}, end: {}, wait: { revive: [], bleed: [], finish: [] }, medic: 0, other: 0 },
    injury: { alive: 0, leg: 0, arm: 0, bleed: 0, any: 0 }, supply: { n: 0, items: {}, near: 0, still: 0, dry: 0 }, reload: { tac: 0, fast: 0, shell: 0, consol: 0, dropLive: 0, dropEmpty: 0 },
    leader: { alive: 0, down: 0, dead: 0, rally: 0, call: {}, order: 0, heal: 0 }, trace: {},
    // 作業6.8から: 拠点の動き（西から見る）・救助の行き先・頭で即死した時の距離
    front: { west: S.m.hq[0][0] < S.m.hq[1][0] ? 0 : 1, flips: 0, lead: 0, minute: [] }, rescue: { went: 0, late: 0 }, head: { near: 0, mid: 0, far: 0, long: 0 }, end: null, ms: 0 };
  // 分隊長: 0.1.136 からは役職の持ち主。前の版は分隊の1人目
  const lead = a => S.m.lead ? S.m.lead[a.team + ':' + a.squad]?.id === a.id : a.sqIdx === 0;
  for (const a of S.actors) { inc(out.classes, a.warCls); if (lead(a)) inc(out.leaders, a.warCls); }
  const T = out.total, was = new Map(), downAt = new Map(), lives = new Map(), going = new Map(), W = out.front.west; let leadNow = 0;
  const cell = (o, k, w) => o[k] || (o[k] = { steps: 0, dry: 0, toDry: 0, spare0: w ? w.spare0 : 0, win: [] });
  const rounds = w => { if (!w) return 0; const [m, r] = ammoCount(w); return m + r; };
  const t0 = performance.now();
  for (let i = 0; i < steps && !S.m.over; i++) {
    const dry = S.actors.map(a => a.ai && a.ai.dryT != null);
    const ev = step(G, {}); out.steps++;
    const got = new Set();
    for (const e of ev) {
      const a = S.byId[e.id];
      if (e.e === 'resupply') { out.supply.n++; inc(out.supply.items, e.g || 'ammo'); got.add(e.id); }
      else if (e.e === 'reload') inc(out.reload, e.k === 'fast' ? 'fast' : e.k === 'shell' ? 'shell' : 'tac');
      else if (e.e === 'consol') out.reload.consol++;
      else if (e.e === 'magDrop') out.reload[e.n > 0 ? 'dropLive' : 'dropEmpty']++;
      else if (e.e === 'rally' && e.k === 'place') out.leader.rally++;
      else if (e.e === 'callin' && (e.k === 'build' || e.k === 'call')) inc(out.leader.call, e.what);
      else if (e.e === 'order') out.leader.order++;
      else if (e.e === 'medkit') out.leader.heal++;
      else if (e.e === 'flag') out.front.flips++;
      else if (e.e === 'down') { out.down.n++; inc(out.down.by, e.kind || '-'); downAt.set(e.id, S.t); inc(lives, e.id); }
      else if (e.e === 'revive') {
        out.down[S.byId[e.by] && S.byId[e.by].warCls === 'medic' ? 'medic' : 'other']++; inc(out.down.end, 'revive');
        if (downAt.has(e.id)) out.down.wait.revive.push(S.t - downAt.get(e.id)); downAt.delete(e.id);
      } else if (e.e === 'kill') {
        // ダウン中に死んだか、立ったまま死んだか。立ったまま死んだ時は、この命で前に倒れていたかを分ける
        if (downAt.has(e.id)) { const k = e.kind === 'bleed' ? 'bleed' : 'finish'; inc(out.down.end, k); out.down.wait[k].push(S.t - downAt.get(e.id)); downAt.delete(e.id); }
        else { inc(out.dead, (a && a.dbnoCount ? 'again:' : 'first:') + (e.kind || '-')); const k = S.byId[e.by]; if (e.kind === 'head' && k && a) { const d = Math.hypot(k.x - a.x, k.z - a.z); out.head[d < 20 ? 'near' : d < 50 ? 'mid' : d < 100 ? 'far' : 'long']++; } }
        if (e.kind === 'bleed' && [...going.values()].includes(e.id)) out.rescue.late++;
      }
    }
    for (const a of S.actors) { const r = a.ai && a.alive && !a.down ? a.ai.reviving : null; if (r == null) going.delete(a.id); else if (going.get(a.id) !== r) { going.set(a.id, r); out.rescue.went++; } }
    { const m = S.m, now = Math.sign(Math.round(m.tickets[0] - m.tickets[1])); if (now && leadNow && now !== leadNow) out.front.lead++; if (now) leadNow = now; if (i % 3600 === 3599) { const c = [0, 0]; for (const f of m.flags) if (f.owner >= 0) c[f.owner]++; out.front.minute.push([Math.round(m.tickets[W]), Math.round(m.tickets[1 - W]), c[W], c[1 - W]]); } }
    const win = Math.floor(i / WINDOW);
    for (let j = 0; j < S.actors.length; j++) {
      const a = S.actors[j];
      if (!a.ai) continue;
      if (lead(a)) out.leader[a.alive ? a.down ? 'down' : 'alive' : 'dead']++;
      const w0 = a.inv.w[0], w1 = a.inv.w[1];
      if (dry[j] && a.ai.dryT == null && !got.has(a.id) && a.alive && rounds(w0) > 0) out.supply.dry++;
      if (!a.alive || a.down || !a.deployed) { was.delete(a.id); continue; }
      out.injury.alive++;
      const leg = !!a.inj.leg, arm = !!a.inj.arm, bl = a.bleed > 0;
      if (leg) out.injury.leg++; if (arm) out.injury.arm++; if (bl) out.injury.bleed++; if (leg || arm || bl) out.injury.any++;
      if (a.veh || !w0) { was.delete(a.id); continue; }
      const [m0, r0] = ammoCount(w0), n0 = m0 + r0, n1 = rounds(w1), cap = w0.cap || 1, spare = w0.mags ? w0.mags.length : r0;
      const box = (S.ammo || []).some(b => b.team === a.team && Math.abs(b.y - a.y) <= 1.6 && Math.hypot(b.x - a.x, b.z - a.z) <= 2);
      if (box) { out.supply.near++; if (!a.sprint) out.supply.still++; }
      inc(T, 'steps');
      if (!m0 && r0) inc(T, 'magEmpty'); if (!r0) inc(T, 'noSpare'); if (!n0) inc(T, 'dry'); if (!n0 && !n1) inc(T, 'bothDry');
      if (w0.mags && spare > (w0.spare0 || 0) * 0.25 && r0 <= (w0.spare0 || 0) * cap * 0.25) inc(T, 'thin');
      const p = was.get(a.id), same = p && p.w === w0;
      const fell = same && p.n > 0 && !n0, fellB = same && p.b > 0 && !n0 && !n1;
      if (fell) inc(T, 'toDry'); if (fellB) inc(T, 'toBothDry');
      for (const c of [cell(out.byClass, a.warCls, null), cell(out.byGun, a.warCls + ':' + w0.id, w0)]) {
        c.steps++; if (!n0) c.dry++; if (fell) c.toDry++;
        const q = c.win[win] || (c.win[win] = [0, 0, 0]); q[0]++; q[1] += spare; q[2] += r0;
      }
      if (w1) { const c = cell(out.side, a.warCls + ':' + w1.id, w1); c.steps++; if (!n1) c.dry++; const q = c.win[win] || (c.win[win] = [0, 0, 0]); q[0]++; q[1] += w1.mags ? w1.mags.length : w1.res; q[2] += ammoCount(w1)[1]; }
      was.set(a.id, { w: w0, n: n0, b: n0 + n1 });
    }
    if (S.t % 6000 === 0 || S.t === 600) out.trace[S.t] = fingerprint(S);
  }
  out.ms = Math.round(performance.now() - t0);
  out.end = { t: S.t, over: !!S.m.over, winner: S.m.winner, tickets: S.m.tickets.map(v => +v.toFixed(1)), kills: S.actors.reduce((n, a) => n + a.stats.k, 0), deaths: S.actors.reduce((n, a) => n + a.stats.d, 0) };
  const q = L => { L.sort((x, y) => x - y); const at = p => L.length ? +(L[Math.min(L.length - 1, Math.floor(p * L.length))] / 60).toFixed(2) : null; return { n: L.length, p10: at(0.1), p50: at(0.5), p90: at(0.9), max: at(1) }; };
  for (const k in out.down.wait) out.down.wait[k] = q(out.down.wait[k]);
  for (const o of [out.byClass, out.byGun, out.side]) for (const c of Object.values(o)) c.win = Array.from({ length: Math.ceil(out.steps / WINDOW) }, (_, i) => { const w = c.win[i]; return w ? [w[0], +(w[1] / w[0]).toFixed(3), +(w[2] / w[0]).toFixed(1)] : null; });
  return out;
}

const one = process.argv.indexOf('--one');
if (one > 0) {
  console.log(JSON.stringify(await observe(process.argv[one + 1], +process.argv[one + 2], +(process.argv[one + 3] || STEPS))));
} else {
  const base = path.join(here, 'test-results/stage4-bots');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'run-'));
  console.log(dir);
  const seeds = arg('--seeds', '') ? arg('--seeds', '').split(',').map(Number) : SEEDS;
  const steps = +arg('--steps', STEPS), jobs = [];
  for (const size of Object.keys(SIZES)) for (const seed of seeds) jobs.push([size, seed]);
  // 重い条件から始めて、並列でも終わりをそろえる
  jobs.sort((a, b) => SIZES[b[0]] - SIZES[a[0]]);
  let commit = null; try { commit = execFileSync('git', ['-C', src, 'describe', '--always', '--dirty'], { encoding: 'utf8' }).trim(); } catch { /* 取り出した作業ツリーでなければ空 */ }
  const report = { src: commit || path.basename(src), node: process.version, cpu: os.cpus()[0].model, start: new Date().toISOString(), steps, swap, rows: [] };
  const save = () => { report.rows.sort((a, b) => a.players - b.players || SEEDS.indexOf(a.seed) - SEEDS.indexOf(b.seed)); fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(report)); };
  const run = () => new Promise((done, fail) => {
    const j = jobs.shift(); if (!j) return done();
    execFile(process.execPath, [import.meta.filename, '--src', src, '--one', ...j.map(String), String(steps), ...(swap ? ['--swap'] : [])], { maxBuffer: 1 << 28 }, (err, txt) => {
      if (err) return fail(err);
      const r = JSON.parse(txt); report.rows.push(r); save();
      console.log(r.size, r.seed, r.steps, 'ステップ', (r.ms / 1000).toFixed(0) + '秒', '弾切れ', r.total.toDry || 0, 'ダウン', r.down.n, '蘇生', r.down.end.revive || 0, r.trace[36000] || r.trace[600]);
      run().then(done, fail);
    });
  });
  await Promise.all(Array.from({ length: +arg('--jobs', 1) }, run));
  report.complete = true; save();
}
