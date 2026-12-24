// 0.1.134 実機報告。通常の試合・地図と同じダメージ、通信、描画関数を使う。
import { createGame, step } from '../src/engine/engine.js';
import { pvpDamage } from '../src/engine/combat.js';
import { packSnap } from '../src/net/snap.js';
import { CLASS_LIST, CLASSES } from '../src/war/classes.js';
import { VERSION, COMPAT } from '../src/engine/data/version.js';
import { buildWarFarChunk, buildWarFar2Chunk, buildWarNearBoxes, CH } from '../src/war/render.js';
import { WV } from '../src/render/build.js';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../test-results/feedback134');
fs.mkdirSync(root, {recursive:true});
const dir = fs.mkdtempSync(path.join(root,'engine-'));
console.log(dir);
const report = { VERSION, COMPAT, seed:7, damage:[], network:[], meshes:[], invalid:{}, errors:[] };
const make = wmode => createGame({ map:wmode==='range'?'range':'riverbend', mode:'war', wmode, size:'small', seed:7, per:2, rules:{guard:false} }); // 本陣で守られている間は傷つかない（0.1.143から）ので、傷つき方を調べるここでは保護を切る
const kinds = ['bullet','head','blast','drown','fall','melee','veh','crush','fire','stinger','crash'];
for (const mode of ['conquest','domination','tdm','range']) {
  const G=make(mode), S=G.S;
  step(G,{});
  if (S.m.mode!==mode) throw Error(mode);
  const targets=[S.actors.find(a=>a.pid!=null),S.actors.find(a=>a.pid==null && a.ai)];
  if (!targets.every(Boolean)) throw Error(mode+' player/bot');
  for (const a of targets) for (const cls of CLASS_LIST) for (const prev of [0,1,2,3]) {
    const who=a.pid!=null?'player':'bot', max=CLASSES[cls].hp;
    for (const kind of kinds) for (const swim of [0,1]) for (const excess of [0,1]) {
      const ev=[];
      Object.assign(a,{alive:true,dead:false,down:false,dbno:0,dbnoCount:prev,swim,hp:max,maxHp:max,warCls:cls});
      pvpDamage(S,a,max-0.03125,null,'chest',0,1,ev,'bullet');
      if (!(a.hp>0 && a.alive && !a.down)) throw Error('positive HP');
      if (kind==='bullet' && !swim && !excess) {
        const pack=packSnap(S,G.w,[],{0:a.id},false);
        const remote=pack.A.find(r=>r[0]===a.id)[20], self=pack.P[0].hp;
        report.network.push({mode,who,cls,prev,hp:a.hp,remote,self});
        if (!(remote>0 && self>0)) report.errors.push('network:'+a.id);
      }
      pvpDamage(S,a,a.hp+excess,null,kind==='head'?'head':'chest',0,1,ev,kind);
      const down=mode!=='range' && prev<3 && !swim && !['head','blast','drown'].includes(kind);
      const ok=a.hp===(down ? 0 : -excess) && (down ? a.alive && a.down && !a.dead : !a.alive && !a.down && a.dead) &&
        ev.filter(e=>e.e===(down?'down':'kill')).length===1;
      report.damage.push({mode,who,cls,prev,kind,swim,excess,hp:a.hp,result:a.down?'down':a.dead?'dead':'active',ok});
      if(!ok) report.errors.push([mode,who,cls,prev,kind,swim,excess]);
    }
  }
}

const {w}=make('conquest');
buildWarFarChunk(w,0);
const {it,NX}=w._chunkItems;
const builders = { low:k=>buildWarNearBoxes(w,k,{lite:true}), normal:k=>buildWarNearBoxes(w,k),
  far:k=>buildWarFarChunk(w,k).B, far2:k=>buildWarFar2Chunk(w,k).B };
const finite = mesh => mesh.arrays().v.every(Number.isFinite);
for (const [level,build] of Object.entries(builders)) {
  report.invalid[level]=[];
  for (let k=0;k<it.length;k++) if (!finite(build(k))) report.invalid[level].push(k);
}
// 描画関数はそのままに、同じ塊の他の物を一時的に外して岩1個分の頂点を測る。
for (const rock of w.boxes.filter(b=>b.alive && b.kind==='rock')) {
  const x=(rock.x0+rock.x1)/2,z=(rock.z0+rock.z1)/2,k=Math.floor(x/CH)+NX*Math.floor(z/CH);
  const orig=it[k], row={id:rock.id,x,z,bounds:rock.vis};
  try {
    it[k]={boxes:[],ramps:[],trees:[],cyls:[],decos:[],bushes:[],wires:[]};
    for (const [level,build] of Object.entries(builders)) {
      it[k].boxes=[];
      const n=build(k).n;
      it[k].boxes=[rock];
      const b=build(k);
      const v=b.arrays().v.subarray(n*WV);
      let top=-Infinity;
      for(let i=1;i<v.length;i+=WV) top=Math.max(top,v[i]);
      row[level]=v.length && v.every(Number.isFinite) && top>=rock.y1 ? v.length/WV : 0;
    }
  } finally { it[k]=orig; }
  report.meshes.push(row);
}
for (const key of Object.keys(builders)) {
  const bad=report.meshes.filter(m=>!m[key]);
  console.log(key,'bad rocks',bad.length,'/',report.meshes.length,'invalid chunks',report.invalid[key].length,'/',it.length);
  if(bad.length||report.invalid[key].length) report.errors.push(key);
}
console.log('damage',report.damage.length,report.damage.filter(x=>!x.ok).length,'network',report.network.length,report.errors.length);
fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(report,null,2));
if(report.damage.length!==7040 || report.network.length!==160 || report.meshes.length!==591 || report.errors.length) process.exitCode=1;
