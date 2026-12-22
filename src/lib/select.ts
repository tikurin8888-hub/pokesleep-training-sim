// 厳選タブの評価: 料理何食分か・神個体比・総合力（同じポケモンのランダムな個体の中での順位）
import type { ExpectSettings, IvEntry, PassLine, SelectSettings } from '../model';
import { DISHES, type Dish } from '../data/recipes';
import type { IngredientName } from '../vendor/nitoyon/data/pokemons';
import Nature from '../vendor/nitoyon/util/Nature';
import type PokemonIv from '../vendor/nitoyon/util/PokemonIv';
import type { IngredientType } from '../vendor/nitoyon/util/PokemonIv';
import SubSkill, { type SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import SubSkillList from '../vendor/nitoyon/util/SubSkillList';
import { calcLevel, INGREDIENT_TYPES, SUBSKILL_LEVELS, SUBSKILL_LIST, targetIv, type LevelResult } from './expect';

export const MEALS_PER_DAY = 3;

// ---------------------------------------------------------------- 料理

/** その食材を使う料理（必要数の多い順） */
export const dishesFor = (ing: string): Dish[] =>
  DISHES.filter((d) => d.ingredients[ing as IngredientName])
    .sort((a, b) => b.ingredients[ing as IngredientName]! - a.ingredients[ing as IngredientName]!);

/** 評価に使う料理（自分で選んだもの、なければその食材を一番多く使う料理） */
export function dishFor(ing: string, sel: SelectSettings): Dish | null {
  const list = dishesFor(ing);
  return list.find((d) => d.key === sel.dishes[ing]) ?? list[0] ?? null;
}

export const lineFor = (ing: string, sel: SelectSettings): PassLine => sel.lines[ing] ?? sel.defaultLine;
/** 合格ラインを食数にそろえる */
export const lineMeals = (l: PassLine) => (l.unit === 'pct' ? (l.value / 100) * MEALS_PER_DAY : l.value);

// ---------------------------------------------------------------- 個体の組み立て

/** 有効なサブスキルの枠数 */
const activeSlots = (level: number) => SUBSKILL_LEVELS.filter((lv) => lv <= level).length;

const subList = (names: SubSkillType[]) => {
  const s = names.map((n) => new SubSkill(n));
  return new SubSkillList({ lv10: s[0] ?? null, lv25: s[1] ?? null, lv50: s[2] ?? null, lv70: s[3] ?? null, lv80: s[4] ?? null });
};
const skillUps = (iv: PokemonIv) => iv.activeSubSkills.reduce((n, s) => n + s.skillLevelUp, 0);

/** サブスキルのスキルLvアップを除いた、種などで上げたぶんまでのスキルLv */
const baseSkillLevel = (iv: PokemonIv) => Math.max(1, iv.skillLevel - skillUps(iv));

interface Build { nature: string; subSkills: SubSkillType[]; ingredient: IngredientType }

/** 同じポケモン・同じLv・同じリボン・同じだけスキルの種を使った別個体 */
function variant(iv: PokemonIv, b: Build): PokemonIv {
  const v = iv.clone({ nature: new Nature(b.nature), subSkills: subList(b.subSkills), ingredient: b.ingredient });
  return v.clone({ skillLevel: baseSkillLevel(iv) + skillUps(v) });
}

const compositions = (iv: PokemonIv) => INGREDIENT_TYPES.filter((t) => iv.pokemon.ing3 || !t.includes('C'));

// ---------------------------------------------------------------- 神個体

/** 神個体を探す対象: 食材（名前）・きのみ・スキル回数 */
export type Role = { kind: 'ing'; ing: string } | { kind: 'berry' } | { kind: 'skill' };

export const roleValue = (r: LevelResult, role: Role): number =>
  role.kind === 'ing' ? r.ingredients.find((x) => x.name === role.ing)?.count ?? 0
    : role.kind === 'berry' ? r.berryEnergy : r.skillCount;

const COMMON: SubSkillType[] = ['Helping Speed M', 'Helping Speed S', 'Helping Bonus', 'Energy Recovery Bonus', 'Inventory Up L', 'Inventory Up M'];
const IDEAL_SUBS: Record<Role['kind'], SubSkillType[]> = {
  ing: ['Ingredient Finder M', 'Ingredient Finder S', ...COMMON],
  berry: ['Berry Finding S', ...COMMON],
  skill: ['Skill Trigger M', 'Skill Trigger S', ...COMMON],
};
/** 上がる能力ごとに、その役割の邪魔をしない下降のもの */
const IDEAL_NATURES: Record<Role['kind'], string[]> = {
  ing: ['Quiet', 'Brave', 'Relaxed'], // 食材↑ / おてスピ↑ / げんき↑（すべて EXP↓）
  berry: ['Adamant', 'Impish'], // おてスピ↑食材↓ / げんき↑食材↓
  skill: ['Sassy', 'Brave', 'Relaxed'], // スキル↑ / おてスピ↑ / げんき↑（すべて EXP↓）
};

function combos<T>(xs: T[], n: number): T[][] {
  if (n === 0) return [[]];
  if (xs.length < n) return [];
  const [h, ...rest] = xs;
  return [...combos(rest, n - 1).map((c) => [h, ...c]), ...combos(rest, n)];
}

export interface Ideal { value: number; nature: string; subSkills: string[]; ingredient: string }

/** 同じポケモン・同じLvで、その役割の値が一番大きくなる個体を探す */
export function findIdeal(iv: PokemonIv, role: Role, s: ExpectSettings): Ideal {
  const n = activeSlots(iv.level);
  const natures = IDEAL_NATURES[role.kind];
  let best: Ideal = { value: -1, nature: natures[0], subSkills: [], ingredient: 'AAA' };
  const tryBuild = (b: Build) => {
    const value = roleValue(calcLevel(variant(iv, b), s), role);
    if (value > best.value) best = { value, ...b };
  };
  // 食材構成はサブスキルとほぼ独立なので、先に決めてからサブスキルと性格を総当たり
  for (const ingredient of compositions(iv)) tryBuild({ nature: natures[0], subSkills: IDEAL_SUBS[role.kind].slice(0, n), ingredient });
  const ingredient = best.ingredient as IngredientType;
  for (const subSkills of combos(IDEAL_SUBS[role.kind], n)) for (const nature of natures) tryBuild({ nature, subSkills, ingredient });
  return best;
}

// ---------------------------------------------------------------- ランダムな個体

export const POOL_SIZE = 1000;
/** サブスキル1つあたりの出やすさ（攻略・検証Wikiの検証値。金2.3% 青5.7% 白12.5%） */
const SUB_WEIGHT = { gold: 2.3, blue: 5.7, white: 12.5 };

/** 毎回同じ結果になるよう、種を固定した乱数（mulberry32） */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBuild(rand: () => number, hasC: boolean): Build {
  const left = SUBSKILL_LIST.map((x) => ({ key: x.key as SubSkillType, w: SUB_WEIGHT[x.color] }));
  const subSkills: SubSkillType[] = [];
  for (let i = 0; i < SUBSKILL_LEVELS.length; i++) {
    let x = rand() * left.reduce((a, b) => a + b.w, 0);
    let k = left.findIndex((c) => (x -= c.w) < 0);
    if (k < 0) k = left.length - 1;
    subSkills.push(left.splice(k, 1)[0].key);
  }
  const pick = (cs: string) => cs[Math.floor(rand() * cs.length)];
  return {
    nature: Nature.allNatures[Math.floor(rand() * Nature.allNatures.length)].name,
    subSkills,
    ingredient: ('A' + pick('AB') + pick(hasC ? 'ABC' : 'AB')) as IngredientType,
  };
}

/** ランダムな個体の総合エナジー（大きい順）。重いので途中で yield して画面を止めない */
function* randomTotals(iv: PokemonIv, s: ExpectSettings): Generator<void, number[]> {
  const rand = rng(20261222);
  const out: number[] = [];
  for (let i = 0; i < POOL_SIZE; i++) {
    out.push(calcLevel(variant(iv, randomBuild(rand, !!iv.pokemon.ing3)), s).total);
    if (i % 25 === 24) yield;
  }
  return out.sort((a, b) => b - a);
}

/** 上位何%か（同じ値は半分ずつ数える） */
export function topPercent(sorted: number[], value: number): number {
  const eps = Math.abs(value) * 1e-9;
  const above = sorted.filter((x) => x > value + eps).length;
  const same = sorted.filter((x) => Math.abs(x - value) <= eps).length;
  return ((above + same / 2) / sorted.length) * 100;
}

// ---------------------------------------------------------------- 評価

export interface IngScore {
  name: string;
  label: string;
  icon: string;
  count: number;
  dish: Dish | null;
  /** 料理1食に必要な数 */
  need: number;
  /** 1日で何食分集まるか */
  meals: number;
  /** 合格ライン（食数） */
  line: number;
  ideal: Ideal;
  /** 神個体比(%) */
  god: number;
}
export type Grade = 'pass' | 'near' | 'total' | 'skip';

export interface Evaluation {
  result: LevelResult;
  /** 得意分野（食材得意なら ing） */
  specialty: Role['kind'];
  ings: IngScore[];
  /** タイルに出す代表の食材 */
  main: IngScore | null;
  /** きのみ・スキル得意の神個体比 */
  roleGod: number | null;
  roleIdeal: Ideal | null;
  roleNow: number;
  topPct: number;
  /** ランダムな個体の真ん中・上位10%の総合 */
  median: number;
  top10: number;
  grade: Grade;
  /** 評価するLvで開放済みなのに未入力のサブスキルがある */
  missingSubs: boolean;
}

/** 重い計算（神個体・ランダム個体）だけの結果。料理や合格ラインを変えても計算し直さない */
export interface HeavyResult { result: LevelResult; specialty: Role['kind']; ideals: Record<string, Ideal>; pool: number[] }

/** 厳選では食材を料理に使う前提で総合を出す */
const withRecipe = (s: ExpectSettings): ExpectSettings => ({ ...s, useRecipe: true });

const specialtyOf = (iv: PokemonIv): Role['kind'] =>
  iv.pokemon.specialty === 'Ingredients' ? 'ing' : iv.pokemon.specialty === 'Skills' ? 'skill' : 'berry';

/** 同じ計算を使い回すためのキー（並べ替えなど計算に関係ない設定は除く） */
export function poolKey(iv: PokemonIv, s: ExpectSettings): string {
  return JSON.stringify([iv.pokemonName, iv.level, iv.ribbon, baseSkillLevel(iv), { ...s, useRecipe: true, sortBy: '', sortLevel: '' }]);
}

const cache = new Map<string, { pool?: number[]; ideals: Record<string, Ideal> }>();

/** 1匹ぶんの重い計算。少し進むごとに yield する */
export function* heavySteps(e: IvEntry, settings: ExpectSettings): Generator<void, HeavyResult> {
  const s = withRecipe(settings);
  const iv = targetIv(e);
  const result = calcLevel(iv, s);
  const key = poolKey(iv, s);
  const hit = cache.get(key) ?? { ideals: {} };
  if (cache.size > 200) cache.clear();
  cache.set(key, hit);

  const specialty = specialtyOf(iv);
  const roles: Role[] = result.ingredients.map((x) => ({ kind: 'ing', ing: x.name }));
  if (specialty !== 'ing') roles.push({ kind: specialty });
  for (const role of roles) {
    const id = role.kind === 'ing' ? role.ing : role.kind;
    hit.ideals[id] ??= findIdeal(iv, role, s);
    yield;
  }
  hit.pool ??= yield* randomTotals(iv, s);
  return { result, specialty, ideals: hit.ideals, pool: hit.pool };
}

const GRADE_ORDER: Grade[] = ['pass', 'near', 'total', 'skip'];
export const gradeRank = (g: Grade) => GRADE_ORDER.indexOf(g);

const ratio = (v: number, ideal: Ideal) => (ideal.value > 0 ? Math.min(100, (v / ideal.value) * 100) : 0);

/** 重い計算の結果に、料理・合格ラインの設定を当てはめて判定する */
export function evaluate(e: IvEntry, h: HeavyResult, sel: SelectSettings): Evaluation {
  const { result, specialty } = h;
  const ings: IngScore[] = result.ingredients.map((x) => {
    const dish = dishFor(x.name, sel);
    const need = dish?.ingredients[x.name as IngredientName] ?? 0;
    return {
      name: x.name, label: x.label, icon: x.icon, count: x.count, dish, need,
      meals: need > 0 ? x.count / need : 0,
      line: lineMeals(lineFor(x.name, sel)),
      ideal: h.ideals[x.name],
      god: ratio(x.count, h.ideals[x.name]),
    };
  });
  const passed = (x: IngScore) => x.need > 0 && x.meals >= x.line;
  const near = (x: IngScore) => x.god >= sel.nearGod;
  const rank = (x: IngScore) => (passed(x) ? 0 : near(x) ? 1 : 2);
  ings.sort((a, b) => rank(a) - rank(b) || b.meals / (b.line || 1) - a.meals / (a.line || 1));
  const main = ings[0] ?? null;

  const role: Role | null = specialty === 'ing' ? null : { kind: specialty };
  const roleIdeal = role ? h.ideals[role.kind] : null;
  const roleNow = role ? roleValue(result, role) : 0;
  const roleGod = roleIdeal ? ratio(roleNow, roleIdeal) : null;
  const topPct = topPercent(h.pool, result.total);

  // 食材得意は食数→神個体比、きのみ・スキル得意は得意分野の神個体比で判定する（食材は参考表示だけ）
  const byRole: Grade | null = roleGod !== null
    ? (roleGod >= sel.nearGod ? 'pass' : null)
    : main && passed(main) ? 'pass' : main && near(main) ? 'near' : null;
  const grade: Grade = byRole ?? (topPct <= sel.topPct ? 'total' : 'skip');
  return {
    result, specialty, ings, main, roleGod, roleIdeal, roleNow, topPct,
    median: h.pool[Math.floor(h.pool.length / 2)], top10: h.pool[Math.floor(h.pool.length / 10)],
    grade,
    missingSubs: SUBSKILL_LEVELS.some((lv, i) => lv <= result.level && !e.subSkills[i]),
  };
}
