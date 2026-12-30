/** アプリのアイコンと、ロック画面に出す曲調ごとの絵を描く: npm run images */
import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { BIRD, CHICK } from '../src/scene';
import { STYLES, type Style } from '../src/styles';

const N = 64;
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function png(px: string[], scale: number): Buffer {
  const S = N * scale, raw = Buffer.alloc((S * 3 + 1) * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) raw.set(rgb(px[Math.floor(y / scale) * N + Math.floor(x / scale)]), y * (S * 3 + 1) + 1 + x * 3);
  const chunk = (type: string, data: Buffer) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(S, 0); head.writeUInt32BE(S, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function draw({ pal, orb }: Style): string[] {
  const px: string[] = Array(N * N).fill(pal.sky[pal.sky.length - 1]);
  const rect = (c: string, x: number, y: number, w: number, h: number) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < N && j < N) px[j * N + i] = c; };
  const sprite = (s: string[], x: number, y: number, k: number, c: Record<string, string>) => s.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') rect(c[ch], x + i * k, y + j * k, k, k); }));
  pal.sky.forEach((c, i) => { rect(c, 0, i * 13, N, 13); if (i) for (let x = 0; x < N; x += 2) { rect(pal.sky[i - 1], x, i * 13, 1, 1); rect(pal.sky[i - 1], x + 1, i * 13 + 1, 1, 1); } });
  if (orb !== 'none') for (let y = -6; y <= 6; y++) { const w = Math.floor(Math.sqrt(36 - y * y) + 0.5); rect(pal.orb, 50 - w, 13 + y, w * 2, 1); }
  // メロディの段と、それを追う2羽
  [[0, 44], [11, 38], [22, 42], [33, 36], [44, 30], [55, 34]].forEach(([x, y]) => { rect(pal.lead, x, y, 10, 4); });
  rect(pal.edge, 0, 53, N, 3); rect(pal.ground, 0, 56, N, 8);
  const c = { w: '#fcfcfc', o: '#181020', k: '#181020', y: '#fc9838', g: '#b8c0d8', m: pal.chick ?? '#fcd848', n: pal.chick ? '#3c78b8' : '#e09830' };
  sprite(BIRD[0], 27, 17, 2, c); sprite(CHICK[1], 6, 23, 2, c);
  return px;
}
mkdirSync('public/art', { recursive: true });
for (const s of STYLES) writeFileSync(`public/art/${s.id}.png`, png(draw(s), 8));
const icon = draw(STYLES[0]);
writeFileSync('public/icon-192.png', png(icon, 3)); writeFileSync('public/icon-512.png', png(icon, 8));
