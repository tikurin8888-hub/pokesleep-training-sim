// 厳選タブの評価: 料理何食分か・神個体比・総合力（同じポケモンのランダムな個体の中での順位）
import { newIvEntry, type ExpectSettings, type IvEntry, type PassLine, type SelectSettings } from '../model';
import { evolutionTargets } from '../data/evolution';
import { POKEMON } from '../data/pokemon';
import { DISHES, type Dish } from '../data/recipes';
import pokemons, { type IngredientName } from '../vendor/nitoyon/data/pokemons';
import Nature from '../vendor/nitoyon/util/Nature';
import type PokemonIv from '../vendor/nitoyon/util/PokemonIv';
import type { IngredientType } from '../vendor/nitoyon/util/PokemonIv';
import type { SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import { buildIv, calcLevel, maxSkillLevel, pokemonInfo, SUBSKILL_LEVELS, SUBSKILL_LIST, targetIv, type LevelResult } from './expect';
import { activeSlots, baseSkillLevel, compositions, quickCalc, variant, type Build, type QuickResult } from './quick';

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

// ---------------------------------------------------------------- 神個体

/**
 * 神個体を探す対象: 食材（名前）・きのみ・スキル回数・きのみ＋スキルのエナジー（burst）・スキルLv最大での1日の総エナジー（energy）。
 * きのみバースト持ちのスキル得意は、普段拾うきのみも稼ぎの大きな部分なので、回数でなく burst で見る。
 * エナジーチャージ持ちのスキル得意は、スキルもエナジーを稼ぐだけなので energy で見る。スキルLvが低いままだと
 * スキルの分がほとんど入らず、たねを入れて育てる子の良さが出ないので、スキルLvは最大にそろえる
 */
export type Role = { kind: 'ing'; ing: string } | { kind: 'berry' } | { kind: 'skill' } | { kind: 'burst' } | { kind: 'energy' };

export const roleId = (role: Role) => (role.kind === 'ing' ? role.ing : role.kind);

type Earned = Pick<LevelResult, 'total' | 'berryEnergy' | 'skillCount' | 'skillEnergy'>;
const earned = (r: Earned, kind: Exclude<Role['kind'], 'ing'>): number =>
  kind === 'berry' ? r.berryEnergy : kind === 'energy' ? r.total : kind === 'burst' ? r.berryEnergy + r.skillEnergy : r.skillCount;
export const roleValue = (r: LevelResult, role: Role): number =>
  role.kind === 'ing' ? r.ingredients.find((x) => x.name === role.ing)?.count ?? 0 : earned(r, role.kind);
const quickValue = (r: QuickResult, role: Role): number =>
  role.kind === 'ing' ? r.counts[r.names.indexOf(role.ing as IngredientName)] ?? 0 : earned(r, role.kind);

const COMMON: SubSkillType[] = ['Helping Speed M', 'Helping Speed S', 'Helping Bonus', 'Energy Recovery Bonus', 'Inventory Up L', 'Inventory Up M'];
export const IDEAL_SUBS: Record<Role['kind'], SubSkillType[]> = {
  ing: ['Ingredient Finder M', 'Ingredient Finder S', ...COMMON],
  berry: ['Berry Finding S', ...COMMON],
  skill: ['Skill Trigger M', 'Skill Trigger S', ...COMMON],
  burst: ['Berry Finding S', 'Skill Trigger M', 'Skill Trigger S', 'Skill Level Up M', 'Skill Level Up S', ...COMMON],
  energy: ['Berry Finding S', 'Skill Trigger M', 'Skill Trigger S', 'Skill Level Up M', 'Skill Level Up S', 'Ingredient Finder M', 'Ingredient Finder S', ...COMMON],
};
/** 上がる能力ごとに、その役割の邪魔をしない下降のもの */
const IDEAL_NATURES: Record<Role['kind'], string[]> = {
  ing: ['Quiet', 'Brave', 'Relaxed'], // 食材↑ / おてスピ↑ / げんき↑（すべて EXP↓）
  berry: ['Adamant', 'Impish'], // おてスピ↑食材↓ / げんき↑食材↓
  skill: ['Sassy', 'Brave', 'Relaxed'], // スキル↑ / おてスピ↑ / げんき↑（すべて EXP↓）
  burst: ['Careful', 'Adamant', 'Impish'], // スキル↑ / おてスピ↑ / げんき↑（すべて 食材↓）
  energy: ['Sassy', 'Brave', 'Relaxed', 'Quiet', 'Careful', 'Adamant', 'Impish'], // 上の skill と burst のもの＋食材↑
};

function combos<T>(xs: T[], n: number): T[][] {
  if (n === 0) return [[]];
  if (xs.length < n) return [];
  const [h, ...rest] = xs;
  return [...combos(rest, n - 1).map((c) => [h, ...c]), ...combos(rest, n)];
}

export interface Ideal { value: number; nature: string; subSkills: string[]; ingredient: string }

/** 同じポケモン・同じLvで、その役割の値が一番大きくなる個体を探す */
export function findIdeal(iv: PokemonIv, role: Role, s: ExpectSettings, calc = quickCalc(iv, s)): Ideal {
  const n = activeSlots(iv.level);
  const natures = IDEAL_NATURES[role.kind];
  let best: Ideal = { value: -1, nature: natures[0], subSkills: [], ingredient: 'AAA' };
  const tryBuild = (b: Build) => {
    const value = quickValue(calc(b), role);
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
export const SUB_WEIGHT = { gold: 2.3, blue: 5.7, white: 12.5 };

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

/** 比べる相手の個体。どのポケモンでも同じ乱数なので、1回だけ作る */
const builds = new Map<boolean, Build[]>();
function randomBuilds(hasC: boolean): Build[] {
  let list = builds.get(hasC);
  if (!list) {
    const rand = rng(20261222);
    list = Array.from({ length: POOL_SIZE }, () => randomBuild(rand, hasC));
    builds.set(hasC, list);
  }
  return list;
}

// ---------------------------------------------------------------- おてつだいボーナスのチームへの効果

const HELPING_BONUS: SubSkillType = 'Helping Bonus';
const MATES = 4;
/** 標準的な仲間を作るための、これ以上進化しないポケモン全員 */
let grown: string[] | null = null;
const mateGains = new Map<string, number>();

/**
 * チームのおてつだいボーナスが1つ増えたとき、ほかの4匹の総合が合わせてどれだけ増えるか。
 * 仲間は決まっていないので、同じLv・補正なしの、これ以上進化しないポケモン全員の平均を4匹分とする。
 */
export function mateGain(level: number, s: ExpectSettings): number {
  const key = JSON.stringify([level, { ...s, sortBy: '', sortLevel: '' }]);
  let gain = mateGains.get(key);
  if (gain === undefined) {
    grown ??= POKEMON.filter((p) => pokemonInfo(p.key) && evolutionTargets(p).length === 0).map((p) => p.key);
    // 設定の「他メンバーのおてつだいボーナス数」は、この仲間たちが持っている分。
    // 仲間から見た「他メンバー」の数にするため、1つ以上なら仲間自身も持っていることにする
    const has = Math.min(MATES, s.helpBonusCount);
    const subSkills = [has > 0 ? HELPING_BONUS : null, null, null, null, null];
    const others = Math.max(0, has - 1);
    const sum = grown.reduce((a, p) => {
      const iv = buildIv(newIvEntry(p, { currentLv: level, targetLv: level, subSkills }));
      const at = (helpBonusCount: number) => calcLevel(iv, { ...s, helpBonusCount }).total;
      return a + at(others + 1) - at(others);
    }, 0);
    gain = (sum / grown.length) * MATES;
    if (mateGains.size > 200) mateGains.clear();
    mateGains.set(key, gain);
  }
  return gain;
}

/**
 * スキル得意の回数に足す、おてつだいボーナスの分（補正なしの子の回数に対する割合）。
 * 仲間4匹が5%ずつ速くなり、仲間は補正なしの子の平均1.3倍働くと見る（taka x taka さんの厳選指数の考え方）
 */
const TEAM_SHARE = 0.05 * 1.3 * MATES;

/** スキル得意の比べ方。count: 発動回数 / team: おてつだいボーナスの分を足した回数 / effect: 回数×スキルLvで決まる効果量 */
export type SkillBy = 'count' | 'team' | 'effect';

/** ランダムな個体の成績。totals・values はどれも大きい順 */
export interface Pool {
  totals: Float64Array;
  /** スキル得意だけ。team・effect で比べるときの値と、補正なしの子のスキル回数 */
  skill?: { team: Float64Array; effect: Float64Array; plain: number };
  /** 役割ごとの数（食材名と、得意分野の berry・skill・burst・energy のどれか）。energy は、おてつだいボーナスの分も含む */
  values: Record<string, Float64Array>;
}

/** ランダムな個体を作って成績を集める */
function randomPool(iv: PokemonIv, calc: (b: Build) => QuickResult, calcMax: ((b: Build) => QuickResult) | null, teamGain: number): Pool {
  const p = iv.pokemon;
  const specialty = specialtyOf(iv);
  const roles: Role[] = [...(specialty === 'ing' || specialty === 'energy' ? [] : [{ kind: specialty }]), ...[p.ing1, p.ing2, p.ing3].flatMap((x): Role[] => (x ? [{ kind: 'ing', ing: x.name }] : []))];
  const slots = activeSlots(iv.level);
  const totals = new Float64Array(POOL_SIZE);
  const lists = roles.map(() => new Float64Array(POOL_SIZE));
  const maxed = calcMax ? new Float64Array(POOL_SIZE) : null;
  const skill = specialty === 'skill'
    ? { team: new Float64Array(POOL_SIZE), effect: new Float64Array(POOL_SIZE), plain: calc({ nature: 'Serious', subSkills: [], ingredient: iv.ingredient }).skillCount }
    : undefined;
  randomBuilds(!!p.ing3).forEach((b, i) => {
    const r = calc(b);
    const at = b.subSkills.indexOf(HELPING_BONUS);
    const helps = at >= 0 && at < slots;
    totals[i] = r.total + (helps ? teamGain : 0);
    if (skill) {
      skill.team[i] = r.skillCount + (helps ? TEAM_SHARE * skill.plain : 0);
      skill.effect[i] = r.skillValue;
    }
    if (maxed) maxed[i] = calcMax!(b).total + (helps ? teamGain : 0);
    roles.forEach((role, k) => { lists[k][i] = quickValue(r, role); });
  });
  const desc = (xs: Float64Array) => xs.sort().reverse();
  return { totals: desc(totals), ...(skill ? { skill: { team: desc(skill.team), effect: desc(skill.effect), plain: skill.plain } } : {}), values: { ...Object.fromEntries(roles.map((role, k) => [roleId(role), desc(lists[k])])), ...(maxed ? { energy: desc(maxed) } : {}) } };
}

/** 「良い子」とみなす差（今より1割以上） */
export const BETTER = 1.1;
/** 大きい順の列で、先頭から条件に合うものがいくつ続くか */
function countWhile(sorted: ArrayLike<number>, ok: (x: number) => boolean): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ok(sorted[mid])) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** 今より1割以上良い子が何匹に1匹か。ランダムな個体の中に1匹もいなければ Infinity。sorted は大きい順 */
export function oneIn(sorted: ArrayLike<number>, value: number): number {
  const better = countWhile(sorted, (x) => x > 0 && x >= value * BETTER);
  return better > 0 ? sorted.length / better : Infinity;
}

/** 上位何%か（同じ値は半分ずつ数える）。sorted は大きい順 */
export function topPercent(sorted: ArrayLike<number>, value: number): number {
  const eps = Math.abs(value) * 1e-9;
  const above = countWhile(sorted, (x) => x > value + eps);
  const same = countWhile(sorted, (x) => x >= value - eps) - above;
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
  /** 役割の数が1割以上多い子は何匹に1匹か（食材得意は一番会いにくい食材、スキル得意は一番会いにくい比べ方） */
  roleOneIn: number;
  /** スキル得意で、roleOneIn がどの比べ方のものか */
  skillBy: SkillBy | null;
  /** 総合力が1割以上高い子は何匹に1匹か。スキルを換算できないスキル得意は比べられないので null */
  totalOneIn: number | null;
  topPct: number;
  /** 総合力。この個体の総合に、teamGain を足したもの */
  power: number;
  /** おてつだいボーナスで仲間4匹が速くなる分。持っていないか、まだ開いていなければ 0 */
  teamGain: number;
  /** ランダムな個体の真ん中・上位10%の総合 */
  median: number;
  top10: number;
  grade: Grade;
  /** この匹数に1匹より珍しければ終了（仲間にしにくいポケモンほど小さい） */
  stopAt: number;
  /** 良い子にはすぐ会えるが、料理が足りているか総合が上位なので妥協にした */
  byEnough: 'dish' | 'total' | null;
  /** 評価するLvで開放済みなのに未入力のサブスキルがある */
  missingSubs: boolean;
}

/** この個体の成績。maxed は、役割が energy のときだけの、スキルLvを最大にした場合 */
export interface Results { result: LevelResult; maxed: LevelResult | null }

/** s は withRecipe を通したもの */
export function resultsOf(e: IvEntry, s: ExpectSettings): Results {
  const iv = targetIv(e);
  return { result: calcLevel(iv, s), maxed: specialtyOf(iv) === 'energy' ? calcLevel(targetIv({ ...e, skillMax: true }), s) : null };
}

/** 重い計算（神個体・ランダム個体）だけの結果。料理や合格ラインを変えても計算し直さない */
export interface HeavyResult extends Results { specialty: Role['kind']; ideals: Record<string, Ideal>; pool: Pool; /** おてつだいボーナスを持っていれば総合に足す分 */ teamGain: number }

/** 厳選では食材を料理に使う前提で総合を出す */
export const withRecipe = (s: ExpectSettings): ExpectSettings => ({ ...s, useRecipe: true });

export function specialtyOf(iv: PokemonIv): Role['kind'] {
  const { specialty, skill } = iv.pokemon;
  if (specialty === 'Ingredients') return 'ing';
  if (specialty !== 'Skills') return 'berry';
  return skill.startsWith('Berry Burst') ? 'burst' : skill.startsWith('Charge Strength') ? 'energy' : 'skill';
}

/** 同じ計算を使い回すためのキー（並べ替えなど計算に関係ない設定は除く） */
export function poolKey(iv: PokemonIv, s: ExpectSettings): string {
  return JSON.stringify([iv.pokemonName, iv.level, iv.ribbon, baseSkillLevel(iv), { ...s, useRecipe: true, sortBy: '', sortLevel: '' }]);
}

const cache = new Map<string, { pool?: Pool; ideals: Record<string, Ideal> }>();

/** 1匹ぶんの重い計算。少し進むごとに yield する */
export function* heavySteps(e: IvEntry, settings: ExpectSettings): Generator<void, HeavyResult> {
  const s = withRecipe(settings);
  const iv = targetIv(e);
  const { result, maxed } = resultsOf(e, s);
  // 比べる相手の基準。最大まで上げる前提なら、スキルLvアップを持つ子も持たない子も、全員が最大になる
  const maxBase = () => variant(iv, { nature: 'Serious', subSkills: [], ingredient: iv.ingredient }).clone({ skillLevel: maxSkillLevel(iv.pokemonName) });
  const base = e.skillMax ? maxBase() : iv;
  const key = poolKey(base, s);
  const hit = cache.get(key) ?? { ideals: {} };
  if (cache.size > 200) cache.clear();
  cache.set(key, hit);

  const specialty = specialtyOf(iv);
  const roles: Role[] = result.ingredients.map((x) => ({ kind: 'ing', ing: x.name }));
  if (specialty !== 'ing') roles.push({ kind: specialty });
  let calc: ReturnType<typeof quickCalc> | undefined;
  let calcMax: typeof calc;
  for (const role of roles) {
    hit.ideals[roleId(role)] ??= role.kind === 'energy'
      ? findIdeal(base, role, s, (calcMax ??= quickCalc(maxBase(), s)))
      : findIdeal(base, role, s, (calc ??= quickCalc(base, s)));
  }
  yield;
  const teamGain = mateGain(iv.level, s);
  hit.pool ??= randomPool(base, (calc ??= quickCalc(base, s)), specialty === 'energy' ? (calcMax ??= quickCalc(maxBase(), s)) : null, teamGain);
  return { result, maxed, specialty, ideals: hit.ideals, pool: hit.pool, teamGain };
}

/** 進化前の姿で見た、仲間にするのに必要なフレンドポイント */
export function friendPoints(key: string): number {
  const p = pokemonInfo(key);
  return (p?.ancestor ? pokemons.find((x) => x.id === p.ancestor) : p)?.fp ?? p?.fp ?? 0;
}
/** 仲間にしにくいポケモンほど、早めに終了にする */
export function stopLine(key: string, sel: SelectSettings): number {
  const fp = friendPoints(key);
  return Math.min(sel.stopBeyond, fp >= 30 ? sel.stopFp30 : fp >= 16 ? sel.stopFp16 : Infinity);
}

const GRADE_ORDER: Grade[] = ['stop', 'settle', 'go'];
export const gradeRank = (g: Grade) => GRADE_ORDER.indexOf(g);

const ratio = (v: number, ideal: Ideal) => (ideal.value > 0 ? Math.min(100, (v / ideal.value) * 100) : 0);

/**
 * 役割と総合のうち、これより良い子に会いにくいほうで決める（どちらかが飛び抜けていれば残す価値がある）。
 * 続行になる子でも、料理が足りているか総合が上位なら妥協に上げる
 */
function gradeOf(
  x: Pick<Evaluation, 'specialty' | 'main' | 'roleOneIn' | 'totalOneIn' | 'topPct' | 'stopAt'>, sel: SelectSettings, rareCount = false,
): Pick<Evaluation, 'grade' | 'byEnough'> {
  const rarest = Math.max(x.roleOneIn, x.totalOneIn ?? 0);
  const enough = x.specialty === 'ing' && x.main?.passed ? 'dish' : x.topPct <= sel.topPct ? 'total' : null;
  const rare = rarest > sel.goWithin || rareCount;
  const grade: Grade = rarest > x.stopAt ? 'stop' : rare || enough ? 'settle' : 'go';
  return { grade, byEnough: grade === 'settle' && !rare ? enough : null };
}

/** 食材の数がこの割合以内の差なら、同じくらい集めるとみなす */
export const NEAR = 0.9;

/** 食材得意が何の要員か: いちばん多く集める食材。同じくらいなら、神個体に近いほう。食材得意でなければ null */
export function carrierOf(ev: Evaluation): IngScore | null {
  if (ev.specialty !== 'ing' || ev.ings.length === 0) return null;
  const most = Math.max(...ev.ings.map((x) => x.count));
  return ev.ings.filter((x) => x.count >= most * NEAR).reduce((a, b) => (b.god > a.god ? b : a));
}

/** その食材の要員として見直した判定。その食材の数だけで決め、ほかの食材の多さと総合力は数えない。その食材を集めないなら null */
export function asCarrier(ev: Evaluation, ing: string, sel: SelectSettings): Evaluation | null {
  const main = ev.specialty === 'ing' ? ev.ings.find((x) => x.name === ing) : undefined;
  if (!main) return null;
  const as = { ...ev, main, roleOneIn: main.oneIn, totalOneIn: null };
  return { ...as, ...gradeOf({ ...as, topPct: Infinity }, sel) };
}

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
  const roleNow = role ? roleValue(h.maxed ?? result, role) : 0;
  const roleGod = roleIdeal ? ratio(roleNow, roleIdeal) : null;
  const helps = targetIv(e).hasHelpingBonusInActiveSubSkills;
  const teamGain = helps ? h.teamGain : 0;
  const power = result.total + teamGain;
  const topPct = topPercent(h.pool.totals, power);

  const totalOneIn = specialty === 'skill' && !result.convertible ? null : oneIn(h.pool.totals, power);
  const countOneIn = role ? oneIn(h.pool.values[role.kind], roleNow + (specialty === 'energy' ? teamGain : 0)) : Math.max(0, ...ings.map((x) => x.oneIn));
  // スキル得意は、回数だけではおてつだいボーナスとスキルLvアップの良さが出ないので、3通りのうち一番珍しいもので見る
  let roleOneIn = countOneIn;
  let skillBy: SkillBy | null = null;
  if (h.pool.skill) {
    const { team, effect, plain } = h.pool.skill;
    skillBy = 'count';
    for (const [by, n] of [
      ['team', helps ? oneIn(team, roleNow + TEAM_SHARE * plain) : 0],
      ['effect', oneIn(effect, result.skillValue)],
    ] as const) if (n > roleOneIn) { roleOneIn = n; skillBy = by; }
  }

  const stopAt = stopLine(result.pokemon, sel);
  // スキル得意は「スキル確率M＋補正なし」が妥協に入るよう、回数（エナジーチャージ持ちはスキルLv最大の総エナジー）だけは別の境目で見る。
  // ほかの比べ方まで下げると、おてつだいボーナスやスキルLvアップしかない子も妥協になってしまう
  const rareCount = (specialty === 'skill' || specialty === 'energy') && countOneIn > sel.goWithinSkill;
  const { grade, byEnough } = gradeOf({ specialty, main, roleOneIn, totalOneIn, topPct, stopAt }, sel, rareCount);
  return {
    result, specialty, ings, main, roleGod, roleIdeal, roleNow, roleOneIn, skillBy, totalOneIn, topPct, power, teamGain,
    median: h.pool.totals[Math.floor(h.pool.totals.length / 2)], top10: h.pool.totals[Math.floor(h.pool.totals.length / 10)],
    grade, stopAt, byEnough,
    missingSubs: SUBSKILL_LEVELS.some((lv, i) => lv <= result.level && !e.subSkills[i]),
  };
}
