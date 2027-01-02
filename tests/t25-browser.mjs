// 配布版の射撃場で同じ構えを再生。シミュレーションを止めた状態で通常描画する。
import {launch,openPage,waitTitle,INIT} from './lib/browser.mjs';
import {crosses} from './t25-mesh.mjs';
import {guns} from './t23-catalog.mjs';
import {makeWeapon} from '../src/engine/actor.js';
import {WEAPONS,attachOptions} from '../src/engine/data/weapons.js';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir=process.argv[2]||'test-results/T25/browser';
mkdirSync(dir,{recursive:true});
const env=await launch(), records=[];
try {
  const {page,logs}=await openPage(env,'dist/claude/preview.html',{w:844,h:390,mobile:true,touch:true,init:INIT});
  await waitTitle(page);
  const build=await page.evaluate(()=>{__app._seed=()=>3;__app.startWar({wmode:'range'});return window.__BUILD});
  console.log(build);
  await page.waitForFunction(()=>__app.game?.p?.alive && __app.game.p.ws.st==='ready' && +getComputedStyle(document.querySelector('#fade')).opacity<0.05,null,{timeout:180000});
  await page.evaluate(()=>{
    const a=__app,g=a.game,p=g.p,vm=g.vm;
    a.freeze=true;
    Object.assign(a.settings,{minimap:false,autoRes:false,scale:1,quality:'low'});a.applySettings(false);
    const render=g.r.render.bind(g.r);
    let frame;
    g.r.render=f=>{frame=f};
    window.pose=({wi,slot,ads,st,t,act,fireK,sprint,spd,low,pitch,lean,body,gear,long})=>{
      g.pitch=pitch;
      Object.assign(p,{ads,st:0,act:act||null,fireK,sprint,spd,low,pitch,lean});
      a.settings.fpBody=body;
      p.inv.long=long||'none';
      Object.assign(p.ws,{slot,gear,st,t,rd:1,sx:0,sy:0,rp:0,ry:0});
      if(wi)p.inv.w[slot]=wi;
      for(let i=0;i<2;i++) {vm.t=0;g._render(i?1/60:1.5,{})}
      g._hud(0);render(frame);
      const gl=g.r.gl;
      if(gl.getError()||gl.isContextLost()||!vm.on)throw Error('描画失敗');
      return {held:g.av.list.find(e=>e.a===p)?.held?.id,body:g.av.self?.hide,scoped:vm.scoped,gun:vm.gm?.g.wid,indices:vm.armN};
    };
  });
  const photo=async(id,mode='hip',grip='none',sight='iron',opt={})=>{
    const wi=makeWeapon({id,grip,sight,side:'none',...opt.att});
    wi.zi=opt.zi||0;
    const key=[id,grip,sight,mode].join('-');
    const pose={wi,slot:WEAPONS[id].cat==='pistol'?1:0,ads:0,st:'ready',t:0,fireK:0,spd:0,sprint:false,low:0,pitch:0,lean:0,body:true,...opt};
    const r=await page.evaluate(q=>window.pose(q),pose);
    assert.ok(r.indices>0);
    if(mode==='bandage')assert.equal(r.gun,undefined);
    else if(pose.slot<2)assert.equal(r.gun,id);
    assert.equal(wi.att.grip,grip);
    assert.equal(wi.att.sight,sight);
    await page.screenshot({path:dir+'/'+key+'.png'});
    records.push({key,...r});
    console.log(key);
  };
  for(const {id,group} of guns) if(group!=='mount'){
    for (const grip of attachOptions(id).grip) {
      const sight=grip!=='none' && attachOptions(id).sight.includes('srs')?'srs':attachOptions(id).sight.includes('iron')?'iron':attachOptions(id).sight[0];
      await photo(id,'hip',grip,sight);
      await photo(id,'ads',grip,sight,{ads:1});
    }
  }
  for(const [mode,opt] of Object.entries({
    reload:{st:'reload',t:.83},insert:{st:'reload',t:.29},fire:{fireK:1},sprint:{sprint:true,spd:5},
    look:{pitch:-1.35},lean:{lean:1},low:{low:1},rpg:{slot:3,long:'rpg'},box:{slot:2,gear:'ammobig'},
    repair:{slot:2,gear:'repair'},bandage:{act:{k:'bandage',dur:1,t:.5}}
  })) await photo('m4a1',mode,'none','iron',opt);
  await page.evaluate('window.crosses=('+crosses.toString()+')');
  const {seats,infantry,aims}=await page.evaluate(async()=>{
    const {makeVehicle,vehEnter,VEH,seatView}=await import('/src/war/vehicles.js');
    const {CLASSES}=await import('/src/war/classes.js');
    const {m4lookAt}=await import('/src/render/math.js');
    const a=__app,g=a.game,{p,S,vm,av}=g, origin=[p.x,p.z,p.yaw],out=[],infantry=[],aims=[];
    const gl=g.r.gl,cache=new Map(),viewMatrix=new Float64Array(16);
    // 実際の頂点バッファに、本人表示用の骨行列を適用して世界の近平面を検査。
    function bodyNear(me){
      if(!me?.matsV)return false;
      const {key}=me.L;
      if(!cache.has(key)){
        const m=av.people.get(key);
        gl.bindVertexArray(m.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER,gl.getVertexAttrib(0,gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING));
        const v=new Float32Array(gl.getBufferParameter(gl.ARRAY_BUFFER,gl.BUFFER_SIZE)/4);
        const i=m.type===gl.UNSIGNED_INT?new Uint32Array(m.n):new Uint16Array(m.n);
        gl.getBufferSubData(gl.ARRAY_BUFFER,0,v);
        gl.getBufferSubData(gl.ELEMENT_ARRAY_BUFFER,0,i);
        gl.bindVertexArray(null);
        if(gl.getError()||!v.length||!i.length)throw Error(key);
        cache.set(key,{v,i,xyz:new Float64Array(v.length/4)});
      }
      const {v,i,xyz}=cache.get(key),b=me.matsV,c=g.cam,m=viewMatrix;
      const cp=Math.cos(c.pitch),sy=Math.sin(c.yaw),cy=Math.cos(c.yaw),sr=Math.sin(c.roll||0);
      m4lookAt(m,c.x,c.y,c.z,c.x+sy*cp,c.y+Math.sin(c.pitch),c.z+cy*cp,-cy*sr,Math.cos(c.roll||0),sy*sr);
      for(let j=0,k=0;j<v.length;j+=12,k+=3){
        const h=v[j+10]*16;
        const at=d=>b[h+d]*v[j]+b[h+d+4]*v[j+1]+b[h+d+8]*v[j+2]+b[h+d+12];
        const x=at(0),y=at(1),z=at(2);
        for(let d=0;d<3;d++)xyz[k+d]=(d===2?-1:1)*(m[d]*x+m[d+4]*y+m[d+8]*z+m[d+12]);
        if(!Number.isFinite(xyz[k]+xyz[k+1]+xyz[k+2]))throw Error(key);
      }
      const h=.08*Math.tan(c.fov/2);
      return window.crosses(xyz,i,.08,h,h*844/390);
    }
    const cls=p.warCls;
    Object.assign(p,{act:null,ads:0});
    Object.assign(p.ws,{slot:0,st:'ready'});
    for(const warCls of Object.keys(CLASSES))for(const st of [0,1,2])for(const pitch of [-1.35,-.7,0,1.1])
      for(const lean of [-1,0,1])for(const body of [true,false]){
        Object.assign(p,{warCls,st,pitch,lean});g.pitch=pitch;a.settings.fpBody=body;
        g._render(1/60,{});
        const me=av.list.find(e=>e.a===p),near=bodyNear(me);
        const ok=vm.on && !!me===(body&&st!==2) && !me?.gun && !me?.held && !near;
        infantry.push({warCls,st,pitch,lean,body,visible:!!me,near,ok});
      }
    Object.assign(p,{warCls:cls,st:0,lean:0});g.pitch=0;
    S.veh=[];
    for(const [type,d] of Object.entries(VEH)){
      const v=makeVehicle(S,type,p.team,...origin,g.w);
      for(let seat=0;seat<d.seats.length;seat++){
        if(!vehEnter(S,g.w,p,[],{id:v.id,seat,spawn:true}))throw Error(type+'/'+seat);
        const view=seatView(S,p);
        for(const fp of [true,false])for(const body of [true,false])for(const pitch of [0,-1.1]){
          a.settings.fpBody=body;g.vehFP=g.psgFP=fp;g.pitch=p.pitch=pitch;
          g.adsOn=!fp && view==='tgun';
          g._render(1/60,{});
          const me=av.list.find(e=>e.a===p);
          const first=view==='gun'||(fp && ['third','arms'].includes(view));
          const hide=av.self?.hide;
          const near=bodyNear(me);
          // 運転席の一人称（2027-01-02 22:16 に承認）: 座って見回す時は、装甲車でも自分の体を描く。手は、体の手ではなく、
          //  操縦装置を握った左右の手（体の手首との間 8mm 以内）。構えて照準を見る時（下の aims）は描かない。ほかの席は前のまま
          const drive=!!d.seats[seat].drive, drv=g.cam.drv||null;
          const grip=!drv || !body || (drv.hands?.length===2 && [[0,7],[1,10]].every(([k,b])=>{
            const h=drv.hands[k],M=drv.M,w=[0,1,2].map(i=>h.c[i]+h.q[i]*.082);
            return Math.hypot(...[0,1,2].map(i=>M[i]*w[0]+M[4+i]*w[1]+M[8+i]*w[2]+M[12+i]-me.matsV[b*16+12+i]))<=.008;
          }));
          const ok=!near && vm.on===(view==='arms'&&fp) && !!drv===(fp&&drive) && grip && !!av.self===((first||!!drv)&&body) &&
            (!first || (!me?.gun && !me?.held && !me?.shield && (!me||body))) &&
            (!hide || (hide.includes(3)&&hide.includes(4)&&hide.includes(7)===(!!drv||view!=='third'))) &&
            [g.cam.x,g.cam.y,g.cam.z,g.cam.yaw,g.cam.pitch].every(Number.isFinite);
          out.push({type,seat,view,fp,body,pitch,vm:vm.on,hide,near,visible:!!me,ok});
        }
        if(d.seats[seat].drive && view==='tgun'){
          a.settings.fpBody=true;g.vehFP=true;g.adsOn=true;g.pitch=p.pitch=0;g._render(1/60,{});
          aims.push({type,sight:!!g.cam.sight,drv:!!g.cam.drv,self:!!av.self,body:!!av.list.find(e=>e.drv)});g.adsOn=false;
        }
        v.seats[seat]=null;p.veh=null;p.vHide=false;p.seatK=0;p.mountW=null;
      }
      S.veh=[];
    }
    return {seats:out,infantry,aims};
  });
  const errors=logs.filter(l=>l.startsWith('pageerror:')||/GL_INVALID|context lost/i.test(l));
  writeFileSync(dir+'/photos.json',JSON.stringify({build,records,seats,infantry,aims,errors},null,2));
  assert.deepEqual(errors,[]);
  assert.equal(seats.length,48*8);
  assert.deepEqual(infantry.filter(s=>!s.ok),[]);
  assert.deepEqual(seats.filter(s=>!s.ok),[]);
  assert.deepEqual(aims,['lav25','btr82'].map(type=>({type,sight:true,drv:false,self:false,body:false})));
  assert.deepEqual(records.filter(s=>s.held),[]);
} finally {await env.close()}
