import { describe, expect, test } from 'vitest';
import { defaultExpectSettings, defaultSwapPlan, newIvEntry, type ExpectSettings } from '../model';
import type { PokemonType } from '../data/types';
import { buildIv, strengthOf, targetIv } from './expect';
import { compareSwap, planOf, putSlot, slotsOf, swapMembers, teamTotal } from './swap';

const s = (favoriteType: PokemonType[]): ExpectSettings => ({ ...defaultExpectSettings(), favoriteType });
const none = s(['water', 'fire', 'ice']);
const sceptile = newIvEntry('Sceptile', { currentLv: 50, targetLv: 60, skillLevel: 3 });
const latios = newIvEntry('Latios', { currentLv: 10, targetLv: 50, skillLevel: 1 });
const mate = (pokemon: string, lv = 50) => newIvEntry(pokemon, { currentLv: lv, targetLv: lv });
const mates = [mate('Raichu'), mate('Aggron'), mate('Blastoise'), mate('Victreebel')];
const skillOf = (name: string, team: string[], skillLevel = 3) => {
  const iv = buildIv(newIvEntry(name, { currentLv: 50, targetLv: 50, skillLevel }));
  const r = strengthOf(iv, none, { helpBonusCount: 0, recoveryBonusCount: 0, e4eCount: 0, e4eEnergy: 0, mates: team.map((x) => buildIv(mate(x))) });
  return r.skillStrength / r.skillCount;
};
const berry = (type: string, lv = 50) => {
  const base: Record<string, number> = { dragon: 35, electric: 25, steel: 33 };
  return Math.max(base[type] + lv - 1, Math.round(1.025 ** (lv - 1) * base[type]));
};

describe('実際の仲間できのみバーストを計算する', () => {
  test('仲間のタイプ・Lvどおりのきのみになる', () => {
    // スキルLv3・ドラゴン1種: 自分29個、仲間1個ずつ
    expect(skillOf('Latios', ['Raichu', 'Aggron'])).toBeCloseTo(29 * berry('dragon') + berry('electric') + berry('steel'));
  });
  test('ドラゴンの種類で増え、同じポケモンは1種と数える', () => {
    expect(skillOf('Latios', ['Dragonite'])).toBeCloseTo((29 + 2) * berry('dragon'));
    expect(skillOf('Latios', ['Dragonite', 'Dragonite'])).toBeCloseTo((29 + 2 + 2) * berry('dragon'));
    expect(skillOf('Latios', ['Dragonite', 'Dragonair'])).toBeCloseTo((35 + 2 + 2) * berry('dragon'));
  });
  test('ラティアスがいると、さらに増える', () => {
    expect(skillOf('Latios', ['Latias'])).toBeCloseTo((29 + 6 + 2) * berry('dragon'));
  });
});

describe('枠にポケモンを入れる', () => {
  const e = null;
  test('空き枠に入れる。いっしょに使う子は前に詰める', () => {
    expect(putSlot([e, e, e, e, e, e], 0, 'a')).toEqual(['a', e, e, e, e, e]);
    expect(putSlot(['a', 'b', 'c', e, e, e], 5, 'd')).toEqual(['a', 'b', 'c', 'd', e, e]);
  });
  test('別の枠にいる子を選ぶと入れ替わり、同じ子が2か所に入らない', () => {
    expect(putSlot(['a', 'b', 'c', e, e, e], 0, 'c')).toEqual(['c', 'b', 'a', e, e, e]);
    expect(putSlot(['a', e, 'c', 'd', e, e], 1, 'c')).toEqual(['a', 'c', 'd', e, e, e]);
  });
  test('同じ枠の子をもう一度選ぶ、または空を入れると外れる', () => {
    expect(putSlot(['a', 'b', 'c', 'd', e, e], 2, 'c')).toEqual(['a', 'b', 'd', e, e, e]);
    expect(putSlot(['a', 'b', e, e, e, e], 1, null)).toEqual(['a', e, e, e, e, e]);
  });
  test('保存する形と行き来できる', () => {
    const box = [sceptile, latios, ...mates];
    const slots = [sceptile.id, null, mates[0].id, mates[1].id, null, null];
    expect(slotsOf(swapMembers(box, { ...defaultSwapPlan(), ...planOf(slots) }))).toEqual(slots);
  });
});

describe('入れ替え比較', () => {
  test('出したLvで初めて今のチームを超える', () => {
    const r = compareSwap(sceptile, latios, mates, 'current', none);
    const others = mates.map(buildIv);
    const base = teamTotal([buildIv(sceptile), ...others], none);
    expect(r.base).toBeCloseTo(base);
    expect(r.rows.map((x) => x.skillLevel)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const { skillLevel, lv } of r.rows) {
      const at = (x: number) => teamTotal([targetIv({ ...latios, skillLevel, targetLv: x }), ...others], none);
      expect(at(lv!)).toBeGreaterThan(base);
      if (lv! > latios.currentLv) expect(at(lv! - 1)).toBeLessThanOrEqual(base);
    }
    const lvs = r.rows.map((x) => x.lv!);
    expect([...lvs].sort((a, b) => b - a)).toEqual(lvs);
  });
  test('好きなきのみで必要なLvが変わる', () => {
    const lv = (types: PokemonType[]) => compareSwap(sceptile, latios, mates, 'current', s(types)).rows[2].lv ?? 99;
    expect(lv(['dragon', 'fire', 'ice'])).toBeLessThan(lv(['water', 'fire', 'ice']));
    expect(lv(['grass', 'fire', 'ice'])).toBeGreaterThan(lv(['water', 'fire', 'ice']));
  });
  test('おてつだいボーナスは、残りの仲間が速くなる分も入る', () => {
    const help = { ...sceptile, subSkills: ['Helping Bonus', null, null, null, null] };
    const t = (e: typeof sceptile, m: typeof mates) => teamTotal([e, ...m].map(buildIv), none);
    expect(t(help, mates) - t(sceptile, mates)).toBeGreaterThan(t(help, []) - t(sceptile, []));
  });
  test('仲間がヒーラーだと合計が増える', () => {
    const t = (level: number) => teamTotal([sceptile, { ...mate('Gardevoir'), skillLevel: level }].map(buildIv), none);
    expect(t(6)).toBeGreaterThan(t(1));
  });
  test('仲間が足りなくても計算でき、重複や消した子は外す', () => {
    expect(Number.isFinite(compareSwap(sceptile, latios, [], 'current', none).rows[0].points[0].diff)).toBe(true);
    const m = swapMembers([sceptile, latios, mates[0]], { ...defaultSwapPlan(), now: sceptile.id, next: latios.id, mates: [latios.id, 'gone', mates[0].id, mates[0].id] });
    expect(m.mates).toEqual([mates[0]]);
    expect(swapMembers([sceptile], { ...defaultSwapPlan(), now: sceptile.id, next: sceptile.id }).next).toBeNull();
  });
});
