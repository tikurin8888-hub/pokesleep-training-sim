import { useEffect, useMemo, useRef, useState } from 'react';
import { useViewScroll } from '../lib/useViewScroll';
import { syncEntriesFromIv, type AppData, type ExpectSettings, type IvEntry, type PassLine, type SelectSettings } from '../model';
import { MAX_LEVEL } from '../lib/calc';
import { sendIvToTraining } from '../lib/compute';
import { POKEMON } from '../data/pokemon';
import { TYPE_LABEL } from '../data/types';
import { DISH_CATEGORY_JA, type DishCategory } from '../data/recipes';
import { INGREDIENT_EMOJI, INGREDIENT_JA, SUBSKILL_SHORT } from '../data/expectLabels';
import { FIELDS, NATURE_LIST, favoriteBerries, jaName, pokemonInfo } from '../lib/expect';
import {
  MEALS_PER_DAY, dishFor, dishesFor, evaluate, gradeRank, heavySteps, lineFor, lineMeals,
  type Evaluation, type Grade, type HeavyResult, type Ideal, type IngScore,
} from '../lib/select';
import { IngIcon, f0, f1 } from './IvCard';
import { DetailPanel, revealTile } from './DetailPanel';
import { Icon } from './Icon';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  /** 開いている個体。ほかのタブと行き来しても開いたままにするため App で持つ */
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  onOpenExpect: () => void;
  onOpenTraining: () => void;
}

type View = 'list' | 'settings';

const GRADE: Record<Grade, { mark: string; short: string; title: string }> = {
  pass: { mark: '◎', short: '役割で合格', title: '育てる価値あり' },
  near: { mark: '○', short: '神個体に近い', title: '育てる価値あり：神個体に近い' },
  total: { mark: '△', short: '総合で戦力', title: '候補：きのみなどを含めた総合力が高い' },
  skip: { mark: '−', short: '見送り', title: '見送り：役割・総合力とも基準に届かない' },
};
const ROLE_JA = { ing: '食材', berry: 'きのみ', skill: 'スキル' } as const;
const gradeShort = (ev: Evaluation) => (ev.grade === 'pass' ? `${ROLE_JA[ev.specialty]}役で合格` : GRADE[ev.grade].short);
const gradeTitle = (ev: Evaluation) => (ev.grade === 'pass' ? `育てる価値あり：${ROLE_JA[ev.specialty]}役として合格` : GRADE[ev.grade].title);
/** 切り上げると「上位0%」にならない */
const fTop = (p: number) => (p < 1 ? '1%以内' : `${Math.round(p)}%`);
/** 基準未満なのに四捨五入で基準ちょうどに見えないよう切り捨てる */
const fPct = (p: number) => `${Math.floor(p + 1e-6)}%`;
const fMeals = (m: number) => (Math.floor(m * 10 + 1e-6) / 10).toFixed(1);
const lineText = (l: PassLine) => (l.unit === 'pct' ? `${l.value}%（${f1(lineMeals(l))}食分）` : `${l.value}食分`);

interface Done { entry: IvEntry; expect: ExpectSettings; heavy: HeavyResult | null }

/** 全個体の重い計算を、画面を止めないよう少しずつ進める */
function useHeavy(entries: IvEntry[], expect: ExpectSettings) {
  const [done, setDone] = useState<Map<string, Done>>(new Map());
  const doneRef = useRef(done);
  useEffect(() => {
    let timer = 0;
    const queue = entries.filter((e) => {
      const d = doneRef.current.get(e.id);
      return !d || d.entry !== e || d.expect !== expect;
    });
    let i = 0;
    let gen: ReturnType<typeof heavySteps> | null = null;
    const finish = (heavy: HeavyResult | null) => {
      const next = new Map(doneRef.current);
      next.set(queue[i].id, { entry: queue[i], expect, heavy });
      doneRef.current = next;
      setDone(next);
      gen = null;
      i++;
    };
    const tick = () => {
      const until = performance.now() + 16;
      while (i < queue.length && performance.now() < until) {
        try {
          gen ??= heavySteps(queue[i], expect);
          const r = gen.next();
          if (r.done) finish(r.value);
        } catch {
          finish(null); // 期待値データがないポケモン
        }
      }
      if (i < queue.length) timer = window.setTimeout(tick, 0);
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [entries, expect]);
  return done;
}

export function SelectTab({ data, update, selectedId, setSelectedId, onOpenExpect, onOpenTraining }: Props) {
  const [view, setView] = useViewScroll<View>('list');
  /** お試しのLv。保存データは変えない */
  const [trial, setTrial] = useState<{ id: string; lv: number } | null>(null);
  const sel = data.select;
  const setSel = (p: Partial<SelectSettings>) => update((d) => ({ ...d, select: { ...d.select, ...p } }));
  const heavy = useHeavy(data.ivEntries, data.expect);

  const rows = useMemo(() => {
    const dex = (key: string) => POKEMON.find((x) => x.key === key)?.id ?? 9999;
    const list = data.ivEntries.map((entry) => {
      const d = heavy.get(entry.id);
      const fresh = d && d.entry === entry && d.expect === data.expect;
      return { entry, failed: !!fresh && !d.heavy, ev: fresh && d.heavy ? evaluate(entry, d.heavy, sel) : null };
    });
    // ボックス順（現在Lvの高い順→図鑑番号順）。評価順のときは判定→総合の順位
    list.sort((a, b) => b.entry.currentLv - a.entry.currentLv || dex(a.entry.pokemon) - dex(b.entry.pokemon));
    if (sel.sortBy === 'grade') {
      const rank = (r: (typeof list)[number]) => (r.ev ? gradeRank(r.ev.grade) : 9);
      list.sort((a, b) => rank(a) - rank(b) || (a.ev?.topPct ?? 100) - (b.ev?.topPct ?? 100));
    }
    return list;
  }, [data.ivEntries, data.expect, heavy, sel]);

  const waiting = rows.filter((r) => !r.ev && !r.failed).length;
  const selected = rows.find((r) => r.entry.id === selectedId) ?? null;
  const trialLv = trial && selected && trial.id === selected.entry.id && trial.lv !== selected.entry.targetLv ? trial.lv : null;
  const selEntry = selected?.entry;
  const trialEntries = useMemo(() => (selEntry && trialLv !== null ? [{ ...selEntry, targetLv: trialLv }] : []), [selEntry, trialLv]);
  const trialHeavy = useHeavy(trialEntries, data.expect);
  const trialDone = trialEntries[0] && trialHeavy.get(trialEntries[0].id);
  // 計算が終わるまでは、ひとつ前の判定を薄く出しておく
  const trialReady = !!trialDone && trialDone.entry === trialEntries[0] && trialDone.expect === data.expect;
  const trialEv = trialReady && trialDone.heavy ? evaluate(trialEntries[0], trialDone.heavy, sel) : null;
  const setTargetLv = (id: string, lv: number) => update((d) => {
    const ivEntries = d.ivEntries.map((e) => (e.id === id ? { ...e, targetLv: Math.max(lv, e.currentLv) } : e));
    const iv = ivEntries.find((e) => e.id === id);
    return { ...d, ivEntries, entries: iv ? syncEntriesFromIv(d.entries, iv) : d.entries };
  });

  return (
    <>
      <nav className="views">
        <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>厳選リスト<small>{data.ivEntries.length}</small></button>
        <button type="button" className={view === 'settings' ? 'on' : ''} onClick={() => setView('settings')}>料理・合格ライン</button>
      </nav>
      <main className="layout">
        <div className="col-main">
          <section className={'view-list' + (view === 'list' ? ' active' : '')}>
            <h2 className="list-title">厳選 <small>目標Lv（進化させるなら進化後）で判定。輪の長さは神個体比</small></h2>
            {rows.length === 0 ? (
              <p className="muted">「個体の期待値」タブで個体を登録すると、ここに判定が出ます。<button type="button" className="link" onClick={onOpenExpect}>個体を登録する</button></p>
            ) : (
              <>
                <div className="pick-tools">
                  <div className="seg small">
                    <button type="button" className={sel.sortBy === 'grade' ? 'on' : ''} onClick={() => setSel({ sortBy: 'grade' })}>評価順</button>
                    <button type="button" className={sel.sortBy === 'box' ? 'on' : ''} onClick={() => setSel({ sortBy: 'box' })}>Lv順</button>
                  </div>
                  <span className="muted small-note" aria-live="polite">{waiting > 0 ? `計算中… 残り${waiting}匹` : ''}</span>
                </div>
                <div className="iv-box pick-box" role="listbox" aria-label="厳選ボックス">
                  {rows.map(({ entry, ev, failed }) => {
                    const on = entry.id === selectedId;
                    const type = pokemonInfo(entry.evolveTo || entry.pokemon)?.type;
                    return (
                      <button key={entry.id} type="button" role="option" aria-selected={on}
                        className={'iv-tile' + (on ? ' on' : '') + (ev?.grade === 'skip' ? ' dim' : '')}
                        title={ev ? `${gradeShort(ev)}・神個体比${fPct(godOf(ev))}・総合力 上位${fTop(ev.topPct)}${entry.memo ? `・${entry.memo}` : ''}` : undefined}
                        onClick={(e) => { setSelectedId(on ? null : entry.id); if (!on) revealTile(e.currentTarget); }}>
                        <span className="t-lv">目標{entry.targetLv}</span>
                        <Moon type={type} ratio={ev ? godOf(ev) / 100 : 0} badge={ev ? GRADE[ev.grade].mark : null} badgeClass={ev ? 'g-' + ev.grade : ''} />
                        <span className="t-name">{jaName(entry.evolveTo || entry.pokemon)}</span>
                        {ev ? <TileScore ev={ev} /> : <span className="t-total">{failed ? 'データなし' : '計算中…'}</span>}
                        {ev?.missingSubs && <span className="t-short warn">未入力あり</span>}
                        {entry.memo && <span className="t-memo">{entry.memo}</span>}
                      </button>
                    );
                  })}
                </div>
                <ul className="pick-legend">
                  <li className="box-legend">輪の長さは神個体比</li>
                  {(Object.keys(GRADE) as Grade[]).map((g) => <li key={g}><b className={'g-' + g}>{GRADE[g].mark}</b> {GRADE[g].short}</li>)}
                </ul>
              </>
            )}
          </section>
        </div>
        <div className="col-side">
          <section className={'view-settings' + (view === 'settings' ? ' active' : '')}>
            <SettingsPanel sel={sel} setSel={setSel} used={[...new Set(rows.flatMap((r) => (r.ev?.specialty === 'ing' ? r.ev.ings.map((x) => x.name) : [])))]} expect={data.expect} />
          </section>
        </div>
        <DetailPanel open={!!selected?.ev || !!selected?.failed} active={view === 'list'} label="判定の内訳" hint="ポケモンを選ぶと、ここに判定の内訳が出ます。"
          items={rows.filter((r) => r.ev || r.failed).map((r) => ({ id: r.entry.id, name: jaName(r.entry.evolveTo || r.entry.pokemon) }))} currentId={selectedId} onSelect={setSelectedId}>
          {selected?.ev && <Detail entry={selected.entry} ev={trialEv ?? selected.ev} baseEv={selected.ev} busy={trialLv !== null && !trialReady} trialLv={trialLv}
            onTrial={(lv) => setTrial({ id: selected.entry.id, lv })} onSaveLv={(lv) => setTargetLv(selected.entry.id, lv)}
            sel={sel} setSel={setSel} onClose={() => setSelectedId(null)} onOpen={onOpenExpect}
            inTraining={data.entries.some((t) => t.fromIv === selected.entry.id)} onOpenTraining={onOpenTraining} onSendToTraining={() => update((d) => sendIvToTraining(d, selected.entry))} />}
          {selected?.failed && <p className="card muted">このポケモンの期待値データがまだないため、判定できません。</p>}
        </DetailPanel>
      </main>
    </>
  );
}

/** 役割での神個体比（食材得意は主な食材、ほかは得意分野） */
const godOf = (ev: Evaluation) => (ev.main && ev.specialty === 'ing' ? ev.main.god : ev.roleGod ?? 0);

/** タイルに出す数字（食材得意は食数、ほかは役割と神個体比） */
function TileScore({ ev }: { ev: Evaluation }) {
  const { main } = ev;
  return (
    <span className="t-total">
      {main && ev.specialty === 'ing'
        ? <><IngIcon name={main.name} label={main.label} emoji={main.icon} />{fMeals(main.meals)}食分</>
        : <>{ROLE_JA[ev.specialty]}{fPct(godOf(ev))}</>}
    </span>
  );
}

/** 1日に作れる食数の棒。縦線が合格ライン、点線が神個体 */
function MealBar({ meals, line, ideal }: { meals: number; line: number; ideal: number }) {
  const max = Math.max(meals, line, ideal, 0.1) * 1.04;
  const at = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="meal-bar" role="img" aria-label={`${fMeals(meals)}食分、合格ライン${fMeals(line)}食分、神個体${fMeals(ideal)}食分`}>
      <div className="meal-track">
        <span className={'meal-fill' + (meals >= line ? '' : ' under')} style={{ width: at(meals) }} />
        <span className="meal-line" style={{ left: at(line) }} />
        <span className="meal-ideal" style={{ left: at(ideal) }} />
      </div>
      <div className="meal-key"><span>｜ 合格ライン {fMeals(line)}</span><span>┆ 神個体 {fMeals(ideal)}</span></div>
    </div>
  );
}

const NATURE_LABEL = Object.fromEntries(NATURE_LIST.map((n) => [n.key, n.label]));
const idealText = (i: Ideal, comp: boolean) =>
  [NATURE_LABEL[i.nature] ?? i.nature, i.subSkills.map((x) => SUBSKILL_SHORT[x] ?? x).join('・'), comp ? `食材構成${i.ingredient}` : ''].filter(Boolean).join('／');

function reason(ev: Evaluation, sel: SelectSettings): string {
  const m = ev.main;
  switch (ev.grade) {
    case 'pass': return ev.specialty !== 'ing'
      ? `${ROLE_JA[ev.specialty]}が神個体の${fPct(ev.roleGod!)}で、基準（${sel.nearGod}%）を超えています。`
      : `${m!.label}が${m!.dish!.name}の${fMeals(m!.meals)}食分集まり、合格ライン（${f1(m!.line)}食分）を超えています。`;
    case 'near': return `合格ラインには届きませんが、神個体の${fPct(m!.god)}まで来ています。足りないのは個体ではなくポケモンや食材の限界なので、これ以上の厳選は効果が薄いです。`;
    case 'total': return `役割の基準には届きませんが、総合力は同じポケモンの中で上位${fTop(ev.topPct)}です。不足分を他の子で補えるなら育てる価値があります。`;
    default: return `神個体比${sel.nearGod}%・総合力 上位${sel.topPct}%のどちらにも届いていません。`;
  }
}

interface DetailProps {
  entry: IvEntry;
  /** 画面に出す判定（お試し中はお試しLvのもの） */
  ev: Evaluation;
  /** 登録してある目標Lvでの判定 */
  baseEv: Evaluation;
  busy: boolean;
  trialLv: number | null;
  onTrial: (lv: number) => void;
  onSaveLv: (lv: number) => void;
  sel: SelectSettings;
  setSel: (p: Partial<SelectSettings>) => void;
  onOpen: () => void;
  onClose: () => void;
  inTraining: boolean;
  onOpenTraining: () => void;
  onSendToTraining: () => void;
}

/** 厳選の画面のまま、Lvだけ仮に変えて判定を見る */
function TrialLv({ entry, baseEv, trialLv, busy, onTrial, onSaveLv }: Pick<DetailProps, 'entry' | 'baseEv' | 'trialLv' | 'busy' | 'onTrial' | 'onSaveLv'>) {
  const lv = trialLv ?? entry.targetLv;
  return (
    <div className={'trial' + (trialLv !== null ? ' on' : '')}>
      <div className="trial-row">
        <NumberInput label="Lvを変えて見る" value={lv} min={1} max={MAX_LEVEL} onChange={(v) => onTrial(v ?? entry.targetLv)} />
        <div className="seg small">
          {entry.currentLv !== entry.targetLv && <button type="button" className={lv === entry.currentLv ? 'on' : ''} onClick={() => onTrial(entry.currentLv)}>現在 {entry.currentLv}</button>}
          <button type="button" className={trialLv === null ? 'on' : ''} onClick={() => onTrial(entry.targetLv)}>目標 {entry.targetLv}</button>
        </div>
      </div>
      {trialLv !== null && (
        <div className="trial-note" aria-live="polite">
          <span>{busy ? '計算中…' : `お試し中（保存なし）・目標Lv${entry.targetLv}では ${GRADE[baseEv.grade].mark} ${gradeShort(baseEv)}`}</span>
          {trialLv > entry.currentLv && <button type="button" className="link" onClick={() => onSaveLv(trialLv)}>目標をLv{trialLv}にする</button>}
        </div>
      )}
    </div>
  );
}

function Detail({ entry, ev, baseEv, busy, trialLv, onTrial, onSaveLv, sel, setSel, onOpen, onClose, inTraining, onOpenTraining, onSendToTraining }: DetailProps) {
  const r = ev.result;
  const reference = ev.specialty !== 'ing';
  const ings = (
    <>
      <h3>{reference ? '食材（参考）' : '料理に対して'} <small>{reference ? '判定には使いません・' : ''}1日{MEALS_PER_DAY}食＝100%</small></h3>
      {ev.ings.map((x) => <IngBlock key={x.name} x={x} sel={sel} setSel={setSel} reference={reference} />)}
    </>
  );
  return (
    <div className="card pick-card">
      <div className="pick-head">
        <Moon type={pokemonInfo(entry.evolveTo || entry.pokemon)?.type} size={40} />
        <div className="who"><strong>{r.name}</strong><span className="muted">Lv{r.level}{entry.memo ? `・${entry.memo}` : ''}</span></div>
        <button type="button" className="btn ghost" onClick={onOpen}><Icon name="edit" />個体を直す</button>
        <button type="button" className="icon" onClick={onClose} aria-label="閉じる" title="閉じる"><Icon name="close" /></button>
      </div>
      <TrialLv {...{ entry, baseEv, trialLv, busy, onTrial, onSaveLv }} />
      <div className={busy ? 'trial-busy' : undefined}>
      <p className={'pick-verdict g-' + ev.grade}><b>{GRADE[ev.grade].mark} {gradeTitle(ev)}</b>{reason(ev, sel)}</p>
      {ev.missingSubs && <p className="warn small-note">Lv{r.level}までに開くサブスキルに未入力があります。「なし」として計算しているため、低めに出ます。</p>}

      {ev.specialty === 'ing' && ings}
      {ev.roleIdeal && (
        <>
          <h3>{ROLE_JA[ev.specialty]}役として</h3>
          <dl className="pick-dl">
            <div><dt>{ev.specialty === 'berry' ? 'きのみのエナジー' : 'スキル回数'}</dt><dd>{ev.specialty === 'berry' ? f0(ev.roleNow) : `${f1(ev.roleNow)}回`}</dd></div>
            <div><dt>神個体</dt><dd>{ev.specialty === 'berry' ? f0(ev.roleIdeal.value) : `${f1(ev.roleIdeal.value)}回`}</dd></div>
            <div><dt>神個体比</dt><dd><b>{fPct(ev.roleGod!)}</b></dd></div>
          </dl>
          <p className="note">神個体：{idealText(ev.roleIdeal, false)}</p>
        </>
      )}

      <h3>総合力 <small>きのみ・食材・スキルのエナジー合計</small></h3>
      <dl className="pick-dl">
        <div><dt>この個体</dt><dd>{f0(r.total)}</dd></div>
        <div><dt>真ん中の個体</dt><dd>{f0(ev.median)}</dd></div>
        <div><dt>上位10%の個体</dt><dd>{f0(ev.top10)}</dd></div>
        <div><dt>順位</dt><dd><b>上位{fTop(ev.topPct)}</b></dd></div>
      </dl>
      <p className="note">内訳：きのみ {f0(r.berryEnergy)}・食材 {f0(r.ingEnergy)}・{r.convertible ? `スキル ${f0(r.skillEnergy)}` : `スキル（${r.skillLabel}）はエナジーに換算できないため含みません。補助役としての価値は別に見てください`}</p>
      {reference && ings}
      </div>
      <div className="send-row">
        {inTraining
          ? <button type="button" className="btn ghost send-btn" onClick={onOpenTraining}>育成計算で見る</button>
          : <button type="button" className="btn ghost send-btn" onClick={onSendToTraining}>→ 育成リストへ送る</button>}
      </div>
    </div>
  );
}

function IngBlock({ x, sel, setSel, reference }: { x: IngScore; reference: boolean; sel: SelectSettings; setSel: (p: Partial<SelectSettings>) => void }) {
  const ok = x.meals >= x.line;
  const idealMeals = x.need > 0 ? x.ideal.value / x.need : 0;
  return (
    <div className="pick-ing">
      <div className="pick-ing-head">
        <IngIcon name={x.name} label={x.label} emoji={x.icon} /> {x.label} <b>{f1(x.count)}個/日</b>
        {!reference && <span className={ok ? 'ok' : 'warn'}>{ok ? '合格ライン以上' : '合格ライン未満'}</span>}
      </div>
      {!reference && <MealBar meals={x.meals} line={x.line} ideal={idealMeals} />}
      <dl className="pick-dl">
        <div><dt>この個体</dt><dd><b>{fMeals(x.meals)}食分</b><small>{fPct((x.meals / MEALS_PER_DAY) * 100)}</small></dd></div>
        <div><dt>神個体</dt><dd>{fMeals(idealMeals)}食分<small>{f1(x.ideal.value)}個</small></dd></div>
        <div><dt>神個体比</dt><dd><b>{fPct(x.god)}</b></dd></div>
      </dl>
      <DishLine ing={x.name} sel={sel} setSel={setSel} hideLine={reference} />
      <p className="note">神個体：{idealText(x.ideal, true)}</p>
    </div>
  );
}

/** 食材1つぶんの「一番使う料理」と合格ライン */
function DishLine({ ing, sel, setSel, hideLine }: { ing: string; hideLine?: boolean; sel: SelectSettings; setSel: (p: Partial<SelectSettings>) => void }) {
  const dishes = dishesFor(ing);
  const line = lineFor(ing, sel);
  const own = !!sel.lines[ing];
  const label = INGREDIENT_JA[ing] ?? ing;
  const setLine = (l: PassLine) => setSel({ lines: { ...sel.lines, [ing]: l } });
  const reset = () => {
    const lines = { ...sel.lines };
    delete lines[ing];
    setSel({ lines });
  };
  return (
    <div className="dish-line">
      <label className="sel dish-sel">
        <span className="num-label">作る料理（1食に使う数）</span>
        <select value={dishFor(ing, sel)?.key ?? ''} onChange={(ev) => setSel({ dishes: { ...sel.dishes, [ing]: ev.target.value } })}>
          {(Object.keys(DISH_CATEGORY_JA) as DishCategory[]).map((c) => {
            const list = dishes.filter((d) => d.category === c);
            return list.length > 0 && (
              <optgroup key={c} label={DISH_CATEGORY_JA[c]}>
                {list.map((d) => <option key={d.key} value={d.key}>{d.name}（{d.ingredients[ing as keyof typeof d.ingredients]}個）</option>)}
              </optgroup>
            );
          })}
        </select>
      </label>
      {!hideLine && <LineInput label={`合格ライン${own ? '' : '（共通）'}`} name={label} line={line} onChange={setLine} />}
      {own && !hideLine && <button type="button" className="link" onClick={reset}>共通に戻す</button>}
    </div>
  );
}

function LineInput({ label, name, line, onChange }: { label: string; name: string; line: PassLine; onChange: (l: PassLine) => void }) {
  const pct = line.unit === 'pct';
  return (
    <div className="line-input">
      <NumberInput label={label} value={line.value} min={pct ? 5 : 1} max={pct ? 300 : 9} step={pct ? 5 : 1} onChange={(v) => onChange({ ...line, value: v ?? (pct ? 80 : 2) })} />
      <select aria-label={`${name}の合格ラインの単位`} value={line.unit}
        onChange={(ev) => onChange(ev.target.value === 'pct'
          ? { unit: 'pct', value: Math.round((lineMeals(line) / MEALS_PER_DAY) * 100) }
          : { unit: 'meal', value: Math.max(1, Math.round(lineMeals(line))) })}>
        <option value="pct">%</option>
        <option value="meal">食分</option>
      </select>
    </div>
  );
}

function SettingsPanel({ sel, setSel, used, expect }: { sel: SelectSettings; setSel: (p: Partial<SelectSettings>) => void; used: string[]; expect: ExpectSettings }) {
  const all = Object.keys(INGREDIENT_JA);
  const rest = all.filter((x) => !used.includes(x));
  const favs = favoriteBerries(expect);
  const row = (ing: string) => (
    <div key={ing} className="pick-ing">
      <div className="pick-ing-head"><IngIcon name={ing} label={INGREDIENT_JA[ing]} emoji={INGREDIENT_EMOJI[ing] ?? ''} /> {INGREDIENT_JA[ing]}</div>
      <DishLine ing={ing} sel={sel} setSel={setSel} />
    </div>
  );
  return (
    <>
      <h2>判定の基準</h2>
      <div className="card settings">
        <LineInput label="食材得意：料理の合格ライン（共通）" name="共通" line={sel.defaultLine} onChange={(l) => setSel({ defaultLine: l })} />
        <p className="note">今の共通ラインは {lineText(sel.defaultLine)} です。1日3食分で100%と数えます。</p>
        <NumberInput label="神個体比の基準（%）" value={sel.nearGod} min={50} max={100} step={5} onChange={(v) => setSel({ nearGod: v ?? 90 })} />
        <p className="note">食材得意は、合格ラインに届かなくてもこの割合以上なら「神個体に近い」になります。きのみ・スキル得意は、この割合以上で「きのみ役／スキル役で合格」になります。</p>
        <NumberInput label="総合力が上位この%以内なら「総合で戦力」" value={sel.topPct} min={1} max={50} onChange={(v) => setSel({ topPct: v ?? 10 })} />
      </div>
      <h2>食材ごとの料理と合格ライン <small>初期値はその食材を一番多く使う料理</small></h2>
      <div className="card">
        {used.length > 0 ? all.filter((x) => used.includes(x)).map(row) : <p className="muted">登録した食材得意の個体が集める食材がここに出ます。</p>}
        {rest.length > 0 && <details><summary>ほかの食材（{rest.length}種）</summary>{rest.map(row)}</details>}
      </div>
      <h2>計算の前提</h2>
      <div className="card">
        <p className="note">
          フィールドは{FIELDS.find((f) => f.index === expect.fieldIndex)?.name}{favs.length ? `（${favs.map((t) => TYPE_LABEL[t]).join('・')}）` : ''}、ボーナス{expect.fieldBonus}%、睡眠{expect.sleepHours}時間です。「個体の期待値」タブの設定を使います。
          総合力だけは、向こうの設定がOFFでも食材を料理に使う前提で計算します（レシピLv{expect.recipeLevel}・ボーナス{expect.recipeBonus}%・使用率{expect.recipeUsage}%）。
        </p>
        <p className="note">
          神個体は、同じポケモン・同じLvで、その役割の数が一番多くなる性格・サブスキル・食材構成の個体です。
          総合力の順位は、性格・サブスキル・食材構成をランダムに決めた同じポケモン1,000匹との比較なので、1〜2%ほどの誤差があります。サブスキルの出やすさは攻略・検証Wikiの検証値（1種類あたり 金2.3%・青5.7%・白12.5%）です。リボンと、スキルの種などで上げたスキルLvは、比べる相手にも同じだけ反映します。
        </p>
        <p className="note">料理の食材数は <a href="https://github.com/SleepAPI/sleepapi" target="_blank" rel="noreferrer">SleepAPI</a>（Apache License 2.0）のデータです。</p>
      </div>
    </>
  );
}
