// 配布物は読み取り専用。手元の計測ページと自動走行に同じ観測点を使う。
import fs from 'node:fs';
import path from 'node:path';

export const root = path.resolve(import.meta.dirname, '..');
export const device = path.join(root, 'test-results/T12/device');
export const protocol = { schema: 'T12.1', map: 'riverbend', wmode: 'conquest', seed: 7, team: 0,
  sizes: { medium: 64, large: 128 }, minutes: 30 };

function install(config) {
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;top:max(3px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:9999;white-space:nowrap;background:#10202e;color:white;border-radius:6px;font:13px system-ui';
  document.body.append(bar);
  function button(label, action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = 'font:600 13px system-ui;background:#10394b;color:white;padding:7px 12px;border:1px solid #64cfcd;border-radius:6px';
    b.textContent = label;
    b.onclick = action;
    bar.append(b);
    return b;
  }
  const now = () => performance.now();
  const buckets = [], events = [], presses = [];
  let wasAlive = false;
  let selected, session, status, end, lastDraw, oldStep, oldTime, bin, current, draws = 0;
  function stats(values) {
    const n = values.length;
    if (!n) return { n, mean: null, p50: null, p95: null, p99: null, max: null };
    const sorted = [...values].sort((a, b) => a - b);
    const at = p => sorted[Math.ceil(n * p) - 1];
    return { n, mean: values.reduce((a, b) => a + b, 0) / n, p50: at(.50), p95: at(.95), p99: at(.99), max: at(1) };
  }
  function summary(b) {
    const ms = b.toMs - b.fromMs;
    return { ...b, ms, drawFps: ms > 0 ? 1000 * b.draws / ms : null,
      over50: b.samples.drawGapMs.filter(t => t > 50).length,
      samples: Object.fromEntries(Object.entries(b.samples).map(([k, v]) => [k, stats(v)])) };
  }
  function startBin() {
    return { fromMs: oldTime, toMs: oldTime, steps: 0, draws: 0, deployFrames: 0, vehicleFrames: 0,
      spawns: 0, damageCalls: 0, changed: 0, resolution: {}, samples: { drawGapMs: [], frameCpuMs: [], simMs: [],
        aiMs: [], movementMs: [], renderMs: [], damageCallMs: [], pressToTakeMs: [] } };
  }
  function report() {
    return { config, build: window.__BUILD, session, end, events, pendingPresses: presses.length,
      buckets: bin ? [...buckets, summary(bin)] : buckets };
  }
  function save() {
    if (!session) return;
    const link = document.createElement('a');
    link.download = 'T12-' + selected + '-' + Date.now() + '.json';
    link.href = URL.createObjectURL(new Blob([JSON.stringify(report(), null, 2)], { type: 'application/json' }));
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  function stop(reason) {
    if (!session || end) return;
    end = { reason, ms: now() - session.startMs, utc: new Date().toISOString() };
    status.textContent = 'T12 ' + (reason === 'duration' ? '30分' : '中断') + '・JSON保存';
  }
  for (const [size, n] of Object.entries(config.sizes)) {
    const b = button('T12・' + n + '人', () => {
      const a = window.__app;
      if (selected || a?.screens?.cur !== 'title') return;
      selected = size;
      bar.replaceChildren();
      status = button('本陣から出撃', save);
      const getSeed = a._seed;
      a._seed = () => config.seed;
      try { a.startWar({ map: config.map, wmode: config.wmode, team: config.team, size }); } finally { a._seed = getSeed; }
    });
    b.dataset.size = size;
  }
  document.addEventListener('visibilitychange', () => {
    if (session && !end) events.push({ ms: now() - session.startMs, state: document.visibilityState });
  });
  window.__t12 = {
    report, save, get draws() { return draws; },
    begin(g) {
      current = null;
      if (!selected || end) return;
      if (!session) {
        if (!g.p.alive || g.hud.deployOn) return;
        const a = g.app, s = a.settings;
        oldStep = g.S.t;
        oldTime = 0;
        session = { size: selected, actors: g.S.actors.length, seed: g.S.seed, map: g.S.map, mode: g.S.m.mode,
          team: g.p.team, startStep: oldStep, startMs: now(), utc: new Date().toISOString(),
          viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, ua: navigator.userAgent,
          quality: s.quality, fps: s.fps, scale: s.scale, autoRes: s.autoRes, showFps: s.showFps,
          internalMemoryBytes: null, internalTemperatureC: null, batteryPercent: null };
        bin = startBin();
      }
      current = { aiMs: 0, movementMs: 0, damage: [], changed: 0 };
    },
    add(key, ms, changed) {
      if (!current) return;
      if (key === 'damage') {
        current.damage.push(ms);
        if (changed) current.changed++;
      } else current[key] += ms;
    },
    drawn(ms) { if (current) current.drawn = ms; },
    press() { if (session && !end) presses.push(now()); },
    take(t) { while (presses.length) bin.samples.pressToTakeMs.push(t - presses.shift()); },
    frame(g, tf, sim, render) {
      if (!current) return;
      const t = now(), a = g.app, s = bin.samples;
      bin.toMs = t - session.startMs;
      bin.steps += g.S.t - oldStep;
      oldStep = g.S.t;
      if (g.hud.deployOn) bin.deployFrames++;
      if (g.p.veh) bin.vehicleFrames++;
      if (g.p.alive && !wasAlive) bin.spawns++;
      wasAlive = g.p.alive;
      s.frameCpuMs.push(t - tf);
      s.simMs.push(sim);
      s.aiMs.push(current.aiMs);
      s.movementMs.push(current.movementMs);
      bin.damageCalls += current.damage.length;
      bin.changed += current.changed;
      s.damageCallMs.push(...current.damage);
      const drawn = current.drawn;
      if (drawn != null) {
        if (lastDraw != null) s.drawGapMs.push(drawn - lastDraw);
        lastDraw = drawn;
        bin.draws++;
        draws++;
        s.renderMs.push(render);
        const key = a.canvas.width + 'x' + a.canvas.height + '@' + a.dyn.i;
        bin.resolution[key] = (bin.resolution[key] || 0) + 1;
      }
      // 件数はメモリ使用量ではない。区間末尾の状態を比較用に残す。
      bin.objects = { actors: g.S.actors.length, boxes: g.w.boxes.length, items: g.S.items.length };
      oldTime = bin.toMs;
      if (Math.floor(oldTime / 60000) > Math.floor(bin.fromMs / 60000) || g.done) {
        const { x, z } = g.p;
        bin.endpoint = { x, z, nearby50m: g.S.actors.filter(p => p !== g.p && p.alive &&
          Math.hypot(p.x - x, p.z - z) <= 50).length };
        buckets.push(summary(bin));
        if (oldTime >= config.minutes * 60000 || g.done) {
          bin = null;
          stop(g.done ? 'match-end' : 'duration');
        } else bin = startBin();
      }
      if (!end) {
        const label = 'T12 ' + Math.floor(oldTime / 60000) + '分・JSON保存';
        if (label !== status.textContent) status.textContent = label;
      }
      current = null;
    },
    stop,
  };
}

export function makePage() {
  let html = fs.readFileSync(path.join(root, 'dist/claude/preview.html'), 'utf8');
  function splice(marker, replacement) {
    if (html.split(marker).length !== 2) throw new Error('計測箇所を一意に特定できません ' + marker);
    html = html.replace(marker, () => replacement);
  }
  splice('<script>window.__BUILD=', '<script>(' + install + ')(' + JSON.stringify(protocol) + ')</script><script>window.__BUILD=');
  const frame = '    this.time += dt;\n    const app = this.app, st = app.settings;';
  splice(frame, '    const t12Start = performance.now(); __t12.begin(this);\n' + frame);
  const ai = 'const aiIn = S.war ? (mod.think ? mod.think(S, w, dt, ev) : {}) : thinkAll(S, w, dt, ev);';
  splice(ai, 'const aiStart = performance.now(); ' + ai + " __t12.add('aiMs', performance.now() - aiStart);");
  for (const name of ['moveActor', 'separateActors', 'stepVehicles', 'carve', 'collapseBld', 'knockBox', 'breakPane']) {
    const key = ['moveActor', 'separateActors', 'stepVehicles'].includes(name) ? 'movementMs' : 'damage';
    const decl = 'function ' + name + '(';
    splice(decl, decl + '...args) { const t = performance.now(); const value = t12_' + name +
      '(...args); __t12.add("' + key + '", performance.now() - t, value?.length); return value; } function t12_' + name + '(');
  }
  splice('this.drawnAt = ms;', 'this.drawnAt = ms; __t12.drawn(ms);');
  splice('this.diagnostics?.accepted(e);', 'this.diagnostics?.accepted(e); __t12.press();');
  splice('this.diagnostics?.consumed(now);', 'this.diagnostics?.consumed(now); __t12.take(now);');
  const prof = 'P.hud += (tN - tH - P.hud) * k;';
  splice(prof, prof + ' __t12.frame(this, t12Start, tE - tS, tH - tR);');
  splice('this.diagnostics.finish();', "this.diagnostics.finish(); if (this.game?.done || !this.game) __t12.stop('match-end');");
  fs.mkdirSync(device, { recursive: true });
  fs.writeFileSync(path.join(device, 'index.html'), html);
}
if (process.argv[1] === import.meta.filename) makePage();
