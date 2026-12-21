// 同じ検査を通した2版の全件を対応付ける。失敗した構成を結果から外さない。
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {attachOptions} from '../src/engine/data/weapons.js';
import {guns} from './t23-catalog.mjs';

const [, ,before,after,out]=process.argv;
mkdirSync(out,{recursive:true});
const read=(root,file)=>JSON.parse(readFileSync(root+'/'+file+'.json'));
const prev=read(before,'poses'),next=read(after,'poses');
const a=read(before,'summary'),b=read(after,'summary');
assert.deepEqual(a.modes,b.modes);
assert.equal(prev.length,next.length);
const codes=r=>[...new Set(Object.values(r.problems).flat())].sort().join('|')||'OK';
const count=r=>Object.keys(r.problems).length;
const list=['group,id,sight,boost,cant,index,grip,muzzle,side,mag,before,after'];
const rig=['group,id,sight,boost,cant,index,grip,variants,samples,before_flags,before_failed,after_flags,after_failed'];
const summary=['group,id,rigs,variants,samples,before_flags,before_failed,after_flags,after_failed'];
for(const {id,group} of guns){
  if(group==='mount'){
    summary.push([group,id,0,0,0,'seat','','seat',''].join(','));
    continue;
  }
  const opt=attachOptions(id),rows=next.filter(r=>r.key.startsWith(id+'/'));
  assert.ok(rows.length);
  const old=[],current=[];
  let n=0,samples=0,failed=0,failedBefore=0;
  for(const r of rows){
    const p=prev[next.indexOf(r)];
    assert.equal(p.key,r.key);
    assert.equal(p.count,r.count);
    assert.equal(p.variants,r.variants);
    const key=[group,...r.key.split('/')].join(',');
    const flags=codes(p),flags2=codes(r);
    old.push(...flags.split('|'));current.push(...flags2.split('|'));
    failedBefore+=count(p);failed+=count(r);
    rig.push([key,r.variants,r.count,flags,count(p),flags2,count(r)].join(','));
    let variants=0;
    for(const muzzle of opt.muzzle)for(const side of opt.side)for(const mag of opt.mag){
      list.push([key,muzzle,side,mag,flags,flags2].join(','));
      variants++;
    }
    assert.equal(variants,r.variants);n+=variants;samples+=r.count;
  }
  const labels=v=>[...new Set(v)].sort().join('|');
  summary.push([group,id,rows.length,n,samples,labels(old),failedBefore,labels(current),failed].join(','));
}
assert.equal(list.length-1,b.groups.loadout.variants+b.groups.reserve.variants);
assert.equal(rig.length-1,next.length);
writeFileSync(out+'/mapping.csv.gz',gzipSync(list.join('\n')+'\n'));
writeFileSync(out+'/grips.csv',rig.join('\n')+'\n');
writeFileSync(out+'/guns.csv',summary.join('\n')+'\n');
for(const s of [a,b])console.log(s.VERSION,s.poses,s.failures,s.fails);
