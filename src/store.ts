import { parseCode } from './composer';
import { CHIPS, type Chip } from './render';
import { styleById } from './styles';

export interface Item { code: string; title: string }
/** 設定・お気に入り・履歴。この端末の中にだけ残す */
export const saved = {
  /** 'auto' | 'fav' | 曲調のid */ mode: 'auto',
  /** 音源 */ chip: 'fc' as Chip,
  volume: 80, tempo: 100, mute: [false, false, false, false],
  favs: [] as Item[], past: [] as Item[], hintClosed: false,
};
const KEY = 'pikopiko-radio';
const items = (a: unknown): Item[] => (Array.isArray(a) ? a.filter((x) => x && parseCode(String(x.code)) && typeof x.title === 'string').map((x) => ({ code: x.code, title: x.title })) : []);
try {
  const o = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  saved.favs = items(o.favs); saved.past = items(o.past);
  if (o.mode === 'auto' || styleById(o.mode) || (o.mode === 'fav' && saved.favs.length)) saved.mode = o.mode;
  if (CHIPS.includes(o.chip)) saved.chip = o.chip;
  if (o.volume >= 0 && o.volume <= 100) saved.volume = +o.volume;
  if (o.tempo >= 70 && o.tempo <= 130) saved.tempo = +o.tempo;
  if (Array.isArray(o.mute)) saved.mute = [0, 1, 2, 3].map((i) => !!o.mute[i]);
  saved.hintClosed = !!o.hintClosed;
} catch { /* 保存できない環境では初期値で動く */ }
export const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* 同上 */ } };
