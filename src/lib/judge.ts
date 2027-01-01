// 1匹ぶんの判定（期待値・厳選の目安・たねとミントの助言）をまとめて計算し、結果を覚えておく
import { ivSnapshot, type ExpectSettings, type IvEntry, type SelectSettings } from '../model';
import { computeIv, pokemonInfo, type IvResult } from './expect';
import { adviseItems, type MintAdvice, type SeedAdvice } from './items';
import { getResult, hash, setResult } from './results';
import { evaluate, heavySteps, type Evaluation } from './select';

export interface Judged {
  /** 今のLvと目標Lvの期待値 */
  iv: Omit<IvResult, 'entry'>;
  ev: Evaluation;
  seed: SeedAdvice;
  mint: MintAdvice;
}

/** 設定の目印。並べ替えなど、結果に関係ない設定は除く */
export const settingsKey = (s: ExpectSettings, sel: SelectSettings): string =>
  hash(JSON.stringify([{ ...s, sortBy: '', sortLevel: '' }, { ...sel, sortBy: '', rankLv: 0, rankSkillMax: undefined, rankFav: undefined, rankMixed: undefined, adoptPct: undefined }]));

/** 同じ内容の個体は、どの端末の操作で作り直されても同じキーになる */
export const judgeKey = (e: IvEntry, settings: string): string => `${JSON.stringify(Object.values(ivSnapshot(e)))}${e.skillMax ? '|max' : ''}|${settings}`;

/** 期待値のデータがなく、判定できないポケモン */
export const canJudge = (e: IvEntry) => !!pokemonInfo(e.pokemon);

/** 覚えている判定。まだ計算していなければ undefined */
export const judgedOf = (key: string) => getResult<Judged>(key);

/** 判定を計算して覚える。長いので、途中で yield して画面を止めない */
export function* judgeSteps(e: IvEntry, key: string, s: ExpectSettings, sel: SelectSettings): Generator<void, Judged> {
  const heavy = yield* heavySteps(e, s);
  const { entry: _, ...iv } = computeIv(e, s);
  const judged: Judged = { iv, ev: evaluate(e, heavy, sel), ...adviseItems(e, heavy, s, sel) };
  setResult(key, judged);
  return judged;
}

const ivResults = new WeakMap<IvEntry, { key: string; result: IvResult }>();
/** 期待値だけを出す。判定が済んでいれば計算しない。同じ個体・同じ条件なら同じオブジェクトを返す（一覧を描き直さないため） */
export function ivResultOf(e: IvEntry, key: string, s: ExpectSettings): IvResult {
  const known = ivResults.get(e);
  if (known?.key === key) return known.result;
  const hit = judgedOf(key);
  const result = hit ? { ...hit.iv, entry: e } : computeIv(e, s);
  ivResults.set(e, { key, result });
  return result;
}
