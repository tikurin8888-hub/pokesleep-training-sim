import { expect, test } from 'vitest';
import { defaultExpectSettings, defaultSelectSettings, newIvEntry } from '../model';
import { computeIv } from './expect';
import { ivResultOf, judgeKey, judgeSteps, judgedOf, settingsKey } from './judge';

const s = defaultExpectSettings();
const sel = defaultSelectSettings();
const e = newIvEntry('Raichu', { currentLv: 20, targetLv: 50 });
const key = judgeKey(e, settingsKey(s, sel));

test('結果に関係ない変更（開閉・メモ・並べ替え・作り直し）では、覚えた判定を使い続ける', () => {
  expect(judgeKey({ ...e, id: 'x', collapsed: true, memo: 'メモ', hidden: true }, settingsKey({ ...s, sortBy: 'ing', sortLevel: 'current' }, { ...sel, sortBy: 'box', rankLv: 30, rankSkillMax: true }))).toBe(key);
});
test('個体・期待値の前提・判定の基準が変わると、計算し直す', () => {
  const st = settingsKey(s, sel);
  for (const p of [{ currentLv: 21 }, { targetLv: 60 }, { nature: 'Quiet' }, { skillLevel: 2 }, { ribbon: 1 }, { ingredient: 'ABB' }, { subSkills: ['Helping Speed M', null, null, null, null] }]) expect(judgeKey({ ...e, ...p }, st)).not.toBe(key);
  expect(judgeKey({ ...e, skillMax: true }, st)).not.toBe(key);
  expect(settingsKey({ ...s, fieldBonus: 5 }, sel)).not.toBe(st);
  expect(settingsKey(s, { ...sel, goWithin: 40 })).not.toBe(st);
});
test('判定が終わると、期待値もそのまま使い回せる', () => {
  expect(judgedOf(key)).toBeUndefined();
  const g = judgeSteps(e, key, s, sel);
  while (!g.next().done);
  expect(judgedOf(key)).toBeDefined();
  expect(ivResultOf(e, key, s)).toEqual(computeIv(e, s));
});
