import { describe, expect, test } from 'vitest';
import { defaultCookPlan, defaultExpectSettings, newIvEntry, type CookPlan, type IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { INGREDIENTS, findParty, membersOf, needsOf, partyDaily, scoreOf, type Member } from './party';
import { computeIv } from './expect';
import pokemons from '../vendor/nitoyon/data/pokemons';
import { normalize } from './storage';

const s = defaultExpectSettings();
const plan = (p: Partial<CookPlan>): CookPlan => ({ ...defaultCookPlan(), ...p });
const mk = (id: string, pokemon: string, p: Partial<IvEntry> = {}): IvEntry => ({ ...newIvEntry(pokemon, { currentLv: 60, targetLv: 60, ingredient: 'ABC', ...p }), id });
const sumOf = (team: Member[], ing: string) => partyDaily(team).reduce((a, d) => a + d[INGREDIENTS.indexOf(ing)], 0);

const BOX = [
  mk('gengar', 'Gengar'), mk('venusaur', 'Venusaur'), mk('blastoise', 'Blastoise'), mk('charizard', 'Charizard'),
  mk('victreebel', 'Victreebel'), mk('golem', 'Golem'), mk('gardevoir', 'Gardevoir', { skillLevel: 6 }), mk('dragonite', 'Dragonite'),
  mk('ampharos', 'Ampharos'), mk('absol', 'Absol'), mk('raichu', 'Raichu', { subSkills: ['Helping Bonus', null, null, null, null] }), mk('delibird', 'Delibird'),
];

describe('必要な食材', () => {
  test('複数の料理を合計し、手持ちを引く', () => {
    const ns = needsOf({ dishes: [{ key: 'NINJA_CURRY', meals: 2 }, { key: 'NINJA_SALAD', meals: 1 }], stock: { leek: 30, soy: 100 } });
    const of = (ing: string) => ns.find((n) => n.ing === ing);
    expect(of('leek')).toEqual({ ing: 'leek', need: 39, stock: 30, short: 9 });
    expect(of('soy')).toMatchObject({ need: 67, short: 0 });
    expect(of('ginger')).toMatchObject({ need: 11, short: 11 });
    expect(of('milk')).toBeUndefined();
  });
  test('料理の食材はすべて一覧にある', () => {
    for (const d of DISHES) for (const k of Object.keys(d.ingredients)) expect(INGREDIENTS).toContain(k);
  });
});

describe('編成の中での食材', () => {
  test('1匹だけなら、個体の期待値と同じ数になる', () => {
    const e = mk('v', 'Venusaur');
    const r = computeIv(e, s).current!;
    const [m] = membersOf([e], s, 'current');
    // フシギバナのスキルは食材ゲットSなので、その分だけ増える
    for (const x of r.ingredients) expect(sumOf([m], x.name)).toBeCloseTo(x.count + r.skillValue / INGREDIENTS.length, 6);
  });
  test('ヒーラーやおてつだいボーナス持ちと組むと、集まる数が増える', () => {
    const [g, healer, helper, plain] = membersOf([mk('g', 'Gengar'), mk('h', 'Gardevoir', { skillLevel: 6 }), mk('b', 'Pikachu', { subSkills: ['Helping Bonus', null, null, null, null] }), mk('p', 'Pikachu')], s, 'current');
    const own = (t: Member[]) => partyDaily(t)[0].reduce((a, x) => a + x, 0);
    expect(own([g, healer])).toBeGreaterThan(own([g, plain]) * 1.05);
    expect(own([g, helper]) / own([g, plain])).toBeGreaterThan(1.02);
  });
  test('目標Lvは進化後で計算する', () => {
    const [m] = membersOf([mk('x', 'Bulbasaur', { currentLv: 10, targetLv: 60, evolveTo: 'Venusaur' })], s, 'target');
    expect(m.iv.pokemonName).toBe('Venusaur');
    expect(m.iv.level).toBe(60);
  });
});

describe('5匹を探す', () => {
  const members = membersOf(BOX, s, 'current');
  const dishes = [{ key: 'NINJA_CURRY', meals: 5 }, { key: 'PETAL_BLIZZARD_LAYERED_SALAD', meals: 3 }];
  const fives = (pool: Member[], n: number): Member[][] =>
    n === 0 ? [[]] : pool.flatMap((m, i) => fives(pool.slice(i + 1), n - 1).map((r) => [m, ...r]));

  /** 選ぶときに見る食材（集める子がいる不足分。1つもなければ全部） */
  const lackOf = (pool: Member[], p: CookPlan) => {
    const all = needsOf(p).map((n) => ({ i: INGREDIENTS.indexOf(n.ing), short: n.short }));
    const sourced = all.filter(({ i }) => pool.some((m) => m.gathers(i)));
    return sourced.length > 0 ? sourced : all;
  };

  test('全部の組み合わせを調べたときと同じ早さになる', () => {
    for (const ds of [dishes, [{ key: 'DREAM_EATER_BUTTER_CURRY', meals: 7 }], [{ key: 'SPORE_MUSHROOM_CURRY', meals: 10 }], [{ key: 'GRASS_KNOT_SALAD_WRAP', meals: 4 }]]) {
      const p = plan({ dishes: ds });
      const lack = lackOf(members, p);
      const best = Math.min(...fives(members, 5).map((t) => scoreOf(t, lack)));
      const got = findParty(members, p)!.members.map((x) => members.find((m) => m.entry.id === x.id)!);
      expect(scoreOf(got, lack)).toBeCloseTo(best, 6);
    }
  });
  test('いろいろなボックスで、全部の組み合わせを調べた答えと比べる', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const species = pokemons.filter((p) => p.ing1?.name !== 'unknown' && p.skill !== 'unknown');
    let worst = 1;
    for (let t = 0; t < 40; t++) {
      const pool = membersOf(Array.from({ length: 13 }, (_, i) => mk(`r${i}`, species[rnd(species.length)].name, { currentLv: 10 + rnd(51), ingredient: ['AAA', 'ABB', 'ABA', 'AAB'][rnd(4)] })), s, 'current');
      const p = plan({ dishes: [0, 1].map(() => ({ key: DISHES[rnd(DISHES.length)].key, meals: 1 + rnd(9) })) });
      const use = lackOf(pool, p);
      const best = Math.min(...fives(pool, 5).map((x) => scoreOf(x, use)));
      const got = findParty(pool, p)!.members.map((x) => pool.find((m) => m.entry.id === x.id)!);
      worst = Math.max(worst, scoreOf(got, use) / best);
    }
    expect(worst).toBeLessThan(1.02);
  }, 60000);
  test('固定した子は必ず入り、使わない子は入らない', () => {
    const free = findParty(members, plan({ dishes }))!;
    const out = free.members.find((m) => !['absol', 'gardevoir'].includes(m.id))!.id;
    const r = findParty(members, plan({ dishes, fixed: ['absol', 'gardevoir'], excluded: [out] }))!;
    const ids = r.members.map((m) => m.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect(ids).toEqual(expect.arrayContaining(['absol', 'gardevoir']));
    expect(ids).not.toContain(out);
    expect(r.days).toBeGreaterThanOrEqual(free.days);
  });
  test('日数は一番遅い食材で決まり、代わりの子にすると早くはならない', () => {
    const r = findParty(members, plan({ dishes }))!;
    expect(r.days).toBe(Math.max(...r.rows.map((x) => x.days)));
    for (const m of r.members) expect(m.sub!.days).toBeGreaterThanOrEqual(r.days - 1e-9);
  });
  test('集める子がいない食材は、選ぶときに除いて知らせる', () => {
    // フシギバナの食材ゲットでミルクもたまに出るが、集める子には数えない
    const few = membersOf([mk('c', 'Charizard', { ingredient: 'AAA' }), mk('v', 'Venusaur', { ingredient: 'AAA' })], s, 'current');
    const r = findParty(few, plan({ dishes: [{ key: 'HEARTY_CHEESEBURGER_CURRY', meals: 5 }] }))!;
    const [sausage, milk] = r.rows;
    expect([sausage.noSource, milk.noSource]).toEqual([false, true]);
    expect(milk.days).toBeGreaterThan(sausage.days);
    expect(milk.days).toBeLessThan(Infinity);
    expect(r.days).toBe(sausage.days);
  });
  test('手持ちで足りるときは探さない。誰も集められない食材は Infinity', () => {
    expect(findParty(members, plan({ dishes: [{ key: 'FANCY_APPLE_CURRY', meals: 1 }], stock: { apple: 7 } }))).toBeNull();
    const only = membersOf([mk('g', 'Gengar')], s, 'current');
    const r = findParty(only, plan({ dishes: [{ key: 'SIMPLE_CHOWDER', meals: 1 }] }))!;
    expect(r.members).toHaveLength(1);
    expect(r.days).toBe(Infinity);
  });
  test('100匹のボックスでも待たせない', () => {
    const many = membersOf(Array.from({ length: 100 }, (_, i) => ({ ...BOX[i % BOX.length], id: `m${i}`, currentLv: 30 + (i % 30) })), s, 'current');
    const t = performance.now();
    findParty(many, plan({ dishes }));
    const ms = performance.now() - t;
    console.info(`100匹: ${Math.round(ms)}ms`);
    expect(ms).toBeLessThan(10000);
  });
});

test('料理の計画がない古いデータも読める', () => {
  expect(normalize({ entries: [] }).cook).toEqual(defaultCookPlan());
});
