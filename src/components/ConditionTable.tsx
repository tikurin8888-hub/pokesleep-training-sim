import { useMemo } from 'react';
import type { AppData, ExpectSettings, IvEntry } from '../model';
import { bestAt, byPower, conditionLevels, decidedBy, favExpect, pickGroups, sameBest, skillLvMatters, type Condition, type PickGroup } from '../lib/rank';
import { useJudged } from '../lib/useJudged';
import { FAV_LABEL, GRADE } from './Judge';

interface Props {
  data: AppData;
  group: PickGroup;
  lv: number;
  skillMax: boolean;
  /** 今の条件で、その個体のきのみが好物か */
  favNow: (e: IvEntry) => boolean;
  /** 上に出している順位の順の id */
  order: string[];
}

interface Cell extends Condition { key: string; forms: IvEntry[] }

/** 好物・スキルLv・Lvを変えたときに、いちばん良い子と判定がどう変わるか */
export function ConditionTable({ data, group, lv, skillMax, favNow, order }: Props) {
  const { ivEntries, expect, select } = data;
  const maxes = useMemo(() => (group.candidates.some(skillLvMatters) ? [false, true] : [skillMax]), [group, skillMax]);
  const levels = conditionLevels(lv);
  const cells = useMemo(() => conditionLevels(lv).flatMap((x) => maxes.flatMap((max) => {
    const forms = pickGroups(ivEntries, x, max).find((g) => g.family === group.family)?.forms ?? [];
    return [true, false].map((fav): Cell => {
      const key = `${x}|${fav}|${max}`;
      return { key, lv: x, fav, skillMax: max, forms: forms.map((f) => ({ ...f, id: `${key}|${f.id}` })) };
    });
  })), [ivEntries, group.family, lv, maxes]);
  const entries = useMemo(() => cells.flatMap((c) => c.forms), [cells]);
  const expectOf = useMemo(() => {
    const cache = new Map<string, ExpectSettings>();
    return (e: IvEntry) => {
      const fav = e.id.split('|')[1] === 'true';
      const key = `${fav}|${e.evolveTo || e.pokemon}`;
      if (!cache.has(key)) cache.set(key, favExpect(e, expect, fav));
      return cache.get(key)!;
    };
  }, [expect]);
  const states = useJudged(entries, expectOf, select);

  const done = entries.every((e) => { const st = states.get(e.id); return st?.fresh; });
  if (!done) return <p className="muted small-note">ほかの条件での結果を計算中…</p>;
  const evs = (c: Cell) => c.forms.flatMap((f) => {
    const ev = states.get(f.id)?.judged?.ev;
    return ev ? [{ id: f.id.slice(c.key.length + 1), ev }] : [];
  });
  const results = new Map(cells.flatMap((c) => { const b = bestAt(evs(c)); return b ? [[c.key, b] as const] : []; }));
  const all = [...results.values()];
  if (all.length === 0) return null;

  const single = order.length < 2;
  const rank = (id: string) => `${order.indexOf(id) + 1}位の子`;
  const range = `Lv${levels[0]}〜${levels[levels.length - 1]}・好物かどうか${maxes.length > 1 ? '・スキルLv' : ''}`;
  if (sameBest(all)) {
    const { id, grade, close } = all[0];
    return <p className="small-note cond-same">{range}を変えても、{single ? '' : close ? '上位の子はほぼ互角で、' : `いちばん良いのは${rank(id)}で、`}「{GRADE[grade].short}」のままです。</p>;
  }
  const power = byPower(evs(cells[0]).map((x) => x.ev));
  const isFav = group.forms.length > 0 && favNow(group.forms[0]);
  const key = decidedBy(cells.flatMap((c) => { const best = results.get(c.key); return best ? [{ ...c, best }] : []; }));
  const summary = single || !key ? null
    : key.by === 'skillMax' ? `たねでスキルLvを最大まで上げるなら${rank(key.yes)}、上げないなら${rank(key.no)}が良いです。`
      : `きのみが好物の島なら${rank(key.yes)}、好物でない島なら${rank(key.no)}が良いです。`;
  return (
    <div className="cond">
      <h3>条件で変わります</h3>
      {summary && <p>{summary}</p>}
      <p className="note">{single ? '条件ごとの判定です。' : `表は、${power ? '1日の総エナジーがいちばん多い子' : 'いちばん良い子'}と、その判定です。`}</p>
      <table className="cond-table">
        <thead><tr><th>{maxes.length > 1 && 'スキルLv'}</th>{maxes.map((m) => <th key={String(m)} scope="col">{maxes.length === 1 ? '結果' : m ? 'たねで最大' : '進化分だけ'}</th>)}</tr></thead>
        <tbody>
          {[true, false].flatMap((fav) => levels.map((x) => (
            <tr key={`${fav}${x}`}>
              <th scope="row">{FAV_LABEL[String(fav) as 'true' | 'false']}・Lv{x}</th>
              {maxes.map((m) => {
                const b = results.get(`${x}|${fav}|${m}`);
                return (
                  <td key={String(m)} className={x === lv && fav === isFav && m === skillMax ? 'now' : undefined}>
                    {b && <>{!single && <b>{b.close ? '互角' : rank(b.id)}</b>} <span className={'g-' + b.grade}>{GRADE[b.grade].short}</span></>}
                  </td>
                );
              })}
            </tr>
          )))}
        </tbody>
      </table>
      <p className="note">{single ? '' : '順位の番号は、下の一覧のものです。'}枠が今の条件です。</p>
    </div>
  );
}
