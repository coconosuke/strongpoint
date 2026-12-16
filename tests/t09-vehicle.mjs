// T09: 同じ指移動・同じセンサー値で、補助に関係なく車内の入力が固定値になることを検査。
import fs from 'node:fs';
import { Match } from '../src/app/game.js';
import { DEFAULTS } from '../src/app/settings.js';
import { VERSION, COMPAT } from '../src/engine/data/version.js';
import { VEH, seatView } from '../src/war/vehicles.js';
import { environment } from './lib/report.mjs';

const root = new URL('../', import.meta.url);
const out = new URL('test-results/T09/', root);
fs.mkdirSync(out, { recursive: true });
const machine = { ...environment(root.pathname, [], {}), command: 'node tests/t09-vehicle.mjs' };
const strengths = { off: 1, weak: 0.85, mid: 0.75, strong: 0.65, max: 0.55 };
const rows = [], groups = {};
const start = performance.now();
function record(group, key, actual, expected) {
  const ok = actual.length === expected.length && actual.every((v, i) =>
    v === expected[i] || (typeof v === 'number' && typeof expected[i] === 'number' && Math.abs(v - expected[i]) < 1e-12));
  const counts = groups[group] ??= { total: 0, failed: 0 };
  counts.total++;
  if (!ok) counts.failed++;
  rows.push({ group, key, actual, expected, ok });
}

function match(type, seat, settings) {
  // 大規模戦は war と pvp がともに真。視点の座標と目の高さを固定し、実際の _nearTarget を通す。
  const p = { team: 0, alive: true, st: 0, ads: 0, ws: { slot: 0 }, inv: { w: [{}] },
    veh: { id: 1, seat }, _capT: 1, _eye: [0, 1.2, 0] };
  const S = { t: 1, war: true, pvp: true, actors: [p], veh: [{ id: 1, type }] };
  return Object.assign(Object.create(Match.prototype), {
    app: { settings: { ...DEFAULTS, ...settings }, input: {} }, p, S,
    yaw: 0, pitch: 0, adsOn: false, acts: [], au: { sfx() {} },
  });
}

const buttons = ['vL', 'vR', 'vF', 'vB'];
const sticks = [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [0.3, 0.4], [-0.3, 0.4], [0.3, -0.4], [-0.3, -0.4]];
function drive(type, seat, aimAssist) {
  for (const vehCtl of ['stick', 'arrows']) {
    const g = match(type, seat, { vehCtl, aimAssist });
    const arrows = vehCtl === 'arrows' && seat === 0;
    for (let i = 0; i < (vehCtl === 'stick' ? (seat === 0 ? sticks.length : 1) : 16); i++) {
      const hold = new Set(buttons.filter((_, bit) => vehCtl === 'arrows' && (i & (1 << bit))));
      const [mx, mz] = vehCtl === 'stick' && seat === 0 ? sticks[i] : [0, 0];
      const cmd = g._command({ mx, mz, hold, fire: false, sprint: false });
      const axis = arrows ? [Number(hold.has('vR')) - Number(hold.has('vL')),
        Number(hold.has('vF')) - Number(hold.has('vB'))] : [mx, mz];
      record(vehCtl, [type, seat, aimAssist, i], [g._arrowDrive(), cmd.mx, cmd.mz], [arrows, ...axis]);
    }
  }
}

// 各設定の有効なジャイロ成分は意図した差。補助による減速や乗車前の係数の持越しは認めない。
const optics = { gun: 0.576, cmdr: 0.6, tgun: 0.45 }; // 2.5倍は2倍の0.72×2/2.5
const profiles = [
  { gyro: 'off' }, { gyro: 'ads', gyroSens: 1.25, gyroInvX: true },
  { gyro: 'always', gyroSens: 0.55, gyroInvY: true },
];
function look(type, seat, aimAssist, profile, ads, fps, scene) {
  const g = match(type, seat, { aimAssist, ...profile });
  const view = seatView(g.S, g.p), zoomed = ads && view in optics;
  const inp = { lookDX: 10, lookDY: -8, gyroX: 0.6, gyroY: -0.3, mouse: false };
  if (scene === 'target') g.S.actors.push({ team: 1, alive: true, x: 0, y: 0, z: 20 });
  if (scene === 'boarding') {
    // 直前の歩兵フレームで補助を発生させ、同じMatchのまま乗車する。
    const vehicle = g.p.veh;
    g.p.veh = null;
    g._aaWar = () => ({ k: 0, dy: 0, dp: 0 });
    g._look({ ...inp, lookDX: 0, lookDY: 0, gyroX: 0, gyroY: 0 }, 1 / fps);
    if (g.aaK !== strengths[aimAssist]) throw Error('歩兵の補助係数不一致 ' + aimAssist);
    g.p.veh = vehicle;
  }
  g.adsOn = ads;
  g._look(inp, 1 / fps);
  const k = 0.0052 * (view in optics ? (zoomed ? optics[view] : 0.8) : 1);
  const useGyro = profile.gyro === 'always' || (profile.gyro === 'ads' && zoomed);
  const scale = useGyro ? profile.gyroSens * Math.PI / 180 * (zoomed ? 0.7 : 1) : 0;
  const yaw = -10 * k + (profile.gyroInvX ? -0.6 : 0.6) * scale;
  const pitch = 8 * k * 0.9 + (profile.gyroInvY ? 0.3 : -0.3) * scale;
  record(scene, [type, seat, aimAssist, profile.gyro, ads, fps], [g.yaw, g.pitch, g.aaK], [yaw, pitch, 1]);
}

let seats = 0;
for (const [type, def] of Object.entries(VEH)) for (const seat of def.seats.keys()) {
  seats++;
  for (const assist of Object.keys(strengths)) {
    drive(type, seat, assist);
    for (const profile of profiles) for (const ads of [false, true]) for (const fps of [15, 60]) {
      for (const scene of ['clear', 'target', 'boarding']) look(type, seat, assist, profile, ads, fps, scene);
    }
  }
}
const result = { machine, VERSION, COMPAT, types: Object.keys(VEH).length, seats, profiles, groups,
  ms: performance.now() - start, steps: 0, total: rows.length, failed: rows.filter(r => !r.ok).length };
console.log(result.VERSION, result.types, seats, groups, result.ms.toFixed(1), 'ms / 0 ステップ');
fs.writeFileSync(new URL('vehicle.json', out), JSON.stringify({ ...result, rows }));
if (result.failed || result.types !== 9 || seats !== 48) process.exitCode = 1;
