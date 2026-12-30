// 移動スティックの既定の場所（左下から。左利きは左右が入れ替わる）
export const STICK_DEF = { name: '移動スティック', ax: 'l', ay: 'b', x: 118, y: 112 };

// HUD のボタンの既定の配置。基準は 844×390 の横画面。
// ax: 'l'|'r'|'c'（左右の基準）、ay: 't'|'b'|'c'。x, y は基準からの距離（中心まで）、s は直径、o は濃さ。
// 設定の hud[id] = { x, y, s, o, hide } で上書きする（HUD の編集）。
export const BTN = {
  fire: { name: '射撃', ax: 'r', ay: 'b', x: 92, y: 118, s: 86, icon: 'fire' },
  fireL: { name: '射撃（左）', ax: 'l', ay: 'b', x: 140, y: 200, s: 58, icon: 'fire', opt: 'leftFire' },
  ads: { name: '構える（ADS）', ax: 'r', ay: 'b', x: 178, y: 94, s: 58, icon: 'ads' },
  reload: { name: 'リロード', ax: 'r', ay: 'b', x: 36, y: 205, s: 50, icon: 'reload' },
  crouch: { name: 'しゃがむ（長押しで伏せ）', ax: 'r', ay: 'b', x: 36, y: 40, s: 50, icon: 'crouch' },
  breath: { name: '息止め（構えている間）', ax: 'r', ay: 'b', x: 240, y: 126, s: 50, icon: 'breath', warOnly: true, adsOnly: true, opt: 'breathBtn' },
  vault: { name: '乗り越え・跳ぶ', ax: 'r', ay: 'b', x: 160, y: 200, s: 48, icon: 'jump' },
  // ジャンプ（設定で乗り越えと分けた時だけ出る。11-26）
  jump: { name: 'ジャンプ（乗り越えと分けた時）', ax: 'r', ay: 'b', x: 110, y: 26, s: 44, icon: 'jump', warOnly: true, optOn: 'jumpBtn' },
  // 近接: 上のライトのボタンと重なっていたので、弾数欄の左へ（11-19）
  melee: { name: '近接（押すと振る・長押しで持ち替え）', ax: 'r', ay: 'b', x: 176, y: 30, s: 44, icon: 'melee' },
  leanL: { name: '左にリーン', ax: 'l', ay: 'b', x: 36, y: 168, s: 48, icon: 'leanL' },
  leanR: { name: '右にリーン', ax: 'l', ay: 'b', x: 210, y: 168, s: 48, icon: 'leanR' },
  shout: { name: '警告（呼びかけ）', ax: 'r', ay: 'b', x: 252, y: 52, s: 60, icon: 'shout', noWar: true },
  use: { name: '調べる（長押しでメニュー）', ax: 'r', ay: 'b', x: 238, y: 140, s: 58, icon: 'use', noWar: true },
  cmd: { name: '命令（長押しでメニュー）', ax: 'r', ay: 'b', x: 316, y: 98, s: 56, icon: 'cmd', pve: true },
  team: { name: '命令する隊', ax: 'r', ay: 'b', x: 316, y: 160, s: 38, icon: 'team', pve: true },
  gear: { name: '投げ物・装備（長押しで選ぶ）', ax: 'r', ay: 'b', x: 92, y: 236, s: 52, icon: 'gear', noWar: true },
  // 投げ物と道具は、指をずらすとすぐ選ぶ円が出る（長押しを待たない）。円の並びは設定で決め、数が変わっても動かない
  nade: { name: '投げ物（ずらすと種類を選ぶ）', ax: 'r', ay: 'b', x: 92, y: 236, s: 52, icon: 'gear', warOnly: true },
  heal: { name: '包帯', ax: 'r', ay: 't', x: 126, y: 92, s: 40, icon: 'heal', warOnly: true },
  gad: { name: '道具（ずらすと選ぶ）', ax: 'r', ay: 'b', x: 36, y: 270, s: 46, icon: 'gad', warOnly: true },
  // 落ちた弾倉を拾う（11-20）: 近く（2m）に拾える弾倉がある間だけ出る
  pick: { name: '拾う・引きずる・使う（近くに落ちた弾倉・倒れた味方・置いた箱がある間）', ax: 'r', ay: 'b', x: 250, y: 196, s: 46, icon: 'pick', warOnly: true },
  fmode: { name: '射撃モード', ax: 'r', ay: 't', x: 214, y: 92, s: 36, icon: 'fmode' },
  spot: { name: '敵に印（分隊に知らせる）', ax: 'l', ay: 't', x: 160, y: 40, s: 40, icon: 'spot', warOnly: true },
  // 要請（11-27 16:51）: タップ・ずらす・長押しで円を開き、弾薬・衛生兵・ついて来い・ここを守れ・敵発見・ありがとうを選ぶ
  comm: { name: '要請（弾薬・衛生兵など。円で選ぶ）', ax: 'l', ay: 't', x: 170, y: 90, s: 40, icon: 'comm', warOnly: true },
  rally: { name: 'ビーコンを置く（分隊長・分隊ポイント 200）', ax: 'l', ay: 't', x: 204, y: 40, s: 40, icon: 'rally', warOnly: true },
  // 分隊長の要請（12-04 16:22）: 土のう・HESCO・補給の投下・爆撃（分隊ポイント。war/callin.js）
  call: { name: '要請（分隊長）', ax: 'l', ay: 't', x: 218, y: 90, s: 40, icon: 'call', warOnly: true },
  // 乗り物（12-04）: 近くに乗れる車がある間「乗る」、乗っている間「降りる」と「席」（空いた次の席へ）
  veh: { name: '乗る・降りる（近くに味方の車がある間）', ax: 'r', ay: 'b', x: 300, y: 200, s: 52, icon: 'veh', warOnly: true },
  // 見え方（車の外から・自分の目）。運転・車の中の席の間
  view: { name: '視点（車の外から・自分の目）', ax: 'r', ay: 'b', x: 376, y: 262, s: 44, icon: 'view', warOnly: true, vehOnly: true },
  // 運転の矢印（12-04 03:30「地上の乗り物と船はジョイスティックと、左右矢印・上下矢印の四つのボタンの 2 タイプ選べるように」）:
  //  設定の「乗り物の操作」が「矢印ボタン」の時、地上・運転の HUD に出る（スティックは出ない）。左右はハンドル、上はアクセル、下はブレーキ・後ろへ
  vL: { name: '左へ（ハンドル）', ax: 'l', ay: 'b', x: 64, y: 78, s: 72, icon: 'arL', warOnly: true, vehOnly: true, arrow: true },
  vR: { name: '右へ（ハンドル）', ax: 'l', ay: 'b', x: 160, y: 78, s: 72, icon: 'arR', warOnly: true, vehOnly: true, arrow: true },
  vF: { name: '前へ（アクセル）', ax: 'r', ay: 'b', x: 226, y: 150, s: 72, icon: 'arU', warOnly: true, vehOnly: true, arrow: true },
  vB: { name: '後ろへ（ブレーキ・後退）', ax: 'r', ay: 'b', x: 226, y: 62, s: 72, icon: 'arD', warOnly: true, vehOnly: true, arrow: true },
  zoom: { name: '倍率・補助照準', ax: 'r', ay: 't', x: 258, y: 92, s: 36, icon: 'zoom', zoomOnly: true },
  light: { name: 'ライト', ax: 'r', ay: 't', x: 170, y: 92, s: 36, icon: 'light' },
  nvg: { name: '暗視装置', ax: 'r', ay: 't', x: 126, y: 92, s: 36, icon: 'nvg', noWar: true },
  pause: { name: 'メニュー', ax: 'r', ay: 't', x: 30, y: 28, s: 38, icon: 'pause' },
  drone: { name: 'ドローン', ax: 'r', ay: 't', x: 82, y: 92, s: 40, icon: 'drone', pvp: true },
  loadout: { name: '兵科・装備（射撃場）', ax: 'r', ay: 't', x: 76, y: 28, s: 40, icon: 'loadout', rangeOnly: true },
  cams: { name: '監視カメラ（対戦の防衛側）', ax: 'r', ay: 't', x: 82, y: 140, s: 40, icon: 'cams', pvp: true },
  zone: { name: '出現地点（攻撃側の準備中）', ax: 'c', ay: 't', x: 0, y: 98, s: 34, w: 190, icon: 'zone', pvp: true },
  wpn1: { name: '主武器', ax: 'c', ay: 'b', x: -64, y: 22, s: 40, w: 120, icon: 'wpn', group: 'wpn' },
  wpn2: { name: '副武器', ax: 'c', ay: 'b', x: 64, y: 22, s: 40, w: 120, icon: 'wpn', group: 'wpn' },
};
// 情報の場所（編集でも動かせる）
export const INFO = {
  minimap: { name: 'ミニマップ', ax: 'l', ay: 't', x: 72, y: 72, s: 120 },
  squad: { name: '隊員', ax: 'l', ay: 't', x: 206, y: 58, s: 124, w: 124 },
  compass: { name: '方位', ax: 'c', ay: 't', x: 0, y: 16, s: 22, w: 260 },
  obj: { name: '目的', ax: 'c', ay: 't', x: 0, y: 46, s: 30, w: 300 },
  // 12-04: 右上の空いた帯（方位・得点の右、メニューの左）。前の場所（右 128・上 150）は大規模戦の投げ物・道具のボタンと名前に重なっていた
  feed: { name: 'キルログ・出来事', ax: 'r', ay: 't', x: 166, y: 36, s: 64, w: 228 },
  vitals: { name: '体力・分隊ポイント', ax: 'c', ay: 'b', x: -230, y: 22, s: 30, w: 150 },
  ammo: { name: '弾', ax: 'c', ay: 'b', x: 210, y: 26, s: 38, w: 110 },
  subs: { name: '字幕', ax: 'c', ay: 'b', x: 0, y: 78, s: 30, w: 340 },
  // 乗り物（12-04）: 乗っている間の車の名前・席・速さ・傷み（乗り物の HUD だけ）
  vehp: { name: '乗り物の様子', ax: 'c', ay: 'b', x: 0, y: 72, s: 30, w: 300, vehOnly: true },
  // 席の一覧。押せる札を横に並べる
  // スマホは右下に撃つ・降りるボタンがあるので、左のスティックの右上（車の像を隠さない）
  board: { name: '車外の座席図', ax:'l', ay:'b', x:294, y:186, w:120, s:120, footOnly:true },
  seats: { name: '席の見取り図（押すとその席へ）', ax: 'l', ay: 'b', x: 238, y: 186, s: 30, w: 150, vehOnly: true, axv: 2 },
};
// 乗り物の HUD（12-04 02:20「乗り物時の hud は歩兵とは別で編集できるように」・02:37「地上・水上・空で個別に。運転席とそれ以外でも変わる」）:
//  乗り物の大まかな種類（地上・空。水上は地上と同じ HUD）× 運転（操縦）とそれ以外の席で、別々に配置を持つ（設定の hudVeh[組]）
export const VEH_PROFILES = [
  { id: 'g.d', name: '地上・運転', cat: 'ground', drive: true },
  { id: 'g.p', name: '地上・同乗', cat: 'ground', drive: false },
  { id: 'a.d', name: '空・操縦', cat: 'air', drive: true },
  { id: 'a.p', name: '空・同乗', cat: 'air', drive: false },
];
export const profOf = (cat, drive) => (cat === 'air' ? 'a' : 'g') + (drive ? '.d' : '.p');
// 乗り物で使うボタンだけ出す（どの席で出るかは席の見え方で決める。運転・中の席は撃つ・歩くボタンを隠す。銃座・荷台は撃つボタンを出す）
// 運転・操縦の HUD の組で使うボタン（12-04 15:43「乗り物の設定中でも歩兵時しか使わないボタンが表示されていて設定しにくい」）:
//  運転席は自分の銃を使わないので、投げ物・道具・包帯・射撃モード・倍率・ライト・持ち替え・リロード・構えは出さない
//  （撃つ・左の射撃は装甲車の運転席の機関砲に使う）。同乗の組は外の席・銃座で自分の銃を使うので全部
export const DRIVE_BTNS = new Set(['vL', 'vR', 'vF', 'vB', 'veh', 'view', 'fire', 'fireL', 'ads', 'spot', 'comm', 'pause', 'loadout']);
export const DRIVE_HIDE_INFO = new Set(['ammo']);
export const VEH_BTNS = new Set(['vL', 'vR', 'vF', 'vB', 'veh', 'view', 'fire', 'fireL', 'ads', 'reload', 'nade', 'gad', 'heal', 'fmode', 'zoom', 'light', 'spot', 'comm', 'pause', 'wpn1', 'wpn2', 'loadout']);
// 乗り物の HUD の既定の場所（歩兵と違う物だけ。空の組は地上と同じから始める）
const VB_G = { veh: { x: 250, y: 196, s: 54 }, view: { x: 318, y: 196 } };
export const VBTN = { 'g.d': VB_G, 'g.p': VB_G, 'a.d': VB_G, 'a.p': VB_G };
// 歩兵と乗り物の HUD の同期（12-04 03:09「歩兵でも乗り物でも共通の項目の配置や大きさ、濃度は同期できるようにして」）:
//  共通の項目（乗り物でも使うボタン・情報・移動スティック。乗る／降りる・視点・乗り物の様子・席の一覧は乗り物だけ）は、
//  乗り物の HUD で「歩兵と同期」にすると、場所・大きさ・濃さは歩兵の HUD の値をそのまま使う（どちらで動かしても両方が変わる）。
//  隠すかどうかは HUD ごと。既定は同期（乗り物の HUD で自分で動かした項目は、同期を切った物として扱う＝0.1.85 で動かした配置を残す）
export const SYNC_KEYS = ['x', 'y', 's', 'o', 'ay', 'preset', 'ax0'];
export const isCommon = (id) => id === 'stick' ? true : id.startsWith('i_') ? !!INFO[id.slice(2)] && !INFO[id.slice(2)].vehOnly && !INFO[id.slice(2)].footOnly : !!BTN[id] && VEH_BTNS.has(id) && id !== 'veh' && !BTN[id].vehOnly;
const ownKeys = (ov) => SYNC_KEYS.some(k => ov[k] != null);
export const isSynced = (id, ov) => isCommon(id) && (ov.sync === true || (ov.sync !== false && !ownKeys(ov)));
// 歩兵の HUD の項目（投げ物のボタンは、前の「投げ物・装備」のボタンを動かしていればその場所）
export const infOv = (hud, id) => (hud && (hud[id] || (id === 'nade' && hud.gear))) || {};
// 乗り物の HUD の組 prof で、項目 id に使う値
// 乗り物どうしの同期（12-04 11:53「同期できるのは違う乗り物や運転、同乗者でも共通の hud もね。乗車ボタンとか、乗り物の様子とかも」）:
//  乗り物の HUD の組（地上・運転／地上・同乗／空・操縦／空・同乗）のどれにもある項目は、「乗り物で同期」なら hudVeh._all の値を使う
//  （どの組で動かしても全部が変わる）。歩兵とも共通の項目は 歩兵と同期 → 乗り物で同期 → この組だけ の 3 つ、乗り物だけの項目は
//  乗り物で同期 → この組だけ の 2 つ。既定は、共通の項目は歩兵と同期・乗り物だけの項目は乗り物で同期（前にこの組で動かした項目は この組だけ）
export const VALL = '_all';
export const isVSynced = (id, ov) => !isSynced(id, ov) && ov.vsync !== false && !ownKeys(ov);
export function vehOv(S, prof, id) {
  const v = ((S.hudVeh || {})[prof] || {})[id] || {};
  let src = null;
  if (isSynced(id, v)) src = infOv(S.hud, id);
  else if (isVSynced(id, v)) src = ((S.hudVeh || {})[VALL] || {})[id] || {};
  else return v;
  const o = {};
  for (const k of SYNC_KEYS) if (src[k] != null) o[k] = src[k];
  if (v.hide) o.hide = true;
  if (v.spr != null) o.spr = v.spr;
  return o;
}
// 大規模戦の編集一覧と「すべて同期」で同じ対象を使う。字幕は旧モードのみ。
export function editIds(profile, control) {
  const drive = profile?.drive;
  const arrows = drive && profile.cat !== 'air' && control === 'arrows';
  const ids = Object.keys(BTN).filter(id => {
    const d = BTN[id];
    if (d.pve || d.pvp || d.pvpOnly || d.noWar || (d.arrow && !arrows)) return false;
    return profile ? (drive ? DRIVE_BTNS : VEH_BTNS).has(id) : !d.vehOnly;
  });
  for (const [id, d] of Object.entries(INFO)) {
    if (id === 'subs' || (profile && d.footOnly) || (!profile && d.vehOnly) || (drive && DRIVE_HIDE_INFO.has(id))) continue;
    ids.push('i_' + id);
  }
  if (!profile || (drive && !arrows)) ids.push('stick');
  return ids;
}

export function copyLayout(src, dst) {
  for (const k of SYNC_KEYS) {
    if (src[k] != null) dst[k] = src[k];
    else delete dst[k];
  }
}

// 共通項目は歩兵優先。車両専用は既存の共通値、なければ編集中の組の値。
export function syncAllLayouts(settings, profiles, current) {
  const V = settings.hudVeh;
  const active = profiles.map(p => [p.id, editIds(p, settings.vehCtl)]);
  // 同乗から実行した場合も、運転にしかない矢印の配置を初期値に戻さない。
  const sources = active.find(([key]) => key === current)[1];
  for (const [key, ids] of active) {
    for (const id of ids) {
      if (isCommon(id) || (key !== current && sources.includes(id))) continue;
      const src = V[key]?.[id];
      if (!src || !ownKeys(src) || ownKeys(V[VALL]?.[id] || {})) continue;
      const shared = V[VALL] ??= {};
      copyLayout(src, shared[id] ??= {});
    }
  }
  for (const [key, ids] of active) {
    const group = V[key] ??= {};
    for (const id of ids) {
      const v = group[id] ??= {};
      for (const k of SYNC_KEYS) delete v[k];
      if (isCommon(id)) { v.sync = true; delete v.vsync; }
      else { delete v.sync; v.vsync = true; }
    }
  }
}

export const ICONS = {
  loadout: '<path d="M4 8h11l2-2h3v4h-3l-1 1H8l-1 3H5l1-3H4z" fill="currentColor"/><path d="M6 17h12M15 14l3 3-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  cams: '<path d="M3 8l12-3 2 6-12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="15.2" cy="9.2" r="1.3" fill="currentColor"/><path d="M8 13l1 4H5M17 9l4-1v4l-4 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  // 要請: 吹き出しと無線の波
  comm: '<path d="M4 5.5h12a2 2 0 0 1 2 2V13a2 2 0 0 1-2 2H10l-4 3.5V15H4a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2z" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 7.8v3.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="10" cy="13" r="1.1" fill="currentColor"/><path d="M20 6.5a5 5 0 0 1 0 6.5M22.2 4.5a8 8 0 0 1 0 10.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  // 近接（11-27 20:22「もっとわかりやすく。拳とか」）: 握った拳
  // テイクダウンできる時の近接（刃を下へ向けた短剣と、背中の印の弧）
  take: '<path d="M14.6 3.2 9.4 13.6l1.9 1 5.2-10.4z" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M7.6 13.2l5.2 2.6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M9.7 15.1 8.1 18.4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4.2 20.4c2.4-1.6 5.3-2.2 8.2-1.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="2 1.6"/>',
  melee: '<path d="M5.4 12V9.9a1.65 1.65 0 0 1 3.3 0v-.6a1.65 1.65 0 0 1 3.3 0v.1a1.65 1.65 0 0 1 3.3 0v.5a1.6 1.6 0 0 1 3.2 0V15c0 2.6-1.7 4.6-4.1 5.1H9.6c-2.5-.5-4.2-2.5-4.2-5.1z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.7 10v2.4M12 9.5v2.9M15.3 10v2.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M5.5 13.9c1.7-.7 3.8-.8 5.6-.3 1.2.3 1.4 1.7.4 2.3-.9.6-2.3.7-3.6.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M9.4 20.3v2.4h5.2v-2.4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  zone: '<path d="M12 22s7-7.2 7-12.5A7 7 0 0 0 5 9.5C5 14.8 12 22 12 22z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="9.5" r="2.6" fill="currentColor"/>',
  board: '<path d="M4 5h16M4 10h16M4 15h16M4 20h16M9 3v19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  expand: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  // 撃つ（12-11 14:36「射撃ボタンも ADS アイコンに似てる」）: 前は丸と点で、構え（照準の輪と十字）と見分けにくかった。弾（薬莢と弾頭）の形
  fire: '<path d="M12 2.2c1.9 1.6 2.9 3.9 2.9 6.6V10H9.1V8.8c0-2.7 1-5 2.9-6.6z" fill="currentColor"/><path d="M9.1 11.4h5.8v8.2H9.1z" fill="currentColor" fill-opacity=".55" stroke="currentColor" stroke-width="1.3"/><path d="M8.2 19.9h7.6v2H8.2z" fill="currentColor"/>',
  ads: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 5v4M12 15v4M5 12h4M15 12h4" stroke="currentColor" stroke-width="2"/>',
  // リロード: 弾丸を円の矢印が囲む（主なスマホFPSと同じ形。11-13 14:35）
  reload: '<path d="M19.36 7.75A8.5 8.5 0 1 1 14.2 3.79" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M17.1 4.5L12.7 6.1 14 1z" fill="currentColor"/><path d="M9.7 11C9.7 9.1 10.85 7.55 12 7 13.15 7.55 14.3 9.1 14.3 11zM9.6 11.7h4.8v4.8H9.6zM9.1 16.9h5.8v1.3H9.1z" fill="currentColor"/>',
  // 息止め: 肺の形
  breath: '<path d="M12 3v7M12 9c-1.5 1.5-3 2-4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 9c1.5 1.5 3 2 4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M9.6 7.6C6.3 7 3.6 11 3.4 16.3c-.1 2.6 1.2 3.9 3.2 3.4 2.6-.6 3.6-2.3 3.6-5.3V8.2zM14.4 7.6c3.3-.6 6 3.4 6.2 8.7.1 2.6-1.2 3.9-3.2 3.4-2.6-.6-3.6-2.3-3.6-5.3V8.2z" fill="currentColor"/>',
  crouch: '<circle cx="13" cy="5" r="2.5" fill="currentColor"/><path d="M12 8l-3 6h6l-2 6M9 14l-3 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  // 跳ぶ（11-19 18:16: 乗り越えの絵から変更）: 地面の線から上へ向かう矢印
  jump: '<path d="M4 21h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M12 17.5V4.5M6.5 10 12 4.5 17.5 10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 17.5h2M15 17.5h2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>',
  vault: '<path d="M3 20h18M7 20v-7h10v7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 9c3-6 9-6 13-1l-2-3M18 8l-3 1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  leanL: '<path d="M10 4l-4 4 4 4M6 8h8a5 5 0 0 1 0 10h-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  leanR: '<path d="M14 4l4 4-4 4M18 8h-8a5 5 0 0 0 0 10h3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  shout: '<path d="M3 10v4h4l7 5V5L7 10z" fill="currentColor"/><path d="M17 8a5 5 0 0 1 0 8M19.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  use: '<path d="M9 11V5a1.5 1.5 0 0 1 3 0v5V4a1.5 1.5 0 0 1 3 0v6V6a1.5 1.5 0 0 1 3 0v8c0 4-3 7-7 7s-6-3-7-5l-2-4a1.5 1.5 0 0 1 2.6-1.5L9 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  cmd: '<path d="M5 21V3M5 4h12l-3 4 3 4H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  team: '<circle cx="8" cy="9" r="3" fill="currentColor"/><circle cx="16" cy="9" r="3" fill="currentColor"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M10 20c0-4 3-6 6-6s6 2 6 6" fill="currentColor"/>',
  gear: '<rect x="8" y="7" width="8" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 7V4h4v3M14 4l4-2" fill="none" stroke="currentColor" stroke-width="2"/>',
  // 包帯: 巻いた包帯と十字
  heal: '<rect x="3" y="7" width="18" height="10" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9.2v5.6M9.2 12h5.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  // 道具: 取っ手のある箱
  // 投げ物を上から投げる（丸い手榴弾と上へ弧を描く矢印）。下投げは under（下から弧）
  nadeThrow: '<circle cx="8" cy="15" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 10.8V9h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M12 11c2-5 5-7 8.5-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2.2 2.4"/><path d="M17.5 2.8l3 1.2-1.6 2.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  // C4 を投げる（四角い爆薬と矢印）・起爆（起爆装置の握りと火花）
  c4throw: '<rect x="3" y="11" width="11" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5 15h7" stroke="currentColor" stroke-width="1.6"/><path d="M14 9l6-5M15.5 4H20v4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  c4det: '<rect x="6" y="9" width="8" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 12l5-3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M10 9V6M7 3.5l1.6 2.2M13 3.5l-1.6 2.2M18.5 4.5l1 1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  under: '<path d="M4 6c3 0 5 2 6.5 5.5S14 18 19 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="2.2 2.6"/><circle cx="19" cy="18" r="2.6" fill="currentColor"/><path d="M3 9.5l2.5-4.5 2.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  // 引きずる（11-27）: 手が横たわった人を引く
  drag: '<circle cx="5" cy="15" r="2.2" fill="currentColor"/><path d="M7 16.5h7.5M13 13l3.5-3.5M16.5 9.5l3-.5M16.5 9.5V6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  // 置いた医療キットを使う（箱と十字。出血している間は、しずくが付く）・使うのをやめる
  aid: '<path d="M9 8V5h6v3M4.5 8h15A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-9A1.5 1.5 0 0 1 4.5 8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10.5v7M8.5 14h7" fill="none" stroke="currentColor" stroke-width="2.6"/>',
  aidb: '<path d="M7 11V8.5h5V11M3 11h13v9H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 12.8v5.4M6.8 15.5h5.4" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M19 2.5c2 2.5 2.9 4 2.9 5.3a2.9 2.9 0 0 1-5.8 0c0-1.3.9-2.8 2.9-5.3z" fill="currentColor"/>',
  // 弾薬箱・補給物資で補給する（弾倉へ入る下向きの矢印）
  supply: '<path d="M3.5 4h7.5c0 5 .9 10 3 15.2l-6.6 1.8C5 15.6 3.6 9.8 3.5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M4.2 8.2h7M5 12.2h7.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M18.5 3.5v9.5M15 9.7l3.5 3.6 3.5-3.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  stop: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="currentColor"/>',
  pick: '<path d="M12 3v9M8.5 8.5 12 12l3.5-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="6" y="14" width="12" height="6" rx="1.2" fill="none" stroke="currentColor" stroke-width="2"/>',
  gad: '<rect x="3" y="8" width="18" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 8V5h6v3M3 13h18" fill="none" stroke="currentColor" stroke-width="2"/>',
  // 敵に印: 目と小さな菱形
  veh: '<path d="M3 15v-3.5L5.2 7h9.6l2.6 4.5H21V15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M6.5 11.3h8.6M10.5 7.2v4" stroke="currentColor" stroke-width="1.6"/><circle cx="7" cy="16.5" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="16.5" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/>',
  view: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/>',
  arL: '<path d="M15.5 4.5L7 12l8.5 7.5z" fill="currentColor"/>',
  arR: '<path d="M8.5 4.5L17 12l-8.5 7.5z" fill="currentColor"/>',
  arU: '<path d="M4.5 15.5L12 7l7.5 8.5z" fill="currentColor"/>',
  arD: '<path d="M4.5 8.5L12 17l7.5-8.5z" fill="currentColor"/>',
  seatOld: '<path d="M7 4v9h8l2 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 13H4.5M13 9.5l4-2.5 3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  // 分隊長の要請（12-11 14:36「要請のアイコン ADS と似てるからもっとわかりやすいものに」）: 前は照準の十字と同じ形だった。野戦の無線機（箱・アンテナ・電波）
  call: '<rect x="4" y="9" width="11" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12.5 9 15.5 2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 13.5h5M7 16.5h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M17.6 5.2a3.6 3.6 0 0 1 1.4 4.3M19.8 3.3a6.4 6.4 0 0 1 2.2 7.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  rally: '<rect x="6" y="14" width="12" height="7" rx="1.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 14V6" stroke="currentColor" stroke-width="2"/><path d="M8.2 7.2a5.4 5.4 0 0 1 7.6 0M5.6 4.6a9 9 0 0 1 12.8 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  spot: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8.6l3 3.4-3 3.4-3-3.4z" fill="currentColor"/>',
  // 倍率（11-19 14:03）: 虫めがね
  zoom: '<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M8 10.5h5M10.5 8v5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  fmode: '<text x="12" y="16" font-size="9" text-anchor="middle" fill="currentColor" font-family="sans-serif" font-weight="700">FM</text>',
  light: '<path d="M4 9h9l6-4v14l-6-4H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  nvg: '<circle cx="7.5" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16.5" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11.5 13h1M9 6h6" stroke="currentColor" stroke-width="2"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14M15 6v14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  drone: '<circle cx="5" cy="6" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="19" cy="6" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="8" y="10" width="8" height="6" rx="2" fill="currentColor"/><path d="M7 8l2 3M17 8l-2 3" stroke="currentColor" stroke-width="1.6"/><circle cx="7" cy="19" r="2" fill="currentColor"/><circle cx="17" cy="19" r="2" fill="currentColor"/>',
  wpn: '',
};
