import { Apu, FRAME_HZ, pulsePeriod, triPeriod } from './apu';
import { DRUM, INST, type Drum, type Inst } from './instruments';
import type { Note, Regs, Song } from './types';

const at = (a: number[], i: number) => a[i < a.length ? i : a.length - 1];

class Voice {
  note: Note | null = null;
  inst: Inst = INST.bass;
  f = 0; rel = -1; idx = 0;
  reset() { this.note = null; this.idx = 0; this.rel = -1; }
  start(n: Note) { this.note = n; this.inst = INST[n.i] ?? INST.lead50; this.f = 0; this.rel = -1; }
  /** 現在のフレームの音程(半音) */
  pitch(): number {
    const { note, inst, f } = this;
    if (!note) return 0;
    let n = note.n;
    if (note.a) n += note.a[Math.floor(f / (inst.as ?? 1)) % note.a.length];
    if (inst.p) n += at(inst.p, f);
    if (note.s && f < 5) n += note.s * (1 - f / 5);
    if (inst.vib && f > inst.vib[0]) {
      const t = f - inst.vib[0];
      n += Math.sin((t / inst.vib[2]) * 2 * Math.PI) * inst.vib[1] * Math.min(1, t / 12);
    }
    return n;
  }
  /** 現在のフレームの音量 0-15 */
  vol(): number {
    if (!this.note) return 0;
    let m = at(this.inst.v, this.f);
    if (this.rel >= 0) m -= (this.rel + 1) * this.inst.rel;
    if (m <= 0) { if (this.rel >= 0) this.note = null; return 0; }
    return Math.max(1, Math.round((m * this.note.v) / 15));
  }
}

/** 1/60秒ごとに曲データを読み、音源のレジスタを書き換える演奏ドライバ。 */
export class Player {
  readonly apu: Apu;
  mute = [false, false, false, false];
  tempo = 1;
  onsong: (code: string) => void = () => {};
  onframe: (r: Regs) => void = () => {};

  private song: Song | null = null;
  private queued: Song | null = null;
  private row = -1; private acc = 0; private rowLen = 1;
  private left = 0;
  private fade = 0;
  private v1 = new Voice(); private v2 = new Voice(); private vt = new Voice();
  private drum: Drum | null = null; private drumF = 0; private drumV = 0; private di = 0;
  private kick = -1;

  constructor(private fs: number) { this.apu = new Apu(fs); }

  /** すぐに切り替える(鳴っている曲は短くフェードアウト) */
  load(s: Song) {
    if (this.song) { this.queued = s; this.fade = 1; } else this.begin(s);
  }
  /** いまの曲が終わったら続けて再生 */
  queue(s: Song) { if (!this.fade) this.queued = s; }

  private begin(s: Song) {
    this.song = s; this.queued = null; this.fade = 0;
    this.row = -1; this.acc = 0; this.rowLen = 1;
    for (const v of [this.v1, this.v2, this.vt]) v.reset();
    this.di = 0; this.drum = null; this.kick = -1;
    this.onsong(s.code);
    this.nextRow();
  }

  private nextRow() {
    const s = this.song!;
    this.row++;
    if (this.row >= s.rows) { this.begin(this.queued ?? s); return; }
    this.rowLen = s.groove[this.row % s.groove.length];
    if (s.rit && this.row >= s.rit[0] && this.row < s.rit[1]) this.rowLen *= 1 + ((s.rit[2] - 1) * (this.row - s.rit[0])) / (s.rit[1] - s.rit[0]);
    while (this.di < s.noise.length && s.noise[this.di].r <= this.row) {
      const h = s.noise[this.di++];
      this.drum = DRUM[h.d]; this.drumF = 0; this.drumV = h.v;
      if (this.drum.kick && s.triKick) this.kick = 0;
    }
  }
  private advance(v: Voice, list: Note[], pos: number) {
    if (v.note && v.rel < 0 && pos >= v.note.r + v.note.l) v.rel = 0;
    let fresh = false;
    while (v.idx < list.length && list[v.idx].r <= pos + 1e-6) { v.start(list[v.idx++]); fresh = true; }
    if (!fresh && v.note) { v.f++; if (v.rel >= 0) v.rel++; }
  }

  private tick() {
    const s = this.song;
    if (!s) return;
    this.acc += 1;
    if (this.acc >= this.rowLen) { this.acc -= this.rowLen; this.nextRow(); }
    const song = this.song!, pos = this.row + this.acc / this.rowLen;
    const { apu } = this;

    // フェードアウトは実機と同じく、4ビットの音量を段階的に下げて行う
    const f = song.fade, level = f ? Math.max(0, Math.min(1, 1 - (pos - f[0]) / (f[1] - f[0]))) : 1;
    ([[this.v1, song.p1], [this.v2, song.p2]] as const).forEach(([v, list], c) => {
      this.advance(v, list, pos);
      const p = apu.p[c], vol = Math.round(v.vol() * level);
      p.vol = this.mute[c] ? 0 : vol;
      if (v.note) { p.per = pulsePeriod(v.pitch()); p.duty = at(v.inst.d, v.f); }
    });

    this.advance(this.vt, song.tri, pos);
    const t = apu.tri;
    let on = this.vt.vol() > 0;
    if (on) t.per = triPeriod(this.vt.pitch());
    if (this.kick >= 0) {
      // 三角波の音程を急降下させてバスドラムの胴鳴りを作る定番の技
      t.per = triPeriod(60 - this.kick * 8); on = true;
      if (++this.kick > 3) this.kick = -1;
    }
    t.on = on && !this.mute[2];

    const n = apu.noise;
    if (this.drum) {
      const m = at(this.drum.v, this.drumF);
      n.vol = this.mute[3] || m <= 0 ? 0 : Math.round(Math.max(1, (m * this.drumV) / 15) * level);
      n.per = at(this.drum.p, this.drumF); n.mode = this.drum.m ?? 0;
      this.drumF++;
      if (this.drumF >= this.drum.v.length && at(this.drum.v, this.drumF) <= 0) this.drum = null;
    } else n.vol = 0;

    const [a, b] = apu.p;
    this.onframe({
      pos, p1: [a.per, a.vol, a.duty], p2: [b.per, b.vol, b.duty],
      tri: [t.per, t.on ? 1 : 0], noise: [n.per, n.vol, n.mode],
    });
  }

  process(out: Float32Array) {
    const fadeStep = 1 / (this.fs * 0.25);
    for (let i = 0; i < out.length; i++) {
      if (this.left <= 0) { this.tick(); this.left += this.fs / FRAME_HZ / this.tempo; }
      this.left--;
      let y = this.apu.next() * 1.5;
      if (this.fade > 0) {
        y *= this.fade;
        this.fade -= fadeStep;
        if (this.fade <= 0) { this.fade = 0; if (this.queued) this.begin(this.queued); }
      }
      out[i] = y;
    }
  }
}
