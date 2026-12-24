// 作業9: 弾倉をまとめる動作の一人称の形。弾倉のある銃すべて × 弾倉の付属品で、手・銃・弾倉・移す弾が、画面の中のあるべき所にあるか（頂点を集めて調べる。GPU は使わない）
//   node tests/stage4.mjs 9v
import { suite } from './lib.mjs';
import { ActorView } from '../../src/render/actors.js';
import { ViewModel } from '../../src/render/viewmodel.js';
import { WV } from '../../src/render/build.js';
import { makeWeapon, magCap } from '../../src/engine/actor.js';
import { WEAPONS, attachOptions } from '../../src/engine/data/weapons.js';
import { CLASSES, classGuns, classSecs } from '../../src/war/classes.js';
import { startConsol } from '../../src/engine/weapon.js';

const OUT = 0.9, ROUND = 0.3, IN = 0.6, H2 = Math.tan(27 * Math.PI / 180), ASP = 844 / 390, NEAR = 0.01; // 一人称の銃の画角は縦 54°

// 描いた物を、カメラの座標（右・上・前）の頂点で集める
function rig() {
  let vao = null, model = null, out = []; const noop = () => {};
  const gl = { ARRAY_BUFFER: 'v', ELEMENT_ARRAY_BUFFER: 'i', createVertexArray: () => ({}), createBuffer: () => ({}), bindVertexArray: v => { vao = v; }, bindBuffer: noop, enableVertexAttribArray: noop, vertexAttribPointer: noop, uniform1f: noop, bufferData: (k, v) => { if (typeof v !== 'number') vao[k] = v; }, bufferSubData: (k, o, v) => { vm.armVAO[k] = v; }, uniformMatrix4fv: (k, t, v) => { if (k === 'model') model = v; },
    drawElements: () => { const { v, i } = vao, m = model, n = v.length / WV, p = new Float64Array(n * 3); for (let a = 0; a < n; a++) { const x = v[a * WV], y = v[a * WV + 1], z = v[a * WV + 2]; p[a * 3] = -(m[0] * x + m[4] * y + m[8] * z + m[12]); p[a * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; p[a * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; } const g = vm.gm || {}, name = vao === vm.armVAO ? 'arms' : ['body', 'mag', 'pump', 'flip', 'legs'].find(k => g[k] && g[k].vao === vao) || 'hand'; out.push({ name, p, i, v, m: Float64Array.from(m) }); } };
  const av = Object.assign(Object.create(ActorView.prototype), { gl, guns: new Map() }), vm = new ViewModel({ gl, hook: noop, _bindLight: noop, P: { world: { u: { uModel: 'model' } } }, ident: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, av);
  return { vm, frame: (a, dt) => { out = []; vm.update(a, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }, dt); vm.draw({}); return out; } };
}
// 画面の中で、近い面（1cm）を横切る三角形があるか（あると、手や銃に穴があいて見える）
function cuts(M) { const { p, i } = M, h = NEAR * H2, w = h * ASP; for (let t = 0; t < i.length; t += 3) { const q = [0, 1, 2].map(k => i[t + k] * 3), z = q.map(o => p[o + 2] - NEAR); if (z.every(v => v > 0) || z.every(v => v < 0)) continue; for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { if (z[a] * z[b] > 0) continue; const k = z[a] / (z[a] - z[b]), x = p[q[a]] + (p[q[b]] - p[q[a]]) * k, y = p[q[a] + 1] + (p[q[b] + 1] - p[q[a] + 1]) * k; if (Math.abs(x) < w && Math.abs(y) < h) return true; } } return false; }
const inView = (x, y, z) => z > NEAR && Math.abs(x / z) < H2 * ASP && Math.abs(y / z) < H2;
const share = (M) => { let n = 0; for (let k = 0; k < M.p.length; k += 3) if (inView(M.p[k], M.p[k + 1], M.p[k + 2])) n++; return n / (M.p.length / 3); };
const size = (id) => ({ '556': [0.057, 0.0048], '545': [0.057, 0.005], '762x39': [0.056, 0.0056], '762x51': [0.071, 0.006], '46': [0.0385, 0.004], '57': [0.0405, 0.004], '9mm': [0.0297, 0.005], '9x18': [0.025, 0.005], '45': [0.0325, 0.006], '50ae': [0.041, 0.0069], '12g': [0.06, 0.0102] })[WEAPONS[id].cal]; // 実物の弾の長さと太さ（m）

export default async function () {
  const { check, attempt, done } = suite('9v', '弾倉をまとめる動作の形');
  const guns = [...new Set(Object.keys(CLASSES).flatMap(c => [...classGuns(c), ...classSecs(c)]))].filter(id => makeWeapon({ id }).mags);
  await attempt('全部の銃', () => {
    const bad = { 形: [], 画面: [], 手: [], 弾: [], 銃: [], 腕: [], 続き: [] }, note = (k, t) => { if (bad[k].length < 60) bad[k].push(t); }; let frames = 0, rigs = 0, hi = -1;
    for (const id of guns) for (const mag of attachOptions(id).mag || ['std']) {
      const wi = makeWeapon({ id, mag }), cap = magCap(wi), slot = WEAPONS[id].cat === 'pistol' ? 1 : 0, nm = id + (mag === 'std' ? '' : '/' + mag), belt = id === 'm249', clip = id === 'sks', u1 = belt ? 5 : 1; rigs++;
      wi.mags = [cap, Math.max(2, Math.round(cap * 0.5)), Math.max(1, Math.round(cap * 0.3)), Math.max(1, Math.round(cap * 0.15))]; if (new Set(wi.mags).size < 4 && cap > 6) wi.mags = [cap, 4, 3, 2];
      const a = { alive: true, ground: true, ads: 0, st: 0, low: 0, spd: 0, stats: { sh: 0 }, id: 1, ws: { slot, st: 'ready', t: 0, so: 0 }, inv: { w: [], long: 'none', gear: [] } }; a.inv.w[slot] = wi; const { vm, frame } = rig(); for (let i = 0; i < 40; i++) frame(a, 1 / 30);
      if (!startConsol({ war: true }, a, null)) { note('形', nm + ' 始まらない'); continue; }
      const cs = a.ws.cs, T = a.ws.rd, n0 = cs.src[0][1], from = cs.src[0][0], to = cs.tg, base = wi.mags.slice(); let last = null, lastT = null;
      // 1/60 秒ごとに全部のこまを見る（弾は、押し込む時に自分で移す）
      for (let k = 1; k * (1 / 60) < T; k++) { const e = k / 60; a.ws.t = T - e; const q = (e - OUT) / ROUND, mv = e >= OUT && q < n0, u = mv ? q % 1 : -1; if (mv || q >= n0) { const d = Math.min(n0, mv ? Math.floor(q) + (u >= 0.75 ? 1 : 0) : n0), mvN = Math.min(d * u1, base[from]); wi.mags[from] = base[from] - mvN; wi.mags[to] = Math.min(cap, base[to] + mvN); }
        const D = frame(a, 1 / 60), by = (s) => D.filter(m => m.name === s), arms = by('arms')[0], hand = by('hand'), body = by('body')[0]; frames++;
        if (!arms || !body) { note('形', `${nm} ${e.toFixed(2)} 腕か銃がない`); break; }
        for (const m of D) { if (m.p.some(v => !Number.isFinite(v))) note('形', `${nm} ${e.toFixed(2)} ${m.name} 数でない`); if (cuts(m)) note('画面', `${nm} ${e.toFixed(2)} ${m.name} 近い面で切れる`); }
        // 続き: 手が 1 こまで飛ばない（右手は弾倉を替える間、ポーチへ下がるので、画面の中にある時だけ）
        const c = vm._cs, L = vm._csB ? [c.Tm, c.Sm].map(p => [-p[0], p[1], p[2]]) : null; if (L && last) for (let j = 0; j < 2; j++) { const d = Math.hypot(...L[j].map((v, w) => v - last[j][w])); if (d > 0.055 && inView(...L[j])) note('続き', `${nm} ${e.toFixed(2)} ${j ? '元' : '先'}の弾倉が ${(d * 1000).toFixed(0)}mm 動く`); } last = L; lastT = e; void lastT;
        if (!mv || q < 0.35) continue;
        // 移している間: 2 本の弾倉の口が画面の中・下の半分・2 本が重ならない。銃も画面に見える
        const [Tm, Sm] = L; if (hand.length !== 2) note('形', `${nm} ${e.toFixed(2)} 弾倉が ${hand.length}本`); if (!inView(...Tm) || !inView(...Sm)) note('画面', `${nm} ${e.toFixed(2)} 口が画面の外`); if (Tm[1] / Tm[2] > -0.05 || Tm[1] / Tm[2] < -0.75 * H2) note('画面', `${nm} 移す先の口の高さ ${(Tm[1] / Tm[2] / H2).toFixed(2)}`); if (share(body) < 0.25) note('銃', `${nm} 銃が画面に ${(share(body) * 100).toFixed(0)}%`);
        const top = Math.max(...hand.map(m => { let y = -9; for (let j = 0; j < m.p.length; j += 3) if (m.p[j + 2] > 0.05) y = Math.max(y, m.p[j + 1] / m.p[j + 2]); return y; })); hi = Math.max(hi, top / H2); if (top / H2 > 0.24) note('画面', `${nm} 弾倉の上の端 ${(50 + 50 * top / H2).toFixed(0)}%`);
        // 腕は届いている（手首が弾倉から離れない）: 手のひらは弾倉のすぐ向こう、親指はすぐ手前
        for (const [j, H] of [[1, c.hand[1]], [0, c.hand[0]]]) { if (!H.at) continue; const w = H.at, m = j ? Tm : belt ? null : Sm; if (!m) continue; const d = Math.hypot(-w[0] - m[0], w[1] - m[1], w[2] - m[2]); if (d > 0.26 || w[2] < m[2] - 0.12) note('手', `${nm} ${j ? '左' : '右'}手が口から ${(d * 100).toFixed(0)}cm`); }
        // 移している弾: 押し込む直前は先の口、出し始めは元の口のすぐそば。長さは実物の弾
        if (!belt && c.mvP) { const p = [-c.mvP[0], c.mvP[1], c.mvP[2]], dS = Math.hypot(...p.map((v, w) => v - Sm[w])), dT = Math.hypot(...p.map((v, w) => v - Tm[w])), [len] = size(id); if (!inView(...p)) note('弾', `${nm} ${e.toFixed(2)} 弾が画面の外`); if (u < 0.05 && dS > 0.02) note('弾', `${nm} 出し始めに元の口から ${(dS * 1000).toFixed(0)}mm`); if (u > 0.72 && u < 0.75 && dT > 0.02) note('弾', `${nm} 押し込む時に先の口から ${(dT * 1000).toFixed(0)}mm`); if (dS > 0.16 + len) note('弾', `${nm} 弾が ${(dS * 100).toFixed(0)}cm 離れる`); }
        if (!belt && u > 0.02 && u < 0.7 && !c.mvP) note('弾', `${nm} ${e.toFixed(2)} 移す弾が描かれていない`);
      }
      // やめた時: 0.35 秒で、手と銃が元の構えに戻る
      a.ws.st = 'ready'; a.ws.cs = null; for (let i = 0; i < 21; i++) frame(a, 1 / 60); if (vm._csB || vm._cs.on > 0) note('続き', `${nm} やめても戻らない`);
    }
    check(`弾倉のある銃 ${guns.length} 丁 × 弾倉の付属品（${rigs}通り・${frames}こま）: どのこまも、形が壊れない・手や銃が目の前で切れない`, rigs > 60 && !bad.形.length && !bad.画面.filter(t => /切れる/.test(t)).length, [...bad.形, ...bad.画面].slice(0, 5).join(' / '));
    check('移している間、2 本の弾倉の口は画面の中。移す先の口は画面の真ん中より下で、弾倉の上の端は画面の下から 62% まで（前が見える）', !bad.画面.length, bad.画面.slice(0, 5).join(' / ') || `いちばん高い所 ${(50 + 50 * hi).toFixed(0)}%`);
    check('移している間、銃も画面に見えている（銃の点の 1/4 以上）', !bad.銃.length, bad.銃.slice(0, 5).join(' / '));
    check('手は弾倉から離れない', !bad.手.length, bad.手.slice(0, 5).join(' / '));
    check('弾は 1 発ずつ見えて、元の弾倉の口から出て、先の弾倉の口に入る', !bad.弾.length, bad.弾.slice(0, 5).join(' / '));
    check('弾倉は 1 こまで飛ばない。やめると 0.35 秒で元の構えに戻る', !bad.続き.length, bad.続き.slice(0, 5).join(' / '));
  });
  await attempt('中身のない時', () => {
    // 試験や、移す弾倉の分からない相手の画面: 前の姿勢（銃を少し下げる）のまま。銃を持ち替えた時も壊れない
    const { vm, frame } = rig(), wi = makeWeapon({ id: 'm4a1' }), a = { alive: true, ground: true, ads: 0, st: 0, low: 0, spd: 0, stats: { sh: 0 }, id: 1, ws: { slot: 0, st: 'consol', t: 1, rd: 2 }, inv: { w: [wi, makeWeapon({ id: 'g17' })], long: 'none', gear: [] } }; for (let i = 0; i < 60; i++) frame(a, 1 / 60); const plain = !vm._csB && vm.drawK > 0.3 && vm.drawK < 0.4; a.ws.st = 'ready'; wi.mags = [18, 12, 30]; startConsol({ war: true }, a, null); for (let i = 0; i < 90; i++) { a.ws.t -= 1 / 60; frame(a, 1 / 60); } const on = !!vm._csB; a.ws.st = 'draw'; a.ws.t = 0.3; a.ws.slot = 1; a.ws.cs = null; let ok = true; for (let i = 0; i < 30; i++) ok = ok && frame(a, 1 / 60).every(m => m.p.every(Number.isFinite)); check('まとめる弾倉の分からない相手は前の姿勢のまま。途中で拳銃へ持ち替えても壊れない', plain && on && ok && !vm._csB, [plain, on, ok]);
    void IN;
  });
  return done();
}
