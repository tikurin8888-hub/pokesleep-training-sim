// 来週の備蓄: 来週の料理の種類（カレー・サラダ・デザート）が分からなくても困らないように、残しておく食材の数を出す。
// 1つの週には同じ種類の料理しか作れないので、同じ種類の料理どうしは食数の分だけ足し、種類の間は一番多い数だけ残す
import type { CookPlan } from '../model';
import { DISHES, DISH_CATEGORY_JA, type Dish, type DishCategory } from '../data/recipes';
import { INGREDIENTS, MEALS_PER_DAY } from './party';

/** 1週間の食数 */
export const WEEK_MEALS = MEALS_PER_DAY * 7;
/** 料理を選んだときの最初の食数（1日1食分） */
const FIRST_MEALS = 7;

const CATEGORIES = Object.keys(DISH_CATEGORY_JA) as DishCategory[];

type PrepInput = CookPlan['prep'];
export interface PrepPick { dish: Dish; /** 作る食数 */ meals: number }
export interface PrepRow { ing: string; /** 来週のために要る数 */ keep: number; have: number }

export interface Prep {
  picks: PrepPick[];
  /** 要る数の合計が、バッグの上限より多い分。上限が未入力なら0 */
  over: number;
  rows: PrepRow[];
  /** 要る数の合計 */
  keep: number;
}

const dishOf = (key: string) => DISHES.find((d) => d.key === key);
const sum = (list: number[]) => list.reduce((a, x) => a + x, 0);

/** 食材ごとに、種類の中では足し、種類の間では一番多い数 */
const keepOf = (picks: PrepPick[], ing: string): number => Math.max(...CATEGORIES.map((c) =>
  sum(picks.filter((p) => p.dish.category === c).map((p) => ((p.dish.ingredients as Record<string, number>)[ing] ?? 0) * p.meals))));

export function prepPlan(plan: Pick<CookPlan, 'stock' | 'bagLimit' | 'prep'>): Prep {
  const picks = plan.prep.dishes.flatMap((key) => dishOf(key) ?? []).map((dish) => ({ dish, meals: plan.prep.split[dish.key] ?? plan.prep.meals ?? FIRST_MEALS }));
  const rows = INGREDIENTS.map((ing) => ({ ing, keep: keepOf(picks, ing), have: plan.stock[ing] ?? 0 })).filter((r) => r.keep > 0);
  const keep = sum(rows.map((r) => r.keep));
  return {
    picks, rows, keep,
    over: plan.bagLimit === null ? 0 : Math.max(0, keep - plan.bagLimit),
  };
}

// ---------------------------------------------------------------- 鍋

/** 料理パワーアップで鍋に足せる数の上限（重ねても、ここまで） */
export const POT_UP_MAX = 200;
export const dishSize = (d: Dish) => sum(Object.values(d.ingredients));

/** その料理を作るのに要る鍋拡張の回数。0ならそのまま作れる。Infinity なら上限まで拡張しても入らない。鍋の容量か、要るのに1回の数が未入力なら null */
export function potUps(d: Dish, pot: number | null, up: number | null): number | null {
  if (pot === null) return null;
  const lack = dishSize(d) - pot;
  if (lack <= 0) return 0;
  if (lack > POT_UP_MAX) return Infinity;
  return up === null ? null : Math.ceil(lack / up);
}

// ---------------------------------------------------------------- 操作

/** 料理を選ぶ・外す */
export function togglePrep(prep: PrepInput, key: string): PrepInput {
  if (!prep.dishes.includes(key)) return { ...prep, dishes: [...prep.dishes, key], split: { ...prep.split, [key]: FIRST_MEALS } };
  const { [key]: _, ...split } = prep.split;
  return { ...prep, dishes: prep.dishes.filter((k) => k !== key), split };
}

export const editMeals = (prep: PrepInput, key: string, meals: number): PrepInput => ({ ...prep, split: { ...prep.split, [key]: meals } });
