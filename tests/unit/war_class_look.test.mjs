// 11-27 15:08「装備してるプレイヤーの見た目」: 大規模戦の兵士は兵科で背嚢・帽子が違う（形は独自）。偵察はヘルメットなし。分隊長（役職）は無線機
import { test, ok } from '../lib/t.mjs';
import { lookFor, personMeshData } from '../../src/render/people.js';

const L = (cls, lead = false) => lookFor({ seed: 7, kind: 'swat', war: true, cls, lead, armor: 'heavy', helmet: cls === 'recon' ? 'none' : 'helmet', uniform: '#4f5739', gearCol: '#3f4631' });
test('兵科で見た目が違う: 援護は大きい背嚢・衛生は袋つきの背嚢・工兵はロケットの筒・偵察はつばの広い帽子。分隊長はどの兵科でも無線機', () => {
  const g = (c) => L(c).gear;
  ok(g('support').includes('packBig'), '援護'); ok(g('medic').includes('packMed'), '衛生'); ok(g('engineer').includes('packRpg'), '工兵');
  ok(g('recon').includes('boonie') && !g('recon').includes('helmet'), '偵察');
  ok(!g('assault').some(x => /pack|radio|boonie/.test(x)), '突撃は身軽');
  const C = ['support', 'medic', 'engineer', 'recon', 'assault'], keys = new Set();
  ok(new Set(C.map(c => personMeshData(L(c)).key)).size === 5, '5兵科で形が 5 通り');
  for (const c of C) for (const lead of [false, true]) {
    const o = L(c, lead), { key, d } = personMeshData(o); keys.add(key);
    ok(o.gear.includes('radio') === lead, c + (lead ? ' の分隊長に無線機がある' : ' に無線機はない'));
    ok(d.v.length > 0 && d.i.length > 0 && !d.v.some(v => !Number.isFinite(v)), c + ' の形に壊れた数がない');
  }
  ok(keys.size === 10, '分隊長も合わせて形が 10 通り');
});
