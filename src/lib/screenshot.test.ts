import { describe, expect, it } from 'vitest';
import { POKEMON } from '../data/pokemon';
import { newIvEntry } from '../model';
import { INGREDIENT_JA, INGREDIENT_LOOK, SKILL_JA } from '../data/expectLabels';
import { buildIv, pokemonInfo } from './expect';
import { mergeStock, parseHelpSeconds, repickSpecies, toIvEntry, type ScreenshotRead } from './screenshot';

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
    expect(warnings[0]).toContain('「クワガノン」と判断しました');
  });
  it('正しく読めたときは候補を出さない', () => {
    expect(toIvEntry(read({ speciesName: 'クワガノン' })).entry.shot!.candidates).toEqual([]);
  });
  it('選び直しても、読み取った食材構成とスキルLvを保つ', () => {
    const { entry } = toIvEntry(read({ speciesName: 'なぞ' }));
    expect(repickSpecies(entry, 'Vikavolt')).toMatchObject({ pokemon: 'Vikavolt', ingredient: 'ABC', skillLevel: 3 });
    expect(repickSpecies({}, 'Vikavolt').ingredient).toBe('AAA');
  });
  it('手がかりがなければ候補なし', () => {
    const { entry, warnings } = toIvEntry(read({ speciesName: 'なぞ', nickname: '', mainSkill: '', ingredients: [], ingredientCounts: [] }));
    expect(entry.shot!.candidates).toEqual([]);
    expect(warnings[0]).toContain('特定できませんでした');
  });
});

/** 実際に読めなかった画面（クワガノン Lv60、ニックネーム「キノガノン」、コーヒーは名札で半分隠れている） */
const kinoganon = (patch: Partial<ScreenshotRead> = {}): ScreenshotRead => ({
  speciesName: 'キノガノン', nickname: 'キノガノン', level: 60, mainSkill: 'エナジーチャージS', skillLevel: 3, nature: 'うっかりや',
  subSkills: ['おてつだいスピードS', '最大所持数アップL', '食材確率アップM', 'スキル確率アップS', 'スキルレベルアップS'],
  ingredients: ['めざましコーヒー', 'あじわいキノコ', 'あじわいキノコ'], ingredientCounts: [2, 4, 7], helpTime: '38分16秒ごと', confidence: 'high', ...patch,
});

describe('ニックネーム「キノガノン」のクワガノン', () => {
  it.each([
    ['ニックネームをそのまま種族名にした', {}],
    ['種族名が空', { speciesName: '' }],
    ['キノコから別の種族と読み違えた', { speciesName: 'モロバレル' }],
    ['進化前と読み違えた', { speciesName: 'デンヂムシ' }],
    ['隠れた食材が読めない', { speciesName: 'モロバレル', ingredients: ['', 'あじわいキノコ', 'あじわいキノコ'] }],
    ['隠れた食材を読み違えた', { ingredients: ['リラックスカカオ', 'あじわいキノコ', 'あじわいキノコ'] }],
    ['おてつだい時間が読めない', { helpTime: '' }],
  ])('%s', (_, patch) => {
    const { entry } = toIvEntry(kinoganon(patch));
    expect(entry.pokemon).toBe('Vikavolt');
    expect(entry.ingredient).toBe('ABB');
    expect(entry.memo).toBe('キノガノン');
  });
  it('おてつだい時間の表記', () => {
    expect(parseHelpSeconds('38分16秒ごと')).toBe(2296);
    expect(parseHelpSeconds('1時間2分3秒')).toBe(3723);
    expect(parseHelpSeconds('')).toBe(0);
  });
});

it('正しく読めたスクショは、どの種族でも別の種族に置き換えない', () => {
  for (const p of POKEMON) {
    const info = pokemonInfo(p.key);
    if (!info?.frequency) continue;
    for (const helpTime of ['', 'calc']) {
      const t = buildIv(newIvEntry(p.key, { currentLv: 60 })).frequencyWithHelpingBonus(0);
      const { entry } = toIvEntry({
        speciesName: p.name, nickname: p.name, level: 60, mainSkill: SKILL_JA[info.skill] ?? '', skillLevel: 3, nature: 'まじめ', subSkills: [],
        ingredients: [info.ing1, info.ing2, info.ing2].map((x) => INGREDIENT_JA[x.name] ?? ''), ingredientCounts: [info.ing1.c1, info.ing2.c2, info.ing2.c3],
        helpTime: helpTime && `${Math.floor(t / 60)}分${Math.floor(t % 60)}秒`, confidence: 'high',
      });
      const got = POKEMON.find((x) => x.key === entry.pokemon)!;
      // 同名のフォルム違い（ハロウィン2種など）は区別できないので、名前で比べる
      expect(got.name).toBe(p.name);
    }
  }
}, 30_000); // 全種族の総当たりなので、遅いCIでは標準の5秒を超えることがある

describe('手持ち食材のスクショ', () => {
  const read = (items: [string, number][], total = 0, limit = 0) => ({ items: items.map(([name, count]) => ({ name, count })), total, limit, confidence: 'high' });
  it('スクロールして撮った2枚をまとめ、重なりは1回だけ数える', () => {
    const m = mergeStock([read([['ふといながねぎ', 34], ['モーモーミルク', 12]], 66), read([['モーモーミルク', 12], ['とくせんリンゴ', 20]], 66)]);
    expect(m).toEqual({ counts: { leek: 34, milk: 12, apple: 20 }, complete: true, limit: null, warnings: [] });
  });
  it('バッグの食材画面（実際の画面の内容）で、折り返した名前も合計も合う', () => {
    const m = mergeStock([read([
      ['あったかジン\nジャー', 110], ['リラックスカカオ', 101], ['ワカクサコーン', 88], ['げきからハーブ', 85], ['あまいミツ', 85], ['ピュアなオイル', 74],
      ['つやつやアボカド', 71], ['あじわいキノコ', 62], ['マメミート', 48], ['ワカクサ大豆', 48], ['とくせんエッグ', 10], ['あんみんトマト', 8],
    ], 790, 800)]);
    expect(m.complete).toBe(true);
    expect(m.limit).toBe(800);
    expect(m.counts).toEqual({ ginger: 110, cacao: 101, corn: 88, herb: 85, honey: 85, oil: 74, avocado: 71, mushroom: 62, sausage: 48, soy: 48, egg: 10, tomato: 8 });
  });
  it('画面の合計と合わない・合計が見えないときは、写っていない食材を0と決めつけない', () => {
    const m = mergeStock([read([['ふといながねぎ', 34]], 40)]);
    expect(m.complete).toBe(false);
    expect(m.warnings[0]).toContain('合計は40個、読み取れたのは34個');
    expect(mergeStock([read([['ふといながねぎ', 34]])])).toEqual({ counts: { leek: 34 }, complete: false, limit: null, warnings: [] });
  });
  it('同じ食材が違う数で読めた・名前が分からないときは知らせる', () => {
    const m = mergeStock([read([['ワカクサ大豆', 5], ['ワカクサ大豆', 50], ['なぞの実', 3]])]);
    expect(m.counts).toEqual({ soy: 50 });
    expect(m.warnings.join()).toContain('ワカクサ大豆は、違う数');
    expect(m.warnings.join()).toContain('「なぞの実」3個');
  });
  it('食材はすべて見た目の説明がある', () => {
    expect(Object.keys(INGREDIENT_LOOK).sort()).toEqual(Object.keys(INGREDIENT_JA).sort());
  });
});
