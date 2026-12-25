import { useState } from 'react';
import type { CookPlan } from '../model';
import { DISHES, DISH_CATEGORY_JA, type Dish, type DishCategory } from '../data/recipes';
import { INGREDIENT_EMOJI, INGREDIENT_JA } from '../data/expectLabels';
import { IngIcon } from './IvCard';

const CATEGORIES = Object.keys(DISH_CATEGORY_JA) as DishCategory[];
const CATEGORY_SHORT: Record<DishCategory, string> = { curry: 'カレー', salad: 'サラダ', dessert: 'デザート' };
const total = (d: Dish) => Object.values(d.ingredients).reduce((a, x) => a + x, 0);
/** 最初に見せる料理の数。残りは「もっと見る」で開く */
const DISH_FIRST = 6;

export const Ing = ({ name }: { name: string }) => <IngIcon name={name} label={INGREDIENT_JA[name]} emoji={INGREDIENT_EMOJI[name]} />;

/** 料理を選ぶ・外す。選んだときは1週間に1日1食分の7食から始める */
export const toggled = (dishes: CookPlan['dishes'], key: string): CookPlan['dishes'] =>
  dishes.some((x) => x.key === key) ? dishes.filter((x) => x.key !== key) : [...dishes, { key, meals: 7 }];

/** 料理を種類ごとに並べて選ぶ（料理タブとおすすめ編成で共通） */
export function DishTiles({ dishes, stock, onToggle }: { dishes: CookPlan['dishes']; stock: CookPlan['stock']; onToggle: (key: string) => void }) {
  const [category, setCategory] = useState<DishCategory>(DISHES.find((d) => d.key === dishes[0]?.key)?.category ?? 'curry');
  const [all, setAll] = useState(false);
  const choices = DISHES.filter((d) => d.category === category).sort((a, b) => total(b) - total(a));
  /** 今の手持ちだけで作れる食数 */
  const cookable = (d: Dish) => Math.min(...Object.entries(d.ingredients).map(([k, n]) => Math.floor((stock[k] ?? 0) / n)));
  return (
    <>
      <div className="seg small">
        {CATEGORIES.map((c) => <button key={c} type="button" className={category === c ? 'on' : ''} aria-pressed={category === c} onClick={() => { setCategory(c); setAll(false); }}>{CATEGORY_SHORT[c]}</button>)}
      </div>
      <div className="dish-tiles">
        {(all ? choices : choices.slice(0, DISH_FIRST)).map((d) => {
          const on = dishes.some((x) => x.key === d.key);
          const n = cookable(d);
          return (
            <button key={d.key} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => onToggle(d.key)}>
              <b>{d.name}</b>
              <span className="ing-list">{Object.entries(d.ingredients).map(([k, x]) => <span key={k} className="ing" title={INGREDIENT_JA[k]}><Ing name={k} />{x}</span>)}</span>
              {n > 0 && <small className="ok">今の手持ちで{n}食</small>}
            </button>
          );
        })}
      </div>
      {choices.length > DISH_FIRST && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? '大きい料理だけにする' : `ほかの料理も見る（あと${choices.length - DISH_FIRST}）`}</button>}
    </>
  );
}
