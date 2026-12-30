// 作業18。射撃場の描画に、通常戦の車両を置いて全席を確認する。
import {suite} from './lib.mjs';
import fs from 'node:fs';
export default async function () {
const {check,attempt,done}=suite('18u','車外での長押し・全席の視点');
const dir='test-results/stage4/18u';
fs.mkdirSync(dir,{recursive:true});
const {launch,openPage,waitTitle,touchControls,INIT}=await import(process.cwd()+'/tests/lib/browser.mjs');
const env=await launch();
try { await attempt('座席と視点',async()=>{
 const {page,logs}=await openPage(env,'dist/claude/preview.html',{w:844,h:390,mobile:true,touch:true,init:INIT});
 page.on('pageerror',e=>console.log(e.message));
 await waitTitle(page);
 await page.evaluate(()=>{__app._seed=()=>3;__app.startWar({wmode:'range'})});
 await page.waitForFunction(()=>__app.game?.p?.alive && __app.game.p.ws.st==='ready' && +getComputedStyle(document.querySelector('#fade')).opacity<0.05,null,{timeout:160000});
 const initial=await page.evaluate(async()=>{
   const {makeVehicle,vehEnter,VEH,vehToWorld}=await import('/src/war/vehicles.js'),a=__app,g=a.game,{S,p}=g; a.freeze=true;S.veh=[];g._setWorld();
   const x=p.x,z=p.z;const v=makeVehicle(S,'lav25',p.team,x+2.8,z,0,g.w);
   const b=S.byId[999]={id:999,pid:null,ai:{},team:p.team,alive:true,ws:{},name:'bot',inv:{}};
   vehEnter(S,g.w,b,[],{id:v.id,seat:0,spawn:true});
   g._hud(.1);
   const target=document.querySelector('[data-btn=seat0]');console.log(target);
   return [p.pid,g._vehView()?.state,target?.className,target?.getBoundingClientRect().toJSON(),a.screens.cur];
 });
 check('車外は通常時に座席図を出さない',!initial[2] && initial[1]==='near',initial);
 const {center,holdAt,tapAt}=await touchControls(page);
 const ride=await center('#hud .hb[data-btn=veh]');
 const drain=()=>page.evaluate(()=>{const a=__app,g=a.game;g._edges(a.input.take());g._hud(.1);return g.acts.splice(0)});
 await tapAt(ride);
 const short=await drain();
 check('乗車短押しは従来の乗車',short.length===1 && short[0].a==='vehIn' && short[0].seat==null,short);
 await holdAt(ride,520);
 const long=await drain();
 const open=await page.evaluate(()=>document.querySelector('.outside [data-btn=seat0]')?.className);
 check('乗車長押しで開き、車外のAI運転席に交代の印',!long.length && open?.includes('swap'),[long,open]);
 await tapAt(await center('.outside [data-btn=seat3]'));
 const empty=await drain();
 check('空席を指定して直接乗車',empty.length===1&&empty[0].direct&&empty[0].seat===3,empty);
 const target=await center('[data-btn=seat0]');
 await page.screenshot({timeout:90000,path:dir+'/out.png'});
 const consume=()=>page.evaluate(()=>{const a=__app,g=a.game; g._edges(a.input.take());return g.acts.splice(0)});
 await tapAt(target);
 const tap=await consume();
 check('短押しだけでは交代を決定しない', tap.length===1 && tap[0].start,tap);
 await holdAt(target,700);
 const hold=await consume();
 check('0.7秒押すと同じ相手に交代要求',hold.length===2 && hold[0].start && hold[1].a==='callSeat' && hold[1].other===hold[0].other && !hold[1].start,hold);
 const away=await page.evaluate(()=>{const g=__app.game;g.p.x+=10;g._hud(.1);g.p.x-=10;g._hud(.1);return document.querySelector('.hud-seats.outside').classList.contains('hidden')});
 check('車から離れて戻ると閉じている',away);
 const views=await page.evaluate(async()=>{
   const {makeVehicle,vehEnter,VEH,toLocal}=await import('/src/war/vehicles.js'),a=__app,g=a.game,{S,p}=g; S.veh=[];
   const origin=[p.x,p.z,p.yaw],render=g.r.render.bind(g.r);g.r.render=()=>{};let cases=0;const err=[];
   for(const [type,D] of Object.entries(VEH)){
    const v=makeVehicle(S,type,p.team,...origin,g.w);
    for(let i=0;i<D.seats.length;i++){
      if(!vehEnter(S,g.w,p,[],{id:v.id,seat:i,spawn:true})) throw Error(type+i);
      for(const speed of [0,12]){
       g.yaw=p.yaw;g.pitch=0;g.vehFP=g.psgFP=true;v.spd=speed;v.roll=speed*.01;
       g._render(1/60,{});cases++;
       const c=g.cam,l=toLocal(v,c.x,c.y,c.z,[0,0,0]);
       if(i===0&&(D.apc||D.tank)&&(!(c.peri||g._peri)||g.wv.opticId!==v.id||l[1]<=D.hull[0][4]))err.push([type,i,'optic',l]);
       if(!l.every(Number.isFinite)||(D.apc&&i>0&&(g._peri||g.wv.cabinId!==v.id||Math.abs(l[1]-D.seats[i].y-.81)>.02)))err.push([type,i,l]);
      }
      v.seats[i]=null;p.veh=null;p.vHide=false;p.seatK=0;p.mountW=null;
    }S.veh=[];
   }
   g.r.render=render;
   window.show=type=>{S.veh=[];p.veh=null;const v=makeVehicle(S,type,p.team,...origin,g.w);vehEnter(S,g.w,p,[],{id:v.id,seat:3,spawn:true});g.yaw=p.yaw+.65;g.pitch=-.1;g._render(.016,{});g._hud(.1)};
   return {cases,err};
 });
 check('全48席・停車と走行、装甲車の兵員席は室内の目の高さ',views.cases===96 && !views.err.length,views);
 for(const t of ['lav25','btr82']){await page.evaluate(t=>show(t),t);await page.screenshot({timeout:90000,path:dir+'/'+t+'.png'})}
 check('画面の例外なし',!logs.some(l=>l.includes('pageerror')),logs.filter(l=>l.includes('pageerror')).slice(0,4));
 });
}finally{await env.close()}
return done();
}
