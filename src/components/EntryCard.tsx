import { lazy, Suspense, useState } from 'react';
import type { AppData, Entry, Method, Nature } from '../model';
import { TYPE_LABEL } from '../data/types';
import { defaultEvolutionTarget, evolutionTargets } from '../data/evolution';
import { MAX_LEVEL, METHOD_INFO, NATURE_LABEL, expBetween, type CandyCounts } from '../lib/calc';
import { EXP_MODE_LABEL, applyExp, expModeText, fmt, type ExpMode, type Row } from '../lib/compute';
import { gainText, type Gain } from '../lib/useGains';
import { ExpGain } from './ExpGain';
import { Icon } from './Icon';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';

const TrainedForm = lazy(() => import('./TrainedForm').then((m) => ({ default: m.TrainedForm })));
// 期待値のデータは大きいので、必要になってから読み込む
const IvTraits = lazy(() => import('./IvCard').then((m) => ({ default: m.IvTraits })));

interface Props {
  data: AppData;
  /** 「育成した」の結果を反映する */
  onTrained: (next: AppData, text: string) => void;
  row: Row;
  /** アメブの残り（上限が未設定なら null） */
  boostLeft: number | null;
  /** 1日の総合エナジーの伸び（ボックスの個体とつながっているとき） */
  gain?: Gain;
  index: number;
  count: number;
  expMode: ExpMode;
  incenseOnGsd: boolean;
  napTickets: number;
  onChange: (patch: Partial<Entry>) => void;
  onMove: (dir: -1 | 1) => void;
  /** 指定の順位（0始まり）へ移動 */
  onMoveTo: (to: number) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  /** アメを共通にしている同じ系統のポケモン名 */
  familyNames?: string[];
  /** ボックスに同じ個体がいるとき、その画面を開く */
  onOpenBox?: () => void;
}

const countsText = (c: CandyCounts, prefix: string) =>
  (['L', 'M', 'S'] as const).filter((s) => c[s] > 0).map((s) => `${prefix}${s}×${c[s]}`);

type PlanProps = Pick<Props, 'row' | 'expMode' | 'incenseOnGsd' | 'napTickets' | 'onChange' | 'familyNames'> & {
  /** Lv・性格・進化を別の場所で入れるとき（ボックスの画面）は、その入力欄を出さない */
  compact?: boolean;
};

/** 必要なアメ・かけら・日数と、その入力欄 */
export function CandyPlan({ row, expMode, incenseOnGsd, napTickets, onChange, familyNames = [], compact }: PlanProps) {
  const { entry: e, pokemon: p, candy, alloc } = row;
  const levelExp = p ? expBetween(e.currentLv, e.currentLv + 1, p.exp) : 0;
  const allocParts = alloc ? [...countsText(alloc.type, 'タイプ'), ...countsText(alloc.universal, '万能')] : [];
  const targets = p ? evolutionTargets(p) : [];
  const targetKey = e.evolveTo ?? (p ? defaultEvolutionTarget(p) : null);
  const autoEvoCandy = row.evo.reduce((a, s) => a + s.candy, 0);
  const evoUncertain = row.evo.some((s) => s.uncertain);

  const shortageNow = alloc?.shortageAfter ?? candy.shortage;
  const own = candy.candy - candy.shortage;
  const pct = (n: number) => `${candy.candy > 0 ? Math.min(100, (n / candy.candy) * 100) : 0}%`;

  return (
    <>
      <div className="seg method">
        {(Object.keys(METHOD_INFO) as Method[]).map((m) => (
          <button key={m} type="button" className={e.method === m ? 'on m-' + m : ''} onClick={() => onChange({ method: m })}>
            {METHOD_INFO[m].short}
          </button>
        ))}
      </div>

      {candy.valid && (
        <div className="candy-sum">
          <div className="candy-top">
            <span className="muted">必要アメ</span><b>{fmt(candy.candy)}</b>
            <span className="muted candy-left">{shortageNow > 0 ? 'あと' : ''}</span><b className={shortageNow > 0 ? 'warn' : 'ok'}>{shortageNow > 0 ? fmt(shortageNow) : '足りる'}</b>
          </div>
          <div className="candy-bar" aria-hidden="true"><span className="c-own" style={{ width: pct(own) }} /><span className="c-uni" style={{ width: pct(candy.shortage - shortageNow) }} /></div>
          <div className="candy-key muted"><span><i className="c-own" />手持ち {fmt(own)}</span>{alloc && alloc.gained > 0 && <span><i className="c-uni" />割当 {allocParts.join('・')}</span>}<span><i />不足 {fmt(shortageNow)}</span>{candy.evoCandy > 0 && <span>（Lv {fmt(candy.levelCandy)}＋進化 {fmt(candy.evoCandy)}）</span>}</div>
        </div>
      )}

      {!compact && targets.length > 0 && (
        <div className={'evo-row' + (e.evolve ? ' on' : '')}>
          <label className="check">
            <input type="checkbox" checked={!!e.evolve} onChange={(ev) => onChange({ evolve: ev.target.checked })} />
            進化させる
          </label>
          {e.evolve && (
            <>
              <select value={targetKey ?? ''} onChange={(ev) => onChange({ evolveTo: ev.target.value, evolveCandy: null })}>
                {targets.map((t) => (
                  <option key={t.target.key} value={t.target.key}>
                    {t.target.name}（アメ{t.steps.map((s) => s.candy).join('+')}{t.steps.length > 1 ? `=${t.steps.reduce((a, s) => a + s.candy, 0)}` : ''}）
                  </option>
                ))}
              </select>
              <NumberInput className="evo-candy" label={evoUncertain && e.evolveCandy == null ? '進化アメ（推定値・要確認）' : '進化アメ'}
                value={e.evolveCandy ?? null} allowEmpty placeholder={String(autoEvoCandy)} min={0} max={9999} step={10}
                onChange={(v) => onChange({ evolveCandy: v })} />
            </>
          )}
        </div>
      )}

      <div className="entry-grid">
        {!compact && <NumberInput label="現在Lv" value={e.currentLv} min={1} max={MAX_LEVEL}
          onChange={(v) => onChange({ currentLv: v ?? 1, targetLv: Math.min(MAX_LEVEL, Math.max(e.targetLv, (v ?? 1) + 1)), expToNext: null })} />}
        {!compact && <NumberInput label="目標Lv" value={e.targetLv} min={e.currentLv} max={MAX_LEVEL} onChange={(v) => onChange({ targetLv: v ?? e.currentLv })} />}
        <NumberInput label={`次Lvまで残りEXP（最大${levelExp}）`} value={e.expToNext} min={1} max={levelExp || 99999} allowEmpty
          placeholder={String(levelExp)} onChange={(v) => onChange({ expToNext: v })} />
        <NumberInput label={familyNames.length ? `手持ちアメ（${familyNames.join('・')}と共通）` : '手持ちアメ'} value={e.ownCandy} min={0} max={99999} onChange={(v) => onChange({ ownCandy: v ?? 0 })} />
        {!compact && <div className="num nature">
          <span className="num-label">性格（EXP補正）</span>
          <div className="seg small">
            {(['up', 'none', 'down'] as Nature[]).map((n) => (
              <button key={n} type="button" className={e.nature === n ? 'on' : ''} onClick={() => onChange({ nature: n })}>
                {NATURE_LABEL[n]}
              </button>
            ))}
          </div>
        </div>}
      </div>

      {candy.valid ? (
        <div className="entry-result">
          <div className="kv"><span>ゆめのかけら</span><b>{fmt(candy.shards)}</b></div>
          {alloc && (alloc.gained > 0 || candy.shortage > 0) && (
            <div className="kv wide">
              <span>アメ割当</span>
              <b>
                {allocParts.length ? allocParts.join('・') : 'なし'}
                {alloc.gained > 0 && <small>（+{fmt(alloc.gained)}{alloc.waste > 0 ? `／余り${alloc.waste}` : ''}）</small>}
                {' → 不足 '}
                <span className={alloc.shortageAfter > 0 ? 'warn' : 'ok'}>{fmt(alloc.shortageAfter)}</span>
              </b>
            </div>
          )}
          <div className="kv wide sleep">
            <span>EXP {fmt(candy.exp)} を寝て稼ぐと</span>
            <b>
              {(['sleep', 'incense', 'nap', 'napTicket', 'napFull'] as ExpMode[]).map((m) => (
                <span key={m} className={'chip' + (m === expMode ? ' on' : '')}>
                  {m === 'sleep' && incenseOnGsd ? '通常睡眠(GSDおこう)' : m === 'napTicket' ? `島＋チケ${napTickets}枚` : EXP_MODE_LABEL[m]}{' '}
                  {expModeText(row, m)}
                </span>
              ))}
            </b>
          </div>
        </div>
      ) : (
        <div className="entry-result muted">ポケモンのデータが見つかりません</div>
      )}
    </>
  );
}

export function EntryCard({ data, onTrained, row, boostLeft, gain, index, count, expMode, incenseOnGsd, napTickets, onChange, onMove, onMoveTo, onRemove, onDuplicate, familyNames, onOpenBox }: Props) {
  const { entry: e, pokemon: p } = row;
  const typeName = p ? TYPE_LABEL[p.type] : '';
  /** つながっているボックスの個体 */
  const iv = e.fromIv ? data.ivEntries.find((x) => x.id === e.fromIv) : undefined;
  const [trained, setTrained] = useState(false);

  return (
    <div className={'card entry' + (e.enabled ? '' : ' off')}>
      <div className="entry-head">
        <Moon type={p?.type} size={40} />
        <div className="who">
          <strong>{p?.name ?? e.pokemon}{row.evo.length > 0 && <span className="evo-to">→ {row.evo[row.evo.length - 1].to.name}</span>}</strong>
          <span className="muted">{[e.memo, typeName].filter(Boolean).join('・')}</span>
        </div>
        <label className="switch" title="計算に含める">
          <input type="checkbox" checked={e.enabled} onChange={(ev) => onChange({ enabled: ev.target.checked })} />
          <span />
        </label>
        <button type="button" className="icon" onClick={() => onChange({ collapsed: true })} aria-label="閉じる" title="閉じる"><Icon name="close" /></button>
      </div>
      {iv && <Suspense fallback={<div className="iv-traits muted">読み込み中…</div>}><IvTraits entry={iv} lv={e.targetLv} /></Suspense>}
      <div className="entry-order">
        <label className="muted small-note">優先順位{' '}
          <select className="order-select" value={index} onChange={(ev) => onMoveTo(Number(ev.target.value))}>
            {Array.from({ length: count }, (_, k) => <option key={k} value={k}>{k + 1}位</option>)}
          </select>
        </label>
        <div className="entry-tools">
          <button type="button" className="icon" disabled={index === 0} onClick={() => onMoveTo(0)} aria-label="一番上へ" title="一番上へ（優先順位1位）"><Icon name="top" /></button>
          <button type="button" className="icon" disabled={index === 0} onClick={() => onMove(-1)} aria-label="上へ"><Icon name="up" /></button>
          <button type="button" className="icon" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="下へ"><Icon name="down" /></button>
          <button type="button" className="icon" onClick={onDuplicate} aria-label="複製" title="複製"><Icon name="copy" /></button>
          <button type="button" className="icon danger" onClick={onRemove} aria-label="削除" title="削除"><Icon name="trash" /></button>
        </div>
      </div>

      {gain && (
        <div className="gain-row"><span className="muted">期待値/日</span><span>{fmt(Math.round(gain.from))}</span><span className="muted">→</span><b>{fmt(Math.round(gain.to))}</b><b className="ok">{gainText(gain)}</b></div>
      )}

      <CandyPlan {...{ row, expMode, incenseOnGsd, napTickets, onChange, familyNames }} />

      {p && e.currentLv < MAX_LEVEL && (
        <ExpGain key={`${e.currentLv}-${e.expToNext}`} entry={e} expType={p.exp}
          onAdd={(gained, text) => onTrained(applyExp(data, e.id, gained), `${p.name}に${text}`)} />
      )}
      {e.method === 'boost' && e.enabled && boostLeft != null && (
        <p className="note boost-line">アメブの残り: {boostLeft >= 0 ? <>ほかのポケモンに <b className="ok">{fmt(boostLeft)}個</b> 使えます</> : <b className="warn">上限を{fmt(-boostLeft)}個超えています</b>}</p>
      )}

      {row.candy.valid && (trained ? (
        <Suspense fallback={<p className="muted">読み込み中…</p>}>
          <TrainedForm data={data} entry={e} onApply={onTrained} onClose={() => setTrained(false)} />
        </Suspense>
      ) : (
        <button type="button" className="btn trained-btn" onClick={() => setTrained(true)}><Icon name="check" size={18} />育成した（Lvと在庫に反映）</button>
      ))}

      <input className="memo" placeholder="メモ" value={e.memo} onChange={(ev) => onChange({ memo: ev.target.value })} />
      {onOpenBox && <div className="send-row"><button type="button" className="btn ghost send-btn" onClick={onOpenBox}>判定・期待値を見る</button></div>}
    </div>
  );
}
