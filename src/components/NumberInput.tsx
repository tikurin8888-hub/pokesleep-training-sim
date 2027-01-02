import { useEffect, useState } from 'react';
import { readNumber } from '../lib/readNumber';

interface Props {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  /** 上下ボタンで順に選ぶ決まった数（小さい順）。手入力ではほかの数も入れられる */
  steps?: readonly number[];
  /** 空欄を許可する（null になる） */
  allowEmpty?: boolean;
  placeholder?: string;
  /** 空欄のとき、上下ボタンを始める値（省略時は min） */
  from?: number;
  label?: string;
  /** 見出しを別の場所に出すときの、読み上げ用の名前 */
  ariaLabel?: string;
  /** 決定キーで次の欄へ進む表の中で使う（キーボードの決定キーの表示を「次へ」にする） */
  inTable?: boolean;
  className?: string;
}

/** 手入力＋上下ボタンの数値入力 */
export function NumberInput({ value, onChange, min = 0, max = 999999, step = 1, steps, allowEmpty, placeholder, from = min, label, ariaLabel, inTable, className }: Props) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    setText(value == null ? '' : String(value));
  }, [value]);

  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const commit = (t: string) => {
    // 欄を通り過ぎただけなら変更にしない（現在Lvの欄は、変更すると残りEXPを消すため）
    if (t === (value == null ? '' : String(value))) return;
    const read = readNumber(t);
    if (read === null) {
      if (allowEmpty && t.trim() === '') { if (value != null) onChange(null); }
      else setText(value == null ? '' : String(value));
      return;
    }
    const n = clamp(read);
    if (n !== value) onChange(n);
    setText(String(n));
  };
  const bump = (d: number) => {
    // iPhone ではボタンを押しても欄の確定が起きないので、入力途中の数字から増減する
    const typed = text !== (value == null ? '' : String(value)) ? readNumber(text) : value;
    const next = steps && (typed == null ? from : d > 0 ? steps.find((x) => x > typed) ?? typed : steps.findLast((x) => x < typed) ?? typed);
    const n = clamp(next ?? (typed ?? from) + d);
    if (n !== value) onChange(n);
    setText(String(n));
  };

  return (
    <div className={'num ' + (className ?? '')}>
      {label && <span className="num-label">{label}</span>}
      <div className="num-box">
        <button type="button" className="num-btn" aria-label={ariaLabel ? `${ariaLabel}を減らす` : '減らす'} onClick={() => bump(-step)}>−</button>
        <input
          type="text"
          inputMode="numeric"
          aria-label={ariaLabel ?? label}
          enterKeyHint={inTable ? 'next' : undefined}
          value={text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'ArrowUp') { e.preventDefault(); bump(step); }
            if (e.key === 'ArrowDown') { e.preventDefault(); bump(-step); }
          }}
          onFocus={(e) => e.target.select()}
        />
        <button type="button" className="num-btn" aria-label={ariaLabel ? `${ariaLabel}を増やす` : '増やす'} onClick={() => bump(step)}>＋</button>
      </div>
    </div>
  );
}
