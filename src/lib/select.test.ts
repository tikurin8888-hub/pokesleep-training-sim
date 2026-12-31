import { describe, expect, test } from 'vitest';
import { defaultExpectSettings, defaultSelectSettings, newIvEntry, type IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { INGREDIENT_JA } from '../data/expectLabels';
import { INGREDIENT_TYPES, calcLevel, targetIv } from './expect';
import { compareEvals } from './rank';
import { dishFor, evaluate, findIdeal, heavySteps, lineMeals, mateGain, oneIn, stopLine, topPercent } from './select';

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
    expect(r.main!.passed).toBe(true);
    expect(r.grade).toBe('stop');
  });
  test('良い子がすぐ見つかり総合も低い個体は続行', () => {
    const r = run(bad);
    expect(r.topPct).toBeGreaterThan(50);
    expect(r.roleOneIn).toBeLessThan(30);
    expect(r.grade).toBe('go');
  });
  test('境目の匹数を変えると目安が変わる', () => {
    const e = newIvEntry('Raichu', { ...lv60, subSkills: ['Berry Finding S', 'Skill Trigger S', 'Inventory Up S', null, null] });
    const sel = { ...defaultSelectSettings(), topPct: 1 };
    expect(run(e, sel).grade).toBe('settle');
    expect(run(e, { ...sel, stopBeyond: 40 }).grade).toBe('stop');
    expect(run(e, { ...sel, goWithin: 140 }).grade).toBe('go');
  });
  test('続行になる子でも、合格ラインに届けば妥協', () => {
    const e = newIvEntry('Venusaur', { ...lv60, subSkills: ['Skill Trigger S', 'Sleep EXP Bonus', 'Helping Speed S', null, null] });
    const sel = { ...defaultSelectSettings(), topPct: 1 };
    expect(run(e, { ...sel, defaultLine: { value: 9, unit: 'meal' } }).grade).toBe('go');
    expect(run(e, { ...sel, defaultLine: { value: 1, unit: 'meal' } }).grade).toBe('settle');
  });
  test('ABCできのみの数Sのカイリュー: 食材では続行でも、総合が飛び抜けていれば終了', () => {
    const mk = (nature: string, ...a: string[]) => run(newIvEntry('Dragonite', { ...lv60, nature, skillLevel: 3, ingredient: 'ABC', subSkills: [...a, 'Skill Trigger S', 'Dream Shard Bonus', 'Sleep EXP Bonus'].slice(0, 3).concat([null!, null!]) }));
    expect(mk('Serious', 'Berry Finding S').grade).toBe('go');
    expect(mk('Quiet', 'Berry Finding S').grade).toBe('settle');
    const r = mk('Serious', 'Berry Finding S', 'Helping Speed M');
    expect(r.roleOneIn).toBeLessThan(30);
    expect(r.totalOneIn!).toBeGreaterThan(150);
    expect(r.grade).toBe('stop');
  });
  test('おてつだいボーナスは、仲間4匹が速くなる分も総合力に入り、役割には入らない', () => {
    const mk = (sub: string, p = {}) => run(newIvEntry('Venusaur', { ...lv60, subSkills: [sub, null, null, null, null], ...p }));
    const bonus = mk('Helping Bonus'), speed = mk('Helping Speed S');
    expect(bonus.result.total).toBeLessThan(speed.result.total);
    expect(bonus.power).toBeCloseTo(bonus.result.total + bonus.teamGain);
    expect(bonus.topPct).toBeLessThan(speed.topPct);
    expect(bonus.roleOneIn).toBeLessThanOrEqual(speed.roleOneIn);
    expect(speed.teamGain).toBe(0);
    // まだ開いていない枠の分は入れない
    expect(mk('Sleep EXP Bonus', { subSkills: [null, null, null, 'Helping Bonus', null] }).teamGain).toBe(0);
  });
  test('仲間4匹が速くなる分は、ほかにおてつだいボーナスがいるほど少し大きい', () => {
    const s = { ...defaultExpectSettings(), useRecipe: true };
    const g = [0, 1, 2, 3, 4].map((helpBonusCount) => mateGain(60, { ...s, helpBonusCount }));
    // 4匹の合計の 1/0.95 - 1 = 5.3% ほど
    const sum = 4 * calcLevel(targetIv(newIvEntry('Venusaur', lv60)), s).total;
    expect(g[0] / sum).toBeGreaterThan(0.03);
    expect(g[0] / sum).toBeLessThan(0.08);
    for (let i = 1; i < 5; i++) { expect(g[i]).toBeGreaterThan(g[i - 1]); expect(g[i]).toBeLessThan(g[0] * 1.5); }
  });
  test('1割以上良い子が何匹に1匹か', () => {
    expect(oneIn([12, 11, 10, 9], 10)).toBe(2);
    expect(oneIn([12, 11, 10, 9], 12)).toBe(Infinity);
    expect(oneIn([5, 0, 0, 0], 0)).toBe(4);
  });
  test('食材確率M＋性格にきのみの数Sと所持数Lを持つ個体は、ない個体より総合が上位', () => {
    const mk = (a: string, b: string) => run(newIvEntry('Venusaur', { ...lv60, nature: 'Quiet', subSkills: ['Ingredient Finder M', a, b, null, null] }));
    expect(mk('Berry Finding S', 'Inventory Up L').topPct).toBeLessThan(mk('Sleep EXP Bonus', 'Dream Shard Bonus').topPct);
  });
  test('きのみ・スキル得意は得意分野の神個体比で見る', () => {
    const b = run(newIvEntry('Raichu', { ...lv60, nature: 'Adamant', subSkills: ['Berry Finding S', 'Helping Speed M', 'Helping Bonus', null, null] }));
    expect(b.specialty).toBe('berry');
    expect(b.roleGod!).toBeGreaterThan(95);
    expect(b.grade).toBe('stop');
    const k = run(newIvEntry('Wigglytuff', { ...lv60, nature: 'Sassy', subSkills: ['Skill Trigger M', 'Helping Speed M', 'Skill Trigger S', null, null] }));
    expect(k.specialty).toBe('skill');
    expect(k.roleGod!).toBeGreaterThan(95);
    expect(k.grade).toBe('stop');
  });
  test('スキル得意: 補正なしの性格でも、スキル確率Mだけなら妥協、もう1つ良いものがあれば終了に近づく', () => {
    const mk = (p: string, ...a: string[]) => run(newIvEntry(p, { ...lv60, subSkills: [...a, null, null, null, null, null].slice(0, 5), skillLevel: 3 + (a.includes('Skill Level Up M') ? 2 : 0) }));
    expect(mk('Gardevoir', 'Skill Trigger M')).toMatchObject({ grade: 'settle', skillBy: 'count' });
    expect(mk('Gardevoir', 'Skill Trigger M', 'Helping Bonus')).toMatchObject({ grade: 'stop', skillBy: 'team' });
    expect(mk('Gardevoir', 'Skill Trigger M', 'Skill Level Up M')).toMatchObject({ grade: 'stop', skillBy: 'effect' });
    expect(mk('Gardevoir', 'Skill Trigger M', 'Helping Speed M').grade).toBe('settle');
    for (const x of ['Helping Bonus', 'Skill Level Up M', 'Skill Trigger S', 'Helping Speed M']) expect(mk('Gardevoir', x).grade, x).toBe('go');
  });
  test('仲間にしにくいポケモンほど、早めに終了にする（進化前のフレンドポイントで見る）', () => {
    const sel = defaultSelectSettings();
    expect(['Gardevoir', 'Dragonite', 'Drapion', 'Mismagius', 'Raikou', 'Latios'].map((p) => stopLine(p, sel))).toEqual([150, 150, 150, 100, 40, 40]);
    expect(stopLine('Raikou', { ...sel, stopBeyond: 30 })).toBe(30);
    const e = newIvEntry('Raikou', { ...lv60, subSkills: ['Skill Trigger M', 'Helping Speed M', null, null, null] });
    expect(run(e)).toMatchObject({ grade: 'stop', stopAt: 40 });
    expect(run(e, { ...sel, stopFp30: 150 }).grade).toBe('settle');
  });
  test('きのみバースト持ちのスキル得意は、回数でなく、きのみ＋スキルのエナジーで見る', () => {
    const mk = (nature: string, ...a: string[]) => run(newIvEntry('Sceptile', { ...lv60, nature, skillLevel: 3, subSkills: [...a, null, null, null, null, null].slice(0, 5) }));
    const berry = mk('Serious', 'Berry Finding S'), often = mk('Sassy', 'Skill Trigger M', 'Skill Trigger S');
    expect(berry.specialty).toBe('burst');
    expect(berry.roleNow).toBeCloseTo(berry.result.berryEnergy + berry.result.skillEnergy);
    expect(often.result.skillCount).toBeGreaterThan(berry.result.skillCount);
    expect(berry.roleOneIn).toBeGreaterThan(often.roleOneIn);
    expect(often.grade).not.toBe('stop');
    expect(run(newIvEntry('Mimikyu', lv60)).specialty).toBe('burst');
    expect(run(newIvEntry('Latios', lv60)).specialty).toBe('burst');
  });
  test('エナジーチャージ持ちのスキル得意は、回数でなく、スキルLv最大での総エナジーで見る', () => {
    const mk = (nature: string, subSkills: (string | null)[], p: Partial<IvEntry> = {}) =>
      run(newIvEntry('Noivern', { currentLv: 70, targetLv: 70, skillLevel: 2, nature, subSkills, ...p }));
    const often = mk('Gentle', ['Helping Speed S', 'Skill Trigger M', 'Helping Speed M', 'Skill Trigger S', null]);
    const berry = mk('Serious', ['Berry Finding S', 'Sleep EXP Bonus', 'Helping Speed M', 'Skill Trigger M', null]);
    expect(often).toMatchObject({ specialty: 'energy', skillBy: null, grade: 'stop' });
    expect(often.result.skillCount).toBeGreaterThan(berry.result.skillCount);
    // スキルLv2のままなら総合はきのみの数Sの子がずっと上で、最大まで上げるとほぼ並ぶ
    expect(berry.power / often.power).toBeGreaterThan(1.3);
    expect(berry.roleNow / often.roleNow).toBeCloseTo(1, 1);
    expect(compareEvals(berry, often)).toBeLessThan(0);
    // 役割は今のスキルLvによらない
    expect(mk('Gentle', ['Helping Speed S'], { skillLevel: 6 }).roleNow).toBeCloseTo(mk('Gentle', ['Helping Speed S']).roleNow);
    for (const p of ['Golduck', 'Ampharos', 'Sudowoodo', 'Espeon', 'Drifblim']) expect(run(newIvEntry(p, lv60)).specialty).toBe('energy');
    expect(run(newIvEntry('Gardevoir', lv60)).specialty).toBe('skill');
  });
  test('エナジーチャージ持ちの神個体より稼ぐ個体は、おてつだいボーナスの分を除けば、ランダムな個体の中にいない', () => {
    for (const p of ['Noivern', 'Golduck', 'Espeon', 'Drifblim']) for (const lv of [30, 60]) {
      const g = heavySteps(newIvEntry(p, { currentLv: lv, targetLv: lv }), defaultExpectSettings());
      let r = g.next();
      while (!r.done) r = g.next();
      const { pool, ideals, teamGain } = r.value;
      expect(pool.values.energy[0], `${p} Lv${lv}`).toBeLessThanOrEqual(ideals.energy.value * (1 + 1e-9) + teamGain);
    }
  });
  test('きのみバースト持ちの神個体より稼ぐ個体は、ランダムな個体の中にいない', () => {
    for (const p of ['Sceptile', 'Latios', 'Infernape', 'Braviary', 'Mimikyu']) for (const lv of [30, 60]) for (const skillLevel of [1, 6]) {
      const g = heavySteps(newIvEntry(p, { currentLv: lv, targetLv: lv, skillLevel }), defaultExpectSettings());
      let r = g.next();
      while (!r.done) r = g.next();
      expect(r.value.pool.values.burst[0], `${p} Lv${lv}`).toBeLessThanOrEqual(r.value.ideals.burst.value * (1 + 1e-9));
    }
  });
  test('きのみ得意は食数が足りていても、それだけでは妥協に上がらない', () => {
    const r = run(newIvEntry('Raichu', { ...lv60, nature: 'Quiet', subSkills: ['Sleep EXP Bonus', 'Dream Shard Bonus', 'Skill Trigger S', null, null] }),
      { ...defaultSelectSettings(), defaultLine: { value: 1, unit: 'meal' }, topPct: 1 });
    expect(r.main!.meals).toBeGreaterThan(r.main!.line);
    expect(r.grade).toBe('go');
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
