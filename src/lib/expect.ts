// 個体（性格・サブスキル・メインスキル）からの1日あたり期待値計算。
// 計算本体は nitoyon/pokesleep-tool（MIT License）を src/vendor/nitoyon に取り込んで利用している。
import type { ExpectSettings, IvEntry } from '../model';
import type { PokemonType } from '../data/types';
import { INGREDIENT_EMOJI, INGREDIENT_JA, INGREDIENT_SHORT, NATURE_JA, SKILL_JA, SUBSKILL_JA } from '../data/expectLabels';
import pokemons from '../vendor/nitoyon/data/pokemons';
import { POKEMON } from '../data/pokemon';
import { getFavoriteBerries } from '../vendor/nitoyon/data/fields';
import { NoTap } from '../vendor/nitoyon/util/Energy';
import { getMaxSkillLevel, type MainSkillName } from '../vendor/nitoyon/util/MainSkill';
import Nature from '../vendor/nitoyon/util/Nature';
import PokemonIv, { type IngredientType } from '../vendor/nitoyon/util/PokemonIv';
import PokemonStrength, { isSkillStrengthZero } from '../vendor/nitoyon/util/PokemonStrength';
import { fillBonusEffects } from '../vendor/nitoyon/data/events';
import { createStrengthParameter } from '../vendor/nitoyon/util/StrengthParameter';
import SubSkill, { type SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import SubSkillList from '../vendor/nitoyon/util/SubSkillList';

export { INGREDIENT_JA, NATURE_JA, SKILL_JA, SUBSKILL_JA };

/** サブスキル解放レベル（5枠） */
export const SUBSKILL_LEVELS = [10, 25, 50, 70, 80] as const;

export const FIELDS: { index: number; name: string }[] = [
  { index: -1, name: '指定なし（好きなきのみなし）' },
  { index: 0, name: 'ワカクサ本島' },
  { index: 1, name: 'シアンの砂浜' },
  { index: 2, name: 'トープ洞窟' },
  { index: 3, name: 'ウノハナ雪原' },
  { index: 4, name: 'ラピスラズリ湖畔' },
  { index: 5, name: 'ゴールド旧発電所' },
  { index: 6, name: 'アンバー渓谷' },
  { index: 7, name: 'ワカクサ本島EX' },
  { index: 8, name: 'シアンの砂浜EX' },
];

/** レシピボーナス(%)の選択肢（食材数で決まる） */
export const RECIPE_BONUSES = [19, 20, 21, 25, 35, 48, 61, 78, 82];
/** げんきオールの回復量の選択肢 */
export const E4E_ENERGIES = [5, 7, 9, 11, 15, 18];

export const isExpert = (fieldIndex: number) => fieldIndex === 7 || fieldIndex === 8;

/** 好きなきのみを自分で選ぶフィールドか（ワカクサ本島・EX） */
export const favoriteSelectable = (fieldIndex: number) => fieldIndex >= 0 && (isExpert(fieldIndex) || getFavoriteBerries(fieldIndex).length !== 3);

/** フィールドで実際に使う好きなきのみ */
export function favoriteBerries(s: ExpectSettings): PokemonType[] {
  if (s.fieldIndex < 0) return [];
  return favoriteSelectable(s.fieldIndex) ? s.favoriteType : (getFavoriteBerries(s.fieldIndex) as PokemonType[]);
}

/**
 * そのタイプのきのみが好物（fav）か、好物でない場合の前提。すでにそうなら s をそのまま返す。
 * 好きなきのみを選べないフィールドは、選べるワカクサ本島に置き換える（フィールドボーナスは s のまま）。
 */
export function withFavorite(s: ExpectSettings, type: PokemonType, fav: boolean): ExpectSettings {
  const now = favoriteBerries(s);
  if (now.includes(type) === fav) return s;
  const fill = (['normal', 'fire', 'water', 'grass'] as PokemonType[]).filter((t) => t !== type && !now.includes(t));
  const others = [...now.filter((t) => t !== type), ...fill];
  // EXは1つ目がメインきのみなので、動かさない
  const favoriteType = fav ? [...others.slice(0, 2), type] : others.slice(0, 3);
  return { ...s, fieldIndex: isExpert(s.fieldIndex) ? s.fieldIndex : 0, favoriteType };
}

export const INGREDIENT_TYPES: IngredientType[] = ['AAA', 'AAB', 'AAC', 'ABA', 'ABB', 'ABC'];

/** 性格（補正なし→上昇/下降の順） */
export const NATURE_LIST: { key: string; label: string }[] = Nature.allNatures.map((n) => {
  const up = n.upEffect;
  const down = n.downEffect;
  const short: Record<string, string> = {
    'Speed of help': 'おてスピ', 'Energy recovery': 'げんき', 'EXP gains': 'EXP',
    'Main skill chance': 'スキル', 'Ingredient finding': '食材',
  };
  const eff = n.isNeautral ? '補正なし' : `${short[up] ?? up}↑ ${short[down] ?? down}↓`;
  return { key: n.name, label: `${NATURE_JA[n.name] ?? n.name}（${eff}）` };
});

/** おやすみリボン（一緒に眠った時間） */
export const RIBBON_LABELS = ['200時間未満', '200〜500時間', '500〜1000時間', '1000〜2000時間', '2000時間以上'];

/** サブスキル（金→青→白） */
export const SUBSKILL_LIST: { key: string; label: string; color: 'gold' | 'blue' | 'white' }[] = SubSkill.allSubSkills.map((s) => ({
  key: s.name,
  label: SUBSKILL_JA[s.name] ?? s.name,
  color: s.isGold ? 'gold' : s.isBlue ? 'blue' : 'white',
}));

/** 総合エナジーに加算するスキル（エナジーに直結するもの） */
const NOT_CONVERTIBLE: string[] = [
  'Cooking Power-Up S', 'Cooking Power-Up S (Minus)', 'Cooking Assist S', 'Cooking Assist S (Bulk Up)',
  'Cooking Advance S', 'Cooking Advance S (Mystical Fire)', 'Extra Helpful S', 'Helper Boost',
  'Skillful Help S', 'Berry Zone', 'Berry Zone (Psystrike)', 'Versatile', 'Energizing Cheer S (Heal Pulse)',
];
export const isSkillConvertible = (skill: string) =>
  !isSkillStrengthZero(skill as MainSkillName) && !NOT_CONVERTIBLE.includes(skill);

/** スキル効果量の単位 */
export function skillUnit(skill: string): string {
  if (skill.startsWith('Charge Strength') || skill.startsWith('Berry Burst')) return 'エナジー';
  if (skill.startsWith('Ingredient')) return '食材';
  if (skill.startsWith('Dream Shard')) return 'かけら';
  if (skill.startsWith('Charge Energy') || skill.startsWith('Energizing Cheer') || skill.startsWith('Energy for Everyone')) return 'げんき';
  if (skill.startsWith('Cooking Power-Up')) return '鍋の容量';
  if (skill.startsWith('Tasty Chance')) return '%';
  if (skill === 'Extra Helpful S' || skill === 'Helper Boost' || skill === 'Skillful Help S') return 'おてつだい';
  return '';
}

export function pokemonInfo(key: string) {
  return pokemons.find((p) => p.name === key);
}

/** 日本語名（育成リストと共通のポケモンデータから） */
export const jaName = (key: string) => POKEMON.find((x) => x.key === key)?.name ?? key;

/** 進化回数に応じたメインスキルLvの初期値 */
export const defaultSkillLevel = (key: string) => Math.max(1, (pokemonInfo(key)?.evolutionCount ?? 0) + 1);

export function maxSkillLevel(key: string): number {
  const p = pokemonInfo(key);
  return p ? getMaxSkillLevel(p.skill) : 8;
}

export interface IngredientOut { name: string; label: string; short: string; count: number; energy: number; /** 絵文字アイコン */ icon: string }

export interface LevelResult {
  /** この時点の姿（進化後で計算するときは進化先） */
  pokemon: string;
  name: string;
  skillLabel: string;
  unit: string;
  convertible: boolean;
  level: number;
  skillLevel: number;
  helpCount: number;
  /** おてつだい時間（秒。ゲームの個体画面と同じく自分のおてボのみ反映。キャンチケONならその分も） */
  helpSeconds: number;
  /** 最大所持数 */
  carryLimit: number;
  berryCount: number;
  berryEnergy: number;
  ingredients: IngredientOut[];
  ingCount: number;
  ingEnergy: number;
  skillCount: number;
  skillValue: number;
  skillEnergy: number;
  total: number;
}

export interface IvResult {
  entry: IvEntry;
  ok: boolean;
  error?: string;
  name: string;
  type: PokemonType | null;
  specialty: string;
  skill: string;
  skillLabel: string;
  skillConvertible: boolean;
  unit: string;
  current: LevelResult | null;
  target: LevelResult | null;
}

const SPECIALTY_JA: Record<string, string> = { Berries: 'きのみ', Ingredients: '食材', Skills: 'スキル', All: 'オール' };

export function buildIv(e: IvEntry): PokemonIv {
  const subs = e.subSkills.map((s) => (s ? new SubSkill(s as SubSkillType) : null));
  return new PokemonIv({
    pokemonName: e.pokemon,
    level: e.currentLv,
    skillLevel: e.skillLevel,
    ingredient: (INGREDIENT_TYPES.includes(e.ingredient as IngredientType) ? e.ingredient : 'AAA') as IngredientType,
    nature: new Nature(e.nature || 'Serious'),
    ribbon: Math.max(0, Math.min(4, Math.trunc(e.ribbon ?? 0))) as 0 | 1 | 2 | 3 | 4,
    subSkills: new SubSkillList({ lv10: subs[0] ?? null, lv25: subs[1] ?? null, lv50: subs[2] ?? null, lv70: subs[3] ?? null, lv80: subs[4] ?? null }),
  });
}

/**
 * きのみバーストの仲間（nitoyon の自動編成と同じ考え方）。
 * nitoyon は好きなきのみが1つもないと仲間2のタイプが決まらず NaN になるため、
 * フィールド「指定なし」や好きなきのみ未選択のときはこちらで編成する。
 */
function berryBurstTeamFor(iv: PokemonIv, favorites: PokemonType[]) {
  if (favorites.length > 0) return undefined;
  const own = iv.pokemon.type as PokemonType;
  const other: PokemonType = own === 'psychic' ? 'electric' : 'psychic';
  const members = [
    { type: own, level: iv.level },
    { type: other, level: iv.level },
    { type: 'steel' as PokemonType, level: iv.level },
    { type: other, level: iv.level },
  ];
  return { auto: false, species: members.filter((m) => m.type === own).length, members };
}

/** いいキャンプチケットの倍率（おてつだいの速さ・最大所持数） */
const CAMP_TICKET = 1.2;
/** チケット込みの最大所持数。端数は nitoyon の計算と同じく切り上げ */
export const ticketCarry = (carry: number, on: boolean | undefined) => Math.ceil(carry * (on ? CAMP_TICKET : 1));

/** 編成によって変わる前提（個体の期待値では「設定」タブの値を使う） */
export interface TeamContext {
  /** 他メンバーのおてつだいボーナス数 */
  helpBonusCount: number;
  /** チームのげんき回復ボーナス数 */
  recoveryBonusCount: number;
  /** げんき回復の1日の回数と、1回の回復量 */
  e4eCount: number;
  e4eEnergy: number;
  /** 実際の仲間。きのみバースト・おてつだいブーストのように、仲間のタイプやLvで変わるスキルに使う */
  mates?: PokemonIv[];
}

/** 同じタイプの、異なるポケモンの数（自分を含む） */
const sameTypeSpecies = (iv: PokemonIv, mates: PokemonIv[]) =>
  new Set([iv, ...mates].filter((m) => m.pokemon.type === iv.pokemon.type).map((m) => m.pokemonName)).size;

/** 実際の仲間から決まる計算条件 */
function matesParam(iv: PokemonIv, mates: PokemonIv[]) {
  const species = sameTypeSpecies(iv, mates);
  const names = [iv, ...mates].map((m) => m.pokemonName);
  return {
    berryBurstTeam: { auto: false, species, members: mates.map((m) => ({ type: m.pokemon.type as PokemonType, level: m.level })) },
    helperBoostSpecies: species,
    latiTwins: names.includes('Latios') && names.includes('Latias'),
  };
}

/** nitoyon の計算条件。ctx を渡すと、その編成の中にいるときの条件になる */
export function strengthParam(iv: PokemonIv, s: ExpectSettings, ctx?: TeamContext) {
  const sleepScore = Math.max(0, Math.min(100, (s.sleepHours / 8.5) * 100));
  const favorites = favoriteBerries(s).filter(Boolean);
  const team = berryBurstTeamFor(iv, favorites);
  return createStrengthParameter({
    ...(ctx?.mates ? matesParam(iv, ctx.mates) : team ? { berryBurstTeam: team } : {}),
    period: 24,
    fieldIndex: s.fieldIndex,
    fieldBonus: s.fieldBonus,
    favoriteType: favorites,
    expertEffect: s.expertEffect,
    helpBonusCount: Math.max(0, Math.min(4, ctx?.helpBonusCount ?? s.helpBonusCount)) as 0 | 1 | 2 | 3 | 4,
    // チームからのげんき回復（げんきオール等）。0 なら睡眠回復のみ
    e4eCount: Math.max(0, Math.min(10, Math.round(ctx?.e4eCount ?? s.e4eCount ?? 0))),
    e4eEnergy: ctx?.e4eEnergy ?? s.e4eEnergy ?? 18,
    recoveryBonusCount: Math.max(0, Math.min(4, ctx?.recoveryBonusCount ?? 0)) as 0 | 1 | 2 | 3 | 4,
    sleepScore,
    isGoodCampTicketSet: !!s.campTicket,
    ...(s.event ? { event: 'custom', customEventBonus: { target: s.event.target, effects: fillBonusEffects(s.event.effects) } } : {}),
    tapFrequencyAwake: s.tapMinutes > 0 ? s.tapMinutes : 180,
    tapFrequencyAsleep: NoTap,
    // 料理換算: OFF なら食材そのもののエナジーのみ
    ...(s.useRecipe
      ? {
          recipeBonus: s.recipeBonus,
          recipeLevel: Math.max(1, Math.min(70, Math.round(s.recipeLevel))),
          recipeUsage: { help: s.recipeUsage, draw: s.recipeUsage, plus: s.recipeUsage, magnet: 0 },
        }
      : { recipeBonus: 0, recipeUsage: { help: 0, draw: 0, plus: 0, magnet: 0 } }),
    // 自分のおてつだいボーナスが他メンバーに与える分は含めない（個体単体）
    addHelpingBonusEffect: false,
    level: 0,
  });
}

/** nitoyon の計算結果そのもの */
export const strengthOf = (iv: PokemonIv, s: ExpectSettings, ctx?: TeamContext) =>
  new PokemonStrength(iv, strengthParam(iv, s, ctx)).calculate();

/** イベントやEXのスキルLvアップを足した、実際のメインスキルLv */
export const skillLevelOf = (iv: PokemonIv, s: ExpectSettings) => new PokemonStrength(iv, strengthParam(iv, s)).getSkillLevel();

export function calcLevel(iv: PokemonIv, s: ExpectSettings): LevelResult {
  const r = strengthOf(iv, s);
  const skill = iv.pokemon.skill;
  const convertible = isSkillConvertible(skill);
  const skillEnergy = convertible ? r.skillStrength + r.skillStrength2 : 0;
  const ingredients = r.ingredients.map((x) => ({ name: x.name, label: INGREDIENT_JA[x.name] ?? x.name, short: INGREDIENT_SHORT[x.name] ?? x.name, icon: INGREDIENT_EMOJI[x.name] ?? '', count: x.count, energy: x.strength }));
  return {
    pokemon: iv.pokemonName,
    name: jaName(iv.pokemonName),
    skillLabel: SKILL_JA[skill] ?? skill,
    unit: skillUnit(skill),
    convertible,
    level: iv.level,
    skillLevel: iv.skillLevel,
    helpCount: r.total.all,
    helpSeconds: Math.floor(iv.frequencyWithHelpingBonus(iv.hasHelpingBonusInActiveSubSkills ? 1 : 0) / (s.campTicket ? CAMP_TICKET : 1)),
    carryLimit: ticketCarry(iv.carryLimit, s.campTicket),
    berryCount: r.berryCount,
    berryEnergy: r.berryTotalStrength,
    ingredients,
    ingCount: ingredients.reduce((a, x) => a + x.count, 0),
    ingEnergy: r.ingStrength,
    skillCount: r.skillCount,
    skillValue: r.skillValue,
    skillEnergy,
    total: r.berryTotalStrength + r.ingStrength + skillEnergy,
  };
}

/** 目標Lv（進化させるなら進化後）の姿 */
export function targetIv(e: IvEntry, iv: PokemonIv = buildIv(e)): PokemonIv {
  const tIv = e.targetLv === e.currentLv ? iv : iv.changeLevel(e.targetLv);
  // 進化後で計算（スキルLvは進化回数ぶん上がる。nitoyon の clone が処理）
  const evo = e.evolveTo && e.evolveTo !== e.pokemon && pokemonInfo(e.evolveTo) ? e.evolveTo : null;
  const grown = evo ? tIv.clone({ pokemonName: evo }) : tIv;
  return e.skillMax ? grown.clone({ skillLevel: maxSkillLevel(grown.pokemonName) }) : grown;
}

export function computeIv(e: IvEntry, s: ExpectSettings): IvResult {
  const p = pokemonInfo(e.pokemon);
  const base = {
    entry: e,
    name: jaName(e.pokemon),
    type: (p?.type ?? null) as PokemonType | null,
    specialty: p ? SPECIALTY_JA[p.specialty] ?? p.specialty : '',
    skill: p?.skill ?? '',
    skillLabel: p ? SKILL_JA[p.skill] ?? p.skill : '',
    skillConvertible: p ? isSkillConvertible(p.skill) : false,
    unit: p ? skillUnit(p.skill) : '',
  };
  if (!p) return { ...base, ok: false, error: 'このポケモンの期待値データがありません', current: null, target: null };
  try {
    const iv = buildIv(e);
    const current = calcLevel(iv, s);
    const tIv = targetIv(e, iv);
    const target = tIv === iv ? current : calcLevel(tIv, s);
    return { ...base, ok: true, current, target };
  } catch (err) {
    return { ...base, ok: false, error: String((err as Error)?.message ?? err), current: null, target: null };
  }
}

export interface SlotGain { sub: string; total: number; totalPct: number; skillCount: number; skillLevel: number }

/** 目標Lvで最後（5枠目）のサブスキルが開いているとき、それが無い場合と比べた伸び。開いていない・未入力なら null */
export function lastSlotGain(e: IvEntry, s: ExpectSettings): SlotGain | null {
  const i = SUBSKILL_LEVELS.length - 1;
  const sub = e.subSkills[i];
  if (!sub || e.targetLv < SUBSKILL_LEVELS[i]) return null;
  const on = computeIv(e, s).target;
  const off = computeIv({ ...e, subSkills: e.subSkills.map((x, k) => (k === i ? null : x)) }, s).target;
  if (!on || !off) return null;
  const total = on.total - off.total;
  return { sub, total, totalPct: off.total > 0 ? (total / off.total) * 100 : 0, skillCount: on.skillCount - off.skillCount, skillLevel: on.skillLevel - off.skillLevel };
}

export function sortValue(r: IvResult, s: ExpectSettings): number {
  const lv = s.sortLevel === 'current' ? r.current : r.target;
  if (!lv) return -1;
  switch (s.sortBy) {
    case 'berry': return lv.berryEnergy;
    case 'ing': return lv.ingEnergy;
    case 'skill': return lv.skillCount;
    default: return lv.total;
  }
}
