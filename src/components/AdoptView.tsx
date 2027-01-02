import { useMemo, type ReactNode } from 'react';
import { useKept } from '../lib/useViewScroll';
import { boxOf, type AppData, type SelectSettings } from '../model';
import { SUBSKILL_SHORT } from '../data/expectLabels';
import { DISHES } from '../data/recipes';
import { ADOPT_LV, ADOPT_PCTS, DEFAULT_PCT, berryLacks, ingredientLacks, isLack, plannedIngredients, wantedList, type Cond, type GoalAsk, type Goals, type IngLack, type ItemPlan, type Lack, type NatureUp, type Reason, type State, type Wanted } from '../lib/adopt';
import { jaName, pokemonInfo } from '../lib/expect';
import { useGoals } from '../lib/useGoals';
import type { PokemonType } from '../data/types';
import { Ing } from './DishTiles';
import { f0, f1 } from './IvCard';
import { Moon } from './Moon';

/** 初めに見せる「捕まえたい子」の数 */
const FIRST = 6;
const STATE: Record<State, { label: string; cls: string }> = {
  none: { label: 'いない', cls: 'warn' },
  weak: { label: '弱い', cls: 'warn' },
  item: { label: '道具で届く', cls: 'mid' },
  grow: { label: '育てれば届く', cls: 'mid' },
  ok: { label: '足りている', cls: 'ok' },
};
const NATURE: Record<NatureUp, string> = { ing: '食材↑', speed: 'おてスピ↑', skill: 'スキル↑' };

const tools = (p: ItemPlan) => p.seeds + Number(p.mint);
/** 道具を使えば届く担当のうち、いちばん少ない道具で届く子 */
const itemCarrier = (x: Lack) => x.carriers.filter((c) => c.items.length > 0).sort((a, b) => tools(a.items[0]) - tools(b.items[0]))[0];
/** その担当の状態の短い言葉。道具で届くなら、いちばん少ない道具の使い方 */
function stateLabel(x: Lack): string {
  const plans = x.state === 'item' ? itemCarrier(x)?.items : undefined;
  if (!plans) return STATE[x.state].label;
  return `${plans.map((p) => [p.seeds > 0 && '銀種', p.mint && 'ミント'].filter(Boolean).join('＋')).join('か')}で届く`;
}
/** 捕まえたい子の行に出す、今ボックスにいる担当。候補の子自身の状態と間違えないよう、名前を付ける */
function NowCarrier({ lack: x }: { lack: Lack }) {
  const c = x.state === 'item' ? itemCarrier(x) : x.carriers[0];
  return (
    <p className="adopt-now"><span className="muted">ボックスの担当:</span> {c
      ? <><b>{jaName(c.entry.pokemon)}</b> <small className="muted">Lv{c.entry.currentLv}</small> <span className={'nowrap ' + STATE[x.state].cls}>{x.state === 'weak' ? `弱い（合格の${f0(c.grown / x.line * 100)}%）` : stateLabel(x)}</span></>
      : <span className={STATE.none.cls}>{STATE.none.label}</span>}</p>
  );
}
const chanceText = (p: number) => (p > 0.999 ? '' : `確率${Math.round(p * 100)}%`);
/** 「銀種1個（食材S→M）で84.2個・確率50%・Lv25で使う」 */
function planText(p: ItemPlan, now: number, value: string): string {
  const hits = p.hits.map((x) => SUBSKILL_SHORT[x] ?? x).join('か');
  const name = [p.seeds > 0 && `銀種${p.seeds}個${hits && `（${hits}が${p.chance > 0.999 ? '上がる' : '上がれば'}）`}`, p.mint && 'ミント'].filter(Boolean).join('＋');
  return [`${name}で${value}`, p.seeds > 0 && chanceText(p.chance), p.seeds > 0 && p.lv > now && `Lv${p.lv}で使う`].filter(Boolean).join('・');
}
type Show = 'all' | 'ing' | 'berry';
const SHOW: Record<Show, string> = { all: '全部', ing: '食材', berry: 'きのみ' };

const condText = (c: Cond) => [...c.subs.map((x) => SUBSKILL_SHORT[x] ?? x), ...(c.nature ? [`性格(${NATURE[c.nature]})`] : [])].join('＋') || 'サブスキルなしでもよい';
const condsText = (cs: Cond[]) => cs.map(condText).join(' か ') || 'サブスキル3つと性格でも届かない';

const askOf = ({ lack, pick }: Reason): GoalAsk[] => {
  const base = { form: pick.form, kind: pick.kind, type: pick.type };
  if (lack.kind === 'berry') return [base];
  // 食材得意でない子は、食材の要員としての終了ラインがない
  return pokemonInfo(pick.form)?.specialty === 'Ingredients' ? pick.comps.map((c) => ({ ...base, ing: lack.id, comp: c.comp })) : [];
};

/** 採用優先: 食材ときのみの担当が足りないところと、次に捕まえたいポケモン */
export function AdoptView({ data, setSel }: { data: AppData; setSel: (p: Partial<SelectSettings>) => void }) {
  const { expect: s, select: sel, cook, ivEntries } = data;
  const pct = sel.adoptPct ?? DEFAULT_PCT;
  const [show, setShow] = useKept<Show>('adopt-show', 'all');
  const [all, setAll] = useKept('adopt-all', false);
  // データのないポケモンが混ざっていても、ほかの子で出せるようにする
  const box = useMemo(() => boxOf(ivEntries).filter((e) => pokemonInfo(e.pokemon)), [ivEntries]);
  const ings = useMemo(() => ingredientLacks(box, pct, s, sel, plannedIngredients(cook, DISHES)), [box, pct, s, sel, cook]);
  const berries = useMemo(() => berryLacks(box, pct, s), [box, pct, s]);
  const wanted = useMemo(() => wantedList([...(show === 'berry' ? [] : ings), ...(show === 'ing' ? [] : berries)]), [ings, berries, show]);
  const shown = useMemo(() => (all ? wanted : wanted.slice(0, FIRST)), [wanted, all]);
  const asks = useMemo(() => shown.flatMap((w) => w.reasons.flatMap(askOf)), [shown]);
  const goals = useGoals(asks, s, sel);

  return (
    <div className="adopt">
      <div className="card">
        <div className="adopt-sum">
          <span>足りない食材 <b>{ings.filter(isLack).length}</b><small>/{ings.length}種類</small></span>
          <span>足りないきのみ <b>{berries.filter(isLack).length}</b><small>/{berries.length}タイプ</small></span>
        </div>
        <div className="rank-lv">
          <span className="muted small-note">合格ライン</span>
          <div className="seg small">{ADOPT_PCTS.map((x) => <button key={x} type="button" className={pct === x ? 'on' : ''} aria-pressed={pct === x} onClick={() => setSel({ adoptPct: x })}>{x}%</button>)}</div>
        </div>
        <p className="note">食材は、その食材を一番多く使う料理（「設定」で選んでいればその料理）を1日3食作る数の{pct}%。きのみは、そのタイプで一番稼ぐポケモンの{pct}%です。ボックスに届く子がいなければ「足りない」とします。</p>
      </div>

      <div className="card">
        <h3>次に捕まえたい子 <small>足りないところを多く補える順</small></h3>
        <div className="seg small">{(Object.keys(SHOW) as Show[]).map((k) => <button key={k} type="button" className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => { setShow(k); setAll(false); }}>{SHOW[k]}</button>)}</div>
        {wanted.length === 0 && <p className="muted">足りないところはありません。</p>}
        <ol className="adopt-list">{shown.map((w) => <WantedRow key={w.form} w={w} pct={pct} goals={goals} />)}</ol>
        {wanted.length > FIRST && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? '上位だけにする' : `ほかの候補も見る（あと${wanted.length - FIRST}）`}</button>}
        <p className="note">
          合格・妥協・終了は、そのラインに届くいちばん条件の少ない組み合わせです（2つまで）。ほかのサブスキルは何でもかまいません。妥協と終了は「採用判定」と同じ基準です。
          食材の数は、食材MとおてスピMがある子の1日の数で、（ ）は1日3食に必要な数に対する割合です。どれもLv{ADOPT_LV}・最終進化で計算しています。FPは仲間にするのに必要なフレンドポイントです。
        </p>
      </div>

      <Lacks title="食材の担当" list={ings} unit="個" />
      <Lacks title="きのみの担当" list={berries} unit="" />
      <p className="note rank-note">きのみの担当は、きのみ得意と、スキル得意のうちきのみバースト系・エナジーチャージ系です。好きなきのみとして、きのみとスキルの1日のエナジーで比べます。エナジーチャージ系のスキル得意は、スキルLv最大で計算します。メインスキルで集まる食材は数えません。「銀種」はサブスキルのたねです。どのサブスキルが上がるかは選べないので、届く確率がいちばん高いLvで使う場合を出しています。銀種は2個までで、ミントと合わせて調べます。</p>
    </div>
  );
}

const Mark = ({ lack, size = 22 }: { lack: Lack; size?: number }) => (lack.kind === 'ing' ? <Ing name={lack.id} /> : <Moon type={lack.id as PokemonType} size={size} />);
const Hot = ({ lack }: { lack: Lack }) => (lack.hot ? <span className="chip">{lack.kind === 'ing' ? '料理で使う' : '好物'}</span> : null);

function WantedRow({ w, pct, goals }: { w: Wanted; pct: number; goals: (a: GoalAsk) => Goals | null | undefined }) {
  const line = (label: string, text: ReactNode) => <div className="adopt-cond"><span className="muted">{label}</span><span>{text}</span></div>;
  const goal = (a: GoalAsk | undefined, k: keyof Goals) => { const g = a && goals(a); return g === null ? 'データなし' : g ? condsText(g[k]) : '計算中…'; };
  return (
    <li>
      <Moon type={w.type} size={36} />
      <div>
        <b>{jaName(w.base)}</b>{w.form !== w.base && <span className="evo-to"> → {jaName(w.form)}</span>}
        <small className="muted"> FP{w.fp}{w.owned > 0 && `・ボックスに${w.owned}匹`}</small>
        {w.reasons.map((r) => {
          const asks = askOf(r);
          return (
            <div key={r.lack.kind + r.lack.id} className="adopt-why">
              <div className="adopt-head"><Mark lack={r.lack} /><b>{r.lack.label}</b><Hot lack={r.lack} /></div>
              <NowCarrier lack={r.lack} />
              {r.lack.kind === 'berry'
                ? <>{line('妥協', goal(asks[0], 'settle'))}{line('終了', goal(asks[0], 'stop'))}</>
                : r.pick.comps.map((c, i) => (
                  <div key={c.comp}>
                    <small className="adopt-comp"><b>{c.comp}</b> {f1(c.count)}個（{f0(c.count / (r.lack as IngLack).need * 100)}%）</small>
                    {line((r.lack as IngLack).lowered ? '合格' : `${pct}%`, condsText(c.reach))}
                    {asks[i] && line('終了', goal(asks[i], 'stop'))}
                  </div>
                ))}
              {(r.lack as IngLack).lowered && <p className="note">必要な数の{pct}%に届く子がいないので、いちばん多く集める子の{pct}%を合格にしています。</p>}
            </div>
          );
        })}
      </div>
    </li>
  );
}

function Lacks({ title, list, unit }: { title: string; list: Lack[]; unit: string }) {
  const lack = list.filter(isLack), item = list.filter((x) => x.state === 'item'), grow = list.filter((x) => x.state === 'grow'), ok = list.filter((x) => x.state === 'ok');
  return (
    <div className="card">
      <h3>{title} <small>足りない{lack.length}・{item.length > 0 && `銀種やミントで届く${item.length}・`}育てれば届く{grow.length}・足りている{ok.length}</small></h3>
      <Rows list={[...lack, ...item, ...grow]} unit={unit} />
      {ok.length > 0 && <details className="cook-more"><summary>足りている（{ok.length}）</summary><Rows list={ok} unit={unit} /></details>}
    </div>
  );
}

const Rows = ({ list, unit }: { list: Lack[]; unit: string }) => (
  <ul className="adopt-rows">
    {list.map((x) => (
      <li key={x.id}>
        <div className="adopt-head"><Mark lack={x} /><b>{x.label}</b><Hot lack={x} /><span className={'nowrap ' + STATE[x.state].cls}>{stateLabel(x)}</span></div>
        {x.carriers.map(({ entry: e, form, now, grown, items }) => (
          <div key={e.id}><div className="adopt-who">
            <span>{jaName(e.pokemon)}{form !== e.pokemon && <span className="evo-to"> → {jaName(form)}</span>} <small className="muted">Lv{e.currentLv}{e.memo && `・${e.memo}`}</small></span>
            <span className="nowrap">{x.kind === 'ing' ? f1(now) : f0(now)}{grown > now * 1.001 && <> → <b>{x.kind === 'ing' ? f1(grown) : f0(grown)}</b></>}{unit}<small className="muted">（合格の{f0(grown / x.line * 100)}%）</small></span>
          </div>
          {items.map((p) => <p key={String(p.mint)} className="adopt-item">{planText(p, e.currentLv, (x.kind === 'ing' ? f1(p.value) : f0(p.value)) + unit)}</p>)}
          </div>
        ))}
        {isLack(x) && x.carriers.length === 0 && x.catches.length > 0 && <p className="note">候補: {x.catches.map((c) => jaName(c.base)).join('・')}</p>}
      </li>
    ))}
  </ul>
);
