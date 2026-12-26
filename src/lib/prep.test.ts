import { describe, expect, test } from 'vitest';
import { defaultCookPlan, type CookPlan } from '../model';
import { DISHES } from '../data/recipes';
import { normalize } from './storage';
import { WEEK_MEALS, prepPlan, togglePrep } from './prep';

const CURRY = 'NINJA_CURRY', SALAD = 'NINJA_SALAD', DESSERT = 'LEAF_TORNADO_SMOOTHIE';
const plan = (p: Partial<CookPlan>): CookPlan => ({ ...defaultCookPlan(), ...p });
const uses = (key: string) => DISHES.find((d) => d.key === key)!.ingredients as Record<string, number>;

describe('来週の備蓄', () => {
  test('どの種類の週でも、残した分だけで選んだ食数を作れる。共通の食材は多いほうだけ残す', () => {
    const r = prepPlan(plan({ bagLimit: 800, prep: { dishes: [CURRY, SALAD, DESSERT], meals: 3 } }));
    const keep = Object.fromEntries(r.rows.map((x) => [x.ing, x.keep]));
    for (const key of [CURRY, SALAD, DESSERT]) for (const [ing, n] of Object.entries(uses(key))) expect(keep[ing]).toBeGreaterThanOrEqual(n * 3);
    expect(keep.leek).toBe(Math.max(uses(CURRY).leek, uses(SALAD).leek) * 3);
  });

  test('食数を決めなければ、バッグに入る一番多い食数。1週間分より多くは残さない', () => {
    const of = (bagLimit: number | null, meals: number | null = null) => prepPlan(plan({ bagLimit, prep: { dishes: [CURRY, SALAD, DESSERT], meals } }));
    const r = of(800);
    expect(r.keep).toBeLessThanOrEqual(800);
    expect(of(null, r.meals + 1).keep).toBeGreaterThan(800);
    expect(of(100000).meals).toBe(WEEK_MEALS);
    expect(of(null)).toMatchObject({ fits: null, meals: 7 });
  });

  test('残す分を超えた手持ちは今週使ってよい。今の手持ちで作れる食数も出す', () => {
    const r = prepPlan(plan({ stock: { avocado: 40, tomato: 32, milk: 28, coffee: 9 }, prep: { dishes: [DESSERT], meals: 1 } }));
    expect(r.now[0].meals).toBe(2);
    expect(r.free.map((x) => [x.ing, x.have - x.keep]).sort()).toEqual([['avocado', 22], ['coffee', 9], ['milk', 14], ['tomato', 16]]);
  });

  test('料理は種類ごとに1つ。料理が未選択でも、前の保存データでも動く', () => {
    expect(togglePrep([CURRY, SALAD], 'FANCY_APPLE_CURRY')).toEqual([SALAD, 'FANCY_APPLE_CURRY']);
    expect(togglePrep([CURRY, SALAD], SALAD)).toEqual([CURRY]);
    const { prep: _, ...old } = defaultCookPlan();
    expect(prepPlan(normalize({ cook: old as CookPlan }).cook)).toMatchObject({ meals: 0, rows: [], keep: 0 });
  });
});
