/** 曲をWAVに書き出す: npm run render -- [sfc|gba] <曲番号…|曲調名…> (省略時は全曲調を1曲ずつ。sfc でスーパーファミコン風、gba でゲームボーイアドバンス風) */
import { mkdirSync, writeFileSync } from 'node:fs';
import { compose, parseCode, STYLE_IDS } from '../src/composer';
import { CHIPS, renderSong, wavHeader } from '../src/render';

const all = process.argv.slice(2), chip = CHIPS.find((c) => all.includes(c)) ?? 'fc', args = all.filter((a) => a !== chip);
const list = (args.length ? args : STYLE_IDS).map((a) => (parseCode(a) ? a : `${a}-00001`));
mkdirSync('out', { recursive: true });
for (const code of list) {
  const t = Date.now(), c = parseCode(code)!, { pcm, fs, ch } = renderSong(compose(c.style, c.seed), { tempo: 1, mute: [], chip });
  writeFileSync(`out/${chip === 'fc' ? '' : `${chip}-`}${code}.wav`, Buffer.concat([Buffer.from(wavHeader(pcm.byteLength, fs, ch)), Buffer.from(pcm.buffer)]));
  console.log(code, `${(pcm.length / fs / ch).toFixed(1)}秒 (計算 ${((Date.now() - t) / 1000).toFixed(1)}秒)`);
}
