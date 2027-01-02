import type { ReactNode } from 'react';
import type { AppData, CookPlan } from '../model';
import { INGREDIENT_SHORT } from '../data/expectLabels';
import { INGREDIENTS } from '../lib/party';
import { MAX_STOCK } from '../lib/screenshot';
import { Ing } from './DishTiles';
import { NumberInput } from './NumberInput';
import { StockShot } from './StockShot';

export function Step({ no, title, children }: { no: number; title: string; children?: ReactNode }) {
  return <h2 className="cook-step"><span aria-hidden="true">{no}</span>{title}{children}</h2>;
}

/** 手持ちの食材とバッグの上限を入れる。list は先に見せる食材と、その横に出す過不足 */
export function StockCard({ plan, update, list }: { plan: CookPlan; update: (fn: (d: AppData) => AppData) => void; list: { ing: string; note: string; /** 要る数。渡すと、手持ちが未入力でも出す */ need?: number }[] }) {
  const set = (p: Partial<CookPlan>) => update((d) => ({ ...d, cook: { ...d.cook, ...p } }));
  const held = Object.values(plan.stock).reduce((a, x) => a + x, 0);
  const first = held > 0 || list.some((x) => x.need !== undefined) ? list : [];
  const stockInput = (ing: string, note?: string, need?: number) => (
    <div key={ing} className="stock-cell">
      <span className="stock-name"><Ing name={ing} />{INGREDIENT_SHORT[ing]}{note && <small className={note === '足りる' ? 'ok' : 'warn'}>{note}</small>}</span>
      <NumberInput value={plan.stock[ing] ?? 0} max={MAX_STOCK} onChange={(v) => set({ stock: { ...plan.stock, [ing]: v ?? 0 } })} />
      {need !== undefined && <small className="stock-need">必要{need}</small>}
    </div>
  );
  return (
    <>
      <Step no={2} title="手持ちの食材を入れる">{held > 0 && <small>合計 {held}{plan.bagLimit != null && `/${plan.bagLimit}`}</small>}</Step>
      <div className="card">
        <p className="note cook-how">ゲームの「バッグ → 食材」の画面をスクショして入れます。入れると、足りない分だけを計算します。</p>
        <StockShot stock={plan.stock} onChange={(fn) => update((d) => ({ ...d, cook: { ...d.cook, stock: fn(d.cook.stock) } }))} onLimit={(bagLimit) => set({ bagLimit })} />
        {first.length > 0 && <div className="stock-grid">{first.map((x) => stockInput(x.ing, x.note, x.need))}</div>}
        <details>
          <summary>{first.length > 0 ? 'ほかの食材とバッグの上限' : '手で入れる・直す'}</summary>
          <NumberInput className="bag-limit" label="バッグの上限（スクショから自動で入ります）" value={plan.bagLimit} min={1} max={MAX_STOCK} step={10} allowEmpty placeholder="例: 800" onChange={(v) => set({ bagLimit: v })} />
          <div className="stock-grid">{INGREDIENTS.filter((x) => !first.some((n) => n.ing === x)).map((x) => stockInput(x))}</div>
        </details>
      </div>
    </>
  );
}
