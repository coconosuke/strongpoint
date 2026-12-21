// 射撃場での計測。配布物の Match、Hud、ViewModel を使用。ページを閉じれば計器も消える。
export async function install({rows,phases}) {
  const {m4lookAt,m4persp,m4mul} = await import('/src/render/math.js');
  const {vfovOf} = await import('/src/app/settings.js');
  const a=window.__app, g=a.game, p=g.p, h=a.hud, r=g.r, gl=r.gl, vm=g.vm;
  a.freeze=true;
  Object.assign(a.settings,{minimap:false,autoRes:false,scale:1});
  Object.assign(p.ws,{st:'ready',t:0,sx:0,sy:0,rp:0,ry:0});
  p.inv.long='none';
  const dt=1/60, baseFov=vfovOf(a.settings.hfov);
  const render=r.render.bind(r);
  let frame;
  // 毎回の地形・戦闘描画は分離。基準画像を取得するときだけ通常の全描画を呼ぶ。
  r.render=f=>{frame=f;};
  const shown=e=>e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
  const ret=h.scope.querySelector('.ret');
  function observe() {
    if (shown(h.scope) && shown(ret)) {
      const cs=getComputedStyle(ret), bg=cs.backgroundImage;
      if (bg==='none' || !ret.offsetWidth || !ret.offsetHeight) return '!';
      if (!getComputedStyle(h.scope).backgroundImage.includes('radial-gradient')) return '?';
      return 'S';
    }
    if (!shown(h.reticle)) return '-';
    const mark=part=>{
      const cs=getComputedStyle(h.reticle,part);
      return !['none','normal'].includes(cs.content) && parseFloat(cs.width)>0 && parseFloat(cs.height)>0 &&
        cs.display!=='none' && +cs.opacity>0 && (cs.backgroundColor!=='rgba(0, 0, 0, 0)' || parseFloat(cs.borderWidth)>0);
    };
    return mark('::before') ? mark('::after') ? 'H' : h.reticle.classList.contains('iron')?'I':'D' : '!';
  }
  // 背景を識別色で消去し、一人称描画だけを読んで光学窓の左右・上下と中心を区別する。
  function probe(info) {
    if (!vm.on || vm.scoped || !frame.vm) return null;
    const c=frame.cam,W=r.canvas.width,H=r.canvas.height;
    const cp=Math.cos(c.pitch);
    if (c.roll) throw Error('計測中にリーン');
    m4lookAt(r.view,c.x,c.y,c.z,c.x+Math.sin(c.yaw)*cp,c.y+Math.sin(c.pitch),c.z+Math.cos(c.yaw)*cp);
    m4persp(r.tmpM,frame.vm.fov,W/H,0.01,6);
    m4mul(r.vmVP,r.tmpM,r.view);
    r.camPos=[c.x,c.y,c.z];
    const rad=Math.floor(H*0.19), n=rad*2;
    const x=Math.floor(W/2)-rad,y=Math.floor(H/2)-rad;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,W,H);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x,y,n,n);
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
    gl.clearColor(1,0,1,1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    vm.draw(frame);
    const buf=new Uint8Array(n*n*4);
    gl.readPixels(x,y,n,n,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    gl.disable(gl.SCISSOR_TEST);
    const err=gl.getError();
    if (err || gl.isContextLost()) throw Error('WebGL '+err);
    const ink=(x,y)=>{
      const k=((rad+y)*n+rad+x)*4;
      return buf[k]!==255 || buf[k+1]!==0 || buf[k+2]!==255;
    };
    const rays=[];
    for (const [dx,dy] of [[-1,0],[1,0],[0,1],[0,-1]]) {
      let d=0;
      while (d<rad && !ink(d*dx,d*dy)) d++;
      rays.push(d===rad?-1:d);
    }
    if (info && vm.gm.g.pts.optic?.kind==='srs') {
      info.widths=[-Math.floor(rays[3]*0.8),0,Math.floor(rays[2]*0.85)].map(y=>{
        let left=0,right=0;
        while (left<rad && !ink(-left,y)) left++;
        while (right<rad && !ink(right,y)) right++;
        return left===rad || right===rad ? -1 : left+right-1;
      });
    }
    return rays;
  }
  function select(row) {
    const wi=row.wi;
    p.ws.slot=row.slot;
    p.inv.w[row.slot]=wi;
    p.warCls=row.cls;
    // 前状態からの持ち替え途中を、狙い終わった画面として測らない。既存補間で収束させる。
    p.ads=1;
    vm.t=0;
    g._render(1.5,{});
    g._render(dt,{});
    g._hud(0);
    if (!frame?.vm || !vm.on || vm.gm?.g.wid!==wi.id) throw Error('武器切替失敗 '+row.key);
    return wi;
  }
  function inspect(row) {
    select(row);
    const P=vm.gm.g.pts;
    const actual=Math.tan(baseFov/2)/Math.tan(frame.cam.fov/2);
    const info=row.label===undefined ? null : {
      label:h.btn.zoom.querySelector('.lb').textContent,
      switchable:!h.btn.zoom.classList.contains('na')
    };
    const rays=probe(info);
    const trace=[],models=[],eyepiece=[];
    const scoped=!!vm.scoped, boostIn=!!vm.boostIn;
    const options={pip:!!g._pipMode,vmFov:frame.vm.fov,aspect:r.canvas.width/r.canvas.height};
    const reticle=h.reticle.className, scope=h.scope.className;
    for(const ads of phases) {
      p.ads=ads;
      g._aimFx(p,row.wi,frame.cam,1,0,0,p.yaw,p.pitch,dt);
      vm.update(p,frame.cam,dt,options);
      models.push(!vm.on?'-':vm.scoped?'S':vm.boostIn?'B':'V');
      g._hud(0);
      trace.push(observe());
      eyepiece.push(h.booster && shown(h.booster)?1:0);
    }
    const full=trace[phases.indexOf(1)];
    return {...info,key:row.key,eyepiece:eyepiece.join(''),reticle,scope,zoom:+actual.toFixed(5),trace:trace.join(''),full,rays,
      base:P.optic?.kind||'',aux:!!P.cant,flip:!!vm.gm.flip,boostIn,models:models.join(''),
      scoped,thermal:!!frame.post.thermal};
  }
  window.t23={
    screen({size,quality}) {
      window.__testInsets=size.insets;
      window.__testOrient=size.orient;
      a.stage.layout();
      a.settings.quality=quality;
      if(quality==='custom') a.settings.gfx={...a.settings.gfx,detail:'max',aa:'off',shadow:'off',bloom:false};
      a.applySettings(false);
      return {w:a.stage.w,h:a.stage.h,buffer:[r.canvas.width,r.canvas.height],gfx:r.q.key};
    },
    batch:indices=>indices.map(i=>inspect(rows[i])),
    photo(i) {
      const row=rows[i];
      select(row);
      render(frame);
      const err=gl.getError();
      if(err || gl.isContextLost()) throw Error('基準画像 WebGL '+err);
      return { mark:observe(), reticle:h.reticle.className, scope:h.scope.className };
    },
  };
}
