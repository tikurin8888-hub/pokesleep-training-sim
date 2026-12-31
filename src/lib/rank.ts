// 厳選中の個体を、同じ系統どうしで比べて順位を付ける
import type { AppData, ExpectSettings, IvEntry, SelectSettings } from '../model';
import { defaultEvolutionTarget, evolutionTargets, getPokemon } from '../data/evolution';
import SubSkill, { type SubSkillType } from '../vendor/nitoyon/util/SubSkill';
import { candyFamily } from './compute';
import { SUBSKILL_LEVELS, calcLevel, defaultSkillLevel, isSkillConvertible, maxSkillLevel, pokemonInfo, targetIv, withFavorite } from './expect';
import { NEAR, asCarrier, carrierOf, gradeRank, type Evaluation, type Grade } from './select';

/** 厳選で比べるLvの選択肢。MAX_LEVEL より上（80）は予測 */
export const RANK_LEVELS = [30, 50, 60, 70, 80];

/** 期待値データがある最終進化の姿。進化しないなら null */
export function finalForm(key: string): string | null {
  const p = getPokemon(key);
  const to = p ? defaultEvolutionTarget(p) : null;
  return to && pokemonInfo(to) ? to : null;
}

/** 最後の姿が同じ個体が2匹以上いる個体の id（名前だけでは見分けにくいもの） */
export function lookalikes(ivs: IvEntry[]): Set<string> {
  const groups = new Map<string, string[]>();
  for (const e of ivs) {
    const form = e.evolveTo || e.pokemon;
    const last = finalForm(form) ?? form;
    groups.set(last, [...(groups.get(last) ?? []), e.id]);
  }
  return new Set([...groups.values()].filter((ids) => ids.length > 1).flat());
}

const canEvolveTo = (key: string, to: string) => {
  const p = getPokemon(key);
  return !!p && evolutionTargets(p).some((t) => t.target.key === to);
};

/**
 * 素質だけを比べるための姿。Lvと進化先をそろえ、リボンと、スキルのたねで上げたぶんは除く。
 * skillMax なら、全員がたねでスキルLvを最大まで上げた姿にする。
 */
export function compareForm(e: IvEntry, lv: number, evolveTo: string | null, skillMax = false): IvEntry {
  const ups = SUBSKILL_LEVELS.reduce((n, open, i) => {
    const s = e.subSkills[i];
    return s && open <= lv ? n + new SubSkill(s as SubSkillType).skillLevelUp : n;
  }, 0);
  return {
    ...e, currentLv: lv, targetLv: lv, ribbon: 0, evolveTo, ...(skillMax ? { skillMax } : {}),
    skillLevel: Math.min(maxSkillLevel(e.pokemon), defaultSkillLevel(e.pokemon) + ups),
  };
}

export interface PickGroup {
  family: string;
  /** 厳選中の個体（登録順） */
  candidates: IvEntry[];
  /** ボックスにいる同じ系統の個体 */
  owned: IvEntry[];
  /** 比べるときの姿。candidates・owned と同じ id */
  forms: IvEntry[];
}

/** 厳選中の個体を系統ごとに分け、ボックスにいる同じ系統の個体も比較相手に入れる */
export function pickGroups(ivs: AppData['ivEntries'], lv: number, skillMax = false): PickGroup[] {
  const groups = new Map<string, PickGroup>();
  for (const e of ivs) {
    if (!e.candidate) continue;
    const family = candyFamily(e.pokemon);
    const g = groups.get(family) ?? { family, candidates: [], owned: [], forms: [] };
    g.candidates.push(e);
    groups.set(family, g);
  }
  for (const e of ivs) if (!e.candidate) groups.get(candyFamily(e.pokemon))?.owned.push(e);
  for (const g of groups.values()) {
    const aims = new Set(g.candidates.map((e) => e.evolveTo || e.pokemon));
    const aim = aims.size === 1 ? [...aims][0] : null;
    g.forms = [
      ...g.candidates.map((e) => compareForm(e, lv, e.evolveTo ?? null, skillMax)),
      // ボックスの子は、進化先が決まっていなければ厳選中の子と同じ姿まで進化させて比べる
      ...g.owned.map((e) => compareForm(e, lv, e.evolveTo || (aim && canEvolveTo(e.pokemon, aim) ? aim : finalForm(e.pokemon)), skillMax)),
    ];
  }
  return [...groups.values()];
}

/**
 * スキルLvを上げると判定や順位が変わりうるか。エナジーに換算しないスキルで差が付くのは、
 * スキル得意がスキルLvアップのサブスキルを持つときだけ（全員が最大まで上げると、その差がなくなる）
 */
export const skillLvMatters = (e: IvEntry): boolean => {
  const p = pokemonInfo(e.evolveTo || e.pokemon);
  return !!p && (isSkillConvertible(p.skill) || (p.specialty === 'Skills' && e.subSkills.some((s) => !!s && new SubSkill(s as SubSkillType).skillLevelUp > 0)));
};

/** 個体の印（A・B・C…）。登録順なので、条件を変えて順位が入れ替わっても同じ子に付く。27匹目からは番号 */
export function marksOf(g: PickGroup, ivs: IvEntry[]): Map<string, string> {
  const ids = new Set(g.forms.map((f) => f.id));
  return new Map(ivs.filter((e) => ids.has(e.id)).map((e, i) => [e.id, i < 26 ? String.fromCharCode(65 + i) : String(i + 1)]));
}

/** 役割と総合のうち、1割以上良い子に会いにくいほう（何匹に1匹か） */
export const rarestOf = (ev: Evaluation) => Math.max(ev.roleOneIn, ev.totalOneIn ?? 0);
const godOf = (ev: Evaluation) => (ev.specialty === 'ing' ? ev.main?.god ?? 0 : ev.roleGod ?? 0);

/** 良い順。判定（終了→妥協→続行）→ 良い子の会いにくさ → 総合の順位 → 神個体比 */
export function compareEvals(a: Evaluation, b: Evaluation): number {
  const ra = rarestOf(a), rb = rarestOf(b);
  return gradeRank(a.grade) - gradeRank(b.grade) || (ra === rb ? 0 : rb - ra) || a.topPct - b.topPct || godOf(b) - godOf(a);
}

/** 同じ食材の要員どうしの良い順。判定 → その食材の数 → ほかは同じ */
export const compareCarriers = (a: Evaluation, b: Evaluation): number =>
  gradeRank(a.grade) - gradeRank(b.grade) || (b.main?.count ?? 0) - (a.main?.count ?? 0) || compareEvals(a, b);

/** 同じ食材の要員。list の ev は、その食材の要員として見直した判定 */
export interface CarrierGroup<T> { ing: string; label: string; icon: string; list: T[] }

/**
 * 食材得意を、いちばん多く集める食材ごとに分ける（食材の並びは list に出てくる順）。
 * 食材得意でない個体がいるか、全員が同じ食材の要員なら null（1つの順位で比べる）
 */
export function carrierGroups<T extends { ev: Evaluation | null }>(list: T[], sel: SelectSettings): CarrierGroup<T>[] | null {
  const groups = new Map<string, CarrierGroup<T>>();
  for (const x of list) {
    const c = x.ev && carrierOf(x.ev);
    if (!c) return null;
    const g = groups.get(c.name) ?? { ing: c.name, label: c.label, icon: c.icon, list: [] };
    g.list.push({ ...x, ev: asCarrier(x.ev!, c.name, sel) });
    groups.set(c.name, g);
  }
  if (groups.size < 2) return null;
  for (const g of groups.values()) g.list.sort((a, b) => compareCarriers(a.ev!, b.ev!));
  return [...groups.values()];
}

/** ボックスの個体が、比べるLv・進化後で1日に集める食材の数 */
export interface Gathers { entry: IvEntry; form: string; family: string; counts: Record<string, number> }

/** 食材の数は、好物や料理の設定では変わらない。ボックスの子は進化先が決まっていなければ最後まで進化させる */
export function boxGathers(ivs: IvEntry[], lv: number, s: ExpectSettings): Gathers[] {
  return ivs.flatMap((e) => {
    if (e.candidate || !pokemonInfo(e.pokemon)) return [];
    const r = calcLevel(targetIv(compareForm(e, lv, e.evolveTo || finalForm(e.pokemon))), s);
    return [{ entry: e, form: r.pokemon, family: candyFamily(e.pokemon), counts: Object.fromEntries(r.ingredients.map((x) => [x.name, x.count])) }];
  });
}

/** ほかの系統で、その食材をいちばん多く（ほかの食材と同じくらいでもよい）集める子。多い順 */
export const rivalsOf = (box: Gathers[], family: string, ing: string): Gathers[] => box
  .filter((g) => g.family !== family && (g.counts[ing] ?? 0) > 0 && g.counts[ing] >= Math.max(...Object.values(g.counts)) * NEAR)
  .sort((a, b) => b.counts[ing] - a.counts[ing]);

/** 役割の数。食材得意は代表の食材が同じときだけ比べられる */
const roleOf = (ev: Evaluation) => (ev.specialty === 'ing' ? { key: ev.main?.name ?? '', value: ev.main?.count ?? 0 } : { key: ev.specialty as string, value: ev.roleNow });

/** 差がこの割合以内なら互角とみなす */
const CLOSE = 0.03;
export function isClose(a: Evaluation, b: Evaluation): boolean {
  const near = (x: number, y: number) => Math.abs(x - y) <= Math.max(x, y) * CLOSE;
  const x = roleOf(a), y = roleOf(b);
  return a.grade === b.grade && x.key === y.key && near(x.value, y.value) && near(a.power, b.power);
}

export interface Ranked { id: string; owned: boolean; ev: Evaluation }

export interface GroupVerdict {
  /** take: 採用 / pass: 全部見送り / owned: ボックスの子のほうが良い */
  kind: 'take' | 'pass' | 'owned';
  /** 厳選中でいちばん良い子とその順位（0始まり） */
  best: Ranked;
  rank: number;
  /** ボックスにいる同じ系統の子より上か（いなければ null） */
  beatsOwned: boolean | null;
  /** 厳選中の2番目がほぼ互角なら、その順位 */
  closeRank: number | null;
  /** いちばん良い子の決め手 */
  by: 'role' | 'total';
  /** 決め手でないほう（役割か総合）では、もっと良い厳選中の子がいれば、その順位 */
  otherRank: number | null;
}

/** 順位の付いた一覧（良い順）から、採用するか全部見送るかを決める */
export function groupVerdict(ranked: Ranked[]): GroupVerdict | null {
  const news = ranked.filter((r) => !r.owned);
  if (news.length === 0) return null;
  const best = news[0];
  const rank = ranked.indexOf(best);
  const hasOwned = ranked.some((r) => r.owned);
  const beatsOwned = hasOwned ? rank === 0 : null;
  const kind = best.ev.grade === 'go' ? 'pass' : beatsOwned === false ? 'owned' : 'take';
  const second = news[1];
  const by = (best.ev.totalOneIn ?? 0) > best.ev.roleOneIn ? 'total' : 'role';
  // もう一方のものさしで比べる。役割は、違う食材どうしでも比べられるよう「会いにくさ」と神個体比で見る
  const better = (a: Evaluation, b: Evaluation) => (by === 'total'
    ? (a.roleOneIn === b.roleOneIn ? godOf(b) - godOf(a) : b.roleOneIn - a.roleOneIn)
    : b.power - a.power);
  const other = [...news].sort((a, b) => better(a.ev, b.ev))[0];
  return {
    kind, best, rank, beatsOwned, by,
    closeRank: second && isClose(best.ev, second.ev) ? ranked.indexOf(second) : null,
    otherRank: better(other.ev, best.ev) < 0 ? ranked.indexOf(other) : null,
  };
}

// ---------------------------------------------------------------- 条件ごとの違い

/** その個体（進化後のタイプ）のきのみが好物か、好物でない場合の前提。fav がなければ「設定」のまま */
export function favExpect(e: IvEntry, s: ExpectSettings, fav: boolean | undefined): ExpectSettings {
  const type = pokemonInfo(e.evolveTo || e.pokemon)?.type;
  return fav === undefined || !type ? s : withFavorite(s, type, fav);
}

export interface Condition { lv: number; fav: boolean; skillMax: boolean }

/** 条件ごとに比べるLv。今見ているLvも入れる */
export const conditionLevels = (lv: number) => [...new Set([50, 60, 70, lv])].sort((a, b) => a - b);

/** ある条件でいちばん良い子。close は、2番目がほぼ互角 */
export interface ConditionBest { id: string; grade: Grade; close: boolean }

/** エナジーチャージ持ちどうしは、その条件での総エナジーで比べる（判定の役割は、いつもスキルLv最大で見るため） */
export const byPower = (evs: Evaluation[]) => evs.every((ev) => ev.specialty === 'energy');

/** order は、力の順で比べないときの並べ方 */
export function bestAt(list: { id: string; ev: Evaluation }[], order = compareEvals): ConditionBest | null {
  if (list.length === 0) return null;
  const power = byPower(list.map((x) => x.ev));
  const [a, b] = [...list].sort((x, y) => (power ? y.ev.power - x.ev.power : order(x.ev, y.ev)));
  return { id: a.id, grade: a.ev.grade, close: !!b && (power ? a.ev.power - b.ev.power <= a.ev.power * CLOSE : isClose(a.ev, b.ev)) };
}

/** いちばん良い子が、好物かどうか・スキルLvのどちらか1つだけで決まるなら、その条件と、はい・いいえのときの id */
export function decidedBy(cells: (Condition & { best: ConditionBest })[]): { by: 'fav' | 'skillMax'; yes: string; no: string } | null {
  if (cells.some((c) => c.best.close)) return null;
  for (const by of ['skillMax', 'fav'] as const) {
    const ids = (v: boolean) => [...new Set(cells.filter((c) => c[by] === v).map((c) => c.best.id))];
    const yes = ids(true), no = ids(false);
    if (yes.length === 1 && no.length === 1 && yes[0] !== no[0]) return { by, yes: yes[0], no: no[0] };
  }
  return null;
}

/** どの条件でも結果が同じか */
export const sameBest = (cells: ConditionBest[]) => cells.every((c) => c.id === cells[0].id && c.grade === cells[0].grade && c.close === cells[0].close);
