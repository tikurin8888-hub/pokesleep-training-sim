import { describe, expect, test } from 'vitest';
import { defaultCookPlan, type CookPlan } from '../model';
import { DISHES } from '../data/recipes';
import { normalize } from './storage';
import { editMeals, potSize, potUps, prepPlan, togglePrep } from './prep';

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

  test('バッグにあと何個入るか、何個多いかを出す', () => {
    const { keep } = prepPlan(three());
    expect(prepPlan(three()).room).toBeNull();
    expect(prepPlan(three(keep + 30)).room).toBe(30);
    expect(prepPlan(three(keep - 5)).room).toBe(-5);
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

describe('鍋拡張', () => {
  const d = DISHES.find((x) => x.key === 'CUT_SUKIYAKI_CURRY')!; // 食材101個
  const pot = (p: Partial<CookPlan>) => plan({ pot: 69, potUp: 27, ...p });

  test('回数は、入るようになるまで足した数', () => {
    expect(potUps(d, pot({ pot: 101 }))).toBe(0);
    expect(potUps(d, pot({ pot: 74 }))).toBe(1);
    expect(potUps(d, pot({ pot: 73 }))).toBe(2);
    // 鍋に足せるのは200個まで
    const big = { ...d, ingredients: { leek: 300 } };
    expect(potUps(big, pot({ pot: 99 }))).toBe(Infinity);
    expect(potUps(big, pot({ pot: 100 }))).toBe(8);
    // 未入力なら出さない。鍋に入る料理は、1回の数がなくても分かる
    expect(potUps(d, pot({ pot: null }))).toBeNull();
    expect(potUps(d, pot({ potUp: null }))).toBeNull();
    expect(potUps(d, pot({ pot: 120, potUp: null }))).toBe(0);
  });

  test('イベントは元の容量だけ、キャンチケは拡張した分にも掛かる。端数は切り上げる', () => {
    // wikiwiki「料理パワーアップ」の例: (33+10)×1.5 = 64.5 → 65
    expect(potSize(33, pot({ potTicket: true }), 10)).toBe(65);
    expect(potSize(33, pot({ potTicket: true, potEvent: 2 }), 10)).toBe(114);
    expect(potSize(69, pot({ potEvent: 1.6 }))).toBe(111);
    expect(potSize(75, pot({ potEvent: 1.6 }))).toBe(120);
    expect(potUps(d, pot({ potTicket: true }))).toBe(0);
    expect(potUps(d, pot({ pot: 57, potTicket: true }))).toBe(1);
    expect(potUps(d, pot({ potEvent: 1.6 }))).toBe(0);
  });
});
