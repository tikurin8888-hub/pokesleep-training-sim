import { useMemo } from 'react';
import type { AppData, EventPlan, ExpectSettings } from '../model';
import { EVENT_TARGETS, activeEvent, eventOf, eventText, useEvents, type ScheduledEvent } from '../lib/event';

const MODES: { key: EventPlan['mode']; label: string }[] = [{ key: 'auto', label: '開催中を反映' }, { key: 'manual', label: '自分で選ぶ' }, { key: 'off', label: 'なし' }];
const CHOICES = [
  { key: 'skillTrigger', label: 'スキル確率', options: [[1, 'なし'], [1.25, '1.25倍'], [1.5, '1.5倍']] },
  { key: 'skillLevel', label: 'スキルLv', options: [[0, 'なし'], [1, '+1'], [2, '+2'], [3, '+3'], [5, '+5']] },
  { key: 'ingredient', label: '食材の数', options: [[0, 'なし'], [1, '+1個']] },
  { key: 'berry', label: 'きのみの数', options: [[0, 'なし'], [1, '+1個']] },
  { key: 'dish', label: '料理のエナジー', options: [[1, 'なし'], [1.1, '1.1倍'], [1.25, '1.25倍'], [1.5, '1.5倍']] },
] as const;

/** 編成の計算に使う設定。「設定」タブの値に、イベントのバフを足す */
export function useTeamSettings(data: AppData): { s: ExpectSettings; active: ScheduledEvent | undefined } {
  const active = activeEvent(useEvents(), new Date());
  const { expect, best: { event: plan } } = data;
  const s = useMemo(() => ({ ...expect, event: eventOf(plan, active) }), [expect, plan, active]);
  return { s, active };
}

const untilText = (end: string) => { const d = new Date(end); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}まで`; };

/** イベントのバフを、自動・手動・なしから選ぶ */
export function EventInput({ plan, active, onChange }: { plan: EventPlan; active: ScheduledEvent | undefined; onChange: (p: Partial<EventPlan>) => void }) {
  const text = active && eventText(active);
  return (
    <div className="event-input">
      <span className="num-label">イベントのバフ（編成の計算だけに使います）</span>
      <div className="seg small">
        {MODES.map((m) => <button key={m.key} type="button" className={plan.mode === m.key ? 'on' : ''} aria-pressed={plan.mode === m.key} onClick={() => onChange({ mode: m.key })}>{m.label}</button>)}
      </div>
      {plan.mode === 'auto' && <p className="note">{text ? <><b className="ok">{text}</b>（{untilText(active.end)}）</> : '今は、編成の計算に関係するイベントがありません。'}</p>}
      {plan.mode === 'manual' && (
        <div className="event-grid">
          <label className="sel">
            <span className="num-label">対象</span>
            <select value={plan.target} onChange={(ev) => onChange({ target: ev.target.value })}>
              {EVENT_TARGETS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          {CHOICES.map((c) => (
            <label key={c.key} className="sel">
              <span className="num-label">{c.label}{c.key === 'dish' && '（全員）'}</span>
              <select value={plan[c.key]} onChange={(ev) => onChange({ [c.key]: Number(ev.target.value) })}>
                {c.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
