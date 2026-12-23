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

export const roleId = (role: Role) => (role.kind === 'ing' ? role.ing : role.kind);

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

export const POOL_SIZE = 2000;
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

/** ランダムな個体の成績。totals・values はどれも大きい順 */
export interface Pool {
  totals: number[];
  /** 役割ごとの数（食材名・berry・skill） */
  values: Record<string, number[]>;
}

/** ランダムな個体を作って成績を集める。重いので途中で yield して画面を止めない */
function* randomPool(iv: PokemonIv, s: ExpectSettings): Generator<void, Pool> {
  const rand = rng(20261222);
  const p = iv.pokemon;
  const roles: Role[] = [{ kind: 'berry' }, { kind: 'skill' }, ...[p.ing1, p.ing2, p.ing3].flatMap((x): Role[] => (x ? [{ kind: 'ing', ing: x.name }] : []))];
  const totals: number[] = [];
  const values: Record<string, number[]> = Object.fromEntries(roles.map((r) => [roleId(r), []]));
  for (let i = 0; i < POOL_SIZE; i++) {
    const r = calcLevel(variant(iv, randomBuild(rand, !!p.ing3)), s);
    totals.push(r.total);
    for (const role of roles) values[roleId(role)].push(roleValue(r, role));
    if (i % 25 === 24) yield;
  }
  const desc = (a: number, b: number) => b - a;
  Object.values(values).forEach((v) => v.sort(desc));
  return { totals: totals.sort(desc), values };
}

/** 「良い子」とみなす差（今より1割以上） */
export const BETTER = 1.1;
/** 今より1割以上良い子が何匹に1匹か。ランダムな個体の中に1匹もいなければ Infinity */
export function oneIn(sorted: number[], value: number): number {
  const better = sorted.filter((x) => x > 0 && x >= value * BETTER).length;
  return better > 0 ? sorted.length / better : Infinity;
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
  /** 合格ラインに届いている */
  passed: boolean;
  /** この食材を1割以上多く集める子が何匹に1匹か */
  oneIn: number;
}
/** 厳選の目安。stop: 終了 / settle: 妥協 / go: 続行 */
export type Grade = 'stop' | 'settle' | 'go';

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
  /** 役割の数が1割以上多い子は何匹に1匹か（食材得意は一番会いにくい食材） */
  roleOneIn: number;
  /** 総合力が1割以上高い子は何匹に1匹か。スキルを換算できないスキル得意は比べられないので null */
  totalOneIn: number | null;
  topPct: number;
  /** ランダムな個体の真ん中・上位10%の総合 */
  median: number;
  top10: number;
  grade: Grade;
  /** 評価するLvで開放済みなのに未入力のサブスキルがある */
  missingSubs: boolean;
}

/** 重い計算（神個体・ランダム個体）だけの結果。料理や合格ラインを変えても計算し直さない */
export interface HeavyResult { result: LevelResult; specialty: Role['kind']; ideals: Record<string, Ideal>; pool: Pool }

/** 厳選では食材を料理に使う前提で総合を出す */
export const withRecipe = (s: ExpectSettings): ExpectSettings => ({ ...s, useRecipe: true });

const specialtyOf = (iv: PokemonIv): Role['kind'] =>
  iv.pokemon.specialty === 'Ingredients' ? 'ing' : iv.pokemon.specialty === 'Skills' ? 'skill' : 'berry';

/** 同じ計算を使い回すためのキー（並べ替えなど計算に関係ない設定は除く） */
export function poolKey(iv: PokemonIv, s: ExpectSettings): string {
  return JSON.stringify([iv.pokemonName, iv.level, iv.ribbon, baseSkillLevel(iv), { ...s, useRecipe: true, sortBy: '', sortLevel: '' }]);
}

const cache = new Map<string, { pool?: Pool; ideals: Record<string, Ideal> }>();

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
    hit.ideals[roleId(role)] ??= findIdeal(iv, role, s);
    yield;
  }
  hit.pool ??= yield* randomPool(iv, s);
  return { result, specialty, ideals: hit.ideals, pool: hit.pool };
}

const GRADE_ORDER: Grade[] = ['stop', 'settle', 'go'];
export const gradeRank = (g: Grade) => GRADE_ORDER.indexOf(g);

const ratio = (v: number, ideal: Ideal) => (ideal.value > 0 ? Math.min(100, (v / ideal.value) * 100) : 0);

/** 重い計算の結果に、料理・合格ラインの設定を当てはめて判定する */
export function evaluate(e: IvEntry, h: HeavyResult, sel: SelectSettings): Evaluation {
  const { result, specialty } = h;
  const ings: IngScore[] = result.ingredients.map((x) => {
    const dish = dishFor(x.name, sel);
    const need = dish?.ingredients[x.name as IngredientName] ?? 0;
    const meals = need > 0 ? x.count / need : 0;
    const line = lineMeals(lineFor(x.name, sel));
    return {
      name: x.name, label: x.label, icon: x.icon, count: x.count, dish, need,
      meals, line,
      ideal: h.ideals[x.name],
      god: ratio(x.count, h.ideals[x.name]),
      passed: need > 0 && meals >= line,
      oneIn: oneIn(h.pool.values[x.name] ?? [], x.count),
    };
  });
  // 代表の食材: 合格ラインに届いたもの→これより多い子に会いにくいもの→ラインに近いもの
  ings.sort((a, b) => Number(b.passed) - Number(a.passed) || (a.oneIn === b.oneIn ? 0 : b.oneIn - a.oneIn) || b.meals / (b.line || 1) - a.meals / (a.line || 1));
  const main = ings[0] ?? null;

  const role: Role | null = specialty === 'ing' ? null : { kind: specialty };
  const roleIdeal = role ? h.ideals[role.kind] : null;
  const roleNow = role ? roleValue(result, role) : 0;
  const roleGod = roleIdeal ? ratio(roleNow, roleIdeal) : null;
  const topPct = topPercent(h.pool.totals, result.total);

  const roleOneIn = role ? oneIn(h.pool.values[role.kind], roleNow) : Math.max(0, ...ings.map((x) => x.oneIn));
  const totalOneIn = specialty === 'skill' && !result.convertible ? null : oneIn(h.pool.totals, result.total);

  // 役割と総合のうち、これより良い子に会いにくいほうで決める（どちらかが飛び抜けていれば残す価値がある）。
  // 続行になる子でも、料理が足りているか総合が上位なら妥協に上げる
  const rarest = Math.max(roleOneIn, totalOneIn ?? 0);
  const enough = (specialty === 'ing' && !!main?.passed) || topPct <= sel.topPct;
  const grade: Grade = rarest > sel.stopBeyond ? 'stop' : rarest > sel.goWithin || enough ? 'settle' : 'go';
  return {
    result, specialty, ings, main, roleGod, roleIdeal, roleNow, roleOneIn, totalOneIn, topPct,
    median: h.pool.totals[Math.floor(h.pool.totals.length / 2)], top10: h.pool.totals[Math.floor(h.pool.totals.length / 10)],
    grade,
    missingSubs: SUBSKILL_LEVELS.some((lv, i) => lv <= result.level && !e.subSkills[i]),
  };
}
