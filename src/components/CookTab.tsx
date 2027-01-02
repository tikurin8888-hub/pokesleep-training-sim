import { lazy, useMemo } from 'react';
import { useKept, useScrollMemory } from '../lib/useViewScroll';
import type { Act, AppData, CookPlan } from '../model';
import { DISH_CATEGORY_JA, type DishCategory } from '../data/recipes';
import { POT_STEPS, POT_UP_MAX, POT_UP_STEPS, WEEK_MEALS, editMeals, potSize, prepPlan, togglePrep, type Pot, type Prep } from '../lib/prep';
import { DishTiles, PotUps } from './DishTiles';
import { GatherCard } from './GatherCard';
import { Icon } from './Icon';
import { NumberInput } from './NumberInput';
import { StockCard, Step } from './StockCard';

/** 「料理から編成を探す」を出すか。集まる数の上振れ・下振れで使いにくいため、画面から外している（2027-01-03） */
const SHOW_PARTY_SEARCH: boolean = false;
const PartySearch = lazy(() => import('./PartySearch').then((m) => ({ default: m.PartySearch })));

/** イベントの鍋容量の倍率。これまでの開催は1.6倍と2倍 */
const POT_EVENTS = [1, 1.25, 1.5, 1.6, 2];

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

/** 来週の備蓄: 選んだ料理と食数から、要る食材の数と鍋拡張の回数を出す */
function PrepView({ data, update, onOpenBox }: Props) {
  useScrollMemory('cook:prep');
  const plan = data.cook;
  const prep = useMemo(() => prepPlan(plan), [plan]);
  const set = (fn: (c: CookPlan) => Partial<CookPlan>) => update((d) => ({ ...d, cook: { ...d.cook, ...fn(d.cook) } }));
  return (
    <main className="cook-layout">
      <div className="cook-col">
        <Step no={1} title="来週作りたい料理を選ぶ" />
        <div className="card">
          <p className="note cook-how">カレー・サラダ・デザートから、いくつでも選べます。作りたい食数も入れてください。</p>
          <div className="pot-inputs">
            <NumberInput label="今の鍋の容量" value={plan.pot} min={1} max={999} allowEmpty placeholder="例: 69" from={69} steps={POT_STEPS} onChange={(v) => set(() => ({ pot: v }))} />
            <NumberInput label="鍋拡張1回で増える数" value={plan.potUp} min={1} max={POT_UP_MAX} allowEmpty placeholder="例: 27" from={27} steps={POT_UP_STEPS} onChange={(v) => set(() => ({ potUp: v }))} />
            <div className={'ticket' + (plan.potTicket ? ' on' : '')}>
              <button type="button" role="switch" aria-checked={plan.potTicket} onClick={() => set((c) => ({ potTicket: !c.potTicket }))}>
                <span className="ticket-name">キャンチケ<small>鍋1.5倍</small></span>
                <span className="ticket-state">{plan.potTicket ? 'ON' : 'OFF'}</span>
              </button>
            </div>
            <label className="sel">
              <span className="num-label">イベントの鍋容量アップ</span>
              <select value={plan.potEvent} onChange={(ev) => set(() => ({ potEvent: Number(ev.target.value) }))}>
                {POT_EVENTS.map((x) => <option key={x} value={x}>{x === 1 ? 'なし' : `${x}倍`}</option>)}
              </select>
            </label>
          </div>
          {plan.pot !== null && (plan.potTicket || plan.potEvent > 1) && <p className="pot-now">拡張なしで入る食材は <b>{potSize(plan.pot, plan)}個</b>{plan.potUp !== null && <>、鍋拡張1回で <b>{potSize(plan.pot, plan, plan.potUp)}個</b></>}</p>}
          <p className="note cook-how">{plan.pot === null || plan.potUp === null ? '2つとも入れると、料理ごとに鍋拡張が何回要るかを出します。' : ''}増える数は、料理パワーアップSのスキルLv1から順に 7・10・12・17・22・27・31 です。</p>
          <PrepPicks prep={prep} pot={plan}
            onMeals={(key, meals) => set((c) => ({ prep: editMeals(c.prep, key, meals) }))}
            onRemove={(key) => set((c) => ({ prep: togglePrep(c.prep, key) }))} />
          {prep.picks.length > 0 && (
            <p className={'bag-room' + (prep.room !== null && prep.room < 0 ? ' warn' : '')}>
              この食数で要る食材は合計{prep.keep}個です。
              {prep.room === null ? '2でバッグの上限を入れると、あと何個入るかも出ます。'
                : prep.room < 0 ? <b>バッグの上限{plan.bagLimit}より{-prep.room}個多いです。</b>
                  : <b className="ok">バッグの上限{plan.bagLimit}まで、あと{prep.room}個入れられます。</b>}
            </p>
          )}
          <DishTiles dishes={prep.picks.map((p) => ({ key: p.dish.key, meals: p.meals }))} stock={plan.stock} pot={plan} onToggle={(key) => set((c) => ({ prep: togglePrep(c.prep, key) }))} />
        </div>
      </div>
      <div className="cook-col">
        <StockCard plan={plan} update={update} list={prep.rows.map((r) => ({ ing: r.ing, need: r.keep, note: r.have < r.keep ? `あと${r.keep - r.have}` : '足りる' }))} />
        {prep.rows.length > 0 && <p className="note">「必要」は、1の食数を作るための数です。同じ種類の料理で使う分は足します。来週作るのは1種類だけなので、カレー・サラダ・デザートの間では一番多い数にします。</p>}
        <Step no={3} title="優先して集める食材" />
        <GatherCard data={data} rows={prep.rows} onOpenBox={() => onOpenBox()} />
      </div>
    </main>
  );
}

/** 選んだ料理を種類ごとに並べ、食数を変える */
function PrepPicks({ prep, pot, onMeals, onRemove }: {
  prep: Prep; pot: Pot; onMeals: (key: string, meals: number) => void; onRemove: (key: string) => void;
}) {
  return (Object.keys(DISH_CATEGORY_JA) as DishCategory[]).map((c) => {
    const list = prep.picks.filter((p) => p.dish.category === c);
    if (list.length === 0) return null;
    return (
      <section key={c} className="prep-week">
        <h3>{DISH_CATEGORY_JA[c]}の週<small>合計{list.reduce((a, p) => a + p.meals, 0)}食</small></h3>
        <ul className="cook-dishes">
          {list.map(({ dish, meals }) => (
            <li key={dish.key}>
              <b>{dish.name}<PotUps dish={dish} pot={pot} /></b>
              <NumberInput ariaLabel={`${dish.name}の食数`} value={meals} max={WEEK_MEALS} onChange={(v) => onMeals(dish.key, v ?? 0)} /><span>食</span>
              <button type="button" className="icon" aria-label={`${dish.name}を外す`} onClick={() => onRemove(dish.key)}><Icon name="close" /></button>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
