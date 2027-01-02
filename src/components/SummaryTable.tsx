import { forwardRef } from 'react';
import { TYPE_COLOR } from '../data/types';
import { Icon } from './Icon';
import type { Method } from '../model';
import { METHOD_INFO, type CandyCounts } from '../lib/calc';
import { gainText, type Gain } from '../lib/useGains';
import { EXP_MODE_LABEL, expModeText, fmt, type Computed, type ExpMode } from '../lib/compute';

interface Props {
  computed: Computed;
  gains: Map<string, Gain>;
  expMode: ExpMode;
  showOff: boolean;
  ownedShards: number;
  /** 万能アメ・タイプアメの割当を表示する */
  showAlloc: boolean;
  napTickets: number;
  /** 行を押したとき。集計に含める/含めないを切り替える */
  onToggle: (id: string, enabled: boolean) => void;
  /** 方法の欄で育成方法を選び直したとき */
  onMethod: (id: string, method: Method) => void;
}

const METHOD_SHORT = { normal: '通常', mini: 'ミニ', boost: 'アメブ' } as const;
const short = (c: CandyCounts, p: string) => (['L', 'M', 'S'] as const).filter((s) => c[s] > 0).map((s) => `${p}${s}${c[s]}`);

export const SummaryTable = forwardRef<HTMLDivElement, Props>(function SummaryTable({ computed, gains, expMode, showOff, ownedShards, showAlloc, napTickets, onToggle, onMethod }, ref) {
  const rows = computed.rows.filter((r) => showOff || r.entry.enabled);
  const t = computed.totals;
  return (
    <div className="summary" ref={ref}>
      <div className="summary-title">ポケスリ育成リスト <small>{new Date().toLocaleDateString('ja-JP')}</small>{rows.length > 0 && <small className="tap-hint">タップでオン/オフ・方法変更</small>}</div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ポケモン</th>
              <th>Lv{gains.size > 0 && <small className="memo-mini">伸び/日</small>}</th>
              <th>方法</th>
              <th className="r">必要アメ</th>
              <th className="r opt">手持ち</th>
              {showAlloc && <th>割当</th>}
              <th className="r">不足</th>
              <th className="r">かけら</th>
              <th className="r">{expMode === 'napTicket' ? `島チケ${napTickets}枚` : expMode === 'napFull' ? '島チケフル' : EXP_MODE_LABEL[expMode]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={showAlloc ? 9 : 8} className="muted center">{computed.rows.length > 0 ? 'ONのポケモンがいません' : 'ポケモンが登録されていません'}</td></tr>
            )}
            {rows.map((r) => {
              const a = r.alloc;
              const parts = a ? [...short(a.type, 'タ'), ...short(a.universal, '万')] : [];
              return (
                <tr key={r.entry.id} className={'tap-row' + (r.entry.enabled ? '' : ' off')} onClick={() => onToggle(r.entry.id, !r.entry.enabled)}>
                  <td className="name">
                    {/* 押したときの切り替えは行（tr）で受ける。ボタンはキーボードと読み上げ用 */}
                    <button type="button" className="row-toggle" aria-pressed={r.entry.enabled} title={r.entry.enabled ? '集計から外す' : '集計に含める'}>
                      <span className="row-dot" style={{ ['--tc' as string]: r.pokemon ? TYPE_COLOR[r.pokemon.type] : '#aab' }}><Icon name="check" size={12} /></span>
                      {r.pokemon?.name ?? r.entry.pokemon}
                    </button>
                    {r.evo.length > 0 && <span className="evo-to">→{r.evo[r.evo.length - 1].to.name}</span>}
                    {r.entry.memo && <small className="memo-mini">{r.entry.memo}</small>}
                  </td>
                  <td className="nowrap">{r.entry.currentLv}→{r.entry.targetLv}{gains.has(r.entry.id) && <small className="memo-mini gain">{gainText(gains.get(r.entry.id)!)}</small>}</td>
                  <td className={'nowrap method-cell m-' + r.entry.method} onClick={(ev) => ev.stopPropagation()}>
                    <span className="method-chip" aria-hidden="true">{METHOD_SHORT[r.entry.method]}</span>
                    {/* 見た目は上の枠。透明の選択欄をマス全体に重ねて、押しやすくする */}
                    <select aria-label={`${r.pokemon?.name ?? r.entry.pokemon}の育成方法`} value={r.entry.method} onChange={(ev) => onMethod(r.entry.id, ev.target.value as Method)}>
                      {(Object.keys(METHOD_INFO) as Method[]).map((m) => <option key={m} value={m}>{METHOD_INFO[m].short}</option>)}
                    </select>
                  </td>
                  <td className="r">{fmt(r.candy.candy)}</td>
                  <td className="r opt">{fmt(r.entry.ownCandy)}</td>
                  {showAlloc && <td className="alloc">{parts.join(' ') || '-'}</td>}
                  <td className={'r ' + ((a?.shortageAfter ?? r.candy.shortage) > 0 ? 'warn' : 'ok')}>
                    {fmt(a?.shortageAfter ?? r.candy.shortage)}
                  </td>
                  <td className="r">{fmt(r.candy.shards)}</td>
                  <td className="r nowrap">{expModeText(r, expMode)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>合計（ON {t.count}匹）</td>
              <td className="r">{fmt(t.candy)}</td>
              <td className="r opt">{fmt(t.own)}</td>
              {showAlloc && <td className="r">{t.gained > 0 ? `+${fmt(t.gained)}` : ''}</td>}
              <td className={'r ' + (t.shortageAfter > 0 ? 'warn' : 'ok')}>{fmt(t.shortageAfter)}</td>
              <td className="r">{fmt(t.shards)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="shard-diff">
        手持ちかけら {fmt(ownedShards)} − 必要 {fmt(t.shards)} ＝{' '}
        <b className={t.shardDiff < 0 ? 'warn' : 'ok'}>{t.shardDiff < 0 ? `${fmt(-t.shardDiff)} 不足` : `${fmt(t.shardDiff)} 余る`}</b>
      </div>
    </div>
  );
});
