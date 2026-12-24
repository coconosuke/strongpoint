import fs from 'node:fs';
import path from 'node:path';
import { INIT, ROOT, launch, openPage, waitTitle } from './lib/browser.mjs';
import { WAR_PX } from '../src/ui/warplan.js';
import { parkInPage } from './lib/park.mjs';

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
  { id: 'island-left', w: 932, h: 430, insets: { l: 62, r: 17, b: 21 }, orient: 90 },
  { id: 'island-right', w: 932, h: 430, insets: { l: 17, r: 62, b: 21 }, orient: -90 },
  { id: 'notch-right', w: 844, h: 390, insets: { r: 47, b: 21 }, orient: -90 },
  { id: 'hole-left', w: 812, h: 375, insets: { l: 38, b: 16 }, orient: 90 },
  { id: 'hole-top', w: 844, h: 390, insets: { t: 28, b: 16 }, orient: 0 },
  { id: 'hole-portrait', w: 390, h: 844, insets: { t: 34, r: 18, b: 34, l: 12 }, orient: 0 },
  { id: 'home-portrait', w: 430, h: 932, insets: { t: 34, b: 59 }, orient: 180 },
  { id: 'rounded', w: 812, h: 375, insets: { l: 22, r: 22, t: 12, b: 20 }, orient: null },
];
const base = path.join(ROOT, 'test-results/feedback134');
fs.mkdirSync(base, { recursive: true });
const dir = fs.mkdtempSync(path.join(base, 'ui-'));
console.log(dir);
const report = { maps: [], variants: [], errors: [] };
const save = () => fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(report, null, 2));
function mapTest({ size, unit, variant = 'base' }) {
  const app = window.__app, g = app.game, h = g.hud;
  window.__testInsets = size.insets;
  window.__testOrient = size.orient;
  app.stage.layout();
  const d = g._warDeployData(), q = h.dps, c = q.cv.getContext('2d');
  if (variant==='selected') d.sel=d.opts.find(o=>o.veh&&!o.gar).id; // 地図に印の出る、味方の車の空き席
  if (variant==='none') d.opts=d.opts.filter(o=>!o.veh);
  if (variant==='fromLoadout') {
    h.deploy({...d,lo:true});
    if (getComputedStyle(q.vehs).visibility!=='hidden') throw Error('vehicles over loadout');
  }
  const draw = c.drawImage;
  let image;
  c.drawImage = function(img, ...xy) {
    if (img === d.img) image = xy;
    draw.call(this, img, ...xy);
  };
  q.cache.map = null;
  try { h.deploy(d); } finally { delete c.drawImage; }
  const box = e => [e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight];
  const offset = ([l,t,r,b]) => [l+q.mapw.offsetLeft,t+q.mapw.offsetTop,r+q.mapw.offsetLeft,b+q.mapw.offsetTop];
  const veh = offset(box(q.vehs)), cv = offset(box(q.cv));
  const [x,y,w,z] = image, [l,t,r,b] = d.rect;
  const sx = w / d.img.width / unit, sy = z / d.img.height / unit;
  const field = [cv[0]+x+l*sx,cv[1]+y+t*sy,cv[0]+x+r*sx,cv[1]+y+b*sy];
  const {safe, w:W, h:H} = app.stage;
  const errors = [];
  const occupied = { squad:q.sq, card:q.card, top:q.top, bottom:q.bot };
  const overlap = (a,b) => Math.min(a[2],b[2]) > Math.max(a[0],b[0]) && Math.min(a[3],b[3]) > Math.max(a[1],b[1]);
  const driving = d.opts.filter(o=>o.veh).length;
  if (!!driving!==!!q.vehs.offsetWidth) errors.push('column visibility');
  if (variant==='selected' && (!q.vehs.querySelector('.dps-v.on') || !q.pts.querySelector('.vm'))) errors.push('selection');
  for (const [name,A] of Object.entries(driving ? {field,veh} : {field})) {
    if (A[0]<safe.l || A[1]<safe.t || A[2]>W-safe.r || A[3]>H-safe.b || A[0]>=A[2] || A[1]>=A[3]) errors.push(name+' bounds');
    for (const [k,e] of Object.entries(occupied)) if (e.offsetWidth && overlap(A,box(e))) errors.push(name+' vs '+k);
  }
  if (overlap(field,veh)) errors.push('map vs vehicles');
  if (overlap(cv,veh)) errors.push('canvas vs vehicles');
  if (q.vehs.querySelectorAll('.dps-v').length !== d.opts.filter(o=>o.veh).length) errors.push('vehicles');
  if (Math.abs(sx-sy)>1e-5 || sx<=0) errors.push('scale');
  for (const el of q.pts.children) {
    const a = offset(box(el).map((v,i)=>v+(i%2?q.pts.offsetTop:q.pts.offsetLeft)));
    if (overlap(a,veh) || a[0]<cv[0] || a[2]>cv[2] || a[1]<cv[1] || a[3]>cv[3]) errors.push('point '+el.dataset.sub);
  }
  return { id:size.id, variant, rect:d.rect, field, veh, cv, vehicles:driving, errors };
}

const env = await launch();
try {
  const { page,logs } = await openPage(env, 'dist/claude/preview.html', { ...SIZES[0], touch:true,mobile:true,init:INIT });
  await waitTitle(page);
  report.build = await page.evaluate(() => {
    window.__app._seed = () => 7;
    window.__app.startWar({ wmode:'conquest',size:'large' });
    return window.__BUILD;
  });
  await page.waitForSelector('#hud .hud-deploy.on .dps-go',{timeout:180000});
  // 暗転開始直後の透明なフレームで停止すると、撮影中に覆いが不透明になる。
  await page.waitForFunction(() => window.__app.game.intro <= 0 &&
    +getComputedStyle(document.querySelector('#fade')).opacity === 0, null, {timeout:180000});
  await parkInPage(page, 'car', true); // 試合の始めに車はない（0.1.144から）ので、味方が運転する車を1台、出撃の画面と同じ仕組みで出す
  await page.evaluate(async () => { window.__app.freeze=true; await document.fonts.ready; });
  for (const size of SIZES) {
    await page.setViewportSize({ width:size.w,height:size.h });
    const row = await page.evaluate(mapTest, { size,unit:WAR_PX });
    report.maps.push(row);
    if (row.errors.length) report.errors.push([size.id,row.errors]);
    if ([844,568,1280].includes(size.w) && size.id !== 'hole-top' && size.id !== 'notch-right')
      await page.screenshot({path:path.join(dir,size.id+'.png')});
    for (const variant of ['selected','none','fromLoadout']) {
      const extra=await page.evaluate(mapTest, {size,unit:WAR_PX,variant});
      report.variants.push(extra);
      if(extra.errors.length) report.errors.push([size.id,variant,extra.errors]);
    }
    save();
  }
  console.log(report.maps[0],report.maps[7]);
  report.hp = await page.evaluate(() => {
    const a=window.__app,g=a.game,p=g.p;
    p.alive=true; p.down=false; g.hud.deploy(null);
    return [0.001,0.04,0.25,0.499,0.5,1,99.7].map(hp=>{
      p.hp=hp; g._hud(0);
      return [hp,g.hud.info.vitals.querySelector('.hp b').textContent];
    });
  });
  if (report.hp.some(([v,n])=>+n!==Math.max(1,Math.round(v)))) report.errors.push('HP');
  console.log(report.hp);
  report.edit = await page.evaluate(() => {
    const a=window.__app, h=a.hud, s=a.settings, key='hardentry.v1.settings';
    const tap = e => {
      for (const type of ['pointerdown','pointerup'])
        e.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:134,bubbles:true}));
    };
    const bar = sel => h.editBar.querySelector(sel);
    const action = id => tap(bar('[data-a='+id+']'));
    const dialog = () => document.querySelector('.hud-leave[open]');
    const open = () => a.editHud(()=>{});
    const read = () => localStorage.getItem(key);
    const slide = n => {
      const name=bar('select.nm');
      name.value='fire'; name.dispatchEvent(new Event('change'));
      const size=bar('[data-k=s]');
      size.value=n; size.dispatchEvent(new Event('input'));
    };
    const checks={};
    const hud = data => JSON.stringify([data.hud,data.hudVeh,data.hudBarPos]);
    const base=hud(s), orig=read();
    open(); action('discard');
    checks.pristine=!h.editing && read()===orig;
    if(h.editing) return checks;
    open(); slide(1.25);
    checks.draft=base!==hud(s) && orig===read();
    a.applySettings();
    checks.externalSave=hud(JSON.parse(read()))===base;
    const stored=read(), draft=hud(s);
    action('discard');
    checks.ask=!!dialog() && h.editing && read()===stored;
    if(!dialog()) return checks;
    tap(dialog().querySelector('.tm-cancel'));
    checks.cancel=h.editing && hud(s)===draft && read()===stored;
    tap(bar('.prof'));
    action('syncAll'); action('syncAll');
    checks.vehicle=s.hudVeh && Object.keys(s.hudVeh).length>0;
    action('discard'); tap(dialog().querySelector('.tm-ok'));
    checks.restored=!h.editing && hud(s)===base && read()===stored;
    open(); slide(1.3);
    const fn=Storage.prototype.setItem;
    try {
      Storage.prototype.setItem=()=>{throw new Error('quota');};
      action('done');
    } finally { Storage.prototype.setItem=fn; }
    checks.error=!!dialog() && h.editing && read()===stored;
    if(dialog()) tap(dialog().querySelector('.tm-cancel'));
    action('done');
    checks.saved=!h.editing && hud(s)!==base && hud(s)===hud(JSON.parse(read()));
    const saved=hud(s);
    open(); slide(1.1); action('discard'); tap(dialog().querySelector('.tm-ok'));
    checks.reopen=hud(s)===saved && hud(JSON.parse(read()))===saved;
    return checks;
  });
  console.log(report.edit);
  if(Object.keys(report.edit).length!==10 || Object.values(report.edit).includes(false)) report.errors.push('edit');
  report.logs=logs;
  if (logs.some(t=>t.startsWith('pageerror'))) report.errors.push('browser');
  if(report.errors.length) process.exitCode=1;
} finally { save(); await env.close(); }
