/** 曲をWAVに書き出す: npm run render -- <曲番号…|曲調名…> (省略時は全曲調を1曲ずつ) */
import { mkdirSync, writeFileSync } from 'node:fs';
import { compose, parseCode, STYLE_IDS } from '../src/composer';
import { FS, renderSong, wavHeader } from '../src/render';

const args = process.argv.slice(2);
const list = (args.length ? args : STYLE_IDS).map((a) => (parseCode(a) ? a : `${a}-00001`));
mkdirSync('out', { recursive: true });
for (const code of list) {
  const t = Date.now(), c = parseCode(code)!, { pcm } = renderSong(compose(c.style, c.seed), { tempo: 1, mute: [] });
  writeFileSync(`out/${code}.wav`, Buffer.concat([Buffer.from(wavHeader(pcm.byteLength)), Buffer.from(pcm.buffer)]));
  console.log(code, `${(pcm.length / FS).toFixed(1)}秒 (計算 ${((Date.now() - t) / 1000).toFixed(1)}秒)`);
}
