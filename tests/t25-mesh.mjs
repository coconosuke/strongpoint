// ViewModel.draw が送った頂点、面、モデル行列を描画順に収集する。GPU画像とは別の検査。
import assert from 'node:assert/strict';
import {gunModel} from '../src/render/guns.js';
import {attachOptions} from '../src/engine/data/weapons.js';
import {ActorView} from '../src/render/actors.js';
import {ViewModel} from '../src/render/viewmodel.js';
import {MeshBuilder,WV} from '../src/render/build.js';

// カメラ空間。画面外の肩や銃床は近平面の後ろへ回るので、面と近平面の交線を画面矩形で切る。
export function crosses(xyz,idx,z=.01,h=z*Math.tan(35*Math.PI/180),w=h*932/430) {
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
    const A=xyz[a+2]-z,B=xyz[b+2]-z,C=xyz[c+2]-z;
    if ((A>0 && B>0 && C>0)||(A<0 && B<0 && C<0)) continue;
    const points=[];
    for(const [j,k] of [[a,b],[b,c],[c,a]]){
      const d=xyz[j+2]-z,e=xyz[k+2]-z;
      if(d*e>0)continue;
      const t=d===e?0:d/(d-e);
      points.push([xyz[j]+(xyz[k]-xyz[j])*t,xyz[j+1]+(xyz[k+1]-xyz[j+1])*t]);
    }
    for(let j=0;j<points.length;j++){
      const p=points[j],q=points[(j+1)%points.length];
      let start=0,end=1;
      for(let k=0;k<2;k++){
        const v=q[k]-p[k],r=k?h:w;
        if(!v){if(Math.abs(p[k])>r)end=-1;continue}
        const lo=(-r-p[k])/v,hi=(r-p[k])/v;
        start=Math.max(start,Math.min(lo,hi));end=Math.min(end,Math.max(lo,hi));
      }
      if(start<=end)return true;
    }
  }
  return false;
}

// guns.js では照準と握りの後付け部とは別に銃口、側面装備、弾倉を追加する。
// 側面の基準が銃口の銃もあるので、この2つは直積。交換弾倉は弾倉の行列で動かす。
const options=new Map();
function accessories(id){
  if(options.has(id))return options.get(id);
  const a=attachOptions(id),base=gunModel(id),parts={body:[],mag:[]};
  function add(mesh,source,label,skip=0,idx=0){
    if(source.n===skip)return;
    const v=source.v.subarray(skip*WV,source.n*WV),i=source.i.slice(idx).map(x=>x-skip);
    assert.ok(i.every(x=>x>=0 && x<v.length/WV));
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
    for(let j=0;j<v.length;j+=WV)for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],v[j+k]);hi[k]=Math.max(hi[k],v[j+k]);
    }
    parts[mesh].push({v,i,lo,hi,label});
  }
  function collect(att,label){
    const g=gunModel(id,att);
    const signature=p=>[p.gripL,p.gripR,p.sightY,p.eyeZ,p.magWell,p.rail2,p.pumpZ,p.boltPt,p.pistol];
    assert.deepEqual(signature(g.pts),signature(base.pts));
    assert.deepEqual(g.body.v.subarray(0,base.body.n*WV),base.body.v.subarray(0,base.body.n*WV));
    add('body',g.body,label,base.body.n,base.body.i.length);
    if(att.mag && g.mag){
      assert.ok(base.mag);
      add('mag',g.mag,label);
    }
  }
  for(const muzzle of a.muzzle)for(const side of a.side)collect({muzzle,side},muzzle+'/'+side);
  for(const mag of a.mag)if(mag!=='std')collect({mag},mag);
  options.set(id,parts);
  return parts;
}
function atNearPlane(m,part){
  let lo=m[14],hi=lo;
  for(let k=0;k<3;k++){
    const a=m[4*k+2]*part.lo[k],b=m[4*k+2]*part.hi[k];
    lo+=Math.min(a,b);hi+=Math.max(a,b);
  }
  return lo<=.01 && hi>=.01;
}

// 照準の中心線が手・袖の三角形を通っていないか。画面が切れる場合とは別に検査。
function blocks(xyz,i){
  const edge=(a,b)=>xyz[a]*xyz[b+1]-xyz[a+1]*xyz[b];
  for(let j=0;j<i.length;j+=3){
    const a=i[j]*3,b=i[j+1]*3,c=i[j+2]*3;
    if(Math.max(xyz[a+1],xyz[b+1],xyz[c+1])<0)continue;
    const u=edge(a,b),v=edge(b,c),w=edge(c,a);
    if((u>=0&&v>=0&&w>=0)||(u<=0&&v<=0&&w<=0)){
      if((u*xyz[c+2]+v*xyz[a+2]+w*xyz[b+2])/(u+v+w)>.01)return true;
    }
  }
  return false;
}

export function rig(){
  let vao,model,palms,drawn,issues,aiming;
  const noop=()=>{}, xyz=new Float64Array(3*65536);
  const gl={
    ARRAY_BUFFER:'v',ELEMENT_ARRAY_BUFFER:'i',
    createVertexArray:()=>({}),createBuffer:()=>({}),
    bindVertexArray:v=>{vao=v},bindBuffer:noop,enableVertexAttribArray:noop,vertexAttribPointer:noop,uniform1f:noop,
    bufferData(k,v){if(typeof v!=='number')vao[k]=v},
    bufferSubData(k,off,v){vm.armVAO[k]=v},
    uniformMatrix4fv(k,transpose,v){if(k==='model')model=v},
    drawElements(type,n){
      const {v,i}=vao,m=model;
      assert.ok(n===i.length && n>0 && v.length%WV===0);
      const mesh=vao===vm.armVAO?'arms':vm.nade||['body','mag','pump','flip','legs'].find(k=>vm.gm?.[k]?.vao===vao)||'shield';
      drawn.push(mesh);
      check(v,i,m,mesh);
      if(vm.gm?.g.wid && (mesh==='body'||mesh==='mag')){
        for(const part of accessories(vm.gm.g.wid)[mesh]){
          if(atNearPlane(m,part))check(part.v,part.i,m,part.label);
        }
      }
    }
  };
  function check(v,i,m,mesh){
    let near=Infinity,far=-Infinity;
    for(let j=0,t=0;j<v.length;j+=WV,t+=3){
      const x=v[j],y=v[j+1],z=v[j+2];
      xyz[t]=m[0]*x+m[4]*y+m[8]*z+m[12];
      xyz[t+1]=m[1]*x+m[5]*y+m[9]*z+m[13];
      const d=xyz[t+2]=m[2]*x+m[6]*y+m[10]*z+m[14];
      if(!Number.isFinite(xyz[t]+xyz[t+1]+d))throw Error('頂点が非有限値');
      near=Math.min(near,d);far=Math.max(far,d);
    }
    if(aiming && mesh==='arms' && blocks(xyz,i))issues.push('sight:arms');
    if(near<=.01 && far>=.01 && crosses(xyz,i))issues.push('near:'+mesh);
  }
  const av=Object.assign(Object.create(ActorView.prototype),{gl,guns:new Map()});
  const vm=new ViewModel({gl,hook:noop,_bindLight:noop,P:{world:{u:{uModel:'model'}}},
    ident:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},av);
  const bbox=MeshBuilder.prototype.bbox;
  // 各手の最初の面取り箱が手のひら。描画用の中心と長軸を取り、銃座標へ戻す。
  function watch(...args){
    if(this.xf && args[6]===.012)palms.push(this.xf.slice());
    return bbox.apply(this,args);
  }
  const origin={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};
  return (actor,hold,o={})=>{
    aiming=!!hold&&actor.ads===1;
    if(!o.advance)Object.assign(vm,{t:0,ph:0,drawK:0,freeK:0,sprK:0,cantK:0,cantR:0,flipK:0,bipK:0,
      actK:0,lastYaw:null,spdS:undefined,gndK:1,repK:0,healK:0,shotN:0,rollSign:1});
    palms=[];drawn=[];issues=[];
    MeshBuilder.prototype.bbox=watch;
    try {vm.update(actor,origin,o.advance?1/60:1.5,o)} finally {MeshBuilder.prototype.bbox=bbox}
    vm.draw({});
    if(vm.scoped||!vm.on){assert.equal(drawn.length,0);return {issues,drawn:['hidden']}}
    assert.ok(drawn.includes('arms'));
    let measures;
    if(hold){
      assert.ok(vm.gm && drawn.includes('body'));
      assert.equal(palms.length,2);
      const m=vm.M,p=vm.gm.g.pts;
      measures=palms.map((hand,i)=>{
        const target=i?p.gripL:p.gripR;
        const delta=[0,4,8].map((j,k)=>1000*((hand[9]-m[12])*m[j]+(hand[10]-m[13])*m[j+1]+
          (hand[11]-m[14])*m[j+2]-target[k]-(k===2&&i&&!p.bolt?vm.pumpOff:0)));
        const along=hand[6]*m[8]+hand[7]*m[9]+hand[8]*m[10];
        const angle=Math.acos(Math.min(1,Math.max(-1,along)))*180/Math.PI;
        // 短銃の片手走行と盾では左手を放す。構えを維持する右手は引き続き検査。
        if(i && hold==='right'){
          if(Math.hypot(...delta)<80)issues.push('release:L');
          return delta.map(x=>+x.toFixed(2));
        }
        if((i && hold==='leftFree')||(!i && hold==='bolt'))return null;
        const side=i?'L':'R';
        // 銃のX正は左。手のひらの中心が反対側に出る／握りから手のひら半長以上ずれる。
        if((i?1:-1)*(delta[0]+1000*target[0])<-.01)issues.push('opposite:'+side);
        const across=hand[6]*m[0]+hand[7]*m[1]+hand[8]*m[2];
        if((i?1:-1)*(delta[0]+1000*target[0])-42*Math.abs(across)<-.01)issues.push('axis:'+side);
        if(Math.abs(delta[2])>42.01)issues.push('reach:'+side);
        if(Math.hypot(delta[0],delta[1])>48.01)issues.push('lateral:'+side);
        return [...delta,angle].map(x=>+x.toFixed(2));
      });
    }
    return {issues,drawn,measures,left:palms[1]?.slice(9,12)};
  };
}
