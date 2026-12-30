# ピコピコラジオ

ファミコン風の8-bit BGMを自動で作曲し、流し続けるWebアプリ。

```
npm install
npm run dev      # 開発
npm test         # テスト
npm run build    # dist/index.html に1ファイルで出力
npm run render -- cafe-00001 rain   # WAVを out/ に書き出して確認
```

| ファイル | 役割 |
|---|---|
| `src/styles.ts` | 曲調の定義(コード進行・リズム・伴奏型・配色・曲名)。**曲調を増やすときはここ** |
| `src/composer.ts` | 自動作曲。曲調とシード値から曲データを作る |
| `src/endings.ts` | 曲の終わり方(12種類)。曲調ごとの候補は `styles.ts` の `ends` |
| `src/arrange.ts` `src/theory.ts` | 伴奏・ベースの組み立て / 和音と音階 |
| `src/instruments.ts` | 音色とドラム(1/60秒ごとの音量・デューティ比・音程) |
| `src/apu.ts` | 音源(2A03)の再現 |
| `src/player.ts` | 1/60秒ごとに曲データを読んで音源を動かす |
| `src/worklet.ts` `src/engine.ts` | ブラウザの音声出力 |
| `src/scene.ts` | 曲データを風景として描く |

`styles.ts` や `composer.ts` を変えると、同じ曲番号でも別の曲になる。
文言や曲名に新しい漢字を足したら `tools/font.sh` でフォントを作り直す。

フォント: DotGothic16 (SIL Open Font License、`src/assets/DotGothic16-OFL.txt`)
