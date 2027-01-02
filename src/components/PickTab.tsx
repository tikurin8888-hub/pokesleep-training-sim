import { useMemo, useState } from 'react';
import { newIvEntry, openOnly, registerIv, type AppData, type Entry, type ExpectSettings, type IvEntry, type SelectSettings } from '../model';
import { evolutionTargets, getPokemon } from '../data/evolution';
import { NATURE_JA, SUBSKILL_SHORT } from '../data/expectLabels';
import { NATURE_LIST, computeIv, defaultSkillLevel, favoriteBerries, jaName, pokemonInfo } from '../lib/expect';
import { useJudged } from '../lib/useJudged';
import { carrierOf, gradeRank, type Evaluation } from '../lib/select';
import { RANK_LEVELS, boxGathers, carrierGroups, compareEvals, favExpect, finalForm, groupVerdict, marksOf, pickGroups, rarestOf, rivalsOf, skillLvMatters, type Gathers, type GroupVerdict, type PickGroup } from '../lib/rank';
import { MAX_LEVEL } from '../lib/calc';
import { sendIvToTraining, type ExpMode } from '../lib/compute';
import { AdoptView } from './AdoptView';
import { AddRow } from './AddRow';
import { ConditionTable } from './ConditionTable';
import { useKept, useScrollMemory } from '../lib/useViewScroll';
import { DetailPanel, revealTile } from './DetailPanel';
import { Icon } from './Icon';
import { IvSheet } from './IvSheet';
import { IngIcon, f0 } from './IvCard';
import { FAV_LABEL, GRADE, ROLE_JA, TileScore, fOneIn, fTop, godOf } from './Judge';
import { Moon } from './Moon';
import { SubTags } from './SubTags';

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  expMode: ExpMode;
  onPatchEntry: (id: string, p: Partial<Entry>) => void;
  /** ボックスを開く。id を渡すとその個体を開いておく */
  onOpenBox: (id?: string) => void;
  onOpenPlan: () => void;
}

/** 直前の登録・見送り。タブを移っても元に戻せるように覚えておく */
interface Action { text: string; registered: string[]; removed: IvEntry[]; to?: 'box' | 'plan' }
let lastAction: Action | null = null;
/** judge: 採用判定 / first: 採用優先。タブを移っても、見ていたほうを開く */
type Mode = 'judge' | 'first';

const NATURE_LABEL = Object.fromEntries(NATURE_LIST.map((n) => [n.key, n.label]));

interface RankRow {
  entry: IvEntry; owned: boolean; failed: boolean;
  /** 判定。食材ごとに分けたときは、その食材の要員としての判定 */
  ev: Evaluation | null;
  /** 食材ごとに分ける前の判定 */
  own: Evaluation | null;
}

/** 1つの順位で比べる範囲。食材ごとに分けたときは、食材ごとに1つ */
interface Section { ing?: { name: string; label: string; icon: string }; group: PickGroup; rows: RankRow[]; verdict: GroupVerdict | null }

/** 捕まえたポケモンを入れて、同じ系統どうしの順位を見ながら、登録するか見送るかを決める */
export function PickTab({ data, update, expMode, onPatchEntry, onOpenBox, onOpenPlan }: Props) {
  const sel = data.select;
  /** 「好物」「好物でない」にそろえたときの前提。タイプごとに1つだけ作る */
  const expectOf = useMemo(() => {
    const byType = new Map<string, ExpectSettings>();
    return (e: IvEntry) => {
      const type = pokemonInfo(e.evolveTo || e.pokemon)?.type ?? '';
      if (!byType.has(type)) byType.set(type, favExpect(e, data.expect, sel.rankFav));
      return byType.get(type)!;
    };
  }, [data.expect, sel.rankFav]);
  const [mode, setMode] = useKept<Mode>('pick', 'judge');
  useScrollMemory(`pick:${mode}`);
  const lv = sel.rankLv;
  /** ゲームで未実装のLv。順位だけに使い、個体の目標Lvには入れない */
  const future = lv > MAX_LEVEL;
  const [action, setActionState] = useState<Action | null>(lastAction);
  const setAction = (a: Action | null) => { lastAction = a; setActionState(a); };

  const setIv = (fn: (es: IvEntry[]) => IvEntry[]) => update((d) => ({ ...d, ivEntries: fn(d.ivEntries) }));
  const patch = (id: string, p: Partial<IvEntry>) => setIv((es) => es.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const setSel = (p: Partial<SelectSettings>) => update((d) => ({ ...d, select: { ...d.select, ...p } }));
  const setLv = (v: number) => update((d) => ({
    ...d,
    select: { ...d.select, rankLv: v },
    ivEntries: d.ivEntries.map((e) => (e.candidate ? { ...e, targetLv: Math.max(Math.min(v, MAX_LEVEL), e.currentLv) } : e)),
  }));

  // ---- 順位: 全員を同じLv・進化後にそろえて比べる
  /** スキルLvで順位が変わる子がいるときだけ、比べるスキルLvを選べる */
  const canSkillMax = useMemo(() => data.ivEntries.some((e) => e.candidate && skillLvMatters(e)), [data.ivEntries]);
  const skillMax = canSkillMax && !!sel.rankSkillMax;
  const groups = useMemo(() => pickGroups(data.ivEntries, lv, skillMax), [data.ivEntries, lv, skillMax]);
  const forms = useMemo(() => groups.flatMap((g) => g.forms), [groups]);
  const judged = useJudged(forms, expectOf, sel);
  const ranked = useMemo(() => groups.map((g) => {
    const byId = new Map([...g.candidates, ...g.owned].map((e) => [e.id, e]));
    let waiting = 0;
    const rows = g.forms.map((form): RankRow => {
      const { judged: j, fresh, failed } = judged.get(form.id)!;
      if (!fresh) waiting++;
      const entry = byId.get(form.id)!;
      const ev = j?.ev ?? null;
      return { entry, owned: !entry.candidate, ev, own: ev, failed };
    });
    rows.sort((a, b) => (a.ev && b.ev ? compareEvals(a.ev, b.ev) : Number(!a.ev) - Number(!b.ev)));
    const verdictOf = (rs: RankRow[]) => (waiting > 0 ? null : groupVerdict(rs.flatMap((r) => (r.ev ? [{ id: r.entry.id, owned: r.owned, ev: r.ev }] : []))));
    const split = carrierGroups(rows, sel);
    const sections: Section[] = split && !sel.rankMixed
      ? split.map((c) => {
        const ids = new Set(c.list.map((r) => r.entry.id));
        const has = (e: IvEntry) => ids.has(e.id);
        return { ing: { name: c.ing, label: c.label, icon: c.icon }, group: { family: g.family, candidates: g.candidates.filter(has), owned: g.owned.filter(has), forms: g.forms.filter(has) }, rows: c.list, verdict: verdictOf(c.list) };
      }).sort((a, b) => Number(b.group.candidates.length > 0) - Number(a.group.candidates.length > 0)) // ボックスの子だけの食材は後ろ
      : [{ group: g, rows, verdict: verdictOf(rows) }];
    return { group: g, sections, waiting, canSplit: !!split };
  }), [groups, judged, sel]);

  /** 別のポケモンの、同じ食材の要員と比べるための数 */
  const hasGroups = groups.length > 0;
  const box = useMemo(() => (hasGroups ? boxGathers(data.ivEntries, lv, data.expect) : []), [hasGroups, data.ivEntries, data.expect, lv]);

  // ---- 開いている個体
  const flat = ranked.flatMap((g) => g.sections.flatMap((x) => x.rows).filter((r) => !r.owned).map((r) => r.entry));
  const selected = flat.find((e) => !e.collapsed) ?? null;
  const select = (id: string | null) => setIv((es) => openOnly(es, id));
  const result = useMemo(() => (selected ? computeIv(selected, expectOf(selected)) : null), [selected, expectOf]);
  const sheetData = useMemo(() => (selected ? { ...data, expect: expectOf(selected) } : data), [data, selected, expectOf]);
  const one = useMemo(() => (selected ? [selected] : []), [selected]);
  const state = useJudged(one, expectOf, sel).get(selected?.id ?? '');

  // ---- 追加
  const make = (iv: IvEntry): IvEntry => ({ ...iv, candidate: true, evolveTo: finalForm(iv.pokemon), targetLv: Math.max(Math.min(lv, MAX_LEVEL), iv.currentLv) });
  const push = (iv: IvEntry, open: boolean) => setIv((es) => [...es.map((e) => ({ ...e, collapsed: true })), { ...make(iv), collapsed: !open }]);
  const add = (key: string) => push(newIvEntry(key, { skillLevel: defaultSkillLevel(key) }), true);

  // ---- 登録・見送り
  const decide = (registered: string[], removed: string[], text: string) => {
    setAction({ text, registered, removed: data.ivEntries.filter((e) => removed.includes(e.id)), to: registered.length > 0 ? 'box' : undefined });
    setIv((es) => es
      .filter((e) => !removed.includes(e.id))
      .map((e) => (registered.includes(e.id) ? { ...registerIv(e), collapsed: true } : removed.length + registered.length > 1 ? { ...e, collapsed: true } : e)));
  };
  const register = (e: IvEntry) => decide([e.id], [], `${jaName(e.pokemon)}をボックスに登録しました`);
  const pass = (e: IvEntry) => decide([], [e.id], `${jaName(e.pokemon)}を見送りました`);
  const undo = () => {
    if (!action) return;
    setIv((es) => [
      // 登録したあと育成リストに入れた子は、登録したままにする
      ...es.map((e) => (action.registered.includes(e.id) && !data.entries.some((t) => t.fromIv === e.id) ? { ...e, candidate: true } : e)),
      ...action.removed.filter((r) => !es.some((e) => e.id === r.id)).map((e) => ({ ...e, collapsed: true })),
    ]);
    setAction(null);
  };

  const modes = (
    <div className="seg team-mode">
      <button type="button" className={mode === 'judge' ? 'on' : ''} aria-pressed={mode === 'judge'} onClick={() => setMode('judge')}>採用判定</button>
      <button type="button" className={mode === 'first' ? 'on' : ''} aria-pressed={mode === 'first'} onClick={() => setMode('first')}>採用優先</button>
    </div>
  );
  if (mode === 'first') {
    return (
      <main className="layout pick-layout">
        <div className="col-main">
          <section className="view-list active">
            {modes}
            <h2 className="list-title">採用優先 <small>足りない食材・きのみと、次に捕まえたい子</small></h2>
            <AdoptView data={data} setSel={setSel} />
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="layout pick-layout">
      <div className="col-main">
        <section className="view-list active">
          {modes}
          <h2 className="list-title">採用判定 <small>捕まえた子を入れて順位を見る。良い子だけボックスに登録</small></h2>
          <AddRow onPick={add} onShot={(iv, total) => push(iv, total === 1)} />
          {action && (
            <div className="card act-bar" role="status">
              <span>{action.text}</span>
              {action.to === 'box' && <button type="button" className="link" onClick={() => onOpenBox(action.registered[0])}>ボックスで見る</button>}
              {action.to === 'plan' && <button type="button" className="link" onClick={onOpenPlan}>育成計画を見る</button>}
              {action.to !== 'plan' && <button type="button" className="link" onClick={undo}>元に戻す</button>}
              <button type="button" className="icon" aria-label="お知らせを閉じる" onClick={() => setAction(null)}><Icon name="close" /></button>
            </div>
          )}
          {ranked.length > 0 ? (
            <>
              <div className="rank-lv">
                <span className="muted small-note">比べるLv</span>
                <div className="seg small">
                  {RANK_LEVELS.map((x) => <button key={x} type="button" className={lv === x ? 'on' : ''} aria-pressed={lv === x} onClick={() => setLv(x)}>{x}{x > MAX_LEVEL && <small>予測</small>}</button>)}
                </div>
              </div>
              {canSkillMax && (
                <div className="rank-lv">
                  <span className="muted small-note">スキルLv</span>
                  <div className="seg small">
                    {[false, true].map((x) => <button key={String(x)} type="button" className={skillMax === x ? 'on' : ''} aria-pressed={skillMax === x} onClick={() => setSel({ rankSkillMax: x })}>{x ? 'たねで最大' : '進化分だけ'}</button>)}
                  </div>
                </div>
              )}
              <div className="rank-lv">
                <span className="muted small-note">きのみ</span>
                <div className="seg small">
                  {([undefined, true, false] as const).map((x) => <button key={String(x)} type="button" className={sel.rankFav === x ? 'on' : ''} aria-pressed={sel.rankFav === x} onClick={() => setSel({ rankFav: x })}>{x === undefined ? '設定どおり' : FAV_LABEL[String(x) as 'true' | 'false']}</button>)}
                </div>
              </div>
              {ranked.map((g) => (
                <GroupCard key={g.group.family} {...g} box={box} data={data} lv={lv} favNow={expectOf} skillMax={skillMax} mixed={!!sel.rankMixed} onMixed={(x) => setSel({ rankMixed: x })} openId={selected?.id ?? null}
                  onOpen={(e, el) => {
                    if (!e.candidate) onOpenBox(e.id);
                    else { select(e.id === selected?.id ? null : e.id); if (e.id !== selected?.id) revealTile(el); }
                  }}
                  onAdd={add} onRegister={register} onPass={pass}
                  onEvolve={(to) => { const ids = g.group.candidates.map((e) => e.id); setIv((es) => es.map((e) => (ids.includes(e.id) && e.pokemon !== to ? { ...e, evolveTo: to } : e))); }}
                  onTakeBest={(id, group) => {
                    const rest = group.candidates.filter((e) => e.id !== id).map((e) => e.id);
                    decide([id], rest, `${jaName(group.candidates.find((e) => e.id === id)!.pokemon)}を登録し、ほか${rest.length}匹を見送りました`);
                  }}
                  onPassAll={(group) => decide([], group.candidates.map((e) => e.id), `${group.candidates.length}匹を見送りました`)}
                />
              ))}
              <p className="note rank-note">全員をLv{lv}{future ? '（ゲームで未実装のため予測）' : ''}・進化後にそろえ、素質だけで比べています（{skillMax ? 'スキルLvは全員たねで最大まで上げた場合。リボンは除く' : 'リボンと、たねで上げたスキルLvは除く'}）。順位は、役割と総合力のうち、もっと良い子に会いにくいほうで決めます。エナジーチャージ持ちのスキル得意の役割は、いつもスキルLv最大で比べます。{ranked.some((g) => g.canSplit) && !sel.rankMixed && '「食材ごと」は、いちばん多く集める食材で分け、その食材の数だけで順位と判定を決めます。'}</p>
            </>
          ) : (
            <ol className="steps muted">
              <li>捕まえたポケモンを、上の欄に名前かスクショで入れる（同じポケモンを何匹でも）</li>
              <li>順位と「登録」「全部見送り」の目安を見る</li>
              <li>良い子だけボックスに登録し、期待値とアメを見て育成計画へ</li>
            </ol>
          )}
        </section>
      </div>
      <DetailPanel open={!!selected} active label="選んだ個体の詳細" hint="ポケモンを選ぶと、ここに判定・期待値・アメと入力欄が出ます。"
        items={flat.map((e) => ({ id: e.id, name: jaName(e.pokemon) }))} currentId={selected?.id ?? null} onSelect={select}>
        {selected && result && (
          <IvSheet
            key={selected.id + (future ? ':future' : '')}
            initialLv={future ? lv : undefined}
            data={sheetData}
            result={result}
            judged={state?.judged}
            fresh={!!state?.fresh}
            failed={!!state?.failed}
            setSel={setSel}
            expMode={expMode}
            onChange={(p) => patch(selected.id, p)}
            onPatchEntry={onPatchEntry}
            onSendToTraining={(iv, draft) => {
              update((d) => {
                const ivEntries = d.ivEntries.map((e) => (e.id === iv.id ? registerIv({ ...e, targetLv: iv.targetLv }) : e));
                return sendIvToTraining({ ...d, ivEntries }, iv, draft);
              });
              setAction({ text: `${jaName(iv.pokemon)}を登録し、育成リストに入れました`, registered: [iv.id], removed: [], to: 'plan' });
            }}
            onOpenPlan={onOpenPlan}
            onClose={() => select(null)}
            onRemove={() => pass(selected)}
            onDuplicate={() => push({ ...selected, id: newIvEntry(selected.pokemon).id }, true)}
            onRegister={() => register(selected)}
          />
        )}
      </DetailPanel>
    </main>
  );
}

function verdictText(v: GroupVerdict, count: number, name: (rank: number) => string): { title: string; body: string } {
  const n = name(v.rank);
  const chance = rarestOf(v.best.ev);
  const odds = Number.isFinite(chance) ? `1割以上良い子は${fOneIn(chance)}です。` : '1割以上良い子は、ほぼいません。';
  const who = count > 1 ? `いちばん良い${n}でも、` : 'この子より';
  if (v.kind === 'pass') {
    return { title: count > 1 ? '全部見送ってよい' : '見送ってよい', body: `${who}${odds}もっと良い子を待つほうが得です。` };
  }
  if (v.kind === 'owned') return { title: '見送ってよい', body: `ボックスに、もっと良い子がいます。2匹目として育てるなら${n}です。` };
  const than = v.beatsOwned ? 'ボックスの子より上です。' : '';
  const close = v.closeRank !== null ? `${name(v.closeRank)}とはほぼ互角なので、好みで選んで大丈夫です。` : '';
  const role = ROLE_JA[v.best.ev.specialty];
  const other = v.otherRank !== null && !close ? `決め手は${v.by === 'total' ? '総合力' : role}です。${v.by === 'total' ? role : '総合力'}で選ぶなら${name(v.otherRank)}です。` : '';
  return v.best.ev.grade === 'stop'
    ? { title: `${n}を登録（厳選は終了）`, body: `${than}この子より${odds}${close}${other}` }
    : { title: `${n}を登録（妥協）`, body: `${than}当面はこの子で十分です。この子より${odds}${close}${other}` };
}

interface GroupProps {
  data: AppData; lv: number;
  /** 今の条件での前提 */
  favNow: (e: IvEntry) => ExpectSettings;
  group: PickGroup; sections: Section[]; waiting: number; skillMax: boolean; openId: string | null;
  box: Gathers[];
  /** 集める食材ごとに分けられる */
  canSplit: boolean;
  /** 分けずに、まとめて比べている */
  mixed: boolean;
  onMixed: (mixed: boolean) => void;
  onOpen: (e: IvEntry, el: HTMLElement) => void;
  onAdd: (key: string) => void;
  onRegister: (e: IvEntry) => void;
  onPass: (e: IvEntry) => void;
  onEvolve: (to: string) => void;
  onTakeBest: (id: string, group: PickGroup) => void;
  onPassAll: (group: PickGroup) => void;
}

/** 判定の枠に出す、今の順位の数 */
const NOW_ROWS = 4;

/** 同じ系統の個体。食材得意で集める食材が違えば、食材ごとに順位を分ける */
function GroupCard(props: GroupProps) {
  const { data, group, sections, canSplit, mixed, onMixed, onAdd, onEvolve } = props;
  const { candidates } = group;
  const first = candidates[0];
  const aims = [...new Set(candidates.map((e) => e.evolveTo || e.pokemon))];
  const base = getPokemon(first.pokemon);
  const finals = base ? evolutionTargets(base).map((t) => t.target).filter((t) => t.evoLeft === 0 && pokemonInfo(t.key)) : [];
  const marks = useMemo(() => marksOf(group, data.ivEntries), [group, data.ivEntries]);

  return (
    <section className="card rank-card active">
      <div className="rank-head">
        <strong>{aims.map(jaName).join('・')}</strong>
        <span className="muted small-note">{candidates.length}匹{group.owned.length > 0 ? `＋ボックス${group.owned.length}匹` : ''}</span>
        <button type="button" className="btn ghost small" onClick={() => onAdd(candidates[candidates.length - 1].pokemon)}>もう1匹追加</button>
      </div>
      {finals.length > 1 && (
        <label className="sel rank-evo">
          <span className="num-label">進化先（全員に反映）</span>
          <select value={aims.length === 1 ? aims[0] : ''} onChange={(ev) => onEvolve(ev.target.value)}>
            {(aims.length > 1 || !finals.some((f) => f.key === aims[0])) && <option value={aims.length === 1 ? aims[0] : ''} disabled>{aims.length > 1 ? 'それぞれ' : jaName(aims[0])}</option>}
            {finals.map((f) => <option key={f.key} value={f.key}>{f.name}</option>)}
          </select>
        </label>
      )}
      {canSplit && (
        <div className="rank-lv rank-split">
          <span className="muted small-note">比べ方</span>
          <div className="seg small">
            {[false, true].map((x) => <button key={String(x)} type="button" className={mixed === x ? 'on' : ''} aria-pressed={mixed === x} onClick={() => onMixed(x)}>{x ? 'まとめて' : '食材ごと'}</button>)}
          </div>
        </div>
      )}
      {sections.map((x) => (
        <div key={x.ing?.name ?? ''} className={x.ing && 'rank-section'}>
          {x.ing && <h3 className="rank-ing"><IngIcon name={x.ing.name} label="" emoji={x.ing.icon} />{x.ing.label}要員 <small className="muted">{x.rows.length}匹</small></h3>}
          <RankSection {...props} {...x} marks={marks} />
        </div>
      ))}
    </section>
  );
}

/** 食材の要員としてより、総合力やほかの食材も数えた判定のほうが良い */
const betterMixed = ({ ev, own }: Pick<RankRow, 'ev' | 'own'>) => !!ev && !!own && gradeRank(own.grade) < gradeRank(ev.grade);

/** 比べる相手として出す、別のポケモンの数 */
const RIVALS = 5;

/** 別のポケモンも含めた、同じ食材の要員の中での位置。1日に集める数だけで比べる */
function Rivals({ ing, rows, rivals, marks, lv }: { ing: { name: string; label: string }; rows: RankRow[]; rivals: Gathers[]; marks: Map<string, string>; lv: number }) {
  if (rivals.length === 0) return <p className="muted small-note rivals-none">ボックスに、ほかのポケモンの{ing.label}要員はいません。登録すると、ここで比べられます。</p>;
  const own = rows.flatMap((r) => {
    const count = r.ev?.ings.find((x) => x.name === ing.name)?.count;
    return count === undefined ? [] : [{ id: r.entry.id, entry: r.entry, name: jaName(r.ev!.result.pokemon), count, isNew: !r.owned }];
  });
  const all = [...own, ...rivals.map((g) => ({ id: g.entry.id, entry: g.entry, name: jaName(g.form), count: g.counts[ing.name], isNew: false }))].sort((a, b) => b.count - a.count);
  const at = all.findIndex((x) => x.isNew);
  if (at < 0) return null;
  const best = all[at];
  const rival = rivals[0];
  const pct = Math.round((best.count / rival.counts[ing.name]) * 100);
  const who = marks.size > 1 ? marks.get(best.id) : 'この子';
  const near = new Set(rivals.slice(0, RIVALS).map((g) => g.entry.id));
  const shown = all.map((x, i) => ({ ...x, no: i + 1 })).filter((x) => near.has(x.id) || own.some((o) => o.id === x.id));
  return (
    <div className="rivals">
      <h3>ほかの{ing.label}要員と比べると <small className="muted">Lv{lv}で1日に集まる数</small></h3>
      <p>{who}は{all.length}匹中{at + 1}位。ボックスでいちばん多い{jaName(rival.form)}{pct === 100 ? 'と同じくらいです。' : pct > 100 ? `より${pct - 100}%多く集めます。` : `の${pct}%です。`}</p>
      <ol>
        {shown.map((x) => (
          <li key={x.id} className={x.isNew ? 'new' : undefined}>
            <span className="nowrap">{x.no}位</span>
            <span className="rivals-who">{marks.size > 1 && marks.has(x.id) && <b className="rank-mark">{marks.get(x.id)}</b>}<b>{x.name} {x.entry.ingredient}</b> <small className="muted">{NATURE_JA[x.entry.nature] ?? x.entry.nature}{!x.isNew && `・今Lv${x.entry.currentLv}`}</small>
              <i style={{ width: `${(x.count / all[0].count) * 100}%` }} /></span>
            <b className="rivals-n">{f0(x.count)}個</b>
          </li>
        ))}
        {rivals.length > RIVALS && <li className="muted">ほかのポケモンは上位{RIVALS}匹まで</li>}
      </ol>
    </div>
  );
}

/** 1つの順位と、採用か見送りかの目安 */
function RankSection({ box, canSplit, data, lv, favNow, ing, group, rows, waiting, verdict, marks, skillMax, openId, onOpen, onRegister, onPass, onTakeBest, onPassAll }: Omit<GroupProps, 'group'> & Section & { marks: Map<string, string> }) {
  const { candidates } = group;
  /** 比べる相手がいるときは、順位が入れ替わっても変わらない印（A・B…）で呼ぶ */
  const many = marks.size > 1;
  const text = verdict && verdictText(verdict, candidates.length, (rank) => (many ? marks.get(rows[rank].entry.id)! : 'この子'));
  /** 別のポケモンと比べる食材。まとめて比べていて食材が分かれるときは、比べない */
  const carrier = ing ?? (!canSplit && rows[0]?.ev ? carrierOf(rows[0].ev) : null);
  // 役割・総合がいちばん高い子に印を付ける（比べる相手がいるときだけ）
  const evs = rows.flatMap((r) => (r.ev ? [r.ev] : []));
  const sameRole = new Set(evs.map((ev) => (ev.specialty === 'ing' ? ev.main?.name : ev.specialty))).size === 1;
  const roleVal = (ev: Evaluation) => (ev.specialty === 'ing' ? ev.main?.meals ?? 0 : godOf(ev));
  const topRole = evs.length > 1 && sameRole ? Math.max(...evs.map(roleVal)) : Infinity;
  const topTotal = evs.length > 1 ? Math.max(...evs.map((ev) => ev.power)) : Infinity;
  const missing = rows.some((r) => !r.owned && r.ev?.missingSubs);
  /** 食材では見送りでも、総合力などで残す価値がある子 */
  const saved = ing && verdict?.kind !== 'take' ? rows.filter((r) => !r.owned && betterMixed(r)) : [];
  const unchecked = rows.some((r) => !r.owned && r.entry.check);

  return (
    <>
      {candidates.length > 0 && <div className={'rank-verdict' + (verdict ? ` k-${verdict.kind} g-${verdict.best.ev.grade}` : '')} aria-live="polite">
        {text ? <><b>{text.title}</b><p>{text.body}</p></> : <p className="muted">{waiting > 0 ? '順位を計算中…' : '期待値データがまだないため、比べられません。'}</p>}
        {rows.length > 1 && evs.length > 0 && (
          <ol className="rank-now" aria-label="今の順位">
            {rows.slice(0, NOW_ROWS).map(({ entry: e, owned, ev }, i) => (
              <li key={e.id}>
                <span className="nowrap">{ev ? `${i + 1}位` : '—'}</span>
                <b className="rank-mark">{marks.get(e.id)}</b>
                <span className="rank-now-who"><b>{NATURE_JA[e.nature] ?? e.nature}{ev?.specialty === 'ing' && ` ${e.ingredient}`}</b>{owned && <small>（ボックス）</small>} <small className="muted">{e.subSkills.flatMap((x) => (x ? [SUBSKILL_SHORT[x] ?? x] : [])).join('・') || 'サブスキル未入力'}</small></span>
                {ev && <b className={'nowrap g-' + ev.grade}>{GRADE[ev.grade].short}</b>}
              </li>
            ))}
            {rows.length > NOW_ROWS && <li className="muted">ほか{rows.length - NOW_ROWS}匹は下の一覧</li>}
          </ol>
        )}
        {verdict && <ConditionTable ing={ing?.name} data={data} group={group} lv={lv} skillMax={skillMax}
          favNow={(e) => { const type = pokemonInfo(e.evolveTo || e.pokemon)?.type; return !!type && favoriteBerries(favNow(e)).includes(type); }}
          marks={marks} />}
        {skillMax && !candidates.some(skillLvMatters) && <p className="muted small-note">このスキルは、Lvを上げても判定と順位は変わりません。</p>}
        {saved.length > 0 && <p className="warn small-note">{many ? saved.map((r) => marks.get(r.entry.id)).join('・') : 'この子'}は、総合力やほかの食材も数えると「{GRADE[saved[0].own!.grade].short}」です。「まとめて」でも確かめてください。</p>}
        {missing && <p className="warn small-note">サブスキルが未入力の子は、低めに出ます。</p>}
        {unchecked && <p className="warn small-note">「要確認」の子は、読み取った内容を確かめてから決めてください。</p>}
        {verdict?.kind === 'take' && candidates.length > 1 && (
          <button type="button" className="btn" onClick={() => onTakeBest(verdict.best.id, group)}>{marks.get(verdict.best.id)}を登録して、ほか{ing ? `${candidates.length - 1}匹` : ''}は見送る</button>
        )}
        {verdict && verdict.kind !== 'take' && candidates.length > 1 && (
          <button type="button" className="btn" onClick={() => onPassAll(group)}>{candidates.length}匹とも見送る</button>
        )}
      </div>}
      {verdict && carrier && <Rivals ing={carrier} rows={rows} rivals={rivalsOf(box, group.family, carrier.name)} marks={marks} lv={lv} />}
      <ol className="rank-list">
        {rows.map(({ entry: e, owned, ev, own, failed }, i) => (
          <li key={e.id} className={'rank-row' + (e.id === openId ? ' on' : '') + (owned ? ' owned' : '')}>
            <button type="button" className="rank-main" aria-expanded={owned ? undefined : e.id === openId} onClick={(x) => onOpen(e, x.currentTarget)}>
              <span className="rank-no">{ev ? <><b>{i + 1}</b>位</> : '—'}</span>
              <Moon type={pokemonInfo(e.evolveTo || e.pokemon)?.type} ratio={ev ? godOf(ev) / 100 : 0} size={40} badge={ev ? GRADE[ev.grade].mark : null} badgeClass={ev ? 'g-' + ev.grade : ''} />
              <span className="rank-who">
                <span>{many && <b className="rank-mark">{marks.get(e.id)}</b>}<b>{jaName(e.pokemon)}</b> <small className="muted">Lv{e.currentLv}{e.memo ? `・${e.memo}` : ''}</small>{owned && <small className="rank-owned">ボックス</small>}{e.check && <small className="warn"> 要確認</small>}</span>
                <small className="muted">{NATURE_LABEL[e.nature] ?? e.nature}{ev?.specialty === 'ing' && `・食材${e.ingredient}`}</small>
                {ing && betterMixed({ ev, own }) && <small className="muted">まとめて比べると「{GRADE[own!.grade].short}」</small>}
              </span>
              {ev ? (
                <span className="rank-score">
                  <span className={roleVal(ev) === topRole ? 'best' : ''} title={roleVal(ev) === topRole ? `${ROLE_JA[ev.specialty]}がいちばん多い` : undefined}><TileScore ev={ev} /></span>
                  <small className={ev.power === topTotal ? 'best' : ''} title={ev.power === topTotal ? '総合力がいちばん高い' : undefined}>総合 上位{fTop(ev.topPct)}</small>
                </span>
              ) : <span className="rank-score"><small>{failed ? 'データなし' : '計算中…'}</small></span>}
            </button>
            <div className="rank-act">
              <SubTags subSkills={e.subSkills} lv={ev?.result.level ?? e.targetLv} />
              {!owned && <>
                <button type="button" className="btn ghost small" onClick={() => onPass(e)}>見送る</button>
                <button type="button" className="btn ghost small reg" onClick={() => onRegister(e)}>登録</button>
              </>}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
