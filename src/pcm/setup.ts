/** 曲調ごとの楽器の割り当て。曲データの音色名(instruments.ts)を、録音音源の楽器に読み替える */
import type { Chip } from '../render';
import type { Song } from '../types';
import { toneName } from './tones';

export interface Setup {
  /** 読み替え。書いていない音色は BASE に従う */ map?: Record<string, string>;
  bass: string;
  /** 後ろで和音をのばす楽器 */ pad?: string;
  /** 残響 [遅れ(16ミリ秒単位), 返る強さ, 音量] */ echo: [number, number, number];
  /** 打楽器の再生の速さ。下げるとくすんだ音になる */ kit?: number;
}
const BASE: Record<string, string> = {
  lead50: 'oboe', lead25: 'violin', lead12: 'oboe', sweep: 'synth', brass: 'brass', flute: 'flute', sing: 'violin',
  pluck: 'harp', pluck12: 'guitar', bell: 'celesta', harpsi: 'harpsi', koto: 'koto', shaku: 'shaku', stab: 'piano', comp: 'epiano', pad: 'choir',
  dist: 'distg', chug: 'distg', clav: 'clav', skank: 'organ', steel: 'steel', piano: 'piano', epiano: 'epiano', reed: 'accordion',
  fiddle: 'violin', whistle: 'whistle', twang: 'twang', banjo: 'banjo', oud: 'oud', zurna: 'zurna',
};
const SETUP: Record<string, Setup> = {
  morning: { map: { lead50: 'flute', lead25: 'oboe', sweep: 'brass', stab: 'guitar', comp: 'piano' }, bass: 'ebass', pad: 'strings', echo: [9, 0.3, 0.24] },
  drive: { map: { lead25: 'sax', sing: 'synth', lead50: 'synth', lead12: 'synth', stab: 'epiano', pluck: 'epiano', pluck12: 'twang' }, bass: 'slap', pad: 'strings', echo: [12, 0.38, 0.3] },
  rain: { map: { sing: 'oboe' }, bass: 'fretless', pad: 'choir', echo: [15, 0.5, 0.42] },
  cafe: { map: { lead50: 'whistle', sing: 'sax', lead25: 'oboe', stab: 'guitar', comp: 'guitar', pluck: 'guitar' }, bass: 'abass', echo: [8, 0.25, 0.2] },
  engawa: { map: { pluck: 'koto' }, bass: 'oud', echo: [14, 0.42, 0.34] },
  dance: { map: { lead25: 'synth', lead12: 'synth', lead50: 'synth', stab: 'synth', pluck: 'synth', pluck12: 'clav' }, bass: 'synbass', pad: 'strings', echo: [11, 0.36, 0.28] },
  waltz: { map: { lead50: 'oboe', stab: 'accordion', comp: 'accordion' }, bass: 'abass', pad: 'strings', echo: [12, 0.42, 0.34] },
  classic: { bass: 'cello', echo: [13, 0.45, 0.34] },
  jazz: { map: { sing: 'sax', lead50: 'sax', lead25: 'oboe', comp: 'piano' }, bass: 'abass', echo: [7, 0.28, 0.2] },
  rock: { map: { lead50: 'distg', lead25: 'distg', pluck: 'twang' }, bass: 'ebass', echo: [9, 0.28, 0.2] },
  funk: { map: { lead25: 'sax', sing: 'sax', lead50: 'organ', stab: 'clav', pluck12: 'clav' }, bass: 'slap', echo: [7, 0.24, 0.17] },
  reggae: { map: { lead50: 'sax', lead25: 'organ', sing: 'oboe', pluck: 'guitar' }, bass: 'fretless', echo: [15, 0.5, 0.32] },
  latin: { map: { lead50: 'brass', lead25: 'brass' }, bass: 'abass', echo: [8, 0.26, 0.2] },
  tango: { bass: 'abass', pad: 'strings', echo: [10, 0.36, 0.28] },
  celtic: { map: { whistle: 'tin', bell: 'harp', comp: 'guitar', piano: 'guitar' }, bass: 'cello', pad: 'strings', echo: [12, 0.4, 0.32] },
  western: { map: { stab: 'guitar' }, bass: 'abass', pad: 'strings', echo: [13, 0.42, 0.32] },
  desert: { map: { stab: 'oud', pluck: 'oud' }, bass: 'ebass', pad: 'strings', echo: [14, 0.45, 0.34] },
  lofi: { map: { sing: 'sax' }, bass: 'fretless', pad: 'strings', echo: [12, 0.38, 0.28], kit: 0.82 },
};
export const setupOf = (style: string) => SETUP[style];

/**
 * ゲームボーイアドバンス風で変える所。明るい金管・ピチカート・マリンバと、内蔵のゲームボーイ音源を前に出す。
 * psg: は内蔵音源(0-2=矩形波 w=波形メモリ)
 */
const GBA: Record<string, { map?: Record<string, string>; bass?: string }> = {
  morning: { map: { lead50: 'trumpet', lead25: 'flute', sweep: 'psg:1', stab: 'piano', pluck: 'marimba', pluck12: 'pizz' } },
  drive: { map: { sing: 'psg:2', sweep: 'psg:1', lead50: 'psg:1', lead12: 'psg:0' } },
  rain: { map: { sing: 'horn' }, bass: 'psg:w' },
  cafe: { map: { lead25: 'horn', pluck: 'marimba' } },
  dance: { map: { sweep: 'psg:1', lead25: 'psg:1', lead12: 'psg:0', lead50: 'psg:2' }, bass: 'psg:w' },
  waltz: { map: { stab: 'pizz', pluck: 'pizz' } },
  classic: { map: { lead25: 'trumpet' } },
  rock: { map: { lead50: 'psg:2', lead25: 'psg:1' } },
  funk: { map: { lead50: 'trumpet' } },
  reggae: { map: { pluck: 'marimba' } },
  latin: { map: { lead50: 'trumpet', lead25: 'trumpet', pluck: 'marimba' } },
  tango: { map: { stab: 'pizz' } },
  celtic: { map: { comp: 'pizz', piano: 'pizz' } },
  western: { map: { lead25: 'horn' } },
  lofi: { bass: 'psg:w' },
};
export const pick = (style: string, inst: string, chip: Chip = 'sfc') => (chip === 'gba' ? GBA[style]?.map?.[inst] ?? (inst === 'brass' ? 'trumpet' : undefined) : undefined) ?? SETUP[style].map?.[inst] ?? BASE[inst];
export const bassOf = (style: string, chip: Chip) => (chip === 'gba' ? GBA[style]?.bass : undefined) ?? SETUP[style].bass;
const nameOf = (id: string) => (id === 'psg:w' ? '波形メモリ' : id.startsWith('psg:') ? '矩形波' : toneName(id));

/** 画面に出す、各パートの主な楽器の名前 */
export function namesOf(song: Song, chip: Chip): string[] {
  const main = (a: { i: string }[]) => {
    const n: Record<string, number> = {};
    for (const x of a) n[x.i] = (n[x.i] ?? 0) + 1;
    return nameOf(pick(song.style, Object.entries(n).sort((p, q) => q[1] - p[1])[0][0], chip));
  };
  return [main(song.p1), main(song.p2), nameOf(bassOf(song.style, chip)), 'ドラムセット'];
}
