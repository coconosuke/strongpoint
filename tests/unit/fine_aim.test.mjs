import { test, ok, near } from '../lib/t.mjs';
import { Match } from '../../src/app/game.js';
import { DEFAULTS, adsSensK } from '../../src/app/settings.js';
import { LookResampler } from '../../src/ui/lookres.js';

const views = [
  { zoom: 1 }, { zoom: 3, sight: 'prism3' }, { zoom: 6, sight: 'scope6' },
  { zoom: 3, seat: 2 }, { zoom: 4, seat: 1 },
];

// 60px の直線移動。最後の移動で指を離し、以後は新たな入力なし。
function swipe({ sight, seat }, ads, aimAssist, fps, speed, x, y) {
  const settings = { ...DEFAULTS, gyro: 'off', aimAssist, fineAim: 'strong' }; // 旧値が残っても無効
  const p = { alive: true, st: 0, ads, ws: { slot: 0 }, inv: { w: [{ att: { sight } }] } };
  const S = { war: true };
  if (seat != null) { p.veh = { id: 1, seat }; S.veh = [{ id: 1, type: 'm1' }]; }
  // 補助オンでは静止した対象の中央にいる条件を固定し、実際の減速を通す。
  const game = { app: { settings }, p, S, adsOn: true, yaw: 0, pitch: 0, _nearTarget: () => null, _aaWar: () => ({ k: 0, dy: 0, dp: 0 }) };
  const r = new LookResampler(), n = 60 * fps / speed;
  function frame(i) {
    const t = i * 1000 / fps;
    if (i <= n) r.add(x / n, y / n, t);
    const [lookDX, lookDY] = r.take(t);
    Match.prototype._look.call(game, { lookDX, lookDY, mouse: false }, 1 / fps);
  }
  for (let i = 1; i <= n; i++) frame(i);
  // 補間の遅延上限 22ms を過ぎる最初のフレームまでに残量を消化する。
  const end = n + Math.ceil(0.022 * fps);
  for (let i = n + 1; i <= end; i++) frame(i);
  const { yaw, pitch } = game;
  for (let i = end + 1; i <= end + 3; i++) {
    frame(i);
    near(game.yaw, yaw, 1e-12, '離した後の水平ドリフト');
    near(game.pitch, pitch, 1e-12, '離した後の垂直ドリフト');
  }
  return { yaw, pitch };
}

test('T01 歩兵と車両のタッチ回転量は指の移動量に比例し、速度間の差は0.1%以内', () => {
  ok(!('fineAim' in DEFAULTS), '速度依存の設定を復活させない');
  for (const view of views) for (const ads of view.seat == null ? [0, 0.75, 1] : [1]) {
    for (const assist of ['off', 'mid']) for (const [x, y] of [[60, 0], [0, -60], [36, 48]]) {
      const slow = assist === 'mid' && view.seat == null ? 0.75 : 1;
      const k = 0.0052 * adsSensK(DEFAULTS, view.zoom, ads) * slow;
      const angles = [];
      for (const fps of [30, 60, 120]) for (const speed of [30, 180, 900]) {
        const { yaw, pitch } = swipe(view, ads, assist, fps, speed, x, y);
        const label = JSON.stringify({ view, ads, assist, x, y, fps, speed });
        near(yaw, -x * k, 1e-10, label);
        near(pitch, -y * k * 0.9, 1e-10, label);
        angles.push(Math.hypot(yaw, pitch));
      }
      const min = Math.min(...angles);
      ok((Math.max(...angles) - min) / min <= 0.001, '回転量の相対差');
    }
  }
});
