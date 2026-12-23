import type { ExpectSettings } from '../model';
import { SUBSKILL_SHORT } from '../data/expectLabels';
import { TYPE_COLOR, TYPE_LABEL, type PokemonType } from '../data/types';
import { NATURE_LIST, RIBBON_LABELS, SUBSKILL_LEVELS, SUBSKILL_LIST, type IvResult } from '../lib/expect';
import { IngList, f0, f1 } from './IvCard';

const NATURE_SHORT = Object.fromEntries(NATURE_LIST.map((n) => [n.key, n.label]));

/** 比較表の名前欄に出す個体の詳細（スキルLv・性格・サブスキル） */
function IvDetail({ r }: { r: IvResult }) {
  const e = r.entry;
  const sk0 = r.current?.skillLevel ?? e.skillLevel;
  const sk1 = r.target?.skillLevel ?? sk0;
  return (
    <span className="iv-detail">
      <span>スキルLv{sk0}{sk1 !== sk0 ? `→${sk1}` : ''}</span>
      <span>{NATURE_SHORT[e.nature] ?? e.nature}</span>
      {(e.ribbon ?? 0) > 0 && <span>リボン {RIBBON_LABELS[e.ribbon ?? 0]}</span>}
      <span className="iv-subs">
        {SUBSKILL_LEVELS.map((lv, i) => {
          const k = e.subSkills[i];
          if (!k) return null;
          const color = SUBSKILL_LIST.find((x) => x.key === k)?.color ?? 'white';
          const locked = e.targetLv < lv;
          return <span key={lv} className={'sub-tag sub-' + color + (locked ? ' locked' : '')} title={`Lv${lv}`}>{SUBSKILL_SHORT[k] ?? k}</span>;
        })}
      </span>
    </span>
  );
}

interface TableProps { rows: IvResult[]; s: ExpectSettings; fieldName: string; favs: PokemonType[] }

export function CompareTable({ ref, rows, s, fieldName, favs }: TableProps & { ref: React.Ref<HTMLDivElement> }) {
  return (
    <div className="summary" ref={ref}>
      <div className="summary-title">
        個体の期待値（1日あたり）
        <small>{fieldName}{favs.length ? `（${favs.map((t) => TYPE_LABEL[t]).join('・')}）` : ''} ボーナス{s.fieldBonus}%・睡眠{s.sleepHours}h</small>
      </div>
      <div className="table-wrap">
        <table className="iv-table">
          <thead>
            <tr>
              <th className="r">Lv</th><th className="r">総合</th><th className="r">きのみ</th><th className="r">食材</th><th className="r">スキル</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="muted center">個体がまだありません</td></tr>}
            {rows.map((r) => {
              const levels = !r.current || !r.target ? [] : r.target === r.current ? [r.current] : [r.current, r.target];
              if (levels.length === 0) {
                return <tr key={r.entry.id}><td colSpan={5} className="name-row">{r.name} <span className="warn">{r.error}</span></td></tr>;
              }
              const key = s.sortLevel === 'current' ? 0 : levels.length - 1;
              // 名前と個体の詳細は横いっぱいの行に出し、数値の列を狭い画面でも見切れないようにする
              return [
                <tr key={r.entry.id + 'n'} className="name-tr">
                  <td colSpan={5} className="name-row">
                    {r.type && <span className="type-dot" style={{ background: TYPE_COLOR[r.type] }} />}
                    <b>{r.name}</b>
                    <span className="muted"> {r.specialty}・{r.skillLabel}{r.entry.memo ? `・${r.entry.memo}` : ''}</span>
                    <IvDetail r={r} />
                  </td>
                </tr>,
                ...levels.map((lv, i) => (
                <tr key={r.entry.id + i} className={i === 0 && levels.length > 1 ? 'iv-first' : ''}>
                  <td className="r nowrap">{lv.level}{lv.pokemon !== r.entry.pokemon && <span className="memo-mini">{lv.name}</span>}</td>
                  <td className={'r' + (i === key && s.sortBy === 'total' ? ' sortkey' : '')}><b>{f0(lv.total)}</b></td>
                  <td className={'r' + (i === key && s.sortBy === 'berry' ? ' sortkey' : '')}>{f0(lv.berryEnergy)}<span className="memo-mini">{f1(lv.berryCount)}個</span></td>
                  <td className={'r' + (i === key && s.sortBy === 'ing' ? ' sortkey' : '')}>{f0(lv.ingEnergy)}<span className="memo-mini"><IngList items={lv.ingredients} /></span></td>
                  <td className={'r' + (i === key && s.sortBy === 'skill' ? ' sortkey' : '')}>{f1(lv.skillCount)}回<span className="memo-mini">{lv.convertible ? f0(lv.skillEnergy) : '換算なし'}</span></td>
                </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
