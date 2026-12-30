/** 曲をWAVに書き出す: npm run render -- <曲番号…|曲調名…> (省略時は全曲調を1曲ずつ) */
import { mkdirSync, writeFileSync } from 'node:fs';
import { compose, parseCode, STYLE_IDS } from '../src/composer';
import { Player } from '../src/player';

const FS = 48000;
export function render(code: string): Float32Array {
  const c = parseCode(code)!, song = compose(c.style, c.seed), p = new Player(FS);
  let end = false, first = true;
  p.onsong = () => { if (!first) end = true; first = false; };
  p.load(song);
  const parts: Float32Array[] = [];
  while (!end) { const b = new Float32Array(1024); p.process(b); parts.push(b); }
  const out = new Float32Array(parts.length * 1024);
  parts.forEach((b, i) => out.set(b, i * 1024));
  return out;
}
export function wav(x: Float32Array): Buffer {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(FS, 24);
  b.writeUInt32LE(FS * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}
const args = process.argv.slice(2);
const list = (args.length ? args : STYLE_IDS).map((a) => (parseCode(a) ? a : `${a}-0000${1}`));
mkdirSync('out', { recursive: true });
for (const code of list) {
  const t = Date.now(), x = render(code);
  writeFileSync(`out/${code}.wav`, wav(x));
  console.log(code, `${(x.length / FS).toFixed(1)}秒 (計算 ${((Date.now() - t) / 1000).toFixed(1)}秒)`);
}
