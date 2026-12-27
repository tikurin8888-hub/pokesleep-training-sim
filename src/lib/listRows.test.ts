import { describe, expect, it } from 'vitest';
import { emptyData, newEntry, type AppData } from '../model';
import { compute, listRows } from './compute';

const at = (pokemon: string, currentLv: number) => ({ ...newEntry(pokemon), currentLv, targetLv: 60 });
const data: AppData = { ...emptyData(), entries: [at('Charizard', 30), at('Pikachu', 50), at('Eevee', 30), at('Snorlax', 10)] };
const { rows } = compute(data);
const show = (order?: Parameters<typeof listRows>[1]) => listRows(rows, order).map((x) => [x.row.entry.currentLv, x.rank]);

describe('listRows', () => {
  it('Lv順に見せても、優先順位の番号と元の並びは変わらない', () => {
    const before = rows.map((r) => r.entry.id);
    expect(show()).toEqual([[30, 0], [50, 1], [30, 2], [10, 3]]);
    expect(show('lvDesc')).toEqual([[50, 1], [30, 0], [30, 2], [10, 3]]);
    expect(show('lvAsc')).toEqual([[10, 3], [30, 0], [30, 2], [50, 1]]);
    expect(rows.map((r) => r.entry.id)).toEqual(before);
  });
  it('並び順の設定は、アメの割当に影響しない', () => {
    const inventory = { universal: { S: 0, M: 5, L: 1 }, type: {} };
    const on = { ...data, inventory, settings: { ...data.settings, useUniversal: true } };
    const alloc = (d: AppData) => compute(d).rows.map((r) => r.alloc);
    expect(alloc({ ...on, settings: { ...on.settings, listOrder: 'lvAsc' } })).toEqual(alloc(on));
  });
});
