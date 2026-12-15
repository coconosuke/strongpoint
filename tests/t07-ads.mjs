// 端末の描画速度に左右されず、同一フレーム／別フレームで ADS「両方」の解除を照合する。
import { Match } from '../src/app/game.js';

let total = 0, failed = 0;
for (const initial of [false, true]) {
  for (const split of [false, true]) {
    for (const [end, want] of [['tap', !initial], ['up', false], ['longup', false], ['cancel', initial]]) {
      const start = performance.now();
      const game = Object.assign(Object.create(Match.prototype), {
        app: { settings: { adsMode: 'mixed' }, input: {} }, au: { sfx() {} },
        S: { war: true }, p: { alive: true, ws: {} }, acts: [], adsOn: initial,
      });
      const update = (keys, held) => {
        const input = { edges: keys.map(k => ({ b: 'ads', k })), hold: new Set(held ? ['ads'] : []) };
        game._edges(input);
        return game._command(input).ads;
      };
      const first = !split || update(['down'], true);
      const keys = split ? [] : ['down'];
      if (end === 'longup') keys.push('long');
      const actual = update([...keys, end], false);
      const ok = first && actual === want;
      total++;
      if (!ok) failed++;
      console.log(ok ? 'OK' : 'NG', { initial, split, end, want, actual },
        (performance.now() - start).toFixed(3), 'ms / 0 ステップ');
    }
  }
}
console.log('T07 ADS', (total - failed) + '/' + total);
if (failed) process.exitCode = 1;
