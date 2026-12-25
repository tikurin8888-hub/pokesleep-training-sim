// 今週のおすすめ編成: 作る料理の食材がそろう5匹の中で、1日の総合エナジーが一番高い編成をボックスから探す
import type { BestPlan, CookPlan, ExpectSettings, IvEntry } from '../model';
import type PokemonIv from '../vendor/nitoyon/util/PokemonIv';
import { buildIv, pokemonInfo, strengthOf, targetIv, type TeamContext } from './expect';
import { MEALS_PER_DAY, PARTY_SIZE, needsOf } from './party';
import { teamDaily } from './swap';

/** 1日に必要な食材の数 */
export interface DailyNeed { ing: string; need: number }

/** 選んだ料理を食数の割合で混ぜて1日3食作るとき、1日に必要な食材 */
export function dailyNeeds(dishes: CookPlan['dishes']): DailyNeed[] {
  const meals = dishes.reduce((a, d) => a + d.meals, 0);
  return meals > 0 ? needsOf({ dishes, stock: {} }).map((n) => ({ ing: n.ing, need: (n.need / meals) * MEALS_PER_DAY })) : [];
}

export interface BestTeam {
  /** 5匹の合計と、エナジーの高い順の1匹ずつ */
  total: number;
  members: { id: string; energy: number; ings: { ing: string; count: number }[] }[];
  /** 料理に必要な食材と、5匹が1日に集める数。料理を見ないときは空 */
  needs: (DailyNeed & { rate: number })[];
  /** 次に良い子。out と入れ替えると、合計が diff だけ変わる。lacks: 入れ替えると今より足りなくなる食材 */
  bench: { id: string; out: string; diff: number; lacks: string[] }[];
}

const MAX_BENCH = 3;
/** 探し始める編成の数。1匹の強い順と、仲間を強くする子から選ぶ */
const STARTS = 12;

/** 同じ条件の計算を使い回す。仲間によって値が変わるのは、きのみバースト（タイプ・Lv・種類）だけ */
function memoStrength(ids: Map<PokemonIv, string>): typeof strengthOf {
  const cache = new Map<string, ReturnType<typeof strengthOf>>();
  return (iv, s, ctx) => {
    const c = ctx as TeamContext;
    const mates = iv.pokemon.skill.startsWith('Berry Burst') ? c.mates!.map((m) => ids.get(m)!).sort().join() : '';
    const key = [ids.get(iv), c.helpBonusCount, c.recoveryBonusCount, c.e4eCount, c.e4eEnergy, mates].join('|');
    let r = cache.get(key);
    if (!r) cache.set(key, r = strengthOf(iv, s, ctx));
    return r;
  };
}

/** 編成の良さ。食材の不足（1種類でも大きく欠けるほど重い）を先に比べ、同じならエナジーの合計で比べる */
interface Score { lack: number; energy: number }
const better = (a: Score, b: Score) => (Math.abs(a.lack - b.lack) > 1e-9 ? a.lack < b.lack : a.energy > b.energy + 1e-6);

type Days = ReturnType<typeof teamDaily>;
/** 編成が1日に集める数 */
const rateOf = (days: Days, ing: string) => {
  let sum = 0;
  for (const d of days) for (const x of d.ings) if (x.name === ing) sum += x.count;
  return sum;
};

/**
 * いくつかの編成から始めて、良くなる入れ替えがなくなるまで続け、一番良いものを返す。
 * needs を渡すと、その食材がそろうことをエナジーより優先する。
 * 画面が固まらないように、呼ぶ側で少しずつ進められる（途中は undefined を渡す）
 */
export function* searchBestTeam(box: IvEntry[], plan: BestPlan, s: ExpectSettings, needs: DailyNeed[] = []): Generator<undefined, BestTeam | null> {
  const fixedIds = plan.fixed.slice(0, PARTY_SIZE);
  const ids = new Map<PokemonIv, string>();
  const pool: PokemonIv[] = [];
  const fixed: PokemonIv[] = [];
  for (const e of box) {
    const must = fixedIds.includes(e.id);
    if (!pokemonInfo(e.pokemon) || (plan.excluded.includes(e.id) && !must)) continue;
    const iv = plan.level === 'target' ? targetIv(e) : buildIv(e);
    ids.set(iv, e.id);
    (must ? fixed : pool).push(iv);
  }
  if (fixed.length + pool.length === 0) return null;

  const calc = memoStrength(ids);
  const daily = (team: PokemonIv[]) => teamDaily(team, s, calc);
  const measure = (team: PokemonIv[]): Score => {
    const days = daily(team);
    return {
      lack: needs.reduce((a, n) => a + Math.max(0, 1 - rateOf(days, n.ing) / n.need) ** 2, 0),
      energy: days.reduce((a, d) => a + d.energy, 0),
    };
  };
  const scores = new Map<string, Score>();
  const score = (team: PokemonIv[]) => {
    const key = team.map((iv) => ids.get(iv)!).sort().join();
    let v = scores.get(key);
    if (!v) scores.set(key, v = measure(team));
    return v;
  };

  const solo = new Map<PokemonIv, Days>();
  for (const iv of pool) { solo.set(iv, daily([iv])); yield; }
  const top = (list: PokemonIv[], value: (d: Days) => number) => [...list].sort((a, b) => value(solo.get(b)!) - value(solo.get(a)!));
  const strong = top(pool, (d) => d[0].energy);
  const helper = strong.filter((iv) => iv.hasHelpingBonusInActiveSubSkills || /^(Energy for Everyone|Energizing Cheer)/.test(iv.pokemon.skill));
  const collectors = needs.flatMap((n) => top(pool, (d) => rateOf(d, n.ing)).slice(0, 2));
  const starts: PokemonIv[][] = [...new Set([...strong.slice(0, STARTS / 2), ...helper.slice(0, STARTS / 2), ...collectors])].map((iv) => [iv]);

  /** 1匹ずつの入れ替えで、良くならなくなるまで直す */
  function* climb(start: PokemonIv[]): Generator<undefined, PokemonIv[]> {
    let team = start;
    for (let now = score(team); ;) {
      let next: PokemonIv[] | null = null;
      for (let i = fixed.length; i < team.length; i++) {
        for (const iv of pool) {
          if (team.includes(iv)) continue;
          const t = team.map((x, k) => (k === i ? iv : x));
          const v = score(t);
          if (better(v, now)) { now = v; next = t; }
        }
        yield;
      }
      if (!next) return team;
      team = next;
    }
  }

  let best = fixed, bestScore: Score = { lack: Infinity, energy: -1 };
  const keep = (team: PokemonIv[]) => {
    const v = score(team);
    if (!better(v, bestScore)) return false;
    bestScore = v;
    best = team;
    return true;
  };
  for (const start of starts.length > 0 && fixed.length < PARTY_SIZE ? starts : [[]]) {
    let team = [...fixed, ...start];
    // 空きを、一番良くなる子で埋める
    while (team.length < PARTY_SIZE) {
      let add: PokemonIv | null = null, most: Score | null = null;
      for (const iv of pool) {
        if (team.includes(iv)) continue;
        const v = score([...team, iv]);
        if (!most || better(v, most)) { most = v; add = iv; }
      }
      yield;
      if (!add) break;
      team = [...team, add];
    }
    keep(yield* climb(team));
  }
  // 食材は、担当を2匹いっしょに替えないと良くならないことがあるので、仕上げに2匹ずつの入れ替えも試す
  for (let again = needs.length > 0; again;) {
    again = false;
    const from = best;
    const free = pool.filter((iv) => !from.includes(iv));
    let next: PokemonIv[] | null = null, most = bestScore;
    for (let a = fixed.length; a < from.length; a++) for (let b = a + 1; b < from.length; b++) {
      for (let i = 0; i < free.length; i++) {
        for (let j = i + 1; j < free.length; j++) {
          const t = from.map((x, k) => (k === a ? free[i] : k === b ? free[j] : x));
          const v = measure(t); // 数が多いので、結果は覚えておかない
          if (better(v, most)) { most = v; next = t; }
        }
        yield;
      }
    }
    if (next) again = keep(yield* climb(next));
  }

  const days = daily(best);
  const rates = needs.map((n) => ({ ...n, rate: rateOf(days, n.ing) }));
  const bench: { score: Score; item: BestTeam['bench'][number] }[] = [];
  for (const iv of pool) {
    if (best.includes(iv)) continue;
    let pick: { out: PokemonIv; team: PokemonIv[]; score: Score } | null = null;
    for (let i = fixed.length; i < best.length; i++) {
      const team = best.map((x, k) => (k === i ? iv : x));
      const v = score(team);
      if (!pick || better(v, pick.score)) pick = { out: best[i], team, score: v };
    }
    if (!pick) continue;
    const after = daily(pick.team);
    const lacks = rates.filter((n) => { const v = rateOf(after, n.ing); return v < n.need - 1e-6 && v < n.rate - 0.05; }).map((n) => n.ing);
    bench.push({ score: pick.score, item: { id: ids.get(iv)!, out: ids.get(pick.out)!, diff: pick.score.energy - bestScore.energy, lacks } });
  }
  return {
    total: bestScore.energy,
    members: best.map((iv, i) => ({
      id: ids.get(iv)!, energy: days[i].energy,
      ings: needs.map((n) => ({ ing: n.ing, count: rateOf([days[i]], n.ing) })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count),
    })).sort((a, b) => b.energy - a.energy),
    needs: rates,
    bench: bench.sort((a, b) => (better(a.score, b.score) ? -1 : better(b.score, a.score) ? 1 : 0)).slice(0, MAX_BENCH).map((b) => b.item),
  };
}

/** 最後まで続けて計算する */
export function findBestTeam(box: IvEntry[], plan: BestPlan, s: ExpectSettings, needs?: DailyNeed[]): BestTeam | null {
  const g = searchBestTeam(box, plan, s, needs);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
