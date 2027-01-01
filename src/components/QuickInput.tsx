import { useState, type KeyboardEvent } from 'react';
import type { Entry, IvEntry } from '../model';
import { MAX_LEVEL, expBetween } from '../lib/calc';
import { candyFamily, fmt, inBoxOrder, type Row } from '../lib/compute';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';

interface Props {
  rows: Row[];
  /** ボックスの個体。並びをボックスに合わせるために使う */
  ivEntries: IvEntry[];
  onChange: (id: string, patch: Partial<Entry>) => void;
}

/** 決定キーで次の欄へ。NumberInput が先に値を確定してから呼ばれる */
const focusNext = (ev: KeyboardEvent<HTMLElement>) => {
  if (ev.key !== 'Enter' || ev.nativeEvent.isComposing) return;
  const all = [...ev.currentTarget.querySelectorAll('input')];
  all[all.indexOf(ev.target as HTMLInputElement) + 1]?.focus();
};

/** 1匹ずつ開かずに、今のLv・次のLvまでの残りEXP・手持ちアメを表で続けて入れる。ゲームのボックスと見比べやすいよう、ボックスの「Lv順」と同じ並びにする */
export function QuickInput({ rows, ivEntries, onChange }: Props) {
  // Lvを直しても入力中の行が動かないよう、開いたときの並びを保つ
  const [order] = useState(() => new Map(inBoxOrder(rows.map((r) => r.entry), ivEntries).map((e, i) => [e.id, i])));
  const at = (r: Row) => order.get(r.entry.id) ?? order.size;
  const sorted = [...rows].sort((a, b) => at(a) - at(b));
  const families = new Map<string, number>();
  for (const r of rows) families.set(candyFamily(r.entry.pokemon), (families.get(candyFamily(r.entry.pokemon)) ?? 0) + 1);

  return (
    <div className="card quick" onKeyDown={focusNext}>
      <div className="quick-row quick-head" aria-hidden="true"><span>ポケモン</span><span>今のLv</span><span>次Lvまで</span><span>手持ちアメ</span></div>
      {sorted.map((r) => {
        const { entry: e, pokemon: p } = r;
        const name = p?.name ?? e.pokemon;
        const full = p ? expBetween(e.currentLv, e.currentLv + 1, p.exp) : 0;
        const short = r.alloc?.shortageAfter ?? r.candy.shortage;
        const shared = families.get(candyFamily(e.pokemon))! > 1;
        return (
          <div key={e.id} className={'quick-row' + (e.enabled ? '' : ' off')} role="group" aria-label={name}>
            <div className="quick-name">
              <Moon type={p?.type} size={30} />
              <span><b>{name}</b><small className={short > 0 ? 'warn' : 'ok'}>{short > 0 ? `あと${fmt(short)}` : '足りる'}</small>{e.memo && <small className="muted">{e.memo}</small>}</span>
            </div>
            <NumberInput inTable ariaLabel={`${name}の今のLv`} value={e.currentLv} min={1} max={MAX_LEVEL}
              onChange={(v) => onChange(e.id, { currentLv: v ?? 1, targetLv: Math.min(MAX_LEVEL, Math.max(e.targetLv, (v ?? 1) + 1)), expToNext: null })} />
            <NumberInput inTable ariaLabel={`${name}の次のLvまでの残りEXP`} value={e.expToNext} min={1} max={full || 99999} from={full || undefined} allowEmpty placeholder={String(full)}
              onChange={(v) => onChange(e.id, { expToNext: v })} />
            <div>
              <NumberInput inTable ariaLabel={`${name}の手持ちアメ`} value={e.ownCandy} max={99999} onChange={(v) => onChange(e.id, { ownCandy: v ?? 0 })} />
              {shared && <small className="quick-shared">系統で共通</small>}
            </div>
          </div>
        );
      })}
      <p className="note">入れた数字はその場で保存します。Lvを変えると「次Lvまで」は空に戻るので、Lvから先に入れてください。空のときは、そのLvになったばかりとして計算します。</p>
    </div>
  );
}
