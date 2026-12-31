/**
 * ゲームボーイアドバンス風: 2つの音源を重ねて32kHzのステレオにする。
 *   録音音源 … 当時の標準の再生ソフトにならい、13379Hz・8ビットで混ぜて階段状に出す。
 *               声を1つ重ねるたびに8ビットへ切り捨てるので、重なるほどざらつく
 *   内蔵音源 … ゲームボーイと同じ 矩形波x2・波形メモリ・ノイズ(音量は16段階、左右は 左・右・両方 だけ)
 * どちらも、音量と高さは1/60秒ごとに階段状に変わる
 */
import type { Song } from '../types';
import { B, Band, limit, type Ev } from './band';
import { setupOf } from './setup';
import { RATE, SR, tone, type Env, type Tone } from './tones';
import { mod12 } from '../theory';

/** 録音音源を混ぜる速さと、1/60秒のサンプル数 */
const MIX = 13379, FRAME = 224;
/** 音量と高さを変える間隔(32kHzで約1/60秒) */
const TICK = B * 8;
const LEVEL = 0.8;
/** 録音音源を混ぜるときの音量。効果音が重なる余地を残した当時のゲームのように控えめにし、出すときに戻す */
const BUS = 0.52;

// ───────── 内蔵音源 ─────────
const psg = (level: number, env: Env, vib?: Tone['vib']): Tone => ({ data: new Float32Array(1), loop: 0, end: 1, hz: 1, level, env, bend: 0, vib });
const HOLD: Env = { a: 0, d: 0.12, s: 0.85, f: 0, r: 0.03 }, tick = (d: number): Env => ({ a: 0, d, s: 0, f: 0, r: 0.02 }), VIB: Tone['vib'] = [0.28, 0.2, 5.6];
const PSG: Record<string, Tone> = {
  'psg:0': psg(0.2, HOLD, VIB), 'psg:1': psg(0.18, HOLD, VIB), 'psg:2': psg(0.16, HOLD, VIB), 'psg:p': psg(0.2, tick(0.11)), 'psg:c': psg(0.18, { a: 0, d: 0.1, s: 0.45, f: 0, r: 0.02 }),
  'psg:w': psg(0.42, { a: 0, d: 0.3, s: 0.85, f: 0, r: 0.02 }),
  'psg:h': psg(0.2, tick(0.016)), 'psg:q': psg(0.16, tick(0.03)), 'psg:j': psg(0.17, tick(0.045)), 'psg:o': psg(0.18, tick(0.11)),
};
const DUTY: Record<string, number> = { 0: 0.125, 1: 0.25, 2: 0.5, p: 0.125, c: 0.25 };
/** 波形メモリの32段(0-15)。丸い低音に、少しだけ倍音を足した形 */
const WAVE = Array.from({ length: 32 }, (_, i) => { const x = (Math.PI * (i + 0.5)) / 16; return Math.round(7.5 + 6.2 * (Math.sin(x) + 0.32 * Math.sin(2 * x) + 0.16 * Math.sin(3 * x))) / 7.5 - 1; });
const SUM = WAVE.reduce((a, v) => [...a, a[a.length - 1] + v], [0]);
const area = (p: number) => { const c = Math.floor(p / 32), x = p - c * 32, i = Math.floor(x); return c * SUM[32] + SUM[i] + (x - i) * WAVE[i]; };
/** 矩形波の角を丸めて、折り返しの雑音を減らす */
const blep = (p: number, d: number) => { if (p < d) { const x = p / d; return x + x - x * x - 1; } if (p > 1 - d) { const x = (p - 1) / d; return x * x + x + x + 1; } return 0; };

/** 録音音源の発音に、内蔵音源の発音を足す。9=追いかけとハモリ 12=伴奏 */
function layer(song: Song, mute: boolean[], ev: Ev[], at: (r: number) => number): Ev[] {
  const pad = setupOf(song.style).pad, out = ev.map((x) => {
    if (/^hit:[hqjo]$/.test(x.id)) return { ...x, v: 11, id: `psg:${x.id[4]}`, pan: 0, amp: x.amp * 1.25 };
    if (x.id.startsWith('psg:')) return { ...x, v: x.v === 5 ? 10 : 8, pan: 0 };
    return x.v >= 3 && x.v <= 4 && x.id === pad ? { ...x, amp: x.amp * 1.3 } : x;
  });
  const vel = (v: number) => (v / 15) ** 1.25, own = out.some((x) => x.v === 8);
  const add = (r: number, l: number, v: number, id: string, n: number, amp: number, pan: number) => out.push({ t: at(r), end: at(r + l), v, id, n, amp, pan, echo: false, s: 0, rate: 1 });
  if (!mute[0]) {
    let c = 0, s = 0;
    for (const x of song.p1) {
      while (c + 1 < song.chords.length && song.chords[c + 1].r <= x.r) c++;
      while (s + 1 < song.sections.length && song.sections[s + 1].r <= x.r) s++;
      // 盛り上がる区間では、すぐ下の和音の音でハモる。ほかでは、少し遅れて小さく追いかける
      let n = 0;
      if ('BC'.includes(song.sections[s]?.key ?? '')) for (let k = x.n - 3; k >= x.n - 9 && !n; k--) if (song.chords[c]?.pcs.includes(mod12(k))) n = k;
      if (n) add(x.r, x.l, 9, 'psg:1', n, 0.55 * vel(x.v), 0); else add(x.r + 3, Math.max(1, x.l - 1), 9, 'psg:1', x.n, 0.34 * vel(x.v), 1);
    }
  }
  // 単音の伴奏には細い矩形波を重ね、和音ではいちばん上の音を受け持つ
  if (!mute[1] && !own) for (const x of song.p2) add(x.r, x.l, 12, x.a ? 'psg:c' : 'psg:p', x.n + (x.a ? x.a[Math.min(3, x.a.length - 1)] : 0), (x.a ? 0.5 : 0.62) * vel(x.v), -1);
  // 演奏の指示も1/60秒ごと
  for (const x of out) { const d = x.end - x.t; x.t = Math.round(x.t / TICK) * TICK; x.end = x.t + d; }
  return out.sort((a, b) => a.t - b.t);
}

export function renderGba(song: Song, tempo: number, mute: boolean[]) {
  const band = new Band(song, tempo, mute, 'gba', (id, n) => PSG[id] ?? tone(id, n, 'pcm8'), (ev, at) => layer(song, mute, ev, at));
  const { total, vs } = band, pcm = new Int16Array(total * 2), hzs = new Float64Array(vs.length);
  // 標準の再生ソフトの残響: 6〜7コマ(約0.1秒)前に出した音の左右の合計を、小さくして混ぜ直す
  const rev = (0.24 + setupOf(song.style).echo[2] * 0.5) / 4, D = FRAME * 7, ring = new Int16Array(D), step1 = RATE.pcm8 / MIX;
  const room = Math.ceil((B * MIX) / SR) + 2, L = new Float32Array(room), R = new Float32Array(room), PL = new Float32Array(B), PR = new Float32Array(B);
  let w = 0, dcL = 0, dcR = 0, lfsr = 0x7fff, clock = 0, done = -1, a = 0, b = 0;

  for (let t = 0; t < total; t += B) {
    band.begin(t);
    // この間に新しく混ぜる分。32kHzへは、補間せず直前の値を出し続ける
    const from = done + 1, count = Math.floor(((t + B - 1) * MIX) / SR) - done;
    for (let i = 0; i < count; i++) { L[i] = R[i] = Math.trunc((ring[(w + i) % D] + ring[(w + i + FRAME) % D]) * rev); }
    PL.fill(0); PR.fill(0);
    for (let c = 0; c < vs.length; c++) {
      const v = vs[c], m = v.on && band.move(v, t);
      if (!m) continue;
      if ((t - v.t0) % TICK === 0 || t === v.t0) { v.g = m[0]; hzs[c] = m[1]; }
      const { l, r } = v;
      if (c < 8) {
        const { data, loop, end } = v.tone, step = (loop < 0 ? v.rate : hzs[c] / v.tone.hz) * step1, span = end - loop;
        const gl = Math.min(255, Math.round(v.g * l * BUS * 256)), gr = Math.min(255, Math.round(v.g * r * BUS * 256));
        let p = v.pos;
        for (let i = 0; i < count; i++) {
          const k = p | 0, y = Math.round((data[k] + (data[k + 1] - data[k]) * (p - k)) * 127);
          L[i] += (y * gl) >> 8; R[i] += (y * gr) >> 8;
          p += step;
          if (p >= end) { if (loop < 0) { v.on = false; break; } p -= span; }
        }
        v.pos = p;
        continue;
      }
      // 内蔵音源の音量は16段階。高さも実機と同じ刻みになる
      const g = (Math.round((v.g / v.tone.level) * 15) / 15) * v.tone.level, f = hzs[c];
      let p = v.pos;
      if (c === 11) {
        for (let i = 0; i < B; i++) {
          let s = 0, k = 0;
          for (clock += 1.6; clock >= 1; clock--, k++) { const z = (lfsr ^ (lfsr >> 1)) & 1; lfsr = (lfsr >> 1) | (z << 14); s += lfsr & 1 ? 1 : -1; }
          const y = (s / k) * g; PL[i] += y * l; PR[i] += y * r;
        }
      } else if (c === 10) {
        const d = (65536 / Math.max(1, Math.round(65536 / f)) / SR) * 32;
        for (let i = 0; i < B; i++) { const y = ((area(p + d) - area(p)) / d) * g; PL[i] += y * l; PR[i] += y * r; p += d; if (p >= 32) p -= 32; }
      } else {
        const d = 131072 / Math.max(1, Math.round(131072 / f)) / SR, u = DUTY[v.id[4]];
        for (let i = 0; i < B; i++) {
          const y = ((p < u ? 1 : -1) + 1 - 2 * u + blep(p, d) - blep((p - u + 1) % 1, d)) * g;
          PL[i] += y * l; PR[i] += y * r; p += d; if (p >= 1) p -= 1;
        }
      }
      v.pos = p;
    }
    for (let i = 0; i < B; i++) {
      const k = Math.floor(((t + i) * MIX) / SR);
      if (k > done) {
        done = k; a = Math.round(limit(L[k - from] / 128) * 128); b = Math.round(limit(R[k - from] / 128) * 128);
        ring[w] = a + b; if (++w === D) w = 0;
      }
      if (t + i >= total) break;
      const m = band.gate(t + i);
      let x = (a / 128 / BUS + PL[i]) * LEVEL, y = (b / 128 / BUS + PR[i]) * LEVEL;
      dcL += (x - dcL) * 0.014; dcR += (y - dcR) * 0.014; // 本体の小さな出力にならって、低い所を少し弱める
      x = (x - dcL) * m; y = (y - dcR) * m;
      pcm[(t + i) * 2] = Math.round(limit(x) * 32767); pcm[(t + i) * 2 + 1] = Math.round(limit(y) * 32767);
    }
  }
  return band.result(pcm);
}
