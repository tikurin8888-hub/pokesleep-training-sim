import { useMemo, useRef, type ReactNode } from 'react';
import type { IvEntry, SelectSettings } from '../model';
import { NATURE_LIST, jaName, pokemonInfo } from '../lib/expect';
import { adviseMintOnly, adviseSeedOnly, compareMint, compareSeed, isMintCandidate, isSeedCandidate, seedWaitLv, type MintAdvice, type MintCandidate, type SeedAdvice } from '../lib/items';
import type { Evaluation } from '../lib/select';
import { revealTile } from './DetailPanel';
import { MINT_LABEL, Row, SEED_LABEL, SeedRows, mintText, seedText } from './ItemAdvice';
import { ROLE_JA, type Done } from './Judge';
import { Moon } from './Moon';
import { SubTags } from './SubTags';

const NATURE_LABEL = Object.fromEntries(NATURE_LIST.map((n) => [n.key, n.label]));

export type Item = 'seed' | 'mint';
interface BoxRow { entry: IvEntry; done: Done | undefined; ev: Evaluation | null }
interface Candidate<T> { entry: IvEntry; specialty: Evaluation['specialty']; advice: T }
export interface Candidates {
  seeds: Candidate<SeedAdvice>[];
  mints: Candidate<MintCandidate>[];
  /** 育てて本命のサブスキルが開けば、たねを使う価値がある子 */
  waits: Candidate<SeedAdvice>[];
}

/** ボックスの中で、サブスキルのたね・まっしろミントを使う価値がある個体。おすすめ順 */
export function useItemCandidates(rows: BoxRow[], sel: SelectSettings): Candidates {
  // 判定は1匹ずつ終わるので、計算済みの個体は使い回す
  const cache = useRef(new WeakMap<Done, { sel: SelectSettings; seed: SeedAdvice; mint: MintAdvice }>());
  return useMemo(() => {
    const out: Candidates = { seeds: [], mints: [], waits: [] };
    for (const { entry, done, ev } of rows) {
      if (!done?.heavy || !ev) continue;
      let hit = cache.current.get(done);
      if (hit?.sel !== sel) {
        const args = [done.entry, done.heavy, done.expect, sel] as const;
        hit = { sel, seed: adviseSeedOnly(...args), mint: adviseMintOnly(...args) };
        cache.current.set(done, hit);
      }
      const { seed, mint } = hit;
      if (isSeedCandidate(seed)) out.seeds.push({ entry, specialty: ev.specialty, advice: seed });
      if (seed.verdict === 'wait') out.waits.push({ entry, specialty: ev.specialty, advice: seed });
      if (isMintCandidate(mint)) out.mints.push({ entry, specialty: ev.specialty, advice: mint });
    }
    out.seeds.sort((a, b) => compareSeed(a.advice, b.advice));
    out.waits.sort((a, b) => compareSeed(a.advice, b.advice));
    out.mints.sort((a, b) => compareMint(a.advice, b.advice));
    return out;
  }, [rows, sel]);
}

export function ItemList({ items, item, onItem, boxCount, waiting, currentId, onSelect }: {
  items: Candidates; item: Item; onItem: (item: Item) => void;
  boxCount: number; /** 計算が終わっていない匹数 */ waiting: number; currentId: string | null; onSelect: (id: string | null) => void;
}) {
  const seed = item === 'seed';
  const count = seed ? items.seeds.length : items.mints.length;
  const name = seed ? 'たね' : 'ミント';
  const row = (e: IvEntry, i: number, sub: ReactNode, verdict: string, label: string, body: ReactNode) => {
    const on = e.id === currentId;
    return (
      <li key={e.id} className={'rank-row mint-row' + (on ? ' on' : '')}>
        <button type="button" className="rank-main" aria-pressed={on}
          onClick={(ev) => { onSelect(on ? null : e.id); if (!on) revealTile(ev.currentTarget.parentElement!); }}>
          <span className="rank-no"><b>{i + 1}</b></span>
          <Moon type={pokemonInfo(e.evolveTo || e.pokemon)?.type} size={36} />
          <span className="rank-who">
            <span><b>{jaName(e.pokemon)}</b>{e.evolveTo && <span className="evo-to">→ {jaName(e.evolveTo)}</span>} <small className="muted">Lv{e.currentLv}{e.targetLv > e.currentLv && `→${e.targetLv}`}{e.memo ? `・${e.memo}` : ''}</small></span>
            {sub}
          </span>
          <b className={'nowrap v-' + verdict}>{label}</b>
        </button>
        {body}
      </li>
    );
  };
  const seedRow = ({ entry: e, specialty, advice }: Candidate<SeedAdvice>, i: number) => {
    const lv = seedWaitLv(advice);
    return row(e, i, <SubTags subSkills={e.subSkills} lv={e.currentLv} />, advice.verdict, lv === null ? SEED_LABEL[advice.verdict] : `Lv${lv}で使える`, (
      <>
        <p>{seedText(advice, e.currentLv)}</p>
        <SeedRows seed={advice} currentLv={e.currentLv} role={ROLE_JA[specialty]} />
      </>
    ));
  };
  return (
    <>
      <div className="seg small team-mode">
        <button type="button" className={seed ? 'on' : ''} aria-pressed={seed} onClick={() => onItem('seed')}>サブスキルのたね {items.seeds.length}</button>
        <button type="button" className={seed ? '' : 'on'} aria-pressed={!seed} onClick={() => onItem('mint')}>まっしろミント {items.mints.length}</button>
      </div>
      <p className="note rank-note" aria-live="polite">
        {waiting > 0 ? `計算中… 残り${waiting}匹`
          : boxCount === 0 ? 'ボックスにポケモンを登録すると、ここに候補が出ます。'
            : count === 0 ? `ボックスの${boxCount}匹に、今${name}を使うほどの子はいません。`
              : `ボックスの${boxCount}匹のうち${count}匹が候補です。${seed ? '伸びは、はずれも入れた見込みの大きい順です。' : '一度使うと元の性格には戻せません。'}`}
      </p>
      <ol className="rank-list">
        {seed
          ? items.seeds.map(seedRow)
          : items.mints.map(({ entry: e, specialty, advice }, i) => row(e, i, <small className="muted">{NATURE_LABEL[e.nature] ?? e.nature}</small>, advice.verdict, advice.forCandy ? 'アメ節約' : MINT_LABEL[advice.verdict], (
            <>
              <p>{mintText(advice, ROLE_JA[specialty])}</p>
              <ul className="item-changes"><Row label="ミントを使うと" c={advice} role={ROLE_JA[specialty]} saved={advice.saved} /></ul>
            </>
          )))}
      </ol>
      {seed && items.waits.length > 0 && (
        <>
          <h3 className="wait-head">育てると使える子 <small>{items.waits.length}匹</small></h3>
          <p className="note rank-note">本命のサブスキルが開けば、使う価値がある子です。開いたときの伸びの見込みが大きい順です。</p>
          <ol className="rank-list">{items.waits.map(seedRow)}</ol>
        </>
      )}
    </>
  );
}
