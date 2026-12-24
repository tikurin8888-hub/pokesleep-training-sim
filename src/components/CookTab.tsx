import { useEffect, useMemo, useState } from 'react';
import { boxOf, type AppData, type CookPlan, type IvEntry } from '../model';
import { DISHES, DISH_CATEGORY_JA, type Dish, type DishCategory } from '../data/recipes';
import { INGREDIENT_EMOJI, INGREDIENT_JA, INGREDIENT_SHORT } from '../data/expectLabels';
import { jaName, pokemonInfo } from '../lib/expect';
import { INGREDIENTS, PARTY_SIZE, findParty, membersOf, needsOf, type Party, type PartyMember } from '../lib/party';
import { MAX_STOCK } from '../lib/screenshot';
import { useViewScroll } from '../lib/useViewScroll';
import type { PokemonType } from '../data/types';
import { IngIcon } from './IvCard';
import { Icon } from './Icon';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';
import { StockShot } from './StockShot';

type View = 'dish' | 'party';
const CATEGORIES = Object.keys(DISH_CATEGORY_JA) as DishCategory[];
const byKey = new Map(DISHES.map((d) => [d.key, d]));
const total = (d: Dish) => Object.values(d.ingredients).reduce((a, x) => a + x, 0);

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 });
/** 日数の表示。1日未満は「1日以内」 */
const fDays = (d: number) => (d === Infinity ? '集まらない' : d <= 0 ? 'そろっている' : d <= 1 ? '1日以内' : `約${f1(d)}日`);
/** バッグの上限で遅れる分も入れた日数 */
const totalDays = (p: Party) => p.days + (p.bag?.delay ?? 0);
const Ing = ({ name }: { name: string }) => <IngIcon name={name} label={INGREDIENT_JA[name]} emoji={INGREDIENT_EMOJI[name]} />;

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  onOpenBox: (id?: string) => void;
}

/** 作りたい料理と手持ちの食材から、不足分を一番早く集められる5匹を探す */
export function CookTab({ data, update, onOpenBox }: Props) {
  const plan = data.cook;
  const [view, setView] = useViewScroll<View>('dish');
  const set = (p: Partial<CookPlan>) => update((d) => ({ ...d, cook: { ...d.cook, ...p } }));

  const box = useMemo(() => boxOf(data.ivEntries), [data.ivEntries]);
  const byId = useMemo(() => new Map(box.map((e) => [e.id, e])), [box]);
  const members = useMemo(() => membersOf(box, data.expect, plan.level), [box, data.expect, plan.level]);
  const needs = useMemo(() => needsOf(plan), [plan]);
  // ＋−を続けて押す間も止まらないよう、編成の計算は手が止まってから行う
  const [later, setLater] = useState(plan);
  useEffect(() => {
    const t = window.setTimeout(() => setLater(plan), 250);
    return () => window.clearTimeout(t);
  }, [plan]);
  const party = useMemo(() => findParty(members, later), [members, later]);
  const busy = later !== plan;

  const dishes = plan.dishes.filter((x) => byKey.has(x.key));
  const fixed = plan.fixed.filter((id) => byId.has(id));
  const excluded = plan.excluded.filter((id) => byId.has(id));
  const others = INGREDIENTS.filter((x) => !needs.some((n) => n.ing === x));
  const held = Object.values(plan.stock).reduce((a, x) => a + x, 0);
  const lacking = needs.some((n) => n.short > 0);

  const setMeals = (key: string, meals: number) => set({ dishes: dishes.map((x) => (x.key === key ? { ...x, meals } : x)) });
  const stockInput = (ing: string, note?: string) => (
    <div key={ing} className="stock-cell">
      <span className="stock-name"><Ing name={ing} />{INGREDIENT_SHORT[ing]}{note && <small className={note === '足りる' ? 'ok' : 'warn'}>{note}</small>}</span>
      <NumberInput value={plan.stock[ing] ?? 0} max={MAX_STOCK} onChange={(v) => set({ stock: { ...plan.stock, [ing]: v ?? 0 } })} />
    </div>
  );

  return (
    <>
      <nav className="views">
        <button type="button" className={view === 'dish' ? 'on' : ''} onClick={() => setView('dish')}>料理と手持ち</button>
        <button type="button" className={view === 'party' ? 'on' : ''} onClick={() => setView('party')}>おすすめの編成</button>
      </nav>
      <main className="layout cook-layout">
        <section className={'col-main' + (view === 'dish' ? ' active' : '')}>
          <h2>作りたい料理</h2>
          <div className="card">
            <label className="sel">
              <span className="num-label">料理を追加（かっこ内は1食の食材数）</span>
              <select value="" onChange={(ev) => { if (ev.target.value) set({ dishes: [...dishes, { key: ev.target.value, meals: 7 }] }); }}>
                <option value="">料理を選ぶ</option>
                {CATEGORIES.map((c) => (
                  <optgroup key={c} label={DISH_CATEGORY_JA[c]}>
                    {DISHES.filter((d) => d.category === c && !dishes.some((x) => x.key === d.key)).sort((a, b) => total(b) - total(a))
                      .map((d) => <option key={d.key} value={d.key}>{d.name}（{total(d)}）</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            {dishes.length > 0 ? (
              <ul className="cook-dishes">
                {dishes.map(({ key, meals }) => {
                  const d = byKey.get(key)!;
                  return (
                    <li key={key}>
                      <div className="cook-dish">
                        <b>{d.name}</b>
                        <span className="ing-list">
                          {Object.entries(d.ingredients).map(([k, n]) => <span key={k} className="ing" title={INGREDIENT_JA[k]}><Ing name={k} />{n}</span>)}
                        </span>
                      </div>
                      <NumberInput label="食数" value={meals} min={1} max={99} onChange={(v) => setMeals(key, v ?? 1)} />
                      <button type="button" className="icon danger" aria-label={`${d.name}を外す`} onClick={() => set({ dishes: dishes.filter((x) => x.key !== key) })}><Icon name="trash" /></button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="note cook-gap">料理はいくつでも入れられます。1日3食なので、1週間で21食です。</p>}
          </div>

          <h2>手持ちの食材</h2>
          <div className="card">
            <StockShot stock={plan.stock} onChange={(fn) => update((d) => ({ ...d, cook: { ...d.cook, stock: fn(d.cook.stock) } }))} onLimit={(bagLimit) => set({ bagLimit })} />
            <div className="bag-row">
              <NumberInput label="バッグの上限（空なら考えない）" value={plan.bagLimit} min={1} max={MAX_STOCK} step={10} allowEmpty placeholder="例: 800" onChange={(v) => set({ bagLimit: v })} />
              <span className={'bag-now' + (plan.bagLimit != null && held > plan.bagLimit ? ' warn' : '')}><small className="muted">今の合計</small><b>{held}{plan.bagLimit != null && `/${plan.bagLimit}`}</b></span>
            </div>
            {needs.length > 0 && (
              <div className="stock-grid">
                {needs.map((n) => stockInput(n.ing, n.short > 0 ? `あと${n.short}` : '足りる'))}
              </div>
            )}
            <details open={needs.length === 0}>
              <summary>{needs.length > 0 ? '今回使わない食材' : '食材を入れる'}</summary>
              <div className="stock-grid">{others.map((x) => stockInput(x))}</div>
            </details>
          </div>
          {lacking && (
            <button type="button" className="btn cook-go" onClick={() => setView('party')}>
              おすすめの編成を見る{party && !busy && totalDays(party) < Infinity ? `（${fDays(totalDays(party))}）` : ''}
            </button>
          )}
        </section>

        <section className={'col-side' + (view === 'party' ? ' active' : '')}>
          <h2>おすすめの編成</h2>
          <div className="card">
            <div className="seg small">
              <button type="button" className={plan.level === 'current' ? 'on' : ''} aria-pressed={plan.level === 'current'} onClick={() => set({ level: 'current' })}>今のLv</button>
              <button type="button" className={plan.level === 'target' ? 'on' : ''} aria-pressed={plan.level === 'target'} onClick={() => set({ level: 'target' })}>目標Lv（進化後）</button>
            </div>
            <label className="check cook-gap"><input type="checkbox" checked={plan.rotate} onChange={(ev) => set({ rotate: ev.target.checked })} />途中で入れ替えて、6匹以上で集める</label>
            <label className="sel cook-gap">
              <span className="num-label">必ず入れる子（{fixed.length}/{PARTY_SIZE - 1}）</span>
              <select value="" disabled={fixed.length >= PARTY_SIZE - 1} onChange={(ev) => { const id = ev.target.value; if (id) set({ fixed: [...fixed, id], excluded: excluded.filter((x) => x !== id) }); }}>
                <option value="">ヒーラーなどを選ぶ</option>
                {[...box].sort((a, b) => b.currentLv - a.currentLv).filter((e) => !fixed.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{jaName(e.pokemon)} Lv{e.currentLv}{e.memo ? `・${e.memo}` : ''}</option>)}
              </select>
            </label>
            <Chips title="必ず入れる" ids={fixed} byId={byId} onRemove={(id) => set({ fixed: fixed.filter((x) => x !== id) })} />
            <Chips title="使わない" ids={excluded} byId={byId} onRemove={(id) => set({ excluded: excluded.filter((x) => x !== id) })} />
          </div>

          {box.length === 0 ? (
            <div className="card box-hint">
              <p>ボックスに登録したポケモンの中から探します。先にポケモンを登録してください。</p>
              <button type="button" className="btn" onClick={() => onOpenBox()}>ボックスを開く</button>
            </div>
          ) : dishes.length === 0 ? (
            <div className="card box-hint"><p className="muted">作りたい料理を入れると、食材を一番早く集められる5匹が出ます。</p></div>
          ) : !lacking ? (
            <div className="card box-hint"><p className="ok">手持ちの食材だけで、全部作れます。</p></div>
          ) : party ? (
            <div className={busy ? 'trial-busy' : ''}>
              <PartyView party={party} stock={later.stock} byId={byId} level={plan.level} fixed={fixed}
                onFix={(id) => set({ fixed: fixed.includes(id) ? fixed.filter((x) => x !== id) : [...fixed, id] })}
                onExclude={(id) => set({ excluded: [...excluded, id] })} />
            </div>
          ) : (
            <div className="card box-hint"><p className="warn">候補の子がいません。「使わない」にした子を戻してください。</p></div>
          )}
          <p className="note rank-note">
            1日に集まる数は期待値です。編成の中のげんき回復・おてつだいボーナス・食材を集めるスキルを含みます。睡眠時間やフィールドは「設定」タブの値です。
            食材ゲットは、全種類が同じ確率で出るとして計算しています。ゆびをふる・スキルコピーの食材と、鍋の大きさは計算に入れていません。
            バッグの上限を入れたときは、1日3食、作れる料理から作りながら集める前提です。
          </p>
        </section>
      </main>
    </>
  );
}

function Chips({ title, ids, byId, onRemove }: { title: string; ids: string[]; byId: Map<string, IvEntry>; onRemove: (id: string) => void }) {
  if (ids.length === 0) return null;
  return (
    <div className="cook-chips">
      <span className="muted small-note">{title}</span>
      {ids.map((id) => {
        const e = byId.get(id)!;
        return <button key={id} type="button" className="chip" aria-label={`${jaName(e.pokemon)}を「${title}」から外す`} onClick={() => onRemove(id)}>{jaName(e.pokemon)} Lv{e.currentLv}<Icon name="close" size={14} /></button>;
      })}
    </div>
  );
}

/** バッグに入りきるか、入りきらないなら何をどれだけ空けるか */
function BagNote({ party, stock }: { party: Party; stock: Record<string, number> }) {
  const bag = party.bag!;
  if (bag.fits) return <p className="note ok">バッグに最後まで入りきります。</p>;
  const room = Math.max(0, Math.floor(bag.limit - bag.need));
  const cut = bag.spare - room;
  // 今持っている分のうち、今回の料理で余るもの
  const spare = Object.entries(stock).map(([k, n]) => ({ k, n: n - (party.rows.find((r) => r.ing === k)?.need ?? 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  return (
    <div className="bag-note">
      <p>
        <b className="warn">{cut > 0 ? `使わない食材を${cut}個減らしてください。` : '集めている間にバッグがいっぱいになります。'}</b>
        余りは{room}個まで置けます（今は{bag.spare}個{Math.round(bag.spareIn) > 0 && `、集める間に1日約${Math.round(bag.spareIn)}個増えます`}）。料理の追加食材に使うなどして減らせます。
      </p>
      {spare.length > 0 && (
        <div className="ing-list"><small className="muted">今ある余り</small>{spare.map(({ k, n }) => <span key={k} className="ing" title={INGREDIENT_JA[k]}><Ing name={k} />{n}</span>)}</div>
      )}
      {bag.delay === Infinity
        ? <p className="warn">余りを空けても、必要な食材がバッグに入りきりません。料理か食数を減らしてください。</p>
        : bag.delay >= 0.05 && <p className="warn">必要な食材だけでもバッグがいっぱいになるため、約{f1(bag.delay)}日遅れます（日数に含めています）。</p>}
    </div>
  );
}

function PartyView({ party, stock, byId, level, fixed, onFix, onExclude }: {
  party: Party; stock: Record<string, number>; byId: Map<string, IvEntry>; level: CookPlan['level']; fixed: string[];
  onFix: (id: string) => void; onExclude: (id: string) => void;
}) {
  const rows = party.rows.filter((r) => r.short > 0).sort((a, b) => b.days - a.days);
  const none = rows.filter((r) => r.noSource);
  const except = none.length > 0 && none.length < rows.length;
  const main = except ? rows.filter((r) => !r.noSource) : rows;
  const names = none.map((r) => INGREDIENT_JA[r.ing]).join('・');
  const leftOut = rows.filter((r) => r.leftOut).map((r) => INGREDIENT_JA[r.ing]).join('・');
  const max = Math.max(...main.filter((r) => r.days < Infinity).map((r) => r.days), 0);
  const label = (id: string) => {
    const e = byId.get(id);
    const key = level === 'target' && e?.evolveTo ? e.evolveTo : e?.pokemon ?? '';
    return e ? { name: jaName(key), lv: level === 'target' ? e.targetLv : e.currentLv, type: (pokemonInfo(key)?.type ?? null) as PokemonType | null, memo: e.memo } : null;
  };
  const row = (m: PartyMember) => {
    const p = label(m.id);
    if (!p) return null;
    const isFixed = fixed.includes(m.id);
    const sub = m.sub && label(m.sub.id);
    return (
      <li key={m.id} className="rank-row">
        <div className="rank-main">
          <Moon type={p.type} size={40} />
          <span className="rank-who">
            <span><b>{p.name}</b> <small className="muted">Lv{p.lv}{p.memo ? `・${p.memo}` : ''}</small></span>
            <span className="ing-list">
              {m.ings.length > 0 ? m.ings.map((x) => <span key={x.ing} className="ing" title={INGREDIENT_JA[x.ing]}><Ing name={x.ing} />{f1(x.count)}</span>) : <small className="muted">不足している食材は集めない</small>}
            </span>
          </span>
        </div>
        <div className="rank-act">
          <small className="muted cook-sub">{sub && <>代わり: {sub.name} Lv{sub.lv}<br />（{fDays(m.sub!.days)}）</>}</small>
          {!isFixed && <button type="button" className="btn ghost small" onClick={() => onExclude(m.id)}>使わない</button>}
          <button type="button" className={'btn small' + (isFixed ? '' : ' ghost')} aria-pressed={isFixed} disabled={!isFixed && fixed.length >= PARTY_SIZE - 1} onClick={() => onFix(m.id)}>{isFixed ? '固定中' : '固定する'}</button>
        </div>
      </li>
    );
  };
  return (
    <>
      <div className="card">
        <div className="cook-hero">
          <span className="muted">{except ? `${none.map((r) => INGREDIENT_SHORT[r.ing]).join('・')}以外がそろうまで` : '全部そろうまで'}</span>
          <b className={totalDays(party) === Infinity ? 'warn' : ''}>{party.bag?.delay === Infinity ? '入りきらない' : fDays(totalDays(party))}</b>
        </div>
        {none.length > 0 && <p className="note warn">{names}を集める子が、候補の中にいません。食材ゲットでたまに出る分だけです。</p>}
        {none.length === 0 && rows.length > 1 && <p className="note">{party.phases.length > 1 ? '最後にそろう' : '一番遅い'}のは{INGREDIENT_JA[rows[0].ing]}です。</p>}
        {leftOut && <p className="note warn">{leftOut}を集める子は、枠が足りずこの5匹に入っていません。固定する子を減らすか、上の「途中で入れ替えて」を使うと早くなることがあります。</p>}
        {party.bag && <BagNote party={party} stock={stock} />}
      </div>
      {party.phases.map((ph, i) => {
        const prev = party.phases[i - 1]?.members.map((m) => m.id) ?? [];
        const now = ph.members.map((m) => m.id);
        const names = (ids: string[]) => ids.flatMap((id) => { const p = label(id); return p ? [`${p.name} Lv${p.lv}`] : []; }).join('・');
        const stay = prev.filter((id) => now.includes(id));
        const out = prev.filter((id) => !now.includes(id));
        // この期間で多く集める食材（不足に対する割合の大きい順）
        const aim = main
          .map((r) => ({ r, part: (ph.members.reduce((a, m) => a + (m.ings.find((x) => x.ing === r.ing)?.count ?? 0), 0) * ph.days) / r.short }))
          .filter((x) => x.part >= 0.3).sort((a, b) => b.part - a.part).slice(0, 4);
        return (
          <div key={now.join()} className="cook-phase">
            {party.phases.length > 1 && (
              <>
                <h3>{i + 1}. {i === 0 ? 'まず入れる5匹' : 'ここで入れ替え'}<span>約{f1(ph.days)}日</span></h3>
                {aim.length > 0 && (
                  <p className="cook-aim"><small className="muted">ねらい</small>{aim.map(({ r }) => <span key={r.ing} className="ing"><Ing name={r.ing} />{INGREDIENT_SHORT[r.ing]}<small className="muted">（手持ち{r.stock}/{r.need}）</small></span>)}</p>
                )}
                {out.length > 0 && <p className="note">外す: {names(out)}</p>}
                {stay.length > 0 && <p className="note">続けて使う: {names(stay)}</p>}
              </>
            )}
            <ul className="rank-list cook-party">{ph.members.filter((m) => !prev.includes(m.id)).map(row)}</ul>
          </div>
        );
      })}
      <div className="card cook-each">
        <b>食材ごとの日数</b>
        <ul className="cook-rows">
          {[...main, ...(except ? none : [])].map((r, i) => (
            <li key={r.ing}>
              <span className="stock-name"><Ing name={r.ing} />{INGREDIENT_SHORT[r.ing]}</span>
              <span className="cook-bar"><i className={i === 0 ? 'slow' : ''} style={{ width: r.days === Infinity || (except && r.noSource) ? 0 : `${(r.days / max) * 100}%` }} /></span>
              <b className={r.noSource || r.days === Infinity ? 'warn' : ''}>{r.noSource ? '集める子なし' : fDays(r.days)}</b>
              <small className="muted">あと{r.short}個（手持ち{r.stock}/必要{r.need}）・{party.phases.length > 1 ? '平均で' : ''}1日{f1(r.perDay)}個</small>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
