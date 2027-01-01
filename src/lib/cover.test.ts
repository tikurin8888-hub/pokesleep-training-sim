import { describe, expect, test } from 'vitest';
import { defaultCookPlan, defaultExpectSettings, defaultSelectSettings, newIvEntry, type IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { buildIv, calcLevel } from './expect';
import { GOOD_SUBS, coverage, plannedIngredients, wantedList } from './cover';

const s = defaultExpectSettings(), sel = defaultSelectSettings();
const run = (box: IvEntry[], planned: string[] = []) => coverage(box, 60, s, sel, new Set(planned), 'plain');
const abb = (box: IvEntry[]) => coverage(box, 60, s, sel, new Set());
const of = (box: IvEntry[], ing: string) => run(box).find((c) => c.ing === ing)!;
const mk = (pokemon: string, currentLv: number, p: Partial<IvEntry> = {}) => newIvEntry(pokemon, { currentLv, targetLv: currentLv, ...p });

describe('食材要員の過不足', () => {
  test('ボックスが空なら、全部の食材がいない。候補の数は1匹ずつの計算と同じ', () => {
    const all = run([]);
    expect(all.length).toBeGreaterThanOrEqual(19);
    expect(all.every((c) => c.state === 'none' && c.catches.length > 0)).toBe(true);
    const x = all.find((c) => c.ing === 'honey')!.catches[0];
    const r = calcLevel(buildIv(mk(x.form, 60, { ingredient: x.ingredient })), s);
    expect(x.base).toBe('Bulbasaur');
    expect(r.ingredients.find((i) => i.name === 'honey')!.count).toBeCloseTo(x.count, 6);
  });
  test('Lv60の担当がいれば足りている。育てていないだけなら、育てれば足りる', () => {
    expect(of([mk('Venusaur', 60)], 'honey')).toMatchObject({ state: 'ok', catches: [] });
    const low = of([mk('Bulbasaur', 10)], 'honey');
    expect(low).toMatchObject({ state: 'grow', catches: [] });
    expect(low.carriers[0].now).toBeLessThan(low.carriers[0].grown);
  });
  test('育てても補正なしの子に負けるなら、捕まえる候補を出す', () => {
    const c = of([mk('Venusaur', 60, { ingredient: 'ABC', nature: 'Adamant' })], 'honey');
    expect(c.state).toBe('weak');
    expect(c.catches[0]).toMatchObject({ base: 'Bulbasaur', ingredient: 'AAA', owned: 1 });
    expect(c.catches.every((x) => x.count >= c.carriers[0].grown * 1.1)).toBe(true);
  });
  test('ABBの候補は、良いサブスキル付きの1匹の計算と同じ。足りない食材の判定は変わらない', () => {
    const all = abb([]);
    for (const c of all) for (const x of c.catches) {
      const at = (subs: string[]) => calcLevel(buildIv(mk(x.form, 60, { ingredient: 'ABB', subSkills: [subs[0] ?? null, subs[1] ?? null, null, null, null] })), s).ingredients.find((i) => i.name === c.ing)!.count;
      expect(x.ingredient).toBe('ABB');
      expect(x.count).toBeCloseTo(at(GOOD_SUBS), 6);
      expect(x.bare).toBeCloseTo(at([]), 6);
    }
    const box = [mk('Venusaur', 60), mk('Charizard', 40, { ingredient: 'ABC' })];
    const state = (cs: { ing: string; state: string }[]) => cs.map((c) => c.ing + c.state);
    expect(state(abb(box))).toEqual(state(run(box)));
  });
  test('大きさ違いは1つにまとめ、季節限定の姿は出さない', () => {
    const all = run([]);
    expect(all.find((c) => c.ing === 'pumpkin')!.catches.map((x) => x.base.split(' ')[0])).toEqual([...new Set(all.find((c) => c.ing === 'pumpkin')!.catches.map((x) => x.base.split(' ')[0]))]);
    expect(all.flatMap((c) => c.catches).some((x) => /Holiday|Halloween/.test(x.form))).toBe(false);
  });
  test('料理で使う食材を先に並べ、捕まえたい子は足りない食材を多く埋める順', () => {
    const planned = plannedIngredients({ ...defaultCookPlan(), dishes: [{ key: 'FANCY_APPLE_CURRY', meals: 7 }] }, DISHES);
    expect([...planned]).toEqual(['apple']);
    const all = run([], ['apple']);
    expect(all[0].ing).toBe('apple');
    const w = wantedList(all);
    expect(new Set(w.map((x) => x.base)).size).toBe(w.length);
    expect(w[0].ings.length).toBeGreaterThan(1);
    expect(wantedList(run([mk('Venusaur', 60)])).every((x) => x.ings.every((i) => i.ing !== 'honey'))).toBe(true);
  });
});
