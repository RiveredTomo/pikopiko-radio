import { describe, expect, it } from 'vitest';
import { compose } from '../src/composer';
import { namesOf } from '../src/pcm/setup';
import { FS, regsAt, renderSong, type Chip } from '../src/render';
import { STYLES } from '../src/styles';
import type { Song } from '../src/types';

/** 1周波数の強さ(Goertzel)。左右を足した音の、1秒目から1秒間 */
function power(pcm: Int16Array, fs: number, f: number) {
  const k = 2 * Math.cos((2 * Math.PI * f) / fs); let a = 0, b = 0;
  for (let i = 0; i < fs; i++) { const v = (pcm[(fs + i) * 2] + pcm[(fs + i) * 2 + 1]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / fs)), c = v + k * a - b; b = a; a = c; }
  return Math.sqrt(a * a + b * b - k * a * b);
}
/** ステレオの音源に共通のテスト */
export function playing(name: string, chip: Chip) {
  describe(`${name}の演奏`, () => {
    it.each(STYLES.map((s) => s.id))('%s: 長さはファミコン風と同じで、割れず、終わりは無音になる', (id) => {
      const song = compose(id, 321), opt = { tempo: 1.3, mute: [] }, a = renderSong(song, { ...opt, chip: 'fc' }), b = renderSong(song, { ...opt, chip });
      const N = b.pcm.length / 2, sec = N / b.fs;
      expect([b.fs, b.ch]).toEqual([32000, 2]);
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
      expect(b.frames.every(Number.isFinite)).toBe(true);
      expect(namesOf(song, chip).every((x) => x.length > 0)).toBe(true);
    });
    it('メロディもベースも、正しい高さで鳴る', () => {
      for (const { id } of STYLES) {
        const s = compose(id, 1), none = { rows: 48, p1: [], p2: [], tri: [], noise: [], chords: [], fade: undefined, rit: undefined };
        const note = { ...s.p1[0], r: 0, l: 48, s: 0, a: undefined };
        const at = (o: Partial<Song>, n: number) => { const r = renderSong({ ...s, ...none, ...o }, { tempo: 1, mute: [], chip }), f = 440 * 2 ** ((n - 69) / 12); return Math.min(power(r.pcm, r.fs, f) / power(r.pcm, r.fs, f * 2 ** (1 / 12)), power(r.pcm, r.fs, f) / power(r.pcm, r.fs, f / 2 ** (1 / 12))); };
        expect(at({ p1: [{ ...note, n: 69 }] }, 69), `${id} メロディ`).toBeGreaterThan(8);
        expect(at({ tri: [{ ...note, n: 45 }] }, 45), `${id} ベース`).toBeGreaterThan(8);
      }
    });
    it('同じ曲は何度作っても同じ音になり、消音したパートは鳴らない', () => {
      const song = compose('cafe', 5), opt = { tempo: 1.3, chip };
      expect(renderSong(song, { ...opt, mute: [] }).pcm).toEqual(renderSong(song, { ...opt, mute: [] }).pcm);
      expect(renderSong(song, { ...opt, mute: [true, true, true, true] }).pcm.every((v) => v === 0)).toBe(true);
    });
  });
}
