// 大規模戦の試合を 1 つのデータ（JSON にそのまま書ける）にして、元に戻す（T82 の前半）。
// 戻した試合は、同じ入力なら元の試合とまったく同じに続く（tests/stage4.mjs 1.5 で確かめる）。
//  S: 試合の状態（人・銃・弾・乗り物・投げ物・置いた物・拠点・チケット・ボットの記憶）
//  w: 試合で変わった地図（壊れた壁と床・がれき・建てた物・倒れた木と電柱・燃えた車）。地図の形そのものは書かない
//  ai: 状態の外にある覚え（建物の中の道・発煙弾の間隔・建物を探す人の割り当て）
// 次の物は書かない（1 ステップごとに作り直す）: 人の当たりの形と目の位置・その時の入力・弾がかすめた印
import { COMPAT } from '../engine/data/version.js';
import { pack, unpack } from '../engine/pack.js';
import { warWorld } from './maps/index.js';
import { restoreWorld, packWorld, applyWorld } from './destruct.js';
import { warPrep, packMem, unpackMem } from './ai.js';

const FORM = 1; // この保存の形の番号
const SKIP = { byId: null, _caps: null, _eye: null, _capT: -1, _inp: null, _shieldF: null, _wr: null, _pin: null, _pinT: -1 };

export function dumpWar(G) {
  const { S, w } = G;
  const ai = packMem(S, w);
  return { v: COMPAT, war: FORM, map: S.map, S: pack(S, SKIP), w: packWorld(w), ai };
}
// 地図は試合をまたいで使い回すので、今の試合の続きはできなくなる（1 つの端末で動く試合は 1 つ）
export function loadWar(o) {
  if (!o || o.v !== COMPAT || o.war !== FORM) throw new Error('互換番号が違うセーブ');
  const S = unpack(o.S), w = warWorld(o.map);
  S.byId = {}; for (const a of S.actors) S.byId[a.id] = a;
  restoreWorld(w);
  // ボットの道と遮蔽物の表は、壊れる前の地図で作る（試合の始めと同じ）
  if (S.m.mode !== 'range') warPrep(S, w);
  applyWorld(w, o.w);
  unpackMem(S, w, o.ai);
  return { S, w };
}
