// node --test tests/t04.mjs — 115件とは別に、計測器と実時間の別集計を検査する。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { sampleDrive, wallVerdict } from './lib/sp079.mjs';
import { installClock, browserRecorder, realTimeChecks, realTimeReport } from './lib/timing.mjs';

function fixture(t) {
  const car = { id: 1, x: 0, z: 0 };
  const S = { t: 100, dt: 1 / 60, veh: [car] };
  const run = { start: S.t, at: performance.now() };
  globalThis.window = { __app: { game: { S, p: { veh: { id: 1, seat: 0 } } } }, __sp079: run };
  t.after(() => { delete globalThis.window; });
  return { run, S, frame(steps, distance) {
    S.t = run.start + steps;
    car.x = distance;
    return sampleDrive({ id: 1, x: 0, z: 0 });
  } };
}

test('低速再生で実時間だけ不合格になる。期限後の距離を遡って使わない', async t => {
  const { run, frame } = fixture(t);
  frame(0, 0);
  await delay(100);
  frame(4, 0.1);
  await delay(2150);
  const drive = frame(132, 10);
  assert.ok(drive.ms > 2200 && drive.steps === 132 && drive.mv > 3);
  const checks = realTimeChecks([{ id: 'SP-079', ok: true, timing: { drive, wall: wallVerdict(run.wall) } }]);
  assert.equal(checks.length, 1);
  assert.equal(checks[0].steps, 4);
  assert.equal(checks[0].ok, false);
  assert.match(realTimeReport(checks), /SP-079 実時間不合格/);
  t.diagnostic(realTimeReport(checks));
});

test('2200 ms は含む。3 m ちょうどは不合格。132ステップをまたぐときは直前を使う', t => {
  let ms = 0;
  t.mock.method(performance, 'now', () => ms);
  const { run, frame } = fixture(t);
  ms = 2200;
  frame(130, 3);
  ms = 2200.01;
  const drive = frame(134, 3.1);
  assert.equal(drive.steps, 130);
  assert.equal(drive.mv, 3);
  assert.equal(run.wall.ms, 2200);
  assert.equal(wallVerdict(run.wall).ok, false);
  assert.equal(wallVerdict({ ms: 2200, mv: 3.001 }).ok, true);
  assert.equal(wallVerdict({ ms, mv: 3.001 }).ok, false);
});

test('待機の例外が捕捉されても実時間不合格を保存。試合変更と再読み込みでステップを失わない', async t => {
  const { S } = fixture(t);
  installClock();
  const page = {
    evaluate: fn => fn(),
    waitForFunction: async () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); },
    waitForSelector: async () => {},
  };
  const rows = [];
  const rec = browserRecorder(page, (group, name, ok, detail, timing) => rows.push({ ok, timing }), S.t);
  window.__t04.point('開始');
  S.t += 7;
  window.__t04.point('中間');
  await page.waitForFunction(() => false).catch(() => {});
  window.__app.game.S = { t: 2 };
  await rec('試験', '例外捕捉', true);
  assert.equal(rows[0].timing.steps, 9);
  assert.equal(rows[0].timing.points[1].steps, 7);
  window.__app.game.S.t += 5;
  await rec.beforeReload();
  window.__app.game = null;
  installClock();
  await rec('試験', '再読み込み', true);
  assert.equal(rows[1].timing.steps, 5);
  assert.deepEqual(realTimeChecks(rows).map(c => c.ok), [false]);
});
