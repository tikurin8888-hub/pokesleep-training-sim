import { describe, expect, test } from 'vitest';
import { computeIv, lastSlotGain } from './expect';
import { defaultExpectSettings, entryFromIv, newIvEntry } from '../model';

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

import { toIvEntry, matchIngredientType, matchSpecies } from './screenshot';

describe('スクショ読み取り結果の変換', () => {
  test('種族・性格・サブスキル・食材を対応づける', () => {
    const { entry, warnings } = toIvEntry({
      speciesName: 'リザードン', nickname: 'ひのこ', level: 32, mainSkill: '食材ゲットS', skillLevel: 4,
      nature: 'さみしがり', subSkills: ['おてつだいスピードM', '食材確率アップＭ', 'スキルレベルアップS', '', ''],
      ingredients: ['マメミート', 'マメミート', 'げきからハーブ'], confidence: 'high',
    });
    expect(entry.pokemon).toBe('Charizard');
    expect(entry.nature).toBe('Lonely');
    expect(entry.subSkills).toEqual(['Helping Speed M', 'Ingredient Finder M', 'Skill Level Up S', null, null]);
    expect(entry.currentLv).toBe(32);
    expect(entry.skillLevel).toBe(4);
    expect(entry.memo).toBe('ひのこ');
    expect(['AAA', 'AAB', 'ABB', 'ABA', 'AAC', 'ABC']).toContain(entry.ingredient);
    console.log(entry.ingredient, warnings);
  });
  test('分からないものは警告', () => {
    const { warnings } = toIvEntry({ speciesName: 'なぞのポケモン', nickname: '', level: 10, mainSkill: '', skillLevel: 0, nature: '', subSkills: [], ingredients: [], confidence: 'low' });
    expect(warnings.length).toBeGreaterThan(1);
  });
  test('ひらがなでも種族が分かる', () => {
    expect(matchSpecies('ぴかちゅう')).toBe('Pikachu');
    expect(matchIngredientType('Bulbasaur', ['あまいミツ', 'あんみんトマト', 'ほっこりポテト'])).toBe('ABC');
  });
  test('食材名が読めなくても個数から構成が分かる（レントラー x2/x4/x7）', () => {
    // Lv30枠 x4 はオイル（トマトなら5）、Lv60枠はオイル名が読めればB
    expect(matchIngredientType('Luxray', ['', '', 'ピュアなオイル'], [2, 4, 7])).toBe('ABB');
    expect(matchIngredientType('Luxray', ['', '', ''], [2, 4, 5])).toBe('ABC');
  });
});

describe('おやすみリボン', () => {
  test('リボンで進化前のおてつだい回数・所持数が増える', () => {
    const s = defaultExpectSettings();
    const a = computeIv(newIvEntry('Bulbasaur', { currentLv: 30, targetLv: 30 }), s);
    const b = computeIv(newIvEntry('Bulbasaur', { currentLv: 30, targetLv: 30, ribbon: 4 }), s);
    expect(b.current!.helpCount).toBeGreaterThan(a.current!.helpCount);
  });
});

describe('nitoyon さんの初期設定にそろえる', () => {
  test('料理換算・げんき回復をそろえると nitoyon と同じ値（ハピナスLv60）', () => {
    const s = { ...defaultExpectSettings(), fieldIndex: -1, fieldBonus: 85, useRecipe: true, recipeLevel: 30, recipeBonus: 25, recipeUsage: 80, e4eCount: 3, e4eEnergy: 18 };
    const e = newIvEntry('Blissey', { currentLv: 60, targetLv: 60, skillLevel: 3, nature: 'Rash', ribbon: 2,
      subSkills: ['Energy Recovery Bonus', 'Helping Speed S', 'Inventory Up S', 'Ingredient Finder M', 'Ingredient Finder S'] });
    const r = computeIv(e, s).current!;
    expect(Math.round(r.berryEnergy)).toBe(10849);
    expect(Math.round(r.ingEnergy)).toBe(33546);
    expect(r.ingCount.toFixed(1)).toBe('87.1');
    expect(Math.round(r.total)).toBe(44395);
  });
});

describe('進化させて計算', () => {
  test('コリンクLv10→目標Lv30でレントラーとして計算し、スキルLvも進化回数ぶん上がる', () => {
    const s = defaultExpectSettings();
    const base = newIvEntry('Shinx', { currentLv: 10, targetLv: 30, skillLevel: 1, nature: 'Serious' });
    const plain = computeIv(base, s);
    const evo = computeIv({ ...base, evolveTo: 'Luxray' }, s);
    expect(plain.target?.pokemon).toBe('Shinx');
    expect(evo.current?.pokemon).toBe('Shinx');
    expect(evo.target?.pokemon).toBe('Luxray');
    expect(evo.target?.name).toBe('レントラー');
    expect(evo.target!.skillLevel).toBe(plain.target!.skillLevel + 2);
    expect(evo.target!.total).toBeGreaterThan(plain.target!.total);
  });
  test('育成リストへ送ると「進化させる」も引き継ぐ', () => {
    const e = entryFromIv(newIvEntry('Shinx', { currentLv: 10, targetLv: 30, evolveTo: 'Luxio' }));
    expect(e.evolve).toBe(true);
    expect(e.evolveTo).toBe('Luxio');
  });
});

describe('同じ系統のアメは共通', () => {
  test('ヨーギラスとバンギラスで手持ちアメを上から順に使う', async () => {
    const { compute } = await import('./compute');
    const { newEntry } = await import('../model');
    const { normalize } = await import('./storage');
    const a = { ...newEntry('Larvitar'), currentLv: 10, targetLv: 15, ownCandy: 100 };
    const b = { ...newEntry('Tyranitar'), currentLv: 50, targetLv: 55, ownCandy: 100 };
    const data = normalize({ entries: [a, b] });
    const r = compute(data);
    const [ra, rb] = r.rows;
    expect(ra.candy.ownUsed).toBe(Math.min(100, ra.candy.candy));
    expect(rb.candy.ownUsed).toBe(Math.min(100 - ra.candy.ownUsed!, rb.candy.candy));
    expect(rb.candy.shortage).toBe(rb.candy.candy - rb.candy.ownUsed!);
  });
});

describe('きのみバーストで NaN にならない', () => {
  for (const name of ['Sceptile', 'Latios']) {
    const cases: [string, Partial<ReturnType<typeof defaultExpectSettings>>][] = [
      ['フィールド指定なし', { fieldIndex: -1 }],
      ['好きなきのみ未選択', { fieldIndex: 0, favoriteType: [] }],
    ];
    for (const [label, patch] of cases) {
      test(`${name} ${label}`, () => {
        const e = newIvEntry(name, { currentLv: 30, targetLv: 60 });
        const r = computeIv(e, { ...defaultExpectSettings(), ...patch });
        expect(Number.isFinite(r.current?.total)).toBe(true);
        expect(Number.isFinite(r.target?.total)).toBe(true);
        expect(Number.isFinite(r.target?.skillValue)).toBe(true);
      });
    }
  }
});

import { syncEntriesFromIv, syncIvFromEntry } from '../model';
describe('個体と育成リストの同期', () => {
  test('個体のLv・性格・進化を育成リストに反映', () => {
    const iv = newIvEntry('Shinx', { currentLv: 20, targetLv: 50, nature: 'Timid' });
    const t = { ...entryFromIv(iv), expToNext: 100 };
    const other = entryFromIv(newIvEntry('Pikachu'));
    const iv2 = { ...iv, currentLv: 22, nature: 'Serious', evolveTo: 'Luxray' };
    const [a, b] = syncEntriesFromIv([t, { ...other, fromIv: 'x' }], iv2, iv);
    expect(a.currentLv).toBe(22);
    expect(a.expToNext).toBeNull();
    expect(a.nature).toBe('none');
    expect(a.evolve).toBe(true);
    expect(a.evolveTo).toBe('Luxray');
    expect(b.fromIv).toBe('x');
  });
  test('育成リストのLvを個体に反映', () => {
    const iv = newIvEntry('Shinx', { currentLv: 20, targetLv: 50 });
    const t = { ...entryFromIv(iv), currentLv: 25, targetLv: 55 };
    const [r] = syncIvFromEntry([iv], t);
    expect(r.currentLv).toBe(25);
    expect(r.targetLv).toBe(55);
  });
});

describe('Lv80（予測）', () => {
  const s = defaultExpectSettings();
  const subs = ['Helping Speed S', 'Inventory Up S', 'Ingredient Finder S', 'Berry Finding S'];
  const at = (last: string | null, targetLv = 80, pokemon = 'Pikachu') => newIvEntry(pokemon, { currentLv: 60, targetLv, subSkills: [...subs, last] });

  test('5枠目はLv80で初めて効く', () => {
    const total = (e: ReturnType<typeof at>) => computeIv(e, s).target!.total;
    expect(total(at('Helping Speed M', 70))).toBe(total(at(null, 70)));
    expect(total(at('Helping Speed M'))).toBeGreaterThan(total(at(null)));
    expect(total(at(null))).toBeGreaterThan(total(at(null, 70)));
  });
  test('5枠目だけの伸びを出す', () => {
    const g = lastSlotGain(at('Helping Speed M'), s)!;
    expect(g.total).toBeCloseTo(computeIv(at('Helping Speed M'), s).target!.total - computeIv(at(null), s).target!.total);
    expect(g.totalPct).toBeGreaterThan(0);
    expect(lastSlotGain(at('Skill Level Up M'), s)!.skillLevel).toBe(2);
    expect(lastSlotGain(at('Sleep EXP Bonus'), s)!.total).toBe(0);
  });
  test('開いていない・未入力なら出さない', () => {
    expect(lastSlotGain(at('Helping Speed M', 70), s)).toBeNull();
    expect(lastSlotGain(at(null), s)).toBeNull();
  });
});

describe('いいキャンプチケット', () => {
  const at = (campTicket: boolean) => computeIv(newIvEntry('Blissey', { currentLv: 60, targetLv: 60 }), { ...defaultExpectSettings(), campTicket }).target!;
  test('おてつだいの回数と最大所持数が1.2倍になる', () => {
    const off = at(false), on = at(true);
    expect(on.helpCount / off.helpCount).toBeCloseTo(1.2, 1);
    expect(on.carryLimit).toBe(Math.ceil(off.carryLimit * 1.2));
    expect(Math.abs(on.helpSeconds - off.helpSeconds / 1.2)).toBeLessThanOrEqual(1);
    expect(on.total).toBeGreaterThan(off.total);
  });
});
