// T83.e。配布物の共有UIをオフラインで操作し、ブラウザを終了して同じ保存領域から再起動。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { tmpdir } from 'node:os';
import { startServer } from '../tools/server.mjs';
import { openPage, ROOT, waitTitle } from './lib/browser.mjs';
import { BTN, INFO, STICK_DEF } from '../src/ui/hudlayout.js';
import { parseCode } from '../src/app/save.js';
import { DEFAULTS } from '../src/app/settings.js';
import { exportHud } from '../src/ui/hudcode.js';

const both = 'fire fireL ads spot comm pause loadout i_minimap i_squad i_compass i_obj i_feed i_vitals'.split(' ');
const passenger = 'reload nade gad heal fmode zoom light wpn1 wpn2 i_ammo'.split(' ');
const vehicle = 'veh view i_vehp i_seats'.split(' ');
const arrows = ['vL','vR','vF','vB'];
const expected = {
  inf: [...both, ...passenger, 'stick','crouch','breath','vault','jump','melee','leanL','leanR','pick','rally','call','veh','i_board'],
  'g.d': [...both, ...vehicle, 'stick', ...arrows],
  'g.p': [...both, ...vehicle, ...passenger],
};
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
const dir = path.join(ROOT,'test-results/T83');
mkdirSync(dir,{recursive:true});
const out = mkdtempSync(path.join(dir,'run-'));
console.log(out);
const report = { complete:false, invalid:{}, screens:[], requests:[], errors:[] };
const save = () => writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2));
const eq = (a,b) => assert.deepEqual(a,b);
const pack = data => {
  const body = Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)).toString('base64url');
  return 'SPHUD.' + body + '.' + crc32(body).toString(16).padStart(8,'0');
};
const read = code => JSON.parse(Buffer.from(code.split('.')[1],'base64url'));
const key = 'hardentry.v1.settings';

// 最小画面でも全項目を同時に点検できる配置。右・左・中央と上・下の基準を含む。
function fixture() {
  const positions = {
    i_minimap:[50,50], i_squad:[148,50], stick:[50,151], i_seats:[153,151], i_board:[153,151],
    i_compass:[0,22], i_obj:[0,66], i_vitals:[0,115], i_ammo:[0,178],
    wpn1:[-50,241], wpn2:[50,241], i_vehp:[0,301], i_feed:[105,32],
  };
  const grid = (names, x, y, cols, step) => names.split(' ').forEach((id,i) => {
    positions[id] = [x+i%cols*step,y+Math.floor(i/cols)*step];
  });
  grid('fireL spot comm leanL leanR rally call vL vR',37,223,4,47);
  grid('fire ads pause loadout reload nade gad heal fmode zoom light crouch breath vault jump melee pick veh view vF vB',37,94,4,49);
  const hud = {}, hudVeh = { _all:{}, 'g.d':{}, 'g.p':{} }, rows = [];
  for (const [p,ids] of Object.entries(expected)) for (const id of ids) {
    const def = id === 'stick' ? STICK_DEF : id.startsWith('i_') ? INFO[id.slice(2)] : BTN[id];
    const ref = p === 'inf' || ['fire','i_feed','view'].includes(id) ? 'self' :
      [...vehicle,...arrows,'ads'].includes(id) ? 'all' : 'inf';
    const [x,y] = positions[id];
    const v = { x:x+(ref === 'self' ? ['inf','g.d','g.p'].indexOf(p) : 0), y, ax0:def.ax,
      ay:id === 'i_vehp' ? 'b' : 't', s:id === 'i_feed' ? 0.8 : 0.6,
      o:ref === 'all' ? 0.55 : ref === 'self' && p !== 'inf' ? 0.65 : 0.75 };
    if (id === 'i_vehp') v.y = 40;
    if (p === 'inf') hud[id] = v;
    else {
      hudVeh[p][id] = ref === 'self' ? { ...v,sync:false,vsync:false } : { sync:ref === 'inf',vsync:ref === 'all' };
      if (ref === 'all') hudVeh._all[id] = v;
    }
    rows.push([p,id,ref,def.ax,v.ay,v.x,v.y,v.s,v.o]);
  }
  return {hud,hudVeh,rows};
}
const source = fixture();
const sorted = rows => rows.map(row => JSON.stringify(row)).sort();
eq(sorted(read(exportHud(source))[3]), sorted(source.rows));
// 非共有値を変更してもコードは同一。
const privateSettings = structuredClone(source);
Object.assign(privateSettings,{hudScale:1.3,hudOpacity:0.2,sensZ:{40:0.117},aimAssist:'max',gyro:'ads'});
privateSettings.hud.fire.hide=true;
privateSettings.hud.stick.spr=2.1;
privateSettings.hudVeh['g.p'].fire.hide=true;
eq(exportHud(source),exportHud(privateSettings));
const old = [0,'0.1.126','layout',source.rows.filter(r => !['i_feed','i_board'].includes(r[1]))
  .map(([p,id,...rest]) => [p,id === 'nade' ? 'gear' : id,...rest])];
old[3].push(['inf','i_subs','self','c','b',0,78,null,null]);
const legacy = pack(old);
function malformed(code,he1) {
  const invalid = { empty:'',long:'x'.repeat(16385), format:'HUD',he1,
    truncated:code.slice(0,-1), crc:code.slice(0,-1)+(code.endsWith('0')?'1':'0'), json:pack('['),
    object:pack({v:1}), nonfinite:pack(JSON.stringify(read(code)).replace(',0.6,',',1e999,')) };
  for (const [name,mutate] of Object.entries({
    future:a=>a[0]=3, versionType:a=>a[0]='1', game:a=>a[1]='bad', kind:a=>a[2]='settings',
    duplicate:(a,r)=>r.push(r[0]), missing:(a,r)=>r.pop(), short:(a,r)=>r[0].pop(),
    extra:(a,r)=>r[0].push('gyro'), unknown:(a,r)=>r[0][1]='__proto__', profile:(a,r)=>r[0][0]='a.p',
    coordType:(a,r)=>r[0][5]='37', anchor:(a,r)=>r[0][3]='c', vertical:(a,r)=>r[0][4]='z',
    position:(a,r)=>r[0][5]=8193, size:(a,r)=>r[0][7]=0.59, opacity:(a,r)=>r[0][8]=1.01,
    sync:(a,r)=>r[0][2]='all', inconsistent:(a,r)=>r.find(v=>v[2]==='inf')[5]++,
    outside:(a,r)=>r[0][5]=1, overlap:(a,r)=>r[0].splice(5,2,86,94),
    oldUnknown:(a,r)=>r.at(-1)[1]='unknown', oldMissing:(a,r)=>r.pop(),
  })) {
    const data = read(name.startsWith('old') ? legacy : code);
    mutate(data,data[3]); invalid[name]=pack(data);
  }
  return invalid;
}

function harness() {
  const a = window.__app, h = a.hud, s = a.settings;
  a.editHud(()=>{});
  const clipboard = { writes:[], deny:false, async writeText(v) {
    if (this.deny) throw Error('denied');
    this.writes.push(v);
  }};
  Object.defineProperty(navigator,'clipboard',{ value:clipboard });
  const panel = () => document.querySelector('.hud-share[open]');
  const tap = el => {
    if (!el || el.hidden) throw Error('操作先なし');
    for (const type of ['pointerdown','pointerup']) el.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:83,pointerType:'touch'}));
  };
  const action = id => tap(h.editBar.querySelector('[data-a="'+id+'"]'));
  const ok = () => tap(panel().querySelector('.tm-ok'));
  const cancel = () => tap(panel().querySelector('.tm-cancel'));
  const error = () => panel()?.querySelector('.tm-err').textContent;
  const paste = code => { action('paste'); panel().querySelector('textarea').value=code; ok(); };
  const apply = code => {
    paste(code);
    if (error() || panel()?.querySelector('.tm-ok').textContent !== '一括適用') throw Error(error() || '確認なし');
    const note = panel().querySelector('.tm-note').textContent;
    ok();
    if (panel()) throw Error(error() || '適用失敗');
    return note;
  };
  const snapshot = () => JSON.stringify([s,localStorage,h.editProf,h.sel]);
  window.t83 = {h,s,clipboard,action,panel,tap,paste,apply,cancel,ok,error,snapshot};
}

async function measure(rows) {
  const {h,s,tap} = window.t83, result = [];
  const prev = s.vehCtl;
  for (const [p,control] of [['inf','stick'],['g.d','stick'],['g.p','stick'],['g.d','arrows']]) {
    s.vehCtl = control;
    for (let i=0;i<3 && h.editProf!==p;i++) tap(h.editBar.querySelector('.prof'));
    if (h.editProf!==p) throw Error('切替失敗');
    h.layout();
    await Promise.all(h.stickEl.getAnimations().map(a=>a.finished)); // 濃さは既存の150ms遷移が終わってから測る
    for (const [group,id] of rows) {
      if (group!==p || (control==='arrows' ? !['vL','vR','vF','vB'].includes(id) : ['vL','vR','vF','vB'].includes(id))) continue;
      const e = id==='stick' ? h.stickEl : id.startsWith('i_') ? h.info[id.slice(2)] : h.btn[id];
      const r = e.getBoundingClientRect(), rot = h.stage.rotated;
      if (!r.width || !r.height) throw Error('非表示 '+p+id);
      const [x,y] = h.stage.toStage(r.x+r.width/2,r.y+r.height/2);
      result.push({p,id,x,y,w:rot?r.height:r.width,h:rot?r.width:r.height,o:+getComputedStyle(e).opacity});
    }
  }
  s.vehCtl = prev;
  h.layout();
  return result;
}

function audit(size,rects,original) {
  const {w,h,insets} = size, W=Math.max(w,h), H=Math.min(w,h);
  const l = h>w ? Math.max(insets.t || 0,16) : insets.l || 0;
  const r = h>w ? Math.max(insets.b || 0,12) : insets.r || 0;
  const bottom = h>w ? 0 : insets.b || 0;
  const k = Math.max(0.8,Math.min(1.35,H/390));
  const run = { id:size.id, count:rects.length, center:0, outside:[], overlap:[] };
  eq(rects.length,85);
  for (const [i,b] of rects.entries()) {
    const [,,,ax,ay,x,y,,o] = source.rows.find(([p,id])=>p===b.p && id===b.id);
    const ex = ax==='c' ? W/2+x*k : ax==='r' ? W-r-x*k : l+x*k;
    const ey = ay==='t' ? 6+y*k : H-Math.max(4,bottom)-y*k;
    run.center = Math.max(run.center,Math.abs(b.x-ex),Math.abs(b.y-ey));
    eq(b.o,o);
    if (b.x-b.w/2<l || b.x+b.w/2>W-r || b.y-b.h/2<0 || b.y+b.h/2>H-bottom) run.outside.push([b.p,b.id]);
    for (const a of rects.slice(0,i)) if (a.p===b.p && Math.abs(a.x-b.x)<(a.w+b.w)/2 && Math.abs(a.y-b.y)<(a.h+b.h)/2)
      run.overlap.push([a.p,a.id,b.id]);
    if (original) {
      const prev = original[i];
      eq([prev.p,prev.id,prev.o],[b.p,b.id,b.o]);
      run.sizeDiff = Math.max(run.sizeDiff||0,Math.abs(b.w-prev.w),Math.abs(b.h-prev.h));
      run.centerDiff = Math.max(run.centerDiff||0,Math.abs(b.x-prev.x),Math.abs(b.y-prev.y));
    }
  }
  console.log(run);
  assert.ok(run.center<=1 && (!original || (run.sizeDiff<=1 && run.centerDiff<=1)));
  eq(run.outside,[]); eq(run.overlap,[]);
  return run;
}

const server = await startServer(ROOT);
const tmp = mkdtempSync(path.join(tmpdir(),'t83-browser-'));
let ctx,page;
async function screen(size) {
  const {l=0,r=0,t=0,b=0} = size.insets;
  await page.setViewportSize({width:size.w,height:size.h});
  await page.evaluate(ins=>{window.__testInsets=ins; __app.stage.layout();},{l,r,t,b});
}
async function start(init) {
  await ctx?.close();
  const browser = { newContext: async options => {
    ctx = await chromium.launchPersistentContext(tmp,{...options,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || undefined,
      args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
    return ctx;
  }};
  ({page} = await openPage({browser,base:'http://127.0.0.1:'+server.port+'/'},'dist/claude/preview.html',
    {mobile:true,touch:true,init}));
  await waitTitle(page);
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  await screen(SIZES[0]);
  await ctx.setOffline(true);
  page.on('request',r=>report.requests.push(r.url()));
  page.on('pageerror',e=>report.errors.push(String(e)));
  await page.evaluate(harness);
}
function negatives({invalid,code}) {
  const {s,h,snapshot,paste,cancel,ok,error,panel,clipboard} = window.t83;
  const results = {};
  const select = h.editBar.querySelector('select');
  select.value='i_feed'; select.dispatchEvent(new Event('change'));
  s.hud.fire.x = 44; // 未保存の編集と保存値をわざと変える
  const before = snapshot();
  for (const [id,value] of Object.entries({...invalid,cancel:code,storage:code})) {
    for (let i=0;i<10;i++) {
      paste(value);
      if (id==='storage' || id==='cancel') {
        if (error() || panel().querySelector('.tm-ok').textContent!=='一括適用') throw Error('確認 '+id+' '+error());
        if (id==='storage') {
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = ()=>{ throw Error('quota'); };
          try { ok(); } finally { Storage.prototype.setItem=original; }
        }
      }
      if (id!=='cancel' && !error()) throw Error('拒否されない '+id);
      if (before!==snapshot()) throw Error('検証中に変更 '+id);
      results[id]={count:i+1,message:error()};
      cancel();
      if (before!==snapshot() || clipboard.writes.length) throw Error('取消後に変更 '+id);
    }
  }
  return results;
}
const receiver = { quality:'low', fps:30, jumpBtn:true, squadList:true, sensAds:0.37, sensZ:{40:0.033},
  aimAssist:'max', gyro:'ads', hudOpacity:0.45, hudScale:1,
  hud:{fire:{x:60,y:70},stick:{spr:1.7},gear:{hide:false},i_feed:{x:105,y:32,ay:'t',s:0.7,o:0.5}},
  hudVeh:{'g.p':{fire:{sync:false,x:111},stick:{spr:2}},'a.d':{ads:{x:81}}} };
const settings = () => page.evaluate(()=>window.t83.s);
const stored = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
try {
  await start('localStorage.setItem("'+key+'",'+JSON.stringify(JSON.stringify(receiver))+')');
  report.build = await page.evaluate(()=>window.__BUILD);
  const initial = await settings();
  const he1 = await page.evaluate(()=>__app.exportCode());
  eq(parseCode(he1).settings,initial);
  const baseline = await stored();
  const standard = exportHud(DEFAULTS);
  const code = await page.evaluate(async ({hud,hudVeh})=>{
    const {s,h,clipboard,action,panel,cancel} = window.t83;
    Object.assign(s,{hud,hudVeh,gyro:'off',aimAssist:'off',hudOpacity:0.9,sensAds:0.51});
    h.layout();
    if (clipboard.writes.length) throw Error('自動コピー');
    action('copy');
    const value = panel().querySelector('textarea').value;
    cancel();
    clipboard.deny=true;
    action('copy'); await new Promise(r=>setTimeout(r,10));
    const f=panel().querySelector('textarea');
    if (clipboard.writes.length!==1 || clipboard.writes[0]!==value || f.selectionStart || f.selectionEnd!==value.length || !f.readOnly)
      throw Error('コピー代替');
    cancel();
    return value;
  },source);
  report.chars = code.length;
  eq(parseCode(code),null); eq(code,pack(read(code)));
  eq(sorted(read(code)[3]),sorted(source.rows)); eq(await stored(),baseline);
  const original = await page.evaluate(measure,source.rows);
  await start();
  eq(await settings(),initial);
  report.invalid = await page.evaluate(negatives,{invalid:malformed(code,he1),code});
  eq(await stored(),baseline);
  await start();
  eq(await settings(),initial); eq(await stored(),baseline);
  report.restartAfterRejection = true;
  save();
  const review = await page.evaluate(v=>window.t83.apply(v),legacy);
  assert.match(review,/形式0/);
  const converted = await settings();
  const legacyRows = read(exportHud(converted))[3];
  eq(sorted(legacyRows.filter(r=>!['i_feed','i_board'].includes(r[1]))),sorted(source.rows.filter(r=>!['i_feed','i_board'].includes(r[1]))));
  eq(converted.hud.i_feed,initial.hud.i_feed);
  eq(converted.hud.i_subs,undefined);
  report.legacy = { converted:81, preserved:4, retired:1, renamed:2 };
  eq(converted.hud.i_board,initial.hud.i_board);
  const v1=source.rows.filter(r=>r[1]!=='i_board');
  eq(v1.length,84);
  assert.match(await page.evaluate(v=>window.t83.apply(v),pack([1,'0.1.156','layout',v1])),/形式1/);
  const imported=await settings();
  eq(imported.hud.i_board,initial.hud.i_board);
  eq(sorted(read(exportHud(imported))[3].filter(r=>r[1]!=='i_board')),sorted(v1));
  report.v1={converted:84,preserved:1};
  // 配布UIのタッチ操作で確認から保存まで進む。
  await page.locator('.hud-editbar [data-a="paste"]').tap();
  await page.locator('.hud-share[open] textarea').fill(code);
  const submit = page.locator('.hud-share[open] .tm-ok');
  await submit.tap();
  await page.locator('.hud-share[open] .tm-ok', { hasText:'一括適用' }).waitFor();
  report.confirmation = await page.locator('.hud-share[open] .tm-note').textContent();
  eq(await settings(),imported);
  await submit.tap();
  await page.locator('.hud-share[open]').waitFor({state:'detached'});
  const applied = await settings();
  eq(await stored(),applied);
  eq(sorted(read(exportHud(applied))[3]),sorted(source.rows));
  for (const k of Object.keys(initial)) if (!['hud','hudVeh'].includes(k)) eq(applied[k],initial[k]);
  eq(applied.hudVeh['a.d'],initial.hudVeh['a.d']);
  eq(applied.hud.stick.spr,1.7); eq(applied.hudVeh['g.p'].stick.spr,2); eq(applied.hud.nade.hide,false);
  await start();
  eq(await settings(),applied);
  report.restart = audit(SIZES[0],await page.evaluate(measure,source.rows),original);
  for (const size of SIZES) {
    await screen(size);
    await page.evaluate(({standard,code})=>{
      window.t83.apply(standard);
      window.t83.apply(code);
    },{standard,code});
    eq(await settings(),applied);
    eq(await page.evaluate(()=>{
      const bar=window.t83.h.editBar, buttons=[...bar.querySelectorAll('.r4 button')];
      return buttons.every(e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1) && bar.scrollWidth<=bar.clientWidth+1;
    }),true);
    report.screens.push(audit(size,await page.evaluate(measure,source.rows)));
    save();
  }
  eq(await page.evaluate(()=>window.t83.clipboard.writes.length),0);
  eq(report.requests,[]); eq(report.errors,[]);
  report.complete=true;
} catch (e) {
  report.errors.push(e.stack); throw e;
} finally {
  save();
  await ctx?.close();
  await server.close();
  rmSync(tmp,{recursive:true,force:true});
}
