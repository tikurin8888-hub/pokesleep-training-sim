import { describe, expect, test } from 'vitest';
import { defaultCookPlan, defaultExpectSettings, newIvEntry, type CookPlan, type IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { INGREDIENTS, cookOnce, findParty, membersOf, needsOf, partyDaily, scoreOf, simulateBag, type Member } from './party';
import { computeIv } from './expect';
import pokemons from '../vendor/nitoyon/data/pokemons';
import { normalize } from './storage';

const s = defaultExpectSettings();
const plan = (p: Partial<CookPlan>): CookPlan => ({ ...defaultCookPlan(), rotate: false, ...p });
const mk = (id: string, pokemon: string, p: Partial<IvEntry> = {}): IvEntry => ({ ...newIvEntry(pokemon, { currentLv: 60, targetLv: 60, ingredient: 'ABC', ...p }), id });
const sumOf = (team: Member[], ing: string) => partyDaily(team).reduce((a, d) => a + d[INGREDIENTS.indexOf(ing)], 0);

const fives = (pool: Member[], n: number): Member[][] =>
  n === 0 ? [[]] : pool.flatMap((m, i) => fives(pool.slice(i + 1), n - 1).map((r) => [m, ...r]));

const BOX = [
  mk('gengar', 'Gengar'), mk('venusaur', 'Venusaur'), mk('blastoise', 'Blastoise'), mk('charizard', 'Charizard'),
  mk('victreebel', 'Victreebel'), mk('golem', 'Golem'), mk('gardevoir', 'Gardevoir', { skillLevel: 6 }), mk('dragonite', 'Dragonite'),
  mk('ampharos', 'Ampharos'), mk('absol', 'Absol'), mk('raichu', 'Raichu', { subSkills: ['Helping Bonus', null, null, null, null] }), mk('delibird', 'Delibird'),
];

describe('作った', () => {
  test('1食分の食材と食数だけ減り、残りの不足は変わらない', () => {
    const p = plan({ dishes: [{ key: 'NINJA_CURRY', meals: 2 }, { key: 'NINJA_SALAD', meals: 1 }], stock: { leek: 60, soy: 100, mushroom: 40, sausage: 50, ginger: 50, apple: 7 } });
    const r = cookOnce(p, 'NINJA_CURRY');
    expect(r.lack).toEqual([]);
    expect(r.plan.dishes.map((x) => x.meals)).toEqual([1, 1]);
    expect(r.plan.stock.apple).toBe(7);
    const short = (x: CookPlan) => needsOf(x).map((n) => [n.ing, n.short]);
    expect(short(r.plan)).toEqual(short(p));
  });
  test('手持ちの入力が足りなければ0で止め、最後の1食でリストから外す', () => {
    const p = plan({ dishes: [{ key: 'FANCY_APPLE_CURRY', meals: 1 }], stock: { apple: 3 } });
    expect(cookOnce(p, 'FANCY_APPLE_CURRY')).toEqual({ plan: { ...p, dishes: [], stock: { apple: 0 } }, lack: ['apple'] });
  });
});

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
    for (const x of r.ingredients) expect(sumOf([m], x.name)).toBeCloseTo(x.count, 6);
  });
  test('メインスキルで集まる食材は数えない', () => {
    // 食材ゲット・食材セレクト・おてつだいサポート・おてつだいブースト・料理アシスト
    const skills = /^(Ingredient (Magnet|Draw) S|Extra Helpful S|Skillful Help S|Helper Boost|Cooking Assist S)/;
    const list = pokemons.filter((p) => p.ing1?.name !== 'unknown' && skills.test(p.skill));
    expect(list.length).toBeGreaterThan(10);
    for (const p of list) {
      const [m, mate] = membersOf([mk('m', p.name), mk('g', 'Gengar')], s, 'current');
      const own = new Set([p.ing1, p.ing2, p.ing3].map((x) => x?.name));
      const [a, b] = partyDaily([m, mate]);
      INGREDIENTS.forEach((ing, i) => { if (!own.has(ing as never)) expect(a[i]).toBe(0); });
      expect(b).toEqual(partyDaily([mate])[0]);
    }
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
      const got = findParty(members, p)!.phases[0].members.map((x) => members.find((m) => m.entry.id === x.id)!);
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
      const got = findParty(pool, p)!.phases[0].members.map((x) => pool.find((m) => m.entry.id === x.id)!);
      worst = Math.max(worst, scoreOf(got, use) / best);
    }
    expect(worst).toBeLessThan(1.02);
  }, 60000);
  test('固定した子は必ず入り、使わない子は入らない', () => {
    const free = findParty(members, plan({ dishes }))!;
    const out = free.phases[0].members.find((m) => !['absol', 'gardevoir'].includes(m.id))!.id;
    const r = findParty(members, plan({ dishes, fixed: ['absol', 'gardevoir'], excluded: [out] }))!;
    const ids = r.phases[0].members.map((m) => m.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect(ids).toEqual(expect.arrayContaining(['absol', 'gardevoir']));
    expect(ids).not.toContain(out);
    expect(r.days).toBeGreaterThanOrEqual(free.days);
  });
  test('日数は一番遅い食材で決まり、代わりの子にすると早くはならない', () => {
    const r = findParty(members, plan({ dishes }))!;
    expect(r.days).toBe(Math.max(...r.rows.map((x) => x.days)));
    for (const m of r.phases[0].members) expect(m.sub!.days).toBeGreaterThanOrEqual(r.days - 1e-9);
  });
  test('集める子がいない食材は、選ぶときに除いて知らせる', () => {
    // フシギバナの食材ゲットで出るミルクは数えない
    const few = membersOf([mk('c', 'Charizard', { ingredient: 'AAA' }), mk('v', 'Venusaur', { ingredient: 'AAA' })], s, 'current');
    const r = findParty(few, plan({ dishes: [{ key: 'HEARTY_CHEESEBURGER_CURRY', meals: 5 }] }))!;
    const [sausage, milk] = r.rows;
    expect([sausage.noSource, milk.noSource]).toEqual([false, true]);
    expect(milk.days).toBe(Infinity);
    expect(sausage.days).toBeLessThan(Infinity);
    expect(r.days).toBe(sausage.days);
    expect(r.rows.some((x) => x.leftOut)).toBe(false);
  });
  test('枠が足りずに集める子を入れられなかった食材を知らせる', () => {
    const all = membersOf([...['a', 'b', 'c', 'd'].map((id) => mk(id, 'Raichu', { ingredient: 'AAA' })), mk('g', 'Golem', { ingredient: 'AAA' }), mk('z', 'Charizard', { ingredient: 'AAA' })], s, 'current');
    const r = findParty(all, plan({ dishes: [{ key: 'BULK_UP_BEAN_CURRY', meals: 5 }], stock: { herb: 99, egg: 99 }, fixed: ['a', 'b', 'c', 'd'] }))!;
    expect(r.rows.filter((x) => x.leftOut)).toHaveLength(1);
  });
  test('手持ちで足りるときは探さない。誰も集められない食材は Infinity', () => {
    expect(findParty(members, plan({ dishes: [{ key: 'FANCY_APPLE_CURRY', meals: 1 }], stock: { apple: 7 } }))).toBeNull();
    const only = membersOf([mk('g', 'Gengar')], s, 'current');
    const r = findParty(only, plan({ dishes: [{ key: 'SIMPLE_CHOWDER', meals: 1 }] }))!;
    expect(r.phases[0].members).toHaveLength(1);
    expect(r.days).toBe(Infinity);
  });
  test('100匹のボックスでも待たせない', () => {
    const many = membersOf(Array.from({ length: 100 }, (_, i) => ({ ...BOX[i % BOX.length], id: `m${i}`, currentLv: 30 + (i % 30) })), s, 'current');
    for (const rotate of [false, true]) {
      const t = performance.now();
      const r = findParty(many, plan({ dishes, rotate, bagLimit: 800 }))!;
      const ms = performance.now() - t;
      console.info(`100匹 入れ替え${rotate ? 'あり' : 'なし'}: ${Math.round(ms)}ms ${r.days.toFixed(2)}日 ${r.phases.length}回`);
      expect(ms).toBeLessThan(10000);
    }
  });
});

describe('途中で入れ替えて集める', () => {
  const members = membersOf([...BOX.map((e) => ({ ...e, ingredient: 'ABB' })), mk('farfetchd', "Farfetch'd"), mk('pinsir', 'Pinsir')], s, 'current');
  const five = (ds: CookPlan['dishes'], p: Partial<CookPlan> = {}) => plan({ dishes: ds, ...p });
  const mix = [{ key: 'NINJA_CURRY', meals: 7 }, { key: 'SPORE_MUSHROOM_CURRY', meals: 5 }, { key: 'LOVELY_KISS_SMOOTHIE', meals: 5 }];
  /** 順番どおりに集めたとき、各食材がいくつ集まるか */
  const gathered = (phases: { days: number; members: { id: string }[] }[]) => {
    const out: Record<string, number> = {};
    for (const x of phases) {
      const team = x.members.map((m) => members.find((o) => o.entry.id === m.id)!);
      for (const ing of INGREDIENTS) out[ing] = (out[ing] ?? 0) + sumOf(team, ing) * x.days;
    }
    return out;
  };

  test('5匹だけより早く、出した日数で本当に全部そろう', () => {
    const one = findParty(members, five(mix))!;
    const r = findParty(members, five(mix, { rotate: true }))!;
    expect(one.phases).toHaveLength(1);
    expect(r.phases.length).toBeGreaterThan(1);
    expect(r.days).toBeLessThan(one.days);
    expect(r.phases.reduce((a, x) => a + x.days, 0)).toBeCloseTo(r.days, 6);
    const got = gathered(r.phases);
    for (const x of r.rows) if (!x.noSource) expect(got[x.ing]).toBeGreaterThanOrEqual(x.short - 1e-3);
    for (const x of r.phases) expect(new Set(x.members.map((m) => m.id)).size).toBe(5);
    expect(Math.max(...r.rows.filter((x) => !x.noSource).map((x) => x.days))).toBeCloseTo(r.days, 3);
  });
  test('固定した子はずっと入り、使わない子は出てこない', () => {
    const r = findParty(members, five(mix, { rotate: true, fixed: ['gardevoir'], excluded: ['gengar'] }))!;
    for (const x of r.phases) {
      expect(x.members.map((m) => m.id)).toContain('gardevoir');
      expect(x.members.map((m) => m.id)).not.toContain('gengar');
    }
  });
  test('5匹で足りるなら入れ替えない', () => {
    expect(findParty(members, five([{ key: 'BEANBURGER_CURRY', meals: 5 }], { rotate: true }))!.phases).toHaveLength(1);
  });
  test('全部の編成を使ってよいときの一番短い日数に近い', () => {
    // 重さ y でどの編成も1日1以上かせげないなら、Σ不足×y がこれ以上縮まらない日数になる
    const r = findParty(members, five(mix, { rotate: true }))!;
    const need = r.rows.filter((x) => x.short > 0 && !x.noSource);
    const teams = fives(members, 5).map((t) => need.map((x) => sumOf(t, x.ing)));
    let bound = 0;
    let y = need.map((x) => 1 / x.short);
    for (let k = 0; k < 3000; k++) {
      const pay = teams.map((t) => t.reduce((a, v, i) => a + v * y[i], 0));
      const top = Math.max(...pay);
      bound = Math.max(bound, need.reduce((a, x, i) => a + x.short * y[i], 0) / top);
      const best = teams[pay.indexOf(top)];
      const scale = need.map((x, i) => best[i] / x.short);
      const max = Math.max(...scale);
      y = y.map((v, i) => v * (1 - 0.02 * (scale[i] / max)));
    }
    expect(r.days).toBeLessThan(bound * 1.12);
  });
});

describe('バッグの上限', () => {
  const rates = (r: Record<string, number>) => () => INGREDIENTS.map((x) => r[x] ?? 0);
  const none = new Set<string>();
  const apple = (meals: number) => [{ key: 'FANCY_APPLE_CURRY', meals }]; // リンゴ7個

  test('入りきるなら、空ける数も遅れも0', () => {
    expect(simulateBag({ dishes: apple(3), stock: {} }, 100, rates({ apple: 7 }), none, 3)).toMatchObject({ fits: true, spare: 0, delay: 0 });
  });
  test('使わない食材でいっぱいなら入りきらないと知らせ、必要な場所と余りを分けて数える', () => {
    // 空き10個のところに、2日でリンゴ14個とミルク6個が入る。その間に1食作れれば7個減る
    const r = simulateBag({ dishes: apple(2), stock: { ginger: 90 } }, 100, rates({ apple: 7, milk: 3 }), none, 2);
    expect(r.delay).toBe(0);
    expect(r).toMatchObject({ fits: false, spare: 90 });
    expect(r.need).toBeLessThanOrEqual(14);
    expect(r.spareIn).toBeCloseTo(3, 6);
  });
  test('必要な分だけでいっぱいになると、料理で減るのを待つので遅れる', () => {
    // 210個を1日105個で集めると2日だが、バッグ70個では1日3食=21個ずつしか空かない
    const r = simulateBag({ dishes: apple(30), stock: {} }, 70, rates({ apple: 105 }), none, 2);
    expect(r.need).toBe(70);
    // 残り140個分（20食）を作り終えたころに、残りの70個がバッグにそろう
    expect(2 + r.delay).toBeGreaterThan(6);
    expect(2 + r.delay).toBeLessThan(8);
  });
  test('1食分も入らないなら終わらない', () => {
    expect(simulateBag({ dishes: apple(1), stock: {} }, 5, rates({ apple: 7 }), none, 1).delay).toBe(Infinity);
  });
  test('上限を入れても、早さはそのまま（表示の0.1日まで）で', () => {
    const members = membersOf(BOX, s, 'current');
    const p = plan({ dishes: [{ key: 'NINJA_CURRY', meals: 10 }], stock: { ginger: 110, cacao: 101, corn: 88, herb: 85, honey: 85, oil: 74, avocado: 71, mushroom: 62, sausage: 48, soy: 48, egg: 10, tomato: 8 } });
    const free = findParty(members, p)!, capped = findParty(members, { ...p, bagLimit: 800 })!;
    expect(free.bag).toBeNull();
    expect(capped.days).toBeLessThanOrEqual(free.days + 0.05);
    expect(capped.bag!.fits).toBe(false);
    expect(capped.bag!.spare).toBe(110 + 101 + 88 + 85 + 85 + 74 + 71 + 12 + 10 + 8);
    const roomy = findParty(members, { ...p, bagLimit: 9999 })!;
    expect(roomy.bag).toMatchObject({ fits: true, delay: 0 });
  });
});

test('料理の計画がない古いデータも読める', () => {
  expect(normalize({ entries: [] }).cook).toEqual(defaultCookPlan());
});
