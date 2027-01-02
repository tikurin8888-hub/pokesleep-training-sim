import { lazy, useMemo } from 'react';
import { useKept, useScrollMemory } from '../lib/useViewScroll';
import type { Act, AppData, CookPlan } from '../model';
import { DISH_CATEGORY_JA, type DishCategory } from '../data/recipes';
import { POT_UP_MAX, WEEK_MEALS, editMeals, prepPlan, setMain, togglePrep, trimToBag, type Prep } from '../lib/prep';
import { DishTiles, PotUps, type Pot } from './DishTiles';
import { Icon } from './Icon';
import { NumberInput } from './NumberInput';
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

/** 来週の備蓄: 本命と控えの料理から、要る食材の数と鍋拡張の回数を出す */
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
          <div className="pot-inputs">
            <NumberInput label="今の鍋の容量" value={plan.pot} min={1} max={999} allowEmpty placeholder="例: 69" from={69} onChange={(v) => set(() => ({ pot: v }))} />
            <NumberInput label="鍋拡張1回で増える数" value={plan.potUp} min={1} max={POT_UP_MAX} allowEmpty placeholder="例: 27" from={27} onChange={(v) => set(() => ({ potUp: v }))} />
          </div>
          <p className="note cook-how">{plan.pot === null || plan.potUp === null ? '2つとも入れると、料理ごとに鍋拡張が何回要るかを出します。' : ''}増える数は、料理パワーアップSのスキルLv1から順に 7・10・12・17・22・27・31 です。</p>
          <PrepPicks prep={prep} pot={plan}
            onMeals={(key, meals) => set((c) => ({ prep: editMeals(c, key, meals) }))}
            onMain={(key) => set((c) => ({ prep: setMain(c.prep, key) }))}
            onRemove={(key) => set((c) => ({ prep: togglePrep(c.prep, key) }))} />
          {prep.over > 0 && (
            <div className="prep-over">
              <p className="note warn">この食数だと、食材が{prep.keep}個になり、バッグの上限{plan.bagLimit}より{prep.over}個多いです。</p>
              <button type="button" className="btn ghost small" onClick={() => set((c) => ({ prep: trimToBag(c) }))}>{prep.picks.some((p) => !p.main && p.meals > 0) ? '控えから減らして、入るようにする' : '食数を減らして、入るようにする'}</button>
            </div>
          )}
          {prep.edited && <button type="button" className="link" onClick={() => set((c) => ({ prep: { ...c.prep, meals: null, split: {} } }))}>食数を自動で分け直す</button>}
          <DishTiles dishes={prep.picks.map((p) => ({ key: p.dish.key, meals: p.meals }))} stock={plan.stock} pot={plan} onToggle={(key) => set((c) => ({ prep: togglePrep(c.prep, key) }))} />
        </div>
      </div>
      <div className="cook-col">
        <StockCard plan={plan} update={update} list={prep.rows.map((r) => ({ ing: r.ing, need: r.keep, note: r.have < r.keep ? `あと${r.keep - r.have}` : '足りる' }))} />
        {prep.rows.length > 0 && <p className="note">「必要」は、1の食数を作るための数です。同じ種類の料理で使う分は足します。来週作るのは1種類だけなので、カレー・サラダ・デザートの間では一番多い数にします。</p>}
      </div>
    </main>
  );
}

/** 選んだ料理を種類ごとに並べ、食数と本命を変える */
function PrepPicks({ prep, pot, onMeals, onMain, onRemove }: {
  prep: Prep; pot: Pot; onMeals: (key: string, meals: number) => void; onMain: (key: string) => void; onRemove: (key: string) => void;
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
              <b>{list.length > 1 && <span className={'prep-role' + (main ? ' main' : '')}>{main ? '本命' : '控え'}</span>}{dish.name}<PotUps dish={dish} pot={pot} /></b>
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
