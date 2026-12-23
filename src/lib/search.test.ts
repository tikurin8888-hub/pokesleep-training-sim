import { describe, expect, it } from 'vitest';
import { POKEMON } from '../data/pokemon';
import { pokemonInfo } from './expect';
import { matchSpecies } from './screenshot';
import { searchPokemon } from './search';

const names = (q: string) => searchPokemon(q).map((p) => p.name);

describe('ポケモン検索', () => {
  it('進化系統もまとめて出る', () => {
    expect(names('あごじ')).toEqual(['アゴジムシ', 'デンヂムシ', 'クワガノン']);
    expect(names('クワガ')).toEqual(['クワガノン', 'アゴジムシ', 'デンヂムシ']);
  });
  it('ヂとジを区別しない', () => {
    expect(names('でんじむし')[0]).toBe('デンヂムシ');
    expect(names('アゴヂムシ')[0]).toBe('アゴジムシ');
    expect(matchSpecies('デンジムシ')).toBe('Charjabug');
  });
  it('前方一致を先に出し、1文字でも途中で切らない', () => {
    expect(names('ア').slice(0, 5)).toEqual(['アーボ', 'アーボック', 'アリゲイツ', 'アチャモ', 'アブソル']);
    expect(names('ル')).toEqual(expect.arrayContaining(['ルカリオ', 'ルチャブル']));
  });
  it('どのポケモンも、自分の名前で検索すると出る', () => {
    for (const p of POKEMON) expect(searchPokemon(p.name)).toContain(p);
  });
});

it('ユキハミ・モスノウ・リオル(ホリデー)の期待値データが入っている', () => {
  for (const k of ['Snom', 'Frosmoth', 'Riolu (Holiday)']) {
    expect(pokemonInfo(k)!.frequency).toBeGreaterThan(0);
    expect(pokemonInfo(k)!.skill).not.toBe('unknown');
  }
});
