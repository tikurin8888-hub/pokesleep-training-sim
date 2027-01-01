import type { ExpType, PokemonData, PokemonType } from '../data/types';
import type { Entry, Inventory, Method, Nature, Settings } from '../model';

// 出典: github.com/nitoyon/pokesleep-tool (src/util/Exp.ts)
// Lv n になるまでの累計EXP（EXPタイプ600基準）
const TOTAL_EXP: number[] = [
  0, 0, 54, 125, 233, 361, 525, 727, 971, 1245, 1560, 1905, 2281, 2688, 3107,
  3536, 3976, 4430, 4899, 5382, 5879, 6394, 6931, 7489, 8068, 8668, 9290, 9933,
  10598, 11284, 11992, 12721, 13469, 14235, 15020, 15823, 16644, 17483, 18340,
  19215, 20108, 21018, 21946, 22891, 23854, 24834, 25831, 26846, 27878, 28927,
  29993, 31355, 32917, 34664, 36610, 38805, 41084, 43488, 46021, 48687, 51493,
  54358, 57280, 60257, 63286, 66363, 69458, 72574, 75718, 78907, 82162,
];

// Lv n に上げるときのアメ1個あたりのゆめのかけら
const SHARDS_PER_CANDY: number[] = [
  0, 0, 14, 18, 22, 27, 30, 34, 39, 44, 48, 50, 52, 53, 56, 59, 62, 66, 68, 71,
  74, 78, 81, 85, 88, 92, 95, 100, 105, 111, 117, 122, 126, 130, 136, 143, 151,
  160, 167, 174, 184, 192, 201, 211, 221, 227, 236, 250, 264, 279, 295, 309,
  323, 338, 356, 372, 391, 437, 486, 538, 593, 651, 698, 750, 804, 866, 932,
  1004, 1084, 1173, 1272,
];

export const MAX_LEVEL = TOTAL_EXP.length - 1;
/** お試しだけで見られるLv（ゲームでは未実装）。必要EXPが分からないので、目標Lvやアメの計算には使わない */
export const TRIAL_MAX_LEVEL = Math.max(80, MAX_LEVEL);

const EXP_TYPE_RATE: Record<ExpType, number> = { 600: 1, 900: 1.5, 1080: 1.8, 1320: 2.2 };

export const METHOD_INFO: Record<Method, { label: string; short: string; expMul: number; shardMul: number }> = {
  normal: { label: '通常アメ', short: '通常', expMul: 1, shardMul: 1 },
  mini: { label: 'ミニアメブースト', short: 'ミニアメブ', expMul: 2, shardMul: 4 },
  boost: { label: 'アメブースト', short: 'アメブ', expMul: 2, shardMul: 5 },
};

export const NATURE_LABEL: Record<Nature, string> = { up: 'EXP↑', none: '補正なし', down: 'EXP↓' };
/** 睡眠EXPにかかる性格補正 */
const NATURE_SLEEP_RATE: Record<Nature, number> = { up: 1.18, none: 1, down: 0.82 };

export const CANDY_VALUE = {
  universal: { S: 3, M: 20, L: 100 },
  type: { S: 4, M: 25, L: 125 },
} as const;

export type Size = 'S' | 'M' | 'L';
export const SIZES: Size[] = ['S', 'M', 'L'];

/** level1 → level2 に必要なEXP */
export function expBetween(level1: number, level2: number, expType: ExpType): number {
  const r = EXP_TYPE_RATE[expType];
  const a = clampLv(level1);
  const b = clampLv(level2);
  return Math.round(TOTAL_EXP[b] * r) - Math.round(TOTAL_EXP[a] * r);
}

function clampLv(lv: number) {
  return Math.max(1, Math.min(MAX_LEVEL, Math.floor(lv)));
}

/** アメ1個で得られるEXP */
export function expPerCandy(level: number, nature: Nature, method: Method): number {
  let base: number;
  if (level < 25) base = nature === 'up' ? 47 : nature === 'down' ? 33 : 40;
  else if (level < 30) base = nature === 'up' ? 41 : nature === 'down' ? 29 : 35;
  else base = nature === 'up' ? 30 : nature === 'down' ? 21 : 25;
  return base * METHOD_INFO[method].expMul;
}

/** もらったEXPを足した後のLvと、次のLvまでの残りEXP（最大Lvなら null） */
export function addExp(entry: Pick<Entry, 'currentLv' | 'expToNext'>, gained: number, expType: ExpType): { lv: number; expToNext: number | null } {
  let lv = clampLv(entry.currentLv);
  if (lv >= MAX_LEVEL) return { lv, expToNext: null };
  const full = expBetween(lv, lv + 1, expType);
  let left = (entry.expToNext == null ? full : Math.max(1, Math.min(full, entry.expToNext))) - Math.max(0, gained);
  while (left <= 0) {
    lv++;
    if (lv >= MAX_LEVEL) return { lv, expToNext: null };
    left += expBetween(lv, lv + 1, expType);
  }
  return { lv, expToNext: left };
}

export interface CandyResult {
  valid: boolean;
  /** 目標までの必要EXP */
  exp: number;
  /** 必要アメ（レベル上げ＋進化） */
  candy: number;
  /** うちレベル上げに使うアメ */
  levelCandy: number;
  /** うち進化に使うアメ */
  evoCandy: number;
  /** 必要ゆめのかけら */
  shards: number;
  /** 手持ちアメを引いた不足数 */
  shortage: number;
  /** 手持ちアメのうちこのポケモンに使う分（同じ系統で共有するとき） */
  ownUsed?: number;
  /** 目標Lvに上げたあとに余るEXP（次のLvに持ち越す） */
  expOver: number;
}

export function calcCandy(entry: Entry, pokemon: PokemonData | undefined, evoCandy = 0): CandyResult {
  const empty: CandyResult = { valid: false, exp: 0, candy: 0, levelCandy: 0, evoCandy: 0, shards: 0, shortage: 0, expOver: 0 };
  if (!pokemon) return empty;
  const src = clampLv(entry.currentLv);
  const dst = clampLv(entry.targetLv);
  const own = Math.max(0, entry.ownCandy || 0);
  if (dst <= src) return { ...empty, valid: true, candy: evoCandy, evoCandy, shortage: Math.max(0, evoCandy - own) };

  const firstLevelExp = expBetween(src, src + 1, pokemon.exp);
  const toNext = entry.expToNext == null ? firstLevelExp : Math.max(1, Math.min(firstLevelExp, entry.expToNext));
  const expGot = firstLevelExp - toNext;
  const exp = expBetween(src, dst, pokemon.exp) - expGot;

  const shardMul = METHOD_INFO[entry.method].shardMul;
  let carry = expGot;
  let candy = 0;
  let shards = 0;
  for (let lv = src; lv < dst; lv++) {
    const need = expBetween(lv, lv + 1, pokemon.exp) - carry;
    const per = expPerCandy(lv, entry.nature, entry.method);
    const c = Math.max(0, Math.ceil(need / per));
    candy += c;
    shards += SHARDS_PER_CANDY[lv + 1] * c * shardMul;
    carry = per * c - need;
  }
  const total = candy + evoCandy;
  return { valid: true, exp, candy: total, levelCandy: candy, evoCandy, shards, shortage: Math.max(0, total - own), expOver: carry };
}

// ---------------------------------------------------------------- 睡眠

export interface SleepResult {
  /** 必要な日数（=睡眠回数） */
  days: number;
  /** GSDを計算に含めたか（30日以上かかる場合のみ） */
  withGsd: boolean;
  /** 使うおこうの数 */
  incense: number;
}

/** 30日周期の中のGSD 3日間（周期の15〜17日目）と睡眠EXP倍率 */
const GSD_IN_CYCLE: Record<number, number> = { 14: 2, 15: 3, 16: 2 };
const CYCLE = 30;

/**
 * 睡眠だけで exp を稼ぐのに必要な日数。スコア100固定。
 * 30日未満で終わるならGSDなし、30日以上かかるなら30日ごとにGSD(200/300/200)を1回含める。
 */
export function sleepDays(
  exp: number,
  nature: Nature,
  settings: Pick<Settings, 'sleepExpBonus'>,
  incense: 'none' | 'gsd' | 'everyday',
): SleepResult {
  if (exp <= 0) return { days: 0, withGsd: false, incense: 0 };
  const base = Math.round(100 * (1 + 0.14 * Math.max(0, Math.min(5, settings.sleepExpBonus))));
  const rate = NATURE_SLEEP_RATE[nature];
  const perDay = (mul: number) => Math.floor(base * mul * rate + 1e-9); // 300×0.82 が 245.99… になる誤差を除く

  const plainMul = incense === 'everyday' ? 2 : 1;
  const plainDays = Math.ceil(exp / perDay(plainMul));
  if (plainDays < CYCLE) {
    return { days: plainDays, withGsd: false, incense: incense === 'everyday' ? plainDays : 0 };
  }
  let left = exp;
  let d = 0;
  let used = 0;
  while (left > 0) {
    const gsd = GSD_IN_CYCLE[d % CYCLE];
    let mul = gsd ?? 1;
    if (incense === 'everyday' || (incense === 'gsd' && gsd)) {
      mul *= 2;
      used++;
    }
    left -= perDay(mul);
    d++;
  }
  return { days: d, withGsd: true, incense: used };
}

// ---------------------------------------------------------------- おひるね島
// 出典: github.com/nitoyon/pokesleep-tool (calcDayToNapExp)
// 1日あたり 150EXP（EXP↑性格は1.18倍、EXP↓性格は補正なし）。
// チケット1枚で7日間EXP4倍。7日に満たない場合は獲得EXPが半分。
export function napDays(exp: number, nature: Nature, tickets: number): number {
  if (exp <= 0) return 0;
  const base = 150 * Math.max(NATURE_SLEEP_RATE[nature], 1);
  const firstWeek = base * 7 * (tickets > 0 ? 4 : 1);
  const daysFor = (e: number) => {
    const ticketDays = 7 * Math.max(0, tickets);
    const ticketExp = base * 4 * ticketDays;
    if (e <= ticketExp) return e / (base * 4);
    return ticketDays + (e - ticketExp) / base;
  };
  if (exp < firstWeek / 2) return daysFor(exp * 2);
  if (exp < firstWeek) return 7;
  return daysFor(exp);
}

// ---------------------------------------------------------------- 万能アメ・タイプアメの割当

export type CandyCounts = { S: number; M: number; L: number };
export const zeroCounts = (): CandyCounts => ({ S: 0, M: 0, L: 0 });
const sumOf = (c: CandyCounts, v: Record<Size, number>) => c.S * v.S + c.M * v.M + c.L * v.L;

/**
 * 在庫 stock から need 個ぶんを満たす組み合わせを選ぶ。
 * 満たせるなら「合計が need 以上で最小（余り最小）→ 使う個数が少ない」組み合わせ、
 * 満たせないなら全部使う。
 */
export function pickCombo(need: number, stock: CandyCounts, value: Record<Size, number>): CandyCounts {
  if (need <= 0) return zeroCounts();
  if (sumOf(stock, value) <= need) return { ...stock };
  let best: CandyCounts | null = null;
  let bestSum = Infinity;
  let bestItems = Infinity;
  const maxL = Math.min(stock.L, Math.ceil(need / value.L));
  for (let l = 0; l <= maxL; l++) {
    const afterL = need - l * value.L;
    const maxM = Math.min(stock.M, Math.max(0, Math.ceil(afterL / value.M)));
    for (let m = 0; m <= maxM; m++) {
      const rem = afterL - m * value.M;
      const s = Math.max(0, Math.ceil(rem / value.S));
      if (s > stock.S) continue;
      const total = l * value.L + m * value.M + s * value.S;
      const items = l + m + s;
      if (total < bestSum || (total === bestSum && items < bestItems)) {
        best = { S: s, M: m, L: l };
        bestSum = total;
        bestItems = items;
      }
    }
  }
  return best ?? { ...stock };
}

export interface Allocation {
  type: CandyCounts;
  universal: CandyCounts;
  /** 割当で得たアメ */
  gained: number;
  /** 割当後の不足 */
  shortageAfter: number;
  /** 余り（使い切れずに無駄になるアメ） */
  waste: number;
}

/** リストの並び順（=優先順）で、ONのポケモンの不足分に在庫を割り当てる */
export function allocate(
  items: { id: string; type: PokemonType | undefined; shortage: number; enabled: boolean }[],
  inventory: Inventory,
  settings: Pick<Settings, 'useUniversal' | 'useTypeCandy'>,
): { byId: Record<string, Allocation>; remaining: Inventory } {
  const uni = { ...inventory.universal };
  const types: Partial<Record<PokemonType, CandyCounts>> = {};
  for (const [k, v] of Object.entries(inventory.type)) types[k as PokemonType] = { ...zeroCounts(), ...v };
  const out: Record<string, Allocation> = {};
  for (const it of items) {
    if (!it.enabled) continue;
    let need = it.shortage;
    const a: Allocation = { type: zeroCounts(), universal: zeroCounts(), gained: 0, shortageAfter: need, waste: 0 };
    if (need > 0 && settings.useTypeCandy && it.type && types[it.type]) {
      const stock = types[it.type]!;
      const use = pickCombo(need, stock, CANDY_VALUE.type);
      for (const s of SIZES) stock[s] -= use[s];
      a.type = use;
      const got = sumOf(use, CANDY_VALUE.type);
      a.gained += got;
      need -= got;
    }
    if (need > 0 && settings.useUniversal) {
      const use = pickCombo(need, uni, CANDY_VALUE.universal);
      for (const s of SIZES) uni[s] -= use[s];
      a.universal = use;
      const got = sumOf(use, CANDY_VALUE.universal);
      a.gained += got;
      need -= got;
    }
    a.shortageAfter = Math.max(0, need);
    a.waste = Math.max(0, -need);
    out[it.id] = a;
  }
  return { byId: out, remaining: { universal: uni, type: types } };
}

/** 期待値が大きく変わる節目のLv（サブスキル・食材が開く）。MAX_LEVEL より上は「予測」のお試し用 */
const MILESTONES = [10, 25, 30, 50, 60, 70, 80];

/** Lvの選択肢: 現在Lvと、それより上の節目。節目でない目標Lvも入れる */
export const levelChoices = (current: number, target: number): number[] =>
  [...new Set([current, target, ...MILESTONES])].filter((lv) => lv >= current && lv <= TRIAL_MAX_LEVEL).sort((a, b) => a - b);
