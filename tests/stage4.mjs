// 第4段階の独立試験（標準の115項目・単体381件には数えない）。作業ごとに、決めた仕様の境目を調べる。
//   node tests/stage4.mjs 1.5        作業番号を指定（いくつでも）
//   node tests/stage4.mjs all        全部
// 結果は test-results/stage4/<作業番号>.json。不合格があれば終了コード 1
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const PARTS = { '1.5': './stage4/state.mjs', '2': './stage4/squad.mjs', '2u': './stage4/squad-ui.mjs', '3': './stage4/down.mjs', '3u': './stage4/down-ui.mjs', '4': './stage4/medic.mjs', '4u': './stage4/medic-ui.mjs', '5': './stage4/supply.mjs', '5u': './stage4/supply-ui.mjs', '6': './stage4/reload.mjs', '6u': './stage4/reload-ui.mjs', '6.3u': './stage4/death-ui.mjs', '6.5': './stage4/sync.mjs', '6.8': './stage4/bots.mjs', '6.9': './stage4/base.mjs', '6.9u': './stage4/base-ui.mjs', '6.10': './stage4/veh.mjs', '6.10u': './stage4/veh-ui.mjs', '7.5': './stage4/ending.mjs', '7.5u': './stage4/ending-ui.mjs', '9': './stage4/phone.mjs', '9v': './stage4/phone-view.mjs', '9u': './stage4/phone-ui.mjs', '10': './stage4/cover.mjs', '10u': './stage4/cover-ui.mjs', '11': './stage4/wall.mjs', '12': './stage4/sight.mjs', '13': './stage4/throw.mjs', '14': './stage4/handling.mjs', '15': './stage4/ways.mjs', '16': './stage4/steady.mjs', '17': './stage4/route.mjs', '18': './stage4/field18.mjs', '18u': './stage4/field18-ui.mjs', '19': './stage4/field19.mjs', '19u': './stage4/field19-ui.mjs', '20': './stage4/press.mjs', '20u': './stage4/press-ui.mjs', '21': './stage4/far.mjs', '21u': './stage4/wheel-ui.mjs', '22': './stage4/float.mjs', '23': './stage4/supp.mjs', '23u': './stage4/supp-ui.mjs', '24': './stage4/fix.mjs', '24u': './stage4/fix-ui.mjs', '25': './stage4/rocket.mjs', '25u': './stage4/rocket-ui.mjs', '25m': './stage4/wheel-look.mjs', '26': './stage4/aimfeel.mjs', '26u': './stage4/aimfeel-ui.mjs', '27': './stage4/driver.mjs', '27u': './stage4/driver-ui.mjs', '28u': './stage4/seats-ui.mjs' };
if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  const want = process.argv.slice(2).filter(a => !a.startsWith('--')), ids = !want.length || want.includes('all') ? Object.keys(PARTS) : want;
  let ng = 0;
  for (const id of ids) {
    if (!PARTS[id]) { console.error('知らない作業番号: ' + id); process.exit(2); }
    // 前の作業の試合が残らないように、作業ごとに別のプロセスで
    if (ids.length > 1) { const r = spawnSync(process.execPath, [self, id], { stdio: 'inherit' }); ng += r.status ? 1 : 0; continue; }
    ng += await (await import(PARTS[id])).default();
  }
  process.exit(ng ? 1 : 0);
}
