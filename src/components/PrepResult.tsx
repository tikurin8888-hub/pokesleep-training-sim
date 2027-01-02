import type { CookPlan } from '../model';
import { DISH_CATEGORY_JA, type DishCategory } from '../data/recipes';
import { INGREDIENT_JA, INGREDIENT_SHORT } from '../data/expectLabels';
import { WEEK_MEALS, trimToBag, type Prep } from '../lib/prep';
import { MAX_STOCK } from '../lib/screenshot';
import { Ing } from './DishTiles';
import { NumberInput } from './NumberInput';

/** 来週の備蓄: 食材ごとに残す数と内訳、今週使ってよい数 */
export function PrepResult({ prep, plan, onPrep, onLimit }: {
  prep: Prep; plan: CookPlan; onPrep: (fn: (c: CookPlan) => CookPlan['prep']) => void; onLimit: (limit: number | null) => void;
}) {
  const { picks, meals, edited, over, rows, keep, held, free, now } = prep;
  if (picks.length === 0) return <div className="card box-hint"><p className="muted">1で料理を選ぶと、来週のために残す食材の数がここに出ます。</p></div>;
  const missing = (Object.keys(DISH_CATEGORY_JA) as DishCategory[]).filter((c) => !picks.some((p) => p.dish.category === c));
  const limit = plan.bagLimit;
  const ready = rows.every((r) => r.have >= r.keep);
  /** 本命・控えが分かれている種類なら、料理名の前に付ける */
  const role = (key: string) => {
    const p = picks.find((x) => x.dish.key === key)!;
    return picks.filter((x) => x.dish.category === p.dish.category).length > 1 ? (p.main ? '本命 ' : '控え ') : '';
  };
  return (
    <>
      <div className="card">
        <div className="cook-hero"><span>この数を残せば、どの週でも作れる<br /><small className="muted">残す食材は合計{keep}個{limit !== null && `（バッグの上限${limit}）`}</small></span><b className={over ? 'warn' : ''}>{meals}食分</b></div>
        {missing.length > 0 && <p className="note warn">{missing.map((c) => DISH_CATEGORY_JA[c]).join('、')}の料理を選んでいません。その週になったときの分は入っていません。</p>}
        {limit === null && <NumberInput className="bag-limit" label="バッグの上限（入れると、入るだけの食数を出します）" value={null} min={1} max={MAX_STOCK} step={10} allowEmpty placeholder="例: 800" onChange={onLimit} />}
        {over && (
          <div className="prep-over">
            <p className="note warn">バッグに入りきりません（{keep - limit!}個多い）。</p>
            <button type="button" className="btn ghost small" onClick={() => onPrep(trimToBag)}>{picks.some((p) => !p.main && p.meals > 0) ? '控えから減らして、入るようにする' : '食数を減らして、入るようにする'}</button>
          </div>
        )}
        <NumberInput className="bag-limit" label={`1週に残す食数（空なら${limit === null ? '7食' : 'バッグに入るだけ'}）`} value={edited ? null : plan.prep.meals} min={1} max={WEEK_MEALS} allowEmpty from={meals} placeholder={String(meals)} onChange={(n) => onPrep((c) => ({ ...c.prep, meals: n, split: {} }))} />
        <p className="note">控えがあるときは、本命2・控え1の割合で食数を分けます。1で料理ごとに変えられます。</p>
      </div>

      <div className="card">
        <span className="num-label">来週のために残す数{held > 0 && ready && <b className="ok">（全部そろっています）</b>}</span>
        <ul className="prep-rows">
          {rows.map((r) => (
            <li key={r.ing}>
              <span className="stock-name"><Ing name={r.ing} />{INGREDIENT_SHORT[r.ing]}</span>
              <b>{r.keep}</b>
              <small className="muted">手持ち{r.have}</small>
              {r.have < r.keep ? <small className="warn">あと{r.keep - r.have}</small> : <small className="ok">足りる</small>}
              <span className="prep-parts">{r.parts.map(({ dish, count }) => <span key={dish.key}>{role(dish.key)}{dish.name} <b>{count}</b></span>)}</span>
            </li>
          ))}
        </ul>
      </div>

      {free.length > 0 && (
        <div className="card">
          <span className="num-label">今週使ってよい数</span>
          <div className="ing-list prep-free">{free.map((r) => <span key={r.ing} className="ing" title={INGREDIENT_JA[r.ing]}><Ing name={r.ing} />{r.have - r.keep}</span>)}</div>
        </div>
      )}
      <div className="card">
        <span className="num-label">今の手持ちだけで作れる数（1つの料理だけを作る場合）</span>
        <ul className="prep-now">{now.map(({ dish, meals: n }) => <li key={dish.key}><span>{dish.name}</span><b className={n === 0 ? 'warn' : ''}>{n}食</b></li>)}</ul>
      </div>
      <p className="note">来週の料理は、カレー・サラダ・デザートのどれか1種類です。同じ種類の料理で使う食材は足し、種類どうしでは一番多く使う週の分だけ残します。今週の残りの料理に使う分は引いていません。</p>
    </>
  );
}
