// 来週の備蓄: 来週の料理の種類（カレー・サラダ・デザート）が分からなくても困らないように、残しておく食材の数を出す。
// 1つの週には同じ種類の料理しか作れないので、同じ種類の料理どうしは食数の分だけ足し、種類の間は一番多い数だけ残す
import type { CookPlan } from '../model';
import { DISHES, DISH_CATEGORY_JA, type Dish, type DishCategory } from '../data/recipes';
import { INGREDIENTS, MEALS_PER_DAY } from './party';

/** 1週間の食数。これより多くは残さない */
export const WEEK_MEALS = MEALS_PER_DAY * 7;

const CATEGORIES = Object.keys(DISH_CATEGORY_JA) as DishCategory[];

type PrepInput = CookPlan['prep'];
/** 残したい料理。main: 本命（同じ種類の中で先頭） */
export interface PrepPick { dish: Dish; main: boolean; /** 残す食数 */ meals: number }
export interface PrepRow {
  ing: string;
  /** 残す数 */
  keep: number;
  have: number;
  /** 一番多く使う種類と、その料理ごとの内訳 */
  category: DishCategory | null;
  parts: { dish: Dish; count: number }[];
}

export interface Prep {
  picks: PrepPick[];
  /** 残しておく食数。どの種類の週になっても、この数だけ作れる */
  meals: number;
  /** 料理ごとの食数を手で変えている */
  edited: boolean;
  /** 残す分がバッグに入りきらない */
  over: boolean;
  rows: PrepRow[];
  /** 残す数の合計と、手持ちの合計 */
  keep: number;
  held: number;
  /** 残す分に入らない手持ち（今週使ってよい） */
  free: PrepRow[];
  /** 今の手持ちだけで作れる食数 */
  now: { dish: Dish; meals: number }[];
}

const dishOf = (key: string) => DISHES.find((d) => d.key === key);
const sum = (list: number[]) => list.reduce((a, x) => a + x, 0);

/** 食数を本命2・控え1ずつの割合で分ける。先頭が本命で、割り切れない分は本命から足す */
export function splitMeals(count: number, meals: number): number[] {
  const out = Array<number>(count).fill(0);
  const fill = (i: number) => (out[i] + 1) / (i === 0 ? 2 : 1);
  for (let n = 0; n < meals && count > 0; n++) {
    let to = 0;
    for (let i = 1; i < count; i++) if (fill(i) < fill(to)) to = i;
    out[to]++;
  }
  return out;
}

/** 手で決めた食数があればそれを、なければ meals を分けた食数を付ける（種類ごと） */
function picksFor(prep: PrepInput, meals: number): PrepPick[] {
  const dishes = prep.dishes.flatMap((key) => dishOf(key) ?? []);
  const by = new Map<string, PrepPick>();
  for (const c of CATEGORIES) {
    const list = dishes.filter((d) => d.category === c);
    const edited = list.some((d) => d.key in prep.split);
    const auto = splitMeals(list.length, meals);
    list.forEach((dish, i) => by.set(dish.key, { dish, main: i === 0, meals: edited ? prep.split[dish.key] ?? 0 : auto[i] }));
  }
  return dishes.map((d) => by.get(d.key)!);
}

/** 食材ごとに、一番多く使う種類の合計と内訳 */
function keepOf(picks: PrepPick[], ing: string): Pick<PrepRow, 'keep' | 'category' | 'parts'> {
  let best: Pick<PrepRow, 'keep' | 'category' | 'parts'> = { keep: 0, category: null, parts: [] };
  for (const category of CATEGORIES) {
    const parts = picks.filter((p) => p.dish.category === category)
      .map((p) => ({ dish: p.dish, count: ((p.dish.ingredients as Record<string, number>)[ing] ?? 0) * p.meals })).filter((p) => p.count > 0);
    const keep = sum(parts.map((p) => p.count));
    if (keep > best.keep) best = { keep, category, parts };
  }
  return best;
}
const keepTotal = (picks: PrepPick[]) => sum(INGREDIENTS.map((ing) => keepOf(picks, ing).keep));

function currentPicks({ prep, bagLimit }: Pick<CookPlan, 'bagLimit' | 'prep'>): PrepPick[] {
  if (prep.meals !== null) return picksFor(prep, prep.meals);
  if (bagLimit === null) return picksFor(prep, WEEK_MEALS / 3);
  // バッグに入る一番多い食数。1食でも入らなければ1食のまま「入りきらない」と出す
  for (let n = WEEK_MEALS; n > 1; n--) {
    const picks = picksFor(prep, n);
    if (keepTotal(picks) <= bagLimit) return picks;
  }
  return picksFor(prep, 1);
}

export function prepPlan(plan: Pick<CookPlan, 'stock' | 'bagLimit' | 'prep'>): Prep {
  const picks = currentPicks(plan);
  const all: PrepRow[] = INGREDIENTS.map((ing) => ({ ing, have: plan.stock[ing] ?? 0, ...keepOf(picks, ing) }));
  const keep = sum(all.map((r) => r.keep));
  const weeks = CATEGORIES.map((c) => picks.filter((p) => p.dish.category === c)).filter((list) => list.length > 0);
  return {
    picks,
    meals: weeks.length === 0 ? 0 : Math.min(...weeks.map((list) => sum(list.map((p) => p.meals)))),
    edited: picks.some((p) => p.dish.key in plan.prep.split),
    over: plan.bagLimit !== null && keep > plan.bagLimit,
    rows: all.filter((r) => r.keep > 0),
    keep, held: sum(Object.values(plan.stock)),
    free: all.filter((r) => r.have > r.keep),
    now: picks.map(({ dish }) => ({ dish, meals: Math.min(...Object.entries(dish.ingredients).map(([k, n]) => Math.floor((plan.stock[k] ?? 0) / n))) })),
  };
}

// ---------------------------------------------------------------- 操作

/** 料理が変わった種類だけ、食数を自動に戻す */
const resetCategory = (prep: PrepInput, key: string) =>
  Object.fromEntries(Object.entries(prep.split).filter(([k]) => dishOf(k)?.category !== dishOf(key)?.category));

/** 料理を選ぶ・外す。同じ種類で2つ目からは控えになる */
export function togglePrep(prep: PrepInput, key: string): PrepInput {
  const dishes = prep.dishes.includes(key) ? prep.dishes.filter((k) => k !== key) : [...prep.dishes, key];
  return { ...prep, dishes, split: resetCategory(prep, key) };
}

/** 本命にする（同じ種類の先頭へ） */
export const setMain = (prep: PrepInput, key: string): PrepInput =>
  ({ ...prep, dishes: [key, ...prep.dishes.filter((k) => k !== key)], split: resetCategory(prep, key) });

const splitOf = (picks: PrepPick[]) => Object.fromEntries(picks.map((p) => [p.dish.key, p.meals]));

/** 1つの料理の食数を手で変える。ほかの料理は今の食数のまま動かさない */
export const editMeals = (plan: Pick<CookPlan, 'bagLimit' | 'prep'>, key: string, meals: number): PrepInput =>
  ({ ...plan.prep, split: { ...splitOf(currentPicks(plan)), [key]: meals } });

/** バッグに入るまで食数を減らす。控えから減らし、それでも入らなければ本命も減らす */
export function trimToBag(plan: Pick<CookPlan, 'bagLimit' | 'prep'>): PrepInput {
  const limit = plan.bagLimit ?? Infinity;
  const picks = currentPicks(plan).map((p) => ({ ...p, want: p.meals }));
  const groups = [picks.filter((p) => !p.main), picks.filter((p) => p.main)];
  for (const list of groups) {
    while (keepTotal(picks) > limit) {
      const top = list.reduce<typeof list[number] | null>((a, p) => (p.meals > (a?.meals ?? 0) ? p : a), null);
      if (!top) break;
      top.meals--;
    }
  }
  // 減らしても残す数が変わらなかった料理や、すき間に入る分を、本命から戻す
  for (const p of groups.reverse().flat()) {
    while (p.meals < p.want) {
      p.meals++;
      if (keepTotal(picks) > limit) { p.meals--; break; }
    }
  }
  return { ...plan.prep, split: splitOf(picks) };
}
