import { POKEMON } from '../data/pokemon';
import type { PokemonData } from '../data/types';

/** 名前を比べるための正規化。ひらがな→カタカナ、全角英数→半角、ヂ/ジ・ヅ/ズの違いや空白・括弧を無視する */
export const normName = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/ヂ/g, 'ジ')
    .replace(/ヅ/g, 'ズ')
    .replace(/[\s・()]/g, '')
    .toLowerCase();

const INDEX = POKEMON.map((p) => ({ p, name: normName(p.name), key: normName(p.key) }));

/**
 * 名前の一部でポケモンを探す。並びは「前方一致 → 途中に含む」（それぞれ図鑑順）。
 * 2文字以上なら、見つかったポケモンの進化前・進化先も最後に加える（例: アゴジ → デンヂムシ・クワガノンも出る）
 */
export function searchPokemon(query: string): PokemonData[] {
  const n = normName(query);
  if (!n) return [];
  const head = INDEX.filter((x) => x.name.startsWith(n) || x.key.startsWith(n));
  const rest = INDEX.filter((x) => !head.includes(x) && (x.name.includes(n) || x.key.includes(n)));
  const hits = [...head, ...rest].map((x) => x.p);
  if (n.length < 2) return hits;
  const families = new Set(hits.map((p) => p.ancestor).filter((a) => a != null));
  return [...hits, ...POKEMON.filter((p) => p.ancestor != null && families.has(p.ancestor) && !hits.includes(p))];
}
