import { describe, expect, it } from 'vitest';
import { defaultEvolutionTarget, evolutionPath, evolutionTargets, getPokemon } from './evolution';
import { compute } from '../lib/compute';
import { emptyData, newEntry } from '../model';

const total = (from: string, to: string) => evolutionPath(getPokemon(from), to).reduce((a, s) => a + s.candy, 0);

describe('進化アメ', () => {
  it('御三家 40+80', () => {
    expect(total('Bulbasaur', 'Ivysaur')).toBe(40);
    expect(total('Bulbasaur', 'Venusaur')).toBe(120);
  });
  it('600族（EXPタイプ900）は最後が100', () => {
    expect(total('Larvitar', 'Tyranitar')).toBe(140);
    expect(total('Pupitar', 'Tyranitar')).toBe(100);
  });
  it('ベイビィ 20、ピカチュウ→ライチュウ 80', () => {
    expect(total('Pichu', 'Raichu')).toBe(100);
  });
  it('2進化相当', () => {
    expect(total('Eevee', 'Vaporeon')).toBe(80);
    expect(total('Riolu', 'Lucario')).toBe(80);
    expect(total('Vulpix', 'Ninetales')).toBe(80);
  });
  it('ユーザー確認済みの例外', () => {
    expect(total('Happiny', 'Chansey')).toBe(80);
    expect(total('Happiny', 'Blissey')).toBe(160);
    expect(total('Toxel', 'Toxtricity (Amped)')).toBe(80);
  });
  it('1進化', () => {
    expect(total('Houndour', 'Houndoom')).toBe(40);
    expect(total('Slowpoke', 'Slowbro')).toBe(40);
  });
  it('フォルム違いは同じフォルムへ', () => {
    expect(evolutionTargets(getPokemon('Vulpix')!).map((t) => t.target.key)).toEqual(['Ninetales']);
    expect(evolutionTargets(getPokemon('Vulpix (Alola)')!).map((t) => t.target.key)).toEqual(['Ninetales (Alola)']);
  });
  it('既定は最終進化', () => {
    expect(defaultEvolutionTarget(getPokemon('Ralts')!)).toBe('Gardevoir');
    expect(defaultEvolutionTarget(getPokemon('Blissey')!)).toBeNull();
  });
  it('計算に加算される', () => {
    const d = emptyData();
    d.entries = [{ ...newEntry('Bulbasaur'), currentLv: 10, targetLv: 11, ownCandy: 0, evolve: true }];
    const r = compute(d).rows[0];
    expect(r.candy.evoCandy).toBe(120);
    expect(r.candy.candy).toBe(r.candy.levelCandy + 120);
    d.entries[0].evolveCandy = 50;
    expect(compute(d).rows[0].candy.evoCandy).toBe(50);
  });
});
