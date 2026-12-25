// 次に育てるならこの子: ボックス全員の、育てたときの伸びを、使うアメ・かけらあたりで比べる
import { boxOf, entryFromIv, type AppData, type IvEntry, type Method } from '../model';
import { MAX_LEVEL, levelChoices } from './calc';
import { candyFamily, compute } from './compute';
import { computeIv } from './expect';

/** どこまで育てたとして比べるか: 目標Lvか、サブスキルや食材が開く次の節目か */
export type NextGoal = 'target' | 'step';
export type NextSort = 'candy' | 'shards' | 'gain';

export interface NextRow {
  entry: IvEntry;
  /** このLvまで育てたとして計算した */
  lv: number;
  /** 1日の総合エナジーの伸び */
  gain: number;
  /** 進化も含めた必要アメと、入力してある手持ちアメを引いた不足 */
  candy: number;
  short: number;
  shards: number;
  /** アメ100個あたり・かけら1万あたりの伸び */
  perCandy: number;
  perShards: number;
  inTraining: boolean;
}

/** 育てるLv。もう上げる先がなければ null */
export function goalLv(e: IvEntry, goal: NextGoal): number | null {
  const lv = goal === 'target' ? e.targetLv : levelChoices(e.currentLv, e.currentLv).find((x) => x > e.currentLv);
  return lv !== undefined && lv > e.currentLv && lv <= MAX_LEVEL ? lv : null;
}

const VALUE: Record<NextSort, (r: NextRow) => number> = { candy: (r) => r.perCandy, shards: (r) => r.perShards, gain: (r) => r.gain };

/** 伸びの良い順。育て方（method）は全員同じにして比べる。伸びない子・計算できない子は出さない */
export function nextRows(d: AppData, goal: NextGoal, method: Method, sort: NextSort): NextRow[] {
  const rows = boxOf(d.ivEntries).flatMap((entry): NextRow[] => {
    const lv = goalLv(entry, goal);
    if (lv === null) return [];
    const r = computeIv({ ...entry, targetLv: lv }, d.expect);
    if (!r.current || !r.target) return [];
    const linked = d.entries.find((t) => t.fromIv === entry.id);
    const fam = candyFamily(entry.pokemon);
    const { candy } = compute({ ...d, entries: [{
      ...entryFromIv({ ...entry, targetLv: lv }),
      method,
      expToNext: linked?.expToNext ?? null,
      evolveCandy: linked?.evolveCandy ?? null,
      ownCandy: d.entries.find((t) => candyFamily(t.pokemon) === fam)?.ownCandy ?? 0,
    }] }).rows[0];
    const gain = r.target.total - r.current.total;
    if (!candy.valid || candy.candy <= 0 || gain <= 0) return [];
    return [{
      entry, lv, gain, candy: candy.candy, short: candy.shortage, shards: candy.shards,
      perCandy: (gain / candy.candy) * 100, perShards: candy.shards > 0 ? (gain / candy.shards) * 10000 : 0, inTraining: !!linked,
    }];
  });
  return rows.sort((a, b) => VALUE[sort](b) - VALUE[sort](a));
}
