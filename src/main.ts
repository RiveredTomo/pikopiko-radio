import { compose, makeCode, parseCode, SEEDS } from './composer';
import { Engine } from './engine';
import { drawScope, Scene } from './scene';
import { STYLES, styleById } from './styles';
import type { Regs, Song } from './types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ───────── 設定(このブラウザにだけ残す) ─────────
const KEY = 'pikopiko-radio';
const saved = { style: 'auto', volume: 70, tempo: 100, mute: [false, false, false, false] };
try {
  const o = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  if (o.style === 'auto' || styleById(o.style)) saved.style = o.style;
  if (o.volume >= 0 && o.volume <= 100) saved.volume = +o.volume;
  if (o.tempo >= 70 && o.tempo <= 130) saved.tempo = +o.tempo;
  if (Array.isArray(o.mute)) saved.mute = [0, 1, 2, 3].map((i) => !!o.mute[i]);
} catch { /* 保存できない環境では初期値で動く */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* 同上 */ } };

// ───────── 曲の順番 ─────────
const engine = new Engine();
const known = new Map<string, Song>();
let current: Song, upcoming: Song | null = null;
const past: Song[] = [];
let regs: Regs | null = null, regsAt = 0;

function songOf(code: string): Song | null {
  const c = parseCode(code);
  return c ? known.get(code) ?? compose(c.style, c.seed) : null;
}
function fresh(after?: string): Song {
  const ids = STYLES.map((s) => s.id).filter((s) => s !== after);
  const id = saved.style === 'auto' ? ids[Math.floor(Math.random() * ids.length)] : saved.style;
  let s = compose(id, Math.floor(Math.random() * SEEDS));
  // 同じ終わり方が2曲続かないようにする
  for (let i = 0; i < 6 && s.ending === current?.ending; i++) s = compose(id, Math.floor(Math.random() * SEEDS));
  return s;
}
/** 次に流す曲を先に作って演奏側へ渡しておく。画面が裏に回っていても途切れない */
function prepare() {
  upcoming = fresh(current.style);
  known.set(upcoming.code, upcoming);
  engine.post({ t: 'queue', song: upcoming });
}
function show(s: Song, remember = true) {
  if (current && remember && current.code !== s.code) { past.push(current); if (past.length > 30) past.shift(); }
  current = s; regs = null;
  known.clear(); known.set(s.code, s);
  render();
}
function switchTo(s: Song, remember = true) {
  show(s, remember);
  engine.post({ t: 'load', song: s });
  if (!engine.playing) void toggle(true);
}
engine.onmessage = (m) => {
  if (m.t === 'regs') { regs = m.r; regsAt = performance.now(); return; }
  if (m.code !== current.code) {
    if (upcoming?.code !== m.code) return; // 切り替え途中の古い知らせ
    show(upcoming);
  }
  prepare();
};

// ───────── 画面 ─────────
const scene = new Scene($<HTMLCanvasElement>('scene'), () => paint());
const NAMES = ['矩形波1', '矩形波2', '三角波', 'ノイズ'], PARTS = ['メロディ', '伴奏', 'ベース', 'ドラム'];
const COLORS = ['#fc7460', '#3cbcfc', '#58d854', '#f8d878'];

$('styles').innerHTML = [{ id: 'auto', name: 'おまかせ', genre: '毎曲かわる', bg: STYLES.slice(0, 5).map((s) => s.pal.sky[2]), dot: '#fcfcfc', g: '#181020' },
  ...STYLES.map((s) => ({ id: s.id, name: s.name, genre: s.genre, bg: s.pal.sky, dot: s.pal.lead, g: s.pal.ground }))]
  .map((s) => {
    const n = s.bg.length + 1, stops = [...s.bg, s.g].map((c, i) => `${c} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join();
    return `<button data-style="${s.id}" aria-pressed="false"><i style="background:linear-gradient(${s.id === 'auto' ? '90deg,' : ''}${stops});--dot:${s.dot}"></i><span>${s.name}<br><small>${s.genre}</small></span></button>`;
  }).join('');
$('channels').innerHTML = NAMES.map((n, i) => `<button data-ch="${i}" aria-pressed="false" aria-label="${n} ${PARTS[i]}を消音"><canvas width="120" height="36" aria-hidden="true"></canvas><span><em>${PARTS[i]}</em>${n}</span></button>`).join('');
const styleBtns = [...document.querySelectorAll<HTMLButtonElement>('#styles button')];
const chBtns = [...document.querySelectorAll<HTMLButtonElement>('#channels button')];
const scopes = chBtns.map((b) => b.querySelector('canvas')!);

const LABEL: Record<string, string> = { I: 'イントロ', O: '終わり' };
function render() {
  const st = styleById(current.style)!, root = document.documentElement.style;
  root.setProperty('--ground', st.pal.ground); root.setProperty('--edge', st.pal.edge);
  $('title').textContent = current.title;
  $('meta').textContent = `${st.genre} ／ ${current.keyName} ／ ${current.bpm} BPM`;
  $<HTMLInputElement>('code').value = current.code;
  note('この番号を入れると、いつでも同じ曲が鳴ります。');
  $('form').innerHTML = current.sections.map((s) => `<i style="flex:${s.bars}" title="${LABEL[s.key] ?? s.key}"><b style="width:0"></b></i>`).join('');
  $<HTMLButtonElement>('prev').disabled = !past.length;
  $('history').innerHTML = past.length
    ? past.slice(-5).reverse().map((s) => `<li><button data-code="${s.code}">${s.title}（${styleById(s.style)!.genre}）</button></li>`).join('')
    : '<li class="empty">流れた曲がここに並びます。</li>';
  scene.load(current, st);
  try { if (location.hash.slice(1) !== current.code) location.replace(`#${current.code}`); } catch { /* 埋め込み先によっては使えない */ }
  paint();
}
function note(s: string) { $('code-note').textContent = s; }

function controls() {
  styleBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === saved.style)));
  chBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(saved.mute[i])));
  scene.mute = saved.mute;
  for (const [id, v, p] of [['volume', saved.volume, saved.volume], ['tempo', saved.tempo, ((saved.tempo - 70) / 60) * 100]] as const) {
    const e = $<HTMLInputElement>(id);
    e.value = String(v); e.style.setProperty('--p', `${p}%`); $(`${id}-o`).textContent = `${v}%`;
  }
  engine.setVolume((saved.volume / 100) ** 1.6 * 1.4);
  engine.post({ t: 'tempo', v: saved.tempo / 100 });
  engine.post({ t: 'mute', v: [...saved.mute] });
}

let clock = 0, lastT = 0, raf = 0;
/** 一時停止後、鳥が地面に降りるまで描き続ける時刻 */
let landing = 0;
function paint() {
  if (!current) return;
  const rows = (60.0988 * saved.tempo) / 100 / (current.groove.reduce((a, b) => a + b, 0) / current.groove.length);
  let pos = 0;
  if (regs) {
    pos = regs.pos - engine.latency * rows;
    if (engine.playing) pos += Math.min(0.12, (performance.now() - regsAt) / 1000) * rows;
  }
  pos = Math.max(0, pos);
  scene.draw(pos, clock, engine.playing, regs);
  scopes.forEach((c, i) => drawScope(c, i, engine.playing ? regs : null, COLORS[i]));
  current.sections.forEach((s, i) => {
    const b = $('form').children[i]?.firstElementChild as HTMLElement | null;
    if (b) b.style.width = `${Math.max(0, Math.min(1, (pos - s.r) / (s.bars * current.bar))) * 100}%`;
  });
}
function loop(t: number) {
  clock += Math.min(0.1, (t - (lastT || t)) / 1000); lastT = t;
  paint();
  raf = engine.playing || t < landing ? requestAnimationFrame(loop) : 0;
}

let sent = false;
async function toggle(on = !engine.playing) {
  $('play').classList.toggle('on', on);
  $('play').setAttribute('aria-label', on ? '一時停止' : '再生');
  if (!on) { engine.pause(); landing = performance.now() + 1200; if (!raf) raf = requestAnimationFrame(loop); return; }
  if (!sent) { sent = true; engine.post({ t: 'load', song: current }); }
  const p = engine.play();
  lastT = 0; if (!raf) raf = requestAnimationFrame(loop);
  try { await p; } catch { note('音を出せませんでした。もう一度再生を押してください。'); void toggle(false); }
}
const skip = () => { sent = true; switchTo(upcoming ?? fresh(current.style)); };
const back = () => { const s = past.pop(); if (s) { sent = true; switchTo(s, false); } };

$('play').onclick = () => void toggle();
$('next').onclick = skip;
$('prev').onclick = back;
$('styles').onclick = (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  saved.style = b.dataset.style!; save(); controls();
  sent = true; switchTo(fresh(current.style));
};
$('channels').onclick = (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b) return;
  const i = +b.dataset.ch!; saved.mute[i] = !saved.mute[i]; save(); controls(); paint();
};
for (const id of ['volume', 'tempo'] as const) $<HTMLInputElement>(id).oninput = (e) => { saved[id] = +(e.target as HTMLInputElement).value; save(); controls(); };
$('history').onclick = (e) => {
  const c = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.code, s = c && past.find((x) => x.code === c);
  if (s) { sent = true; switchTo(s); }
};
$('codeform').onsubmit = (e) => {
  e.preventDefault();
  const code = $<HTMLInputElement>('code').value.trim().toLowerCase(), s = songOf(code);
  if (!s) { note(`「曲調-5文字」の形で入れてください(例: ${makeCode('cafe', 12345)})。`); return; }
  sent = true; switchTo(s);
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(current.code); note('曲番号をコピーしました。'); }
  catch { const i = $<HTMLInputElement>('code'); i.value = current.code; i.focus(); i.select(); note('自動でコピーできないため、番号を選択しました。'); }
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,button')) return;
  if (e.key === ' ') { e.preventDefault(); void toggle(); }
  if (e.key === 'ArrowRight') skip();
  if (e.key === 'ArrowLeft') back();
});
addEventListener('hashchange', () => {
  const s = songOf(location.hash.slice(1));
  if (s && s.code !== current.code) { sent = true; switchTo(s); }
});

controls();
show(songOf(location.hash.slice(1)) ?? fresh());
document.fonts?.ready.then(() => paint());
// 動作確認用
Object.assign(window, { pikopiko: { engine, get song() { return current; }, get pos() { return regs?.pos ?? 0; } } });
