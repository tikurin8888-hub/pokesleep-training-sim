import { useEffect, useMemo, useState } from 'react';
import type { AppData, ExpectSettings, IvEntry, SwapPlan } from '../model';
import { SKILL_JA } from '../data/expectLabels';
import { TYPE_LABEL } from '../data/types';
import { favoriteBerries, isSkillConvertible, jaName, pokemonInfo } from '../lib/expect';
import { MATES, compareSwap, isFutureLv, planOf, putSlot, slotsOf, swapMembers, type SwapResult } from '../lib/swap';
import { f0, f1 } from './IvCard';
import { EventInput, useTeamSettings } from './EventInput';
import { FieldInputs } from './SettingsTab';
import { Slots, SwapPicker } from './SwapPicker';

interface Props {
  data: AppData;
  box: IvEntry[];
  update: (fn: (d: AppData) => AppData) => void;
  setS: (p: Partial<ExpectSettings>) => void;
}

const signed = (n: number) => (Math.round(n) > 0 ? '+' : Math.round(n) < 0 ? '−' : '±') + f0(Math.abs(n));

/** 残り4匹を同じにして2匹を入れ替え、何Lvまで育てればチームが強くなるかを出す */
export function SwapView({ data, box, update, setS }: Props) {
  const plan = data.swap;
  const { s, active } = useTeamSettings(data);
  const event = data.best.event;
  const set = (p: Partial<SwapPlan>) => update((d) => ({ ...d, swap: { ...d.swap, ...p } }));
  const favs = favoriteBerries(s);
  const members = useMemo(() => swapMembers(box, plan), [box, plan]);
  const { now, next, mates } = members;
  const slots = slotsOf(members);
  const byId = useMemo(() => new Map(box.map((e) => [e.id, e])), [box]);
  /** 選んでいる枠。null なら選ぶ画面を閉じている */
  const [picking, setPicking] = useState<number | null>(null);
  const put = (at: number, id: string | null) => {
    const after = putSlot(slots, at, id);
    set(planOf(after));
    // 空き枠を埋めたら次の空き枠へ進む。入れ替えただけなら閉じる。外したときは選び直せるよう開いたまま
    if (id === null || id === slots[at]) return;
    const empty = after.indexOf(null);
    setPicking(slots[at] === null && empty >= 0 ? empty : null);
  };
  const choices = useMemo(() => box.filter((e) => pokemonInfo(e.pokemon)).sort((a, b) => b.currentLv - a.currentLv), [box]);

  // 計算の元になる値を1つにまとめ、手が止まってから計算する
  const input = useMemo(() => (now && next ? { now, next, mates, level: plan.level, s } : null), [now, next, mates, plan.level, s]);
  const [done, setDone] = useState<{ input: typeof input; result: SwapResult | null } | null>(null);
  useEffect(() => {
    if (!input) return;
    const t = window.setTimeout(() => {
      let result: SwapResult | null = null;
      try { result = compareSwap(input.now, input.next, input.mates, input.level, input.s); } catch { /* データが足りないポケモン */ }
      setDone({ input, result });
    }, 200);
    return () => window.clearTimeout(t);
  }, [input]);
  const busy = done?.input !== input;

  // 総合に入らないスキルの子は、実際の強さより低く出るので知らせる
  const uncounted = [now, next].filter((e) => e !== null).filter((e) => !isSkillConvertible(pokemonInfo(e.evolveTo || e.pokemon)!.skill));

  if (box.length < 2) return <p className="muted">ボックスに2匹以上登録すると、入れ替えて比べられます。</p>;
  return (
    <div className="swap">
      <div className="card">
        <Slots slots={slots} byId={byId} level={plan.level} onPick={setPicking} />
        <details className="swap-gap">
          <summary>条件を変える（好きなきのみ: {favs.length ? favs.map((t) => TYPE_LABEL[t]).join('・') : 'なし'}）</summary>
          <div className="settings">
            <FieldInputs s={s} setS={setS} />
          </div>
          <p className="note">「設定」タブと同じ値です。ここで変えると、ほかの画面の期待値も変わります。</p>
          <EventInput plan={event} active={active} onChange={(p) => update((d) => ({ ...d, best: { ...d.best, event: { ...d.best.event, ...p } } }))} />
          <span className="num-label swap-gap">今使っている子と、いっしょに使う子のLv</span>
          <div className="seg small">
            <button type="button" className={plan.level === 'current' ? 'on' : ''} aria-pressed={plan.level === 'current'} onClick={() => set({ level: 'current' })}>今のLv</button>
            <button type="button" className={plan.level === 'target' ? 'on' : ''} aria-pressed={plan.level === 'target'} onClick={() => set({ level: 'target' })}>目標Lv</button>
          </div>
        </details>
      </div>

      {picking !== null && <SwapPicker box={choices} slots={slots} at={picking} byId={byId} level={plan.level} onMove={setPicking} onPut={(id) => put(picking, id)} onClose={() => setPicking(null)} />}

      {!now || !next ? <p className="muted box-hint">上の丸を押して比べる2匹を選ぶと、何Lvで超えるかがここに出ます。</p>
        : !done || (busy && !done.result) ? <p className="muted box-hint">計算中…</p>
        : !done.result ? <p className="warn box-hint">この組み合わせは、データが足りず計算できません。</p>
        : (
          <div className={busy ? 'trial-busy' : ''}>
            <Result key={next.id} result={done.result} now={now} next={next} />
            {mates.length < MATES && <p className="note warn">いっしょに使う子が{MATES - mates.length}匹足りません。空きのまま計算しています。</p>}
            {uncounted.map((e) => <p key={e.id} className="note warn">{jaName(e.evolveTo || e.pokemon)}の「{SKILL_JA[pokemonInfo(e.evolveTo || e.pokemon)!.skill] ?? ''}」はエナジーに直せないため、その分は数えていません。</p>)}
            <p className="note">
              5匹の1日の総合エナジーの合計で比べています。きのみバースト、おてつだいボーナス、げんき回復は、ここで選んだ仲間に合わせて計算します（「設定」タブのげんき回復とおてつだいボーナスの数は使いません）。
              サブスキルで上がるスキルLvは、開いたLvから自動で足します。Lv70より上は予測です。
            </p>
          </div>
        )}
    </div>
  );
}

function Result({ result, now, next }: { result: SwapResult; now: IvEntry; next: IvEntry }) {
  const [picked, setPicked] = useState<number | null>(null);
  const row = result.rows.find((r) => r.skillLevel === picked) ?? result.rows[0];
  const name = jaName(next.evolveTo || next.pokemon);
  const lvText = (lv: number | null) => (lv === null ? '届かない' : lv === next.currentLv ? '今のLvで' : `Lv${lv}`);
  const max = Math.max(...row.points.map((p) => Math.abs(p.diff)), 1);
  return (
    <div className="card">
      <div className="cook-hero">
        <span>{name}が{jaName(now.pokemon)}を超えるのは<br /><small className="muted">スキルLv{row.skillLevel}{row.skillLevel === next.skillLevel ? '（今のまま）' : 'に上げた場合'}</small></span>
        <b className={row.lv === null ? 'warn' : ''}>{lvText(row.lv)}</b>
      </div>
      {row.lv !== null && isFutureLv(row.lv) && <p className="note warn">Lv70より上は、ゲームではまだ上げられません。</p>}
      <span className="num-label swap-gap">スキルLvを選ぶ（下は超えるLv）</span>
      <div className="lv-chips" role="group" aria-label="メインスキルLv">
        {result.rows.map((r) => (
          <button key={r.skillLevel} type="button" className={r === row ? 'on' : ''} aria-pressed={r === row} onClick={() => setPicked(r.skillLevel)}>
            <small>スキル{r.skillLevel}</small><b>{r.lv === null ? '—' : r.lv}</b>
          </button>
        ))}
      </div>
      <span className="num-label swap-gap">{name}のLvごとの、チームの1日のエナジーの差</span>
      <ul className="swap-rows">
        {row.points.map((p) => (
          <li key={p.lv}>
            <span>Lv{p.lv}{isFutureLv(p.lv) && <small className="muted"> 予測</small>}</span>
            <span className="swap-bar"><i className={p.diff > 0 ? 'up' : 'down'} style={{ width: `${(Math.abs(p.diff) / max) * 50}%` }} /></span>
            <b className={p.diff > 0 ? 'ok' : 'warn'}>{signed(p.diff)}</b>
            <small className="muted">{result.base > 0 && `${p.diff < 0 ? '−' : '+'}${f1((Math.abs(p.diff) / result.base) * 100)}%`}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}
