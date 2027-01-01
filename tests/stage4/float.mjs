// 作業21（0.1.159）: 空中に浮く物・地面に埋まる物がない。始めの形と、壊した後の両方
//   node tests/stage4.mjs 22
// 期待値は、本人の指示（01-01 14:45）から: 浮いている物がない・見た目と当たり判定と弾の通り方が同じ所・同じ原因の物をマップ全体で・斜面で不自然に浮く物もない（実装の一覧は読まず、物どうしの触れ合いだけを見る）
import { suite } from './lib.mjs';
import { createGame } from '../../src/engine/engine.js';
import { heightAt, raycast } from '../../src/war/world.js';
import { dumpWar, loadWar } from '../../src/war/state.js';
import { breakNeed } from '../../src/war/vehicles.js';
import * as D from '../../src/war/destruct.js';

const T = 0.12, C = 4, key = (i, j) => i * 4096 + j;
const some = (L, n) => L.length <= n ? L : L.filter((_, i) => i % Math.ceil(L.length / n) === 0);
// 物の表: 箱・円柱・坂の板・描くだけの面（看板・手すりなど）・電線のはし
function things(w, near) {
  const E = [], add = (t, b, x0, y0, z0, x1, y1, z1) => { if (!near || (x1 > near[0] && x0 < near[2] && z1 > near[1] && z0 < near[3])) E.push({ t, b, x0, y0, z0, x1, y1, z1 }); };
  for (const b of w.boxes) if (b.alive) add('箱', b, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
  for (const c of w.cyls) if (c.alive) add('円柱', c, c.x - c.r, c.y0, c.z - c.r, c.x + c.r, c.y1, c.z + c.r);
  for (const r of w.ramps) if (!r.dead) add('坂', r, r.x0, Math.min(r.y0, r.y1) - 0.4, r.z0, r.x1, Math.max(r.y0, r.y1) + 0.05, r.z1);
  for (const d of w.decos || []) if (!d.hide && d.pts) { const X = d.pts.map(p => p[0]), Y = d.pts.map(p => p[1]), Z = d.pts.map(p => p[2]); add('面', d, Math.min(...X), Math.min(...Y), Math.min(...Z), Math.max(...X), Math.max(...Y), Math.max(...Z)); }
  for (const wi of w.wires || []) for (const p of [wi.a, wi.b]) add('電線', wi, p[0], p[1], p[2], p[0], p[1], p[2]);
  return E;
}
// 地面から、触れ合う物（12cm まで）をたどって、届かない物。near: [x0, z0, x1, z1] のまわりだけ（ふちから 40cm までの物と、外へはみ出る物は、支えが外にあることがあるので、つながっているとみなす）
function loose(w, near = null) {
  const E = things(w, near), ok = new Uint8Array(E.length), Q = [], grid = new Map(), cells = (e, f) => { for (let i = Math.floor((e.x0 - 0.3) / C); i <= Math.floor((e.x1 + 0.3) / C); i++) for (let j = Math.floor((e.z0 - 0.3) / C); j <= Math.floor((e.z1 + 0.3) / C); j++) f(key(i, j)); };
  E.forEach((e, n) => cells(e, k => { const L = grid.get(k); if (L) L.push(n); else grid.set(k, [n]); }));
  E.forEach((e, n) => { let h = -1e9; const nx = Math.max(1, Math.min(12, Math.ceil(e.x1 - e.x0))), nz = Math.max(1, Math.min(12, Math.ceil(e.z1 - e.z0))); for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) h = Math.max(h, heightAt(w, e.x0 + (e.x1 - e.x0) * i / nx, e.z0 + (e.z1 - e.z0) * j / nz)); const edge = near && (e.x0 < near[0] + 0.4 || e.x1 > near[2] - 0.4 || e.z0 < near[1] + 0.4 || e.z1 > near[3] - 0.4); if (edge || e.y0 <= h + (e.t === '電線' ? 0.3 : T)) { ok[n] = 1; Q.push(n); } });
  while (Q.length) { const a = E[Q.pop()]; if (a.t === '電線') continue; cells(a, k => { for (const n of grid.get(k) || []) { if (ok[n]) continue; const b = E[n], m = b.t === '電線' ? 0.3 : T; if (b.x0 > a.x1 + m || b.x1 < a.x0 - m || b.y0 > a.y1 + m || b.y1 < a.y0 - m || b.z0 > a.z1 + m || b.z1 < a.z0 - m) continue; ok[n] = 1; Q.push(n); } }); }
  return E.filter((e, n) => !ok[n]);
}
const say = (w, e) => `${e.t} ${e.b.kind || ''} (${((e.x0 + e.x1) / 2).toFixed(1)}, ${((e.z0 + e.z1) / 2).toFixed(1)}) 地面から ${(e.y0 - heightAt(w, (e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2)).toFixed(1)}m`;
const around = (b, m) => b.r != null ? [b.x - b.r - m, b.z - b.r - m, b.x + b.r + m, b.z + b.r + m] : [b.x0 - m, b.z0 - m, b.x1 + m, b.z1 + m];

export default async function () {
  const { check, attempt, done } = suite('22', '空中に浮く物・地面に埋まる物がない'), game = (size) => createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 5, roster: [] }), { w } = game('large');
  await attempt('始めの形', () => {
    const A = ['medium', 'large'].map(s => { const q = game(s).w; return { n: things(q).length, L: loose(q).map(e => say(q, e)) }; });
    check('64 人・128 人のマップ全体: 地面とつながっていない物はない（前は 46 個: 屋上の機械 32・掩蔽壕の屋根と土のう 8・鉄塔の板 2・引き込み線の金具と電線のはし 4）', A.every(a => a.n > 40000 && !a.L.length), A.map(a => `${a.n}個を調べて ${a.L.length}個 ${a.L.slice(0, 4).join(' / ')}`).join('、'));
    check('箱・円柱・坂の板の数は、前の版（0.1.158）と同じ（番号がずれると、保存とオンラインが合わなくなる）', w.boxes.length === 33560 && w.cyls.length === 4483 && w.ramps.length === 718, `箱 ${w.boxes.length}・円柱 ${w.cyls.length}・坂 ${w.ramps.length}`);
    // 斜面: 土のうの列・荷の積み場の台の下が空いていない。岩は 0.3m まで
    const bad = []; let n = 0; for (const b of w.boxes) { if (!b.alive || b.hide || !['sandbag', 'floor', 'rock'].includes(b.kind)) continue; const nx = Math.max(1, Math.ceil((b.x1 - b.x0) / 0.5)), nz = Math.max(1, Math.ceil((b.z1 - b.z0) / 0.5)); let lo = 1e9, hi = -1e9; for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) { const u = i / nx * 2 - 1, v = j / nz * 2 - 1; if (b.kind === 'rock' && u * u + v * v > 0.7) continue; const h = heightAt(w, (b.x0 + b.x1) / 2 + u * (b.x1 - b.x0) / 2, (b.z0 + b.z1) / 2 + v * (b.z1 - b.z0) / 2); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (b.y0 > hi + T) continue; n++; const g = b.y0 - lo, r = (b.y1 - b.y0) / 1.1; if (g > (b.kind === 'rock' ? Math.max(0.3, r * 0.6) : T)) bad.push(`${b.kind} (${((b.x0 + b.x1) / 2).toFixed(0)}, ${((b.z0 + b.z1) / 2).toFixed(0)}) ${g.toFixed(2)}m`); }
    check('斜面に置いた土のうの列・荷の積み場の台は、低い側も地面に着いている（前は 1m より浮く物があり、いちばん大きくて 2.2m）', n > 300 && !bad.length, `${n}個・浮く物 ${bad.length} ${bad.slice(0, 5).join(' / ')}`);
  });
  await attempt('電柱', () => {
    const P = w.cyls.filter(c => c.pole), bad = []; let gone = 0; for (const c of P) for (const [dx, dz] of [[1, 0], [0, -1]]) { D.fellPole(w, c, dx, dz); const L = loose(w, around(c, 8)); gone += w._mods.dead.length; if (L.length) bad.push(`電柱${c.id} → ${L.slice(0, 2).map(e => say(w, e)).join(' / ')}`); D.restoreWorld(w); }
    check(`電柱 ${P.length} 本を、2 つの向きへ 1 本ずつ倒す: 空中に残る物はない（前は 7 本で、引き込み線の金具 15 個が 6.6m の高さに残った）`, P.length >= 30 && !bad.length, `いっしょに消えた部品 ${gone}・残った ${bad.length} ${bad.slice(0, 2).join('、')}`);
    // 実機で見つかった所: D 地点の南西、川沿いの道の電柱（691.3, 781.1）。金具は地面から 6.6〜7.0m
    const c = P.find(q => Math.hypot(q.x - 691.3, q.z - 781.1) < 0.5), g = c && heightAt(w, c.x, c.z), ray = () => { let hit = 0; for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, dx = Math.sin(a), dz = Math.cos(a), R = raycast(w, c.x - dx * 4, g + 6.8, c.z - dz * 4, dx, 0, dz, 8); if (R.length) hit++; } return hit; }, h0 = c ? ray() : 0; if (c) D.fellPole(w, c, 1, 0); const h1 = c ? ray() : -1; D.restoreWorld(w);
    check('見つかった所（691.3, 781.1。地面から 6.8m の高さ）: 立っている時は弾が当たり、倒れた後は 24 の向きのどれからも、弾が素通りする', !!c && h0 === 24 && h1 === 0, `立っている時 ${h0}/24・倒れた後 ${h1}/24`);
  });
  await attempt('建物', () => {
    const bad = []; let n = 0; for (const b of w.blds) { D.collapseBld(w, b); n++; const L = loose(w, [b.rect[0] - 9, b.rect[1] - 9, b.rect[2] + 9, b.rect[3] + 9]); if (L.length) bad.push(`${b.kind}${b.id} → ${L.slice(0, 2).map(e => say(w, e)).join(' / ')}`); D.restoreWorld(w); }
    check(`建物 ${n} 棟を 1 つずつ崩す: 空中に残る物はない（前は 15 棟: 教会のとがった屋根 2・引き込み線の金具と電線のはし 13）`, n > 300 && !bad.length, `残った ${bad.length} ${bad.slice(0, 3).join('、')}`);
    const W = some(w.boxes.filter(b => b.alive && b.kind === 'wall' && b.bld >= 0 && !b.hide), 500), B2 = []; for (const b of W) { D.carve(w, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2, 1.2, { force: true }); const L = loose(w, around(b, 7)); if (L.length) B2.push(L.slice(0, 2).map(e => say(w, e)).join(' / ')); D.restoreWorld(w); }
    check(`建物の壁 ${W.length} か所に、爆発の穴を開ける: 付いていたひさし・飾りも、空中に残らない（前は 16 か所）`, W.length > 400 && !B2.length, `残った ${B2.length} ${B2.slice(0, 3).join('、')}`);
  });
  await attempt('車がなぎ倒す物', () => {
    const parts = new Set(Object.values(w.poleParts || {}).flat()), K = {}; for (const b of w.boxes) if (b.alive && b.bld < 0 && !b.hide && !parts.has(b.id) && ['fence', 'hedge', 'crate', 'cover', 'barrier', 'sandbag', 'pole', 'rail', 'vine', 'pillar', 'pump'].includes(b.kind) && Number.isFinite(breakNeed(b)) && b.y0 < heightAt(w, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) + 2.5) (K[b.kind] || (K[b.kind] = [])).push(b);
    const bad = [], over = []; let n = 0, more = 0; for (const [k, L] of Object.entries(K)) for (const b of some(L, k === 'pole' ? 500 : 120)) { D.knockBox(w, b); n++; const R = around(b, 8), L2 = loose(w, R); if (L2.length) bad.push(`${k}${b.id} → ${say(w, L2[0])}`);
      // 消しすぎ: いっしょに消えた箱を戻してみて、地面とつながっている物があれば、消してはいけない
      const gone = w._mods.dead.filter(q => q !== b); more += gone.length; if (gone.length) { for (const q of gone) q.alive = true; const S = new Set(loose(w, R).map(e => e.b)); for (const q of gone) { if (!S.has(q)) over.push(`${k}${b.id} → ${q.kind}${q.id}`); q.alive = false; } } D.restoreWorld(w); }
    check(`車がなぎ倒す物（${Object.keys(K).length} 種類・${n} 個。街灯・郵便受け・看板・積んだ箱など）を 1 つ消す: 付いていた物が空中に残らない。地面とつながっている物は消さない`, n > 700 && more > 20 && !bad.length && !over.length, `いっしょに消えた ${more}・残った ${bad.length} ${bad.slice(0, 3).join('、')}・消しすぎ ${over.length} ${over.slice(0, 3).join('、')}`);
    const X = some(w.cyls.filter(c => c.alive && !c.pole && !c.col), 500), up = [], dn = []; let m = 0, lo = 99; for (const [i, c] of X.entries()) { const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][i % 4], n0 = w.boxes.length; D.knockCyl(w, c, dx, dz); const b = w.boxes[n0]; if (b) { m++; lo = Math.min(lo, Math.max(b.x1 - b.x0, b.z1 - b.z0)); for (let k = 0; k <= 10; k++) { const g = b.y0 - heightAt(w, b.x0 + (b.x1 - b.x0) * k / 10, b.z0 + (b.z1 - b.z0) * k / 10); if (g > 0.45) up.push(g); if (g < -0.6) dn.push(g); } } D.restoreWorld(w); }
    check(`木 ${m} 本を、4 つの向きへ倒す: 倒れた丸太は、斜面でも、どの所も地面から 0.45m より浮かず、0.6m より埋まらない（前は、下り坂で 1〜3m 浮いた）`, m > 400 && !up.length && !dn.length, `浮いた ${up.length}・埋まった ${dn.length}・いちばん短い丸太 ${lo.toFixed(1)}m`);
  });
  await attempt('保存', () => {
    const G = game('medium'), ww = G.w, c = ww.cyls.find(q => q.pole && (ww.wires || []).some(v => v.hook != null && v.pa === q.id)), h = ww.blds.find(b => (ww.wires || []).some(v => v.hook != null && v.pa !== c.id && Math.abs(v.b[0] - (b.rect[0] + b.rect[2]) / 2) < (b.rect[2] - b.rect[0]) / 2 + 1 && Math.abs(v.b[2] - (b.rect[1] + b.rect[3]) / 2) < (b.rect[3] - b.rect[1]) / 2 + 1));
    D.fellPole(ww, c, 1, 0); D.collapseBld(ww, h); const sig = (q) => JSON.stringify([q.boxes.map(b => b.alive ? 1 : 0).join(''), (q.wires || []).map(v => [v.a, v.b, !!v.down]), q.cyls.filter(k => !k.alive).map(k => k.id)]), a = sig(ww), o = JSON.parse(JSON.stringify(dumpWar(G))), b = sig(loadWar(o).w);
    check('電柱を倒し、家を崩した後に、試合を保存して戻す: 消えた部品と電線のはしも、同じに戻る', a === b, a === b ? '' : '違う');
  });
  return done();
}
