// 指番号は操作ごとに固定。Chromium の pointerId は押下位置から別途特定する。
export const fingers = ['stick', 'look', 'ads', 'fire', 'leanR'];
export const labels = { stick: '移動', look: '視点', ads: 'ADS', fire: '射撃', leanR: '右リーン' };

export function matrix() {
  const rows = [];
  for (let mask = 1; mask <= 15; mask++) {
    const roles = fingers.filter((_, i) => mask & (1 << i));
    if (roles.length >= 2) rows.push(roles);
  }
  rows.push(fingers);
  const cases = [];
  for (const roles of rows.sort((a, b) => a.length - b.length)) {
    const orders = [roles, [...roles].reverse()];
    for (const down of orders) for (const up of orders) {
      cases.push({ id: 'T05-' + String(cases.length + 1).padStart(2, '0'), roles, down, up });
    }
  }
  return cases;
}

export function plan({ down, roles, up }, centers) {
  const points = {};
  const events = [];
  const add = (role, type) => events.push({ role, type, id: 21 + fingers.indexOf(role), ...points[role] });
  for (const role of down) {
    points[role] = { ...centers[role] };
    add(role, 'down');
  }
  for (const role of roles) {
    if (role === 'stick') points[role].y -= 32;
    else if (role === 'look') points[role].x += 32;
    else points[role].y += 16;
    add(role, 'move');
  }
  for (const role of up) add(role, 'up');
  return events;
}

// 試験用ページだけで観測。ボタンの押下と解放、長押し、連射を区別する。
export function observe() {
  const { game, input } = window.__app;
  const initialMag = game.p.inv.w[0].mag;
  let trace;
  const stamp = () => ({ ms: performance.now() - trace.start, steps: game.S.t - trace.tick });
  const state = () => ({
    ptr: [...input.ptr].map(([id, p]) => ({ id, role: p.btn || p.kind,
      x: p.kind === 'stick' ? input.stick?.x : p.x, y: p.kind === 'stick' ? input.stick?.y : p.y })),
    hold: [...input.hold], stick: input.stick?.id, mx: input.mx, mz: input.mz,
    firePress: input.firePress, pending: input.lk.pending(), touches: input._touchN,
    diag: { ...input.diag }, ads: game.adsOn, lean: game.leanSide, yaw: game.yaw,
    player: { x: game.p.x, z: game.p.z }, shots: game.p.stats.sh,
  });
  for (const [type, suffix] of Object.entries({ down: 'start', move: 'move', up: 'end', cancel: 'cancel' })) {
    // window のバブル段階ではゲームの pointer リスナーが処理済み。
    window.addEventListener('pointer' + type, e => {
      if (!trace || e.pointerType !== 'touch') return;
      trace.pointers.push({ ...stamp(), type, id: e.pointerId, x: e.clientX, y: e.clientY,
        eventMs: e.timeStamp - trace.start, trusted: e.isTrusted, ...state() });
    }, { passive: true });
    window.addEventListener('touch' + suffix, e => {
      if (!trace) return;
      for (const p of e.changedTouches) trace.contacts.push({ ...stamp(), type, id: p.identifier,
        x: p.clientX, y: p.clientY, active: Array.from(e.touches, t => t.identifier), trusted: e.isTrusted });
    }, { passive: true });
  }
  // フレーム側が消費した実際の入力を採取。元の処理を同じ引数で一度だけ呼ぶ。
  const edges = game._edges;
  game._edges = function (input) {
    const result = edges.call(this, input);
    if (trace) trace.frames.push({ ...stamp(), mx: input.mx, mz: input.mz, dx: input.lookDX, dy: input.lookDY,
      fire: input.fire, hold: [...input.hold], edges: input.edges.map(({ b, k }) => [b, k]),
      ads: this.adsOn, lean: this.leanSide });
    return result;
  };
  window.__t05 = {
    begin() {
      // 試験間で持ち越される切替状態と残弾だけを揃える。指・入力キューには触らない。
      game.adsOn = false;
      game.leanSide = 0;
      game.p.inv.w[0].mag = initialMag;
      trace = { utc: new Date().toISOString(), start: performance.now(), tick: game.S.t, initial: state(), pointers: [], contacts: [], frames: [] };
      const points = { stick: { x: 150, y: 290 }, look: { x: 560, y: 190 } };
      for (const role of ['ads', 'fire', 'leanR']) {
        const r = document.querySelector('#hud [data-btn="' + role + '"]').getBoundingClientRect();
        points[role] = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      }
      for (const [role, { x, y }] of Object.entries(points)) {
        const btn = document.elementFromPoint(x, y)?.closest('[data-btn]')?.dataset.btn;
        if (btn !== (role === 'stick' || role === 'look' ? undefined : role)) throw Error('入力位置を確認できない ' + role);
      }
      return points;
    },
    get count() { return trace.frames.length; },
    end() {
      const data = { ...trace, final: state(), ...stamp() };
      trace = null;
      return data;
    },
  };
}

const button = role => !['stick', 'look'].includes(role);
const same = (a, b) => a.length === b.length && new Set(a).size === a.length && a.every(v => b.includes(v));
const at = (a, b) => a && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

export function audit(test, sent, trace) {
  const { pointers, contacts, frames, initial, final } = trace;
  const pid = new Map(), active = new Map(), issues = [];
  let tracked = 0;
  const last = { Touch: -1, Pointer: -1 };
  for (const [n, e] of sent.entries()) {
    const { role, type, id } = e;
    const before = issues.length;
    const problem = (what, where) => issues.push({ n: n + 1, role, type, what, where });
    if (type === 'down') {
      const down = pointers.find(p => p.type === 'down' && at(p, e));
      if (down) pid.set(role, down.id);
    }
    if (type === 'up') active.delete(role);
    else active.set(role, e);
    const expected = [...active.keys()];
    // 片方のイベントが欠けても、それ以降の指の対応を一つずつずらさない。
    function match(channel, events, key) {
      const hits = events.filter(p => p.type === type && p.id === key);
      if (hits.length !== 1) problem(hits.length ? '二重発火' : '消失', channel);
      if (!hits.length) return;
      const index = events.indexOf(hits[0]);
      if (index <= last[channel] || !at(hits[0], e) || !hits[0].trusted) problem('不一致', channel);
      last[channel] = index;
      return hits[0];
    }
    const touch = match('Touch', contacts, id);
    const p = match('Pointer', pointers, pid.get(role));
    if (touch && !same(touch.active, [...active.values()].map(v => v.id))) problem('不一致', '接触中の指');
    if (p) {
      for (const [key, point] of active) {
        const entry = p.ptr.find(v => v.id === pid.get(key));
        if (entry?.role !== key || !at(entry, point)) problem('消失', 'ptr/' + key);
      }
      if (p.ptr.length > active.size || (type === 'up' && p.ptr.some(v => v.id === pid.get(role)))) problem('残留', 'ptr');
      if (!same(p.hold, expected.filter(button))) problem('不一致', 'hold');
      if (p.stick !== (active.has('stick') ? pid.get('stick') : undefined)) problem('不一致', 'stick');
      if (p.firePress > 1) problem('二重発火', 'firePress');
      if (!active.has('stick') && (p.mx || p.mz)) problem('残留', '移動量');
    }
    if (issues.length === before) tracked++;
  }
  for (const list of [contacts, pointers]) {
    if (list.some(e => e.type === 'cancel')) issues.push({ what: '取消', where: 'cancel' });
    if (list.length > sent.length) issues.push({ what: '余分なイベント', where: 'ブラウザー' });
  }
  const fail = (what, where) => issues.push({ what, where });
  for (const b of fingers.filter(button)) {
    const kinds = frames.flatMap(f => f.edges.filter(([role]) => role === b).map(([, kind]) => kind));
    const want = Number(test.roles.includes(b));
    const downs = kinds.filter(k => k === 'down').length;
    const ups = kinds.filter(k => ['tap', 'up', 'longup'].includes(k)).length;
    if (downs !== want || ups !== want) fail(downs > want || ups > want ? '二重発火' : '消失', b + '/edges');
    if (kinds.filter(k => k === 'long').length > want) fail('二重発火', b + '/long');
    if (kinds.includes('cancel')) fail('取消', b);
  }
  const has = role => test.roles.includes(role);
  if (!frames.some(f => same(f.hold, test.roles.filter(button)) && f.fire === has('fire') &&
      (!has('ads') || f.ads) && (!has('look') || f.dx > 0) && (!has('stick') || f.mz > 0))) fail('消失', '同時入力フレーム');
  if (has('fire') && final.shots === initial.shots) fail('反応なし', '射撃回数');
  if (has('leanR') && !frames.some(f => f.lean === 1)) fail('反応なし', '右リーン');
  if (has('look') && final.yaw === initial.yaw) fail('反応なし', '視点');
  if (has('stick') && final.player.x === initial.player.x && final.player.z === initial.player.z) fail('反応なし', '移動');
  const dx = frames.reduce((s, f) => s + f.dx, 0);
  const dy = frames.reduce((s, f) => s + f.dy, 0);
  if (Math.abs(dx - (has('look') ? 32 : 0)) > 0.01 || Math.abs(dy - (has('fire') ? 16 : 0)) > 0.01) fail('不一致', '視点入力合計');
  if (final.ptr.length || final.hold.length || final.stick != null || final.mx || final.mz ||
      final.touches || final.firePress || final.pending.some(x => Math.abs(x) > 0.01) || frames.at(-1)?.fire) fail('残留', '全解放後');
  for (const key in final.diag) if (final.diag[key] !== initial.diag[key]) fail('診断変化', key);
  return { tracked, total: sent.length, issues, dx, dy };
}
