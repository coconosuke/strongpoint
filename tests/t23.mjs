// T23。点検対象を先に確定。途中終了・部分実行した場合も未実行を母数から落とさない。
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {launch, openPage, ROOT, waitTitle, INIT} from './lib/browser.mjs';
import {catalog,guns,customCSV} from './t23-catalog.mjs';
import {install} from './t23-page.mjs';
import {summarize} from './t23-report.mjs';

const SIZES = [
  { id: 'iphone14-横', w: 844, h: 390, insets: { l: 47, r: 47, b: 21 }, orient: 90 },
  { id: 'iphone14-縦', w: 390, h: 844, insets: { t: 47, b: 34 }, orient: 0 },
  { id: 'iphoneSE-横', w: 667, h: 375, insets: {}, orient: -90 },
  { id: 'iphoneSE-縦', w: 375, h: 667, insets: { t: 20 }, orient: 0 },
  { id: 'proMax-横', w: 932, h: 430, insets: { l: 59, r: 59, b: 21 }, orient: -90 },
  { id: 'proMax-縦', w: 430, h: 932, insets: { t: 59, b: 34 }, orient: 0 },
  { id: 'mini-横', w: 812, h: 375, insets: { l: 50, r: 50, b: 21 }, orient: 90 },
  { id: '小さい-横', w: 568, h: 320, insets: {}, orient: 90 },
  { id: 'iPad-横', w: 1180, h: 820, insets: { b: 20 }, orient: 90 },
  { id: 'PC', w: 1280, h: 720, insets: {}, orient: null },
];
const phases=[0,.5,.7,.8,.85,.9,.95,1,.95,.9,.85,.8,.7,.5,0];
const qualities=['low','medium','high','custom'];
const t24=process.argv.includes('--t24') ? await import('./t24.mjs') : null;
const dir=path.join(ROOT,'test-results',t24?'T24':'T23');
mkdirSync(dir,{recursive:true});
const out=process.env.T23_RESUME || mkdtempSync(path.join(dir,'run-'));
console.log(out);
const filepath=name=>path.join(out,name);
const save=(name,data)=>writeFileSync(filepath(name),JSON.stringify(data,null,2));
const resume=name=>existsSync(filepath(name))?JSON.parse(readFileSync(filepath(name))):null;
const rows=catalog().sort((a,b)=>a.group.localeCompare(b.group));
for(const row of rows) {
  const gun=guns.find(g=>g.id===row.id);
  row.slot=gun.slot;row.cls=gun.classes[0]||'assault';
}
const options=t24?.register(rows);
if (t24) save('options.json',options);
const scope=process.env.T23_SAMPLE==='1';
const indices=rows.map((_,i)=>i).filter(i=>!scope || rows[i].id==='m4a1'||rows[i].id==='g17'||rows[i].id==='at308');
const cells=qualities.flatMap(quality=>SIZES.map(size=>({quality,size,id:quality+'-'+size.id})));
const meta=resume('meta.json') || {commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),start:new Date(),phases,scope,cells,errors:[],task:t24?'T24':'T23'};
assert.equal(meta.task||'T23',t24?'T24':'T23');
if (meta.scope!==scope) throw Error('部分実行と全実行の混在');
assert.deepEqual(meta.phases,phases);
assert.deepEqual(meta.cells.map(({quality,size,id})=>({quality,size,id})),cells);
const previous=resume('inventory.json');
if (previous) assert.deepEqual(previous,JSON.parse(JSON.stringify({guns,rows})));
const env=await launch();
// 通常のゲーム画面から同じ中心領域を取得。直後に照準レイヤーだけを隠した対照との差分を測定。
async function pixels([on,off]) {
  const data=await Promise.all([on,off].map(async b=>{
    const img=new Image();img.src='data:image/png;base64,'+b;await img.decode();
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
    return ctx.getImageData(0,0,c.width,c.height);
  }));
  const [a,b]=data;
  let center=0,red=0,pattern=0,edge=0;
  for (let i=0;i<a.data.length;i+=4) {
    const d=Math.max(...[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));
    if (d<8) continue;
    const x=(i/4)%a.width-a.width/2+.5, y=Math.floor(i/4/a.width)-a.height/2+.5;
    const r2=x*x+y*y;
    if (r2<25) {
      center++;
      if (a.data[i]>a.data[i+1]+30 && a.data[i]>a.data[i+2]+30) red++;
    }
    else if(r2<=120**2) pattern++;
    else if (r2>160**2) edge++;
  }
  return {center,red,pattern,edge};
}
const photos=resume('photos.json')||{};
const seen=new Map();
try {
  const {page,logs}=await openPage(env,'dist/claude/preview.html',{w:844,h:390,mobile:true,touch:true,init:INIT});
  await waitTitle(page);
  if (meta.browser) assert.equal(meta.browser,env.browser.version());
  meta.browser=env.browser.version();
  const build=await page.evaluate(()=>{
    const a=window.__app;
    a._seed=()=>3;
    a.startWar({wmode:'range'});
    return window.__BUILD;
  });
  if (meta.build && build.hash!==meta.build.hash) throw Error('異なるビルドの再開');
  if (meta.build) (meta.restarts??=[]).push({at:new Date(),build});
  else meta.build=build;
  save('inventory.json',{guns,rows});
  await page.waitForFunction(()=>__app.game?.p?.alive && __app.game.p.ws.st==='ready' &&
    +getComputedStyle(document.querySelector('#fade')).opacity<0.05,null,{timeout:180000});
  await page.evaluate(install,{rows,phases});
  if (t24) {
    meta.menu=await page.evaluate(t24.optionMarkup,options);
    if (meta.menu.errors.length) process.exitCode=1;
  }
  const screen=async({quality,size})=>{
    await page.setViewportSize({width:size.w,height:size.h});
    return page.evaluate(q=>window.t23.screen(q),{quality,size});
  };
  save('meta.json',meta);
  for(const cell of meta.cells) {
    const name=cell.id+'.json';
    if (scope && cell!==meta.cells[0]) break;
    const recorded=resume(name);
    if (recorded?.length===indices.length && cell.observed &&
        recorded.every((o,i)=>o.key===rows[indices[i]].key)) continue;
    cell.observed=await screen(cell);
    const batch=[],start=Date.now();
    for(let i=0;i<indices.length;i+=32) {
      batch.push(...await page.evaluate(ix=>window.t23.batch(ix),indices.slice(i,i+32)));
      if(i%160===0) console.log(cell.id,batch.length,Date.now()-start);
    }
    save(name,batch);
    save('meta.json',meta);
    console.log('done',cell.id,Date.now()-start);
  }
  await screen(cells[0]);
  mkdirSync(filepath('images'),{recursive:true});
  for(const i of indices) {
    const row=rows[i];
    if(photos[row.key] && existsSync(filepath(photos[row.key].file))) continue;
    const state=await page.evaluate(i=>window.t23.photo(i),i);
    // 等倍の広視野スコープだけは左右の暗い縁が切れないよう画面幅を確保する。
    const clip=state.scope.includes(' wide')?{x:0,y:0,width:844,height:390}:{x:222,y:0,width:400,height:390};
    const file='images/'+row.key.replaceAll('/','-')+'.png';
    const on=await page.screenshot({clip,path:filepath(file)});
    const style=await page.addStyleTag({content:'.hud-scope,.hud-reticle { visibility:hidden !important; }'});
    const off=await page.screenshot({clip});
    await style.evaluate(e=>e.remove());
    photos[row.key]={...state,file,...await page.evaluate(pixels,[on,off].map(v=>v.toString('base64')))};
    if (i%20===0) {save('photos.json',photos);console.log('photo',i,photos[row.key]);}
  }
  meta.errors.push(...logs.filter(l=>l.startsWith('pageerror:') || /GL_INVALID|context lost/i.test(l)));
} catch(e) {
  meta.errors.push(String(e.stack));throw e;
} finally {
  await env.close();
  save('photos.json',photos);
  for(const cell of cells) for(const obs of resume(cell.id+'.json')||[]) {
    if(!seen.has(obs.key)) seen.set(obs.key,[]);
    seen.get(obs.key).push({cell:cell.id,...obs});
  }
  const {checked,summary}=summarize(out,rows,guns,seen,photos,meta);
  if(!scope) summary.custom=await customCSV(rows,filepath('custom.csv.gz'),checked);
  if (summary.missing || summary.errors.length || summary.custom?.failed) process.exitCode=1;
  if (t24) {
    const report=t24.verify(rows,seen,checked,options);
    if (!meta.menu) report.errors.push(['一覧','未点検']);
    else for (const item of meta.menu.errors) report.errors.push(['一覧',...item]);
    // 既存の窓枠・レティクル検査とは独立に、接眼筒の出入りを全段階で確認。
    for (const r of rows) {
      const active=(r.integrated || r.boost!=='none') && r.index===0;
      const trace=phases.map(a=>active && a>.7?1:0).join('');
      for (const o of seen.get(r.key)||[]) {
        if (o.eyepiece!==trace) report.errors.push(['接眼筒',r.key,o.cell,o.eyepiece,trace]);
      }
    }
    save('t24.json',report);
    summary.t24={choices:options.length,panels:meta.menu?.panels,items:meta.menu?.choices,
      loadoutChanges:report.changes.filter(([group])=>group==='loadout').length,
      reserveChanges:report.changes.filter(([group])=>group==='reserve').length,
      shapes:report.shapes.length,errors:report.errors.length};
    if (report.errors.length) process.exitCode=1;
  }
  meta.end=new Date();
  save('meta.json',meta); save('summary.json',summary); console.log(summary);
}
