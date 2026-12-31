import { FRAME_HZ } from './apu';
import { Player } from './player';
import { renderGba } from './pcm/gba';
import { renderSfc } from './pcm/sfc';
import type { Regs, Song } from './types';

/** ファミコン風で書き出す音声のサンプリング周波数 */
export const FS = 44100;
/** 音源。fc=ファミコン風 sfc=スーパーファミコン風 gba=ゲームボーイアドバンス風 */
export const CHIPS = ['fc', 'sfc', 'gba'] as const;
export type Chip = (typeof CHIPS)[number];
export interface Options { tempo: number; mute: boolean[]; chip: Chip }
/** 1曲分の音声(16ビット)と形式、画面表示用に1/60秒ごとに記録した音源の状態 */
export interface Rendered { pcm: Int16Array<ArrayBuffer>; frames: Float32Array<ArrayBuffer>; fs: number; ch: number }

const FIELDS = 12;
const LEVEL = 1.9;
/** 大きすぎる山だけを丸めて、音割れを防ぐ */
const limit = (y: number) => { const a = Math.abs(y); return a < 0.8 ? y : Math.sign(y) * (0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19)); };

export function renderSong(song: Song, { tempo, mute, chip }: Options): Rendered {
  if (chip === 'sfc') return renderSfc(song, tempo, mute);
  if (chip === 'gba') return renderGba(song, tempo, mute);
  const p = new Player(FS, song, tempo, mute), frames: number[] = [];
  p.onframe = (r) => frames.push(r.pos, ...r.p1, ...r.p2, ...r.tri, ...r.noise);
  let pcm = new Int16Array(FS * 120), n = 0;
  for (;;) {
    const y = p.next();
    if (p.ended) break;
    if (n === pcm.length) { const big = new Int16Array(n + FS * 30); big.set(pcm); pcm = big; }
    pcm[n++] = Math.round(limit(y * LEVEL) * 32767);
  }
  return { pcm: pcm.slice(0, n), frames: Float32Array.from(frames), fs: FS, ch: 1 };
}

/** 再生位置(秒)での音源の状態 */
export function regsAt(frames: Float32Array, sec: number, tempo: number): Regs {
  const x = Math.max(0, sec * FRAME_HZ * tempo), last = frames.length / FIELDS - 1;
  const i = Math.min(last, Math.floor(x)), f = frames.subarray(i * FIELDS, (i + 1) * FIELDS);
  const next = i < last ? frames[(i + 1) * FIELDS] : f[0];
  return {
    pos: f[0] + (next - f[0]) * Math.min(1, x - i),
    p1: [f[1], f[2], f[3]], p2: [f[4], f[5], f[6]], tri: [f[7], f[8]], noise: [f[9], f[10], f[11]],
  };
}

/** 複数の曲をつないだWAVのヘッダー。data は音声のバイト数 */
export function wavHeader(data: number, fs = FS, ch = 1): ArrayBuffer {
  const b = new ArrayBuffer(44), v = new DataView(b);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + data, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, fs, true);
  v.setUint32(28, fs * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, data, true);
  return b;
}
