// 採用優先: 食材ごと・きのみのタイプごとにボックスの担当を見て、足りないところと、次に捕まえたいポケモンを出す
import { newIvEntry, type AppData, type ExpectSettings, type IvEntry, type SelectSettings } from '../model';
import { ALL_TYPES, TYPE_LABEL, type PokemonType } from '../data/types';
import { INGREDIENT_JA } from '../data/expectLabels';
import pokemons, { type IngredientName } from '../vendor/nitoyon/data/pokemons';
import Nature from '../vendor/nitoyon/util/Nature';
import type { IngredientType } from '../vendor/nitoyon/util/PokemonIv';
import type { SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import { candyFamily } from './compute';
import { buildIv, calcLevel, defaultSkillLevel, maxSkillLevel, pokemonInfo, favoriteBerries, targetIv, withFavorite, SUBSKILL_LEVELS, SUBSKILL_LIST } from './expect';
import { quickCalc, type Build } from './quick';
import { compareForm, finalForm, boxGathers } from './rank';
import { applySeed, seedSlots } from './items';
import { settingsKey } from './judge';
import { getResult, setResult } from './results';
import { BETTER, IDEAL_SUBS, MEALS_PER_DAY, SUB_WEIGHT, asCarrier, dishFor, evaluate, friendPoints, gradeRank, heavySteps, resultsOf, specialtyOf, withRecipe, type Grade, type Role } from './select';

/** 担当を見比べるLv。採用判定の「比べるLv」の初めの値と同じ */
export const ADOPT_LV = 60;
/** 合格ライン（%）の選択肢と、初めの値 */
export const ADOPT_PCTS = [60, 70, 80, 90];
export const DEFAULT_PCT = 70;
/** 食材・タイプごとに出す候補と担当の数 */
const TOP = 3;
/** 季節や期間の限られた姿 */
const LIMITED = /\((Holiday|Halloween\d*|Captain|Low Key)\)/;
/** 伝説のポケモンなど、ふだんは仲間にしにくいもの */
const HARD_FP = 30;
/** 候補にするのは、食材がこの2つの並びのとき。ほかの並びは、狙って集める数が少なくなる */
const COMPS: IngredientType[] = ['AAA', 'ABB'];

/** none: 担当がいない / weak: 合格ラインに届く子がいない / item: 育てて、サブスキルのたね・まっしろミントを使えば届く / grow: 育てれば届く / ok: 今のままで届いている */
export type State = 'none' | 'weak' | 'item' | 'grow' | 'ok';
const ORDER: State[] = ['none', 'weak', 'item', 'grow', 'ok'];
export const isLack = (x: { state: State }) => x.state === 'none' || x.state === 'weak';

/** 個体の条件。サブスキルと、性格で上がる能力 */
export interface Cond { subs: SubSkillType[]; nature: NatureUp | null }
export type NatureUp = 'ing' | 'speed' | 'skill';
/** 上がる能力ごとの性格（その役割の邪魔をしない下降のもの） */
const NATURE_OF: Record<Role['kind'], Partial<Record<NatureUp, string>>> = {
  ing: { ing: 'Quiet', speed: 'Brave' },
  berry: { speed: 'Adamant' },
  skill: { skill: 'Sassy', speed: 'Brave' },
  burst: { skill: 'Careful', speed: 'Adamant' },
  energy: { skill: 'Careful', speed: 'Adamant' },
};
const NATURE_EASE = 4 / 25;
const WEIGHT = new Map(SUBSKILL_LIST.map((x) => [x.key, SUB_WEIGHT[x.color] / 100]));

/** 役割に効くサブスキルと性格の組み合わせ。条件の数が少ない順、同じなら出やすい順。サブスキルは3つまで（Lv60で開く数） */
const condLists = new Map<Role['kind'], Cond[]>();
export function condsOf(kind: Role['kind']): Cond[] {
  const hit = condLists.get(kind);
  if (hit) return hit;
  let sets: SubSkillType[][] = [[]];
  const all: SubSkillType[][] = [[]];
  for (let n = 1; n <= 3; n++) {
    const subs = IDEAL_SUBS[kind];
    sets = sets.flatMap((x) => subs.slice(x.length ? subs.indexOf(x[x.length - 1]) + 1 : 0).map((y) => [...x, y]));
    all.push(...sets);
  }
  const natures = [null, ...Object.keys(NATURE_OF[kind])] as (NatureUp | null)[];
  const ease = (c: Cond) => c.subs.reduce((a, x) => a * WEIGHT.get(x)!, c.nature ? NATURE_EASE : 1);
  const list = all.flatMap((subs) => natures.map((nature): Cond => ({ subs, nature }))).sort((a, b) => size(a) - size(b) || ease(b) - ease(a));
  condLists.set(kind, list);
  return list;
}
const size = (c: Cond) => c.subs.length + (c.nature ? 1 : 0);
const natureOf = (c: Cond, kind: Role['kind']) => (c.nature ? NATURE_OF[kind][c.nature]! : 'Serious');

/** 条件の数がいちばん少ない組み合わせを、出やすい順に2つまで。空なら、どの組み合わせでも届かない */
function easiest(kind: Role['kind'], ok: (c: Cond) => boolean): Cond[] {
  const found: Cond[] = [];
  for (const c of condsOf(kind)) {
    if (found.length > 0 && size(c) > size(found[0])) break;
    if (ok(c)) found.push(c);
    if (found.length === 2) break;
  }
  return found;
}

// ---------------------------------------------------------------- 種族ごとの数

/** 補正なしの性格で、良いサブスキルを2つ・3つ持つ場合 */
export const GOOD_ING: SubSkillType[] = ['Ingredient Finder M', 'Helping Speed M'];
const BEST_ING: SubSkillType[] = [...GOOD_ING, 'Ingredient Finder S'];
const GOOD_ROLE: Partial<Record<Role['kind'], SubSkillType[]>> = {
  berry: ['Berry Finding S', 'Helping Speed M'], burst: ['Skill Trigger M', 'Helping Speed M'], energy: ['Skill Trigger M', 'Helping Speed M'],
};

interface IngYield { comp: IngredientType; good: number; best: number }
interface Species { form: string; base: string; family: string; type: PokemonType; fp: number; kind: Role['kind']; ings: Record<string, IngYield[]>; earn: number; calc: (b: Build) => Record<string, number> }

/** 系統のいちばん初めの姿（捕まえるときに探す名前）。大きさなどの違う姿があれば、同じ姿のもの */
function baseForm(key: string): string {
  const p = pokemonInfo(key);
  if (!p?.ancestor) return key;
  const first = pokemons.filter((x) => x.id === p.ancestor);
  const suffix = key.match(/ \(.+\)$/)?.[0];
  return (first.find((x) => suffix && x.name.endsWith(suffix)) ?? first[0])?.name ?? key;
}

/** きのみの役割での1日のエナジー: きのみ＋スキル。エナジーチャージ持ちのスキル得意は、採用判定と同じくスキルLv最大で見る */
function earnOf(e: IvEntry, s: ExpectSettings): number {
  const iv = targetIv(e);
  const charged = specialtyOf(iv) === 'energy' ? iv.clone({ skillLevel: maxSkillLevel(iv.pokemonName) }) : iv;
  const r = calcLevel(charged, withFavorite(s, iv.pokemon.type as PokemonType, true));
  return r.berryEnergy + r.skillEnergy;
}
/** きのみの担当に数える役割: きのみ得意と、スキル得意のうちきのみバースト系・エナジーチャージ系 */
const isEarner = (key: string) => { const p = pokemonInfo(key); return !!p && p.specialty !== 'All' && ['berry', 'burst', 'energy'].includes(specialtyOf(buildIv(newIvEntry(key)))); };

const calcKey = (s: ExpectSettings) => JSON.stringify({ ...s, sortBy: '', sortLevel: '' });
let speciesCache: { key: string; list: Species[] } | null = null;
function speciesList(s: ExpectSettings): Species[] {
  const key = calcKey(s);
  if (speciesCache?.key === key) return speciesCache.list;
  const list = pokemons.filter((p) => p.isFullyEvolved && p.specialty !== 'All' && p.frequency > 0 && !LIMITED.test(p.name)).map((p): Species => {
    const e = newIvEntry(p.name, { currentLv: ADOPT_LV, targetLv: ADOPT_LV, skillLevel: defaultSkillLevel(p.name) });
    const iv = buildIv(e);
    const kind = specialtyOf(iv);
    const quick = quickCalc(iv, s);
    const calc = (b: Build) => { const r = quick(b); return Object.fromEntries(r.names.map((n, i) => [n as string, r.counts[i]])); };
    const ings: Species['ings'] = {};
    for (const comp of COMPS) {
      const good = calc({ nature: 'Serious', subSkills: GOOD_ING, ingredient: comp });
      const best = calc({ nature: 'Serious', subSkills: BEST_ING, ingredient: comp });
      for (const n in good) (ings[n] ??= []).push({ comp, good: good[n], best: best[n] });
    }
    const subs = GOOD_ROLE[kind];
    return {
      form: p.name, base: baseForm(p.name), family: candyFamily(p.name), type: p.type as PokemonType, fp: friendPoints(p.name), kind, ings, calc,
      earn: subs && isEarner(p.name) ? earnOf({ ...e, subSkills: [subs[0], subs[1], null, null, null] }, s) : 0,
    };
  });
  speciesCache = { key, list };
  return list;
}

// ---------------------------------------------------------------- 食材ごと・タイプごとの過不足

/** ボックスの担当。now は今のLv、grown はLv60・最終進化まで育てたときの1日の数（きのみはエナジー） */
export interface Carrier { entry: IvEntry; form: string; now: number; grown: number; /** 育てても届かない子が、道具を使えば届く使い方。いちばん道具の少ないもの。なければ空 */ items: ItemPlan[] }
/** 候補の、食材の並びごとの数と、合格ラインに届く条件 */
export interface CompOption { comp: IngredientType; count: number; reach: Cond[] }
export interface Catch { form: string; base: string; type: PokemonType; fp: number; owned: number; kind: Role['kind']; /** 良いサブスキル2つのときの数 */ value: number; comps: CompOption[] }
export interface Lack {
  /** 食材名か、きのみのタイプ */
  id: string; kind: 'ing' | 'berry'; label: string; state: State;
  /** 合格ライン */
  line: number;
  carriers: Carrier[]; catches: Catch[];
  /** 優先する理由: 「料理」タブで選んだ料理で使う / 今の好きなきのみ */
  hot: boolean;
}
export interface IngLack extends Lack {
  /** 1日3食に必要な数と、その料理 */
  need: number; dish: string;
  /** 必要数の何%という条件に届く子がいないので、いちばん多く集める子を基準にした */
  lowered: boolean;
}

/** 道具の使い方1つ。value は、うまくいったときの1日の数（きのみはエナジー） */
export interface ItemPlan {
  seeds: number; mint: boolean; value: number;
  /** 届く確率。たねはどのサブスキルが上がるかを選べないので、1 でないことがある */
  chance: number;
  /** たねを使うLv。確率がいちばん高くなるところ（同じなら早いほう） */
  lv: number;
  /** たねが1個のとき、上がれば届くサブスキル（上がる前の名前） */
  hits: string[];
}
/** 使う道具の数の上限 */
const MAX_SEEDS = 2;

/** 道具を使えば line に届く使い方。value は、その姿を Lv60・最終進化まで育てたときの数 */
export function itemPlans(e: IvEntry, line: number, value: (e: IvEntry) => number): ItemPlan[] {
  const top = Math.max(ADOPT_LV, e.currentLv);
  const times = [...new Set([e.currentLv, ...SUBSKILL_LEVELS.filter((x) => x > e.currentLv && x <= top)])];
  const slots = (x: IvEntry, lv: number) => seedSlots(x.subSkills).filter((o) => SUBSKILL_LEVELS[o.slot] <= lv);
  /** lv でたねを n 個使ったときに届く確率と、届いた中での最大の数 */
  const roll = (x: IvEntry, lv: number, n: number): { chance: number; best: number } => {
    if (n === 0) { const v = value(x); return v >= line ? { chance: 1, best: v } : { chance: 0, best: 0 }; }
    const os = slots(x, lv);
    const rs = os.map((o) => roll(applySeed(x, o.slot, o.to), lv, n - 1));
    return { chance: rs.reduce((a, r) => a + r.chance, 0) / (os.length || 1), best: Math.max(0, ...rs.map((r) => r.best)) };
  };
  const mints = new Nature(e.nature || 'Serious').isNeautral ? [false] : [false, true];
  for (let total = 1; total <= MAX_SEEDS + 1; total++) {
    const found = mints.flatMap((mint): ItemPlan[] => {
      const seeds = total - Number(mint);
      if (seeds > MAX_SEEDS) return [];
      const x = mint ? { ...e, nature: 'Serious' } : e;
      let plan: ItemPlan | null = null;
      for (const lv of seeds > 0 ? times : [e.currentLv]) {
        const { chance, best } = roll(x, lv, seeds);
        if (chance > (plan?.chance ?? 0) + 1e-9) plan = { seeds, mint, value: best, chance, lv, hits: seeds === 1 ? slots(x, lv).filter((o) => value(applySeed(x, o.slot, o.to)) >= line).map((o) => o.from) : [] };
      }
      return plan ? [plan] : [];
    });
    if (found.length > 0) return found;
  }
  return [];
}
/** 育てた数が合格ラインのこの割合に届かない子は、道具を使っても届かないので調べない */
const ITEM_NEAR = 0.4;
/** 育てても届かない子に、道具の使い方を付ける。届く子がほかにいれば、出す人数の分だけ調べる */
function withItems(carriers: Carrier[], line: number, value: (e: IvEntry) => number): Carrier[] {
  const reached = (carriers[0]?.grown ?? 0) >= line;
  return carriers.map((c, i) => (c.grown >= line || c.grown < line * ITEM_NEAR || (reached && i >= TOP) ? c : { ...c, items: itemPlans(c.entry, line, value) }));
}
/** 出す担当。道具を使えば届く子が後ろにいるときは、いちばん近い1匹を必ず入れる */
function shownCarriers(carriers: Carrier[], state: State): Carrier[] {
  const head = carriers.slice(0, TOP);
  const item = state === 'item' && !head.some((c) => c.items.length > 0) ? carriers.find((c) => c.items.length > 0) : undefined;
  return item ? [...head.slice(0, TOP - 1), item] : head;
}

const stateOf = (carriers: Carrier[], line: number): State =>
  carriers.length === 0 ? 'none' : carriers.some((c) => c.now >= line) ? 'ok' : carriers[0].grown >= line ? 'grow' : carriers.some((c) => c.items.length > 0) ? 'item' : 'weak';
const byGrown = (a: Carrier, b: Carrier) => b.grown - a.grown || b.now - a.now;
/** 捕まえる候補を出す状態 */
const wants = (state: State) => state === 'none' || state === 'weak' || state === 'item';
/** 同じ姿の計算を、食材が違っても使い回す */
function memo<T>(f: (e: IvEntry) => T): (e: IvEntry) => T {
  const seen = new Map<string, T>();
  return (e) => {
    const key = [e.id, e.nature, e.skillLevel, ...e.subSkills].join('|');
    if (!seen.has(key)) seen.set(key, f(e));
    return seen.get(key)!;
  };
}
const byState = (a: Lack, b: Lack) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || Number(b.hot) - Number(a.hot);
/** 同じ系統は、先に出てきた1つだけにする */
function oncePerFamily<T extends { sp: Species }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter(({ sp }) => !seen.has(sp.family) && seen.add(sp.family));
}
const ownedCount = (box: IvEntry[]) => {
  const n = new Map<string, number>();
  for (const e of box) n.set(candyFamily(e.pokemon), (n.get(candyFamily(e.pokemon)) ?? 0) + 1);
  return n;
};

/** 食材ごとの過不足。合格ラインは、その食材を一番多く使う料理（設定で選んだ料理）を1日3食作る数の pct% */
export function ingredientLacks(box: IvEntry[], pct: number, s: ExpectSettings, sel: SelectSettings, planned: Set<string>): IngLack[] {
  const all = speciesList(s);
  const owned = ownedCount(box);
  const nowOf = memo((e) => Object.fromEntries(calcLevel(buildIv(e), s).ingredients.map((x) => [x.name as string, x.count])));
  const grownOf = memo((e) => boxGathers([e], ADOPT_LV, s)[0]);
  const gathers = box.map((e) => ({ ...grownOf(e), entry: e, now: nowOf(e) }));
  return Object.keys(INGREDIENT_JA).filter((n) => n !== 'unknown').flatMap((ing): IngLack[] => {
    const able = all.flatMap((sp) => (sp.ings[ing] ? [{ sp, ys: sp.ings[ing] }] : []));
    if (able.length === 0) return [];
    const dish = dishFor(ing, sel);
    const need = (dish?.ingredients[ing as IngredientName] ?? 0) * MEALS_PER_DAY;
    const normal = need * pct / 100;
    const lowered = normal === 0 || !able.some((x) => x.ys.some((y) => y.best >= normal));
    const line = lowered ? Math.max(...able.flatMap((x) => x.ys.map((y) => y.good))) * pct / 100 : normal;
    const grown = (e: IvEntry) => Math.max(nowOf(e)[ing] ?? 0, grownOf(e).counts[ing] ?? 0);
    const carriers = withItems(gathers
      .map((g): Carrier => { const now = g.now[ing] ?? 0; return { entry: g.entry, form: g.form, now, grown: Math.max(now, g.counts[ing] ?? 0), items: [] }; })
      .filter((c) => c.grown > 0).sort(byGrown), line, grown);
    const state = stateOf(carriers, line);
    const top = (ys: IngYield[]) => Math.max(...ys.map((y) => y.good));
    const catches = wants(state) ? oncePerFamily(able
      .map((x) => ({ ...x, ys: x.ys.filter((y) => y.best >= line) })).filter((x) => x.ys.length > 0)
      .sort((a, b) => top(b.ys) - top(a.ys))).slice(0, TOP).map(({ sp, ys }): Catch => ({
      form: sp.form, base: sp.base, type: sp.type, fp: sp.fp, kind: 'ing', owned: owned.get(sp.family) ?? 0, value: top(ys),
      comps: ys.map((y) => ({
        comp: y.comp, count: y.good,
        reach: easiest('ing', (c) => (sp.calc({ nature: natureOf(c, 'ing'), subSkills: c.subs, ingredient: y.comp })[ing] ?? 0) >= line),
      })),
    })) : [];
    return [{ id: ing, kind: 'ing', label: INGREDIENT_JA[ing], state, line, carriers: shownCarriers(carriers, state), catches, hot: planned.has(ing), need, dish: dish?.name ?? '', lowered }];
  }).sort(byState);
}

/** きのみのタイプごとの過不足。合格ラインは、そのタイプで一番稼ぐポケモン（良いサブスキル2つ）の pct% */
export function berryLacks(box: IvEntry[], pct: number, s: ExpectSettings): Lack[] {
  const all = speciesList(s).filter((x) => x.earn > 0);
  const owned = ownedCount(box);
  const favs = favoriteBerries(s);
  const formOf = (e: IvEntry) => e.evolveTo || finalForm(e.pokemon) || e.pokemon;
  const nowOf = memo((e) => (isEarner(e.pokemon) ? earnOf({ ...e, targetLv: e.currentLv, evolveTo: null }, s) : 0));
  const grown = memo((e) => Math.max(nowOf(e), earnOf(compareForm(e, ADOPT_LV, formOf(e) === e.pokemon ? null : formOf(e)), s)));
  const earners = box.flatMap((e) => {
    const form = formOf(e);
    return isEarner(form) ? [{ type: pokemonInfo(form)!.type, c: { entry: e, form, now: nowOf(e), grown: grown(e), items: [] } satisfies Carrier }] : [];
  });
  return ALL_TYPES.flatMap((type): Lack[] => {
    const able = oncePerFamily(all.filter((x) => x.type === type).sort((a, b) => b.earn - a.earn).map((sp) => ({ sp })));
    const usual = able.find(({ sp }) => sp.fp < HARD_FP) ?? able[0];
    if (!usual) return [];
    const line = usual.sp.earn * pct / 100;
    const carriers = withItems(earners.filter((x) => x.type === type).map((x) => x.c).sort(byGrown), line, grown);
    const state = stateOf(carriers, line);
    const beat = Math.max(line, (carriers[0]?.grown ?? 0) * BETTER);
    const catches = wants(state) ? able.filter(({ sp }) => sp.earn >= beat).slice(0, TOP).map(({ sp }): Catch => ({
      form: sp.form, base: sp.base, type: sp.type, fp: sp.fp, kind: sp.kind, owned: owned.get(sp.family) ?? 0, value: sp.earn, comps: [],
    })) : [];
    return [{ id: type, kind: 'berry', label: `${TYPE_LABEL[type]}のきのみ`, state, line, carriers: shownCarriers(carriers, state), catches, hot: favs.includes(type) }];
  }).sort(byState);
}

// ---------------------------------------------------------------- 捕まえたい順

/** その子を捕まえたい理由1つ */
export interface Reason { lack: Lack; pick: Catch }
export interface Wanted { form: string; base: string; type: PokemonType; fp: number; owned: number; reasons: Reason[] }

/** 足りないところを多く補える順。担当がいないもの、料理で使う食材・好きなきのみを重く見る。同じところの2番手・3番手は、ほかの不足を補う子より後ろにする */
export function wantedList(lacks: Lack[]): Wanted[] {
  const by = new Map<string, Wanted & { score: number }>();
  for (const lack of lacks) {
    for (const [i, pick] of lack.catches.entries()) {
      const w = by.get(pick.form) ?? { form: pick.form, base: pick.base, type: pick.type, fp: pick.fp, owned: pick.owned, reasons: [], score: 0 };
      w.reasons.push({ lack, pick });
      w.score += (lack.state === 'none' ? 2 : lack.state === 'weak' ? 1 : 0.5) * (lack.hot ? 1.5 : 1) * (pick.value / lack.catches[0].value) / (i + 1) * (pick.fp >= HARD_FP ? 0.5 : 1);
      by.set(pick.form, w);
    }
  }
  return [...by.values()].sort((a, b) => b.score - a.score || a.fp - b.fp).map(({ score: _score, ...w }) => w);
}

/** 「料理」タブで選んだ料理（来週の備蓄も含む）に使う食材 */
export function plannedIngredients(cook: AppData['cook'], dishes: { key: string; ingredients: object }[]): Set<string> {
  const keys = new Set([...cook.dishes.map((d) => d.key), ...cook.prep.dishes]);
  return new Set(dishes.filter((d) => keys.has(d.key)).flatMap((d) => Object.keys(d.ingredients)));
}

// ---------------------------------------------------------------- 妥協・終了ライン

/** 採用判定で「妥協」「終了」になる、いちばん条件の少ない組み合わせ。空なら、サブスキル3つと性格でも届かない */
export interface Goals { settle: Cond[]; stop: Cond[] }
/** どの子の、どの役割のラインか。食材なら ing と comp を渡す */
export interface GoalAsk { form: string; kind: Role['kind']; type: PokemonType; ing?: string; comp?: IngredientType }

const goalSettings = (a: GoalAsk, s: ExpectSettings) => (a.ing ? s : withFavorite(s, a.type, true));
export const goalKey = (a: GoalAsk, s: ExpectSettings, sel: SelectSettings) => ['goal', a.form, a.ing ?? '', a.comp ?? '', settingsKey(goalSettings(a, s), sel)].join('|');
export const goalsOf = (key: string) => getResult<Goals>(key);

/** ラインを計算して覚える。長いので、途中で yield して画面を止めない */
export function* goalSteps(a: GoalAsk, key: string, s: ExpectSettings, sel: SelectSettings): Generator<void, Goals> {
  const own = goalSettings(a, s);
  const level = { currentLv: ADOPT_LV, targetLv: ADOPT_LV, ingredient: a.comp ?? 'AAA' };
  const build = (c: Cond): IvEntry => {
    const ups = c.subs.reduce((n, x) => n + (x === 'Skill Level Up M' ? 2 : x === 'Skill Level Up S' ? 1 : 0), 0);
    return newIvEntry(a.form, {
      ...level, nature: natureOf(c, a.kind), subSkills: [c.subs[0] ?? null, c.subs[1] ?? null, c.subs[2] ?? null, null, null],
      skillLevel: Math.min(maxSkillLevel(a.form), defaultSkillLevel(a.form) + ups),
    });
  };
  const heavy = yield* heavySteps(build({ subs: [], nature: null }), own);
  const grades = new Map<Cond, Grade | null>();
  const gradeOf = (c: Cond) => {
    if (!grades.has(c)) {
      const e = build(c);
      const ev = evaluate(e, { ...heavy, ...resultsOf(e, withRecipe(own)) }, sel);
      grades.set(c, (a.ing ? asCarrier(ev, a.ing, sel) : ev)?.grade ?? null);
    }
    return grades.get(c)!;
  };
  // 先に少しずつ計算しておき、あとで条件の少ない順に選ぶ
  const first = { settle: Infinity, stop: Infinity };
  let n = 0;
  for (const c of condsOf(a.kind)) {
    if (size(c) > first.stop) break;
    const g = gradeOf(c);
    if (g && g !== 'go') first.settle = Math.min(first.settle, size(c));
    if (g === 'stop') first.stop = Math.min(first.stop, size(c));
    if (++n % 10 === 0) yield;
  }
  const at = (g: Grade) => easiest(a.kind, (c) => { const x = grades.get(c); return !!x && gradeRank(x) <= gradeRank(g); });
  const goals: Goals = { settle: at('settle'), stop: at('stop') };
  setResult(key, goals);
  return goals;
}
