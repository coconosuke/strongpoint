// ローカルで画像と照合できる一覧。外部スクリプト、フォント、通信は不要。
import {writeFileSync} from 'node:fs';
import path from 'node:path';
import {ATTACH} from '../src/engine/data/weapons.js';

export function gallery(out,total,task='T23',version='0.1.127'){
  const labels={};
  for (const slot of ['sight','cant','boost']) for(const [key,v] of Object.entries(ATTACH[slot])) labels[key]=v.name;
  const data=JSON.stringify(total.map(x=>[x.group,...x.rec])).replaceAll('<','\\u003c');
  writeFileSync(path.join(out,'index.html'),`<!doctype html><html lang="ja"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>STRONGPOINT — ${task} 照準点検</title>
<style>
*{box-sizing:border-box}body{background:#121816;color:#eeeae0;max-width:1300px;margin:auto;padding:2vw;font:15px/1.65 system-ui,sans-serif}
h1{margin:0;font-size:clamp(22px,4vw,38px)}h2{font-size:18px;margin:10px 0 0}
small,p{color:#bbc2bb}small{letter-spacing:.15em}main{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))}
nav{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:18px 0}select,input,button{font:inherit;border-radius:5px;padding:7px;background:#232f2a;border:1px solid #536459;color:inherit;max-width:100%}
button{cursor:pointer}button:disabled{opacity:.4}article{background:#202925;padding:14px;min-width:0}img{width:100%;display:block;aspect-ratio:400/390;object-fit:contain}
b{color:#9eded0}b.warn{color:#ffab7b}code{font-size:12px;overflow-wrap:anywhere;color:#c4c6b5}p{max-width:78ch}#num{margin-left:auto}
</style>
<small>STRONGPOINT　/　${task}　/　${version}</small>
<h1>照準の表示点検</h1>
<p>射撃場の画面中央を切り出した画像。低画質・844×390・ADS完了時。表示検査数は画質4条件と画面10条件の組み合わせ。選択外の銃は別枠です。D は赤点、H はホロ、I は補助の白点。山形と主の機械照準に赤点はありません。ほかの付属品の個別描画状況は custom.csv.gz を参照してください。</p>
<nav><select aria-label="範囲" id="group"><option value="loadout">現行LOADOUT</option><option value="reserve">選択外の銃</option></select>
<select aria-label="判定" id="state"><option value="">全判定</option><option>要確認</option><option>一致</option><option>未点検あり</option></select>
<input id="q" placeholder="銃名・照準・指摘で検索" aria-label="検索">
<span id="num"></span><button id="prev">前へ</button><button id="next">次へ</button></nav>
<main></main><script>
const list=${data}, names=${JSON.stringify(labels)}, per=12;
const get=id=>document.getElementById(id);
let offset=0;
function render(){
 const query=get('q').value.trim().toLowerCase();
 const view=list.filter(r=>r[0]===get('group').value && (!get('state').value || get('state').value===r[21]) &&
    [r[1],r[2],names[r[4]],names[r[5]],names[r[6]],r[8],r[22]].join(' ').toLowerCase().includes(query));
 get('prev').disabled=offset===0;get('next').disabled=offset+per>=view.length;
 get('num').textContent=(view.length?offset+1:0)+'–'+Math.min(offset+per,view.length)+' / '+view.length;
 const grid=document.querySelector('main');grid.replaceChildren();
 for(const r of view.slice(offset,offset+per)){
  const el=document.createElement('article');grid.append(el);
  function line(tag,text){const e=document.createElement(tag);e.textContent=text;el.append(e);return e}
  if(r[23]){const img=line('img','');img.src=r[23];img.alt=r[1];}
  line('h2',r[2]+'　×'+r[9]);
  line('div',[names[r[4]],...r.slice(5,7).filter(s=>s!=='none').map(s=>names[s])].join(' ＋ '));
  line('div','点 '+r[15]+' ／ 照準像 '+r[16]+' ／ '+r[17]+' ／ '+r[14]+'条件');
  line('b',r[21]+'　'+r[22]).className=r[21]==='一致'?'':'warn';line('div','');line('code',r[1]);
 }
}
for(const id of ['q','group','state'])get(id).oninput=()=>{offset=0;render()};
get('prev').onclick=()=>{offset-=per;render()};get('next').onclick=()=>{offset+=per;render()};render();
</script></html>`);
}
