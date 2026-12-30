import { FS, regsAt, wavHeader, type Options, type Rendered } from './render';
import type { Regs, Song } from './types';

export interface Track { song: Song; pcm: Blob; frames: Float32Array; sec: number; opt: Options; fs: number; ch: number }

/** 曲を音声にする係。1つずつ順番に処理する */
export class Renderer {
  private w = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
  private id = 0;
  private wait = new Map<number, { ok: (t: Track) => void; ng: (e: Error) => void; song: Song; opt: Options }>();
  constructor() {
    this.w.onmessage = (e: MessageEvent<{ id: number } & Rendered>) => {
      const { id, pcm, frames, fs, ch } = e.data, j = this.wait.get(id)!;
      this.wait.delete(id);
      j.ok({ song: j.song, opt: j.opt, frames, fs, ch, sec: pcm.length / fs / ch, pcm: new Blob([pcm]) });
    };
    this.w.onerror = (e) => { for (const j of this.wait.values()) j.ng(new Error(e.message)); this.wait.clear(); };
  }
  render(song: Song, opt: Options): Promise<Track> {
    return new Promise((ok, ng) => { const id = ++this.id; this.wait.set(id, { ok, ng, song, opt }); this.w.postMessage({ id, song, opt }); });
  }
}

/**
 * スマホ標準の再生機能(audio要素)で鳴らす係。
 *
 * 画面を消したiPhoneでは、曲ごとに新しい音声を始めると止められることがある。
 * そこで数曲を1本の音声につなぎ(リール)、入れ替えは曲の終わりの無音の間、
 * まだ「再生中」とみなされているうちに行う。
 */
export class Deck {
  readonly audio = new Audio();
  reel: { track: Track; at: number }[] = [];
  /** 利用者が再生を望んでいるか。割り込みで止められたら false になる */
  wanted = false;
  /** 曲が変わった */ onsong: (t: Track, i: number) => void = () => {};
  /** 手動ではなく、演奏が進んで次の曲に入った */ oncross: () => void = () => {};
  /** リールが終わりかけている */ onend: () => void = () => {};
  /** 再生・停止が変わった */ onstate: () => void = () => {};
  /** 定期的に呼ばれる(画面が消えていても) */ ontick: () => void = () => {};
  onerror: (e: unknown) => void = () => {};
  /** 音量を画面から変えられるか(iPhoneは本体のボタンだけ) */
  readonly canVolume: boolean;

  private blob: Blob | null = null; private url = '';
  /** 読み込みに失敗した回数と、読み直すときに戻る位置 */ private fails = 0; private back = 0;
  private index = -1; private busy = false; private silent = false; private asked = false;
  /** 音声が読み込まれたら移る位置。iPhoneは再生を押すまで読み込まない */ private pending = 0;
  private est = 0; private estAt = 0;
  private silence = URL.createObjectURL(new Blob([wavHeader(FS * 2), new Int16Array(FS)], { type: 'audio/wav' }));

  constructor() {
    const a = this.audio;
    a.preload = 'auto';
    a.volume = 0.5; this.canVolume = a.volume === 0.5; a.volume = 1;
    a.addEventListener('loadedmetadata', () => { if (this.pending && !this.silent) a.currentTime = this.pending; this.pending = 0; });
    a.addEventListener('timeupdate', () => this.watch());
    a.addEventListener('ended', () => { if (!this.silent) this.askNext(); });
    a.addEventListener('playing', () => { this.busy = false; this.fails = 0; this.onstate(); });
    a.addEventListener('error', () => this.recover());
    a.addEventListener('pause', () => {
      // 曲の入れ替えや曲の終わりによる停止は、利用者や割り込みによる停止と区別する
      if (this.busy || a.ended || this.silent) return;
      this.wanted = false; this.onstate();
    });
  }
  /** リール全体での再生位置(秒) */
  private get at() { return this.pending || this.audio.currentTime; }
  get playing() { return this.wanted && !this.silent && !this.audio.paused; }
  get current() { return this.reel[this.index] as { track: Track; at: number } | undefined; }
  get position() { return this.index; }
  /** いまの曲の中での再生位置(秒)。画面用になめらかに補間する */
  get time(): number {
    const real = this.at, now = performance.now() / 1000;
    if (this.playing) {
      this.est += now - this.estAt;
      this.est = Math.abs(real - this.est) > 0.12 ? real : this.est + (real - this.est) * 0.05;
    } else this.est = real;
    this.estAt = now;
    return Math.max(0, this.est - (this.current?.at ?? 0));
  }
  get regs(): Regs | null { const c = this.current; return c ? regsAt(c.track.frames, this.time, c.track.opt.tempo) : null; }
  /** いまの曲の残り(秒) */
  get remain() { const c = this.current; return c ? c.at + c.track.sec - this.at : Infinity; }

  /** リールを掛け替える */
  mount(tracks: Track[], at = 0) {
    // 形式の違う音声はつなげない
    tracks = tracks.filter((x) => x.opt.chip === tracks[0].opt.chip);
    let t = 0;
    this.reel = tracks.map((track) => { const x = { track, at: t }; t += track.sec; return x; });
    const bytes = tracks.reduce((a, x) => a + x.pcm.size, 0);
    this.blob = new Blob([wavHeader(bytes, tracks[0].fs, tracks[0].ch), ...tracks.map((x) => x.pcm)], { type: 'audio/wav' });
    this.silent = false; this.asked = false; this.fails = 0;
    this.load(at);
    this.index = -1; this.watch();
  }
  private load(at: number) {
    const old = this.url;
    this.url = URL.createObjectURL(this.blob!);
    this.audio.loop = false; this.busy = this.wanted;
    this.audio.src = this.url;
    this.jump(at);
    if (this.wanted) this.start();
    if (old) setTimeout(() => URL.revokeObjectURL(old), 5000);
  }
  /** まれに読み込みに失敗するので、止まったままにせず同じ位置から読み直す */
  private recover() {
    const e = this.audio.error;
    if (++this.fails > 5) { this.wanted = false; this.busy = false; this.onstate(); this.onerror(e); return; }
    const url = this.audio.src;
    setTimeout(() => {
      if (this.audio.src !== url) return; // 待つ間に別の曲へ掛け替えた
      if (this.silent) { this.audio.src = this.silence; if (this.wanted) this.start(); } else this.load(this.back);
    }, 100 * this.fails);
  }
  private jump(at: number) {
    const a = this.audio;
    this.est = this.back = at;
    if (a.readyState >= 1) { a.currentTime = at; this.pending = 0; } else this.pending = at;
  }
  seek(i: number) { this.asked = false; this.jump(this.reel[i].at + 0.001); this.index = i; this.announce(); }

  /** 必ずクリックなどの操作の中から呼ぶ */
  play() {
    this.wanted = true;
    if (this.audio.error && !this.silent) { this.fails = 0; this.load(this.back); } else this.start();
    this.onstate();
  }
  pause() { this.wanted = false; this.busy = false; this.audio.pause(); this.onstate(); }
  /** 曲の準備ができるまで無音を流して待つ。iPhoneでは、押した瞬間に何か鳴らし始めないと再生を許可されない */
  hold() {
    this.wanted = true; this.silent = true; this.busy = true;
    this.audio.loop = true; this.audio.src = this.silence;
    this.start(); this.onstate();
  }
  private start() {
    this.audio.play().catch((e: DOMException) => {
      if (e.name === 'AbortError' || this.audio.error) return; // 直後に別の曲へ掛け替えた・読み直す
      this.wanted = false; this.busy = false; this.onstate(); this.onerror(e);
    });
  }
  private watch() {
    if (this.silent) return;
    if (this.audio.readyState) this.back = this.at;
    const t = this.at + 0.01, before = this.index;
    let i = this.reel.length - 1;
    while (i > 0 && this.reel[i].at > t) i--;
    if (i !== this.index && i >= 0) { this.index = i; this.announce(); if (before >= 0) this.oncross(); }
    this.ontick();
    if (this.wanted && i === this.reel.length - 1 && this.remain < 0.9) this.askNext();
  }
  private askNext() { if (this.asked || !this.wanted) return; this.asked = true; this.onend(); }
  private announce() { const c = this.current; if (c) this.onsong(c.track, this.index); }
}
