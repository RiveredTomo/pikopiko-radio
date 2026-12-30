import type { Player } from './player';
import type { Regs, Song } from './types';

/** 画面 → 演奏側 */
export type ToPlayer =
  | { t: 'load'; song: Song }
  | { t: 'queue'; song: Song }
  | { t: 'tempo'; v: number }
  | { t: 'mute'; v: boolean[] };
/** 演奏側 → 画面 */
export type FromPlayer = { t: 'song'; code: string } | { t: 'regs'; r: Regs };

export function control(p: Player, post: (m: FromPlayer) => void) {
  p.onsong = (code) => post({ t: 'song', code });
  p.onframe = (r) => post({ t: 'regs', r });
  return (m: ToPlayer) => {
    if (m.t === 'load') p.load(m.song);
    else if (m.t === 'queue') p.queue(m.song);
    else if (m.t === 'tempo') p.tempo = m.v;
    else p.mute = m.v;
  };
}
