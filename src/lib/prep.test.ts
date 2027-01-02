import { describe, expect, test } from 'vitest';
import { defaultCookPlan, type CookPlan } from '../model';
import { DISHES } from '../data/recipes';
import { normalize } from './storage';
import { WEEK_MEALS, editMeals, potUps, prepPlan, setMain, splitMeals, togglePrep, trimToBag } from './prep';

const CURRY = 'NINJA_CURRY', SALAD = 'NINJA_SALAD', DESSERT = 'LEAF_TORNADO_SMOOTHIE';
const plan = (p: Partial<CookPlan>): CookPlan => ({ ...defaultCookPlan(), ...p });
const uses = (key: string) => DISHES.find((d) => d.key === key)!.ingredients as Record<string, number>;

describe('来週の備蓄', () => {
  test('どの種類の週でも、残した分だけで選んだ食数を作れる。共通の食材は多いほうだけ残す', () => {
    const r = prepPlan(plan({ bagLimit: 800, prep: { dishes: [CURRY, SALAD, DESSERT], meals: 3, split: {} } }));
    const keep = Object.fromEntries(r.rows.map((x) => [x.ing, x.keep]));
    for (const key of [CURRY, SALAD, DESSERT]) for (const [ing, n] of Object.entries(uses(key))) expect(keep[ing]).toBeGreaterThanOrEqual(n * 3);
    expect(keep.leek).toBe(Math.max(uses(CURRY).leek, uses(SALAD).leek) * 3);
  });

  test('食数を決めなければ、バッグに入る一番多い食数。1週間分より多くは残さない', () => {
    const of = (bagLimit: number | null, meals: number | null = null) => prepPlan(plan({ bagLimit, prep: { dishes: [CURRY, SALAD, DESSERT], meals, split: {} } }));
    const r = of(800);
    expect(r.keep).toBeLessThanOrEqual(800);
    expect(of(null, r.picks[0].meals + 1).keep).toBeGreaterThan(800);
    expect(of(100000).picks[0].meals).toBe(WEEK_MEALS);
    expect(of(null)).toMatchObject({ over: 0, picks: [{ meals: 7 }, { meals: 7 }, { meals: 7 }] });
  });

  test('料理が未選択でも、前の保存データでも動く', () => {
    const { prep: _, ...old } = defaultCookPlan();
    expect(prepPlan(normalize({ cook: old as CookPlan }).cook)).toMatchObject({ picks: [], rows: [], keep: 0 });
    // 料理を2種類以上選べなかったころの保存データ
    const before = normalize({ cook: { ...old, prep: { dishes: [CURRY], meals: 3 } } as unknown as CookPlan }).cook;
    expect(prepPlan(before)).toMatchObject({ picks: [{ meals: 3 }], edited: true });
  });
});

describe('同じ種類の料理を2つ以上選ぶ', () => {
  const CURRY2 = 'CUT_SUKIYAKI_CURRY';
  const two = (p: Partial<CookPlan['prep']> = {}, bagLimit: number | null = null) => plan({ bagLimit, prep: { dishes: [CURRY, SALAD, CURRY2], meals: 21, split: {}, ...p } });

  test('食数は本命を多めに分ける', () => {
    expect(splitMeals(2, 21)).toEqual([14, 7]);
    expect(splitMeals(3, 21)).toEqual([11, 5, 5]);
    expect(splitMeals(1, 7)).toEqual([7]);
    expect(splitMeals(2, 1)).toEqual([1, 0]);
  });

  test('同じ種類の中は足し、種類の間は多いほうだけ残す', () => {
    const r = prepPlan(two());
    const row = (ing: string) => r.rows.find((x) => x.ing === ing)!;
    // ねぎ: カレー 12×14 + 27×7 = 357 > サラダ 15×21 = 315
    expect(row('leek')).toMatchObject({ keep: 357 });
    // まめ: カレー 24×14 = 336 < サラダ 19×21 = 399
    expect(row('soy')).toMatchObject({ keep: 399 });
  });

  test('自動の食数はバッグに入る一番多い数', () => {
    const r = prepPlan(two({ meals: null }, 800));
    expect(r.keep).toBeLessThanOrEqual(800);
    expect(prepPlan(two({ meals: 1 + r.picks.filter((x) => x.dish.category === 'curry').reduce((a, x) => a + x.meals, 0) })).keep).toBeGreaterThan(800);
    expect(r.over).toBe(0);
  });

  test('1つの食数を手で変えても、ほかの料理の食数は動かない', () => {
    const p = two();
    const next = { ...p, prep: editMeals(p, CURRY2, 10) };
    expect(prepPlan(next).picks.map((x) => x.meals)).toEqual([14, 21, 10]);
  });

  test('入りきらないときは控えから減らし、本命を残す', () => {
    const p = two({ split: { [CURRY]: 9, [CURRY2]: 9, [SALAD]: 9 } }, 700);
    expect(prepPlan(p).over).toBeGreaterThan(0);
    const r = prepPlan({ ...p, prep: trimToBag(p) });
    const meals = Object.fromEntries(r.picks.map((x) => [x.dish.key, x.meals]));
    expect(r.keep).toBeLessThanOrEqual(700);
    expect(meals).toMatchObject({ [CURRY]: 9, [SALAD]: 9 });
    expect(meals[CURRY2]).toBeLessThan(9);
    // もう1食足すと入らない
    expect(prepPlan({ ...p, prep: { ...p.prep, split: { ...meals, [CURRY2]: meals[CURRY2] + 1 } } }).over).toBeGreaterThan(0);
    // 控えを0にしても入らなければ、本命も減らす
    const tight = { ...p, bagLimit: 100 };
    expect(prepPlan({ ...tight, prep: trimToBag(tight) }).over).toBe(0);
  });

  test('選ぶ・外す・本命の入れ替えで、その種類だけ自動に戻る', () => {
    const p = two({ split: { [CURRY]: 1, [CURRY2]: 2, [SALAD]: 3 } });
    expect(togglePrep(p.prep, CURRY)).toEqual({ dishes: [SALAD, CURRY2], meals: 21, split: { [SALAD]: 3 } });
    expect(togglePrep(p.prep, DESSERT)).toMatchObject({ dishes: [CURRY, SALAD, CURRY2, DESSERT], split: p.prep.split });
    const main = prepPlan({ ...p, prep: setMain(p.prep, CURRY2) });
    expect(main.picks.filter((x) => x.dish.category === 'curry').map((x) => [x.dish.key, x.main, x.meals])).toEqual([[CURRY2, true, 14], [CURRY, false, 7]]);
  });
});

test('鍋拡張の回数: 足りない分を1回の数で割って切り上げる', () => {
  const d = DISHES.find((x) => x.key === 'CUT_SUKIYAKI_CURRY')!; // 食材101個
  expect(potUps(d, 101, 27)).toBe(0);
  expect(potUps(d, 74, 27)).toBe(1);
  expect(potUps(d, 73, 27)).toBe(2);
  // 鍋に足せるのは200個まで
  const big = { ...d, ingredients: { leek: 300 } };
  expect(potUps(big, 99, 27)).toBe(Infinity);
  expect(potUps(big, 100, 27)).toBe(8);
  // 未入力なら出さない。鍋に入る料理は、1回の数がなくても分かる
  expect(potUps(d, null, 27)).toBeNull();
  expect(potUps(d, 69, null)).toBeNull();
  expect(potUps(d, 120, null)).toBe(0);
});
