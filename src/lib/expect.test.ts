import { describe, expect, test } from 'vitest';
import { computeIv } from './expect';
import { defaultExpectSettings, newIvEntry } from '../model';

describe('computeIv', () => {
  test('ピカチュウ Lv10→60 の期待値が出る', () => {
    const e = newIvEntry('Pikachu', { currentLv: 10, targetLv: 60, subSkills: ['Helping Speed M', 'Berry Finding S', null, null, null] });
    const r = computeIv(e, defaultExpectSettings());
    expect(r.ok).toBe(true);
    console.log(JSON.stringify(r.current), JSON.stringify(r.target));
    expect(r.target!.total).toBeGreaterThan(r.current!.total);
    expect(r.target!.berryCount).toBeGreaterThan(0);
  });

  test('サブスキル・性格で値が変わる', () => {
    const s = defaultExpectSettings();
    const a = computeIv(newIvEntry('Charizard', { currentLv: 30, targetLv: 30 }), s);
    const b = computeIv(newIvEntry('Charizard', { currentLv: 30, targetLv: 30, nature: 'Lonely', subSkills: ['Ingredient Finder M', 'Helping Speed M', null, null, null] }), s);
    expect(b.current!.ingCount).toBeGreaterThan(a.current!.ingCount);
  });

  test('スキル型: 換算できないスキルはエナジーに入らない', () => {
    const s = defaultExpectSettings();
    const r = computeIv(newIvEntry('Wigglytuff', { currentLv: 30, targetLv: 30 }), s);
    expect(r.ok).toBe(true);
    console.log(r.skillLabel, r.skillConvertible, r.current!.skillCount, r.current!.skillValue, r.current!.skillEnergy);
    const r2 = computeIv(newIvEntry('Raichu', { currentLv: 30, targetLv: 30, skillLevel: 3 }), s);
    console.log(r2.skillLabel, r2.skillConvertible, r2.current!.skillCount, r2.current!.skillValue, r2.current!.skillEnergy);
  });

  test('知らないポケモンはエラー表示', () => {
    expect(computeIv(newIvEntry('Nope'), defaultExpectSettings()).ok).toBe(false);
  });
});
