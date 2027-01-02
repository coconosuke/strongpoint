// 作業19。実際の射撃場で設置成功の通知と乗降の入力を再生する。
import { suite } from './lib.mjs';
import { launch, openPage, waitTitle, INIT } from '../lib/browser.mjs';
import { mkdirSync } from 'node:fs';

export default async function () {
  const {check,attempt,done}=suite('19u','設置モーションと乗降の表示');
  const dir='test-results/stage4/19u';
  mkdirSync(dir,{recursive:true});
  const env=await launch();
  try {
    await attempt('通常描画',async()=>{
      const {page,logs}=await openPage(env,'dist/claude/preview.html',{w:844,h:390,mobile:true,touch:true,init:INIT});
      await waitTitle(page);
      await page.evaluate(()=>{__app._seed=()=>3;__app.startWar({wmode:'range'})});
      await page.waitForFunction(()=>__app.game?.p?.alive && __app.game.p.ws.st==='ready' &&
        +getComputedStyle(document.querySelector('#fade')).opacity<.05,null,{timeout:180000});
      const motion=await page.evaluate(()=>{
        const a=__app,g=a.game,{p,S,vm}=g;
        a.freeze=true;
        const old=p.ws;
        const rows=[];
        for(const gear of ['apmine','atmine','clay']) {
          p.ws={...old,gear,slot:2,st:'draw',t:.6};
          g._events([{e:'mine',k:'place',by:p.id,kind:gear}]);
          const frames=[];
          for(const t of [0,6,14,22]) {
            S.t+=t;
            p.ws.t=.6-t*S.dt;
            g._render(1/60,{});
            const M=vm.Mm;
            frames.push([vm.nade, M[13], M[12], M[14],g.av.minePhase(S,p)]);
            S.t-=t;
          }
          rows.push([gear,frames]);
        }
        p.ws=old;
        return rows;
      });
      for(const [gear,[start,reach,release,ready]] of motion)
        check(gear+'を下げて離し次を持つ',start[0]===gear && reach[0]===gear && reach[1]<start[1]-.02 &&
          release[0]===null && ready[0]===gear && ready[4]===null,[start,reach,release,ready]);
      await page.evaluate(async()=>{
        const {makeVehicle,vehEnter}=await import('/src/war/vehicles.js');
        const g=__app.game,{S,p}=g, origin=[p.x,p.z,p.yaw];
        S.veh=[];g._setWorld();
        window.driver=type=>{
          S.veh=[];p.veh=null;
          const v=makeVehicle(S,type,p.team,...origin,g.w);
          if(!vehEnter(S,g.w,p,[],{id:v.id,seat:0,spawn:true})) throw Error(type);
          g.vehFP=false;g.yaw=v.yaw;g.pitch=0;
          g.adsOn=true;g.stance=2;g._rideReset();
          g._edges({edges:[{b:'ads',k:'tap'},{b:'crouch',k:'long'}]});
          g._render(.016,{});g._hud(.1);
          const btn=document.querySelector('#hud [data-btn=view]');
          const visible=btn.offsetWidth>0 && getComputedStyle(btn).visibility==='visible' && !btn.classList.contains('na');
          const third=g.wv.opticId==null;
          g._edges({edges:[{b:'view',k:'down'}]});
          // 2D の枠はなく、3D の潜望鏡（車内と窓）が実際に描かれる（2027-01-02 22:16 に承認。前は、2D の枠 .hud-peri が出ていること）
          let drawn=0;const wv=g.wv,open=wv._openings;wv._openings=function(...a){drawn++;return open.apply(this,a)};
          try{g._render(.016,{});g._hud(.1)}finally{delete wv._openings}
          return {visible,third,fp:g.vehFP,pose:!g.stance&&!g.adsOn,optic:g.wv.opticId===v.id,
            noFrame:!document.querySelector('.hud-peri'),
            periscope:drawn>0 && !!g.cam.drv?.peri && wv.drv?.id===v.id && !!wv.mesh[type].cock?.back && !!wv.mesh[type].cock?.front};
        };
      });
      for(const type of ['m1','t90','lav25','btr82']) {
        const r=await page.evaluate(t=>driver(t),type);
        check(type+' 運転席の視点切替と乗車前の指の解除',Object.values(r).every(Boolean),r);
        await page.screenshot({timeout:90000,path:dir+'/'+type+'.png'});
      }
      check('描画例外なし',!logs.some(l=>l.includes('pageerror')),logs.filter(l=>l.includes('pageerror')).slice(0,3));
    });
  } finally {await env.close()}
  return done();
}
