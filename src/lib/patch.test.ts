import { describe, expect, it } from 'vitest';
import { emptyData, entryFromIv, newIvEntry, openOnly, syncEntriesFromIv } from '../model';
import { readNumber } from './readNumber';
import { sleepDays } from './calc';
import { patchTraining } from './compute';
import { localDate } from './localDate';

const iv = newIvEntry('Shinx', { currentLv: 20, targetLv: 50 });

describe('育成リストとボックスのつながり', () => {
  it('複製した行も今のLvをそろえ、目標Lvはそれぞれのまま', () => {
    const a = { ...entryFromIv(iv), id: 'a' };
    const b = { ...entryFromIv(iv), id: 'b', targetLv: 30, expToNext: 100 };
    const d = patchTraining({ ...emptyData(), ivEntries: [iv], entries: [a, b] }, 'a', { currentLv: 25 });
    expect(d.ivEntries[0].currentLv).toBe(25);
    expect(d.entries.map((e) => [e.currentLv, e.targetLv])).toEqual([[25, 50], [25, 30]]);
    const e = patchTraining(d, 'a', { targetLv: 60 });
    expect(e.ivEntries[0].targetLv).toBe(60);
    expect(e.entries.map((x) => x.targetLv)).toEqual([60, 30]);
  });
  it('ボックスでLvを直しても、育成リストで入れた「進化させる」は消えない', () => {
    const e = { ...entryFromIv(iv), evolve: true, evolveTo: 'Luxio', evolveCandy: 30 };
    expect(syncEntriesFromIv([e], { ...iv, currentLv: 21 }, iv)[0]).toMatchObject({ currentLv: 21, evolve: true, evolveTo: 'Luxio', evolveCandy: 30 });
    expect(syncEntriesFromIv([e], { ...iv, evolveTo: 'Luxray' }, iv)[0]).toMatchObject({ evolve: true, evolveTo: 'Luxray', evolveCandy: null });
  });
  it('上限Lvの個体でも、目標Lvは上限を超えない', () => {
    const top = { ...iv, currentLv: 70, targetLv: 70 };
    expect(entryFromIv(top).targetLv).toBe(70);
    expect(syncEntriesFromIv([entryFromIv(iv)], top, iv)[0].targetLv).toBe(70);
  });
});

it('数字の読み取り', () => {
  expect(['50', '５０', '1,803', ' 12 ', '12.5', '-', 'あ', ''].map(readNumber)).toEqual([50, 50, 1803, 12, 12, null, null, null]);
});
it('1匹を開くとき、変わらない個体は同じオブジェクトのまま', () => {
  const list = openOnly<{ id: string; collapsed?: boolean }>([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 'a');
  const next = openOnly(list, 'b');
  expect(next.map((x) => x.collapsed)).toEqual([true, false, true]);
  expect(next[2]).toBe(list[2]);
});
it('EXP↓のGSD 2日目は246（小数の誤差で245にしない）', () => {
  // 30日のうち27日が82、GSDの3日が164・246・164
  expect(sleepDays(82 * 27 + 164 * 2 + 246, 'down', { sleepExpBonus: 0 }, 'none').days).toBe(30);
});
it('日付は端末の時刻で出す', () => {
  expect(localDate(new Date(2027, 0, 5, 1))).toBe('2027-01-05');
});
