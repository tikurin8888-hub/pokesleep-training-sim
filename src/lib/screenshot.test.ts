import { describe, expect, it } from 'vitest';
import { repickSpecies, suggestSpecies, toIvEntry, type ScreenshotRead } from './screenshot';

/** クワガノンの画面で、種族名だけ読めなかったとき */
const read = (patch: Partial<ScreenshotRead> = {}): ScreenshotRead => ({
  speciesName: '', nickname: 'ビリビリ', level: 40, mainSkill: 'エナジーチャージS', skillLevel: 3, nature: 'いじっぱり',
  subSkills: [], ingredients: ['めざましコーヒー', 'あじわいキノコ', 'あまいミツ'], ingredientCounts: [2, 4, 11], confidence: 'low', ...patch,
});

describe('種族名が読めないスクショ', () => {
  it('スキルと食材から候補を出し、食材構成も読み取る', () => {
    const { entry, warnings } = toIvEntry(read());
    expect(entry.pokemon).toBe('Vikavolt');
    expect(entry.shot!.candidates.slice(0, 3)).toEqual(['Vikavolt', 'Charjabug', 'Grubbin']);
    expect(entry.ingredient).toBe('ABC');
    expect(warnings[0]).toContain('特定できませんでした');
  });
  it('食材がまったく合わない種族なら、違うかもしれないと知らせる', () => {
    const { entry, warnings } = toIvEntry(read({ speciesName: 'フシギダネ', ingredients: ['めざましコーヒー', 'あじわいキノコ', ''] }));
    expect(entry.pokemon).toBe('Bulbasaur');
    expect(entry.shot!.candidates).toContain('Vikavolt');
    expect(warnings.join()).toContain('食材がこのポケモンと合いません');
  });
  it('正しく読めたときは候補を出さない', () => {
    expect(toIvEntry(read({ speciesName: 'クワガノン' })).entry.shot!.candidates).toEqual([]);
  });
  it('選び直しても、読み取った食材構成とスキルLvを保つ', () => {
    const { entry } = toIvEntry(read({ speciesName: 'なぞ' }));
    expect(repickSpecies(entry, 'Vikavolt')).toMatchObject({ pokemon: 'Vikavolt', ingredient: 'ABC', skillLevel: 3 });
    expect(repickSpecies({}, 'Vikavolt').ingredient).toBe('AAA');
  });
  it('手がかりがなければ候補なし', () => expect(suggestSpecies('', [])).toEqual([]));
});
