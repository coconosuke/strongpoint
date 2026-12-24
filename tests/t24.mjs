// T24。T23時点で列挙した状態・倍率と今回の選択肢を双方向に照合する。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loData,loApply,attRows} from '../src/ui/lodata.js';
import {ATTACH,opticOf} from '../src/engine/data/weapons.js';
import {guns} from './t23-catalog.mjs';

function baseline(group) {
  const file=new URL('./baselines/T23-0.1.127/'+group+'.csv',import.meta.url);
  // この固定表は各列を二重引用符で囲んでいる。キーに倍率は含まれないので別途検査。
  return readFileSync(file,'utf8').trim().split(/\r?\n/).slice(1).map(line=>{
    const v=line.slice(1,-1).split('","');
    assert.equal(v.length,24);
    return {key:v[0],classes:v[2],selected:v[7],zoom:+v[8],up:+v[9],down:+v[10],before:v[21],original:v.slice(14,17)};
  });
}

// 第4段階で分隊長を兵科から役職に変えた分の読み替え（2026-12-25に本人が承認）。固定表はそのまま残す。
// 載せた欄だけを、固定表の値と同じことを確かめてから新しい値にする。載せていない欄は、今までどおり固定表と比べる。
const FIELDS={'兵科':'classes','ADS入りstep':'up','解除step':'down'};
function revise(ref) {
  const file=new URL('./baselines/T24-0.1.146/changes.csv',import.meta.url);
  const lines=readFileSync(file,'utf8').trim().split(/\r?\n/).slice(1);
  const index=new Map(ref.map(x=>[x.key,x])), classes=new Set(), trace=new Set();
  for (const line of lines) {
    const [key,,field,before,after]=line.slice(1,-1).split('","'), k=FIELDS[field], row=index.get(key);
    assert.ok(k && row,line);
    assert.equal(String(row[k]),before,line);
    assert.notEqual(before,after,line);
    row[k]=k==='classes'?after:+after;
    (k==='classes'?classes:trace).add(key);
  }
  assert.deepEqual([lines.length,classes.size,trace.size],[425,234,96]);
  return ref;
}

const slots=['sight','boost','cant'];
function checkOptions(configs) {
  const options=[];
  for (const gun of guns.filter(g=>g.group==='loadout')) for(const cls of gun.classes) {
    const sec=gun.slot===1, profile={}, tab=sec?'sec':'pri';
    const data=()=>loData(profile,cls,tab);
    const items=d=>sec?d.att2:d.att;
    const gunRow=sec?'secRow':'gunRow';
    const pick=(key,id)=>loApply(profile,cls,sec?'datt2':'datt',key+':'+id,data());
    const list=data()[gunRow].list.map(v=>v.v);
    const available=guns.filter(g=>g.slot===gun.slot && g.classes.includes(cls)).map(g=>g.id);
    assert.deepEqual(list.sort(),available.sort(),cls);
    loApply(profile,cls,sec?'dsecr':'dgunr',gun.id,data());
    assert.equal(data()[gunRow].sel,gun.id);
    const records=configs.filter(r=>r.id===gun.id);
    for (const r of records) {
      for (const key of slots) {
        const entry=items(data()).find(e=>e.k===key);
        const expected=[...new Set(records.filter(x=>key==='sight'||x.sight===r.sight).map(x=>x[key]))];
        if (!entry) {
          assert.deepEqual(expected,[key==='sight'?'iron':'none'],r.key);
          continue;
        }
        assert.deepEqual(entry.list.map(x=>x.v).sort(),expected.sort(),r.key);
        for(const x of entry.list) {
          const def=ATTACH[key][x.v];
          assert.equal(x.name,def.name);
          assert.ok(x.name && x.icon.includes('<svg'));
          const badge=x.icon.match(/>([^<]+)<\/text>/)?.[1];
          if (badge || ['side3','sniper'].includes(x.v)) {
            const values=(badge||'').replace('×','').split('-').map(Number);
            const zooms=def.zooms && !def.flip ? [...def.zooms].sort((a,b)=>a-b) : [def.zoom];
            assert.deepEqual(values,zooms,x.name);
          }
        }
        assert.equal(pick(key,r[key]),key);
      }
      const menu=items(data()), deploy=attRows(cls,gun.id,profile.war.att[gun.id]||{},sec);
      assert.deepEqual(menu,deploy);
      for(const item of menu.filter(i=>slots.includes(i.k))) {
        assert.equal(item.sel,r[item.k],r.key);
        assert.equal(item.list.filter(x=>x.v===item.sel).length,1);
      }
      options.push([cls,r.key,menu.filter(i=>slots.includes(i.k)).map(i=>[i.k,i.sel,i.list.map(x=>x.v)])]);
    }
  }
  return options;
}

export function register(rows) {
  const ref=revise([...baseline('loadout'),...baseline('reserve')]);
  assert.equal(ref.length,984);
  assert.deepEqual(rows.map(x=>x.key).sort(),ref.map(x=>x.key).sort());
  const index=new Map(ref.map(x=>[x.key,x]));
  for (const r of rows) {
    const old=index.get(r.key), g=guns.find(x=>x.id===r.id);
    assert.equal(g.classes.join('/'),old.classes);
    assert.deepEqual([r.selected,r.zoom,r.trace.up,r.trace.down,r.trace.ok],
      [old.selected,old.zoom,old.up,old.down,true],r.key);
    r.before=old.before;
    if (old.before) r.original=old.original;
    if (r.sight==='side3') assert.deepEqual([r.kind,r.frame],['prism4','scope'],r.key);
    if (r.selected==='tDot') assert.deepEqual([r.kind,r.frame],['reddot','window'],r.key);
    assert.equal(r.integrated,r.sight==='mag3',r.key);
    // 一体型の3倍でも窓とホロが必須。物理側のscopeフラグは丸枠の期待値に使わない。
    if (r.integrated || r.boost!=='none') {
      const kind=r.integrated?'holo':r.sight, on=r.index===0;
      const o=opticOf(r.wi);
      assert.deepEqual([o.kind,o.scope,o.boost,o.flip],[kind,on,on,!on],r.key);
      assert.deepEqual([r.frame,r.mark],['window',kind],r.key);
    }
    const multi=index.has(r.key.slice(0,-1)+'1');
    r.label=!multi?'':r.selected==='tDot'?'上':r.selected==='cDot'||r.selected==='cIron'?'横':'×'+r.zoom;
  }
  const live=rows.filter(r=>r.group==='loadout');
  assert.equal(live.length,874);
  assert.equal(live.filter(r=>r.before).length,87);
  const configs=live.filter(r=>r.index===0);
  assert.equal(configs.length,493);
  return checkOptions(configs);
}

export function verify(rows,seen,checked,options) {
  const changes=[],errors=[],shapes=[];
  for(const r of rows) {
    const obs=seen.get(r.key)||[];
    if (r.before) changes.push([r.group,r.key,r.before,checked.get(r.key)||'未点検']);
    if (obs.length!==40 || checked.get(r.key)!=='一致') errors.push([r.key,'表示']);
    for (const o of obs) {
      if (o.label!==r.label || o.switchable!==!!r.label) errors.push([r.key,o.cell,'倍率ボタン',r.label,o.label]);
      if (['scarl','scarh'].includes(r.id) && ['srs','reddot','holo','mag3'].includes(r.sight)) {
        const [left,right]=o.rays;
        if (Math.min(left,right)<=0 || Math.abs(left-right)>2) errors.push([r.key,o.cell,'窓の遮蔽',o.rays]);
      }
      if (r.sight==='srs') {
        // 窓の中心から左右の縁を計測。上端では細く、中央より下では台へ向けて絞られる。
        const [lower,middle,upper]=o.widths;
        shapes.push([r.key,o.cell,lower,middle,upper]);
        if (!(lower>0 && upper>0 && middle>lower && middle>upper)) errors.push([r.key,o.cell,'輪郭',o.widths]);
      }
    }
  }
  return {options:options.length,changes,shapes,errors};
}

// メニューと出撃画面が共用するリストをブラウザで展開し、札と選択肢・詳細の対応を確認。
export async function optionMarkup(options) {
  const {loLists}=await import('/src/ui/deployscreen.js');
  const {loData,loApply}=await import('/src/ui/lodata.js');
  const template=document.createElement('template'), errors=[];
  let panels=0,choices=0;
  for (const [cls,key,slots] of options) {
    const [id]=key.split('/'), profile={};
    const sec=loData(profile,cls,'sec').secs.includes(id);
    const tab=sec?'sec':'pri', btn=sec?'datt2':'datt';
    const data=()=>loData(profile,cls,tab);
    loApply(profile,cls,sec?'dsecr':'dgunr',id,data());
    for(const [k,v] of slots) loApply(profile,cls,btn,k+':'+v,data());
    const d=data(),rows=sec?[d.secRow,...d.att2]:[d.gunRow,...d.att];
    for (const [k,v,ids] of slots) {
      template.innerHTML=loLists(rows,btn,k,tab);
      const root=template.content;
      const list=[...root.querySelectorAll('.dps-it')], selected=list.filter(e=>e.classList.contains('on'));
      const name=root.querySelector('.dps-s.on b')?.textContent;
      panels++;choices+=list.length;
      if(list.length!==ids.length || list.some((e,i)=>e.dataset.btn!==btn || e.dataset.sub!==k+':'+ids[i]) ||
         selected.length!==1 || selected[0].dataset.sub!==k+':'+v || !name ||
         name!==selected[0].querySelector('b')?.textContent || name!==root.querySelector('.dps-adi b')?.textContent ||
         root.querySelector('.dps-s.on i')?.innerHTML!==selected[0].querySelector('i')?.innerHTML) {
        errors.push([cls,key,k]);
      }
    }
  }
  return {panels,choices,errors};
}
