// 第4段階の独立試験の共通部分
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const out = path.resolve(import.meta.dirname, '../../test-results/stage4');
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);

// 1 つの検査: 名前・合否・測った値
export function suite(id, title) {
  const rows = [], t0 = Date.now();
  const check = (name, ok, detail = '') => { rows.push({ name, ok: !!ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); console.log(`${ok ? 'OK' : 'NG'} [${id}] ${name}${detail === '' ? '' : ' — ' + rows.at(-1).detail}`); return !!ok; };
  const attempt = async (name, f) => { try { await f(); } catch (e) { check(name, false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); } };
  const done = () => {
    const ng = rows.filter(r => !r.ok).length;
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, id + '.json'), JSON.stringify({ id, title, node: process.version, ms: Date.now() - t0, ok: rows.length - ng, total: rows.length, rows }, null, 1));
    console.log(`[${id}] ${title}: ${rows.length - ng}/${rows.length} 合格・${((Date.now() - t0) / 1000).toFixed(0)}秒`);
    return ng;
  };
  return { check, attempt, done };
}
