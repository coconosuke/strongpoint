import {gallery} from './t23-gallery.mjs';
import {writeFileSync} from 'node:fs';
import path from 'node:path';

function csv(out,name,fields,records) {
  const escape=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  writeFileSync(path.join(out,name),'\ufeff'+[fields,...records].map(line=>line.map(escape).join(',')).join('\n')+'\n');
}
const countBy=(rows,key)=>rows.reduce((m,x)=>{m[x[key]]=(m[x[key]]||0)+1;return m;},{});
function inspect(row,o,phases) {
  const reasons=[];
  const target=row.frame==='scope'?'S':row.mark==='holo'?'H':row.mark==='iron'?(row.cant==='cIron'?'I':'-'):'D';
  const trace=phases.map(v=>v>(target==='S'?.7:.85)?target:'-').join('');
  const magnifier=row.boost!=='none' || row.integrated;
  const models=phases.map(v=>v>.9 && target==='S'?'S':v>.5 && magnifier && row.index===0?'B':'V').join('');
  if (o.models!==models) reasons.push('銃の描画切替差');
  if (o.full!==target) reasons.push('照準欠落');
  else if(o.trace!==trace) reasons.push('遷移差');
  if (o.zoom!==row.zoom) reasons.push('倍率差');
  if (o.full==='S' && (!o.scoped || !o.scope.split(' ').includes(row.kind))) reasons.push('スコープ差');
  if ('HDI'.includes(o.full) && !o.reticle.split(' ').includes(row.kind)) reasons.push('模様差');
  if (row.sight==='thermal' && (row.selected==='thermal')!==o.thermal) reasons.push('熱線差');
  if (row.cant!=='none' && !o.aux) reasons.push('補助照準なし');
  if (magnifier && (!o.flip || o.boostIn!==(row.index===0))) reasons.push('拡大鏡差');
  if (row.sight!=='iron' && !o.base) reasons.push('照準モデルなし');
  if (row.frame==='window' && (!o.rays || o.rays.includes(-1))) reasons.push('窓枠要確認');
  if (row.frame==='window' && o.rays?.includes(0)) reasons.push('中心遮蔽');
  if (row.frame==='iron' && !o.rays?.some(n=>n>=0)) reasons.push('機械照準要確認');
  if (row.sight==='mag3' && row.index===0 && o.scoped) reasons.push('一体型の丸枠');
  return reasons;
}

export function summarize(out,rows,guns,seen,photos,meta) {
  const checked=new Map(), fixed=[], detail=[], total=[], missing=[], exceptions=[];
  const summary={errors:meta.errors,photos:Object.keys(photos).length,groups:{}};
  for (const row of rows) {
    const gun=guns.find(g=>g.id===row.id);
    const data=seen.get(row.key)||[], photo=photos[row.key];
    const obs=new Map(data.map(o=>[o.cell,o]));
    const problems=new Set();
    if (!row.trace.ok) problems.add('切替異常');
    for (const cell of meta.cells) {
      const o=obs.get(cell.id);
      if (!o) {missing.push([row.key,cell.id]);continue;}
      const reason=inspect(row,o,meta.phases);
      for (const s of reason) problems.add(s);
      detail.push([row.key,cell.id,o.zoom,o.full,o.trace,o.models,o.reticle,o.scope,o.base,+o.aux,+o.flip,+o.boostIn,+o.thermal,
        o.rays?.join('/'),reason.join('|')||'一致']);
    }
    if (!photo) missing.push([row.key,'photo']);
    else {
      if (obs.get(meta.cells[0].id)?.full!==photo.mark) problems.add('画像採取時の状態差');
      if (photo.mark!=='-' && photo.center===0) problems.add('中心画素なし');
      if (['D','H','S'].includes(photo.mark) && photo.red===0) problems.add('赤色なし');
      if (photo.mark==='H' && !photo.pattern) problems.add('ホロ円なし');
      if (photo.mark==='S' && !photo.pattern) problems.add('目盛なし');
      if (photo.mark==='S' && photo.edge<1000) problems.add('スコープ枠なし');
      if (photo.mark==='-' && photo.center) problems.add('中心差分要確認');
    }
    const status=obs.size!==meta.cells.length||!photo?'未点検あり':problems.size?'要確認':'一致';
    if(status!=='未点検あり') checked.set(row.key,status);
    const o=obs.get(meta.cells[0].id);
    const m=photo?.mark;
    const dot=!m?'未点検':row.cant==='cIron' && row.mark==='iron' ? (photo.center?'有（白）':'無') :
      row.mark==='prism4'||row.mark==='iron'?'対象外':photo.red?'有':'無';
    const mark=!m?'未点検':row.sight==='iron'?'対象外':photo.center?m==='S'?row.kind:m:'無';
    const frame=!m || !o?'未点検':row.frame==='scope'?
      (o.scoped && photo.edge>=1000?'丸枠':'無'):row.frame==='iron'?'機械式':
      o.rays?.every(x=>x>0)?'窓枠':o.rays?.includes(0)?'中心遮蔽':'要確認';
    const info={key:row.key,group:row.group,status,problems:[...problems],frame,dot,mark};
    total.push(info);
    const rec=[row.key,gun.name,gun.classes.join('/'),row.sight,row.boost,row.cant,row.index,row.selected,row.zoom,
      row.trace.up,row.trace.down,row.trace.ok?'OK':'NG',row.custom,obs.size,dot,mark,frame,
      photo?.center,photo?.pattern,photo?.edge,status,[...problems].join('|'),photo?.file,photo?.red];
    info.rec=rec;
    if (row.original && row.group==='loadout') fixed.push([row.key,gun.name,row.zoom,row.before,...row.original,
      dot,mark,frame,obs.size,status]);
    if (problems.size) exceptions.push(info);
  }
  const fields=['状態キー','銃名','兵科','主照準','ブースター','補助','切替番号','選択中','倍率','ADS入りstep','解除step','切替','全カスタム数','表示検査数','点','照準像','枠','中心画素','模様画素','周辺画素','判定','指摘','基準画像','中心赤画素'];
  for (const group of ['loadout','reserve']) {
    const list=total.filter(x=>x.group===group);
    const problems=list.flatMap(x=>x.problems.map(reason=>({reason})));
    summary.groups[group]={states:list.length,conditions:list.reduce((s,x)=>s+(seen.get(x.key)?.length||0),0),
      status:countBy(list,'status'),problems:countBy(problems,'reason')};
    csv(out,group+'.csv',fields,list.map(x=>x.rec));
  }
  if (fixed.length) csv(out,'fixed.csv',['状態キー','銃名','倍率','T23指摘','旧点','旧照準像','旧枠',
    '点','照準像','枠','表示検査数','判定'],fixed);
  csv(out,'exceptions.csv',['区分',...fields],exceptions.map(x=>[x.group,...x.rec]));
  csv(out,'missing.csv',['key','未実行'],missing);
  csv(out,'measurements.csv',['key','条件','実倍率','完了','ADS遷移','銃の描画遷移','reticle','scope','モデル','補助','蝶番','拡大中','熱線','枠の左右上下px','指摘'],detail);
  csv(out,'guns.csv',['id','名前','区分','種別','兵科','照準構成数','状態数'],guns.map(g=>[g.id,g.name,g.group,g.category,g.classes.join('/'),g.configs||0,rows.filter(r=>r.id===g.id).length]));
  gallery(out,total,meta.task,meta.build?.version);
  summary.missing=missing.length;
  return {summary,checked};
}
