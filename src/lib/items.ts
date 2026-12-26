// サブスキルのたね・まっしろミントを使う価値の助言。
// 使った後の姿を同じポケモンのランダムな個体と比べ、厳選と同じ基準（続行・妥協・終了）で決める。
//
// ゲームの仕様:
// - たね: 開放済みで、上のランクがあるサブスキルから1つがランダムで上がる。上のランクを（未開放の枠も含めて）
//   すでに持っているものは対象外。
// - ミント: 性格の補正（EXPも含む）が上下とも消える。元には戻せない。
import { expNatureOf, newEntry, type ExpectSettings, type IvEntry, type Nature, type SelectSettings } from '../model';
import { POKEMON } from '../data/pokemon';
import NatureData from '../vendor/nitoyon/util/Nature';
import { MAX_LEVEL, calcCandy } from './calc';
import { SUBSKILL_LEVELS, calcLevel, maxSkillLevel, targetIv, type LevelResult } from './expect';
import { evaluate, withRecipe, type Evaluation, type Grade, type HeavyResult } from './select';

const NEXT_RANK: Record<string, string> = {
  'Helping Speed S': 'Helping Speed M',
  'Ingredient Finder S': 'Ingredient Finder M',
  'Skill Trigger S': 'Skill Trigger M',
  'Skill Level Up S': 'Skill Level Up M',
  'Inventory Up S': 'Inventory Up M',
  'Inventory Up M': 'Inventory Up L',
};
const NEUTRAL = 'Serious';

/** 役割か総合がこの%以上伸びなければ、貴重な道具を使うほどではない */
export const MIN_GAIN = 5;
/** ミントで役割の数がこの%より減るなら、今の性格のほうが役割に合っている */
const ROLE_LOSS = -1;

/** ミントで総合がこの%より減るなら、アメの節約のためだけには使わない */
const TOTAL_LOSS = -1;
/** EXP↓を消して減るアメ（通常アメ）がこれ以上なら、能力が伸びなくても使う候補にする */
export const MIN_CANDY_SAVED = 400;

/** 使った後の評価。best: 終了になる / fair: 妥協になる / poor: 伸びが小さい、または続行のまま */
export type Fit = 'best' | 'fair' | 'poor';

export interface Change {
  /** 役割（主な食材・きのみ・スキル）の伸び(%) */
  role: number;
  /** 総合力の伸び(%) */
  total: number;
  before: Grade;
  after: Grade;
  fit: Fit;
}

/** 1日に集まる食材の数。使う前→使った後 */
export interface IngChange { name: string; label: string; icon: string; before: number; after: number }

export interface SeedOption extends Change {
  slot: number; openLv: number; from: string; to: string;
  /** 食材とくいの子だけ。それ以外は空 */
  ings: IngChange[];
}

export type SeedAdvice = {
  /** use: 使う価値あり / maybe: 条件つき / wait: 本命が開くまで待つ / hold: 温存 / none: 上げられるものがない */
  verdict: 'use' | 'maybe' | 'wait' | 'hold' | 'none';
  /** 今使うと、この中から1つがランダムで上がる */
  now: SeedOption[];
  /** まだ開いていないが、見ているLvまでに開いて候補に加わるもの */
  later: SeedOption[];
  /** 計算したLv（目標Lv） */
  lv: number;
};

export interface Saved { candy: number; shards: number; /** 計算したLv（目標Lv。上限より上は上限まで） */ to: number }

export type MintAdvice =
  | { verdict: 'none' }
  | ({ verdict: 'use' | 'maybe' | 'hold'; /** 今の性格のほうが役割に合っている */ suits: boolean; exp: Nature; /** 育てる前に使ったとき、目標Lvまでに減るアメとかけら（通常アメ。EXP↑なら増えるので負） */ saved: Saved; /** 能力は伸びないが、アメが大きく減るので候補 */ forCandy: boolean } & Change);

/** たねで上がるサブスキルの枠 */
export function seedSlots(subSkills: (string | null)[]): { slot: number; from: string; to: string }[] {
  return subSkills.flatMap((from, slot) => {
    const to = from ? NEXT_RANK[from] : undefined;
    return from && to && !subSkills.includes(to) ? [{ slot, from, to }] : [];
  });
}

/** たねを使った後の個体。開放済みのスキルLvアップSなら、今のスキルLvも1上がる */
export function applySeed(e: IvEntry, slot: number, to: string): IvEntry {
  const opened = SUBSKILL_LEVELS[slot] <= e.currentLv;
  return {
    ...e,
    subSkills: e.subSkills.map((x, i) => (i === slot ? to : x)),
    skillLevel: to === 'Skill Level Up M' && opened ? Math.min(maxSkillLevel(e.pokemon), e.skillLevel + 1) : e.skillLevel,
  };
}

const pct = (after: number, before: number) => (before > 0 ? (after / before - 1) * 100 : 0);

function roleGain(before: Evaluation, after: LevelResult): number {
  const b = before.result;
  if (before.specialty === 'berry') return pct(after.berryEnergy, b.berryEnergy);
  // 回数だけでなく1回の効果も含める（スキルLvアップは回数を変えない）
  if (before.specialty === 'skill') return b.skillValue > 0 ? pct(after.skillValue, b.skillValue) : pct(after.skillCount, b.skillCount);
  const count = (r: LevelResult) => r.ingredients.find((x) => x.name === before.main?.name)?.count ?? 0;
  return pct(count(after), count(b));
}

function compare(before: Evaluation, e: IvEntry, h: HeavyResult, s: ExpectSettings, sel: SelectSettings): Change & { result: LevelResult } {
  const result = calcLevel(targetIv(e), withRecipe(s));
  const ev = evaluate(e, { ...h, result }, sel);
  const role = roleGain(before, result);
  const total = pct(result.total, before.result.total);
  const enough = Math.max(role, total) >= MIN_GAIN;
  return {
    result, role, total, before: before.grade, after: ev.grade,
    fit: !enough || ev.grade === 'go' ? 'poor' : ev.grade === 'stop' ? 'best' : 'fair',
  };
}

/** h は e と s で計算したもの（heavySteps の結果） */
export function adviseItems(e: IvEntry, h: HeavyResult, s: ExpectSettings, sel: SelectSettings): { seed: SeedAdvice; mint: MintAdvice } {
  const before = evaluate(e, h, sel);
  return { seed: adviseSeed(e, before, h, s, sel), mint: adviseMint(e, before, h, s, sel) };
}

/** ミントだけの助言（一覧用） */
export const adviseMintOnly = (e: IvEntry, h: HeavyResult, s: ExpectSettings, sel: SelectSettings): MintAdvice =>
  adviseMint(e, evaluate(e, h, sel), h, s, sel);

/** たねだけの助言（一覧用） */
export const adviseSeedOnly = (e: IvEntry, h: HeavyResult, s: ExpectSettings, sel: SelectSettings): SeedAdvice =>
  adviseSeed(e, evaluate(e, h, sel), h, s, sel);

export const isSeedCandidate = (a: SeedAdvice) => a.verdict === 'use' || a.verdict === 'maybe';

/** まだ待つ子が、たねを使えるようになるLv（本命が開くLv） */
export const seedWaitLv = (a: SeedAdvice): number | null =>
  (a.verdict === 'wait' ? a.later.find((o) => o.fit !== 'poor')?.openLv ?? null : null);

/** たねを使ったときの、見込みの伸び(%)。まだ待つ子は本命が開いたとき。どれが上がるかはランダムなので、はずれも入れて平均する */
export function seedGain(a: SeedAdvice): number {
  const lv = seedWaitLv(a);
  const pool = lv === null ? a.now : [...a.now, ...a.later.filter((o) => o.openLv <= lv)];
  return pool.length > 0 ? pool.reduce((t, o) => t + (o.fit === 'poor' ? 0 : Math.max(o.role, o.total)), 0) / pool.length : 0;
}

/** 候補の並び: 使う価値あり→候補。同じなら見込みの伸びが大きい順 */
export const compareSeed = (a: SeedAdvice, b: SeedAdvice) =>
  Number(a.verdict !== 'use') - Number(b.verdict !== 'use') || seedGain(b) - seedGain(a);

export type MintCandidate = Exclude<MintAdvice, { verdict: 'none' }>;
export const isMintCandidate = (m: MintAdvice): m is MintCandidate => m.verdict === 'use' || m.verdict === 'maybe';

/** 候補の並び: 使う価値あり→能力が伸びる候補（伸びの大きい順）→アメの節約になる候補（減るアメの多い順） */
export function compareMint(a: MintCandidate, b: MintCandidate): number {
  const group = (m: MintCandidate) => (m.verdict === 'use' ? 0 : m.forCandy ? 2 : 1);
  const gain = (m: MintCandidate) => (m.forCandy ? m.saved.candy : Math.max(m.role, m.total));
  return group(a) - group(b) || gain(b) - gain(a);
}

const ingChanges = (before: LevelResult, after: LevelResult): IngChange[] =>
  before.ingredients.map(({ name, label, icon, count }) => ({ name, label, icon, before: count, after: after.ingredients.find((x) => x.name === name)?.count ?? 0 }));

function adviseSeed(e: IvEntry, before: Evaluation, h: HeavyResult, s: ExpectSettings, sel: SelectSettings): SeedAdvice {
  const options = seedSlots(e.subSkills)
    .map((o): SeedOption => {
      const { result, ...change } = compare(before, applySeed(e, o.slot, o.to), h, s, sel);
      return { ...o, openLv: SUBSKILL_LEVELS[o.slot], ...change, ings: before.specialty === 'ing' ? ingChanges(before.result, result) : [] };
    });
  const now = options.filter((o) => o.openLv <= e.currentLv);
  const later = options.filter((o) => o.openLv > e.currentLv && o.openLv <= e.targetLv);
  const good = (o: SeedOption) => o.fit !== 'poor';
  const verdict = now.length > 0 && now.every((o) => o.fit === 'best') ? 'use'
    : now.some(good) ? 'maybe'
      : later.some(good) ? 'wait'
        : now.length + later.length > 0 ? 'hold' : 'none';
  return { verdict, now, later, lv: before.result.level };
}

/** 今のLvから目標Lvまでを、性格の補正なしで育てると減るアメとかけら */
function savedByMint(e: IvEntry): Saved {
  const p = POKEMON.find((x) => x.key === e.pokemon);
  const to = Math.min(e.targetLv, MAX_LEVEL);
  const cost = (nature: Nature) => calcCandy({ ...newEntry(e.pokemon), currentLv: e.currentLv, targetLv: to, nature }, p);
  const now = cost(expNatureOf(e.nature));
  const after = cost('none');
  return { candy: now.candy - after.candy, shards: now.shards - after.shards, to };
}

function adviseMint(e: IvEntry, before: Evaluation, h: HeavyResult, s: ExpectSettings, sel: SelectSettings): MintAdvice {
  if (new NatureData(e.nature || NEUTRAL).isNeautral) return { verdict: 'none' };
  const { result: _, ...c } = compare(before, { ...e, nature: NEUTRAL }, h, s, sel);
  const suits = c.role < ROLE_LOSS;
  const saved = savedByMint(e);
  const base = { ...c, suits, exp: expNatureOf(e.nature), saved };
  if (!suits && c.fit !== 'poor') return { ...base, forCandy: false, verdict: c.fit === 'best' ? 'use' : 'maybe' };
  const forCandy = !suits && c.total >= TOTAL_LOSS && c.after !== 'go' && saved.candy >= MIN_CANDY_SAVED;
  return { ...base, forCandy, verdict: forCandy ? 'maybe' : 'hold' };
}
