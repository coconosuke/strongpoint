// 指の速度は7.5 CSS px/sに固定。イベントの時刻だけを揺らし、その時点の位置を渡す。
// 補間器単体で、最初の1秒を除いた3秒間の各フレームを理論値と比較する。
import { LookResampler } from '../src/ui/lookres.js';
import { VERSION } from '../src/engine/data/version.js';

function measure(fps, hz, amplitude) {
  const dt = 1000 / fps, period = 1000 / hz, speed = 0.0075;
  let errors = 0, zeros = 0, reverse = 0, frames = 0, worst = 0, maxErr = 0;
  for (let seed = 3; seed <= 22; seed++) {
    let state = seed;
    const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 2 ** 32;
    const times = Array.from({ length: hz * 4 }, (_, i) => (i + 1) * period + (2 * random() - 1) * amplitude);
    const r = new LookResampler();
    let j = 0, last = 0, total = 0;
    for (let i = 0; i <= fps * 4; i++) {
      const now = dt * i + 2.5;
      while (j < times.length && times[j] <= now) {
        r.add((times[j] - last) * speed, 0, times[j], j === 0 ? 0 : undefined);
        last = times[j++];
      }
      const v = r.take(now)[0];
      total += v;
      if (i <= fps) continue;
      const delta = v / (dt * speed) - 1;
      errors += delta ** 2;
      frames++;
      worst = Math.max(worst, Math.abs(delta));
      if (!v) zeros++;
      if (v < 0) reverse++;
    }
    total += r.take(4050)[0];
    maxErr = Math.max(maxErr, Math.abs(total - last * speed));
  }
  return { fps, hz, amplitude, frames, rmsPct: 100 * Math.sqrt(errors / frames),
    zeros, reverse, worstPct: 100 * worst, maxErr };
}
const results = [];
for (const fps of [30, 60, 120]) for (const hz of [60, 120]) for (const amplitude of [0.5, 1, 2]) {
  results.push(measure(fps, hz, amplitude));
}
console.log(JSON.stringify({ VERSION, results }));
