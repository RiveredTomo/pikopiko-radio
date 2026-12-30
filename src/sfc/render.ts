/**
 * スーパーファミコン風の演奏。曲データを8つの声に割り振り、残響をかけて32kHzのステレオにする。
 *   0=メロディ 1,2=伴奏(3,4も和音で使う) 3,4=のばす和音 5=ベース 6=太鼓類 7=シンバル類
 */
import { FRAME_HZ, hz, pulsePeriod, triPeriod } from '../apu';
import { mod12 } from '../theory';
import type { Song } from '../types';
import { pick, setupOf } from './setup';
import { SR, tone, TONES, type Tone } from './tones';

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
const B = 64;

interface Ev { t: number; end: number; v: number; id: string; n: number; amp: number; pan: number; echo: boolean; s: number; rate: number }
interface Voice { on: boolean; tone: Tone; id: string; pos: number; n: number; s: number; t0: number; end: number; e: number; g: number; amp: number; l: number; r: number; echo: boolean; rate: number }

/** 各行の開始時刻(1/60秒単位)。ファミコン風の演奏と同じ長さになる */
function timeline(song: Song): Float64Array {
  const t = new Float64Array(song.rows + 1);
  for (let r = 0; r < song.rows; r++) {
    let l = song.groove[r % song.groove.length];
    if (song.rit && r >= song.rit[0] && r < song.rit[1]) l *= 1 + ((song.rit[2] - 1) * (r - song.rit[0])) / (song.rit[1] - song.rit[0]);
    t[r + 1] = t[r] + l;
  }
  return t;
}

/** 曲データを、声ごとの発音に直す */
function arrange(song: Song, at: (r: number) => number, mute: boolean[]): Ev[] {
  const set = setupOf(song.style), ev: Ev[] = [], vel = (v: number) => (v / 15) ** 1.25;
  const add = (r: number, l: number, v: number, id: string, n: number, amp: number, pan: number, echo: boolean, s = 0, rate = 1) => ev.push({ t: at(r), end: at(r + l), v, id, n, amp, pan, echo, s, rate });
  if (!mute[0]) for (const x of song.p1) add(x.r, x.l, 0, pick(song.style, x.i), x.n, 0.8 * vel(x.v), 0, true, x.s);
  if (!mute[1]) {
    let k = 0;
    for (const x of song.p2) {
      const id = pick(song.style, x.i);
      // 高速アルペジオで代用していた和音は、本物の和音で鳴らす
      if (x.a) x.a.slice(0, 4).forEach((a, i) => add(x.r, x.l, 1 + i, id, x.n + a, 0.74 * vel(x.v), [-0.75, 0.65, -0.35, 0.8][i], true));
      else add(x.r, x.l, 1 + (k++ % 2), id, x.n, 0.92 * vel(x.v), k % 2 ? -0.6 : 0.55, true, x.s);
    }
    if (set.pad) pads(song, set.pad, add);
  }
  if (!mute[2]) for (const x of song.tri) add(x.r, x.l, 5, set.bass, x.n, 0.74, 0, false);
  if (!mute[3]) {
    let wash = -99;
    for (const h of song.noise) {
      const amp = 0.56 * vel(h.v), kit = set.kit ?? 1, low = 'ktTsKgcrwubD'.includes(h.d);
      // シンバルの余韻を、すぐ後の細かい刻みで消さない
      if (h.d === 'C') wash = h.r; else if (!low && h.r - wash < 6) continue;
      const hit = (d: string, v: number, a: number, rate: number, pan: number) => add(h.r, 99, v, `hit:${d}`, 0, a, pan, 'scrCTtwuD'.includes(d), 0, rate * kit);
      if (h.d === 'K') hit('k', 6, amp * 0.6, 0.9, 0);
      else if (h.d === 'g') hit('s', 6, amp * 0.36, 1.08, 0.1);
      else if (h.d === 'D') { hit('k', 6, amp, 1, 0); hit('r', 7, amp * 0.8, 1, 0.1); } else hit(h.d, low ? 6 : 7, amp, 1, low ? ({ u: -0.5, w: -0.55, r: 0.5, b: -0.4, t: -0.3, T: 0.25 }[h.d] ?? 0) : 0.45);
    }
  }
  return ev.sort((a, b) => a.t - b.t);
}
/** 伴奏が単音のあいだ、和音の3度と7度(なければ5度)を後ろで静かにのばす */
function pads(song: Song, id: string, add: (r: number, l: number, v: number, id: string, n: number, amp: number, pan: number, echo: boolean) => void) {
  const stop = song.sections[song.sections.length - 1], end = song.fade ? song.fade[1] : stop.r, runs: { r: number; l: number; pcs: number[] }[] = [];
  let k = 0;
  for (const c of song.chords) {
    if (c.r >= end) break;
    while (k < song.p2.length && song.p2[k].r + song.p2[k].l <= c.r) k++;
    let busy = false;
    for (let j = k; j < song.p2.length && song.p2[j].r < c.r + c.l; j++) if (song.p2[j].a) busy = true;
    if (busy) continue;
    const p = runs[runs.length - 1];
    if (p && p.r + p.l === c.r && p.pcs.join() === c.pcs.join() && p.l < 32) p.l += c.l; else runs.push({ r: c.r, l: c.l, pcs: c.pcs });
  }
  let prev = [60, 67];
  for (const c of runs) {
    const want = [c.pcs[1], c.pcs[3] ?? c.pcs[2] ?? c.pcs[0]];
    prev = want.map((pc, i) => { let best = 60, bc = 99; for (let n = 55; n <= 73; n++) if (mod12(n) === pc && Math.abs(n - prev[i]) < bc) { bc = Math.abs(n - prev[i]); best = n; } return best; });
    prev.forEach((n, i) => add(c.r, c.l - 0.2, 3 + i, id, n, 0.28, i ? 0.9 : -0.9, true));
  }
}

const limit = (y: number) => { const a = Math.abs(y); return a < 0.8 ? y : Math.sign(y) * (0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19)); };
const LEVEL = 0.8;

export function renderSfc(song: Song, tempo: number, mute: boolean[]): { pcm: Int16Array<ArrayBuffer>; frames: Float32Array<ArrayBuffer>; fs: number; ch: number } {
  const T = timeline(song), spf = SR / FRAME_HZ / tempo, last = song.rows - 1;
  const frame = (r: number) => { const i = Math.max(0, Math.min(last, Math.floor(r))); return T[i] + (Math.min(song.rows, r) - i) * (T[i + 1] - T[i]); };
  const ev = arrange(song, (r) => frame(r) * spf, mute), total = Math.round(T[song.rows] * spf);
  const pcm = new Int16Array(total * 2), frames: number[] = [];
  const vs: Voice[] = Array.from({ length: 8 }, () => ({ on: false, tone: null as unknown as Tone, id: '', pos: 0, n: 60, s: 0, t0: 0, end: 0, e: 0, g: 0, amp: 0, l: 0, r: 0, echo: false, rate: 1 }));
  const [dly, fb, wet] = setupOf(song.style).echo, D = dly * 16 * (SR / 1000);
  const rl = new Float32Array(D), rr = new Float32Array(D), hl = new Float32Array(8), hr = new Float32Array(8);
  const L = new Float32Array(B), R = new Float32Array(B), EL = new Float32Array(B), ER = new Float32Array(B);
  let next = 0, w = 0, hi = 0, row = 0, fi = 0, dcL = 0, dcR = 0;

  for (let t = 0; t < total; t += B) {
    while (next < ev.length && ev[next].t < t + B / 2) {
      const x = ev[next++], v = vs[x.v], to = tone(x.id, x.n || 60);
      Object.assign(v, { on: true, tone: to, id: x.id, pos: 0, n: x.n, s: x.s, t0: t, end: x.end, e: to.env.a ? 0 : 1, g: to.env.a ? 0 : x.amp * to.level, amp: x.amp * to.level, l: 1 - Math.max(0, x.pan), r: 1 + Math.min(0, x.pan), echo: x.echo, rate: x.rate });
    }
    // 画面用の記録
    const F = t / spf;
    while (row < last && T[row + 1] <= F) row++;
    const pos = row + (F - T[row]) / (T[row + 1] - T[row]);
    const fade = song.fade && pos > song.fade[0] ? Math.max(0, 1 - (pos - song.fade[0]) / (song.fade[1] - song.fade[0])) ** 1.4 : 1;
    while (fi <= F) {
      const lv = (v: Voice) => (v.on ? Math.min(15, (v.e * v.amp * fade * 12) / v.tone.level) : 0), code = (v: Voice) => 16 + TONES.indexOf(v.id);
      const a = vs[0], b = vs[2].on && vs[2].t0 > vs[1].t0 ? vs[2] : vs[1], d = vs[6].on && t - vs[6].t0 < SR * 0.12 ? vs[6] : vs[7];
      frames.push(pos, pulsePeriod(a.n), lv(a), code(a), pulsePeriod(b.n), lv(b), code(b), triPeriod(vs[5].n), vs[5].on && t < vs[5].end ? code(vs[5]) : 0, d === vs[6] ? 9 : 2, d.on ? Math.max(0, 14 * (1 - (t - d.t0) / (SR * 0.2))) : 0, 0);
      fi++;
    }
    L.fill(0); R.fill(0); EL.fill(0); ER.fill(0);
    for (const v of vs) {
      if (!v.on) continue;
      const { env, data, loop, end, vib, bend } = v.tone, dt = B / SR, age = (t - v.t0) / SR;
      if (t >= v.end) { v.e *= Math.exp(-dt / env.r); if (v.e < 0.002) { v.on = false; continue; } }
      else if (age < env.a) v.e = Math.min(1, (age + dt) / env.a);
      else if (v.e > env.s + 0.004) v.e += (env.s - v.e) * (1 - Math.exp(-dt / env.d));
      else if (env.f) v.e *= Math.exp(-dt / env.f);
      let n = v.n + (v.s ? v.s * Math.max(0, 1 - age / 0.085) : 0) + bend * Math.exp(-age / 0.022);
      if (vib && age > vib[0]) n += Math.sin((age - vib[0]) * vib[2] * Math.PI * 2) * vib[1] * Math.min(1, (age - vib[0]) / 0.25);
      const step = loop < 0 ? v.rate : hz(n) / v.tone.hz, span = end - loop, goal = v.e * v.amp * fade, dg = (goal - v.g) / B, { l, r, echo } = v;
      let p = v.pos, g = v.g;
      for (let i = 0; i < B; i++) {
        const k = p | 0, f = ((p - k) * 256) | 0;
        const y = (G[255 - f] * data[k] + G[511 - f] * data[k + 1] + G[256 + f] * data[k + 2] + G[f] * data[k + 3]) * g;
        g += dg; L[i] += y * l; R[i] += y * r;
        if (echo) { EL[i] += y * l; ER[i] += y * r; }
        p += step;
        if (p >= end) { if (loop < 0) { v.on = false; break; } p -= span; }
      }
      v.pos = p; v.g = goal;
    }
    for (let i = 0; i < B && t + i < total; i++) {
      hl[hi] = rl[w]; hr[hi] = rr[w];
      let a = 0, b = 0;
      for (let j = 0; j < 8; j++) { const q = (hi - j) & 7; a += FIR[j] * hl[q]; b += FIR[j] * hr[q]; }
      hi = (hi + 1) & 7;
      rl[w] = EL[i] + a * fb; rr[w] = ER[i] + b * fb;
      if (++w === D) w = 0;
      // 次の曲へ早めに切り替えても残響が途切れないよう、最後の1秒弱は無音にする
      const m = LEVEL * Math.max(0, Math.min(1, (total - t - i - SR * 0.92) / (SR * 0.3)));
      let x = (L[i] + a * wet) * m, y = (R[i] + b * wet) * m;
      dcL += (x - dcL) * 0.004; dcR += (y - dcR) * 0.004; x -= dcL; y -= dcR; // 直流と、聞こえない低い揺れを除く
      pcm[(t + i) * 2] = Math.round(limit(x) * 32767); pcm[(t + i) * 2 + 1] = Math.round(limit(y) * 32767);
    }
  }
  return { pcm, frames: Float32Array.from(frames), fs: SR, ch: 2 };
}
