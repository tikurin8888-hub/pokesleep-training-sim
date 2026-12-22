import type { PokemonType } from './types';

/** タイプを表す漢字1文字と、暗い背景でも見分けやすい明るめの色（公式画像の代わり） */
export const TYPE_MARK: Record<PokemonType, { kanji: string; color: string }> = {
  normal: { kanji: '無', color: '#bcbdbc' },
  fire: { kanji: '炎', color: '#f18181' },
  water: { kanji: '水', color: '#69a6f4' },
  electric: { kanji: '電', color: '#edcd4d' },
  grass: { kanji: '草', color: '#79bd69' },
  ice: { kanji: '氷', color: '#77ddf7' },
  fighting: { kanji: '闘', color: '#ffa64d' },
  poison: { kanji: '毒', color: '#be8fe1' },
  ground: { kanji: '地', color: '#c19d83' },
  flying: { kanji: '飛', color: '#a7cef4' },
  psychic: { kanji: '超', color: '#f47aa1' },
  bug: { kanji: '虫', color: '#b2bd5e' },
  rock: { kanji: '岩', color: '#c7c3a7' },
  ghost: { kanji: '霊', color: '#b39ab3' },
  dragon: { kanji: '竜', color: '#949ded' },
  dark: { kanji: '悪', color: '#aba0a1' },
  steel: { kanji: '鋼', color: '#90bdcd' },
  fairy: { kanji: '妖', color: '#f49bf4' },
};
