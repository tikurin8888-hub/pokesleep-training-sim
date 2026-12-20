export type PokemonType =
  | 'normal' | 'fire' | 'water' | 'electric' | 'grass' | 'ice'
  | 'fighting' | 'poison' | 'ground' | 'flying' | 'psychic' | 'bug'
  | 'rock' | 'ghost' | 'dragon' | 'dark' | 'steel' | 'fairy';

/** Lv1→25 の必要EXP（600 が標準、900/1080/1320 は伝説・600族など） */
export type ExpType = 600 | 900 | 1080 | 1320;

export interface PokemonData {
  id: number;
  /** 英名（データ上のキー） */
  key: string;
  /** 日本語名 */
  name: string;
  type: PokemonType;
  exp: ExpType;
  ancestor: number | null;
  /** これまでの進化回数 */
  evoCount: number;
  /** 残りの進化回数 */
  evoLeft: number;
  /** フォルム（アローラ・ヒスイ・サイズ違いなど） */
  form: string | null;
}

export const TYPE_LABEL: Record<PokemonType, string> = {
  normal: 'ノーマル', fire: 'ほのお', water: 'みず', electric: 'でんき',
  grass: 'くさ', ice: 'こおり', fighting: 'かくとう', poison: 'どく',
  ground: 'じめん', flying: 'ひこう', psychic: 'エスパー', bug: 'むし',
  rock: 'いわ', ghost: 'ゴースト', dragon: 'ドラゴン', dark: 'あく',
  steel: 'はがね', fairy: 'フェアリー',
};

export const TYPE_COLOR: Record<PokemonType, string> = {
  normal: '#9fa19f', fire: '#e62829', water: '#2980ef', electric: '#e5b800',
  grass: '#3fa129', ice: '#3dcef3', fighting: '#ff8000', poison: '#9141cb',
  ground: '#915121', flying: '#81b9ef', psychic: '#ef4179', bug: '#91a119',
  rock: '#afa981', ghost: '#704170', dragon: '#5060e1', dark: '#624d4e',
  steel: '#60a1b8', fairy: '#ef70ef',
};

export const ALL_TYPES = Object.keys(TYPE_LABEL) as PokemonType[];
