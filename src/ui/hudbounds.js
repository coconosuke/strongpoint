// 適用前に受信側の画面・安全領域・利き手・全体倍率で配置を評価する。
// 実際のHUDの状態もDOMも切り替えず、通常描画と同じ位置計算を使う。
import { BTN, INFO, STICK_DEF, VBTN, VEH_PROFILES, editIds, infOv, vehOv } from './hudlayout.js';

function frame(hud, p, id, ov) {
  const k = hud.k(), { w, safe } = hud.stage;
  const base = id === 'stick' ? STICK_DEF : id.startsWith('i_') ? INFO[id.slice(2)] : BTN[id];
  const d = hud._layoutDef(id, { ...base, ...VBTN[p]?.[id] }, ov);
  const [x,y] = hud.posOf(d, ov, true);
  const scale = (ov.s ?? 1) * k;
  let width = d.w ?? d.s ?? 120, height = d.s ?? 120;
  // 情報枠は可変テキストの代わりに編集用の基準寸法。席の見取り図は正方形。
  if (id === 'i_seats') height = width;
  if (ov.x == null && ov.y == null) {
    if (id === 'i_ammo') width = 84;
    if (id === 'i_compass' || id === 'i_obj') {
      const room = (w / 2 - Math.max(safe.l, safe.r)) / k;
      width = Math.max(160, Math.min(width, 2 * (room - 226)));
    }
  }
  return { id, x, y, rx: width*scale/2, ry: height*scale/2,
    round: !d.w && (!id.startsWith('i_') || id === 'i_minimap') };
}

function overlap(a,b) {
  const dx = Math.abs(a.x-b.x), dy = Math.abs(a.y-b.y);
  if (a.round && b.round) return a.rx+b.rx-Math.hypot(dx,dy);
  if (!a.round && !b.round) return Math.min(a.rx+b.rx-dx,a.ry+b.ry-dy);
  const [c,r] = a.round ? [a,b] : [b,a];
  const u = dx-r.rx, v = dy-r.ry;
  return c.rx-Math.hypot(Math.max(u,0),Math.max(v,0))-Math.min(0,Math.max(u,v));
}

function label(id) {
  const def = id === 'stick' ? STICK_DEF : id.startsWith('i_') ? INFO[id.slice(2)] : BTN[id];
  return def.name.split('（')[0];
}

export function checkScreen(hud, next, version = 2) {
  const { w, h, safe } = hud.stage;
  for (const p of ['inf','g.d','g.p']) {
    const profile = VEH_PROFILES.find(q => q.id === p);
    // 運転スティックと矢印は同時表示しない。両方の操作方式を検査する。
    for (const control of p === 'g.d' ? ['stick','arrows'] : ['stick']) {
      const boxes = [];
      for (const id of editIds(profile, control)) {
        // 旧コードの対象外で、長押し時だけ開く車外図。受信側の配置は変えない。
        if (version < 2 && id === 'i_board') continue;
        const ov = p === 'inf' ? infOv(next.hud,id) : vehOv(next,p,id);
        const a = frame(hud,p,id,ov), def = frame(hud,p,id,{});
        if (a.x-a.rx < safe.l || a.x+a.rx > w-safe.r || a.y-a.ry < safe.t || a.y+a.ry > h-safe.b)
          throw new Error('画面外です（' + label(id) + '）');
        const d = BTN[id];
        if (ov.hide || (d?.opt && next[d.opt] === false) || (d?.optOn && !next[d.optOn]) ||
            (id === 'i_squad' && !next.squadList) || (id === 'i_minimap' && !next.minimap)) continue;
        for (const b of boxes) {
          // 既定配置のままでも接する組は、重なりを増やす変更だけ止める。
          if (overlap(a,b.box) > Math.max(0,overlap(def,b.def)) + 1e-7)
            throw new Error('重なります（' + label(id) + '・' + label(b.box.id) + '）');
        }
        boxes.push({ box: a, def });
      }
    }
  }
}
