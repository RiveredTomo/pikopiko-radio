/** 曲の終わり方。曲調ごとの候補(styles.ts の ends)から1つ選び、最後のセクションを書く。 */
import { arpeggio, bass, comping, echo, onsets } from './arrange';
import type { Rng } from './rng';
import type { Ending, Style, Variant } from './styles';
import { chordAt, localScale, mod12, parseProg, voicing } from './theory';
import type { Chord, Note, Song } from './types';

export interface Stage {
  st: Style; va: Variant; song: Song; R: Rng;
  /** 終わりのセクションの開始行 */ row: number;
  key: number; bar: number;
  /** 直前に流れた主題(開始行を0とする)と、その和音 */ theme: Note[]; prog: string;
  lead: string; arpI: string; compI: string;
  arpP: string; compP: string; bassP: string; drumP: string[];
}

/** 終わりを書き足し、曲の長さを決める */
export function addEnding(s: Stage) {
  const { st, song, R, row, bar } = s, kind = R.pick(st.ends);
  song.ending = kind;
  const slowTo = ENDINGS[kind](s);
  // 最後の音から次の曲までの間(ま)は、どの終わり方でも2秒前後にそろえる
  const parts = [song.p1, song.p2, song.tri].map((t) => Math.max(0, ...t.map((n) => n.r + n.l)));
  const end = Math.ceil(Math.max(song.fade?.[1] ?? 0, ...parts, ...song.noise.map((h) => h.r + 2)));
  const gap = { fade: 1.5, long: 1.5, ask: 2.5, winddown: 2.5, strip: 2.5 }[kind as string] ?? 2;
  song.rows = end + Math.round(gap / rowSec(s));
  if (slowTo) song.rit = [row, end, slowTo];
  song.sections.push({ key: 'O', r: row, bars: (song.rows - row) / bar });
}
const rowSec = ({ song: { groove } }: Stage) => groove.reduce((a, b) => a + b, 0) / groove.length / 60.1;
/** 1小節が長い曲調か。間延びしないよう、終わりの小節数を減らす */
const slow = (s: Stage) => rowSec(s) * s.bar > 2.3;

// ───────── 部品 ─────────
/** 曲調に合った終止の和音 [手前, 着地] */
function cadence({ st, va, R }: Stage): [string, string] {
  if (va.end) return va.end;
  const major = va.scale[2] === 4;
  if (st.id === 'engawa') return va.mode === '琉球' ? ['V', 'I'] : va.mode === '都節' ? ['bII', 'i5'] : ['bVII', 'i5'];
  if (va.mode === 'blues') return ['V7', 'I7'];
  if (st.id === 'cafe' || st.id === 'jazz') return major ? ['ii7 V7', 'Imaj7'] : ['iiø V7', 'i7'];
  if (st.id === 'rain') return major ? ['IVmaj7', 'Imaj7'] : ['IV', 'i7'];
  return major ? [R.pick(['IV V', 'bVI bVII', 'ii V']), 'I'] : [R.pick(['bVI bVII', 'iv V7']), 'i'];
}
/** 和音を並べて曲に登録する */
function chords(s: Stage, prog: string, at = s.row): Chord[] {
  const cs = parseProg(prog, s.bar, s.key).map((c) => ({ ...c, r: c.r + at }));
  s.song.chords.push(...cs);
  return cs;
}
const low = (pc: number) => { let n = 33; while (mod12(n) !== pc) n++; return n; };
/** 和音の根音のうち to に近い高さ */
const near = (pc: number, to: number) => { let n = to - 6; while (mod12(n) !== mod12(pc)) n++; return n; };
/** 全パートが同時に打つ短い音 */
function tutti(s: Stage, c: Chord, r: number, l: number, n: number, drum: string | null = 's') {
  const { song, st } = s, t = voicing(c, 57, Math.max(3, Math.min(4, c.pcs.length)));
  song.p1.push({ r, l, n, v: Math.min(15, st.vol.lead + 1), i: s.lead });
  song.p2.push({ r, l, n: t[0], a: t.map((x) => x - t[0]), v: st.vol.comp + 2, i: 'stab' });
  song.tri.push({ r, l: Math.min(l, 1.5), n: low(c.pcs[0]), v: 15, i: 'bass' });
  if (drum) beat(s, r, drum, 1);
}
/** ドラムのない曲調では何もしない */
function beat({ song, st }: Stage, r: number, d: string, up = 0) {
  if (st.vol.drum) song.noise.push({ r, d, v: Math.max(1, Math.min(15, st.vol.drum + up)) });
}
/** 曲調らしい「締めの一打」 */
const crash = (st: Style) => st.crash ?? (st.id === 'engawa' ? 'T' : st.id === 'cafe' ? 'r' : st.id === 'jazz' || st.id === 'waltz' ? 's' : 'C');
function groove(s: Stage, at: number, bars: number, pat = s.drumP) {
  for (let b = 0; b < bars; b++) [...pat[b % pat.length]].forEach((d, i) => { if (d !== '.') beat(s, at + b * s.bar + i, d, 'hq'.includes(d) && i % 4 ? -2 : 0); });
}
/** goal へ向かう音階。最後の音の1つ手前までを、行きの順で返す */
function scaleTo(s: Stage, c: Chord, goal: number, count: number, up: boolean): number[] {
  const pcs = localScale(s.va.mel, c.rel).map((x) => mod12(x + s.key)), out: number[] = [];
  for (let n = goal + (up ? -1 : 1); out.length < count && n > 40 && n < 96; n += up ? -1 : 1) if (pcs.includes(mod12(n))) out.unshift(n);
  return out;
}

// ───────── 終わり方 ─────────
/** 戻り値は、最後に1行の長さが何倍になるまで遅くするか(省略時は遅くしない) */
const ENDINGS: Record<Ending, (s: Stage) => number | void> = {
  /** 余韻: 遅くなりながら主和音へ着地し、長くのばす */
  long(s) {
    const { song, bar, row, st } = s, cs = chords(s, cadence(s).join('|')), f = cs[cs.length - 1], q = bar / 4;
    const home = voicing(f, 64, 8), top = home.find((x) => mod12(x) === f.pcs[0])!, ap = voicing(cs[0], 67, 4);
    [0, 1, 2, 1].forEach((k, i) => song.p1.push({ r: row + i * q, l: q * 0.9, n: ap[k], v: st.vol.lead, i: s.lead }));
    song.p1.push({ r: f.r, l: bar * 1.5, n: top + (top < 68 ? 12 : 0), v: st.vol.lead, i: s.lead });
    arpeggio(song.p2, cs.slice(0, -1), s.arpP, row, f.r - row, 57, s.arpI, st.vol.arp);
    voicing(f, 57, 7).filter((x) => x <= 86).forEach((n, i, a) => song.p2.push({ r: f.r + i, l: i === a.length - 1 ? bar : 1, n, v: st.vol.arp + 1, i: s.arpI }));
    for (const c of cs) song.tri.push({ r: c.r, l: c === f ? bar * 1.25 : c.l - 0.5, n: low(c.pcs[0]), v: 15, i: 'bass' });
    if (st.triKick) beat(s, f.r, crash(st));
    return 1.7;
  },

  /** キメ: 全員で同じリズムを打ち、短く切って終わる */
  hit(s) {
    const { bar, row, R, st } = s, cs = chords(s, cadence(s).join('|')), f = cs[cs.length - 1];
    const rh = R.pick(bar === 12 ? ['x---x---x---', 'x-x-x-x-x---', 'x-------x-x-'] : ['x--x--x---x-x---', 'x-x-x---x-x-x---', 'x---x---x-x-x-x-', 'x--x--x--x--x-x-', 'x-------x-x-....']);
    const tail = R.pick(['x', '..x', 'x.x', bar === 12 ? 'x...x' : 'x..x', '....x']);
    const goal = near(f.pcs[0], 78), hits = onsets(rh);
    hits.forEach((h, i) => {
      const c = chordAt(cs, row + h.r), t = voicing(c, 66, 6), k = Math.floor((i / Math.max(1, hits.length - 1)) * 3);
      tutti(s, c, row + h.r, 1.2, t[k], i === hits.length - 1 ? 's' : i % 2 ? 's' : 'k');
    });
    onsets(tail).forEach((h, i, a) => tutti(s, f, f.r + h.r, 1.3, a.length > 1 && !i ? near(f.pcs[0], 78) - 12 : goal, i === a.length - 1 ? crash(st) : 'k'));
  },

  /** 駆け抜け: 音階を一気に駆け上がる(または駆け下りる)。最後は短い一打 */
  run(s) {
    const { song, bar, row, R, st } = s, cs = chords(s, cadence(s).join('|')), f = cs[cs.length - 1];
    const up = R.chance(0.65), goal = near(f.pcs[0], up ? 84 : 62), slow = s.va.mel.length < 7;
    const line = scaleTo(s, cs[0], goal, slow ? bar / 2 : bar, up).filter((n) => n >= 57 && n <= 90), step = slow ? 2 : 1;
    const at = f.r - line.length * step;
    line.forEach((n, i) => song.p1.push({ r: at + i * step, l: step * 0.95, n, v: Math.min(15, st.vol.lead - 2 + Math.round((i / line.length) * 4)), i: s.lead }));
    comping(song.p2, cs, bar === 12 ? 'x---x---x---' : 'x---x---x---x---', row, bar, s.compI, st.vol.comp, st.power);
    for (let r = 0; r < bar; r += 4) song.tri.push({ r: row + r, l: 2.5, n: low(chordAt(cs, row + r).pcs[0]), v: 15, i: 'bass' });
    if (st.id !== 'rain') for (let r = bar - 8; r < bar; r++) if (r % 2 === 0 || r >= bar - 4) beat(s, row + r, 's', Math.round((r - bar) / 2));
    tutti(s, f, f.r, 1.5, goal, crash(st));
    if (!up) tutti(s, f, f.r + 4, 1.5, goal - 12 < 52 ? goal : goal - 12, null);
  },

  /** フェードアウト: 主題をくり返しながら遠ざかる */
  fade(s) {
    const { song, bar, row, st, R } = s, bars = slow(s) ? 4 : 8, len = bars * bar;
    const cs = chords(s, s.prog.split('|').slice(0, bars).join('|'));
    const mel = s.theme.filter((x) => x.r < len).map((x) => ({ ...x, r: x.r + row, l: Math.min(x.l, len - x.r) }));
    song.p1.push(...mel);
    if (R.chance(0.4)) echo(song.p2, mel, bar === 12 ? 4 : 3, row + len, st.vol.echo + 1);
    else arpeggio(song.p2, cs, s.arpP, row, len, 55, s.arpI, st.vol.arp + 1);
    const line: Note[] = [];
    bass(line, cs, () => s.bassP, row, row + len, bar, cs[0].pcs[0], R, st);
    // 三角波は音量を変えられないので、音を短くしていって最後は抜く
    for (const n of line) { const m = 1 - (n.r - row) / len; if (m > 0.3) song.tri.push({ ...n, l: m > 0.7 ? n.l : Math.max(0.5, n.l * m) }); }
    groove(s, row, bars);
    song.fade = [row, row + len];
  },

  /** 間をおいて「チャン・チャン」 */
  knock(s) {
    const { song, bar, row, R, st, key } = s, home = cadence(s)[1], dom = 'V7';
    if (bar === 16 && s.va.scale[2] === 4 && R.chance(0.6)) {
      // 古くからある締めの節回し(タン・タタ・タン・タン … タン・タン)
      const cs = chords(s, `${home} ${dom}|${home}`), base = near(key, 72);
      ([[0, 12, 3], [4, 7, 1.5], [6, 7, 1.5], [8, 9, 3], [12, 7, 3]] as const).forEach(([r, n, l], i) => {
        song.p1.push({ r: row + r, l, n: base + n, v: st.vol.lead, i: s.lead });
        song.p2.push({ r: row + r, l, n: base + n - 12, v: st.vol.harm, i: st.harmI });
        song.tri.push({ r: row + r, l, n: low(mod12(key + n)), v: 15, i: 'bass' });
        beat(s, row + r, i % 2 ? 'h' : 'k');
      });
      tutti(s, cs[1], row + 20, 1.3, base + 11, 's'); tutti(s, cs[2], row + 24, 1.3, base + 12, crash(st));
      return;
    }
    const cs = chords(s, `${home}|${dom} ${home}`), f = cs[2], goal = near(f.pcs[0], R.chance(0.5) ? 84 : 74);
    tutti(s, cs[0], row, 1.5, near(f.pcs[0], 76), 'k');
    // ひと呼吸の沈黙のあと
    const at = f.r - 4;
    tutti(s, cs[1], at, 1.3, voicing(cs[1], goal - 5, 1)[0], 's'); tutti(s, f, f.r, 1.3, goal, crash(st));
  },

  /** ひとりずつ抜ける: ドラム、ベースの順に減り、最後は伴奏がほどけて消える */
  strip(s) {
    const { song, bar, row, st } = s, home = cadence(s)[1], full = slow(s) ? 2 : 4, a = s.prog.split('|').slice(0, full).join('|');
    const cs = chords(s, `${a}|${home}|${home}`), f = cs[cs.length - 1], part: Note[] = [];
    arpeggio(part, cs, s.arpP, row, bar * full, 57, s.arpI, st.vol.arp + 1);
    // 最後の1小節は、和音を1音ずつ置くようにほどく
    arpeggio(part, cs, bar === 12 ? '0...1...2...' : '0...1...2...3...', row + bar * full, bar, 57, s.arpI, st.vol.arp + 1);
    for (const n of part) {
      const b = (n.r - row) / bar;
      song.p2.push({ ...n, v: Math.max(2, n.v - Math.floor((b * 4) / full)) });
    }
    for (const c of cs) if (c.r < row + (bar * full) / 2) song.tri.push({ r: c.r, l: c.l - 0.5, n: low(c.pcs[0]), v: 15, i: 'bass' });
    const first = s.theme.filter((x) => x.r < bar);
    for (const x of first) song.p1.push({ ...x, r: x.r + row, v: x.v - 2 });
    // 遠くでひと声
    song.p1.push({ r: f.r, l: 3, n: near(f.pcs[2] ?? f.pcs[1], 84), v: 5, i: 'bell' });
    return 1.35;
  },

  /** 問いかけ: 主題の出だしだけを口ずさみ、解決しない和音で言いさして終わる */
  ask(s) {
    const { song, bar, row, st, va } = s, home = cadence(s)[1];
    const open = va.open ?? (st.id === 'engawa' ? (va.mode === '都節' ? 'bII' : 'v5') : va.scale[2] === 4 ? s.R.pick(['V7', 'IVmaj7', 'ii7']) : s.R.pick(['V7', 'bVImaj7', 'bVII']));
    const cs = chords(s, `${home}|${open}`), c = cs[1], len = Math.floor(bar / 4) * 4 - 4;
    // 主題の1小節目を主和音に合わせて置き直す
    const tones = localScale(va.mel, cs[0].rel).map((x) => mod12(x + s.key));
    for (const x of s.theme.filter((n) => n.r < len)) {
      let n = x.n; while (!tones.includes(mod12(n))) n--;
      song.p1.push({ ...x, r: x.r + row, l: Math.min(x.l, len - x.r), n, v: x.v - 1 });
    }
    const t = voicing(c, 69, 4);
    song.p1.push({ r: c.r, l: 1.5, n: t[1], v: st.vol.lead - 1, i: s.lead }, { r: c.r + 2, l: 2, n: t[2], v: st.vol.lead, i: s.lead, s: -1 });
    const v = voicing(cs[0], 57, 3), w = voicing(c, 57, Math.min(4, Math.max(3, c.pcs.length)));
    song.p2.push({ r: row, l: 3, n: v[0], a: v.map((x) => x - v[0]), v: st.vol.comp, i: s.compI }, { r: c.r + 2, l: 2, n: w[0], a: w.map((x) => x - w[0]), v: st.vol.comp, i: 'stab' });
    song.tri.push({ r: row, l: 3, n: low(cs[0].pcs[0]), v: 15, i: 'bass' }, { r: c.r + 2, l: 1.2, n: low(c.pcs[0]), v: 15, i: 'bass' });
    if (st.vol.drum > 7) beat(s, c.r + 2, st.id === 'engawa' ? 'w' : 'r');
    return 1.25;
  },

  /** ぜんまい切れ: オルゴールのように遅くなり、主題の途中で止まる */
  winddown(s) {
    const { song, bar, row, st } = s, bars = slow(s) ? 2 : 4, cs = chords(s, s.prog.split('|').slice(0, bars).join('|'));
    const mel = s.theme.filter((x) => x.r < bar * bars), stop = Math.max(5, Math.floor(mel.length * 0.8)), i = st.id === 'engawa' ? 'koto' : 'bell';
    mel.slice(0, stop).forEach((x) => song.p1.push({ ...x, r: x.r + row, i }));
    const end = mel[Math.min(stop, mel.length - 1)].r, part: Note[] = [];
    arpeggio(part, cs, bar === 12 ? '0.1.2.1.2.1.' : '0...1...2...1...', row, bar * bars, 57, i, st.vol.arp + 1);
    song.p2.push(...part.filter((n) => n.r < row + end - 2));
    return 3.2;
  },

  /** 太鼓: だんだん速くなる連打から、最後の一打 */
  taiko(s) {
    const { song, row, st } = s, [pre, home] = cadence(s), cs = chords(s, `${home}|${home}|${pre}|${home}`), f = cs[cs.length - 1];
    let r = 0;
    [8, 6, 5, 4, 4, 3, 3, 2, 2, 2, 1, 1, 1, 1, 1, 1].forEach((gap, i) => { beat(s, row + r, 'T', Math.min(3, Math.floor(i / 3) - 2)); r += gap; });
    // 笛がひと声のび、琴が駆け上がって一緒に止まる
    song.p1.push({ r: row, l: 14, n: near(cs[0].pcs[1], 77), v: st.vol.lead - 1, i: 'shaku', s: -2 }, { r: row + 16, l: 12, n: near(cs[0].pcs[0], 74), v: st.vol.lead - 1, i: 'shaku' });
    const goal = near(f.pcs[0], 80), line = scaleTo(s, cs[2], goal, 10, true).filter((n) => n >= 57);
    line.forEach((n, i) => song.p1.push({ r: f.r - 4 - line.length + i, l: 0.95, n, v: st.vol.lead - 2 + Math.floor(i / 3), i: 'koto' }));
    song.p2.push({ r: row, l: 14, n: near(cs[0].pcs[0], 60), v: st.vol.arp, i: 'koto' }, { r: row + 16, l: 14, n: near(cs[0].pcs[1], 62), v: st.vol.arp, i: 'koto' });
    song.tri.push({ r: row, l: 6, n: low(cs[0].pcs[0]), v: 15, i: 'bass' });
    tutti(s, f, f.r, 2, goal, 'T');
  },

  /** リズムだけ残る: 上物が抜け、ドラムだけになってから一発で切る */
  drums(s) {
    const { song, bar, row, R, st } = s, home = cadence(s)[1], cs = chords(s, `${home}|${home}|${home}|${home}|${home}`), f = cs[4];
    comping(song.p2, cs, s.compP, row, bar, 'stab', st.vol.comp, st.power);
    bass(song.tri, cs, () => s.bassP, row, row + bar * 2, bar, f.pcs[0], R, st);
    groove(s, row, 3, [s.drumP[0]]);
    groove(s, row + bar * 3, 1, [R.pick(['k.k.k.k.s.s.ssss', 'k...k...s.......', 'ssss....s.s.....'])]);
    tutti(s, f, f.r, 1.2, near(f.pcs[0], 78), 'C');
  },

  /** 三度返し: 締めの2小節を念押しのようにくり返してから、軽く切る */
  tag(s) {
    const { song, bar, row, R, st, va } = s, major = va.scale[2] === 4, times = R.pick([2, 3]);
    const turn = major || va.mode === 'blues' ? R.pick(['iii7 VI7|ii7 V7', 'ii7|V7']) : R.pick(['bVI7|V7', 'i7 bVI7|iiø V7']), home = cadence(s)[1];
    const cs = chords(s, Array(times).fill(turn).concat(home).join('|')), len = bar * 2, f = cs[cs.length - 1];
    // くり返す短い節。和音の構成音を、直前の音から近い順にたどる
    const rh = R.pick(['..x-x-x-x---x---', 'x-x-x---..x-x---', '..x---x-x-----x-']) + R.pick(['x---x-x-x-------', 'x-----x-x-------', '..x-x-x-x-------']);
    let prev = 74;
    const lick = onsets(rh).map((o, i) => {
      const c = chordAt(cs, row + o.r), t = voicing(c, 66, 8).filter((n) => n <= 84 && n !== prev);
      prev = t.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev))[i && R.chance(0.35) ? 1 : 0];
      return { r: o.r, l: o.l * 0.9 - 0.1, n: prev };
    });
    for (let k = 0; k < times; k++) for (const x of lick) song.p1.push({ ...x, r: row + k * len + x.r, v: st.vol.lead - (k === times - 1 ? 0 : 1), i: s.lead });
    comping(song.p2, cs, s.compP, row, times * len, s.compI, st.vol.comp, st.power);
    bass(song.tri, cs, () => s.bassP, row, f.r, bar, f.pcs[0], R, st);
    groove(s, row, times * 2);
    const t = near(f.pcs[0], 76);
    if (R.chance(0.5)) { tutti(s, f, f.r, 1.2, t, 's'); tutti(s, f, f.r + 6, 1.2, t, crash(st)); } else tutti(s, f, f.r + 2, 1.2, t, crash(st));
  },

  /** トリル: 音階を下りて震わせ、チェンバロ風に短く締める */
  trill(s) {
    const { song, row, st, key } = s, major = s.va.scale[2] === 4, cs = chords(s, major ? 'IV V7|I' : 'iv V7|i'), f = cs[2], tonic = near(key, 74);
    const run = scaleTo(s, cs[0], tonic + 2, 7, false);
    run.forEach((n, i) => song.p1.push({ r: row + 1 + i, l: 0.95, n, v: st.vol.lead - 1, i: s.lead }));
    for (let i = 0; i < 6; i++) song.p1.push({ r: row + 8 + i, l: 0.95, n: tonic + (i % 2 ? (major ? 4 : 3) : 2), v: st.vol.lead, i: s.lead });
    song.p1.push({ r: row + 14, l: 0.95, n: tonic - 1, v: st.vol.lead, i: s.lead }, { r: row + 15, l: 0.95, n: tonic + 2, v: st.vol.lead, i: s.lead }, { r: f.r, l: 3, n: tonic, v: st.vol.lead + 1, i: s.lead });
    for (const c of cs.slice(0, 2)) voicing(c, 57, 4).forEach((n, i) => song.p2.push({ r: c.r + i * 2, l: 1.8, n, v: st.vol.harm, i: st.harmI }));
    voicing(f, 57, 3).forEach((n, i) => song.p2.push({ r: f.r + i, l: i === 2 ? 2 : 1, n, v: st.vol.harm, i: st.harmI }));
    for (const c of cs.slice(0, 2)) song.tri.push({ r: c.r, l: 3.5, n: low(c.pcs[0]), v: 15, i: 'bass' }, { r: c.r + 4, l: 3.5, n: low(c.pcs[0]) + 12, v: 15, i: 'bass' });
    song.tri.push({ r: f.r, l: 3, n: low(f.pcs[0]) + 12, v: 15, i: 'bass' }, { r: f.r + 4, l: 3, n: low(f.pcs[0]), v: 15, i: 'bass' });
    return 1.5;
  },
};
