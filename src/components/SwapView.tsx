import { useEffect, useMemo, useState } from 'react';
import type { AppData, ExpectSettings, IvEntry, SwapPlan } from '../model';
import { SKILL_JA } from '../data/expectLabels';
import { TYPE_LABEL } from '../data/types';
import { favoriteBerries, isSkillConvertible, jaName, pokemonInfo } from '../lib/expect';
import { MATES, compareSwap, isFutureLv, swapMembers, type SwapResult } from '../lib/swap';
import { Icon } from './Icon';
import { f0, f1 } from './IvCard';
import { Moon } from './Moon';
import { FieldInputs } from './SettingsTab';

interface Props {
  data: AppData;
  box: IvEntry[];
  update: (fn: (d: AppData) => AppData) => void;
  setS: (p: Partial<ExpectSettings>) => void;
}

const signed = (n: number) => (Math.round(n) > 0 ? '+' : Math.round(n) < 0 ? '−' : '±') + f0(Math.abs(n));
const optionText = (e: IvEntry) => `${jaName(e.pokemon)} Lv${e.currentLv}${e.memo ? `・${e.memo}` : ''}`;

/** 残り4匹を同じにして2匹を入れ替え、何Lvまで育てればチームが強くなるかを出す */
export function SwapView({ data, box, update, setS }: Props) {
  const plan = data.swap;
  const s = data.expect;
  const set = (p: Partial<SwapPlan>) => update((d) => ({ ...d, swap: { ...d.swap, ...p } }));
  const favs = favoriteBerries(s);
  const { now, next, mates } = useMemo(() => swapMembers(box, plan), [box, plan]);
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

  const who = (label: string, value: IvEntry | null, other: IvEntry | null, onPick: (id: string | null) => void) => (
    <label className="sel">
      <span className="num-label">{label}</span>
      <select value={value?.id ?? ''} onChange={(ev) => onPick(ev.target.value || null)}>
        <option value="">選ぶ</option>
        {choices.filter((e) => e.id !== other?.id).map((e) => <option key={e.id} value={e.id}>{optionText(e)}</option>)}
      </select>
    </label>
  );
  const mateIds = mates.map((e) => e.id);
  // 総合に入らないスキルの子は、実際の強さより低く出るので知らせる
  const uncounted = [now, next].filter((e) => e !== null).filter((e) => !isSkillConvertible(pokemonInfo(e.evolveTo || e.pokemon)!.skill));

  if (box.length < 2) return <p className="muted">ボックスに2匹以上登録すると、入れ替えて比べられます。</p>;
  return (
    <div className="swap">
      <div className="card">
        <div className="swap-two">
          {who('今使っている子', now, next, (id) => set({ now: id }))}
          {who('代わりに入れたい子', next, now, (id) => set({ next: id }))}
        </div>
        <span className="num-label swap-gap">いっしょに使う子（{mates.length}/{MATES}）</span>
        <div className="swap-mates">
          {mates.map((e) => (
            <button key={e.id} type="button" className="iv-tile" aria-label={`${optionText(e)}を外す`} onClick={() => set({ mates: mateIds.filter((id) => id !== e.id) })}>
              <span className="t-lv">Lv{plan.level === 'target' ? e.targetLv : e.currentLv}</span>
              <Moon type={pokemonInfo(e.pokemon)?.type} size={40} badge={<Icon name="close" size={12} />} />
              <span className="t-name">{jaName((plan.level === 'target' && e.evolveTo) || e.pokemon)}</span>
            </button>
          ))}
        </div>
        {mates.length < MATES && (
          <label className="sel">
            <select aria-label="いっしょに使う子を追加" value="" onChange={(ev) => { if (ev.target.value) set({ mates: [...mateIds, ev.target.value] }); }}>
              <option value="">いっしょに使う子を追加</option>
              {choices.filter((e) => e.id !== now?.id && e.id !== next?.id && !mateIds.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{optionText(e)}</option>)}
            </select>
          </label>
        )}
        <details className="swap-gap">
          <summary>条件を変える（好きなきのみ: {favs.length ? favs.map((t) => TYPE_LABEL[t]).join('・') : 'なし'}）</summary>
          <div className="settings">
            <FieldInputs s={s} setS={setS} />
          </div>
          <p className="note">「設定」タブと同じ値です。ここで変えると、ほかの画面の期待値も変わります。</p>
          <span className="num-label swap-gap">今使っている子と、いっしょに使う子のLv</span>
          <div className="seg small">
            <button type="button" className={plan.level === 'current' ? 'on' : ''} aria-pressed={plan.level === 'current'} onClick={() => set({ level: 'current' })}>今のLv</button>
            <button type="button" className={plan.level === 'target' ? 'on' : ''} aria-pressed={plan.level === 'target'} onClick={() => set({ level: 'target' })}>目標Lv</button>
          </div>
        </details>
      </div>

      {!now || !next ? <p className="muted box-hint">比べる2匹を選ぶと、何Lvで超えるかがここに出ます。</p>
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
