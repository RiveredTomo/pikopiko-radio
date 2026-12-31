/** スーパーファミコン風: ガウス補間で8つの声を鳴らし、残響をかけて32kHzのステレオにする */
import type { Song } from '../types';
import { B, Band, limit } from './band';
import { setupOf } from './setup';
import { SR, tone } from './tones';

/** 実機の補間に使うガウス曲線の表。高い音が少し丸くなる */
const G = (() => {
  const t = new Float64Array(512), g = new Float32Array(512);
  for (let n = 0; n < 512; n++) {
    const k = 0.5 + n, s = Math.sin((Math.PI * k * 1.28) / 1024);
    t[511 - n] = (s * ((Math.cos((Math.PI * k * 2) / 1023) - 1) * 0.5 + (Math.cos((Math.PI * k * 4) / 1023) - 1) * 0.08 + 1)) / k;
  }
  for (let p = 0; p < 128; p++) { const at = [p, p + 256, 511 - p, 255 - p], sum = at.reduce((a, i) => a + t[i], 0); for (const i of at) g[i] = t[i] / sum; }
  return g;
})();
/** 残響にかける8点のフィルター。返るたびに高い音が減る */
const FIR = [12, 33, 43, 43, 19, -2, -13, -7].map((v) => v / 128);
const LEVEL = 0.8;

export function renderSfc(song: Song, tempo: number, mute: boolean[]) {
  const band = new Band(song, tempo, mute, 'sfc', tone), { total } = band, pcm = new Int16Array(total * 2);
  const [dly, fb, wet] = setupOf(song.style).echo, D = dly * 16 * (SR / 1000);
  const rl = new Float32Array(D), rr = new Float32Array(D), hl = new Float32Array(8), hr = new Float32Array(8);
  const L = new Float32Array(B), R = new Float32Array(B), EL = new Float32Array(B), ER = new Float32Array(B);
  let w = 0, hi = 0, dcL = 0, dcR = 0;

  for (let t = 0; t < total; t += B) {
    band.begin(t);
    L.fill(0); R.fill(0); EL.fill(0); ER.fill(0);
    for (const v of band.vs) {
      const m = v.on && band.move(v, t);
      if (!m) continue;
      const { data, loop, end } = v.tone, step = loop < 0 ? v.rate : m[1] / v.tone.hz, span = end - loop, dg = (m[0] - v.g) / B, { l, r, echo } = v;
      let p = v.pos, g = v.g;
      for (let i = 0; i < B; i++) {
        const k = p | 0, f = ((p - k) * 256) | 0;
        const y = (G[255 - f] * data[k] + G[511 - f] * data[k + 1] + G[256 + f] * data[k + 2] + G[f] * data[k + 3]) * g;
        g += dg; L[i] += y * l; R[i] += y * r;
        if (echo) { EL[i] += y * l; ER[i] += y * r; }
        p += step;
        if (p >= end) { if (loop < 0) { v.on = false; break; } p -= span; }
      }
      v.pos = p; v.g = m[0];
    }
    for (let i = 0; i < B && t + i < total; i++) {
      hl[hi] = rl[w]; hr[hi] = rr[w];
      let a = 0, b = 0;
      for (let j = 0; j < 8; j++) { const q = (hi - j) & 7; a += FIR[j] * hl[q]; b += FIR[j] * hr[q]; }
      hi = (hi + 1) & 7;
      rl[w] = EL[i] + a * fb; rr[w] = ER[i] + b * fb;
      if (++w === D) w = 0;
      const m = LEVEL * band.gate(t + i);
      let x = (L[i] + a * wet) * m, y = (R[i] + b * wet) * m;
      dcL += (x - dcL) * 0.004; dcR += (y - dcR) * 0.004; x -= dcL; y -= dcR; // 直流と、聞こえない低い揺れを除く
      pcm[(t + i) * 2] = Math.round(limit(x) * 32767); pcm[(t + i) * 2 + 1] = Math.round(limit(y) * 32767);
    }
  }
  return band.result(pcm);
}
