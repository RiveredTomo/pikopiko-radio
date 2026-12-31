# ピコピコラジオ

ファミコン・スーパーファミコン・ゲームボーイアドバンス風のBGMを自動で作曲し、流し続けるミュージックプレイヤーです。ブラウザで動き、iPhoneのホーム画面に追加するとアプリとして使えます。

**開く: https://riveredtomo.github.io/pikopiko-radio/**

## 使い方

- 再生を押すと、曲が自動で作られて流れ続けます。曲調は18種類から選べます。
- 音源は「ファミコン風」「スーパーファミコン風」「ゲームボーイアドバンス風」から選べます。同じ曲が、選んだ音源で鳴ります。
- ハートで曲をお気に入りに入れ、「これだけ流す」でお気に入りだけを流せます。
- スリープタイマーは、時間が来たあと、その曲の終わりで止まります。
- 曲番号(例 `cafe-00001`)を入れると、いつでも同じ曲が鳴ります。
- ロック画面やイヤホンのボタンで、再生・停止・曲送りができます。

### iPhoneに入れる

1. Safariで上のページを開きます。
2. 共有ボタンから「ホーム画面に追加」を選びます。
3. ホーム画面のアイコンから開きます。2回目からは通信なしでも開けます。

お気に入りと設定は端末の中にだけ保存します。Safariとホーム画面のアプリでは保存先が別なので、お気に入りは追加した後に登録してください。

## 仕組み

曲は乱数と音楽の規則で作曲し、選んだゲーム機の音源を模した計算で1曲ずつ音声データにしてから、標準の `audio` 要素で鳴らします。画面を消すと止まりやすい Web Audio は使いません。約5曲を1本につないで流し、次の組へは曲の終わりの無音の間に切り替えます。

| ファイル | 役割 |
| --- | --- |
| `src/styles.ts` `src/styles2.ts` `src/scales.ts` `src/theory.ts` | 曲調の定義、音階、和音 |
| `src/composer.ts` `src/arrange.ts` `src/endings.ts` | 作曲、伴奏づけ、曲の終わり方 |
| `src/apu.ts` `src/instruments.ts` `src/player.ts` | ファミコン風: 音源の再現、音色、演奏ドライバ |
| `src/pcm/tones.ts` `src/pcm/setup.ts` `src/pcm/band.ts` | 録音音源の楽器、曲調ごとの割り当て、共通の演奏 |
| `src/pcm/sfc.ts` | スーパーファミコン風: 8音、ガウス補間、残響 |
| `src/pcm/gba.ts` | ゲームボーイアドバンス風: 16kHz・8ビットの録音音源と、内蔵のゲームボーイ音源 |
| `src/render.ts` `src/render.worker.ts` | 曲を音声データにする |
| `src/deck.ts` | 音声をつないで途切れなく再生する |
| `src/radio.ts` | 曲順、作りため、スリープ、ロック画面の操作 |
| `src/store.ts` | 設定・お気に入りの保存 |
| `src/scene.ts` `src/main.ts` | ドット絵の風景、画面 |
| `src/sw.js` | 通信なしで開くための保存 |

`src/styles.ts` や `src/composer.ts` を変えると、同じ曲番号でも別の曲になります。お気に入りの曲も変わるので注意してください。

楽器の音は、すべて計算で作った波形です。録音した音や、ゲームから取り出した音は使っていません。

## 開発

```bash
npm install
npm run dev                       # 開発用に開く
npm test                          # テスト
npm run render -- cafe-00001      # 曲をWAVに書き出す(out/)
npm run render -- sfc cafe-00001  # 別の音源で書き出す(sfc / gba)
npm run images                    # アイコンとロック画面の絵を描き直す
npm run deploy                    # GitHub Pagesに公開する
```

画面の文言に新しい漢字を足したら、`tools/font.sh` でフォントを作り直してください。

フォント: DotGothic16 (SIL Open Font License、`public/DotGothic16-OFL.txt`)
