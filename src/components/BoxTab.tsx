import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useKept, useScrollMemory } from '../lib/useViewScroll';
import { boxOf, newIvEntry, openOnly, syncEntriesFromIv, type Act, type AppData, type Entry, type ExpectSettings, type IvEntry, type SelectSettings } from '../model';
import { TYPE_COLOR } from '../data/types';
import { FIELDS, favoriteBerries, jaName, pokemonInfo, sortValue } from '../lib/expect';
import { lookalikes } from '../lib/rank';
import { ivResultOf, judgeKey, settingsKey } from '../lib/judge';
import { gradeRank, type Evaluation, type Grade } from '../lib/select';
import { useJudged } from '../lib/useJudged';
import { byLevel, sendIvToTraining, type ExpMode } from '../lib/compute';
import { saveNodeAsPng } from '../lib/saveImage';
import { CompareTable } from './CompareTable';
import { DetailPanel, revealTile } from './DetailPanel';
import { Icon } from './Icon';
import { IvSheet } from './IvSheet';
import { ItemList, useItemCandidates, type Item } from './ItemList';
import { GRADE, TileScore, fPct, fTop, godOf } from './Judge';
import { Moon } from './Moon';
import { SubTags } from './SubTags';
import { TeamView } from './TeamView';

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  act: Act;
  expMode: ExpMode;
  /** 育成リストの1匹を直す（手持ちアメの共通化や個体への反映は App 側で行う） */
  onPatchEntry: (id: string, p: Partial<Entry>) => void;
  onOpenPlan: () => void;
  onOpenPick: () => void;
}

type View = 'list' | 'mint' | 'compare' | 'swap';

const SORT_LABEL: Record<ExpectSettings['sortBy'], string> = {
  total: '総合', berry: 'きのみ', ing: '食材', skill: 'スキル回数', none: '入力順',
};
// 個体を直したら、そこから取り込んだ育成リストの1匹にも反映する項目
const SYNC_KEYS: (keyof IvEntry)[] = ['pokemon', 'currentLv', 'targetLv', 'nature', 'evolveTo'];

interface TileProps {
  entry: IvEntry; ev: Evaluation | null; failed: boolean; on: boolean; training: boolean;
  /** 同じポケモンがほかにもいる */
  alike: boolean;
  onSelect: (id: string | null) => void;
}

/** ボックスの1匹。数が多いので、中身が変わったものだけ描き直す */
const BoxTile = memo(function BoxTile({ entry, ev, failed, on, training, alike, onSelect }: TileProps) {
  return (
    <button type="button" role="option" aria-selected={on}
      className={'iv-tile' + (on ? ' on' : '') + (ev?.grade === 'go' ? ' dim' : '')}
      title={[ev && `厳選${GRADE[ev.grade].short}・神個体比${fPct(godOf(ev))}・総合力 上位${fTop(ev.topPct)}`, training && '育成リストに入っています', entry.memo].filter(Boolean).join('・')}
      onClick={(e) => { onSelect(on ? null : entry.id); if (!on) revealTile(e.currentTarget); }}>
      <span className="t-lv">{entry.currentLv === entry.targetLv ? `Lv.${entry.currentLv}` : `${entry.currentLv}→${entry.targetLv}`}</span>
      <Moon type={pokemonInfo(entry.evolveTo || entry.pokemon)?.type} ratio={ev ? godOf(ev) / 100 : 0} badge={ev ? GRADE[ev.grade].mark : null} badgeClass={ev ? 'g-' + ev.grade : ''} />
      <span className="t-name">{jaName(entry.evolveTo || entry.pokemon)}</span>
      {ev ? <TileScore ev={ev} /> : <span className="t-total">{failed ? 'データなし' : '計算中…'}</span>}
      {entry.check ? <span className="t-short warn">要確認</span> : ev?.missingSubs && <span className="t-short warn">未入力あり</span>}
      {training && <span className="t-train">育成中</span>}
      {/* 同じポケモンが何匹もいるときは、開かなくても見分けられるようにする。目標Lvまでに開くものだけ */}
      {alike && <SubTags openOnly subSkills={entry.subSkills} lv={entry.targetLv} />}
      {entry.memo && <span className="t-memo">{entry.memo}</span>}
    </button>
  );
});

/** 登録した個体の一覧。1匹を開くと、判定・期待値・育成のアメをまとめて見られる */
export function BoxTab({ data, update, act, expMode, onPatchEntry, onOpenPlan, onOpenPick }: Props) {
  const [view, setView] = useKept<View>('box', 'list');
  useScrollMemory(`box:${view}`);
  const s = data.expect;
  const sel = data.select;

  const setIv = (fn: (es: IvEntry[]) => IvEntry[]) => update((d) => ({ ...d, ivEntries: fn(d.ivEntries) }));
  const patch = (id: string, p: Partial<IvEntry>) => update((d) => {
    const ivEntries = d.ivEntries.map((e) => (e.id === id ? { ...e, ...p } : e));
    const iv = ivEntries.find((e) => e.id === id);
    const before = d.ivEntries.find((e) => e.id === id);
    const sync = iv && before && SYNC_KEYS.some((k) => k in p);
    return { ...d, ivEntries, entries: sync ? syncEntriesFromIv(d.entries, iv, before) : d.entries };
  });
  const setS = (p: Partial<ExpectSettings>) => update((d) => ({ ...d, expect: { ...d.expect, ...p } }));
  const setSel = (p: Partial<SelectSettings>) => update((d) => ({ ...d, select: { ...d.select, ...p } }));

  const box = useMemo(() => boxOf(data.ivEntries), [data.ivEntries]);
  const alike = useMemo(() => lookalikes(box), [box]);
  const settings = useMemo(() => settingsKey(s, sel), [s, sel]);
  const results = useMemo(() => box.map((e) => ivResultOf(e, judgeKey(e, settings), s)), [box, s, settings]);
  const judged = useJudged(box, s, sel);
  const rows = useMemo(() => {
    const list = results.map((result) => {
      const { entry } = result;
      const state = judged.get(entry.id)!;
      return { entry, result, ...state, ev: state.judged?.ev ?? null };
    });
    // Lv順はゲームのボックスと同じ（現在Lvの高い順→図鑑番号順→登録順）。評価順は判定→総合の順位
    list.sort((a, b) => byLevel(a.entry, b.entry));
    if (sel.sortBy === 'grade') {
      const rank = (r: (typeof list)[number]) => (r.ev ? gradeRank(r.ev.grade) : 9);
      list.sort((a, b) => rank(a) - rank(b) || (a.ev?.topPct ?? 100) - (b.ev?.topPct ?? 100));
    }
    return list;
  }, [results, judged, sel.sortBy]);
  const waiting = rows.filter((r) => !r.fresh).length;
  const items = useItemCandidates(rows);
  const [item, setItem] = useState<Item>('seed');
  const inTraining = new Set(data.entries.map((t) => t.fromIv));

  // 開いている個体（collapsed: false の1匹）
  const selected = rows.find((r) => !r.entry.collapsed) ?? null;
  const select = useCallback((id: string | null) => update((d) => ({ ...d, ivEntries: openOnly(d.ivEntries, id) })), [update]);

  const sorted = useMemo(() => {
    const shown = results.filter((r) => !r.entry.hidden);
    return s.sortBy === 'none' ? shown : shown.sort((a, b) => sortValue(b, s) - sortValue(a, s));
  }, [results, s]);

  // 比較に表示するボタンは、探しやすいようにボックスの「Lv順」と同じ並び
  const chips = useMemo(() => [...results].sort((a, b) => byLevel(a.entry, b.entry)), [results]);

  const tableRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const saveImage = async () => {
    if (!tableRef.current) return;
    setSaving(true);
    try { await saveNodeAsPng(tableRef.current, 'pokesleep-iv'); } finally { setSaving(false); }
  };

  const favs = useMemo(() => favoriteBerries(s), [s]);
  const fieldName = FIELDS.find((f) => f.index === s.fieldIndex)?.name ?? '';

  return (
    <>
      <nav className="views">
        <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>ボックス<small>{box.length}</small></button>
        <button type="button" className={view === 'mint' ? 'on' : ''} onClick={() => setView('mint')}>たね・ミント<small>{items.seeds.length + items.mints.length}</small></button>
        <button type="button" className={view === 'compare' ? 'on' : ''} onClick={() => setView('compare')}>比較リスト</button>
        <button type="button" className={view === 'swap' ? 'on' : ''} onClick={() => setView('swap')}>編成</button>
      </nav>
      <main className="layout">
        <div className="col-main">
          <section className={'view-list' + (view === 'list' ? ' active' : '')}>
            <h2 className="list-title">ボックス <small>目標Lv（進化させるなら進化後）で判定。輪の長さは神個体比</small></h2>
            {rows.length > 0 && (
              <>
                <div className="pick-tools">
                  <div className="seg small">
                    <button type="button" className={sel.sortBy === 'grade' ? 'on' : ''} onClick={() => setSel({ sortBy: 'grade' })}>評価順</button>
                    <button type="button" className={sel.sortBy === 'box' ? 'on' : ''} onClick={() => setSel({ sortBy: 'box' })}>Lv順</button>
                  </div>
                  <span className="muted small-note" aria-live="polite">{waiting > 0 ? `計算中… 残り${waiting}匹` : ''}</span>
                </div>
                <div className="iv-box pick-box" role="listbox" aria-label="ボックス">
                  {rows.map(({ entry, ev, failed }) => (
                    <BoxTile key={entry.id} entry={entry} ev={ev} failed={failed} on={entry.id === selected?.entry.id} training={inTraining.has(entry.id)} alike={alike.has(entry.id)} onSelect={select} />
                  ))}
                </div>
                <ul className="pick-legend">
                  <li className="box-legend">輪の長さは神個体比</li>
                  {(Object.keys(GRADE) as Grade[]).map((g) => <li key={g}><b className={'g-' + g}>{GRADE[g].short}</b> {GRADE[g].hint}</li>)}
                </ul>
              </>
            )}
            {rows.length === 0 && <p className="muted">捕まえた子は「厳選」で見比べて、良い子だけここに登録します。もう育てている子も、「厳選」で入れて「登録」を押してください。<button type="button" className="link" onClick={onOpenPick}>厳選を開く</button></p>}
          </section>
          <section className={'view-mint' + (view === 'mint' ? ' active' : '')}>
            <h2>たね・ミント候補 <small>使うおすすめ順</small></h2>
            <ItemList items={items} item={item} onItem={setItem} boxCount={box.length} waiting={waiting} currentId={selected?.entry.id ?? null} onSelect={select} />
          </section>
        </div>

        <div className="col-side">
          <section className={'view-result' + (view === 'swap' ? ' active' : '')}>
            <h2>編成 <small>好きなきのみに合う5匹を探す・入れ替えて比べる</small></h2>
            <TeamView data={data} box={box} update={update} setS={setS} active={view === 'swap'} />
          </section>
          <section className={'view-result' + (view === 'compare' ? ' active' : '')}>
            <h2>比較リスト</h2>
            <div className="result-tools">
              <div className="seg small">
                {(Object.keys(SORT_LABEL) as ExpectSettings['sortBy'][]).map((k) => (
                  <button key={k} type="button" className={s.sortBy === k ? 'on' : ''} onClick={() => setS({ sortBy: k })}>{SORT_LABEL[k]}</button>
                ))}
              </div>
              {s.sortBy !== 'none' && (
                <div className="seg small lv-seg">
                  <button type="button" className={s.sortLevel === 'current' ? 'on' : ''} onClick={() => setS({ sortLevel: 'current' })}>現在Lvで並替</button>
                  <button type="button" className={s.sortLevel === 'target' ? 'on' : ''} onClick={() => setS({ sortLevel: 'target' })}>目標Lvで並替</button>
                </div>
              )}
              <button type="button" className="btn" disabled={saving || results.length === 0} onClick={saveImage}><Icon name="camera" />{saving ? '作成中…' : 'リストを画像で保存'}</button>
            </div>
            {results.length > 0 && (
              <div className="vis-row">
                <span className="num-label">比較に表示（タップで切替）</span>
                <div className="vis-chips">
                  {chips.map((r) => (
                    <button key={r.entry.id} type="button" className={'chip vis' + (r.entry.hidden ? '' : ' on')}
                      onClick={() => patch(r.entry.id, { hidden: !r.entry.hidden })}>
                      {r.type && <span className="type-dot" style={{ background: TYPE_COLOR[r.type] }} />}
                      {r.name}<small>Lv{r.entry.currentLv}{r.entry.memo ? `・${r.entry.memo}` : ''}</small>
                    </button>
                  ))}
                </div>
                <div className="vis-btns">
                  <button type="button" className="link" onClick={() => setIv((es) => es.map((e) => ({ ...e, hidden: false })))}>全部表示</button>
                  <button type="button" className="link" onClick={() => setIv((es) => es.map((e) => ({ ...e, hidden: true })))}>全部非表示</button>
                </div>
              </div>
            )}
            <CompareTable ref={tableRef} rows={sorted} s={s} fieldName={fieldName} favs={favs} />
          </section>
        </div>
        <DetailPanel open={!!selected} active={view === 'list' || view === 'mint'} label="選んだ個体の詳細" hint="ポケモンを選ぶと、ここに判定・期待値・アメと入力欄が出ます。"
          items={(view === 'mint' ? (item === 'seed' ? [...items.seeds, ...items.waits] : items.mints) : rows).map(({ entry }) => ({ id: entry.id, name: jaName(entry.pokemon) }))} currentId={selected?.entry.id ?? null} onSelect={select}>
          {selected && (
            <IvSheet
              key={selected.entry.id}
              data={data}
              result={selected.result}
              judged={selected.judged}
              fresh={selected.fresh}
              failed={selected.failed}
              setSel={setSel}
              expMode={expMode}
              onChange={(p) => patch(selected.entry.id, p)}
              onPatchEntry={onPatchEntry}
              onSendToTraining={(iv, draft) => update((d) => {
                const ivEntries = d.ivEntries.map((e) => (e.id === iv.id ? { ...e, targetLv: iv.targetLv } : e));
                return sendIvToTraining({ ...d, ivEntries }, iv, draft);
              })}
              onOpenPlan={onOpenPlan}
              onClose={() => select(null)}
              onRemove={() => act((d) => ({ ...d, ivEntries: d.ivEntries.filter((e) => e.id !== selected.entry.id) }), `${selected.result.name}をボックスから削除しました`)}
              onDuplicate={() => setIv((es) => {
                const i = es.findIndex((e) => e.id === selected.entry.id);
                return [...es.slice(0, i + 1).map((e) => ({ ...e, collapsed: true })), { ...selected.entry, id: newIvEntry(selected.entry.pokemon).id, collapsed: false }, ...es.slice(i + 1).map((e) => ({ ...e, collapsed: true }))];
              })}
            />
          )}
        </DetailPanel>
      </main>
    </>
  );
}
