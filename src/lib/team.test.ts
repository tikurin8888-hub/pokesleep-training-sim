import { describe, expect, test } from 'vitest';
import { defaultBestPlan, defaultExpectSettings, newIvEntry, type ExpectSettings, type IvEntry } from '../model';
import type { PokemonType } from '../data/types';
import { buildIv } from './expect';
import { DISHES } from '../data/recipes';
import { teamDaily, teamTotal } from './swap';
import { dailyNeeds, findBestTeam, type DailyNeed } from './team';

const s = (favoriteType: PokemonType[]): ExpectSettings => ({ ...defaultExpectSettings(), favoriteType });
const mk = (pokemon: string, currentLv: number, subs: string[] = [], skillLevel = 3) =>
  newIvEntry(pokemon, { id: `${pokemon}${currentLv}`, currentLv, targetLv: currentLv, skillLevel, subSkills: [subs[0] ?? null, subs[1] ?? null, null, null, null] });
const box: IvEntry[] = [
  mk('Raichu', 50, ['Berry Finding S']), mk('Aggron', 45), mk('Blastoise', 55, ['Helping Bonus']), mk('Victreebel', 50),
  mk('Sylveon', 40, [], 5), mk('Gardevoir', 48, ['Helping Bonus'], 4), mk('Latios', 40, [], 4), mk('Dragonite', 52),
  mk('Sceptile', 50, [], 5), mk('Typhlosion', 35), mk('Charizard', 47), mk('Ampharos', 44, ['Helping Bonus', 'Skill Trigger M'], 5),
];
/** 全部の組み合わせから探した正解 */
function brute(list: IvEntry[], st: ExpectSettings, must: string[] = []) {
  const ivs = list.map((e) => ({ id: e.id, iv: buildIv(e) }));
  let best = 0;
  const pick = (from: number, team: typeof ivs) => {
    if (team.length === 5) {
      if (must.every((id) => team.some((x) => x.id === id))) best = Math.max(best, teamTotal(team.map((x) => x.iv), st));
      return;
    }
    for (let i = from; i < ivs.length; i++) pick(i + 1, [...team, ivs[i]]);
  };
  pick(0, []);
  return best;
}

describe('今週のおすすめ編成', () => {
  test.each<[string, PokemonType[]]>([
    ['水・炎・電気', ['water', 'fire', 'electric']],
    ['ドラゴン・草・鋼', ['dragon', 'grass', 'steel']],
    ['合う子が少ない', ['ghost', 'bug', 'ice']],
  ])('全部の組み合わせと比べても一番高い（%s）', (_, fav) => {
    const r = findBestTeam(box, defaultBestPlan(), s(fav))!;
    expect(r.members).toHaveLength(5);
    expect(r.total).toBeCloseTo(brute(box, s(fav)), 3);
    expect(r.members.reduce((a, m) => a + m.energy, 0)).toBeCloseTo(r.total, 3);
    expect(r.bench.every((b) => b.diff <= 1e-6)).toBe(true);
  }, 30000);

  test('必ず入れる子は入り、使わない子は入らない', () => {
    const fav = s(['water', 'fire', 'electric']);
    const plan = { ...defaultBestPlan(), fixed: ['Aggron45'], excluded: ['Raichu50'] };
    const r = findBestTeam(box, plan, fav)!;
    const ids = r.members.map((m) => m.id);
    expect(ids).toContain('Aggron45');
    expect(ids).not.toContain('Raichu50');
    expect(r.bench.some((b) => b.out === 'Aggron45' || b.id === 'Raichu50')).toBe(false);
    expect(r.total).toBeCloseTo(brute(box.filter((e) => e.id !== 'Raichu50'), fav, ['Aggron45']), 3);
  }, 30000);

  test('5匹より少ないボックスでも出す', () => {
    expect(findBestTeam(box.slice(0, 3), defaultBestPlan(), s([]))!.members).toHaveLength(3);
    expect(findBestTeam([], defaultBestPlan(), s([]))).toBeNull();
  });
});

describe('料理の食材を優先する', () => {
  const st = s(['water', 'fire', 'electric']);
  const big = [...box, mk('Venusaur', 60), mk('Pinsir', 55), mk('Dugtrio', 50)];
  const ivs = new Map(big.map((e) => [e.id, buildIv(e)]));
  const daily = (team: string[]) => teamDaily(team.map((id) => ivs.get(id)!), st);
  const lackOf = (days: ReturnType<typeof daily>, needs: DailyNeed[]) => needs.reduce((a, n) => {
    const rate = days.flatMap((d) => d.ings).filter((x) => x.name === n.ing).reduce((b, x) => b + x.count, 0);
    return a + Math.max(0, 1 - rate / n.need) ** 2;
  }, 0);
  const fives = (list: string[], k = 5): string[][] => (k === 0 ? [[]] : list.flatMap((e, i) => fives(list.slice(i + 1), k - 1).map((t) => [e, ...t])));

  test('1日に必要な数は、食数の割合で混ぜた3食分', () => {
    const [a, b] = DISHES;
    const of = (d: typeof a): Record<string, number> => d.ingredients;
    const need = (dishes: { key: string; meals: number }[]) => Object.fromEntries(dailyNeeds(dishes).map((n) => [n.ing, n.need]));
    for (const [k, n] of Object.entries(a.ingredients)) expect(need([{ key: a.key, meals: 7 }])[k]).toBeCloseTo(n * 3);
    const mix = need([{ key: a.key, meals: 14 }, { key: b.key, meals: 7 }]);
    for (const k of Object.keys(mix)) expect(mix[k]).toBeCloseTo((of(a)[k] ?? 0) * 2 + (of(b)[k] ?? 0));
    expect(dailyNeeds([])).toEqual([]);
  });

  test('全部の組み合わせと比べても、食材→エナジーの順で一番良い', () => {
    const names = [...new Set(daily([...ivs.keys()]).flatMap((d) => d.ings).map((x) => x.name))];
    const cases: DailyNeed[][] = [
      [{ ing: names[0], need: 5 }, { ing: names[1], need: 5 }],
      [{ ing: names[2], need: 30 }],
      names.slice(0, 4).map((ing) => ({ ing, need: 40 })),
      [{ ing: names[1], need: 8 }, { ing: 'none', need: 10 }], // 集める子がいない
      dailyNeeds([{ key: DISHES[0].key, meals: 7 }]),
    ];
    const teams = fives([...ivs.keys()]).map(daily);
    for (const needs of cases) {
      let lack = Infinity, energy = 0;
      for (const days of teams) {
        const l = lackOf(days, needs), e = days.reduce((a, d) => a + d.energy, 0);
        if (l < lack - 1e-9 || (l < lack + 1e-9 && e > energy)) { lack = l; energy = e; }
      }
      const r = findBestTeam(big, defaultBestPlan(), st, needs)!;
      expect(lackOf(daily(r.members.map((m) => m.id)), needs)).toBeCloseTo(lack, 8);
      expect(r.total).toBeCloseTo(energy, 3);
      expect(r.needs.map((n) => n.ing)).toEqual(needs.map((n) => n.ing));
      // 食材が減らない控えなら、エナジーは今の編成を超えない
      expect(r.bench.every((b) => b.lacks.length > 0 || b.diff <= 1e-6)).toBe(true);
    }
  }, 60000);
});
