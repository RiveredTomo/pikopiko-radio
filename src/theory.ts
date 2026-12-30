import type { Chord } from './types';

/** 和音と音階 */
const NUM: Record<string, number> = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
export const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function parseChord(sym: string, key: number): Omit<Chord, 'r' | 'l'> {
  const m = /^(b?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(maj7|7|6|5|ø|o)?$/.exec(sym);
  if (!m) throw new Error(`コード記号が読めません: ${sym}`);
  const minor = m[2] === m[2].toLowerCase(), q = m[3] ?? '';
  const root = mod12(NUM[m[2].toUpperCase()] - (m[1] ? 1 : 0));
  const iv = q === '5' ? [0, 7] : q === 'o' ? [0, 3, 6, 9] : q === 'ø' ? [0, 3, 6, 10] : [0, minor ? 3 : 4, 7];
  if (q === '7') iv.push(10); else if (q === 'maj7') iv.push(11); else if (q === '6') iv.push(9);
  const suffix = q === 'ø' ? 'm7b5' : q === 'o' ? 'dim7' : q === '5' ? '5' : (minor ? 'm' : '') + q;
  return { name: NAMES[mod12(root + key)] + suffix, rel: iv.map((i) => root + i), pcs: iv.map((i) => mod12(root + i + key)) };
}
export function parseProg(prog: string, bar: number, key: number): Chord[] {
  return prog.split('|').flatMap((b, i) => {
    const cs = b.trim().split(/\s+/);
    return cs.map((c, j) => {
      const at = bar === 12 && cs.length === 2 ? [0, 8, 12] : cs.map((_, k) => (bar / cs.length) * k).concat(bar);
      return { ...parseChord(c, key), r: i * bar + at[j], l: at[j + 1] - at[j] };
    });
  });
}
export const chordAt = (cs: Chord[], r: number) => cs.find((c) => r >= c.r && r < c.r + c.l) ?? cs[cs.length - 1];

/**
 * 音階をその瞬間の和音に合わせて微調整する。音の数は変えないので、
 * 「音階の何番目か」で書いたメロディをどの和音の上にも移せる。
 */
export function localScale(scale: number[], rel: number[]): number[] {
  const out = scale.slice(), tones = rel.map(mod12);
  rel.forEach((c0, k) => {
    const c = mod12(c0), iv = c0 - rel[0];
    if (out.some((s) => mod12(s) === c)) return;
    const below = out.findIndex((s) => mod12(s + 1) === c && !tones.includes(mod12(s)));
    const above = out.findIndex((s) => mod12(s - 1) === c && !tones.includes(mod12(s)));
    const raise = k > 0 && (iv === 4 || iv === 11);
    const i = raise ? (below >= 0 ? below : above) : above >= 0 ? above : below;
    if (i >= 0) out[i] += i === below ? 1 : -1;
  });
  return out;
}

/** 和音の構成音を、lo以上から低い順にcount個 */
export function voicing(c: Chord, lo: number, count: number): number[] {
  const out: number[] = [];
  for (let n = lo; out.length < count; n++) if (c.pcs.includes(mod12(n))) out.push(n);
  return out;
}

