import { useMemo, useState } from 'react';
import type { AppData, Method } from '../model';
import { METHOD_INFO } from '../lib/calc';
import { fmt, sendIvToTraining } from '../lib/compute';
import { isSkillConvertible, jaName, pokemonInfo } from '../lib/expect';
import { nextRows, type NextGoal, type NextRow, type NextSort } from '../lib/next';
import { Moon } from './Moon';

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  onOpenBox: (id: string) => void;
}

const SORT_LABEL: Record<NextSort, string> = { candy: 'アメの効率', shards: 'かけらの効率', gain: '伸びの大きさ' };
const FIRST = 10;
const score = (r: NextRow, sort: NextSort) =>
  sort === 'candy' ? { value: r.perCandy, unit: 'アメ100個で' } : sort === 'shards' ? { value: r.perShards, unit: 'かけら1万で' } : { value: r.gain, unit: '1日' };

/** 次に育てるならこの子: ボックス全員を、アメ・かけらあたりのエナジーの伸びで並べる */
export function NextView({ data, update, onOpenBox }: Props) {
  const [goal, setGoal] = useState<NextGoal>('target');
  const [method, setMethod] = useState<Method>('normal');
  const [sort, setSort] = useState<NextSort>('candy');
  const [all, setAll] = useState(false);
  const { ivEntries, entries, expect } = data;
  // 在庫などが変わっても順位は変わらないので、使う項目だけを見る
  const rows = useMemo(() => nextRows(data, goal, method, sort), [ivEntries, entries, expect, goal, method, sort]);
  const top = rows[0] ? score(rows[0], sort).value : 1;

  const add = (r: NextRow) => update((d) => {
    const next = sendIvToTraining({ ...d, ivEntries: d.ivEntries.map((e) => (e.id === r.entry.id ? { ...e, targetLv: r.lv } : e)) }, { ...r.entry, targetLv: r.lv }, { method });
    return { ...next, entries: next.entries.map((e) => ({ ...e, collapsed: true })) };
  });

  return (
    <div className="next-view">
      <div className="card next-tools">
        <div className="seg small">
          <button type="button" className={goal === 'target' ? 'on' : ''} aria-pressed={goal === 'target'} onClick={() => setGoal('target')}>目標Lvまで</button>
          <button type="button" className={goal === 'step' ? 'on' : ''} aria-pressed={goal === 'step'} onClick={() => setGoal('step')}>次の節目まで</button>
        </div>
        <div className="seg small">
          {(Object.keys(METHOD_INFO) as Method[]).map((m) => <button key={m} type="button" className={method === m ? 'on' : ''} aria-pressed={method === m} onClick={() => setMethod(m)}>{METHOD_INFO[m].short}</button>)}
        </div>
        <div className="seg small">
          {(Object.keys(SORT_LABEL) as NextSort[]).map((k) => <button key={k} type="button" className={sort === k ? 'on' : ''} aria-pressed={sort === k} onClick={() => setSort(k)}>{SORT_LABEL[k]}</button>)}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="muted box-hint">{goal === 'target' ? '目標Lvが今のLvより上の子が、ボックスにいません。「次の節目まで」にすると、全員を比べられます。' : 'ボックスにポケモンを登録すると、育てる順のおすすめが出ます。'}</p>
      ) : (
        <ol className="card next-rows">
          {(all ? rows : rows.slice(0, FIRST)).map((r, i) => {
            const e = r.entry;
            const key = e.evolveTo || e.pokemon;
            const info = pokemonInfo(key);
            const v = score(r, sort);
            return (
              <li key={e.id}>
                <button type="button" className="next-main" title="ボックスで見る" onClick={() => onOpenBox(e.id)}>
                  <Moon type={info?.type} size={40} badge={i + 1} ratio={v.value / top} />
                  <span>
                    <b>{jaName(key)}</b> <small>Lv{e.currentLv}→{r.lv}{e.memo && `・${e.memo}`}</small><br />
                    <small className="muted">アメ{fmt(r.candy)}{r.short < r.candy && (r.short > 0 ? `（あと${fmt(r.short)}）` : '（足りる）')}・かけら{fmt(r.shards)}</small>
                    {info && !isSkillConvertible(info.skill) && <><br /><small className="muted">スキル分は含まず</small></>}
                  </span>
                  <span className="next-score"><small className="muted">{v.unit}</small><b className="ok">+{fmt(Math.round(v.value))}</b>{sort !== 'gain' && <small className="muted">計+{fmt(Math.round(r.gain))}</small>}</span>
                </button>
                {r.inTraining ? <span className="next-in">育成中</span> : <button type="button" className="btn ghost small" aria-label={`${jaName(key)}を育成リストに入れる`} onClick={() => add(r)}>入れる</button>}
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > FIRST && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? `上位${FIRST}匹だけにする` : `全員を見る（あと${rows.length - FIRST}匹）`}</button>}
      <p className="note">
        1日の総合エナジーの伸びを、進化も含めた必要なアメ・かけらで割って比べます。フィールドや好きなきのみは「設定」タブの値です。
        げんき回復や料理のスキルを持つ子は、チームを助ける分が入らないので、実際より低く出ます。
      </p>
    </div>
  );
}
