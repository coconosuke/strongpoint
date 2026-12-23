// 大規模戦のダウン: 倒れていられる秒。同じ命の中で 3 回まで（1 回目 30・2 回目 20・3 回目 10）。次に体力が尽きると、倒れずに死ぬ。
//  人の dbnoCount が今の段階（0 はまだ倒れていない）。出撃し直すと 0 に戻る（modes/war.js）。
//  残り（dbno）はどの回も 20 から始まり、時間と、倒れた後に受けた傷で減る。段階で変わるのは時間で減る速さだけ
export const WAR_DOWN = [30, 20, 10];
export const DBNO = 20;
export const downSec = (a) => WAR_DOWN[Math.max(0, Math.min(WAR_DOWN.length, a.dbnoCount || 1) - 1)];
