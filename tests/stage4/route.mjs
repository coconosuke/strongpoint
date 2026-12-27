// 作業17。実際の入力を作る所まで通し、敵と用事を別方向に置いて行き先を区別する。
import { suite } from './lib.mjs';
import { arena, clearAt } from './throw.mjs';
import { walk } from '../../src/war/nav.js';
import { heightAt } from '../../src/war/world.js';
import * as AI from '../../src/war/ai.js';
import * as drivers from '../../src/war/drivers.js';
import { makeVehicle } from '../../src/war/vehicles.js';

export default async function () {
  const { check, attempt, done } = suite('17', '車の出口・道の先の物陰・救助とキットと要請の途中');
  const X = arena(), { S, w, R } = X;
  const [a, mate] = S.actors.filter(q => q.team === 0), foe = S.actors.find(q => q.team === 1);
  let x, z;
  outer: for (let i = R[0] + 50; i < R[2] - 50; i += 10) for (let j = R[1] + 50; j < R[3] - 50; j += 10) {
    if (clearAt(X, i, j, 14) && clearAt(X, i + 10, j, 3)) { x = i; z = j; break outer; }
  }
  if (x == null) throw Error('空き地がない');
  S.t = 1200;
  await attempt('車の出口', () => {
    const car = (dz, type = 'humvee') => makeVehicle(S, type, 0, x, z + dz, 0, w);
    const v = car(0), front = car(5), back = car(-5);
    X.only(a); X.cls(a, 'assault'); X.full(a); X.wake(a); X.put(a, x - 2, z, 0);
    const board = (pending = false) => {
      S.t += 180;
      while ((S.t + a.id) % 6 !== 1) S.t++;
      S.m.cmdT = S.t;
      if (pending) S.m.departT = S.t; // 今のこまは別の車を調べた
      Object.assign(a.ai, { board: v.id, wheel: true });
      return JSON.stringify(AI.warThink(S, w, S.dt)[a.id].act || []).includes('vehIn');
    };
    check('前後に空車が密着していれば運転しない', !board());
    back.z -= 25;
    check('出口の確認待ちの車は候補に残し、確認前には乗らない', !board(true) && a.ai.board === v.id);
    check('後ろに出られれば乗る', board());
    back.z += 25;
    const goal = { id: 'test', x, z: z + 250, r: 15 };
    const retries = () => {
      const d = a.ai.drv = { v: v.id, ph: 'go', t: S.t, g: goal.id };
      return Array.from({length: 3}, () => {
        // 同じ場所で10秒を越えた場面を3回。各回とも直進の道を受け取った状態から。
        d.mk = [x,z,S.t]; S.t += 601;
        Object.assign(d, { path: [[x,z],[x,z+15],[x,z+30]], i: 0, rev: 0, q: null, mq: null });
        return drivers.driverThink(S,w,a,v,{},S.dt,goal,null) === 'exit';
      });
    };
    const stuck = retries();
    check('乗った後に空車でふさがれたら3回目に降りる', stuck.join() === 'false,false,true', stuck);
    front.seats[0] = mate.id; back.z -= 25;
    check('同じ重さの車の列で待つ間は3回で降りない', !retries().some(Boolean));
    front.z += 30;
    const b = car(5, 'quad');
    const avoids = tries => {
      a.ai.drv = { v: v.id, ph: 'go', t: S.t, tries };
      drivers.driverThink(S,w,a,v,{},S.dt,goal,null);
      return !!S.m.vq.find(q => q.id === a.id).car?.some(c => Math.abs(c[1] - b.z) < 3);
    };
    check('普段は押せる軽い車も頼み直す道ではよける', !avoids(0) && avoids(1));
    S.m.vq = []; X.clear();
  });
  await attempt('道に沿って進む途中の実際の物陰', () => {
    let picked = 0, wrong = 0, blocked = 0;
    const goal = {id:'test', x:x + 180,z,r:10};
    S.m.sqGoal[a.team + ':' + a.squad] = goal;
    // いったん北か南へ進んでから東へ向かう道。地図上の別々の出発点で試す。
    for (let n = 0; n < 150; n++) {
      // 2m格子の中心を使い、格子の丸めと探索範囲を分ける。
      const px = Math.floor(x / 2) * 2 + 1 + n % 10 * 16, pz = Math.floor(z / 2) * 2 + 1 + Math.floor(n / 10) * 16;
      if (!clearAt(X,px,pz)) continue;
      S.t += 6; S.m.cmdT = S.t;
      X.put(a,px,pz,0);
      goal.x = px + 180; goal.z = pz;
      S.m.intel[a.team] = new Map([[foe.id,{x:px+60,z:pz,t:S.t}]]);
      const sign = n % 2 ? -1 : 1, via = [px+50,pz];
      Object.assign(a.ai,{board:null, bound:null, lane:{f:goal.id,via}, path:[[px,pz+20*sign],via], pathTo:via, pathT:S.t, pi:0, repath:false});
      AI.warThink(S,w,S.dt);
      const q = a.ai.bound;
      if (!q || q.until <= S.t) continue; // 候補なしの時刻印は物陰ではない
      picked++;
      if (Math.hypot(q.x-px,q.z-pz-14*sign) > 10.01) wrong++;
      if (walk(w,px,pz+14*sign,heightAt(w,px,pz+14*sign),q.x,q.z,0.26) == null) blocked++;
    }
    check('道の14m先から10m以内の物陰を選ぶ', picked > 0 && wrong === 0, {picked,wrong});
    check('道の先からまっすぐ歩ける物陰だけを選ぶ', picked > 0 && blocked === 0, {picked,blocked});
  });
  // 旧版では上の動作比較まで。新設の計算単体は対象外と明記する。
  if (!AI.routeAhead) console.log('旧版には道沿いの計算なし。計算単体3件は未実行');
  else await attempt('道沿い', () => {
    const p = { x: 12, z: 20, ai: { path: [[10,20],[12,20],[12,28],[30,28]], pi: 1, pathTo: [30,28] } };
    check('折れ曲がった道を8mと6m進んだ所から探す', AI.routeAhead(p,[30,28]).join() === '18,28');
    check('古い行き先の道なら先に道を作り直す', AI.routeAhead(p,[50,28]) == null);
    p.x = 28; p.z = 28; p.ai.pi = 3;
    check('道が14mより短ければ終点まで', AI.routeAhead(p,[30,28]).join() === '30,28');
  });

  const scene = (job, mode) => {
    X.clear(); X.only(a, mate, foe); X.wake(a);
    for (const b of [a, mate, foe]) { X.cls(b, b === a && job === 'ammo' ? 'support' : 'assault'); X.full(b); }
    X.put(a, x, z, 0); X.put(mate, x + 10, z, 0); X.put(foe, x, z + (mode === '近い' ? 20 : mode === '遠くで継続' ? 400 : 61), 0);
    S.t += 120;
    while ((S.t + a.id) % 6 !== 1) S.t++;
    S.m.cmdT = S.t;
    a.lastHit = mode === '被弾' ? { by: foe.id, t: S.t - 1 } : null;
    Object.assign(a.ai, { tgt: foe.id, seenT: S.t, see0: S.t - (mode.endsWith('継続') ? 100 : 30),
      tgtPos: [foe.x, foe.y, foe.z], path: null, pathTo: null, reviving: null, req: null, kitGo: null, boxGo: null, threat: null });
    S.ammo = [];
    if (job === '救助') {
      Object.assign(mate, { down: true, hp: 0, dbno: 30, dbnoCount: 1, fallYaw: 0 });
      a.ai.reviving = mate.id;
    } else if (job === 'キット' || job === '処置中') {
      a.hp = 40;
      S.ammo.push({ id: 55, x: mate.x, y: mate.y, z, team: a.team, left: 8, kit: true });
      a.ai.kitGo = 55; a.ai.kitTo = S.t + 600;
      if (job === '処置中') a.act = { kind: 'box', k: 'aid', id: 55 };
    } else {
      a.ai.req = { id: mate.id, k: job, n: 0, until: S.t + 600, walking: true, yaw: 0, x: mate.x, y: mate.y, z };
    }
    const inp = AI.warThink(S, w, S.dt)[a.id];
    if (job === '処置中') return !JSON.stringify(inp.act || []).includes('cancel');
    const g = a.ai.pathTo;
    return !!g && Math.hypot(g[0] - mate.x, g[1] - z) < 4;
  };
  for (const job of ['救助','キット','処置中','follow','guard','medic','ammo']) {
    await attempt(job, () => {
      for (const mode of ['一瞬','近い','継続','遠くで継続','被弾']) {
        const go = scene(job, mode);
        check(job + '・' + mode + (mode === '一瞬' ? 'なら続ける' : 'なら戦う'), go === (mode === '一瞬'));
      }
    });
  }
  await attempt('★23 生け垣の手前の道の終点', () => {
    const Y = arena('large'), {S,w} = Y, a = S.actors.find(q => q.team === 0);
    for (const [x,z,tx,tz] of [[931,1013,945.08,1012.79],[959,965,959,978]]) {
      Y.clear(); Y.only(a); Y.wake(a); Y.full(a); Y.cls(a,'assault'); Y.put(a,x,z,0);
      S.t += 600; S.m.cmdT = S.t;
      const via = [tx,tz];
      S.m.sqGoal[a.team + ':' + a.squad] = {id:'test',x:tx+100,z:tz,r:5};
      Object.assign(a.ai,{path:[[x,z]], pathT:S.t, pi:0, pathTo:via, lane:{f:'test',via}, repath:false, bound:null});
      const u = AI.warThink(S,w,S.dt)[a.id], end = a.ai.path.at(-1);
      check('手前で道が終わっても行き先までつなぎ直して歩く ' + [x,z],
        Math.hypot(u.mx,u.mz) > 0.3 && Math.hypot(tx-end[0],tz-end[1]) < 0.1, {end, points:a.ai.path.length});
    }
  });
  return done();
}
