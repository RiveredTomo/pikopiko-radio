/**
 * 曲データをそのままドット絵の風景として描く。
 *   メロディ → 空の光の帯と、それを追って飛ぶ白い鳥 / 伴奏 → 細い帯と、それを追う小鳥
 *   ベース → 地面の高さ / ドラム → 地面の草花
 */
import type { Style } from './styles';
import { TONES, wave } from './sfc/tones';
import type { Note, Regs, Song } from './types';

const COL = 8; // 1行(16分音符)の幅
const mix = (a: string, b: string, t: number) => {
  const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const x = p(a), y = p(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`;
};
const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

const PLANTS: Record<string, string[]> = {
  bush: ['..aaa..', '.aabaa.', 'aabaaaa', 'aaaaaba', '.aaaaa.'],
  flower: ['.p.p.', 'ppwpp', '.ppp.', '..a..', 'a.a..', '.aa.a', '..aa.', '..a..'],
  grass: ['a...a', '.a.a.', '.aaa.'],
  reed: ['..p', '..p', '..a', 'a.a', '.aa', '..a'],
  shroom: ['.ppp.', 'pwppp', '..w..', '..w..'],
  tree: ['...aaaaa...', '..aabaaaa..', '.aaaaaabaa.', 'aabaaaaaaaa', 'aaaaaabaaba', '.aaabaaaaa.', '..aaaaaaa..', '.....w.....', '.....w.....', '.....w.....', '....www....'],
  stone: ['.www.', 'wwwww', 'wwaww'],
  cactus: ['..e..', '..e.p', 'e.e.e', 'e.efe', 'eeeee', '..ef.', '..ee.', '..e..', '..ee.'],
  palm: ['.eee..eee.', 'eefeeeefee', 'e..eeee..e', 'e..eww.e.e', '...e.w....', '.....w....', '....ww....', '....w.....', '....w.....', '...ww.....', '...ww.....'],
};
const SPRITE: Record<string, string> = { k: 'bush', K: 'grass', s: 'flower', g: 'grass', c: 'flower', h: 'grass', o: 'reed', q: 'grass', r: 'shroom', w: 'shroom', t: 'stone', T: 'stone', C: 'tree', d: '', D: 'bush', b: 'flower', j: 'flower', u: 'shroom' };
export const BIRD = [
  ['...oooo....', '..owwwwo...', '.oowwkwoo..', 'owwwwwwyyo.', 'owgggwwoo..', '.ogggwwo...', '..oooooo...', '...o.o.....'],
  ['...oooo....', 'oo.owwwwo..', 'oggowkwoo..', '.ogggwwyyo.', '.owggwwoo..', '..owwwwo...', '...ooooo...', '...o.o.....'],
];
/** 伴奏を追う小鳥。m=体 n=羽 */
export const CHICK = [
  ['..oooo...', '.ommmmo..', 'ommmkmo..', 'onnmmmyy.', '.onnmmo..', '..oooo...', '...o.o...'],
  ['.o.ooo...', 'onommmo..', 'onnmkmo..', '.onmmmyy.', '.ommmmo..', '..oooo...', '...o.o...'],
];

export class Scene {
  mute = [false, false, false, false];
  private g: CanvasRenderingContext2D;
  private W = 0; private H = 0;
  private song: Song | null = null; private st!: Style;
  private ground: number[] = []; private birdY = -1; private chickY = -1; private c: Record<string, string> = {};
  private still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private cv: HTMLCanvasElement, private onresize: () => void) {
    this.g = cv.getContext('2d')!;
    const ro = new ResizeObserver(() => { this.fit(); this.onresize(); });
    ro.observe(cv); this.fit();
  }
  private fit() {
    const s = this.cv.clientWidth < 620 ? 3 : 4;
    this.W = this.cv.width = Math.max(80, Math.ceil(this.cv.clientWidth / s));
    this.H = this.cv.height = Math.max(60, Math.ceil(this.cv.clientHeight / s));
  }
  load(song: Song, st: Style) {
    this.song = song; this.st = st; this.birdY = this.chickY = -1;
    const p = st.pal, body = p.chick ?? '#fcd848';
    this.c = { a: p.edge, b: mix(p.edge, '#ffffff', 0.45), p: p.plant, w: '#fcfcfc', o: '#181020', k: '#181020', y: '#fc9838', m: body, n: mix(body, '#a04800', 0.4), g: '#b8c0d8', e: '#309048', f: '#88d870', deep: mix(p.ground, '#000000', 0.25), pale: mix(p.ground, '#ffffff', 0.12), leadHi: mix(p.lead, '#ffffff', 0.5), far2: mix(p.far, p.sky[p.sky.length - 1], 0.5) };
    // 行ごとの地面の高さ。ベースが休む所は少しくぼむ
    this.ground = []; let last = 38, k = 0;
    for (let r = 0; r < song.rows; r++) {
      while (k + 1 < song.tri.length && song.tri[k + 1].r <= r) k++;
      const n = song.tri[k], on = n && r >= n.r && r < n.r + n.l;
      if (on) last = n.n;
      this.ground[r] = 9 + (last - 30) * 0.55 - (on ? 0 : 3);
    }
  }
  private top(r: number) {
    const g = this.ground, h = r < 0 ? 12 : g[Math.min(g.length - 1, Math.floor(r))] ?? 12;
    return Math.round(this.H - this.H * 0.06 - h * (this.H / 110));
  }
  private y(n: number) { return Math.round(this.H * 0.7 - ((n - 50) / 44) * (this.H * 0.7 - 7)); }
  private rect(c: string, x: number, y: number, w: number, h: number) { this.g.fillStyle = c; this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  private sprite(s: string[], x: number, y: number) {
    s.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] !== '.') this.rect(this.c[row[i]], x + i, y + j, 1, 1); });
  }

  draw(pos: number, time: number, playing: boolean, regs: Regs | null) {
    const { g, W, H, song, st } = this;
    if (!song) return;
    const calm = this.still.matches, pal = st.pal;
    const headX = calm ? 0 : Math.floor(W * 0.3);
    const page = Math.max(1, Math.floor(W / COL) - 2);
    // 動きを減らす設定では、流さずにページ単位で切り替える
    const cam = calm ? Math.floor(pos / page) * page : pos - headX / COL;
    const X = (r: number) => Math.round((r - cam) * COL);
    const now = X(pos), t = calm ? 0 : time, seed = song.rows + song.title.length * 31 + song.p1.length;

    // 空: 帯の境目を市松模様でつなぐ
    const bands = pal.sky.length, bh = Math.ceil((H * 0.86) / bands);
    pal.sky.forEach((c, i) => {
      this.rect(c, 0, i * bh, W, bh + 1);
      if (i && c !== pal.sky[i - 1]) for (let x = 0; x < W; x += 2) { this.rect(pal.sky[i - 1], x, i * bh, 1, 1); this.rect(pal.sky[i - 1], x + 1, i * bh + 1, 1, 1); this.rect(pal.sky[i - 1], x, i * bh + 3, 1, 1); }
    });
    this.rect(pal.sky[bands - 1], 0, bands * bh, W, H);

    if (st.fx === 'stars' || st.fx === 'city') for (let i = 0; i < 46; i++) {
      const tw = Math.floor(t * 1.5 + rnd(i) * 7) % 7 === 0;
      this.rect(tw ? '#fcfcfc' : mix(pal.sky[0], '#ffffff', 0.4), rnd(i + 50) * W, rnd(i + 90) * H * 0.5, 1, 1);
    }
    if (st.orb !== 'none') {
      const beat = playing && !calm ? 1 - ((pos / 4) % 1) : 0, R = Math.round(H * 0.1 + (beat > 0.75 ? 1 : 0));
      const ox = Math.round(W * 0.82), oy = Math.round(H * 0.24);
      for (let dy = -R; dy <= R; dy++) { const w = Math.floor(Math.sqrt(R * R - dy * dy) + 0.5); this.rect(pal.orb, ox - w, oy + dy, w * 2, 1); }
      if (st.orb === 'moon') { const c = mix(pal.orb, pal.sky[1], 0.35); this.rect(c, ox - 4, oy - 4, 3, 3); this.rect(c, ox + 2, oy + 2, 4, 3); this.rect(c, ox + 1, oy - 6, 2, 2); }
    }
    if (st.orb === 'sun') for (let i = 0; i < 5; i++) {
      const span = W + 60, x = (((rnd(seed + i) * span - pos * 0.5 - t * 1.2) % span) + span) % span - 40, y = 6 + rnd(seed + i + 9) * H * 0.3;
      const c = mix(pal.sky[2], '#ffffff', 0.6);
      this.rect(c, x, y + 3, 26, 3); this.rect(c, x + 5, y, 9, 3); this.rect(c, x + 13, y + 1, 7, 2);
    }

    // 遠景(ゆっくり流れる)
    const base = H * 0.72, par = Math.floor((calm ? cam : pos) * 1.6);
    if (st.fx === 'city') for (let i = Math.floor(par / 14) - 1; i * 14 - par < W; i++) {
      const h = 10 + rnd(seed + i) * H * 0.24, x = i * 14 - par;
      this.rect(pal.far, x, base - h, 13, H);
      for (let wy = 0; wy < h - 4; wy += 4) for (let wx = 0; wx < 3; wx++) if (rnd(seed + i * 17 + wy * 3 + wx) > 0.62) this.rect(pal.plant, x + 2 + wx * 4, base - h + 3 + wy, 2, 1);
    } else for (const [k, c, amp] of [[0.6, this.c.far2, 0.13], [1, pal.far, 0.08]] as const) for (let x = 0; x < W; x++) {
      const u = (x + par * k) * 0.045 + seed + k * 9;
      const h = (Math.sin(u) + Math.sin(u * 0.53 + 2) + Math.sin(u * 1.9) * 0.3) * H * amp * 0.5 + H * amp * 0.9;
      this.rect(c, x, base - h, 1, H);
    }

    const from = cam - 20, to = cam + W / COL + 2;
    const visible = <T extends { r: number }>(a: T[]) => a.filter((n) => n.r > from && n.r < to);
    // フェードアウトでは、音量に合わせて帯も薄れていく
    const f = song.fade, dim = (r: number) => (f && r > f[0] ? Math.max(0.12, 1 - (r - f[0]) / (f[1] - f[0])) : 1);
    // 伴奏
    let cur2: Note | undefined;
    for (const n of visible(song.p2)) {
      if (n.r <= pos) cur2 = n;
      g.globalAlpha = this.mute[1] ? 0.15 : dim(n.r);
      const on = playing && pos >= n.r && pos < n.r + n.l, w = Math.max(2, n.l * COL - 1);
      for (const a of n.a ?? [0]) this.rect(pal.sub, X(n.r), this.y(n.n + a) - (on ? 1 : 0), w, on ? 3 : 2);
    }
    // メロディ
    let cur: Note | undefined;
    for (const n of visible(song.p1)) {
      const on = pos >= n.r && pos < n.r + n.l, y = this.y(n.n), x = X(n.r), w = Math.max(3, n.l * COL - 1);
      if (n.r <= pos) cur = n;
      g.globalAlpha = this.mute[0] ? 0.15 : dim(n.r);
      if (on && playing) { this.rect(pal.lead, x - 1, y - 3, w + 2, 7); this.rect('#fcfcfc', x, y - 2, w, 5); }
      else { this.rect(pal.lead, x, y - 2, w, 4); this.rect(this.c.leadHi, x, y - 2, w, 1); }
    }
    // 地面
    g.globalAlpha = 1;
    for (let r = Math.floor(cam); r < to; r++) {
      const x = X(r), y = this.top(r), on = playing && !this.mute[2] && Math.floor(pos) === r && (regs?.tri[1] ?? 0) > 0;
      this.rect(pal.ground, x, y, COL, H);
      this.rect(on ? '#fcfcfc' : pal.edge, x, y, COL, 2);
      this.rect(this.c.deep, x + rnd(r + 5) * 6, y + 5 + rnd(r) * 6, 2, 1);
      this.rect(this.c.pale, x + rnd(r + 77) * 6, y + 7 + rnd(r + 31) * 9, 1, 1);
    }
    // 草花
    g.globalAlpha = this.mute[3] ? 0.2 : 1;
    for (const h of visible(song.noise)) {
      const s = PLANTS[st.plants?.[h.d] ?? SPRITE[h.d]];
      if (!s) continue;
      const age = pos - h.r, hop = playing && !calm && age >= 0 && age < 1 ? 3 : 0;
      this.sprite(s, X(h.r) + 4 - Math.floor(s[0].length / 2), this.top(h.r) - s.length - hop);
    }
    g.globalAlpha = 1;

    // 天気など
    if (!calm) {
      if (st.fx === 'rain') for (let i = 0; i < 60; i++) {
        const y = ((rnd(i) * H + t * (90 + rnd(i + 7) * 40)) % (H * 0.9)), x = (((rnd(i + 20) * W - t * 14 - pos * 3) % W) + W) % W;
        this.rect('#d8e8fc', x, y, 1, 4);
      }
      if (st.fx === 'petals') for (let i = 0; i < 18; i++) {
        const y = (rnd(i) * H + t * (7 + rnd(i + 3) * 6)) % (H * 0.88), x = (((rnd(i + 20) * W - t * 9 - pos * 4 + Math.sin(t * 1.4 + i) * 5) % W) + W) % W;
        this.rect(i % 3 ? '#fcfcfc' : '#f878a0', x, y, 2, 1 + (Math.floor(t * 3 + i) % 2));
      }
      if (st.fx === 'confetti') for (let i = 0; i < 34; i++) {
        const y = (rnd(i) * H + t * (12 + rnd(i + 3) * 12)) % (H * 0.88), x = (((rnd(i + 20) * W - pos * 3 + Math.sin(t * 2 + i) * 4) % W) + W) % W;
        this.rect(['#f8f858', '#00e8d8', '#fcfcfc', '#f878f8', '#f8b800'][i % 5], x, y, Math.floor(t * 4 + i) % 2 ? 2 : 1, Math.floor(t * 4 + i) % 2 ? 1 : 2);
      }
      if (st.fx === 'notes') for (let i = 0; i < 22; i++) {
        const y = H * 0.7 - ((rnd(i) * H + t * 3) % (H * 0.7)), x = rnd(i + 20) * W + Math.sin(t * 0.6 + i) * 6;
        this.rect('#fcfcfc', x, y, 1, 1);
      }
    }

    // 自分のパートの最後の音が終わったら、曲の終わりを待たずに降りる
    const done = (a: Note[], n?: Note) => !!n && n === a[a.length - 1] && pos > n.r + n.l + 1.5;
    if (done(song.p1, cur)) cur = undefined;
    if (done(song.p2, cur2)) cur2 = undefined;
    const flap = (y: number, floor: number) => !calm && floor - y > 2;
    // 小鳥: 伴奏のいちばん上の音を追い、白い鳥の少し後ろを飛ぶ
    const land2 = this.top(pos - 1.5) - 7, goal2 = playing && cur2 ? this.y(cur2.n + Math.max(0, ...(cur2.a ?? []))) - 9 : land2;
    // 細かい分散和音では、ばたつかないようゆっくり追う
    const ease = cur2 && cur2.l < 1.5 ? 0.07 : 0.16;
    this.chickY = this.chickY < 0 || calm ? goal2 : this.chickY + (goal2 - this.chickY) * ease;
    this.sprite(CHICK[flap(this.chickY, land2) && Math.floor(t * 10) % 2 ? 1 : 0], Math.min(W - 24, now - 17), Math.max(1, Math.min(land2, this.chickY)));

    // 白い鳥: 鳴っているメロディの高さを追う。止めると地面で休む
    const land = this.top(pos) - 8, goal = playing && cur ? this.y(cur.n) - 11 : land;
    this.birdY = this.birdY < 0 || calm ? goal : this.birdY + (goal - this.birdY) * 0.16;
    this.sprite(BIRD[flap(this.birdY, land) && Math.floor(t * 8) % 2 ? 1 : 0], Math.min(W - 12, now - 5), Math.max(1, Math.min(land, this.birdY)));
  }
}

/** スーパーファミコン風の音色番号(16から)の、1周期の中の高さ */
const sample = (code: number, ph: number) => wave(TONES[code - 16])[Math.floor(ph * 64)];
/** パートごとの波形。音源の状態から描く */
export function drawScope(cv: HTMLCanvasElement, ch: number, r: Regs | null, color: string) {
  const g = cv.getContext('2d')!, W = cv.width, H = cv.height, mid = H / 2;
  g.clearRect(0, 0, W, H); g.fillStyle = color;
  let prev = NaN;
  const plot = (x: number, v: number) => {
    const y = Math.round(mid - v * (mid - 2)), a = Number.isNaN(prev) ? y : prev;
    g.fillRect(x, Math.min(a, y), 1, Math.abs(a - y) + 2); prev = y;
  };
  for (let x = 0; x < W; x++) {
    const cyc = (x / W) * 1789773 * 0.012; // 横幅 = 12ミリ秒
    if (!r) plot(x, 0);
    else if (ch < 2) {
      const [per, vol, duty] = ch ? r.p2 : r.p1, ph = (cyc / (16 * (per + 1))) % 1;
      if (duty >= 16) plot(x, sample(duty, ph) * (vol / 15) * 1.4);
      else plot(x, vol ? (ph < [0.125, 0.25, 0.5, 0.75][duty] ? 1 : -1) * (vol / 15) : 0);
    } else if (ch === 2) {
      const ph = (cyc / (32 * (r.tri[0] + 1))) % 1;
      if (r.tri[1] >= 16) plot(x, sample(r.tri[1], ph) * 0.8);
      else plot(x, r.tri[1] ? Math.round((ph < 0.5 ? 1 - ph * 4 : ph * 4 - 3) * 8) / 8 : 0);
    } else {
      const [per, vol] = r.noise, hold = 1 + Math.floor(per / 3), k = Math.floor(x / hold);
      plot(x, vol ? (rnd(k + Math.floor(r.pos * 60)) * 2 - 1) * (vol / 12) : 0);
    }
  }
}
