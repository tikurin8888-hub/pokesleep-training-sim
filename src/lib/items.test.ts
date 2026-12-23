import { describe, expect, test } from 'vitest';
import { defaultExpectSettings, defaultSelectSettings, newIvEntry, type IvEntry } from '../model';
import { adviseItems, applySeed, seedSlots } from './items';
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

describe('まっしろミント', () => {
  const good = ['Ingredient Finder M', 'Helping Speed M', 'Helping Bonus'];
  test('サブスキルが良いのに食材↓の食材得意には使う価値あり', () => {
    const m = run(mk('Venusaur', 60, 'Adamant', good)).mint;
    expect(m.verdict).toBe('use');
    expect(m.verdict !== 'none' && m.role).toBeGreaterThan(5);
  });
  test('役割に合う性格・補正なし・平凡な個体には使わない', () => {
    expect(run(mk('Venusaur', 60, 'Modest', good)).mint).toMatchObject({ verdict: 'hold', suits: true });
    expect(run(mk('Venusaur', 60, 'Serious', good)).mint.verdict).toBe('none');
    expect(run(mk('Venusaur', 60, 'Adamant', ['Sleep EXP Bonus', 'Skill Trigger S', 'Inventory Up S'])).mint).toMatchObject({ verdict: 'hold', suits: false });
  });
});
