import { useEffect, useState } from 'react';

interface Props {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  /** 空欄を許可する（null になる） */
  allowEmpty?: boolean;
  placeholder?: string;
  /** 空欄のとき、上下ボタンを始める値（省略時は min） */
  from?: number;
  label?: string;
  className?: string;
}

/** 手入力＋上下ボタンの数値入力 */
export function NumberInput({ value, onChange, min = 0, max = 999999, step = 1, allowEmpty, placeholder, from = min, label, className }: Props) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => {
    setText(value == null ? '' : String(value));
  }, [value]);

  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const commit = (t: string) => {
    const z = t.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9-]/g, '');
    if (z === '') {
      if (allowEmpty) onChange(null);
      else setText(value == null ? '' : String(value));
      return;
    }
    const n = clamp(parseInt(z, 10));
    onChange(n);
    setText(String(n));
  };
  const bump = (d: number) => {
    const cur = value ?? from;
    onChange(clamp(cur + d));
  };

  return (
    <div className={'num ' + (className ?? '')}>
      {label && <span className="num-label">{label}</span>}
      <div className="num-box">
        <button type="button" className="num-btn" aria-label="減らす" onClick={() => bump(-step)}>−</button>
        <input
          type="text"
          inputMode="numeric"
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
        <button type="button" className="num-btn" aria-label="増やす" onClick={() => bump(step)}>＋</button>
      </div>
    </div>
  );
}
