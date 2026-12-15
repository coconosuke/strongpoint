// 同じ状態を二つの項目で検査する場合は、同じ観測区間を使う。
import { caseId } from './report.mjs';

export function formatTime({ ms, steps }) {
  return `${ms.toFixed(1)} ms / ${steps ?? '未計測'} ステップ`;
}

// Playwright のページ内で実行。試合を切り替えたら前の S の最終値も回収する。
export function installClock() {
  let previous, total = 0;
  const points = [];
  function read() {
    const state = window.__app?.game?.S;
    if (state !== previous) {
      total += previous?.t ?? 0;
      previous = state;
    }
    return { ms: performance.now(), steps: total + (state?.t ?? 0) };
  }
  window.__t04 = {
    point(label) { points.push({ label, ...read() }); },
    finish() { return { ...read(), points: points.splice(0) }; },
  };
}

export function browserRecorder(page, record, initialSteps = 0) {
  const began = performance.now();
  let start = began, ticks = initialSteps, carried = 0, last;
  const timeouts = [];
  // 呼出元が .catch で状態確認に進む場合も、期限切れ自体を記録してから再送出。
  for (const method of ['waitForFunction', 'waitForSelector']) {
    const wait = page[method].bind(page);
    page[method] = async (...args) => {
      const at = performance.now();
      try { return await wait(...args); }
      catch (error) {
        if (error.name === 'TimeoutError') {
          timeouts.push({ ms: performance.now() - at, message: error.message.split('\n')[0], condition: String(args[0]).slice(0, 140) });
        }
        throw error;
      }
    };
  }
  async function rec(group, name, ok, detail, extra = {}) {
    const id = caseId(group, name);
    const shared = { 'SP-027': 'SP-026', 'SP-058': 'SP-057', 'SP-094': 'SP-093' }[id];
    if (shared && last?.id === shared) {
      return record(group, name, ok, detail, { ...last.timing, ...extra, shared });
    }
    let end;
    try { end = await page.evaluate(() => window.__t04.finish()); }
    catch (e) {
      ok = false;
      detail = (detail || '') + ' 計測不能 ' + e.message.split('\n')[0];
    }
    const now = performance.now();
    const timing = { ms: now - start, steps: end ? end.steps - ticks : null, ...extra };
    if (id === 'SP-113' && end) {
      timing.ms = now - began;
      timing.steps = carried + end.steps;
    }
    if (timeouts.length) timing.timeouts = timeouts.splice(0);
    if (end?.points.length) {
      const first = end.points[0];
      timing.points = end.points.map(p => ({ label: p.label, ms: p.ms - first.ms, steps: p.steps - first.steps }));
    }
    ticks = end?.steps ?? 0;
    start = now;
    last = { id, timing };
    record(group, name, ok, detail, timing);
  }
  rec.beforeReload = async () => {
    const steps = await page.evaluate(() => window.__t04.finish().steps);
    ticks -= steps;
    carried += steps;
  };
  return rec;
}

export function realTimeChecks(results) {
  const checks = [];
  for (const { id, timing } of results) {
    if (timing.wall) checks.push({ id, ...timing.wall });
    if (timing.shared) continue;
    for (const sample of timing.samples || []) checks.push({ id, ...sample });
    for (const timeout of timing.timeouts || []) {
      checks.push({ id, ok: false, ...timeout, label: timeout.message + ' ' + timeout.condition });
    }
  }
  return checks;
}

export function realTimeReport(checks) {
  const failed = checks.filter(c => !c.ok);
  const lines = [`実時間の別集計　不合格 ${failed.length}件`];
  for (const c of checks) {
    const value = c.steps == null ? `${c.ms.toFixed(1)} ms` : formatTime(c);
    lines.push(`${c.id || '未登録'} 実時間${c.ok ? '合格' : '不合格'}　${c.label}　${value}${c.mv == null ? '' : '・' + c.mv.toFixed(3) + ' m'}`);
  }
  return lines.join('\n');
}
