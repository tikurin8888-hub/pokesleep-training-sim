import { describe, expect, test } from 'vitest';
import { defaultExpectSettings, defaultSelectSettings, newIvEntry, type IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { INGREDIENT_JA } from '../data/expectLabels';
import { INGREDIENT_TYPES, calcLevel, targetIv } from './expect';
import { dishFor, evaluate, findIdeal, heavySteps, lineMeals, topPercent } from './select';

const run = (e: IvEntry, sel = defaultSelectSettings(), s = defaultExpectSettings()) => {
  const g = heavySteps(e, s);
  for (;;) { const r = g.next(); if (r.done) return evaluate(e, r.value, sel); }
};
const lv60 = { currentLv: 60, targetLv: 60 };

describe('料理データ', () => {
  test('合計食材数が攻略サイトの値と一致', () => {
    const total = (name: string) => Object.values(DISHES.find((d) => d.name === name)!.ingredients).reduce((a, b) => a + b, 0);
    expect(total('しんりょくアボカドグラタン')).toBe(115);
    expect(total('とびはねるカレーうどん')).toBe(112);
    expect(total('じならしワカモレチップス')).toBe(105);
    expect(total('ドキドキこわいかおパンケーキ')).toBe(103);
    expect(total('ドオーのエクレア')).toBe(102);
    expect(total('くさむすびサラダラップ')).toBe(121);
  });
  test('全食材に料理があり、キーと名前は重複しない', () => {
    for (const ing of Object.keys(INGREDIENT_JA)) expect(dishFor(ing, defaultSelectSettings()), ing).not.toBeNull();
    expect(new Set(DISHES.map((d) => d.key)).size).toBe(DISHES.length);
    expect(new Set(DISHES.map((d) => d.name)).size).toBe(DISHES.length);
  });
  test('初期値はその食材を一番多く使う料理で、選び直せる', () => {
    const sel = defaultSelectSettings();
    expect(dishFor('honey', sel)!.name).toBe('みつあつめチョコワッフル');
    expect(dishFor('honey', { ...sel, dishes: { honey: 'CRAFT_SODA_POP' } })!.name).toBe('クラフトサイコソーダ');
  });
});

describe('神個体', () => {
  const s = { ...defaultExpectSettings(), useRecipe: true };
  test('食材構成を先に決めても、全構成の総当たりと同じ値になる', () => {
    for (const p of ['Venusaur', 'Gengar', 'Raichu']) {
      const iv = targetIv(newIvEntry(p, lv60));
      for (const ing of [iv.pokemon.ing1.name, iv.pokemon.ing2.name]) {
        const got = findIdeal(iv, { kind: 'ing', ing }, s).value;
        // 見つかった個体のサブスキル・性格で食材構成だけ変えても上回らない
        const best = findIdeal(iv, { kind: 'ing', ing }, s);
        for (const ingredient of INGREDIENT_TYPES) {
          const e = newIvEntry(p, { ...lv60, nature: best.nature, subSkills: [...best.subSkills, null, null].slice(0, 5), ingredient });
          const v = calcLevel(targetIv(e), s).ingredients.find((x) => x.name === ing)?.count ?? 0;
          expect(v).toBeLessThanOrEqual(got + 1e-6);
        }
      }
    }
  });
  test('神個体そのものは100%、ランダムな個体は100%を超えない', () => {
    const iv = targetIv(newIvEntry('Venusaur', lv60));
    const best = findIdeal(iv, { kind: 'ing', ing: 'honey' }, s);
    const e = newIvEntry('Venusaur', { ...lv60, nature: best.nature, subSkills: [...best.subSkills, null, null].slice(0, 5), ingredient: best.ingredient });
    const r = run(e);
    expect(r.ings.find((x) => x.name === 'honey')!.god).toBeCloseTo(100, 5);
    const all = ['Ingredient Finder M', 'Ingredient Finder S', 'Helping Speed M', 'Helping Speed S', 'Helping Bonus', 'Inventory Up L', 'Inventory Up M', 'Inventory Up S', 'Berry Finding S', 'Energy Recovery Bonus'];
    for (const nature of ['Quiet', 'Mild', 'Rash', 'Brave', 'Relaxed']) for (let i = 0; i < all.length; i++) {
      const subSkills = [all[i], all[(i + 1) % 10], all[(i + 3) % 10], null, null];
      const v = calcLevel(targetIv(newIvEntry('Venusaur', { ...lv60, nature, subSkills })), s).ingredients.find((x) => x.name === 'honey')!.count;
      expect(v).toBeLessThanOrEqual(best.value + 1e-6);
    }
  });
});

describe('判定', () => {
  const good = newIvEntry('Venusaur', { ...lv60, nature: 'Quiet', subSkills: ['Ingredient Finder M', 'Helping Speed M', 'Ingredient Finder S', null, null] });
  const bad = newIvEntry('Venusaur', { ...lv60, nature: 'Adamant', subSkills: ['Sleep EXP Bonus', 'Skill Trigger S', 'Dream Shard Bonus', null, null], ingredient: 'ABC' });

  test('食数が合格ライン以上なら合格。%と食数のどちらでも決められる', () => {
    expect(lineMeals({ value: 80, unit: 'pct' })).toBeCloseTo(2.4);
    const r = run(good);
    expect(r.main!.meals).toBeCloseTo(r.main!.count / 38);
    expect(r.grade).toBe('pass');
  });
  test('食数が足りなくても神個体に近ければ near', () => {
    expect(run(good, { ...defaultSelectSettings(), defaultLine: { value: 9, unit: 'meal' } }).grade).toBe('near');
  });
  test('食材が弱く総合も低い個体は見送り', () => {
    const r = run(bad);
    expect(r.topPct).toBeGreaterThan(50);
    expect(r.grade).toBe('skip');
  });
  test('食材確率M＋性格にきのみの数Sと所持数Lを持つ個体は、ない個体より総合が上位', () => {
    const mk = (a: string, b: string) => run(newIvEntry('Venusaur', { ...lv60, nature: 'Quiet', subSkills: ['Ingredient Finder M', a, b, null, null] }));
    expect(mk('Berry Finding S', 'Inventory Up L').topPct).toBeLessThan(mk('Sleep EXP Bonus', 'Dream Shard Bonus').topPct);
  });
  test('きのみ・スキル得意は得意分野の神個体比で見る', () => {
    const b = run(newIvEntry('Raichu', { ...lv60, nature: 'Adamant', subSkills: ['Berry Finding S', 'Helping Speed M', 'Helping Bonus', null, null] }));
    expect(b.specialty).toBe('berry');
    expect(b.roleGod!).toBeGreaterThan(95);
    expect(b.grade).toBe('pass');
    const k = run(newIvEntry('Wigglytuff', { ...lv60, nature: 'Sassy', subSkills: ['Skill Trigger M', 'Helping Speed M', 'Skill Trigger S', null, null] }));
    expect(k.specialty).toBe('skill');
    expect(k.roleGod!).toBeGreaterThan(95);
    expect(k.grade).toBe('pass');
  });
  test('きのみ得意は食数が足りていても、それだけでは合格にならない', () => {
    const r = run(newIvEntry('Raichu', { ...lv60, nature: 'Quiet', subSkills: ['Sleep EXP Bonus', 'Dream Shard Bonus', 'Skill Trigger S', null, null] }),
      { ...defaultSelectSettings(), defaultLine: { value: 1, unit: 'meal' }, topPct: 1 });
    expect(r.main!.meals).toBeGreaterThan(r.main!.line);
    expect(r.grade).toBe('skip');
  });
  test('進化させる個体は進化後で評価し、結果は毎回同じ', () => {
    const e = newIvEntry('Bulbasaur', { currentLv: 10, targetLv: 60, evolveTo: 'Venusaur' });
    expect(run(e).result.pokemon).toBe('Venusaur');
    expect(run(e).topPct).toBe(run(e).topPct);
    expect(run(e).missingSubs).toBe(true);
  });
  test('上位%', () => {
    expect(topPercent([4, 3, 2, 1], 5)).toBe(0);
    expect(topPercent([4, 3, 2, 1], 0)).toBe(100);
    expect(topPercent([4, 3, 2, 1], 2.5)).toBe(50);
  });
});
