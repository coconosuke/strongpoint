// 作業6.9: 敵の本陣に入れない・本陣の乗り物を壊せない・湧いた直後に倒されない。
//   node tests/stage4.mjs 6.9
// 期待値は STAGE4-RESEARCH-6.9.md の「決めた形」と、本人の条件（12-24 11:25）から（実装の定数は読まない）
import { suite, sha } from './lib.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import { pvpDamage } from '../../src/engine/combat.js';
import { makeInventory } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt, los as warLos } from '../../src/war/world.js';
import { VEH, vehEnter, vehExit, vehFits, takeVeh } from '../../src/war/vehicles.js';
import { park } from '../lib/park.mjs';
import { rallyBusy } from '../../src/engine/modes/war.js';
import { callIn } from '../../src/war/callin.js';
import { command, outOfBase } from '../../src/war/ai.js';

const FOE = { medium: 130, large: 150 }, OWN = FOE, KEEP = 30, LIMIT = 10, PROT = 3, BUSY = 25, STILL = 60;
const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: a.pitch || 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
const D = (p, q) => Math.hypot(p.x - q[0], p.z - q[1]);

// 試合を 1 つ作り、全員を操作できるようにする（ボットの考えは止める）
function arena(size, o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed: 7, roster: [], per: 4, ...o }), { S, w } = G; park(G); step(G, {});
  S.actors.forEach((a, i) => { a.ai = null; a.pid = 100 + i; });
  const put = (a, x, z, yaw) => { Object.assign(a, { x, z, y: heightAt(w, x, z), vx: 0, vz: 0, vy: 0, air: false }); if (yaw != null) a.yaw = yaw; };
  const go = (n, inp = {}, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of S.actors) if (a.alive) { const q = inp[a.id]; I[a.id] = idle(a, (typeof q === 'function' ? q(i) : q) || {}); } for (const v of S.veh) v.idleT = 0; L.push(...step(G, I)); } return L; }; // 空の車が消える決まり（作業6.10）は、ここでは止める

  // 敵の本陣から r m（戦場の側へ、ang だけ回した向き）
  const from = (t, r, ang = 0) => { const h = S.m.hq[t], e = S.m.hq[1 - t], b = Math.atan2(e[0] - h[0], e[1] - h[1]) + ang; return [h[0] + Math.sin(b) * r, h[1] + Math.cos(b) * r]; };
  const cls = (a, c) => { a.warCls = c; a.warLo = classLoadout(c); a.inv = makeInventory(a.warLo); a.ws.slot = 0; a.ws.st = 'ready'; a.ws.gear = null; };
  const team = (t) => S.actors.filter(a => a.team === t);
  const heal = (a) => Object.assign(a, { hp: a.maxHp, bleed: 0, down: false, dbno: 0, stun: 0, supp: 0 });
  // 手に持つ・投げる・置く: 道具 id を持って引き金
  const use = (a, id, hold = {}) => { let L = go(1, { [a.id]: { ...hold, act: [{ a: 'gear', id }] } }, () => 0); for (let i = 0; i < 120 && !(a.ws.slot === 2 && a.ws.gear === id && a.ws.st === 'gear'); i++) L.push(...go(1, { [a.id]: hold })); L.push(...go(20, { [a.id]: (i) => ({ ...hold, fire: i < 6 }) })); L.push(...go(30, { [a.id]: hold })); return L; };
  return { G, S, w, m: S.m, put, go, from, cls, team, heal, use };
}
const board = (X, v, seats) => seats.map((a, i) => { if (a) { a.x = v.x; a.z = v.z; vehEnter(X.S, X.w, a, [], { id: v.id, spawn: true }); } return a && a.veh && a.veh.seat; });
const snap = (v) => JSON.stringify([v.hp, v.gl || 0, v.trk || 0, v.team, v.seats]);

export default async function () {
  const { check, attempt, done } = suite('6.9', '敵の本陣・本陣の乗り物・出撃した直後');

  await attempt('敵の本陣に入れない', () => {
    for (const size of ['medium', 'large']) for (const t of [0, 1]) {
      const X = arena(size), { S, put, go, from, team } = X, e = 1 - t, [a, b, c, d] = team(t), mine = team(e)[0], name = `${size === 'medium' ? 64 : 128}人・${t ? '東' : '西'}のチームが入る`;
      const T = {}; const stay = (r, q) => { const [x, z] = from(e, r, 0.3 * q); return [x, z]; };
      const P = [[a, stay(FOE[size] - 1, 0)], [b, stay(FOE[size] + 1, 1)], [c, stay(40, 2)]];
      let ev = []; const hold = () => { for (const [q, [x, z]] of P) if (q.alive) put(q, x, z); };
      // d は 9 秒で出て、1 秒後にまた入る（数え直し）
      for (let i = 0; i < 60 * 22; i++) { hold(); if (d.alive) { const s = i / 60, [x, z] = stay(s < 9 || s >= 10 ? FOE[size] - 5 : FOE[size] + 5, 3); put(d, x, z); } for (const e2 of go(1)) if (e2.e === 'kill') T[e2.id] = [(i + 1) / 60, e2.kind, e2.part]; }
      const near = (v, s) => v && Math.abs(v[0] - s) < 0.12 && v[1] === 'oob' && v[2] === 'base';
      check(`${name}: 本陣から ${FOE[size]}m の中に ${LIMIT} 秒いると死ぬ。線の外なら死なない。出れば数え直す`, near(T[a.id], LIMIT) && !T[b.id] && near(T[c.id], LIMIT) && near(T[d.id], LIMIT * 2), `中(${FOE[size] - 1}m) ${T[a.id]}・外(${FOE[size] + 1}m) ${b.alive ? '生きている' : T[b.id]}・奥(40m) ${T[c.id]}・出入り ${T[d.id]}`);
      check(`${name}: 自分の本陣にいる人は、死なない`, mine.alive && D(mine, S.m.hq[e]) < 40);
    }
  });

  await attempt('敵の本陣の中では攻撃できない', () => {
    // 同じ操作を、本陣から 40m（中）・線の 5m 外・仕掛けを置けない帯の 5m 外で行い、起きた出来事を比べる（いちばん外では全部できることを確かめる）
    const seen = (r) => {
      const X = arena('medium'), { S, w, m, put, go, from, cls, team, heal, use } = X, a = team(0)[0], mate = team(0)[1], foe = team(1)[0], out = {};
      for (const b of S.actors) if (b !== a && b !== foe && b !== mate) { b.alive = false; b.dead = true; }
      m.sqp = { ['0:' + a.squad]: 9999 };
      const [x, z] = from(1, r), keep = () => { put(a, x, z); a.oob = 0; heal(a); put(foe, ...from(1, 20, 2.5)); }, yaw = Math.atan2(m.hq[1][0] - x, m.hq[1][1] - z) + 1.2;
      const run = (n, inp) => { const L = []; for (let i = 0; i < n; i++) { keep(); L.push(...go(1, { [a.id]: { yaw, ...(typeof inp === 'function' ? inp(i) : inp) } })); } return L; };
      const gear = (id) => { let L = run(1, { act: [{ a: 'gear', id }] }); for (let i = 0; i < 150 && !(a.ws.slot === 2 && a.ws.gear === id && a.ws.st === 'gear'); i++) L = L.concat(run(1, {})); return L.concat(run(20, (i) => ({ fire: i < 6 })), run(40, {})); };
      const has = (L, f) => L.some(f);
      cls(a, 'assault'); run(30, {}); out['銃'] = has(run(20, { fire: true }), e => e.e === 'shot' && e.id === a.id);
      out['近接'] = has(run(30, (i) => ({ act: i ? null : [{ a: 'melee' }] })), e => e.e === 'melee'); run(60, {});
      out['手榴弾'] = has(gear('frag'), e => e.e === 'throw' && e.type === 'frag'); run(60, {});
      out['C4を投げる'] = has(gear('c4'), e => e.e === 'c4' && e.k === 'throw');
      { S.nades.push({ id: S.nextItem++, type: 'c4', x, y: heightAt(w, x, z), z: z + 3, vx: 0, vy: 0, vz: 0, t: 0, fuse: 1e9, by: a.id, team: 0, rest: true, stuck: true, sticky: true }); out['C4の起爆'] = has(run(10, (i) => ({ act: i === 2 ? [{ a: 'c4det' }] : null })), e => e.e === 'c4' && e.k === 'det'); S.nades.length = 0; run(30, {}); }
      out['大ハンマー'] = has(gear('hammer'), e => e.e === 'swing');
      cls(a, 'engineer'); run(60, {}); out['対戦車地雷'] = has(gear('atmine'), e => e.e === 'mine' && e.k === 'place'); (S.mines || []).length = 0;
      { run(1, { act: [{ a: 'long' }] }); run(150, {}); out['RPG'] = has(run(30, (i) => ({ ads: true, fire: i > 20 })), e => e.e === 'launch'); S.nades.length = 0; S.blasts.length = 0; }
      cls(a, 'recon'); run(30, {}); { const back = Math.atan2(x - m.hq[1][0], z - m.hq[1][1]); out['爆撃の要請'] = [0.01, 0, -0.01, -0.02, -0.03, -0.05].some(pitch => { m.bombCd = [0, 0]; m.sqp['0:' + a.squad] = 9999; run(2, { yaw: back, pitch }); return has(run(2, (i) => ({ yaw: back, pitch, act: i ? null : [{ a: 'callin', k: 'bomb' }] })), e => e.e === 'callin' && e.k === 'call'); }); }
      out['ビーコン'] = has(run(5, (i) => ({ act: i ? null : [{ a: 'rally' }] })), e => e.e === 'rally' && e.k === 'place'); S.rallies = [];
      { m.sqp['0:' + a.squad] = 9999; out['土のう'] = has(run(5, (i) => ({ yaw: yaw + 0.8, act: i ? null : [{ a: 'callin', k: 'sandbag' }] })), e => e.e === 'callin' && e.k === 'build'); }
      { const v = S.veh.find(q => q.team === 1 && q.type === 'tigr'), x0 = v.x, z0 = v.z; v.prot = 0; v.x = x + 1.6; v.z = z; v.y = heightAt(w, v.x, v.z); out['敵の車を奪う'] = has(run(3, (i) => ({ act: i ? null : [{ a: 'vehIn', id: v.id }] })), e => e.e === 'vehCapture' || e.e === 'vehIn' && e.id === a.id) || !!a.veh; if (a.veh) vehExit(S, w, a, []); v.x = x0; v.z = z0; }
      { const v = S.veh.find(q => q.type === 'm1'); board(X, v, [mate, a]); const L = []; for (let i = 0; i < 40; i++) { v.x = x; v.z = z; v.y = heightAt(w, x, z); v.spd = 0; a.oob = mate.oob = 0; L.push(...go(1, { [a.id]: { yaw: v.yaw, fire: i > 4 } })); } out['戦車の砲'] = has(L, e => e.e === 'shot' && e.main); vehExit(S, w, a, []); vehExit(S, w, mate, []); }
      return out;
    };
    const out = seen(FOE.medium + KEEP + 5), ring = seen(FOE.medium + 5), inn = seen(40), K = Object.keys(out), TRAP = ['C4を投げる', 'C4の起爆', '対戦車地雷', 'ビーコン', '土のう'];
    check('離れた所では全部できる（調べ方が正しいことの確かめ）', K.every(k => out[k]), K.filter(k => !out[k]).join('・') || K.join('・'));
    check('線の中では、どれもできない', K.every(k => !inn[k]), K.filter(k => inn[k]).join('・') || `${K.length} 種類すべて不可`);
    check(`線の外でも、${KEEP}m までは仕掛け（${TRAP.join('・')}）だけができない`, K.every(k => ring[k] === !TRAP.includes(k)), JSON.stringify(ring));
    // 包帯・持ち替え・降りるはできる（引き金を使う物は、手当ての道具も含めて使えない）
    const X = arena('medium'), { S, w, put, go, from, team } = X, a = team(0)[0], [x, z] = from(1, 60); X.cls(a, 'assault'); const keep = () => { put(a, x, z); a.oob = 0; }; go(60, {}, keep); a.hp = 50; a.bleed = 1; go(300, { [a.id]: (i) => ({ act: i ? null : [{ a: 'gear', id: 'bandage' }] }) }, keep); const hp = a.hp, bl = a.bleed; go(80, { [a.id]: (i) => ({ act: i ? null : [{ a: 'switch', slot: 1 }] }) }, keep);
    check('線の中でも、包帯を巻く・持ち替えるはできる', hp > 50 && bl === 0 && a.ws.slot === 1, `体力 50 → ${hp.toFixed(0)}・手の銃 ${a.ws.slot}`);
    const v = S.veh.find(q => q.team === 0 && q.type === 'humvee'); board(X, v, [a]); go(5, { [a.id]: {} }, () => { v.x = x; v.z = z; }); go(2, { [a.id]: (i) => ({ act: i ? null : [{ a: 'vehOut' }] }) }, () => { v.x = x; v.z = z; v.spd = 0; }); check('線の中でも、車から降りられる', !a.veh);
  });

  await attempt('本陣の乗り物', () => {
    const reached = {}, bad = [], ctl = {}; let cars = 0, gone = 0;
    for (const size of ['medium', 'large']) for (const t of [0, 1]) {
      const X = arena(size), { G, S, w, m, put, go, from, cls, team, heal } = X, own = 1 - t, [g, drv] = team(t);
      for (const b of S.actors) if (b !== g && b !== drv) { b.alive = false; b.dead = true; }
      m.respawn.length = 0;
      const list = S.veh.filter(q => q.team === own), park = list.map(v => [v, v.x, v.z]); cars += list.length;
      const tank = S.veh.find(q => q.team === t && VEH[q.type].tank), apc = S.veh.find(q => q.team === t && VEH[q.type].apc);
      if (!list.every(v => v.prot)) bad.push(`${size}${t}: 始めから守られていない車`);
      for (const v of list) {
        // 線の外で、その車が見える所（本陣から FOE+3 〜 FOE+90m）。見えなければ、車の高さで狙う所だけ借りて撃つ
        let spot = null, bd = 1e9; for (let r = FOE[size] + 3; r < FOE[size] + 70; r += 4) for (let q = -31; q <= 31; q++) { const [x, z] = from(own, r, q * 0.1), y = heightAt(w, x, z); if (x < m.rect[0] || x > m.rect[2] || z < m.rect[1] || z > m.rect[3] || w.waterAt(x, z)) continue; const d = Math.hypot(v.x - x, v.z - z); if (d < bd && warLos(w, x, y + 1.5, z, v.x, v.y + 0.9, v.z) && warLos(w, x, y + 2.2, z, v.x, v.y + 0.9, v.z)) { bd = d; spot = [x, z]; } }
        const s0 = snap(v), hit = (k, L) => { if (L.some(e => e.e === 'prot' && e.v === v.id)) (reached[k] = reached[k] || new Set()).add(size + v.type); };
        if (spot) {
          const [x, z] = spot, dist = Math.hypot(v.x - x, v.z - z), aim = Math.atan2(v.x - x, v.z - z);
          for (const [c, k] of [['assault', '小銃'], ['recon', '狙撃銃']]) { cls(g, c); put(g, x, z, aim); go(40); const L = []; for (let i = 0; i < 260; i++) { heal(g); L.push(...go(1, { [g.id]: { yaw: aim, pitch: Math.atan2(v.y + 0.9 - g.y - 1.55, dist) + Math.floor(i / 65) * 0.0015, fire: i % 65 > 40 && i % 65 < 44, ads: true } }, () => put(g, x, z))); } hit(k, L); }
          { cls(g, 'engineer'); g.inv.rpg = { in: 1, n: 12, n0: 12 }; put(g, x, z, aim); go(40); go(1, { [g.id]: { act: [{ a: 'long' }] } }); go(160); const L = []; for (let i = 0; i < 1500; i++) { const n = Math.floor(i / 280); heal(g); L.push(...go(1, { [g.id]: { yaw: aim, pitch: Math.atan2(v.y + 1.1 - g.y - 1.5, dist) + 0.004 + n * 0.004, fire: i % 280 > 200 && i % 280 < 206, ads: true } }, () => put(g, x, z))); } hit('RPG', L); }
          for (const [u, k] of [[tank, '戦車'], [apc, '装甲車']]) { board(X, u, [drv, g]); const L = [], y = heightAt(w, x, z), gun = u === tank ? g : drv; // 装甲車は運転する人が撃つ
            u.gunMode = u === tank ? 'ap' : u.gunMode; for (let i = 0; i < (u === tank ? 1500 : 420); i++) { Object.assign(u, { x, z, y, spd: 0, lat: 0, yaw: aim, pitch: 0, roll: 0 }); heal(g); heal(drv); g.oob = drv.oob = 0; const n = Math.floor(i / (u === tank ? 330 : 70)); L.push(...go(1, { [gun.id]: { yaw: aim, pitch: Math.atan2(v.y + 0.9 - y - 2.1, dist) + (n % 6) * 0.002 - 0.002, fire: i > 60 && (u !== tank || i % 20 < 10), act: u === tank && i === 760 ? [{ a: 'vehAmmo' }] : null } })); } hit(k, L); vehExit(S, w, g, []); vehExit(S, w, drv, []); u.x = m.hq[t][0]; u.z = m.hq[t][1] + 40; }
        }
        // 届いてしまった場合: 車のすぐ横・真下で、爆発を 1 つずつ（投げた物・C4・地雷・爆弾・落ちてきた飛行機・戦車の榴弾）
        for (const [kind, o] of [['frag', { r: 8, dmg: 150 }], ['c4', { r: 7, dmg: 500 }], ['rpg', { r: 7, dmg: 420 }], ['atmine', { r: 5, dmg: 400, under: v.id }], ['mine', { r: 5, dmg: 150 }], ['bomb', { r: 16, dmg: 600, vr: 12 }], ['crash', { r: 14, dmg: 260, vr: 6 }], ['veh', { r: 7, dmg: 110 }], ['he', { r: 6, dmg: 300, vr: 5 }]]) { S.blasts.push({ x: v.x + VEH[v.type].W / 2, y: v.y + 0.4, z: v.z, fall: 1, by: g.id, t: 0, kind, ...o }); go(3); }
        // 本物の C4: 車の横に持ち込まれても残らず、線の外から起爆できない
        { cls(g, 'assault'); put(g, ...from(own, FOE[size] + 4)); S.nades.push({ id: S.nextItem++, type: 'c4', x: v.x + 1.6, y: v.y + 0.1, z: v.z, vx: 0, vy: 0, vz: 0, t: 0, fuse: 1e9, by: g.id, team: t, rest: true, stuck: true, sticky: true }); const L = go(2); gone += S.nades.length === 0 && L.some(e => e.e === 'c4' && e.k === 'gone' && e.why === 'base') ? 1 : 0; S.nades.length = 0; }
        if (snap(v) !== s0 || v.dead || D(v, [park.find(p => p[0] === v)[1], park.find(p => p[0] === v)[2]]) > 0.05) bad.push(`${size} ${v.type}: ${s0} → ${snap(v)}`);
        // 同じ攻撃は、守られていなければ効く
        { const v2 = JSON.parse(snap(v)); v.prot = 0; S.blasts.push({ x: v.x + VEH[v.type].W / 2, y: v.y + 0.4, z: v.z, fall: 1, by: g.id, t: 0, kind: 'c4', r: 7, dmg: 500 }); go(3); ctl[v.type] = v.hp < v2[0]; v.dead = false; v.hp = v2[0]; v.prot = 1; if (!S.veh.includes(v)) S.veh.push(v); }
      }
    }
    const N = Object.fromEntries(Object.entries(reached).map(([k, s]) => [k, s.size]));
    check(`本陣に置いた車（両方のチーム・64人と128人の ${cars} 台）は、線の外からの射撃・ロケット・砲・C4・地雷・爆弾・落ちてきた飛行機で、体力も窓も足回りも変わらない`, !bad.length, bad.slice(0, 3).join(' / ') || `実際に撃って届いた車の種類 ${JSON.stringify(N)}`);
    check('調べ方の確かめ: 小銃・狙撃銃・RPG・戦車・装甲車は、どれも本陣の車に届いている。守られていなければ、C4 で傷つく', ['小銃', '狙撃銃', 'RPG', '戦車', '装甲車'].every(k => N[k] > 0) && Object.values(ctl).every(Boolean), JSON.stringify(ctl));
    check('車の横に持ち込まれた C4 は、残らずに消える（起爆できない）', gone === cars, `${gone}/${cars}`);
    // 保護を切った試合（rules.guard: false）では、同じ車が、同じ撃ち方・同じ C4 で傷つく
    { const X = arena('medium', { rules: { guard: false } }), { S, w, put, go, from, cls, team } = X, g = team(0)[0], v = S.veh.find(q => q.type === 'tigr'); for (const b of S.actors) if (b !== g) { b.alive = false; b.dead = true; } S.m.respawn.length = 0; const h0 = v.hp, no = !v.prot;
      cls(g, 'assault'); put(g, v.x + 7, v.z + 7); S.nades.push({ id: S.nextItem++, type: 'c4', x: v.x + 1.6, y: v.y + 0.1, z: v.z, vx: 0, vy: 0, vz: 0, t: 0, fuse: 1e9, by: g.id, team: 0, rest: true, stuck: true, sticky: true }); go(1, { [g.id]: { act: [{ a: 'gear', id: 'c4' }] } }); go(90); go(12, { [g.id]: (i) => ({ act: i ? null : [{ a: 'c4det' }] }) }); const c4 = h0 - v.hp; v.hp = h0;
      const aim = Math.atan2(v.x - g.x, v.z - g.z); go(90, { [g.id]: (i) => ({ yaw: aim, act: i ? null : [{ a: 'switch', slot: 0 }] }) }); go(90, { [g.id]: { yaw: aim, pitch: -0.05, fire: true } }, () => put(g, v.x + 7, v.z + 7, aim)); const gun = h0 - v.hp; check('保護を切った試合では、同じ車が C4 でも小銃でも傷つき、敵の本陣の中でも撃てる', no && c4 > 200 && gun > 0 && !(g.oob > 0), `C4 ${c4 | 0}・小銃 ${gun.toFixed(0)}`); }
  });

  await attempt('突っ込む・奪う', () => {
    const X = arena('medium'), { S, w, m, put, go, from, cls, team } = X, [d1, g1] = team(0), F = team(1);
    const car = S.veh.find(v => v.type === 'tigr'), tank = S.veh.find(v => v.type === 'm1'); for (const b of S.actors) if (b !== d1 && !F.includes(b)) { b.alive = false; b.dead = true; }
    // 全速の戦車で、置いてある車へ
    board(X, tank, [d1]); const s0 = snap(car), x0 = car.x, z0 = car.z, dx = Math.sin(car.yaw), dz = Math.cos(car.yaw); Object.assign(tank, { x: x0 + dx * 30, z: z0 + dz * 30, yaw: car.yaw + Math.PI, spd: 14 }); let L = go(60 * 8, { [d1.id]: { mz: 1, yaw: tank.yaw } }), near = Math.hypot(tank.x - x0, tank.z - z0);
    check('敵の戦車が全速でぶつかっても、本陣の車は動かず、傷つかない', snap(car) === s0 && Math.hypot(car.x - x0, car.z - z0) < 0.05 && L.some(e => e.e === 'vehHit') && near < 12, `ずれ ${Math.hypot(car.x - x0, car.z - z0).toFixed(2)}m・戦車は車から ${near.toFixed(1)}m`);
    // 守られた車でぶつけに行く: 本陣の中（入り込んだ敵の車）では、どちらも傷つかず、保護も終わらない。線を出てからぶつけると、保護は終わっていて、両方が傷つく
    { const Y = arena('medium'), s = Y.S, [own] = Y.team(1), v = s.veh.find(q => q.type === 'btr82'), u = s.veh.find(q => q.type === 'lav25'); for (const b of s.actors) if (b !== own) { b.alive = false; b.dead = true; } s.m.respawn.length = 0; board(Y, v, [own]); const ram = (r, back) => { // 道の途中で物に当たらず、相手の車まで届く向きを探して、そこで見る
        for (let k = 0; k < 60; k++) { const g = (k % 2 ? -1 : 1) * (k >> 1) * 0.05, [x, z] = Y.from(1, r, g), dir = Math.atan2(x - s.m.hq[1][0], z - s.m.hq[1][1]), sx = x - Math.sin(dir) * back, sz = z - Math.cos(dir) * back; if (Y.w.waterAt(x, z) || Y.w.waterAt(sx, sz) || !vehFits({ ...s, veh: [] }, Y.w, 'btr82', sx, sz, dir, { people: false }) || !vehFits({ ...s, veh: [] }, Y.w, 'lav25', x, z, dir + Math.PI / 2, { people: false })) continue;
          Object.assign(own, { spawnProt: PROT, hqProt: 1, hp: 100 }); Object.assign(u, { x, z, y: heightAt(Y.w, x, z), spd: 0, lat: 0, spin: 0, yaw: dir + Math.PI / 2, prot: 0, hp: u.hp0 }); Object.assign(v, { x: sx, z: sz, y: heightAt(Y.w, sx, sz), spd: 13, lat: 0, spin: 0, yaw: dir, prot: 1, hp: v.hp0 });
          let near = 99; for (let n = 0; n < 70; n++) { Y.go(1, { [own.id]: { mz: 1, yaw: dir } }); near = Math.min(near, Math.hypot(u.x - v.x, u.z - v.z)); } if (near < 6.2) return [true, v.prot, own.spawnProt > 0, v.hp < v.hp0, u.hp < u.hp0, +g.toFixed(2)]; }
        return [false]; };
      const o = ram(FOE.medium + 9, 14), i = ram(FOE.medium - 30, 9); check('守られた車は、本陣に入り込んだ敵の車へぶつけても、どちらも傷つかない（守られたまま攻撃できない）。線を出てぶつけると、保護は終わっていて両方が傷つく', o[0] && !o[1] && !o[2] && o[3] && o[4] && i[0] && i[1] === 1 && i[2] && !i[3] && !i[4], JSON.stringify([o, i])); }
    // 本陣にいる人をはねない（守られている人も、戻ってきて守られていない人も）
    const [p, q] = F; q.hqProt = 0; q.spawnProt = 0; let hurt = 0; for (const [a] of [[p], [q]]) { for (const sp of [10, 16]) { Object.assign(a, { hp: 100, down: false, alive: true, runT: null }); put(a, ...from(1, 60)); Object.assign(tank, { x: a.x - 6, z: a.z, y: heightAt(w, a.x - 6, a.z), yaw: Math.PI / 2, spd: sp, lat: 0 }); d1.oob = 0; go(50, { [d1.id]: { mz: 1, yaw: tank.yaw } }); if (a.hp < 100 || !a.alive) hurt++; } }
    check('敵の本陣に入った車は、人をはねても傷つけない', hurt === 0, `傷ついた ${hurt}/4`);
    // 奪う: 線のすぐ外に立つ敵の手が届く所にあっても、守られている車（区域から出ていない車）は奪えない
    vehExit(S, w, d1, []); d1.oob = 0; let on = null; for (let q = -10; q <= 10 && !on; q++) { const [cx, cz] = from(1, FOE.medium - 2.2, q * 0.12), [px, pz] = from(1, FOE.medium + 0.6, q * 0.12), dir = Math.atan2(cx - m.hq[1][0], cz - m.hq[1][1]) + Math.PI / 2; if (w.waterAt(cx, cz) || !vehFits({ ...S, veh: [] }, w, 'tigr', cx, cz, dir, { people: false })) continue; Object.assign(car, { x: cx, z: cz, y: heightAt(w, cx, cz), yaw: dir, spd: 0 }); on = [px, pz]; }
    const hold = () => { if (!d1.veh) put(d1, ...on); }; go(2, {}, hold); const kept = car.prot; go(3, { [d1.id]: { act: [{ a: 'vehIn', id: car.id }] } }, hold); const no = !d1.veh; car.prot = 0; go(3, { [d1.id]: { act: [{ a: 'vehIn', id: car.id }] } }, hold);
    check('区域を出ていない車は、線の外から手が届いても、敵に奪われない。保護が終わった車は奪える', !!on && kept === 1 && no && !!d1.veh, `保護 ${kept}・奪えた ${!no} → ${!!d1.veh}`);
    if (d1.veh) vehExit(S, w, d1, []);
  });

  await attempt('爆撃', () => {
    const row = [];
    for (const size of ['medium', 'large']) for (const t of [0, 1]) {
      const X = arena(size), { S, w, m, from, team } = X, a = team(t)[0], call = (r) => { m.bombCd = [0, 0]; m.sqp = { [t + ':' + a.squad]: 99999 }; const [x, z] = from(1 - t, r), L = []; callIn(S, w, a, 'bomb', [x, heightAt(w, x, z), z], L); const e = L.find(q => q.e === 'callin'); return e && (e.k === 'no' ? e.why : e.k); };
      row.push([size, t, call(0), call(FOE[size] + KEEP - 1), call(FOE[size] + KEEP + 1)]);
    }
    check(`爆撃は、敵の本陣の区域とその外 ${KEEP}m までは選べない`, row.every(r => r[2] === 'base' && r[3] === 'base' && r[4] === 'call'), JSON.stringify(row));
    // 人が照準で狙った時も同じ（線の外から、本陣の側と反対の側を順に見る）
    const X = arena('medium'), { S, m, put, go, from, team } = X, a = team(0)[0], got = { base: 0, call: 0 }, wrong = []; for (let q = -12; q <= 12; q++) { const [x, z] = from(1, FOE.medium + 40, q * 0.1), to = Math.atan2(m.hq[1][0] - x, m.hq[1][1] - z); for (const yaw of [to, to + Math.PI]) for (const pitch of [0, -0.02, -0.05, -0.12]) { m.bombCd = [0, 0]; m.sqp = { ['0:' + a.squad]: 99999 }; put(a, x, z, yaw); a.pitch = pitch; const e = go(1, { [a.id]: { yaw, pitch, act: [{ a: 'callin', k: 'bomb' }] } }, () => put(a, x, z, yaw)).find(e => e.e === 'callin'); if (!e) continue; const k = e.k === 'no' ? e.why : e.k; if (k in got) got[k]++; if (k === 'call' && D(e, m.hq[1]) < FOE.medium + KEEP) wrong.push(D(e, m.hq[1]).toFixed(0)); } }
    check('人が照準で狙っても、敵の本陣の区域には呼べない', got.base > 5 && got.call > 5 && !wrong.length, `断られた ${got.base}・呼べた ${got.call}・線の中へ呼べた ${wrong.length}`);
  });

  await attempt('本陣の人の保護', () => {
    for (const size of ['medium', 'large']) {
      const X = arena(size), { S, m, put, go, from, cls, team, heal } = X, [a, b, c] = team(0), foe = team(1)[0]; const hit = (q, n = 1) => { const h = q.hp; const ev = []; for (let i = 0; i < n; i++) pvpDamage(S, q, 5, foe, 'chest', 0, 1, ev, 'bullet'); const d = h - q.hp; heal(q); return d > 0; };
      const at = (q, r) => put(q, ...from(0, r));
      at(a, 10); go(60 * 60, {}, () => at(a, 10)); const minute = !hit(a);
      let last = 0, end = null; for (let r = 10; r < OWN[size] + 20 && end == null; r += 0.5) { at(a, r); go(1); if (hit(a)) end = r; else last = r; }
      check(`${size}: 本陣で出た人は、1 分たっても守られ、本陣から ${OWN[size]}m で終わる`, minute && Math.abs(end - OWN[size]) <= 0.5, `終わった所 ${end}m`);
      at(a, 10); go(120, {}, () => at(a, 10)); check(`${size}: 一度出た人が本陣に戻っても、保護は戻らない`, hit(a));
      // 守られている間は撃てない。押しても保護は終わらず、区域を出れば撃てる（その時にはもう守られていない）
      cls(b, 'assault'); at(b, 20); go(90, {}, () => at(b, 20)); const L = go(120, { [b.id]: (i) => ({ fire: i % 40 < 20 }) }, () => at(b, 20)), p0 = !hit(b), b0 = b.inv.w[0].in ?? null; at(b, OWN[size] + 6); go(2, {}, () => at(b, OWN[size] + 6)); const out = go(20, { [b.id]: { fire: true } }, () => at(b, OWN[size] + 6)), h = hit(b); go(30, {}, () => at(b, 20)); const back = go(20, { [b.id]: { fire: true } }, () => at(b, 20));
      check(`${size}: 本陣で守られている間も撃てる。撃つと保護が終わる。区域を出た人・戻った人も撃てて、もう守られていない`, L.some(e => e.e === 'shot' && e.id === b.id) && !p0 && out.some(e => e.e === 'shot' && e.id === b.id) && h && back.some(e => e.e === 'shot' && e.id === b.id) && hit(b), `本陣で撃った弾 ${L.filter(e => e.e === 'shot' && e.id === b.id).length}`);
      at(c, 20); go(30, {}, () => at(c, 20)); check(`${size}: 同じ本陣の、ほかの人の保護は続く`, !hit(c));
    }
  });

  await attempt('攻撃とそうでない行動', () => {
   for (const home of [false, true]) { // false: 拠点などで出た直後の 3 秒　true: 本陣の保護
    const X = arena('medium'), { S, w, m, put, go, from, cls, team, heal, use } = X, [a, mate] = team(0), foe = team(1)[0], P = () => Object.assign(a, { spawnProt: PROT, hqProt: home ? 1 : 0, alive: true, down: false }), [x, z] = home ? from(0, 30) : (() => { for (let q = 0; q < 60; q++) { const p = from(0, OWN.medium + 40, (q % 2 ? -1 : 1) * (q >> 1) * 0.05); if (!w.waterAt(p[0], p[1]) && vehFits({ ...S, veh: [] }, w, 'm1', p[0], p[1], 0, { people: false })) return p; } })(), keep = () => put(a, x, z), out = { ends: {}, keeps: {} };
    const run = (n, inp) => { const L = []; for (let i = 0; i < n; i++) { keep(); L.push(...go(1, { [a.id]: typeof inp === 'function' ? inp(i) : inp })); } return L; }, gear = (id) => { run(1, { act: [{ a: 'gear', id }] }); run(110, {}); P(); return run(60, (i) => ({ fire: i < 8 })); }; m.sqp = { ['0:' + a.squad]: 99999 };
    const T = (g, k, f, did) => { P(); const L = f(); out[g][k] = [a.spawnProt > 0, did ? did(L) : true]; run(90, {}); S.nades.length = 0; S.blasts.length = 0; heal(a); };
    cls(a, 'assault'); run(60, {});
    T('ends', '小銃', () => run(5, { fire: true }), L => L.some(e => e.e === 'shot')); T('ends', '拳銃', () => { run(1, { act: [{ a: 'switch', slot: 1 }] }); run(80, {}); P(); return run(5, { fire: true }); }, L => L.some(e => e.e === 'shot'));
    T('ends', '近接', () => run(20, (i) => ({ act: i ? null : [{ a: 'melee' }] })), L => L.some(e => e.e === 'melee')); T('ends', '破片手榴弾', () => gear('frag'), L => L.some(e => e.e === 'throw')); T('ends', 'C4を投げる', () => gear('c4'), L => L.some(e => e.e === 'c4' && e.k === 'throw'));
    T('ends', 'C4の起爆', () => { S.nades.push({ id: S.nextItem++, type: 'c4', x: x + 60, y: 0, z, vx: 0, vy: 0, vz: 0, t: 0, fuse: 1e9, by: a.id, team: 0, rest: true, stuck: true, sticky: true }); run(1, { act: [{ a: 'gear', id: 'c4' }] }); run(110, {}); P(); return run(8, (i) => ({ act: i ? null : [{ a: 'c4det' }] })); }, L => L.some(e => e.e === 'c4' && e.k === 'det'));
    T('ends', '大ハンマーで人を打つ', () => { const back = () => { put(foe, x + Math.sin(a.yaw) * 1.1, z + Math.cos(a.yaw) * 1.1); foe.oob = 0; heal(foe); foe.spawnProt = 0; foe.hqProt = 0; }; run(1, { act: [{ a: 'gear', id: 'hammer' }] }); run(110, {}); P(); const L = []; for (let i = 0; i < 80; i++) { back(); keep(); L.push(...go(1, { [a.id]: { fire: i < 8, pitch: -0.1 } })); } put(foe, ...from(1, 20)); return L; }, L => L.some(e => e.e === 'hammer' && e.k === 'body'));
    T('ends', '爆撃の要請', () => { const f = m.flags[2]; m.bombCd = [0, 0]; return run(2, (i) => ({ act: i ? null : [{ a: 'callin', k: 'bomb', tgt: [f.x, f.y || 0, f.z] }] })); }, L => L.some(e => e.e === 'callin' && e.k === 'call'));
    cls(a, 'engineer'); run(60, {}); T('ends', '対戦車地雷', () => gear('atmine'), L => L.some(e => e.e === 'mine' && e.k === 'place')); T('ends', 'RPG', () => { run(1, { act: [{ a: 'long' }] }); run(160, {}); P(); return run(40, (i) => ({ ads: true, fire: i > 25 })); }, L => L.some(e => e.e === 'launch'));
    T('ends', '戦車の砲', () => { const v = S.veh.find(q => q.type === 'm1'); board(X, v, [mate, a]); P(); if (!home) Object.assign(v, { x, z, y: heightAt(w, x, z), spd: 0 }); v.prot = home ? 1 : 0; const L = []; for (let i = 0; i < 40; i++) L.push(...go(1, { [a.id]: { yaw: v.yaw, fire: true } })); out.tank = v.prot; vehExit(S, w, a, []); vehExit(S, w, mate, []); if (!home) Object.assign(v, { x: 700, z: 330, y: heightAt(w, 700, 330) }); return L; }, L => L.some(e => e.e === 'shot' && e.main));
    cls(a, 'medic'); run(60, {}); T('keeps', '発煙弾', () => gear('smoke'), L => L.some(e => e.e === 'throw' && e.type === 'smoke')); T('keeps', '医療キットを置く', () => gear('aidkit'), L => L.some(e => e.e === 'ammoBox')); T('keeps', '手当て', () => { a.hp = 40; run(1, { act: [{ a: 'gear', id: 'medkit' }] }); run(110, {}); P(); return run(120, { fire: true }); }, () => a.hp > 60);
    cls(a, 'assault'); run(60, {}); T('keeps', '走る・跳ぶ・しゃがむ', () => run(120, (i) => ({ mz: 1, sprint: i < 60, stance: i > 80 ? 1 : 0, act: i === 40 ? [{ a: 'vault' }] : null }))); T('keeps', '構えるだけ', () => run(60, { ads: true })); T('keeps', '持ち替え・リロード', () => run(120, (i) => ({ act: i === 0 ? [{ a: 'reload' }] : i === 60 ? [{ a: 'switch', slot: 1 }] : null })));
    T('keeps', '弾薬箱を置く', () => gear('ammosmall'), L => L.some(e => e.e === 'ammoBox')); T('keeps', '土のうを積む', () => run(3, (i) => ({ act: i ? null : [{ a: 'callin', k: 'sandbag' }] })), L => L.some(e => e.e === 'callin' && e.k === 'build')); T('keeps', '印を付ける', () => run(3, (i) => ({ act: i ? null : [{ a: 'spot' }] })));
    const E = Object.entries(out.ends), K = Object.entries(out.keeps), kb = K.filter(([, v]) => !v[0] || !v[1]).map(([k, v]) => `${k}${v[1] ? '' : '（操作が起きていない）'}`), nm = `${E.map(q => q[0]).join('・')}`;
    if (home) { const bad = E.filter(([, v]) => v[0] || !v[1]).map(([k, v]) => `${k}${v[1] ? '（保護が続いた）' : '（操作が起きていない）'}`); check(`本陣の保護の間に攻撃（${nm}）をすると、どれもでき、保護が終わる（戦車は車の分も）`, !bad.length && out.tank === 0, bad.join(' / ')); }
    else { const bad = E.filter(([, v]) => v[0] || !v[1]).map(([k, v]) => `${k}${v[1] ? '' : '（操作が起きていない）'}`); check(`3 秒の保護の間に攻撃（${nm}）をすると、保護が終わる`, !bad.length, bad.join(' / ')); }
    check(`${home ? '本陣の保護' : '3 秒の保護'}: 攻撃でない行動（${K.map(q => q[0]).join('・')}）はでき、保護も終わらない`, !kb.length, kb.join(' / '));
   }
    // 当たりの判定より前に終わる: 撃つのと同じこまに飛んできた弾が当たる。撃たなければ当たらない
    const same = [true, false].map(fire => { const X = arena('medium'), { S, w, put, go, from, cls, team, heal } = X, a = team(0)[0], foe = team(1)[0], [x, z] = from(0, OWN.medium + 60, 0.5); for (const b of S.actors) if (b !== a && b !== foe) { b.alive = false; b.dead = true; } S.m.respawn.length = 0; cls(a, 'assault'); const keep = () => put(a, x, z, 0); go(90, {}, keep); a.spawnProt = PROT; a.hqProt = 0; heal(a);
      S.bullets.push({ x: a.x + 6, y: a.y + 1.2, z: a.z, vx: -800, vy: 0, vz: 0, pen: 900, pen0: 900, k: 1, owner: foe.id, team: 1, wid: 'm4a1', cal: '556', am: 'fmj', t: 0, dist: 0, pellet: false }); keep(); const L = go(1, { [a.id]: { yaw: 0, fire } }); return [L.some(e => e.e === 'shot' && e.id === a.id), a.hp < a.maxHp]; });
    check('3 秒の保護は、弾の当たりを調べる前に終わる: 撃ったこまに飛んできた弾が当たる（撃たなければ当たらない）', same[0][0] && same[0][1] && !same[1][0] && !same[1][1], JSON.stringify(same));
  });

  await attempt('乗り物の保護の終わり', () => {
    const X = arena('medium'), { S, w, go, from, team } = X, d = team(0)[0], foe = team(1)[0], v = S.veh.find(q => q.type === 'humvee'), o = S.veh.find(q => q.type === 'lav25'); board(X, v, [d]); const at = (r) => { const [x, z] = from(0, r); Object.assign(v, { x, z, y: heightAt(w, x, z), spd: 0 }); }, hit = () => { const h = v.hp; S.blasts.push({ x: v.x + 1.2, y: v.y + 0.4, z: v.z, fall: 1, by: foe.id, t: 0, kind: 'frag', r: 8, dmg: 150 }); go(3); const q = v.hp < h; v.hp = h; Object.assign(d, { hp: 100, alive: true, down: false }); return q; };
    let end = null; for (let r = 20; r < 150 && end == null; r += 1) { at(r); go(1); if (hit()) end = r; } check('車は、本陣から 130m で保護が終わる（それまでは終わらない）', Math.abs(end - OWN.medium) <= 1, end + 'm'); at(20); go(60); check('一度出た車が本陣に戻っても、保護は戻らない', hit()); check('ほかの車の保護は続いている', o.prot === 1);
    // 人が乗ったまま動かない: 60 秒で車と乗っている人の保護が終わる。空の車と、動いている車は終わらない。少し揺らしただけでは数え直さない
    { const Y = arena('medium'), s2 = Y.S, [p, q] = Y.team(0), foe2 = Y.team(1)[0], u = s2.veh.find(z => z.type === 'lav25'), c = s2.veh.find(z => z.type === 'humvee'), k = s2.veh.find(z => z.type === 'm1'); board(Y, u, [p]); board(Y, c, [q]); const x0 = u.x, z0 = u.z, cx = c.x, cz = c.z; let t = null, moved = 1;
      for (let i = 0; i < 60 * 75; i++) { const sw = Math.floor(i / 60) % 4 < 2 ? 0 : 4; Object.assign(u, { x: x0 + sw * Math.sin(u.yaw), z: z0 + sw * Math.cos(u.yaw), spd: 0 }); const g = Math.floor(i / 60 / 20) * 14; Object.assign(c, { x: cx + g * Math.sin(c.yaw), z: cz + g * Math.cos(c.yaw), y: heightAt(Y.w, cx + g * Math.sin(c.yaw), cz + g * Math.cos(c.yaw)), spd: 0 }); Y.go(1); if (t == null && !u.prot) t = (i + 1) / 60; if (!c.prot) moved = 0; }
      const h = u.hp; s2.blasts.push({ x: u.x + 1.4, y: u.y + 0.5, z: u.z, fall: 1, by: foe2.id, t: 0, kind: 'c4', r: 7, dmg: 500 }); Y.go(3); const fired = Y.go(60, { [p.id]: { fire: true, yaw: u.yaw } }).some(e => e.e === 'shot' && e.id === p.id);
      check(`乗ったまま ${STILL} 秒動かない車は、本陣の中でも保護が終わる（4m 揺らしても数え直さない。人も終わり、撃てるようになる）。20 秒ごとに 14m 動く車と、空の車は続く`, Math.abs(t - STILL) < 0.2 && u.hp < h && p.hqProt === 0 && fired && moved === 1 && k.prot === 1, `終わった ${t && t.toFixed(1)}秒・動く車 ${moved}・空の車 ${k.prot}`); }
    // 壊れた枠から次に出した車は、また守られる（新しい車。出撃の画面と同じ仕組みで出す）
    v.last = foe.id; const n0 = S.vehN; { v.prot = 0; S.blasts.push({ x: v.x, y: v.y + 0.5, z: v.z, fall: 0.1, by: foe.id, t: 0, kind: 'bomb', r: 16, dmg: 9999, vr: 14 }); go(5); } let nv = null; go(60 * 61); void n0; takeVeh(S, w, 0, 'car', null); go(1); nv = S.veh.find(q => q.type === 'humvee' && q !== v && q.team === 0 && !q.dead && q.id !== v.id); check('壊された枠から、待ち時間の後に出した新しい車は、守られている', !!nv && nv.prot === 1, nv ? '番号 ' + v.id + ' → ' + nv.id : '出てこない');
  });

  await attempt('湧いた直後', () => {
    const rows = [], first = (X, a, foe, o = {}) => { const { S, go, heal } = X; let t = null; for (let i = 0; i < 60 * 6 && t == null; i++) { const h = a.hp; pvpDamage(S, a, 5, foe, 'chest', 0, 1, [], 'bullet'); if (a.hp < h) t = i / 60; else go(1, o); } heal(a); return t; };
    const spawn = (X, a, at) => { const { S, m, go } = X; a.alive = false; a.dead = true; a.down = false; a.deployed = false; m.respawn = m.respawn.filter(q => q.id !== a.id); m.respawn.push({ id: a.id, at: S.t }); let ok = null; for (let i = 0; i < 30 && !ok; i++) ok = go(1, {}).concat(i ? [] : step(X.G, { [a.id]: idle(a, { act: [{ a: 'warDeploy', at }] }) })).find(e => e.e === 'respawn' && e.id === a.id); return ok && ok.at; };
    const build = () => { const X = arena('medium'), { S, m, put, team } = X, [a, mate, c] = team(0), foe = team(1)[0]; for (const b of S.actors) if (![a, mate, foe].includes(b)) { b.alive = false; b.dead = true; } m.respawn.length = 0; const f = m.flags[0]; f.owner = 0; f.prog = 1; mate.squad = a.squad; put(mate, f.x + 60, f.z); S.rallies = [{ id: 1, team: 0, sq: a.squad, x: f.x + 90, z: f.z, y: heightAt(X.w, f.x + 90, f.z), yaw: 0, hp: 100, by: mate.id }]; put(foe, ...X.from(1, 30)); return { X, a, mate, foe, f }; };
    for (const [name, at] of [['拠点', 'A'], ['分隊の仲間', 'sq'], ['ビーコン', 'rally'], ['乗り物', 'veh']]) {
      const B = build(), { X, a, mate, foe, f } = B, { S, go } = X; let to = at === 'sq' ? 'sq:' + mate.id : at; if (at === 'veh') { const v = S.veh.find(q => q.type === 'humvee'); v.x = f.x + 8; v.z = f.z; v.y = heightAt(X.w, v.x, v.z); go(2); to = 'veh:' + v.id; }
      go(60 * 6, {}, () => { X.put(mate, f.x + 60, f.z); }); const got = spawn(X, a, to), t = got && first(X, a, foe); if (a.veh) vehExit(S, X.w, a, []); rows.push([name, got === to, t]);
    }
    check(`拠点・分隊の仲間・ビーコン・乗り物のどこから出ても、${PROT} 秒は倒されない`, rows.every(r => r[1] && r[2] != null && Math.abs(r[2] - PROT) < 0.06), rows.map(r => `${r[0]} ${r[2] == null ? '－' : r[2].toFixed(2) + '秒'}${r[1] ? '' : '（そこから出ていない）'}`).join('・'));
    { const { X, a, foe } = build(), { S, go, heal } = X; spawn(X, a, 'A'); go(30); const h = a.hp; S.blasts.push({ x: a.x + 0.5, y: a.y + 0.2, z: a.z, r: 8, dmg: 150, fall: 0.7, kind: 'frag', by: foe.id, t: 0 }); go(3); const b1 = a.hp === h && !(a.stun > 0); go(170); S.blasts.push({ x: a.x + 0.5, y: a.y + 0.2, z: a.z, r: 8, dmg: 150, fall: 0.7, kind: 'frag', by: foe.id, t: 0 }); go(3); check('爆発も同じ（傷も怯みも入らない）。過ぎれば効く', b1 && (a.down || !a.alive || a.hp < h)); }
    { const { X, a, foe } = build(), { S, w, go, put, heal } = X; spawn(X, a, 'A'); const x = a.x, z = a.z, v = S.veh.find(q => q.type === 't90'); foe.x = v.x; board(X, v, [foe]); Object.assign(v, { x: x - 9, z, y: heightAt(w, x - 9, z), yaw: Math.PI / 2, spd: 12, lat: 0, prot: 0 }); const h = a.hp; go(60, { [foe.id]: { mz: 1, yaw: v.yaw } }); check('車にはねられても同じ', a.alive && a.hp === h, `体力 ${a.hp}`); }
    { const { X, a, foe } = build(), { S, go, put, cls } = X; cls(foe, 'assault'); spawn(X, a, 'A'); go(1, { [foe.id]: { act: null } }); const near = () => { put(foe, a.x - Math.sin(a.yaw) * 0.9, a.z - Math.cos(a.yaw) * 0.9, a.yaw); }; const L = go(60, { [foe.id]: (i) => ({ act: i === 5 ? [{ a: 'melee' }] : null }) }, near); check('後ろからの近接（組みつき）も同じ', a.alive && a.hp === a.maxHp && !a.tk && L.some(e => e.e === 'meleehit' && e.id === foe.id), `体力 ${a.hp}`); }
    { const { X, a, foe } = build(), { S, go } = X; spawn(X, a, 'A'); go(40); const L = go(6, { [a.id]: { fire: true } }); const t = first(X, a, foe); go(5); check('保護の間に撃つと、そこで終わる（撃つ側だけが無敵にならない）', L.some(e => e.e === 'shot' && e.id === a.id) && t === 0, `撃ってから ${t}秒`); }
    { const X = arena('medium', {}), { S, go, m } = X, a = X.team(0)[0], foe = X.team(1)[0]; const got = spawn(X, a, 'hq'); go(60 * 20); check('本陣から出た人は、動かなければ 20 秒後も守られている', got === 'hq' && first(X, a, foe) == null); }
  });

  await attempt('ビーコンと湧く場所', () => {
    const X = arena('medium'), { S, w, m, put, go, team } = X, [a, mate] = team(0), foe = team(1)[0]; for (const b of S.actors) if (![a, mate, foe].includes(b)) { b.alive = false; b.dead = true; } m.respawn.length = 0;
    const near = m.flags[2], set = (x, z) => { S.rallies = [{ id: 1, team: 0, sq: a.squad, x, z, y: heightAt(w, x, z), yaw: 0, hp: 100, by: mate.id }]; };
    set(near.x + 30, near.z + 10); const r = S.rallies[0], want = (d) => { a.alive = false; a.dead = true; a.deployed = false; a.deployAt = null; m.respawn = [{ id: a.id, at: S.t + 5 }]; put(foe, r.x + d, r.z); let out = null; for (let i = 0; i < 20 && !out; i++) { const L = i ? step(X.G, { [foe.id]: idle(foe) }) : step(X.G, { [a.id]: idle(a, { act: [{ a: 'warDeploy', at: 'rally' }] }), [foe.id]: idle(foe) }); put(foe, r.x + d, r.z); out = L.find(e => (e.e === 'respawn' || e.e === 'deployCancel') && e.id === a.id); } a.deployAt = null; return out && (out.e === 'respawn' ? out.at : out.why); };
    { put(foe, r.x + BUSY - 1, r.z); const q1 = rallyBusy(S, r), inn = want(BUSY - 1); put(foe, r.x + BUSY + 1, r.z); const q2 = rallyBusy(S, r); check(`ビーコンの ${BUSY}m 以内に敵がいる間は、そこから出られない`, q1 && !q2 && inn === 'rallyBusy', `${BUSY - 1}m → ${inn}`); }
    // 見えない所を選ぶ: 建物の壁ぎわのビーコン・仲間・拠点で、40m 先に立つ敵から、出た所が見えた割合
    const vis = { rally: [0, 0], sq: [0, 0], flag: [0, 0] }, seeF = (q) => warLos(w, foe.x, foe.y + 1.5, foe.z, q.x, q.y + 1.2, q.z);
    const B = w.blds.filter(b => !b.down && b.rect[0] > m.rect[0] + 130 && b.rect[2] < m.rect[2] - 130 && b.rect[2] - b.rect[0] > 5); let bare = 0, n = 0, sites = 0;
    for (const b of B) {
      const x = b.rect[2] + 1.8, z = (b.rect[1] + b.rect[3]) / 2, y = heightAt(w, x, z); if (w.waterAt(x, z)) continue;
      const ring = Array.from({ length: 16 }, (_, q) => { const an = q / 16 * Math.PI * 2, X2 = x + Math.sin(an) * 2.2, Z2 = z + Math.cos(an) * 2.2; return { x: X2, z: Z2, y: heightAt(w, X2, Z2) }; }).filter(q => !w.blds.some(c => q.x > c.rect[0] - 0.4 && q.x < c.rect[2] + 0.4 && q.z > c.rect[1] - 0.4 && q.z < c.rect[3] + 0.4)); if (ring.length < 8) continue;
      let eye = null; for (let k = 0; k < 72 && !eye; k++) { const an = k * 0.35, r = 30 + (k % 4) * 9, X2 = x + Math.sin(an) * r, Z2 = z + Math.cos(an) * r; if (w.waterAt(X2, Z2)) continue; put(foe, X2, Z2); const v = ring.filter(seeF).length / ring.length; if (v > 0.35 && v < 0.75) eye = [X2, Z2, v]; }
      if (!eye) continue; put(foe, eye[0], eye[1]); sites++; bare += ring.filter(seeF).length; n += ring.length;
      for (const kind of ['rally', 'sq']) { a.alive = false; a.dead = true; a.deployed = false; a.deployAt = null; mate.lastHit = null; Object.assign(mate, { x, z, y, yaw: sites * 1.3, alive: true, down: false, vault: null, air: false }); set(x, z); m.respawn = [{ id: a.id, at: S.t }]; let e = null; for (let i = 0; i < 4 && !e; i++) e = step(X.G, i ? {} : { [a.id]: idle(a, { act: [{ a: 'warDeploy', at: kind === 'sq' ? 'sq:' + mate.id : 'rally' }] }) }).find(q => q.e === 'respawn' && q.id === a.id); if (!e || e.at === 'hq') continue; vis[kind][1]++; if (seeF(a)) vis[kind][0]++; }
    }
    const base = bare / n; check('ビーコン・仲間から出る時は、敵に見えない所だけに出る（でたらめに選ぶと半分ほど見える）', vis.rally[1] > 15 && vis.sq[1] > 15 && vis.rally[0] === 0 && vis.sq[0] === 0 && base > 0.3, `${sites}か所。見える所に出た: ビーコン ${vis.rally.join('/')}・仲間 ${vis.sq.join('/')}・でたらめなら ${(base * 100).toFixed(0)}%`);
  });

  await attempt('安全な所', () => {
    // 1 人の出撃を頼み、結果（出た所か、断られた理由）と、かかった秒を返す
    const ask = (X, a, at, each, max = 240) => { const { S, m } = X; Object.assign(a, { alive: false, dead: true, down: false, deployed: false, deployAt: null }); m.respawn = m.respawn.filter(q => q.id !== a.id); m.respawn.push({ id: a.id, at: S.t }); for (let i = 0; i < max; i++) { if (each) each(i); const I = {}; for (const b of S.actors) if (b.alive) I[b.id] = idle(b); if (!i) I[a.id] = idle(a, { act: [{ a: 'warDeploy', at }] }); const e = step(X.G, I).find(q => (q.e === 'respawn' || q.e === 'deployCancel') && q.id === a.id); if (e) return { got: e.e === 'respawn' ? e.at : e.why, s: i / 60, x: a.x, z: a.z, y: a.y }; } return { got: 'なし' }; };
    const bare = (n = 2, per = 14) => { const X = arena('large', { per }), { S, m, team } = X, A = team(0), F = team(1); for (const b of S.actors) if (b !== A[0] && b !== A[1] && !F.slice(0, n).includes(b)) { b.alive = false; b.dead = true; } m.respawn.length = 0; A[1].squad = A[0].squad; return { X, a: A[0], mate: A[1], foes: F.slice(0, n) }; };
    const see = (w, e, p, h = 1.6) => warLos(w, e.x, e.y + 1.5, e.z, p.x, p.y + h, p.z), beacon = (X, a, x, z) => { X.S.rallies = [{ id: 7, team: 0, sq: a.squad, x, z, y: heightAt(X.w, x, z), yaw: 0, hp: 100, by: a.id }]; };
    // 9 人目の遠い敵: 近い 8 人からは見えない所でも、200m より遠い 9 人目から見える所には出ない
    { const { X, a, mate, foes } = bare(9), { S, w, m, put } = X; let n = 0, bad = 0, far = 0, none = 0; for (const b of w.blds) { if (n >= 24) break; const x = b.rect[2] + 2.2, z = (b.rect[1] + b.rect[3]) / 2; if (b.down || x < 420 || x > 980 || z < 260 || z > 1140 || w.waterAt(x, z)) continue; let eye = null; for (let k = 0; k < 120 && !eye; k++) { const an = k * 0.37, r = 200 + (k % 5) * 25, ex = x + Math.sin(an) * r, ez = z + Math.cos(an) * r; if (ex < 110 || ex > 1290 || ez < 110 || ez > 1290 || w.waterAt(ex, ez)) continue; const e = { x: ex, z: ez, y: heightAt(w, ex, ez) }, ring = Array.from({ length: 12 }, (_, q) => ({ x: x + Math.sin(q / 6 * Math.PI) * 2.2, z: z + Math.cos(q / 6 * Math.PI) * 2.2, y: heightAt(w, x, z) })), v = ring.filter(q => see(w, e, q)).length; if (v >= 3 && v <= 9) eye = e; }
        if (!eye) continue; n++; put(foes[8], eye.x, eye.z); for (let q = 0; q < 8; q++) put(foes[q], b.rect[0] - 28 - q * 1.5, z); beacon(X, a, x, z); put(mate, 200, 700); const o = ask(X, a, 'rally'); if (o.got !== 'rally') { none++; continue; } far++; if (foes.some(e => e.alive && see(w, e, o))) bad++; }
      check('近い敵 8 人のほかに、200m より遠い 9 人目から見えている時も、見える所には出ない', far >= 10 && bad === 0, `${n}か所: 出た ${far}（見える所 ${bad}）・安全な所がなくて断られた ${none}`); }
    // 開けた所のビーコン・仲間・拠点: どこも見られているなら出られない。理由は安全な所がないこと。敵がいなくなれば出られる
    { const { X, a, mate, foes: [foe] } = bare(1), { S, w, m, put } = X, rows = []; let at = null; for (let k = 0; k < 900 && !at; k++) { const x = 300 + (k % 30) * 26, z = 250 + Math.floor(k / 30) * 28, e = { x: x + 45, z, y: heightAt(w, x + 45, z) }; if (w.waterAt(x, z) || w.waterAt(e.x, z)) continue; let ok = true; for (let q = 0; q < 24 && ok; q++) { const p = { x: x + Math.sin(q / 12 * Math.PI) * 3.2, z: z + Math.cos(q / 12 * Math.PI) * 3.2 }; p.y = heightAt(w, p.x, p.z); if (!see(w, e, p) || !vehFits({ ...S, veh: [], actors: [] }, w, 'quad', p.x, p.z, 0, { people: false })) ok = false; } if (ok) at = [x, z]; }
      const [x, z] = at, hold = () => { put(mate, x, z, 0); mate.lastHit = null; put(foe, x + 45, z); }; beacon(X, a, x, z);
      for (const to of ['rally', 'sq:' + mate.id]) { const no = ask(X, a, to, hold); put(foe, 1200, 300); const yes = ask(X, a, to, () => { put(mate, x, z, 0); put(foe, 1200, 300); }); rows.push([to.slice(0, 2), no.got, no.s, yes.got]); }
      check('開けた所で敵に見られているビーコンと仲間からは出られず、1 秒待って断られる。敵がいなくなれば出られる', rows.every(r => r[1] === 'unsafe' && r[2] > 0.9 && r[2] < 1.4 && r[3] !== 'unsafe' && r[3] !== 'なし'), JSON.stringify(rows)); }
    // 仕掛け・投げ物・爆撃・直前の被弾: そばには出ない（味方の物・古い被弾は別）
    { const { X, a, mate, foes: [foe] } = bare(1), { S, w, m, put } = X, [x, z] = [m.flags[1].x + 34, m.flags[1].z + 26], rows = {}; put(foe, 1200, 300); put(mate, 160, 720); beacon(X, a, x, z); const y = heightAt(w, x, z), mine = (kind, team, dx) => [{ id: 1, kind, team, by: team ? foe.id : mate.id, x: x + dx, y, z, yaw: 0, t: S.t, armAt: S.t + 1e9 }], c4 = (team) => [{ id: 9, type: 'c4', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, fuse: 1e9, by: team ? foe.id : mate.id, team, rest: true, stuck: true, sticky: true }];
      const go1 = (k, set, clear) => { set(); rows[k] = ask(X, a, 'rally').got; clear(); }; const noM = () => { S.mines = []; }, noN = () => { S.nades.length = 0; };
      go1('何もない', () => {}, () => {}); go1('敵の対人地雷', () => { S.mines = mine('apmine', 1, 0); }, noM); go1('敵のクレイモア', () => { S.mines = mine('clay', 1, 1); }, noM); go1('味方の対人地雷', () => { S.mines = mine('apmine', 0, 0); }, noM); go1('敵の対戦車地雷（人では作動しない）', () => { S.mines = mine('atmine', 1, 0); }, noM); go1('敵のC4', () => { S.nades.push(...c4(1)); }, noN); go1('味方のC4', () => { S.nades.push(...c4(0)); }, noN);
      go1('敵の爆撃の的', () => { S.marks = [{ id: 1, k: 'bomb', team: 1, x: x + 30, y, z, t: S.t, until: S.t + 9999 }]; }, () => { S.marks = []; }); const hit = (ago, d) => { put(mate, x + d, z + 1); mate.lastHit = { by: foe.id, t: S.t - ago * 60, part: 'chest' }; }, un = () => { mate.lastHit = null; put(mate, 160, 720); };
      go1('5m 横の味方が 3 秒前に撃たれた', () => hit(3, 5), un); go1('5m 横の味方が 9 秒前に撃たれた', () => hit(9, 5), un); go1('16m 横の味方が 3 秒前に撃たれた', () => hit(3, 16), un); go1('5m 横で味方が 3 秒前に死んだ', () => { hit(3, 5); mate.alive = false; mate.dead = true; }, () => { un(); mate.alive = true; mate.dead = false; });
      const no = ['敵の対人地雷', '敵のクレイモア', '敵のC4', '敵の爆撃の的', '5m 横の味方が 3 秒前に撃たれた', '5m 横で味方が 3 秒前に死んだ']; check('敵の地雷・クレイモア・C4・爆撃の的・直前に味方が攻撃を受けた所のそばには出ない。味方の物・人では作動しない地雷・9 秒前・16m 先なら出られる', Object.entries(rows).every(([k, v]) => v === (no.includes(k) ? 'unsafe' : 'rally')), JSON.stringify(rows)); }
    // 拠点も同じ: 出た所は敵の全員から見えない。安全な所がない拠点は、人は断られ、ボットは次の拠点か本陣へ
    { const { X, a, mate, foes } = bare(6), { S, w, m, put } = X; let n = 0, bad = 0; put(mate, 160, 720); for (const f of m.flags) { f.owner = 0; f.prog = 1; } for (let k = 0; k < 40; k++) { const f = m.flags[k % 8]; foes.forEach((e, i) => { const an = k * 1.3 + i * 1.05, r = f.r + 14 + ((k * 7 + i * 31) % 170); let ex = f.x + Math.sin(an) * r, ez = f.z + Math.cos(an) * r; ex = Math.max(110, Math.min(1290, ex)); ez = Math.max(110, Math.min(1290, ez)); put(e, ex, ez); e.oob = 0; }); const P = foes.map(e => [e.x, e.z]); const o = ask(X, a, f.id, () => foes.forEach((e, i) => { put(e, ...P[i]); e.oob = 0; })); if (o.got !== f.id) continue; n++; if (foes.some(e => see(w, e, o)) || Math.hypot(o.x - f.x, o.z - f.z) > f.r + 41) bad++; }
      check('拠点から出る時も、敵の全員から見えない所に出る', n >= 25 && bad === 0, `${n}/40 回出た・見える所 ${bad}`);
      const f = m.flags[2], trap = () => { S.mines = []; for (let u = -f.r - 44; u <= f.r + 44; u += 7) for (let v = -f.r - 44; v <= f.r + 44; v += 7) S.mines.push({ id: 1, kind: 'apmine', team: 1, by: foes[0].id, x: f.x + u, y: heightAt(w, f.x + u, f.z + v), z: f.z + v, yaw: 0, t: S.t, armAt: S.t + 1e9 }); }; foes.forEach((e) => put(e, 1200, 300)); trap(); const man = ask(X, a, f.id); const bot = mate; Object.assign(bot, { pid: null, ai: { type: 'war', skill: 'bot2' }, alive: false, dead: true }); m.sqGoal = { ['0:' + bot.squad]: 'C' }; for (const q of m.flags) q.owner = q === f || q.id === 'B' ? 0 : 1; for (const q of m.flags) q.prog = q.owner ? -1 : 1; S.rallies = []; m.respawn = [{ id: bot.id, at: S.t }]; let went = null; for (let i = 0; i < 5 && !went; i++) went = step(X.G, {}).find(e => e.e === 'respawn' && e.id === bot.id); S.mines = [];
      check(`安全な所がない拠点からは、人は断られ、ボットは次の場所へ出る`, man.got === 'unsafe' && went && went.at !== f.id, `人 ${man.got}・ボット ${f.id} → ${went && went.at}`); }
  });

  await attempt('ボット', () => {
    // 守られている敵が目の前にいても、狙わない・撃たない。終わってからは、見つける所から始める
    const X = arena('medium'), { S, w, m, put, go, team, cls, heal } = X, bot = team(0)[0], foe = team(1)[0]; for (const b of S.actors) if (b !== bot && b !== foe) { b.alive = false; b.dead = true; } m.respawn.length = 0; bot.pid = null; bot.ai = { type: 'war', skill: 'bot3' };
    let at = null; for (let k = 0; k < 400 && !at; k++) { const x = 560 + (k % 20) * 14, z = 420 + Math.floor(k / 20) * 30; if (warLos(w, x, heightAt(w, x, z) + 1.5, z, x, heightAt(w, x, z + 25) + 1.2, z + 25) && !w.waterAt(x, z) && !w.waterAt(x, z + 25)) at = [x, z]; }
    const shots = [], tgts = []; let on = true, t0 = null; const face = (i) => { put(bot, at[0], at[1], 0); put(foe, at[0], at[1] + 25, Math.PI); heal(foe); heal(bot); if (on) { foe.spawnProt = PROT; foe.hqProt = 0; } };
    for (let i = 0; i < 60 * 9; i++) { if (i === 60 * 4) { on = false; foe.spawnProt = 0; t0 = S.t; } const L = go(1, {}, face); if (bot.ai.tgt === foe.id) tgts.push(S.t); if (L.some(e => e.e === 'shot' && e.id === bot.id)) shots.push(S.t); }
    const bf = shots.filter(t => t <= t0).length, d1 = shots.find(t => t > t0), g1 = tgts.find(t => t > t0); check('ボットは、守られている敵を狙わず、撃たない。保護が終わったら、見つけて反応するまでの間を置いてから撃つ', bf === 0 && !tgts.some(t => t <= t0) && d1 != null && (d1 - t0) / 60 > 0.25, `保護の間 ${bf}発・終わってから見つけるまで ${((g1 - t0) / 60).toFixed(2)}秒・初弾 ${((d1 - t0) / 60).toFixed(2)}秒`);
    // 本陣の戦車に人が乗っていても、守られている間は撃たない（工兵の RPG も）
    { const Y = arena('medium'), s = Y.S, eng = Y.team(0)[0], d = Y.team(1)[0], v = s.veh.find(q => q.type === 't90'); for (const b of s.actors) if (b !== eng && b !== d) { b.alive = false; b.dead = true; } s.m.respawn.length = 0; Y.cls(eng, 'engineer'); eng.pid = null; eng.ai = { type: 'war', skill: 'bot3' }; board(Y, v, [d]); let sp = null; for (let q = -12; q <= 12 && !sp; q++) { const [vx, vz] = Y.from(1, OWN.medium - 6, q * 0.1), [x, z] = Y.from(1, OWN.medium + 40, q * 0.1); if (Y.w.waterAt(vx, vz) || Y.w.waterAt(x, z)) continue; const y = heightAt(Y.w, x, z), vy = heightAt(Y.w, vx, vz); if (warLos(Y.w, x, y + 1.5, z, vx, vy + 1.35, vz) && warLos(Y.w, x, y + 1.5, z, vx, vy + 0.9, vz)) sp = [x, z, vx, vz, vy]; }
      const run = (n) => { let k = 0; for (let i = 0; i < n; i++) k += Y.go(1, {}, () => { if (sp) { Object.assign(v, { x: sp[2], z: sp[3], y: sp[4], spd: 0, lat: 0 }); if (i < 3) eng.yaw = Math.atan2(v.x - sp[0], v.z - sp[1]); Y.put(eng, sp[0], sp[1]); Y.heal(eng); } }).filter(e => (e.e === 'shot' || e.e === 'launch') && e.id === eng.id).length; return k; }; const a1 = run(60 * 8); v.prot = 0; d.spawnProt = 0; d.hqProt = 0; const a2 = run(60 * 12); check('本陣の、守られている戦車を狙わない（保護が終われば狙う）', !!sp && a1 === 0 && a2 > 0, `撃った数 ${a1} → ${a2}`); }
    // 敵の本陣に入ってしまったボットは、死ぬ前に出る。入っている間は撃たない
    { const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 11, roster: [] }), s = G.S; step(G, {}); let dead = 0, fired = 0, late = 0; const L = s.actors.filter(a => a.team === 0).slice(0, 16); L.forEach((a, i) => { const h = s.m.hq[1], an = -Math.PI / 2 + (i - 8) * 0.12, r = FOE.medium - 45 + (i % 4) * 11; a.x = h[0] + Math.sin(an) * r; a.z = h[1] + Math.cos(an) * r; a.y = heightAt(G.w, a.x, a.z); a.spawnProt = 0; a.hqProt = 0; }); const inn = new Set(L.map(a => a.id)); for (const a of s.actors) if (a.team === 1) { a.alive = false; a.dead = true; } s.m.respawn.length = 0;
      for (let i = 0; i < 60 * 10; i++) { for (const e of step(G, {})) { if (e.e === 'kill' && e.kind === 'oob') dead++; if (e.e === 'shot' && s.byId[e.id].team === 0 && D(s.byId[e.id], s.m.hq[1]) < FOE.medium) fired++; } } late = L.filter(a => a.alive && D(a, s.m.hq[1]) < FOE.medium).length; check('敵の本陣（線の 12〜45m 中）に置かれたボット 16 人は、10 秒の間に全員が外へ出る（中では撃たない）', dead === 0 && late === 0 && fired === 0, `死んだ ${dead}・残った ${late}・撃った ${fired}`); }
    // 出る先: 本陣のどこにいても、線の外で、戦場の中の点
    { const bad = []; for (const size of ['medium', 'large']) { const s = arena(size).S, r = s.m.rect; for (const e of [0, 1]) for (let k = 0; k < 400; k++) { const an = k * 2.39996, d = Math.sqrt(k / 400) * FOE[size], x = s.m.hq[e][0] + Math.sin(an) * d, z = s.m.hq[e][1] + Math.cos(an) * d, [X, Z] = outOfBase(s, 1 - e, x, z); if (X < r[0] || X > r[2] || Z < r[1] || Z > r[3] || Math.hypot(X - s.m.hq[e][0], Z - s.m.hq[e][1]) < FOE[size] + 5) bad.push([size, e, X | 0, Z | 0]); } } check('ボットの出る先は、本陣のどこからでも、線の外で戦場の中', !bad.length, JSON.stringify(bad.slice(0, 3))); }
    // 目標と回り込みの点
    { const bad = []; for (const size of ['medium', 'large']) for (const seed of [3, 7]) { const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size, seed, roster: [] }), s = G.S; step(G, {}); const near = [0, 1].map(t => [...s.m.flags].sort((p, q) => D(p, s.m.hq[1 - t]) - D(q, s.m.hq[1 - t]))[0]); for (const f of s.m.flags) { f.owner = 1; f.prog = -1; } for (let k = 0; k < 60; k++) { s.t += 600; s.m.sqT = {}; if (k % 10 === 0) s.m.sqGoal = {}; for (const f of s.m.flags) f.owner = (f === near[0]) === (k % 2 === 0) ? 1 : 0; command(s, G.w); for (const [key, g] of Object.entries(s.m.sqGoal)) if (g && typeof g === 'object') { const t = +key[0], d = D(g, s.m.hq[1 - t]); if (d < FOE[size] + 5) bad.push(`${size} ${key} ${d.toFixed(0)}m`); } } } check('ボットの回り込みの点は、敵の本陣の外にある', !bad.length, bad.slice(0, 4).join('・')); }
  });

  await attempt('試合の中', () => {
    // 64人を東西 1 回ずつ 4 分: 入らない・本陣の車が傷つかない
    const rows = []; for (const seed of [5, 21]) { const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed, roster: [] }), s = G.S; let inside = 0, oob = 0, ram = 0; const was = new Map(); for (let i = 0; i < 60 * 240; i++) { const own = new Set(); for (const e of step(G, {})) { if (e.e === 'kill' && e.kind === 'oob') oob++; if (e.e === 'vehDmg' && e.why === 'crash' && e.by < 0) own.add(e.v); } for (const v of s.veh) { const h = was.get(v.id) ?? v.hp0; if (v.prot && v.hp < h && !own.has(v.id)) ram++; was.set(v.id, v.hp); } if (i % 30 === 0) for (const a of s.actors) if (a.alive && D(a, s.m.hq[1 - a.team]) < FOE.medium) inside++; } rows.push([seed, inside, oob, ram]); }
    check('ボットだけの試合で、敵の本陣に入る人も、傷ついた「守られている車」もない（自分で物にぶつけた傷は除く）', rows.every(r => !r[1] && !r[2] && !r[3]), JSON.stringify(rows));
  });

  await attempt('保存と再開', () => {
    const X = arena('medium'), { S, w, put, go, from, team } = X, [a, b, c] = team(0), v = S.veh.find(q => q.type === 'humvee'); go(10); b.spawnProt = 1.5; b.hqProt = 0; put(b, 600, 700); c.spawnProt = 0; c.hqProt = 0; v.prot = 0; go(3);
    const G2 = load(JSON.parse(JSON.stringify(dump(X.G)))), S2 = G2.S; const g = (s) => JSON.stringify([a, b, c].map(q => { const z = s.byId[q.id]; return [z.spawnProt, z.hqProt]; }).concat(s.veh.map(q => [q.id, q.prot]))); const same0 = g(S) === g(S2); let diff = 0; for (let i = 0; i < 240; i++) { const I = {}, J = {}; for (const q of S.actors) if (q.alive) I[q.id] = idle(q, { mz: 1 }); for (const q of S2.actors) if (q.alive) J[q.id] = idle(q, { mz: 1 }); step(X.G, I); step(G2, J); if (g(S) !== g(S2)) diff++; }
    check('保存して再開しても、人と車の保護はそのまま（続きも同じ）', same0 && diff === 0 && b.spawnProt === 0 && a.hqProt === 1, `違ったこま ${diff}`);
  });

  await attempt('ほかのモード', () => {
    for (const wmode of ['domination', 'tdm']) { const G = createGame({ map: 'riverbend', mode: 'war', wmode, seed: 7, roster: [], per: 4 }), S = G.S; step(G, {}); S.actors.forEach((a, i) => { a.ai = null; a.pid = 100 + i; }); const a = S.actors.find(q => q.team === 0), foe = S.actors.find(q => q.team === 1); let t = null; for (let i = 1; i < 400 && t == null; i++) { const I = {}; for (const q of S.actors) if (q.alive) I[q.id] = idle(q); step(G, I); const h = a.hp; pvpDamage(S, a, 5, foe, 'chest', 0, 1, [], 'bullet'); if (a.hp < h) t = i / 60; } check(`${wmode}: 本陣の区域はなく、出てから ${PROT} 秒だけ守られる`, Math.abs(t - PROT) < 0.06 && !(a.oob > 0), `${t && t.toFixed(2)}秒`); }
  });

  return done();
}
