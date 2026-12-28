// 入れ替え比較: 残り4匹を同じにして2匹を入れ替え、チーム5匹の1日の総合エナジーを比べる
import type { ExpectSettings, IvEntry, SwapPlan } from '../model';
import { MAX_LEVEL, TRIAL_MAX_LEVEL, levelChoices } from './calc';
import { getSkillValue } from '../vendor/nitoyon/util/MainSkill';
import type PokemonIv from '../vendor/nitoyon/util/PokemonIv';
import { buildIv, isSkillConvertible, maxSkillLevel, pokemonInfo, skillLevelOf, strengthOf, targetIv } from './expect';
import { HEALS, MAX_HEAL, PARTY_SIZE } from './party';

export const MATES = PARTY_SIZE - 1;

interface Heal { each: number; self: number }
const healCache = new WeakMap<PokemonIv, { s: ExpectSettings; heal: Heal }>();
/** スキル1回で回復するげんき。each: チームの1匹ずつが平均して、self: 自分だけ */
function healOf(iv: PokemonIv, s: ExpectSettings): Heal {
  // 編成探しでは同じ個体を何度も見るので、前と同じ条件なら覚えた値を使う
  const known = healCache.get(iv);
  if (known?.s === s) return known.heal;
  const skill = iv.pokemon.skill;
  const value = () => getSkillValue(skill, skillLevelOf(iv, s));
  const heal = {
    each: skill.startsWith('Energy for Everyone S') ? value() : skill.startsWith('Energizing Cheer S') ? value() / PARTY_SIZE : 0,
    self: skill.startsWith('Charge Energy S') ? value() : 0,
  };
  healCache.set(iv, { s, heal });
  return heal;
}

/**
 * チーム全員の1日の総合エナジー。おてつだいボーナス・げんき回復・きのみバーストは、実際の仲間に合わせる。
 * 総合に入れるスキルは、1匹の期待値と同じ（エナジーに直結するものだけ）
 */
export function teamTotal(team: PokemonIv[], s: ExpectSettings, calc?: StrengthFn): number {
  return teamEach(team, s, calc).reduce((a, x) => a + x, 0);
}

type StrengthFn = typeof strengthOf;

/** 1匹ずつの1日の総合エナジー。calc: 同じ計算を使い回すとき（編成探し）に渡す */
export const teamEach = (team: PokemonIv[], s: ExpectSettings, calc?: StrengthFn): number[] => teamDaily(team, s, calc).map((x) => x.energy);

/** 1匹ずつの1日の総合エナジーと、おてつだいで集める食材（メインスキルの食材は日による差が大きいので含めない） */
export function teamDaily(team: PokemonIv[], s: ExpectSettings, calc: StrengthFn = strengthOf): { energy: number; ings: { name: string; count: number }[] }[] {
  const helps = team.map((iv) => (iv.hasHelpingBonusInActiveSubSkills ? 1 : 0));
  const help = helps.reduce((a: number, x) => a + x, 0);
  const rec = Math.min(4, team.filter((iv) => iv.hasEnergyRecoveryBonusInActiveSubSkills).length);
  const heal = team.map((iv) => healOf(iv, s));
  const run = (heals: number[]) => team.map((iv, i) => calc(iv, s, {
    helpBonusCount: help - helps[i], recoveryBonusCount: rec,
    e4eCount: heals[i] > 0 ? HEALS : 0, e4eEnergy: heals[i],
    mates: team.filter((_, k) => k !== i),
  }));
  let res = run(team.map(() => 0));
  if (heal.some((h) => h.each > 0 || h.self > 0)) {
    // げんきが増えるとスキルの回数も増えるので、2回くり返して落ち着かせる（料理タブと同じ）
    for (let k = 0; k < 2; k++) {
      const all = heal.reduce((a, h, i) => a + h.each * res[i].skillCount, 0);
      res = run(heal.map((h, i) => Math.min(MAX_HEAL, Math.round((all + h.self * res[i].skillCount) / HEALS))));
    }
  }
  return res.map((r, i) => ({
    energy: r.berryTotalStrength + r.ingStrength + (isSkillConvertible(team[i].pokemon.skill) ? r.skillStrength + r.skillStrength2 : 0),
    ings: r.ingredients,
  }));
}

export interface SwapRow {
  /** 今のLvでのメインスキルLv（たねで上げた場合） */
  skillLevel: number;
  /** はじめてチームが今より強くなるLv。Lv80の予測まで上げても届かなければ null */
  lv: number | null;
  /** 節目のLvでの、今のチームとの差 */
  points: { lv: number; diff: number }[];
}
export interface SwapResult {
  /** 今の子を入れたチームの合計 */
  base: number;
  rows: SwapRow[];
}

const usable = (e: IvEntry | undefined): e is IvEntry => !!e && !!pokemonInfo(e.pokemon);

/** 選んだ子のうち、今もボックスにいて計算できるもの。同じ子を2か所には入れない */
export function swapMembers(box: IvEntry[], plan: SwapPlan) {
  const find = (id: string | null) => { const e = box.find((x) => x.id === id); return usable(e) ? e : null; };
  const now = find(plan.now);
  const next = plan.next === plan.now ? null : find(plan.next);
  const mates = [...new Set(plan.mates)].filter((id) => id !== now?.id && id !== next?.id).map(find).filter((e) => e !== null).slice(0, MATES);
  return { now, next, mates };
}

/** 画面の枠の並び: 0 今使っている子、1 代わりに入れたい子、2〜 いっしょに使う子。空きは null */
export type SwapSlots = (string | null)[];

export function slotsOf(m: ReturnType<typeof swapMembers>): SwapSlots {
  return [m.now?.id ?? null, m.next?.id ?? null, ...Array.from({ length: MATES }, (_, i) => m.mates[i]?.id ?? null)];
}

/** i 番目の枠に id を入れる。ほかの枠にいる子なら場所を入れ替え、同じ枠の子をもう一度選んだら外す */
export function putSlot(slots: SwapSlots, i: number, id: string | null): SwapSlots {
  const out = [...slots];
  const j = id === null ? -1 : slots.indexOf(id);
  if (j === i) out[i] = null;
  else {
    if (j >= 0) out[j] = slots[i];
    out[i] = id;
  }
  // いっしょに使う子は前に詰める
  const mates = out.slice(2).filter((x) => x !== null);
  return [out[0], out[1], ...Array.from({ length: MATES }, (_, k) => mates[k] ?? null)];
}

export const planOf = (slots: SwapSlots): Pick<SwapPlan, 'now' | 'next' | 'mates'> =>
  ({ now: slots[0], next: slots[1], mates: slots.slice(2).filter((x) => x !== null) });

/** next を今のLvから上げていき、now を入れたチームを超えるLvを、メインスキルLvごとに探す */
export function compareSwap(now: IvEntry, next: IvEntry, mates: IvEntry[], level: SwapPlan['level'], s: ExpectSettings): SwapResult {
  const ivOf = (e: IvEntry) => (level === 'target' ? targetIv(e) : buildIv(e));
  const others = mates.map(ivOf);
  const base = teamTotal([ivOf(now), ...others], s);
  const marks = levelChoices(next.currentLv, next.targetLv);
  const max = maxSkillLevel(next.pokemon);
  const rows: SwapRow[] = [];
  for (let skillLevel = Math.min(next.skillLevel, max); skillLevel <= max; skillLevel++) {
    let lv: number | null = null;
    const points: SwapRow['points'] = [];
    for (let x = next.currentLv; x <= TRIAL_MAX_LEVEL; x++) {
      if (lv !== null && !marks.includes(x)) continue;
      const diff = teamTotal([targetIv({ ...next, skillLevel, targetLv: x }), ...others], s) - base;
      if (lv === null && diff > 0) lv = x;
      if (marks.includes(x)) points.push({ lv: x, diff });
    }
    rows.push({ skillLevel, lv, points });
  }
  return { base, rows };
}

export const isFutureLv = (lv: number) => lv > MAX_LEVEL;
