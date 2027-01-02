// 優先して集める食材: 足りない食材を、ボックスで一番多く集める子でも時間がかかる順に並べる
import { INGREDIENTS, type Member } from './party';
import type { PrepRow } from './prep';

/** 担当が1日に集める数のうち、あてにする割合。下振れしても足りるように2割引く */
const SAFE = 0.8;

export interface Gather {
  ing: string;
  short: number;
  /** おてつだいで一番多く集める子（IvEntry.id）。いなければ null */
  by: string | null;
  /** 担当が1日連れ歩くだけで足りる見込みなので、来週集め始めても間に合う */
  later: boolean;
  /** 並べるための日数の目安（画面には出さない）。集める子がいなければ -1 */
  days: number;
}

/** 優先する順。集める子がいない食材は最後。メインスキルで集まる分は、日によって差が大きいので数えない */
export function gatherOrder(rows: PrepRow[], members: Member[]): Gather[] {
  return rows.filter((r) => r.have < r.keep).map((r) => {
    const i = INGREDIENTS.indexOf(r.ing);
    const short = r.keep - r.have;
    let by: string | null = null, rate = 0;
    for (const m of members) {
      const n = m.daily(0, 0, 0).ings[i];
      if (n > rate) { rate = n; by = m.entry.id; }
    }
    return { ing: r.ing, short, by, later: by !== null && short <= rate * SAFE, days: by === null ? -1 : short / rate };
  }).sort((a, b) => b.days - a.days);
}
