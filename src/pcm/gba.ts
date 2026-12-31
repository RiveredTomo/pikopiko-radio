/**
 * ゲームボーイアドバンス風: 2つの音源を重ねて32kHzのステレオにする。
 *   録音音源 … 16kHz・8ビットで混ぜ、そのまま階段状に出す。粗さと、少しザラッとした明るさが特徴
 *   内蔵音源 … ゲームボーイと同じ 矩形波x2・波形メモリ・ノイズ(音量は16段階、左右は 左・右・両方 だけ)
 */
import type { Song } from '../types';
import { B, Band, limit, type Ev } from './band';
import { setupOf } from './setup';
import { SR, tone, type Env, type Tone } from './tones';

const HALF = B / 2, FRAME = SR / 2 / 59.7275;
const LEVEL = 0.8;

// ───────── 内蔵音源 ─────────
const psg = (level: number, env: Env, vib?: Tone['vib']): Tone => ({ data: new Float32Array(1), loop: 0, end: 1, hz: 1, level, env, bend: 0, vib });
const HOLD: Env = { a: 0, d: 0.12, s: 0.85, f: 0, r: 0.03 }, tick = (d: number): Env => ({ a: 0, d, s: 0, f: 0, r: 0.02 }), VIB: Tone['vib'] = [0.28, 0.2, 5.6];
const PSG: Record<string, Tone> = {
  'psg:0': psg(0.2, HOLD, VIB), 'psg:1': psg(0.18, HOLD, VIB), 'psg:2': psg(0.16, HOLD, VIB), 'psg:p': psg(0.2, tick(0.11)),
  'psg:w': psg(0.42, { a: 0, d: 0.3, s: 0.85, f: 0, r: 0.02 }),
  'psg:h': psg(0.2, tick(0.016)), 'psg:q': psg(0.16, tick(0.03)), 'psg:j': psg(0.17, tick(0.045)), 'psg:o': psg(0.18, tick(0.11)),
};
const DUTY: Record<string, number> = { 0: 0.125, 1: 0.25, 2: 0.5, p: 0.125 };
/** 波形メモリの32段(0-15)。丸い低音に、少しだけ倍音を足した形 */
const WAVE = Array.from({ length: 32 }, (_, i) => { const x = (Math.PI * (i + 0.5)) / 16; return Math.round(7.5 + 6.2 * (Math.sin(x) + 0.32 * Math.sin(2 * x) + 0.16 * Math.sin(3 * x))) / 7.5 - 1; });
const SUM = WAVE.reduce((a, v) => [...a, a[a.length - 1] + v], [0]);
const area = (p: number) => { const c = Math.floor(p / 32), x = p - c * 32, i = Math.floor(x); return c * SUM[32] + SUM[i] + (x - i) * WAVE[i]; };
/** 矩形波の角を丸めて、折り返しの雑音を減らす */
const blep = (p: number, d: number) => { if (p < d) { const x = p / d; return x + x - x * x - 1; } if (p > 1 - d) { const x = (p - 1) / d; return x * x + x + x + 1; } return 0; };

/** 録音音源の発音に、内蔵音源の発音を足す */
function layer(song: Song, mute: boolean[], ev: Ev[], at: (r: number) => number): Ev[] {
  const out = ev.map((x) => {
    if (/^hit:[hqjo]$/.test(x.id)) return { ...x, v: 11, id: `psg:${x.id[4]}`, pan: 0 };
    return x.id.startsWith('psg:') ? { ...x, v: x.v === 5 ? 10 : 8, pan: 0 } : x;
  });
  const vel = (v: number) => (v / 15) ** 1.25, own = out.some((x) => x.v === 8);
  const add = (r: number, l: number, v: number, id: string, n: number, amp: number, pan: number) => out.push({ t: at(r), end: at(r + l), v, id, n, amp, pan, echo: false, s: 0, rate: 1 });
  // メロディを少し遅れて小さく追いかける
  if (!mute[0]) for (const x of song.p1) add(x.r + 3, Math.max(1, x.l - 1), 9, 'psg:1', x.n, 0.26 * vel(x.v), 1);
  // 単音の伴奏に、細い矩形波を重ねてきらめかせる
  if (!mute[1] && !own) for (const x of song.p2) if (!x.a) add(x.r, x.l, 8, 'psg:p', x.n, 0.42 * vel(x.v), -1);
  return out.sort((a, b) => a.t - b.t);
}

export function renderGba(song: Song, tempo: number, mute: boolean[]) {
  const band = new Band(song, tempo, mute, 'gba', (id, n) => PSG[id] ?? tone(id, n, 'pcm8'), (ev, at) => layer(song, mute, ev, at));
  const { total, vs } = band, pcm = new Int16Array(total * 2);
  // 実機でよく使われた軽い残響: 約0.1秒前に出した音(左右の合計)を、小さくして混ぜ直す
  const rev = (0.14 + setupOf(song.style).echo[2] * 0.55) / 4, D = Math.round(FRAME * 7), D2 = D - Math.round(FRAME), ring = new Int16Array(D);
  const L = new Float32Array(HALF), R = new Float32Array(HALF), PL = new Float32Array(B), PR = new Float32Array(B);
  let w = 0, dcL = 0, dcR = 0, lfsr = 0x7fff, clock = 0;

  for (let t = 0; t < total; t += B) {
    band.begin(t);
    L.fill(0); R.fill(0); PL.fill(0); PR.fill(0);
    for (let c = 0; c < vs.length; c++) {
      const v = vs[c], m = v.on && band.move(v, t);
      if (!m) continue;
      const { l, r } = v;
      if (c < 8) {
        const { data, loop, end } = v.tone, step = loop < 0 ? v.rate : m[1] / v.tone.hz, span = end - loop, dg = (m[0] - v.g) / HALF;
        let p = v.pos, g = v.g;
        for (let i = 0; i < HALF; i++) {
          const k = p | 0, y = (data[k] + (data[k + 1] - data[k]) * (p - k)) * g;
          g += dg; L[i] += y * l; R[i] += y * r;
          p += step;
          if (p >= end) { if (loop < 0) { v.on = false; break; } p -= span; }
        }
        v.pos = p; v.g = m[0];
        continue;
      }
      // 内蔵音源の音量は16段階。高さも実機と同じ刻みになる
      const g = (Math.round((m[0] / v.tone.level) * 15) / 15) * v.tone.level;
      let p = v.pos;
      if (c === 11) {
        for (let i = 0; i < B; i++) {
          let s = 0, k = 0;
          for (clock += 1.6; clock >= 1; clock--, k++) { const b = (lfsr ^ (lfsr >> 1)) & 1; lfsr = (lfsr >> 1) | (b << 14); s += lfsr & 1 ? 1 : -1; }
          const y = (s / k) * g; PL[i] += y * l; PR[i] += y * r;
        }
      } else if (c === 10) {
        const d = (65536 / Math.max(1, Math.round(65536 / m[1])) / SR) * 32;
        for (let i = 0; i < B; i++) { const y = ((area(p + d) - area(p)) / d) * g; PL[i] += y * l; PR[i] += y * r; p += d; if (p >= 32) p -= 32; }
      } else {
        const d = 131072 / Math.max(1, Math.round(131072 / m[1])) / SR, u = DUTY[v.id[4]];
        for (let i = 0; i < B; i++) {
          const y = ((p < u ? 1 : -1) + 1 - 2 * u + blep(p, d) - blep((p - u + 1) % 1, d)) * g;
          PL[i] += y * l; PR[i] += y * r; p += d; if (p >= 1) p -= 1;
        }
      }
      v.pos = p;
    }
    for (let i = 0; i < HALF; i++) {
      // 8ビットに丸める。残響は端数を切り捨てるので、いつか必ず消える
      const e = Math.trunc((ring[w] + ring[(w + D - D2) % D]) * rev);
      const a = Math.round(limit(L[i] * LEVEL + e / 128) * 128), b = Math.round(limit(R[i] * LEVEL + e / 128) * 128);
      ring[w] = a + b; if (++w === D) w = 0;
      for (let k = i * 2; k < i * 2 + 2 && t + k < total; k++) {
        const m = band.gate(t + k);
        let x = (a / 128 + PL[k] * LEVEL) * m, y = (b / 128 + PR[k] * LEVEL) * m;
        dcL += (x - dcL) * 0.004; dcR += (y - dcR) * 0.004; x -= dcL; y -= dcR;
        pcm[(t + k) * 2] = Math.round(limit(x) * 32767); pcm[(t + k) * 2 + 1] = Math.round(limit(y) * 32767);
      }
    }
  }
  return band.result(pcm);
}
