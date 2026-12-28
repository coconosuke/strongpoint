// 作業18。満員の車では乗員と人数、交換した瞬間の速度と座席を確認する。
import { suite } from './lib.mjs';
import { createGame } from '../../src/engine/engine.js';
import { poseInput } from '../../src/engine/combat.js';
import { computePose, NBONE, BI } from '../../src/engine/pose.js';
import { fallenPose } from '../../src/render/actors.js';
import { restMag } from '../../src/render/warflags.js';
import { magNear } from '../../src/engine/weapon.js';
import { heightAt, groundAt } from '../../src/war/world.js';
import { VEH, callSeat, safePickup, makeVehicle, vehEnter, vehSeat, stepVehicles, canSwapSeat } from '../../src/war/vehicles.js';
import { driverThink } from '../../src/war/drivers.js';

export default async function () {
  const {check,attempt,done} = suite('18','斜面・弾倉・運転・満員時の席交換');
  const {S,w} = createGame({map:'riverbend',mode:'war',wmode:'conquest',size:'medium',seed:13,roster:[],per:10});
  const team = S.actors.filter(a=>a.team===0), me = team[0];
  const H = (x,z) => heightAt(w,x,z);
  const floor = w.boxes.find(b=>b.kind==='floor' && b.x1-b.x0>5 && b.z1-b.z0>5);
  const spots = {室内:[(floor.x0+floor.x1)/2,(floor.z0+floor.z1)/2,floor.y1]};
  for(let x=370;x<1060;x+=3) for(let z=370;z<1030;z+=3) {
    const y=H(x,z),d=Math.hypot(H(x+1,z)-y,H(x,z+1)-y);
    if(y<1 || groundAt(w,x,z,y+.1)!==y) continue;
    if(d>.25 && d<.4) spots.斜面 ??= [x,z,y];
    if(d<.001) spots.平地 ??= [x,z,y];
  }
  for(const label of ['斜面','平地','室内']) await attempt(label,()=>{
    const [x,z,y] = spots[label], bones = new Float32Array(NBONE*12);
    let vertical=0, below=0, n=0;
    for(const st of [0,1,2]) for(let j=0;j<8;j++) for(const fallYaw of [0,Math.PI/2,Math.PI]) {
      const yaw=j*Math.PI/4;
      const p=poseInput({...me,x,z,y,st,yaw,fallYaw,dead:true,alive:false,stateT:2});
      fallenPose(w,p); computePose(p,bones);
      const h=BI.head*12, f=BI.footL*12;
      if(!(Math.hypot(bones[h]-bones[f],bones[h+2]-bones[f+2])>1.1)) vertical++;
      const q={x,y,z,yaw}, M=new Float64Array(16); M[13]=y+.005;
      restMag(M,w,q);
      for(const u of [-.036,.036]) for(const v of [-.1,.094]) {
        const g=label==='室内'?y:H(x+u*M[0]+v*M[8],z+u*M[2]+v*M[10]);
        if(!(M[13]+u*M[1]+v*M[9]-.002>=g)) below++;
      }
      n++;
    }
    check(label+'で頭と足が水平に離れる',vertical===0,{n,vertical,x,z,y});
    check(label+'で弾倉の底板が埋まらない',below===0,{n,below});
  });
  await attempt('弾倉',()=>{
    const a={...me,alive:true,down:false};
    S.mdrops=[{wid:'wrong',n:12,x:a.x,z:a.z,y:a.y}];
    check('違う銃の弾倉は拾えない',!magNear(S,a));
    S.mdrops=[];
  });
  await attempt('途中で止まる車',()=>{
    const a=team[1], g=S.m.flags[0], v=makeVehicle(S,'lav25',0,g.x+125,g.z,0,w);
    v.seats[0]=a.id;
    for(const [ph,d,foe,retry] of [['guard',125,null,true],['guard',125,{d:80},false],['guard',0,null,false],['go',125,null,true]]) {
      S.t=0; v.x=g.x+d;
      const D=a.ai.drv={v:v.id,ph,g:g.id,t:0,part:true,path:ph==='guard'?[[v.x,v.z]]:null,q:ph==='go'?999:null,qT:0};
      let r;
      for(;S.t<60*120;S.t++) {
        r=driverThink(S,w,a,v,{},S.dt,g,foe);
        if(r==='exit'||D.ph!==ph||(D.q>0&&D.q!==999)) break;
      }
      check(ph+' 距離'+d+'m 敵'+!!foe, retry?S.t<=16*60&&D.q>0&&D.q!==999:S.t===7200&&r!=='exit',S.t/60);
    }
  });
  const origin=S.m.hq[0], ids=team.map(b=>b.id);
  for(const [type,D] of Object.entries(VEH)) await attempt(type,()=>{
    const errors=[];
    let pairs=0;
    for(let from=0;from<D.seats.length;from++) for(let seat=0;seat<D.seats.length;seat++) {
      if(seat===from)continue;
      for(const speed of [0,12]) {
        S.veh=[]; const v=makeVehicle(S,type,0,...origin.slice(0,2),0,w),ev=[];
        const crew=team.slice(0,v.seats.length);
        [crew[0],crew[from]]=[crew[from],crew[0]];
        crew.forEach((a,i)=>{
          Object.assign(a,{veh:null,alive:true,down:false,pid:a===me?1:null,ai:a===me?null:{},_inp:{mx:0,mz:0,fire:true}});
          if(!vehEnter(S,w,a,ev,{id:v.id,seat:i,spawn:true})) throw Error('乗れない '+i);
        });
        const b=crew[seat],cmd={v:v.id,from,other:b.id};
        v.spd=speed;
        const fail=k=>errors.push([from,seat,speed,k]);
        b.pid=0;
        if(canSwapSeat(S,v,me,seat)||vehSeat(S,me,ev,seat,cmd))fail('人間');
        b.pid=null; b.team=1;
        if(canSwapSeat(S,v,me,seat)||vehSeat(S,me,ev,seat,cmd))fail('敵');
        b.team=0;
        if(vehSeat(S,me,ev,seat)||vehSeat(S,me,ev,seat,{...cmd,other:-1}))fail('短押し・別人');
        if(!canSwapSeat(S,v,me,seat)||!vehSeat(S,me,ev,seat,cmd))fail('受付');
        let steps=0;
        while(v.swap && steps++<360) { S.t++; stepVehicles(S,w,S.dt,ev); }
        if(seat===0 && (Math.abs(v.spd)>.01 || (speed && steps<=1)))fail('停車');
        if(seat!==0 && (steps!==1 || (speed && v.spd<10)))fail('走行');
        if(v.seats[seat]!==me.id||v.seats[from]!==b.id||new Set(v.seats).size!==crew.length||
           v.seats.some((id,i)=>!ids.includes(id)||S.byId[id].veh.seat!==i)||me._inp.fire||b._inp.fire)fail('交換');
        pairs++;
      }
    }
    check(type+' 満員・停車と走行・全席間',!errors.length,{pairs,ng:errors.length,first:errors.slice(0,3)});
  });
  await attempt('車外の要求',()=>{
    const person = team[9], driver=team[0];
    const setup = (type, full=true) => {
      S.veh=[]; S.t+=2000;
      const v=makeVehicle(S,type,0,...origin.slice(0,2),0,w);
      for(const a of S.actors) Object.assign(a,{alive:false,veh:null,down:false});
      team.slice(0,full?v.seats.length:1).forEach((a,i)=>{
        Object.assign(a,{alive:true,team:0,pid:null,ai:{},_inp:{mx:0,mz:0}});
        if(!vehEnter(S,w,a,[],{id:v.id,seat:i,spawn:true})) throw Error(type);
      });
      Object.assign(person,{alive:true,team:0,pid:1,ai:null,drag:null,x:v.x-VEH[type].W/2-1,z:v.z,y:v.y});
      return v;
    };
    const tick=(n=1)=>{while(n--){S.t++; stepVehicles(S,w,S.dt,[]);}};
    const ask=(v,seat=0,move=false)=>{
      const req={v:v.id,seat,other:v.seats[seat]};
      if(!callSeat(S,w,person,{...req,start:true}))return false;
      if(move) tick(36); else S.t+=36;
      return callSeat(S,w,person,req);
    };
    for(const type of Object.keys(VEH)){
      const v=setup(type);
      const ok=ask(v); tick();
      check(type+' 満員で運転席へ、味方は安全な横に降りる',ok && v.seats[0]===person.id && !driver.veh && Math.abs(driver.x-v.x)>VEH[type].W/2 && v.seats.every(id=>id!=null),[ok,v.seats[0],driver.veh]);
    }
    let v=setup('lav25',false);
    let ok=ask(v); tick();
    check('空席があれば降ろさず移す',ok && v.seats[0]===person.id && v.seats[1]===driver.id);
    v=setup('m1'); driver.pid=0; v.spd=6;
    check('人間の運転を止めず、運転席を取れない',!ask(v,1)&&!ask(v,0)&&!v.swap);
    v.spd=.3; ok=ask(v,1); tick();
    check('低速の人間の運転手はそのまま、AI砲手と交代',ok && v.seats[1]===person.id && v.seats[0]===driver.id && v.thr===0);
    v=setup('m1'); v.spd=12;
    ok=ask(v,1,true); tick(240);
    check('走行中から減速し、離れた乗員を転送しない',ok && v.swap?.stop!=null && !person.veh && !v.spd,[ok,v.spd,v.swap]);
    const old=v.swap;
    check('先客の要求中は次を拒否',!ask(v,2)&&old===v.swap);
    person.x=v.x-3; person.z=v.z; person.y=v.y; tick();
    check('追いついたら砲手席へ',v.seats[1]===person.id && !v.swap);
    v=setup('humvee'); ok=ask(v); person.z+=12; tick();
    tick(599);
    check('10秒未満は停車待ち',ok&&v.swap?.stop!=null);
    tick(); person.z=v.z; driver._inp.mz=1; tick(5);
    check('10秒で発進、同じ人の再要求を拒否',!v.swap && v.spd>0 && !ask(v) && !person.veh);
    v=setup('humvee'); const foe=S.actors.find(a=>a.team!==0);
    Object.assign(foe,{x:v.x,y:v.y,z:v.z-10,yaw:0,alive:true,down:false});
    ok=ask(v); driver._inp.mz=1; tick(10);
    check('敵の射線では停止指示を出さない',ok && v.spd>0 && !v.swap?.brake && !person.veh);
    foe.alive=false;
    v=setup('humvee'); const bridge=w.ramps.find(b=>b.kind==='bridge');
    check('橋上と交差点では停車不可',!safePickup(S,w,{...v,x:(bridge.x0+bridge.x1)/2,z:(bridge.z0+bridge.z1)/2}) && !safePickup(S,w,{...v,x:560,z:700}));
    v=setup('humvee');
    for (const dx of [-3,3]) for(const dz of [-1,1]) makeVehicle(S,'humvee',0,v.x+dx,v.z+dz,0,w);
    ok=ask(v); tick();
    check('降車場所がなければ元の席を維持',ok && !v.swap && !person.veh && v.seats[0]===driver.id);
    v=setup('humvee'); person.x+=20;
    check('遠方から要求不可',!ask(v));
  });
  return done();
}
