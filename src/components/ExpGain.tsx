import { useState } from 'react';
import type { ExpType } from '../data/types';
import type { Entry } from '../model';
import { addExp } from '../lib/calc';
import { fmt } from '../lib/compute';

interface Props {
  entry: Entry;
  expType: ExpType;
  onAdd: (gained: number, text: string) => void;
}

const toNumber = (t: string) =>
  Number(t.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[^0-9]/g, '').slice(0, 6));

/** もらったEXPを入れると、足した後のLvと次Lvまでの残りをその場で見せる */
export function ExpGain({ entry: e, expType, onAdd }: Props) {
  const [text, setText] = useState('');
  const gained = toNumber(text);
  const after = addExp(e, gained, expType);
  const result = `Lv${after.lv}${after.expToNext == null ? '' : `・次まで${fmt(after.expToNext)}`}`;

  return (
    <form className="exp-gain" onSubmit={(ev) => { ev.preventDefault(); if (gained > 0) onAdd(gained, `${fmt(gained)}EXPを足して、${result}にしました`); }}>
      <label>
        <span className="num-label">もらったEXPを足す（おひるね島・睡眠）</span>
        <input type="text" inputMode="numeric" value={text} placeholder="例: 1803" onChange={(ev) => setText(ev.target.value)} />
      </label>
      <button type="submit" className="btn" disabled={gained <= 0}>足す</button>
      <p className="note" aria-live="polite">{gained > 0 ? <>足すと <b className="ok">{result}</b>{after.lv >= e.targetLv && '（目標Lvに届きます）'}</> : 'ゲームに出た数字をそのまま入れてください'}</p>
    </form>
  );
}
