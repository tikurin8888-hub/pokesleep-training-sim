import { describe, expect, test } from 'vitest';
import { defaultCookPlan, type CookPlan } from '../model';
import { DISHES } from '../data/recipes';
import { normalize } from './storage';
import { editMeals, potUps, prepPlan, togglePrep } from './prep';

const CURRY = 'NINJA_CURRY', CURRY2 = 'CUT_SUKIYAKI_CURRY', SALAD = 'NINJA_SALAD';
const plan = (p: Partial<CookPlan>): CookPlan => ({ ...defaultCookPlan(), ...p });

describe('来週の備蓄', () => {
  const three = (bagLimit: number | null = null) => plan({ bagLimit, stock: { leek: 60 }, prep: { dishes: [CURRY, SALAD, CURRY2], meals: null, split: { [CURRY]: 14, [CURRY2]: 7, [SALAD]: 21 } } });

  test('同じ種類の中は足し、種類の間は多いほうだけにする', () => {
    const row = (ing: string) => prepPlan(three()).rows.find((x) => x.ing === ing)!;
    // ねぎ: カレー 12×14 + 27×7 = 357 > サラダ 15×21 = 315
    expect(row('leek')).toMatchObject({ keep: 357, have: 60 });
    // まめ: カレー 24×14 = 336 < サラダ 19×21 = 399
    expect(row('soy')).toMatchObject({ keep: 399 });
  });

  test('バッグの上限より多い分を出す', () => {
    const { keep } = prepPlan(three());
    expect(prepPlan(three()).over).toBe(0);
    expect(prepPlan(three(keep)).over).toBe(0);
    expect(prepPlan(three(keep - 5)).over).toBe(5);
  });

  test('選ぶと7食から始まり、変えても外しても、ほかの料理の食数は動かない', () => {
    const meals = (prep: CookPlan['prep']) => prepPlan(plan({ prep })).picks.map((x) => [x.dish.key, x.meals]);
    const a = togglePrep(three().prep, CURRY);
    expect(meals(a)).toEqual([[SALAD, 21], [CURRY2, 7]]);
    const b = togglePrep(editMeals(a, CURRY2, 3), CURRY);
    expect(meals(b)).toEqual([[SALAD, 21], [CURRY2, 3], [CURRY, 7]]);
  });

  test('料理が未選択でも、前の保存データでも動く', () => {
    const { prep: _, ...old } = defaultCookPlan();
    expect(prepPlan(normalize({ cook: old as CookPlan }).cook)).toMatchObject({ picks: [], rows: [], keep: 0 });
    // 食数が全部の料理で共通だったころの保存データ
    const before = (meals: number | null) => prepPlan(normalize({ cook: { ...old, prep: { dishes: [CURRY], meals } } as unknown as CookPlan }).cook).picks[0].meals;
    expect(before(3)).toBe(3);
    expect(before(null)).toBe(7);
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
