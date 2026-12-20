import { POKEMON } from './pokemon';
import type { PokemonData } from './types';

/**
 * 進化に必要なアメの数。
 * 攻略・検証Wiki「育成/進化/進化区分」の区分（進化先で決まる）に従う:
 *   ベイビィ進化 20 / 1進化 40 / 2進化相当 80 / 2進化 80 / 2進化(EXPタイプ900) 100
 * 区分が確認できていないものは UNCERTAIN に入れ、画面で「要確認」と表示する。
 */

/** ベイビィポケモン（進化先へのアメは20） */
const BABY = new Set(['Pichu', 'Cleffa', 'Igglybuff', 'Togepi', 'Wynaut', 'Bonsly', 'Mime Jr.', 'Happiny', 'Toxel']);

/** 1回で最終進化だが「2進化相当」（アメ80） */
const STAGE2_EQUIV = new Set([
  'Ninetales', 'Ninetales (Alola)', 'Arcanine', 'Arcanine (Hisui)',
  'Vaporeon', 'Jolteon', 'Flareon', 'Espeon', 'Umbreon', 'Leafeon', 'Glaceon', 'Sylveon',
  'Musharna', 'Lucario',
  // 以下は本家で道具・なつき進化のため 2進化相当と推定（未確認）
  'Whimsicott', 'Honchkrow', 'Mismagius', 'Weavile', 'Slowking', 'Steelix',
  'Gourgeist (Small)', 'Gourgeist (Medium)', 'Gourgeist (Large)', 'Gourgeist (Jumbo)',
  'Cetitan', 'Frosmoth',
]);

/** 推定値（Wikiで個別に確認できていない進化先） */
const UNCERTAIN = new Set([
  'Whimsicott', 'Honchkrow', 'Mismagius', 'Weavile', 'Slowking', 'Steelix',
  'Gourgeist (Small)', 'Gourgeist (Medium)', 'Gourgeist (Large)', 'Gourgeist (Jumbo)',
  'Cetitan', 'Frosmoth', 'Chansey', 'Toxtricity (Amped)', 'Toxtricity (Low Key)',
]);

/** 区分ルールの例外（進化先 → アメ数） */
const OVERRIDE: Record<string, number> = {
  // ピンプク→ラッキーはベイビィ進化の例外（Wiki記載）。40と推定
  Chansey: 40,
  // エレズン→ストリンダーはレベル進化のため 1進化(40)と推定
  'Toxtricity (Amped)': 40,
  'Toxtricity (Low Key)': 40,
};

export interface EvoStep {
  from: PokemonData;
  to: PokemonData;
  candy: number;
  uncertain: boolean;
}

const byKey = new Map(POKEMON.map((p) => [p.key, p]));

/** 1段階先の進化先 */
export function nextEvolutions(p: PokemonData): PokemonData[] {
  if (p.evoLeft <= 0 || p.ancestor == null) return [];
  const all = POKEMON.filter((q) => q.ancestor === p.ancestor && q.evoCount === p.evoCount + 1);
  // フォルム違い: 同じフォルムがあればそれ、通常フォルムなら通常フォルムを優先
  const same = all.filter((q) => q.form === p.form);
  if (same.length) return same;
  if (p.form) return all;
  const plain = all.filter((q) => !q.form);
  return plain.length ? plain : all;
}

export function evolutionCandy(from: PokemonData, to: PokemonData): number {
  if (OVERRIDE[to.key] != null) return OVERRIDE[to.key];
  if (BABY.has(from.key)) return 20;
  if (to.evoCount >= 2) return to.exp === 900 ? 100 : 80;
  if (STAGE2_EQUIV.has(to.key)) return 80;
  return 40;
}

/** 現在のポケモンから到達できる進化先（最終進化まで）と、そこまでの道のり */
export function evolutionTargets(p: PokemonData): { target: PokemonData; steps: EvoStep[] }[] {
  const out: { target: PokemonData; steps: EvoStep[] }[] = [];
  const walk = (cur: PokemonData, steps: EvoStep[]) => {
    for (const n of nextEvolutions(cur)) {
      const s = [...steps, { from: cur, to: n, candy: evolutionCandy(cur, n), uncertain: UNCERTAIN.has(n.key) }];
      out.push({ target: n, steps: s });
      walk(n, s);
    }
  };
  walk(p, []);
  return out;
}

/** 既定の進化先: 最終進化（分岐する場合は最初の候補） */
export function defaultEvolutionTarget(p: PokemonData): string | null {
  const t = evolutionTargets(p);
  if (!t.length) return null;
  const finals = t.filter((x) => x.target.evoLeft === 0);
  return (finals[0] ?? t[t.length - 1]).target.key;
}

export function evolutionPath(p: PokemonData | undefined, targetKey: string | null): EvoStep[] {
  if (!p || !targetKey) return [];
  return evolutionTargets(p).find((x) => x.target.key === targetKey)?.steps ?? [];
}

export const getPokemon = (key: string) => byKey.get(key);
