# STRONGPOINT の試験

リポジトリのルートで実行する。Node.js 22.12 以上と npm を使用し、検証版は Node.js 24.22.3、npm 11.19.1、Playwright 1.62.1。Playwright は開発依存としてロックしている。子プロセスの起動、ループバック通信、Chromium の実行が必要。表示検査には Noto Sans CJK JP と Inter を使用する。

## 新しい環境

```sh
npm ci
npx playwright install chromium
node tests/run_all.mjs
```

Linux でブラウザーの OS 依存も必要なら、2行目を `npx playwright install --with-deps chromium` に変更する。既存の Chromium を使う場合は2行目の代わりに以下を実行する。検証環境ではこちらを使用した。

```sh
export CHROMIUM_EXECUTABLE_PATH="$(command -v chromium)"
```

標準コマンドは `node tests/run_all.mjs`（`npm test` も同じ）。ビルドから保存データ移行まで順に走る。単体のみは `node tests/unit/run.mjs`、絞り込みは末尾に `T01` または `T02`。全体の `--quick` や `--no-sizes` は部分確認用。旧モードの run_all.ref は資料としてテキスト化した。旧モード用の実行手順は現行版の検査には使わない。

## 記録の読み方

[時間依存試験の一覧と計測方法（T04）](timing.md) を参照。全115件と単体381件に実時間（ms）とステップを併記する。**115件の合格数と実時間の別集計を両方確認する。** 終了コード0でも SP-079 の旧2,200 ms 判定や、捕捉した待機期限切れが実時間不合格として残る場合がある。

- `test-results/summary.md` と `results.json` に照合状況と結果、`environment.json` に実行条件、`shots/` に画像が残る。次回実行の前に別の場所へ保存する。
- [基準115件](cases.md)を全件照合し、標準実行で `complete: true` が完走。終了コードは全件合格で0、不合格・未完走で1。未登録の例外や未実行の項目は区別する。開始前停止には結果ファイルがないため、実行ごとに空の作業先を用いる。
- CPU・OS、Node.js、Playwright、Chromium、実測 WebGL レンダラー、直列実行、画面サイズ、コミット、シード、コマンドを記録する。Git 管理外での commit は null。比較用にはクリーンなコミットを使う。
- 自動対戦はシード7、処理時間は3、同一結果検査は11。ブラウザー試験ではゲーム開始前に試験ページ内で試合シードを7に固定する。チームの抽選、実時間、描画速度などは固定対象外。実測時間の判定基準は変更していない。

## SP-079 単独試験

上記の依存関係と Chromium を準備し、ルートで以下を実行する。

```sh
node tools/build.mjs && node tests/sp079.mjs
```

コンクエストの本陣から出撃し、全体試験と同じ `tests/lib/sp079.mjs` で乗車、運転席の HUD、W による移動、助手席への移動、降車を検査する。単独実行時の画像は `test-results/SP-079/` に保存する。

走行は W を押した時点からゲーム内 2.2 秒（60 Hz で132ステップ）まで。描画フレームが期限をまたぐ場合、期限を超えない最後の計測値を使う。3 m を超えるまで待つ処理はない。90 秒の実時間上限は試験の停止を検出するためのもので、上限に達した場合は不合格になる。
