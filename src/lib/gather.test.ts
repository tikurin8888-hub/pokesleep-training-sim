import { expect, test } from 'vitest';
import { defaultExpectSettings, newIvEntry, type IvEntry } from '../model';
import { INGREDIENTS, membersOf } from './party';
import { gatherOrder } from './gather';

const mk = (id: string, pokemon: string, currentLv = 60): IvEntry => ({ ...newIvEntry(pokemon, { currentLv, targetLv: 60, ingredient: 'AAA' }), id });
const members = membersOf([mk('weak', 'Venusaur', 15), mk('honey', 'Venusaur'), mk('milk', 'Blastoise')], defaultExpectSettings(), 'current');
const rate = (id: string, ing: string) => members.find((m) => m.entry.id === id)!.daily(0, 0, 0).ings[INGREDIENTS.indexOf(ing)];

test('足りない数を担当が集める速さで割り、時間がかかる順に並べる', () => {
  const honey = rate('honey', 'honey'), milk = rate('milk', 'milk');
  // ミツのほうが不足は少ないが、時間は長くかかる
  const rows = [
    { ing: 'milk', keep: Math.round(milk * 2), have: 0 },
    { ing: 'honey', keep: 10 + Math.round(honey * 4), have: 10 },
    { ing: 'coffee', keep: 50, have: 0 },
    { ing: 'apple', keep: 5, have: 5 },
  ];
  const r = gatherOrder(rows, members);
  expect(r.map((x) => [x.ing, x.by, x.later])).toEqual([['honey', 'honey', false], ['milk', 'milk', false], ['coffee', null, false]]);
  expect(r[0].short).toBe(Math.round(honey * 4));
});

test('担当が1日で余裕をもって集められる数なら、来週でも間に合う', () => {
  const milk = rate('milk', 'milk');
  const later = (short: number) => gatherOrder([{ ing: 'milk', keep: short, have: 0 }], members)[0].later;
  expect(later(Math.floor(milk * 0.8))).toBe(true);
  expect(later(Math.ceil(milk * 0.8))).toBe(false);
});
