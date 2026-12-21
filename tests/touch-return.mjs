// 実入力経路の境界を合成イベントで再生。フレーム数は処理機会の選択だけを測る。
import { launch, openPage, waitTitle, INIT } from './lib/browser.mjs';
import { Match } from '../src/app/game.js';
import { DEFAULTS, adsSensK } from '../src/app/settings.js';
import { VERSION } from '../src/engine/data/version.js';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const base='test-results/touch-return';
mkdirSync(base,{recursive:true});
const dir=mkdtempSync(base+'/run-');
console.log(dir);
const env=await launch();
try {
  const {page}=await openPage(env,'dist/claude/preview.html',{w:844,h:390,mobile:true,touch:true,init:INIT});
  await waitTitle(page);
  const schedule=await page.evaluate(()=>{
    const app=window.__app;
    window.requestAnimationFrame=()=>0;
    app.mode='probe';
    return [[60,60,0],[60,60,3.6],[120,120,3.2],[90,60,0],[120,60,0],[60,30,0]].map(([hz,cap,jitter])=>{
      app.fpsCap=()=>cap;
      app.freeze=true; app.loop(1000); app.freeze=false;
      let count=0, max=0;
      for(let i=1;i<=10*hz;i++) {
        const t=1000+1000*i/hz+(i%2?jitter:0), prev=app.last;
        app.loop(t);
        if(app.last===t){count++; max=Math.max(max,t-prev);}
      }
      return {hz,cap,jitter,count,max};
    });
  });
  await page.route('**/probe.html',r=>r.fulfill({contentType:'text/html',body:'<body style="touch-action:none"><button data-btn="fire"></button><button data-btn="zoom"></button></body>'}));
  await page.goto(env.base+'probe.html');
  const data=await page.evaluate(async()=>{
    const {Input}=await import('/src/ui/input.js'), {Stage}=await import('/src/ui/stage.js');
    const body=document.body, [fire,zoom]=document.querySelectorAll('button');
    const stage={w:844,h:390,toStage:Stage.prototype.toStage};
    const input=new Input(stage,body);
    input.enabled=true;
    let now=1000;
    Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
    function send(type,id,x,area=body,sample,y=150) {
      const e=new PointerEvent('pointer'+type,{pointerId:id,pointerType:'touch',buttons:1,clientX:x,clientY:y,bubbles:true});
      Object.defineProperty(e,'timeStamp',{value:now});
      if(sample!=null) Object.defineProperty(e,'getCoalescedEvents',{value:()=>[{timeStamp:now,clientX:sample,clientY:y}]});
      area.dispatchEvent(e);
    }
    function touch(type,x,area) {
      const point=new Touch({identifier:17,target:area,clientX:x,clientY:150});
      const e=new TouchEvent('touch'+type,{touches:type==='end'?[]:[point],changedTouches:[point],bubbles:true});
      Object.defineProperty(e,'timeStamp',{value:now});
      area.dispatchEvent(e);
      return point.clientX;
    }
    const cases=[];
    for(const fps of [15,30,60,120]) for(const source of ['fraction','merged','touch']) for(const step of [.01,-.01,.125,-.125])
      for(const area of [body,fire]) {
        input.reset(); now+=200;
        send('down',7,620,area); now+=10; send('move',7,620-step,area); send('up',7,620-step,area);
        now+=50; input.take(); now+=2;
        const origin=step>0?500.75:500.25;
        const raw=x=>source==='fraction'?x:Math.round(x);
        send('down',7,raw(origin),area); touch('start',origin,area);
        // Touch.clientX が float32 の環境でも実際に渡った各差分と比較する。
        const dx=[],delivered=[];
        let prev=origin;
        for(let i=1;i<=16;i++) {
          now+=1000/fps;
          const x=origin+i*step;
          send('move',7,raw(x),area,source==='merged'?x:null);
          const tx=touch('move',x,area);
          const actual=source==='touch'?tx:x;
          delivered.push(actual-prev); prev=actual;
          now+=.5; dx.push(input.take().lookDX);
        }
        send('up',7,raw(origin+16*step),area); touch('end',origin+16*step,area);
        now+=100; dx.push(input.take().lookDX);
        cases.push({fps,source,step,fire:area===fire,dx,delivered});
      }
    input.reset(); now+=100;
    send('down',1,500); now+=10; send('move',1,501); now+=6; input.take();
    now+=4; send('move',1,502); now+=.25; input.take(); now+=.25; send('up',1,502);
    now+=.5; const lift=input.take().lookDX;
    send('down',2,700); now++; send('move',2,699.99); now+=4; const restart=input.take().lookDX;
    const holds=[];
    for(const k of ['up','cancel']) {
      input.reset(); send('down',1,500,fire); send('down',2,505,fire); input.take();
      send(k,1,500,fire); const kept=input.take().fire;
      send('up',2,505,fire); holds.push({k,kept,end:input.take().fire});
    }
    const gestures=[];
    for(const [ms,k] of [[80,'up'],[359,'up'],[360,'up'],[510,'up'],[80,'cancel']]){
      input.reset(); now+=100; send('down',1,500,zoom);
      const edges=input.take().edges;
      for(let i=0;i<ms;i+=10){now+=Math.min(10,ms-i);edges.push(...input.take().edges);}
      send(k,1,500,zoom); edges.push(...input.take().edges); gestures.push({ms,k,edges});
    }
    let reads=0;
    const rotated={rotated:true,h:390,viewport:()=>{reads++;return {W:390};}};
    for(let i=0;i<240;i++) if(Stage.prototype.toStage.call(rotated,100,450)[1]!==290) throw Error('rotation');
    return {cases,lift,restart,holds,gestures,reads};
  });
  const settings={...DEFAULTS,aimAssist:'off',gyro:'off'};
  const player=wi=>({alive:true,st:0,ads:1,ws:{slot:0},inv:{w:[wi]}});
  const game=p=>({app:{settings},p,S:{war:true},yaw:0,pitch:0,acts:[]});
  for(const g of data.gestures) {
    const m=game(player({att:{sight:'lpvo',cant:'cDot'}}));
    Match.prototype._edges.call(m,g);
    g.acts=m.acts;
  }
  let bad=0,reverse=0,zeros=0;
  for(const row of data.cases){
    row.rotation={};
    for(const z of [0,1,6,15,20,40]) {
      const m=game(player({att:{sight:z>1?'scope'+z:'holo'}}));
      m.p.ads=z?1:0;
      const factor=-.0052*adsSensK(settings,z||1,m.p.ads)*(row.fire?settings.sensFire||1:1);
      const expected=factor*row.step;
      const deltas=row.dx.map(lookDX=>{
        const prev=m.yaw;
        Match.prototype._look.call(m,{lookDX,lookDY:0,fire:row.fire},1/row.fps);
        return m.yaw-prev;
      });
      const error=Math.max(...deltas.map((v,i)=>Math.abs(v-(i===16?0:factor*row.delivered[i]))));
      if(error>1e-9) bad++;
      if(deltas[0]*expected<0) reverse++;
      if(!deltas[0]) zeros++;
      row.rotation[z]={expected,deltas,error};
    }
  }
  const totals={version:VERSION,bad,reverse,zeros,schedule,holds:data.holds,lift:data.lift,restart:data.restart,reads:data.reads,actions:data.gestures.map(g=>g.acts)};
  writeFileSync(dir+'/results.json',JSON.stringify({totals,...data}));
  console.log(JSON.stringify(totals));
  assert.equal(bad,0);
  assert.ok(data.holds.every(r=>r.kept&&!r.end));
  assert.ok(Math.abs(data.restart+.01)<1e-8);
  assert.ok(schedule.every(s=>Math.abs(s.count-s.cap*10)<=1));
  assert.equal(data.reads,0);
  assert.deepEqual(totals.actions,[[{a:'zoom'}],[{a:'zoom'}],[{a:'zoom',aux:true}],[{a:'zoom',aux:true}],[]]);
} finally { await env.close(); }
