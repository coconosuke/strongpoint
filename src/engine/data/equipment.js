// 装備: 防具・ヘルメット・頭の装備・投げ物・戦術装備
export const VEST = {
  none: { name: 'なし', cover: [] },
  light: { name: '軽い防弾ベスト（前後の板）', cover: ['chest', 'back'] },
  heavy: { name: '重い防弾ベスト（全面）', cover: ['chest', 'back', 'belly', 'side'] },
};
// 板の材質: prot = 防護の段階（弾の apen がこれ以下なら止まる）、red = 止めたときの軽減、hits = 壊れるまで、after = 壊れた後の軽減
export const PLATE = {
  kevlar: { name: 'ケブラー（防護3）', prot: 3, red: 0.5, hits: 0, after: 0.5, accel: 0, speed: 1.0 },
  ceramic: { name: 'セラミック（防護6・4発で割れる）', prot: 6, red: 1.0, hits: 4, after: 0.4, accel: 0.05, speed: 1.0 },
  steel: { name: 'スチール（防護6・割れない・重い）', prot: 6, red: 0.865, hits: 0, after: 0.865, accel: 0.18, speed: 0.97, spall: true },
};
export const HELMET = {
  none: { name: 'なし', dur: 0, rico: 0 },
  helmet: { name: '防弾ヘルメット', dur: 2, rico: 0.25 },
};
export const HEADWEAR = {
  none: { name: 'なし' },
  nvg: { name: '暗視装置', nvg: true },
  gasmask: { name: 'ガスマスク（CBRN）', gas: true },
  goggles: { name: '防閃光ゴーグル', antiflash: 0.6 },
  facemask: { name: '防弾マスク', face: 2, rico: 0.33 },
};
// 投げ物と小さな装備（3枠。数を持つ）
export const GEAR = {
  flash: { name: '閃光弾', kind: 'nade', max: 4, fuse: 1.5, desc: '強い光と音で、まわりの人を数秒動けなくする。自分たちにも効く（防閃光ゴーグルで弱まる）。' },
  stinger: { name: 'スティンガー弾', kind: 'nade', max: 4, fuse: 1.5, desc: 'ゴムの小球をまき散らす。防具では防げず、まわりの人を怯ませて投降させやすくする。' },
  cs: { name: 'CSガス', kind: 'nade', max: 3, fuse: 1.6, desc: '催涙ガスの雲が約20秒残る。中の人は目と喉をやられ、戦う力が落ちる。ガスマスクで防げる。' },
  // 握っても信管は進まない（noCookWar）。投げてから 2 秒（M18 の遅れ 0.7〜2 秒の長いほう）
  smoke: { name: '発煙弾', kind: 'nade', max: 3, fuse: 1.4, warFuse: 2.0, noCookWar: true, desc: '濃い煙の壁が約16秒残る。煙の中と向こうは見えない（暗視装置でも）。弾は通る。' },
  // 大規模戦の投げ物
  frag: { name: '破片手榴弾（M67）', kind: 'nade', max: 3, fuse: 4.0, warFuse: 5.0, desc: '押すとピンを抜き、離すと投げる。握っている間も信管が進む（大規模戦は5秒・ほかは4秒。過ぎると手の中で爆発）。大規模戦は半径8mまで（致命は約3.5m）。遮蔽物の陰には届かない。' },
  impact: { name: '衝撃手榴弾', kind: 'nade', max: 2, fuse: 9, impact: true, desc: '何かに当たった瞬間に爆発する。押して離すと投げる。破片手榴弾より小さい（大規模戦は半径6m・致命は約1.4m）。' },
  c2: { name: 'C2 爆破薬', kind: 'charge', max: 3, place: 2.5, desc: '鍵のかかった扉に付けて離れて起爆する。扉の向こうの人を怯ませる。扉の前の近い人は死ぬことがある。対戦では石膏の壁にも穴を開けられる。' },
  wedge: { name: 'ドアウェッジ', kind: 'wedge', max: 6, place: 1.5, desc: '扉の下にはさみ、開かなくする。背後を守るのに使う。破城槌・散弾・C2で開けると壊れる。' },
  lockgun: { name: 'ロックピックガン', kind: 'tool', max: 1, use: 2.0, desc: '普通のピッキング（6秒）より速く、約2秒で鍵を開ける。' },
  spray: { name: 'ペッパースプレー', kind: 'spray', max: 1, uses: 6, desc: '至近距離（約3m）の相手の顔に吹きつけ、抵抗をやめさせる。' },
  taser: { name: '電撃銃（予備）', kind: 'taserGear', max: 1, desc: '副武器とは別に持つ電撃銃。' },
  chem: { name: 'ケミライト', kind: 'chem', max: 8, desc: '光る棒。確認した部屋に置いて印にする。' },
  // 大規模戦の弾薬箱
  // 双眼鏡: 構えると 6 倍。引き金で遠く（800m）の敵に印
  binoc: { name: '双眼鏡', kind: 'binoc', max: 1, zoom: 6, zooms: [4, 6, 8], zi: 1, desc: '手に持って構えると 6 倍で見える。引き金を押すと、狙っている向きの敵に印をつける（800m まで）。' },
  // 医療キット
  medkit: { name: '医療キット', kind: 'medkit', max: 1, desc: '手に持って引き金を押している間、前 2.5m の傷ついた仲間（いなければ自分）の体力を戻し、血を止める。2 秒続けると脚の負傷も治る。なくならない。' },
  // 置く医療キット（衛生の副の道具。engine/usebox.js）
  aidkit: { name: '置く医療キット', en: 'AID STATION', kind: 'ammo', max: 1, war: true, desc: '足もとの前に置く。味方は近づいてボタンで使い、体力を戻して血を止める（1 秒に 10・体力 400 分）。脚の負傷は治らない。置いたら拾えない。' },
  // 大ハンマー: 手に持って引き金で振る（0.9 秒）。
  //  1.9m 先の人は 1 回で倒れる。薄い壁・床はレンガ・石膏・木が 2 回、コンクリートが 4 回で穴（幅 1.1m・高さ 1.3m）。回数と穴は推測
  hammer: { name: '大ハンマー', kind: 'hammer', max: 1, war: true, swing: 0.9, hitAt: 0.42, reach: 1.9, dmg: 150, soft: 2, hard: 4, desc: '手に持って引き金で振る。薄い壁や床を叩いて穴を開ける（レンガ・木は 2 回、コンクリートは 4 回）。近くの人は 1 回で倒れる。' },
  // C4: 投げると物に貼りつく。
  //  射撃モードのボタンで「投げる／起爆」。起爆で、自分の置いた C4 をまとめて爆発（半径 6m・2.5m までは倒れる。壁と床に 2m の穴）。数値は推測
  c4: { name: 'C4', kind: 'c4', max: 4, war: true, r: 6, dmg: 200, fall: 1.7, hole: 2.0, desc: '投げると物に貼りつく。射撃モードのボタンで「起爆」にして引き金で、置いた C4 をまとめて爆発させる。壁や床に大きな穴が開く。' },
  // 対人地雷・クレイモア（大規模戦の副の道具。engine/mines.js）
  apmine: { name: '対人地雷', kind: 'mine', max: 2, war: true, desc: '足もとの前に置く。1.5 秒後から、敵が 1m 以内に入ると爆発する（2m までは倒れる）。' },
  clay: { name: 'クレイモア', kind: 'mine', max: 2, war: true, desc: '向いている方へ置く。1.5 秒後から、前の 3m に敵が入ると前へ向けて爆発する（前の扇の中だけ）。' },
  // 対戦車地雷（12-11 03:30「対乗り物ようのアイテム（対戦車地雷など）とリペアツールの実装を」。engine/mines.js）:
  //  圧力で作動する（人の重さでは作動しない）。敵の車の車輪・履帯が上に乗ると爆発。弾では爆発せず、近くの爆発で誘爆する
  atmine: { name: '対戦車地雷', en: 'AT MINE', kind: 'mine', max: 2, war: true, desc: '足もとの前に置く。3 秒後から、敵の車が上を通ると爆発する（人の重さでは作動しない）。軽い車は 1 個で壊れ、装甲車と戦車は大きく傷んで足回りが壊れる。弾では爆発せず、近くの爆発で誘爆する。' },
  // 修理ツール（工兵）: 押している間、目の前の味方の車（空いた車も）を直す。続けて使うと熱くなって止まる（engine/interact.js repairTick）
  repair: { name: '修理ツール', en: 'REPAIR TOOL', kind: 'repair', max: 1, war: true, rate: 0.045, heat: 8, cool: 3.5, reach: 1.6, desc: '手に持って引き金を押している間、目の前の味方の車を直す（1 秒に最大の体力の 4.5%）。地雷で壊れた足回りも 3 秒で直す。続けて 8 秒使うと熱くなって止まり、冷めるまで使えない。' },
  ammobig: { name: '大きい弾薬箱', kind: 'ammo', max: 2, desc: '足もとの前に置く。味方は近づいてボタンで、主の銃と拳銃の弾・包帯・投げ物・道具を補給する（弾 244 発分）。置いたら拾えない。' },
  ammosmall: { name: '小さい弾薬箱', kind: 'ammo', max: 1, desc: '足もとの前に置く。味方は近づいてボタンで、主の銃と拳銃の弾・包帯を補給する（弾 150 発分）。' },
  bandage: { name: '包帯', kind: 'heal', max: 3, use: 3.5, desc: '止血して体力を40回復する（対戦）。作戦では止血のみ（50%まで回復）。' },
  frame: { name: '壁用の爆破薬（フレームチャージ）', kind: 'wallcharge', max: 1, place: 4.0, desc: '対戦の攻撃側だけ。補強した壁にも大きな穴を開ける。' },
  claymore: { name: '扉の罠（手榴弾とワイヤー）', kind: 'trap', max: 2, place: 3.0, desc: '対戦の守る側だけ。扉に仕掛け、開けた人を吹き飛ばす。ミラーで見つけられ、マルチツールで外せる。' },
  dshield: { name: '置ける盾', kind: 'deploy', dep: 'shield', max: 1, place: 1.4, desc: '対戦の守る側。腰の高さ（1m）の鋼の盾を前に立てる。弾を止め、のぞき窓からは見えて撃てる。乗り越えられる。爆発で壊れる。守る側は「調べる」で拾い直せる。' },
  wire: { name: '有刺鉄線', kind: 'deploy', dep: 'wire', max: 2, place: 1.2, desc: '対戦の守る側。前の床に鉄条網（幅1.6m）を張る。上を通る人は遅くなり、音が出る（敵にも味方にも）。近接2回か爆発で壊れる。' },
};
// 長い戦術装備（背中に1つ）
export const LONG = {
  none: { name: 'なし' },
  shield: { name: '防弾盾', desc: '前からの弾を止める（7.62mmの徹甲弾は抜ける）。構えている間は拳銃だけ。足が遅くなる。', how: '副武器に持ち替えると構える', move: 0.82 },
  ram: { name: '破城槌', desc: '鍵のかかった扉も1回で開ける。すぐ後ろの人を怯ませる。使う人は向こう側にさらされる。', how: '装備の切り替えで構え、扉を見て射撃', move: 0.95, draw: 0.8 },
  breacher: { name: 'ブリーチングショットガン', desc: '扉の錠を撃って開ける。離れて使えば扉の罠も無効にできる。', how: '装備の切り替えで構え、扉を見て射撃', move: 0.97, draw: 0.6 },
  wand: { name: 'オプティワンド', desc: '曲がるカメラ。扉の下や角の先をのぞいて、人と罠を見つける。', how: '装備の切り替えで構え、射撃でのぞく（扉を見ていれば扉の下から）', move: 1.0, draw: 0.45 },
  m320: { name: 'M320 グレネードランチャー', desc: '閃光弾・スティンガー弾・CSガス弾を遠くへ撃ち込む。当たった所で作動する。', how: '装備の切り替えで構え、射撃で撃つ。射撃モードで弾を替える', move: 0.96, draw: 0.7, reload: 2.6, rounds: { flash: 3, stinger: 3, cs: 2 } },
  // 大規模戦の工兵の RPG-7: 込めた1発と予備2発の 3 発。
  //  肩から撃ち、人か物に当たった所で爆発する。込めるのに 4.2 秒（推測）
  rpg: { name: 'RPG-7', desc: 'HEAT 弾頭のロケットを肩から撃つ。当たった所で爆発し、まわりの人を倒し、薄い壁や床に穴を開ける。遠いほど落ちる。', how: '装備のボタンで構え、射撃で撃つ', move: 0.93, draw: 0.9, reload: 4.2, rockets: 3, war: true },
};
// 手に持って使う特殊装備（4番目の持ち物）。盾は副武器と一緒に構える
export const HAND_LONG = { m320: 1, wand: 1, ram: 1, breacher: 1, rpg: 1 };
// 防弾盾: 板の大きさ（m）と防護（防護4: 7.62×51mmの徹甲弾以外を止める）
export const SHIELD = { hw: 0.28, hh: 0.46, prot: 4 };
// いつも持っている物
export const ALWAYS = ['cuffs', 'multitool', 'mirror', 'chem', 'lockpick'];
export const ALWAYS_NAME = { cuffs: '結束バンド（手錠）', multitool: 'マルチツール', mirror: 'ミラーガン', chem: 'ケミライト', lockpick: 'ピッキングの道具' };
