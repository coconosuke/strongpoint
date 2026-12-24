// 作業7.5: コンクエストの終わり方。時間切れ・残りの多い側の勝ち・画面の数字が同じなら引き分け・同じこまで両方 0 も引き分け。
//   node tests/stage4.mjs 7.5
import { suite } from './lib.mjs';
import { createGame, step } from '../../src/engine/engine.js';
import { WAR_MODES } from '../../src/engine/modes/war.js';

const LIMIT = WAR_MODES.conquest.time;
const make = (size = 'medium', wmode = 'conquest') => createGame({ map: 'riverbend', mode: 'war', wmode, size, seed: 7, roster: [{ pid: 0, name: 'P', team: 0 }], bots: false });
// 残り left 秒の所から進め、終わりの知らせと、終わるまでのこま数を返す
function end(G, tickets, left, n = 240) {
  const { S } = G, m = S.m; S.t = m.startT + Math.round((m.timeLimit - left) / S.dt); m.flags.forEach(f => { f.owner = -1; f.prog = 0; }); m.tickets = tickets.slice();
  for (let i = 1; i <= n; i++) { const e = step(G, {}).filter(q => q.e === 'matchend'); if (e.length) return { ...e[0], at: i, n: e.length, over: m.over, winner: m.winner }; }
  return null;
}
export default async function () {
  const { check, attempt, done } = suite('7.5', 'コンクエストの終わり方');
  await attempt('時間切れ', () => {
    for (const [size, T] of [['medium', 500], ['large', 800]]) {
      const G = make(size); check(`${size}: 始めの枚数は変えていない・時間切れは ${LIMIT / 60} 分`, G.S.m.tickets0 === T && G.S.m.timeLimit === LIMIT, `${G.S.m.tickets0}枚・${G.S.m.timeLimit / 60}分`);
      const rows = [[[300, 120], 0], [[120, 300], 1], [[1, 0.4], -1], [[0.4, 1.2], 1], [[212.3, 212.9], -1], [[213, 212.9], -1], [[213.1, 213], 0], [[500, 500], -1]].map(([t, w]) => { const e = end(make(size), t, 1); return { t, w, got: e && [e.win, e.why, e.at, e.n] }; });
      check(`${size}: 時間が来たら、残りの多い側の勝ち。画面の数字（切り上げ）が同じなら引き分け`, rows.every(r => r.got && r.got[0] === r.w && r.got[1] === 'time' && r.got[3] === 1 && r.got[2] >= 60 && r.got[2] <= 61), rows.map(r => `${r.t.join('/')}→${r.got && r.got[0]}`).join(' '));
    }
    const G = make(), e = end(G, [300, 120], 2, 118); check('時間が来る前には終わらない（残り 2 秒から 118 こま）', e === null && !G.S.m.over);
    for (let i = 0; i < 4; i++) step(G, {}); const w = G.S.m.winner; for (let i = 0; i < 60; i++) step(G, {}); check('終わりの知らせは 1 回だけで、結果は後から変わらない', G.S.m.over && w === 0 && G.S.m.winner === 0);
  });
  await attempt('チケット切れ', () => {
    const rows = [[[0, 40], 1], [[40, 0], 0], [[0, 0], -1]].map(([t, w]) => { const e = end(make(), t, 600, 5); return { t, w, got: e && [e.win, e.why, e.at] }; });
    check('0 になった側の負け。同じこまで両方 0 なら引き分け（前はチーム 1 の勝ちになった）', rows.every(r => r.got && r.got[0] === r.w && r.got[1] === 'tickets' && r.got[2] === 1), rows.map(r => `${r.t.join('/')}→${r.got && r.got[0]}`).join(' '));
    const e = end(make(), [0, 40], 1 / 60, 3); check('時間切れと同じこまでチケットが切れたら、チケットの負けが先', e && e.win === 1 && e.why === 'tickets', e && `${e.win} ${e.why}`);
    // 本当の流れで 0 にする: 両軍が最後の 1 枚で同時に出撃し直す
    const G = createGame({ map: 'riverbend', mode: 'war', wmode: 'conquest', size: 'medium', seed: 7, roster: [] }), { S } = G, m = S.m; for (let i = 0; i < 120; i++) step(G, {});
    const a = S.actors.find(q => q.team === 0), b = S.actors.find(q => q.team === 1); m.flags.forEach(f => { f.owner = -1; f.prog = 0; }); m.tickets = [1, 1]; for (const x of [a, b]) { x.alive = false; x.dead = true; m.respawn.push({ id: x.id, at: S.t + 5 }); }
    let k = null; for (let i = 0; i < 60 && !k; i++) k = step(G, {}).find(q => q.e === 'matchend') || null; check('両軍が最後の 1 枚で同じこまに出撃しても、引き分けになる', k && k.win === -1 && k.why === 'tickets', k && `${k.win} ${k.why}`);
  });
  await attempt('ほかのモード', () => {
    const d = make('small', 'domination').S.m, t = make('small', 'tdm').S.m, r = createGame({ map: 'range', mode: 'war', wmode: 'range', seed: 2, roster: [{ pid: 0, name: 'P', team: 0 }] }).S.m;
    check('ドミネーション 15 分・TDM 10 分・射撃場は終わらない（変えていない）', d.timeLimit === 900 && t.timeLimit === 600 && !r.timeLimit, [d.timeLimit, t.timeLimit, r.timeLimit].join('/'));
  });
  return done();
}
