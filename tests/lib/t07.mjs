// 操作ごとに指の担当を明示する。ボタンの実装や実測した hold から期待値を作らない。
export function cases(scene, points) {
  const rows = [];
  const add = (name, steps, settings = {}) => rows.push({ name, steps, settings });
  const point = p => typeof p === 'string' ? points[p] : p;
  const down = (role, id = 1, at = role) => ({ type: 'down', id, at: point(at), role });
  const move = (at, role, id = 1, extra = {}) => ({ type: 'move', id, at: point(at), role, ...extra });
  const up = (id = 1) => ({ type: 'up', id });
  const cancel = { type: 'cancel' }; // CDP の touchCancel は接触中の全指が対象
  const shift = (b, dx, dy) => ({ x: points[b].x + dx, y: points[b].y + dy });
  if (scene === 'range') {
    add('通常解除・ADS長押し', [down('ads'), up()]);
    add('通常解除・移動を離して視点を継続', [
      down('stick'), move(shift('stick', 0, -36), 'stick', 1, { axis: [0, 1] }),
      down('look', 2), up(), move(shift('look', 36, 0), 'look', 2), up(2),
    ]);
    add('ドラッグ・ADSの余白内から外へ、戻っても再押下なし', [
      down('ads'), move(shift('ads', -points.ads.radius - 7, 0), 'ads'),
      move(shift('ads', -points.ads.radius - 22, 0), 'slid'), move('ads', 'slid'), up(),
    ]);
    add('ドラッグ・右射撃の外でも保持して視点移動', [
      down('fire'), move(shift('fire', -110, -35), 'fire'), up(),
    ]);
    add('ドラッグ・円形メニューを開き中央で解除', [
      down('nade'), move(shift('nade', 0, 60), 'nade', 1, { radial: true }),
      move('nade', 'nade', 1, { radial: true }), up(),
    ]);
    add('OS取消・円形メニューを閉じ選択しない', [
      down('nade'), move(shift('nade', 0, 65), 'nade', 1, { radial: true }), cancel,
    ]);
    add('OS取消・ダッシュ固定を有効にしても移動を解除', [
      down('stick'), move(shift('stick', 0, -115), 'stick', 1, { axis: [0, 1], sprint: true }), cancel,
    ], { stickLock: true });
    add('OS取消・視点とADSと射撃を同時解除', [
      down('look'), down('ads', 2), down('fire', 3), move(shift('look', 26, 0), 'look'), cancel,
    ]);
    add('画面端・視点を右端から上端、左端、下端へ', [
      down('look', 1, { x: 843, y: 190 }), move({ x: 470, y: 0 }, 'look'),
      move({ x: 0, y: 185 }, 'look'), move({ x: 430, y: 389 }, 'look'), up(),
    ]);
    add('画面端・左端から移動し下端で取消', [
      down('stick', 1, { x: 0, y: 250 }), move({ x: 0, y: 389 }, 'stick', 1, { axis: [0, -1] }), cancel,
    ]);
    for (const first of [1, 2]) {
      add('指の交差・移動と視点を左右交換し' + (first === 1 ? '移動' : '視点') + 'から解除', [
        down('stick', 1, { x: 230, y: 200 }), down('look', 2, { x: 560, y: 200 }),
        move({ x: 590, y: 200 }, 'stick', 1, { axis: [1, 0] }),
        move({ x: 165, y: 200 }, 'look', 2), up(first),
        first === 1 ? move({ x: 125, y: 200 }, 'look', 2) : move({ x: 630, y: 200 }, 'stick', 1, { axis: [1, 0] }),
        up(3 - first),
      ]);
    }
    for (const adsBefore of [false, true]) {
      rows.push({ name: 'OS取消・ADS両方で' + (adsBefore ? '照準済み' : '未照準') + 'から押下',
        steps: [down('ads'), cancel], settings: { adsMode: 'mixed' }, adsBefore });
    }
  } else {
    for (const [from, to, name] of [['vL', 'vR', '左→右'], ['vR', 'vL', '右→左'], ['vF', 'vB', '前→後'], ['vB', 'vF', '後→前']]) {
      add('逆矢印・' + name, [down(from), move(to, to), up()]);
    }
    add('通常解除・前進と左を別々に解除', [down('vF'), down('vL', 2), up(), up(2)]);
    add('画面端・左矢印を外れて左端で解除', [down('vL'), move({ x: 0, y: points.vL.y }, 'slid'), up()]);
    add('ドラッグ・前進を外れ中立を経て後退', [down('vF'), move({ x: 400, y: 160 }, 'slid'), move('vB', 'vB'), up()]);
    add('OS取消・逆矢印に移ってから2本同時解除', [down('vR'), down('vB', 2), move('vL', 'vL'), cancel]);
    for (const [a, b, name] of [['vL', 'vR', '左右'], ['vF', 'vB', '前後']]) {
      const overlap = move(shift(b, 12, 0), b);
      add('指の交差・' + name + 'を交換し先の指を残す', [
        down(a), down(b, 2), overlap, move(a, a, 2), up(2), up(),
      ]);
      add('指の交差・' + name + 'で重なった指を1本だけ離す', [
        down(a), down(b, 2), overlap, up(), up(2),
      ]);
    }
  }
  return rows;
}

// ページ内でゲームが処理済みのイベントと、実際に消費した入力・コマンドを観測。
export function observe() {
  const { input, game } = window.__app;
  let events, cancelled, edges, cmd, dx, dy, started, tick;
  // 真横の移動で mz が -0 になる。向きとしては +0 と同じ中立。
  const direction = v => v === 0 ? 0 : Math.sign(v);
  window.addEventListener('touchcancel', e => {
    // Chromiumは最初に触れた要素ごとに通知する。changedTouches には他の要素の指も含まれる。
    const targetIds = Array.from(e.changedTouches).filter(t => t.target === e.target).map(t => t.identifier);
    if (cancelled) cancelled.push({ trusted: e.isTrusted, targetIds });
  });
  const state = () => ({
    ptr: [...input.ptr].map(([id, p]) => [id, p.kind === 'btn' ? p.btn : p.kind]),
    hold: [...input.hold].sort(), stick: input.stick?.id ?? null,
    down: Array.from(document.querySelectorAll('#hud .hb.down'), e => e.dataset.btn).sort(),
    radial: input.radial?.btn ?? null, axis: [direction(input.mx), direction(input.mz)],
    touches: input._touchN, diag: { ...input.diag }, pending: input.lk.pending(),
  });
  for (const type of ['down', 'move', 'up', 'cancel']) {
    window.addEventListener('pointer' + type, e => {
      if (!events || e.pointerType !== 'touch') return;
      events.push({ type, id: e.pointerId, trusted: e.isTrusted, x: e.clientX, y: e.clientY,
        ms: performance.now() - started, steps: game.S.t - tick, ...state() });
    });
  }
  const take = input.take;
  input.take = function () {
    const result = take.call(this);
    if (events) {
      dx += result.lookDX;
      dy += result.lookDY;
      for (const e of result.edges) edges.push([e.b, e.k, !!e.slid]);
    }
    return result;
  };
  // T07-05/06: CDPの往復中に長押しになる場合がある。ドラッグ前の各更新を記録する。
  const menuFrames = [];
  const processEdges = game._edges;
  game._edges = function (i) {
    const result = processEdges.call(this, i);
    const p = [...input.ptr.values()].find(p => p.btn === 'nade' && !p.moved);
    if (p && events) menuFrames.push({
      heldMs: input._lastTake - p.tp, steps: game.S.t - tick, radial: input.radial?.btn ?? null,
      longs: i.edges.filter(e => e.b === 'nade' && e.k === 'long').length,
    });
    return result;
  };
  const command = game._command;
  game._command = function (i) {
    const result = command.call(this, i);
    const { mx, mz, ads, fire, sprint } = result;
    cmd = { axis: this._arrowDrive() ? [mx, mz] : [direction(mx), direction(mz)], ads, fire, sprint };
    return result;
  };
  window.__t07 = {
    begin({ settings, adsBefore }) {
      if (adsBefore !== undefined) game.adsOn = adsBefore;
      Object.assign(window.__app.settings, { adsMode: 'hold', stickLock: false }, settings);
      menuFrames.length = 0;
      events = []; cancelled = []; edges = []; dx = dy = 0; tick = game.S.t; started = performance.now();
      return { ...state(), ads: game.adsOn };
    },
    read() {
      return { ...state(), cmd, menuFrames: menuFrames.splice(0), events: events.splice(0), cancelled: cancelled.splice(0), edges: edges.splice(0), dx, dy,
        ms: performance.now() - started, steps: game.S.t - tick, arrowDrive: game._arrowDrive() };
    },
  };
  const points = { stick: { x: 150, y: 290 }, look: { x: 560, y: 190 } };
  for (const b of ['ads', 'fire', 'nade', 'vL', 'vR', 'vF', 'vB']) {
    const r = document.querySelector('#hud .hb[data-btn="' + b + '"]').getBoundingClientRect();
    points[b] = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), radius: Math.round(r.width / 2) };
  }
  return points;
}
