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
export interface PrepRow { ing: string; /** 来週のために要る数 */ keep: number; have: number }

export interface Prep {
  picks: PrepPick[];
  /** 食数が自動でない（手で変えているか、前の版で決めた食数が残っている） */
  edited: boolean;
  /** 要る数の合計が、バッグの上限より多い分。上限が未入力なら0 */
  over: number;
  rows: PrepRow[];
  /** 要る数の合計 */
  keep: number;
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

/** 食材ごとに、種類の中では足し、種類の間では一番多い数 */
const keepOf = (picks: PrepPick[], ing: string): number => Math.max(...CATEGORIES.map((c) =>
  sum(picks.filter((p) => p.dish.category === c).map((p) => ((p.dish.ingredients as Record<string, number>)[ing] ?? 0) * p.meals))));
const keepTotal = (picks: PrepPick[]) => sum(INGREDIENTS.map((ing) => keepOf(picks, ing)));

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
  const rows = INGREDIENTS.map((ing) => ({ ing, keep: keepOf(picks, ing), have: plan.stock[ing] ?? 0 })).filter((r) => r.keep > 0);
  const keep = sum(rows.map((r) => r.keep));
  return {
    picks, rows, keep,
    edited: picks.length > 0 && (plan.prep.meals !== null || picks.some((p) => p.dish.key in plan.prep.split)),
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
