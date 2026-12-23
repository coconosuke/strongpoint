// N2: 倒れた味方を引きずったまま上がれる岸の実測（RIVERBEND）。合格条件はない。
// 川の中心線に沿って 5m ごと、両岸で、足のつく深さ（0.95m 前後）から岸へ直角に、現行の引きずる処理だけで引いて上がる。
// 溺れ（倒れたまま水に入って 4 秒）と失血の残り時間は止めて、地形と物だけの条件にする。
//   node tests/stage4-shore.mjs [--src 別の作業ツリー] [--step 5] [--out ファイル]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const here = path.resolve(import.meta.dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const src = path.resolve(arg('--src', here)), gap = +arg('--step', 5);
const load = f => import(pathToFileURL(path.join(src, f)).href);
const { createGame, step } = await load('src/engine/engine.js');
const { pvpDamage } = await load('src/engine/combat.js');
const { startDrag, DRAG } = await load('src/engine/drag.js');
const { personPoint } = await load('src/engine/interact.js');
const { heightAt } = await load('src/war/world.js');
const { FORDS, AREAS } = await load('src/war/maps/riverbend.js');
const { VERSION } = await load('src/engine/data/version.js');

const LAND = 0.25, STAND = 0.95, LIMIT = 40; // 倒れた人の顔が水に入る深さ（move.js の判定）・引き始める深さ・制限時間（秒）
const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'large', seed: 7, per: 2, roster: [], vehicles: false }), { S, w } = G;
S.actors.forEach((a, i) => { a.ai = null; a.pid = 100 + i; });
const [me, mate] = S.actors.filter(a => a.team === 0);
for (const a of S.actors) if (a !== me && a !== mate) { a.alive = false; a.dead = true; }
step(G, {}); S.m.respawn.length = 0; // 1回進めるとダウンの規則が入る
const still = a => ({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null });
const dx = z => (w.riverX(z + 0.5) - w.riverX(z - 0.5));
// 川の中心から直角に d だけ離れた点。sd: -1 西・1 東
const at = (z, sd, d) => { const k = dx(z), s = Math.hypot(1, k); return [w.riverX(z) + sd * d / s, z - sd * d * k / s]; };
const depth = (x, z) => w.waterLevel(z) - heightAt(w, x, z);
const bridges = (w.bridges || []).map(b => [b.z0, b.z1]);
const rows = [];
for (let z = 110; z <= 1290; z += gap) for (const sd of [-1, 1]) {
  const row = { z, side: sd < 0 ? '西' : '東', ford: FORDS.some(f => Math.abs(f.z - z) <= f.hw), bridge: bridges.some(([a, b]) => z >= a - 2 && z <= b + 2) };
  rows.push(row);
  // 川の中心から外へ: 足のつく所・顔が出る所・水ぎわ・水面から 0.45m 上の岸の肩までの距離と、いちばん急な坂
  let stand = null, land = null, dry = null, top = null, maxD = 0; const H = [];
  for (let d = 0; d <= 45; d += 0.1) {
    const [x, q] = at(z, sd, d), v = depth(x, q); H.push(v); maxD = Math.max(maxD, v);
    if (v > STAND) { stand = null; land = null; dry = null; top = null; }
    if (v <= STAND && stand == null) stand = d;
    if (v <= LAND && land == null) land = d;
    if (v <= 0 && dry == null) dry = d;
    if (v <= -0.45 && top == null) top = d;
    if (top != null && d > top + 12) break;
  }
  const slope = (a, b) => { if (a == null || b == null) return null; let m = 0; for (let d = a; d + 1 <= b + 1e-6; d += 0.1) m = Math.max(m, H[Math.round(d * 10)] - H[Math.round(d * 10) + 10]); return +m.toFixed(2); };
  Object.assign(row, { deep: +maxD.toFixed(2), stand: stand && +stand.toFixed(1), land: land && +land.toFixed(1), dry: dry && +dry.toFixed(1), top: top && +top.toFixed(1), slopeWater: slope(stand, land), slopeBank: slope(land, top == null ? null : top + 8) });
  if (stand == null || land == null) { row.result = '岸がない'; continue; }
  // 倒れた人を 1m 川側に置き、つかんで岸へ歩く
  const [ax, az] = at(z, sd, Math.max(0, stand)), [bx, bz] = at(z, sd, Math.max(0, stand - 1));
  const yaw = Math.atan2(at(z, sd, 30)[0] - ax, at(z, sd, 30)[1] - az);
  for (const a of [me, mate]) Object.assign(a, { alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, hp: 100, bleed: 0, swim: 0, dive: false, drag: null, dragBy: null, act: null, vault: null, air: false, airTop: null, vx: 0, vy: 0, vz: 0, st: 0, stance: 0, spawnProt: 0, oob: 0, _downUnder: 0, o2: 1, ground: true, warCls: 'assault', yaw });
  Object.assign(me, { x: ax, z: az, y: heightAt(w, ax, az) }); Object.assign(mate, { x: bx, z: bz, y: heightAt(w, bx, bz) });
  mate.fallYaw = 0; pvpDamage(S, mate, 200, null, 'chest', 0, 1, [], 'bullet');
  if (!mate.down) { row.result = 'ダウンにできない'; continue; }
  const p = personPoint(S, mate); startDrag(S, me, mate, [p[0] - mate.x, p[2] - mate.z], []);
  let tLand = null, tTop = null, lost = null, stuck = 0, last = -1e9, best = -1e9;
  for (let i = 0; i < LIMIT / S.dt; i++) {
    mate.dbno = 20; mate._downUnder = 0; me.hp = 100; me.o2 = 1;
    step(G, { [me.id]: { ...still(me), yaw, mz: 1 }, [mate.id]: still(mate) });
    const v = depth(mate.x, mate.z), out = (mate.x - ax) * Math.sin(yaw) + (mate.z - az) * Math.cos(yaw);
    if (tLand == null && v <= LAND && mate.wet <= LAND) tLand = i * S.dt;
    if (tTop == null && v <= -0.45) { tTop = i * S.dt; break; }
    if (me.drag == null) { lost = i * S.dt; break; }
    if (i % 60 === 0) { stuck = out < last + 0.1 ? stuck + 1 : 0; last = out; best = Math.max(best, out); if (stuck >= 5) break; }
  }
  Object.assign(row, { tLand: tLand && +tLand.toFixed(2), tTop: tTop && +tTop.toFixed(2), lost: lost && +lost.toFixed(2), moved: +best.toFixed(1) });
  row.result = tLand == null ? lost != null ? '途中で離れる' : '止まる' : tTop == null ? '水ぎわまで' : '上がれる';
}
const area = (name, f) => {
  const R = rows.filter(f), n = R.length, by = {}; for (const r of R) by[r.result] = (by[r.result] || 0) + 1;
  const T = R.filter(r => r.tLand != null).map(r => r.tLand).sort((a, b) => a - b), P = R.filter(r => r.tTop != null).map(r => r.tTop).sort((a, b) => a - b), q = (L, p) => L.length ? L[Math.min(L.length - 1, Math.floor(p * L.length))] : null;
  return { name, points: n, by, landSec: { p50: q(T, 0.5), p90: q(T, 0.9), max: q(T, 1) }, topSec: { p50: q(P, 0.5), p90: q(P, 0.9), max: q(P, 1) } };
};
const inA = k => { const [, z0, , z1] = AREAS[k].rect; return r => r.z >= z0 && r.z <= z1; };
const out = { version: VERSION, note: '倒れた人の溺れと残り時間は止めた', gap, dragSpeed: DRAG, areas: [area('大の範囲', inA('large')), area('中の範囲', inA('medium')), area('小の範囲', inA('small'))],
  fail: rows.filter(r => r.tLand == null), shoreOnly: rows.filter(r => r.result === '水ぎわまで'), rows };
const file = arg('--out', path.join(here, 'test-results/stage4-shore.json'));
fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.areas, null, 1));
for (const r of [...out.fail, ...out.shoreOnly]) console.log(r.z, r.side, r.result, 'stand', r.stand, 'land', r.land, 'top', r.top, '坂(水中)', r.slopeWater, '坂(岸)', r.slopeBank, r.bridge ? '橋' : '', r.ford ? '浅瀬' : '', r.lost != null ? `離れた${r.lost}秒` : '', '進み', r.moved);
console.log(file);
