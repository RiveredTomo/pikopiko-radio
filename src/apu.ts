/**
 * ファミコンの音源(2A03)のうち 矩形波x2・三角波・ノイズ を再現する。
 *
 * 音程は実機と同じ11ビットの分周値、音量は4ビット、混合は実機の非線形式を使う。
 * 出力の4倍の速さで計算し、各サンプル区間の平均値を式で求めてからFIRで間引くので、
 * 高い音でも折り返しノイズが目立たない。
 */
export const CPU = 1789773;
export const FRAME_HZ = 60.0988;
const OS = 4;
const TAPS = 64;

/** デューティ比 12.5% / 25% / 50% / 75% の「高」の長さ(8ステップ中) */
const HIGH = [1, 2, 4, 6];
export const NOISE_CYCLES = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];

/** 三角波の32ステップと、その累積和 */
const TRI = Array.from({ length: 32 }, (_, i) => (i < 16 ? 15 - i : i - 16));
const TRI_SUM = [0];
for (const v of TRI) TRI_SUM.push(TRI_SUM[TRI_SUM.length - 1] + v);
const TRI_TOTAL = TRI_SUM[32];

const pulseArea = (p: number, w: number) => {
  const c = Math.floor(p / 8), x = p - c * 8;
  return c * w + (x < w ? x : w);
};
const triArea = (p: number) => {
  const c = Math.floor(p / 32), x = p - c * 32, i = Math.floor(x);
  return c * TRI_TOTAL + TRI_SUM[i] + (x - i) * TRI[i];
};

export const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const clampPeriod = (t: number, lo: number) => Math.max(lo, Math.min(2047, Math.round(t)));
export const pulsePeriod = (n: number) => clampPeriod(CPU / (16 * hz(n)) - 1, 8);
export const triPeriod = (n: number) => clampPeriod(CPU / (32 * hz(n)) - 1, 2);

export class Apu {
  p = [
    { per: 100, vol: 0, duty: 2, ph: 0 },
    { per: 100, vol: 0, duty: 2, ph: 0 },
  ];
  tri = { per: 100, on: false, ph: 0 };
  noise = { per: 0, vol: 0, mode: 0, lfsr: 1, left: 0 };

  private cyc: number;
  private fir = new Float64Array(TAPS);
  private buf = new Float64Array(TAPS * 2);
  private w = 0;
  private hpX = 0; private hpY = 0; private lpY = 0;
  private hpK: number; private lpK: number;

  constructor(fs: number) {
    this.cyc = CPU / (fs * OS);
    const fc = Math.min(20000, fs * 0.45) / (fs * OS);
    let sum = 0;
    for (let i = 0; i < TAPS; i++) {
      const x = i - (TAPS - 1) / 2, t = (2 * Math.PI * i) / (TAPS - 1);
      const win = 0.42 - 0.5 * Math.cos(t) + 0.08 * Math.cos(2 * t);
      sum += this.fir[i] = (Math.sin(2 * Math.PI * fc * x) / (Math.PI * x)) * win;
    }
    for (let i = 0; i < TAPS; i++) this.fir[i] /= sum;
    // 本体の出力段: 37Hzハイパス(ファミコン)と14kHzローパス
    this.hpK = Math.exp((-2 * Math.PI * 37) / fs);
    this.lpK = 1 - Math.exp((-2 * Math.PI * 14000) / fs);
  }

  private pulse(c: { per: number; vol: number; duty: number; ph: number }) {
    const inc = this.cyc / (2 * (c.per + 1)), a = c.ph, w = HIGH[c.duty];
    c.ph = a + inc;
    const v = c.vol ? ((pulseArea(c.ph, w) - pulseArea(a, w)) / inc) * c.vol : 0;
    if (c.ph >= 8) c.ph %= 8;
    return v;
  }
  private triangle() {
    const c = this.tri;
    // 実機と同じく、止めるとその段の値で静止する
    if (!c.on) return TRI[Math.floor(c.ph) & 31];
    const inc = this.cyc / (c.per + 1), a = c.ph;
    c.ph = a + inc;
    const v = (triArea(c.ph) - triArea(a)) / inc;
    if (c.ph >= 32) c.ph %= 32;
    return v;
  }
  private noiseGen() {
    const c = this.noise;
    let t = this.cyc, on = 0;
    while (t > 0) {
      const d = Math.min(t, c.left);
      if (!(c.lfsr & 1)) on += d;
      c.left -= d; t -= d;
      if (c.left <= 0) {
        const fb = (c.lfsr ^ (c.lfsr >> (c.mode ? 6 : 1))) & 1;
        c.lfsr = (c.lfsr >> 1) | (fb << 14);
        c.left += NOISE_CYCLES[c.per];
      }
    }
    return (on / this.cyc) * c.vol;
  }

  /** 出力1サンプル */
  next(): number {
    for (let k = 0; k < OS; k++) {
      const p = this.pulse(this.p[0]) + this.pulse(this.p[1]);
      const x = this.triangle() / 8227 + this.noiseGen() / 12241;
      const s = (p > 0 ? 95.88 / (8128 / p + 100) : 0) + (x > 0 ? 159.79 / (1 / x + 100) : 0);
      this.buf[this.w] = this.buf[this.w + TAPS] = s;
      this.w = (this.w + 1) % TAPS;
    }
    let y = 0;
    for (let i = 0; i < TAPS; i++) y += this.fir[i] * this.buf[this.w + i];
    const h = this.hpK * (this.hpY + y - this.hpX);
    this.hpX = y; this.hpY = h;
    this.lpY += this.lpK * (h - this.lpY);
    return this.lpY;
  }
}
