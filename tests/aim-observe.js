// ホーム画面版の調査用。配布コードには読み込まない。見回し用の指1本で試す。
// 判定はブラウザが配ったイベントだけを対象にする。ゲームの入力や設定には触れない。
(() => {
  const active = new Map();
  const stats = { down: 0, moves: 0, fractionalMoves: 0, withSamples: 0, preciseSamples: 0,
    up: 0, changedAtUp: 0, cancel: 0, concurrent: false };
  const types = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'];
  const finer = (a, b) => Number.isInteger(a) && a !== b && Math.abs(a - b) < 1;
  function count(e) {
    if (e.pointerType !== 'touch') return;
    const { pointerId: id, clientX: x, clientY: y } = e;
    const prev = active.get(id);
    if (e.type === 'pointerdown') {
      stats.down++;
      active.set(id, { x, y });
      if (active.size > 1) stats.concurrent = true;
    } else if (prev && e.type === 'pointermove') {
      stats.moves++;
      if (!Number.isInteger(x) || !Number.isInteger(y)) stats.fractionalMoves++;
      const last = e.getCoalescedEvents?.().at(-1);
      if (last) {
        stats.withSamples++;
        if (last.timeStamp === e.timeStamp && (finer(x, last.clientX) || finer(y, last.clientY))) stats.preciseSamples++;
      }
      active.set(id, { x, y });
    } else if (prev) {
      if (e.type === 'pointerup') {
        stats.up++;
        if (x !== prev.x || y !== prev.y) stats.changedAtUp++;
      } else stats.cancel++;
      active.delete(id);
    }
  }
  const stop = () => {
    for (const type of types) window.removeEventListener(type, count, true);
    active.clear();
    clearTimeout(timer);
    console.log('STRONGPOINT aim', JSON.stringify(stats));
  };
  for (const type of types) window.addEventListener(type, count, { passive: true, capture: true });
  const timer = setTimeout(stop, 30000);
  return stop;
})()
