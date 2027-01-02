// 大規模戦の壁と床を壊す。
// 爆発の点のまわり（R）にある薄い壁（kind 'wall'・厚み 0.5m まで）と床（kind 'floor'）に、四角い穴を開ける。
//   壁: 幅 1.5m・高さ 1.6m（爆発の高さが中心）。床: 1.4m 四方。穴は箱を最大4つに分けて作る（元の箱は alive=false で残す）。
//   穴の中の窓枠など（trim の箱・描くだけの面）も消す。地面の高さの床（いちばん下の床）は壊さない。
//   壊れない物: コンクリートの壁は 2 回目から（1 回目は欠けるだけ。hp）、鉄（コンテナ・柵）、岩、土のう
// 戻り値: 変わった描く塊（64m の塊）の番号の配列。事実（穴の大きさ・コンクリートの耐え方）は推測
import { addBox, reindexBox, G, heightAt } from './world.js';
import { pack, unpack } from '../engine/pack.js';
import { M } from '../engine/data/materials.js';

const CH = 64; // 描く塊の大きさ（render.js の CH と同じ）

export const HOLE = { w: 1.5, h: 1.6, floor: 1.4, thick: 0.5, minPiece: 0.08 };
const SOFT = new Set([M.BRICK, M.DRYWALL, M.WOOD, M.CONCRETE, M.FABRIC]);
const CONC_HITS = 2;

function nearBoxes(ww, x, z, R) {
  const out = new Set();
  const i0 = Math.max(0, Math.floor((x - R) / G)), i1 = Math.min(ww.GW - 1, Math.floor((x + R) / G));
  const j0 = Math.max(0, Math.floor((z - R) / G)), j1 = Math.min(ww.GD - 1, Math.floor((z + R) / G));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const id of ww.cellBox[j * ww.GW + i]) out.add(id);
  return [...out].map(id => ww.boxes[id]);
}
// 点から箱までの距離
function boxDist(b, x, y, z) {
  const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1), dz = Math.max(b.z0 - z, 0, z - b.z1);
  return Math.hypot(dx, dy, dz);
}
function copyProps(b) {
  const o = { mat: b.mat, kind: b.kind, bld: b.bld, col: b.col, opaque: b.opaque, walk: b.walk, hp: b.hp };
  for (const k of ['layer', 'bev', 'detail', 'hide', 'far', 'cols', 'shape']) if (b[k] != null) o[k] = b[k];
  return o;
}
const chunkOf = (ww, x, z) => { const NX = Math.ceil(ww.sx / CH), NZ = Math.ceil(ww.sz / CH); return Math.min(NZ - 1, Math.max(0, Math.floor(z / CH))) * NX + Math.min(NX - 1, Math.max(0, Math.floor(x / CH))); };

// ---- 支えを失った物（0.1.159）: 壊れた物に付いていただけの小さな物（街灯の腕と灯り・看板・ひさし・電線の金具・積んだ上の箱）は、いっしょに壊れる。
//  前は、付いていた先だけが消えて、空中に残った（倒れた電柱の金具・崩れた教会のとがった屋根・倒された街灯の灯り）。
//  壊れた物（areas: [x0,y0,z0,x1,y1,z1]）に触れていた物から、触れ合う物をたどり、地面・建物の壁と床・坂の板・立っている柱に着くか、40 個より多いかたまりなら残す
const TOUCH = 0.12, LOOSE_MAX = 40, FRAME = new Set(['wall', 'floor', 'container', 'pier']);
const hits = (a, b, m = TOUCH) => a.x0 <= b.x1 + m && b.x0 <= a.x1 + m && a.z0 <= b.z1 + m && b.z0 <= a.z1 + m && a.y0 <= b.y1 + m && b.y0 <= a.y1 + m;
const aabb = (d) => { let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (const p of d.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } return { x0, y0, z0, x1, y1, z1 }; };
const grounded = (ww, e) => { let h = -1e9; for (const x of [e.x0, (e.x0 + e.x1) / 2, e.x1]) for (const z of [e.z0, (e.z0 + e.z1) / 2, e.z1]) h = Math.max(h, heightAt(ww, x, z)); return e.y0 <= h + TOUCH; };
const nextTo = (ww, e) => nearBoxes(ww, (e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2, Math.hypot(e.x1 - e.x0, e.z1 - e.z0) / 2 + 0.3).filter(b => b.alive && b !== e && hits(b, e));
const onCyl = (ww, e) => cylsNear(ww, (e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2, Math.hypot(e.x1 - e.x0, e.z1 - e.z0) / 2 + 0.4).some(c => hits({ x0: c.x - c.r, x1: c.x + c.r, z0: c.z - c.r, z1: c.z + c.r, y0: c.y0, y1: c.y1 }, e));
const onRamp = (ww, e) => (ww.ramps || []).some(r => !r.dead && e.x0 <= r.x1 + TOUCH && e.x1 >= r.x0 - TOUCH && e.z0 <= r.z1 + TOUCH && e.z1 >= r.z0 - TOUCH && e.y0 <= Math.max(r.y0, r.y1) + TOUCH && e.y1 >= Math.min(r.y0, r.y1) - 0.5);
// 飾りの 1 つ目の点の x・z（形のない物は NaN）。飾りの形は試合の間に変わらない
function decoAt(ww) { const D = ww.decos || []; if (ww._decoP && ww._decoP.length === D.length * 2) return ww._decoP; const P = ww._decoP = new Float64Array(D.length * 2); D.forEach((d, i) => { P[2 * i] = d.pts ? d.pts[0][0] : NaN; P[2 * i + 1] = d.pts ? d.pts[0][2] : NaN; }); return P; }
function dropLoose(ww, areas, ks) {
  const m = mods(ww), seen = new Set(), lost = [], hid = [];
  for (const g of areas) for (const b0 of nearBoxes(ww, (g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2, Math.hypot(g.x1 - g.x0, g.z1 - g.z0) / 2 + 0.5)) {
    if (!b0.alive || seen.has(b0) || !hits(b0, g)) continue;
    const comp = [b0], q = [b0]; seen.add(b0); let held = false;
    while (q.length && !held) {
      const e = q.pop();
      if (FRAME.has(e.kind) || grounded(ww, e) || onRamp(ww, e) || onCyl(ww, e)) { held = true; break; }
      for (const n of nextTo(ww, e)) if (!comp.includes(n)) { comp.push(n); seen.add(n); q.push(n); }
      if (comp.length > LOOSE_MAX) held = true;
    }
    if (!held) for (const b of comp) { b.alive = false; m.dead.push(b); lost.push(b); ks.add(chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)); }
  }
  // 消えた物だけに付いていた、描くだけの面
  const all = [...areas, ...lost];
  let ux0 = 1e9, ux1 = -1e9, uz0 = 1e9, uz1 = -1e9; for (const g of all) { ux0 = Math.min(ux0, g.x0 - 3); ux1 = Math.max(ux1, g.x1 + 3); uz0 = Math.min(uz0, g.z0 - 3); uz1 = Math.max(uz1, g.z1 + 3); }
  const D = ww.decos || [], P = decoAt(ww); // 地図じゅうの飾りを見るので、全部をまとめた四角の外は、並べた場所だけで先に飛ばす（0.1.161。結果は同じ）
  for (let i = 0; i < D.length; i++) {
    if (!(P[2 * i] > ux0 && P[2 * i] < ux1 && P[2 * i + 1] > uz0 && P[2 * i + 1] < uz1)) continue;
    const d = D[i]; if (d.hide || !d.pts) continue;
    const p0 = d.pts[0]; if (!all.some(g => p0[0] > g.x0 - 3 && p0[0] < g.x1 + 3 && p0[2] > g.z0 - 3 && p0[2] < g.z1 + 3)) continue;
    const r = aabb(d); if (!all.some(g => hits(r, g, 0.06)) || grounded(ww, r) || nextTo(ww, r).length || onRamp(ww, r) || onCyl(ww, r)) continue;
    d.hide = true; m.decos.push(d); hid.push(d); ks.add(chunkOf(ww, p0[0], p0[2]));
  }
  fixItems(ww, lost, [], hid);
  // 家の側の金具が消えた引き込み線: そのはしを、真下の地面へ落とす
  for (const wi of ww.wires || []) if (wi.hook != null && !wi.cut && !ww.boxes[wi.hook].alive) { wi.cut = true; wireDown(ww, wi); const b = wi.b0; wi.b = [b[0], heightAt(ww, b[0], b[2]) + 0.06, b[2]]; wi.sag = 0.036 * Math.hypot(wi.b[0] - wi.a[0], wi.b[2] - wi.a[2]); ks.add(chunkOf(ww, (wi.a0[0] + b[0]) / 2, (wi.a0[2] + b[2]) / 2)); }
  return lost;
}
// 電線を、張ってある物から、落ちた物（render/fallen.js が描く）へ移す
function wireDown(ww, wi) {
  const C = ww._chunkItems;
  if (!wi.down) { wi.a0 = wi.a; wi.b0 = wi.b; wi.sag0 = wi.sag; mods(ww).wires.push(wi); }
  wi.down = true; ww._wireN = (ww._wireN || 0) + 1;
  if (C) for (const L of C.it) { const i = L.wires.indexOf(wi); if (i >= 0) { L.wires.splice(i, 1); break; } }
}
// 箱 b から、範囲 [hx0,hx1]×[hy0,hy1]×[hz0,hz1] を抜いた残りの箱を作る（抜く向きの軸 ax: 'x'|'y'|'z' は箱を貫く）
function cut(ww, b, hx0, hy0, hz0, hx1, hy1, hz1, ax) {
  mods(ww); // 足す前の箱の数を覚える
  const P = copyProps(b), mp = HOLE.minPiece, made = [];
  const add = (x0, y0, z0, x1, y1, z1) => { if (x1 - x0 > mp && y1 - y0 > mp && z1 - z0 > mp) { const nb = addBox(ww, { ...P, x0, y0, z0, x1, y1, z1 }); nb.cut = (b.cut || 0) + 1; made.push(nb); } };
  if (ax === 'z') {
    // 壁が x にそっている（z が薄い）: 左右・下・上
    add(b.x0, b.y0, b.z0, hx0, b.y1, b.z1); add(hx1, b.y0, b.z0, b.x1, b.y1, b.z1);
    add(hx0, b.y0, b.z0, hx1, hy0, b.z1); add(hx0, hy1, b.z0, hx1, b.y1, b.z1);
  } else if (ax === 'x') {
    add(b.x0, b.y0, b.z0, b.x1, b.y1, hz0); add(b.x0, b.y0, hz1, b.x1, b.y1, b.z1);
    add(b.x0, b.y0, hz0, b.x1, hy0, hz1); add(b.x0, hy1, hz0, b.x1, b.y1, hz1);
  } else {
    // 床（y が薄い）: 手前・奥・左・右
    add(b.x0, b.y0, b.z0, b.x1, b.y1, hz0); add(b.x0, b.y0, hz1, b.x1, b.y1, b.z1);
    add(b.x0, b.y0, hz0, hx0, b.y1, hz1); add(hx1, b.y0, hz0, b.x1, b.y1, hz1);
  }
  b.alive = false; mods(ww).dead.push(b);
  for (const nb of made) reindexBox(ww, nb);
  return made;
}
// 試合で変えた物の記録（マップの形は試合をまたいで使い回すので、次の試合の前に戻す）
function mods(ww) { return ww._mods || (ww._mods = { base: ww.boxes.length, dead: [], dmg: [], decos: [], ramps: [], blds: [], cyls: [], wires: [], cars: [] }); }
export function restoreWorld(ww) {
  // 建物の中の道も作り直す（前の試合で穴の開いた形から作った道が次の試合に残り、直った壁へ向かって歩いていた。0.1.135）
  if (ww) { ww._carveN = 0; ww._bdmg = null; ww._inav = null; for (const b of ww.boxes) if (b.ham) b.ham = 0; } // 大ハンマー・近接武器で叩いた回数も戻す（前は次の試合へ持ち越していた）
  const m = ww && ww._mods; if (!m) return false;
  for (const b of m.dead) b.alive = true;
  for (const b of m.dmg) { b.dmg = 0; b.chip = false; }
  for (const d of m.decos) d.hide = false;
  for (const r of m.ramps || []) r.dead = false;
  for (const bd of m.blds || []) { bd.down = false; bd.sdmg = 0; }
  for (const c of m.cyls || []) c.alive = true;
  for (const wi of m.wires || []) { wi.a = wi.a0; wi.b = wi.b0; wi.sag = wi.sag0; wi.down = false; delete wi.cut; }
  ww.fallen = []; ww._wireN = 0;
  for (const c of m.cars || []) { c.hp = c.hp0; c.st = 0; c.t = 0; for (const i of c.ids) { const b = ww.boxes[i]; if (b && b.col0) { b.col = b.col0; b.cols = b.cols0 || b.cols; b.col0 = null; } } }
  ww._treeGrid = null;
  if (ww.boxes.length > m.base) { ww.boxes.length = m.base; for (const c of ww.cellBox) for (let i = c.length - 1; i >= 0; i--) if (c[i] >= m.base) c.splice(i, 1); }
  ww._mods = null; ww._chunkItems = null;
  return true;
}

// ---- 試合の保存と復元（T82）: 試合で変えた所だけを書く（マップの形は書かない。restoreWorld が戻す物と同じ一覧）
//  足した箱（壁の残り・がれき・丸太・土のう・HESCO・物資の箱）は中身ごと、ほかは番号で。箱の番号の順に入れ直すので、引き出しの並びも同じになる
export function packWorld(ww) {
  const m = ww._mods, idx = (L) => { const M = new Map((L || []).map((x, i) => [x, i])); return (x) => M.get(x); };
  const o = { boxes: m ? m.base : ww.boxes.length, n: ww._carveN || 0, ham: [], hit: ww._bdmg ? [...ww._bdmg] : [] };
  for (const b of ww.boxes) if (b.ham) o.ham.push([b.id, b.ham]);
  if (!m) return o;
  const dI = idx(ww.decos), rI = idx(ww.ramps), bI = idx(ww.blds), wI = idx(ww.wires);
  // 番号の順に並べる（同じ状態なら、いつも同じ文になる）
  const ids = (L) => [...new Set(L)].sort((a, b) => a - b), rows = (L) => [...new Map(L.map(q => [q[0], q])).values()].sort((a, b) => a[0] - b[0]);
  o.add = pack(ww.boxes.slice(m.base));
  o.dead = ids(m.dead.filter(b => b.id < m.base).map(b => b.id));
  o.dmg = rows(m.dmg.filter(b => b.id < m.base).map(b => [b.id, b.dmg, b.chip ? 1 : 0]));
  o.decos = ids(m.decos.map(dI)); o.ramps = ids(m.ramps.map(rI)); o.cyls = ids(m.cyls.map(c => c.id));
  o.blds = rows(m.blds.map(b => [bI(b), b.sdmg || 0, b.down ? 1 : 0]));
  o.wires = rows(m.wires.map(q => [wI(q), q.a, q.b, q.sag]));
  o.fallen = pack(ww.fallen || []);
  o.cars = rows(m.cars.map(c => [c.id, c.hp, c.st, c.t]));
  return o;
}
// o: packWorld の戻り値。ww は試合の前の形（restoreWorld の後）
export function applyWorld(ww, o) {
  if (ww.boxes.length !== o.boxes) throw new Error(`保存した時と地図の形が違う（箱 ${o.boxes} と ${ww.boxes.length}）`);
  if (o.add) {
    const m = mods(ww);
    for (const b of unpack(o.add)) { if (b.id !== ww.boxes.length) throw new Error('壊れた保存: 箱の番号'); ww.boxes.push(b); reindexBox(ww, b); }
    for (const [id, hp, st, t] of o.cars) { const c = ww.cars[id]; if (st === 2) burnCar(ww, id); c.hp = hp; c.st = st; c.t = t; if (!m.cars.includes(c)) m.cars.push(c); }
    for (const id of o.dead) { const b = ww.boxes[id]; if (b.alive) m.dead.push(b); b.alive = false; }
    for (const [id, d, chip] of o.dmg) { const b = ww.boxes[id]; b.dmg = d; b.chip = !!chip; m.dmg.push(b); }
    // 足した箱のうち壊れた物・欠けた物も、次の試合の前に戻す一覧へ（restoreWorld は足した箱ごと消すので、印だけ合わせる）
    for (let i = m.base; i < ww.boxes.length; i++) { const b = ww.boxes[i]; if (!b.alive) m.dead.push(b); if (b.dmg) m.dmg.push(b); }
    for (const i of o.decos) { ww.decos[i].hide = true; m.decos.push(ww.decos[i]); }
    for (const i of o.ramps) { ww.ramps[i].dead = true; m.ramps.push(ww.ramps[i]); }
    for (const [i, d, down] of o.blds) { const b = ww.blds[i]; b.sdmg = d; b.down = !!down; m.blds.push(b); }
    for (const id of o.cyls) { ww.cyls[id].alive = false; m.cyls.push(ww.cyls[id]); }
    for (const [i, a, b, sag] of o.wires) { const q = ww.wires[i]; q.a0 = q.a; q.b0 = q.b; q.sag0 = q.sag; q.a = a; q.b = b; q.sag = sag; q.down = true; if (q.hook != null && !ww.boxes[q.hook].alive) q.cut = true; m.wires.push(q); }
    ww._wireN = o.wires.length;
    ww.fallen = unpack(o.fallen);
  }
  for (const [id, n] of o.ham) ww.boxes[id].ham = n;
  ww._bdmg = o.hit.length ? new Map(o.hit) : null;
  ww._carveN = o.n; ww._treeGrid = null; ww._chunkItems = null;
}

// 爆発（x,y,z）で壁と床に穴を開ける。R: 届く距離（壁の面まで）。o.force: コンクリートも 1 回で。
// o.w・o.h・o.floor: 穴の大きさ（既定は HOLE）。o.only: その箱だけ（大ハンマー）
export function carve(ww, x, y, z, R = 1.2, o = {}) {
  if (!ww || !ww.war || !ww.cellBox) return [];
  const changed = new Set(), hw = (o.w || HOLE.w) / 2, hh = (o.h || HOLE.h) / 2, hf = (o.floor || HOLE.floor) / 2;
  const holes = [], gone = [], made = [], hid = [];
  for (const b of nearBoxes(ww, x, z, R + 2)) {
    if (!b.alive || b.hide || (b.kind !== 'wall' && b.kind !== 'floor') || !SOFT.has(b.mat)) continue;
    if (o.only != null && b.id !== o.only) continue;
    if (boxDist(b, x, y, z) > R) continue;
    const sx = b.x1 - b.x0, sy = b.y1 - b.y0, sz = b.z1 - b.z0;
    let ax;
    if (b.kind === 'floor') { if (sy > HOLE.thick) continue; ax = 'y'; }
    else if (sz <= HOLE.thick && sx > sz) ax = 'z';
    else if (sx <= HOLE.thick && sz > sx) ax = 'x';
    else continue;
    // いちばん下の床（地面の上の板）は壊さない
    if (ax === 'y' && b.y0 < heightAt(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) + 0.6) continue;
    // コンクリートは 1 回目は欠けるだけ
    if (b.mat === M.CONCRETE && !o.force) { if (!b.dmg) mods(ww).dmg.push(b); b.dmg = (b.dmg || 0) + 1; if (b.dmg < CONC_HITS) { b.chip = true; continue; } }
    const cx = Math.max(b.x0, Math.min(b.x1, x)), cy = Math.max(b.y0, Math.min(b.y1, y)), cz = Math.max(b.z0, Math.min(b.z1, z));
    let h;
    if (ax === 'z') h = [Math.max(b.x0, cx - hw), Math.max(b.y0, cy - hh), b.z0 - 0.01, Math.min(b.x1, cx + hw), Math.min(b.y1, cy + hh), b.z1 + 0.01];
    else if (ax === 'x') h = [b.x0 - 0.01, Math.max(b.y0, cy - hh), Math.max(b.z0, cz - hw), b.x1 + 0.01, Math.min(b.y1, cy + hh), Math.min(b.z1, cz + hw)];
    else h = [Math.max(b.x0, cx - hf), b.y0 - 0.01, Math.max(b.z0, cz - hf), Math.min(b.x1, cx + hf), b.y1 + 0.01, Math.min(b.z1, cz + hf)];
    // 下や上に細い帯だけ残るなら、そこまで抜く（扉のような穴に）
    if (ax !== 'y') { if (h[1] - b.y0 < 0.35) h[1] = b.y0 - 0.01; if (b.y1 - h[4] < 0.25) h[4] = b.y1 + 0.01; }
    for (const nb of cut(ww, b, h[0], h[1], h[2], h[3], h[4], h[5], ax)) made.push(nb);
    gone.push(b); holes.push(h);
    changed.add(chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2));
  }
  if (!holes.length) return [];
  // 穴の中の窓枠・桟（trim の箱と、描くだけの面）を消す
  const inside = (px, py, pz, h, m = 0.25) => px >= h[0] - m && px <= h[3] + m && py >= h[1] - m && py <= h[4] + m && pz >= h[2] - m && pz <= h[5] + m;
  for (const b of nearBoxes(ww, x, z, R + 3)) {
    if (!b.alive || b.kind !== 'trim') continue;
    const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, mz = (b.z0 + b.z1) / 2;
    if (holes.some(h => inside(mx, my, mz, h))) { b.alive = false; mods(ww).dead.push(b); gone.push(b); changed.add(chunkOf(ww, mx, mz)); }
  }
  const D = ww.decos || [], P = decoAt(ww);
  for (let i = 0; i < D.length; i++) {
    if (Math.abs(P[2 * i] - x) > R + 3 || Math.abs(P[2 * i + 1] - z) > R + 3) continue;
    const d = D[i], p0 = d.pts[0]; if (d.hide) continue;
    if (holes.some(h => d.pts.every(p => inside(p[0], p[1], p[2], h)))) { d.hide = true; mods(ww).decos.push(d); hid.push(d); changed.add(chunkOf(ww, p0[0], p0[2])); }
  }
  fixItems(ww, gone, made, hid);
  dropLoose(ww, holes.map(h => ({ x0: h[0], y0: h[1], z0: h[2], x1: h[3], y1: h[4], z1: h[5] })), changed);
  return [...changed];
}
// ---- 建物が崩れる（11-26）。
//  大きい建物（集合住宅・事務所・倉庫）と、トーチカは崩れない。ここでは建物ごとの「構造の傷み」を、
//  建物の中か壁から 1.5m までの重い爆発（C4 1・RPG 0.7）でためて、決まった量で崩す。量は推測
export const STRUCT = { house: 3, bungalow: 2, shop: 3, barn: 2.5, chapel: 4, tower: 2, ruin: 2, gas: 3 };
export function bldTop(bd) { return bd.y + (bd.floors || 1) * 3.2 + 3; }
// 爆発（x,y,z・重さ k）がかかる建物を探して傷みをためる。崩れた建物の一覧を返す
export function structHit(ww, x, y, z, k) {
  const out = [];
  for (const bd of ww.blds || []) {
    const hp = STRUCT[bd.kind]; if (!hp || bd.down) continue;
    const [x0, z0, x1, z1] = bd.rect;
    if (x < x0 - 1.5 || x > x1 + 1.5 || z < z0 - 1.5 || z > z1 + 1.5 || y < bd.y - 1 || y > bldTop(bd)) continue;
    if (!bd.sdmg) mods(ww).blds.push(bd);
    bd.sdmg = (bd.sdmg || 0) + k;
    if (bd.sdmg >= hp) out.push(bd);
  }
  return out;
}
// 崩す: 建物の箱・段（坂）・描くだけの面を消し、がれきの山（低い箱。乗れる）を置く。戻り値: 変わった描く塊
export function collapseBld(ww, bd) {
  if (!bd || bd.down) return [];
  const m = mods(ww); bd.down = true; if (!m.blds.includes(bd)) m.blds.push(bd);
  const ks = new Set(), id = bd.id;
  for (const b of ww.boxes) if (b.alive && b.bld === id) { b.alive = false; m.dead.push(b); ks.add(chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)); }
  for (const r of ww.ramps) if (r.bld === id && !r.dead) { r.dead = true; m.ramps.push(r); }
  for (const d of ww.decos || []) if (d.bld === id && !d.hide) { d.hide = true; m.decos.push(d); }
  for (const c of ww.cyls) if (c.bld === id && c.alive) { c.alive = false; m.cyls.push(c); } // とがった屋根（教会）
  // 壁に付いていた物（電線の金具など）
  dropLoose(ww, [{ x0: bd.rect[0] - 0.3, x1: bd.rect[2] + 0.3, z0: bd.rect[1] - 0.3, z1: bd.rect[3] + 0.3, y0: bd.y, y1: bldTop(bd) + 6 }], ks);
  // がれき: 床の広さに合わせて 4〜12 の山（高さ 0.4〜1.2m。位置は建物の番号で決まる＝オンラインの全員で同じ）
  const [x0, z0, x1, z1] = bd.rect, W = x1 - x0, D = z1 - z0;
  let s = (id * 2654435761) >>> 0; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const n = Math.max(4, Math.min(12, Math.round(W * D / 14)));
  const col = (ww.boxes.find(b => b.bld === id && b.kind === 'wall') || {}).col || '#8d8a84';
  for (let i = 0; i < n; i++) {
    const cx = x0 + 0.8 + rnd() * Math.max(0.1, W - 1.6), cz = z0 + 0.8 + rnd() * Math.max(0.1, D - 1.6);
    const sx = 0.8 + rnd() * 1.4, sz = 0.8 + rnd() * 1.4, h = 0.4 + rnd() * 0.8, gy = heightAt(ww, cx, cz);
    const nb = addBox(ww, { x0: cx - sx, z0: cz - sz, x1: cx + sx, z1: cz + sz, y0: gy - 0.3, y1: gy + h, mat: M.CONCRETE, kind: 'rubble', bld: -1, col, layer: 1 });
    reindexBox(ww, nb); ks.add(chunkOf(ww, cx, cz));
  }
  for (const [ax, az] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) ks.add(chunkOf(ww, ax, az));
  ww._chunkItems = null;
  return [...ks];
}
// 乗り物に倒される（12-04 03:43「乗り物にぶつかられたオブジェクトの破壊の仕様」）: 箱を消して知らせる（オンラインの参加側は 'wbreak' で同じ箱を消す）
export function knockBox(ww, b) {
  if (!b || !b.alive) return [];
  b.alive = false; mods(ww).dead.push(b);
  fixItems(ww, [b], [], []);
  const ks = new Set([chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)]); dropLoose(ww, [b], ks);
  return [...ks];
}
export function knockDown(S, ww, b, ev, x, y, z) {
  const ks = knockBox(ww, b); if (!ks.length) return false;
  if (ev) ev.push({ e: 'wbreak', id: b.id, x, y, z, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, cz: (b.z0 + b.z1) / 2, ks, mat: b.mat, kind: b.kind });
  return true;
}
// 乗り物が木・円柱を倒す（12-04 15:19「建物や塀はもちろん、木なども壊れるように」）: 円柱を消し、木なら倒れた幹（横にした箱）を
//  倒れる向き（dx, dz。乗り物の進む向き）の近い軸にそって置く（乗り越えられる低い丸太）。戻り値: 変わった描く塊
export function knockCyl(ww, c, dx = 0, dz = 1) {
  if (!c || !c.alive) return [];
  c.alive = false; mods(ww).cyls.push(c);
  const C = ww._chunkItems, ks = [chunkOf(ww, c.x, c.z)];
  if (C) { const L = C.it[ks[0]]; let i = L.cyls.indexOf(c); if (i >= 0) L.cyls.splice(i, 1); i = L.trees.findIndex(t => t.cyl === c.id); if (i >= 0) L.trees.splice(i, 1); }
  ww._treeGrid = null; // ボットの見通し（葉のかさ）を作り直す
  const tree = !c.col && (ww.trees || []).some(t => t.cyl === c.id);
  if (tree) {
    const full = Math.min(9, (c.y1 - c.y0) * 0.75), th = Math.max(0.24, c.r * 1.7); let alongX = Math.abs(dx) >= Math.abs(dz), sg = alongX ? Math.sign(dx || 1) : Math.sign(dz || 1);
    //  斜面（0.1.159）: 横に寝た幹は傾けられないので、地面の高さの差が 0.4m までの所だけに置く。倒れる向きで 3m に足りなければ、いちばん長く置ける向き（斜面の横）へ転がる。
    //   前は、根もとの高さのまま 9m 伸ばしていて、下り坂では先が 1〜3m 浮き、上り坂では埋まった
    const fit = (ax, s) => { let lo = 1e9, hi = -1e9, n = 0, r = [0.8, c.y0 + 0.2]; for (let k = 0.4; k <= 0.4 + full + 1e-6; k += 0.4) { const h = heightAt(ww, c.x + (ax ? s * k : 0), c.z + (ax ? 0 : s * k)); lo = Math.min(lo, h); hi = Math.max(hi, h); if (hi - lo > 0.4) break; n = k; r = [Math.max(0.8, n - 0.4), (lo + hi) / 2]; } return r; };
    let [len, base] = fit(alongX, sg); if (len < 3 && len < full - 0.5) for (const [ax, s] of [[!alongX, 1], [!alongX, -1], [alongX, -sg]]) { const q = fit(ax, s); if (q[0] > len + 0.3) { [len, base] = q; alongX = ax; sg = s; } }
    const y0 = base, a0 = (alongX ? c.x : c.z) + sg * 0.4, a1 = a0 + sg * len;
    const box = alongX ? { x0: a0, x1: a1, z0: c.z - th / 2, z1: c.z + th / 2 } : { z0: a0, z1: a1, x0: c.x - th / 2, x1: c.x + th / 2 };
    mods(ww);
    const nb = addBox(ww, { ...box, y0, y1: y0 + th, mat: M.WOOD, kind: 'log', col: '#5a4330', opaque: false });
    reindexBox(ww, nb);
    if (C) C.it[chunkOf(ww, (nb.x0 + nb.x1) / 2, (nb.z0 + nb.z1) / 2)].boxes.push(nb);
    const k2 = chunkOf(ww, (nb.x0 + nb.x1) / 2, (nb.z0 + nb.z1) / 2); if (!ks.includes(k2)) ks.push(k2);
  }
  return ks;
}
// 電柱が折れて倒れる（12-04 16:06「電柱は一瞬で消失する…電柱なら折れて倒れる。電線は垂れ下がる」）:
//  根もと（地面から 0.3m）で折れ、(dx,dz) の向きへ倒れる。向きは x か z の近い方へそろえる（倒れた柱の当たりの箱が見た目と重なるように）。
//  腕木と碍子は柱といっしょに倒れる（箱を消し、描くのは render/fallen.js が倒れた柱の形として）。倒れた柱の当たり: 地面に寝た細長い箱（描かない）。
//  電線: 倒れた柱の側のつなぎ点は地面へ（柱の高さの分だけ倒れた向きへ）。たるみは 3 倍（張りが抜ける）。もう片方の柱が立っていれば、そこから垂れ下がる
//  ww.fallen に { id, x, z, y（根もとの地面）, dx, dz, h（地面からの高さ）, ax（腕木の向き）, top（倒れた先の地面の高さ） }
export function fellPole(ww, c, dx = 0, dz = 1) {
  if (!c || !c.alive || c.kind !== 'pole' || !c.pole) return [];
  const along = Math.abs(dx) >= Math.abs(dz), ux = along ? Math.sign(dx || 1) : 0, uz = along ? 0 : Math.sign(dz || 1);
  const ks = new Set(knockCyl(ww, c, ux, uz));
  const m = mods(ww), C = ww._chunkItems;
  const parts = ((ww.poleParts && ww.poleParts[c.id]) || []).map(id => ww.boxes[id]).filter(b => b && b.alive);
  for (const b of parts) { b.alive = false; m.dead.push(b); ks.add(chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)); }
  fixItems(ww, parts, [], []);
  dropLoose(ww, [{ x0: c.x - c.r, x1: c.x + c.r, z0: c.z - c.r, z1: c.z + c.r, y0: c.y0, y1: c.y1 }], ks); // 柱に付いていた、ほかの物（引き込み線の金具など）
  const y = c.pole.y, H = c.y1 - y, tx = c.x + ux * H, tz = c.z + uz * H, top = heightAt(ww, tx, tz);
  // 倒れた柱の当たり（細い。描かない）: 根もとから先まで、地面の高さの低い方から 0.3m
  const th = 0.28, gy = Math.min(y, top), a0 = along ? c.x : c.z;
  const box = along ? { x0: Math.min(a0, a0 + ux * H), x1: Math.max(a0, a0 + ux * H), z0: c.z - th / 2, z1: c.z + th / 2 } : { z0: Math.min(a0, a0 + uz * H), z1: Math.max(a0, a0 + uz * H), x0: c.x - th / 2, x1: c.x + th / 2 };
  const nb = addBox(ww, { ...box, y0: gy, y1: Math.max(y, top) + th * 0.5, mat: M.WOOD, kind: 'plog', hide: true, opaque: false });
  reindexBox(ww, nb);
  if (C) C.it[chunkOf(ww, (nb.x0 + nb.x1) / 2, (nb.z0 + nb.z1) / 2)].boxes.push(nb);
  (ww.fallen || (ww.fallen = [])).push({ id: c.id, x: c.x, z: c.z, y, dx: ux, dz: uz, h: H, ax: c.pole.ax, top, r: c.r, r1: c.r1 ?? c.r, col: c.col });
  // 電線: 倒れた柱の側のはしを地面へ
  const down = (p) => { const rx = p[0] - c.x, ry = p[1] - y, rz = p[2] - c.z, la = rx * ux + rz * uz; const nx = c.x + (rx - la * ux) + ux * ry, nz = c.z + (rz - la * uz) + uz * ry; return [nx, heightAt(ww, nx, nz) + 0.06 + Math.max(0, -la) * 0.2, nz]; };
  for (const wi of ww.wires || []) {
    if (wi.pa !== c.id && wi.pb !== c.id) continue;
    wireDown(ww, wi);
    if (wi.pa === c.id) wi.a = down(wi.a0);
    if (wi.pb === c.id) wi.b = down(wi.b0);
    wi.sag = 0.036 * Math.hypot(wi.b[0] - wi.a[0], wi.b[2] - wi.a[2]);
    ks.add(chunkOf(ww, (wi.a0[0] + wi.b0[0]) / 2, (wi.a0[2] + wi.b0[2]) / 2));
  }
  return [...ks];
}
// 爆発や砲弾で円柱（電柱・細い木）が折れる（12-04 16:06「電柱戦車で当たる壊れるけど砲台で壊れない…整合性とってね」）:
//  ぶつけた車で折れる物は、同じくらいの力の爆発でも折れる。届く距離（柱の軸までの近さ）と折れる太さ（木の幹の半径）:
//   RPG 1.6m・0.18 / C4 1.6m・0.22 / 戦車の榴弾 3m・0.24（125mm は 3.2m・0.26）/ 機関砲の榴弾 0.6m（電柱だけ）/ 車の爆発 2.2m・0.16
//   電柱（半径 0.15）はどれでも折れる。木は太さ以下だけ。ドラム缶は飛ぶ（ここでは折らない）。向きは爆発から離れる向き
export const CYL_BREAK = { atmine: [1.8, 0.2], rpg: [1.6, 0.18], c4: [1.6, 0.22], he105: [3, 0.24], he125: [3.2, 0.26], he25: [0.6, 0], he30: [0.7, 0], veh: [2.2, 0.16], bomb: [9, 0.32], crash: [7, 0.28] };
export function cylsNear(ww, x, z, R) {
  const out = new Set(); if (!ww.cellCyl) return [];
  const i0 = Math.max(0, Math.floor((x - R) / G)), i1 = Math.min(ww.GW - 1, Math.floor((x + R) / G));
  const j0 = Math.max(0, Math.floor((z - R) / G)), j1 = Math.min(ww.GD - 1, Math.floor((z + R) / G));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const id of ww.cellCyl[j * ww.GW + i]) out.add(id);
  return [...out].map(id => ww.cyls[id]).filter(c => c && c.alive);
}
// 円柱を折る（車・爆発・砲弾で共通）: 電柱は倒れる（fellPole）、木は倒れて丸太、ほか（干し草・ドラム缶・柵の柱）は消える。'tbreak' を出す
export function breakCyl(ww, c, dx, dz, ev, w0 = 0.6) {
  if (!c || !c.alive) return null;
  const tree = !c.col, ks = c.kind === 'pole' && c.pole ? fellPole(ww, c, dx, dz) : knockCyl(ww, c, dx, dz);
  if (!ks.length) return null;
  const e = { e: 'tbreak', id: c.id, dx, dz, ks, tree, kind: c.kind, x: c.x, y: c.y0 + 1, z: c.z, h: c.y1 - c.y0, w0 };
  ev && ev.push(e);
  return e;
}
export function blastCyls(ww, x, y, z, kind, ev) {
  const B = CYL_BREAK[kind]; if (!B) return;
  for (const c of cylsNear(ww, x, z, B[0] + 0.5)) {
    const tree = !c.col;
    if (tree ? c.r > B[1] : c.kind !== 'pole') continue;
    if (y < c.y0 - 0.5 || y > c.y1 + 0.5) continue;
    const dx = c.x - x, dz = c.z - z, d = Math.max(0, Math.hypot(dx, dz) - c.r);
    if (d > B[0]) continue;
    breakCyl(ww, c, dx || 0.01, dz, ev, 0.9 + (1 - d / B[0]) * 0.8);
  }
}
// 建てた物（war/callin.js の土のう・HESCO）: 世界の箱に足す（次の試合で消える。restoreWorld が base より後ろの箱を消す）。描く塊の番号を返す
export function addBuilt(ww, spec) {
  mods(ww);
  // 斜めに置いた物（spec.segs）: 当たりは小さな箱の並び。見た目は 1 つ目の箱（vis）が回した形で描く。ほかは描かない（noDraw）
  if (spec.segs && spec.segs.length) {
    const C = ww._chunkItems, ks = new Set(), ids = [];
    spec.segs.forEach((q, i) => {
      const b = addBox(ww, { ...spec, x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 });
      reindexBox(ww, b); b.built = spec.built; ids.push(b.id);
      if (i === 0) b.vis = { th: spec.th, cx: spec.cx, cz: spec.cz, L: spec.L, T: spec.T }; else b.noDraw = true;
      const k = chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
      if (C) C.it[k].boxes.push(b);
      ks.add(k);
    });
    for (const id of ids) ww.boxes[id].grp = ids;
    spec.id = ids[0];
    return [...ks];
  }
  const b = addBox(ww, spec);
  reindexBox(ww, b);
  spec.id = b.id; b.built = spec.built;
  const C = ww._chunkItems, k = chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  if (C) C.it[k].boxes.push(b);
  return [k];
}
export function removeBuilt(ww, id) {
  const b0 = ww.boxes[id]; if (!b0 || !b0.alive) return [];
  const L = (b0.grp || [id]).map(i => ww.boxes[i]).filter(b => b && b.alive), ks = new Set();
  for (const b of L) { b.alive = false; mods(ww).dead.push(b); ks.add(chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)); }
  fixItems(ww, L, [], []);
  return [...ks];
}
// 止めてある車の傷み（12-04 15:36「マップに置いてある乗り物の破壊や爆破の仕様は?」・16:06「現実の物理に忠実に」）:
//  体力（乗用車 700・小型トラック 900・大型トラック 1400）。弾は薄い鉄板を抜けるだけで 4 分の 1、爆発は近さで大きく。
//  なくなると燃え始める（st 1。燃料が燃え上がる小さな爆発 3.5m・45。ハリウッドのような大爆発はしない）。40 秒燃えると焼けた車（st 2。
//  煤けた色、ガラスは割れ落ち、タイヤは燃えて鉄の輪）。焼けた車は弾を止める物として残る。次の試合で元に戻る
export const CAR_BURN = 40, CAR_SOOT = ['#2e2b28', '#3a3531', '#4a3d33', '#33302c'];
export function carDamage(S, ww, ci, dmg, by, ev, x, y, z) {
  const c = ww.cars && ww.cars[ci]; if (!c || c.st > 0 || dmg <= 0) return;
  c.hp -= dmg;
  if (!mods(ww).cars.includes(c)) mods(ww).cars.push(c);
  if (c.hp > 0) return;
  c.st = 1; c.t = S.t;
  ev.push({ e: 'carfire', id: ci, x: c.x, y: c.y + 0.9, z: c.z, kind: c.kind });
  S.blasts.push({ x: c.x, y: c.y + 0.8, z: c.z, r: 3.5, dmg: 45, fall: 1.4, kind: 'carfire', by: by ?? -1, t: 0, shock: 9 });
}
// 爆発のそばの車: 種類ごとの強さ（中心の傷・届く距離）を近さで弱める。燃えている車の火は隣の車へ燃え移る（carfire）
const CAR_BLAST = { atmine: [1500, 4], rpg: [900, 4], c4: [1200, 4.5], he105: [1100, 6], he125: [1200, 6.5], he25: [180, 2], he30: [220, 2.2], frag: [160, 4], nade: [120, 3], mine: [600, 3], clay: [200, 3.5], veh: [500, 5], carfire: [380, 4], apimp: [300, 1.5], bomb: [2600, 14], crash: [1500, 10] };
export function blastCars(S, ww, x, y, z, kind, by, ev) {
  const B = CAR_BLAST[kind]; if (!B || !ww.cars) return;
  for (const c of ww.cars) {
    if (c.st > 0 || Math.abs(c.y - y) > 4) continue;
    const d = Math.max(0, Math.hypot(c.x - x, c.z - z) - c.W);
    if (d >= B[1]) continue;
    carDamage(S, ww, c.id, B[0] * Math.pow(1 - d / B[1], 1.3), by, ev, x, y, z);
  }
}
// 燃え終わった: 焼けた車の色へ（ガラスの箱は消える。世界の側も描く側もこれを呼ぶ）。戻り値は描き直す塊
export function burnCar(ww, ci) {
  const c = ww.cars && ww.cars[ci]; if (!c) return [];
  c.st = 2;
  const ks = new Set(), gone = [];
  for (const i of c.ids) {
    const b = ww.boxes[i]; if (!b || !b.alive) continue;
    if (!b.col0) { b.col0 = b.col; b.cols0 = b.cols; }
    ks.add(chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2));
    if (b.col === '#2b3138') { b.alive = false; mods(ww).dead.push(b); gone.push(b); continue; } // ガラスは割れ落ちる
    b.col = CAR_SOOT[i % CAR_SOOT.length]; if (b.cols) b.cols = b.cols.map((q, k) => k < 2 || k > 3 ? '#121110' : b.col);
  }
  if (!mods(ww).cars.includes(c)) mods(ww).cars.push(c);
  fixItems(ww, gone, [], []);
  return [...ks];
}
// 燃えている車（毎こま）: 40 秒で焼けた車へ。近く（車の端から 1.2m）の人は火で傷む（1 秒に 12）
export function stepCars(S, ww, dt, ev) {
  if (!ww.cars) return;
  for (const c of ww.cars) {
    if (c.st !== 1) continue;
    if ((S.t - c.t) * S.dt >= CAR_BURN) { const ks = burnCar(ww, c.id); ev.push({ e: 'carburnt', id: c.id, ks }); continue; }
    for (const a of S.actors) {
      if (!a.alive || a.veh || Math.abs(a.y - c.y) > 2.5) continue;
      const d = Math.max(Math.abs(a.x - c.x) - c.L, Math.abs(a.z - c.z) - c.L);
      if (d < 1.2) { a.burnDmg = (a.burnDmg || 0) + 12 * dt; }
    }
  }
}
// 戦車が止めてある車を踏みつぶす: その車の箱（つながった 'car' の箱）を消し、つぶれた低い箱を 1 つ置く
export function crushCar(ww, b) {
  if (!b || !b.alive || b.kind !== 'car') return [];
  const near = nearBoxes(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 6).filter(q => q.alive && q.kind === 'car');
  const grp = new Set([b]); let grew = true;
  const touch = (p, q) => p.x0 <= q.x1 + 0.12 && q.x0 <= p.x1 + 0.12 && p.z0 <= q.z1 + 0.12 && q.z0 <= p.z1 + 0.12 && p.y0 <= q.y1 + 0.12 && q.y0 <= p.y1 + 0.12;
  while (grew) { grew = false; for (const q of near) if (!grp.has(q) && [...grp].some(p => touch(p, q))) { grp.add(q); grew = true; } }
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9;
  const ks = new Set();
  for (const q of grp) { x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); z0 = Math.min(z0, q.z0); z1 = Math.max(z1, q.z1); y0 = Math.min(y0, q.y0); q.alive = false; mods(ww).dead.push(q); ks.add(chunkOf(ww, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2)); }
  fixItems(ww, [...grp], [], []);
  const nb = addBox(ww, { x0: x0 + 0.05, x1: x1 - 0.05, z0: z0 + 0.05, z1: z1 - 0.05, y0, y1: y0 + 0.42, mat: b.mat, kind: 'wreck', col: '#3b3a37', opaque: false });
  reindexBox(ww, nb); fixItems(ww, [], [nb], []);
  ks.add(chunkOf(ww, (nb.x0 + nb.x1) / 2, (nb.z0 + nb.z1) / 2));
  return [...ks];
}
// 窓ガラスを割る（11-20）: 箱を消す（元に戻すときは restoreWorld）。戻り値: 変わった描く塊
export function breakPane(ww, b) {
  if (!b || !b.alive || b.kind !== 'glass') return [];
  b.alive = false; mods(ww).dead.push(b);
  fixItems(ww, [b], [], []);
  return [chunkOf(ww, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)];
}
// 割って知らせる（エンジンの側。オンラインの参加側は 'wglass' の知らせで同じ板を割る）
export function shatter(S, ww, b, ev, x, y, z) {
  const ks = breakPane(ww, b); if (!ks.length) return false;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, cz = (b.z0 + b.z1) / 2;
  if (ev) ev.push({ e: 'wglass', id: b.id, x: x ?? cx, y: y ?? cy, z: z ?? cz, cx, cy, cz, ks });
  return true;
}
// 点のまわり R の窓ガラスをまとめて割る（爆発・乗り越え）。y0..y1: 高さの範囲（なければ全部）
export function shatterNear(S, ww, x, y, z, R, ev, y0 = -1e9, y1 = 1e9) {
  if (!ww || !ww.war || !ww.cellBox) return 0;
  let n = 0;
  for (const b of nearBoxes(ww, x, z, R + 1)) {
    if (!b.alive || b.kind !== 'glass' || b.y1 < y0 || b.y0 > y1 || boxDist(b, x, y, z) > R) continue;
    if (shatter(S, ww, b, ev)) n++;
  }
  return n;
}
// 描く塊ごとの物の表（render.js の sortIn）を、変わった物だけ直す（全部を作り直すと、穴を開けるたびに数十 ms 止まる）
function fixItems(ww, gone, made, hid) {
  const C = ww._chunkItems; if (!C) return;
  const ck = (x, z) => Math.min(C.NZ - 1, Math.max(0, Math.floor(z / CH))) * C.NX + Math.min(C.NX - 1, Math.max(0, Math.floor(x / CH)));
  const drop = (L, o) => { const i = L.indexOf(o); if (i >= 0) L.splice(i, 1); };
  for (const b of gone) drop(C.it[ck((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)].boxes, b);
  for (const b of made) C.it[ck((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)].boxes.push(b);
  for (const d of hid) { let x = 0, z = 0; for (const p of d.pts) { x += p[0]; z += p[2]; } drop(C.it[ck(x / d.pts.length, z / d.pts.length)].decos, d); }
}
