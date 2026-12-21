// Claudeレビュー用の観測。合格条件を設けず、既存の処理に入力して結果を出力する。
import { createGame, step } from '../src/engine/engine.js';
import { pvpDamage } from '../src/engine/combat.js';
import war from '../src/engine/modes/war.js';
import { bldNav } from '../src/war/inav.js';
import { VERSION } from '../src/engine/data/version.js';
const seed=7;
const create = options => createGame({mode:'war',map:'riverbend',wmode:'conquest',size:'medium',seed,...options});
const report={VERSION,seed};
{
  const G=create({per:3,predeploy:true}), {S,w}=G;
  step(G,{});
  const [p,v]=S.actors.filter(a=>a.team===0), [q,z]=S.actors.filter(a=>a.team===1);
  const result=()=>({tickets:S.m.tickets.slice(),wait:p.dead,down:v.down,hp:v.hp,dbno:v.dbno,
    deaths:v.stats.d,score:[q.stats.sc||0,z.stats.sc||0],kills:[q.stats.k,z.stats.k],over:!!S.m.over});
  const hit=(attacker,d,part)=>{
    const ev=[];
    pvpDamage(S,v,d,attacker,part,0,1,ev,'bullet');
    war.onEvents(S,w,ev);
    return {...result(),events:ev.map(e=>e.e)};
  };
  report.hits=[result(),hit(q,v.hp,'head'),hit(z,1,'chest'),hit(z,19,'chest')];
}
for(const left of [0,1]){
  const G=create({per:3,predeploy:true}), {S,w}=G;
  step(G,{});
  const [p,v]=S.actors.filter(a=>a.team===0);
  const ev=[];
  pvpDamage(S,v,v.hp,null,'chest',0,1,ev,'bullet');
  war.onEvents(S,w,ev);
  S.m.tickets[0]=left; p.deployAt='hq';
  const state=()=>({t:S.t,left:S.m.tickets[0],over:!!S.m.over,win:S.m.winner,deployed:p.deployed,wait:p.dead,down:v.down,d:v.stats.d});
  const row=[state()]; step(G,{}); row.push(state());
  for(let i=0;i<210;i++) step(G,{});
  row.push(state());
  report['ticket'+left]=row;
}
{
  const {w}=create({size:'large',roster:[]});
  report.buildings=w.blds.map(b=>{
    const nav=bldNav(w,b);
    const levels=nav.lv.map((y,i)=>({height:+(y-b.y).toFixed(2),cells:nav.open.subarray(i*nav.NC,(i+1)*nav.NC).reduce((n,c)=>n+c,0)}));
    return {...b,exits:nav.exits.length,levels};
  });
}
{
  const G=create({roster:[]}),{S}=G;
  const row=report.bot={steps:0,dt:S.dt,actors:S.actors.length,eligible:0,arm:0,leg:0,bleed:0,any:0,activeZero:0};
  for(let i=0;i<7200 && !S.m.over;i++){
    step(G,{}); row.steps++;
    for(const a of S.actors) if(a.ai && a.alive && !a.down && !a.isDrone && a.deployed){
      row.eligible++;
      if(a.hp<=0) row.activeZero++;
      if(a.inj.arm) row.arm++;
      if(a.inj.leg) row.leg++;
      if(a.bleed>0) row.bleed++;
      if(a.inj.arm || a.inj.leg || a.bleed>0) row.any++;
    }
  }
}
console.log(JSON.stringify(report,null,2));
