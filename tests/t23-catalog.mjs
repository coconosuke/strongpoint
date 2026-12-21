// T23。照準の状態キーは銃・主照準・拡大鏡・補助照準・切替番号。装備可能な兵科を併記する。
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { WEAPONS, ATTACH, attachOptions, sightModes, opticOf } from '../src/engine/data/weapons.js';
import { createActor, makeWeapon } from '../src/engine/actor.js';
import {compileMap} from '../src/engine/world.js';
import { stepWeapon } from '../src/engine/weapon.js';
import { CLASSES, classGuns, classSecs, classLoadout } from '../src/war/classes.js';

// 二脚付きでも足場判定を通す。立射、前方に架台のない平地。
const ground=compileMap({id:'t23',levels:[{rows:Array(12).fill('............')}]});
export const slots = ['muzzle','grip','side','mag'];
export const guns = Object.entries(WEAPONS).map(([id,w])=>{
  const primary = Object.keys(CLASSES).filter(c=>classGuns(c).includes(id));
  const secondary = Object.keys(CLASSES).filter(c=>classSecs(c).includes(id));
  const classes = [...primary,...secondary], slot = secondary.length || w.cat==='pistol' ? 1 : 0;
  return {id,name:w.name,category:w.cat,slot,classes,group:w.mount?'mount':classes.length?'loadout':'reserve'};
});
function equipped(gun,att,cls=gun.classes[0]) {
  const {id,slot} = gun;
  if (!cls) return {id,...att};
  const lo = classLoadout(cls,slot?null:id,slot?id:null,{[id]:att});
  const item = slot ? lo.secondary : lo.primary;
  assert.equal(item.id,id);
  return item;
}
// 実際の照準切替入力で一巡。ADSは60Hzで入り・解除とも到達を確認。
function exercise(gun,wi,modes,only=null) {
  const S = {nextId:1,t:0,dt:1/60,actors:[],war:true,pvp:true,m:{mode:'range'}};
  const a = createActor(S,{kind:'swat',x:3,z:3,lo:{}});
  a.inv.w[gun.slot]=wi; a.ws.slot=gun.slot; a.ws.st='ready'; a.ws.t=0;
  a.warCls=gun.classes[0]||'assault';
  const step = (ads,cycle=false) => {
    S.t++;
    stepWeapon(S,ground,a,{ads,act:cycle?[{a:'zoom',aux:cycle==='aux'}]:[]},S.dt,[]);
  };
  const trace=[];
  const last=modes.length-1, split=last>1 && !!modes[last].cant;
  function cycle(ads,i) {
    step(ads,true);
    if (!split) return (wi.zi||0)===(i+1)%modes.length;
    if (i===last) {
      const kept=wi.zi===last;
      step(ads,'aux');
      return kept && wi.zi===last-1;
    }
    const next=wi.zi===(i+1)%last;
    wi.zi=i;
    step(ads,'aux');
    const out=wi.zi===last && opticOf(wi).cant===wi.att.cant;
    step(ads,'aux');
    return next && out && wi.zi===i && opticOf(wi).zoom===modes[i].zoom;
  }
  for (const [i,m] of modes.entries()) {
    if (only!==null && i!==only) continue;
    if (split) {
      wi.zi=Math.min(i,last-1);
      if (i===last) step(false,'aux');
    }
    let up=0,down=0;
    while (a.ads<1 && up<90) {step(true);up++;}
    const o=opticOf(wi);
    const entered = a.ads===1 && wi.zi===i && o.zoom===m.zoom && o.kind===m.kind;
    const cycled=cycle(true,i);
    wi.zi=i;
    while (a.ads>0 && down<90) {step(false);down++;}
    const left=a.ads===0;
    const hip=cycle(false,i);
    trace.push({up,down,ok:entered && left && cycled && hip});
  }
  return trace;
}

export function catalog() {
  const rows=[];
  for (const gun of guns) {
    if (gun.group==='mount') continue;
    const {id,group,classes}=gun, a=attachOptions(id);
    const seen=new Set();
    for (const sight of a.sight) for (const boost of a.boost||['none']) for (const cant of a.cant||['none']) {
      const preset={sight,boost,cant};
      const wi=makeWeapon(equipped(gun,preset));
      // LOADOUTの表示条件を整数の積と別に照合。互換のない付属品を外した結果を別構成に数えない。
      const allowed = (boost==='none'||['srs','reddot','holo'].includes(sight)) &&
        (cant==='none'||(!!ATTACH.sight[sight].scope && !ATTACH.sight[sight].flip));
      const matches = w=>Object.keys(preset).every(k=>w.att[k]===preset[k]);
      assert.equal(matches(wi),allowed,id+JSON.stringify(preset));
      if (!allowed) continue;
      for (const cls of classes) assert.ok(matches(makeWeapon(equipped(gun,preset,cls))));
      const config=[id,sight,boost,cant].join('/');
      assert.ok(!seen.has(config));seen.add(config);
      const modes=sightModes(wi.att);
      wi.zi=0;
      const trace=exercise(gun,wi,modes);
      for (const [index,m] of modes.entries()) {
        const aux=!!m.cant, addon=boost!=='none' && index===0;
        // 独立枠のない一体型も、拡大鏡として報告された場合は同じ窓枠検査を通す。
        const integrated=sight==='mag3' && !!modes[0].boost;
        const frame=addon || (integrated && index===0)?'window':m.scope?'scope':m.kind==='iron'?'iron':'window';
        const mark=addon?(sight==='holo'?'holo':sight):m.kind;
        rows.push({key:config+'/'+index,group,id,sight,boost,cant,index,zoom:m.zoom,
          selected:aux?cant:addon?boost:sight,kind:m.kind,frame,mark,integrated,trace:trace[index],
          custom:slots.reduce((n,k)=>n*a[k].length,1),wi:{...wi,zi:index}});
      }
    }
    gun.configs=seen.size;
  }
  return rows;
}

// 全カスタムを明示的に列挙。描画結果を未実行の銃口等へ転記しない。
export async function customCSV(rows,file,checked) {
  const zip=createGzip(), done=pipeline(zip,createWriteStream(file));
  zip.write('key,muzzle,grip,side,mag,config,zoom,ads_in,ads_out,cycle,display\n');
  let total=0,rendered=0,failed=0,buffer='';
  for(const row of rows) {
    if(row.group!=='loadout') continue;
    const {id,sight,boost,cant,index,key,wi}=row, gun=guns.find(g=>g.id===id), a=attachOptions(id);
    let count=0;
    for (const muzzle of a.muzzle) for (const grip of a.grip) for (const side of a.side) for (const mag of a.mag) {
      const att={sight,boost,cant,muzzle,grip,side,mag};
      const w=makeWeapon(equipped(gun,att));
      assert.ok(Object.keys(att).every(k=>w.att[k]===att[k] || (k==='muzzle' && w.att[k]===WEAPONS[id].integral)));
      w.zi=index;
      assert.equal(opticOf(w).zoom,row.zoom);
      const [motion]=exercise(gun,w,sightModes(w.att),index);
      if (!motion.ok) failed++;
      const used=slots.every(k=>wi.att[k]===w.att[k]) && checked.has(key);
      buffer+=[key,muzzle,grip,side,mag,'OK',row.zoom,motion.up,motion.down,motion.ok?'OK':'NG',used?checked.get(key):'NOT_RUN'].join(',')+'\n';
      if (used) rendered++;
      count++;total++;
      if (buffer.length>262144) { if(!zip.write(buffer)) await once(zip,'drain'); buffer=''; }
    }
    assert.equal(count,row.custom);
  }
  zip.end(buffer);await done;
  return {total,failed,rendered,notRun:total-rendered};
}
