// 第4段階の比較用観測。ボットだけのコンクエストの流れ（長さ・チケット・拠点・首位の交代）と、銃弾の当たり方を数える。合格条件はない。
//   node tests/stage4-match.mjs --minutes 70                              決着まで（64人 × シード5種）
//   node tests/stage4-match.mjs --sizes large --seeds 7,3,11 --minutes 60 128人
//   node tests/stage4-match.mjs --src ../old --minutes 10                 別の作業ツリーを測る（読むのは src/ だけ）
// tests/baselines/S4-0.1.134/measure.patch を当てた作業ツリーでは、環境変数で条件を変えられる:
//   node tests/stage4-match.mjs --swap                                 東西の陣地を入れ替えて（チーム0が東。パッチは要らない）
//   HX=0 今のまま／1 頭が決め手ならダウンせず死亡／2 どの弾でも頭1発／3 小銃より強い弾は頭1発・拳銃弾は 1 と同じ
//   SWAP=1 東西の陣地を入れ替える／HQS=-20 本陣を両方 20m 西へずらす
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = path.resolve(import.meta.dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const src = path.resolve(arg('--src', here)), minutes = +arg('--minutes', 10);
const swap = process.argv.includes('--swap');
const cond = { HX: process.env.HX || '0', SWAP: swap ? '1' : process.env.SWAP || '0', HQS: process.env.HQS || '0' };
const BANDS = [20, 50, 100, 200, Infinity];
const PART = { head: 'head', neck: 'neck', arm: 'limb', leg: 'limb' };

async function observe(size, seed) {
  const load = f => import(pathToFileURL(path.join(src, f)).href);
  const { createGame, step } = await load('src/engine/engine.js');
  const { WEAPONS } = await load('src/engine/data/weapons.js');
  const { VERSION } = await load('src/engine/data/version.js');
  const kind = id => { const W = WEAPONS[id] || {}; return W.mount ? 'mount' : W.cat === 'rifle' ? 'rifle ' + W.cal : W.cat || '-'; };
  const make = () => createGame({ mode: 'war', map: 'riverbend', wmode: 'conquest', size, seed, roster: [] });
  if (swap) make().w.areas[size].hq.reverse(); // 地図は試合で共有している。本陣の並びを入れ替えてから作り直す
  const G = make(), S = G.S, m = S.m;
  const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const out = { version: VERSION, ...cond, size, seed, tickets0: m.tickets0, flags: m.flags.length, hq: m.hq.map(p => p.slice()), minute: [], first: {}, flag: 0, spawn: [0, 0], down: 0, revive: 0, bleedOut: 0, finish: 0, direct: {}, kills: 0,
    noMajority: 0, noMajorityMax: 0, lead: 0, hits: {}, end: { n: 0, head: 0, oneShot: 0, steps: [], shots: [] } };
  const downed = new Set(), chain = new Map();
  let run = 0, lead = 0, i = 0;
  const t0 = performance.now();
  for (; i < 3600 * minutes && !m.over; i++) {
    for (const e of step(G, {})) {
      if (e.e === 'hit' && !e.melee && e.hs !== undefined) {
        // 体力の減る前の値（H）・距離（D）・銃（W）は measure.patch を当てた時だけ入る。なければ命中の数と部位だけ数える
        const v = S.byId[e.id]; if (!v || downed.has(e.id)) continue;
        inc(out.hits, `${e.W ? kind(e.W) : '-'}|${e.D == null ? '-' : BANDS.findIndex(b => e.D < b)}|${PART[e.part] || 'torso'}`);
        if (e.H == null || e.H <= 0) continue;
        let c = chain.get(e.id); if (!c || S.t - c.t1 > 600 || e.H >= v.maxHp) c = { t0: S.t, n: 0, full: e.H >= v.maxHp };
        c.n++; c.t1 = S.t; c.part = e.part; chain.set(e.id, c);
      } else if (e.e === 'down' || e.e === 'kill') {
        if (e.e === 'kill') out.kills++;
        if (e.e === 'kill' && downed.has(e.id)) { out[e.kind === 'bleed' ? 'bleedOut' : 'finish']++; downed.delete(e.id); chain.delete(e.id); continue; }
        const c = chain.get(e.id);
        if (c && c.t1 === S.t) { out.end.n++; out.end.steps.push(S.t - c.t0); out.end.shots.push(c.n); if (c.part === 'head') out.end.head++; if (c.n === 1 && c.full) out.end.oneShot++; }
        chain.delete(e.id);
        if (e.e === 'down') { out.down++; downed.add(e.id); } else inc(out.direct, `${e.kind || '-'}|${e.part || '-'}`);
      } else if (e.e === 'revive') { out.revive++; downed.delete(e.id); }
      else if (e.e === 'respawn') out.spawn[S.byId[e.id].team]++;
      else if (e.e === 'flag') { out.flag++; if (e.owner >= 0 && !out.first[e.id]) out.first[e.id] = [e.owner, Math.round(i / 60)]; }
    }
    const c = [0, 0]; for (const f of m.flags) if (f.owner >= 0) c[f.owner]++;
    if (Math.max(...c) > m.flags.length / 2) run = 0; else { out.noMajority++; out.noMajorityMax = Math.max(out.noMajorityMax, ++run); }
    const now = Math.sign(Math.round(m.tickets[0] - m.tickets[1])); if (now && lead && now !== lead) out.lead++; if (now) lead = now;
    if (i % 3600 === 3599) out.minute.push([Math.round(m.tickets[0]), Math.round(m.tickets[1]), ...c]);
  }
  const mid = L => { L.sort((a, b) => a - b); return L.length ? L[L.length >> 1] : null; };
  out.end.steps = mid(out.end.steps); out.end.shots = mid(out.end.shots);
  return Object.assign(out, { steps: i, minutes: +(i / 3600).toFixed(2), over: !!m.over, winner: m.winner, left: m.tickets.map(v => +v.toFixed(1)), ms: Math.round(performance.now() - t0) });
}

const one = process.argv.indexOf('--one');
if (one > 0) console.log(JSON.stringify(await observe(process.argv[one + 1], +process.argv[one + 2])));
else {
  const base = path.join(here, 'test-results/stage4-match');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'run-')), jobs = [];
  console.log(dir);
  for (const size of arg('--sizes', 'medium').split(',')) for (const seed of arg('--seeds', '7,3,11,19,29').split(',')) jobs.push([size, seed]);
  const report = { ...cond, minutes, node: process.version, cpu: os.cpus()[0].model, start: new Date().toISOString(), rows: [] };
  const run = () => new Promise((done, fail) => {
    const j = jobs.shift(); if (!j) return done();
    execFile(process.execPath, [import.meta.filename, '--src', src, '--minutes', String(minutes), ...(swap ? ['--swap'] : []), '--one', ...j], { maxBuffer: 1 << 28 }, (err, txt) => {
      if (err) return fail(err);
      const r = JSON.parse(txt); report.rows.push(r); fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(report));
      console.log(r.size, r.seed, r.minutes + '分', r.over ? 'チーム' + r.winner + 'の勝ち' : '途中まで', '残り', r.left.join('/'), '拠点の変化', r.flag, '首位の交代', r.lead, 'ダウン', r.down, '蘇生', r.revive, (r.ms / 1000).toFixed(0) + '秒');
      run().then(done, fail);
    });
  });
  await Promise.all(Array.from({ length: +arg('--jobs', 1) }, run));
}
