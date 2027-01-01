import { useMemo, useRef, useState } from 'react';
import { TYPE_COLOR, TYPE_LABEL } from '../data/types';
import { searchPokemon } from '../lib/search';

/** ひらがな・カタカナ・英名で検索してポケモンを選ぶ */
export function PokemonPicker({ onPick, placeholder = 'ポケモンを追加（例: はぴなす）', inline }: {
  onPick: (key: string) => void;
  placeholder?: string;
  /** スクロールする詳細シートの中で使う。候補を重ねずに下へ並べ、入力欄を上端に寄せて候補が隠れないようにする */
  inline?: boolean;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const list = useMemo(() => searchPokemon(q), [q]);

  const pick = (key: string) => {
    onPick(key);
    setQ('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div className={inline ? 'picker inline' : 'picker'}>
      <input
        ref={inputRef}
        value={q}
        placeholder={placeholder}
        onChange={(e) => { setQ(e.target.value); setOpen(true); if (inline) requestAnimationFrame(() => inputRef.current?.scrollIntoView({ block: 'start' })); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { /* 変換を確定する Enter（Safari は keyCode 229）では選ばない */ if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229 && list[0]) pick(list[0].key); }}
      />
      {open && list.length > 0 && (
        <ul className="picker-list">
          {list.map((p) => (
            <li key={p.key}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p.key)}>
                <span className="type-dot" style={{ background: TYPE_COLOR[p.type] }} />
                {p.name}
                <small>{TYPE_LABEL[p.type]}{p.exp !== 600 ? ` / EXPタイプ${p.exp}` : ''}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
