import type { Rng } from './rng';
import type { Style, Variant } from './styles';
import { chordAt, localScale, mod12, voicing } from './theory';
import type { Chord, Note } from './types';

/** 伴奏・ベースなど、和音から各パートを組み立てる部品 */
export const onsets = (cell: string) => {
  const out: { r: number; l: number }[] = [];
  for (let i = 0; i < cell.length; i++) {
    if (cell[i] === '-' || cell[i] === '.') continue;
    let l = 1;
    while (cell[i + l] === '-') l++;
    out.push({ r: i, l });
  }
  return out;
};

export function arpeggio(out: Note[], cs: Chord[], pat: string, from: number, len: number, lo: number, i: string, v: number) {
  for (let r = 0; r < len; r++) {
    const k = pat[r % pat.length];
    if (k === '.' || k === undefined) continue;
    let l = 1;
    while (pat[(r + l) % pat.length] === '.' && l < 4) l++;
    const c = chordAt(cs, from + r), tones = voicing(c, lo, 5);
    out.push({ r: from + r, l: Math.min(l, len - r), n: tones[+k], v: v + (r % 4 === 0 ? 1 : 0), i });
  }
}
/** 根音・5度・オクターブ */
const fifth = (c: Chord) => { let n = 50; while (mod12(n) !== c.pcs[0]) n++; return [n, n + 7, n + 12]; };
/** 1チャンネルで和音を出すため、構成音を高速で切り替える */
export function comping(out: Note[], cs: Chord[], pat: string, from: number, len: number, i: string, v: number, power = false) {
  for (let b = 0; b < len; b += pat.length)
    for (const s of onsets(pat)) {
      const r = from + b + s.r, c = chordAt(cs, r), t = power ? fifth(c) : voicing(c, 57, Math.min(4, Math.max(3, c.pcs.length)));
      out.push({ r, l: s.l, n: t[0], a: t.map((x) => x - t[0]), v, i });
    }
}
export function echo(out: Note[], src: Note[], lag: number, end: number, v: number) {
  for (const x of src) if (x.r + lag < end) out.push({ ...x, r: x.r + lag, l: Math.min(x.l, end - x.r - lag), v, s: undefined });
}
export function harmony(out: Note[], src: Note[], cs: Chord[], va: Variant, key: number, st: Style) {
  for (const x of src) {
    const c = chordAt(cs, x.r), sc = localScale(va.scale, c.rel).map((s) => mod12(s + key));
    let best = 0, bc = 1e9;
    for (let k = 3; k <= 9; k++) {
      const pc = mod12(x.n - k);
      let cost = [0, 0, 0, 0, 0.2, 1.5, 9, 1.4, 0.6, 0.8][k];
      if (!sc.includes(pc)) cost += 9;
      if (!c.pcs.includes(pc)) cost += x.l >= 2.5 ? 6 : 1;
      if (cost < bc) { bc = cost; best = k; }
    }
    out.push({ ...x, n: x.n - best, v: st.vol.harm, i: st.harmI, s: undefined });
  }
}
/** 和音の3度・7度をなめらかにつなぐ、ゆっくりした対旋律 */
export function counter(out: Note[], mel: Note[], cs: Chord[], st: Style) {
  let prev = 64;
  for (const c of cs) {
    const parts = c.l >= 12 ? 2 : 1;
    for (let k = 0; k < parts; k++) {
      const l = c.l / parts, r = c.r + k * l;
      const high = mel.filter((m) => m.r < r + l && m.r + m.l > r).reduce((a, m) => Math.min(a, m.n), 99);
      let best = prev, bc = 1e9;
      for (let n = 57; n <= 74; n++) {
        const t = c.pcs.indexOf(mod12(n));
        if (t < 0) continue;
        const cost = Math.abs(n - prev) * 0.5 + [1, 0, 1.2, 0.2][t] + (n === prev ? 1.2 : 0) + (n >= high - 2 ? 4 : 0);
        if (cost < bc) { bc = cost; best = n; }
      }
      out.push({ r, l: l - 0.3, n: best, v: st.vol.harm, i: st.harmI });
      prev = best;
    }
  }
}

const bassNote = (pc: number) => { let n = 33; while (mod12(n) !== pc) n++; return n; };
export function bass(out: Note[], cs: Chord[], pat: (r: number) => string, from: number, to: number, bar: number, nextRoot: number, R: Rng, st: Style) {
  const rootAt = (r: number) => (r >= to ? nextRoot : chordAt(cs, r).pcs[0]);
  let prev = bassNote(rootAt(from));
  for (let b = from; b < to; b += bar) {
    const p = pat(b);
    if (p === 'walk') { prev = walk(out, cs, b, rootAt(b + bar), prev, R); continue; }
    for (const s of onsets(p)) {
      const r = b + s.r, c = chordAt(cs, r), root = bassNote(c.pcs[0]);
      const above = (k: number) => root + mod12((c.pcs[k] ?? c.pcs[0]) - c.pcs[0]);
      const t = p[s.r];
      let n = root;
      if (t === 'f') n = root >= 40 ? above(c.pcs.length > 2 ? 2 : 1) - 12 : above(c.pcs.length > 2 ? 2 : 1);
      else if (t === 'o') n = root + 12;
      else if (t === 't') n = above(1);
      else if (t === 's') n = c.pcs.length > 3 ? above(3) : root + 12;
      else if (t === 'a') {
        const g = bassNote(rootAt(b + bar));
        n = g === root ? root + 7 : prev > g ? g + 2 : g - (R.chance(0.5) ? 1 : 2);
        if (n < 31) n += 12;
      }
      // 小節の途中で和音が変わったら、最初の音は必ず根音にする
      if (r === c.r) n = root;
      out.push({ r, l: s.l <= 1 ? 0.9 : s.l * Math.min(1, st.gate) - 0.1, n, v: 15, i: 'bass' });
      prev = n;
    }
  }
}
/** 4分音符で歩くジャズのベース */
export function walk(out: Note[], cs: Chord[], b: number, nextRoot: number, prev: number, R: Rng): number {
  const near = (pc: number, to: number) => { let best = 40, bd = 99; for (let n = 31; n <= 55; n++) if (mod12(n) === pc && Math.abs(n - to) < bd) { bd = Math.abs(n - to); best = n; } return best; };
  const c1 = chordAt(cs, b), c2 = chordAt(cs, b + 8);
  const n1 = near(c1.pcs[0], prev), goal = near(nextRoot, n1 + (R.chance(0.5) ? 4 : -4));
  let line: number[];
  const appr = goal + (R.chance(0.5) ? 1 : -1);
  if (c1 === c2) {
    const pick = (a: number, z: number) => {
      const t = a + (z - a) / 2, cand = [];
      for (let n = 31; n <= 55; n++) if (c1.pcs.includes(mod12(n)) && n !== a) cand.push(n);
      return cand.sort((x, y) => Math.abs(x - t) - Math.abs(y - t))[R.chance(0.7) ? 0 : 1];
    };
    const n2 = pick(n1, goal + (goal > n1 ? 5 : -2)), n3 = pick(n2, appr);
    line = [n1, n2, n3, appr];
  } else line = [n1, near(c1.pcs[R.chance(0.5) ? 1 : 2], n1 + 4), near(c2.pcs[0], n1 + 2), appr];
  line.forEach((n, i) => out.push({ r: b + i * 4, l: 3.5, n: Math.max(31, n), v: 15, i: 'bass' }));
  return line[3];
}

