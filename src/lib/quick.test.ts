import { describe, expect, test } from 'vitest';
import { defaultExpectSettings, newIvEntry, type ExpectSettings } from '../model';
import pokemons from '../vendor/nitoyon/data/pokemons';
import type { SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import { NATURE_LIST, SUBSKILL_LIST, calcLevel, targetIv } from './expect';
import { compositions, quickCalc, variant, type Build } from './quick';

let seed = 1;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const pick = <T,>(xs: T[]) => xs[rnd(xs.length)];
const subs = () => { const left = SUBSKILL_LIST.map((x) => x.key as SubSkillType); return Array.from({ length: 5 }, () => left.splice(rnd(left.length), 1)[0]); };

const base: ExpectSettings = { ...defaultExpectSettings(), useRecipe: true };
const SETTINGS: [string, ExpectSettings][] = [
  ['初期値', base],
  ['フィールド指定なし・料理換算なし', { ...base, fieldIndex: -1, useRecipe: false }],
  ['げんき回復あり・短い睡眠・こまめにタップ', { ...base, fieldIndex: 3, fieldBonus: 55, sleepHours: 6.3, tapMinutes: 45, e4eCount: 3, helpBonusCount: 2 }],
  ['キャンチケON', { ...base, campTicket: true }],
  ['キャンチケON・1日1回だけタップ', { ...base, campTicket: true, tapMinutes: 1440, sleepHours: 0 }],
  ['1日1回だけタップ', { ...base, tapMinutes: 1440, sleepHours: 0 }],
  ...(['berry', 'ing', 'skill'] as const).flatMap((expertEffect): [string, ExpectSettings][] => [7, 8].map((fieldIndex) => [`EX${fieldIndex}・${expertEffect}`, { ...base, fieldIndex, expertEffect, favoriteType: ['water', 'grass', 'psychic'] }])),
];

describe('まとめて計算しても、1匹ずつの計算と同じ値になる', () => {
  test.each(SETTINGS)('%s', (_, s) => {
    for (const p of pokemons.filter((x) => x.frequency > 0)) {
      const iv = targetIv(newIvEntry(p.name, { currentLv: pick([5, 24, 30, 50, 60, 75, 100]), skillLevel: 1 + rnd(4), ribbon: rnd(5), subSkills: subs() }));
      const calc = quickCalc(iv, s);
      for (let i = 0; i < 6; i++) {
        const b: Build = { nature: pick(NATURE_LIST).key, subSkills: subs(), ingredient: pick(compositions(iv)) };
        const want = calcLevel(variant(iv, b), s);
        const got = calc(b);
        const near = (x: number, y: number, what: string) => {
          if (!(Math.abs(x - y) <= Math.abs(y) * 1e-9 + 1e-9)) throw new Error(`${p.name} Lv${iv.level} ${JSON.stringify(b)} ${what}: ${x} ≠ ${y}`);
        };
        near(got.total, want.total, '総合');
        near(got.berryEnergy, want.berryEnergy, 'きのみ');
        near(got.skillCount, want.skillCount, 'スキル回数');
        near(got.skillEnergy, want.skillEnergy, 'スキルのエナジー');
        near(got.skillValue, want.skillValue, 'スキルの効果量');
        expect([...got.names].sort()).toEqual(want.ingredients.map((x) => x.name).sort());
        for (const x of want.ingredients) near(got.counts[got.names.indexOf(x.name as (typeof got.names)[number])], x.count, x.name);
      }
    }
  });
});
