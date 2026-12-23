// T82の下調べ。今の「状態の保存と復元」（engine.js の dump/load）と写し（net/snap.js）が、大規模戦でどこまで使えるかを測る。合格条件はない。
//   node tests/stage4-state.mjs [--src 別の作業ツリー] [--steps 7200]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = path.resolve(import.meta.dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const src = path.resolve(arg('--src', here)), steps = +arg('--steps', 7200);
const load = f => import(pathToFileURL(path.join(src, f)).href);
const E = await load('src/engine/engine.js'), { packSnap, packStatic } = await load('src/net/snap.js'), { VERSION } = await load('src/engine/data/version.js');

// JSON にすると失われる値の場所。同じ入れ物が2か所から指されている所（復元すると別物になる）も数える
function lost(S) {
  const out = {}, seen = new Map(), add = (k, p) => { const q = p.replace(/\[\d+\]/g, '[]').replace(/\.\d+(?=\.|$)/g, '.#'); (out[k] || (out[k] = {}))[q] = (out[k][q] || 0) + 1; };
  const go = (v, p) => {
    if (typeof v === 'number') { if (!Number.isFinite(v)) add('有限でない数', p); return; }
    if (typeof v === 'function') { add('関数', p); return; }
    if (v === undefined) { add('undefined', p); return; }
    if (!v || typeof v !== 'object') return;
    if (seen.has(v)) { add('同じ入れ物を指す', p + ' = ' + seen.get(v).replace(/\[\d+\]/g, '[]').replace(/\.\d+(?=\.|$)/g, '.#')); return; }
    seen.set(v, p);
    if (v instanceof Map || v instanceof Set || v instanceof WeakMap || ArrayBuffer.isView(v)) { add(v.constructor.name, p); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => go(x, p + '[' + i + ']')); return; }
    if (Object.getPrototypeOf(v) !== Object.prototype) add('クラス', p);
    for (const k of Object.keys(v)) if (k !== 'byId') go(v[k], p + '.' + k);
  };
  go(S, 'S');
  return out;
}
const print = S => S.actors.map(a => [a.x, a.y, a.z, a.hp, a.alive, a.down, a.stats.k].join()).join(';');
const out = { version: VERSION, steps, rows: [] };
for (const [size, seed] of [['medium', 7], ['large', 7]]) {
  const G = E.createGame({ mode: 'war', map: 'riverbend', wmode: 'conquest', size, seed, roster: [] }), { S, w } = G;
  const base = w.boxes.length, bytes = [], evs = []; let ms = 0;
  for (let i = 0; i < steps; i++) {
    const ev = E.step(G, {});
    if (i >= steps - 600) { evs.push(...ev); if (i % 2 === 0) { const t = performance.now(); const s = JSON.stringify(packSnap(S, w, evs.splice(0), {}, false)); ms += performance.now() - t; bytes.push(Buffer.byteLength(s)); } }
  }
  bytes.sort((a, b) => a - b);
  const row = { size, seed, players: S.actors.length, t: S.t };
  // 世界の変わった所は S に入っていない（base は試合の始めの箱の数）
  row.world = { 箱の数の初め: base, 足した箱: w.boxes.length - base, 消えた箱: w.boxes.slice(0, base).filter(b => !b.alive).length, 倒れた建物: (w.blds || []).filter(b => b.down).length, 傷んだ建物: (w.blds || []).filter(b => b.sdmg > 0).length, 倒れた木など: (w.cyls || []).filter(c => c.alive === false).length, 傷んだ車: (w.cars || []).filter(c => c.hp < c.hp0).length };
  row.lost = lost(S);
  let t = performance.now(); let o = null;
  try { o = E.dump(G); row.dump = { ms: +(performance.now() - t).toFixed(1), bytes: Buffer.byteLength(JSON.stringify(o)) }; } catch (e) { row.dump = { error: String(e.message) }; }
  if (o) {
    const json = JSON.stringify(o), a0 = print(S);
    try {
      t = performance.now(); const H = E.load(JSON.parse(json)); row.load = { ms: +(performance.now() - t).toFixed(1), 大規模戦の世界: !!H.w.war, 直後は同じ位置と体力: print(H.S) === a0 };
      let same = 0, err = null;
      try { for (let i = 0; i < 600; i++) { E.step(H, {}); same = i + 1; } } catch (e) { err = String(e.message); }
      row.load.続けて動いたステップ = same; if (err) row.load.error = err;
    } catch (e) { row.load = { error: String(e.message) }; }
  }
  const q = p => bytes[Math.min(bytes.length - 1, Math.floor(p * bytes.length))];
  row.snap = { 一回の平均バイト: Math.round(bytes.reduce((a, b) => a + b, 0) / bytes.length), p95: q(0.95), 最大: q(1), 作る時間ms: +(ms / bytes.length).toFixed(3), '1人あたりkbps（今の間隔50ms）': Math.round(bytes.reduce((a, b) => a + b, 0) / bytes.length * 20 * 8 / 1000), 静かな情報バイト: Buffer.byteLength(JSON.stringify(packStatic(S))) };
  out.rows.push(row);
}
const file = path.join(here, 'test-results/stage4-state.json');
fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
