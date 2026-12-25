import { describe, expect, it } from 'vitest';
import { addExp, allocate, calcCandy, expBetween, levelChoices, napDays, pickCombo, sleepDays } from './calc';
import { newEntry } from '../model';
import { POKEMON } from '../data/pokemon';

const find = (k: string) => POKEMON.find((p) => p.key === k)!;

describe('expBetween', () => {
  it('600タイプ Lv1→25', () => expect(expBetween(1, 25, 600)).toBe(8668));
  it('900タイプ Lv1→25', () => expect(expBetween(1, 25, 900)).toBe(13002));
});

describe('calcCandy', () => {
  it('Lv10→30 通常・補正なし', () => {
    const e = { ...newEntry('Blissey'), currentLv: 10, targetLv: 30 };
    const r = calcCandy(e, find('Blissey'));
    expect(r.exp).toBe(11992 - 1560);
    expect(r.candy).toBeGreaterThan(0);
    expect(r.shards).toBeGreaterThan(0);
  });
  it('アメブはアメ約半分・かけら約2.5倍', () => {
    const base = { ...newEntry('Blissey'), currentLv: 30, targetLv: 50 };
    const n = calcCandy(base, find('Blissey'));
    const b = calcCandy({ ...base, method: 'boost' }, find('Blissey'));
    const m = calcCandy({ ...base, method: 'mini' }, find('Blissey'));
    expect(b.candy).toBeLessThanOrEqual(Math.ceil(n.candy / 2) + 20);
    expect(b.shards / n.shards).toBeGreaterThan(2.3);
    expect(b.shards / n.shards).toBeLessThan(2.7);
    expect(m.candy).toBe(b.candy);
    expect(m.shards * 5).toBe(b.shards * 4);
  });
  it('手持ちアメで不足を計算', () => {
    const e = { ...newEntry('Blissey'), currentLv: 10, targetLv: 11, ownCandy: 100 };
    expect(calcCandy(e, find('Blissey')).shortage).toBe(0);
  });
  it('残りEXPを反映', () => {
    const e = { ...newEntry('Blissey'), currentLv: 10, targetLv: 11, expToNext: 40 };
    expect(calcCandy(e, find('Blissey')).candy).toBe(1);
  });
});

describe('addExp', () => {
  const at = (currentLv: number, expToNext: number | null) => ({ currentLv, expToNext });
  it('ゼニガメ Lv18・次まで82に1803 → Lv22・次まで386', () => expect(addExp(at(18, 82), 1803, find('Squirtle').exp)).toEqual({ lv: 22, expToNext: 386 }));
  it('上がらないときは残りだけ減る', () => expect(addExp(at(18, 82), 81, 600)).toEqual({ lv: 18, expToNext: 1 }));
  it('ちょうど上がったら、次のLvの分がまるごと残る', () => expect(addExp(at(18, 82), 82, 600)).toEqual({ lv: 19, expToNext: expBetween(19, 20, 600) }));
  it('最大Lvで止まる', () => expect(addExp(at(69, null), 999999, 600)).toEqual({ lv: 70, expToNext: null }));
});

describe('sleepDays', () => {
  it('30日未満はGSDなし', () => {
    const r = sleepDays(1000, 'none', { sleepExpBonus: 0 }, 'none');
    expect(r).toEqual({ days: 10, withGsd: false, incense: 0 });
  });
  it('30日以上はGSD込み（200/300/200 → 通常より4日短縮）', () => {
    const r = sleepDays(3000, 'none', { sleepExpBonus: 0 }, 'none');
    expect(r.withGsd).toBe(true);
    expect(r.days).toBe(26); // 14日×100 + GSD(200+300+200) + 9日×100 = 3000
  });
  it('GSDだけおこう', () => {
    const r = sleepDays(5000, 'none', { sleepExpBonus: 0 }, 'gsd');
    expect(r.incense).toBe(3);
  });
});

describe('napDays', () => {
  it('チケットフル = 十分な枚数を使った場合と同じ', () => {
    expect(napDays(20000, 'none', Infinity)).toBe(napDays(20000, 'none', 99));
    expect(napDays(20000, 'none', Infinity)).toBeCloseTo(20000 / 600, 5);
  });
  it('チケットありは速い', () => {
    expect(napDays(10000, 'none', 1)).toBeLessThan(napDays(10000, 'none', 0));
  });
});

describe('pickCombo', () => {
  const v = { S: 3, M: 20, L: 100 };
  it('余り最小', () => expect(pickCombo(10, { S: 10, M: 1, L: 1 }, v)).toEqual({ S: 4, M: 0, L: 0 }));
  it('ちょうど', () => expect(pickCombo(120, { S: 10, M: 5, L: 5 }, v)).toEqual({ S: 0, M: 1, L: 1 }));
  it('足りなければ全部', () => expect(pickCombo(500, { S: 1, M: 1, L: 1 }, v)).toEqual({ S: 1, M: 1, L: 1 }));
});

describe('allocate', () => {
  it('ハピナス10不足・バンギラス100不足（並び順優先・タイプアメ優先）', () => {
    const r = allocate(
      [
        { id: 'a', type: 'normal', shortage: 10, enabled: true },
        { id: 'b', type: 'rock', shortage: 100, enabled: true },
      ],
      { universal: { S: 5, M: 2, L: 1 }, type: { rock: { S: 0, M: 2, L: 0 } } },
      { useUniversal: true, useTypeCandy: true },
    );
    expect(r.byId.a.universal).toEqual({ S: 4, M: 0, L: 0 });
    expect(r.byId.b.type).toEqual({ S: 0, M: 2, L: 0 });
    // 残り50個: 万能アメ残り S1 M2 L1 → M2+S1=43では足りないので L1（余り50）
    expect(r.byId.b.universal).toEqual({ S: 0, M: 0, L: 1 });
    expect(r.byId.b.shortageAfter).toBe(0);
    expect(r.byId.b.waste).toBe(50);
  });
});

describe('levelChoices', () => {
  it('現在Lvと、それより上の節目だけ', () => expect(levelChoices(27, 60)).toEqual([27, 30, 50, 60, 70, 80]));
  it('現在Lvが節目でも重ならない', () => expect(levelChoices(30, 30)).toEqual([30, 50, 60, 70, 80]));
  it('節目でない目標Lvも入れる', () => expect(levelChoices(40, 55)).toEqual([40, 50, 55, 60, 70, 80]));
});
