import { describe, expect, test } from 'vitest';
import { defaultExpectSettings, defaultSelectSettings, newIvEntry, type IvEntry } from '../model';
import { adviseItems, applySeed, compareMint, compareSeed, isMintCandidate, isSeedCandidate, seedGain, seedSlots, seedWaitLv } from './items';
import { heavySteps } from './select';

const mk = (pokemon: string, currentLv: number, nature: string, subs: string[], x: Partial<IvEntry> = {}) =>
  newIvEntry(pokemon, { currentLv, targetLv: 60, nature, subSkills: [0, 1, 2, 3, 4].map((i) => subs[i] ?? null), ...x });
const run = (e: IvEntry) => {
  const s = defaultExpectSettings();
  const g = heavySteps(e, s);
  for (;;) { const r = g.next(); if (r.done) return adviseItems(e, r.value, s, defaultSelectSettings()); }
};

describe('サブスキルのたね', () => {
  test('上のランクを持っているもの・上がないものは対象外', () => {
    expect(seedSlots(['Ingredient Finder S', 'Ingredient Finder M', 'Berry Finding S', 'Inventory Up L', null])).toEqual([]);
    // 所持数S・Mの両方なら、MだけがLに上がる
    expect(seedSlots(['Inventory Up S', 'Inventory Up M', null, null, null]).map((x) => x.to)).toEqual(['Inventory Up L']);
  });
  test('スキルLvアップS→Mは、開放済みなら今のスキルLvも上がる', () => {
    const e = mk('Gardevoir', 25, 'Serious', ['Skill Level Up S', '', 'Skill Trigger S'], { skillLevel: 4 });
    expect(applySeed(e, 0, 'Skill Level Up M').skillLevel).toBe(5);
    expect(applySeed({ ...e, currentLv: 9 }, 0, 'Skill Level Up M').skillLevel).toBe(4);
  });
  test('本命だけが開いているうちは使う価値あり、ほかも開くと候補、本命が未開放なら待つ', () => {
    const subs = ['Ingredient Finder S', 'Helping Speed M', 'Inventory Up S'];
    const early = run(mk('Venusaur', 10, 'Quiet', subs)).seed;
    expect(early.verdict).toBe('use');
    expect(early.later.map((x) => x.from)).toEqual(['Inventory Up S']);
    expect(run(mk('Venusaur', 60, 'Quiet', subs)).seed.verdict).toBe('maybe');
    expect(run(mk('Venusaur', 10, 'Quiet', ['Inventory Up S', 'Ingredient Finder S', 'Helping Speed M'])).seed.verdict).toBe('wait');
  });
  test('使っても続行のままの個体には温存', () => {
    expect(run(mk('Venusaur', 60, 'Adamant', ['Sleep EXP Bonus', 'Skill Trigger S', 'Inventory Up S'])).seed.verdict).toBe('hold');
  });
});

describe('たねを使う前後の食材', () => {
  test('食材とくいは、目標Lvの1日の数を食材ごとに出す。代表の食材の伸び(%)と合う', () => {
    const { now, lv } = run(mk('Venusaur', 60, 'Quiet', ['Ingredient Finder S', 'Helping Speed M', 'Inventory Up S'], { ingredient: 'ABC' })).seed;
    expect(lv).toBe(60);
    const hit = now.find((o) => o.from === 'Ingredient Finder S')!;
    expect(hit.ings).toHaveLength(3);
    // 所持数からあふれる分があるので、伸びは食材ごとに少し違う
    const gains = hit.ings.map((x) => (x.after / x.before - 1) * 100);
    expect(Math.min(...gains)).toBeGreaterThan(5);
    expect(Math.min(...gains.map((g) => Math.abs(g - hit.role)))).toBeCloseTo(0, 5);
  });
  test('きのみ・スキルとくいには出さない', () => {
    const { now } = run(mk('Raichu', 60, 'Adamant', ['Helping Speed S'])).seed;
    expect(now.map((o) => o.ings)).toEqual([[]]);
  });
});

describe('たね候補の一覧', () => {
  test('使う価値あり→候補の順。温存・まだ待つ・使えない子は出さない', () => {
    const subs = ['Ingredient Finder S', 'Helping Speed M', 'Inventory Up S'];
    const list = [
      mk('Venusaur', 60, 'Quiet', subs), mk('Venusaur', 10, 'Quiet', subs),
      mk('Venusaur', 10, 'Quiet', ['Inventory Up S', 'Ingredient Finder S', 'Helping Speed M']),
      mk('Venusaur', 60, 'Adamant', ['Sleep EXP Bonus', 'Skill Trigger S', 'Inventory Up S']), mk('Venusaur', 60, 'Quiet', []),
    ].map((e) => run(e).seed).filter(isSeedCandidate).sort(compareSeed);
    expect(list.map((a) => a.verdict)).toEqual(['use', 'maybe']);
    // はずれ（所持数アップ）も入れた平均なので、確実に上がる子より見込みは小さい
    const hit = list[1].now.find((o) => o.from === 'Ingredient Finder S')!;
    expect(seedGain(list[1])).toBeLessThan(Math.max(hit.role, hit.total));
  });
  test('まだ待つ子は、本命が開くLvと、そのときの見込みの伸びを出す', () => {
    // 本命（食材S）はLv25。Lv25で確実に上がる子は、先に所持数Sも開いている子より見込みが大きい
    const sure = run(mk('Venusaur', 18, 'Quiet', ['Berry Finding S', 'Ingredient Finder S', 'Inventory Up L'])).seed;
    const mixed = run(mk('Venusaur', 18, 'Quiet', ['Inventory Up S', 'Ingredient Finder S', 'Helping Speed M'])).seed;
    expect([sure, mixed].map((a) => [a.verdict, seedWaitLv(a)])).toEqual([['wait', 25], ['wait', 25]]);
    expect([mixed, sure].sort(compareSeed)).toEqual([sure, mixed]);
    expect(seedGain(mixed)).toBeGreaterThan(0);
    expect(seedWaitLv(run(mk('Venusaur', 25, 'Quiet', ['Berry Finding S', 'Ingredient Finder S', 'Inventory Up L'])).seed)).toBeNull();
  });
});

describe('まっしろミント', () => {
  const good = ['Ingredient Finder M', 'Helping Speed M', 'Helping Bonus'];
  test('サブスキルが良いのに食材↓の食材得意には使う価値あり', () => {
    const m = run(mk('Venusaur', 60, 'Adamant', good)).mint;
    expect(m.verdict).toBe('use');
    expect(m.verdict !== 'none' && m.role).toBeGreaterThan(5);
  });
  test('EXP↓: 役割も総合も減らず、アメが400個以上減るなら候補。役割が減る性格は温存', () => {
    const subs = ['Ingredient Finder M', 'Helping Speed M', 'Sleep EXP Bonus'];
    const mint = (nature: string, lv = 10, p = 'Dragonite', s = subs, ingredient = 'AAA') => run(mk(p, lv, nature, s, { skillLevel: 3, ingredient })).mint;
    expect(mint('Sassy')).toMatchObject({ verdict: 'maybe', forCandy: true, saved: { candy: 538, shards: 154751 } });
    expect(mint('Relaxed')).toMatchObject({ verdict: 'maybe', forCandy: true });
    expect(mint('Quiet')).toMatchObject({ verdict: 'hold', suits: true, saved: { candy: 538 } });
    expect(mint('Brave')).toMatchObject({ verdict: 'hold', suits: true });
    // 残りのLvが少ない・必要EXPが少ない・続行のままの個体は温存
    expect(mint('Sassy', 50)).toMatchObject({ verdict: 'hold', saved: { candy: 246 } });
    expect(mint('Sassy', 10, 'Venusaur')).toMatchObject({ verdict: 'hold', saved: { candy: 358 } });
    expect(mint('Sassy', 10, 'Dragonite', ['Sleep EXP Bonus', 'Skill Trigger S', 'Inventory Up S'], 'ABC')).toMatchObject({ verdict: 'hold', after: 'go', saved: { candy: 538 } });
    expect(mint('Sassy', 60)).toMatchObject({ verdict: 'hold', saved: { candy: 0 } });
  });
  test('役割に合う性格・補正なし・平凡な個体には使わない', () => {
    expect(run(mk('Venusaur', 60, 'Modest', good)).mint).toMatchObject({ verdict: 'hold', suits: true });
    expect(run(mk('Venusaur', 60, 'Serious', good)).mint.verdict).toBe('none');
    expect(run(mk('Venusaur', 60, 'Adamant', ['Sleep EXP Bonus', 'Skill Trigger S', 'Inventory Up S'])).mint).toMatchObject({ verdict: 'hold', suits: false });
  });
  test('一覧は、使う価値あり→アメ節約の候補の順。温存と補正なしは出さない', () => {
    const list = [
      mk('Dragonite', 10, 'Sassy', ['Skill Trigger S', 'Inventory Up S', 'Ingredient Finder M'], { skillLevel: 3 }),
      mk('Venusaur', 60, 'Modest', good), mk('Venusaur', 60, 'Serious', good), mk('Venusaur', 60, 'Adamant', good),
    ].map((e) => run(e).mint).filter(isMintCandidate).sort(compareMint);
    expect(list.map((m) => m.verdict)).toEqual(['use', 'maybe']);
    expect(list[1].forCandy).toBe(true);
  });
});
