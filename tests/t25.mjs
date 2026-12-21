// T25 一人称の全構成。通常描画画像は t25-browser.mjs で別途採取する。
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {catalog,guns} from './t23-catalog.mjs';
import {makeWeapon} from '../src/engine/actor.js';
import {attachOptions,WEAPONS,scopePip} from '../src/engine/data/weapons.js';
import {GEAR,HAND_LONG} from '../src/engine/data/equipment.js';
import {MELEE_W,MELEE_SLOT} from '../src/engine/data/melee.js';
import {ACT_POSE} from '../src/engine/data/acts.js';
import {VERSION,COMPAT} from '../src/engine/data/version.js';
import {gunModel} from '../src/render/guns.js';
import {rig} from './t25-mesh.mjs';

const out=process.argv[2]||'test-results/T25/mesh';
mkdirSync(out,{recursive:true});
const run=rig(),rows=catalog(),sets=[],aux=[],samples={},fails={},modes={};
const report={VERSION,COMPAT,groups:{},poses:0,hidden:0,failures:0,fails,samples,modes};
const issue=(key,pose,r)=>{
  report.poses++;
  const hidden=r.drawn.includes('hidden');
  if(hidden)report.hidden++;
  modes[pose]=(modes[pose]||0)+1;
  for(const code of r.issues){
    fails[code]=(fails[code]||0)+1;
    const examples=(samples[code]??=[]);
    if(examples.length<4)examples.push({key,pose,...r});
  }
  if(r.issues.length)report.failures++;
};
function actor(wi,slot=0){
  const a={alive:true,ground:true,ads:0,st:0,low:0,stats:{sh:0},ws:{slot,st:'ready'},inv:{w:[],long:'none'}};
  if(wi)a.inv.w[slot]=wi;
  return a;
}
const standard=[
  ['hip',{}],['walk',{spd:2}],['crouch',{spd:1,st:1}],['prone',{spd:.5,st:2}],
  ['jump',{ground:false,spd:3}],['low',{low:1}],['run',{sprint:true,spd:5}],['drag',{drag:1}],
  ['fire',{fireK:1}],['adsFire',{ads:1,fireK:1}],
  ...Array.from({length:20},(_,i)=>(i+1)/20).map(v=>['ads'+v,{ads:v}]),
  ...[.06,.16,.29,.39].map(t=>['butt'+t,{melee:{t}}]),
  ...['holster','draw','consol'].map(st=>[st,{},{st,t:.1}])
];
function inspect(row,grip){
  const {id,sight,boost,cant,index}=row,W=WEAPONS[id];
  const wi=makeWeapon({id,sight,boost,cant,grip,side:'none'});wi.zi=index;
  const slot=guns.find(g=>g.id===id).slot, key=row.key+'/'+grip;
  const pistol=!!gunModel(id,wi.att).pts.pistol;
  const problems={},values={};
  let count=0;
  let lastLeft,maxStep=0;
  const test=(name,data,ws,hold=true,shield=false,options)=>{
    const a=Object.assign(actor(wi,slot),data);
    if(shield)a.inv.long='shield';
    Object.assign(a.ws,ws);
    // 途中は両端を結ぶ連続性を判定。完全な片手保持は走行定常時と30こま目。
    const release=pistol&&(a.sprint||a.drag!=null)&&hold===true;
    const r=run(a,release||shield?'right':hold,options);
    if(name.startsWith('sprintFrame')){
      if(lastLeft){
        const d=1000*Math.hypot(...r.left.map((x,i)=>x-lastLeft[i]));
        maxStep=Math.max(maxStep,d);
        // 1こまで手のひら1枚分を超える瞬間移動を検出。
        if(d>84)r.issues.push('jump:L');
      }
      lastLeft=r.left;
    }
    issue(key,name,r);count++;
    if(r.issues.length)problems[name]=r.issues;
    if(name==='hip'||name==='ads1')values[name]=r.measures||r.drawn;
  };
  for(const [name,data,ws] of standard)test(name,data,ws);
  if(scopePip(wi))for(const fov of [45,54,70])for(const ads of [.8,.9,1])
    test('pip'+fov+'-'+ads,{ads},{},true,false,{pip:true,vmFov:fov*Math.PI/180,aspect:932/430});
  if(grip==='bipod')test('bipod',{ads:1,bip:true});
  for(const v of [0,.1,.12,.2,.34,.35,.45,.57,.58,.67,.75,.9,1]){
    const shell=!!W.rl.shell;
    test('reload'+v,{},{st:shell?'shell':'reload',t:(1-v)*(shell?W.rl.shell:1),rd:1},'leftFree');
  }
  if(W.pump)for(const v of [0,.16,.26,.46,.5,.64,.74,.87,1])
    test('pump'+v,{},{st:'pump',t:(1-v)*W.pump},gunModel(id,wi.att).pts.bolt?'bolt':true);
  if(slot===1)for(const ads of [0,.5,1])test('shield'+ads,{ads},{},true,true);
  if(pistol)for(let i=0;i<=60;i++){
    const sprint=i>0 && i<=30;
    test('sprintFrame'+i,{sprint,spd:sprint?5:0},{},i===0||i===30||i===60?true:'leftFree',false,{advance:i>0});
  }
  return {key,group:row.group,count,problems,...values,maxStep:+maxStep.toFixed(2)};
}
function extra(key,a){
  const r=run(a,false);
  issue('equipment',key,r);aux.push({key,drawn:r.drawn,issues:r.issues});
}
const base=()=>actor(makeWeapon({id:'m4a1'}));
for (const [k,pose] of Object.entries(ACT_POSE))for (const t of [.1,.5,.8,.95]){
  extra(k+'-'+t,{...base(),act:{k,pose,t,dur:1}});
}
for(const k of ['grab','push'])extra('gest-'+k,{...base(),gest:{k,t:.5,dur:1}});
for(let i=0;i<20;i++)extra('swim-'+i,{...base(),swim:true,swimPh:i*Math.PI/10});
for(const long of Object.keys(HAND_LONG))for(const t of [0,.1,.25,.5,.55,.65,.8,.95,1]){
  const a=actor(null,3);a.inv.long=long;
  if(long==='rpg'||long==='m320'){
    a.inv.rpg={in:false};a.ws.lt=1-t;a.ws.rd=1;
    for(const ads of [0,.5,1])extra(long+'-ads'+ads+'-'+t,{...a,ads});
  } else extra(long+'-'+t,{...a,act:{k:long==='breacher'?'breach':long,dur:1,t}});
}
for(const [gear,g] of Object.entries(GEAR)){
  if(!['nade','ammo','medkit','repair','binoc','hammer','c4','mine'].includes(g.kind))continue;
  for(let i=0;i<=20;i++){
    const a=actor(null,2),t=i/20;
    Object.assign(a.ws,{gear,swing:t*.9,healT:t,healSelf:i%2===0,repT:t,c4m:i>10?'det':'throw'});
    a.throwT=t;if(gear==='binoc')a.ads=t;
    extra(gear+'-'+i,a);
  }
}
for(const [k,m] of Object.entries(MELEE_W)){
  for(const mode of ['normal','quick','take'])for(let i=0;i<=40;i++){
    const a=mode==='quick'?base():actor(null,MELEE_SLOT),dur=m.dur+(mode==='take'?.4:0);
    a.inv.mel=k;
    a.melee={k,t:dur*i/40,dur,quick:mode==='quick',take:mode==='take'};
    extra(k+'-'+mode+'-'+i,a);
  }
}
for(const name of ['down','dead'])extra(name,{...base(),alive:name!=='dead',down:name==='down'});
writeFileSync(out+'/equipment.json',JSON.stringify(aux));
console.log('equipment',aux.length,fails);
let last;
for(const row of rows){
  const a=attachOptions(row.id);
  if(last!==row.id)console.log(row.id,sets.length,report.poses,Math.round(process.memoryUsage().rss/1e6)+'MB');
  last=row.id;
  const s=report.groups[row.group]??={states:0,variants:0,rigs:0,affected:0,gripCases:0};
  s.states++;
  for(const grip of a.grip){
    const record=inspect(row,grip);
    // 銃口・ライト類・弾倉は握りと照準の座標を変えない。全件を同じ手の試験に対応付ける。
    const variants=[];
    for(const muzzle of a.muzzle)for(const side of a.side)for(const mag of a.mag){
      const {id,sight,boost,cant}=row;
      const w=makeWeapon({id,sight,boost,cant,grip,muzzle,side,mag});
      assert.deepEqual([w.att.sight,w.att.boost,w.att.cant,w.att.grip,w.att.side,w.att.mag,w.att.muzzle],
        [sight,boost,cant,grip,side,mag,WEAPONS[id].integral||muzzle]);
      variants.push([muzzle,side,mag]);
    }
    record.variants=variants.length;
    s.variants+=record.variants;s.rigs++;
    if(Object.keys(record.problems).length)s.affected++;
    if(record.problems.hip||record.problems.ads1)s.gripCases++;
    sets.push(record);
  }
}
assert.equal(report.groups.loadout.variants,587877);
assert.equal(report.groups.loadout.rigs,4250);
assert.equal(report.groups.reserve.rigs,421);
assert.equal(report.groups.reserve.variants,55743);
writeFileSync(out+'/poses.json',JSON.stringify(sets));
writeFileSync(out+'/summary.json',JSON.stringify(report,null,2));
console.log(report.groups,report.poses,report.failures,fails);
if(report.failures)process.exitCode=1;
