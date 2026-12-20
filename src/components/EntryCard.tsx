import type { Entry, Method, Nature } from '../model';
import { TYPE_COLOR, TYPE_LABEL } from '../data/types';
import { defaultEvolutionTarget, evolutionTargets } from '../data/evolution';
import { MAX_LEVEL, METHOD_INFO, NATURE_LABEL, expBetween, type CandyCounts } from '../lib/calc';
import { EXP_MODE_LABEL, expModeText, fmt, type ExpMode, type Row } from '../lib/compute';
import { NumberInput } from './NumberInput';

interface Props {
  row: Row;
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
}

const countsText = (c: CandyCounts, prefix: string) =>
  (['L', 'M', 'S'] as const).filter((s) => c[s] > 0).map((s) => `${prefix}${s}×${c[s]}`);

export function EntryCard({ row, index, count, expMode, incenseOnGsd, napTickets, onChange, onMove, onMoveTo, onRemove, onDuplicate, familyNames = [] }: Props) {
  const { entry: e, pokemon: p, candy, alloc } = row;
  const levelExp = p ? expBetween(e.currentLv, e.currentLv + 1, p.exp) : 0;
  const allocParts = alloc ? [...countsText(alloc.type, 'タイプ'), ...countsText(alloc.universal, '万能')] : [];
  const typeName = p ? TYPE_LABEL[p.type] : '';
  const targets = p ? evolutionTargets(p) : [];
  const targetKey = e.evolveTo ?? (p ? defaultEvolutionTarget(p) : null);
  const autoEvoCandy = row.evo.reduce((a, s) => a + s.candy, 0);
  const evoUncertain = row.evo.some((s) => s.uncertain);

  const shortageNow = alloc?.shortageAfter ?? candy.shortage;

  if (e.collapsed) {
    return (
      <div className={'card entry compact' + (e.enabled ? '' : ' off')}>
        <label className="switch" title="計算に含める">
          <input type="checkbox" checked={e.enabled} onChange={(ev) => onChange({ enabled: ev.target.checked })} />
          <span />
        </label>
        <button type="button" className="compact-body" onClick={() => onChange({ collapsed: false })} title="タップで詳細を開く">
          <span className="compact-line1">
            <select className="order-select" value={index} onChange={(ev) => onMoveTo(Number(ev.target.value))} title="優先順位を選んで移動">
            {Array.from({ length: count }, (_, k) => <option key={k} value={k}>{k + 1}位</option>)}
          </select>
            {p && <span className="type-dot" style={{ background: TYPE_COLOR[p.type] }} />}
            <strong>{p?.name ?? e.pokemon}</strong>
            {row.evo.length > 0 && <span className="evo-to">→{row.evo[row.evo.length - 1].to.name}</span>}
            <span className={'method-chip m-' + e.method}>{METHOD_INFO[e.method].short}</span>
          </span>
          <span className="compact-line2">
            Lv{e.currentLv}→{e.targetLv}
            <span>必要 <b>{fmt(candy.candy)}</b></span>
            <span>不足 <b className={shortageNow > 0 ? 'warn' : 'ok'}>{fmt(shortageNow)}</b></span>
            <span>かけら <b>{fmt(candy.shards)}</b></span>
          </span>
        </button>
        <div className="entry-tools">
          <button type="button" className="icon" disabled={index === 0} onClick={() => onMoveTo(0)} aria-label="一番上へ" title="一番上へ（優先順位1位）">⤒</button>
          <button type="button" className="icon" disabled={index === 0} onClick={() => onMove(-1)} aria-label="上へ">▲</button>
          <button type="button" className="icon" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="下へ">▼</button>
        </div>
      </div>
    );
  }

  return (
    <div className={'card entry' + (e.enabled ? '' : ' off')}>
      <div className="entry-head">
        <label className="switch" title="計算に含める">
          <input type="checkbox" checked={e.enabled} onChange={(ev) => onChange({ enabled: ev.target.checked })} />
          <span />
        </label>
        <div className="entry-name">
          <select className="order-select" value={index} onChange={(ev) => onMoveTo(Number(ev.target.value))} title="優先順位を選んで移動">
            {Array.from({ length: count }, (_, k) => <option key={k} value={k}>{k + 1}位</option>)}
          </select>
          <strong>{p?.name ?? e.pokemon}</strong>
          {row.evo.length > 0 && <span className="evo-to">→ {row.evo[row.evo.length - 1].to.name}</span>}
          {p && <span className="type-badge" style={{ background: TYPE_COLOR[p.type] }}>{typeName}</span>}
        </div>
        <div className="entry-tools">
          <button type="button" className="icon" disabled={index === 0} onClick={() => onMoveTo(0)} aria-label="一番上へ" title="一番上へ（優先順位1位）">⤒</button>
          <button type="button" className="icon" disabled={index === 0} onClick={() => onMove(-1)} aria-label="上へ">▲</button>
          <button type="button" className="icon" disabled={index === count - 1} onClick={() => onMove(1)} aria-label="下へ">▼</button>
          <button type="button" className="icon" onClick={onDuplicate} aria-label="複製" title="複製">⧉</button>
          <button type="button" className="icon danger" onClick={onRemove} aria-label="削除" title="削除">✕</button>
          <button type="button" className="icon" onClick={() => onChange({ collapsed: true })} aria-label="たたむ" title="たたむ">⌃</button>
        </div>
      </div>

      <div className="seg method">
        {(Object.keys(METHOD_INFO) as Method[]).map((m) => (
          <button key={m} type="button" className={e.method === m ? 'on m-' + m : ''} onClick={() => onChange({ method: m })}>
            {METHOD_INFO[m].short}
          </button>
        ))}
      </div>

      {targets.length > 0 && (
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
        <NumberInput label="現在Lv" value={e.currentLv} min={1} max={MAX_LEVEL - 1}
          onChange={(v) => onChange({ currentLv: v ?? 1, targetLv: Math.max(e.targetLv, (v ?? 1) + 1), expToNext: null })} />
        <NumberInput label="目標Lv" value={e.targetLv} min={2} max={MAX_LEVEL} onChange={(v) => onChange({ targetLv: v ?? 2 })} />
        <NumberInput label={`次Lvまで残りEXP（最大${levelExp}）`} value={e.expToNext} min={1} max={levelExp || 99999} allowEmpty
          placeholder={String(levelExp)} onChange={(v) => onChange({ expToNext: v })} />
        <NumberInput label={familyNames.length ? `手持ちアメ（${familyNames.join('・')}と共通）` : '手持ちアメ'} value={e.ownCandy} min={0} max={99999} onChange={(v) => onChange({ ownCandy: v ?? 0 })} />
        <div className="num nature">
          <span className="num-label">性格（EXP補正）</span>
          <div className="seg small">
            {(['up', 'none', 'down'] as Nature[]).map((n) => (
              <button key={n} type="button" className={e.nature === n ? 'on' : ''} onClick={() => onChange({ nature: n })}>
                {NATURE_LABEL[n]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {candy.valid ? (
        <div className="entry-result">
          <div className="kv"><span>必要アメ</span><b>{fmt(candy.candy)}</b>
            {candy.evoCandy > 0 && <small className="muted">（Lv {fmt(candy.levelCandy)}＋進化 {fmt(candy.evoCandy)}）</small>}</div>
          <div className="kv"><span>不足</span><b className={candy.shortage > 0 ? 'warn' : 'ok'}>{fmt(candy.shortage)}</b></div>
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

      <input className="memo" placeholder="メモ" value={e.memo} onChange={(ev) => onChange({ memo: ev.target.value })} />
      <button type="button" className="collapse-btn" onClick={() => onChange({ collapsed: true })}>入力を閉じて1行表示にする ⌃</button>
    </div>
  );
}
