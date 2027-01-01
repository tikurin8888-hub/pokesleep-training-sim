import { describe, expect, it } from 'vitest';
import { emptyData, newIvEntry, syncEntriesFromIv, type AppData } from '../model';
import { compute, previewTraining, sendIvsToTraining, sendIvToTraining } from './compute';

const iv = newIvEntry('Charizard', { currentLv: 30, targetLv: 60, collapsed: false });
const base: AppData = { ...emptyData(), ivEntries: [iv] };

describe('previewTraining', () => {
  it('育成リストにいない個体は「入れたとしたら」のアメを返し、データは変えない', () => {
    const before = JSON.stringify(base);
    const at60 = previewTraining(base, iv, 60)!;
    expect(at60.candy.candy).toBe(compute(sendIvToTraining(base, iv)).rows[0].candy.candy);
    expect(previewTraining(base, iv, 50)!.candy.candy).toBeLessThan(at60.candy.candy);
    expect(JSON.stringify(base)).toBe(before);
  });
  it('今のLv以下ならアメはいらない', () => {
    expect(previewTraining(base, iv, 30)).toBeNull();
    expect(previewTraining(base, iv, 20)).toBeNull();
  });
  it('育成リストにいれば、その手持ちアメと育成方法で、お試しLvまでを計算する', () => {
    const d = sendIvToTraining(base, iv, { method: 'boost', ownCandy: 100 });
    const row = previewTraining(d, iv, 50)!;
    expect(row.entry.method).toBe('boost');
    expect(row.candy.shortage).toBe(row.candy.candy - 100);
    const synced = compute({ ...d, entries: syncEntriesFromIv(d.entries, { ...iv, targetLv: 50 }, iv) }).rows[0];
    expect(row.candy).toEqual(synced.candy);
  });
});

describe('sendIvToTraining', () => {
  it('手持ちアメは同じ系統で共通にする', () => {
    const first = sendIvToTraining(base, iv, { ownCandy: 70 });
    const other = newIvEntry('Charmander', { currentLv: 10, targetLv: 20 });
    expect(sendIvToTraining(first, other).entries.map((e) => e.ownCandy)).toEqual([70, 70]);
    expect(sendIvToTraining(first, other, { ownCandy: 5 }).entries.map((e) => e.ownCandy)).toEqual([5, 5]);
  });
});

describe('sendIvsToTraining', () => {
  const a = newIvEntry('Charmander', { currentLv: 10, targetLv: 20 });
  const b = newIvEntry('Pikachu', { currentLv: 10, targetLv: 20 });
  const start = sendIvToTraining({ ...base, ivEntries: [iv, a, b] }, iv, { ownCandy: 70 });
  const from = (d: AppData) => d.entries.map((e) => e.fromIv);

  it('選んだ順のまま末尾に入れ、手持ちアメは同じ系統で引き継ぎ、詳細は開かない', () => {
    const d = sendIvsToTraining(start, [a.id, b.id]);
    expect(from(d)).toEqual([iv.id, a.id, b.id]);
    expect(d.entries.map((e) => e.ownCandy)).toEqual([70, 70, 0]);
    expect(d.entries.every((e) => e.collapsed)).toBe(true);
  });
  it('一番上に入れる設定でも、選んだ順を保つ', () => {
    const d = sendIvsToTraining({ ...start, settings: { ...start.settings, addToTop: true } }, [a.id, b.id]);
    expect(from(d)).toEqual([a.id, b.id, iv.id]);
  });
  it('すでに入っている個体は飛ばし、1匹だけなら詳細を開く', () => {
    const d = sendIvsToTraining(start, [iv.id, b.id]);
    expect(from(d)).toEqual([iv.id, b.id]);
    expect(d.entries.map((e) => !!e.collapsed)).toEqual([true, false]);
  });
});
