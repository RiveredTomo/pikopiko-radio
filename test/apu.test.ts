import { describe, expect, it } from 'vitest';
import { Apu, hz, pulsePeriod, triPeriod } from '../src/apu';
import { compose } from '../src/composer';
import { Player } from '../src/player';
import { FS as OUT, regsAt, renderSong, wavHeader } from '../src/render';

const FS = 48000;
/** 1周波数の強さ(Goertzel) */
function power(x: Float32Array, f: number) {
  const k = 2 * Math.cos((2 * Math.PI * f) / FS); let a = 0, b = 0;
  x.forEach((v, i) => { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length); const c = v * w + k * a - b; b = a; a = c; });
  return Math.sqrt(a * a + b * b - k * a * b) / x.length;
}
function run(set: (a: Apu) => void, n = FS / 2) {
  const a = new Apu(FS); set(a);
  for (let i = 0; i < FS / 4; i++) a.next();
  return Float32Array.from({ length: n }, () => a.next());
}
describe('音源', () => {
  it('矩形波と三角波が正しい高さで鳴る', () => {
    const p = run((a) => { a.p[0].per = pulsePeriod(69); a.p[0].vol = 15; });
    expect(power(p, 440)).toBeGreaterThan(power(p, 415) * 50);
    expect(power(p, 440)).toBeGreaterThan(power(p, 466) * 50);
    const t = run((a) => { a.tri.per = triPeriod(45); a.tri.on = true; });
    expect(power(t, 110)).toBeGreaterThan(power(t, 220) * 20);
  });
  it('デューティ比で倍音が変わる(50%は偶数倍音がない)', () => {
    const f = 1789773 / (16 * (pulsePeriod(57) + 1));
    const d50 = run((a) => { a.p[0].per = pulsePeriod(57); a.p[0].vol = 15; a.p[0].duty = 2; });
    const d25 = run((a) => { a.p[0].per = pulsePeriod(57); a.p[0].vol = 15; a.p[0].duty = 1; });
    expect(power(d50, f * 2)).toBeLessThan(power(d50, f) * 0.03);
    expect(power(d25, f * 2)).toBeGreaterThan(power(d25, f) * 0.4);
  });
  it('折り返しノイズが十分小さい', () => {
    const per = pulsePeriod(96), f = 1789773 / (16 * (per + 1));
    const x = run((a) => { a.p[0].per = per; a.p[0].vol = 15; }, FS);
    const base = power(x, f);
    for (let k = 13; k < 60; k += 2) { // 24kHzを超える倍音が折り返す位置
      const al = Math.abs(((k * f + FS / 2) % FS) - FS / 2);
      if (Math.abs(al / f - Math.round(al / f)) < 0.05 || al < 100) continue;
      expect(20 * Math.log10(power(x, al) / base), `${k}倍音`).toBeLessThan(-45);
    }
  });
  it('音程の誤差は使用音域で小さい', () => {
    for (let n = 45; n <= 90; n++) {
      const cents = 1200 * Math.log2(1789773 / (16 * (pulsePeriod(n) + 1)) / hz(n));
      expect(Math.abs(cents), `${n}`).toBeLessThan(12);
    }
  });
});
describe('演奏ドライバ', () => {
  /** 指定の秒数か、曲が終わるまで鳴らす */
  const play = (p: Player, sec = Infinity) => { let n = 0; while (n < sec * FS && !p.ended) { p.next(); n++; } return n / FS; };
  it('フェードアウトは少しずつ小さくなり、最後は無音', () => {
    let song = compose('drive', 0);
    for (let i = 1; !song.fade; i++) song = compose('drive', i);
    const p = new Player(FS, song, 8), [a, b] = song.fade!, vol: number[][] = [[], [], [], []];
    p.onframe = (r) => { if (r.pos >= a) vol[Math.min(3, Math.floor(((r.pos - a) / (b - a)) * 3))].push(r.p1[1]); };
    play(p);
    const max = vol.map((x) => Math.max(0, ...x));
    expect(max[0]).toBeGreaterThan(max[1]); expect(max[1]).toBeGreaterThan(max[2]); expect(max[3]).toBe(0);
  });
  it('ミュートしたチャンネルは鳴らない', () => {
    const p = new Player(FS, compose('morning', 5), 1, [true, true, true, true]);
    let max = 0; p.onframe = (r) => { max = Math.max(max, r.p1[1], r.p2[1], r.tri[1], r.noise[1]); };
    play(p, 8);
    expect(max).toBe(0);
  });
});
describe('音声への書き出し', () => {
  const song = compose('waltz', 1), a = renderSong(song, { tempo: 1, mute: [], chip: 'fc' }), sec = a.pcm.length / OUT;
  it('曲の最後まで入り、音が割れず、前後は無音でつながる', () => {
    let peak = 0; for (const v of a.pcm) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeGreaterThan(32767 * 0.3); expect(peak).toBeLessThan(32767);
    expect(regsAt(a.frames, sec, 1).pos).toBeGreaterThan(song.rows - 1);
    expect(Math.abs(a.pcm[0])).toBeLessThan(40);
    // 次の曲へ早めに切り替えても音が欠けないよう、最後の1秒弱は無音
    const tail = a.pcm.subarray(a.pcm.length - Math.round(OUT * 0.9));
    let end = 0; for (const v of tail) end = Math.max(end, Math.abs(v));
    expect(end).toBeLessThan(60);
  });
  it('テンポを上げるとその分短くなり、画面用の記録も同じ場所を指す', () => {
    const b = renderSong(song, { tempo: 1.3, mute: [], chip: 'fc' }), fast = b.pcm.length / OUT;
    expect(sec / fast).toBeCloseTo(1.3, 2);
    for (const t of [0.1, 0.5, 0.9]) expect(Math.abs(regsAt(b.frames, fast * t, 1.3).pos - regsAt(a.frames, sec * t, 1).pos)).toBeLessThan(0.6);
  });
  it('WAVのヘッダーが正しい', () => {
    const v = new DataView(wavHeader(1000)), text = (i: number) => String.fromCharCode(...[0, 1, 2, 3].map((k) => v.getUint8(i + k)));
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect([v.getUint32(4, true), v.getUint16(22, true), v.getUint32(24, true), v.getUint32(28, true), v.getUint16(34, true), v.getUint32(40, true)]).toEqual([1036, 1, OUT, OUT * 2, 16, 1000]);
  });
});
