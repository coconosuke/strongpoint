// 作業4: 医療。手持ちのキット（遮蔽・脚・ダウンの段階）・置くキット・出血・水ぎわのつなぎ・ボット。
//   node tests/stage4.mjs 4
import { suite } from './lib.mjs';
import { createGame, step, dump, load } from '../../src/engine/engine.js';
import { pvpDamage, applyBulletHit, WAR_BLEED } from '../../src/engine/combat.js';
import { MEDKIT, personPoint } from '../../src/engine/interact.js';
import { AIDKIT, placeAmmo, blastAmmo } from '../../src/engine/ammobox.js';
import { kitNear } from '../../src/engine/usebox.js';
import { startDrag } from '../../src/engine/drag.js';
import { CLASS_LIST, classLoadout } from '../../src/war/classes.js';
import { makeInventory } from '../../src/engine/actor.js';
import { heightAt, touch } from '../../src/war/world.js';
import { sprintOutT } from '../../src/engine/weapon.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: a.yaw, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: false, act: null }, o);
// 平らで何もない所に、人だけを置いた試合。n 人（全員チーム 0）を操作できる
function field(n = 3, o = {}) {
  const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'small', seed: 7, roster: [{ pid: 0, name: 'P', team: 0, cls: 'medic' }], ...o }), S = G.S; step(G, {});
  const T = S.actors.filter(a => a.team === 0).slice(0, n), foe = S.actors.find(a => a.team === 1);
  for (const a of S.actors) { a.ai = null; a.spawnProt = 0; if (!T.includes(a) && a !== foe) { a.alive = false; a.dead = true; } }
  S.m.respawn.length = 0; if (S.veh) S.veh.length = 0;
  const x0 = 500, z0 = 640; let best = null; // 段のない所を探す
  for (let dx = -60; dx <= 60 && !best; dx += 6) for (let dz = -60; dz <= 60; dz += 6) { const x = x0 + dx, z = z0 + dz, h = heightAt(G.w, x, z); let ok = !G.w.waterAt(x, z); for (let a = 0; a < 6.28 && ok; a += 0.4) for (const r of [2, 5, 8]) { const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (Math.abs(heightAt(G.w, X, Z) - h) > 0.25 || !touch(G.w, x, h + 1, z, X, heightAt(G.w, X, Z) + 1, Z)) { ok = false; break; } } if (ok) { best = [x, z]; break; } }
  if (!best) throw Error('平らな所がない');
  T.forEach((a, i) => { a.pid = a.pid ?? 100 + i; a.warCls = i ? 'assault' : 'medic'; a.warLo = classLoadout(a.warCls); a.inv = makeInventory(a.warLo); a.maxHp = a.hp = 100; a.yaw = 0; });
  foe.x = best[0] + 300; foe.z = best[1]; foe.pid = 99;
  const put = (a, dx, dz) => { a.x = best[0] + dx; a.z = best[1] + dz; a.y = heightAt(G.w, a.x, a.z); a.vx = a.vz = 0; };
  T.forEach((a, i) => put(a, i * 1.2, i ? 1.6 : 0)); put(T[0], 0, 0);
  // 毎こま同じ所へ置き直して、みんなの入力を渡す
  const tick = (inp = {}, each) => { if (each) each(); const I = {}; for (const a of T.concat(foe)) I[a.id] = idle(a, inp[a.id] || {}); return step(G, I); };
  const hold = (a, id) => { tick({ [a.id]: { act: [{ a: 'gear', id }] } }); for (let i = 0; i < 150 && !(a.ws.slot === 2 && a.ws.gear === id && a.ws.st === 'gear'); i++) tick(); return a.ws.slot === 2 && a.ws.gear === id && a.ws.st === 'gear'; };
  const face = (a, b) => { a.yaw = Math.atan2(b.x - a.x, b.z - a.z); };
  for (let i = 0; i < 90; i++) tick();
  return { G, S, w: G.w, m: S.m, T, foe, put, tick, hold, face, at: best };
}
const down = (S, a) => { pvpDamage(S, a, 999, null, 'chest', 0, 1, [], 'bullet'); };
const up = (a, hp = 100) => { a.down = false; a.dbno = 0; a.hp = hp; a.bleed = 0; a.stateT = 0; };

export default async function () {
  const { check, attempt, done } = suite('4', '医療（手持ち・置く・出血・水ぎわ・ボット）');

  await attempt('手持ちのキット', async () => {
    const X = field(3), { S, T: [me, mate, other], tick, hold, face, put } = X;
    check('衛生は医療キットを手に持てる', hold(me, 'medkit'));
    put(mate, 0, 1.6); put(other, 6, 0); face(me, mate);
    const run = (n, fire = true, each) => { const L = []; for (let i = 0; i < n; i++) L.push(...tick({ [me.id]: { fire } }, () => { put(me, 0, 0); put(mate, 0, 1.6); face(me, mate); if (each) each(i); })); return L; };
    // 1 秒で 20・血は止まる・2 秒で脚と段階
    Object.assign(mate, { hp: 30, bleed: 1, dbnoCount: 2, stepOK: true }); mate.inj.leg = 2;
    let L = run(60); const h1 = mate.hp, b1 = mate.bleed, leg1 = mate.inj.leg, st1 = mate.dbnoCount;
    L = L.concat(run(58)); const before = [mate.inj.leg, mate.dbnoCount]; L = L.concat(run(4));
    check('1 秒に 20 戻り、血が止まる。脚の負傷とダウンの段階は、2 秒続けた時に治る（それより前は変わらない）', Math.abs(h1 - 50) < 0.6 && b1 === 0 && leg1 === 2 && st1 === 2 && before.join() === '2,2' && mate.inj.leg === 0 && mate.dbnoCount === 1 && L.filter(e => e.e === 'treated').length === 1, `1秒で ${h1.toFixed(1)}・1.97秒 ${before}・2秒後 ${mate.inj.leg},${mate.dbnoCount}`);
    run(600); check('押し続けても、1 回のダウンにつき 1 段階だけ', mate.dbnoCount === 1 && mate.hp === 100);
    down(S, mate); up(mate); run(1, false); L = run(125); check('次に倒れた後は、また 1 段階戻せる（体力が満タンでも処置できる）', mate.dbnoCount === 1 && L.some(e => e.e === 'treated' && e.back && !e.leg), `段階 ${mate.dbnoCount}`);
    // 体力満タン・脚だけ
    mate.stepOK = false; mate.inj.leg = 1; run(1, false); run(125); check('体力が満タンでも、脚の負傷があれば処置できる', mate.inj.leg === 0 && mate.dbnoCount === 1);
    // 全部正常なら始まらない
    Object.assign(mate, { dbnoCount: 0, stepOK: false }); Object.assign(me, { hp: 100 }); run(1, false); L = run(30); check('全部正常なら始まらない', !(me.ws.healT > 0) && !L.some(e => e.e === 'medkit'));
    // 途中でやめると最初から
    const again = []; for (const [name, brk] of [['引き金を離す', () => run(1, false)], ['相手が離れる', () => { for (let i = 0; i < 2; i++) { tick({ [me.id]: { fire: true } }, () => { put(me, 0, 0); put(mate, 0, 4.5); me.yaw = 0; }); } }], ['相手が替わる', () => { other.hp = 50; for (let i = 0; i < 3; i++) tick({ [me.id]: { fire: true } }, () => { put(me, 0, 0); put(mate, 0, -3); put(other, 0, 1.2); me.yaw = 0; }); put(other, 6, 0); other.hp = 100; }], ['持ち替える', () => { tick({ [me.id]: { act: [{ a: 'switch', slot: 0 }] } }); for (let i = 0; i < 60; i++) tick(); hold(me, 'medkit'); }]]) {
      mate.inj.leg = 1; mate.hp = 100; run(1, false); run(90); const mid = me.ws.healT; brk(); run(60); again.push([name, mid > 1.4 && mate.inj.leg === 1]); run(70); again.at(-1).push(mate.inj.leg === 0);
    }
    check('途中でやめる・離れる・相手が替わる・持ち替えると、2 秒は最初から', again.every(q => q[1] && q[2]), again.map(q => q.join(' ')).join('・'));
    // 横に別の人が来ても、診ている人を続ける
    mate.inj.leg = 1; run(1, false); run(60); other.hp = 40; run(65, true, () => put(other, 0.3, 1.0)); check('診ている途中で、もっと近くに別の人が来ても続ける', mate.inj.leg === 0 && other.hp < 46, other.hp.toFixed(1)); put(other, 6, 0); other.hp = 100;
    // 自分: 体力・血・脚は治る。段階は戻らない
    Object.assign(me, { hp: 40, bleed: 1, dbnoCount: 2, stepOK: true }); me.inj.leg = 1; run(1, false, () => put(mate, 0, 20)); L = []; for (let i = 0; i < 300; i++) L.push(...tick({ [me.id]: { fire: true } }, () => { put(me, 0, 0); put(mate, 0, 20); }));
    check('自分に使うと、体力・出血・脚は治るが、段階は戻らない', me.hp > 99 && me.bleed === 0 && me.inj.leg === 0 && me.dbnoCount === 2, `体力 ${me.hp.toFixed(0)}・脚 ${me.inj.leg}・段階 ${me.dbnoCount}`);
    // 別の衛生なら戻る
    { const Y = field(2), [m2, p2] = Y.T; p2.warCls = 'medic'; Object.assign(p2, { dbnoCount: 2, stepOK: true }); Y.hold(m2, 'medkit'); for (let i = 0; i < 125; i++) Y.tick({ [m2.id]: { fire: true } }, () => { Y.put(m2, 0, 0); Y.put(p2, 0, 1.5); Y.face(m2, p2); }); check('衛生の段階は、別の衛生なら戻せる', p2.dbnoCount === 1); }
    // 2 人の衛生が同じこまに終えても 1 段階
    { const Y = field(3), [a, p, b] = Y.T; b.inv.gear.push({ id: 'medkit', n: 1, n0: 1 }); Y.hold(a, 'medkit'); Y.hold(b, 'medkit'); Object.assign(p, { dbnoCount: 3, stepOK: true }); for (let i = 0; i < 125; i++) Y.tick({ [a.id]: { fire: true }, [b.id]: { fire: true } }, () => { Y.put(a, 0, 0); Y.put(p, 0, 1.5); Y.put(b, 0, 3); Y.face(a, p); Y.face(b, p); }); check('2 人の衛生が同時に処置を終えても、戻るのは 1 段階', p.dbnoCount === 2, `段階 ${p.dbnoCount}`); }
    // 点は戻した体力の分だけ
    me.stats.sc = 0; mate.hp = 60; Object.assign(mate, { dbnoCount: 1, stepOK: true }); mate.inj.leg = 1; me.hp = 100; me.dbnoCount = 0; me.stepOK = false; run(1, false); mate._healGot = 0; run(260); check('点は、戻した体力 10 につき 10（脚と段階には付かない）', me.stats.sc === 40 && mate.dbnoCount === 0 && mate.inj.leg === 0, me.stats.sc);
  });

  await attempt('遮蔽', async () => {
    const X = field(2), { w, T: [me, mate], tick, hold } = X; hold(me, 'medkit'); const rows = [];
    const flat = (q, a = 0.8) => { const x = (q.x0 + q.x1) / 2; return Math.abs(q.y0 - heightAt(w, x, q.z0 - a)) < 0.4 && Math.abs(q.y0 - heightAt(w, x, q.z1 + a)) < 0.4; };
    const over = (name, q, want, dy = [0, 0]) => { if (!q) { rows.push([name, false, '場所がない']); return; } const x = (q.x0 + q.x1) / 2; mate.hp = 40; me.hp = 100; for (let i = 0; i < 60; i++) tick({ [me.id]: { fire: true } }, () => { me.x = mate.x = x; me.z = q.z0 - 0.7; mate.z = q.z1 + 0.7; me.y = heightAt(w, x, me.z) + dy[0]; mate.y = heightAt(w, x, mate.z) + dy[1]; me.yaw = 0; me.vx = me.vz = mate.vx = mate.vz = 0; }); rows.push([name, (mate.hp > 45) === want, mate.hp.toFixed(1)]); };
    over('壁', w.boxes.find(q => q.alive && q.kind === 'wall' && q.z1 - q.z0 < 0.4 && q.x1 - q.x0 > 3 && q.y1 - q.y0 > 2.2 && flat(q)), false);
    // 割れていない窓ガラス: 見えるが届かない
    { const g = w.boxes.find(q => q.alive && q.kind === 'glass' && q.z1 - q.z0 < 0.2 && q.x1 - q.x0 > 0.7); const x = (g.x0 + g.x1) / 2, y = (g.y0 + g.y1) / 2; rows.push(['窓ガラス', !touch(w, x, y, g.z0 - 0.6, x, y, g.z1 + 0.6), '届くか ' + touch(w, x, y, g.z0 - 0.6, x, y, g.z1 + 0.6)]); }
    // 何もない所は届く
    { X.put(me, 0, 0); X.put(mate, 0, 1.6); mate.hp = 40; for (let i = 0; i < 60; i++) tick({ [me.id]: { fire: true } }, () => { X.put(me, 0, 0); X.put(mate, 0, 1.6); me.yaw = 0; }); rows.push(['何もない', mate.hp > 45, mate.hp.toFixed(1)]); }
    // 2.5m より遠い・35° より横・上下 1.5m 超
    for (const [n, dx, dz, dy] of [['2.7m', 0, 2.7, 0], ['横 45°', 1.2, 1.2, 0], ['上に 1.7m', 0, 1.2, 1.7]]) { mate.hp = 40; me.hp = 100; for (let i = 0; i < 40; i++) tick({ [me.id]: { fire: true } }, () => { X.put(me, 0, 0); X.put(mate, dx, dz); mate.y += dy; mate.vy = 0; me.yaw = 0; }); rows.push([n, mate.hp <= 40, mate.hp.toFixed(1)]); }
    check('壁越し・窓ガラス越し・遠い・横・階が違うと届かない。何もなければ届く', rows.every(r => r[1]), rows.map(r => r.join(' ')).join('・'));
  });

  await attempt('置くキット', async () => {
    check('置けるのは衛生だけ（1 個）', CLASS_LIST.every(c => { const g = classLoadout(c).gear.find(q => q[0] === 'aidkit'); return c === 'medic' ? g && g[1] === 1 : !g; }));
    const X = field(3), { G, S, w, T: [me, mate, other], foe, tick, hold, put } = X;
    hold(me, 'aidkit'); const n0 = me.inv.gear.find(g => g.id === 'aidkit').n; tick({ [me.id]: { fire: true } }); for (let i = 0; i < 60; i++) tick(); const kit = (S.ammo || [])[0];
    check('引き金で足もとの前に置く。置くと 0 個になり、銃に戻る', n0 === 1 && kit && kit.kit && kit.by === me.id && me.inv.gear.find(g => g.id === 'aidkit').n === 0 && Math.hypot(kit.x - me.x, kit.z - me.z) < 1 && me.ws.slot === 0);
    put(me, 8, 0); put(mate, 0, 0); Object.assign(kit, { x: mate.x + 0.9, z: mate.z, y: mate.y });
    const at = () => { mate.vx = mate.vz = 0; };
    // いるだけでは何も起きない
    Object.assign(mate, { hp: 40, bleed: 0 }); for (let i = 0; i < 600; i++) tick({}, at); check('範囲に 10 秒いるだけでは回復しない', mate.hp === 40 && kit.left === AIDKIT.hp);
    // 使う: 1 秒 10・止血。脚と段階は戻らない
    const use = () => ({ [mate.id]: { act: [{ a: 'usebox', k: 'aid', id: kit.id }] } });
    Object.assign(mate, { hp: 40, bleed: 1, dbnoCount: 2, stepOK: true }); mate.inj.leg = 1; me.stats.sc = 0; tick(use()); const st = !!mate.act; for (let i = 0; i < 120; i++) tick({}, at); const h2 = mate.hp; for (let i = 0; i < 600; i++) tick({}, at);
    check('使うと 1 秒に 10（手持ちの半分）戻り、血が止まる。脚の負傷とダウンの段階は戻らない。満タンで終わる', st && Math.abs(h2 - 60) < 0.5 && mate.hp === 100 && mate.bleed === 0 && mate.inj.leg === 1 && mate.dbnoCount === 2 && mate.stepOK && !mate.act && Math.abs(kit.left - (AIDKIT.hp - 60)) < 0.02, `2秒で ${h2.toFixed(1)}・残り ${kit.left.toFixed(0)}`);
    check('置いた衛生に、戻した体力の分の点が付く', me.stats.sc === 60, me.stats.sc);
    mate.hp = 100; tick(use()); check('体力が満タンで出血もなければ始まらない（脚と段階が残っていても）', !mate.act && !kitNear(S, w, mate));
    // やめ方
    const T0 = [['もう一度押す', () => tick({ [mate.id]: { act: [{ a: 'cancel' }] } })], ['撃つ', () => tick({ [mate.id]: { fire: true } })], ['走り出す', () => tick({ [mate.id]: { sprint: true, mz: 1 } })], ['離れる', () => { for (let i = 0; i < 8; i++) tick({}, () => { mate.x = kit.x + 2.6; }); mate.x = kit.x - 0.9; }], ['倒れる', () => { down(S, mate); tick(); up(mate, 40); mate.dbnoCount = 0; }], ['持ち替える', () => { tick({ [mate.id]: { act: [{ a: 'switch', slot: 1 }] } }); for (let i = 0; i < 40; i++) tick(); }], ['箱が壊れる', () => { blastAmmo(S, kit.x, kit.y, kit.z, 3, foe.id, []); tick(); }]], rows = [];
    for (const [n, f] of T0) { for (let i = 0; i < 80; i++) tick(); mate.hp = 40; tick(use()); for (let i = 0; i < 20; i++) tick(); const on = !!mate.act; f(); const off = !mate.act, h = mate.hp; for (let i = 0; i < 40; i++) tick(); rows.push([n, on && off && mate.hp <= h + 1e-9]); if (n === '持ち替える') { tick({ [mate.id]: { act: [{ a: 'switch', slot: 0 }] } }); for (let i = 0; i < 80; i++) tick(); } }
    check('もう一度押す・撃つ・走り出す・離れる・倒れる・持ち替える・箱が壊れると、そこでやめる', rows.every(r => r[1]) && !(S.ammo || []).length, rows.map(r => r.join(' ')).join('・'));
    // 後から押した方が先: リロードの途中で使う・使っている途中でリロードする。置いた直後（銃へ戻す途中）に使っても切れない
    { placeAmmo(S, me, 'aidkit', []); const k = S.ammo[0]; Object.assign(k, { x: mate.x + 0.8, z: mate.z, y: mate.y }); for (let i = 0; i < 80; i++) tick(); const g = mate.inv.w[0]; g.mag = 5; mate.hp = 40; const at2 = () => { mate.vx = mate.vz = 0; }, U = () => ({ [mate.id]: { act: [{ a: 'usebox', k: 'aid', id: k.id }] } });
      tick({ [mate.id]: { act: [{ a: 'reload' }] } }); for (let i = 0; i < 20; i++) tick(); const r0 = mate.ws.st; tick(U(), at2); const r1 = [mate.ws.st, !!mate.act, g.mag]; for (let i = 0; i < 40; i++) tick({}, at2);
      tick({ [mate.id]: { act: [{ a: 'reload' }] } }); const r2 = [mate.ws.st, !!mate.act]; for (let i = 0; i < 400 && mate.ws.st === 'reload'; i++) tick(); const r3 = g.mag;
      tick({ [me.id]: { act: [{ a: 'gear', id: 'bandage' }] } }); me.inv.gear.push({ id: 'ammosmall', n: 1, n0: 1 }); for (let i = 0; i < 300; i++) tick(); put(me, 0, 0.5); S.ammo.length = 0; me.inv.gear.find(q => q.id === 'aidkit').n = 1; hold(me, 'aidkit'); me.hp = 50; tick({ [me.id]: { fire: true } }); tick(); const k2 = S.ammo[0], st2 = me.ws.st; tick({ [me.id]: { act: [{ a: 'usebox', k: 'aid', id: k2.id }] } }); const on2 = !!me.act; for (let i = 0; i < 90; i++) tick(); const h2 = me.hp; me.hp = 100; for (let i = 0; i < 5; i++) tick(); put(me, 8, 0); S.ammo.length = 0;
      check('リロードの途中で押すと、リロードをやめて使う。使っている途中でリロードを押すと、使うのをやめてリロードする。置いた直後（銃へ戻す途中）に使っても切れない', r0 === 'reload' && r1.join() === 'ready,true,5' && r2.join() === 'reload,false' && r3 > 5 && st2 === 'holster' && on2 && h2 > 60, { r0, r1, r2, r3, st2, on2, h2: +h2.toFixed(1) }); }
    // 敵は使えない・壁越しに使えない・別の階から使えない・乗り物や泳ぎの間は使えない
    { placeAmmo(S, me, 'aidkit', []); const k = S.ammo[0]; const L = []; foe.hp = 40; foe.x = k.x + 0.8; foe.z = k.z; foe.y = k.y; tick({ [foe.id]: { act: [{ a: 'usebox', k: 'aid', id: k.id }] } }); L.push(['敵', !foe.act]); foe.x += 300;
      mate.hp = 40; Object.assign(mate, { x: k.x - 0.8, z: k.z, y: k.y }); mate.swim = 1; L.push(['泳ぎ', !kitNear(S, w, mate)]); mate.swim = 0; mate.y = k.y + 2.6; L.push(['上の階', !kitNear(S, w, mate)]); mate.y = k.y; L.push(['そば', !!kitNear(S, w, mate)]);
      const wall = w.boxes.find(q => { const x = (q.x0 + q.x1) / 2; return q.alive && q.kind === 'wall' && q.z1 - q.z0 < 0.4 && q.x1 - q.x0 > 3 && q.y1 - q.y0 > 2.2 && Math.abs(q.y0 - heightAt(w, x, q.z0 - 0.8)) < 0.4 && Math.abs(q.y0 - heightAt(w, x, q.z1 + 0.8)) < 0.4; }), x = (wall.x0 + wall.x1) / 2;
      Object.assign(k, { x, z: wall.z1 + 0.6, y: heightAt(w, x, wall.z1 + 0.6) }); Object.assign(mate, { x, z: wall.z0 - 0.6, y: heightAt(w, x, wall.z0 - 0.6) }); tick({ [mate.id]: { act: [{ a: 'usebox', k: 'aid', id: k.id }] } }, () => { mate.x = x; mate.z = wall.z0 - 0.6; }); L.push(['壁越し', !mate.act && !kitNear(S, w, mate)]);
      check('敵・壁越し・上の階・泳いでいる間は使えない', L.every(q => q[1]), L.map(q => q.join(' ')).join('・')); S.ammo.length = 0; }
    // 中身を使い切ると消える
    { put(mate, 0, 0); placeAmmo(S, me, 'aidkit', []); const k = S.ammo[0]; Object.assign(k, { x: mate.x + 0.8, z: mate.z, y: mate.y, left: 25 }); mate.hp = 10; for (let i = 0; i < 80; i++) tick(); mate.hp = 10; tick({ [mate.id]: { act: [{ a: 'usebox', k: 'aid', id: k.id }] } }); for (let i = 0; i < 300; i++) tick(); check('中身（体力 400 分）がなくなると箱が消え、そこで終わる', Math.abs(mate.hp - 35) < 0.01 && !S.ammo.length && !mate.act, mate.hp.toFixed(1)); }
    // 保存と復元の途中でも続く
    { placeAmmo(S, me, 'aidkit', []); const k = S.ammo[0]; Object.assign(k, { x: mate.x + 0.8, z: mate.z, y: mate.y }); mate.hp = 40; tick({ [mate.id]: { act: [{ a: 'usebox', k: 'aid', id: k.id }] } }); for (let i = 0; i < 30; i++) tick(); const H = load(JSON.parse(JSON.stringify(dump(G)))), q = H.S.byId[mate.id]; for (let i = 0; i < 60; i++) { tick(); const I = {}; for (const a of H.S.actors) if (a.pid != null) I[a.id] = idle(a); step(H, I); } check('使っている途中で保存して読み込んでも、同じに続く', q.act && Math.abs(q.hp - mate.hp) < 1e-9 && q.hp > 50, `${mate.hp.toFixed(2)} / ${q.hp.toFixed(2)}`); }
  });

  await attempt('撃つボタン', async () => {
    // 使っている間・やめた瞬間・終わった瞬間は撃たない。銃が上がった後、押したままなら撃つ
    const X = field(2), { S, T: [me, mate], tick, put } = X, rows = [];
    placeAmmo(S, me, 'aidkit', []); const k = S.ammo[0], w0 = mate.inv.w[0], so = sprintOutT({ kg: 3 });
    const ready = (hp) => { put(mate, 0, 0); put(me, 6, 0); Object.assign(k, { x: mate.x + 0.8, z: mate.z, y: mate.y, left: 400 }); mate.hp = 100; for (let i = 0; i < 60; i++) tick(); mate.hp = hp; tick({ [mate.id]: { act: [{ a: 'usebox', k: 'aid', id: k.id }] } }); return !!mate.act; };
    for (const mode of ['auto', 'semi']) {
      const M = w0.mode, modes = (await import('../../src/engine/data/weapons.js')).WEAPONS[w0.id].modes; w0.mode = modes.indexOf(mode); if (w0.mode < 0) { w0.mode = M; rows.push([mode, false, 'ない']); continue; }
      // 押したまま
      let on = ready(40); for (let i = 0; i < 20; i++) tick(); let first = null; for (let i = 0; i < 60; i++) { const ev = tick({ [mate.id]: { fire: true } }); if (first == null && ev.some(e => e.e === 'shot' && e.id === mate.id)) first = i; }
      rows.push([mode + ' 押したまま', on && first != null && first >= 5 && first <= 20, first == null ? '撃たない' : (first / 60).toFixed(2) + '秒後']);
      // 短く押しただけ（やめる）: 撃たない
      on = ready(40); for (let i = 0; i < 20; i++) tick(); let n = 0; for (let i = 0; i < 60; i++) n += tick({ [mate.id]: { fire: i < 3 } }).filter(e => e.e === 'shot' && e.id === mate.id).length;
      rows.push([mode + ' 短く押す', on && !mate.act && n === 0, n + '発']);
      w0.mode = M;
    }
    // 終わるのと同じ頃に押す
    let bad = 0, shots = 0; for (let d = -3; d <= 3; d++) { ready(99); let end = null; for (let i = 0; i < 40; i++) { const press = i >= 6 + d, ev = tick({ [mate.id]: { fire: press } }); if (end == null && !mate.act) end = i; if (ev.some(e => e.e === 'shot' && e.id === mate.id)) { shots++; if (end == null || i - end < 5) bad++; break; } } }
    rows.push(['終わる前後 7 通り', bad === 0 && shots === 7, `早すぎる発砲 ${bad}・撃てた ${shots}`]);
    check('使っている間と、やめた・終わった瞬間には発砲しない。押したままなら銃が上がってから撃つ（連射も単発も）。短く押すだけなら撃たない', rows.every(r => r[1]), rows.map(r => r.join(' ')).join('・')); void so;
  });

  await attempt('出血', async () => {
    const X = field(2), { G, S, w, T: [me, mate], foe, tick } = X, hit = (v, wid, part, o = {}) => { const ev = []; applyBulletHit(S, w, v, { wid, owner: foe.id, k: 1, pellet: false, ...o }, part, v.x, v.y + 1, v.z, 0, 0, 1, 20, ev); return ev; };
    let n = 0, b = 0; for (let i = 0; i < 20000; i++) { S.t++; Object.assign(mate, { hp: 100, bleed: 0, down: false, dbno: 0, dbnoCount: 0 }); hit(mate, 'm4a1', ['chest', 'arm', 'leg', 'neck', 'head'][i % 5]); n++; if (mate.bleed > 0) { b++; if (mate.bleed !== WAR_BLEED.rate) b = NaN; } }
    check('倒しきらない 1 発につき 10% で出血（2 万発）', Math.abs(b / n - 0.1) < 0.01, (b / n * 100).toFixed(2) + '%');
    let s = 0, m = 0; for (let i = 0; i < 6000; i++) { S.t++; Object.assign(mate, { hp: 100, bleed: 0 }); for (let k = 0; k < 6; k++) hit(mate, 'm4super', 'chest', { pellet: true, k: 0.5 }); m++; if (mate.bleed > 0) s++; }
    check('散弾は、同じ 1 発の粒をまとめて 1 回だけ決める', Math.abs(s / m - 0.1) < 0.015, (s / m * 100).toFixed(2) + '%');
    // 倒した弾・倒れている間は出血を付けない
    let x = 0; for (let i = 0; i < 400; i++) { S.t++; Object.assign(mate, { hp: 5, bleed: 0, down: false, alive: true, dead: false, dbno: 0, dbnoCount: 0 }); hit(mate, 'm4a1', 'chest'); if (mate.bleed) x++; hit(mate, 'mp5', 'leg', { k: 0.01 }); if (mate.bleed) x++; }
    check('倒した弾と、倒れている間の弾では出血しない', x === 0);
    // 1 秒に 1 減る・包帯で止まる
    Object.assign(mate, { alive: true, dead: false, down: false, hp: 90, bleed: 1, dbno: 0, dbnoCount: 0 }); for (let i = 0; i < 300; i++) tick(); const h = mate.hp; tick({ [mate.id]: { act: [{ a: 'gear', id: 'bandage' }] } }); for (let i = 0; i < 260; i++) tick();
    check('1 秒に 1 減り、包帯で止まる', Math.abs(h - 85) < 0.05 && mate.bleed === 0 && mate.hp === 100, `5秒で ${h.toFixed(2)}・包帯の後 ${mate.hp}`);
    // 射撃場では出血しない
    const R = createGame({ map: 'range', mode: 'war', wmode: 'range', seed: 3, bots: false }); step(R, {}); const d = R.S.actors.find(a => a.dummy); let rb = 0; for (let i = 0; i < 300; i++) { R.S.t++; d.hp = 100; d.alive = true; applyBulletHit(R.S, R.w, d, { wid: 'm4a1', owner: R.S.actors[0].id, k: 1 }, 'chest', d.x, d.y + 1, d.z, 0, 0, 1, 20, []); if (d.bleed) rb++; } check('射撃場では出血しない', rb === 0);
    void G; void me;
  });

  await attempt('水ぎわ', async () => {
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'large', seed: 7, per: 2, roster: [], vehicles: false }), { S, w } = G; step(G, {}); S.m.respawn.length = 0;
    S.actors.forEach((a, i) => { a.ai = null; a.pid = 100 + i; }); const [me, mate] = S.actors.filter(a => a.team === 0); for (const a of S.actors) if (a !== me && a !== mate) { a.alive = false; a.dead = true; }
    const slope = z => w.riverX(z + 0.5) - w.riverX(z - 0.5), at = (z, sd, d) => { const k = slope(z), s = Math.hypot(1, k); return [w.riverX(z) + sd * d / s, z - sd * d * k / s]; }, dep = (x, z) => { const l = w.waterAt(x, z); return l == null ? 0 : l - heightAt(w, x, z); };
    const edge = (z, sd, v) => { for (let d = 45; d > 0; d -= 0.1) if (dep(...at(z, sd, d)) >= v) return d; return null; };
    const reset = () => { for (const a of [me, mate]) Object.assign(a, { alive: true, dead: false, down: false, dbno: 0, dbnoCount: 0, hp: 100, bleed: 0, swim: 0, drag: null, dragBy: null, dragOff: null, act: null, vault: null, air: false, vx: 0, vy: 0, vz: 0, _downUnder: 0, stateT: 0, st: 0 }); };
    const rows = [];
    for (const z of [260, 420, 905]) for (const sd of [-1, 1]) {
      const e = edge(z, sd, 0.25); if (e == null) continue; const toRiver = Math.atan2(at(z, sd, 0)[0] - at(z, sd, 20)[0], at(z, sd, 0)[1] - at(z, sd, 20)[1]);
      // 岸から川へ引きずる
      reset(); let [x, y] = at(z, sd, e + 3); Object.assign(mate, { x, z: y, y: heightAt(w, x, y) }); [x, y] = at(z, sd, e + 2.2); Object.assign(me, { x, z: y, y: heightAt(w, x, y), yaw: toRiver }); down(S, mate); mate.dbno = 1e6; const p = personPoint(S, mate); startDrag(S, me, mate, [p[0] - mate.x, p[2] - mate.z], []); let deep = 0; for (let i = 0; i < 60 * 14; i++) { step(G, { [me.id]: idle(me, { mz: 1, yaw: toRiver }), [mate.id]: idle(mate) }); deep = Math.max(deep, dep(mate.x, mate.z)); if (!mate.alive) break; }
      rows.push([`引きずる z${z}${sd < 0 ? '西' : '東'}`, mate.alive && deep <= 0.26 && me.drag == null, deep.toFixed(2)]);
      // 自分で這って入る
      reset(); [x, y] = at(z, sd, e + 1.2); Object.assign(mate, { x, z: y, y: heightAt(w, x, y), yaw: toRiver }); [x, y] = at(z, sd, 45); Object.assign(me, { x, z: y, y: heightAt(w, x, y) }); down(S, mate); mate.dbno = 1e6; mate.fallYaw = 0; deep = 0; for (let i = 0; i < 60 * 20; i++) { step(G, { [me.id]: idle(me), [mate.id]: idle(mate, { mz: 1, yaw: toRiver }) }); deep = Math.max(deep, dep(mate.x, mate.z)); if (!mate.alive) break; }
      rows.push([`這う z${z}${sd < 0 ? '西' : '東'}`, mate.alive && deep <= 0.26, deep.toFixed(2)]);
      // もう深い所にいる人は、岸へ引き上げられる
      const s0 = edge(z, sd, 0.6); reset(); [x, y] = at(z, sd, s0 - 0.6); Object.assign(mate, { x, z: y, y: heightAt(w, x, y) }); [x, y] = at(z, sd, s0 + 0.2); const out = toRiver + Math.PI; Object.assign(me, { x, z: y, y: heightAt(w, x, y), yaw: out }); down(S, mate); mate.dbno = 1e6; { const q = personPoint(S, mate); startDrag(S, me, mate, [q[0] - mate.x, q[2] - mate.z], []); } for (let i = 0; i < 60 * 12 && mate.alive; i++) { mate._downUnder = 0; step(G, { [me.id]: idle(me, { mz: 1, yaw: out }), [mate.id]: idle(mate) }); if (dep(mate.x, mate.z) <= 0.05) break; }
      rows.push([`上げる z${z}${sd < 0 ? '西' : '東'}`, mate.alive && dep(mate.x, mate.z) <= 0.25, dep(mate.x, mate.z).toFixed(2)]);
    }
    check('倒れた人は、溺れる深さ（0.25m）へ引きずり込めず、自分でも這って入れない。水の中からは引き上げられる', rows.length >= 15 && rows.every(r => r[1]), rows.map(r => r.join(' ')).join('・'));
    // 深い所で倒れたままなら、今までどおり 4 秒で溺れる・泳いでいる間に倒されると死ぬ
    reset(); { const z = 420, s0 = edge(z, 1, 0.8), [x, y] = at(z, 1, s0 - 0.5); Object.assign(mate, { x, z: y, y: heightAt(w, x, y) }); down(S, mate); let n = 0; while (mate.alive && n < 600) { step(G, { [me.id]: idle(me), [mate.id]: idle(mate) }); n++; } reset(); mate.swim = 1; down(S, mate); check('つなぎのほかは今のまま: 深い所で倒れると 4 秒で溺れる・泳いでいる間に倒されると死ぬ', Math.abs(n / 60 - 4) < 0.2 && mate.dead, (n / 60).toFixed(2) + '秒'); }
  });

  await attempt('ボット', async () => {
    const mk = (cls, o = {}) => { const X = field(4, { roster: [{ pid: 0, name: 'P', team: 0, cls: 'assault' }] }), { T } = X; T.forEach((a, i) => { a.warCls = cls[i]; a.warLo = classLoadout(cls[i]); a.inv = makeInventory(a.warLo); a.ai = i || o.all ? { type: 'war', skill: 'normal' } : null; if (i) a.pid = null; }); return X; };
    const go = (X, n, each) => { const L = []; for (let i = 0; i < n; i++) { if (each) each(i); const I = {}; for (const a of X.T.concat(X.foe)) if (a.pid != null) I[a.id] = idle(a); L.push(...step(X.G, I)); } return L; };
    { const X = mk(['assault', 'medic', 'support', 'recon']), [p, med, b2, b3] = X.T; X.put(p, 0, 0); X.put(med, 0, 6); X.put(b2, 30, 0); X.put(b3, 32, 0); Object.assign(p, { hp: 35, bleed: 1, dbnoCount: 1, stepOK: true }); p.inj.leg = 1; const L = go(X, 60 * 14); check('ボットの衛生は、傷ついた人へ歩いて来て、キットを持って治す（体力・出血・脚・段階）', p.hp > 99 && p.bleed === 0 && p.inj.leg === 0 && p.dbnoCount === 0 && L.some(e => e.e === 'medkit' && e.id === med.id), `体力 ${p.hp.toFixed(0)}・脚 ${p.inj.leg}・段階 ${p.dbnoCount}`); }
    { const X = mk(['assault', 'medic', 'support', 'recon']), [p, med, b2, b3] = X.T; X.put(p, 60, 0); X.put(med, 0, 0); X.put(b2, 0, 4); X.put(b3, 2, 4); for (const b of [b2, b3]) { b.hp = b.maxHp * 0.4; b.inv.gear = b.inv.gear.filter(g => g.id !== 'bandage'); } go(X, 60 * 25); check('ボットの衛生は、ボットの仲間も治す（人だけの特別扱いをやめた）', b2.hp > b2.maxHp * 0.84 && b3.hp > b3.maxHp * 0.84, [b2.hp, b3.hp].map(v => v.toFixed(0)).join('/')); }
    { const X = mk(['assault', 'medic', 'support', 'recon']), [p, med] = X.T; X.put(p, 60, 0); X.put(med, 0, 0); X.put(X.T[2], 40, 0); X.put(X.T[3], 42, 0); med.hp = 40; go(X, 60 * 6); check('ボットの衛生は、自分も治す', med.hp > 95, med.hp.toFixed(0)); }
    { const X = mk(['assault', 'medic', 'support', 'recon']), [p, med, b2, b3] = X.T; X.put(p, 0, 3); X.put(med, 0, 0); X.put(b2, 3, 3); X.put(b3, -3, 3); let put = false, used = 0; const L = go(X, 60 * 30, (i) => { if (i === 0) for (const a of [p, b2, b3]) { a.hp = a.maxHp * 0.3; if (a !== p) a.inv.gear = a.inv.gear.filter(g => g.id !== 'bandage'); } if ((X.S.ammo || []).some(q => q.kit)) put = true; if ([b2, b3].some(b => b.act && b.act.k === 'aid')) used++; }); check('傷ついた人が 3 人いると、ボットの衛生はキットを手に持って置き、傷ついたボットは近づいて使う', put && used > 0 && med.inv.gear.find(g => g.id === 'aidkit').n === 0 && L.some(e => e.e === 'ammoBox' && e.k === 'place' && e.kit), `置いた ${put}・使っていた ${(used / 60).toFixed(1)}秒`); }
    { const X = mk(['assault', 'assault', 'support', 'recon']), [p, b1] = X.T; X.put(p, 40, 0); X.put(b1, 0, 0); X.put(X.T[2], 50, 0); X.put(X.T[3], 52, 0); placeAmmo(X.S, p, 'aidkit', []); Object.assign(X.S.ammo[0], { x: b1.x + 1, z: b1.z, y: b1.y }); b1.hp = 30; let on = false; for (let i = 0; i < 600 && !on; i++) { go(X, 1); on = !!(b1.act && b1.act.k === 'aid'); } const h0 = b1.hp; pvpDamage(X.S, b1, 5, X.foe, 'chest', 0, 1, [], 'bullet'); go(X, 3); check('ボットも、撃たれると使うのをやめる', on && !b1.act, `使っていた ${on}・体力 ${h0.toFixed(0)}`); }
  });
  void MEDKIT;
  return done();
}
