// 実ゲームの地図・描画を固定カメラで比較する。地形や岩の位置、画材は変更しない。
// 比較先のチェックアウトでも同じファイルを tests/ に置き、ビルド後に実行する。
import { launch, openPage, waitTitle, ROOT, INIT } from './lib/browser.mjs';
import fs from 'node:fs';
import path from 'node:path';

const env = await launch();
const out = path.join(ROOT,'test-results/feedback134');
fs.mkdirSync(out,{recursive:true});
const dir = fs.mkdtempSync(path.join(out,'view-'));
console.log(dir);
try {
  const {page,logs} = await openPage(env,'dist/claude/preview.html',{w:844,h:390,init:INIT,touch:true,mobile:true});
  await waitTitle(page);
  await page.evaluate(()=>{
    const a=window.__app;
    a._seed=()=>7;
    a.startWar({wmode:'conquest',size:'large'});
  });
  await page.waitForSelector('#hud .hud-deploy.on .dps-go',{timeout:180000});
  const rows=[];
  for (const id of [31616,31627,28312]) {
    const {image,...data}=await page.evaluate(id=>{
      const a=window.__app,g=a.game,r=g.r,b=g.w.boxes.find(q=>q.id===id && q.kind==='rock');
      a.freeze=true;
      const x=(b.x0+b.x1)/2, z=(b.z0+b.z1)/2;
      const cam={x,y:b.y1+4,z:z-10,yaw:0,pitch:Math.atan2((b.y0+b.y1)/2-b.y1-4,10),roll:0,fov:Math.PI/3};
      r.warmWar(cam.x,cam.z);
      r.render({cam,doors:g.S.doors,lights:[],dt:1/60,post:{smoke:0,exposure:1},shadows:false,ambMin:0});
      return {id,cam,vis:b.vis,build:window.__BUILD,quality:a.settings.quality,image:r.canvas.toDataURL()};
    },id);
    fs.writeFileSync(path.join(dir,id+'.png'),Buffer.from(image.split(',')[1],'base64'));
    rows.push(data);
  }
  fs.writeFileSync(path.join(dir,'camera.json'),JSON.stringify({rows,logs},null,2));
  if(logs.some(s=>s.startsWith('pageerror'))) throw Error('pageerror');
} finally { await env.close(); }
