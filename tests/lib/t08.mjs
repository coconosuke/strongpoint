// ブラウザー内で起動。入力を取り出したフレームと、HUD更新後の状態を同じ時計で観測する。
export function observe() {
  const { game: g, input } = window.__app;
  const { p, S } = g;
  const home = { x: p.x, y: p.y, z: p.z };
  const stick = document.querySelector('#hud .hud-stick');
  const reload = document.querySelector('#hud [data-btn="reload"]');
  const progress = reload.querySelector('.rl-prog .f');
  let trace;
  const stamp = () => ({ ms: performance.now() - trace.start, steps: S.t - trace.tick });
  const state = () => ({
    ...stamp(), sprint: !!p.sprint, armed: input.sprintArm, locked: input.sprintLock,
    wait: stick.classList.contains('spr-wait'), ads: p.ads, adsOn: g.adsOn, lean: p.lean, side: g.leanSide,
    ws: p.ws.st, mag: p.inv.w[0].mag, remaining: p.ws.t, duration: p.ws.rd,
    ring: reload.classList.contains('rl-on') ? 1 - parseFloat(progress.style.strokeDashoffset) / 113.1 : null,
    stick: input.stick?.id ?? null, hold: [...input.hold], touches: input._touchN, pointers: input.ptr.size,
  });
  const listeners = new AbortController();
  for (const type of ['pointerdown', 'pointerup', 'pointercancel']) {
    window.addEventListener(type, e => {
      if (trace) trace.contacts.push({ ...stamp(), type, id: e.pointerId, trusted: e.isTrusted, t: e.timeStamp });
    }, { signal: listeners.signal });
  }
  const take = input.take;
  input.take = function () {
    const i = take.call(this);
    if (trace) {
      for (const { b, k, dur } of i.edges) trace.edges.push({ ...stamp(), b, k, dur });
      if (i.sprPress) trace.presses.push({ ...stamp(), n: i.sprPress });
    }
    return i;
  };
  const events = g._events;
  g._events = function (list) {
    if (trace) for (const e of list) {
      const mine = ['spot', 'order'].includes(e.e) ? e.by === p.id : e.id === p.id;
      if (mine && ['spot', 'order', 'reload', 'reloadx', 'reloaded', 'throw'].includes(e.e)) {
        trace.events.push({ ...stamp(), e: e.e, id: e.id, f: e.f, under: e.under, type: e.type });
      }
    }
    return events.call(this, list);
  };
  const hud = g._hud;
  g._hud = function (dt) {
    const result = hud.call(this, dt);
    if (trace) trace.frames.push(state());
    return result;
  };
  window.__t08 = {
    begin({ adsMode, leanMode, refill, reposition }) {
      Object.assign(window.__app.settings, { adsMode, leanMode });
      if (reposition) Object.assign(p, home);
      if (refill) p.inv.w[0].mag = 3;
      trace = { start: performance.now(), tick: S.t, contacts: [], edges: [], presses: [], events: [], frames: [] };
    },
    state,
    dispose() {
      listeners.abort();
      input.take = take;
      g._events = events;
      g._hud = hud;
      delete window.__t08;
    },
    end() {
      const result = { ...trace, final: state() };
      trace = null;
      return result;
    },
  };
}

// 待機時間やフレーム数から短押しを推定せず、入力側で確定した種類・持続時間を調べる。
export function checkTrace(trace, taps, checks) {
  const { contacts, edges, frames, final } = trace;
  const active = new Set();
  checks['指ごとに押下と解放が対応'] = contacts.length > 0 && contacts.every(c => {
    if (!c.trusted || c.type === 'pointercancel') return false;
    if (c.type === 'pointerup') return active.delete(c.id);
    if (active.has(c.id)) return false;
    active.add(c.id);
    return true;
  }) && !active.size;
  checks['全指解除'] = final.touches === 0 && final.pointers === 0 && !final.hold.length &&
    final.stick === null && !final.armed && !final.locked && !final.sprint && !final.adsOn && final.side === 0;
  checks['更新と計測'] = final.ms > 0 && final.steps > 0 && frames.length > 0;
  for (const b of new Set(taps)) {
    const actual = edges.filter(e => e.b === b);
    const count = taps.filter(t => t === b).length;
    checks[b + ' 短押し'] = actual.length === 2 * count && actual.every((e, i) =>
      i % 2 === 0 ? e.k === 'down' : e.k === 'tap' && e.dur > 0 && e.dur < 360);
  }
}

export function checkProgress(trace, cancelled, checks) {
  const { frames, events, presses, final } = trace;
  const loading = frames.filter(f => f.ws === 'reload');
  // HUDは200分割で更新し、円周113.1のオフセットを小数第1位に丸める。
  checks['進捗表示と停止'] = loading.length >= 2 && loading.every(f => !f.sprint && f.ring !== null && f.mag === 3 &&
    f.duration > 0 && Math.abs(f.ring - (1 - f.remaining / f.duration)) < 0.006);
  checks['進捗は単調増加'] = loading.length >= 2 && loading.every((f, i) => !i || f.ring >= loading[i - 1].ring) &&
    loading.at(-1).ring > loading[0].ring;
  checks['終了後は非表示'] = frames.every(f => f.ws === 'reload' || f.ring === null) && final.ring === null;
  checks['走行再入力の回数'] = presses.length === (cancelled ? 2 : 1) && presses.every(p => p.n === 1);
  checks['取消と完了の区別'] = events.filter(e => e.e === 'reload').length === 1 &&
    events.filter(e => e.e === 'reloadx').length === Number(cancelled) &&
    events.filter(e => e.e === 'reloaded').length === Number(!cancelled);
  checks['弾数'] = cancelled ? final.mag === 3 : final.mag > 3;
}
