// 料理タブの計算: 作りたい料理に足りない食材を、一番早く集められる5匹をボックスから探す
import type { CookPlan, ExpectSettings, IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { INGREDIENT_JA } from '../data/expectLabels';
import { getIngredientDrawIngredients, getSkillSubValue, getSkillValue } from '../vendor/nitoyon/util/MainSkill';
import type PokemonIv from '../vendor/nitoyon/util/PokemonIv';
import { buildIv, pokemonInfo, strengthOf, targetIv } from './expect';

export const PARTY_SIZE = 5;
/** 食材の種類（表示順も兼ねる） */
export const INGREDIENTS = Object.keys(INGREDIENT_JA);
const INDEX = new Map(INGREDIENTS.map((x, i) => [x, i]));

// ---------------------------------------------------------------- 必要な食材

export interface Need { ing: string; need: number; stock: number; short: number }

/** 料理の食数ぶんの合計と、手持ちを引いた不足 */
export function needsOf(plan: Pick<CookPlan, 'dishes' | 'stock'>): Need[] {
  const total: Record<string, number> = {};
  for (const { key, meals } of plan.dishes) {
    const d = DISHES.find((x) => x.key === key);
    for (const [ing, n] of Object.entries(d?.ingredients ?? {})) total[ing] = (total[ing] ?? 0) + n * meals;
  }
  return INGREDIENTS.filter((x) => total[x] > 0).map((ing) => {
    const stock = plan.stock[ing] ?? 0;
    return { ing, need: total[ing], stock, short: Math.max(0, total[ing] - stock) };
  });
}

// ---------------------------------------------------------------- 1匹

/** ある編成の中での1日あたりの値 */
interface Daily {
  /** 自分で集める食材（INGREDIENTS の順） */
  ings: Float64Array;
  /** おてつだい1回あたりの食材 */
  perHelp: Float64Array;
  skillCount: number;
}

/** げんき回復は1日3回に分けて受け取るとみなし、1回分を整数にそろえる（同じ計算を使い回すため） */
const HEALS = 3;
const MAX_HEAL = 50;

export class Member {
  readonly iv: PokemonIv;
  readonly skill: string;
  readonly helpBonus: number;
  readonly recoveryBonus: number;
  readonly entry: IvEntry;
  private readonly s: ExpectSettings;
  private readonly cache = new Map<number, Daily>();

  constructor(entry: IvEntry, s: ExpectSettings, level: CookPlan['level']) {
    this.entry = entry;
    this.s = s;
    this.iv = level === 'target' ? targetIv(entry) : buildIv(entry);
    this.skill = this.iv.pokemon.skill;
    this.helpBonus = this.iv.hasHelpingBonusInActiveSubSkills ? 1 : 0;
    this.recoveryBonus = this.iv.hasEnergyRecoveryBonusInActiveSubSkills ? 1 : 0;
  }

  /** helps: 他メンバーのおてボ数、rec: チームのげんき回復ボーナス数、heal: げんき回復1回分（1日3回） */
  daily(helps: number, rec: number, heal: number): Daily {
    const key = (heal * 5 + rec) * 5 + helps;
    let d = this.cache.get(key);
    if (!d) this.cache.set(key, d = this.calc(helps, rec, heal));
    return d;
  }

  private calc(helps: number, rec: number, heal: number): Daily {
    const r = strengthOf(this.iv, this.s, { helpBonusCount: helps, recoveryBonusCount: rec, e4eCount: heal > 0 ? HEALS : 0, e4eEnergy: heal });
    const ings = new Float64Array(INGREDIENTS.length);
    const perHelp = new Float64Array(INGREDIENTS.length);
    for (const x of r.ingredients) {
      const i = INDEX.get(x.name);
      if (i === undefined) continue;
      ings[i] += x.count;
      if (r.total.normal > 0) perHelp[i] += x.count / r.total.normal;
    }
    if (this.skill.startsWith('Ingredient Draw S')) {
      const list = getIngredientDrawIngredients(this.iv.pokemon);
      for (const name of list) ings[INDEX.get(name)!] += r.skillValue / list.length;
    } else if (this.skill.startsWith('Ingredient Magnet S') || this.skill === 'Cooking Assist S (Bulk Up)') {
      // 全種類が同じ確率で出るとみなす
      for (let i = 0; i < ings.length; i++) ings[i] += r.skillValue / ings.length;
    }
    return { ings, perHelp, skillCount: r.skillCount };
  }

  /** 自分の食材か食材セレクトで集められるか（食材ゲットでたまに出るだけのものは含めない） */
  gathers(i: number): boolean {
    return this.daily(0, 0, 0).perHelp[i] > 0
      || (this.skill.startsWith('Ingredient Draw S') && getIngredientDrawIngredients(this.iv.pokemon).some((x) => INDEX.get(x) === i));
  }

  /** スキル1回で、チームの1匹ずつが平均して回復するげんき */
  get teamHeal(): number {
    const v = getSkillValueOf(this);
    if (this.skill.startsWith('Energy for Everyone S')) return v;
    return this.skill.startsWith('Energizing Cheer S') ? v / PARTY_SIZE : 0;
  }
  /** スキル1回で自分だけが回復するげんき */
  get selfHeal(): number {
    return this.skill.startsWith('Charge Energy S') ? getSkillValueOf(this) : 0;
  }
}

const getSkillValueOf = (m: Member) => getSkillValue(m.iv.pokemon.skill, m.iv.skillLevel);

/** 計算できる個体だけを取り出す */
export function membersOf(entries: IvEntry[], s: ExpectSettings, level: CookPlan['level']): Member[] {
  return entries.flatMap((e) => {
    const p = pokemonInfo(e.pokemon);
    if (!p) return [];
    try {
      const m = new Member(e, s, level);
      m.daily(0, 0, 0);
      return [m];
    } catch {
      return [];
    }
  });
}

// ---------------------------------------------------------------- 編成

const isPlusMinus = (m: Member) => m.skill.endsWith('(Plus)') || m.skill.endsWith('(Minus)');

/** 編成の中で、1匹ずつが1日に集める食材。おてボ・げんき回復・おてつだい系スキルの影響を含む */
export function partyDaily(team: Member[]): Float64Array[] {
  const help = team.reduce((a, m) => a + m.helpBonus, 0);
  const rec = Math.min(4, team.reduce((a, m) => a + m.recoveryBonus, 0));
  let heals: number[] = team.map(() => 0);
  let days: Daily[] = [];
  const run = () => { days = team.map((m, i) => m.daily(help - m.helpBonus, rec, heals[i])); };
  run();
  if (team.some((m) => m.teamHeal > 0 || m.selfHeal > 0)) {
    // げんきが増えるとスキルの回数も増えるので、2回くり返して落ち着かせる
    for (let k = 0; k < 2; k++) {
      const all = team.reduce((a, m, i) => a + m.teamHeal * days[i].skillCount, 0);
      heals = team.map((m, i) => Math.min(MAX_HEAL, Math.round((all + m.selfHeal * days[i].skillCount) / HEALS)));
      run();
    }
  }
  // おてつだいサポートなど: 仲間のおてつだいが増える
  let extra = 0;
  team.forEach((m, i) => {
    if (m.skill === 'Extra Helpful S' || m.skill === 'Skillful Help S') extra += (getSkillValueOf(m) * days[i].skillCount) / PARTY_SIZE;
    if (m.skill === 'Helper Boost') {
      const species = new Set(team.filter((o) => o.iv.pokemon.type === m.iv.pokemon.type).map((o) => o.iv.pokemon.id)).size;
      extra += getSkillValue('Helper Boost', m.iv.skillLevel, species) * days[i].skillCount;
    }
  });
  return team.map((m, i) => {
    const plus = m.skill === 'Ingredient Magnet S (Plus)' && team.some((o) => o !== m && isPlusMinus(o));
    if (!plus && extra === 0) return days[i].ings;
    const out = days[i].ings.map((x, k) => x + days[i].perHelp[k] * extra);
    if (plus) {
      const first = m.iv.pokemon.ing1.name;
      out[INDEX.get(first)!] += getSkillSubValue(m.iv.pokemon.skill, m.iv.skillLevel, first) * days[i].skillCount;
    }
    return out;
  });
}

export interface PartyRow extends Need {
  /** 1日に集まる数 */
  perDay: number;
  /** 不足がなくなるまでの日数。集まらないなら Infinity */
  days: number;
  /** 集める子がいない（食材ゲットでたまに出る分しか期待できない） */
  noSource: boolean;
}
export interface PartyMember {
  id: string;
  /** 不足している食材のうち、この子が1日に集める分 */
  ings: { ing: string; count: number }[];
  /** この子を外したときに代わりになる子と、そのときの日数。いなければ null */
  sub: { id: string; days: number } | null;
}
export interface Party {
  members: PartyMember[];
  rows: PartyRow[];
  /** 全部そろうまでの日数。集める子がいない食材は除く（全部がそうなら除かない） */
  days: number;
}

interface Lack { i: number; short: number }

/** 集まらない食材の種類と、集まる食材のうち一番遅いもの・平均の日数 */
function paceOf(team: Member[], needs: Lack[]) {
  const all = partyDaily(team);
  let missing = 0, worst = 0, sum = 0;
  for (const { i, short } of needs) {
    let rate = 0;
    for (const d of all) rate += d[i];
    if (rate <= 0) { missing++; continue; }
    const days = short / rate;
    sum += days;
    if (days > worst) worst = days;
  }
  return { missing, worst, mean: sum / needs.length };
}

/** 小さいほど良い。集まらない食材の種類 → 一番遅い食材の日数 → 平均の日数 の順に比べる */
export function scoreOf(team: Member[], needs: Lack[]): number {
  const p = paceOf(team, needs);
  return p.missing * 1e6 + p.worst + p.mean * 1e-3;
}

/**
 * 探す途中の目安。一番遅い食材だけを見ると、2種類以上が同時に足りないときに1匹ずつの入れ替えでは良くならず止まるため、
 * 遅い食材ほど重くした日数の合計で進む向きを決める
 */
function guideOf(team: Member[], needs: Lack[], power: number): number {
  const all = partyDaily(team);
  let sum = 0;
  for (const { i, short } of needs) {
    let rate = 0;
    for (const d of all) rate += d[i];
    sum += (short / Math.max(rate, 0.05)) ** power;
  }
  return sum ** (1 / power);
}

/** 1匹ずつ・2匹ずつの入れ替えで良くならなくなるまで直す */
function improve(start: Member[], fixed: number, pool: Member[], score: (t: Member[]) => number, pairs: boolean) {
  let team = start, best = score(start);
  for (let again = true; again;) {
    again = false;
    let next = team;
    const consider = (t: Member[]) => { const v = score(t); if (v < best - 1e-9) { best = v; next = t; } };
    const free = pool.filter((m) => !team.includes(m));
    for (let a = fixed; a < team.length; a++) for (const m of free) consider(team.map((x, k) => (k === a ? m : x)));
    if (next === team && pairs) {
      for (let a = fixed; a < team.length; a++) for (let b = a + 1; b < team.length; b++) {
        for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) {
          consider(team.map((x, k) => (k === a ? free[i] : k === b ? free[j] : x)));
        }
      }
    }
    if (next !== team) { team = next; again = true; }
  }
  return { team, score: best };
}

/** 不足が一番早くそろう5匹を探す。不足がない・候補がいないなら null */
export function findParty(members: Member[], plan: CookPlan): Party | null {
  const needs = needsOf(plan);
  const short = needs.filter((n) => n.short > 0).map((n) => ({ i: INDEX.get(n.ing)!, short: n.short }));
  if (short.length === 0) return null;
  const fixed = members.filter((m) => plan.fixed.includes(m.entry.id)).slice(0, PARTY_SIZE);
  const pool = members.filter((m) => !fixed.includes(m) && !plan.excluded.includes(m.entry.id));
  if (fixed.length + pool.length === 0) return null;
  // 集める子がいない食材を追いかけると、食材ゲット持ちばかりの編成になってしまうので、選ぶときは除く
  const sourced = short.filter(({ i }) => fixed.some((m) => m.gathers(i)) || pool.some((m) => m.gathers(i)));
  const lacking = sourced.length > 0 ? sourced : short;
  const noSource = new Set(short.filter((x) => !sourced.includes(x)).map((x) => INGREDIENTS[x.i]));
  const score = (t: Member[]) => scoreOf(t, lacking);
  const size = Math.min(PARTY_SIZE, fixed.length + pool.length);

  // 出発点: 1匹ずつ足していく編成と、食材ごとに一番集める子から始める編成
  const fill = (from: Member[], score: (t: Member[]) => number) => {
    const t = [...from];
    while (t.length < size) {
      let pick: Member | null = null, v = Infinity;
      for (const m of pool) if (!t.includes(m)) { const x = score([...t, m]); if (x < v) { v = x; pick = m; } }
      t.push(pick ?? pool.find((m) => !t.includes(m))!);
    }
    return t;
  };
  const firsts: Member[][] = [[]];
  if (fixed.length < size) {
    const top = new Set(lacking.map(({ i }) => pool.reduce((a, m) => (m.daily(0, 0, 0).ings[i] > a.daily(0, 0, 0).ings[i] ? m : a))));
    for (const m of top) firsts.push([m]);
  }
  const found = new Map<string, { team: Member[]; score: number }>();
  for (const power of [1, 3]) {
    const guide = (t: Member[]) => guideOf(t, lacking, power);
    for (const f of firsts) {
      const near = improve(fill([...fixed, ...f], guide), fixed.length, pool, guide, false).team;
      const r = improve(near, fixed.length, pool, score, false);
      found.set(r.team.map((m) => m.entry.id).sort().join(), r);
    }
  }
  const { team } = [...found.values()].sort((a, b) => a.score - b.score).slice(0, 3)
    .map((r) => improve(r.team, fixed.length, pool, score, true)).sort((a, b) => a.score - b.score)[0];

  const daily = partyDaily(team);
  const rows = needs.map((n): PartyRow => {
    const perDay = daily.reduce((a, d) => a + d[INDEX.get(n.ing)!], 0);
    return { ...n, perDay, days: n.short === 0 ? 0 : perDay > 0 ? n.short / perDay : Infinity, noSource: noSource.has(n.ing) };
  });
  const daysOf = (t: Member[]) => { const p = paceOf(t, lacking); return p.missing > 0 ? Infinity : p.worst; };
  return {
    rows,
    days: daysOf(team),
    members: team.map((m, k) => {
      let sub: PartyMember['sub'] = null, v = Infinity;
      if (k >= fixed.length) {
        for (const o of pool) if (!team.includes(o)) {
          const t = team.map((x, j) => (j === k ? o : x));
          const x = score(t);
          if (x < v) { v = x; sub = { id: o.entry.id, days: daysOf(t) }; }
        }
      }
      return {
        id: m.entry.id,
        ings: needs.filter((n) => n.short > 0).map((n) => ({ ing: n.ing, count: daily[k][INDEX.get(n.ing)!] })).filter((x) => x.count >= 0.05).sort((a, b) => b.count - a.count),
        sub,
      };
    }),
  };
}
