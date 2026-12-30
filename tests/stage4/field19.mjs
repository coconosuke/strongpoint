// 作業19。既存のダメージ計算だけでなく、実際に弾を飛ばして当たりを調べる。
import { suite } from './lib.mjs';
import { createGame } from '../../src/engine/engine.js';
import { capsOf, stepBullets } from '../../src/engine/combat.js';
import { heightAt, rampH } from '../../src/war/world.js';
import { prepGround, buildWarNear, pavingNear } from '../../src/war/render.js';
import { restMag } from '../../src/render/warflags.js';
import { VEH, makeVehicle, vehEnter, vehExit } from '../../src/war/vehicles.js';

export default async function () {
  const {check,attempt,done}=suite('19','弾倉の底・指定乗車・姿勢・ダウンの追撃');
  const {S,w}=createGame({map:'riverbend',mode:'war',wmode:'conquest',size:'medium',seed:13,roster:[],per:10});
  const a=S.actors[0], foe=S.actors.find(b=>b.team!==a.team);
  function rest(x,y,z,yaw) {
    const M=new Float64Array(16);
    M[0]=M[10]=Math.cos(yaw); M[2]=-Math.sin(yaw); M[8]=-M[2]; M[5]=1; M[13]=y+.005;
    restMag(M,w,{x,y,z,yaw});
    return M[13]-.002;
  }
  await attempt('舗装',()=>{
    prepGround(w);
    for(const [name,list] of [['道路',w._roadPieces],['歩道',w._walkPieces]]) {
      const k=list.findIndex(v=>v.length>4);
      buildWarNear(w,k,{lite:true});
      let n=0,bad=0,old=0;
      for(const p of list[k].slice(0,15)) {
        const x=p.pts ? p.pts[0][0] : p.ax,z=p.pts ? p.pts[0][1] : p.az;
        const y=heightAt(w,x,z);
        const faces=pavingNear(w,x,z);
        for(const tri of faces) for(const j of [0,3,6]) {
          if(Math.hypot(tri[j]-x,tri[j+2]-z)>.001 || tri[j+1]<y+.04) continue;
          for(const yaw of [0,1,2,3]) {
            n++; if(y+.037<tri[j+1]) old++;
            if(rest(tri[j],y,tri[j+2],yaw)<tri[j+1]) bad++;
          }
        }
      }
      check(name+'の実際の頂点より底板が上',n>0 && old>0 && !bad,{n,old,bad});
    }
  });
  await attempt('階段',()=>{
    let n=0, bad=0;
    for(const r of w.ramps.filter(r=>!r.dead&&!r.smooth&&r.kind==='stair'&&r.y1>r.y0).slice(0,24)) {
      const steps=Math.max(2,Math.round((r.y1-r.y0)/.25)),rise=(r.y1-r.y0)/steps;
      for(let i=0;i<steps;i++) for(const f of [.02,.5,.98]) {
        const t=(i+f)/steps;
        const x=r.x0+(r.x1-r.x0)*(r.dir==='e'?t:r.dir==='w'?1-t:.5);
        const z=r.z0+(r.z1-r.z0)*(r.dir==='s'?t:r.dir==='n'?1-t:.5);
        for(const yaw of [0,.75,1.57,2.3]) {
          n++; if(rest(x,rampH(r,x,z),z,yaw)<r.y0+(i+1)*rise+.012) bad++;
        }
      }
    }
    check('各段の端・中央・4方向',n>0&&!bad,{n,bad});
  });
  await attempt('乗降',()=>{
    let n=0,errors=[];
    S.veh=[];
    for(const [type,D] of Object.entries(VEH)) {
      const v=makeVehicle(S,type,a.team,370,676,0,w);
      for(let i=0;i<D.seats.length;i++) for(const st of [1,2]) {
        Object.assign(a,{alive:true,down:false,veh:null,x:v.x+D.W/2+1,z:v.z,y:v.y,st,stance:st,adsOn:true,ads:1,_inp:{stance:st,ads:true}});
        const opt={id:v.id,seat:i,direct:true};
        v.seats[i]=foe.id;
        if(vehEnter(S,w,a,[],opt)) throw Error('occupied');
        v.seats[i]=null;
        const clean=()=>!a.st&&!a.stance&&!a.ads&&!a.adsOn&&!a._inp.ads&&!a._inp.stance;
        if(!vehEnter(S,w,a,[],opt)||a.veh.seat!==i||!clean()) errors.push([type,i,'in']);
        a.ads=1;a.adsOn=true;a._inp.ads=true;
        if(!vehExit(S,w,a,[])||!clean()) errors.push([type,i,'out']);
        n++;
      }
      S.veh=[];
    }
    check('先客を奪わず全席指定・しゃがみと伏せ・乗降両方のADS',n===96&&!errors.length,{n,errors});
  });
  await attempt('追撃',()=>{
    // 遮蔽や射線上の別の人を除外した空中の同じ高さで調べる。
    Object.assign(a,{x:600,y:100,z:600,hp:0,dbnoCount:1,spawnProt:0,stateT:1,fallYaw:0,st:0,veh:null});
    let kills=0, oldReject=0, doubles=0;
    const boundary=[];
    for(const center of [false,true]) for(let i=0;i<8;i++) {
      const yaw=i*Math.PI/4;
      Object.assign(a,{yaw,alive:true,down:true,dead:false,dbno:20});
      S.t++;
      const h=capsOf(S,a).find(c=>c.part==='head');
      // 初回は首側の端 a を中心と取り違えた。元の射線も再実行し、中心の判定とは分ける。
      const [x,y,z]=center ? h.a.map((v,j)=>(v+h.b[j])/2) : h.a;
      const dx=Math.cos(yaw), dz=-Math.sin(yaw);
      if(center && Math.hypot(x-a.x,y-a.y-.9,z-a.z)>1.6) oldReject++;
      for(let j=0;j<2;j++) {
        const ev=[];
        S.bullets=[{x:x-4*dx,y,z:z-4*dz,vx:600*dx,vy:0,vz:600*dz,t:0,k:1,owner:foe.id,team:foe.team,wid:'m4a1',pen:1,pen0:1,skip:foe.id,dist:0}];
        stepBullets(S,w,1/60,ev);
        if(!j && !center) boundary.push({part:ev.find(e=>e.e==='hit')?.part,dead:a.dead,kills:ev.filter(e=>e.e==='kill').length});
        if(center && !j && a.dead && ev.some(e=>e.e==='hit'&&e.part==='head') && ev.filter(e=>e.e==='kill').length===1) kills++;
        if(j && ev.some(e=>['kill','blood','hit'].includes(e.e))) doubles++;
      }
    }
    check('初回と同じ首側境界の射線でも死亡通知は各1回',boundary.length===8&&boundary.every(v=>v.dead&&v.kills===1),boundary);
    check('横から頭の中心へ8方向、死亡後の二重通知なし',kills===8&&!doubles,{kills,oldReject,doubles});
  });
  return done();
}
