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

- `test-results/summary.md` と `results.json` に照合状況と結果、`environment.json` に実行条件、`shots/` に画像が残る。次回実行の前に別の場所へ保存する。
- [基準115件](cases.md)を全件照合し、標準実行で `complete: true` が完走。終了コードは全件合格で0、不合格・未完走で1。未登録の例外や未実行の項目は区別する。開始前停止には結果ファイルがないため、実行ごとに空の作業先を用いる。
- CPU・OS、Node.js、Playwright、Chromium、実測 WebGL レンダラー、直列実行、画面サイズ、コミット、シード、コマンドを記録する。Git 管理外での commit は null。比較用にはクリーンなコミットを使う。
- 自動対戦はシード7、処理時間は3、同一結果検査は11。ブラウザー試験ではゲーム開始前に試験ページ内で試合シードを7に固定する。チームの抽選、実時間、描画速度などは固定対象外。実測時間の判定基準は変更していない。
