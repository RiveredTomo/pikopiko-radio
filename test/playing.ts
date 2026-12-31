import { describe, expect, it } from 'vitest';
import { compose } from '../src/composer';
import { namesOf } from '../src/pcm/setup';
import { FS, regsAt, renderSong, type Chip } from '../src/render';
import { STYLES } from '../src/styles';
import type { Song } from '../src/types';

/** 鳴り始めの0.5秒で、fの前後1半音のうちいちばん強い高さを探し、fからのずれをセントで返す。はじく楽器はすぐ消えるので早めに測る */
function offset(pcm: Int16Array, fs: number, f: number) {
  const N = fs / 2, x = Float64Array.from({ length: N }, (_, i) => (pcm[(1600 + i) * 2] + pcm[(1600 + i) * 2 + 1]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)));
  let best = 0, cents = 99;
  for (let c = -100; c <= 100; c += 5) {
    const k = 2 * Math.cos((2 * Math.PI * f * 2 ** (c / 1200)) / fs); let a = 0, b = 0;
    for (let i = 0; i < N; i++) { const y = x[i] + k * a - b; b = a; a = y; }
    const m = a * a + b * b - k * a * b;
    if (m > best) { best = m; cents = c; }
  }
  return best > 0 ? cents : NaN;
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
        const at = (o: Partial<Song>, n: number) => { const r = renderSong({ ...s, ...none, ...o }, { tempo: 1, mute: [], chip }); return Math.abs(offset(r.pcm, r.fs, 440 * 2 ** ((n - 69) / 12))); };
        expect(at({ p1: [{ ...note, n: 69 }] }, 69), `${id} メロディ`).toBeLessThanOrEqual(20);
        expect(at({ tri: [{ ...note, n: 45 }] }, 45), `${id} ベース`).toBeLessThanOrEqual(25);
      }
    });
    it('同じ曲は何度作っても同じ音になり、消音したパートは鳴らない', () => {
      const song = compose('cafe', 5), opt = { tempo: 1.3, chip };
      expect(renderSong(song, { ...opt, mute: [] }).pcm).toEqual(renderSong(song, { ...opt, mute: [] }).pcm);
      expect(renderSong(song, { ...opt, mute: [true, true, true, true] }).pcm.every((v) => v === 0)).toBe(true);
    });
  });
}
