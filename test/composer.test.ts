import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { compose, makeCode, parseCode, SEEDS, STYLE_IDS } from '../src/composer';
import { localScale, parseChord } from '../src/theory';
import { DRUM, INST } from '../src/instruments';
import { STYLES } from '../src/styles';
import type { Note, Song } from '../src/types';

const seeds = Array.from({ length: 60 }, (_, i) => (i * 7919 * 31) % SEEDS);
const all = STYLE_IDS.flatMap((s) => seeds.map((n) => compose(s, n)));
const mod = (n: number) => ((n % 12) + 12) % 12;
const chordAt = (s: Song, r: number) => s.chords.find((c) => r >= c.r && r < c.r + c.l);

describe('曲データ', () => {
  it('同じ曲番号なら同じ曲、違えば違う曲', () => {
    expect(compose('morning', 123)).toEqual(compose('morning', 123));
    expect(compose('morning', 123).p1).not.toEqual(compose('morning', 124).p1);
  });
  it('曲番号は往復変換できる', () => {
    for (const s of STYLE_IDS) for (const n of [0, 1, 31, 32, 99999, SEEDS - 1]) expect(parseCode(makeCode(s, n))).toEqual({ style: s, seed: n });
    for (const bad of ['', 'morning', 'nothing-00000', 'morning-0000', 'morning-iiiii']) expect(parseCode(bad)).toBeNull();
  });
  it('お気に入りの曲が変わらないよう、曲番号と曲の対応を保つ', () => {
    // 作曲の規則を変えると失敗する。曲が変わってもよいと決めたときだけ npx vitest run -u で更新する
    const sum = (o: unknown) => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 12);
    expect(Object.fromEntries(STYLE_IDS.map((s) => [s, sum([1, 12345, SEEDS - 1].map((n) => compose(s, n)))]))).toMatchSnapshot();
  });
  it('1チャンネルで音が重ならず、曲の範囲に収まる', () => {
    const bad: string[] = [];
    for (const s of all) for (const t of [s.p1, s.p2, s.tri]) {
      if (t.length <= 10) bad.push(`${s.code} 音が少ない`);
      t.forEach((n: Note, i) => {
        const end = n.r + n.l;
        if (!(n.l > 0) || end > s.rows + 1e-6 || (t[i + 1] && end > t[i + 1].r + 1e-6)) bad.push(`${s.code} ${s.ending} ${n.r}行`);
      });
    }
    expect(bad).toEqual([]);
  });
  it('音域・音量・音色が音源の範囲内', () => {
    const bad: string[] = [];
    for (const s of all) {
      for (const n of [...s.p1, ...s.p2]) {
        // 下限は A2(矩形波で出せるのは約54.6Hzまで)
        const ok = n.n >= 45 && n.n + Math.max(0, ...(n.a ?? [])) <= 96 && n.v > 0 && n.v <= 15 && INST[n.i] && Number.isInteger(n.n);
        if (!ok) bad.push(`${s.code} ${s.ending} ${JSON.stringify(n)}`);
      }
      for (const n of s.tri) if (n.n < 29 || n.n > 60) bad.push(`${s.code} ${s.ending} ベース${n.n}`);
      for (const h of s.noise) if (!DRUM[h.d] || h.v <= 0 || h.v > 15 || h.r >= s.rows) bad.push(`${s.code} ${s.ending} ${JSON.stringify(h)}`);
    }
    expect(bad).toEqual([]);
  });
  it('セクションと和音がすき間なく並ぶ', () => {
    for (const s of all) {
      let r = 0;
      for (const x of s.sections) { expect(x.r).toBeCloseTo(r); r += x.bars * s.bar; }
      expect(s.rows).toBeCloseTo(r);
      r = 0;
      for (const c of s.chords) { expect(c.r, s.code).toBeCloseTo(r); r += c.l; }
    }
  });
  it('主旋律の長い音のほとんどは和音に合う', () => {
    for (const id of STYLE_IDS) {
      let ok = 0, n = 0;
      for (const s of all.filter((x) => x.style === id)) for (const x of s.p1) {
        const c = chordAt(s, x.r);
        if (!c || x.l < 3) continue;
        n++; if (c.pcs.includes(mod(x.n))) ok++;
      }
      expect(ok / n, id).toBeGreaterThan(0.93);
    }
  });
  it('終わり方が偏らず、長い音で終わる曲は少数', () => {
    for (const st of STYLES) {
      const mine = all.filter((s) => s.style === st.id), kinds = new Set(mine.map((s) => s.ending));
      expect(kinds, st.id).toEqual(new Set(st.ends));
      expect(kinds.size, st.id).toBeGreaterThanOrEqual(5);
      expect(mine.filter((s) => s.ending === 'long').length / mine.length, st.id).toBeLessThan(0.35);
    }
  });
  it('最後の音が鳴り終わってから、1〜3秒で次の曲へ進む', () => {
    for (const s of all) {
      const end = Math.max(...[s.p1, s.p2, s.tri].map((x) => x[x.length - 1].r + x[x.length - 1].l), s.fade?.[1] ?? 0, (s.noise[s.noise.length - 1]?.r ?? 0) + 2);
      const sec = ((s.rows - end) * s.groove.reduce((a, b) => a + b, 0)) / s.groove.length / 60.1;
      expect(s.sections[s.sections.length - 1].key).toBe('O');
      expect(sec, `${s.code} ${s.ending}`).toBeGreaterThan(1); expect(sec, `${s.code} ${s.ending}`).toBeLessThan(3);
    }
  });
  it('長さは1分から2分半', () => {
    for (const s of all) {
      const sec = (s.rows * s.groove.reduce((a, b) => a + b, 0)) / s.groove.length / 60.0988;
      expect(sec, s.code).toBeGreaterThan(55); expect(sec, s.code).toBeLessThan(155);
    }
  });
});

describe('定義', () => {
  it('リズム型・進行の長さがそろっている', () => {
    for (const s of STYLES) {
      const cells = [...Object.values(s.rhythm).flat(), ...s.cad, ...Object.values(s.bass).flat().filter((x) => x !== 'walk'), ...Object.values(s.drums).flat(), ...s.fills, ...s.comp, ...s.arp];
      for (const c of cells) expect(c.length, `${s.id}: ${c}`).toBe(s.bar);
      for (const v of s.variants) for (const p of [...v.A, ...v.B, ...v.C]) expect([8, 12], p).toContain(p.split('|').length);
    }
  });
  it('和音記号を読み、音階を和音に合わせる', () => {
    expect(parseChord('V7', 0).name).toBe('G7');
    expect(parseChord('iiø', 9).name).toBe('Bm7b5');
    expect(parseChord('bVImaj7', 0).pcs).toEqual([8, 0, 3, 7]);
    expect(localScale([0, 2, 3, 5, 7, 8, 10], parseChord('V7', 0).rel)).toEqual([0, 2, 3, 5, 7, 8, 11]);
    expect(localScale([0, 2, 4, 5, 7, 9, 11], parseChord('VI7', 0).rel)).toContain(1);
  });
});
