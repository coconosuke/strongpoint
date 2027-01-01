# 調査記録　制圧（弾と爆発で押さえ込む・押さえ込まれる）

2027-01-01 JST に調べ、測って決めた（作業22、0.1.160）。他作品の名前と出典は、この記録だけに書く。実装の記録は [STAGE4-BUILD.md の29章](STAGE4-BUILD.md#work22)、決まりは [DESIGN.md の作業22](DESIGN.md)。

## 1 本人の指示（2027-01-01 14:38）

- 制圧を、歩兵の銃・乗り物の武器・爆発物のすべてに、共通の仕組みで入れる。遠距離AI（0.1.159）とは計測を分け、次の版にする。
- 実装の前に、大規模戦の2作品と、現実の銃・弾・爆発を調べ、「確認できた仕組み」「現実の現象」「STRONGPOINT向けの推論」を分ける。記事名・URL・調べた日は、この記録だけに残す。
- 画面を暗くするだけ・命中率を一律に下げるだけにしない。スマホの小さい画面で状況が分からなくならず、操作できなくなったり、理不尽に何もできなくなったりしない強さにする。必要なら強さの設定。
- ボットも同じ制圧を受ける。正確に撃ち続けも、完全に何もできなくもならない。味方と自分の射撃の扱いも決める。

## 2 確認できた仕組み（ほかの作品）

調べた日は、どれも 2027-01-01。「確かさ」の見方: 公式＝作った会社の文。解説＝記事や攻略の本。ウィキ＝遊んだ人が書くまとめ。声＝遊んだ人の投稿（人によって違う）。

### Battlefield

|分かったこと|出典|確かさ|
|---|---|---|
|3: 近くを弾が通ると、画面がぼける・照準の揺れが大きくなる・腰だめの広がりと反動と弾の散りが増える。自然回復も止まる。1.04で大幅に強め、苦情を受けて1.05で半分へ戻した。軽い車両の機関銃は対象外|[Suppression](https://battlefield.fandom.com/wiki/Suppression)|ウィキ|
|4: 近い距離では弱くした。散りではなく照準の揺れが中心で、腕があれば撃ち返せる形へ|[Suppression Mechanic Is Redesigned](https://games.softpedia.com/blog/Battlefield-4-s-Suppression-Mechanic-Is-Redesigned-Says-DICE-376374.shtml)、[The Road to Battlefield 4: Tweaked to the Core](https://ea.com/en-gb/news/road-to-battlefield-4-tweaked-core-field-upgrade)（2013-08-15）、[Battlefield 4 tips: Suppressive Fire](https://www.ea.com/en-gb/news/battlefield-4-tips-surpressive-fire)|公式と記事|
|4: 春の更新で、近い距離の制圧をさらに減らした|[Spring update](https://pcgamer.com/battlefield-4-spring-update/3)|記事|
|6: 数秒の間、自然回復が始まらないだけ。画面や精度には影響しない。およそ5mまでの弾|[How to suppress enemies with LMGs](https://dotesports.com/battlefield/news/suppress-enemies-with-lmgs-battlefield-6)、[4 Hidden Mechanics](https://comicbook.com/gaming/list/mastering-these-4-hidden-mechanics-in-battlefield-6-will-improve-your-gameplay-instantly/)|解説|
|6: 効いているか分からない・狙撃手を止められない、という不満|[Suppression needs changed](https://forums.ea.com/discussions/battlefield-6-general-discussion-en/suppression-needs-changed/12755629)、[狙撃手についての議論](https://forums.ea.com/discussions/battlefield-6-general-discussion-en/snipers-devs-does-it-not-compute/12931269/replies/12938203)|声|

### BattleBit Remastered

|分かったこと|出典|確かさ|
|---|---|---|
|軽い制圧はあるが、見た目だけ。機関銃で撃たれると画面が少しぼける|[Why are the LMG so bad?](https://steamcommunity.com/app/671860/discussions/4/3806155895404857704/)、[LMG Bipod does it work at all?](https://steamcommunity.com/app/671860/discussions/4/6717729343882960535/)（どちらも2023年）|声|
|そばに弾が落ちると、画面のふちの暗がりが少し大きくなる。弾は散らない。制圧の点数はない|[Add Suppression Scores](https://steamcommunity.com/app/671860/discussions/4/3805028278538801734/)（2023年）|声|
|作った側の文は見つからなかった。「制圧がない」と書く投稿もあり、遊んだ人の間でも言うことが分かれている|[Why are LMG's so bad?](https://steamcommunity.com/app/671860/discussions/4/3827550902580486233)|**公式には確認できず**|

### ほかの作品

|分かったこと|出典|確かさ|
|---|---|---|
|Squad 10.5.2（2026-08-12）: 全画面のぼかしをやめ、まん中は隠さず、まわりが暗くなる（視野が狭まる）形へ。爆発は別の見え方。狙撃銃と大口径の小銃は、そばを通った時の制圧が大きい|[更新の記録1](https://gamemonitoring.net/users/news/84209)、[更新の記録2](https://gamemonitoring.net/users/news/84243)|更新の文の写し|
|Project Reality: 近くの着弾と通過で、画面が白黒になり少しぼける・音がこもる。弾が止まって1〜2秒で戻る。口径や爆発の大きさで長さは変わらない|[Weak suppression mechanics](https://steamcommunity.com/app/393380/discussions/6/1700541698689693898)、[開発者の回答](https://forum.realitymod.org/viewtopic.php?p=2224023)|声と、作った人の投稿|
|Hell Let Loose: 画面の揺れで照準がずらされるのが不快。流れ弾でも乱される。ぼかしはよい|[Suppression Screen Shake Needs To Be Removed](https://steamcommunity.com/app/686810/discussions/0/3110277460805517246)|声|

## 3 現実の現象

|分かったこと|出典|
|---|---|
|撃たれる人の実験（1970年から17か月。1972年の報告）: 制圧を起こす主な物は、通り過ぎる弾の音の大きさ・近さと数・着弾の見え方と音。横へ外れた距離が大きいほど、調べた範囲では直線的に下がる。撃つ量にほぼ比例して上がる。比べた中でいちばん危ないと感じたのは、12.7mmの機関銃。**数の表は画像で、読み取れていない**|[AD0519874](https://apps.dtic.mil/sti/pdfs/AD0519874.pdf)|
|その後の研究の見直し: 「危ないと感じる度合い」は弾の音の特徴で決まり、運動エネルギーとの関係が深い|[ADA071116](https://apps.dtic.mil/sti/pdfs/ADA071116.pdf)|
|音より速い弾の、裂くような音: 強さは弾の速さと太さで増し、外れた距離と弾の長さで減る。近くでは、耳を守っていない人に害のある大きさ|[CDC 217132](https://stacks.cdc.gov/view/cdc/217132/cdc_217132_DS1.pdf)|
|砲撃などの制圧: 爆発の点からの距離と、同じ大きさに直した火薬の量で、反応する人の割合が決まる|[ADA081134](https://apps.dtic.mil/sti/tr/pdf/ADA081134.pdf)|
|手榴弾の音を出す訓練用の物でも、屋外で、いちばん大きい所が178dB。部屋の中は、形と家具で変わる|[ADB076968](https://apps.dtic.mil/sti/pdfs/ADB076968.pdf)|
|撃ち合いの中の人の感じ方（警察官80人・113件）: 音が小さく聞こえた人が82%、視野が狭くなった人が51%|[Police Officers' Perceptual Distortions During Lethal Force Situations](https://www.ojp.gov/ncjrs/virtual-library/abstracts/police-officers-perceptual-distortions-during-lethal-force)（2009年）|

## 4 STRONGPOINT向けの推論（事実ではない）

- **強さは、弾の重さと速さ（運動エネルギー）で決める。** 「危ないと感じる度合い」と運動エネルギーの関係から。銃ごとの表を作らずに済み、新しい銃や口径にもそのまま使える。べき（0.35乗）と、届く距離（5.56mmで1.7m、12.7mmで3.7m）は、試して決めた数。
- **外れた距離に比例して弱める。** 実験で、直線的に下がったため。
- **1発は小さく、続けると積み重なる。** 撃つ量に比例したため。機関銃の役目が出る。流れ弾1発で照準を乱さない、という遊んだ人の不満にも合う。
- **散りはほとんど増やさず、照準の震えを中心にする。** 狙いどおりに撃っても外れる形は、どの作品でも嫌われている。震えは、指で合わせ直せる速さと大きさ（最大でも0.7度）にする。
- **画面は、まん中をそのまま残し、ふちだけをぼかす。暗くはしない。** 視野が狭まる感じ方（51%）を、スマホでも状況が分かる形にした。全画面のぼかしと暗転は使わない。
- **音をこもらせる。** 音が小さく聞こえる感じ方（82%）から。足音が消えないよう、低い音は残す。
- **爆発は、火薬の量の3乗根で直した距離で決める。** 圧力の届く距離の決まりと、砲撃の制圧の式から。火薬の量の表にない物は、傷の届く距離から見積もる。
- **物陰は半分、同じ建物の中は強く。** 壁ごしは、くぐもった音だけになる。部屋の中は、音と圧が跳ね返る。半分・1.25倍は、試して決めた数。
- **味方と自分の弾では上がらない。** 味方の後ろから撃つのが、大規模戦ではふつうのため。音と揺れは出る。
- **自然回復を止める形は使わない。** STRONGPOINTには自然回復がない。
- ボットは、照準の震えを同じ式で受ける。そのうえで、隠れる時間を延ばす・伏せる・撃つのを途切れさせる。隠れ続けるのは3秒まで、伏せるのは2秒までにして、動けなくならないようにする。

## 5 使わなかった調べ

- 「BattleBitの更新で制圧の効果を足した」という更新の記録は、開いて確かめると別のゲームの物だった（SteamDBの19108799）。使っていない。
- BONELABの改造の説明は、大規模戦ではないので、参考にしていない。
