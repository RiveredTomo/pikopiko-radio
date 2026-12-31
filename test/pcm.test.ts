import { describe, expect, it } from 'vitest';
import { INST } from '../src/instruments';
import { bassOf, pick } from '../src/pcm/setup';
import { brr, HITS, RATE, tone, TONES } from '../src/pcm/tones';
import { STYLES } from '../src/styles';

describe('録音音源の楽器', () => {
  it('どの曲調でも、すべての音色に楽器が割り当ててある', () => {
    const ok = (x: string) => TONES.includes(x) || /^psg:[012w]$/.test(x);
    for (const { id } of STYLES) for (const chip of ['sfc', 'gba'] as const) {
      expect(ok(bassOf(id, chip)), id).toBe(true);
      // bass は低音専用で、曲調ごとに決めた楽器を使う
      for (const i of Object.keys(INST).filter((x) => x !== 'bass')) expect(ok(pick(id, i, chip)), `${id} ${i}`).toBe(true);
    }
  });
  it('正しい高さで鳴り、くり返しの継ぎ目で音が飛ばない', () => {
    for (const codec of ['brr', 'pcm8'] as const) for (const id of TONES) for (const n of [48, 60, 79, 91]) {
      const t = tone(id, n, codec), P = RATE[codec] / t.hz, a = t.loop;
      // 1周期ずらした波形とよく重なる = 基準の高さが合っている
      let xy = 0, xx = 0, step = 0;
      for (let i = a; i < t.end - P; i++) { xy += t.data[i] * t.data[i + P]; xx += t.data[i] ** 2; }
      for (let i = a; i < t.end - 1; i++) step = Math.max(step, Math.abs(t.data[i + 1] - t.data[i]));
      if (t.end - a > P) expect(xy / xx, `${id} ${n}`).toBeGreaterThan(0.8);
      expect(Math.abs(t.data[a] - t.data[t.end - 1]), `${id} ${n}`).toBeLessThan(step * 1.3 + 0.005);
    }
  });
  it('打楽器は最後に消える', () => {
    for (const codec of ['brr', 'pcm8'] as const) for (const h of HITS) { const t = tone(`hit:${h}`, 60, codec); expect(Math.abs(t.data[t.end - 1]), h).toBeLessThan(0.02); }
  });
  it('4ビット圧縮をしても、元の波形に近い', () => {
    const x = Float64Array.from({ length: 1600 }, (_, i) => Math.sin(i / 9) * 0.7), y = brr(x);
    const err = Math.sqrt(x.reduce((a, v, i) => a + (v - y[i]) ** 2, 0) / x.length);
    expect(err).toBeGreaterThan(0); expect(err).toBeLessThan(0.02);
  });
});
