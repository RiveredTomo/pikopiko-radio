/** 曲データの型。行(row) = 16分音符1つ分。 */
export type Duty = 0 | 1 | 2 | 3;

export interface Note {
  /** 開始行 */ r: number;
  /** 長さ(行)。小数可 */ l: number;
  /** MIDIノート番号 */ n: number;
  /** 音量 0-15 */ v: number;
  /** 音色名(instruments.ts) */ i: string;
  /** 高速アルペジオ: 1/60秒ごとに切り替える半音オフセット */ a?: number[];
  /** しゃくり: 開始時の半音ずれ。数フレームで0に戻る */ s?: number;
}
export interface Hit { r: number; /** ドラム名 */ d: string; v: number }
export interface Chord {
  r: number; l: number; name: string;
  /** 主音からの半音で表した構成音(根音が先頭) */ rel: number[];
  /** 絶対ピッチクラス(根音が先頭) */ pcs: number[];
}
export interface Section { key: string; r: number; bars: number }
export interface Song {
  code: string; style: string; title: string; keyName: string;
  bpm: number; bar: number; rows: number;
  /** 1行あたりのフレーム数(1/60秒)。複数なら順に繰り返す=スイング */ groove: number[];
  /** リタルダンド [開始行, 終了行, 終了時に1行の長さが何倍になるか] */ rit?: [number, number, number];
  /** 終わり方の種類(endings.ts) */ ending: string;
  /** フェードアウトの区間 [開始行, 終了行] */ fade?: [number, number];
  /** バスドラムを三角波でも鳴らす */ triKick: boolean;
  sections: Section[]; chords: Chord[];
  p1: Note[]; p2: Note[]; tri: Note[]; noise: Hit[];
}
/** 音源の現在のレジスタ値。画面表示用。スーパーファミコン風では duty と tri の on に、音色番号(16から)が入る */
export interface Regs {
  pos: number;
  p1: [period: number, vol: number, duty: number];
  p2: [period: number, vol: number, duty: number];
  tri: [period: number, on: number];
  noise: [period: number, vol: number, mode: number];
}
