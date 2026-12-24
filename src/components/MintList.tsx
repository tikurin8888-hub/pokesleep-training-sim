import { useMemo, useRef } from 'react';
import type { IvEntry, SelectSettings } from '../model';
import { NATURE_LIST, jaName, pokemonInfo } from '../lib/expect';
import { adviseMintOnly, compareMint, isMintCandidate, type MintAdvice, type MintCandidate } from '../lib/items';
import type { Evaluation } from '../lib/select';
import { revealTile } from './DetailPanel';
import { MINT_LABEL, Row, mintText } from './ItemAdvice';
import { ROLE_JA, type Done } from './Judge';
import { Moon } from './Moon';

const NATURE_LABEL = Object.fromEntries(NATURE_LIST.map((n) => [n.key, n.label]));

interface BoxRow { entry: IvEntry; done: Done | undefined; ev: Evaluation | null }
interface MintItem { entry: IvEntry; specialty: Evaluation['specialty']; mint: MintCandidate }

/** ボックスの中で、まっしろミントを使う価値がある個体。おすすめ順 */
export function useMintCandidates(rows: BoxRow[], sel: SelectSettings): MintItem[] {
  // 判定は1匹ずつ終わるので、計算済みの個体は使い回す
  const cache = useRef(new WeakMap<Done, { sel: SelectSettings; mint: MintAdvice }>());
  return useMemo(() => rows.flatMap(({ entry, done, ev }): MintItem[] => {
    if (!done?.heavy || !ev) return [];
    let hit = cache.current.get(done);
    if (hit?.sel !== sel) {
      hit = { sel, mint: adviseMintOnly(done.entry, done.heavy, done.expect, sel) };
      cache.current.set(done, hit);
    }
    return isMintCandidate(hit.mint) ? [{ entry, specialty: ev.specialty, mint: hit.mint }] : [];
  }).sort((a, b) => compareMint(a.mint, b.mint)), [rows, sel]);
}

export function MintList({ items, boxCount, waiting, currentId, onSelect }: {
  items: MintItem[]; boxCount: number; /** 計算が終わっていない匹数 */ waiting: number; currentId: string | null; onSelect: (id: string | null) => void;
}) {
  return (
    <>
      <p className="note rank-note" aria-live="polite">
        {waiting > 0 ? `計算中… 残り${waiting}匹`
          : boxCount === 0 ? 'ボックスにポケモンを登録すると、ここに候補が出ます。'
            : items.length === 0 ? `ボックスの${boxCount}匹に、今ミントを使うほどの子はいません。`
              : `ボックスの${boxCount}匹のうち${items.length}匹が候補です。一度使うと元の性格には戻せません。`}
      </p>
      <ol className="rank-list">
        {items.map(({ entry: e, specialty, mint }, i) => {
          const on = e.id === currentId;
          const role = ROLE_JA[specialty];
          return (
            <li key={e.id} className={'rank-row mint-row' + (on ? ' on' : '')}>
              <button type="button" className="rank-main" aria-pressed={on}
                onClick={(ev) => { onSelect(on ? null : e.id); if (!on) revealTile(ev.currentTarget.parentElement!); }}>
                <span className="rank-no"><b>{i + 1}</b></span>
                <Moon type={pokemonInfo(e.evolveTo || e.pokemon)?.type} size={36} />
                <span className="rank-who">
                  <span><b>{jaName(e.pokemon)}</b>{e.evolveTo && <span className="evo-to">→ {jaName(e.evolveTo)}</span>} <small className="muted">Lv{e.currentLv}{e.targetLv > e.currentLv && `→${e.targetLv}`}{e.memo ? `・${e.memo}` : ''}</small></span>
                  <small className="muted">{NATURE_LABEL[e.nature] ?? e.nature}</small>
                </span>
                <b className={'nowrap v-' + mint.verdict}>{mint.forCandy ? 'アメ節約' : MINT_LABEL[mint.verdict]}</b>
              </button>
              <p>{mintText(mint, role)}</p>
              <ul className="item-changes"><Row label="ミントを使うと" c={mint} role={role} saved={mint.saved} /></ul>
            </li>
          );
        })}
      </ol>
    </>
  );
}
