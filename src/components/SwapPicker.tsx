import { useEffect, useMemo, useRef, useState } from 'react';
import type { IvEntry, SwapPlan } from '../model';
import { jaName, pokemonInfo } from '../lib/expect';
import { lookalikes } from '../lib/rank';
import { normName, searchPokemon } from '../lib/search';
import type { SwapSlots } from '../lib/swap';
import { Icon } from './Icon';
import { Moon } from './Moon';
import { SubTags } from './SubTags';

const slotName = (i: number) => (i === 0 ? '今使っている子' : i === 1 ? '代わりに入れたい子' : `いっしょに使う子 ${i - 1}匹目`);
const slotMark = (i: number) => (i === 0 ? '今' : i === 1 ? '代' : i - 1);
/** これより多いときだけ、名前で探す欄を出す */
const SEARCH_FROM = 12;

/** 比べる2匹と、いっしょに使う4匹の枠。押すとその枠のポケモンを選べる */
export function Slots({ slots, byId, level, at, onPick }: {
  slots: SwapSlots; byId: Map<string, IvEntry>; level: SwapPlan['level'];
  /** 選んでいる枠（選ぶ画面の中だけ） */
  at?: number;
  onPick: (i: number) => void;
}) {
  const compact = at !== undefined;
  const slot = (i: number) => {
    const e = slots[i] ? byId.get(slots[i]) : undefined;
    // 代わりに入れたい子は今のLvから育てる前提なので、いつも今の姿で出す
    const target = level === 'target' && i !== 1;
    const key = e && ((target && e.evolveTo) || e.pokemon);
    const name = key ? jaName(key) : '選ぶ';
    return (
      <button key={i} type="button" className={'iv-tile swap-slot' + (at === i ? ' on' : '') + (e ? '' : ' empty')} aria-pressed={compact ? at === i : undefined}
        aria-label={`${slotName(i)}: ${e ? `${name} Lv${target ? e.targetLv : e.currentLv}` : '未選択'}`} onClick={() => onPick(i)}>
        {i < 2 && <span className="t-role">{i === 0 ? '今の子' : '代わりの子'}</span>}
        {e ? <Moon type={pokemonInfo(key!)?.type} size={compact ? 34 : i < 2 ? 56 : 44} /> : <span className="swap-plus"><Icon name="plus" size={compact ? 16 : 22} /></span>}
        <span className="t-name">{name}</span>
        {e && !compact && <span className="t-lv">Lv{target ? e.targetLv : e.currentLv}</span>}
      </button>
    );
  };
  return (
    <div className={'swap-slots' + (compact ? ' compact' : '')}>
      <div className="swap-two">{slot(0)}<span className="swap-arrow" aria-hidden="true"><Icon name="next" size={compact ? 16 : 24} /></span>{slot(1)}</div>
      {!compact && <span className="num-label">いっしょに使う子（どちらの場合も同じ4匹）</span>}
      <div className="swap-mates">{slots.slice(2).map((_, i) => slot(i + 2))}</div>
    </div>
  );
}

/** ボックスと同じ並びのアイコンから、枠に入れるポケモンを選ぶ画面 */
export function SwapPicker({ box, slots, at, byId, level, onMove, onPut, onClose }: {
  box: IvEntry[]; slots: SwapSlots; at: number; byId: Map<string, IvEntry>; level: SwapPlan['level'];
  onMove: (i: number) => void;
  onPut: (id: string | null) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const [q, setQ] = useState('');
  const alike = useMemo(() => lookalikes(box), [box]);
  const shown = useMemo(() => {
    const word = normName(q);
    if (!word) return box;
    const keys = new Set(searchPokemon(q).map((p) => p.key));
    return box.filter((e) => keys.has(e.pokemon) || normName(e.memo).includes(word));
  }, [box, q]);
  const pick = (id: string) => { setQ(''); onPut(id); };
  return (
    <dialog ref={ref} className="swap-dialog" aria-label={`${slotName(at)}を選ぶ`} onClose={onClose} onClick={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <div className="swap-sheet">
        <div className="swap-sheet-head">
          <h3 aria-live="polite">{slotName(at)}を選ぶ</h3>
          {slots[at] && <button type="button" className="btn ghost small" onClick={() => onPut(null)}>外す</button>}
          <button type="button" className="btn small" onClick={onClose}>完了</button>
        </div>
        <Slots slots={slots} byId={byId} level={level} at={at} onPick={onMove} />
        {box.length > SEARCH_FROM && <div className="picker"><input type="search" value={q} placeholder="名前で探す（ひらがなでもOK）" aria-label="名前で探す" onChange={(ev) => setQ(ev.target.value)} /></div>}
        <div className="swap-choices">
          <div className="iv-box">
            {shown.map((e) => {
              const used = slots.indexOf(e.id);
              return (
                <button key={e.id} type="button" className={'iv-tile' + (used === at ? ' on' : used >= 0 ? ' dim' : '')} aria-pressed={used === at} onClick={() => pick(e.id)}>
                  <span className="t-lv">Lv.{e.currentLv}</span>
                  <Moon type={pokemonInfo(e.pokemon)?.type} badge={used >= 0 ? slotMark(used) : null} badgeClass="b-train" />
                  <span className="t-name">{jaName(e.pokemon)}</span>
                  {alike.has(e.id) && <SubTags openOnly subSkills={e.subSkills} lv={e.currentLv} />}
                  {e.memo && <span className="t-memo">{e.memo}</span>}
                </button>
              );
            })}
          </div>
          {shown.length === 0 && <p className="muted">「{q}」はボックスにいません。</p>}
        </div>
      </div>
    </dialog>
  );
}
