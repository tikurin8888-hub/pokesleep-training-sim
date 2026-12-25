// 今週のおすすめ編成: 1日の総合エナジーの合計が一番高い5匹をボックスから探す
import type { BestPlan, ExpectSettings, IvEntry } from '../model';
import type PokemonIv from '../vendor/nitoyon/util/PokemonIv';
import { buildIv, pokemonInfo, strengthOf, targetIv, type TeamContext } from './expect';
import { PARTY_SIZE } from './party';
import { teamEach } from './swap';

export interface BestTeam {
  /** 5匹の合計と、エナジーの高い順の1匹ずつ */
  total: number;
  members: { id: string; energy: number }[];
  /** 次に良い子。out と入れ替えると、合計が diff だけ変わる（0以下） */
  bench: { id: string; out: string; diff: number }[];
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

/**
 * いくつかの編成から始めて、合計が上がる入れ替えがなくなるまで続け、一番良いものを返す。
 * 画面が固まらないように、呼ぶ側で少しずつ進められる（途中は undefined を渡す）
 */
export function* searchBestTeam(box: IvEntry[], plan: BestPlan, s: ExpectSettings): Generator<undefined, BestTeam | null> {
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
  const each = (team: PokemonIv[]) => teamEach(team, s, calc);
  const totals = new Map<string, number>();
  const total = (team: PokemonIv[]) => {
    const key = team.map((iv) => ids.get(iv)!).sort().join();
    let t = totals.get(key);
    if (t === undefined) totals.set(key, t = each(team).reduce((a, x) => a + x, 0));
    return t;
  };

  const solo = new Map<PokemonIv, number>();
  for (const iv of pool) { solo.set(iv, total([iv])); yield; }
  const strong = [...pool].sort((a, b) => solo.get(b)! - solo.get(a)!);
  const helper = strong.filter((iv) => iv.hasHelpingBonusInActiveSubSkills || /^(Energy for Everyone|Energizing Cheer)/.test(iv.pokemon.skill));
  const starts: PokemonIv[][] = [...new Set([...strong.slice(0, STARTS / 2), ...helper.slice(0, STARTS / 2)])].map((iv) => [iv]);

  let best = fixed, bestTotal = -1;
  for (const start of starts.length > 0 && fixed.length < PARTY_SIZE ? starts : [[]]) {
    let team = [...fixed, ...start];
    // 空きを、合計が一番上がる子で埋める
    while (team.length < PARTY_SIZE) {
      let add: PokemonIv | null = null, top = -1;
      for (const iv of pool) {
        if (team.includes(iv)) continue;
        const t = total([...team, iv]);
        if (t > top) { top = t; add = iv; }
      }
      yield;
      if (!add) break;
      team = [...team, add];
    }
    // 1匹ずつの入れ替えで、上がらなくなるまで直す
    for (let now = total(team); ;) {
      let next: PokemonIv[] | null = null;
      for (let i = fixed.length; i < team.length; i++) {
        for (const iv of pool) {
          if (team.includes(iv)) continue;
          const t = team.map((x, k) => (k === i ? iv : x));
          const v = total(t);
          if (v > now + 1e-6) { now = v; next = t; }
        }
        yield;
      }
      if (!next) { if (now > bestTotal) { bestTotal = now; best = team; } break; }
      team = next;
    }
  }

  const energy = each(best);
  const bench: BestTeam['bench'] = [];
  for (const iv of pool) {
    if (best.includes(iv)) continue;
    let out: PokemonIv | null = null, top = -Infinity;
    for (let i = fixed.length; i < best.length; i++) {
      const v = total(best.map((x, k) => (k === i ? iv : x)));
      if (v > top) { top = v; out = best[i]; }
    }
    if (out) bench.push({ id: ids.get(iv)!, out: ids.get(out)!, diff: top - bestTotal });
  }
  return {
    total: bestTotal,
    members: best.map((iv, i) => ({ id: ids.get(iv)!, energy: energy[i] })).sort((a, b) => b.energy - a.energy),
    bench: bench.sort((a, b) => b.diff - a.diff).slice(0, MAX_BENCH),
  };
}

/** 最後まで続けて計算する */
export function findBestTeam(box: IvEntry[], plan: BestPlan, s: ExpectSettings): BestTeam | null {
  const g = searchBestTeam(box, plan, s);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
