import { describe, expect, test } from 'vitest';
import { defaultCookPlan, defaultExpectSettings, defaultSelectSettings, newIvEntry, type IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { buildIv, calcLevel } from './expect';
import { itemPlans, GOOD_ING, berryLacks, condsOf, goalKey, goalSteps, goalsOf, ingredientLacks, plannedIngredients, wantedList, type GoalAsk } from './adopt';

const s = defaultExpectSettings(), sel = defaultSelectSettings();
const ings = (box: IvEntry[], planned: string[] = [], pct = 70) => ingredientLacks(box, pct, s, sel, new Set(planned));
const ing = (box: IvEntry[], id: string, pct = 70) => ings(box, [], pct).find((c) => c.id === id)!;
const berry = (box: IvEntry[], id: string) => berryLacks(box, 70, s).find((c) => c.id === id)!;
const mk = (pokemon: string, currentLv: number, subs: string[] = [], p: Partial<IvEntry> = {}) =>
  newIvEntry(pokemon, { currentLv, targetLv: currentLv, subSkills: [0, 1, 2, 3, 4].map((i) => subs[i] ?? null), ...p });
const count = (form: string, comp: string, subs: string[], nature: string, id: string) =>
  calcLevel(buildIv(mk(form, 60, subs, { ingredient: comp, nature })), s).ingredients.find((i) => i.name === id)!.count;

describe('食材の担当', () => {
  test('合格ラインは、一番使う料理の1日3食分の70%。候補の条件は、どれもラインに届く', () => {
    const honey = ing([], 'honey');
    expect(honey).toMatchObject({ state: 'none', need: 38 * 3, lowered: false });
    expect(honey.line).toBeCloseTo(38 * 3 * 0.7);
    for (const l of ings([])) {
      expect(l.catches.length, l.id).toBeGreaterThan(0);
      for (const c of l.catches) for (const o of c.comps) {
        expect(o.count).toBeCloseTo(count(c.form, o.comp, GOOD_ING, 'Serious', l.id), 6);
        expect(o.reach.length).toBeGreaterThan(0);
        for (const r of o.reach) expect(count(c.form, o.comp, r.subs, r.nature === 'ing' ? 'Quiet' : r.nature === 'speed' ? 'Brave' : 'Serious', l.id)).toBeGreaterThanOrEqual(l.line - 1e-9);
      }
    }
  });
  test('誰も届かない食材は、一番多く集める子を基準にする', () => {
    expect(ing([], 'tail').lowered).toBe(true);
    expect(ing([], 'tail').line).toBeLessThan(ing([], 'tail').need * 0.7);
  });
  test('育っていれば足りている、育てていないだけなら育てれば届く、素質が足りなければ弱い', () => {
    expect(ing([mk('Venusaur', 60, GOOD_ING)], 'honey')).toMatchObject({ state: 'ok', catches: [] });
    expect(ing([mk('Bulbasaur', 10, GOOD_ING)], 'honey')).toMatchObject({ state: 'grow', catches: [] });
    expect(ing([mk('Venusaur', 60)], 'honey')).toMatchObject({ state: 'weak' });
    expect(ing([mk('Venusaur', 60)], 'honey').catches[0]).toMatchObject({ base: 'Bulbasaur', owned: 1 });
  });
});

describe('リージョンフォームと分岐進化', () => {
  const clod = (box: IvEntry[]) => ing(box, 'cacao').catches.find((c) => c.form === 'Clodsire');
  test('ヌオーやふつうのウパーは、ドオーの数に入れない', () => {
    expect(clod([mk('Quagsire', 40), mk('Wooper', 10)])).toMatchObject({ base: 'Wooper (Paldea)', owned: 0 });
    expect(clod([mk('Quagsire', 40), mk('Wooper (Paldea)', 10)])).toMatchObject({ owned: 1 });
  });
  test('同じ系統でも、別の姿に進化した子・進化させる子は数えない', () => {
    const grass = (box: IvEntry[]) => berryLacks(box, 90, s).flatMap((l) => l.catches).find((c) => c.form === 'Leafeon' || c.form === 'Espeon' || c.form === 'Sylveon' || c.form === 'Jolteon' || c.form === 'Umbreon');
    const target = grass([])!.form;
    expect(grass([mk('Vaporeon', 30), mk('Eevee', 10, [], { evolveTo: 'Vaporeon' })])!.owned).toBe(0);
    expect(grass([mk('Eevee', 10, [], { evolveTo: target })])!.owned).toBe(1);
  });
});

describe('銀種・ミント', () => {
  const at = (e: IvEntry, id: string) => calcLevel(buildIv({ ...e, currentLv: 60 }), s).ingredients.find((i) => i.name === id)!.count;
  test('確実に届く・確率で届く・ミントで届くを見分ける', () => {
    const sure = ing([mk('Venusaur', 60, ['Ingredient Finder S'], { nature: 'Serious' })], 'honey');
    expect(sure.state).toBe('item');
    expect(sure.carriers[0].items).toMatchObject([{ seeds: 1, mint: false, chance: 1, hits: ['Ingredient Finder S'] }]);
    expect(sure.carriers[0].items[0].value).toBeCloseTo(at(mk('Venusaur', 60, ['Ingredient Finder M']), 'honey'), 6);
    expect(sure.catches.length).toBeGreaterThan(0);
    const half = ing([mk('Venusaur', 60, ['Ingredient Finder S', 'Skill Trigger S'])], 'honey').carriers[0].items;
    expect(half).toMatchObject([{ seeds: 1, chance: 0.5 }]);
    // 先に開く枠だけのうちに使えば確実
    const early = ing([mk('Bulbasaur', 12, ['Ingredient Finder S', 'Skill Trigger S'])], 'honey').carriers[0].items;
    expect(early).toMatchObject([{ seeds: 1, chance: 1, lv: 12 }]);
    const mint = ing([mk('Venusaur', 60, ['Ingredient Finder M'], { nature: 'Adamant' })], 'honey');
    expect(mint.carriers[0].items).toMatchObject([{ seeds: 0, mint: true, chance: 1 }]);
  });
  test('道具を使っても届かなければ弱いまま。育てるだけで届く子には出さない', () => {
    expect(ing([mk('Venusaur', 60, ['Skill Trigger S'])], 'honey')).toMatchObject({ state: 'weak', carriers: [{ items: [] }] });
    expect(ing([mk('Bulbasaur', 10, GOOD_ING)], 'honey').carriers[0].items).toEqual([]);
  });
  test('銀種2個は、2個とも当たる確率になる', () => {
    const e = mk('Venusaur', 60, ['Ingredient Finder S', 'Helping Speed S', 'Skill Trigger S']);
    const score = (x: IvEntry) => Number(x.subSkills.includes('Ingredient Finder M')) + Number(x.subSkills.includes('Helping Speed M'));
    const [p] = itemPlans(e, 2, score);
    expect(p.seeds).toBe(2);
    expect(p.chance).toBeCloseTo(1 / 3);
  });
});

describe('きのみの担当', () => {
  test('水がいなければオーダイル、ひこうがいなければドードリオが一番上の候補', () => {
    expect(berry([], 'water').catches[0]).toMatchObject({ base: 'Totodile', form: 'Feraligatr' });
    expect(berry([], 'flying').catches[0]).toMatchObject({ base: 'Doduo', form: 'Dodrio' });
    expect(berryLacks([], 70, s)).toHaveLength(18);
  });
  test('食材得意は担当に数えず、エナジーチャージ系・きのみバースト系は数える', () => {
    expect(berry([mk('Blastoise', 60)], 'water').state).toBe('none');
    expect(berry([mk('Golduck', 60, ['Skill Trigger M', 'Helping Speed M'])], 'water').state).toBe('ok');
    expect(berry([mk('Sceptile', 60, ['Skill Trigger M', 'Helping Speed M'], { skillLevel: 3 })], 'grass').state).toBe('ok');
    expect(berry([mk('Totodile', 10, ['Berry Finding S'])], 'water').state).toBe('grow');
  });
});

describe('捕まえたい順と、妥協・終了ライン', () => {
  test('1匹で複数を補える子をまとめ、作る料理で使う食材を先に並べる', () => {
    const planned = plannedIngredients({ ...defaultCookPlan(), dishes: [{ key: 'FANCY_APPLE_CURRY', meals: 7 }] }, DISHES);
    const list = ings([], [...planned]);
    expect(list[0].id).toBe('apple');
    const w = wantedList([...list, ...berryLacks([], 70, s)]);
    expect(new Set(w.map((x) => x.form)).size).toBe(w.length);
    expect(w[0].reasons.length).toBeGreaterThan(1);
    const berries = wantedList(berryLacks([], 70, s)).slice(0, 18).map((x) => x.type);
    expect(new Set(berries).size).toBe(18); // 先に全部のタイプが1匹ずつ並ぶ
    expect(w.some((x) => /Holiday|Halloween|Captain|Low Key/.test(x.form))).toBe(false);
  });
  test('条件は少ない順に並び、終了は妥協より条件が少なくならない', () => {
    const size = (c: { subs: string[]; nature: unknown }) => c.subs.length + (c.nature ? 1 : 0);
    expect(condsOf('ing').map(size)).toEqual(condsOf('ing').map(size).sort((a, b) => a - b));
    const asks: GoalAsk[] = [{ form: 'Feraligatr', kind: 'berry', type: 'water' }, { form: 'Golem', kind: 'ing', type: 'rock', ing: 'potato', comp: 'ABB' }];
    for (const a of asks) {
      const key = goalKey(a, s, sel);
      const g = goalSteps(a, key, s, sel);
      while (!g.next().done);
      const { settle, stop } = goalsOf(key)!;
      expect(settle.length).toBeGreaterThan(0);
      expect(size(stop[0])).toBeGreaterThanOrEqual(size(settle[0]));
    }
    expect(goalsOf(goalKey(asks[0], s, sel))!.settle[0].subs).toEqual(['Berry Finding S']);
  });
});
