import { describe, expect, it } from 'vitest';
import { entryFromIv, newEntry, newIvEntry } from '../model';
import { inBoxOrder } from './compute';

describe('inBoxOrder', () => {
  it('Lvの高い順、同じLvは図鑑番号順、種類も同じならボックスの登録順に並べる', () => {
    const iv = (pokemon: string, currentLv: number) => newIvEntry(pokemon, { currentLv });
    const [first, second, luxray, high] = [iv('Pikachu', 30), iv('Pikachu', 30), iv('Luxray', 30), iv('Tyranitar', 50)];
    const manual = { ...newEntry('Pikachu'), currentLv: 30 };
    const list = [luxray, second, first, high].map(entryFromIv);
    const got = inBoxOrder([manual, ...list], [first, second, luxray, high]);
    expect(got.map((e) => e.fromIv)).toEqual([high.id, first.id, second.id, undefined, luxray.id]);
  });
});
