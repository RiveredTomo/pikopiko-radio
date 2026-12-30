import { arpeggio, bass, comping, counter, echo, harmony, onsets } from './arrange';
import { addEnding } from './endings';
import { Rng, hash } from './rng';
import { STYLES, styleById, type Style, type Variant } from './styles';
import { chordAt, localScale, mod12, NAMES, parseProg } from './theory';
import type { Chord, Note, Section, Song } from './types';


// ───────── 曲番号 ─────────
const B32 = '0123456789abcdefghjkmnpqrstvwxyz';
export const SEEDS = 32 ** 5;
export function makeCode(style: string, seed: number): string {
  let s = '';
  for (let i = 0, n = seed; i < 5; i++, n = Math.floor(n / 32)) s = B32[n % 32] + s;
  return `${style}-${s}`;
}
export function parseCode(code: string): { style: string; seed: number } | null {
  const m = /^([a-z]+)-([0-9a-hjkmnp-tv-z]{5})$/.exec(code.trim().toLowerCase().replace(/^#/, ''));
  if (!m || !styleById(m[1])) return null;
  let n = 0;
  for (const c of m[2]) n = n * 32 + B32.indexOf(c);
  return { style: m[1], seed: n };
}

// ───────── メロディ ─────────
interface Mel { r: number; l: number; d: number }
class Melodist {
  readonly n: number;
  constructor(private R: Rng, private st: Style, private va: Variant, private tonic: number, private cs: Chord[], readonly lo: number, readonly hi: number) {
    this.n = va.mel.length;
  }
  midi(d: number, c: Chord): number {
    const o = Math.floor(d / this.n);
    return this.tonic + 12 * o + localScale(this.va.mel, c.rel)[d - o * this.n];
  }
  tone(d: number, c: Chord) { return c.pcs.includes(mod12(this.midi(d, c))); }
  strong(r: number, l: number) { const b = r % this.st.bar; return b === 0 || (this.st.bar === 16 && b === 8) || l >= 4; }
  private inRange(d: number, c: Chord) { const m = this.midi(d, c); return m < this.lo ? this.lo - m : m > this.hi ? m - this.hi : 0; }
  /** 和音の外の長い音を、いちばん近い構成音へ寄せる */
  settle(d: number, c: Chord, prev: number) {
    if (this.tone(d, c)) return d;
    const cand = [1, -1, 2, -2, 3, -3].map((k) => d + k).filter((x) => this.tone(x, c));
    if (!cand.length) return d;
    return cand.sort((a, b) => Math.abs(a - d) * 2 + Math.abs(a - prev) * 0.5 - Math.abs(b - d) * 2 - Math.abs(b - prev) * 0.5)[0];
  }
  /** 新しい動機を書く */
  invent(slots: { r: number; l: number }[], start: number, amp: number): Mel[] {
    const { R } = this, k = R.int(5), out: Mel[] = [];
    const shape = [(t: number) => Math.sin(Math.PI * t), (t: number) => t, (t: number) => 1 - t, (t: number) => Math.sin(2 * Math.PI * t) * 0.7, (t: number) => 0.6 - Math.sin(Math.PI * t)][k];
    let prev = start, leap = 0;
    const span = slots[slots.length - 1].r - slots[0].r || 1;
    slots.forEach((s, i) => {
      const c = chordAt(this.cs, s.r), target = start + amp * shape((s.r - slots[0].r) / span);
      const strong = this.strong(s.r, s.l), cand: number[] = [], w: number[] = [];
      for (let d = prev - this.n; d <= prev + this.n; d++) {
        const step = d - prev, a = Math.abs(step);
        let cost = i === 0 ? a * 0.5 : [1.1, 0, 0.6, 1.4, 1.9, 2.8, 3.4, 3.2][a] ?? 4;
        if (leap && Math.sign(step) === Math.sign(leap)) cost += 1.6;
        if (leap && a > 2) cost += 1.5;
        if (!this.tone(d, c)) cost += strong ? 4 : a <= 1 ? 0 : 1.6;
        const m = this.midi(d, c);
        if (s.l >= 2 && c.pcs.includes(mod12(m - 1))) cost += 2;
        cost += Math.abs(d - target) * 0.35 + this.inRange(d, c) * 2.5;
        const p2 = out[out.length - 2];
        if (p2 && step === 0 && p2.d === d) cost += 1.5;
        cand.push(d); w.push(Math.exp(-cost * 1.4));
      }
      const d = cand[R.weighted(w)];
      leap = Math.abs(d - prev) >= 3 && i > 0 ? d - prev : 0;
      out.push({ ...s, d }); prev = d;
    });
    return out;
  }
  /** 動機を別の和音の上へ平行移動してくり返す */
  echo(m: Mel[], from: number, to: number, prev: number): Mel[] {
    let best: Mel[] = [], bc = 1e9;
    for (let k = -4; k <= 4; k++) {
      let cost = Math.abs(k) * 0.35 + Math.abs(m[0].d + k - prev) * 0.25 + this.R.next() * 1.2;
      const t = m.map((x) => ({ r: x.r - from + to, l: x.l, d: x.d + k }));
      for (const x of t) {
        const c = chordAt(this.cs, x.r);
        if (this.strong(x.r, x.l) && !this.tone(x.d, c)) cost += 1.5;
        cost += this.inRange(x.d, c) * 2;
      }
      if (cost < bc) { bc = cost; best = t; }
    }
    let p = prev;
    for (const x of best) { if (this.strong(x.r, x.l)) x.d = this.settle(x.d, chordAt(this.cs, x.r), p); p = x.d; }
    return best;
  }
  /** 8小節(ブルースなら12小節)の主題 */
  theme(cells: string[], bars: number, lift: number): Mel[] {
    let best: Mel[] = [], bs = -1e9;
    const { R, st } = this, bar = st.bar;
    // 1つの主題で使うリズムを絞ると、まとまりが出る
    const pool = [R.pick(cells), R.pick(cells), R.pick(cells)];
    const units = bars / 2;
    const plan = units === 6 ? 'ababce' : R.pick(units === 4 ? ['aabe', 'abae', 'abce', 'aaae', 'abab'] : ['ae']);
    for (let tries = 0; tries < 14; tries++) {
      const mid = this.center() + lift, out: Mel[] = [], motif: Record<string, { m: Mel[]; at: number }> = {};
      let prev = mid + R.int(5) - 2;
      for (let u = 0; u < units; u++) {
        const at = u * 2 * bar, last = u === units - 1, k = plan[u];
        const cad = last || (u === units / 2 - 1 && R.chance(0.5));
        const c1 = pool[k.charCodeAt(0) % 3], c2 = cad ? R.pick(st.cad) : R.chance(0.35) ? c1 : R.pick(pool);
        let part: Mel[];
        if (motif[k]) {
          part = this.echo(motif[k].m, motif[k].at, at, prev);
          if (cad) part = [...part.filter((x) => x.r < at + bar), ...this.invent(onsets(c2).map((s) => ({ r: s.r + at + bar, l: s.l })), prev, R.int(5) - 2)];
        } else {
          const slots = [...onsets(c1).map((s) => ({ r: s.r + at, l: s.l })), ...onsets(c2).map((s) => ({ r: s.r + at + bar, l: s.l }))];
          part = this.invent(slots, prev, (2 + R.int(4)) * (R.chance(0.5) ? 1 : -1) + (mid - prev) * 0.5);
          motif[k] = { m: part, at };
        }
        if (cad) { const e = part[part.length - 1]; e.d = this.cadence(e, part[part.length - 2]?.d ?? prev, last); }
        out.push(...part); prev = part[part.length - 1].d;
      }
      const s = this.score(out);
      if (s > bs) { bs = s; best = out; }
    }
    return best;
  }
  center() {
    const c = this.cs[0], mid = (this.lo + this.hi) / 2 - 1;
    let d = 0;
    for (let x = -this.n * 2; x <= this.n * 3; x++) if (Math.abs(this.midi(x, c) - mid) < Math.abs(this.midi(d, c) - mid)) d = x;
    return d;
  }
  private cadence(e: Mel, prev: number, last: boolean): number {
    const c = chordAt(this.cs, e.r);
    let best = e.d, bc = 1e9;
    for (let d = prev - 5; d <= prev + 5; d++) {
      if (!this.tone(d, c)) continue;
      const pc = mod12(this.midi(d, c)), k = c.pcs.indexOf(pc);
      const cost = Math.abs(d - prev) * 0.6 + (last ? [0, 0.6, 1.2, 2.5][k] : [0.6, 0, 0.3, 1][k]) + this.inRange(d, c) + this.R.next() * 0.5;
      if (cost < bc) { bc = cost; best = d; }
    }
    return best;
  }
  private score(m: Mel[]): number {
    const p = m.map((x) => this.midi(x.d, chordAt(this.cs, x.r)));
    const hi = Math.max(...p), span = hi - Math.min(...p);
    let s = 0;
    s -= Math.max(0, 8 - span) * 0.6 + Math.max(0, span - 16) * 0.6;
    s -= Math.max(0, p.filter((x) => x === hi).length - 2) * 0.5; // 山は1か所に
    let steps = 0, turns = 0, still = 0;
    for (let i = 1; i < p.length; i++) {
      const a = Math.abs(p[i] - p[i - 1]);
      if (a > 0 && a <= 2) steps++;
      if (a === 0) still++;
      if (a > 9) s -= 1.2;
      if (a === 6 || a === 10 || a === 11) s -= 0.8;
      if (i > 1 && Math.sign(p[i] - p[i - 1]) * Math.sign(p[i - 1] - p[i - 2]) < 0) turns++;
    }
    const n = p.length - 1;
    s += Math.min(steps / n, 0.65) * 4 - Math.max(0, still / n - 0.2) * 5 - Math.max(0, turns / n - 0.6) * 4;
    for (const x of m) {
      const c = chordAt(this.cs, x.r);
      if (this.strong(x.r, x.l) && !this.tone(x.d, c)) s -= 0.5;
      s -= this.inRange(x.d, c);
    }
    return s + this.R.next() * 0.8;
  }
  /** 2回目以降: 長い音に隣の音を挟む */
  ornament(m: Mel[], p: number): Mel[] {
    return m.flatMap((x) => {
      const up = this.R.chance(0.6) ? 1 : -1;
      if (x.l >= 6 && this.R.chance(p)) return [{ ...x, l: x.l - 4 }, { r: x.r + x.l - 4, l: 2, d: x.d + up }, { r: x.r + x.l - 2, l: 2, d: x.d }];
      if (x.l === 4 && this.R.chance(p)) return [{ ...x, l: 2 }, { r: x.r + 2, l: 1, d: x.d + up }, { r: x.r + 3, l: 1, d: x.d }];
      return [x];
    });
  }
}

export function compose(styleId: string, seed: number): Song {
  const st = styleById(styleId);
  if (!st) throw new Error(`曲調がありません: ${styleId}`);
  const R = new Rng((hash(styleId) ^ Math.imul(seed + 1, 0x9e3779b1)) | 0);
  const { bar } = st;
  const va = R.pick(st.variants), key0 = R.pick(st.keys), groove = R.pick(st.grooves);
  const form = R.pick(st.forms).match(/[A-Z]\+?/g)!;

  type P = 'A' | 'B' | 'C';
  const each = <T>(f: (p: P) => T) => ({ A: f('A'), B: f('B'), C: f('C') });
  const prog = each((p) => R.pick(va[p]));
  const bassP = each((p) => [R.pick(st.bass[p]), R.pick(st.bass[p])]);
  const drumP = each((p) => [R.pick(st.drums[p]), R.pick(st.drums[p])]);
  const roles = each((p) => R.pick(st.p2[p]));
  const lead = { A: R.pick(st.lead), B: R.pick(st.lead2), C: R.pick(st.lead2) };
  const arpI = R.pick(st.arpI), compI = R.pick(st.compI);
  const arpP = each(() => R.pick(st.arp)), compP = each(() => R.pick(st.comp));
  const introDrum = R.pick(st.drums.I), echoLag = R.pick(bar === 12 ? [4] : [2, 3, 4]);

  // 主題は基準の調で一度だけ書き、転調時は音程だけずらす
  const tonic = 60 + (key0 > 7 ? key0 - 12 : key0);
  const bars = each((p) => prog[p].split('|').length);
  const mels = each((p) => new Melodist(R, st, va, tonic, parseProg(prog[p], bar, key0), st.range[0], st.range[1]));
  const themes = each((p) => mels[p].theme(st.rhythm[p], bars[p], p === 'B' ? 2 : p === 'C' ? -1 : 0));

  const song: Song = {
    code: makeCode(styleId, seed), style: styleId, title: R.pick(st.titles[0]) + R.pick(st.titles[1]),
    keyName: '', bpm: 0, bar, rows: 0, groove, ending: '', triKick: st.triKick,
    sections: [], chords: [], p1: [], p2: [], tri: [], noise: [],
  };
  const { p1, p2, tri, noise } = song;
  const gate = (l: number) => (l <= 1 ? l * 0.95 : Math.max(1, l * st.gate - 0.15));
  const seen: Record<string, number> = {};
  let row = 0, up = 0;

  form.forEach((tok, si) => {
    const kind = tok[0] as P | 'I' | 'O';
    if (tok[1] === '+' && !up && R.chance(st.mod * 2)) up = R.pick([1, 2, 2]);
    const key = key0 + up;
    if (kind === 'O') {
      // 終わり方は本編と別の乱数で決める。終わり方を増やしても本編は変わらない
      const prev = form[si - 1][0] === 'B' ? 'B' : 'A', M = mels[prev], local = parseProg(prog[prev], bar, key0);
      const theme = themes[prev].map((x) => ({
        r: x.r, l: gate(x.l), n: M.midi(x.d, chordAt(local, x.r)) + up, v: st.vol.lead + (x.r % (bar / 2) === 0 ? 1 : 0), i: lead[prev],
      }));
      addEnding({
        st, va, song, row, key, bar, R: new Rng(hash(`${song.code}/end`) | 0), theme, prog: prog[prev],
        lead: lead.A, arpI, compI, arpP: arpP.A, compP: compP.A, bassP: bassP[prev][0], drumP: drumP[prev],
      });
      return;
    }
    const text = kind === 'I' ? prog.A.split('|').slice(0, bar === 12 ? 4 : 2).join('|') : prog[kind];
    const cs = parseProg(text, bar, key).map((c) => ({ ...c, r: c.r + row }));
    const len = text.split('|').length * bar, n = (seen[kind] = (seen[kind] ?? 0) + 1) - 1;
    const sec: Section = { key: kind, r: row, bars: len / bar };
    const next = form[si + 1]?.[0] as P | 'O' | undefined;
    const nextRoot = next === 'A' || next === 'B' || next === 'C' ? parseProg(prog[next], bar, key)[0].pcs[0] : mod12(key);
    song.sections.push(sec); song.chords.push(...cs);

    const src: P = kind === 'I' ? 'A' : kind;
    const role = kind === 'I' ? (st.p2.A[0].includes('arp') || bar === 12 ? 'arp' : 'comp') : roles[kind][n % roles[kind].length];

    // ── メロディと対旋律 ──
    if (kind !== 'I') {
      const M = mels[kind];
      let mel = n > 0 ? M.ornament(themes[kind], st.orn * Math.min(1, n * 0.6)) : themes[kind];
      const local = parseProg(prog[kind], bar, key0);
      // 弱起: 最後の長い音を縮めて、次の主題へ向かう3音を入れる
      const e = mel[mel.length - 1];
      if (next && next !== 'O' && e.r + e.l >= len - 6 && len - e.r >= 10 && R.chance(st.pickup)) {
        const goal = themes[next][0].d, dir = goal > e.d ? 1 : -1;
        mel = [...mel.slice(0, -1), { ...e, l: Math.min(e.l, len - 6 - e.r) }, ...[3, 2, 1].map((k) => ({ r: len - k * 2, l: 2, d: goal - dir * k }))];
      }
      const notes: Note[] = mel.map((x, i) => {
        const m = M.midi(x.d, chordAt(local, x.r)) + up, prev = mel[i - 1], b = x.r % bar;
        const o: Note = { r: row + x.r, l: gate(x.l), n: m, v: st.vol.lead + (b % (bar / 2) === 0 ? 1 : b % 2 ? -1 : 0), i: lead[kind] };
        if (x.l >= 4 && prev && x.d > prev.d && R.chance(st.slide)) o.s = R.pick([-1, -2]);
        return o;
      });
      if (role === 'swap') {
        // 主題を対旋律側へ1オクターブ下げて渡し、主旋律側は分散和音に回る
        for (const x of notes) p2.push({ ...x, n: x.n - 12, v: st.vol.lead - 2, i: lead[kind] });
        arpeggio(p1, cs, arpP[kind], row, len, 67, arpI, st.vol.arp + 2);
      } else {
        p1.push(...notes);
        if (role === 'echo') echo(p2, notes, echoLag, row + len, st.vol.echo);
        else if (role === 'harm') harmony(p2, notes, cs, va, key, st);
        else if (role === 'counter') counter(p2, notes, cs, st);
        else if (role === 'arp') arpeggio(p2, cs, arpP[kind], row, len, 55, arpI, st.vol.arp);
        else comping(p2, cs, compP[kind], row, len, compI, st.vol.comp, st.power);
      }
    } else if (role === 'arp') arpeggio(p2, cs, arpP.A, row, len, 57, arpI, st.vol.arp + 1);
    else comping(p2, cs, compP.A, row, len, compI, st.vol.comp + 1, st.power);

    // ── ベース ──
    const pats = bassP[src], from = kind === 'I' ? row + len / 2 : row;
    bass(tri, cs, (r) => pats[Math.floor((r - row) / bar) % 4 === 3 ? 1 : 0], from, row + len, bar, nextRoot, R, st);

    // ── ドラム ──
    {
      const nb = len / bar;
      for (let b = 0; b < nb; b++) {
        const pat = kind === 'I' ? introDrum
          : b === nb - 1 && st.fills.length ? R.pick(st.fills)
          : drumP[kind][b % 4 === 3 || n % 2 ? 1 : 0];
        for (let i = 0; i < bar; i++) {
          const d = pat[i];
          if (!d || d === '.') continue;
          // 雨の日の雨だれは間引いて不規則にする
          if (d === 'd' && R.chance(0.35)) continue;
          const soft = 'hq'.includes(d) ? (i % 4 === 0 ? 1 : i % 2 ? -3 : -1) : 0;
          noise.push({ r: row + b * bar + i, d, v: Math.max(1, st.vol.drum + soft) });
        }
      }
      if (st.triKick && kind === 'B' && st.vol.drum) {
        const h = noise.find((x) => x.r === row);
        if (h) { h.d = 'C'; } else noise.push({ r: row, d: 'C', v: st.vol.drum });
      }
    }
    row += len;
  });

  noise.sort((a, b) => a.r - b.r);
  for (const t of [p1, p2, tri]) tidy(t);
  const perRow = groove.reduce((a, b) => a + b, 0) / groove.length;
  song.bpm = Math.round(3600 / (perRow * (st.beat ?? 4)));
  const label: Record<string, string> = { major: 'メジャー', minor: 'マイナー', dorian: 'ドリアン', mixolydian: 'ミクソリディアン', blues: 'ブルース' };
  song.keyName = `${NAMES[mod12(key0)]} ${label[va.mode] ?? va.mode}`;
  return song;
}

/** 同じチャンネルで音が重ならないよう整える(1チャンネル1音) */
function tidy(t: Note[]) {
  t.sort((a, b) => a.r - b.r);
  for (let i = t.length - 1; i > 0; i--) if (t[i].r === t[i - 1].r) t.splice(i - 1, 1);
  for (let i = 0; i + 1 < t.length; i++) t[i].l = Math.min(t[i].l, t[i + 1].r - t[i].r);
}

export const STYLE_IDS = STYLES.map((s) => s.id);
