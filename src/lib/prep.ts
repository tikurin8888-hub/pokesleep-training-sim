// 来週の備蓄: 来週の料理の種類（カレー・サラダ・デザート）が分からなくても困らないように、残しておく食材の数を出す
import type { CookPlan } from '../model';
import { DISHES, type Dish } from '../data/recipes';
import { INGREDIENTS, MEALS_PER_DAY } from './party';

/** 1週間の食数。これより多くは残さない */
export const WEEK_MEALS = MEALS_PER_DAY * 7;

export interface PrepRow { ing: string; /** 残す数 */ keep: number; have: number }

export interface Prep {
  dishes: Dish[];
  /** 残しておく食数。どの種類の週になっても、この数だけ作れる */
  meals: number;
  /** バッグの上限に入る一番多い食数。上限が未入力なら null */
  fits: number | null;
  rows: PrepRow[];
  /** 残す数の合計と、手持ちの合計 */
  keep: number;
  held: number;
  /** 残す分に入らない手持ち（今週使ってよい） */
  free: PrepRow[];
  /** 今の手持ちだけで作れる食数 */
  now: { dish: Dish; meals: number }[];
}

/** 種類ごとに1つだけ選ぶ。同じ種類の別の料理を押したら入れ替える */
export function togglePrep(keys: string[], key: string): string[] {
  const category = (k: string) => DISHES.find((d) => d.key === k)?.category;
  return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys.filter((k) => category(k) !== category(key)), key];
}

/** 来週作るのは1種類だけなので、食材ごとに一番多く使う料理の分だけあればよい */
export function keepFor(dishes: Dish[], meals: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of dishes) for (const [ing, n] of Object.entries(d.ingredients)) out[ing] = Math.max(out[ing] ?? 0, n * meals);
  return out;
}
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, x) => a + x, 0);

export function prepPlan(plan: Pick<CookPlan, 'stock' | 'bagLimit' | 'prep'>): Prep {
  const dishes = plan.prep.dishes.flatMap((key) => DISHES.find((d) => d.key === key) ?? []);
  // 残す数は食数に比例するので、1食分の合計で割れば入る食数になる
  const one = sum(keepFor(dishes, 1));
  const fits = plan.bagLimit === null || one === 0 ? null : Math.min(WEEK_MEALS, Math.floor(plan.bagLimit / one));
  const meals = dishes.length === 0 ? 0 : plan.prep.meals ?? fits ?? WEEK_MEALS / 3;
  const keep = keepFor(dishes, meals);
  const all = INGREDIENTS.map((ing) => ({ ing, keep: keep[ing] ?? 0, have: plan.stock[ing] ?? 0 }));
  return {
    dishes, meals, fits,
    rows: all.filter((r) => r.keep > 0),
    keep: sum(keep), held: sum(plan.stock),
    free: all.filter((r) => r.have > r.keep),
    now: dishes.map((dish) => ({ dish, meals: Math.min(...Object.entries(dish.ingredients).map(([k, n]) => Math.floor((plan.stock[k] ?? 0) / n))) })),
  };
}
