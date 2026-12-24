import { parkInPage } from './park.mjs';
// SP-079 は実時間の描画速度に依存させず、物理の 2.2 秒以内の変位を測る。
// 低速描画時は1フレームに最大4ステップ進む。期限をまたいだ場合は直前の計測を使う。
// 期限を越えたフレームの値は、どちらの期限にも遡って使わない。
export function sampleDrive(n) {
  const run = window.__sp079, { S, p } = window.__app.game;
  if (!run || p.veh?.id !== n.id || p.veh.seat !== 0) throw new Error('運転席での W 入力を確認できない');
  const v = S.veh.find(q => q.id === n.id);
  const sample = {
    ms: performance.now() - run.at, steps: S.t - run.start, dt: S.dt,
    mv: Math.hypot(v.x - n.x, v.z - n.z),
  };
  const limit = Math.round(2.2 / S.dt);
  if (sample.ms <= 2200) run.wall = sample;
  if (sample.steps <= limit) run.last = sample;
  if (sample.steps >= limit) {
    if (!run.last) throw new Error('走行時間内の計測なし');
    return run.last;
  }
}

export function wallVerdict(wall) {
  return { ...wall, label: '走行 2200 ms 以内に 3 m 超（最終観測）', ok: wall.ms <= 2200 && wall.mv > 3 };
}

async function drive(page, near, timing) {
  await page.evaluate(() => {
    window.addEventListener('keydown', e => {
      if (e.code === 'KeyW') window.__sp079 = {
        start: window.__app.game.S.t, at: performance.now(), wall: { ms: 0, steps: 0, mv: 0 },
      };
    }, { once: true });
  });
  try {
    await page.keyboard.down('KeyW');
    const sample = await page.waitForFunction(sampleDrive, near, { timeout: 90000 });
    timing.drive = await sample.jsonValue();
    return timing.drive;
  } finally {
    await page.keyboard.up('KeyW');
    const wall = await page.evaluate(() => {
      const value = window.__sp079?.wall;
      delete window.__sp079;
      return value;
    });
    if (wall) timing.wall = wallVerdict(wall);
  }
}

export async function runSP079({ page, center, tapAt, shot, rec }) {
  const timing = {};
  await parkInPage(page, 'car'); // 試合の始めに車はないので、出撃の画面と同じ仕組みで出す（第4段階 作業6.10）
  const name = '乗り物: 車のそばで「乗る」→ 運転席・乗り物の HUD（降りるの場所が歩兵と別・撃つボタンを隠す・車の様子・席の一覧）→ W で進む → 席の一覧で助手席へ → 降りる';
  try {
    const near = await page.evaluate(() => { const g = window.__app.game, p = g.p, v = g.S.veh.find(q => q.team === p.team && q.type !== 'quad'); p.x = v.x + Math.cos(v.yaw) * 2; p.z = v.z - Math.sin(v.yaw) * 2; p.y = v.y + 0.1; return { id: v.id, x: v.x, z: v.z }; });
    await page.waitForFunction(() => document.querySelector('#hud .hb[data-btn="veh"]:not(.na)'));
    const b0 = await page.evaluate(() => { const b = document.querySelector('#hud .hb[data-btn="veh"]'); const r = b.getBoundingClientRect(); return { na: b.classList.contains('na'), lb: b.textContent, x: r.left, y: r.top }; });
    await tapAt(await center('#hud .hb[data-btn="veh"]'), 81);
    await page.waitForFunction(id => {
      const v = window.__app.game.p.veh;
      return v?.id === id && v.seat === 0 && document.querySelector('#hud.inveh .hud-veh.on');
    }, near.id);
    const in1 = await page.evaluate(() => { const g = window.__app.game, b = document.querySelector('#hud .hb[data-btn="veh"]'), r = b.getBoundingClientRect(); return { veh: g.p.veh, cls: document.querySelector('#hud').className, panel: document.querySelector('#hud .hud-veh.on') ? document.querySelector('#hud .hud-veh').textContent : '', fire: getComputedStyle(document.querySelector('#hud .hb[data-btn="fire"]')).visibility, lb: b.textContent, x: r.left, y: r.top }; });
    const { mv, steps: ticks, dt, ms } = await drive(page, near, timing);
    await shot('WAR-乗り物-運転');
    // 席: 車の席の見取り図で助手席を押す（12-04 10:53）
    const seatsTxt = await page.evaluate(() => [...document.querySelectorAll('#hud .hud-seats .sm-s')].map(e => e.getAttribute('aria-label')).join('/'));
    await tapAt(await center('#hud .hud-seats .sm-s[data-btn="seat1"]'), 84);
    await page.waitForFunction(id => {
      const v = window.__app.game.p.veh;
      return v?.id === id && v.seat === 1;
    }, near.id);
    const seat = await page.evaluate(() => window.__app.game.p.veh && window.__app.game.p.veh.seat);
    await page.waitForTimeout(1500);
    await tapAt(await center('#hud .hb[data-btn="veh"]'), 83);
    await page.waitForFunction(() => !window.__app.game.p.veh && !document.querySelector('#hud.inveh'));
    const out = await page.evaluate(() => ({ veh: window.__app.game.p.veh, cls: document.querySelector('#hud').className }));
    await rec('大規模戦', name,
      !b0.na && /乗る/.test(b0.lb) && in1.veh && in1.veh.seat === 0 && /inveh/.test(in1.cls) && /LUV|AMV/.test(in1.panel) && in1.fire === 'hidden' && /降りる/.test(in1.lb) && Math.hypot(in1.x - b0.x, in1.y - b0.y) > 20 && mv > 3 && seat === 1 && /1 運転/.test(seatsTxt) && /2 助手/.test(seatsTxt) && !out.veh && !/inveh/.test(out.cls),
      `乗る ${JSON.stringify(b0)}・中 ${JSON.stringify({ ...in1, cls: undefined })}・走行 ${ms.toFixed(1)} ms / ${ticks}ステップ（${(ticks * dt).toFixed(3)}秒）・進んだ ${mv.toFixed(3)}m・席の一覧 ${seatsTxt}・席 ${seat}・降りた ${!out.veh}`, timing);
  } catch (error) {
    await rec('大規模戦', name, false, error.message.split('\n')[0], timing);
  }
}
