import { describe, expect, test } from 'vitest';
import { defaultBestPlan, defaultExpectSettings, newIvEntry, type ExpectSettings, type IvEntry } from '../model';
import type { PokemonType } from '../data/types';
import { buildIv } from './expect';
import { teamTotal } from './swap';
import { findBestTeam } from './team';

const s = (favoriteType: PokemonType[]): ExpectSettings => ({ ...defaultExpectSettings(), favoriteType });
const mk = (pokemon: string, currentLv: number, subs: string[] = [], skillLevel = 3) =>
  newIvEntry(pokemon, { id: `${pokemon}${currentLv}`, currentLv, targetLv: currentLv, skillLevel, subSkills: [subs[0] ?? null, subs[1] ?? null, null, null, null] });
const box: IvEntry[] = [
  mk('Raichu', 50, ['Berry Finding S']), mk('Aggron', 45), mk('Blastoise', 55, ['Helping Bonus']), mk('Victreebel', 50),
  mk('Sylveon', 40, [], 5), mk('Gardevoir', 48, ['Helping Bonus'], 4), mk('Latios', 40, [], 4), mk('Dragonite', 52),
  mk('Sceptile', 50, [], 5), mk('Typhlosion', 35), mk('Charizard', 47), mk('Ampharos', 44, ['Helping Bonus', 'Skill Trigger M'], 5),
];
/** 全部の組み合わせから探した正解 */
function brute(list: IvEntry[], st: ExpectSettings, must: string[] = []) {
  const ivs = list.map((e) => ({ id: e.id, iv: buildIv(e) }));
  let best = 0;
  const pick = (from: number, team: typeof ivs) => {
    if (team.length === 5) {
      if (must.every((id) => team.some((x) => x.id === id))) best = Math.max(best, teamTotal(team.map((x) => x.iv), st));
      return;
    }
    for (let i = from; i < ivs.length; i++) pick(i + 1, [...team, ivs[i]]);
  };
  pick(0, []);
  return best;
}

describe('今週のおすすめ編成', () => {
  test.each<[string, PokemonType[]]>([
    ['水・炎・電気', ['water', 'fire', 'electric']],
    ['ドラゴン・草・鋼', ['dragon', 'grass', 'steel']],
    ['合う子が少ない', ['ghost', 'bug', 'ice']],
  ])('全部の組み合わせと比べても一番高い（%s）', (_, fav) => {
    const r = findBestTeam(box, defaultBestPlan(), s(fav))!;
    expect(r.members).toHaveLength(5);
    expect(r.total).toBeCloseTo(brute(box, s(fav)), 3);
    expect(r.members.reduce((a, m) => a + m.energy, 0)).toBeCloseTo(r.total, 3);
    expect(r.bench.every((b) => b.diff <= 1e-6)).toBe(true);
  }, 30000);

  test('必ず入れる子は入り、使わない子は入らない', () => {
    const fav = s(['water', 'fire', 'electric']);
    const plan = { ...defaultBestPlan(), fixed: ['Aggron45'], excluded: ['Raichu50'] };
    const r = findBestTeam(box, plan, fav)!;
    const ids = r.members.map((m) => m.id);
    expect(ids).toContain('Aggron45');
    expect(ids).not.toContain('Raichu50');
    expect(r.bench.some((b) => b.out === 'Aggron45' || b.id === 'Raichu50')).toBe(false);
    expect(r.total).toBeCloseTo(brute(box.filter((e) => e.id !== 'Raichu50'), fav, ['Aggron45']), 3);
  }, 30000);

  test('5匹より少ないボックスでも出す', () => {
    expect(findBestTeam(box.slice(0, 3), defaultBestPlan(), s([]))!.members).toHaveLength(3);
    expect(findBestTeam([], defaultBestPlan(), s([]))).toBeNull();
  });
});
