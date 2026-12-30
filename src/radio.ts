import { compose, parseCode, SEEDS } from './composer';
import { Deck, Renderer, type Track } from './deck';
import type { Options } from './render';
import { saved, save, type Item } from './store';
import { STYLES, styleById } from './styles';
import type { Song } from './types';

/** いまの曲の先に用意しておく曲数。1曲約90秒・約8〜12MBなので、途切れにくさとメモリの兼ね合いで決めた */
const AHEAD = 4;
export const songOf = (code: string): Song | null => { const c = parseCode(code); return c ? compose(c.style, c.seed) : null; };
const item = (s: Song): Item => ({ code: s.code, title: s.title });
const seed = () => Math.floor(Math.random() * SEEDS);

/** 曲順を決め、先回りして音声を用意し、途切れないように渡していく。 */
export class Radio {
  readonly deck = new Deck();
  current: Song;
  /** すぐに鳴らす曲を準備している最中か */ loading = false;
  /** スリープタイマー。この時刻(ミリ秒)を過ぎたら、その曲の終わりで止める。0ならオフ */ sleepAt = 0;
  onsong: () => void = () => {};
  onstate: () => void = () => {};
  onerror: (e: unknown) => void = () => {};

  // 急ぎの曲用と、作りため用
  private urgent = new Renderer();
  private ahead = new Renderer();
  private ready: Track[] = [];
  private plan: Song[] = [];
  private bag: Item[] = [];
  private gen = 0; private loads = 0; private pumping = false; private back = false;
  private last: Song;
  /** いま準備している曲 */ private target: Song | null = null;

  constructor(first: Song) {
    this.current = this.last = first;
    const d = this.deck;
    d.onsong = (t) => this.arrived(t);
    d.onstate = () => { this.session(); this.onstate(); };
    d.onend = () => { if (this.sleepDue) this.sleepNow(); else this.advance(); };
    d.oncross = () => { if (this.sleepDue) { this.sleepAt = 0; d.pause(); } };
    d.ontick = () => { if (this.sleepDue && d.remain < 0.9) this.sleepNow(); };
    d.onerror = (e) => this.onerror(e);
    this.handlers();
    void this.jump(first);
  }
  get options(): Options { return { tempo: saved.tempo / 100, mute: [...saved.mute], chip: saved.chip }; }

  // ───────── 操作(ボタンやロック画面から) ─────────
  toggle() { if (this.deck.wanted) this.deck.pause(); else this.play(); }
  play() {
    const d = this.deck;
    if (!d.reel.length) d.hold();
    else if (d.reel.length === 1 && d.audio.currentTime === 0 && this.ready.length && this.fresh(d.reel[0].track)) {
      // 押すまでに作りためた分もつないでおくと、直後に画面を消しても続く
      d.wanted = true; d.mount([d.reel[0].track, ...this.take()]); this.onstate();
    } else d.play();
  }
  next() {
    const d = this.deck, i = d.position + 1;
    if (!this.loading && i < d.reel.length) { d.seek(i); if (!d.wanted) d.play(); } else this.advance();
  }
  prev() {
    const d = this.deck, i = d.position;
    if (!this.loading && i >= 0 && (d.time > 3 || !saved.past.length)) { d.seek(i); if (!d.wanted) d.play(); return; }
    const p = saved.past.pop(), s = p && songOf(p.code);
    if (!s) return;
    this.back = true;
    if (!this.target && i > 0 && d.reel[i - 1].track.song.code === s.code) { d.seek(i - 1); if (!d.wanted) d.play(); return; }
    // いまの曲から先は、戻った曲の後ろにつなぎ直す。準備中に押されたら、その曲から先を予定に戻す
    if (this.target) { this.gen++; this.plan = [this.target, ...this.ready.map((t) => t.song), ...this.plan].slice(0, 30); this.ready = []; }
    else this.ready = [...d.reel.slice(Math.max(0, i)).map((x) => x.track), ...this.ready].slice(0, AHEAD);
    this.open(s);
  }
  /** 指定の曲へ。いま鳴っている曲は、準備ができるまで鳴らしておく */
  open(s: Song) { if (!this.deck.wanted) this.deck.hold(); void this.jump(s); }
  setMode(mode: string) {
    saved.mode = mode; save();
    this.gen++; this.ready = []; this.plan = []; this.bag = [];
    this.last = this.current;
    this.open(this.pick());
  }
  /** お気に入りが変わったら、作りためた分も選び直す */
  favsChanged() {
    save();
    if (saved.mode !== 'fav') return;
    if (!saved.favs.length) saved.mode = 'auto';
    save(); this.gen++; this.ready = []; this.plan = []; this.bag = [];
    // つないだ分に、外した曲が残っていたら抜く
    const d = this.deck, rest = d.reel.slice(d.position + 1).map((x) => x.track);
    const keep = rest.filter((t) => saved.mode === 'fav' && saved.favs.some((f) => f.code === t.song.code));
    if (d.current && keep.length < rest.length) d.mount([d.current.track, ...keep], d.time);
    void this.pump();
  }
  /** テンポや消音、音源を変えたら、いまの曲を同じ場所から作り直す */
  async retune() {
    if (this.target) { this.gen++; this.plan = [...this.ready.map((t) => t.song), ...this.plan]; this.ready = []; return this.jump(this.target); }
    const d = this.deck, id = ++this.loads;
    this.plan = [...d.reel.slice(d.position + 1).map((x) => x.track.song), ...this.ready.map((t) => t.song), ...this.plan];
    this.gen++; this.ready = [];
    try {
      const song = this.current, t = await this.urgent.render(song, this.options);
      if (id !== this.loads) return;
      if (this.current.code !== song.code) { void this.retune(); return; }
      const same = d.current?.track.song.code === song.code;
      d.mount([t], same ? (d.time * d.current!.track.opt.tempo) / t.opt.tempo : 0);
      this.onstate(); void this.pump();
    } catch (e) { this.onerror(e); }
  }

  // ───────── 曲順 ─────────
  private pick(): Song {
    if (saved.mode === 'fav' && saved.favs.length) {
      // 全部を1回ずつ流してから、また混ぜ直す
      if (!this.bag.length) {
        this.bag = saved.favs.slice();
        for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; }
        if (this.bag.length > 1 && this.bag[this.bag.length - 1].code === this.last.code) this.bag.unshift(this.bag.pop()!);
      }
      return (this.last = songOf(this.bag.pop()!.code)!);
    }
    const ids = STYLES.map((s) => s.id).filter((s) => s !== this.last.style);
    const id = styleById(saved.mode) ? saved.mode : ids[Math.floor(Math.random() * ids.length)];
    let s = compose(id, seed());
    // 同じ終わり方が2曲続かないようにする
    for (let i = 0; i < 6 && s.ending === this.last.ending; i++) s = compose(id, seed());
    return (this.last = s);
  }
  /** いまの設定で作った音声か */
  private fresh(t: Track) { return JSON.stringify(t.opt) === JSON.stringify(this.options); }
  /** 作りためた分を取り出す。設定を変える前に作った分は、曲順だけ残して作り直す */
  private take() {
    const all = this.ready.splice(0), k = all.findIndex((t) => !this.fresh(t)), good = k < 0 ? all : all.slice(0, k);
    this.plan.unshift(...all.slice(good.length).map((t) => t.song));
    return good;
  }
  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.ready.length + Math.max(0, this.deck.reel.length - 1 - this.deck.position) < AHEAD) {
        const g = this.gen, t = await this.ahead.render(this.plan.shift() ?? this.pick(), this.options);
        if (g === this.gen) this.ready.push(t);
      }
    } catch (e) { this.onerror(e); } finally { this.pumping = false; }
  }
  private async jump(s: Song) {
    const id = ++this.loads;
    this.loading = true; this.target = s; this.onstate();
    try {
      const t = await this.urgent.render(s, this.options);
      if (id !== this.loads) return;
      this.loading = false; this.target = null;
      this.deck.mount([t, ...this.take()]);
      this.onstate(); void this.pump();
    } catch (e) { this.loading = false; this.target = null; this.onerror(e); }
  }
  /** 作りためた曲へ進む。まだなければ、できるまで待つ */
  private advance() {
    const got = this.take();
    if (got.length) {
      this.loads++; this.loading = false; this.target = null;
      this.deck.wanted = true; this.deck.mount(got); this.onstate(); void this.pump(); return;
    }
    if (this.deck.remain < 1) this.deck.hold();
    this.open(this.plan.shift() ?? this.pick());
  }
  private arrived(t: Track) {
    if (t.song.code !== this.current.code) {
      if (!this.back) { saved.past.push(item(this.current)); saved.past = saved.past.slice(-30); }
      this.current = t.song; save(); this.onsong();
    }
    this.back = false;
    this.session(); void this.pump();
  }
  private get sleepDue() { return !!this.sleepAt && Date.now() >= this.sleepAt; }
  /** 曲の終わりで止め、次に押したときは次の曲の頭から始まるようにしておく */
  private sleepNow() {
    const d = this.deck, i = d.position + 1;
    this.sleepAt = 0; d.pause();
    if (i < d.reel.length) d.seek(i); else { const got = this.take(); if (got.length) d.mount(got); }
    void this.pump();
  }

  // ───────── ロック画面・イヤホンの操作 ─────────
  private handlers() {
    const m = navigator.mediaSession;
    if (!m) return;
    const on = (a: MediaSessionAction, f: (() => void) | null) => { try { m.setActionHandler(a, f); } catch { /* 対応していない操作 */ } };
    on('play', () => this.play()); on('pause', () => this.deck.pause());
    on('nexttrack', () => this.next()); on('previoustrack', () => this.prev());
    on('seekbackward', null); on('seekforward', null);
  }
  private session() {
    const m = navigator.mediaSession, c = this.deck.current;
    if (!m || !c) return;
    const { song, sec } = { song: c.track.song, sec: c.track.sec }, st = styleById(song.style)!;
    if (m.metadata?.title !== song.title) m.metadata = new MediaMetadata({
      title: song.title, artist: st.genre, album: 'ピコピコラジオ',
      artwork: [{ src: new URL(`art/${st.id}.png`, document.baseURI).href, sizes: '512x512', type: 'image/png' }],
    });
    m.playbackState = this.deck.wanted ? 'playing' : 'paused';
    try { m.setPositionState({ duration: sec, position: Math.max(0, Math.min(sec, sec - this.deck.remain)), playbackRate: 1 }); } catch { /* 任意の機能 */ }
  }
}
