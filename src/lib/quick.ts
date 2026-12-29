// 同じポケモンの「性格・サブスキル・食材構成だけが違う個体」を、何千匹もまとめて計算する。
// 式は nitoyon の PokemonStrength / HelpCount と同じ。1匹ずつ計算すると同じ途中計算を何度も繰り返すので、
// 値の種類が少ないもの（おてつだい時間・げんき・食材確率・所持数など）を覚えて使い回す。
// calcLevel と同じ値になることは quick.test.ts で確かめている。
import type { ExpectSettings } from '../model';
import type { IngredientName } from '../vendor/nitoyon/data/pokemons';
import { getBerryStrength } from '../vendor/nitoyon/util/Berry';
import Energy, { AlwaysTap, type EfficiencyEvent } from '../vendor/nitoyon/util/Energy';
import { isExpertField } from '../vendor/nitoyon/data/fields';
import { calculateHelpCountPerTap } from '../vendor/nitoyon/util/HelpCount';
import { bonusEffectToInventoryBonus } from '../vendor/nitoyon/util/InventoryBonus';
import Nature from '../vendor/nitoyon/util/Nature';
import type PokemonIv from '../vendor/nitoyon/util/PokemonIv';
import type { IngredientType } from '../vendor/nitoyon/util/PokemonIv';
import { ingredientStrength } from '../vendor/nitoyon/util/PokemonRp';
import PokemonStrength, { getRecipeUsageRate } from '../vendor/nitoyon/util/PokemonStrength';
import SubSkill, { type SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import SubSkillList from '../vendor/nitoyon/util/SubSkillList';
import { INGREDIENT_TYPES, SUBSKILL_LEVELS, isSkillConvertible, strengthParam, ticketCarry } from './expect';

export interface Build { nature: string; subSkills: SubSkillType[]; ingredient: IngredientType }

/** 有効なサブスキルの枠数 */
export const activeSlots = (level: number) => SUBSKILL_LEVELS.filter((lv) => lv <= level).length;

const subList = (names: SubSkillType[]) => {
  const s = names.map((n) => new SubSkill(n));
  return new SubSkillList({ lv10: s[0] ?? null, lv25: s[1] ?? null, lv50: s[2] ?? null, lv70: s[3] ?? null, lv80: s[4] ?? null });
};
const skillUps = (iv: PokemonIv) => iv.activeSubSkills.reduce((n, s) => n + s.skillLevelUp, 0);

/** サブスキルのスキルLvアップを除いた、種などで上げたぶんまでのスキルLv */
export const baseSkillLevel = (iv: PokemonIv) => Math.max(1, iv.skillLevel - skillUps(iv));

/** 同じポケモン・同じLv・同じリボン・同じだけスキルの種を使った別個体 */
export function variant(iv: PokemonIv, b: Build): PokemonIv {
  const v = iv.clone({ nature: new Nature(b.nature), subSkills: subList(b.subSkills), ingredient: b.ingredient });
  return v.clone({ skillLevel: baseSkillLevel(iv) + skillUps(v) });
}

// ---------------------------------------------------------------- サブスキル・性格を、計算に効く数だけにする

/** 有効なサブスキルの合計 */
interface SubSum { speed: number; bonus: number; finder: number; trigger: number; up: number; bag: number; berry: number; energy: number }
const SUB_SUM = new Map<string, SubSum>(SubSkill.allSubSkills.map((s) => [s.name, {
  speed: s.helpingSpeed, bonus: s.name === 'Helping Bonus' ? 1 : 0, finder: s.ingredientFinder, trigger: s.skillTrigger,
  up: s.skillLevelUp, bag: s.inventory, berry: s.isBFS ? 1 : 0, energy: s.name === 'Energy Recovery Bonus' ? 1 : 0,
}]));
/** 比べる相手の個体は何度も使うので、枠数ごとに覚えておく */
const sums = new WeakMap<SubSkillType[], SubSum[]>();
function sumOf(names: SubSkillType[], slots: number): SubSum {
  let bySlots = sums.get(names);
  if (!bySlots) sums.set(names, (bySlots = []));
  return (bySlots[slots] ??= names.slice(0, slots).reduce<SubSum>((a, n) => {
    const b = SUB_SUM.get(n)!;
    return {
      speed: a.speed + b.speed, bonus: a.bonus + b.bonus, finder: a.finder + b.finder, trigger: a.trigger + b.trigger,
      up: a.up + b.up, bag: a.bag + b.bag, berry: a.berry + b.berry, energy: a.energy + b.energy,
    };
  }, { speed: 0, bonus: 0, finder: 0, trigger: 0, up: 0, bag: 0, berry: 0, energy: 0 }));
}
/** 補正の向き。0: なし / 1: 上がる / 2: 下がる */
const dir = (up: boolean, down: boolean) => (up ? 1 : down ? 2 : 0);

/** サブスキルが重ならなければ、どの合計もこれより小さい（おてスピ・食材・スキルは S+M、所持数は S+M+L） */
const SUM = 4;
const BAG = 7;

// ---------------------------------------------------------------- 持ち物の埋まり方

/** 1回のおてつだいで増える持ち物。先頭はきのみ */
interface Usage { count: number; kind: number }

/** 所持数ごとの、n回おてつだいした後の期待値（n は添え字） */
interface Bag {
  /** n回目までにいっぱいになっている確率 */
  full: number[];
  /** いっぱいになった後のおてつだいの回数 */
  sneaky: number[];
  /** 食材の種類ごとの数 */
  ings: number[][];
}

/** HelpCountSimulation と同じ計算。持ち物の数ごとの確率は、所持数が違っても共通なので1回だけ進める */
class BagSim {
  private states: number[][];
  private bags = new Map<number, Bag>();
  private usages: Usage[];
  private kinds: number;
  private ps: number[];
  private maxCarry: number;
  /** 1回で増える最大の数 */
  private widest: number;

  constructor(usages: Usage[], kinds: number, ingRate: number, maxCarry: number) {
    this.usages = usages;
    this.kinds = kinds;
    this.maxCarry = maxCarry;
    this.widest = Math.max(...usages.map((u) => u.count));
    const each = ingRate / (usages.length - 1);
    this.ps = usages.map((_, i) => (i > 0 ? each : ingRate > 0 ? 1 - ingRate : 0));
    this.states = [new Array<number>(maxCarry).fill(0)];
    this.states[0][0] = 1;
  }

  /** i 回おてつだいした後の、持ち物が used 個である確率（いっぱいになる前） */
  private state(i: number): number[] {
    while (this.states.length <= i) {
      const prev = this.states[this.states.length - 1];
      const next = new Array<number>(this.maxCarry).fill(0);
      const top = Math.min(this.maxCarry, (this.states.length - 1) * this.widest + 1); // ここまでしか入っていない
      for (let u = 0; u < this.usages.length; u++) {
        const { count } = this.usages[u];
        const p = this.ps[u];
        for (let used = Math.min(top, this.maxCarry - count) - 1; used >= 0; used--) next[used + count] += prev[used] * p;
      }
      this.states.push(next);
    }
    return this.states[i];
  }

  /** 所持数が carry のときの、n 回目までの結果 */
  bag(carry: number, n: number): Bag {
    let b = this.bags.get(carry);
    if (!b) {
      b = { full: [0], sneaky: [0], ings: Array.from({ length: this.kinds }, () => [0]) };
      this.bags.set(carry, b);
    }
    for (let i = b.full.length; i <= n; i++) {
      const state = this.state(i - 1);
      const room = 1 - b.full[i - 1]; // まだ入る確率
      let full = 0;
      for (const ing of b.ings) ing.push(ing[i - 1]);
      for (let u = 0; u < this.usages.length; u++) {
        const { count, kind } = this.usages[u];
        const p = this.ps[u];
        // あふれるのは、残りが count 以下のときだけ
        let hit = 0;
        let over = 0;
        for (let used = Math.max(0, carry - count); used < carry; used++) {
          hit += state[used];
          over += state[used] * (count - (carry - used));
        }
        full += hit * p;
        if (kind >= 0) b.ings[kind][i] += (room * count - over) * p;
      }
      b.sneaky.push(b.sneaky[i - 1] + b.full[i - 1]);
      b.full.push(b.full[i - 1] + full);
    }
    return b;
  }
}

// ---------------------------------------------------------------- まとめて計算

/** calcLevel の結果のうち、比べるのに使う値 */
export interface QuickResult { total: number; berryEnergy: number; skillCount: number; /** 総合に足すスキルのエナジー */ skillEnergy: number; /** スキルの効果量の合計（LevelResult と同じ） */ skillValue: number; /** 食材の名前と、その数 */ names: IngredientName[]; counts: number[] }

interface Skill { energy: (count: number) => number; value: (count: number) => number }
interface Comp { usages: Usage[]; names: IngredientName[]; berryCount: number; sims: Map<number, BagSim> }

/** iv と同じポケモン・Lv・リボンの別個体を計算する関数を作る */
export function quickCalc(iv: PokemonIv, s: ExpectSettings): (b: Build) => QuickResult {
  const param = strengthParam(iv, s);
  const own = new PokemonStrength(iv, param);
  const bonus = own.bonusEffects;
  // イベントの持ち物やタップし続ける設定は、この画面では使わない
  if (bonus.eventItemType !== 'none' || param.tapFrequencyAwake === AlwaysTap) throw new Error('quickCalc: 対応していない設定です');
  const bagBonus = bonusEffectToInventoryBonus(bonus);
  const { type } = iv.pokemon;
  const slots = activeSlots(iv.level);
  const skillLv = baseSkillLevel(iv);
  const convertible = isSkillConvertible(iv.pokemon.skill);
  const isSkill = iv.isSkillSpecialty;

  const expert = isExpertField(param.fieldIndex);
  const mainBerry = expert && param.favoriteType[0] === type;
  const nonFavorite = expert && !param.favoriteType.includes(type);

  const sleepSeconds = Math.min((param.sleepScore * 510 * 60) / 100, 1440 * 60);
  const awakeSeconds = 1440 * 60 - sleepSeconds;

  const berryStrength = getBerryStrength(type, iv.level, param.fieldBonus, own.berryStrengthBonus, false, type === 'psychic' ? param.berryZone.psychic : 0);
  const ingRateStrength = getRecipeUsageRate(param, param.recipeUsage.help) * (1 + param.fieldBonus / 100) * bonus.dish;
  const carryOf = (v: PokemonIv) => ticketCarry((v.carryLimit + bonus.carryLimitAdd) * (bonus.carryLimitMul ?? 1), s.campTicket);
  const plain = variant(iv, { nature: 'Serious', subSkills: [], ingredient: iv.ingredient });
  const maxCarry = ticketCarry((plain.carryLimit + 6 * (BAG - 1) + bonus.carryLimitAdd) * (bonus.carryLimitMul ?? 1), s.campTicket);

  const natures = new Map<string, { speed: number; energy: number; ing: number; skill: number }>();
  const freqs: number[] = [];
  const energies: EfficiencyEvent[][] = [];
  const helps: number[][] = [];
  const ingRates: number[] = [];
  const carries: number[] = [];
  /** スキルが n 回続けて出ない確率（スキル確率ごと） */
  const misses: { rate: number; pow: number[] }[] = [];
  const comps = new Map<string, Comp>();
  const skills: Skill[] = [];

  /** スキルLvごとの、発動回数→エナジー・効果量。げんきチャージの効果は、性格のげんき補正でも変わる */
  const skillOf = (v: PokemonIv): Skill => {
    const st = new PokemonStrength(v, param);
    const at = (count: number) => st.getSkillValueAndStrength(count, param, bonus, 0);
    // ほとんどのスキルは回数に比例する（ばけのかわは違う）
    const line = (f: (count: number) => number) => {
      const one = f(1);
      return [0.5, 3, 7].every((n) => Math.abs(f(n) - one * n) <= Math.abs(one * n) * 1e-12) ? (count: number) => one * count : (count: number) => (count > 0 ? f(count) : 0);
    };
    return {
      energy: convertible ? line((n) => { const r = at(n); return r.skillStrength + r.skillStrength2; }) : () => 0,
      value: line((n) => at(n).skillValue),
    };
  };

  return (b) => {
    let v: PokemonIv | null = null;
    // ミュウのスキル確率など、PokemonStrength が置き換えた後の個体
    const real = () => (v ??= new PokemonStrength(variant(iv, b), param).pokemonIv);

    let nature = natures.get(b.nature);
    if (!nature) {
      const n = real().nature; // ストリンダーは姿によって性格が変わる
      nature = {
        speed: dir(n.isSpeedOfHelpUp, n.isSpeedOfHelpDown), energy: dir(n.isEnergyRecoveryUp, n.isEnergyRecoveryDown),
        ing: dir(n.isIngredientFindingUp, n.isIngredientFindingDown), skill: dir(n.isMainSkillChanceUp, n.isMainSkillChanceDown),
      };
      natures.set(b.nature, nature);
    }
    const sum = sumOf(b.subSkills, slots);

    // ---- おてつだいの回数（タップごと。最後が睡眠中）
    const energyKey = nature.energy * 2 + sum.energy;
    const freqKey = (nature.speed * SUM + sum.speed) * 2 + sum.bonus;
    const helpKey = freqKey * 6 + energyKey;
    const freq = (freqs[freqKey] ??= real().getBaseFrequency(param.helpBonusCount + sum.bonus, param.isGoodCampTicketSet, mainBerry, nonFavorite, param.fieldIndex));
    const taps = (helps[helpKey] ??= (() => {
      if (freq <= 0) return [];
      const eff = (energies[energyKey] ??= new Energy(real()).calculate(param, bonus).efficiencies);
      return [
        ...calculateHelpCountPerTap(eff, 0, freq, param.tapFrequencyAwake * 60, awakeSeconds),
        ...(sleepSeconds > 0 ? calculateHelpCountPerTap(eff, awakeSeconds, freq, sleepSeconds, sleepSeconds) : []),
      ];
    })());

    // ---- 持ち物
    const compKey = b.ingredient + sum.berry;
    let comp = comps.get(compKey);
    if (!comp) {
      const detail = real().getBagUsagePerHelpDetail(bagBonus);
      const names: IngredientName[] = [];
      for (const d of detail) if (d.name !== 'berry') names[d.ingKindIndex] = d.name;
      comp = { usages: detail.map((d) => ({ count: d.count, kind: d.ingKindIndex })), names, berryCount: real().berryCount, sims: new Map() };
      comps.set(compKey, comp);
    }
    const ingKey = nature.ing * SUM + sum.finder;
    const ingRate = (ingRates[ingKey] ??= real().ingredientRate);
    let sim = comp.sims.get(ingKey);
    if (!sim) comp.sims.set(ingKey, (sim = new BagSim(comp.usages, comp.names.length, ingRate, maxCarry)));
    const carry = (carries[sum.bag] ??= carryOf(real()));

    // ---- スキル確率
    const missKey = nature.skill * SUM + sum.trigger;
    const miss = (misses[missKey] ??= (() => {
      const rate = real().calculateSkillRateWithPityProc(real().skillRate * bonus.skillTrigger);
      return { rate, pow: [1] };
    })());
    const { rate, pow } = miss;

    let normal = 0, sneaky = 0, skillCount = 0;
    const counts = new Array<number>(comp.names.length).fill(0);
    for (const helpCount of taps) {
      const lo = Math.floor(helpCount);
      const frac = helpCount - lo;
      const hi = frac > 0 ? lo + 1 : lo;
      const bag = sim.bag(carry, hi);
      while (pow.length <= hi) pow.push((1 - rate) ** pow.length);
      const snack = bag.sneaky[lo] + (bag.sneaky[hi] - bag.sneaky[lo]) * frac;
      sneaky += snack;
      normal += helpCount - snack;
      for (let k = 0; k < counts.length; k++) counts[k] += bag.ings[k][lo] + (bag.ings[k][hi] - bag.ings[k][lo]) * frac;
      const a = triggers(bag.full, pow, rate, lo, isSkill);
      skillCount += frac > 0 ? a + (triggers(bag.full, pow, rate, hi, isSkill) - a) * frac : a;
    }

    const berryRate = ingRate > 0 ? 1 - ingRate : 0;
    const berryEnergy = berryStrength * (comp.berryCount + bonus.berry) * normal * berryRate + berryStrength * comp.berryCount * sneaky;
    let ingEnergy = 0;
    for (let k = 0; k < counts.length; k++) ingEnergy += counts[k] * ingredientStrength[comp.names[k]] * ingRateStrength;
    const skill = (skills[(skillLv + sum.up) * 3 + nature.energy] ??= skillOf(real()));
    const skillEnergy = skill.energy(skillCount);
    return { total: berryEnergy + ingEnergy + skillEnergy, berryEnergy, skillCount, skillEnergy, skillValue: skill.value(skillCount), names: comp.names, counts };
  };
}

/** n 回おてつだいした後に取り出せるスキルの回数。スキル得意は2回まで、ほかは1回までたまる */
function triggers(full: number[], pow: number[], p: number, n: number, isSkill: boolean): number {
  if (n <= 0) return 0;
  const at = (k: number) => {
    if (!isSkill) return 1 - pow[k];
    const once = k * p * pow[k - 1];
    return once + 2 * (1 - pow[k] - once);
  };
  let sum = (1 - full[n - 1]) * at(n);
  // k 回目でいっぱいになると、その後は抽選されない
  for (let k = n - 1; k > 0 && full[k] > 0; k--) sum += (full[k] - full[k - 1]) * at(k);
  return sum;
}

export const compositions = (iv: PokemonIv) => INGREDIENT_TYPES.filter((t) => iv.pokemon.ing3 || !t.includes('C'));
