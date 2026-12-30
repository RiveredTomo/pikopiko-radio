import { DOR, MAJ, MIN, MIX, PHR, PMAJ, PMIN } from './scales';
import { MORE } from './styles2';

/**
 * 曲調の定義。
 *  - コード進行: 主音を I とするローマ数字。| で小節を区切る
 *  - リズム    : x=発音 -=のばす .=休み。1文字が1行(16分音符)
 *  - ベース    : r=根音 f=5度 t=3度 s=7度(なければオクターブ) o=オクターブ上 a=次の和音への経過音
 *  - アルペジオ: 数字=和音構成音を下から数えた番号
 */
export interface Variant {
  mode: string; scale: number[]; mel: number[]; A: string[]; B: string[]; C: string[];
  /** 曲を閉じる和音 [手前, 着地]。省略時は endings.ts が選ぶ */ end?: [string, string];
  /** 言いさして終わるときの、解決しない和音 */ open?: string;
}
/** 終わり方の種類。中身は endings.ts */
export type Ending = 'long' | 'hit' | 'run' | 'fade' | 'knock' | 'strip' | 'ask' | 'winddown' | 'taiko' | 'drums' | 'tag' | 'trill';
type Parts = { A: string[]; B: string[]; C: string[] };
export interface Palette {
  sky: string[]; far: string; ground: string; edge: string; lead: string; sub: string; plant: string; orb: string;
  /** 小鳥の色。省略時は黄色 */ chick?: string;
}
export interface Style {
  id: string; name: string; genre: string;
  keys: number[]; grooves: number[][]; bar: 16 | 12;
  /** 1拍の行数(BPMの表示用)。省略時は4 */ beat?: number;
  range: [number, number];
  variants: Variant[];
  rhythm: Parts; cad: string[];
  bass: Parts; drums: Parts & { I: string[] }; fills: string[];
  comp: string[]; arp: string[];
  /** 対旋律の役割。セクションの登場回ごとに順に使う */
  p2: { A: string[][]; B: string[][]; C: string[][] };
  lead: string[]; lead2: string[]; arpI: string[]; compI: string[]; harmI: string;
  vol: { lead: number; arp: number; comp: number; harm: number; echo: number; drum: number };
  /** 確率: しゃくり / 装飾 / 転調 / 弱起 */
  slide: number; orn: number; mod: number; pickup: number;
  /** 発音の長さの割合 */ gate: number;
  triKick: boolean;
  /** 和音を根音と5度だけで鳴らす(パワーコード) */ power?: boolean;
  /** 締めの一打に使うドラム */ crash?: string;
  forms: string[];
  /** 終わり方の候補。重ねて書くと出やすくなる */ ends: Ending[];
  pal: Palette; fx?: 'rain' | 'petals' | 'stars' | 'city' | 'notes' | 'confetti';
  /** ドラムの音ごとに生える植物の差し替え */ plants?: Record<string, string>;
  orb: 'sun' | 'moon' | 'none';
  titles: [string[], string[]];
}

export const STYLES: Style[] = [
  {
    id: 'morning', name: '朝の散歩', genre: 'ポップ',
    keys: [0, 2, 5, 7, 9], grooves: [[7], [7, 6], [6]], bar: 16, range: [67, 88],
    variants: [
      {
        mode: 'major', scale: MAJ, mel: MAJ,
        A: ['I | V | vi | iii | IV | I | IV | V', 'I | IV | V | I | vi | ii | V | V', 'I | vi | IV | V | I | vi | ii V | I', 'I | iii | IV | V | iii vi | ii | IV | V'],
        B: ['IV | V | iii | vi | ii | V | I | I7', 'IV | V | I | vi | IV | V | I | I', 'IV | iv | iii | VI7 | ii | V | I | V', 'vi | IV | I | V | vi | IV | V | V'],
        C: ['vi | iii | IV | I | vi | iii | IV | V', 'bVI | bVII | I | I | bVI | bVII | V | V', 'ii | iii | IV | V | ii | iii | IV | V'],
      },
      {
        mode: 'major', scale: MAJ, mel: PMAJ,
        A: ['I | IV | I | V | I | IV | V | I', 'I | V | IV | IV | I | V | IV | V', 'I | iii | vi | IV | I | iii | IV | V'],
        B: ['vi | V | IV | I | vi | V | IV | V', 'IV | V | vi | I | IV | V | I | I', 'IV | I | ii | vi | IV | I | V | V'],
        C: ['ii | V | iii | vi | ii | V | IV | V', 'IV | iii | ii | I | IV | iii | ii | V'],
      },
    ],
    rhythm: {
      A: ['x---x-x-x---x---', 'x-x-x---x-x-x---', 'x--x--x-x---x---', 'x---x---x-x-x-x-', 'x-x-x-x-x---..x-', '..x-x-x-x---x---'],
      B: ['x-----x-x---x---', 'x---x---x-----x-', 'x--x----x--x----', 'x-------x---x-x-', 'x-----x-------x-'],
      C: ['x-------x-------', 'x-----x-x-------', 'x---------x-x---'],
    },
    cad: ['x---x---x-------', 'x-x-x---x-------', 'x---x-----......', 'x-----x-x-------'],
    bass: {
      A: ['r-----r-f---f-a-', 'r---f---r---f---', 'r--r--r-f--f--f-', 'r---o---r---o-a-'],
      B: ['r-r-r-r-r-r-r-a-', 'r-o-r-o-r-o-r-o-', 'r--r--o-r--r--a-'],
      C: ['r-------f-------', 'r-----f-r-------'],
    },
    drums: {
      I: ['h...h...h...h...', 'q.q.q.q.q.q.q.q.'],
      A: ['k.h.s.h.k.k.s.h.', 'k.h.s.hkh.k.s.h.', 'k.hhs.h.k.hhs.h.'],
      B: ['k.h.s.k.k.k.s.h.', 'k.o.s.o.k.o.s.o.', 'k.hks.h.khk.s.hh'],
      C: ['h...s...h...s...', 'k...h...s...h...'],
    },
    fills: ['k.h.s.h.k.s.s.ss', 'k.h.s.h.sst.ttt.', 'k.h.s.h.s..s..s.', 'k.h.s.s.sgsgssss'],
    comp: ['..x-..x-..x-..x-', 'x--x--x---x-x---', 'x-..x-..x-..x-x-'],
    arp: ['0121012101210121', '0.1.2.1.0.1.2.1.', '0123012301230123', '0212021202120212'],
    p2: { A: [['comp', 'harm', 'arp', 'harm'], ['arp', 'echo', 'harm', 'arp']], B: [['harm', 'arp', 'harm'], ['arp', 'harm', 'harm']], C: [['counter', 'swap'], ['arp', 'counter']] },
    lead: ['lead50', 'lead25', 'sweep'], lead2: ['lead25', 'brass', 'sweep'], arpI: ['pluck', 'pluck12'], compI: ['stab', 'comp'], harmI: 'lead25',
    vol: { lead: 12, arp: 6, comp: 6, harm: 7, echo: 5, drum: 10 },
    slide: 0.12, orn: 0.3, mod: 0.35, pickup: 0.5, gate: 0.9, triKick: true,
    forms: ['IAABACBBO', 'IABABCB+O', 'IAABCABB+O', 'IABACABBO'],
    ends: ['hit', 'hit', 'run', 'fade', 'knock', 'strip', 'long'],
    pal: { sky: ['#3cbcfc', '#7cd0fc', '#a4e4fc', '#fce0a8'], far: '#8ce08c', ground: '#004c10', edge: '#58d854', lead: '#d80038', sub: '#fcfcfc', plant: '#f8b800', orb: '#fcfcfc' },
    orb: 'sun',
    titles: [['角のパン屋と', '白い靴で', 'はじめての', '七時半の', '坂道と', '洗いたての', '遠まわりの', '口ぶえと'], ['まがりかど', 'バスどおり', 'シャツ', 'ベンチ', '川ぞい', 'クロワッサン', '日なた', 'いぬ']],
  },
  {
    id: 'drive', name: '夜のドライブ', genre: 'シティポップ',
    keys: [9, 11, 0, 2, 4], grooves: [[8], [8, 7], [7]], bar: 16, range: [65, 86],
    variants: [
      {
        mode: 'minor', scale: MIN, mel: MIN,
        A: ['i | bVI | bIII | bVII | i | bVI | iv | V7', 'i | i | bVII | bVII | bVI | bVI | iv | V7', 'i | v | bVI | bIII | iv | i | bVI | V7'],
        B: ['bVI | bVII | v | i | bVI | bVII | i | i', 'iv | bVII | bIII | bVI | iv | V7 | i | i', 'bVI | bVII | i | bIII | bVI | bVII | V7 | V7'],
        C: ['iv | v | bVI | bVII | iv | v | bVI | V7', 'bIII | bVII | iv | bVI | bIII | bVII | iv | V7'],
      },
      {
        mode: 'major', scale: MAJ, mel: MAJ,
        A: ['IVmaj7 | III7 | vi7 | v7 I7 | IVmaj7 | III7 | vi7 | vi7', 'IVmaj7 | iii7 | ii7 | Imaj7 | IVmaj7 | iii7 | ii7 | V7'],
        B: ['ii7 | V7 | iii7 | vi7 | ii7 | V7 | Imaj7 | I7', 'IVmaj7 | V7 | iii7 | vi7 | IVmaj7 | V7 | Imaj7 | Imaj7'],
        C: ['vi7 | iii7 | IVmaj7 | Imaj7 | vi7 | iii7 | IVmaj7 | V7', 'bVImaj7 | bVII | Imaj7 | Imaj7 | bVImaj7 | bVII | V7 | V7'],
      },
    ],
    rhythm: {
      A: ['x-----x-----x---', 'x--x--x-------x-', '..x-x-x---x-x---', 'x-----x-x-x-----', '..x-x---x--x----'],
      B: ['x--x--x--x--x---', 'x---x---x--x--x-', 'x-------x--x--x-', 'x--x----x-x-x---'],
      C: ['x---------------', 'x-------x-------', 'x-----x---------'],
    },
    cad: ['x--x--x---------', 'x-----x---------', 'x---x-----......'],
    bass: {
      A: ['r-o-r-o-r-o-r-o-', 'r-r-r-r-r-r-r-r-', 'r--r--o-..r-o-a-'],
      B: ['r-rro-r-r-rro-a-', 'r-r-o-r-r-r-o-r-', 'r--r--r-o--o--a-'],
      C: ['r---------------', 'r-------r-----a-'],
    },
    drums: {
      I: ['h.h.h.h.h.h.h.h.', 'k.......k.......'],
      A: ['k.h.s.h.k.h.s.h.', 'k.hhs.hhk.hhs.hh', 'k.h.s.hk..k.s.h.'],
      B: ['k.h.s.k.h.k.s.o.', 'k.o.s.o.k.o.s.o.', 'k.hhs.hkhhk.s.hh'],
      C: ['k.......s.......', 'h.h.s.h.h.h.s.h.'],
    },
    fills: ['k.h.s.h.t.t.t.tt', 'k.h.s.h.s.s.ssss', 'k.h.s.h.....s.s.'],
    comp: ['x--x--x---x--x--', '..x-..x-..x-..x-', 'x-----x-..x-----'],
    arp: ['0123212301232123', '0212031202120312', '0120120120120121', '3210321032103210'],
    p2: { A: [['arp', 'arp', 'echo'], ['arp', 'echo', 'harm']], B: [['harm', 'arp', 'harm'], ['arp', 'harm']], C: [['arp', 'swap'], ['counter', 'arp']] },
    lead: ['lead25', 'sing', 'sweep'], lead2: ['brass', 'lead50', 'sing'], arpI: ['pluck12', 'pluck'], compI: ['stab', 'comp'], harmI: 'lead12',
    vol: { lead: 12, arp: 6, comp: 6, harm: 7, echo: 5, drum: 10 },
    slide: 0.3, orn: 0.2, mod: 0.3, pickup: 0.4, gate: 0.95, triKick: true,
    forms: ['IAABACBO', 'IABACBB+O', 'IAABCBBO'],
    ends: ['fade', 'fade', 'hit', 'strip', 'ask', 'long'],
    pal: { sky: ['#000814', '#002038', '#004058', '#007878'], far: '#001820', ground: '#001c2c', edge: '#3cbcfc', lead: '#f87858', sub: '#a4e4fc', plant: '#f8d878', orb: '#fce0a8' },
    fx: 'city', orb: 'moon',
    titles: [['湾岸の', '二時の', '助手席の', '赤信号と', '高架下の', 'ラジオと', '窓をあけて', '帰らない'], ['テールランプ', 'ハイウェイ', 'インターチェンジ', 'ネオン', '自販機', 'サービスエリア', 'ミラー', '遠い灯り']],
  },
  {
    id: 'rain', name: '雨の日', genre: 'アンビエント',
    keys: [0, 2, 3, 5, 7, 10], grooves: [[10], [11], [9]], bar: 16, range: [67, 86],
    variants: [
      {
        mode: 'major', scale: MAJ, mel: PMAJ,
        A: ['Imaj7 | iii7 | IVmaj7 | IVmaj7 | Imaj7 | iii7 | IVmaj7 | V', 'IVmaj7 | Imaj7 | IVmaj7 | Imaj7 | ii7 | iii7 | IVmaj7 | IVmaj7'],
        B: ['vi7 | iii7 | IVmaj7 | Imaj7 | vi7 | iii7 | IVmaj7 | V', 'IVmaj7 | iv | Imaj7 | vi7 | IVmaj7 | iv | Imaj7 | Imaj7'],
        C: ['ii7 | ii7 | vi7 | vi7 | IVmaj7 | IVmaj7 | V | V', 'bVImaj7 | bVImaj7 | Imaj7 | Imaj7 | bVImaj7 | bVImaj7 | V | V'],
      },
      {
        mode: 'dorian', scale: DOR, mel: DOR,
        A: ['i7 | IV | i7 | IV | bIII | bVII | i7 | i7', 'i7 | v7 | i7 | v7 | bVII | IV | i7 | i7'],
        B: ['bIII | IV | i7 | bVII | bIII | IV | i7 | i7', 'bVII | IV | bVII | IV | v7 | v7 | i7 | i7'],
        C: ['v7 | v7 | IV | IV | bIII | bIII | bVII | bVII'],
      },
    ],
    rhythm: {
      A: ['x-------x---x---', 'x-----------x---', '....x---x-------', 'x---x-------....', 'x-----x-x-------'],
      B: ['x-------x-------', 'x---x---x-------', '....x-------x---', 'x-----x-----x---'],
      C: ['x---------------', '........x-------', 'x-------........'],
    },
    cad: ['x---------------', 'x-------....----', 'x---x-----------'],
    bass: { A: ['r---------------', 'r-------f-------'], B: ['r-------f-----a-', 'r-------o-------'], C: ['r---------------'] },
    drums: {
      I: ['................'],
      A: ['d...q.....d.q...', '....q..d....q...', 'q...q...q...q...'],
      B: ['K...q...g...q...', 'K.......g...q.q.', 'q..dq...q..dq...'],
      C: ['..d.....d.....d.', '................'],
    },
    fills: [],
    comp: ['x-------x-------'],
    arp: ['0.1.2.3.4.3.2.1.', '0.2.1.3.2.4.3.1.', '0.1.2.4.3.2.1.2.', '0...2...3...1...'],
    p2: { A: [['arp', 'arp', 'arp']], B: [['arp', 'counter', 'arp'], ['echo', 'arp']], C: [['arp', 'arp'], ['echo', 'swap']] },
    lead: ['flute', 'bell', 'sing'], lead2: ['bell', 'flute'], arpI: ['bell'], compI: ['pad'], harmI: 'pad',
    vol: { lead: 11, arp: 6, comp: 5, harm: 5, echo: 5, drum: 6 },
    slide: 0.12, orn: 0.12, mod: 0, pickup: 0.2, gate: 1, triKick: false,
    forms: ['IAABAO', 'IABCAO', 'IABAO'],
    ends: ['strip', 'strip', 'winddown', 'ask', 'fade', 'long'],
    pal: { sky: ['#3c5078', '#5870a0', '#8098c0', '#b0c0d8'], far: '#486088', ground: '#142850', edge: '#6888fc', lead: '#fcfcfc', sub: '#b8d8fc', plant: '#6888fc', orb: '#ffffff' },
    fx: 'rain', orb: 'none',
    titles: [['窓ぎわの', '午後三時の', '傘のない', '読みかけの', '止まない', '屋根うらの', '湯気と', '青い'], ['しずく', '本', 'みずたまり', 'あまおと', 'レコード', '紫陽花', '毛布', '待ちあわせ']],
  },
  {
    id: 'cafe', name: '喫茶店', genre: 'ボサノバ',
    keys: [0, 2, 5, 7, 10], grooves: [[7], [7, 6], [6]], bar: 16, range: [65, 85],
    variants: [
      {
        mode: 'major', scale: MAJ, mel: MAJ,
        A: ['Imaj7 | Imaj7 | II7 | II7 | ii7 | V7 | Imaj7 | bII7', 'Imaj7 | VI7 | ii7 | V7 | iii7 | VI7 | ii7 | V7', 'Imaj7 | bIIIo | ii7 | V7 | Imaj7 | bIIIo | ii7 | V7'],
        B: ['IVmaj7 | iv6 | iii7 | VI7 | ii7 | V7 | Imaj7 | I7', 'IVmaj7 | IVmaj7 | bVII7 | bVII7 | iii7 | VI7 | ii7 | V7'],
        C: ['vi7 | II7 | vi7 | II7 | ii7 | iii7 | IVmaj7 | V7'],
      },
      {
        mode: 'minor', scale: MIN, mel: MIN,
        A: ['i7 | i7 | iv7 | iv7 | iiø | V7 | i7 | V7', 'i7 | bVII7 | bVImaj7 | V7 | i7 | bVII7 | bVImaj7 | V7'],
        B: ['iv7 | bVII7 | bIIImaj7 | bVImaj7 | iiø | V7 | i7 | i7', 'bIIImaj7 | bIIImaj7 | iiø | V7 | bIIImaj7 | bVI7 | iiø | V7'],
        C: ['bVImaj7 | V7 | i7 | i7 | bVImaj7 | V7 | i7 | V7'],
      },
    ],
    rhythm: {
      A: ['x-----x---x---x-', 'x---x-----x---x-', '..x---x---x-----', 'x---x---x-----x-', '..x-x-x-----x---'],
      B: ['x---x---x---x---', 'x-----x-----x---', '..x---x---x---x-', 'x-x-x-----x-----'],
      C: ['x-----------x---', 'x-----x---------', '....x-----x-----'],
    },
    cad: ['x-----x---------', 'x---x-----------', 'x-----......----'],
    bass: { A: ['r-----f-f-----r-', 'r-----r-f-----f-', 'r-----f-r-----f-'], B: ['r-----f-f-----a-', 'r-----r-f---a---'], C: ['r-------f-------', 'r-----f-f-----r-'] },
    drums: {
      I: ['q.q.q.q.q.q.q.q.', 'r.....r.....r...'],
      A: ['r.q.q.r.q.q.r.q.', 'r.qqq.r.q.q.r.q.', 'q.q.r.q.q.r.q.q.'],
      B: ['r.q.q.r.q.r.q.q.', 'r.q.r.q.q.r.q.r.', 'K.q.r.K.K.r.q.K.'],
      C: ['q...q...q...q...', 'r.....r.....r...'],
    },
    fills: ['r.q.q.r.w.w.w.w.', 'r.q.q.r.q.w.ww..', 'r.q.r.q.r.r.r.r.'],
    comp: ['x--x--x---x--x--', 'x-----x-----x---', 'x--x----x---x---', '..x---x---x-x---'],
    arp: ['0.2.1.3.0.2.1.3.', '0.1.2.3.2.1.2.1.'],
    p2: { A: [['comp', 'comp', 'harm', 'comp'], ['comp', 'counter', 'comp']], B: [['comp', 'harm'], ['counter', 'comp', 'harm']], C: [['comp', 'swap'], ['arp', 'comp']] },
    lead: ['flute', 'lead50', 'sing'], lead2: ['sing', 'lead25', 'flute'], arpI: ['pluck'], compI: ['comp', 'stab'], harmI: 'flute',
    vol: { lead: 12, arp: 6, comp: 6, harm: 7, echo: 5, drum: 9 },
    slide: 0.25, orn: 0.2, mod: 0.1, pickup: 0.4, gate: 0.9, triKick: false,
    forms: ['IAABAO', 'IABABCAO', 'IAABCABO'],
    ends: ['tag', 'tag', 'ask', 'hit', 'knock', 'fade', 'long'],
    pal: { sky: ['#f87858', '#f89858', '#fcbc68', '#fce0a8'], far: '#e07048', ground: '#004858', edge: '#00a8a8', lead: '#880020', sub: '#fcfcfc', plant: '#00b878', orb: '#fcf0c8' },
    orb: 'sun',
    titles: [['ミルク多めの', '奥の席の', 'つめたい', '待ちぼうけの', '二杯めの', '籐椅子と', '夏のおわりの', '角ざとうと'], ['コーヒー', 'レモン水', '長話', 'スプーン', '新聞', '扇風機', 'プリン', '午後']],
  },
  {
    id: 'engawa', name: '縁側', genre: '和風',
    keys: [2, 4, 7, 9], grooves: [[8], [9], [7]], bar: 16, range: [66, 87],
    variants: [
      {
        mode: '都節', scale: PHR, mel: [0, 1, 5, 7, 8],
        A: ['i5 | i5 | bII | i5 | iv | iv | bII | i5', 'i5 | bvii | i5 | bII | iv | bII | i5 | i5'],
        B: ['iv | iv | i5 | i5 | bII | bII | v5 | i5', 'bVI | bII | iv | i5 | bVI | bII | v5 | i5'],
        C: ['i5 | i5 | i5 | i5 | bII | bII | i5 | i5'],
      },
      {
        mode: '民謡', scale: DOR, mel: PMIN,
        A: ['i5 | bVII | i5 | v5 | iv | bVII | v5 | i5', 'i5 | i5 | bVII | bVII | iv | v5 | i5 | i5'],
        B: ['bIII | bVII | iv | i5 | bIII | bVII | v5 | i5', 'iv | iv | bVII | bIII | iv | v5 | i5 | i5'],
        C: ['bVII | bVII | i5 | i5 | bVII | bVII | v5 | v5'],
      },
      {
        mode: '琉球', scale: MAJ, mel: [0, 4, 5, 7, 11],
        A: ['I | IV | I | V | IV | I | V | I', 'I | I | IV | I | V | V | IV | I'],
        B: ['IV | V | I | I | IV | V | I | I', 'iii | IV | iii | IV | V | V | I | I'],
        C: ['I | I | IV | IV | I | I | V | V'],
      },
    ],
    rhythm: {
      A: ['x---x-x-x-------', 'x-----x-x---x---', 'x---x---x-x-x---', 'x-x-x---x-------', '..x-x-x-x---x---'],
      B: ['x-------x---x---', 'x---x-x-x---x-x-', 'x-----x-x-------', 'x-x-x-x-x-------'],
      C: ['x---------------', 'x-------x-------', '....x-x-x-------'],
    },
    cad: ['x---x---x-------', 'x-------........', 'x-x-x-----------'],
    bass: { A: ['r-------f-------', 'r-----r-o-------', 'r---....r---f---'], B: ['r---f---o---f---', 'r-----f-r-----f-'], C: ['r---------------'] },
    drums: {
      I: ['T...............', 'T.......T.T.....'],
      A: ['T.......w...w...', 'T.....T.w.......', 'T...w...T.T.w...'],
      B: ['T..TT...T.T.w...', 'T...T.w.T...T.w.', 'T.w.T.T.w.w.T...'],
      C: ['T...............', '........T.......'],
    },
    fills: ['T.......T.T.TTTT', 'T...T...T.T.T.T.', 'T.....T.w.w.wwww'],
    comp: ['x-------x-------', 'x---....x-x-....'],
    arp: ['0.1.2.1.0.1.2.1.', '0...1...2...1...', '0.2.1.2.0.2.1.2.'],
    p2: { A: [['echo', 'arp', 'harm'], ['arp', 'echo', 'counter']], B: [['harm', 'arp'], ['arp', 'counter']], C: [['swap', 'echo'], ['arp', 'swap']] },
    lead: ['koto', 'shaku'], lead2: ['shaku', 'koto'], arpI: ['koto'], compI: ['pluck'], harmI: 'koto',
    vol: { lead: 13, arp: 7, comp: 6, harm: 7, echo: 6, drum: 10 },
    slide: 0.3, orn: 0.45, mod: 0, pickup: 0.3, gate: 1, triKick: true,
    forms: ['IAABAO', 'IAABCAO', 'IABACBO'],
    ends: ['taiko', 'taiko', 'strip', 'winddown', 'ask', 'long'],
    pal: { sky: ['#f8a4c0', '#f8b8c8', '#f8ccc8', '#fce0c0'], far: '#d87898', ground: '#680020', edge: '#d83060', lead: '#980030', sub: '#fcfcfc', plant: '#f8b8d0', orb: '#fcfcfc' },
    fx: 'petals', orb: 'moon',
    titles: [['風鈴と', '花ちる', '障子ごしの', '打ち水の', '鯉のいる', 'すだれと', '夕すずみの', 'ほうじ茶と'], ['庭', '春', '影', '石だたみ', '渡り廊下', '猫', '月', 'うたたね']],
  },
  {
    id: 'dance', name: 'ダンスフロア', genre: 'ダンス',
    keys: [9, 11, 0, 2, 4, 5], grooves: [[7], [7, 6], [6]], bar: 16, range: [67, 88],
    variants: [
      {
        mode: 'minor', scale: MIN, mel: MIN,
        A: ['i | i | bVI | bVI | bIII | bIII | bVII | bVII', 'i | bVI | bIII | bVII | i | bVI | bIII | bVII', 'i | i | i | i | bVI | bVI | bVII | bVII'],
        B: ['bVI | bVII | i | i | bVI | bVII | bIII | V7', 'iv | bVI | i | bVII | iv | bVI | V7 | V7', 'bVI | bVII | i | bIII | bVI | bVII | i | i'],
        C: ['bVI | bVI | bVII | bVII | iv | iv | V7 | V7', 'i | i | i | i | i | i | V7 | V7'],
      },
      {
        mode: 'minor', scale: MIN, mel: PMIN,
        A: ['i | i | bVII | bVII | iv | iv | bVII | bVII', 'i | bVII | iv | bVI | i | bVII | iv | bVI'],
        B: ['bVI | bIII | bVII | i | bVI | bIII | bVII | bVII', 'bIII | bVII | i | bVI | bIII | bVII | bVI | bVII'],
        C: ['iv | iv | i | i | iv | iv | v | v'],
      },
    ],
    rhythm: {
      A: ['x-x---x-x---x-x-', 'x--x--x---x-x---', 'x-xx-xx-x-x-x---', '..x-..x-x-x-..x-', 'x--x--x--x--x-x-'],
      B: ['x-----x-----x---', 'x--x--x-x-------', 'x---x---x--x--x-', 'x-------x--x--x-'],
      C: ['x---------------', 'x-------x-------', 'x-----x-----x---'],
    },
    cad: ['x--x--x---------', 'x---x---x-------', 'x-x---x---......'],
    bass: {
      A: ['..r-..r-..r-..r-', 'r.rr.rrr.rrr.rrr', '..r-..o-..r-..o-'],
      B: ['r-o-r-o-r-o-r-o-', '..rr..rr..rr..rr', '..r-..r-..r-..oo'],
      C: ['r---------------', 'r-------r-------'],
    },
    drums: {
      I: ['k...k...k...k...', 'k.h.k.h.k.h.k.h.'],
      A: ['k.o.k.o.k.o.k.o.', 'k.h.c.h.k.h.c.h.', 'k.o.c.o.k.o.c.oh'],
      B: ['k.o.c.o.k.o.c.o.', 'khohchohkhohchoh', 'k.o.c.ohk.oqc.o.'],
      C: ['c...c...c...c...', 'h.h.h.h.h.h.h.h.'],
    },
    fills: ['k.o.c.o.ssssssss', 'k.o.c.o.k.s.s.ss', 'k...k...k.k.kkkk'],
    comp: ['..x-..x-..x-..x-', 'x--x--x--x--x-x-', 'x-x---x-..x---x-'],
    arp: ['0123012301230123', '0201020102010201', '0130130130130123', '0212321202123212'],
    p2: { A: [['comp', 'arp', 'harm'], ['arp', 'comp', 'echo']], B: [['arp', 'harm', 'comp'], ['comp', 'harm']], C: [['arp', 'arp'], ['comp', 'swap']] },
    lead: ['sweep', 'lead25', 'lead12'], lead2: ['brass', 'lead50', 'lead25'], arpI: ['pluck12', 'pluck'], compI: ['stab'], harmI: 'lead12',
    vol: { lead: 11, arp: 6, comp: 7, harm: 7, echo: 5, drum: 11 },
    slide: 0.12, orn: 0.1, mod: 0.35, pickup: 0.3, gate: 0.8, triKick: true,
    forms: ['IABACBBO', 'IAABCBB+O', 'IABCABB+O'],
    ends: ['drums', 'drums', 'hit', 'run', 'fade', 'ask'],
    pal: { sky: ['#000000', '#100010', '#280028', '#480048'], far: '#200020', ground: '#680060', edge: '#f838d8', lead: '#b8f818', sub: '#00e8d8', plant: '#fcfcfc', orb: '#fcfcfc' },
    fx: 'stars', orb: 'none',
    titles: [['ミラーボールと', '終電まえの', '四つ打ちの', '名もない', 'はだしの', 'ひかる', '踊れない', '金曜の'], ['ステップ', 'シャッター', 'ロッカー', '床', 'サイダー', '影ぼうし', 'フライヤー', '天井']],
  },
  {
    id: 'waltz', name: '回転木馬', genre: 'ワルツ',
    keys: [0, 2, 5, 7, 9], grooves: [[5], [6, 5], [6]], bar: 12, range: [67, 88],
    variants: [
      {
        mode: 'major', scale: MAJ, mel: MAJ,
        A: ['I | I | V7 | V7 | V7 | V7 | I | I', 'I | vi | ii | V7 | iii | VI7 | ii V7 | I', 'I | V | vi | iii | IV | I | II7 | V7'],
        B: ['IV | IV | I | I | V7 | V7 | I | I7', 'vi | vi | iii | iii | IV | IV | V7 | V7', 'IV | iv | I | VI7 | ii | V7 | I | I'],
        C: ['bVI | bVI | I | I | bVI | bVI | V7 | V7', 'ii | V7 | I | vi | ii | V7 | I | I'],
      },
      {
        mode: 'minor', scale: MIN, mel: MIN,
        A: ['i | i | iv | iv | V7 | V7 | i | V7', 'i | V7 | i | bVII | bIII | iv | V7 | i', 'i | bVII | bVI | V7 | i | bVII | bVI V7 | i'],
        B: ['bIII | bVII | bIII | bVII | iv | i | V7 | V7', 'bVI | bIII | bVII | i | bVI | bIII | V7 | V7'],
        C: ['I | I | V7 | V7 | V7 | V7 | I | V7', 'iv | iv | i | i | iiø | V7 | i | i'],
      },
    ],
    rhythm: {
      A: ['x---x---x---', 'x-------x---', 'x---x-x-x---', 'x-x-x---x---', 'x-----x-x---', 'x-x-x-x-x-x-'],
      B: ['x-------x---', 'x-----------', 'x---x---x---', 'x-----x-x---'],
      C: ['x-----------', 'x-------x---', 'x-x-x-x-x-x-'],
    },
    cad: ['x-----------', 'x---x---....', 'x-------....'],
    bass: { A: ['r---........', 'r-----------'], B: ['r---........', 'r-------f---', 'r---t---f---'], C: ['r-----------', 'r---f---o---'] },
    drums: {
      I: ['............'],
      A: ['K...h...h...', 'K...q...q...', 'K...w...w...'],
      B: ['K...h...h.h.', 'K...g...g...', 'K.q.h.q.h.q.'],
      C: ['q...q...q...', '............'],
    },
    fills: ['K...h.h.hhhh', 'K...g.g.g.g.'],
    comp: ['....x--.x--.', '....x-..x-..'],
    arp: ['0.1.2.3.2.1.', '0.2.1.2.1.2.', '012321012321'],
    p2: { A: [['comp', 'comp', 'harm', 'comp'], ['comp', 'arp', 'comp']], B: [['comp', 'harm', 'arp'], ['arp', 'comp']], C: [['swap', 'arp'], ['arp', 'comp']] },
    lead: ['bell', 'flute', 'lead50'], lead2: ['flute', 'lead25', 'bell'], arpI: ['bell', 'pluck'], compI: ['stab', 'comp'], harmI: 'flute',
    vol: { lead: 13, arp: 6, comp: 7, harm: 7, echo: 5, drum: 8 },
    slide: 0.12, orn: 0.3, mod: 0.35, pickup: 0.3, gate: 0.95, triKick: false,
    forms: ['IAABBAACCAAB+O', 'IAABAACCBBAAO', 'IAABBCCAAB+B+O'],
    ends: ['winddown', 'winddown', 'hit', 'run', 'knock', 'strip', 'long'],
    pal: { sky: ['#6858d8', '#8878e8', '#b0a0f0', '#e0c0f0'], far: '#7060c0', ground: '#301878', edge: '#9878f8', lead: '#fcfcfc', sub: '#fce0a8', plant: '#f878b8', orb: '#fcf0c8' },
    fx: 'stars', orb: 'moon',
    titles: [['オルゴールと', '白馬と', '切符のいらない', '夕ぐれの', '日曜の', 'ふたりのりの', '迷子の', 'わたあめと'], ['まわり道', 'ゆうえんち', 'シャンデリア', 'リボン', '観覧車', '馬車', '靴音', '記念写真']],
  },
  {
    id: 'classic', name: '音楽室', genre: 'バロック',
    keys: [0, 2, 4, 5, 7, 9], grooves: [[7], [8], [6]], bar: 16, range: [67, 88],
    variants: [
      {
        mode: 'minor', scale: MIN, mel: MIN,
        A: ['i | iv | bVII | bIII | bVI | iiø | V7 | i', 'i | V7 | i | bVII | bIII | iv | V7 | i', 'i | iv | V7 | i | bVI | iv | V7 | V7'],
        B: ['bIII | bVII | i | v | bVI | bIII | iv | V7', 'iv | bVII | bIII | bVI | iiø | V7 | i | i'],
        C: ['i | v | bVI | bIII | iv | i | iiø | V7', 'iv | i | V7 | i | iv | i | V7 | V7'],
      },
      {
        mode: 'major', scale: MAJ, mel: MAJ,
        A: ['I | V | vi | iii | IV | I | IV | V', 'I | IV | V | I | vi | ii | V7 | I', 'I V | vi iii | IV I | ii V | I V | vi iii | IV V7 | I'],
        B: ['vi | ii | V7 | I | IV | viio | iii7 | vi', 'V | I | II7 | V | IV | I | V7 | I'],
        C: ['vi | iii | IV | I | ii | vi | II7 | V7', 'I7 | IV | II7 | V | III7 | vi | V7 | V7'],
      },
    ],
    rhythm: {
      A: ['x-x-x-x-x-x-x-x-', 'x---x-x-x-x-x-x-', 'x---x---x-x-x-x-', 'x-xxx-x-x-xxx-x-', 'x---x-xxx-x-x---', 'xxxxx-x-x---x---'],
      B: ['x---x---x---x---', 'x-----xxx---x---', 'x-xxx-x-x---x---', 'x-------x-x-x-x-'],
      C: ['x-------x-------', 'x---x---x-------', 'x-----x-x-----x-'],
    },
    cad: ['x---x---x-------', 'x-x-x---x-------', 'x-x-x-xxx-------'],
    bass: { A: ['r---t---f---a---', 'r-t-f-t-r-t-f-a-', 'r---f---r---a---'], B: ['r-t-f-o-f-t-r-a-', 'r---o---f---t---'], C: ['r-------f-------', 'r---t---f---o---'] },
    drums: { I: ['................'], A: ['................'], B: ['................'], C: ['................'] },
    fills: [],
    comp: ['x---x---x---x---'],
    arp: ['0212021202120212', '0121312101213121', '0.1.2.1.3.1.2.1.'],
    p2: { A: [['counter', 'harm', 'arp', 'harm'], ['arp', 'counter', 'swap', 'harm']], B: [['arp', 'harm'], ['swap', 'counter']], C: [['arp', 'swap'], ['swap', 'arp']] },
    lead: ['harpsi', 'lead25'], lead2: ['harpsi', 'lead50', 'lead25'], arpI: ['harpsi'], compI: ['harpsi'], harmI: 'harpsi',
    vol: { lead: 13, arp: 7, comp: 6, harm: 8, echo: 6, drum: 0 },
    slide: 0, orn: 0.45, mod: 0, pickup: 0.3, gate: 0.9, triKick: false,
    forms: ['AABACAO', 'AABBACAO', 'ABACABAO'],
    ends: ['trill', 'trill', 'run', 'hit', 'strip', 'winddown', 'long'],
    pal: { sky: ['#f8d060', '#f8d878', '#fce098', '#fcecc0'], far: '#e09838', ground: '#4c2000', edge: '#b85c10', lead: '#a01000', sub: '#e46818', plant: '#f8b800', orb: '#fcfcfc', chick: '#58b8f8' },
    fx: 'notes', orb: 'none',
    titles: [['ほこりと', '放課後の', '黒板の', '三階の', '古い楽譜と', '木の椅子と', '忘れものの', '肖像画と'], ['フーガ', 'メヌエット', 'オルガン', 'チェンバロ', '五線譜', 'メトロノーム', '西日', '練習曲']],
  },
  {
    id: 'jazz', name: '地下のバー', genre: 'ジャズ',
    keys: [0, 2, 5, 7, 10], grooves: [[8, 8, 4, 5], [9, 8, 5, 4], [7, 8, 4, 4]], bar: 16, range: [64, 85],
    variants: [
      {
        mode: 'major', scale: MAJ, mel: MAJ,
        A: ['ii7 | V7 | Imaj7 | VI7 | ii7 | V7 | Imaj7 | Imaj7', 'Imaj7 VI7 | ii7 V7 | iii7 VI7 | ii7 V7 | v7 I7 | IVmaj7 iv6 | iii7 VI7 | ii7 V7'],
        B: ['III7 | III7 | VI7 | VI7 | II7 | II7 | V7 | V7', 'IVmaj7 | bVII7 | iii7 | VI7 | ii7 | V7 | iii7 VI7 | ii7 V7'],
        C: ['vi7 | II7 | ii7 | V7 | vi7 | II7 | ii7 | V7'],
      },
      {
        mode: 'blues', scale: MIX, mel: [0, 3, 5, 6, 7, 10],
        A: ['I7 | IV7 | I7 | I7 | IV7 | IV7 | I7 | VI7 | ii7 | V7 | I7 | V7', 'I7 | I7 | I7 | I7 | IV7 | IV7 | I7 | I7 | V7 | IV7 | I7 | V7'],
        B: ['IV7 | IV7 | I7 | I7 | II7 | II7 | V7 | V7'],
        C: ['I7 | IV7 | I7 | I7 | IV7 | IV7 | I7 | VI7 | ii7 | V7 | I7 | V7'],
      },
      {
        mode: 'minor', scale: MIN, mel: MIN,
        A: ['i7 | iv7 | bVII7 | bIIImaj7 | bVImaj7 | iiø | V7 | i7', 'i7 | bVII7 | bVI7 | V7 | i7 | bVII7 | bVI7 V7 | i7'],
        B: ['iv7 | iv7 | i7 | i7 | iiø | V7 | i7 | i7', 'iv7 | bVII7 | bIIImaj7 | bIIImaj7 | iiø | iiø | V7 | V7'],
        C: ['i7 | i7 | iv7 | iv7 | i7 | i7 | iiø | V7'],
      },
    ],
    rhythm: {
      A: ['x-x-x---..x-x---', '..x-x-x-x---x---', 'x---..x-x-x-x---', 'x-x-x-x-x---....', '..x-x---x-x-..x-', 'x-----x-..x-x---'],
      B: ['x---x-x-x-x-x---', 'x-x-x-x-x-x-x-x-', '..x-x-x-x-x-x---', 'x-------x-x-x---'],
      C: ['x-------..x-x---', '....x---x-------', 'x-----x---------'],
    },
    cad: ['x-----x---......', 'x-x-x---........', 'x---x-----......'],
    bass: { A: ['walk'], B: ['walk'], C: ['r-------f-------', 'walk'] },
    drums: {
      I: ['h...h.h.h...h.h.'],
      A: ['h...h.h.h...h.h.', 'h...hgh.h...h.hg', 'K...h.h.K...h.h.'],
      B: ['h...o.h.h...o.h.', 'h..gh.h.hg..h.h.', 'K...o.h.K.g.o.h.'],
      C: ['q...q...q...q...', '....h.......h...'],
    },
    fills: ['h...h.h.s.g.s.s.', 'h...h.h.t.s.t.K.', 'h...s.g.s...s.g.'],
    comp: ['x-----x---......', '......x-......x-', 'x---......x-....', '..x-......x-....'],
    arp: ['0.1.2.3.2.1.2.1.'],
    p2: { A: [['comp', 'comp', 'harm', 'comp']], B: [['comp', 'harm'], ['comp', 'counter', 'comp']], C: [['swap', 'comp'], ['comp', 'comp']] },
    lead: ['sing', 'brass', 'lead50'], lead2: ['brass', 'lead25', 'flute'], arpI: ['pluck'], compI: ['stab', 'comp'], harmI: 'sing',
    vol: { lead: 12, arp: 6, comp: 6, harm: 7, echo: 5, drum: 8 },
    slide: 0.4, orn: 0.25, mod: 0, pickup: 0.5, gate: 0.9, triKick: false,
    forms: ['IAABAO', 'IAABACAO', 'IABACBAO'],
    ends: ['tag', 'tag', 'knock', 'hit', 'ask', 'long'],
    pal: { sky: ['#180008', '#380010', '#600018', '#a01828'], far: '#280008', ground: '#380010', edge: '#d83020', lead: '#f8b800', sub: '#f8b8b8', plant: '#f87858', orb: '#fce0a8' },
    fx: 'city', orb: 'none',
    titles: [['煙と', '階段をおりて', 'いつもの', '割れた', '氷と', '看板のない', '閉店まぎわの', 'ツケのきく'], ['グラス', 'ウッドベース', 'カウンター', 'ナプキン', 'ブルース', '常連', 'ピアノ', '灰皿']],
  },
  ...MORE,
];
/** ブルースは6音音階+長3度を使い、コードごとの調整に任せる */
export const styleById = (id: string) => STYLES.find((s) => s.id === id);
