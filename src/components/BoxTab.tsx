import { useMemo, useRef, useState } from 'react';
import { useViewScroll } from '../lib/useViewScroll';
import { ivSnapshot, newIvEntry, syncEntriesFromIv, type AppData, type Entry, type ExpectSettings, type IvEntry, type SelectSettings } from '../model';
import { POKEMON } from '../data/pokemon';
import { defaultEvolutionTarget, getPokemon } from '../data/evolution';
import { TYPE_COLOR } from '../data/types';
import { FIELDS, computeIv, defaultSkillLevel, favoriteBerries, jaName, pokemonInfo, sortValue } from '../lib/expect';
import { evaluate, gradeRank, type Grade } from '../lib/select';
import { sendIvToTraining, type ExpMode } from '../lib/compute';
import { saveNodeAsPng } from '../lib/saveImage';
import { explainError, readScreenshot, toIvEntry } from '../lib/screenshot';
import { CompareTable } from './CompareTable';
import { DetailPanel, revealTile } from './DetailPanel';
import { Icon } from './Icon';
import { IvSheet } from './IvSheet';
import { GRADE, TileScore, fPct, fTop, godOf, useHeavy } from './Judge';
import { Moon } from './Moon';
import { PokemonPicker } from './PokemonPicker';

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  expMode: ExpMode;
  /** 育成リストの1匹を直す（手持ちアメの共通化や個体への反映は App 側で行う） */
  onPatchEntry: (id: string, p: Partial<Entry>) => void;
  onOpenPlan: () => void;
}

type View = 'list' | 'compare';

const SORT_LABEL: Record<ExpectSettings['sortBy'], string> = {
  total: '総合', berry: 'きのみ', ing: '食材', skill: 'スキル回数', none: '入力順',
};
// 個体を直したら、そこから取り込んだ育成リストの1匹にも反映する項目
const SYNC_KEYS: (keyof IvEntry)[] = ['pokemon', 'currentLv', 'targetLv', 'nature', 'evolveTo'];
const dexOf = (key: string) => POKEMON.find((x) => x.key === key)?.id ?? 9999;

/** 登録した個体の一覧。1匹を開くと、判定・期待値・育成のアメをまとめて見られる */
export function BoxTab({ data, update, expMode, onPatchEntry, onOpenPlan }: Props) {
  const [view, setView] = useViewScroll<View>('list');
  const [showImport, setShowImport] = useState(false);
  const s = data.expect;
  const sel = data.select;

  const setIv = (fn: (es: IvEntry[]) => IvEntry[]) => update((d) => ({ ...d, ivEntries: fn(d.ivEntries) }));
  const patch = (id: string, p: Partial<IvEntry>) => update((d) => {
    const ivEntries = d.ivEntries.map((e) => (e.id === id ? { ...e, ...p } : e));
    const iv = ivEntries.find((e) => e.id === id);
    const sync = iv && SYNC_KEYS.some((k) => k in p);
    return { ...d, ivEntries, entries: sync ? syncEntriesFromIv(d.entries, iv) : d.entries };
  });
  const setS = (p: Partial<ExpectSettings>) => update((d) => ({ ...d, expect: { ...d.expect, ...p } }));
  const setSel = (p: Partial<SelectSettings>) => update((d) => ({ ...d, select: { ...d.select, ...p } }));

  const results = useMemo(() => data.ivEntries.map((e) => computeIv(e, s)), [data.ivEntries, s]);
  const heavy = useHeavy(data.ivEntries, s);
  const rows = useMemo(() => {
    const list = results.map((result) => {
      const { entry } = result;
      const d = heavy.get(entry.id);
      const fresh = d && d.entry === entry && d.expect === s;
      // 直した直後は前の判定を残しておく（計算し直すあいだに並び順や表示が飛ばないように）
      return { entry, result, done: d, fresh: !!fresh, failed: !!fresh && !d.heavy, ev: d?.heavy ? evaluate(entry, d.heavy, sel) : null };
    });
    // Lv順はゲームのボックスと同じ（現在Lvの高い順→図鑑番号順→登録順）。評価順は判定→総合の順位
    list.sort((a, b) => b.entry.currentLv - a.entry.currentLv || dexOf(a.entry.pokemon) - dexOf(b.entry.pokemon));
    if (sel.sortBy === 'grade') {
      const rank = (r: (typeof list)[number]) => (r.ev ? gradeRank(r.ev.grade) : 9);
      list.sort((a, b) => rank(a) - rank(b) || (a.ev?.topPct ?? 100) - (b.ev?.topPct ?? 100));
    }
    return list;
  }, [results, heavy, s, sel]);
  const waiting = rows.filter((r) => !r.fresh).length;
  const inTraining = new Set(data.entries.map((t) => t.fromIv));

  // 開いている個体（collapsed: false の1匹）
  const selected = rows.find((r) => !r.entry.collapsed) ?? null;
  const select = (id: string | null) => setIv((es) => es.map((e) => ({ ...e, collapsed: e.id !== id })));

  const sorted = useMemo(() => {
    if (s.sortBy === 'none') return results;
    return [...results].sort((a, b) => sortValue(b, s) - sortValue(a, s));
  }, [results, s]);

  const add = (key: string) =>
    setIv((es) => [...es.map((e) => ({ ...e, collapsed: true })), newIvEntry(key, { skillLevel: defaultSkillLevel(key) })]);

  const importFromTraining = (ids: string[]) => {
    const src = data.entries.filter((e) => ids.includes(e.id));
    const made = src.map((t) => ({ t, iv: newIvEntry(t.pokemon, { skillLevel: defaultSkillLevel(t.pokemon), currentLv: t.currentLv, targetLv: Math.max(t.targetLv, t.currentLv), memo: t.memo, evolveTo: t.evolve ? (t.evolveTo ?? (getPokemon(t.pokemon) ? defaultEvolutionTarget(getPokemon(t.pokemon)!) : null)) : null, collapsed: src.length > 1 }) }));
    update((d) => ({
      ...d,
      ivEntries: [...d.ivEntries.map((e) => ({ ...e, collapsed: true })), ...made.map((m) => m.iv)],
      // 取り込んだ育成リストの1匹と個体を紐付け、以後のLv変更などを双方に反映する
      entries: d.entries.map((e) => { const m = made.find((x) => x.t.id === e.id); return m && !e.fromIv ? { ...e, fromIv: m.iv.id } : e; }),
    }));
    setShowImport(false);
  };

  // ---- スクショ読み取り
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<{ done: number; total: number; stage?: string } | null>(null);
  const [readErrors, setReadErrors] = useState<string[]>([]);
  const readFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setReadErrors([]);
    setReading({ done: 0, total: files.length });
    const errors: string[] = [];
    for (let i = 0; i < files.length; i++) {
      try {
        const r = await readScreenshot(files[i], (stage) => setReading({ done: i, total: files.length, stage }));
        if (!r.speciesName && !(r.mainSkill && r.nature)) {
          errors.push(`${files[i].name}: ポケモンの詳細画面として読み取れませんでした`);
        } else {
          const { entry, warnings } = toIvEntry(r);
          setIv((es) => [...es.map((e) => ({ ...e, collapsed: true })), (() => { const ne = newIvEntry(entry.pokemon, { ...entry, check: warnings }); return { ...ne, base: ivSnapshot(ne) }; })()]);
        }
      } catch (err) {
        errors.push(`${files[i].name}: ${explainError(err)}`);
        if (/無料枠|有効になっていない|未設定|App Check/.test(errors[errors.length - 1])) break;
      }
      setReading({ done: i + 1, total: files.length });
    }
    setReadErrors(errors);
    setReading(null);
    setView('list');
  };

  const tableRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const saveImage = async () => {
    if (!tableRef.current) return;
    setSaving(true);
    try { await saveNodeAsPng(tableRef.current, 'pokesleep-iv'); } finally { setSaving(false); }
  };

  const favs = favoriteBerries(s);
  const fieldName = FIELDS.find((f) => f.index === s.fieldIndex)?.name ?? '';

  return (
    <>
      <nav className="views">
        <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>ボックス<small>{data.ivEntries.length}</small></button>
        <button type="button" className={view === 'compare' ? 'on' : ''} onClick={() => setView('compare')}>比較リスト</button>
      </nav>
      <main className="layout">
        <div className="col-main">
          <section className={'view-list' + (view === 'list' ? ' active' : '')}>
            <h2 className="list-title">ボックス <small>目標Lv（進化させるなら進化後）で判定。輪の長さは神個体比</small></h2>
            <div className="bulk add-row">
              <PokemonPicker onPick={(key) => add(key)} />
              <button type="button" className="shot-btn" disabled={!!reading} aria-label={reading ? undefined : 'スクショから追加（複数可）'} onClick={() => fileRef.current?.click()}>
                <Icon name="camera" />{reading ? `読み取り中… ${reading.done}/${reading.total}${reading.stage ? `（${reading.stage}）` : ''}` : <span>スクショ<span className="long">から追加（複数可）</span></span>}
              </button>
              <input ref={fileRef} type="file" accept="image/*" multiple hidden
                onChange={(ev) => { const fs = Array.from(ev.target.files ?? []); ev.target.value = ''; readFiles(fs); }} />
              <button type="button" aria-label="育成リストから取り込む" title="育成リストから取り込む" aria-expanded={showImport} onClick={() => setShowImport((v) => !v)}><Icon name="import" /><span className="long">育成リストから取り込む{showImport ? ' ▲' : ' ▼'}</span></button>
            </div>
            {readErrors.length > 0 && (
              <div className="card warn-box">
                {readErrors.map((m, i) => <div key={i}>{m}</div>)}
                <button type="button" className="link" onClick={() => setReadErrors([])}>閉じる</button>
              </div>
            )}
            {showImport && (
              <div className="card import-list">
                {data.entries.length === 0 ? <p className="muted">育成リストにポケモンがいません。</p> : (
                  <>
                    <p className="note">ポケモン・現在Lv・目標Lv・メモをコピーします。性格・サブスキル・スキルLvはコピー後に入力してください。</p>
                    <ul>
                      {data.entries.map((t) => {
                        const p = POKEMON.find((x) => x.key === t.pokemon);
                        const already = data.ivEntries.some((e) => e.pokemon === t.pokemon && e.currentLv === t.currentLv);
                        return (
                          <li key={t.id}>
                            {p && <span className="type-dot" style={{ background: TYPE_COLOR[p.type] }} />}
                            <span className="grow">{p?.name ?? t.pokemon} <small className="muted">Lv{t.currentLv}→{t.targetLv}{t.memo ? `・${t.memo}` : ''}</small></span>
                            {already && <small className="muted">取り込み済み</small>}
                            <button type="button" className="btn" onClick={() => importFromTraining([t.id])}>取り込む</button>
                          </li>
                        );
                      })}
                    </ul>
                    <button type="button" className="link" onClick={() => importFromTraining(data.entries.map((e) => e.id))}>全部取り込む</button>
                  </>
                )}
              </div>
            )}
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
                  {rows.map(({ entry, ev, failed }) => {
                    const on = entry.id === selected?.entry.id;
                    return (
                      <button key={entry.id} type="button" role="option" aria-selected={on}
                        className={'iv-tile' + (on ? ' on' : '') + (ev?.grade === 'go' ? ' dim' : '')}
                        title={[ev && `厳選${GRADE[ev.grade].short}・神個体比${fPct(godOf(ev))}・総合力 上位${fTop(ev.topPct)}`, inTraining.has(entry.id) && '育成リストに入っています', entry.memo].filter(Boolean).join('・')}
                        onClick={(e) => { select(on ? null : entry.id); if (!on) revealTile(e.currentTarget); }}>
                        <span className="t-lv">{entry.currentLv === entry.targetLv ? `Lv.${entry.currentLv}` : `${entry.currentLv}→${entry.targetLv}`}</span>
                        <Moon type={pokemonInfo(entry.evolveTo || entry.pokemon)?.type} ratio={ev ? godOf(ev) / 100 : 0} badge={ev ? GRADE[ev.grade].mark : null} badgeClass={ev ? 'g-' + ev.grade : ''} />
                        <span className="t-name">{jaName(entry.evolveTo || entry.pokemon)}</span>
                        {ev ? <TileScore ev={ev} /> : <span className="t-total">{failed ? 'データなし' : '計算中…'}</span>}
                        {entry.check ? <span className="t-short warn">要確認</span> : ev?.missingSubs && <span className="t-short warn">未入力あり</span>}
                        {inTraining.has(entry.id) && <span className="t-train">育成中</span>}
                        {entry.memo && <span className="t-memo">{entry.memo}</span>}
                      </button>
                    );
                  })}
                </div>
                <ul className="pick-legend">
                  <li className="box-legend">輪の長さは神個体比</li>
                  {(Object.keys(GRADE) as Grade[]).map((g) => <li key={g}><b className={'g-' + g}>{GRADE[g].short}</b> {GRADE[g].hint}</li>)}
                </ul>
              </>
            )}
            {rows.length === 0 && <p className="muted">上の欄にポケモン名を入れるか、スクショを選んで追加してください。育成リストからも取り込めます。</p>}
          </section>
        </div>

        <div className="col-side">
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
                  {results.map((r) => (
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
            <CompareTable ref={tableRef} rows={sorted.filter((r) => !r.entry.hidden)} s={s} fieldName={fieldName} favs={favs} />
          </section>
        </div>
        <DetailPanel open={!!selected} active={view === 'list'} label="選んだ個体の詳細" hint="ポケモンを選ぶと、ここに判定・期待値・アメと入力欄が出ます。"
          items={rows.map((r) => ({ id: r.entry.id, name: r.result.name }))} currentId={selected?.entry.id ?? null} onSelect={select}>
          {selected && (
            <IvSheet
              key={selected.entry.id}
              data={data}
              result={selected.result}
              ev={selected.ev}
              done={selected.done}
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
              onRemove={() => { if (confirm(`${selected.result.name} を削除しますか？`)) setIv((es) => es.filter((e) => e.id !== selected.entry.id)); }}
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
