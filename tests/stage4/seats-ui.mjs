// 作業26（0.1.162。2027-01-02 22:16 の指示）: 全車種・全席（48 席）の一人称を、向けられる範囲の全部の向き・席の交換・降車・再乗車・傾き・走行と衝突で確かめる
//  運転席 9 つは、全部の席に人を乗せて、車内・自分の体にめり込まないこと。ほかの 39 席は、0.1.161 で測った目の場所・向き・めり込み（tests/baselines/seats-0.1.161.json）と同じこと
//  めり込み: 実際の頂点が、画面の手前を切る面（8cm）と交わること（T25 と同じ計算）
import { readFileSync } from 'node:fs';
import { crosses } from '../t25-mesh.mjs';
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, INIT } from '../lib/browser.mjs';

export default async function () {
  const { check, attempt, done } = suite('28u', '全車種・全席の一人称（画面）'), BASE = JSON.parse(readFileSync(new URL('../baselines/seats-0.1.161.json', import.meta.url))), env = await launch();
  try {
    await attempt('全席', async () => {
      const { page, logs } = await openPage(env, 'dist/claude/preview.html', { w: 844, h: 390, mobile: true, touch: true, init: INIT });
      await waitTitle(page); await page.evaluate(() => { __app._seed = () => 7; __app.startWar({ wmode: 'conquest', size: 'small', team: 0 }); });
      await page.waitForSelector('#hud .hud-deploy.on .dps-go', { timeout: 240000 }); await page.evaluate('window.crosses=(' + crosses.toString() + ')');
      const list = await page.evaluate(async () => {
    const g = __app.game, { S, w, p } = g, V = await import('/src/war/vehicles.js'), M4 = await import('/src/render/math.js'), r = g.r, gl = r.gl; __app.freeze = true; await new Promise(q => setTimeout(q, 1200));
    for (const a of S.actors) if (a !== p) a.ai = null;
    g.dsel = 'hq'; const Q = S.m.respawn.find(q => q.id === p.id); if (Q) Q.at = S.t + 1; g.acts.push({ a: 'warDeploy', at: 'hq' }); for (let i = 0; i < 20 && !p.alive; i++) g.frame(1 / 30);
    g.dynLite = 0; g.acc = 0; g.time = 100; const C = new Map(), vm = new Float64Array(16), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, buf = new Uint8Array(W * H * 4);
    const mates = S.actors.filter(a => a !== p && a.team === p.team).slice(0, 8);
    const geo = (m, stride, key) => { if (!C.has(key)) { gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING)); const v = new Float32Array(gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) / 4), i = m.type === gl.UNSIGNED_INT ? new Uint32Array(m.n) : new Uint16Array(m.n); gl.getBufferSubData(gl.ARRAY_BUFFER, 0, v); gl.getBufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, i); gl.bindVertexArray(null); C.set(key, { v, i, n: v.length / stride, xyz: new Float64Array(v.length / stride * 3) }); } return C.get(key); };
    const look = () => { const c = g.cam, cp = Math.cos(c.pitch), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), sr = Math.sin(c.roll || 0); M4.m4lookAt(vm, c.x, c.y, c.z, c.x + sy * cp, c.y + Math.sin(c.pitch), c.z + cy * cp, -cy * sr, Math.cos(c.roll || 0), sy * sr); };
    const cut = (q, at, stride) => { const { v, i, xyz } = q; for (let j = 0, k = 0; k < xyz.length; j += stride, k += 3) { const [x, y, z] = at(v, j); for (let d = 0; d < 3; d++) xyz[k + d] = (d === 2 ? -1 : 1) * (vm[d] * x + vm[d + 4] * y + vm[d + 8] * z + vm[d + 12]); } const h = 0.08 * Math.tan(g.cam.fov / 2); return window.crosses(xyz, i, 0.08, h, h * innerWidth / innerHeight); };
    const near = (v) => { look(); const o = [], m = g.wv.mesh[v.type], L = g._vehLerp(v), drv = g.cam.drv || null, mat = Array.from(g.wv._mat(L)), T = (A) => (a, j) => [0, 1, 2].map(i => A[i] * a[j] + A[4 + i] * a[j + 1] + A[8 + i] * a[j + 2] + A[12 + i]);
      const opt = g.wv.opticId === v.id, cab = m.cabin && g.wv.cabinId === v.id, cock = drv && drv.peri ? m['cock' + (drv.alt || '')] : null;
      if (cock) { for (const k of ['back', 'front']) if (cut(geo(cock[k], 15, v.type + k), T(drv.M), 15)) o.push('車内'); } else if (cab) { if (cut(geo(m.cabin, 15, v.type + 'cabin'), T(mat), 15)) o.push('車内'); } else if (!opt) { const b = drv && m.own ? m.own : m.body; if (cut(geo(b, 15, v.type + (b === m.own ? 'own' : 'body')), T(mat), 15)) o.push('車体'); }
      const me = g.av.list.find(e => drv ? e.drv : e.a === p); if (me && me.matsV) { const B = me.matsV; if (cut(geo(g.av.people.get(me.L.key), 12, 'p' + me.L.key), (a, j) => { const h = a[j + 10] * 16; return [0, 1, 2].map(d => B[h + d] * a[j] + B[h + d + 4] * a[j + 1] + B[h + d + 8] * a[j + 2] + B[h + d + 12]); }, 12)) o.push('自分の体'); }
      return o; };
    window.Z = { g, S, w, p, V, r, gl, near, mates, W, H, buf,
      sit(type, seat, full) { for (const u of S.veh) u.seats = u.seats.map(() => null); S.veh = []; for (const a of [p, ...mates]) { a.veh = null; a.vHide = false; a.seatK = 0; a.mountW = null; } for (const a of S.actors) if (a !== p) { a.alive = false; a.dead = null; } g._setWorld && g._setWorld();
        const v = V.makeVehicle(S, type, p.team, 628, 700, -Math.PI / 2, w), n = V.VEH[type].seats.length; Object.assign(p, { x: v.x, y: v.y, z: v.z, alive: true, down: false, hp: 100, deployed: true, st: 0 }); if (!V.vehEnter(S, w, p, [], { id: v.id, seat, spawn: true })) throw Error(type + seat);
        if (full) { let k = 0; for (let i = 0; i < n; i++) if (i !== seat) { const a = mates[k++]; if (!a) break; Object.assign(a, { x: v.x, y: v.y, z: v.z, alive: true, down: false, dead: null, hp: 100, deployed: true, st: 0 }); V.vehEnter(S, w, a, [], { id: v.id, seat: i, spawn: true }); } }
        g._rideReset(); g._rideBlock = null; g.vehFP = true; g.psgFP = true; g.adsOn = false; g.shake = 0; g.app.settings.fpBody = true; g.app.settings.shakeK = 0; for (let i = 0; i < 12; i++) { p.spawnProt = 9; g.yaw = v.yaw + (V.VEH[type].seats[seat].yaw || 0); g.pitch = 0; g._lookAt = g.time; g.frame(1 / 30); } p.spawnProt = 0; return v; },
      at(v, yaw, pitch, draw = false, o = {}) { const rr = r.render, nul = () => {}, aim = () => { p.hp = 100; g.yaw = v.yaw + yaw; g.pitch = pitch; g._lookAt = g.time; if (V.seatView(S, p) === 'gun') { const TT = V.VEH[v.type].turret; v.tYaw = yaw; v.tPitch = Math.max(TT.pitch[0], Math.min(TT.pitch[1], pitch)); g._tv = null; } };
        // 実際のこまを進める（体の向き・目の場所も、首といっしょに動く）。傾きだけは、坂に置いた時の向きを車に与えて描く
        for (let k = 0; k < 4; k++) { aim(); r.render = draw && k === 3 && o.roll == null ? rr : nul; g.frame(1 / 30); }
        if (o.roll != null) for (let k = 0; k < 3; k++) { aim(); v.roll = o.roll; v.pitch = o.pit; g._savePrev(); g._alpha = 1; r.render = draw && k === 2 ? rr : nul; g._render(1 / 30, { hold: new Set() }); }
        r.render = rr; return g.cam; } };
    const L = []; for (const t of Object.keys(V.VEH)) V.VEH[t].seats.forEach((s, i) => L.push([t, i, s.nm, !!s.drive, !!s.open, V.VEH[t].seats.length])); return L;
  });
      const LK = [], RD = [];
      for (const [t, i, nm, drive] of list) LK.push({ k: t + '-' + i, nm, drive, ...await page.evaluate(([t, i]) => { const { g, V, p, S, near } = Z, v = Z.sit(t, i, true), view = V.seatView(S, p), o = { view, cams: [], bad: [], n: 0 };
      const seatYaw = V.VEH[t].seats[i].yaw || 0; for (let a = -180; a < 180; a += 20) for (const b of [-80, -55, -30, 0, 25, 50]) { const c = Z.at(v, seatYaw + a * Math.PI / 180, b * Math.PI / 180), l = V.toLocal(g._vehLerp(v), c.x, c.y, c.z, [0, 0, 0]); o.n++; o.cams.push([...l, c.yaw, c.pitch, c.roll || 0, c.fov].map(x => +x.toFixed(4))); const m = near(v); if (m.length) o.bad.push([a, b, m.join('+')]); }
      // 傾き
      o.tilt = []; for (const [r, q] of [[0.35, 0], [-0.35, 0.2], [0, 0.45], [0.2, -0.45]]) { const c = Z.at(v, seatYaw, -0.1, false, { roll: r, pit: q }), l = V.toLocal(g._vehLerp(v), c.x, c.y, c.z, [0, 0, 0]); o.tilt.push([...l, c.yaw, c.pitch, c.roll || 0].map(x => +x.toFixed(4))); const m = near(v); if (m.length) o.bad.push(['傾き', r, m.join('+')]); } v.roll = 0; v.pitch = 0;  Z.at(v, seatYaw, 0); o.own = !!g.cam.drv; o.hud = document.querySelector('#hud').classList.contains('drvveh'); return o; }, [t, i]) });
      const dr = LK.filter(r => r.drive), ot = LK.filter(r => !r.drive), txt = (L) => L.map(r => `${r.k} ${r.bad.length}`).join('・');
      check('車は 9 種・席は 48（運転席 9・ほか 39）。0.1.161 の記録と同じ席がそろっている', dr.length === 9 && ot.length === 39 && ot.every(r => BASE[r.k]) && Object.keys(BASE).length === 39, `${dr.length}・${ot.length}`);
      check('運転席: 全員が乗っていても、左右 18・上下 6 の向きと傾き 4 つの全部で、車内・自分の体にめり込まない', dr.every(r => r.n === 108 && !r.bad.length && r.own), txt(dr));
      const diff = (r) => Math.max(...r.cams.filter((_, j) => j % 9 === 0).map((c, j) => [c, BASE[r.k].cams[j]]).concat(r.tilt.map((c, j) => [c, BASE[r.k].tilt[j]])).flatMap(([a, b]) => a.map((x, j) => Math.abs(x - b[j]))));
      check('ほかの 39 席: 目の場所・向き・画角は、どの向きでも、車を傾けても、0.1.161 と同じ（2mm・0.002 ラジアン以内）。運転席の新しい車内と、薄くした HUD は使わない', ot.every(r => r.n === 108 && diff(r) <= 0.002 && !r.own && !r.hud), ot.map(r => `${r.k} ${diff(r).toFixed(4)}`).join('・'));
      const more = ot.map(r => [r.k, r.bad.map(b => b.join('/')).filter(b => !BASE[r.k].bad.includes(b)).length, r.bad.length, BASE[r.k].bad.length]);
      check('ほかの 39 席: めり込む向きは、0.1.161 より増えていない（前からある所は、直した扱いにしない）', more.every(q => !q[1]), more.filter(q => q[2] || q[3]).map(q => `${q[0]} ${q[3]}→${q[2]}`).join('・'));
      for (const [t, i, nm, drive] of list) RD.push({ k: t + '-' + i, drive, ...await page.evaluate(([t, i]) => { const { g, V, p, near, r } = Z, D = V.VEH[t], s = D.seats[i], o = {}, rr = r.render, nul = () => {}, loc = (v) => { const c = g.cam; return [...V.toLocal(g._vehLerp(v), c.x, c.y, c.z, [0, 0, 0]), c.yaw, c.pitch, c.roll || 0, c.fov].map(x => +x.toFixed(4)); };
      const go = (k) => { r.render = nul; for (let a = 0; a < k; a++) { p.hp = 100; g.frame(1 / 30); } r.render = rr; };
      let v;
      // 席の交換（空いている全部の席へ）・降車・また乗る
      v = Z.sit(t, i, false); const N = D.seats.length, eye = () => { const V0 = p.veh ? D.seats[p.veh.seat].yaw || 0 : 0; for (let a = 0; a < 20; a++) { g.yaw = v.yaw + V0; g.pitch = 0; g._lookAt = g.time; go(1); } return loc(v).slice(0, 3); }; go(3); const home = eye(), sw = []; for (let k = 0; k < N; k++) if (k !== i) { g._rideBlock = null; g.acts.push({ a: 'vehSeat', seat: k }); go(6); const a = p.veh?.seat === k, fp = k === 0 ? !!(g.cam.drv || !('drv' in (g.wv || {}))) : !g.cam.drv && !(g.av.self && g.av.self.drv); g.acts.push({ a: 'vehSeat', seat: i }); go(6); const e = eye(); sw.push([k, a && fp && p.veh?.seat === i && Math.hypot(...e.map((x, m) => x - home[m])) < 0.06, a, fp, p.veh?.seat, +Math.hypot(...e.map((x, m) => x - home[m])).toFixed(3)]); }
      o.swap = sw.filter(q => !q[1]); o.nswap = sw.length; g.yaw = v.yaw + (s.yaw || 0); g.acts.push({ a: 'vehOut' }); go(8); o.exit = !p.veh && !g.cam.drv && g.cam.y > v.y + 0.5 && !p.vHide; go(20); g._rideBlock = null; Object.assign(p, { down: false }); g.acts.push({ a: 'vehIn', id: v.id, seat: i, direct: true }); go(10); const e2 = p.veh ? eye() : [9, 9, 9]; o.again = p.veh?.seat === i && Math.hypot(...e2.map((x, m) => x - home[m])) < 0.06; o.home = home.map(x => +x.toFixed(3)); o.e2 = e2.map(x => +x.toFixed(3));
      // 走る・曲がる・坂と段差・壁や木への衝突（同じ道すじ。運転手は味方）
      v = Z.sit(t, i, true); g.app.settings.shakeK = 1; let tilt = 0, dv = 0, top = 0, last = 0, mx = [0, 0, 0], h2 = null; const tr = [], bad = []; const sy = s.yaw || 0; r.render = nul;
      const plan = [[60, 14, 0], [40, 14, 0.02], [70, 16, -0.016], [60, 18, 0.012], [40, -5, 0], [90, 16, 0.02], [90, 17, -0.01]]; let f = 0, hits = 0, ht = 0; for (const [n, sp, tn] of plan) for (let k = 0; k < n; k++, f++) { if (k < n * 0.75 && k % 12 === 0) v.spd = sp; v.yaw += tn; p.hp = 100; v.hp = v.hp0; g.yaw = v.yaw + sy + Math.sin(f * 0.05) * 1.3; g.pitch = Math.sin(f * 0.031) * 0.4 - 0.1; g._lookAt = g.time; const s0 = v.spd; g.frame(1 / 30); if (Math.abs(s0) - Math.abs(v.spd) > 3) { hits++; ht = 4; } if (!p.veh) { bad.push([f, '席を離れた']); break; } const c = loc(v); dv = Math.max(dv, Math.abs(v.spd - last)); last = v.spd; tilt = Math.max(tilt, Math.abs(v.roll), Math.abs(v.pitch)); top = Math.max(top, Math.abs(v.spd)); h2 = h2 || c; mx = mx.map((m, i) => Math.max(m, Math.abs(c[i] - h2[i]))); if (f % 15 === 0 || ht-- > 0) { tr.push(c); const m = near(v); if (m.length) bad.push([f, m.join('+')]); } }
      r.render = rr; g.app.settings.shakeK = 0; o.ride = { f, hits, bad, mx: mx.map(x => +x.toFixed(3)), tilt: Math.round(tilt * 57.3), dv: Math.round(dv * 30), top: Math.round(top * 3.6) }; return o;  }, [t, i]) });
      const bs = RD.filter(r => r.swap.length || !r.exit || !r.again); check('48 席の全部で、空いている全部の席への交換と戻り・降車・同じ席へのまた乗るの後も、目がその席に戻る', RD.length === 48 && !bs.length, bs.length ? bs.map(r => [r.k, r.swap, r.exit, r.again]) : `交換 ${RD.reduce((n, r) => n + r.nswap, 0)} 通り`);
      check('48 席の全部で、450 こま走って、曲がって、段差を越えて、壁や木にぶつかっても、めり込まず、席を離れない', RD.every(r => r.ride.f === 450 && r.ride.hits >= 3 && !r.ride.bad.length), `衝突 ${Math.min(...RD.map(r => r.ride.hits))}〜${Math.max(...RD.map(r => r.ride.hits))} 回・傾き ${Math.max(...RD.map(r => r.ride.tilt))}° まで・めり込み ${RD.filter(r => r.ride.bad.length).map(r => r.k + ' ' + JSON.stringify(r.ride.bad.slice(0, 2))).join('・') || 0}`);
      check('運転席: ぶつかっても、目は席の箱の中（左右 12・上下 9・前後 12cm まで）', RD.filter(r => r.drive).every(r => r.ride.mx[0] <= 0.125 && r.ride.mx[1] <= 0.095 && r.ride.mx[2] <= 0.125), RD.filter(r => r.drive).map(r => `${r.k} ${r.ride.mx.slice(0, 3).join('/')}`).join('・'));
      check('例外なし', !logs.some(l => l.startsWith('pageerror')), logs.filter(l => l.startsWith('pageerror')).slice(0, 3).join(' '));
    });
  } finally { await env.close(); }
  return done();
}
