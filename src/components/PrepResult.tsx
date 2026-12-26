import type { CookPlan } from '../model';
import { DISH_CATEGORY_JA, type DishCategory } from '../data/recipes';
import { INGREDIENT_JA, INGREDIENT_SHORT } from '../data/expectLabels';
import { WEEK_MEALS, type Prep } from '../lib/prep';
import { MAX_STOCK } from '../lib/screenshot';
import { Ing } from './DishTiles';
import { NumberInput } from './NumberInput';

/** 来週の備蓄: 食材ごとに残す数と、今週使ってよい数 */
export function PrepResult({ prep, plan, onMeals, onLimit }: {
  prep: Prep; plan: CookPlan; onMeals: (meals: number | null) => void; onLimit: (limit: number | null) => void;
}) {
  const { dishes, meals, fits, rows, keep, held, free, now } = prep;
  if (dishes.length === 0) return <div className="card box-hint"><p className="muted">1で料理を選ぶと、来週のために残す食材の数がここに出ます。</p></div>;
  const missing = (Object.keys(DISH_CATEGORY_JA) as DishCategory[]).filter((c) => !dishes.some((d) => d.category === c));
  const limit = plan.bagLimit;
  const over = limit !== null && keep > limit;
  const ready = rows.every((r) => r.have >= r.keep);
  return (
    <>
      <div className="card">
        <div className="cook-hero"><span>この数を残せば、どの週でも作れる<br /><small className="muted">残す食材は合計{keep}個{limit !== null && `（バッグの上限${limit}）`}</small></span><b className={over ? 'warn' : ''}>{meals}食分</b></div>
        {missing.length > 0 && <p className="note warn">{missing.map((c) => DISH_CATEGORY_JA[c]).join('、')}の料理を選んでいません。その週になったときの分は入っていません。</p>}
        {limit === null && <NumberInput className="bag-limit" label="バッグの上限（入れると、入るだけの食数を出します）" value={null} min={1} max={MAX_STOCK} step={10} allowEmpty placeholder="例: 800" onChange={onLimit} />}
        {fits === 0 && <p className="note warn">1食分ずつでもバッグに入りきりません。食材の少ない料理を選んでください。</p>}
        {over && fits !== 0 && <p className="note warn">バッグに入りきりません。入るのは{fits}食分までです。</p>}
        <NumberInput className="bag-limit" label={`残す食数（空なら${limit === null ? '7食' : 'バッグに入るだけ'}）`} value={plan.prep.meals} min={1} max={WEEK_MEALS} allowEmpty from={meals} placeholder={String(meals)} onChange={onMeals} />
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
        <span className="num-label">選んだ料理を、今の手持ちだけで作れる数</span>
        <ul className="prep-now">{now.map(({ dish, meals: n }) => <li key={dish.key}><span>{dish.name}</span><b className={n === 0 ? 'warn' : ''}>{n}食</b></li>)}</ul>
      </div>
      <p className="note">来週作るのは1種類だけなので、いくつかの料理で使う食材は、一番多く使う料理の分だけ残します。今週の残りの料理に使う分は引いていません。</p>
    </>
  );
}
