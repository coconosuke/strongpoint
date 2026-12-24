// 銃のデータ（実銃の諸元＋ゲームの扱い）。資料室はここから作る。
// rpm: 発射速度（毎分）、vel: 銃口の弾の速さ m/s、kg: 重さ、mag: 装弾数、spare: 予備の弾倉の数
// ads/draw: 構える・持ち替えの時間（秒）、move: 移動の速さの倍率
// rc: 反動（度）{ v: 縦, h: 横のばらつき, bias: 横の癖（+で右）, first: 初弾の跳ねの倍率, ctrl: 戻る速さ（度/秒）, kick: 見た目の跳ね }
// sp: 散らばり（度）{ hip, ads, move: 全速で足される分 }
// rl: リロード（秒）{ tac: 弾倉を残す, fast: 捨てる, empty: 空のときに足す, shell: 散弾1発, start: 込め始め }
// pvp: { dmg, fall: [減衰が始まる距離, 終わる距離, 最低の倍率], pellets }
// 見た目: model（形の種類）
export const CAL = {
  '556': { name: '5.56x45mm NATO' }, '545': { name: '5.45x39mm' }, '762x39': { name: '7.62x39mm' }, '762x51': { name: '7.62x51mm NATO' },
  '9mm': { name: '9x19mm' }, '9x18': { name: '9x18mm マカロフ' }, '45': { name: '.45 ACP' }, '357': { name: '.357 マグナム' }, '46': { name: '4.6x30mm' }, '57': { name: '5.7x28mm' },
  '12g': { name: '12番ゲージ' }, 'bean': { name: '12番 ビーンバッグ' }, 'pepper': { name: '.68口径 OC ボール' }, 'taser': { name: '電撃銃のカートリッジ' },
  '50ae': { name: '.50 AE' }, '32': { name: '.32 ACP' },
};

// 弾（PvE）。dmg は胴への1発。limb: 手足の倍率、pen: 貫通力、apen: 防具の貫通（防護の段階）
export const AMMO = {
  '556': { ap: { dmg: 76.6, limb: 0.3, head: 6, pen: 700, apen: 4 }, jhp: { dmg: 82.8, limb: 0.7, head: 6, pen: 175, apen: 2 } },
  '545': { ap: { dmg: 75.0, limb: 0.3, head: 6, pen: 650, apen: 4 }, jhp: { dmg: 81.0, limb: 0.7, head: 6, pen: 170, apen: 2 } },
  '762x39': { ap: { dmg: 84.4, limb: 0.32, head: 6, pen: 650, apen: 4 }, jhp: { dmg: 90.6, limb: 0.72, head: 6, pen: 300, apen: 2 } },
  '762x51': { ap: { dmg: 100, limb: 0.35, head: 6, pen: 1250, apen: 5 }, jhp: { dmg: 112.5, limb: 0.75, head: 6, pen: 600, apen: 3 } },
  '9mm': { ap: { dmg: 43.75, limb: 0.3, head: 6, pen: 250, apen: 2 }, jhp: { dmg: 50, limb: 0.7, head: 6, pen: 100, apen: 0 } },
  '9x18': { ap: { dmg: 40, limb: 0.3, head: 6, pen: 200, apen: 1 }, jhp: { dmg: 46, limb: 0.7, head: 6, pen: 90, apen: 0 } },
  '45': { ap: { dmg: 56.25, limb: 0.3, head: 6, pen: 300, apen: 2 }, jhp: { dmg: 62.5, limb: 0.7, head: 6, pen: 110, apen: 0 } },
  '357': { ap: { dmg: 100, limb: 0.35, head: 6, pen: 400, apen: 3 }, jhp: { dmg: 109.4, limb: 0.75, head: 6, pen: 150, apen: 1 } },
  '46': { ap: { dmg: 43.75, limb: 0.3, head: 6, pen: 350, apen: 4 }, jhp: { dmg: 48, limb: 0.7, head: 6, pen: 140, apen: 1 } },
  '57': { ap: { dmg: 43.75, limb: 0.3, head: 6, pen: 250, apen: 3 }, jhp: { dmg: 48, limb: 0.7, head: 6, pen: 120, apen: 1 } },
  '12g': { buck: { dmg: 25, limb: 0.6, head: 3, pen: 150, apen: 1, pellets: 8, spread: 3.2 }, slug: { dmg: 156, limb: 0.6, head: 4, pen: 750, apen: 3 } },
  'saw': { buck: { dmg: 18.75, limb: 0.6, head: 3, pen: 68, apen: 0, pellets: 8, spread: 5.5 } },
  '50ae': { ap: { dmg: 112, limb: 0.4, head: 6, pen: 520, apen: 3 }, jhp: { dmg: 125, limb: 0.8, head: 6, pen: 200, apen: 1 } },
  // 12.7mm（銃座の機関銃 M2 など。12-04）: 車も傷める
  '50bmg': { ap: { dmg: 160, limb: 0.4, head: 6, pen: 2600, apen: 6 } },
  // 装甲車の機関砲（榴弾。当たると爆発するので、この値は使わない）
  '25mm': { ap: { dmg: 200, limb: 0.5, head: 6, pen: 4000, apen: 8 } }, '30mm': { ap: { dmg: 220, limb: 0.5, head: 6, pen: 4200, apen: 8 } },
  '32': { ap: { dmg: 33, limb: 0.3, head: 6, pen: 160, apen: 1 }, jhp: { dmg: 38, limb: 0.7, head: 6, pen: 70, apen: 0 } },
  'bean': { bean: { dmg: 6, limb: 1, head: 4, pen: 0, apen: 0, less: { stun: 1.6, morale: 0.42 } } },
  'pepper': { pepper: { dmg: 1, limb: 1, head: 1, pen: 0, apen: 0, less: { stun: 0.35, morale: 0.12, gas: 1 } } },
  'taser': { taser: { dmg: 0, limb: 1, head: 1, pen: 0, apen: 0, less: { tase: 4.5, morale: 1 } } },
};

const W = (o) => o;
export const WEAPONS = {
  // ---------- 乗り物の銃座（12-04）。持ち物の銃の一覧には出さない（mount） ----------
  m2hb: W({ name: 'M2', cat: 'mg', side: 'swat', mount: true, cal: '50bmg', ammo: ['ap'], mag: 100, spare: 0, chamber: false, modes: ['auto'], rpm: 550, vel: 890, kg: 38, len: 1.65,
    ads: 0.3, draw: 1.0, move: 0.5, rc: { v: 0.4, h: 0.3, bias: 0, first: 1, ctrl: 9, kick: 1 }, sp: { hip: 0.3, ads: 0.3, move: 1 }, rl: { tac: 6, fast: 6, empty: 0.6 }, snd: 'r762' }),
  m242: W({ name: 'M242', cat: 'mg', side: 'swat', mount: true, cal: '25mm', ammo: ['ap'], mag: 150, spare: 0, chamber: false, modes: ['auto'], rpm: 200, vel: 1100, kg: 119, len: 2.7,
    ads: 0.3, draw: 1.0, move: 0.5, rc: { v: 0.4, h: 0.3, bias: 0, first: 1, ctrl: 9, kick: 1 }, sp: { hip: 0.12, ads: 0.12, move: 1 }, rl: { tac: 6, fast: 6, empty: 0.6 }, snd: 'r762' }),
  kpb30: W({ name: '30mm', cat: 'mg', side: 'sus', mount: true, cal: '30mm', ammo: ['ap'], mag: 150, spare: 0, chamber: false, modes: ['auto'], rpm: 300, vel: 970, kg: 115, len: 3.0,
    ads: 0.3, draw: 1.0, move: 0.5, rc: { v: 0.4, h: 0.3, bias: 0, first: 1, ctrl: 9, kick: 1 }, sp: { hip: 0.15, ads: 0.15, move: 1 }, rl: { tac: 6, fast: 6, empty: 0.6 }, snd: 'r762' }),
  m68: W({ name: '105mm', cat: 'mg', side: 'swat', mount: true, cal: '50bmg', ammo: ['ap'], mag: 1, spare: 0, chamber: false, modes: ['semi'], rpm: 12, vel: 1500, kg: 1000, len: 5.2,
    ads: 0.3, draw: 1.0, move: 0.5, rc: { v: 0.4, h: 0.3, bias: 0, first: 1, ctrl: 9, kick: 1 }, sp: { hip: 0.05, ads: 0.05, move: 1 }, rl: { tac: 5, fast: 5, empty: 0.6 }, snd: 'r762' }),
  t125: W({ name: '125mm', cat: 'mg', side: 'sus', mount: true, cal: '50bmg', ammo: ['ap'], mag: 1, spare: 0, chamber: false, modes: ['semi'], rpm: 12, vel: 1700, kg: 2400, len: 6,
    ads: 0.3, draw: 1.0, move: 0.5, rc: { v: 0.4, h: 0.3, bias: 0, first: 1, ctrl: 9, kick: 1 }, sp: { hip: 0.05, ads: 0.05, move: 1 }, rl: { tac: 5, fast: 5, empty: 0.6 }, snd: 'r762' }),
  kord: W({ name: 'HMG-127', cat: 'mg', side: 'sus', mount: true, cal: '50bmg', ammo: ['ap'], mag: 150, spare: 0, chamber: false, modes: ['auto'], rpm: 650, vel: 860, kg: 25, len: 1.62,
    ads: 0.3, draw: 1.0, move: 0.5, rc: { v: 0.4, h: 0.3, bias: 0, first: 1, ctrl: 9, kick: 1 }, sp: { hip: 0.34, ads: 0.34, move: 1 }, rl: { tac: 6, fast: 6, empty: 0.6 }, snd: 'r762' }),
  // ---------- SWAT: 小銃 ----------
  mk18: W({ name: 'Mk18 Mod 0', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 850, vel: 680, kg: 2.9, len: 0.76,
    ads: 0.28, draw: 0.55, move: 0.95, rc: { v: 0.78, h: 0.42, bias: 0.08, first: 1.5, ctrl: 9, kick: 1 }, sp: { hip: 2.4, ads: 0.1, move: 1.8 }, rl: { tac: 2.5, fast: 1.9, empty: 0.45 },
    pvp: { dmg: 39, fall: [22, 38, 0.7] }, model: 'ar15', mdl: { barrel: 0.26, rail: 'long', stock: 'crane' }, snd: 'r556',
    desc: 'M4A1 を短銃身（10.3 インチ）にしたカービン。特殊部隊や多くの SWAT が使う型。軽くて扱いやすく、5.56mm で防弾ベストにも強い。' }),
  hk416: W({ name: 'PC-5', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'burst', 'semi'], rpm: 850, vel: 700, kg: 3.3, len: 0.8,
    ads: 0.3, draw: 0.6, move: 0.94, rc: { v: 0.72, h: 0.38, bias: -0.05, first: 1.4, ctrl: 10, kick: 1 }, sp: { hip: 2.4, ads: 0.09, move: 1.8 }, rl: { tac: 2.6, fast: 2.0, empty: 0.45 },
    pvp: { dmg: 41, fall: [22, 38, 0.7] }, model: 'ar15', mdl: { barrel: 0.28, rail: 'hk', stock: 'hk' }, snd: 'r556',
    desc: 'ガス・ピストン式の 5.56mm カービン（14.5 インチ）。汚れに強く、反動が素直。' }),
  g36c: W({ name: 'LC-9', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 750, vel: 660, kg: 2.8, len: 0.72,
    ads: 0.27, draw: 0.5, move: 0.96, rc: { v: 0.7, h: 0.48, bias: 0.12, first: 1.6, ctrl: 9, kick: 1 }, sp: { hip: 2.3, ads: 0.12, move: 1.7 }, rl: { tac: 2.7, fast: 2.1, empty: 0.5 },
    pvp: { dmg: 37, fall: [20, 35, 0.68] }, model: 'g36', mdl: {}, snd: 'r556',
    desc: '樹脂の機関部の短いカービン（9 インチ）。軽く、発射速度がおだやかで制御しやすい。' }),
  scarl: W({ name: 'MR-5 CQC', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 625, vel: 650, kg: 3.3, len: 0.8,
    ads: 0.31, draw: 0.6, move: 0.94, rc: { v: 0.82, h: 0.36, bias: 0.03, first: 1.35, ctrl: 10, kick: 1 }, sp: { hip: 2.4, ads: 0.09, move: 1.8 }, rl: { tac: 2.6, fast: 2.0, empty: 0.4 },
    pvp: { dmg: 44, fall: [24, 40, 0.72] }, model: 'scar', mdl: {}, snd: 'r556',
    desc: '特殊部隊向けの 5.56mm 小銃の短銃身型。発射速度は遅めで 1 発が重い。' }),
  sa58: W({ name: 'BR-11', cat: 'rifle', side: 'swat', cal: '762x51', ammo: ['ap', 'jhp'], mag: 20, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 650, vel: 740, kg: 3.9, len: 0.83,
    ads: 0.36, draw: 0.7, move: 0.91, rc: { v: 1.35, h: 0.6, bias: 0.15, first: 1.3, ctrl: 8, kick: 1.35 }, sp: { hip: 2.8, ads: 0.1, move: 2.0 }, rl: { tac: 2.8, fast: 2.2, empty: 0.5 },
    pvp: { dmg: 52, fall: [28, 45, 0.75] }, model: 'fal', mdl: {}, snd: 'r762',
    desc: '7.62mm NATO の短い戦闘小銃（11 インチ）。壁も防具も抜く威力。反動は大きい。' }),
  m4a1: W({ name: 'M4A1', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'burst', 'semi'], rpm: 800, vel: 700, kg: 3.1, len: 0.84, drum: 60,
    ads: 0.31, draw: 0.58, move: 0.945, rc: { v: 0.74, h: 0.4, bias: 0.06, first: 1.45, ctrl: 9.5, kick: 1 }, sp: { hip: 2.5, ads: 0.08, move: 1.85 }, rl: { tac: 2.5, fast: 1.9, empty: 0.45 },
    pvp: { dmg: 41, fall: [25, 42, 0.72] }, model: 'ar15', mdl: { barrel: 0.37, rail: 'long', stock: 'crane' }, snd: 'r556',
    desc: '軍の標準のカービン（14.5 インチ）。Mk18 より銃身が長く、弾が速いぶん遠くまで威力が落ちにくい。少し長く、構えるのは遅め。' }),
  mcx: W({ name: 'VR-9 SBR', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 850, vel: 650, kg: 2.9, len: 0.72, fold: true,
    ads: 0.27, draw: 0.5, move: 0.955, rc: { v: 0.76, h: 0.44, bias: 0.05, first: 1.5, ctrl: 9.5, kick: 1 }, sp: { hip: 2.3, ads: 0.1, move: 1.75 }, rl: { tac: 2.4, fast: 1.85, empty: 0.4 },
    pvp: { dmg: 38, fall: [20, 36, 0.68] }, model: 'ar15', mdl: { barrel: 0.24, rail: 'mcx', stock: 'mcx' }, snd: 'r556',
    desc: 'ピストン式の短銃身ライフル。銃床を折りたためて、室内で取り回しやすい。軽くて構えが速い。' }),
  aug: W({ name: 'BP-3', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 680, vel: 900, kg: 3.6, len: 0.79,
    ads: 0.31, draw: 0.6, move: 0.945, rc: { v: 0.66, h: 0.34, bias: 0.02, first: 1.4, ctrl: 10, kick: 0.95 }, sp: { hip: 2.4, ads: 0.08, move: 1.8 }, rl: { tac: 2.8, fast: 2.2, empty: 0.5 },
    pvp: { dmg: 40, fall: [26, 44, 0.72] }, model: 'aug', mdl: {}, snd: 'r556',
    desc: '弾倉が握りより後ろのブルパップ。全長が短いのに銃身は長い。反動は素直だが、弾倉を替えるのに手間がかかる。' }),
  tavor: W({ name: 'BX-5', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 850, vel: 820, kg: 3.2, len: 0.69,
    ads: 0.29, draw: 0.55, move: 0.95, rc: { v: 0.72, h: 0.42, bias: -0.04, first: 1.45, ctrl: 9.5, kick: 1 }, sp: { hip: 2.3, ads: 0.09, move: 1.75 }, rl: { tac: 2.7, fast: 2.1, empty: 0.5 },
    pvp: { dmg: 39, fall: [22, 40, 0.7] }, model: 'tavor', mdl: {}, snd: 'r556',
    desc: '短く扱いやすいブルパップ。発射速度が速く、室内の戦いに向く。' }),
  scarh: W({ name: 'MR-7 CQC', cat: 'rifle', side: 'swat', cal: '762x51', ammo: ['ap', 'jhp'], mag: 20, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 600, vel: 750, kg: 3.6, len: 0.84,
    ads: 0.34, draw: 0.66, move: 0.92, rc: { v: 1.25, h: 0.55, bias: 0.1, first: 1.3, ctrl: 8.5, kick: 1.3 }, sp: { hip: 2.7, ads: 0.08, move: 2.0 }, rl: { tac: 2.7, fast: 2.1, empty: 0.45 },
    pvp: { dmg: 54, fall: [28, 46, 0.76] }, model: 'scar', mdl: { heavy: true }, snd: 'r762',
    desc: '7.62mm NATO の小銃の短銃身型。1 発が重く、壁の向こうの相手にも届く。反動は大きく、弾倉は 20 発。' }),
  hk417: W({ name: 'PM-16', cat: 'rifle', side: 'swat', cal: '762x51', ammo: ['ap', 'jhp'], mag: 20, spare: 5, chamber: true, modes: ['semi'], rpm: 600, vel: 1000, kg: 4.4, len: 0.97,
    ads: 0.38, draw: 0.75, move: 0.9, rc: { v: 1.4, h: 0.5, bias: 0.08, first: 1.2, ctrl: 8, kick: 1.4 }, sp: { hip: 3.0, ads: 0.05, move: 2.2 }, rl: { tac: 2.9, fast: 2.3, empty: 0.5 },
    pvp: { dmg: 62, fall: [35, 55, 0.82] }, model: 'ar15', mdl: { barrel: 0.42, rail: 'hk', stock: 'hk', mag762: true }, snd: 'r762',
    desc: '7.62mm NATO の選抜射手の小銃（16 インチ）。遠くまでとてもよく当たる。重く長いので、室内では振り回しにくい。' }),
  // ---------- SWAT: 狙撃銃（11-12 追加。ボルトアクション: 1発ごとに手でボルトを引いて次の弾を込める） ----------
  // bolt: ボルトを操作する時間（秒）。この間は撃てない（ポンプと同じ扱い。見た目と音はボルト）。sway: 構えたときの照準の揺れ（度。立ち）
  // tdmBoth: 攻守のモード（爆弾・殲滅戦）では SWAT 側だけの銃。両チームが同じ条件で戦う TDM では、両方のチームが使える（11-12 17:50 の要望）
  at308: W({ name: 'PR-308', cat: 'sniper', side: 'swat', tdmBoth: true, cal: '762x51', ammo: ['ap', 'jhp'], mag: 10, spare: 4, chamber: true, bolt: true, pump: 0.95, modes: ['semi'], rpm: 60, vel: 1100, kg: 6.4, len: 1.13,
    ads: 0.5, draw: 0.85, move: 0.88, sway: 0.2, rc: { v: 3.0, h: 0.45, bias: 0.05, first: 1, ctrl: 7, kick: 2.2 }, sp: { hip: 6.0, ads: 0.012, move: 3.0 }, rl: { tac: 3.1, fast: 2.5, empty: 0.6 },
    pvp: { dmg: 115, fall: [70, 110, 0.9] }, model: 'bolt', mdl: {}, snd: 'r308',
    desc: '7.62mm NATO のボルトアクション狙撃銃（10 発の箱弾倉）。1 発ごとに手でボルトを引く。遠くまで正確に届く。' }),
  // ---------- SWAT: 短機関銃 ----------
  mp5: W({ name: 'RS-9', cat: 'smg', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 800, vel: 400, kg: 2.5, len: 0.68,
    ads: 0.23, draw: 0.45, move: 0.98, rc: { v: 0.42, h: 0.3, bias: 0.04, first: 1.3, ctrl: 12, kick: 0.75 }, sp: { hip: 2.0, ads: 0.14, move: 1.5 }, rl: { tac: 2.6, fast: 2.2, empty: 0.55 },
    pvp: { dmg: 27, fall: [14, 26, 0.6] }, model: 'mp5', mdl: { sd: false }, snd: 'p9',
    desc: 'ローラー遅延式の 9mm 短機関銃。閉鎖ボルトで命中精度が高い。' }),
  mp5sd: W({ name: 'RS-9S', cat: 'smg', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 700, vel: 285, kg: 3.0, len: 0.78,
    ads: 0.25, draw: 0.5, move: 0.97, rc: { v: 0.36, h: 0.26, bias: 0.02, first: 1.2, ctrl: 12, kick: 0.65 }, sp: { hip: 2.1, ads: 0.15, move: 1.5 }, rl: { tac: 2.6, fast: 2.2, empty: 0.55 },
    pvp: { dmg: 25, fall: [12, 24, 0.6] }, model: 'mp5', mdl: { sd: true }, snd: 'sup9', integral: 'supp',
    desc: '消音器が一体になった RS-9。銃声が小さく、気づかれずに近づく作戦に向く。弾が遅く、威力はやや落ちる。' }),
  ump45: W({ name: 'PS-45', cat: 'smg', side: 'swat', cal: '45', ammo: ['ap', 'jhp'], mag: 25, spare: 6, chamber: false, modes: ['auto', 'semi'], rpm: 600, vel: 375, kg: 2.3, len: 0.69,
    ads: 0.24, draw: 0.45, move: 0.98, rc: { v: 0.55, h: 0.34, bias: -0.06, first: 1.35, ctrl: 11, kick: 0.85 }, sp: { hip: 2.2, ads: 0.16, move: 1.5 }, rl: { tac: 2.5, fast: 2.0, empty: 0.5 },
    pvp: { dmg: 38, fall: [14, 26, 0.6] }, model: 'ump', mdl: {}, snd: 'p45',
    desc: '.45 ACP の樹脂製の短機関銃。重い弾で、発射速度は遅い。' }),
  mpx: W({ name: 'GP-9', cat: 'smg', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 850, vel: 400, kg: 2.7, len: 0.67,
    ads: 0.24, draw: 0.45, move: 0.97, rc: { v: 0.44, h: 0.32, bias: 0.05, first: 1.3, ctrl: 12, kick: 0.75 }, sp: { hip: 2.0, ads: 0.13, move: 1.5 }, rl: { tac: 2.3, fast: 1.8, empty: 0.4 },
    pvp: { dmg: 29, fall: [14, 26, 0.6] }, model: 'mpx', mdl: {}, snd: 'p9',
    desc: 'ガスピストン式の 9mm 短機関銃。小銃に近い操作で、反動が軽く速い。' }),
  mp7: W({ name: 'PD-46', cat: 'smg', side: 'swat', cal: '46', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 950, vel: 350, kg: 1.9, len: 0.64,
    ads: 0.21, draw: 0.4, move: 0.99, rc: { v: 0.4, h: 0.36, bias: 0.06, first: 1.35, ctrl: 13, kick: 0.7 }, sp: { hip: 2.1, ads: 0.15, move: 1.4 }, rl: { tac: 2.2, fast: 1.7, empty: 0.4 },
    pvp: { dmg: 31, fall: [16, 28, 0.62] }, model: 'mp7', mdl: {}, snd: 'p46',
    desc: '4.6mm の小さく速い弾で、短機関銃なのに防弾ベストを抜く。とても軽く、発射速度が速い。' }),
  vector: W({ name: 'DR-45', cat: 'smg', side: 'swat', cal: '45', ammo: ['ap', 'jhp'], mag: 25, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 1100, vel: 400, kg: 2.7, len: 0.62, fold: true,
    ads: 0.24, draw: 0.45, move: 0.975, rc: { v: 0.34, h: 0.3, bias: 0.02, first: 1.2, ctrl: 13, kick: 0.6 }, sp: { hip: 2.1, ads: 0.15, move: 1.5 }, rl: { tac: 2.4, fast: 1.9, empty: 0.5 },
    pvp: { dmg: 30, fall: [12, 24, 0.58] }, model: 'vector', mdl: {}, snd: 'p45',
    desc: 'ボルトを下へ逃がす仕組みで、.45 ACP なのに縦の反動がとても小さい。毎分 1100 発で弾はすぐ尽きる。' }),
  mp5k: W({ name: 'RS-9K PDW', cat: 'smg', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 900, vel: 375, kg: 2.2, len: 0.6, fold: true,
    ads: 0.21, draw: 0.38, move: 0.99, rc: { v: 0.5, h: 0.38, bias: 0.05, first: 1.35, ctrl: 12, kick: 0.8 }, sp: { hip: 2.0, ads: 0.17, move: 1.4 }, rl: { tac: 2.5, fast: 2.1, empty: 0.55 },
    pvp: { dmg: 26, fall: [12, 22, 0.58] }, model: 'mp5', mdl: { k: true }, snd: 'p9',
    desc: 'RS-9 を極端に短くし、折りたたみの銃床を付けた型。とても軽く速いが、反動は暴れる。' }),
  mp9: W({ name: 'CP-9', cat: 'smg', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'semi'], rpm: 950, vel: 390, kg: 1.4, len: 0.52, fold: true,
    ads: 0.2, draw: 0.36, move: 0.99, rc: { v: 0.52, h: 0.42, bias: 0.06, first: 1.35, ctrl: 12, kick: 0.75 }, sp: { hip: 2.0, ads: 0.17, move: 1.4 }, rl: { tac: 2.2, fast: 1.7, empty: 0.4 },
    pvp: { dmg: 26, fall: [12, 22, 0.58] }, model: 'mp9', mdl: {}, snd: 'p9',
    desc: '拳銃ほどの大きさの短機関銃。前の握りと折りたたみの銃床で、狭い所で振り回しやすい。' }),
  evo3: W({ name: 'FX-9', cat: 'smg', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 30, spare: 6, chamber: true, modes: ['auto', 'burst', 'semi'], rpm: 1150, vel: 370, kg: 2.8, len: 0.67, fold: true,
    ads: 0.23, draw: 0.42, move: 0.98, rc: { v: 0.46, h: 0.4, bias: 0.08, first: 1.3, ctrl: 12, kick: 0.75 }, sp: { hip: 2.1, ads: 0.15, move: 1.5 }, rl: { tac: 2.4, fast: 1.9, empty: 0.45 },
    pvp: { dmg: 25, fall: [14, 26, 0.6] }, model: 'evo', mdl: {}, snd: 'p9',
    desc: '樹脂の機関部で軽く、とても速く撃てる 9mm 短機関銃。近い距離の制圧に強い。' }),
  // ---------- SWAT: 散弾銃・非致死 ----------
  m4super: W({ name: 'M1014', cat: 'shotgun', side: 'swat', cal: '12g', ammo: ['buck', 'slug'], mag: 7, spare: 24, chamber: true, tube: true, modes: ['semi'], rpm: 300, vel: 400, kg: 3.8, len: 0.89,
    ads: 0.32, draw: 0.6, move: 0.93, rc: { v: 3.2, h: 0.9, bias: 0.1, first: 1, ctrl: 9, kick: 2.2 }, sp: { hip: 3.0, ads: 0.6, move: 1.0 }, rl: { tac: 0, fast: 0, empty: 0.4, shell: 0.45, start: 0.35 },
    pvp: { dmg: 17, pellets: 8, fall: [6, 14, 0.3] }, model: 'm4super', mdl: {}, snd: 'sg',
    desc: 'ガス圧作動の半自動散弾銃。速く撃てるが、1 発ずつ込める。' }),
  r870: W({ name: 'PA-12 CQB', cat: 'shotgun', side: 'swat', cal: '12g', ammo: ['buck', 'slug'], mag: 6, spare: 24, chamber: true, tube: true, pump: 0.5, modes: ['semi'], rpm: 75, vel: 400, kg: 3.4, len: 0.8,
    ads: 0.3, draw: 0.55, move: 0.94, rc: { v: 3.6, h: 1.0, bias: 0.1, first: 1, ctrl: 8, kick: 2.4 }, sp: { hip: 3.0, ads: 0.6, move: 1.0 }, rl: { tac: 0, fast: 0, empty: 0.5, shell: 0.5, start: 0.35 },
    pvp: { dmg: 19, pellets: 8, fall: [6, 14, 0.3] }, model: 'r870', mdl: {}, snd: 'sg',
    desc: 'ポンプ式の散弾銃。1 発ごとに前の握りを引いて送る。もっとも普及した警察の散弾銃の型。' }),
  ksg: W({ name: 'TB-12', cat: 'shotgun', side: 'swat', cal: '12g', ammo: ['buck', 'slug'], mag: 14, spare: 24, chamber: true, tube: true, pump: 0.5, modes: ['semi'], rpm: 75, vel: 400, kg: 3.1, len: 0.66,
    ads: 0.3, draw: 0.55, move: 0.95, rc: { v: 3.6, h: 1.0, bias: 0.1, first: 1, ctrl: 8, kick: 2.4 }, sp: { hip: 3.0, ads: 0.6, move: 1.0 }, rl: { tac: 0, fast: 0, empty: 0.5, shell: 0.52, start: 0.35 },
    pvp: { dmg: 18, pellets: 8, fall: [6, 14, 0.3] }, model: 'ksg', mdl: {}, snd: 'sg',
    desc: 'ブルパップのポンプ式。筒の弾倉が 2 本あり、14 発入る。短く、廊下や部屋で振り回しやすい。' }),
  saiga: W({ name: 'AS-12', cat: 'shotgun', side: 'both', cal: '12g', ammo: ['buck', 'slug'], mag: 8, spare: 5, chamber: true, modes: ['semi'], rpm: 300, vel: 400, kg: 3.6, len: 0.9, drum: 20,
    ads: 0.33, draw: 0.6, move: 0.93, rc: { v: 3.0, h: 0.9, bias: 0.12, first: 1, ctrl: 9, kick: 2.1 }, sp: { hip: 3.0, ads: 0.6, move: 1.0 }, rl: { tac: 2.8, fast: 2.2, empty: 0.6 },
    pvp: { dmg: 16, pellets: 8, fall: [6, 14, 0.3] }, model: 'ak', mdl: { saiga: true }, snd: 'sg',
    desc: '小銃の仕組みの半自動散弾銃。箱の弾倉で替えるのが速く、続けて撃てる。' }),
  spas12: W({ name: 'DS-12', cat: 'shotgun', side: 'both', cal: '12g', ammo: ['buck', 'slug'], mag: 8, spare: 24, chamber: true, tube: true, pump: 0.5, modes: ['semi'], rpm: 75, vel: 400, kg: 4.4, len: 1.04,
    ads: 0.34, draw: 0.62, move: 0.92, rc: { v: 3.3, h: 0.9, bias: 0.1, first: 1, ctrl: 8.5, kick: 2.3 }, sp: { hip: 3.0, ads: 0.55, move: 1.0 }, rl: { tac: 0, fast: 0, empty: 0.5, shell: 0.5, start: 0.35 },
    pvp: { dmg: 19, pellets: 8, fall: [6, 15, 0.32] }, model: 'r870', mdl: { spas: true, black: true }, snd: 'sg',
    desc: '重くがっしりしたポンプ式。銃身に穴の開いた放熱の覆い。8 発。' }),
  bean: W({ name: 'PA-12L', cat: 'less', side: 'swat', cal: 'bean', ammo: ['bean'], mag: 6, spare: 18, chamber: true, tube: true, pump: 0.5, modes: ['semi'], rpm: 75, vel: 90, kg: 3.4, len: 0.8, less: true,
    ads: 0.3, draw: 0.55, move: 0.94, rc: { v: 2.4, h: 0.6, bias: 0, first: 1, ctrl: 8, kick: 1.8 }, sp: { hip: 2.6, ads: 0.4, move: 1.0 }, rl: { tac: 0, fast: 0, empty: 0.5, shell: 0.5, start: 0.35 },
    pvp: null, model: 'r870', mdl: { orange: true }, snd: 'bean',
    desc: '布の袋に詰めた鉛の粒を撃つ非致死の散弾銃（オレンジ色の部品）。相手を倒して投降させやすくする。至近距離の頭は命にかかわる。' }),
  pepperball: W({ name: 'OC-68', cat: 'less', side: 'swat', cal: 'pepper', ammo: ['pepper'], mag: 15, spare: 4, chamber: false, modes: ['semi', 'auto'], rpm: 600, vel: 110, kg: 2.2, len: 0.7, less: true,
    ads: 0.24, draw: 0.45, move: 0.97, rc: { v: 0.25, h: 0.25, bias: 0, first: 1, ctrl: 14, kick: 0.4 }, sp: { hip: 2.4, ads: 0.5, move: 1.4 }, rl: { tac: 2.2, fast: 1.8, empty: 0 },
    pvp: null, model: 'pepper', mdl: {}, snd: 'air',
    desc: '刺激剤の粉を詰めた玉を撃つ。当たった所に粉が散り、相手の抵抗を弱める。' }),
  // ---------- SWAT: 拳銃 ----------
  g17: W({ name: 'PF-9', cat: 'pistol', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 17, spare: 4, chamber: true, modes: ['semi'], rpm: 600, vel: 375, kg: 0.9, len: 0.2,
    ads: 0.17, draw: 0.3, move: 1.0, rc: { v: 2.0, h: 0.6, bias: 0.05, first: 1, ctrl: 22, kick: 1.4 }, sp: { hip: 2.2, ads: 0.25, move: 1.2 }, rl: { tac: 1.6, fast: 1.25, empty: 0.3 },
    pvp: { dmg: 44, fall: [12, 22, 0.6] }, model: 'glock', mdl: {}, snd: 'h9',
    desc: '樹脂のフレームの 9mm 自動拳銃。世界中の警察で使われている型。17 発と装弾数が多い。' }),
  m45a1: W({ name: 'M45A1', cat: 'pistol', side: 'swat', cal: '45', ammo: ['ap', 'jhp'], mag: 7, spare: 5, chamber: true, modes: ['semi'], rpm: 480, vel: 250, kg: 1.1, len: 0.22,
    ads: 0.18, draw: 0.32, move: 1.0, rc: { v: 2.6, h: 0.65, bias: 0.05, first: 1, ctrl: 20, kick: 1.7 }, sp: { hip: 2.3, ads: 0.24, move: 1.2 }, rl: { tac: 1.7, fast: 1.3, empty: 0.3 },
    pvp: { dmg: 58, fall: [12, 22, 0.6] }, model: 'm1911', mdl: { rail: true, tan: true }, snd: 'h45',
    desc: '.45 ACP の自動拳銃を現代化した型。1 発が重いが、7 発と少ない。' }),
  usp: W({ name: 'TP-45', cat: 'pistol', side: 'swat', cal: '45', ammo: ['ap', 'jhp'], mag: 12, spare: 4, chamber: true, modes: ['semi'], rpm: 480, vel: 260, kg: 0.8, len: 0.2,
    ads: 0.18, draw: 0.31, move: 1.0, rc: { v: 2.4, h: 0.6, bias: 0.03, first: 1, ctrl: 21, kick: 1.6 }, sp: { hip: 2.2, ads: 0.25, move: 1.2 }, rl: { tac: 1.6, fast: 1.25, empty: 0.3 },
    pvp: { dmg: 52, fall: [12, 22, 0.6] }, model: 'usp', mdl: {}, snd: 'h45',
    desc: '.45 ACP で 12 発の拳銃。じょうぶで、警察や特殊部隊で長く使われている型。' }),
  fiveseven: W({ name: 'HP-57', cat: 'pistol', side: 'both', cal: '57', ammo: ['ap', 'jhp'], mag: 20, spare: 4, chamber: true, modes: ['semi'], rpm: 600, vel: 650, kg: 0.6, len: 0.21,
    ads: 0.16, draw: 0.28, move: 1.0, rc: { v: 1.6, h: 0.5, bias: 0.04, first: 1, ctrl: 24, kick: 1.1 }, sp: { hip: 2.1, ads: 0.22, move: 1.1 }, rl: { tac: 1.6, fast: 1.25, empty: 0.3 },
    pvp: { dmg: 42, fall: [14, 25, 0.62] }, model: 'fiveseven', mdl: {}, snd: 'h57',
    desc: '5.7mm の小さく速い弾の拳銃で、反動が軽い。20 発入る。' }),
  python: W({ name: 'RV-357', cat: 'pistol', side: 'both', cal: '357', ammo: ['ap', 'jhp'], mag: 6, spare: 4, chamber: false, revolver: true, modes: ['semi'], rpm: 250, vel: 440, kg: 1.2, len: 0.29,
    ads: 0.2, draw: 0.34, move: 1.0, rc: { v: 4.2, h: 0.9, bias: 0.1, first: 1, ctrl: 16, kick: 2.6 }, sp: { hip: 2.4, ads: 0.2, move: 1.3 }, rl: { tac: 3.0, fast: 3.0, empty: 0 },
    pvp: { dmg: 64, fall: [14, 26, 0.65] }, model: 'python', mdl: {}, snd: 'h357',
    desc: '.357 マグナムの回転式拳銃（6 発）。威力は大きいが、反動が強く再装填が遅い（スピードローダー）。' }),
  m17: W({ name: 'M17', cat: 'pistol', side: 'swat', cal: '9mm', ammo: ['ap', 'jhp'], mag: 17, spare: 4, chamber: true, modes: ['semi'], rpm: 600, vel: 370, kg: 0.83, len: 0.2,
    ads: 0.17, draw: 0.3, move: 1.0, rc: { v: 1.9, h: 0.6, bias: 0.04, first: 1, ctrl: 22, kick: 1.35 }, sp: { hip: 2.2, ads: 0.24, move: 1.2 }, rl: { tac: 1.6, fast: 1.25, empty: 0.3 },
    pvp: { dmg: 44, fall: [12, 22, 0.6] }, model: 'glock', mdl: { coyote: true }, snd: 'h9',
    desc: '軍の制式の 9mm 拳銃。コヨーテ色。素直で当てやすい。' }),
  g19: W({ name: 'PF-9C', cat: 'pistol', side: 'both', cal: '9mm', ammo: ['ap', 'jhp'], mag: 15, spare: 4, chamber: true, modes: ['semi'], rpm: 600, vel: 360, kg: 0.85, len: 0.19,
    ads: 0.16, draw: 0.28, move: 1.0, rc: { v: 2.1, h: 0.62, bias: 0.05, first: 1, ctrl: 22, kick: 1.45 }, sp: { hip: 2.2, ads: 0.26, move: 1.2 }, rl: { tac: 1.55, fast: 1.2, empty: 0.3 },
    pvp: { dmg: 43, fall: [12, 22, 0.6] }, model: 'glock', mdl: { short: true }, snd: 'h9',
    desc: 'PF-9 をひと回り小さくした型。隠して持ちやすく、抜くのが速い。' }),
  m92: W({ name: 'M9', cat: 'pistol', side: 'both', cal: '9mm', ammo: ['ap', 'jhp'], mag: 15, spare: 4, chamber: true, modes: ['semi'], rpm: 600, vel: 380, kg: 0.95, len: 0.22,
    ads: 0.17, draw: 0.31, move: 1.0, rc: { v: 1.8, h: 0.55, bias: 0.03, first: 1, ctrl: 23, kick: 1.3 }, sp: { hip: 2.2, ads: 0.23, move: 1.2 }, rl: { tac: 1.65, fast: 1.3, empty: 0.3 },
    pvp: { dmg: 43, fall: [12, 22, 0.6] }, model: 'm92', mdl: {}, snd: 'h9',
    desc: '上が開いたスライドの 9mm 拳銃。重みがあり反動がおだやか。長く軍の制式だった型。' }),
  deagle: W({ name: 'MP-50', cat: 'pistol', side: 'both', cal: '50ae', ammo: ['ap', 'jhp'], mag: 7, spare: 4, chamber: true, modes: ['semi'], rpm: 240, vel: 470, kg: 2.0, len: 0.27,
    ads: 0.22, draw: 0.4, move: 0.99, rc: { v: 5.0, h: 1.1, bias: 0.12, first: 1, ctrl: 14, kick: 3.0 }, sp: { hip: 2.6, ads: 0.22, move: 1.4 }, rl: { tac: 2.0, fast: 1.6, empty: 0.35 },
    pvp: { dmg: 78, fall: [14, 26, 0.65] }, model: 'deagle', mdl: {}, snd: 'h357',
    desc: '.50 AE の大きな自動拳銃。威力は小銃なみだが、反動がとても強く、7 発しか入らない。' }),
  taser: W({ name: 'ET-1', cat: 'less', side: 'swat', cal: 'taser', ammo: ['taser'], mag: 1, spare: 4, chamber: false, modes: ['semi'], rpm: 60, vel: 55, kg: 0.2, len: 0.2, less: true, range: 7.6,
    ads: 0.16, draw: 0.3, move: 1.0, rc: { v: 0.6, h: 0.1, bias: 0, first: 1, ctrl: 20, kick: 0.6 }, sp: { hip: 2.6, ads: 0.6, move: 1.0 }, rl: { tac: 2.0, fast: 2.0, empty: 0 },
    pvp: null, model: 'taser', mdl: {}, snd: 'taser',
    desc: '電極を撃ち出して筋肉を一時的に動けなくする。届くのは約 7.6m。当たった相手はたいてい投降する。' }),
  // ---------- 容疑者・犯人 ----------
  akm: W({ name: 'AKM', cat: 'rifle', side: 'sus', cal: '762x39', ammo: ['ap', 'jhp'], mag: 30, spare: 5, chamber: true, modes: ['auto', 'semi'], rpm: 600, vel: 750, kg: 3.3, len: 0.88,
    ads: 0.33, draw: 0.6, move: 0.93, rc: { v: 1.1, h: 0.62, bias: 0.18, first: 1.5, ctrl: 8, kick: 1.2 }, sp: { hip: 2.8, ads: 0.14, move: 2.0 }, rl: { tac: 2.7, fast: 2.1, empty: 0.6 },
    pvp: { dmg: 46, fall: [22, 38, 0.7] }, model: 'ak', mdl: { wood: true }, snd: 'r762',
    desc: '旧ソ連の改良型の小銃。どこでも手に入り、犯罪組織も使う。7.62x39mm で威力が大きい。' }),
  aks74u: W({ name: 'AKS-74U', cat: 'rifle', side: 'sus', cal: '545', ammo: ['ap', 'jhp'], mag: 30, spare: 5, chamber: true, modes: ['auto', 'semi'], rpm: 700, vel: 700, kg: 2.7, len: 0.73,
    ads: 0.29, draw: 0.5, move: 0.95, rc: { v: 0.82, h: 0.58, bias: 0.12, first: 1.5, ctrl: 9, kick: 1 }, sp: { hip: 2.6, ads: 0.16, move: 1.8 }, rl: { tac: 2.6, fast: 2.0, empty: 0.6 },
    pvp: { dmg: 38, fall: [18, 32, 0.66] }, model: 'ak', mdl: { short: true, fold: true }, snd: 'r545',
    desc: 'AK-74を極端に短くしたカービン。銃口の炎が大きく、反動は荒い。' }),
  g3: W({ name: 'G3A3', cat: 'rifle', side: 'sus', cal: '762x51', ammo: ['ap', 'jhp'], mag: 20, spare: 4, chamber: true, modes: ['auto', 'semi'], rpm: 550, vel: 900, kg: 4.4, len: 1.02,
    ads: 0.38, draw: 0.72, move: 0.9, rc: { v: 1.45, h: 0.62, bias: 0.1, first: 1.3, ctrl: 7, kick: 1.4 }, sp: { hip: 3.0, ads: 0.08, move: 2.2 }, rl: { tac: 2.9, fast: 2.3, empty: 0.6 },
    pvp: { dmg: 51, fall: [30, 50, 0.78] }, model: 'g3', mdl: {}, snd: 'r762',
    desc: 'ローラー遅延式の戦闘小銃。長く重いが、7.62mm NATO で遠くまでよく当たる。' }),
  sks: W({ name: 'SKS', cat: 'rifle', side: 'sus', cal: '762x39', ammo: ['ap', 'jhp'], mag: 10, spare: 5, chamber: true, modes: ['semi'], rpm: 400, vel: 735, kg: 3.9, len: 1.02,
    ads: 0.36, draw: 0.7, move: 0.92, rc: { v: 1.5, h: 0.45, bias: 0.06, first: 1.2, ctrl: 8, kick: 1.3 }, sp: { hip: 3.0, ads: 0.07, move: 2.2 }, rl: { tac: 2.8, fast: 2.6, empty: 0.4 },
    pvp: { dmg: 55, fall: [30, 50, 0.78] }, model: 'sks', mdl: {}, snd: 'r762',
    desc: 'ソ連の半自動の小銃。木の銃床で長く、10発を挿弾子で込める。安く出回っている。' }),
  mini14: W({ name: 'SR-556', cat: 'rifle', side: 'sus', cal: '556', ammo: ['ap', 'jhp'], mag: 20, spare: 5, chamber: true, modes: ['semi'], rpm: 500, vel: 910, kg: 3.0, len: 0.95,
    ads: 0.33, draw: 0.62, move: 0.93, rc: { v: 1.0, h: 0.4, bias: 0.05, first: 1.2, ctrl: 9, kick: 1.1 }, sp: { hip: 2.8, ads: 0.07, move: 2.0 }, rl: { tac: 2.6, fast: 2.0, empty: 0.45 },
    pvp: { dmg: 43, fall: [26, 44, 0.72] }, model: 'mini14', mdl: {}, snd: 'r556',
    desc: '木の銃床の狩猟用に見える半自動の小銃。5.56mm で 20 発。' }),
  vz58: W({ name: 'vz. 58', cat: 'rifle', side: 'sus', cal: '762x39', ammo: ['ap', 'jhp'], mag: 30, spare: 5, chamber: true, modes: ['auto', 'semi'], rpm: 800, vel: 750, kg: 2.9, len: 0.85,
    ads: 0.31, draw: 0.56, move: 0.94, rc: { v: 1.05, h: 0.6, bias: 0.15, first: 1.5, ctrl: 8.5, kick: 1.2 }, sp: { hip: 2.7, ads: 0.14, move: 1.9 }, rl: { tac: 2.6, fast: 2.0, empty: 0.6 },
    pvp: { dmg: 45, fall: [22, 38, 0.7] }, model: 'ak', mdl: { vz: true }, snd: 'r762',
    desc: 'チェコスロバキアの小銃。AKに似ているが中身は別物で、軽く発射速度が速い。' }),
  rpk: W({ name: 'RPK', cat: 'rifle', side: 'sus', cal: '762x39', ammo: ['ap', 'jhp'], mag: 75, spare: 2, chamber: true, modes: ['auto', 'semi'], rpm: 600, vel: 690, kg: 4.8, len: 1.04,
    ads: 0.42, draw: 0.85, move: 0.88, rc: { v: 0.95, h: 0.5, bias: 0.12, first: 1.3, ctrl: 7.5, kick: 1.15 }, sp: { hip: 3.2, ads: 0.12, move: 2.4 }, rl: { tac: 4.2, fast: 3.6, empty: 0.6 },
    pvp: { dmg: 45, fall: [26, 42, 0.72] }, model: 'ak', mdl: { rpk: true }, snd: 'r762',
    desc: 'AKの銃身を長く重くした分隊支援火器。75発のドラム弾倉で撃ち続ける。重く、振り向くのが遅い。' }),
  // M249（11-27。
  //  走る速さ 0.93（10% 遅い）・縦の反動より横の反動が大きい・予備の弾倉は少ない。反動の数字はこのゲームの尺度に直した推測）
  m249: W({ name: 'M249', cat: 'rifle', side: 'swat', cal: '556', ammo: ['ap', 'jhp'], mag: 100, spare: 2, chamber: false, belt: true, modes: ['auto', 'semi'], rpm: 700, vel: 690, kg: 7.5, len: 1.04,
    ads: 0.3, draw: 1.0, move: 0.9, rc: { v: 0.9, h: 0.78, bias: 0.12, first: 1.0, ctrl: 7, kick: 1.1 }, sp: { hip: 3.3, ads: 0.12, move: 2.5 }, rl: { tac: 6.67, fast: 6.0, empty: 0.6 },
    pvp: { dmg: 41, fall: [26, 42, 0.72] }, model: 'm249', mdl: { lmg: true }, snd: 'r556',
    desc: '援護の軽機関銃。100 発の箱で長く撃ち続けられるが、リロードが遅く、予備の箱は少ない。重く、走るのが遅い。縦より横に暴れる。' }),
  bizon: W({ name: 'PP-19', cat: 'smg', side: 'sus', cal: '9x18', ammo: ['ap', 'jhp'], mag: 64, spare: 3, chamber: true, modes: ['auto', 'semi'], rpm: 680, vel: 400, kg: 2.7, len: 0.66, fold: true,
    ads: 0.26, draw: 0.48, move: 0.97, rc: { v: 0.45, h: 0.4, bias: 0.05, first: 1.3, ctrl: 11, kick: 0.8 }, sp: { hip: 2.3, ads: 0.17, move: 1.6 }, rl: { tac: 3.0, fast: 2.5, empty: 0.5 },
    pvp: { dmg: 24, fall: [12, 24, 0.58] }, model: 'ak', mdl: { bizon: true }, snd: 'p9',
    desc: '小銃の機関部に、らせん状に 64 発入る筒の弾倉を下に付けた短機関銃。' }),
  skorpion: W({ name: 'vz. 61', cat: 'smg', side: 'sus', cal: '32', ammo: ['ap', 'jhp'], mag: 20, spare: 4, chamber: false, modes: ['auto', 'semi'], rpm: 850, vel: 320, kg: 1.3, len: 0.52, fold: true,
    ads: 0.2, draw: 0.35, move: 1.0, rc: { v: 0.5, h: 0.45, bias: 0.08, first: 1.3, ctrl: 12, kick: 0.7 }, sp: { hip: 2.3, ads: 0.25, move: 1.4 }, rl: { tac: 2.0, fast: 1.6, empty: 0.4 },
    pvp: { dmg: 22, fall: [10, 20, 0.55] }, model: 'skorpion', mdl: {}, snd: 'p9',
    desc: '小さな短機関銃。.32 ACP の小さな弾で反動は軽いが、威力は低い。' }),
  uzi: W({ name: 'OS-9', cat: 'smg', side: 'sus', cal: '9mm', ammo: ['ap', 'jhp'], mag: 32, spare: 4, chamber: false, modes: ['auto', 'semi'], rpm: 600, vel: 400, kg: 3.5, len: 0.65,
    ads: 0.25, draw: 0.45, move: 0.96, rc: { v: 0.45, h: 0.38, bias: 0.05, first: 1.3, ctrl: 11, kick: 0.8 }, sp: { hip: 2.4, ads: 0.2, move: 1.6 }, rl: { tac: 2.4, fast: 1.9, empty: 0.4 },
    pvp: { dmg: 30, fall: [12, 24, 0.58] }, model: 'uzi', mdl: {}, snd: 'p9',
    desc: '握りに弾倉が入る形の 9mm 短機関銃。重いぶん反動はおだやか。' }),
  tec9: W({ name: 'IP-9', cat: 'smg', side: 'sus', cal: '9mm', ammo: ['ap', 'jhp'], mag: 32, spare: 3, chamber: false, modes: ['semi'], rpm: 480, vel: 360, kg: 1.4, len: 0.32,
    ads: 0.2, draw: 0.35, move: 1.0, rc: { v: 1.2, h: 0.6, bias: 0.08, first: 1, ctrl: 18, kick: 1 }, sp: { hip: 2.6, ads: 0.35, move: 1.4 }, rl: { tac: 2.0, fast: 1.6, empty: 0.4 },
    pvp: { dmg: 33, fall: [10, 20, 0.55] }, model: 'tec9', mdl: {}, snd: 'h9',
    desc: '安価な半自動の大型拳銃。犯罪に使われることが多い。' }),
  mac10: W({ name: 'BX-45', cat: 'smg', side: 'sus', cal: '45', ammo: ['ap', 'jhp'], mag: 30, spare: 4, chamber: false, modes: ['auto', 'semi'], rpm: 1090, vel: 280, kg: 2.8, len: 0.55,
    ads: 0.22, draw: 0.4, move: 0.98, rc: { v: 0.62, h: 0.62, bias: 0.12, first: 1.3, ctrl: 10, kick: 0.9 }, sp: { hip: 2.8, ads: 0.3, move: 1.6 }, rl: { tac: 2.2, fast: 1.7, empty: 0.4 },
    pvp: { dmg: 29, fall: [10, 20, 0.55] }, model: 'mac10', mdl: {}, snd: 'p45',
    desc: '箱のような小さな短機関銃。毎分 1000 発をこえる速さで、すぐに弾が切れる。' }),
  p90: W({ name: 'PD-57', cat: 'smg', side: 'sus', cal: '57', ammo: ['ap', 'jhp'], mag: 50, spare: 3, chamber: true, modes: ['auto', 'semi'], rpm: 900, vel: 390, kg: 2.6, len: 0.5,
    ads: 0.23, draw: 0.42, move: 0.98, rc: { v: 0.36, h: 0.3, bias: 0.04, first: 1.25, ctrl: 13, kick: 0.65 }, sp: { hip: 2.0, ads: 0.15, move: 1.4 }, rl: { tac: 2.9, fast: 2.4, empty: 0.4 },
    pvp: { dmg: 23, fall: [16, 28, 0.62] }, model: 'p90', mdl: {}, snd: 'p57',
    desc: 'ブルパップ。上に寝かせた 50 発の弾倉。5.7mm で防弾ベストを抜く。' }),
  sawedoff: W({ name: 'SO-12', cat: 'shotgun', side: 'sus', cal: 'saw', ammo: ['buck'], mag: 2, spare: 12, chamber: false, breakAction: true, modes: ['semi'], rpm: 240, vel: 330, kg: 2.4, len: 0.5,
    ads: 0.24, draw: 0.4, move: 0.98, rc: { v: 4.4, h: 1.2, bias: 0.1, first: 1, ctrl: 9, kick: 2.8 }, sp: { hip: 3.4, ads: 1.2, move: 1.0 }, rl: { tac: 2.4, fast: 2.4, empty: 0 },
    pvp: { dmg: 15, pellets: 8, fall: [4, 10, 0.25] }, model: 'sawedoff', mdl: {}, snd: 'sg',
    desc: '銃身と銃床を切り詰めた2連の散弾銃。至近距離ではとても危険。' }),
  m590: W({ name: 'PA-12M', cat: 'shotgun', side: 'sus', cal: '12g', ammo: ['buck', 'slug'], mag: 8, spare: 16, chamber: true, tube: true, pump: 0.55, modes: ['semi'], rpm: 75, vel: 400, kg: 3.3, len: 0.95,
    ads: 0.32, draw: 0.6, move: 0.93, rc: { v: 3.6, h: 1.0, bias: 0.1, first: 1, ctrl: 8, kick: 2.4 }, sp: { hip: 3.0, ads: 0.6, move: 1.0 }, rl: { tac: 0, fast: 0, empty: 0.5, shell: 0.52, start: 0.35 },
    pvp: { dmg: 18, pellets: 8, fall: [6, 14, 0.3] }, model: 'r870', mdl: { long: true, black: true }, snd: 'sg',
    desc: '軍用の頑丈なポンプ式散弾銃。8 発入る。' }),
  g18: W({ name: 'PF-9A', cat: 'pistol', side: 'sus', cal: '9mm', ammo: ['ap', 'jhp'], mag: 19, spare: 3, chamber: true, modes: ['auto', 'semi'], rpm: 1200, vel: 375, kg: 0.9, len: 0.2,
    ads: 0.17, draw: 0.3, move: 1.0, rc: { v: 0.95, h: 0.75, bias: 0.1, first: 1.2, ctrl: 14, kick: 1.1 }, sp: { hip: 2.6, ads: 0.4, move: 1.3 }, rl: { tac: 1.6, fast: 1.25, empty: 0.3 },
    pvp: { dmg: 28, fall: [10, 20, 0.55] }, model: 'glock', mdl: { comp: true }, snd: 'h9',
    desc: '連射ができる PF-9。毎分 1200 発で、片手ではほとんど抑えられない。' }),
  m1911: W({ name: 'M1911', cat: 'pistol', side: 'sus', cal: '45', ammo: ['ap', 'jhp'], mag: 7, spare: 3, chamber: true, modes: ['semi'], rpm: 480, vel: 250, kg: 1.1, len: 0.22,
    ads: 0.18, draw: 0.32, move: 1.0, rc: { v: 2.6, h: 0.65, bias: 0.05, first: 1, ctrl: 20, kick: 1.7 }, sp: { hip: 2.4, ads: 0.26, move: 1.2 }, rl: { tac: 1.7, fast: 1.3, empty: 0.3 },
    pvp: { dmg: 55, fall: [12, 22, 0.6] }, model: 'm1911', mdl: {}, snd: 'h45',
    desc: '100年以上前に作られた.45口径の自動拳銃。今も広く出回っている。' }),
  makarov: W({ name: 'PM-9', cat: 'pistol', side: 'sus', cal: '9x18', ammo: ['ap', 'jhp'], mag: 8, spare: 3, chamber: true, modes: ['semi'], rpm: 480, vel: 315, kg: 0.73, len: 0.16,
    ads: 0.16, draw: 0.28, move: 1.0, rc: { v: 1.9, h: 0.6, bias: 0.05, first: 1, ctrl: 22, kick: 1.3 }, sp: { hip: 2.4, ads: 0.3, move: 1.2 }, rl: { tac: 1.6, fast: 1.25, empty: 0.3 },
    pvp: { dmg: 40, fall: [10, 20, 0.55] }, model: 'makarov', mdl: {}, snd: 'h9',
    desc: '小さな 9x18mm の拳銃。安く手に入り、隠し持ちやすい。' }),
};

// アタッチメント（枠ごとに 1 つ）。12-11 03:25「アタッチメントは現実準拠…どういうアタッチメントかわかるように。数値は分かりやすさと整合性、
//  数値としてちゃんと役割を果たしていること」: 名前は実物の種類の呼び名（商品名は使わない）。どれも役目が 1 つ（＋引きかえの弱み）になるよう数値を決めた:
//  照準器 = 倍率と構える時間・銃口 = 炎を隠す／跳ね上がりを抑える／反動を抑える／音を消す／弾を速く・グリップ = 縦の反動／構える速さ／初弾・
//  ライトとレーザー = 照らす／腰だめ・弾倉 = 数と替える速さ。
//  数値は掛け算（rcv 縦の反動・rch 横の反動・rcfirst 1 発目の跳ね・adsK 構える時間・drawK 取り出す時間・reload リロードの時間・move 歩く速さ・
//  noise 銃声の聞こえる距離・flash 銃口の炎・vel 弾の速さ・dmg 遠くでの威力・acc 散らばり（小さいほど集まる）・ctrl 構えた時の揺れの抑え（大きいほど揺れない）・
//  spread 散弾の広がり・hip 腰だめの散らばり）。ads は構える時間に足す秒
export const ATTACH = {
  sight: {
    iron: { name: 'アイアンサイト', en: 'Iron sights', zoom: 1.0, ads: 0, desc: '銃に元からある金属の照準。いちばん速く構えられ、視野をふさがない。遠くは狙いにくい。' },
    srs: { name: 'リフレックスサイト', en: 'Open reflex sight', zoom: 1.1, ads: 0.01, desc: '小さな板のガラスに点を映す等倍の照準。軽く速い。窓の枠が細く、まわりがよく見える。' },
    reddot: { name: 'ドットサイト', en: 'Red dot sight', zoom: 1.1, ads: 0.012, desc: '筒の中の赤い点で狙う等倍の照準。点を合わせるだけで当たる。筒の分だけ視野が少しせまい。' },
    holo: { name: 'ホロサイト', en: 'Holographic sight', zoom: 1.1, ads: 0.015, desc: '四角い大きな窓に円と点が浮かぶ等倍の照準。両目を開けて撃ちやすく、動く相手を追いやすい。少し重い。' },
    prism2: { name: '2倍プリズムサイト', en: '2x prism sight', zoom: 2.0, ads: 0.03, scope: true, desc: '小さく軽い 2 倍。近い距離でも見やすく、中くらいの距離まで使える。照準は赤い十字。' },
    prism3: { name: '3倍プリズムサイト', en: '3x prism sight', zoom: 3.0, ads: 0.04, scope: true, ret: 'prism4', shape: 'prism', desc: '箱形の 3 倍。中くらいの距離で頭を狙いやすい。近くは視野がせまい。' },
    prism4: { name: '4倍プリズムサイト', en: '4x prism sight', zoom: 4.0, ads: 0.05, scope: true, desc: '4 倍の固定倍率。照準は赤い山形と、下に距離ごとの落ちの目盛り。遠くの相手に向く。近くは見づらい。' },
    mag3: { name: 'ホロサイト＋3倍ブースター', en: 'Holo + 3x magnifier', zoom: 3.0, zooms: [3, 1], ads: 0.045, scope: true, flip: true, desc: 'ホロサイトの後ろに 3 倍の拡大鏡。構えている間に射撃モードのボタンで拡大鏡を横へ倒す（等倍）・戻す（3 倍）。' },
    lpvo: { name: '1-4倍可変スコープ', en: '1-4x variable scope', zoom: 4.0, zooms: [4, 1], ads: 0.06, scope: true, wide1: true, desc: '等倍と 4 倍を切り替えるスコープ（射撃モードのボタン）。近くも遠くも 1 つで足りるが、重い。' },
    lpvo8: { name: '1-8倍可変スコープ', en: '1-8x variable scope', zoom: 8.0, zooms: [8, 1], ads: 0.07, scope: true, wide1: true, desc: '等倍と 8 倍を切り替える選抜射手向けのスコープ。長く重く、構えが遅い。' },
    scope6: { name: '6倍スコープ', en: '6x scope', zoom: 6.0, ads: 0.08, scope: true, desc: '7.62mm の小銃のための大きな固定 6 倍。照準は赤い馬蹄形と点、下に距離の目盛り。' },
    sniper: { name: '4-8倍狙撃スコープ', en: '4-8x sniper scope', zoom: 8.0, zooms: [4, 8], ads: 0.08, scope: true, desc: '狙撃銃の可変スコープ。射撃モードのボタンで 4 倍と 8 倍を切り替える。照準は点の並んだ十字。' },
    scope15: { name: '15倍スコープ', en: '15x scope', zoom: 15.0, ads: 0.1, scope: true, ret: 'sniper', desc: '15 倍の固定倍率。とても遠い的を狙える。視野が狭く、構えるのが遅い。' },
    scope20: { name: '20倍スコープ', en: '20x scope', zoom: 20.0, ads: 0.11, scope: true, ret: 'sniper', desc: '20 倍の固定倍率。揺れも大きく見えるので、伏せるか息を止めて狙う。' },
    scope40: { name: '40倍長距離スコープ', en: '40x long-range scope', zoom: 40.0, ads: 0.13, scope: true, ret: 'sniper', desc: '40 倍の固定倍率。1km を超える的のための物。二脚と伏せがほぼ要る。' },
    thermal: { name: '熱線映像サイト', en: 'Thermal sight', zoom: 2.5, ads: 0.035, scope: true, ret: 'prism2', shape: 'thermal', thermal: true, desc: '熱を見る 2.5 倍（白いほど熱い）。茂みや煙の向こうの人がはっきり浮かぶが、景色は灰色になる。' },
    side3: { name: 'サイドマウント 2.8倍', en: 'Side-mount 2.8x', zoom: 2.8, ads: 0.035, scope: true, ret: 'prism4', shape: 'prism2', desc: 'レールのない銃の横の台に付ける 2.8 倍。照準は銃の左寄りから見る。' },
    pdot: { name: '拳銃用ドットサイト', en: 'Pistol red dot', zoom: 1.05, ads: 0.01, desc: '拳銃のスライドに載せる小さなドット。速く狙える。' },
    pdotw: { name: '拳銃用ドットサイト（大窓）', en: 'Pistol red dot (wide)', zoom: 1.05, ads: 0.012, desc: '丸い大きな窓で、ドットを見失いにくい。少し重い。' },
  },
  // 銃口: それぞれの役目と引きかえ
  //  フラッシュハイダー（炎を 1/7 に・ほかはそのまま）／コンペンセイター（跳ね上がり −15%・炎と音は少し大きく）／マズルブレーキ（1 発目と横の反動 −15%・
  //  縦 −8%・横への爆風で炎と音は大きい）／サプレッサー 短（音 0.55・炎なし・構えが少し遅い）／サプレッサー 長（音 0.4・炎なし・反動も少し減る・
  //  重く構えと揺れが悪い）／長銃身（弾が速く遠くで威力が落ちにくい・集まる・長く重い）／拳銃用サプレッサー／チョーク（散弾）
  muzzle: {
    none: { name: 'なし' },
    flash: { name: 'フラッシュハイダー', en: 'Flash hider', flash: 0.15, desc: '銃口の炎を散らして小さくする。撃っている場所を遠くから見られにくい。反動は変わらない。' },
    comp: { name: 'コンペンセイター', en: 'Compensator', rcv: 0.85, flash: 1.15, noise: 1.1, desc: 'ガスを上へ逃がして、連射の跳ね上がりを抑える。炎と音は少し大きい。' },
    brake: { name: 'マズルブレーキ', en: 'Muzzle brake', rcfirst: 0.85, rch: 0.85, rcv: 0.92, flash: 1.25, noise: 1.3, desc: 'ガスを横へ逃がして、肩へ来る反動と横のぶれを抑える。横への爆風で炎と音が大きい。' },
    supp: { name: 'サプレッサー（短）', en: 'Suppressor (short)', supp: true, noise: 0.55, flash: 0, adsK: 1.04, desc: '銃声を小さくし、炎を消す。遠くの敵には撃った場所が分かりにくい。少し前が重い。' },
    suppL: { name: 'サプレッサー（長）', en: 'Suppressor (long)', supp: true, noise: 0.4, flash: 0, rcv: 0.92, rcfirst: 0.92, vel: 1.02, adsK: 1.08, ctrl: 0.92, desc: 'もっとも静か。反動も少し減る。長く重いので、構えと狙いの揺れが悪くなる。' },
    long: { name: '長銃身', en: 'Long barrel', vel: 1.12, dmg: 1.05, acc: 0.92, adsK: 1.08, drawK: 1.08, ctrl: 0.92, flash: 1.1, desc: '弾が速く、遠くでも威力が落ちにくく、よく集まる。長く重いので、取り回しが遅い。' },
    psupp: { name: '拳銃用サプレッサー', en: 'Pistol suppressor', supp: true, noise: 0.55, flash: 0, vel: 0.96, adsK: 1.05, desc: '拳銃・短機関銃の 9mm 用の消音器。弾が少し遅くなる。' },
    choke: { name: 'チョーク', en: 'Choke', spread: 0.7, desc: '散弾の広がりを狭め、少し遠くまで届く。' },
  },
  // グリップ: バーティカル（縦の反動 −15%・構えが少し遅い）／アングルド（構えが 8% 速い・横の反動 −5%）／スタビー（縦横 −7%・取り出しが速い）／
  //  ハンドストップ（1 発目 −15%・構えが速い・揺れが少ない）／二脚（立てると揺れがなく反動が小さい。立てていない時は重い）
  grip: {
    none: { name: 'なし' },
    vert: { name: 'バーティカルグリップ', en: 'Vertical grip', rcv: 0.85, adsK: 1.05, desc: '前の縦の握り。連射の縦の反動をよく抑える。構えるのは少し遅い。' },
    angled: { name: 'アングルドグリップ', en: 'Angled grip', adsK: 0.92, rch: 0.95, desc: '斜めの握り。腕を伸ばして持つので構えが速い。反動はあまり変わらない。' },
    stubby: { name: 'スタビーグリップ', en: 'Stubby grip', rcv: 0.93, rch: 0.93, drawK: 0.95, desc: '短い縦の握り。縦も横も少し抑え、取り出しも少し速い。' },
    handstop: { name: 'ハンドストップ', en: 'Handstop', rcfirst: 0.85, ads: -0.02, ctrl: 1.08, desc: '手を前で止めて押し込む小さな突起。1 発目の跳ねと狙いの揺れが小さく、構えが速い。' },
    bipod: { name: 'バイポッド', en: 'Bipod', ctrl: 0.11, adsK: 1.7, reload: 1.25, drawK: 1.25, move: 0.8, bipod: true, desc: '構えている時に、伏せるか塀・窓の縁・物の上に銃を載せると自動で立つ。立っている間は揺れがなく反動が小さいが、立てていない時は反動がとても大きく、構え・リロードが遅く、走るのも遅い。' },
  },
  side: {
    none: { name: 'なし' },
    light: { name: 'ウェポンライト', en: 'Weapon light', light: true, beam: { ang: 0.32, r: 26 }, desc: 'ライトのボタンで点ける。暗い所で見やすいが、相手からも見つかりやすい。' },
    tacl: { name: 'ウェポンライト（構えた時だけ）', en: 'Weapon light (ADS only)', light: true, beam: { ang: 0.3, r: 22, col: [2.4, 3.4, 6.2], ads: true }, desc: 'ライトのボタンで点けておくと、構えている間だけ青白い光が出る。腰だめでは消えて見つかりにくい。' },
    search: { name: '広角ライト', en: 'Wide-angle light', light: true, beam: { ang: 0.85, r: 12 }, desc: '広く近くを照らす。部屋の中を見渡しやすいが、遠くは届かない。' },
    laser: { name: 'レーザーサイト（赤）', en: 'Laser sight (red)', laser: 'red', hip: 0.72, desc: '点けると腰だめがよく当たる。赤い線と点は相手にも見える。' },
    green: { name: 'レーザーサイト（緑）', en: 'Laser sight (green)', laser: 'green', hip: 0.72, desc: '赤と同じ働き。緑は目に明るく、昼の明るい所でも点が見やすい。相手にも見える。' },
    combo: { name: 'ライト＋レーザー', en: 'Light + laser', light: true, laser: 'red', hip: 0.78, ads: 0.01, desc: 'ライトとレーザーを一緒に点ける。少し重い。' },
    ir: { name: '赤外線レーザー', en: 'IR laser', laser: 'ir', hip: 0.75, desc: '暗視装置でしか見えないレーザー。暗い所でこっそり腰だめを当てる。' },
    range: { name: 'レーザー測距器', en: 'Laser rangefinder', range: true, desc: '構えると、狙った所までの距離が照準の下に出る。' },
  },
  mag: {
    std: { name: '標準の弾倉', en: 'Standard magazine' },
    ext: { name: '拡張弾倉', en: 'Extended magazine', cap: 1.33, reload: 1.12, ads: 0.015, desc: '装弾数が約 3 分の 1 ふえる。重く、替えるのが少し遅い。' },
    drum: { name: 'ドラム弾倉', en: 'Drum magazine', reload: 1.4, ads: 0.05, move: 0.97, desc: 'たくさん入るが重く、替えるのも遅い。' },
    fast: { name: '連結弾倉', en: 'Coupled magazines', reload: 0.82, ads: 0.01, desc: '2 本を横につないで、替えるのが速い。' },
  },
  // ブースター: ドット・ホロの後ろに付ける拡大鏡。倍率のボタンで横へ倒す（倒すと等倍のドット・ホロ）
  boost: {
    none: { name: 'なし' },
    b3x: { name: '3倍ブースター', en: '3x magnifier', zoom: 3.0, ads: 0.03, desc: 'ドット・ホロの後ろの 3 倍の拡大鏡。倍率のボタンで横へ倒すと等倍に戻る。' },
    b6x: { name: '6倍ブースター', en: '6x magnifier', zoom: 6.0, ads: 0.05, desc: '6 倍の拡大鏡。長く重い。倍率のボタンで横へ倒す。' },
  },
  // 横・上の照準器: 倍率の照準器と一緒に使う。倍率のボタンで切り替え、オフセット（45°）は銃を傾けてのぞく、上のドットは頬を浮かせてのぞく
  cant: {
    none: { name: 'なし' },
    cIron: { name: 'オフセット アイアンサイト', en: 'Offset iron sights', ret: 'iron', roll: Math.PI / 4, ads: 0.01, desc: '45° 傾けて付けた折りたたみの金属の照準。銃を傾けて近くを撃つ。' },
    cDot: { name: 'オフセット ドットサイト', en: 'Offset red dot', ret: 'reddot', roll: Math.PI / 4, ads: 0.015, desc: '45° の台に付けた小さなドット。銃を傾けて近くを撃つ。' },
    tDot: { name: 'トップ ドットサイト', en: 'Top-mounted red dot', ret: 'reddot', roll: 0, ads: 0.015, desc: '倍率の照準器の上に載せた小さなドット。頬を浮かせてのぞく。' },
  },
  stock: {
    std: { name: '標準の銃床', en: 'Standard stock' },
    short: { name: '縮めた銃床', en: 'Collapsed stock', ads: -0.03, rcv: 1.1, rch: 1.08, move: 1.01, desc: '短く構えが速い。反動は大きくなる。' },
    heavy: { name: '重い銃床', en: 'Heavy stock', ads: 0.03, rcv: 0.9, rch: 0.92, desc: '肩に重く当てて反動を抑える。構えは遅い。' },
    fold: { name: '銃床をたたむ', en: 'Folded stock', ads: -0.06, rcv: 1.4, rch: 1.3, hip: 0.85, move: 1.02, desc: '銃床なし。とても取り回しやすいが、狙って撃つのは難しい。' },
  },
  finish: {
    blk: { name: '標準' }, fde: { name: 'タン（FDE）' }, od: { name: 'オリーブドラブ' }, gry: { name: 'グレー' },
  },
};
// 前の版のアタッチメントの名前 → 今の名前（保存した装備・通信で来た装備を読み替える）
export const ATT_ALIAS = {
  sight: { acog: 'prism4', acog2: 'prism2', prisma: 'prism3', burris: 'prism3', m125: 'prism3', tri4: 'prism4', slip: 'prism2', echo: 'lpvo', flir: 'thermal', p78: 'side3', rmr: 'pdot', sro: 'pdotw' },
  muzzle: { basic: 'flash', dgn: 'brake', heavy: 'long', nt4: 'supp', ranger: 'long', sdn6: 'suppL', tactical: 'comp', vamb: 'comp', osprey: 'psupp' },
  grip: { b25: 'stubby', bcm: 'angled', fab: 'vert', hera: 'vert', magang: 'angled', rk6: 'vert', se5: 'vert', shift: 'angled', stabil: 'handstop', vskel: 'vert', vtac: 'vert' },
  boost: { g33: 'b3x', mag6: 'b6x' },
};
export const attAlias = (k, v) => (ATT_ALIAS[k] && ATT_ALIAS[k][v]) || v;
export const SLOT_NAME = { sight: '照準器', boost: 'ブースター', cant: '横・上の照準器', muzzle: 'マズル', grip: 'グリップ', side: 'ライト・レーザー', mag: '弾倉', stock: '銃床', finish: '色' };
// ブースターを付けられる照準器（等倍のドット・ホロ）と、横・上の照準器を付けられる照準器（倍率の物）
export const BOOST_OK = new Set(['reddot', 'srs', 'holo']);
export const cantOK = (sight) => !!(ATTACH.sight[sight] && ATTACH.sight[sight].scope && !ATTACH.sight[sight].flip);
// 銃の種類ごとに付けられるもの（はじめの物が既定）。見た目と合わせる: 前の握りが元から付いている銃はグリップなし、レールのない拳銃はライトなし など
// 小銃の照準器（実銃の取り付け方に合わせる）: 上がレールの小銃はドット・ホロ・プリズム・可変。1-8 倍は銃身が長めの物、6 倍は 7.62mm 用。
//  爪の台の小銃（G3）はドット・2 倍・4 倍・6 倍。持ち手の上の短いレールの物（LC-9 型）はドット・ホロ・2 倍。レールのない AK は横の台の 2.8 倍
const GRIPS = ['vert', 'angled', 'stubby', 'handstop'];
const SIDES = ['none', 'light', 'tacl', 'search', 'laser', 'green', 'range'];
function rifleMuzzles(W) { return ['none', 'flash', 'comp', 'brake', 'long', 'supp', 'suppL']; }
// 消音器か
export const isSupp = (k) => !!(ATTACH.muzzle[k] && ATTACH.muzzle[k].supp);
function rifleSights(wid, W) {
  const m = W.model, md = W.mdl || {};
  if (m === 'g36') return ['reddot', 'holo', 'prism2', 'iron'];
  if (m === 'g3') return ['iron', 'reddot', 'prism2', 'prism4', 'scope6'];
  if (m === 'ak' && !md.vz && !md.saiga && !md.bizon) return ['iron', 'side3'];
  const rail = !(m === 'ak' && !md.vz) && m !== 'sks' && m !== 'mini14';
  if (!rail) return ['iron'];
  const out = ['iron', 'srs', 'reddot', 'holo', 'prism2', 'thermal', 'prism3', 'prism4', 'mag3', 'lpvo'];
  if (['m4a1', 'hk416', 'aug', 'tavor', 'scarh', 'hk417'].includes(wid)) out.push('lpvo8');
  if (W.cal === '762x51' && ['scarh', 'hk417'].includes(wid)) out.push('scope6');
  return out;
}
// ---- 大規模戦の扱い
// 大規模戦の扱い: 種類ごとの傾き（構える時間・リロードの時間の倍率）。小銃 構え 0.68 倍・リロード 1.34 倍、短機関銃 0.87・1.47、拳銃 0.46・1.68。
//  構えは速く、リロードは長い（撃ち合いの間合いを長く、弾の管理を大事に）。走る速さは種類と重さ（小銃 1.00・7.62×51 は 0.95・短機関銃 1.08・
//  拳銃 1.10・機関銃 0.93）。散弾銃・狙撃銃・回転式は基の値のまま
const CATK = { rifle: [0.68, 1.34], smg: [0.87, 1.47], pistol: [0.46, 1.68] };
const _ww = new Map();
export function warW(id) {
  let r = _ww.get(id); if (r) return r;
  const W = WEAPONS[id]; if (!W) return W;
  const k = W.revolver || id === 'rpk' ? null : CATK[W.cat];
  const lmg = id === 'm249' || id === 'rpk';
  const run = lmg ? 0.93 : W.cat === 'smg' ? 1.08 : W.cat === 'pistol' ? (W.cal === '50ae' ? 1.06 : 1.1) : W.cat === 'rifle' ? (W.cal === '762x51' ? 0.95 : 1.0) : Math.min(1, W.move + 0.03) / 0.975;
  const ads = k ? +(W.ads * k[0]).toFixed(3) : W.ads;
  const rl = { ...W.rl };
  if (k) { if (rl.tac) rl.tac = +(rl.tac * k[1]).toFixed(2); if (rl.fast) rl.fast = +(rl.fast * k[1]).toFixed(2); }
  r = { ...W, ads, move: +(0.945 * run).toFixed(4), runK: run, rl, war: true };
  _ww.set(id, r); return r;
}
export function attachOptions(wid) {
  const W = WEAPONS[wid];
  if (!W) return {};
  const c = W.cat, m = W.model, md = W.mdl || {};
  const fin = ['blk', 'fde', 'od', 'gry'];
  if (c === 'rifle') {
    const rail = !(m === 'ak' && !md.vz) && m !== 'sks' && m !== 'mini14' && m !== 'g3';
    const box = W.mag >= 20 && !md.rpk && !md.lmg;
    const fg = (rail && m !== 'aug' && !md.vz) || m === 'g3';
    return {
      sight: rifleSights(wid, W),
      // ブースターは上のレールが長い物だけ（ドット・ホロの後ろに場所がいる）。横・上の照準器はレールのある物
      boost: rail && !md.vz && m !== 'g36' && m !== 'g3' ? ['none', 'b3x', 'b6x'] : ['none'],
      cant: rail || m === 'g3' ? ['none', 'cIron', 'cDot', 'tDot'] : ['none'],
      muzzle: rifleMuzzles(W),
      grip: fg ? ['none'].concat(GRIPS, ['bipod']) : ['none'],
      side: SIDES,
      mag: box ? (W.drum ? ['std', 'ext', 'fast', 'drum'] : ['std', 'ext', 'fast']) : ['std'],
      stock: m === 'aug' || m === 'tavor' ? ['std'] : m === 'g3' ? ['std', 'heavy'] : W.fold || md.fold || md.short || md.stock === 'mcx' || m === 'g36' ? ['std', 'short', 'heavy', 'fold'] : ['std', 'short', 'heavy'],
      finish: ['ak', 'sks', 'mini14', 'g36', 'aug', 'g3'].includes(m) ? ['blk'] : fin,
    };
  }
  if (c === 'sniper') {
    return {
      sight: ['sniper', 'scope6', 'prism4', 'lpvo8', 'scope15', 'scope20', 'scope40'],
      boost: ['none'], cant: ['none', 'cDot', 'tDot'],
      muzzle: ['none', 'flash', 'brake', 'long', 'supp', 'suppL'],
      grip: ['none', 'bipod'],
      side: SIDES,
      mag: ['std'],
      stock: ['std'],
      finish: fin,
    };
  }
  if (c === 'smg') {
    const rail = ['mp7', 'ump', 'mpx', 'vector', 'mp9', 'evo', 'mp5'].includes(m) && !md.sd;
    const fg = rail && m !== 'mp9' && m !== 'mp7' && !md.k;
    const gripMag = ['mac10', 'mp9', 'mp7', 'uzi'].includes(m);
    return {
      // 9mm の銃でも 2倍のプリズムサイト（9mm 用の目盛りの型がある）。上のレールが長い GP-9・PS-45・DR-45 はブースターも
      sight: rail || m === 'mp5' ? ['iron', 'srs', 'reddot', 'holo', 'prism2'].concat(['mpx', 'ump', 'vector'].includes(m) ? ['prism3'] : []) : ['iron'],
      boost: ['mpx', 'ump', 'vector'].includes(m) && !md.sd ? ['none', 'b3x'] : ['none'],
      cant: ['mpx', 'ump', 'vector'].includes(m) && !md.sd ? ['none', 'cIron', 'cDot'] : ['none'],
      muzzle: W.integral ? ['none'] : ['none', 'flash', 'comp', 'supp', 'suppL'].concat(W.cal === '9mm' ? ['psupp'] : []),
      grip: fg ? ['none'].concat(GRIPS) : ['none'],
      side: m === 'tec9' ? ['none'] : SIDES,
      mag: W.mag <= 32 && m !== 'p90' && m !== 'uzi' ? (gripMag ? ['std', 'ext'] : ['std', 'ext', 'fast']) : ['std'],
      stock: W.fold || md.fold || md.k || ['vector', 'mp9', 'evo'].includes(m) ? ['std', 'short', 'fold'] : m === 'uzi' || m === 'mac10' || m === 'tec9' || m === 'p90' ? ['std'] : ['std', 'short', 'heavy'],
      finish: m === 'pepper' || m === 'p90' ? ['blk'] : fin,
    };
  }
  if (c === 'shotgun') {
    const saw = m === 'sawedoff';
    return {
      sight: saw ? ['iron'] : ['iron', 'reddot', 'holo'],
      muzzle: saw ? ['none'] : ['none', 'choke'],
      grip: m === 'ksg' ? ['none', 'vert', 'angled'] : ['none'],
      side: saw ? ['none'] : SIDES,
      mag: md.saiga ? ['std', 'drum'] : W.tube && !saw && m !== 'ksg' ? ['std', 'ext'] : ['std'],
      stock: m === 'm4super' || md.saiga || md.spas ? ['std', 'short'] : ['std'],
      finish: saw ? ['blk'] : fin,
    };
  }
  if (c === 'pistol') {
    const slide = !W.revolver && m !== 'makarov';
    const rail = slide && m !== 'deagle' && (m !== 'm1911' || !!md.rail);
    return {
      sight: slide ? ['iron', 'pdot', 'pdotw'] : ['iron'],
      muzzle: W.revolver || m === 'deagle' ? ['none'] : ['none', 'comp', 'supp'].concat(W.cal === '9mm' ? ['psupp'] : []),
      grip: ['none'],
      side: rail ? SIDES : ['none'],
      mag: slide && m !== 'deagle' ? ['std', 'ext'] : ['std'],
      stock: ['std'],
      finish: m === 'python' || m === 'm1911' || m === 'deagle' || md.coyote ? ['blk'] : fin,
    };
  }
  return { sight: ['iron'], muzzle: ['none'], grip: ['none'], side: ['none'], mag: ['std'], stock: ['std'], finish: ['blk'] };
}
// 装弾数（弾倉のアタッチメント込み）
export function capOf(wid, mag) {
  const W = WEAPONS[wid]; if (!W) return 0;
  if (mag === 'drum' && W.drum) return W.drum;
  if (mag === 'ext') return W.tube ? W.mag + 2 : W.cat === 'pistol' ? W.mag + (W.mag >= 12 ? 5 : 3) : Math.round(W.mag * 1.33);
  return W.mag;
}
export const CAT_NAME = { rifle: '小銃', sniper: '狙撃銃', smg: '短機関銃', shotgun: '散弾銃', pistol: '拳銃', less: '非致死' };
// スコープの倍率（倍率を切り替えられるスコープは、銃ごとに選んだ倍率 wi.zi）
// のぞき方の一覧（倍率のボタンで順に切り替える）: 照準器の倍率（切り替えられる物は全部）→ ブースターを倒した等倍 → 横・上の照準器
//  { zoom, kind 照準の模様, scope 倍率の像, wide 等倍のスコープ, thermal 熱, flip ブースターを倒した, cant 横・上の照準器, roll 銃を傾ける角 }
const _modes = new Map();
export function sightModes(att) {
  if (!att) return [{ zoom: 1, kind: 'iron', scope: false }];
  const key = att.sight + '|' + (att.boost || '') + '|' + (att.cant || '');
  let out = _modes.get(key); if (out) return out;
  out = [];
  const sid = att.sight, x = ATTACH.sight[sid];
  const bst = att.boost && att.boost !== 'none' && ATTACH.boost && ATTACH.boost[att.boost];
  if (!x) out.push({ zoom: 1, kind: 'iron', scope: false });
  else if (bst && BOOST_OK.has(sid)) {
    // 拡大中も照準の模様は窓と同じ。scope は揺れ・反射光にも使うため維持。
    out.push({ zoom: bst.zoom, kind: x.ret || sid, scope: true, boost: true });
    out.push({ zoom: x.zoom || 1, kind: x.ret || sid, scope: false, flip: true });
  } else for (const z of (x.zooms || [x.zoom || 1])) {
    if (x.flip) out.push({ zoom: z, kind: 'holo', scope: z > 1, boost: z > 1, flip: z <= 1 });
    else out.push({ zoom: z, kind: x.ret || sid, scope: !!x.scope, wide: !!(x.wide1 && z <= 1), thermal: !!x.thermal });
  }
  const ct = att.cant && att.cant !== 'none' && ATTACH.cant && ATTACH.cant[att.cant];
  if (ct && cantOK(sid)) out.push({ zoom: 1.05, kind: ct.ret, scope: false, cant: att.cant, roll: ct.roll || 0 });
  _modes.set(key, out);
  return out;
}
// 可変倍率＋補助照準のときだけ操作を分離。補助照準は常に末尾。
export function auxIndex(att) {
  const modes = sightModes(att), last = modes.length - 1;
  return last > 1 && modes[last].cant ? last : -1;
}
export function zoomsOf(att) { const m = sightModes(att); return m.length > 1 ? m.map(q => q.zoom) : null; }
export function modeOf(wi) { const m = sightModes(wi && wi.att); return m[((wi && wi.zi) || 0) % m.length]; }
export function zoomOf(wi) { if (!wi) return 1; return modeOf(wi).zoom || 1; }
// 今の照準器の状態（HUD・一人称の見え方）: kind 照準の模様、scope 倍率の像（銃を描かずに HUD のスコープの像）、wide 等倍のスコープ（広い視野）
export function opticOf(wi) {
  if (!wi || !wi.att || !ATTACH.sight[wi.att.sight]) return { kind: 'iron', zoom: 1, scope: false, wide: false };
  const q = modeOf(wi);
  return { kind: q.kind, zoom: q.zoom, scope: !!q.scope, wide: !!q.wide, thermal: !!q.thermal, flip: !!q.flip, boost: !!q.boost, cant: q.cant || null, roll: q.roll || 0 };
}
// 構えたときの照準の揺れ（度。立って止まっているとき。11-12 22:05: 実際に沿って、どの銃も構えると揺れる。強さは程よく）。
// 重い銃ほど大きい（腕で支える重さ）。拳銃は銃床で肩に当てないので大きい。狙撃銃は銃ごとの値（AT308 は 6.4kg で 0.2）
export function swayOf(W) {
  if (!W) return 0;
  if (W.sway != null) return W.sway;
  const kg = W.kg || 3;
  return W.cat === 'pistol' ? 0.11 + 0.02 * kg : (W.cat === 'smg' ? 0.06 : 0.075) + 0.012 * kg;
}
// 揺れのうち、視界（カメラ）が受け持つ割合。スコープをのぞききると目と筒が一緒に動くので全部（像ごと揺れ、照準の模様は真ん中のまま）。
// 等倍の照準器（ドット・ホロ・アイアン）は目はほとんど動かず銃が揺れるので 35%（残りは銃と照準の点が画面の上で動く）
export const SWAY_CAM_SIGHT = 0.35;
// スコープの中だけ拡大して描く
export const PIP_MAX_ZOOM = 6;
export function scopePip(wi) { const o = opticOf(wi); return o.scope && o.zoom < PIP_MAX_ZOOM; }
// pip: スコープの中の像を使っている（銃とレンズが揺れを受け持つ。等倍の照準器と同じ割合）
export function swayCamK(wi, ads, pip = false) {
  const o = opticOf(wi);
  const k = o.scope && !(pip && o.zoom < PIP_MAX_ZOOM) ? Math.max(0, Math.min(1, (ads - 0.7) / 0.25)) : 0;
  return SWAY_CAM_SIGHT + (1 - SWAY_CAM_SIGHT) * k * k * (3 - 2 * k);
}
