import { describe, expect, it } from 'vitest';
import { Apu, hz, pulsePeriod, triPeriod } from '../src/apu';
import { compose } from '../src/composer';
import { Player } from '../src/player';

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
  it('曲の終わりで次の曲へ続き、音が割れない', () => {
    const p = new Player(FS), a = compose('waltz', 1), b = compose('dance', 2);
    const got: string[] = []; p.onsong = (c) => { got.push(c); if (got.length === 1) p.queue(b); };
    p.tempo = 1.3; p.load(a);
    const out = new Float32Array(4800); let peak = 0, t = 0;
    while (got.length < 2 && t < 200) { p.process(out); t += 0.1; for (const v of out) peak = Math.max(peak, Math.abs(v)); }
    expect(got).toEqual([a.code, b.code]);
    expect(peak).toBeGreaterThan(0.2); expect(peak).toBeLessThan(1);
  });
  it('手動の切り替えは0.3秒以内', () => {
    const p = new Player(FS), got: string[] = []; p.onsong = (c) => got.push(c);
    p.load(compose('rain', 1)); p.process(new Float32Array(FS)); p.load(compose('jazz', 1));
    p.process(new Float32Array(FS * 0.3));
    expect(got.length).toBe(2);
  });
  it('フェードアウトは少しずつ小さくなり、最後は無音', () => {
    let song = compose('drive', 0);
    for (let i = 1; !song.fade; i++) song = compose('drive', i);
    const p = new Player(FS), [a, b] = song.fade!, vol: number[][] = [[], [], [], []];
    p.tempo = 8; p.onframe = (r) => { if (r.pos >= a) vol[Math.min(3, Math.floor(((r.pos - a) / (b - a)) * 3))].push(r.p1[1]); };
    let n = 0; p.onsong = () => n++;
    p.load(song); while (n < 2) p.process(new Float32Array(4800));
    const max = vol.map((x) => Math.max(0, ...x));
    expect(max[0]).toBeGreaterThan(max[1]); expect(max[1]).toBeGreaterThan(max[2]); expect(max[3]).toBe(0);
  });
  it('ミュートしたチャンネルは鳴らない', () => {
    const p = new Player(FS); p.mute = [true, true, true, true];
    let max = 0; p.onframe = (r) => { max = Math.max(max, r.p1[1], r.p2[1], r.tri[1], r.noise[1]); };
    p.load(compose('morning', 5)); p.process(new Float32Array(FS * 8));
    expect(max).toBe(0);
  });
});
