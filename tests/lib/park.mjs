// 試験の準備: 枠の乗り物を、出撃の画面と同じ仕組みで本陣の置き場に出す。
//  第4段階 作業6.10 から、試合の始めに乗り物は 1 台もない。車を使う試験は、試合を作った直後にこれを呼ぶ
import { takeVeh } from '../../src/war/vehicles.js';
// 全部の枠の乗り物を出す（{ S, w } か試合）
export function park(G) {
  const { S, w } = G;
  for (let t = 0; t < 2; t++) for (const g of (S.m.gar && S.m.gar[t]) || []) takeVeh(S, w, t, g.k, null);
  return G;
}
// 画面の試験用: ほかの分隊の味方のボット 1 人に、出撃の予約（gar:種類）で乗って出てもらい、降ろして元の場所へ戻す（そばにいると、
//  試す人が運転した車に乗ってきて、空いた席を使う）。ボットはその車を運転しない。チケットは減らさない。出た車の番号を返す
//  stay: 降ろさず、運転席に乗せたままにする（出撃の画面で、味方の車の空き席を選ぶ試験用）
export async function parkInPage(page, kind = 'car', stay = false) {
  await page.evaluate((kind) => {
    const { S, p } = window.__app.game, far = (a) => Math.hypot(a.x - p.x, a.z - p.z), L = S.actors.filter(a => a.team === p.team && a.squad !== p.squad && a.pid == null && !a.veh && a.alive && !a.down);
    const b = L.sort((q, r) => far(r) - far(q) || q.id - r.id)[0];
    window.__park = { id: b.id, pid: b.pid, ai: b.ai, tk: S.m.tickets[p.team], at: { x: b.x, y: b.y, z: b.z, yaw: b.yaw } };
    Object.assign(b, { pid: 990, ai: null, alive: false, dead: true, deployAt: 'gar:' + kind });
    S.m.respawn = S.m.respawn.filter(q => q.id !== b.id); S.m.respawn.push({ id: b.id, at: S.t });
  }, kind);
  const h = await page.waitForFunction((stay) => {
    if (window.__run) window.__run(1);
    const { S, p } = window.__app.game, k = window.__park, b = S.actors.find(a => a.id === k.id); if (!b.veh) return 0;
    const v = S.veh.find(q => q.id === b.veh.id); if (stay) { S.m.tickets[p.team]++; delete window.__park; return v.id; } v.seats[0] = null; v.noB = S.t + 60 * 3600; S.m.tickets[p.team]++;
    Object.assign(b, { veh: null, seatK: 0, mountW: null, pid: k.pid, ai: k.ai, deployAt: null, ...k.at }); delete window.__park; return v.id;
  }, stay, { timeout: 60000 });
  return h.jsonValue();
}
