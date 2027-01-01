import { useMemo, useState } from 'react';
import type { AppData, IvEntry } from '../model';
import { DISHES } from '../data/recipes';
import { GOOD_SUBS, coverage, plannedIngredients, wantedList, type CatchBy, type Cover, type CoverState } from '../lib/cover';
import { SUBSKILL_JA, jaName, pokemonInfo } from '../lib/expect';
import { Ing } from './DishTiles';
import { f1 } from './IvCard';
import { Moon } from './Moon';

/** 食材の担当を見比べるLv。厳選の「比べるLv」の初めの値と同じ */
const LV = 60;
/** 初めに見せる「捕まえたい子」の数 */
const FIRST = 5;

const GOOD = GOOD_SUBS.map((x) => SUBSKILL_JA[x]).join('と');

const STATE: Record<CoverState, { label: string; cls: string }> = {
  none: { label: 'いない', cls: 'warn' },
  weak: { label: '弱い', cls: 'warn' },
  grow: { label: '育てれば足りる', cls: 'mid' },
  ok: { label: '足りている', cls: 'ok' },
};

/** 食材要員: 弱い食材と、次に捕まえたいポケモン */
export function CoverView({ data, box }: { data: AppData; box: IvEntry[] }) {
  const { expect: s, select: sel, cook } = data;
  const [by, setBy] = useState<CatchBy>('abb');
  // データのないポケモンが混ざっていても、ほかの子で出せるようにする
  const covers = useMemo(() => coverage(box.filter((e) => pokemonInfo(e.pokemon)), LV, s, sel, plannedIngredients(cook, DISHES), by), [box, s, sel, cook, by]);
  const wanted = useMemo(() => wantedList(covers), [covers]);
  const [all, setAll] = useState(false);

  const lack = covers.filter((c) => c.state === 'none' || c.state === 'weak');
  const grow = covers.filter((c) => c.state === 'grow');
  const ok = covers.filter((c) => c.state === 'ok');
  return (
    <div className="swap cover">
      <div className="card">
        <div className="cook-hero"><span>足りない食材</span><b className={lack.length > 0 ? 'warn' : ''}>{lack.length}<small>/{covers.length}種類</small></b></div>
        <p className="note">
          {lack.length === 0 ? 'どの食材も、ボックスの子で足ります。' : '集める子がいないか、ふつうの個体を捕まえて育てたほうが、今いる子より1割以上多く集まる食材です。'}
        </p>
      </div>

      {lack.length > 0 && (
        <div className="card">
          <h3>次に捕まえたい子 <small>足りない食材を多く補える順</small></h3>
          <div className="seg small">
            <button type="button" className={by === 'abb' ? 'on' : ''} aria-pressed={by === 'abb'} onClick={() => setBy('abb')}>ABB＋良いサブスキル</button>
            <button type="button" className={by === 'plain' ? 'on' : ''} aria-pressed={by === 'plain'} onClick={() => setBy('plain')}>AAAなど・サブなし</button>
          </div>
          <ol className="cover-list">
            {(all ? wanted : wanted.slice(0, FIRST)).map((w) => (
              <li key={w.base}>
                <Moon type={w.type} size={36} />
                <div>
                  <b>{jaName(w.base)}</b>{w.form !== w.base && <span className="evo-to"> → {jaName(w.form)}</span>}
                  <small className="muted"> FP{w.fp}{w.owned > 0 && `・ボックスに${w.owned}匹`}</small>
                  <div className="ing-list">{w.ings.map((x) => <span key={x.ing} className="ing" title={x.label}><Ing name={x.ing} />{x.label} {f1(x.count)}<small className="muted">（{by === 'abb' ? `サブなし ${f1(x.bare)}` : x.ingredient}）</small></span>)}</div>
                </div>
              </li>
            ))}
          </ol>
          {wanted.length > FIRST && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? '上位だけにする' : `ほかの候補も見る（あと${wanted.length - FIRST}）`}</button>}
          {wanted.length === 0 && <p className="muted">ABBでは、今いる子より1割以上多く集める子がいません。</p>}
          <p className="note">
            {by === 'abb'
              ? `数は、食材の並びがABBで、${GOOD}がある個体の1日の数です。（サブなし）は、どちらもない場合です。1匹で、並んでいる食材を全部この数だけ集めます。`
              : '数は、サブスキルがない個体の1日の数です。（AAA）などは、その数を集める食材の並びです。食材ごとに並びが違うので、1匹で全部は補えないことがあります。'}
            数はどれも、性格の補正がない子をLv{LV}・最終進化まで育てたときです。FPは仲間にするのに必要なフレンドポイントです。
          </p>
        </div>
      )}

      {lack.length > 0 && <Group title="足りない食材" list={lack} by={by} />}
      {grow.length > 0 && <Group title="育てれば足りる食材" note={`今のLvでは少ないですが、Lv${LV}まで育てれば足ります。`} list={grow} />}
      {ok.length > 0 && <details className="card cook-more"><summary>足りている食材（{ok.length}）</summary><Rows list={ok} /></details>}
      <p className="note">食分は、「設定」タブで食材ごとに選んだ料理（選んでいなければ、その食材を一番多く使う料理）で数えます。メインスキルで集まる食材は数えません。</p>
    </div>
  );
}

const Group = ({ title, note, list, by }: { title: string; note?: string; list: Cover[]; by?: CatchBy }) => (
  <div className="card"><h3>{title}</h3>{note && <p className="note">{note}</p>}<Rows list={list} by={by} /></div>
);

/** by は、捕まえる候補を出すときだけ渡す */
const Rows = ({ list, by }: { list: Cover[]; by?: CatchBy }) => (
  <ul className="cover-rows">
    {list.map((c) => (
      <li key={c.ing}>
        <div className="cover-head">
          <Ing name={c.ing} /><b>{c.label}</b>{c.planned && <span className="chip">作る料理で使う</span>}
          <b className={'nowrap ' + STATE[c.state].cls}>{STATE[c.state].label}</b>
        </div>
        {c.carriers.map(({ entry: e, form, now, grown }) => (
          <div key={e.id} className="cover-who">
            <span>{jaName(e.pokemon)}{form !== e.pokemon && <span className="evo-to"> → {jaName(form)}</span>} <small className="muted">Lv{e.currentLv}{e.memo && `・${e.memo}`}</small></span>
            <span className="nowrap">今{f1(now)}{grown - now >= 0.05 && <> → <b>{f1(grown)}</b></>}個{c.need > 0 && <small className="muted">（{f1(grown / c.need)}食分）</small>}</span>
          </div>
        ))}
        {by && <p className="note">{c.catches.length === 0 ? 'ABBでは、今いる子より1割以上多く集める子がいません' : `${by === 'abb' ? 'ABBなら' : '捕まえるなら'} ${c.catches.map((x) => `${jaName(x.base)} ${f1(x.count)}個`).join('・')}`}</p>}
      </li>
    ))}
  </ul>
);
