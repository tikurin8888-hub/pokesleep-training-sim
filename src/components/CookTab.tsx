import { lazy, useMemo } from 'react';
import { useKept, useScrollMemory } from '../lib/useViewScroll';
import type { Act, AppData, CookPlan } from '../model';
import { DISH_CATEGORY_JA, type DishCategory } from '../data/recipes';
import { WEEK_MEALS, editMeals, prepPlan, setMain, togglePrep, type Prep } from '../lib/prep';
import { DishTiles } from './DishTiles';
import { Icon } from './Icon';
import { NumberInput } from './NumberInput';
import { PrepResult } from './PrepResult';
import { StockCard, Step } from './StockCard';

/** 「料理から編成を探す」を出すか。集まる数の上振れ・下振れで使いにくいため、画面から外している（2027-01-03） */
const SHOW_PARTY_SEARCH: boolean = false;
const PartySearch = lazy(() => import('./PartySearch').then((m) => ({ default: m.PartySearch })));

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  act: Act;
  onOpenBox: (id?: string) => void;
}

export function CookTab(props: Props) {
  const [mode, setMode] = useKept<'cook' | 'prep'>('cook', 'prep');
  if (!SHOW_PARTY_SEARCH) return <PrepView {...props} />;
  return (
    <>
      <div className="cook-mode">
        <div className="seg small">
          <button type="button" className={mode === 'prep' ? 'on' : ''} aria-pressed={mode === 'prep'} onClick={() => setMode('prep')}>来週の備蓄</button>
          <button type="button" className={mode === 'cook' ? 'on' : ''} aria-pressed={mode === 'cook'} onClick={() => setMode('cook')}>料理から編成を探す</button>
        </div>
      </div>
      {mode === 'prep' ? <PrepView {...props} /> : <PartySearch {...props} />}
    </>
  );
}

/** 来週の備蓄: 本命と控えの料理から、残しておく食材の数を出す */
function PrepView({ data, update }: Props) {
  useScrollMemory('cook:prep');
  const plan = data.cook;
  const prep = useMemo(() => prepPlan(plan), [plan]);
  const set = (fn: (c: CookPlan) => Partial<CookPlan>) => update((d) => ({ ...d, cook: { ...d.cook, ...fn(d.cook) } }));
  return (
    <main className="cook-layout">
      <div className="cook-col">
        <Step no={1} title="来週作りたい料理を選ぶ" />
        <div className="card">
          <p className="note cook-how">カレー・サラダ・デザートから、それぞれ本命を1つ選びます。食材が足りないときや鍋が小さいときのために、控えの料理も選べます。</p>
          <PrepPicks prep={prep}
            onMeals={(key, meals) => set((c) => ({ prep: editMeals(c, key, meals) }))}
            onMain={(key) => set((c) => ({ prep: setMain(c.prep, key) }))}
            onRemove={(key) => set((c) => ({ prep: togglePrep(c.prep, key) }))} />
          {prep.edited && <button type="button" className="link" onClick={() => set((c) => ({ prep: { ...c.prep, split: {} } }))}>食数を自動で分け直す</button>}
          <DishTiles dishes={prep.picks.map((p) => ({ key: p.dish.key, meals: p.meals }))} stock={plan.stock} onToggle={(key) => set((c) => ({ prep: togglePrep(c.prep, key) }))} />
        </div>
        <StockCard plan={plan} update={update} list={prep.rows.map((r) => ({ ing: r.ing, note: r.have < r.keep ? `あと${r.keep - r.have}` : '足りる' }))} />
      </div>
      <div className="cook-col">
        <Step no={3} title="残す数を見る" />
        <PrepResult prep={prep} plan={plan} onPrep={(fn) => set((c) => ({ prep: fn(c) }))} onLimit={(bagLimit) => set(() => ({ bagLimit }))} />
      </div>
    </main>
  );
}

/** 選んだ料理を種類ごとに並べ、食数と本命を変える */
function PrepPicks({ prep, onMeals, onMain, onRemove }: {
  prep: Prep; onMeals: (key: string, meals: number) => void; onMain: (key: string) => void; onRemove: (key: string) => void;
}) {
  return (Object.keys(DISH_CATEGORY_JA) as DishCategory[]).map((c) => {
    const list = prep.picks.filter((p) => p.dish.category === c).sort((a, b) => Number(b.main) - Number(a.main));
    if (list.length === 0) return null;
    return (
      <section key={c} className="prep-week">
        <h3>{DISH_CATEGORY_JA[c]}の週<small>合計{list.reduce((a, p) => a + p.meals, 0)}食</small></h3>
        <ul className="cook-dishes">
          {list.map(({ dish, main, meals }) => (
            <li key={dish.key}>
              <b>{list.length > 1 && <span className={'prep-role' + (main ? ' main' : '')}>{main ? '本命' : '控え'}</span>}{dish.name}</b>
              <NumberInput ariaLabel={`${dish.name}の食数`} value={meals} max={WEEK_MEALS} onChange={(v) => onMeals(dish.key, v ?? 0)} /><span>食</span>
              {!main && <button type="button" className="btn ghost small" aria-label={`${dish.name}を本命にする`} onClick={() => onMain(dish.key)}>本命にする</button>}
              <button type="button" className="icon" aria-label={`${dish.name}を外す`} onClick={() => onRemove(dish.key)}><Icon name="close" /></button>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
