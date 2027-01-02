import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useKept, useScrollMemory } from '../lib/useViewScroll';
import { boxOf, ivSnapshot, type Act, type AppData, type CookPlan, type ExpectSettings, type IvEntry } from '../model';
import { DISHES, type Dish } from '../data/recipes';
import { INGREDIENT_JA, INGREDIENT_SHORT } from '../data/expectLabels';
import { jaName, pokemonInfo } from '../lib/expect';
import { INGREDIENTS, PARTY_SIZE, cookOnce, membersOf, needsOf, searchParty, type Party, type Phase } from '../lib/party';
import { prepPlan, togglePrep } from '../lib/prep';
import { getResult, hash, setResult } from '../lib/results';
import { MAX_STOCK } from '../lib/screenshot';
import type { PokemonType } from '../data/types';
import { DishTiles, Ing, toggled } from './DishTiles';
import { Icon } from './Icon';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';
import { PrepResult } from './PrepResult';
import { StockShot } from './StockShot';

const byKey = new Map(DISHES.map((d) => [d.key, d]));

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 });
/** 日数の表示。1日未満は「1日以内」 */
const fDays = (d: number) => (d === Infinity ? '集まらない' : d <= 0 ? 'そろっている' : d <= 1 ? '1日以内' : `約${f1(d)}日`);
/** バッグの上限で遅れる分も入れた日数 */
const totalDays = (p: Party) => p.days + (p.bag?.delay ?? 0);

/** 1日の数。10以上は四捨五入して読みやすくする */
const fPer = (n: number) => (n >= 10 ? String(Math.round(n)) : f1(n));

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  act: Act;
  onOpenBox: (id?: string) => void;
}

interface Found { key: string; party: Party | null; failed?: boolean }

/** 編成を探す。長くかかるので、操作を止めないように少しずつ進め、同じ条件の結果は端末に覚えておく。計算中は前の結果を返す */
function useParty(box: IvEntry[], s: ExpectSettings, plan: CookPlan): { party: Party | null; failed: boolean; busy: boolean } {
  const key = useMemo(() => 'party|' + hash(JSON.stringify([box.map((e) => [e.id, ivSnapshot(e)]), { ...s, sortBy: '', sortLevel: '' }, { ...plan, prep: undefined }])), [box, s, plan]);
  const live = useRef({ box, s, plan });
  useEffect(() => { live.current = { box, s, plan }; });
  const [done, setDone] = useState<Found | null>(null);
  const found = getResult<Found>(key) ?? done;
  useEffect(() => {
    if (getResult(key)) return;
    let run: ReturnType<typeof searchParty> | null = null;
    let t = window.setTimeout(function step() {
      try {
        const now = live.current;
        run ??= searchParty(membersOf(now.box, now.s, now.plan.level), now.plan);
        const until = performance.now() + 30;
        for (;;) {
          const r = run.next();
          if (r.done) { const next = { key, party: r.value }; setResult(key, next); setDone(next); return; }
          if (performance.now() > until) break;
        }
      } catch { setDone({ key, party: null, failed: true }); return; }
      t = window.setTimeout(step, 0);
    }, 0);
    return () => window.clearTimeout(t);
  }, [key]);
  return { party: found?.party ?? null, failed: !!found?.failed, busy: found?.key !== key };
}

function Step({ no, title, children }: { no: number; title: string; children?: ReactNode }) {
  return <h2 className="cook-step"><span aria-hidden="true">{no}</span>{title}{children}</h2>;
}

/** 作りたい料理と手持ちの食材から、不足分を一番早く集められる編成を探す */
export function CookTab({ data, update, act, onOpenBox }: Props) {
  const plan = data.cook;
  const set = (p: Partial<CookPlan>) => update((d) => ({ ...d, cook: { ...d.cook, ...p } }));

  const box = useMemo(() => boxOf(data.ivEntries), [data.ivEntries]);
  const byId = useMemo(() => new Map(box.map((e) => [e.id, e])), [box]);
  const needs = useMemo(() => needsOf(plan), [plan]);
  const [mode, setMode] = useKept<'cook' | 'prep'>('cook', 'cook');
  useScrollMemory(`cook:${mode}`);
  const prep = useMemo(() => prepPlan(plan), [plan]);
  // ＋−を続けて押す間も止まらないよう、編成の計算は手が止まってから行う
  const [later, setLater] = useState(plan);
  useEffect(() => {
    const t = window.setTimeout(() => setLater(plan), 250);
    return () => window.clearTimeout(t);
  }, [plan]);
  const { party, failed, busy: searching } = useParty(box, data.expect, later);
  const busy = searching || later !== plan;

  const dishes = plan.dishes.filter((x) => byKey.has(x.key));

  const fixed = plan.fixed.filter((id) => byId.has(id));
  const excluded = plan.excluded.filter((id) => byId.has(id));
  const held = Object.values(plan.stock).reduce((a, x) => a + x, 0);
  const lacking = needs.some((n) => n.short > 0);

  const setMeals = (key: string, meals: number) => set({ dishes: dishes.map((x) => (x.key === key ? { ...x, meals } : x)) });
  const toggleDish = (key: string) => set({ dishes: toggled(dishes, key) });
  /** 1食作った: 食材と残りの食数を減らす */
  const cooked = (d: Dish) => {
    const { plan: after, lack } = cookOnce(plan, d.key);
    const left = after.dishes.find((x) => x.key === d.key)?.meals ?? 0;
    act((x) => ({ ...x, cook: cookOnce(x.cook, d.key).plan }),
      `${d.name}を1食作りました（${left > 0 ? `残り${left}食` : '全部作り終わり'}）${lack.length > 0 ? `。${lack.map((k) => INGREDIENT_SHORT[k]).join('・')}は入力より多く使ったので0にしました` : ''}`);
  };
  const stockInput = (ing: string, note?: string) => (
    <div key={ing} className="stock-cell">
      <span className="stock-name"><Ing name={ing} />{INGREDIENT_SHORT[ing]}{note && <small className={note === '足りる' ? 'ok' : 'warn'}>{note}</small>}</span>
      <NumberInput value={plan.stock[ing] ?? 0} max={MAX_STOCK} onChange={(v) => set({ stock: { ...plan.stock, [ing]: v ?? 0 } })} />
    </div>
  );

  const stockCard = (list: { ing: string; note: string }[]) => (
    <>
      <Step no={2} title="手持ちの食材を入れる">{held > 0 && <small>合計 {held}{plan.bagLimit != null && `/${plan.bagLimit}`}</small>}</Step>
      <div className="card">
        <p className="note cook-how">ゲームの「バッグ → 食材」の画面をスクショして入れます。入れると、足りない分だけを計算します。</p>
        <StockShot stock={plan.stock} onChange={(fn) => update((d) => ({ ...d, cook: { ...d.cook, stock: fn(d.cook.stock) } }))} onLimit={(bagLimit) => set({ bagLimit })} />
        {held > 0 && list.length > 0 && <div className="stock-grid">{list.map((x) => stockInput(x.ing, x.note))}</div>}
        <details>
          <summary>{held > 0 && list.length > 0 ? 'ほかの食材とバッグの上限' : '手で入れる・直す'}</summary>
          <NumberInput className="bag-limit" label="バッグの上限（スクショから自動で入ります）" value={plan.bagLimit} min={1} max={MAX_STOCK} step={10} allowEmpty placeholder="例: 800" onChange={(v) => set({ bagLimit: v })} />
          <div className="stock-grid">{(held > 0 ? INGREDIENTS.filter((x) => !list.some((n) => n.ing === x)) : INGREDIENTS).map((x) => stockInput(x))}</div>
        </details>
      </div>
    </>
  );

  const modes = (
    <div className="cook-mode">
      <div className="seg small">
        <button type="button" className={mode === 'cook' ? 'on' : ''} aria-pressed={mode === 'cook'} onClick={() => setMode('cook')}>料理から編成を探す</button>
        <button type="button" className={mode === 'prep' ? 'on' : ''} aria-pressed={mode === 'prep'} onClick={() => setMode('prep')}>来週の備蓄</button>
      </div>
    </div>
  );

  if (mode === 'prep') {
    return (
      <>
        {modes}
        <main className="cook-layout">
          <div className="cook-col">
            <Step no={1} title="来週作りたい料理を選ぶ" />
            <div className="card">
              <p className="note cook-how">来週がどの種類でも困らないように、カレー・サラダ・デザートから1つずつ選びます。</p>
              <DishTiles dishes={prep.dishes.map((d) => ({ key: d.key, meals: 1 }))} stock={plan.stock}
                onToggle={(key) => set({ prep: { ...plan.prep, dishes: togglePrep(prep.dishes.map((d) => d.key), key) } })} />
            </div>
            {stockCard(prep.rows.map((r) => ({ ing: r.ing, note: r.have < r.keep ? `あと${r.keep - r.have}` : '足りる' })))}
          </div>
          <div className="cook-col">
            <Step no={3} title="残す数を見る" />
            <PrepResult prep={prep} plan={plan} onMeals={(meals) => set({ prep: { dishes: plan.prep.dishes, meals } })} onLimit={(bagLimit) => set({ bagLimit })} />
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      {modes}
      <main className="cook-layout">
        <div className="cook-col">
          <Step no={1} title="作りたい料理を選ぶ" />
          <div className="card">
            {dishes.length > 0 && (
              <ul className="cook-dishes">
                {dishes.map(({ key, meals }) => {
                  const d = byKey.get(key)!;
                  return (
                    <li key={key}>
                      <b>{d.name}</b>
                      <NumberInput value={meals} min={1} max={99} onChange={(v) => setMeals(key, v ?? 1)} /><span>食</span>
                      <button type="button" className="btn ghost small" aria-label={`${d.name}を1食作った`} onClick={() => cooked(d)}>作った</button>
                      <button type="button" className="icon" aria-label={`${d.name}を外す`} onClick={() => toggleDish(key)}><Icon name="close" /></button>
                    </li>
                  );
                })}
              </ul>
            )}
            {dishes.length > 0 && <p className="note">ゲームで1食作るたびに「作った」を押すと、手持ちの食材と残りの食数が減ります。</p>}
            <DishTiles dishes={dishes} stock={plan.stock} onToggle={toggleDish} />
          </div>

          {stockCard(needs.map((n) => ({ ing: n.ing, note: n.short > 0 ? `あと${n.short}` : '足りる' })))}
        </div>

        <div className="cook-col">
          <Step no={3} title={!party || !lacking ? 'おすすめの編成を見る' : party.phases.length > 1 ? 'この順に編成を入れ替える' : 'この編成で集める'} />
          {box.length === 0 ? (
            <div className="card box-hint">
              <p>ボックスに登録したポケモンの中から選びます。先にポケモンを登録してください。</p>
              <button type="button" className="btn" onClick={() => onOpenBox()}>ボックスを開く</button>
            </div>
          ) : dishes.length === 0 ? (
            <div className="card box-hint"><p className="muted">1で料理を選ぶと、足りない食材を一番早く集められるポケモンがここに出ます。</p></div>
          ) : !lacking ? (
            <div className="card box-hint"><p className="ok">手持ちの食材だけで、全部作れます。</p></div>
          ) : party ? (
            <div className={busy ? 'trial-busy' : ''}>
              <PartyView party={party} stock={later.stock} noStock={held === 0} someExcluded={excluded.length > 0} byId={byId} level={plan.level} fixed={fixed}
                onFix={(id) => set({ fixed: fixed.includes(id) ? fixed.filter((x) => x !== id) : [...fixed, id] })}
                onExclude={(id) => set({ excluded: [...excluded, id] })} />
            </div>
          ) : busy ? (
            <div className="card box-hint"><p className="muted">計算中…</p></div>
          ) : failed ? (
            <div className="card box-hint"><p className="warn">データが足りず計算できません。</p></div>
          ) : (
            <div className="card box-hint"><p className="warn">候補の子がいません。下の「条件を変える」で「使わない」にした子を戻してください。</p></div>
          )}
          {box.length > 0 && dishes.length > 0 && (
            <details className="card cook-more" open={!party && lacking && !busy}>
              <summary>条件を変える{fixed.length + excluded.length > 0 && `（必ず入れる${fixed.length}・使わない${excluded.length}）`}</summary>
              <div className="seg small">
                <button type="button" className={plan.level === 'current' ? 'on' : ''} aria-pressed={plan.level === 'current'} onClick={() => set({ level: 'current' })}>今のLvで計算</button>
                <button type="button" className={plan.level === 'target' ? 'on' : ''} aria-pressed={plan.level === 'target'} onClick={() => set({ level: 'target' })}>育てた後（目標Lv）</button>
              </div>
              <label className="check cook-gap"><input type="checkbox" checked={plan.rotate} onChange={(ev) => set({ rotate: ev.target.checked })} />途中でポケモンを入れ替えてもよい</label>
              <label className="sel cook-gap">
                <span className="num-label">必ず入れる子（{fixed.length}/{PARTY_SIZE - 1}）</span>
                <select value="" disabled={fixed.length >= PARTY_SIZE - 1} onChange={(ev) => { const id = ev.target.value; if (id) set({ fixed: [...fixed, id], excluded: excluded.filter((x) => x !== id) }); }}>
                  <option value="">ヒーラーなどを選ぶ</option>
                  {[...box].sort((a, b) => b.currentLv - a.currentLv).filter((e) => !fixed.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{jaName(e.pokemon)} Lv{e.currentLv}{e.memo ? `・${e.memo}` : ''}</option>)}
                </select>
              </label>
              <Chips title="必ず入れる" ids={fixed} byId={byId} onRemove={(id) => set({ fixed: fixed.filter((x) => x !== id) })} />
              <Chips title="使わない" ids={excluded} byId={byId} onRemove={(id) => set({ excluded: excluded.filter((x) => x !== id) })} />
              <p className="note cook-gap">
                集まる数は、おてつだいで集める1日の期待値です。げんき回復とおてつだいボーナスの効果は含みます。睡眠時間やフィールドは「設定」タブの値です。
                食材ゲットなどメインスキルで集まる食材は、日によって差が大きいので数えません。鍋の大きさも入れていません。バッグの上限は、1日3食、作れる料理から作る前提で見ています。
              </p>
            </details>
          )}
        </div>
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

/** バッグに入りきらないとき、何をどれだけ減らすか */
function BagNote({ party, stock }: { party: Party; stock: Record<string, number> }) {
  const bag = party.bag!;
  if (bag.fits) return null;
  const cut = bag.spare - Math.max(0, Math.floor(bag.limit - bag.need));
  // 今持っている分のうち、今回の料理で余るもの
  const spare = Object.entries(stock).map(([k, n]) => ({ k, n: n - (party.rows.find((r) => r.ing === k)?.need ?? 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  return (
    <div className="bag-note">
      <p><b className="warn">{cut > 0 ? `先に、余っている食材を${cut}個減らしてください。` : '途中でバッグがいっぱいになります。'}</b>{cut > 0 ? 'このままではバッグに入りきりません。' : '余った食材は、'}料理の追加食材に使うと減らせます。</p>
      {spare.length > 0 && <div className="ing-list"><small className="muted">余り</small>{spare.map(({ k, n }) => <span key={k} className="ing" title={INGREDIENT_JA[k]}><Ing name={k} />{n}</span>)}</div>}
      {bag.delay === Infinity
        ? <p className="warn">余りを減らしても、必要な食材がバッグに入りきりません。料理か食数を減らしてください。</p>
        : bag.delay >= 0.05 && <p className="warn">必要な食材だけでもバッグがいっぱいになるため、約{f1(bag.delay)}日遅れます（日数に含めています）。</p>}
    </div>
  );
}

/** 入れ替えの前後で同じ子が同じ位置に並ぶよう、交代で入る子を抜ける子の位置に置く */
function sameSeats(phases: Phase[]): Phase[] {
  const out: Phase[] = [];
  for (const ph of phases) {
    const prev = out[out.length - 1]?.members;
    if (!prev) { out.push(ph); continue; }
    const come = ph.members.filter((m) => !prev.some((x) => x.id === m.id));
    const seats = prev.map((x) => ph.members.find((m) => m.id === x.id) ?? come.shift()).filter((m) => m !== undefined);
    out.push({ ...ph, members: [...seats, ...come] });
  }
  return out;
}

function PartyView({ party, stock, noStock, someExcluded, byId, level, fixed, onFix, onExclude }: {
  party: Party; stock: Record<string, number>; noStock: boolean; someExcluded: boolean; byId: Map<string, IvEntry>; level: CookPlan['level']; fixed: string[];
  onFix: (id: string) => void; onExclude: (id: string) => void;
}) {
  /** 押して詳しく見ている子（何番目の編成の、だれか） */
  const [open, setOpen] = useState<{ phase: number; id: string } | null>(null);
  const rows = party.rows.filter((r) => r.short > 0).sort((a, b) => b.days - a.days);
  const none = rows.filter((r) => r.noSource);
  const except = none.length > 0 && none.length < rows.length;
  const main = except ? rows.filter((r) => !r.noSource) : rows;
  const leftOut = rows.filter((r) => r.leftOut).map((r) => INGREDIENT_SHORT[r.ing]).join('・');
  const max = Math.max(...main.filter((r) => r.days < Infinity).map((r) => r.days), 0);
  const label = (id: string) => {
    const e = byId.get(id);
    const key = level === 'target' && e?.evolveTo ? e.evolveTo : e?.pokemon ?? '';
    return e ? { name: jaName(key), lv: level === 'target' ? e.targetLv : e.currentLv, type: (pokemonInfo(key)?.type ?? null) as PokemonType | null, memo: e.memo } : null;
  };
  const names = (ids: string[]) => ids.map((id) => label(id)?.name ?? '').join('・');

  const phases = sameSeats(party.phases);
  const phaseView = (ph: Phase, i: number) => {
    const prev = phases[i - 1]?.members.map((m) => m.id);
    const now = ph.members.map((m) => m.id);
    const come = prev ? now.filter((id) => !prev.includes(id)) : [];
    const leave = prev?.filter((id) => !now.includes(id)) ?? [];
    const picked = open?.phase === i ? ph.members.find((m) => m.id === open.id) : undefined;
    const p = picked && label(picked.id);
    const sub = picked?.sub && label(picked.sub.id);
    const isFixed = !!picked && fixed.includes(picked.id);
    return (
      <div key={now.join()} className="card cook-phase">
        {phases.length > 1 && <h3>{i === 0 ? '最初' : i === phases.length - 1 ? '最後' : '次'}の約{f1(ph.days)}日</h3>}
        {prev && <p className="cook-swap"><span className="muted">{names(leave)}</span><Icon name="next" size={16} /><b>{names(come)}</b><span>に交代</span></p>}
        <div className="cook-five">
          {ph.members.map((m) => {
            const x = label(m.id);
            if (!x) return null;
            const top = m.ings[0];
            const on = picked?.id === m.id;
            return (
              <button key={m.id} type="button" className={'iv-tile' + (on ? ' on' : '') + (come.includes(m.id) ? ' come' : '')} aria-expanded={on}
                onClick={() => setOpen(on ? null : { phase: i, id: m.id })}>
                <span className="t-lv">Lv{x.lv}</span>
                <Moon type={x.type} size={44} />
                <span className="t-name">{x.name}</span>
                <span className="t-total">{top ? <><Ing name={top.ing} />{fPer(top.count)}</> : 'サポート'}</span>
              </button>
            );
          })}
        </div>
        {picked && p && (
          <div className="cook-pick">
            <p><b>{p.name}</b> Lv{p.lv}{p.memo && `・${p.memo}`}{isFixed && '（必ず入れる）'}</p>
            <p className="muted">{picked.ings.length > 0 ? `1日に集める数: ${picked.ings.map((x) => `${INGREDIENT_SHORT[x.ing]}${f1(x.count)}`).join('、')}` : '足りない食材は集めませんが、げんき回復などでほかの子を助けます。'}</p>
            {sub && <p className="muted">外すと、{sub.name} Lv{sub.lv}に代わり、{picked.sub!.days === Infinity ? '集まらない食材が出ます' : `${fDays(picked.sub!.days)}になります`}。</p>}
            <div>
              <button type="button" className="btn ghost small" disabled={!isFixed && fixed.length >= PARTY_SIZE - 1} onClick={() => onFix(picked.id)}>{isFixed ? '「必ず入れる」をやめる' : '必ず入れる'}</button>
              {!isFixed && <button type="button" className="btn ghost small" onClick={() => { setOpen(null); onExclude(picked.id); }}>使わない</button>}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="card">
        <div className="cook-hero">
          <span>{except ? `${none.map((r) => INGREDIENT_SHORT[r.ing]).join('・')}以外の食材が` : '足りない食材が'}全部そろうまで</span>
          <b className={totalDays(party) === Infinity ? 'warn' : ''}>{party.bag?.delay === Infinity ? '入りきらない' : fDays(totalDays(party))}</b>
        </div>
        {noStock && <p className="note">手持ちを0個として計算しています。2で食材を入れると、短くなります。</p>}
        {none.length > 0 && <p className="note warn">{none.map((r) => INGREDIENT_SHORT[r.ing]).join('・')}を集められる子が、{someExcluded ? '「使わない」以外に' : 'ボックスに'}いません。</p>}
        {leftOut && <p className="note warn">{leftOut}を集める子は、枠が足りず入っていません。「条件を変える」で、入れ替えを許すか、必ず入れる子を減らしてください。</p>}
        {party.bag && <BagNote party={party} stock={stock} />}
      </div>
      {phases.map(phaseView)}
      <p className="note cook-tip">アイコンの下は、一番多く集める食材と1日の数です。ポケモンを押すと、詳しい数が見られ、「必ず入れる」「使わない」を選べます。</p>
      <details className="card cook-more">
        <summary>食材ごとの日数を見る</summary>
        <ul className="cook-rows">
          {[...main, ...(except ? none : [])].map((r, i) => (
            <li key={r.ing}>
              <span className="stock-name"><Ing name={r.ing} />{INGREDIENT_SHORT[r.ing]}</span>
              <span className="cook-bar"><i className={i === 0 ? 'slow' : ''} style={{ width: r.days === Infinity || (except && r.noSource) ? 0 : `${(r.days / max) * 100}%` }} /></span>
              <b className={r.noSource || r.days === Infinity ? 'warn' : ''}>{r.noSource ? '集める子なし' : fDays(r.days)}</b>
              <small className="muted">あと{r.short}個（手持ち{r.stock}/必要{r.need}）</small>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
