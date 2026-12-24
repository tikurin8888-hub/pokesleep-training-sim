import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useViewScroll } from './lib/useViewScroll';
import { boxOf, newEntry, syncIvFromEntry, type AppData, type Entry, type Method, type Settings } from './model';
import { candyFamily, compute, EXP_MODE_LABEL, fmt, sendIvsToTraining, type ExpMode } from './lib/compute';
import { cloudAvailable, loadLocal, normalize, saveCloud, saveLocal, signIn, signOutCloud, watchCloud, watchUser, type CloudUser } from './lib/storage';
import { BoxImport } from './components/BoxImport';
import { EntryCard } from './components/EntryCard';
import { DetailPanel, revealTile } from './components/DetailPanel';
import { Icon, type IconName } from './components/Icon';
import { Moon } from './components/Moon';
import { InventoryPanel } from './components/InventoryPanel';
import { NumberInput } from './components/NumberInput';
import { PokemonPicker } from './components/PokemonPicker';
import { SummaryTable } from './components/SummaryTable';
import { MAX_LEVEL, METHOD_INFO } from './lib/calc';
import { saveNodeAsPng } from './lib/saveImage';
import { gainText, useGains } from './lib/useGains';


const PickTab = lazy(() => import('./components/PickTab').then((m) => ({ default: m.PickTab })));
const BoxTab = lazy(() => import('./components/BoxTab').then((m) => ({ default: m.BoxTab })));
const CookTab = lazy(() => import('./components/CookTab').then((m) => ({ default: m.CookTab })));
const SettingsTab = lazy(() => import('./components/SettingsTab').then((m) => ({ default: m.SettingsTab })));

type Tab = 'pick' | 'box' | 'plan' | 'cook' | 'settings' | 'data';
type View = 'list' | 'candy' | 'result';
// 並びは使う順: 捕まえた子を厳選 → 良い子をボックスに登録 → 育成計画 → 育てた子で料理の食材集め
const TABS: { key: Tab; label: string; icon: IconName }[] = [
  { key: 'pick', label: '厳選', icon: 'pick' },
  { key: 'box', label: 'ボックス', icon: 'box' },
  { key: 'plan', label: '育成計画', icon: 'training' },
  { key: 'cook', label: '料理', icon: 'cook' },
  { key: 'settings', label: '設定', icon: 'settings' },
  { key: 'data', label: 'データ', icon: 'data' },
];
type SyncState = 'local' | 'syncing' | 'synced' | 'error';

export default function App() {
  const [data, setDataRaw] = useState<AppData>(() => loadLocal());
  const dataRef = useRef(data);
  dataRef.current = data;

  const [tab, setTab] = useState<Tab>(() => {
    // 途中の仕事がある画面から始める
    const box = boxOf(data.ivEntries).length;
    if (data.ivEntries.length > box) return 'pick';
    return box > 0 ? 'box' : data.entries.length > 0 ? 'plan' : 'pick';
  });
  // 開いているポケモンをボックスと育成計画で引き継ぐための覚え書き。最後に見ていた側と、その個体
  const focus = useRef<{ tab: Tab; id: string | null } | null>(null);
  // 育成リストにいない個体を開いたまま育成計画へ来たとき、ボックスに戻ったら開き直す
  const awayId = useRef<string | null>(null);
  const [view, setView] = useViewScroll<View>('list');
  const [expMode, setExpMode] = useState<ExpMode>('sleep');
  const [showOff, setShowOff] = useState(true); // 表でオフにした行をその場で戻せるよう、最初から出しておく
  const [showIvImport, setShowIvImport] = useState(false);
  const [user, setUser] = useState<CloudUser | null>(null);
  const [sync, setSync] = useState<SyncState>('local');
  const [syncError, setSyncError] = useState('');

  // ---- 保存（ローカル＋クラウド）
  const saveTimer = useRef<number | undefined>(undefined);
  const userRef = useRef<CloudUser | null>(null);
  userRef.current = user;

  const pushCloud = useCallback((d: AppData) => {
    const u = userRef.current;
    if (!u) return;
    window.clearTimeout(saveTimer.current);
    setSync('syncing');
    saveTimer.current = window.setTimeout(() => {
      saveCloud(u.uid, d)
        .then(() => setSync('synced'))
        .catch((e) => { setSync('error'); setSyncError(String(e?.message ?? e)); });
    }, 1200);
  }, []);

  const update = useCallback((fn: (d: AppData) => AppData) => {
    setDataRaw((prev) => {
      const next = { ...fn(prev), updatedAt: Date.now() };
      saveLocal(next);
      pushCloud(next);
      return next;
    });
  }, [pushCloud]);

  // ---- ログイン状態とクラウド同期
  useEffect(() => {
    if (!cloudAvailable) return;
    let off: (() => void) | undefined;
    watchUser(setUser).then((f) => (off = f)).catch((e) => setSyncError(String(e?.message ?? e)));
    return () => off?.();
  }, []);

  useEffect(() => {
    if (!user) { setSync('local'); return; }
    let off: (() => void) | undefined;
    let first = true;
    setSync('syncing');
    watchCloud(user.uid, (remote) => {
      const local = dataRef.current;
      if (!remote) {
        if (first) saveCloud(user.uid, local).then(() => setSync('synced')).catch((e) => { setSync('error'); setSyncError(String(e?.message ?? e)); });
      } else if (remote.updatedAt > local.updatedAt) {
        setDataRaw(remote);
        saveLocal(remote);
        setSync('synced');
      } else if (first && remote.updatedAt < local.updatedAt) {
        saveCloud(user.uid, local).then(() => setSync('synced')).catch(() => setSync('error'));
      } else {
        setSync('synced');
      }
      first = false;
    }).then((f) => (off = f)).catch((e) => { setSync('error'); setSyncError(String(e?.message ?? e)); });
    return () => off?.();
  }, [user]);

  // ---- 計算
  const computed = useMemo(() => compute(data), [data]);
  const gains = useGains(data);
  const gainOn = computed.rows.flatMap((r) => (r.entry.enabled ? gains.get(r.entry.id) ?? [] : []));
  const boxCount = boxOf(data.ivEntries).length;
  const pickCount = data.ivEntries.length - boxCount;

  // ---- 操作
  const setEntries = (fn: (es: Entry[]) => Entry[]) => update((d) => ({ ...d, entries: fn(d.entries) }));
  const patchEntry = (id: string, patch: Partial<Entry>) => update((d) => {
    const es = d.entries;
    const target = es.find((e) => e.id === id);
    // 手持ちアメは同じ系統（例: ヨーギラスとバンギラス）で共通にする
    const fam = target && patch.ownCandy !== undefined ? candyFamily(target.pokemon) : null;
    const entries = es.map((e) => (e.id === id ? { ...e, ...patch } : fam && candyFamily(e.pokemon) === fam ? { ...e, ownCandy: patch.ownCandy! } : e));
    // 個体期待値から取り込んだものは、Lv・ポケモンを元の個体にも反映
    const changed = entries.find((e) => e.id === id);
    const sync = changed?.fromIv && ('currentLv' in patch || 'targetLv' in patch || 'pokemon' in patch);
    return { ...d, entries, ivEntries: sync ? syncIvFromEntry(d.ivEntries, changed) : d.ivEntries };
  });
  /** 新しいポケモンを入れる（設定により先頭か末尾）。ほかはたたむ */
  const insertNew = (es: Entry[], e: Entry): Entry[] => {
    const rest = es.map((x) => ({ ...x, collapsed: true }));
    return data.settings.addToTop ? [e, ...rest] : [...rest, e];
  };
  /** 新しく入れるポケモンに、同じ系統の手持ちアメを引き継ぐ */
  const withFamilyCandy = (es: Entry[], e: Entry): Entry => {
    const same = es.find((x) => candyFamily(x.pokemon) === candyFamily(e.pokemon));
    return same ? { ...e, ownCandy: same.ownCandy } : e;
  };
  const move = (i: number, dir: -1 | 1) => setEntries((es) => {
    const j = i + dir;
    if (j < 0 || j >= es.length) return es;
    const c = [...es];
    [c[i], c[j]] = [c[j], c[i]];
    return c;
  });
  const moveTo = (i: number, to: number) => setEntries((es) => {
    if (to < 0 || to >= es.length || to === i) return es;
    const c = [...es];
    const [x] = c.splice(i, 1);
    c.splice(to, 0, x);
    return c;
  });
  const setSettings = (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const bulk = (m: Method | 'all' | 'none') =>
    setEntries((es) => es.map((e) => ({ ...e, enabled: m === 'all' ? true : m === 'none' ? false : e.method === m })));

  // ---- ボックス表示: 選んでいる（開いている）ポケモンの詳細を下に出す
  const selectedIdx = computed.rows.findIndex((r) => !r.entry.collapsed);
  const selectEntry = (id: string | null) => {
    awayId.current = null;
    setEntries((es) => es.map((e) => ({ ...e, collapsed: e.id !== id })));
  };

  const toggleIvImport = () => {
    // 開いた詳細シートがスマホで一覧に重なるので、先に閉じる
    if (!showIvImport && selectedIdx >= 0) selectEntry(null);
    setShowIvImport(!showIvImport);
  };

  // ---- タブの切り替え: 開いているポケモンを、移った先でも開いておく
  const goTab = (to: Tab) => {
    if (to === tab) return;
    const openIv = boxOf(data.ivEntries).find((e) => !e.collapsed)?.id ?? null;
    const openEntry = computed.rows[selectedIdx]?.entry;
    if (tab === 'box') focus.current = { tab, id: openIv };
    if (tab === 'plan') focus.current = { tab, id: openEntry ? openEntry.fromIv ?? null : awayId.current };
    setTab(to);
    const from = focus.current;
    if (!from || from.tab === to) return;
    if (to === 'box') {
      awayId.current = null;
      if (from.id !== openIv) update((d) => ({ ...d, ivEntries: d.ivEntries.map((e) => ({ ...e, collapsed: e.id !== from.id })) }));
    }
    if (to === 'plan') {
      const target = (from.id && data.entries.find((e) => e.fromIv === from.id)?.id) || null;
      awayId.current = target ? null : from.id;
      if (target !== (openEntry?.id ?? null)) setEntries((es) => es.map((e) => ({ ...e, collapsed: e.id !== target })));
    }
  };

  /** ボックスを開く。id を渡すとその個体を開いておく */
  const openBox = (id?: string) => {
    if (id) {
      update((d) => ({ ...d, ivEntries: d.ivEntries.map((e) => ({ ...e, collapsed: e.id !== id })) }));
      focus.current = { tab: 'box', id };
      awayId.current = null;
    }
    setTab('box');
  };

  // ---- 画像保存
  const tableRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const saveImage = async () => {
    const node = tableRef.current;
    if (!node) return;
    setSaving(true);
    try {
      await saveNodeAsPng(node);
    } finally {
      setSaving(false);
    }
  };

  const s = data.settings;
  const t = computed.totals;

  return (
    <div className="app" data-tab={tab}>
      <header className="top">
        <h1><span className="tab-icon"><Icon name={TABS.find((x) => x.key === tab)!.icon} size={20} /></span><span className="app-name">ポケスリ育成シミュレーター</span><span className="tab-name">{TABS.find((x) => x.key === tab)?.label}</span></h1>
        <div className="account">
          {cloudAvailable ? (
            user ? (
              <>
                <span className={'sync ' + sync} title={syncError}>
                  {sync === 'synced' ? <><Icon name="check" size={15} />同期済み</> : sync === 'syncing' ? '保存中…' : sync === 'error' ? '⚠ 同期エラー' : ''}
                </span>
                {user.photo && <img src={user.photo} alt="" className="avatar" referrerPolicy="no-referrer" />}
                <button type="button" className="btn ghost" onClick={() => signOutCloud()}>ログアウト</button>
              </>
            ) : (
              <button type="button" className="btn" onClick={() => signIn().catch((e) => alert('ログインに失敗しました: ' + (e?.message ?? e)))}>
                Googleでログイン
              </button>
            )
          ) : (
            <span className="sync local" title="Firebase未設定のため、この端末にだけ保存されます">この端末に保存中</span>
          )}
        </div>
        <nav className="tabs" aria-label="タブ">
          {TABS.map((x) => (
            <button key={x.key} type="button" className={tab === x.key ? 'on' : ''} aria-current={tab === x.key ? 'page' : undefined} onClick={() => goTab(x.key)}>
              <span className="tab-ico"><Icon name={x.icon} size={22} />{x.key === 'pick' && pickCount > 0 && <span className="tab-count" aria-label={`${pickCount}匹`}>{pickCount}</span>}</span>{x.label}
            </button>
          ))}
        </nav>
      </header>

      {tab === 'plan' && (
        <>
          <nav className="views">
            <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>育成リスト<small>{data.entries.length}</small></button>
            <button type="button" className={view === 'candy' ? 'on' : ''} onClick={() => setView('candy')}>アメ在庫</button>
            <button type="button" className={view === 'result' ? 'on' : ''} onClick={() => setView('result')}>結果リスト</button>
          </nav>

          <main className="layout">
            <div className="col-main">
              <section className={'view-list train-list' + (view === 'list' ? ' active' : '')}>
                <h2 className="list-title">育成リスト <small>輪は集まっているアメの割合。番号が小さいほど万能アメを優先して使う</small></h2>
                <div className="bulk add-row">
                  <PokemonPicker onPick={(key) => setEntries((es) => insertNew(es, withFamilyCandy(es, newEntry(key))))} />
                  {boxCount > 0 && (
                    <button type="button" aria-label="ボックスから取り込む" title="ボックスから取り込む" aria-expanded={showIvImport} onClick={toggleIvImport}>
                      <Icon name="import" /><span className="long">ボックスから取り込む{showIvImport ? ' ▲' : ' ▼'}</span>
                    </button>
                  )}
                </div>
                {showIvImport && (
                  <BoxImport data={data} onImport={(ids) => { update((d) => sendIvsToTraining(d, ids)); setShowIvImport(false); }} />
                )}
                {data.entries.length > 0 && (
                  <div className="bulk bulk-on">
                    <span>まとめてON:</span>
                    <button type="button" onClick={() => bulk('all')}>全部</button>
                    {(Object.keys(METHOD_INFO) as Method[]).map((m) => (
                      <button key={m} type="button" className={'m-' + m} onClick={() => bulk(m)}>{METHOD_INFO[m].short}だけ</button>
                    ))}
                    <button type="button" onClick={() => bulk('none')}>全部OFF</button>
                  </div>
                )}
                {computed.rows.length > 0 && (
                  <div className="iv-box" role="listbox" aria-label="育成ボックス（並び順=優先順位）">
                    {computed.rows.map((row, i) => {
                      const e = row.entry;
                      const on = i === selectedIdx;
                      const short = row.alloc?.shortageAfter ?? row.candy.shortage;
                      const evo = row.evo.length > 0 ? row.evo[row.evo.length - 1].to.name : null;
                      return (
                        <button key={e.id} type="button" role="option" aria-selected={on}
                          className={'iv-tile' + (on ? ' on' : '') + (e.enabled ? '' : ' off')}
                          title={`${i + 1}位 ${row.pokemon?.name ?? e.pokemon}${evo ? `→${evo}` : ''} Lv${e.currentLv}→${e.targetLv}${e.enabled ? '' : '（OFF）'}${e.memo ? `・${e.memo}` : ''}`}
                          onClick={(ev) => { selectEntry(on ? null : e.id); if (!on) revealTile(ev.currentTarget); }}>
                          <span className="t-lv">{e.currentLv}→{e.targetLv}</span>
                          <Moon type={row.pokemon?.type} ratio={row.candy.candy > 0 ? 1 - short / row.candy.candy : 1} badge={i + 1} />
                          <span className="t-name">{row.pokemon?.name ?? e.pokemon}</span>
                          <span className={'t-method m-' + e.method}>{METHOD_INFO[e.method].short}{e.enabled ? '' : '・OFF'}</span>
                          <span className={'t-short' + (short > 0 ? ' warn' : ' ok')}>{short > 0 ? `あと${fmt(short)}` : '足りる'}</span>
                          {e.memo && <span className="t-memo">{e.memo}</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
                <label className="check add-top"><input type="checkbox" checked={!!s.addToTop} onChange={(ev) => setSettings({ addToTop: ev.target.checked })} />追加したポケモンを一番上（優先順位1位）に入れる</label>
                {data.entries.length > 0 && <p className="note box-legend">輪は集まっているアメの割合。番号が小さいほど万能アメを優先して使います</p>}
                {data.entries.length === 0 && <p className="muted">上の欄にポケモン名を入れて追加してください（ひらがなでもOK）。</p>}
              </section>
            </div>

            <div className="col-side">
              <section className={'view-result' + (view === 'result' ? ' active' : '')}>
                <h2>結果リスト</h2>
                <div className="totals train-totals card">
                  <div className="kv"><span>ON</span><b>{t.count}匹</b></div>
                  <div className="kv"><span>必要アメ</span><b>{fmt(t.candy)}</b></div>
                  <div className="kv"><span>手持ち不足</span><b className={t.shortage > 0 ? 'warn' : 'ok'}>{fmt(t.shortage)}</b></div>
                  {(s.useUniversal || s.useTypeCandy) && (
                    <div className="kv"><span>割当後の不足</span><b className={t.shortageAfter > 0 ? 'warn' : 'ok'}>{fmt(t.shortageAfter)}</b></div>
                  )}
                  <div className="kv"><span>ゆめのかけら</span><b>{fmt(t.shards)}</b></div>
                  <div className="kv"><span>手持ちかけらとの差</span><b className={t.shardDiff < 0 ? 'warn' : 'ok'}>{t.shardDiff >= 0 ? '+' : ''}{fmt(t.shardDiff)}</b></div>
                  {gainOn.length > 0 && <div className="kv" title="ボックスとつながっている子の、1日の総合エナジーの伸び"><span>伸び/日{gainOn.length < t.count ? `（${gainOn.length}匹分）` : ''}</span><b className="ok">{gainText({ from: 0, to: gainOn.reduce((a, g) => a + g.to - g.from, 0) })}</b></div>}
                </div>

                <div className="result-tools train-tools">
                  <div className="seg small">
                    {(Object.keys(EXP_MODE_LABEL) as ExpMode[]).map((m) => (
                      <button key={m} type="button" className={expMode === m ? 'on' : ''} onClick={() => setExpMode(m)}>{EXP_MODE_LABEL[m]}</button>
                    ))}
                  </div>
                  {expMode === 'napTicket' && (
                    <NumberInput className="ticket-input" label="リラックスチケット枚数（1枚=7日間EXP4倍）" value={s.napTickets} min={0} max={99}
                      onChange={(v) => setSettings({ napTickets: v ?? 0 })} />
                  )}
                  {expMode === 'napFull' && <span className="muted small-note">島にいる間ずっとチケットを使った場合（カッコ内は必要枚数）</span>}
                  <label className="check"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />OFFも表示</label>
                  <button type="button" className="btn" disabled={saving} onClick={saveImage}><Icon name="camera" />{saving ? '作成中…' : 'リストを画像で保存'}</button>
                </div>
                <SummaryTable ref={tableRef} computed={computed} gains={gains} expMode={expMode} showOff={showOff} ownedShards={s.ownedShards} showAlloc={s.useUniversal || s.useTypeCandy} napTickets={s.napTickets}
                  onToggle={(id, enabled) => patchEntry(id, { enabled })} />
              </section>

              <section className={'view-candy' + (view === 'candy' ? ' active' : '')}>
                <h2>万能アメ・タイプアメ <small>チェックを入れると、ONのポケモンの不足分にリスト順で割り当て</small></h2>
                <InventoryPanel
                  inventory={data.inventory}
                  remaining={computed.remaining}
                  settings={s}
                  onInventory={(inv) => update((d) => ({ ...d, inventory: inv }))}
                  onSettings={setSettings}
                />
              </section>

              <section className={'view-result' + (view === 'result' ? ' active' : '')}>
                <h2>計算の設定</h2>
                <div className="card settings">
                  <NumberInput label="手持ちのゆめのかけら" value={s.ownedShards} max={999999999} step={1000} onChange={(v) => setSettings({ ownedShards: v ?? 0 })} />
                  <NumberInput label="睡眠EXPボーナス持ちの数（チーム内）" value={s.sleepExpBonus} max={5} onChange={(v) => setSettings({ sleepExpBonus: v ?? 0 })} />
                  <NumberInput label="おひるね島で使うリラックスチケット枚数（1枚=7日間EXP4倍）" value={s.napTickets} min={0} max={99} onChange={(v) => setSettings({ napTickets: v ?? 0 })} />
                  <label className="check">
                    <input type="checkbox" checked={s.incenseOnGsd} onChange={(e) => setSettings({ incenseOnGsd: e.target.checked })} />
                    通常睡眠でも GSD の3日間だけ せいちょうのおこうを使う
                  </label>
                  <p className="note">
                    睡眠は毎日スコア100で計算（1日100EXP、性格EXP↑は1.18倍・↓は0.82倍）。30日以上かかるときは、30日ごとにGSD 3日間（200/300/200EXP）を含めます。
                    「おこう」は毎日せいちょうのおこうを使った場合です。
                    おひるね島は1日150EXPで、7日未満で終えると獲得EXPが半分になる前提です。
                  </p>
                </div>
              </section>
            </div>
            <DetailPanel open={selectedIdx >= 0} active={view === 'list'} label="選んだポケモンの詳細" hint="ポケモンを選ぶと、ここに詳細と入力欄が出ます。"
              items={computed.rows.map((r) => ({ id: r.entry.id, name: r.pokemon?.name ?? r.entry.pokemon }))} currentId={computed.rows[selectedIdx]?.entry.id ?? null} onSelect={selectEntry}>
            {selectedIdx >= 0 && ((row, i) => (
              <EntryCard
                key={row.entry.id}
                row={row}
                gain={gains.get(row.entry.id)}
                familyNames={[...new Set(computed.rows.filter((o) => o.entry.id !== row.entry.id && candyFamily(o.entry.pokemon) === candyFamily(row.entry.pokemon)).map((o) => o.pokemon?.name ?? ''))]}
                index={i}
                count={computed.rows.length}
                expMode={expMode}
                incenseOnGsd={s.incenseOnGsd}
                napTickets={s.napTickets}
                onChange={(p) => patchEntry(row.entry.id, p)}
                onOpenBox={data.ivEntries.some((iv) => iv.id === row.entry.fromIv) ? () => goTab('box') : undefined}
                onMove={(d) => move(i, d)}
                onMoveTo={(to) => moveTo(i, to)}
                onRemove={() => { if (confirm(`${row.pokemon?.name ?? ''} を削除しますか？`)) setEntries((es) => es.filter((e) => e.id !== row.entry.id)); }}
                onDuplicate={() => setEntries((es) => [...es.slice(0, i + 1).map((e) => ({ ...e, collapsed: true })), { ...row.entry, id: newEntry(row.entry.pokemon).id, collapsed: false }, ...es.slice(i + 1)])}
              />
            ))(computed.rows[selectedIdx], selectedIdx)}
            </DetailPanel>
          </main>
        </>
      )}

      {tab === 'pick' && (
        <Suspense fallback={<p className="muted center">読み込み中…</p>}>
          <PickTab data={data} update={update} expMode={expMode} onPatchEntry={patchEntry} onOpenBox={openBox} onOpenPlan={() => { goTab('plan'); setView('list'); }} />
        </Suspense>
      )}

      {tab === 'box' && (
        <Suspense fallback={<p className="muted center">読み込み中…</p>}>
          <BoxTab data={data} update={update} expMode={expMode} onPatchEntry={patchEntry} onOpenPlan={() => { goTab('plan'); setView('list'); }} />
        </Suspense>
      )}

      {tab === 'cook' && (
        <Suspense fallback={<p className="muted center">読み込み中…</p>}>
          <CookTab data={data} update={update} onOpenBox={openBox} />
        </Suspense>
      )}

      {tab === 'settings' && (
        <Suspense fallback={<p className="muted center">読み込み中…</p>}>
          <SettingsTab data={data} update={update} />
        </Suspense>
      )}

      {tab === 'data' && <DataTab data={data} onImport={(d) => update(() => d)} user={user} />}

      <footer className="foot">
        データ出典: <a href="https://github.com/nitoyon/pokesleep-tool" target="_blank" rel="noreferrer">nitoyon/pokesleep-tool</a>
        ／ 対応レベル Lv{MAX_LEVEL} まで
      </footer>
    </div>
  );
}

function DataTab({ data, onImport, user }: { data: AppData; onImport: (d: AppData) => void; user: CloudUser | null }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pokesleep-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const importJson = async (f: File) => {
    try {
      const d = normalize(JSON.parse(await f.text()));
      if (confirm(`${d.entries.length}匹分のデータで今のデータを置き換えますか？`)) onImport(d);
    } catch {
      alert('読み込めないファイルです');
    }
  };
  return (
    <main className="data-tab">
      <section className="card">
        <h2>クラウド保存</h2>
        {cloudAvailable ? (
          user ? <p>{user.email} でログイン中。変更は自動でクラウドに保存され、他の端末にも反映されます。</p>
            : <p>右上の「Googleでログイン」でクラウド保存がはじまります（バックアップ・端末間同期）。</p>
        ) : (
          <p>Firebase の設定がまだ入っていないため、データはこのブラウザにだけ保存されています。</p>
        )}
      </section>
      <section className="card">
        <h2>スクショ読み取りの準備（最初に1回だけ）</h2>
        <p>ボックスのスクショ読み取りは、Firebase の AI Logic（Gemini Developer API の無料枠）を使います。支払い方法を登録しない限り料金はかかりません。</p>
        <ol className="steps">
          <li><a href="https://console.firebase.google.com/project/pokesleep-training-sim/ailogic" target="_blank" rel="noreferrer">Firebase コンソールの AI Logic</a> を開く（左メニューの「AI」→「AI Logic」）</li>
          <li>「始める（Get started）」を押し、<b>Gemini Developer API</b> を選んで有効にする（請求先の登録は不要）</li>
          <li>このアプリに戻ってスクショを選ぶ</li>
        </ol>
      </section>
      <section className="card">
        <h2>ファイルでバックアップ</h2>
        <p>ログインしなくても、JSONファイルで書き出し・読み込みができます。</p>
        <div className="row-btns">
          <button type="button" className="btn" onClick={exportJson}>書き出す</button>
          <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>読み込む</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
        </div>
      </section>
    </main>
  );
}
