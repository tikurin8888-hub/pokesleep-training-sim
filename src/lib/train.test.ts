import { describe, expect, it } from 'vitest';
import { emptyData, newEntry, newIvEntry, type AppData } from '../model';
import { applyExp, boostLeft, compute, sendIvToTraining } from './compute';
import { applyTraining, reachableLv, trainCost } from './train';

const iv = newIvEntry('Larvitar', { id: 'iv', currentLv: 30, targetLv: 40, evolveTo: 'Tyranitar', skillLevel: 2 });
function make(own: number, uni = { S: 0, M: 0, L: 0 }): AppData {
  const d = sendIvToTraining({ ...emptyData(), ivEntries: [iv] }, iv, { ownCandy: own });
  return { ...d, inventory: { ...d.inventory, universal: uni }, settings: { ...d.settings, useUniversal: true, ownedShards: 1_000_000 } };
}
const need = compute(make(0)).rows[0].candy;

describe('育成した', () => {
  it('目標まで上げて進化: ボックスのLv・種族・スキルLvが変わり、リストから外れ、かけらが減る', () => {
    const d = make(need.candy + 7);
    const after = applyTraining(d, d.entries[0].id, { lv: 40, evolved: true, usedCandy: true });
    expect(after.entries).toEqual([]);
    expect(after.ivEntries[0]).toMatchObject({ pokemon: 'Tyranitar', currentLv: 40, evolveTo: null, skillLevel: 4 });
    expect(after.settings.ownedShards).toBe(1_000_000 - need.shards);
  });

  it('万能アメの余りは、同じ系統の手持ちアメに足す', () => {
    const base = make(need.candy - 5, { S: 0, M: 2, L: 0 });
    const d = { ...base, entries: [...base.entries, { ...base.entries[0], id: 'other', fromIv: undefined, pokemon: 'Pupitar' }] };
    const after = applyTraining(d, d.entries[0].id, { lv: 40, evolved: true, usedCandy: true });
    expect(after.inventory.universal.M).toBe(1);
    expect(after.entries.map((e) => [e.id, e.ownCandy])).toEqual([['other', 15]]);
  });

  it('途中のLvまで: 残りの必要アメと合わせると、一度に上げる場合と同じ数になる', () => {
    const d = make(need.candy);
    const id = d.entries[0].id;
    const half = applyTraining(d, id, { lv: 35, evolved: false, usedCandy: true });
    expect(half.entries[0]).toMatchObject({ pokemon: 'Larvitar', currentLv: 35, targetLv: 40, evolve: true });
    expect(half.ivEntries[0].currentLv).toBe(35);
    const rest = compute(half).rows[0].candy;
    expect(rest.candy).toBe(half.entries[0].ownCandy);
    expect(rest.shortage).toBe(0);
    expect(need.shards - (1_000_000 - half.settings.ownedShards)).toBe(rest.shards);
  });

  it('睡眠で上がったときは在庫を減らさない', () => {
    const d = make(50);
    const after = applyTraining(d, d.entries[0].id, { lv: 31, evolved: false, usedCandy: false });
    expect(after.entries[0]).toMatchObject({ currentLv: 31, ownCandy: 50, expToNext: null });
    expect(after.settings).toEqual(d.settings);
  });

  it('はじめに出すLvは、在庫で届く一番高いLv', () => {
    const none = make(0);
    const d = make(trainCost(none, none.entries[0].id, { lv: 35, evolved: false })!.candy.candy);
    expect(reachableLv(d, d.entries[0])).toBe(35);
    const full = make(need.candy);
    expect(reachableLv(full, full.entries[0])).toBe(40);
    expect(reachableLv(none, none.entries[0])).toBe(40);
  });
});

describe('もらったEXPとアメブの残り', () => {
  const squirtle = { ...newEntry('Squirtle'), currentLv: 18, targetLv: 60, expToNext: 82, method: 'boost' as const };
  const base: AppData = { ...emptyData(), entries: [squirtle], settings: { ...emptyData().settings, boostLimit: 1000 } };
  const left = (d: AppData) => boostLeft(d.settings, compute(d).totals);
  const added = applyExp(base, squirtle.id, 1803);

  it('ゼニガメ: Lv22・次まで386からLv60まで857個、残り143個', () => {
    expect(added.entries[0]).toMatchObject({ currentLv: 22, expToNext: 386, targetLv: 60 });
    expect(compute(added).totals.boostCandy).toBe(857);
    expect(left(added)).toBe(143);
  });

  it('進化のアメ・OFF・アメブ以外は数えない', () => {
    const set = (p: object) => left({ ...added, entries: [{ ...added.entries[0], ...p }] });
    expect(set({ evolve: true })).toBe(143);
    expect(set({ enabled: false })).toBe(1000);
    expect(set({ method: 'mini' })).toBe(1000);
    expect(left({ ...added, settings: { ...added.settings, boostLimit: null } })).toBeNull();
  });

  it('「育成した」でリストから外れても、残りは変わらない', () => {
    const done = applyTraining(added, squirtle.id, { lv: 60, evolved: false, usedCandy: true });
    expect(done.entries).toEqual([]);
    expect(done.settings.boostUsed).toBe(857);
    expect(left(done)).toBe(143);
  });

  it('ボックスのLvと、同じ個体の別の行にも反映し、目標を超えたら目標も上げる', () => {
    const d = make(0);
    const two = { ...d, entries: [d.entries[0], { ...d.entries[0], id: 'copy', targetLv: 60 }] };
    const after = applyExp(two, d.entries[0].id, 30000);
    const lv = after.entries[0].currentLv;
    expect(lv).toBeGreaterThan(40);
    expect(after.entries.map((e) => [e.currentLv, e.targetLv])).toEqual([[lv, lv], [lv, 60]]);
    expect(after.ivEntries[0]).toMatchObject({ currentLv: lv, targetLv: lv });
  });
});
