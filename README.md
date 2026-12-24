# STRONGPOINT

物理とミリタリーシミュレーター寄りの大規模戦 FPS。スマホ（iPhone・Android）の横持ちで遊べます。

- PLAY でコンクエスト、ドミネーション、チームデスマッチを選べます。空き枠にはボットが入ります。
- SHOOTING RANGE で操作を練習できます。

- 遊ぶ: https://coconosuke.github.io/strongpoint/
- 版: v0.1.146
- 横持ち・ヘッドホン推奨

## ホーム画面に入れる
- iPhone: Safari で上のURLを開き、共有 →「ホーム画面に追加」。ホーム画面のアイコンから開くと全画面で遊べます。
- Android: Chrome で開き、メニュー →「ホーム画面に追加」（または「アプリをインストール」）。

ホーム画面のアプリと Claude の中で遊ぶ版は、保存（設定・コールサイン・装備・記録）が別々です。移すときは「設定 → その他 → 引き継ぎコード」を使ってください。

## ファイル
- `index.html` … ゲーム本体（音・画像を含めて1ファイル）
- `sw.js` `manifest.webmanifest` `icon-*.png` … ホーム画面のアプリ用
- `source-bundle.txt` … ソース一式。`node tools/unbundle.mjs source-bundle.txt <出力先>` で元のファイルに戻せます
- `DESIGN.md` … 設計メモ（仕様・数値・調整の記録）

