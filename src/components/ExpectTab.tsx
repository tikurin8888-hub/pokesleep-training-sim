import { useMemo, useRef, useState } from 'react';
import { useViewScroll } from '../lib/useViewScroll';
import { entryFromIv, ivSnapshot, newIvEntry, syncEntriesFromIv, type AppData, type ExpectSettings, type IvEntry } from '../model';
import { POKEMON } from '../data/pokemon';
import { defaultEvolutionTarget, getPokemon } from '../data/evolution';
import { TYPE_COLOR, TYPE_LABEL, type PokemonType } from '../data/types';
import { E4E_ENERGIES, FIELDS, NATURE_LIST, RECIPE_BONUSES, RIBBON_LABELS, SUBSKILL_LEVELS, SUBSKILL_LIST, computeIv, defaultSkillLevel, favoriteBerries, favoriteSelectable, isExpert, sortValue, type IvResult } from '../lib/expect';
import { saveNodeAsPng } from '../lib/saveImage';
import { candyFamily } from '../lib/compute';
import { IngList, IvCard, f0, f1 } from './IvCard';

/** 総合をボックス用に短く（例: 41,291 → 4.1万） */
const fShort = (n: number) => (n >= 10000 ? `${(Math.round(n / 1000) / 10).toFixed(1)}万` : Math.round(n).toLocaleString('ja-JP'));
import { SUBSKILL_SHORT } from '../data/expectLabels';
import { DetailPanel, revealTile } from './DetailPanel';
import { Icon } from './Icon';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';
import { PokemonPicker } from './PokemonPicker';
import { explainError, readScreenshot, toIvEntry } from '../lib/screenshot';

interface Props {
  data: AppData;
  update: (fn: (d: AppData) => AppData) => void;
  /** スマホで、開いたときから詳細を広げておく */
  openWide?: boolean;
}

type View = 'list' | 'result';

const TYPES = Object.keys(TYPE_LABEL) as PokemonType[];

const SORT_LABEL: Record<ExpectSettings['sortBy'], string> = {
  total: '総合', berry: 'きのみ', ing: '食材', skill: 'スキル回数', none: '入力順',
};

const TAP_OPTIONS = [30, 60, 90, 120, 180, 240, 300, 360];

export function ExpectTab({ data, update, openWide }: Props) {
  const [view, setView] = useViewScroll<View>('list');
  const [showImport, setShowImport] = useState(false);
  const s = data.expect;

  const setIv = (fn: (es: IvEntry[]) => IvEntry[]) => update((d) => ({ ...d, ivEntries: fn(d.ivEntries) }));
  // 個体を直したら、そこから取り込んだ育成リストの1匹にも Lv・性格・進化を反映
  const SYNC_KEYS: (keyof IvEntry)[] = ['pokemon', 'currentLv', 'targetLv', 'nature', 'evolveTo'];
  const patch = (id: string, p: Partial<IvEntry>) => update((d) => {
    const ivEntries = d.ivEntries.map((e) => (e.id === id ? { ...e, ...p } : e));
    const iv = ivEntries.find((e) => e.id === id);
    const sync = iv && SYNC_KEYS.some((k) => k in p);
    return { ...d, ivEntries, entries: sync ? syncEntriesFromIv(d.entries, iv) : d.entries };
  });
  const setS = (p: Partial<ExpectSettings>) => update((d) => ({ ...d, expect: { ...d.expect, ...p } }));

  const results = useMemo(() => data.ivEntries.map((e) => computeIv(e, s)), [data.ivEntries, s]);
  // 個体リストはゲームのボックスと同じく現在Lvの高い順、同じLvは図鑑番号順（同じ番号は登録順）
  const byLv = useMemo(() => {
    const dex = (key: string) => POKEMON.find((x) => x.key === key)?.id ?? 9999;
    return [...results].sort((a, b) => b.entry.currentLv - a.entry.currentLv || dex(a.entry.pokemon) - dex(b.entry.pokemon));
  }, [results]);
  const inTraining = (id: string) => data.entries.some((t) => t.fromIv === id);
  // ボックスで選んでいる個体（開いている個体）。下に入力カードを出す
  const selected = byLv.find((r) => !r.entry.collapsed) ?? null;
  // 輪の長さは、現在Lvの総合がいちばん高い個体を1とした割合
  const maxTotal = Math.max(1, ...results.map((r) => r.current?.total ?? 0));
  const select = (id: string | null) => {
    setIv((es) => es.map((e) => ({ ...e, collapsed: e.id !== id })));
  };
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
  const selectable = favoriteSelectable(s.fieldIndex);
  const fieldName = FIELDS.find((f) => f.index === s.fieldIndex)?.name ?? '';

  return (
    <>
      <nav className="views">
        <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>個体リスト<small>{data.ivEntries.length}</small></button>
        <button type="button" className={view === 'result' ? 'on' : ''} onClick={() => setView('result')}>比較・前提</button>
      </nav>
      <main className="layout">
        <div className="col-main">
          <section className={'view-list' + (view === 'list' ? ' active' : '')}>
            <h2 className="list-title">個体リスト <small>輪の長さは、いちばん高い子と比べた1日あたりの総合エナジー</small></h2>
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
            {byLv.length > 0 && (
              <div className="iv-box" role="listbox" aria-label="個体ボックス">
                {byLv.map((r) => {
                  const on = selected?.entry.id === r.entry.id;
                  const evo = r.entry.evolveTo ? POKEMON.find((x) => x.key === r.entry.evolveTo)?.name : null;
                  return (
                    <button key={r.entry.id} type="button" role="option" aria-selected={on}
                      className={'iv-tile' + (on ? ' on' : '')}
                      title={`${r.name} Lv${r.entry.currentLv}→${r.entry.targetLv}${evo ? `（${evo}に進化）` : ''}${r.entry.memo ? `・${r.entry.memo}` : ''}`}
                      onClick={(ev) => { select(on ? null : r.entry.id); if (!on) revealTile(ev.currentTarget); }}>
                      <span className="t-lv">Lv.{r.entry.currentLv}</span>
                      <Moon type={r.type} ratio={(r.current?.total ?? 0) / maxTotal}
                        badge={r.entry.check ? <span title="要確認">!</span> : inTraining(r.entry.id) ? <span title="育成中">育</span> : null} badgeClass={r.entry.check ? 'b-warn' : 'b-train'} />
                      <span className="t-name">{r.name}</span>
                      <span className="t-total">{r.current ? fShort(r.current.total) : '—'}</span>
                      {r.entry.memo && <span className="t-memo">{r.entry.memo}</span>}
                    </button>
                  );
                })}
              </div>
            )}
            {byLv.length > 0 && <p className="note box-legend">輪の長さは、いちばん高い子と比べた1日あたりの総合エナジー</p>}
            {data.ivEntries.length === 0 && <p className="muted">上の欄にポケモン名を入れて追加するか、育成リストから取り込んでください。</p>}
          </section>
        </div>

        <div className="col-side">
          <section className={'view-result' + (view === 'result' ? ' active' : '')}>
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
                  {byLv.map((r) => (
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

            <h2>計算の前提 <small>全個体に共通</small></h2>
            <div className="card settings">
              <label className="sel">
                <span className="num-label">フィールド</span>
                <select value={s.fieldIndex} onChange={(ev) => setS({ fieldIndex: Number(ev.target.value) })}>
                  {FIELDS.map((f) => <option key={f.index} value={f.index}>{f.name}</option>)}
                </select>
              </label>
              <div>
                <span className="num-label">好きなきのみ{isExpert(s.fieldIndex) ? '（1つ目がメインきのみ）' : ''}</span>
                {selectable ? (
                  <div className="fav-row">
                    {[0, 1, 2].map((i) => (
                      <select key={i} value={s.favoriteType[i] ?? 'normal'} onChange={(ev) => {
                        const next = [...s.favoriteType];
                        next[i] = ev.target.value as PokemonType;
                        setS({ favoriteType: next });
                      }}>
                        {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
                      </select>
                    ))}
                  </div>
                ) : (
                  <div className="fav-row">
                    {favs.map((t) => <span key={t} className="type-badge" style={{ background: TYPE_COLOR[t] }}>{TYPE_LABEL[t]}</span>)}
                    <small className="muted">{favs.length ? '（フィールドで決まり）' : 'なし'}</small>
                  </div>
                )}
              </div>
              {isExpert(s.fieldIndex) && (
                <div>
                  <span className="num-label">EXの効果</span>
                  <div className="seg small">
                    {([['berry', 'きのみ'], ['ing', '食材'], ['skill', 'スキル']] as const).map(([k, l]) => (
                      <button key={k} type="button" className={s.expertEffect === k ? 'on' : ''} onClick={() => setS({ expertEffect: k })}>{l}</button>
                    ))}
                  </div>
                </div>
              )}
              <NumberInput label="フィールドボーナス（%）" value={s.fieldBonus} min={0} max={100} step={5} onChange={(v) => setS({ fieldBonus: v ?? 0 })} />
              <label className="sel">
                <span className="num-label">睡眠時間（睡眠スコア {Math.round(Math.min(100, (s.sleepHours / 8.5) * 100))}）</span>
                <select value={s.sleepHours} onChange={(ev) => setS({ sleepHours: Number(ev.target.value) })}>
                  {Array.from({ length: 12 }, (_, i) => 8.5 - i * 0.5).map((h) => <option key={h} value={h}>{h}時間</option>)}
                </select>
              </label>
              <label className="sel">
                <span className="num-label">起きている間にタップする間隔</span>
                <select value={s.tapMinutes} onChange={(ev) => setS({ tapMinutes: Number(ev.target.value) })}>
                  {TAP_OPTIONS.map((m) => <option key={m} value={m}>{m === 0 ? 'タップしない' : m < 60 ? `${m}分ごと` : `${m / 60}時間ごと`}</option>)}
                </select>
              </label>
              <div className="opt-block">
                <label className="check"><input type="checkbox" checked={s.useRecipe} onChange={(ev) => setS({ useRecipe: ev.target.checked })} />食材を料理に使う前提で換算する</label>
                {s.useRecipe && (
                  <div className="opt-grid">
                    <NumberInput label="レシピLv（平均）" value={s.recipeLevel} min={1} max={70} onChange={(v) => setS({ recipeLevel: v ?? 30 })} />
                    <label className="sel">
                      <span className="num-label">レシピボーナス</span>
                      <select value={s.recipeBonus} onChange={(ev) => setS({ recipeBonus: Number(ev.target.value) })}>
                        {RECIPE_BONUSES.map((b) => <option key={b} value={b}>{b}%</option>)}
                      </select>
                    </label>
                    <NumberInput label="料理に使う割合（%）" value={s.recipeUsage} min={0} max={100} step={10} onChange={(v) => setS({ recipeUsage: v ?? 80 })} />
                  </div>
                )}
              </div>
              <div className="opt-block">
                <span className="num-label">チームからのげんき回復（げんきオール等）</span>
                <div className="opt-grid">
                  <NumberInput label="1日の回数（0で回復なし）" value={s.e4eCount} min={0} max={10} onChange={(v) => setS({ e4eCount: v ?? 0 })} />
                  <label className="sel">
                    <span className="num-label">1回の回復量</span>
                    <select value={s.e4eEnergy} onChange={(ev) => setS({ e4eEnergy: Number(ev.target.value) })}>
                      {E4E_ENERGIES.map((x) => <option key={x} value={x}>{x}</option>)}
                    </select>
                  </label>
                </div>
              </div>
              <button type="button" className="link" onClick={() => setS({ useRecipe: true, recipeLevel: 30, recipeBonus: 25, recipeUsage: 80, e4eCount: 3, e4eEnergy: 18, tapMinutes: 180, helpBonusCount: 0 })}>
                料理・げんき回復・タップ・おてボを nitoyon さんの初期設定にそろえる
              </button>
              <NumberInput label="他メンバーのおてつだいボーナス数（0〜4）" value={s.helpBonusCount} min={0} max={4} onChange={(v) => setS({ helpBonusCount: v ?? 0 })} />
              <p className="note">
                1日（24時間）あたりの期待値です。げんきは睡眠での回復と、上で入れたチームからの回復で計算します。
                料理換算がOFFのときは、食材そのもののエナジー（フィールドボーナス込み）で換算します。ONのときは、決めた割合を料理に使い（レシピボーナス・レシピLvの補正つき）、残りは食材そのものとして換算します。
                メインスキルは、エナジーチャージ・食材ゲット・食材セレクト・きのみバーストなどエナジーに直結するものだけ総合に加算し、げんき回復・ゆめのかけら・料理系などは回数と効果量の表示だけです。
                本人のおてつだいボーナスは本人の速度にだけ反映します。
                計算方法は <a href="https://github.com/nitoyon/pokesleep-tool" target="_blank" rel="noreferrer">nitoyon/pokesleep-tool</a> を利用しています。
              </p>
            </div>
          </section>
        </div>
        <DetailPanel open={!!selected} active={view === 'list'} label="選んだ個体の詳細" hint="ポケモンを選ぶと、ここに詳細と入力欄が出ます。"
          items={byLv.map((r) => ({ id: r.entry.id, name: r.name }))} currentId={selected?.entry.id ?? null} onSelect={select} startTall={openWide}>
        {selected && ((r) => (
          <IvCard
            key={r.entry.id}
            result={r}
            onChange={(p) => patch(r.entry.id, p)}
            inTraining={inTraining(r.entry.id)}
            onSendToTraining={() => {
              update((d) => {
              const ne0 = entryFromIv(r.entry);
              const same = d.entries.find((t) => candyFamily(t.pokemon) === candyFamily(ne0.pokemon));
              const ne = same ? { ...ne0, ownCandy: same.ownCandy } : ne0;
              const rest = d.entries.map((t) => ({ ...t, collapsed: true }));
              return { ...d, entries: d.settings.addToTop ? [ne, ...rest] : [...rest, ne] };
            });
            }}
            onRemove={() => { if (confirm(`${r.name} を削除しますか？`)) setIv((es) => es.filter((e) => e.id !== r.entry.id)); }}
            onDuplicate={() => setIv((es) => {
              const i = es.findIndex((e) => e.id === r.entry.id);
              return [...es.slice(0, i + 1).map((e) => ({ ...e, collapsed: true })), { ...r.entry, id: newIvEntry(r.entry.pokemon).id, collapsed: false }, ...es.slice(i + 1)];
            })}
          />
        ))(selected)}
        </DetailPanel>
      </main>
    </>
  );
}

const NATURE_SHORT = Object.fromEntries(NATURE_LIST.map((n) => [n.key, n.label]));

/** 比較表の名前欄に出す個体の詳細（スキルLv・性格・サブスキル） */
function IvDetail({ r }: { r: IvResult }) {
  const e = r.entry;
  const sk0 = r.current?.skillLevel ?? e.skillLevel;
  const sk1 = r.target?.skillLevel ?? sk0;
  return (
    <span className="iv-detail">
      <span>スキルLv{sk0}{sk1 !== sk0 ? `→${sk1}` : ''}</span>
      <span>{NATURE_SHORT[e.nature] ?? e.nature}</span>
      {(e.ribbon ?? 0) > 0 && <span>リボン {RIBBON_LABELS[e.ribbon ?? 0]}</span>}
      <span className="iv-subs">
        {SUBSKILL_LEVELS.map((lv, i) => {
          const k = e.subSkills[i];
          if (!k) return null;
          const color = SUBSKILL_LIST.find((x) => x.key === k)?.color ?? 'white';
          const locked = e.targetLv < lv;
          return <span key={lv} className={'sub-tag sub-' + color + (locked ? ' locked' : '')} title={`Lv${lv}`}>{SUBSKILL_SHORT[k] ?? k}</span>;
        })}
      </span>
    </span>
  );
}

interface TableProps { rows: IvResult[]; s: ExpectSettings; fieldName: string; favs: PokemonType[] }

function CompareTable({ ref, rows, s, fieldName, favs }: TableProps & { ref: React.Ref<HTMLDivElement> }) {
  return (
    <div className="summary" ref={ref}>
      <div className="summary-title">
        個体の期待値（1日あたり）
        <small>{fieldName}{favs.length ? `（${favs.map((t) => TYPE_LABEL[t]).join('・')}）` : ''} ボーナス{s.fieldBonus}%・睡眠{s.sleepHours}h</small>
      </div>
      <div className="table-wrap">
        <table className="iv-table">
          <thead>
            <tr>
              <th className="r">Lv</th><th className="r">総合</th><th className="r">きのみ</th><th className="r">食材</th><th className="r">スキル</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="muted center">個体がまだありません</td></tr>}
            {rows.map((r) => {
              const levels = !r.current || !r.target ? [] : r.target === r.current ? [r.current] : [r.current, r.target];
              if (levels.length === 0) {
                return <tr key={r.entry.id}><td colSpan={5} className="name-row">{r.name} <span className="warn">{r.error}</span></td></tr>;
              }
              const key = s.sortLevel === 'current' ? 0 : levels.length - 1;
              // 名前と個体の詳細は横いっぱいの行に出し、数値の列を狭い画面でも見切れないようにする
              return [
                <tr key={r.entry.id + 'n'} className="name-tr">
                  <td colSpan={5} className="name-row">
                    {r.type && <span className="type-dot" style={{ background: TYPE_COLOR[r.type] }} />}
                    <b>{r.name}</b>
                    <span className="muted"> {r.specialty}・{r.skillLabel}{r.entry.memo ? `・${r.entry.memo}` : ''}</span>
                    <IvDetail r={r} />
                  </td>
                </tr>,
                ...levels.map((lv, i) => (
                <tr key={r.entry.id + i} className={i === 0 && levels.length > 1 ? 'iv-first' : ''}>
                  <td className="r nowrap">{lv.level}{lv.pokemon !== r.entry.pokemon && <span className="memo-mini">{lv.name}</span>}</td>
                  <td className={'r' + (i === key && s.sortBy === 'total' ? ' sortkey' : '')}><b>{f0(lv.total)}</b></td>
                  <td className={'r' + (i === key && s.sortBy === 'berry' ? ' sortkey' : '')}>{f0(lv.berryEnergy)}<span className="memo-mini">{f1(lv.berryCount)}個</span></td>
                  <td className={'r' + (i === key && s.sortBy === 'ing' ? ' sortkey' : '')}>{f0(lv.ingEnergy)}<span className="memo-mini"><IngList items={lv.ingredients} /></span></td>
                  <td className={'r' + (i === key && s.sortBy === 'skill' ? ' sortkey' : '')}>{f1(lv.skillCount)}回<span className="memo-mini">{lv.convertible ? f0(lv.skillEnergy) : '換算なし'}</span></td>
                </tr>
                )),
              ];
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
