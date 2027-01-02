// 作業25（0.1.161）: 撃たれている間の照準。震えは残すが、指の動きを打ち消さない
//   node tests/stage4.mjs 26
// 期待値は、本人の指示（01-02 03:52）から: エイムの細かさの低下と引っ掛かりをなくす・人もボットも同じ。
//  制圧で照準が震えること（01-01 14:38）は、そのまま。震えの 1 こま（1/60 秒）の動きは、ゆっくり狙う指（1 秒に 1.5 度 = 1 こまに 0.025 度）より小さい
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { makeInventory } from '../../src/engine/actor.js';
import { classLoadout } from '../../src/war/classes.js';
import { heightAt } from '../../src/war/world.js';
import { suppress } from '../../src/war/suppress.js';
import { stepWeapon } from '../../src/engine/weapon.js';

const idle = (a, o = {}) => Object.assign({ mx: 0, mz: 0, yaw: 0.3, pitch: 0, stance: 0, lean: 0, sprint: false, fire: false, ads: true, low: false, act: null }, o);
const q = (A, p) => [...A].sort((a, b) => a - b)[Math.min(A.length - 1, Math.floor(A.length * p))], f3 = (v) => v.toFixed(3), f4 = (v) => v.toFixed(4);
const SLOW = 0.025;

export default function run() {
  const { check, attempt, done } = suite('26', '撃たれている間の照準のなめらかさ');
  const G = createGame({ map: 'riverbend', mode: 'war', size: 'medium', seed: 5, bots: true, roster: [{ pid: 'p1', name: 'P', team: 0 }] }), { S, w } = G; step(G, {});
  const me = S.actors.find(a => a.pid != null), bot = S.actors.find(a => a.pid == null && a.team === 0); for (const a of S.actors) { if (a !== me) a.ai = null; a.alive = a === me; a.dead = a !== me; } for (const v of S.veh) { v.dead = true; v.x = -900; }
  const R = S.m.rect, P = [(R[0] + R[2]) / 2, (R[1] + R[3]) / 2], y = heightAt(w, P[0], P[1]) + 60;
  const arm = (a, gun, cls, sight) => { a.warCls = cls; a.warLo = classLoadout(cls, gun); a.inv = makeInventory(a.warLo); if (sight) a.inv.w[0].att.sight = sight; a.ws.slot = 0; a.ws.st = 'ready'; a.ws.t = 0; };
  // 構えて止まったまま、gap ステップごとに、弾が 1 発そばを通る（強さ I）。sec 秒。1 こまごとの照準の動き（度）
  const fire = (a, gap, I, sec, until = sec) => {
    a.supp = 0; a.supT = null; a.ws.sk = 0; S.t += 600; const d = [], j = [], r = [], lv = []; let p = null, v = null;
    for (let i = 0; i < sec * 60 + 60; i++) { Object.assign(a, { alive: true, dead: false, deployed: true, down: false, x: P[0], y, z: P[1], vx: 0, vz: 0, vy: 0, hp: 100, bleed: 0, spawnProt: 0, hqProt: 0, st: 0, stance: 0, veh: null, spd: 0, fat: 0 }); S.m.respawn.length = 0; if (i >= 60 && i < 60 + until * 60 && (i - 60) % gap === 0) suppress(S, a, I, 1, null); step(G, { [a.id]: idle(a) }); if (i < 60) continue; const n = [a.ws.sx, a.ws.sy]; if (p) { const m = [n[0] - p[0], n[1] - p[1]]; d.push(Math.hypot(...m)); if (v) j.push(Math.hypot(m[0] - v[0], m[1] - v[1])); v = m; } p = n; r.push(Math.hypot(...n)); lv.push(a.supp); }
    return { d, j, r, lv };
  };
  return Promise.resolve().then(async () => {
    await attempt('人', () => {
      arm(me, 'm4a1', 'assault'); const calm = fire(me, 1e9, 0, 8), mg = fire(me, 5, 0.15, 12), one = fire(me, 60, 0.25, 12);
      check('静かな時より震える（制圧の効き目は残っている）。大きさは 0.5 度まで', q(mg.r, 0.5) > q(calm.r, 0.5) * 2 && q(mg.r, 1) < 0.5 && q(mg.r, 1) > 0.15, `静か まん中${f3(q(calm.r, 0.5))}度・撃たれ続けて まん中${f3(q(mg.r, 0.5))}・最大${f3(q(mg.r, 1))}度（強さ ${f3(q(mg.lv, 0.5))}）`);
      for (const [n, o] of [['撃たれ続けて', mg], ['1 秒に 1 発', one]]) { check(`${n}も、1 こまの照準の動きは、ゆっくり狙う指（${SLOW} 度）より小さい`, q(o.d, 1) < SLOW, `最大 ${f4(q(o.d, 1))}・P95 ${f4(q(o.d, 0.95))} 度`); check(`${n}も、弾が通った瞬間に照準が跳ねない（前のこまとの動きの差が 0.004 度まで）`, q(o.j, 1) < 0.004, `最大 ${f4(q(o.j, 1))} 度`); }
      const end = fire(me, 5, 0.15, 14, 5); check('撃たれなくなると、6 秒までに静かな時の震えへ戻る', q(end.d.slice(-120), 1) < q(calm.d, 1) * 1.5, `最後の 2 秒の最大 ${f4(q(end.d.slice(-120), 1))}・静かな時 ${f4(q(calm.d, 1))} 度`);
    });
    await attempt('倍率の高い照準器', () => { arm(me, 'at308', 'recon', 'sniper'); const c = fire(me, 1e9, 0, 8), o = fire(me, 5, 0.15, 12); check('狙撃の照準器でも、震えの分は等倍より小さい角度で、跳ねない', q(o.j, 1) < 0.004 && q(o.d, 1) < SLOW, `1 こま 最大 ${f4(q(o.d, 1))}・差 ${f4(q(o.j, 1))} 度（静かな時 ${f4(q(c.d, 1))}）`); });
    await attempt('ボット', () => {
      // 試合の中のボットは自分で考えて動くので、銃の 1 ステップ（人もボットも通る所）へ、同じ構え・同じ押さえ込まれ方を入れる。番号で波のずれが変わるので、大きさだけを比べる
      const rms = (a) => { arm(a, 'm4a1', 'assault'); Object.assign(a, { alive: true, dead: false, deployed: true, down: false, act: null, sprint: false, st: 0, ads: 1, spd: 0, fat: 0, supp: 0, supT: null }); a.ws.sk = 0; let n = 0, t = 0; for (let i = 0; i < 1500; i++) { S.t++; if (i % 5 === 0) suppress(S, a, 0.15, 1, null); a.ads = 1; stepWeapon(S, w, a, idle(a), S.dt, []); if (i > 300) { n++; t += a.ws.sx ** 2 + a.ws.sy ** 2; } } return Math.sqrt(t / n); }, ra = rms(me), rb = rms(bot);
      check('ボットの震えも、人と同じ大きさ（差 15% まで）', bot.pid == null && ra > 0.1 && Math.abs(rb / ra - 1) < 0.15, `人 ${f3(ra)}・ボット ${f3(rb)} 度`);
    });
    return done();
  });
}
