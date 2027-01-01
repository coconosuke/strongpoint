// 体の状態の時間の進み: 怯み・閃光・ガス・電撃銃・耳鳴り・制圧・エイムパンチ・出血・行動不能・ダウン
import { killActor, fatal } from './combat.js';
import { WAR_DOWN, DBNO, downSec } from './data/down.js';
import { holdProt } from '../war/base.js';
import { calmDown } from '../war/suppress.js';

export const WAR_DOWN_T = WAR_DOWN[0]; // 1 回目に倒れていられる秒（残りの帯の全体）
export function stepStatus(S, w, dt, ev) {
  for (const a of S.actors) {
    if (a.isDrone) continue;
    if (a.stun > 0) a.stun = Math.max(0, a.stun - dt);
    if (a.flash > 0) a.flash = Math.max(0, a.flash - dt);
    if (a.gas > 0) a.gas = Math.max(0, a.gas - dt);
    if (a.tased > 0) { a.tased = Math.max(0, a.tased - dt); }
    if (a.deaf > 0) a.deaf = Math.max(0, a.deaf - dt);
    if (a.spawnProt > 0 && !(S.war && holdProt(S, a))) a.spawnProt = Math.max(0, a.spawnProt - dt);
    if (a.spot > 0) a.spot = Math.max(0, a.spot - dt);
    if (S.war) calmDown(S, a, dt); else a.supp *= Math.pow(0.25, dt);
    a.flinch *= Math.pow(0.004, dt);
    if (!a.alive) continue;
    // 出血（隊員・PvE）。止血するまで毎秒1.9HP
    if (a.bleed > 0 && !a.down) {
      a.hp -= a.bleed * dt;
      if (a.hp <= 0) {
        a.hp = 0; const by = a.lastHit ? S.byId[a.lastHit.by] : null;
        // 大規模戦: 失血でも、撃たれた時と同じに倒れる（段階が 1 つ進む。4 回目・泳いでいる間は死ぬ）
        if (S.war) fatal(S, a, by, '', Math.sin(a.yaw), Math.cos(a.yaw), ev, 'bleed'); else killActor(S, a, by, ev, 'bleed');
        continue;
      }
    }
    if (a.down) {
      a.downT += dt;
      if (S.pvp && a.dbno > 0) {
        // ダウン: 20HP が約20秒で尽きる（傷を押さえると半分の速さ = 動かないとき）。
        //  大規模戦は回ごとに 30・20・10 秒（data/down.js）。起こしてもらっている間は減らない
        if (!(S.war && a.revT != null && S.t - a.revT <= 1)) a.dbno -= dt * (S.war ? DBNO / downSec(a) : a.spd < 0.05 ? 0.6 : 1.0);
        if (a.dbno <= 0) { const by = a.lastHit ? S.byId[a.lastHit.by] : null; killActor(S, a, by, ev, 'bleed'); }
      } else if (!S.pvp && a.bleedOut > 0 && !a.cuffed && !a.reported) {
        a.bleedOut -= dt;
        if (a.bleedOut <= 0) { const by = a.lastHit ? S.byId[a.lastHit.by] : null; killActor(S, a, by, ev, 'bleed'); }
      }
    }
  }
}
