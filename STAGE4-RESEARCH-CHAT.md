# 調査記録　チャットと定型文・修理の依頼

2027-01-01 JST に調べた。**調べと改訂案だけで、0.1.159のゲームには何も入れていない。** 他作品の名前と出典は、この記録だけに書く。改訂案は [STAGE4-CHAT-PLAN.md](STAGE4-CHAT-PLAN.md)。修理の依頼だけは、0.1.160で先に入れる。

## 1 本人の指示（2027-01-01 14:42）

- 定型文に、工兵へ修理を頼む項目を足す。
- あわせて、チャットと定型文の内容・仕様・設定を、今のゲームと今後の予定に合わせて見直す。まず現状を調べて改訂案を報告し、大きな作り替えは、案への承認の後。修理の依頼だけは、無理なく足せるなら先に入れてよい。
- 大規模戦の2作品のチャット・定型文・手短な伝え方を調べ、「確認できた仕組み」と「STRONGPOINT向けの推論」を分ける。

## 2 確認できた仕組み

「確かさ」の見方: 公式＝作った会社の文。解説＝記事や攻略の本。ウィキ＝遊んだ人が書くまとめ。声＝遊んだ人の投稿（人によって違う）。

### Battlefield

|分かったこと|出典|確かさ|
|---|---|---|
|歩兵の円の項目は、発見・進め・ついて来い・了解・否定・ありがとう・ごめん・乗せて・弾薬・衛生兵・援護|[Commo Rose](https://battlefield.fandom.com/wiki/Commo_Rose)、[6の伝え方と指揮の投稿](https://forums.ea.com/discussions/battlefield-franchise-discussion-en/chain-of-command-communication-and-commander-resources-for-battlefield-6/7062301)|ウィキと声|
|**乗り物に乗っている間は、円の項目が入れ替わる。** 乗せて→乗れ、衛生兵→修理してくれ、ついて来い→脱出しろ|同上|同上|
|分隊長の円は、攻めろ・守れ・動け・壊せ・ここを直せなど|1行目のウィキ|ウィキ|
|6: 1つのボタンで、短く押すと見ている物に合わせた印、長く押すと円（弾薬・衛生兵・ここを攻めろ）|[How to Ping in Battlefield 6](https://allthings.how/?p=6717)、[同じ題の解説](https://noping.com/blog/how-to-ping-in-battlefield-6)（2026-01-15）|解説|
|V: 分隊長は、拠点の印へ照準を合わせて印のボタンを押すと命令になる。命令の求めに何度も答えないと、分隊長が入れ替わる|[How to Play as a Squad Leader](https://www.ea.com/games/battlefield/news/how-to-play-as-a-squad-leader)|公式|
|2042: 命令に従った人に報酬を付ける形へ変えた（従う理由がなかったため）|[Squad Management and Squad Orders](https://www.ea.com/games/battlefield/battlefield-2042/news/dev-notes-squad-management-and-squad-orders)|公式|
|6: 黙らせる・さえぎる・通報が、人ごとにできる。通報には理由の種類がある。声のやり取りは記録して審査する|[Report a player](https://help.ea.com/en/articles/battlefield/battlefield-6/report-a-player)、[Voice chat moderation](https://help.ea.com/en/articles/battlefield/battlefield-6/voice-chat-moderation/)|公式|
|6: 近くの声は、およそ60mまで敵にも聞こえる。壁や乗り物で聞こえにくくなる|[How to use proximity chat](https://help.ea.com/en/articles/battlefield/battlefield-6/proximity-chat/)|公式|
|6: 円が意図せず開いて、その間に倒される、という苦情がある|[円が勝手に開く不具合の投稿](https://forums.ea.com/discussions/battlefield-6-technical-issues-en/commo-rose--ping-menu-activating-without-hitting-lb-/12738364)|声|

### BattleBit Remastered

|分かったこと|出典|確かさ|
|---|---|---|
|声の通り道は3つ（近くの人＝敵味方・分隊・分隊長どうし）。相手ごと（分隊長・味方・敵）に音量を分けて切れる|[How push to talk works](https://dotesports.com/?p=892800)、[近くの声の切り方](https://primagames.com/tips/how-to-turn-off-proximity-voice-chat-in-battlebit-remastered)|解説|
|文字のチャットは3つ（全体・チーム・分隊）に分かれ、別々のキー|[Basic PC Controls](https://gamepretty.com/battlebit-remastered-basic-pc-controls/)|解説|
|目標の印と分隊への命令は、分隊長だけ。敵の印は長押しの円|[Squad Leader Overview Guide](https://gameranx.com/?p=470902)（2023-07-14）、[Beginner's Guide](https://gamesfuze.com/guides/battlebit-remastered-beginners-guide/)|解説|
|敵・乗り物・目標への印で点が入る。分隊長の目標の印に合わせて動くと分隊の点が増え、土のう・補給の投下・出撃の印に使う|[How to play guide](https://battlebit.wiki.gg/wiki/How_to_play_guide_for_BattleBit)、[21 Keybinds](https://gameranx.com/?p=470288)（2023-07-07）|ウィキと解説|
|修理を頼む定型文があるかは、**確認できず**。あるともないとも書かない|—|—|

### ほかの作品

|分かったこと|出典|確かさ|
|---|---|---|
|円の定型文は、声を出せない人・言葉の違う人の助けになる。連投の荒らしを防ぐ間が要る|[Hell Let Looseの議論](https://steamcommunity.com/app/686810/discussions/0/2997669078627521875)|声|

## 3 STRONGPOINT向けの推論（事実ではない）

- 乗っている間だけ「衛生兵」が「修理」に入れ替わる形から、**「傷んだ乗り物が相手の時だけ、1か所が修理に変わる」形を考えた。** ただしSTRONGPOINTでは、乗り物の中でも負傷して衛生兵を呼ぶことがある。衛生兵の場所は変えず、戦闘中にいちばん急がない「ありがとう」の場所を使う。
- 円が意図せず開く苦情から、円を開く操作は今のまま（ボタンをずらす）にして、新しい長押しは足さない。円の中の円も使わない。
- 従う理由がないと命令が使われないことから、ボットが必ず返事をし、行けない理由も返す今の形を、修理にも使う。
- 近くの声・文字の3分け・通報は、相手が人の時だけ意味がある。オンラインの段階で入れる。
- スマホでは、文字を打つ間は動けず撃てない。戦闘中の文字は作らず、打てる場所を待合室・出撃画面・死亡後・試合の後に限る案にした。
- 修理の工兵は1人だけにする。全員が向かうと前線が空くため。危ない所（乗り物の25m以内に敵がいると知っている時）へは行かせず、行けないと返事をさせる。

## 4 使わなかった調べ

- 表や項目の名前だけの記事、動画の題だけで中身を確かめられない物は、根拠にしていない。
