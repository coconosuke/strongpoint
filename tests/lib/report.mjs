// 実行順ではなく、基準版の分類と項目名で照合する。途中停止で未実行の項目は別に報告する。
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const catalog = fs.readFileSync(new URL('../cases.md', import.meta.url), 'utf8')
  .split('\n').filter(line => /^\| \d+ \|/.test(line)).map(line => {
    const [, , id, group, name, history] = line.split('|').map(s => s.trim());
    return { id, group, name, history };
  });
const key = (group, name) => group + '\t' + name;
const lookup = new Map(catalog.map(c => [key(c.group, c.name), c]));
if (lookup.size !== 115 || new Set(catalog.map(c => c.id)).size !== 115) throw new Error('tests/cases.md の重複・欠落');

export function caseId(group, name) {
  // 簡易実行だけ「決着する」を「動く」と表示する。
  return lookup.get(key(group, name.replace('例外なく動く', '例外なく決着する')))?.id;
}

export function coverage(results) {
  const seen = new Set(), duplicate = [], unknown = [];
  for (const r of results) {
    if (!r.id) unknown.push(r.group + ' / ' + r.name);
    else if (seen.has(r.id)) duplicate.push(r.id);
    else seen.add(r.id);
  }
  const missing = catalog.filter(c => !seen.has(c.id)).map(c => c.id);
  const previous = catalog.filter(c => c.history).map(c => {
    const row = results.find(r => r.id === c.id);
    return { id: c.id, name: c.history, status: !row ? '未実行' : row.ok ? '合格' : '不合格' };
  });
  return { complete: !missing.length && !duplicate.length && !unknown.length, missing, duplicate, unknown, previous };
}

export function environment(root, sizes, seeds) {
  let commit = null;
  if (fs.existsSync(root + '/.git')) {
    commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  }
  const cpu = os.cpus();
  return {
    start: new Date().toISOString(), commit, command: ['node', 'tests/run_all.mjs', ...process.argv.slice(2)].join(' '),
    os: [os.type(), os.release(), os.arch(), os.version()].join(' '),
    cpu: cpu[0]?.model, logical: cpu.length, available: os.availableParallelism(),
    node: process.version, playwright: createRequire(import.meta.url)('playwright/package.json').version,
    browserPath: process.env.CHROMIUM_EXECUTABLE_PATH || 'Playwright Chromium',
    workers: 1, deviceScaleFactor: 1, sizes, seeds,
  };
}
