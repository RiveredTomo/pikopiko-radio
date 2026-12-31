/**
 * 録音音源に共通の演奏。曲データを声に割り振り、音の強さと高さを2ミリ秒ごとに動かす。
 *   0=メロディ 1,2=伴奏(3,4も和音で使う) 3,4=のばす和音 5=ベース 6=太鼓類 7=シンバル類
 *   8以降は、ゲームボーイアドバンス風だけが使う内蔵音源(8=メロディ 10=ベース 11=シンバル類)と、ティンパニ(13)。gba.ts
 */
import { FRAME_HZ, hz, pulsePeriod, triPeriod } from '../apu';
import type { Chip } from '../render';
import { mod12 } from '../theory';
import type { Song } from '../types';
import { bassOf, padOf, pick, setupOf } from './setup';
import { SR, TONES, type Tone } from './tones';

/** 一度に計算するサンプル数(32kHzで) */
export const B = 64;
export interface Ev { t: number; end: number; v: number; id: string; n: number; amp: number; pan: number; echo: boolean; s: number; rate: number }
export interface Voice { on: boolean; tone: Tone; id: string; pos: number; n: number; s: number; t0: number; end: number; e: number; g: number; amp: number; l: number; r: number; echo: boolean; rate: number }

/** 各行の開始時刻(1/60秒単位)。どの音源でも同じ長さになる */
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
function arrange(song: Song, at: (r: number) => number, mute: boolean[], chip: Chip): Ev[] {
  const set = setupOf(song.style), ev: Ev[] = [], vel = (v: number) => (v / 15) ** 1.25;
  const add = (r: number, l: number, v: number, id: string, n: number, amp: number, pan: number, echo: boolean, s = 0, rate = 1) => ev.push({ t: at(r), end: at(r + l), v, id, n, amp, pan, echo, s, rate });
  if (!mute[0]) for (const x of song.p1) add(x.r, x.l, 0, pick(song.style, x.i, chip), x.n, 0.8 * vel(x.v), 0, true, x.s);
  if (!mute[1]) {
    let k = 0;
    for (const x of song.p2) {
      const id = pick(song.style, x.i, chip);
      // 高速アルペジオで代用していた和音は、本物の和音で鳴らす(ゲームボーイアドバンス風は声が少ないので、上の音を内蔵音源に任せる)
      if (x.a) x.a.slice(0, chip === 'gba' ? 2 : 4).forEach((a, i) => add(x.r, x.l, 1 + i, id, x.n + a, 0.74 * vel(x.v), [-0.75, 0.65, -0.35, 0.8][i], true));
      else add(x.r, x.l, 1 + (k++ % 2), id, x.n, 0.92 * vel(x.v), k % 2 ? -0.6 : 0.55, true, x.s);
    }
    const pad = padOf(song.style, chip);
    if (pad) pads(song, pad, add);
  }
  if (!mute[2]) for (const x of song.tri) add(x.r, x.l, 5, bassOf(song.style, chip), x.n, 0.74, 0, false);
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

/** 大きすぎる山だけを丸めて、音割れを防ぐ */
export const limit = (y: number) => { const a = Math.abs(y); return a < 0.8 ? y : Math.sign(y) * (0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19)); };

/** 画面用の音色番号。16以上は録音した楽器、0-2は矩形波の幅 */
const code = (v: Voice) => (v.id.startsWith('psg:') ? ({ 0: 0, 1: 1, 2: 2, w: 1 }[v.id[4]] ?? 0) : 16 + TONES.indexOf(v.id));

export class Band {
  readonly vs: Voice[] = Array.from({ length: 14 }, () => ({ on: false, tone: null as unknown as Tone, id: '', pos: 0, n: 60, s: 0, t0: -1, end: 0, e: 0, g: 0, amp: 0, l: 0, r: 0, echo: false, rate: 1 }));
  /** 曲の長さ(32kHzのサンプル数) */ readonly total: number;
  private T: Float64Array; private spf: number; private ev: Ev[];
  private frames: number[] = [];
  private next = 0; private row = 0; private fade = 1;

  /** more=音源ごとに発音を足したり置き換えたりする */
  constructor(private song: Song, tempo: number, mute: boolean[], chip: Chip, private find: (id: string, n: number) => Tone, more: (ev: Ev[], at: (r: number) => number) => Ev[] = (ev) => ev) {
    const T = (this.T = timeline(song)), spf = (this.spf = SR / FRAME_HZ / tempo), last = song.rows - 1;
    const at = (r: number) => { const i = Math.max(0, Math.min(last, Math.floor(r))); return (T[i] + (Math.min(song.rows, r) - i) * (T[i + 1] - T[i])) * spf; };
    this.ev = more(arrange(song, at, mute, chip), at); this.total = Math.round(T[song.rows] * spf);
  }
  /** t から始まるB個分の準備: 発音と、画面用の記録 */
  begin(t: number) {
    const { ev, vs, T, song } = this;
    while (this.next < ev.length && ev[this.next].t < t + B / 2) {
      const x = ev[this.next++], v = vs[x.v], to = this.find(x.id, x.n || 60);
      Object.assign(v, { on: true, tone: to, id: x.id, pos: 0, n: x.n, s: x.s, t0: t, end: x.end, e: to.env.a ? 0 : 1, g: to.env.a ? 0 : x.amp * to.level, amp: x.amp * to.level, l: 1 - Math.max(0, x.pan), r: 1 + Math.min(0, x.pan), echo: x.echo, rate: x.rate });
    }
    const F = t / this.spf, last = song.rows - 1;
    while (this.row < last && T[this.row + 1] <= F) this.row++;
    const pos = this.row + (F - T[this.row]) / (T[this.row + 1] - T[this.row]);
    this.fade = song.fade && pos > song.fade[0] ? Math.max(0, 1 - (pos - song.fade[0]) / (song.fade[1] - song.fade[0])) ** 1.4 : 1;
    while (this.frames.length / 12 <= F) {
      const lv = (v: Voice) => (v.on ? Math.min(15, (v.e * v.amp * this.fade * 12) / v.tone.level) : 0), later = (i: number, j: number) => (vs[j].t0 > vs[i].t0 ? vs[j] : vs[i]);
      const a = later(0, 8), b = vs[2].on ? later(1, 2) : vs[1], c = later(5, 10), d = vs[6].on && t - vs[6].t0 < SR * 0.12 ? vs[6] : later(7, 11);
      this.frames.push(pos, pulsePeriod(a.n), lv(a), code(a), pulsePeriod(b.n), lv(b), code(b), triPeriod(c.n), c.on && t < c.end ? code(c) : 0, d === vs[6] ? 9 : 2, d.on ? Math.max(0, 14 * (1 - (t - d.t0) / (SR * 0.2))) : 0, 0);
    }
  }
  /** 声の強さと高さをB個分進め、[目標の強さ, 高さ] を返す。鳴り終わったら null */
  move(v: Voice, t: number): [number, number] | null {
    const { env, vib, bend } = v.tone, dt = B / SR, age = (t - v.t0) / SR;
    if (t >= v.end) { v.e *= Math.exp(-dt / env.r); if (v.e < 0.002) { v.on = false; return null; } }
    else if (age < env.a) v.e = Math.min(1, (age + dt) / env.a);
    else if (v.e > env.s + 0.004) v.e += (env.s - v.e) * (1 - Math.exp(-dt / env.d));
    else if (env.f) v.e *= Math.exp(-dt / env.f);
    let n = v.n + (v.s ? v.s * Math.max(0, 1 - age / 0.085) : 0) + bend * Math.exp(-age / 0.022);
    if (vib && age > vib[0]) n += Math.sin((age - vib[0]) * vib[2] * Math.PI * 2) * vib[1] * Math.min(1, (age - vib[0]) / 0.25);
    return [v.e * v.amp * this.fade, hz(n)];
  }
  /** 次の曲へ早めに切り替えても残響が途切れないよう、最後の1秒弱は無音にする */
  gate(t: number) { return Math.max(0, Math.min(1, (this.total - t - SR * 0.92) / (SR * 0.3))); }
  result(pcm: Int16Array<ArrayBuffer>) { return { pcm, frames: Float32Array.from(this.frames), fs: SR, ch: 2 }; }
}
