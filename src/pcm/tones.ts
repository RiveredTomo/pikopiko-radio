/**
 * スーパーファミコン風・ゲームボーイアドバンス風で使う楽器。短い波形を計算で作り、
 * 前者は実機と同じ方式の4ビット圧縮(BRR)、後者は低いサンプリング周波数の8ビットにする。
 * 録音した音や、ゲームから取り出した音は使っていない。
 */
import { hash, Rng } from '../rng';

/** 出力のサンプリング周波数 */
export const SR = 32000;
/** 波形の持ち方と、そのサンプリング周波数 */
export type Codec = 'brr' | 'pcm8';
export const RATE: Record<Codec, number> = { brr: SR, pcm8: SR / 2 };
/** ゲームボーイアドバンス風で録音音源を混ぜる速さ。打楽器はこの速さで持ち、補間せずに出す */
export const MIX = 13379;
const HIT_RATE: Record<Codec, number> = { brr: SR, pcm8: MIX };
export interface Env { /** 立ち上がり(秒) */ a: number; /** 減衰の時定数 */ d: number; /** 持続の強さ */ s: number; /** 持続中に弱まる時定数。0なら弱まらない */ f: number; /** 離したあとの時定数 */ r: number }
interface Spec {
  /** 画面に出す名前 */ name: string;
  /** 32kHzでの1周期のサンプル数。基準の高さは SR/P */ P: number;
  /** 倍音の強さ(1倍音から) */ h: number[];
  /** ループに入るまでの長さ(秒) */ len: number;
  /** 倍音kが弱まる速さ(毎秒)= [0]+[1]*k。弦をはじく音に使う */ dec?: [number, number];
  /** 倍音kが立ち上がる時定数(秒)= [0]+[1]*k。吹く・こする音に使う */ rise?: [number, number];
  /** 合奏の音程の幅(セント) */ ens?: number;
  /** 金属的な、すぐ消える成分 [倍率, 強さ, 弱まる速さ] */ inh?: [number, number, number][];
  /** 出だしの雑音 [強さ, 弱まる速さ] */ click?: [number, number];
  /** 息の雑音 */ air?: number;
  /** 出だしの音程のずれ(半音) */ bend?: number;
  /** ビブラート [始まるまでの秒, 深さ(半音), 毎秒の回数] */ vib?: [number, number, number];
  env: Env; gain?: number;
}
export interface Tone { data: Float32Array; /** くり返しの開始位置。-1なら1回だけ */ loop: number; end: number; hz: number; level: number; env: Env; bend: number; vib?: [number, number, number] }

const H = (n: number, f: (k: number) => number) => Array.from({ length: n }, (_, i) => f(i + 1));
/** 弦のb(0-0.5)の位置をはじいたときの倍音 */
const pluck = (b: number, n: number, tilt = 1) => H(n, (k) => Math.abs(Math.sin(Math.PI * k * b)) / k ** tilt);
/** 口や胴の響き: 中心の倍音・幅・強さ */
const body = (h: number[], ...peaks: [number, number, number][]) => h.map((a, i) => a * (0.25 + peaks.reduce((s, [c, w, g]) => s + g * Math.exp(-(((i + 1 - c) / w) ** 2)), 0)));
const HOLD = (a: number, r = 0.06): Env => ({ a, d: 0.3, s: 0.85, f: 0, r });
const RING = (f: number, r = 0.09): Env => ({ a: 0, d: 0.12, s: 0.8, f, r });

const SPEC: Record<string, Spec> = {
  // 吹く・こする
  flute: { name: 'フルート', P: 64, h: [1, 0.36, 0.14, 0.05, 0.03], len: 0.16, rise: [0.02, 0.012], air: 0.035, click: [0.16, 26], env: HOLD(0.03, 0.07), vib: [0.28, 0.22, 5.2] },
  whistle: { name: '口笛', P: 64, h: [1, 0.1, 0.04], len: 0.12, rise: [0.012, 0.01], air: 0.045, click: [0.12, 40], env: HOLD(0.02, 0.06), vib: [0.2, 0.3, 5.6], bend: -0.5 },
  tin: { name: 'ティンホイッスル', P: 64, h: [1, 0.42, 0.1, 0.06, 0.02], len: 0.08, rise: [0.006, 0.004], air: 0.03, click: [0.2, 60], env: HOLD(0.01, 0.04), vib: [0.25, 0.18, 5.6] },
  shaku: { name: '尺八', P: 64, h: [1, 0.22, 0.3, 0.06, 0.08, 0.02], len: 0.2, rise: [0.03, 0.01], air: 0.11, click: [0.5, 16], env: HOLD(0.05, 0.1), vib: [0.35, 0.4, 4.8], bend: -0.7 },
  oboe: { name: 'オーボエ', P: 64, h: [0.5, 0.8, 1, 0.7, 0.42, 0.3, 0.18, 0.12, 0.08, 0.05], len: 0.1, rise: [0.01, 0.003], env: HOLD(0.02, 0.05), vib: [0.25, 0.2, 5.4], gain: 0.85 },
  sax: { name: 'サックス', P: 64, h: [0.9, 1, 0.72, 0.5, 0.36, 0.3, 0.2, 0.15, 0.1, 0.07, 0.04], len: 0.14, rise: [0.014, 0.006], air: 0.02, click: [0.25, 30], env: HOLD(0.025, 0.07), vib: [0.3, 0.26, 5], bend: -0.4, gain: 0.9 },
  brass: { name: 'トランペット', P: 64, h: [0.7, 0.95, 1, 0.85, 0.66, 0.5, 0.36, 0.26, 0.18, 0.12, 0.08], len: 0.14, rise: [0.008, 0.008], click: [0.12, 60], env: { a: 0.012, d: 0.12, s: 0.78, f: 0, r: 0.05 }, vib: [0.35, 0.18, 5.5], bend: -0.35, gain: 0.85 },
  zurna: { name: 'ズルナ', P: 64, h: [0.3, 0.55, 0.9, 1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.12, 0.08], len: 0.08, rise: [0.006, 0.003], ens: 5, env: HOLD(0.015, 0.04), vib: [0.15, 0.35, 6], bend: -0.6, gain: 0.72 },
  violin: { name: 'バイオリン', P: 64, h: body(H(14, (k) => 1 / k ** 0.85), [1, 1, 0.8], [5, 2, 0.9], [9, 2.5, 0.6]), len: 0.16, rise: [0.03, 0.004], click: [0.08, 30], air: 0.012, env: HOLD(0.045, 0.08), vib: [0.18, 0.28, 5.8], gain: 0.9 },
  cello: { name: 'チェロ', P: 256, h: body(H(24, (k) => 1 / k ** 0.9), [2, 2, 0.9], [6, 3, 0.6], [15, 5, 0.4]), len: 0.12, rise: [0.02, 0.002], env: HOLD(0.03, 0.08), gain: 1.1 },
  strings: { name: 'ストリングス', P: 128, h: body(H(20, (k) => 1 / k ** 0.95), [2, 2, 0.9], [7, 4, 0.7]), len: 0.12, rise: [0.05, 0.003], ens: 9, env: { a: 0.16, d: 0.5, s: 0.9, f: 0, r: 0.22 } },
  choir: { name: 'コーラス', P: 128, h: body(H(16, (k) => 1 / k ** 0.6), [3, 1.3, 1.3], [5, 1.4, 0.8], [11, 2, 0.35]), len: 0.12, rise: [0.05, 0.002], ens: 10, air: 0.02, env: { a: 0.2, d: 0.5, s: 0.9, f: 0, r: 0.25 } },
  accordion: { name: 'アコーディオン', P: 64, h: [0.8, 0.75, 1, 0.55, 0.6, 0.3, 0.32, 0.16, 0.16, 0.08], len: 0.06, rise: [0.01, 0.002], ens: 12, env: HOLD(0.02, 0.05), gain: 0.85 },
  organ: { name: 'オルガン', P: 128, h: [0.9, 0.8, 0.6, 0.55, 0, 0.35, 0, 0.3, 0, 0, 0, 0.12], len: 0.03, rise: [0.002, 0], ens: 4, click: [0.2, 160], env: { a: 0.003, d: 0.2, s: 0.9, f: 0, r: 0.02 } },
  synth: { name: 'シンセ', P: 64, h: H(12, (k) => (1 / k) * Math.exp(-k * 0.06)), len: 0.05, ens: 8, env: { a: 0.004, d: 0.2, s: 0.75, f: 0, r: 0.07 }, vib: [0.3, 0.2, 5.6], gain: 0.9 },
  distg: { name: 'ひずみギター', P: 128, h: body(H(26, (k) => 1 / k ** 0.55), [2, 2, 0.7], [10, 6, 0.9], [18, 5, 0.4]), len: 0.08, ens: 5, click: [0.5, 90], env: { a: 0, d: 0.25, s: 0.8, f: 2.5, r: 0.05 }, vib: [0.25, 0.28, 5.6], gain: 0.8 },
  // はじく・たたく
  piano: { name: 'ピアノ', P: 128, h: H(18, (k) => (1 / k ** 1.15) * (k % 7 ? 1 : 0.4)), len: 0.32, dec: [0.6, 0.75], inh: [[7.3, 0.12, 30], [11.7, 0.08, 45]], click: [0.35, 90], env: RING(1.1, 0.08) },
  epiano: { name: 'エレピ', P: 128, h: [1, 0.28, 0.1, 0.12, 0.03, 0.03], len: 0.3, dec: [0.4, 0.8], inh: [[14, 0.3, 16], [7, 0.12, 12]], env: RING(1.5, 0.1), vib: [0, 0.05, 4.5], gain: 1.05 },
  harp: { name: 'ハープ', P: 128, h: pluck(0.42, 14, 1.2), len: 0.25, dec: [1, 1.2], click: [0.15, 120], env: RING(0.9, 0.35) },
  guitar: { name: 'ギター', P: 128, h: pluck(0.24, 20, 0.9), len: 0.25, dec: [1.2, 0.9], click: [0.3, 110], inh: [[1.62, 0.2, 40]], env: RING(0.7, 0.1) },
  twang: { name: 'エレキギター', P: 128, h: pluck(0.13, 24, 0.7), len: 0.25, dec: [0.8, 0.55], click: [0.3, 140], env: RING(1.3, 0.12), vib: [0.1, 0.16, 5.5], bend: 0.35 },
  banjo: { name: 'バンジョー', P: 128, h: pluck(0.09, 24, 0.55), len: 0.16, dec: [5, 1.1], click: [0.6, 130], env: RING(0.28, 0.06), gain: 1.1 },
  oud: { name: 'ウード', P: 128, h: pluck(0.17, 20, 0.85), len: 0.2, dec: [2.4, 0.9], click: [0.5, 100], inh: [[1.4, 0.25, 35]], env: RING(0.5, 0.09), bend: -0.3 },
  koto: { name: '琴', P: 128, h: pluck(0.11, 24, 0.75), len: 0.28, dec: [1, 0.8], click: [0.35, 150], env: RING(1, 0.3), bend: 0.3, vib: [0.2, 0.12, 5] },
  harpsi: { name: 'チェンバロ', P: 128, h: pluck(0.07, 30, 0.6), len: 0.22, dec: [1.2, 0.45], click: [0.5, 200], env: RING(1, 0.05), gain: 0.9 },
  clav: { name: 'クラビ', P: 128, h: pluck(0.12, 22, 0.55), len: 0.12, dec: [4, 0.7], click: [0.4, 200], env: RING(0.4, 0.025), gain: 0.95 },
  celesta: { name: 'オルゴール', P: 64, h: [1, 0.12, 0.05, 0.16], len: 0.2, dec: [1.2, 1.4], inh: [[2.76, 0.3, 18], [5.4, 0.22, 34]], click: [0.12, 300], env: RING(0.9, 0.4), gain: 1.05 },
  steel: { name: 'スチールパン', P: 64, h: [1, 0.55, 0.32, 0.12, 0.06], len: 0.16, dec: [2, 1.6], inh: [[2.72, 0.2, 22], [4.1, 0.12, 30]], click: [0.2, 160], env: RING(0.6, 0.18), bend: 0.12 },
  // ベース
  ebass: { name: 'ベース', P: 256, h: pluck(0.2, 20, 1), len: 0.16, dec: [0.8, 0.9], click: [0.2, 110], env: RING(2, 0.03) },
  slap: { name: 'スラップベース', P: 256, h: pluck(0.08, 32, 0.8), len: 0.16, dec: [1, 0.6], click: [0.6, 160], env: RING(1.4, 0.02) },
  abass: { name: 'ウッドベース', P: 256, h: pluck(0.36, 14, 1.25), len: 0.2, dec: [1.4, 1.3], click: [0.3, 60], env: RING(0.9, 0.05), bend: 0.15 },
  fretless: { name: 'フレットレス', P: 256, h: [1, 0.6, 0.35, 0.16, 0.08, 0.04], len: 0.12, rise: [0.004, 0.012], env: { a: 0.012, d: 0.4, s: 0.8, f: 2, r: 0.05 }, bend: -0.25, vib: [0.35, 0.12, 5] },
  synbass: { name: 'シンセベース', P: 256, h: H(24, (k) => (1 / k) * Math.exp(-k * 0.05)), len: 0.12, dec: [0, 0.7], env: { a: 0, d: 0.15, s: 0.75, f: 0, r: 0.02 } },
  // ゲームボーイアドバンス風の楽器。立ち上がりはほぼ一瞬、離すとすぐ切れる
  trumpet: { name: 'トランペット', P: 64, h: [0.5, 0.8, 1, 1, 0.92, 0.78, 0.62, 0.5, 0.38, 0.3, 0.22, 0.15], len: 0.1, rise: [0.003, 0.004], click: [0.15, 70], env: { a: 0, d: 0.1, s: 0.76, f: 0, r: 0.024 }, vib: [0.3, 0.25, 5.2], bend: -0.25, gain: 0.95 },
  horn: { name: 'ホルン', P: 64, h: [1, 0.85, 0.5, 0.3, 0.16, 0.09, 0.05], len: 0.12, rise: [0.01, 0.007], env: { a: 0, d: 0.12, s: 0.87, f: 0, r: 0.038 }, vib: [0.35, 0.14, 5] },
  gflute: { name: 'フルート', P: 64, h: [1, 0.42, 0.18, 0.07, 0.04], len: 0.14, rise: [0.007, 0.006], air: 0.03, click: [0.2, 40], env: { a: 0, d: 1, s: 1, f: 0, r: 0.03 }, vib: [0.22, 0.24, 5.4] },
  gstr: { name: 'ストリングス', P: 128, h: body(H(20, (k) => 1 / k ** 0.85), [2, 2, 0.9], [7, 4, 0.9]), len: 0.1, rise: [0.022, 0.002], ens: 10, env: { a: 0, d: 1, s: 1, f: 0, r: 0.05 } },
  tuba: { name: 'チューバ', P: 256, h: [1, 0.95, 0.7, 0.45, 0.28, 0.16, 0.09, 0.05], len: 0.12, rise: [0.008, 0.005], click: [0.1, 60], env: { a: 0, d: 0.2, s: 0.9, f: 0, r: 0.038 } },
  timpani: { name: 'ティンパニ', P: 256, h: [1, 0, 0.05], len: 0.3, dec: [1, 1], inh: [[1.5, 0.5, 9], [1.98, 0.35, 12], [2.44, 0.22, 16]], click: [0.6, 120], env: RING(0.38, 0.13), gain: 1.1 },
  pizz: { name: 'ピチカート', P: 128, h: pluck(0.2, 16, 0.95), len: 0.14, dec: [7, 1.4], click: [0.35, 90], env: RING(0.13, 0.02), gain: 1.2 },
  xylo: { name: '木琴', P: 64, h: [1, 0.04, 0.4], len: 0.1, dec: [8, 3], inh: [[6.2, 0.2, 70]], click: [0.4, 240], env: RING(0.12, 0.07), gain: 1.2 },
  glock: { name: '鉄琴', P: 64, h: [1, 0.06, 0.03], len: 0.2, dec: [1.5, 2], inh: [[2.76, 0.4, 14], [5.4, 0.25, 30]], click: [0.15, 300], env: RING(0.5, 0.3), gain: 1.05 },
};

/** 打楽器。t=経過秒 i=番号 n=雑音 を受け取り、波形を返す */
const TAU = Math.PI * 2;
/** 音程が高い所から落ちる太鼓: 底の高さ・落差・落ちる速さ */
const drop = (t: number, f: number, g: number, k: number) => Math.sin(TAU * (f * t + (g / k) * (1 - Math.exp(-k * t))));
const HIT: Record<string, { len: number; level: number; hp?: number; w: (t: number, n: number) => number }> = {
  k: { len: 0.28, level: 1.15, w: (t, n) => drop(t, 46, 150, 36) * Math.exp(-t * 12) + n * 0.25 * Math.exp(-t * 350) },
  s: { len: 0.24, level: 0.8, w: (t, n) => drop(t, 178, 90, 60) * 0.55 * Math.exp(-t * 26) + n * 0.8 * Math.exp(-t * 17) },
  c: { len: 0.24, level: 0.8, hp: 0.6, w: (t, n) => n * (Math.exp(-t * 22) * (t > 0.026 ? 1 : 0) + [0, 0.012, 0.024].reduce((a, o) => a + (t >= o ? Math.exp(-(t - o) * 260) : 0), 0)) },
  h: { len: 0.07, level: 0.34, hp: 0.95, w: (t, n) => n * Math.exp(-t * 80) },
  o: { len: 0.36, level: 0.34, hp: 0.95, w: (t, n) => n * Math.exp(-t * 11) },
  q: { len: 0.12, level: 0.26, hp: 0.95, w: (t, n) => n * Math.min(1, t / 0.018) * Math.exp(-t * 42) },
  C: { len: 0.9, level: 0.55, hp: 0.9, w: (t, n) => (n + 0.3 * Math.sin(TAU * 3170 * t) * Math.sin(TAU * 4410 * t)) * Math.exp(-t * 4) },
  r: { len: 0.08, level: 0.5, w: (t, n) => (Math.sin(TAU * 1720 * t) + Math.sin(TAU * 910 * t) * 0.6) * Math.exp(-t * 90) + n * 0.4 * Math.exp(-t * 400) },
  w: { len: 0.1, level: 0.5, w: (t) => Math.sin(TAU * 830 * t) * Math.exp(-t * 55) + Math.sin(TAU * 2210 * t) * 0.3 * Math.exp(-t * 110) },
  t: { len: 0.32, level: 0.95, w: (t, n) => drop(t, 105, 80, 24) * Math.exp(-t * 11) + n * 0.2 * Math.exp(-t * 120) },
  T: { len: 0.5, level: 1.1, w: (t, n) => drop(t, 66, 60, 26) * Math.exp(-t * 7) + n * 0.35 * Math.exp(-t * 90) },
  b: { len: 0.24, level: 0.36, w: (t) => (Math.sign(Math.sin(TAU * 562 * t)) + Math.sign(Math.sin(TAU * 845 * t))) * (Math.exp(-t * 16) * 0.6 + Math.exp(-t * 90)) },
  j: { len: 0.2, level: 0.3, hp: 0.95, w: (t, n) => (n * 0.7 + Math.sin(TAU * 6100 * t) * 0.4) * (Math.exp(-t * 26) + 0.5 * Math.exp(-(((t - 0.045) / 0.01) ** 2))) },
  u: { len: 0.2, level: 0.62, w: (t, n) => drop(t, 205, 70, 50) * Math.exp(-t * 20) + n * 0.25 * Math.exp(-t * 180) },
  d: { len: 0.12, level: 0.3, w: (t) => Math.sin(TAU * (820 * t + 3200 * t * t)) * Math.min(1, t / 0.004) * Math.exp(-t * 42) },
};

/** 実機の音声圧縮(BRR)。16サンプルごとに4種類の予測と13段階の細かさから、いちばん近いものを選ぶ */
export function brr(x: Float64Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(x.length), try_ = new Float64Array(16), best = new Float64Array(16);
  let p1 = 0, p2 = 0;
  for (let b = 0; b < x.length; b += 16) {
    let be = Infinity;
    for (let f = 0; f < (b ? 4 : 1); f++) {
      const c1 = [0, 15 / 16, 61 / 32, 115 / 64][f], c2 = [0, 0, -15 / 16, -13 / 16][f];
      for (let sh = 1; sh <= 12; sh++) {
        const st = 2 ** (sh - 1); let a = p1, z = p2, err = 0;
        for (let i = 0; i < 16 && err < be; i++) {
          const goal = (x[b + i] ?? 0) * 32000, pred = a * c1 + z * c2;
          const y = Math.max(-32768, Math.min(32767, Math.max(-8, Math.min(7, Math.round((goal - pred) / st))) * st + pred));
          err += (y - goal) ** 2; try_[i] = y; z = a; a = y;
        }
        if (err < be) { be = err; best.set(try_); }
      }
    }
    for (let i = 0; i < 16 && b + i < x.length; i++) out[b + i] = best[i] / 32768;
    p1 = best[15]; p2 = best[14];
  }
  return out;
}
/** 音量をそろえるための、聞こえる強さの目安 */
const rms = (x: ArrayLike<number>, from: number, to: number) => { let s = 0; for (let i = from; i < to; i++) s += x[i] * x[i]; return Math.sqrt(s / (to - from)); };
/** くり返しの継ぎ目をまたいで補間できるよう、末尾に続きを4つ足す */
function finish(x: Float64Array, loop: number, codec: Codec): Float32Array {
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  const z = x.map((v) => (v / peak) * 0.95), y = codec === 'brr' ? brr(z) : z.map((v) => Math.round(v * 127) / 127), data = new Float32Array(y.length + 4);
  data.set(y); if (loop >= 0) for (let i = 0; i < 4; i++) data[y.length + i] = y[loop + i];
  return data;
}

/** 高い音では、折り返して濁る倍音を抜いた別の波形を使う(各音域のいちばん上の音と、残す高さの上限) */
const ZONES: Record<Codec, { top: number[]; keep: number }> = {
  brr: { top: [72, 84, 108], keep: 0.46875 },
  // 少しだけ折り返しを残して、当時らしいざらつきを出す
  pcm8: { top: [67, 79, 91, 108], keep: 0.55 },
};
function build(id: string, zone: number, codec: Codec): Tone {
  const s = SPEC[id], R = new Rng(hash(id)), rate = RATE[codec], P = (s.P * rate) / SR, top = Math.max(2, Math.floor((rate * ZONES[codec].keep) / (440 * 2 ** ((ZONES[codec].top[zone] - 69) / 12))));
  const A = Math.max(2, Math.round((s.len * rate) / P)) * P, cycles = s.ens ? 128 : s.air ? 64 : 1, L = cycles * P, N = A + L;
  const x = new Float64Array(N);
  s.h.forEach((amp, i) => {
    const k = i + 1;
    if (!amp || k >= P / 2 || k > top) return;
    // 合奏は、少しずつ高さの違う3人分を重ねる。くり返しの長さにちょうど収まる高さだけを使う
    const off = s.ens ? Math.max(1, Math.round(k * cycles * (2 ** (s.ens / 1200) - 1))) : 0;
    for (const o of s.ens ? [0, off, -off] : [0]) {
      const w = (TAU * (k * cycles + o)) / L, ph = s.dec && !s.ens ? 0 : R.next() * TAU;
      for (let n = 0; n < N; n++) {
        const t = Math.min(n, A) / rate;
        x[n] += amp * Math.sin(w * n + ph) * (s.rise ? 1 - Math.exp(-t / (s.rise[0] + s.rise[1] * k)) : 1) * (s.dec ? Math.exp(-t * (s.dec[0] + s.dec[1] * k)) : 1);
      }
    }
  });
  const base = rms(x, s.dec ? 0 : A, s.dec ? Math.min(N, A) : N);
  if (s.air) {
    // 輪になった雑音なので、くり返しても継ぎ目がない
    const z = Float64Array.from({ length: L }, () => R.next() * 2 - 1);
    for (let n = 0; n < N; n++) { const i = (((n - A) % L) + L) % L; x[n] += (z[i] + z[(i + 1) % L] - z[(i + 6) % L] - z[(i + 7) % L]) * s.air * base * 1.6 * Math.min(1, n / (0.02 * rate)); }
  }
  // すぐ消える成分は、くり返しに入る前に0にする
  for (const [q, amp, k] of s.inh ?? []) if (q < top) for (let n = 0; n < A; n++) x[n] += Math.sin((TAU * q * n) / P) * amp * base * 1.8 * Math.exp((-n / rate) * k) * (1 - n / A);
  if (s.click) { let lp = 0; for (let n = 0; n < A; n++) { lp += (R.next() * 2 - 1 - lp) * 0.6; x[n] += lp * s.click[0] * base * 1.8 * Math.exp((-n / rate) * s.click[1]) * (1 - n / A); } }
  const data = finish(x, A, codec);
  const loud = s.dec ? rms(data, 0, Math.min(N, Math.round(0.15 * rate))) : rms(data, A, N);
  return { data, loop: A, end: N, hz: rate / P, level: (0.2 / loud) * (s.gain ?? 1), env: s.env, bend: s.bend ?? 0, vib: s.vib };
}
function buildHit(id: string, codec: Codec): Tone {
  const s = HIT[id], R = new Rng(hash(`hit${id}`)), rate = HIT_RATE[codec], N = Math.ceil((s.len * rate) / 16) * 16, x = new Float64Array(N);
  let px = 0, y = 0;
  for (let n = 0; n < N; n++) {
    const v = s.w(n / rate, R.next() * 2 - 1);
    if (s.hp) { y = s.hp * 0.6 * (y + v - px); px = v; x[n] = y; } else x[n] = v;
    x[n] *= Math.min(1, ((N - n) * SR) / rate / 200);
  }
  return { data: finish(x, -1, codec), loop: -1, end: N, hz: 1, level: s.level, env: { a: 0, d: 1, s: 1, f: 0, r: 0.05 }, bend: 0 };
}

const cache = new Map<string, Tone>();
/** 使う楽器だけを、最初に使うときに作る。n=鳴らす高さ */
export function tone(id: string, n = 60, codec: Codec = 'brr'): Tone {
  const zone = Math.max(0, ZONES[codec].top.findIndex((z) => n <= z)), key = id + zone + codec;
  let t = cache.get(key);
  if (!t) cache.set(key, (t = id.startsWith('hit:') ? buildHit(id.slice(4), codec) : build(id, zone, codec)));
  return t;
}
export const TONES = Object.keys(SPEC), HITS = Object.keys(HIT);
export const toneName = (id: string) => SPEC[id].name;
/** 画面の波形用に、鳴り続けている部分の1周期を64点で返す */
const waves = new Map<string, number[]>();
export function wave(id: string): number[] {
  let w = waves.get(id);
  if (!w) {
    const s = SPEC[id], t = s.dec ? Math.min(0.1, s.len) : 0;
    w = Array.from({ length: 64 }, (_, i) => s.h.slice(0, 20).reduce((a, h, k) => a + h * Math.sin((TAU * (k + 1) * i) / 64) * (s.dec ? Math.exp(-t * (s.dec[0] + s.dec[1] * (k + 1))) : 1), 0));
    const m = Math.max(...w.map(Math.abs)); w = w.map((v) => v / m); waves.set(id, w);
  }
  return w;
}
