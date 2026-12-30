import { describe, expect, it } from 'vitest';
import { compose } from '../src/composer';
import { INST } from '../src/instruments';
import { FS, regsAt, renderSong } from '../src/render';
import { pick, namesOf, setupOf } from '../src/sfc/setup';
import { brr, HITS, SR, tone, TONES } from '../src/sfc/tones';
import { STYLES } from '../src/styles';

describe('スーパーファミコン風の楽器', () => {
  it('どの曲調でも、すべての音色に楽器が割り当ててある', () => {
    for (const { id } of STYLES) {
      expect(TONES, id).toContain(setupOf(id).bass);
      // bass は低音専用で、曲調ごとに決めた楽器を使う
      for (const i of Object.keys(INST).filter((x) => x !== 'bass')) expect(TONES, `${id} ${i}`).toContain(pick(id, i));
    }
  });
  it('正しい高さで鳴り、くり返しの継ぎ目で音が飛ばない', () => {
    for (const id of TONES) for (const n of [48, 60, 79, 91]) {
      const t = tone(id, n), P = SR / t.hz, a = t.loop;
      // 1周期ずらした波形とよく重なる = 基準の高さが合っている
      let xy = 0, xx = 0, step = 0;
      for (let i = a; i < t.end - P; i++) { xy += t.data[i] * t.data[i + P]; xx += t.data[i] ** 2; }
      for (let i = a; i < t.end - 1; i++) step = Math.max(step, Math.abs(t.data[i + 1] - t.data[i]));
      if (t.end - a > P) expect(xy / xx, `${id} ${n}`).toBeGreaterThan(0.8);
      expect(Math.abs(t.data[a] - t.data[t.end - 1]), `${id} ${n}`).toBeLessThan(step * 1.3 + 0.005);
    }
  });
  it('打楽器は最後に消える', () => {
    for (const h of HITS) { const t = tone(`hit:${h}`); expect(Math.abs(t.data[t.end - 1]), h).toBeLessThan(0.02); }
  });
  it('4ビット圧縮をしても、元の波形に近い', () => {
    const x = Float64Array.from({ length: 1600 }, (_, i) => Math.sin(i / 9) * 0.7), y = brr(x);
    const err = Math.sqrt(x.reduce((a, v, i) => a + (v - y[i]) ** 2, 0) / x.length);
    expect(err).toBeGreaterThan(0); expect(err).toBeLessThan(0.02);
  });
});
describe('スーパーファミコン風の演奏', () => {
  it.each(STYLES.map((s) => s.id))('%s: 長さはファミコン風と同じで、割れず、終わりは無音になる', (id) => {
    const song = compose(id, 321), opt = { tempo: 1.3, mute: [] }, a = renderSong(song, { ...opt, chip: 'fc' }), b = renderSong(song, { ...opt, chip: 'sfc' });
    const N = b.pcm.length / 2, sec = N / b.fs;
    expect([b.fs, b.ch]).toEqual([SR, 2]);
    expect(Math.abs(sec - a.pcm.length / FS)).toBeLessThan(0.05);
    let peak = 0, tail = 0, side = 0, over = 0;
    for (let i = 0; i < N; i++) {
      const v = Math.max(Math.abs(b.pcm[i * 2]), Math.abs(b.pcm[i * 2 + 1]));
      peak = Math.max(peak, v); if (v > 0.8 * 32767) over++; if (i > N - b.fs * 0.9) tail = Math.max(tail, v);
      side = Math.max(side, Math.abs(b.pcm[i * 2] - b.pcm[i * 2 + 1]));
    }
    expect(peak).toBeGreaterThan(8000); expect(peak).toBeLessThanOrEqual(32767); expect(over / N).toBeLessThan(0.002);
    expect(tail).toBe(0); expect(side).toBeGreaterThan(1500);
    // 画面の動きが、どちらの音源でも同じ位置を指す
    for (const t of [2, sec / 2, sec - 3]) expect(Math.abs(regsAt(b.frames, t, 1.3).pos - regsAt(a.frames, t, 1.3).pos)).toBeLessThan(0.6);
    expect(namesOf(song).every((x) => x.length > 0)).toBe(true);
  });
  it('同じ曲は何度作っても同じ音になり、消音したパートは鳴らない', () => {
    const song = compose('cafe', 5), opt = { tempo: 1.3, chip: 'sfc' as const };
    expect(renderSong(song, { ...opt, mute: [] }).pcm).toEqual(renderSong(song, { ...opt, mute: [] }).pcm);
    expect(renderSong(song, { ...opt, mute: [true, true, true, true] }).pcm.every((v) => v === 0)).toBe(true);
  });
});
