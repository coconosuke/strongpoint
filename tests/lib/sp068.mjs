// 押下・最後の移動をブラウザーが受け取った時点を基準にする。
export function observeSP068() {
  const g = window.__app.game;
  const start = {};
  const mark = e => {
    const key = e.type === 'touchstart' ? 'down' : 'move';
    start[key] = { ms: performance.now(), steps: g.S.t };
    window.__t04.point(e.type);
  };
  const controller = new AbortController();
  for (const type of ['touchstart', 'touchmove']) {
    window.addEventListener(type, mark, { capture: true, signal: controller.signal });
  }
  window.addEventListener('touchend', () => {
    controller.abort();
    window.__t04.point('touchend');
    delete window.__sp068;
  }, { once: true, capture: true });

  window.__sp068 = key => {
    const at = start[key];
    if (!at) return null;
    const r = document.querySelector('#hud .hud-under'), f = document.querySelector('#hud [data-btn="fire"]');
    const a = r?.getBoundingClientRect(), b = f.getBoundingClientRect();
    const ctr = a && Math.hypot(a.x + a.width / 2 - (b.x + b.width / 2), a.y + a.height / 2 - (b.y + b.height / 2)) < 3 && a.width > b.width;
    const ring = key === 'down'
      ? !window.__nadeSeen && r?.classList.contains('on') && !r.classList.contains('arm') && ctr
      : r?.classList.contains('arm');
    const updated = key === 'down' ? g.p.ws.cook != null : f.classList.contains('under') && /下投げ/.test(f.textContent);
    return { ms: performance.now() - at.ms, steps: g.S.t - at.steps, ring: !!ring, ok: !!ring && updated };
  };
}

export async function sampleSP068(page, key, samples) {
  const down = key === 'down';
  const delay = down ? 250 : 100;
  const label = (down ? '押下' : '移動') + '後の旧観測（待機指定 ' + delay + ' ms）';
  await page.waitForTimeout(delay);
  const old = await page.evaluate(k => window.__sp068(k), key);
  if (!old) return false;
  samples.push({ ...old, label });
  // 輪は入力時に変わる。更新済みなら失敗でも再試行しない。
  if (!old.ring || old.steps > 0) return old.ok;
  // 未更新の場合だけステップの進行を待つ。判定が偽でも最初の観測で確定。
  const next = await page.waitForFunction(k => {
    const sample = window.__sp068(k);
    if (!sample || sample.steps <= 0) return false;
    window.__t04.point(k === 'down' ? '押下後の更新確認' : '移動後の更新確認');
    return sample;
  }, key, { timeout: 8000 }).then(h => h.jsonValue()).catch(e => {
    if (e.name !== 'TimeoutError') throw e;
    return null;
  });
  return !!next?.ok;
}
