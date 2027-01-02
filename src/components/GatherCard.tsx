import { useMemo } from 'react';
import { boxOf, type AppData } from '../model';
import { INGREDIENT_SHORT } from '../data/expectLabels';
import { jaName } from '../lib/expect';
import { gatherOrder, type Gather } from '../lib/gather';
import { membersOf } from '../lib/party';
import type { PrepRow } from '../lib/prep';
import { Ing } from './DishTiles';

/** 足りない食材を、優先して集めたい順に並べる */
export function GatherCard({ data, rows, onOpenBox }: { data: AppData; rows: PrepRow[]; onOpenBox: () => void }) {
  const box = useMemo(() => boxOf(data.ivEntries), [data.ivEntries]);
  const members = useMemo(() => membersOf(box, data.expect, 'current'), [box, data.expect]);
  const list = useMemo(() => gatherOrder(rows, members), [rows, members]);
  if (rows.length === 0) return <div className="card box-hint"><p className="muted">1で料理を選ぶと、足りない食材を優先したい順に並べます。</p></div>;
  if (list.length === 0) return <div className="card box-hint"><p className="ok">手持ちの食材だけで足りています。</p></div>;
  if (members.length === 0) {
    return (
      <div className="card box-hint">
        <p>ボックスのポケモンが集める数から順番を決めます。先にポケモンを登録してください。</p>
        <button type="button" className="btn" onClick={onOpenBox}>ボックスを開く</button>
      </div>
    );
  }
  const who = (id: string) => { const e = box.find((x) => x.id === id)!; return `${jaName(e.pokemon)} Lv${e.currentLv}`; };
  const row = (x: Gather) => (
    <li key={x.ing}>
      <span className="stock-name"><Ing name={x.ing} />{INGREDIENT_SHORT[x.ing]}</span>
      <small className="muted">{x.by && who(x.by)}</small>
      <b>あと{x.short}個</b>
    </li>
  );
  const first = list.filter((x) => x.by && !x.later), later = list.filter((x) => x.later), none = list.filter((x) => !x.by);
  return (
    <div className="card gather">
      {first.length > 0 && <><h3>土日に優先して集める</h3><ol>{first.map(row)}</ol></>}
      {later.length > 0 && <><h3>来週でも間に合う</h3><ul>{later.map(row)}</ul></>}
      {none.length > 0 && <><h3>集められる子がボックスにいない</h3><ul>{none.map(row)}</ul></>}
      <p className="note">足りない数と、横に名前が出ている担当が集める速さから、時間がかかる順に並べています。担当は、今のLvのおてつだいで一番多く集める子です。食材ゲットなどのスキルの分は数えていません。</p>
    </div>
  );
}
