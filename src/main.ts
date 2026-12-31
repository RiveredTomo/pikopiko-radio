import { compose, makeCode, SEEDS } from './composer';
import { Radio, songOf } from './radio';
import { CHIPS } from './render';
import { drawScope, Scene } from './scene';
import { namesOf } from './pcm/setup';
import { saved, save, type Item } from './store';
import { STYLES, styleById } from './styles';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const genre = (code: string) => styleById(code.split('-')[0])!.genre;

const anyStyle = () => (styleById(saved.mode) ? saved.mode : STYLES[Math.floor(Math.random() * STYLES.length)].id);
const favStart = saved.mode === 'fav' ? saved.favs[Math.floor(Math.random() * saved.favs.length)] : undefined;
const radio = new Radio(songOf(location.hash.slice(1)) ?? (favStart && songOf(favStart.code)) ?? compose(anyStyle(), Math.floor(Math.random() * SEEDS)));
const { deck } = radio;

// ───────── 画面の組み立て ─────────
const scene = new Scene($<HTMLCanvasElement>('scene'), () => paint());
const NAMES = ['矩形波1', '矩形波2', '三角波', 'ノイズ'], PARTS = ['メロディ', '伴奏', 'ベース', 'ドラム'];
const COLORS = ['#fc7460', '#3cbcfc', '#58d854', '#f8d878'];
$('styles').innerHTML = [{ id: 'auto', name: 'おまかせ', genre: '毎曲かわる', bg: STYLES.slice(0, 5).map((s) => s.pal.sky[2]), dot: '#fcfcfc', g: '#181020' },
  ...STYLES.map((s) => ({ id: s.id, name: s.name, genre: s.genre, bg: s.pal.sky, dot: s.pal.lead, g: s.pal.ground }))]
  .map((s) => {
    const n = s.bg.length + 1, stops = [...s.bg, s.g].map((c, i) => `${c} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join();
    return `<button data-style="${s.id}" aria-pressed="false"><i style="background:linear-gradient(${s.id === 'auto' ? '90deg,' : ''}${stops});--dot:${s.dot}"></i><span>${s.name}<br><small>${s.genre}</small></span></button>`;
  }).join('');
$('channels').innerHTML = NAMES.map((n, i) => `<button data-ch="${i}" aria-pressed="false" aria-label="${PARTS[i]}を消音"><canvas width="120" height="36" aria-hidden="true"></canvas><span><em>${PARTS[i]}</em><b>${n}</b></span></button>`).join('');
const styleBtns = [...document.querySelectorAll<HTMLButtonElement>('#styles button')];
const chBtns = [...document.querySelectorAll<HTMLButtonElement>('#channels button')];
const chipBtns = [...document.querySelectorAll<HTMLButtonElement>('#chips button')];
const scopes = chBtns.map((b) => b.querySelector('canvas')!);
const LABEL: Record<string, string> = { I: 'イントロ', O: '終わり' };

function note(s: string) { $('code-note').textContent = s; }
/** 曲名は自動生成した決まった語だけだが、保存データから戻すので文字として入れる */
function list(id: string, a: Item[], empty: string, remove = false) {
  $(id).replaceChildren(...(a.length ? a : [null]).map((x) => {
    const li = document.createElement('li');
    if (!x) { li.textContent = empty; li.className = 'empty'; return li; }
    const b = document.createElement('button');
    b.dataset.code = x.code; b.textContent = `${x.title}（${genre(x.code)}）`; li.append(b);
    if (remove) {
      const r = document.createElement('button');
      r.dataset.remove = x.code; r.textContent = '外す'; r.setAttribute('aria-label', `${x.title}をお気に入りから外す`); li.append(r);
    }
    return li;
  }));
}
function showSong() {
  const s = radio.current, st = styleById(s.style)!, root = document.documentElement.style;
  root.setProperty('--ground', st.pal.ground); root.setProperty('--edge', st.pal.edge);
  document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = st.pal.sky[0];
  $('title').textContent = s.title;
  $<HTMLInputElement>('code').value = s.code;
  note('この番号を入れると、いつでも同じ曲が鳴ります。');
  $('form').innerHTML = s.sections.map((x) => `<i style="flex:${x.bars}" title="${LABEL[x.key] ?? x.key}"><b style="width:0"></b></i>`).join('');
  list('history', saved.past.slice(-6).reverse(), '流れた曲がここに並びます。');
  scene.load(s, st); showChip();
  try { if (location.hash.slice(1) !== s.code) location.replace(`#${s.code}`); } catch { /* 使えない環境では番号だけ表示する */ }
  showFavs(); showState(); paint();
}
/** 選んでいる音源と、各パートを鳴らしている音の名前 */
function showChip() {
  chipBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.chip === saved.chip)));
  (saved.chip === 'fc' ? NAMES : namesOf(radio.current, saved.chip)).forEach((n, i) => { chBtns[i].querySelector('b')!.textContent = n; });
}
function showFavs() {
  const on = saved.favs.some((x) => x.code === radio.current.code);
  $('fav').setAttribute('aria-pressed', String(on));
  $('fav').setAttribute('aria-label', on ? 'お気に入りから外す' : 'お気に入りに入れる');
  list('favs', saved.favs.slice().reverse(), 'ハートを押した曲がここに並びます。', true);
  $<HTMLButtonElement>('favmode').disabled = !saved.favs.length;
  $('favmode').setAttribute('aria-pressed', String(saved.mode === 'fav'));
  styleBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === saved.mode)));
}
function showState() {
  const s = radio.current, on = deck.wanted;
  $('play').classList.toggle('on', on);
  $('play').setAttribute('aria-label', on ? '一時停止' : '再生');
  $('meta').textContent = radio.loading && on ? '曲を準備しています…' : `${styleById(s.style)!.genre} ／ ${s.keyName} ／ ${s.bpm} BPM`;
  showSleep();
  if (!raf) { landing = performance.now() + 1200; last = 0; raf = requestAnimationFrame(loop); }
}
function showControls() {
  chBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(saved.mute[i])));
  scene.mute = saved.mute;
  for (const [id, v, p] of [['volume', saved.volume, saved.volume], ['tempo', saved.tempo, ((saved.tempo - 70) / 60) * 100]] as const) {
    const e = $<HTMLInputElement>(id);
    e.value = String(v); e.style.setProperty('--p', `${p}%`); $(`${id}-o`).textContent = `${v}%`;
  }
  if (deck.canVolume) deck.audio.volume = (saved.volume / 100) ** 1.6;
}
function showSleep() {
  const left = radio.sleepAt - Date.now();
  if (!radio.sleepAt) { $<HTMLSelectElement>('sleep').value = 'off'; $('sleep-o').textContent = ''; } else $('sleep-o').textContent = left > 0 ? `あと${Math.ceil(left / 60000)}分` : 'この曲で終わり';
}

// ───────── 描画 ─────────
let clock = 0, last = 0, raf = 0;
/** 一時停止後、鳥が地面に降りるまで描き続ける時刻 */
let landing = 0;
function paint() {
  const s = radio.current, regs = deck.current?.track.song.code === s.code ? deck.regs : null, pos = regs?.pos ?? 0;
  scene.draw(pos, clock, deck.playing, regs);
  scopes.forEach((c, i) => drawScope(c, i, deck.playing ? regs : null, COLORS[i]));
  s.sections.forEach((x, i) => {
    const b = $('form').children[i]?.firstElementChild as HTMLElement | null;
    if (b) b.style.width = `${Math.max(0, Math.min(1, (pos - x.r) / (x.bars * s.bar))) * 100}%`;
  });
}
function loop(t: number) {
  clock += Math.min(0.1, (t - (last || t)) / 1000); last = t;
  paint();
  raf = deck.wanted || t < landing ? requestAnimationFrame(loop) : 0;
}

// ───────── 操作 ─────────
const button = (e: Event) => (e.target as HTMLElement).closest<HTMLButtonElement>('button');
$('play').onclick = () => radio.toggle();
$('next').onclick = () => radio.next();
$('prev').onclick = () => radio.prev();
$('styles').onclick = (e) => { const b = button(e); if (b) { radio.setMode(b.dataset.style!); showFavs(); } };
$('chips').onclick = (e) => {
  const c = CHIPS.find((x) => x === button(e)?.dataset.chip);
  if (!c || c === saved.chip) return;
  saved.chip = c; save(); showChip(); void radio.retune();
};
$('favmode').onclick = () => { radio.setMode(saved.mode === 'fav' ? 'auto' : 'fav'); showFavs(); };
$('fav').onclick = () => {
  const { code, title } = radio.current, i = saved.favs.findIndex((x) => x.code === code);
  if (i >= 0) saved.favs.splice(i, 1); else saved.favs.push({ code, title });
  radio.favsChanged(); showFavs();
};
$('favs').onclick = $('history').onclick = (e) => {
  const b = button(e), rm = b?.dataset.remove, s = b?.dataset.code && songOf(b.dataset.code);
  if (rm) { saved.favs = saved.favs.filter((x) => x.code !== rm); radio.favsChanged(); showFavs(); } else if (s) radio.open(s);
};
let retune = 0;
const later = () => { clearTimeout(retune); retune = window.setTimeout(() => void radio.retune(), 250); };
$('channels').onclick = (e) => {
  const b = button(e);
  if (!b) return;
  const i = +b.dataset.ch!; saved.mute[i] = !saved.mute[i]; save(); showControls(); paint(); later();
};
$<HTMLInputElement>('tempo').oninput = (e) => { saved.tempo = +(e.target as HTMLInputElement).value; save(); showControls(); later(); };
$<HTMLInputElement>('volume').oninput = (e) => { saved.volume = +(e.target as HTMLInputElement).value; save(); showControls(); };
$<HTMLSelectElement>('sleep').onchange = (e) => { const v = (e.target as HTMLSelectElement).value; radio.sleepAt = v === 'off' ? 0 : Date.now() + +v * 60000; showSleep(); };
$('codeform').onsubmit = (e) => {
  e.preventDefault();
  const s = songOf($<HTMLInputElement>('code').value);
  if (s) radio.open(s); else note(`「曲調-5文字」の形で入れてください(例: ${makeCode('cafe', 12345)})。`);
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(radio.current.code); note('曲番号をコピーしました。'); }
  catch { const i = $<HTMLInputElement>('code'); i.value = radio.current.code; i.focus(); i.select(); note('自動でコピーできないため、番号を選択しました。'); }
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,button,select')) return;
  if (e.key === ' ') { e.preventDefault(); radio.toggle(); }
  if (e.key === 'ArrowRight') radio.next();
  if (e.key === 'ArrowLeft') radio.prev();
});
addEventListener('hashchange', () => { const s = songOf(location.hash.slice(1)); if (s && s.code !== radio.current.code) radio.open(s); });
setInterval(showSleep, 15000);

radio.onsong = showSong;
radio.onstate = showState;
radio.onerror = () => note('音を出せませんでした。もう一度再生を押してください。');
$('volume-box').hidden = !deck.canVolume;

// iPhoneのSafariで開いたときだけ、アプリとして追加する方法を案内する
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent), app = (navigator as { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches;
$('hint').hidden = !iphone || app || saved.hintClosed;
$('hint-x').onclick = () => { $('hint').hidden = true; saved.hintClosed = true; save(); };

showControls(); showSong();
void document.fonts?.ready.then(() => paint());
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => { /* 通信があれば動く */ });
Object.assign(window, { radio }); // 動作確認用
