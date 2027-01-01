// 食材要員の過不足: 食材ごとにボックスの担当を並べ、弱い食材と、次に捕まえたいポケモンを出す
import { newIvEntry, type AppData, type ExpectSettings, type IvEntry, type SelectSettings } from '../model';
import type { PokemonType } from '../data/types';
import { INGREDIENT_JA } from '../data/expectLabels';
import pokemons, { type IngredientName } from '../vendor/nitoyon/data/pokemons';
import type { SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import { candyFamily } from './compute';
import { buildIv, calcLevel, pokemonInfo } from './expect';
import { compositions, quickCalc } from './quick';
import { boxGathers } from './rank';
import { BETTER, dishFor, friendPoints } from './select';

/** 同じ食材で出す候補・担当の数 */
const TOP = 3;
/** いちばん多く集める種族の、この割合に届かない種族は候補に出さない */
const WORTH = 0.7;
/** 季節のイベントでしか出会えない姿 */
const SEASONAL = /\((Holiday|Halloween)\)/;

/** none: 集める子がいない / weak: 捕まえたほうがよい / grow: 育てれば足りる / ok: 今のままで足りている */
export type CoverState = 'none' | 'weak' | 'grow' | 'ok';
const ORDER: CoverState[] = ['none', 'weak', 'grow', 'ok'];

/** その食材を集めるボックスの子。1日の数 */
export interface Carrier { entry: IvEntry; form: string; now: number; grown: number }
/**
 * 捕まえる候補の選び方。
 * abb: 食材の並びがABBで、良いサブスキル（GOOD_SUBS）を持つ子 / plain: サブスキルなしで、並びは一番多く集まるもの（ほとんどAAA）
 */
export type CatchBy = 'abb' | 'plain';
/** AAAはなかなか出会えないので、ABBでもこの2つがあれば十分集まる、という目安にする */
export const GOOD_SUBS: SubSkillType[] = ['Ingredient Finder M', 'Helping Speed M'];
/** 捕まえる候補。数は、性格の補正がない個体を lv まで育てて、最後まで進化させたとき。bare は、同じ並びでサブスキルがない場合 */
export interface Catch { form: string; base: string; type: PokemonType; ingredient: string; count: number; bare: number; fp: number; /** ボックスにいる同じ系統の数 */ owned: number }
export interface Cover {
  ing: string; label: string; state: CoverState;
  /** 育てた後に多く集める順 */
  carriers: Carrier[];
  catches: Catch[];
  /** 判定に使う料理の1食に必要な数と、その名前 */
  need: number; dish: string;
  /** 「料理」タブで選んだ料理で使う */
  planned: boolean;
}

interface Yield { ingredient: string; count: number; bare: number }
interface Plain { form: string; family: string; type: PokemonType; best: Record<string, Yield>; abb: Record<string, Yield> }
const plainCache = new Map<string, Plain[]>();

/** 最後まで進化したポケモン全員の、補正なしの個体が集める数。食材ごとに一番良い食材構成を選ぶ */
function plainGathers(lv: number, s: ExpectSettings): Plain[] {
  const key = JSON.stringify([lv, { ...s, sortBy: '', sortLevel: '' }]);
  const hit = plainCache.get(key);
  if (hit) return hit;
  const list = pokemons.filter((p) => p.isFullyEvolved && p.specialty !== 'All' && !SEASONAL.test(p.name)).map((p): Plain => {
    const iv = buildIv(newIvEntry(p.name, { currentLv: lv, targetLv: lv }));
    const calc = quickCalc(iv, s);
    const best: Plain['best'] = {};
    for (const ingredient of compositions(iv)) {
      const r = calc({ nature: 'Serious', subSkills: [], ingredient });
      r.names.forEach((n, i) => { if (r.counts[i] > (best[n]?.count ?? 0)) best[n] = { ingredient, count: r.counts[i], bare: r.counts[i] }; });
    }
    const abb: Plain['abb'] = {};
    const good = calc({ nature: 'Serious', subSkills: GOOD_SUBS, ingredient: 'ABB' });
    const bare = calc({ nature: 'Serious', subSkills: [], ingredient: 'ABB' });
    good.names.forEach((n, i) => { abb[n] = { ingredient: 'ABB', count: good.counts[i], bare: bare.counts[bare.names.indexOf(n)] ?? 0 }; });
    return { form: p.name, family: candyFamily(p.name), type: p.type as PokemonType, best, abb };
  });
  if (plainCache.size > 20) plainCache.clear();
  plainCache.set(key, list);
  return list;
}

/** 系統のいちばん初めの姿（捕まえるときに探す名前） */
function baseForm(key: string): string {
  const p = pokemonInfo(key);
  return (p?.ancestor ? pokemons.find((x) => x.id === p.ancestor)?.name : undefined) ?? key;
}

const INGS = Object.keys(INGREDIENT_JA).filter((n) => n !== 'unknown');

/** box はボックスに登録済みの個体。足りない食材から順に並べる */
export function coverage(box: IvEntry[], lv: number, s: ExpectSettings, sel: SelectSettings, planned: Set<string>, by: CatchBy = 'abb'): Cover[] {
  const plain = plainGathers(lv, s);
  const owned = new Map<string, number>();
  for (const e of box) owned.set(candyFamily(e.pokemon), (owned.get(candyFamily(e.pokemon)) ?? 0) + 1);
  const gathers = boxGathers(box, lv, s).map((g) => ({
    ...g, now: Object.fromEntries(calcLevel(buildIv(g.entry), s).ingredients.map((x) => [x.name as string, x.count])),
  }));

  return INGS.flatMap((ing): Cover[] => {
    const top = Math.max(0, ...plain.map((p) => p.best[ing]?.count ?? 0));
    if (top === 0) return [];
    const yields = (p: Plain): Yield | undefined => (by === 'abb' ? p.abb : p.best)[ing];
    const seen = new Set<string>();
    const all = plain.flatMap((p) => { const y = yields(p); return y ? [{ p, y }] : []; }).sort((a, b) => b.y.count - a.y.count)
      // 大きさや姿が違うだけのものは、いちばん多く集める1つにする
      .filter(({ p }) => !seen.has(p.family) && seen.add(p.family));
    const carriers = gathers
      .map((g): Carrier => { const now = g.now[ing] ?? 0; return { entry: g.entry, form: g.form, now, grown: Math.max(now, g.counts[ing] ?? 0) }; })
      .filter((c) => c.grown > 0)
      .sort((a, b) => b.grown - a.grown || b.now - a.now);
    const enough = (n: number) => n * BETTER > top;
    const state: CoverState = carriers.length === 0 ? 'none'
      : carriers.some((c) => enough(c.now)) ? 'ok'
        : enough(carriers[0].grown) ? 'grow' : 'weak';
    const beat = (carriers[0]?.grown ?? 0) * BETTER;
    const catches = state === 'none' || state === 'weak'
      ? all.filter(({ y }) => y.count >= Math.max(beat, all[0].y.count * WORTH)).slice(0, TOP).map(({ p, y }): Catch => ({
        form: p.form, base: baseForm(p.form), type: p.type, ...y, fp: friendPoints(p.form), owned: owned.get(p.family) ?? 0,
      })) : [];
    const dish = dishFor(ing, sel);
    return [{
      ing, label: INGREDIENT_JA[ing], state, carriers: carriers.slice(0, TOP), catches,
      need: dish?.ingredients[ing as IngredientName] ?? 0, dish: dish?.name ?? '', planned: planned.has(ing),
    }];
  }).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || Number(b.planned) - Number(a.planned));
}

/** 次に捕まえたいポケモン。足りない食材を多く埋められる順、同じなら仲間にしやすい順 */
export interface Wanted { form: string; base: string; type: PokemonType; fp: number; owned: number; ings: { ing: string; label: string; ingredient: string; count: number; bare: number }[] }
export function wantedList(covers: Cover[]): Wanted[] {
  const by = new Map<string, Wanted & { score: number }>();
  for (const c of covers) {
    for (const x of c.catches) {
      const w = by.get(x.base) ?? { form: x.form, base: x.base, type: x.type, fp: x.fp, owned: x.owned, ings: [], score: 0 };
      w.ings.push({ ing: c.ing, label: c.label, ingredient: x.ingredient, count: x.count, bare: x.bare });
      // 一番多く集める子を1として足す。料理で使う食材は2倍に数える
      w.score += (x.count / c.catches[0].count) * (c.planned ? 2 : 1);
      by.set(x.base, w);
    }
  }
  return [...by.values()].sort((a, b) => b.score - a.score || a.fp - b.fp).map(({ score: _, ...w }) => w);
}

/** 「料理」タブで選んだ料理（来週の備蓄も含む）に使う食材 */
export function plannedIngredients(cook: AppData['cook'], dishes: { key: string; ingredients: object }[]): Set<string> {
  const keys = new Set([...cook.dishes.map((d) => d.key), ...cook.prep.dishes]);
  return new Set(dishes.filter((d) => keys.has(d.key)).flatMap((d) => Object.keys(d.ingredients)));
}
