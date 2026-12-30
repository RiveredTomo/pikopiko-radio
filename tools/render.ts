/** 曲をWAVに書き出す: npm run render -- [sfc] <曲番号…|曲調名…> (省略時は全曲調を1曲ずつ。sfc を付けるとスーパーファミコン風) */
import { mkdirSync, writeFileSync } from 'node:fs';
import { compose, parseCode, STYLE_IDS } from '../src/composer';
import { renderSong, wavHeader } from '../src/render';

const all = process.argv.slice(2), chip = all.includes('sfc') ? 'sfc' : 'fc', args = all.filter((a) => a !== 'sfc');
const list = (args.length ? args : STYLE_IDS).map((a) => (parseCode(a) ? a : `${a}-00001`));
mkdirSync('out', { recursive: true });
for (const code of list) {
  const t = Date.now(), c = parseCode(code)!, { pcm, fs, ch } = renderSong(compose(c.style, c.seed), { tempo: 1, mute: [], chip });
  writeFileSync(`out/${chip === 'sfc' ? 'sfc-' : ''}${code}.wav`, Buffer.concat([Buffer.from(wavHeader(pcm.byteLength, fs, ch)), Buffer.from(pcm.buffer)]));
  console.log(code, `${(pcm.length / fs / ch).toFixed(1)}秒 (計算 ${((Date.now() - t) / 1000).toFixed(1)}秒)`);
}
