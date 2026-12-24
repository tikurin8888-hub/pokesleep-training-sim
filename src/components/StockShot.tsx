import { useRef, useState } from 'react';
import { INGREDIENT_EMOJI, INGREDIENT_JA, INGREDIENT_SHORT } from '../data/expectLabels';
import { explainError, mergeStock, readStockShot, type StockMerge, type StockRead } from '../lib/screenshot';
import { IngIcon } from './IvCard';
import { ShotButtons, type Reading } from './ShotButtons';

type Stock = Record<string, number>;

/** 食材画面のスクショから、手持ちの個数をまとめて入れる */
export function StockShot({ stock, onChange, onLimit }: {
  stock: Stock;
  onChange: (fn: (now: Stock) => Stock) => void;
  /** 画面からバッグの上限が読めたとき */
  onLimit: (limit: number) => void;
}) {
  // 読み取りを待つ間に手で直した分も残せるよう、いつも最新の在庫を見る
  const latest = useRef(stock);
  latest.current = stock;
  const [reading, setReading] = useState<Reading | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  /** 直前の読み取り。before は「元に戻す」用 */
  const [done, setDone] = useState<(StockMerge & { before: Stock }) | null>(null);

  const readFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setErrors([]);
    setDone(null);
    setReading({ done: 0, total: files.length });
    const errs: string[] = [];
    const reads: StockRead[] = [];
    for (let i = 0; i < files.length; i++) {
      try {
        const r = await readStockShot(files[i], (stage) => setReading({ done: i, total: files.length, stage }));
        if (r.items.length > 0) reads.push(r);
        else errs.push(`${files[i].name}: 食材の画面として読み取れませんでした`);
      } catch (err) {
        errs.push(`${files[i].name}: ${explainError(err)}`);
        if (/無料枠|有効になっていない|未設定|App Check/.test(errs[errs.length - 1])) break;
      }
      setReading({ done: i + 1, total: files.length });
    }
    const m = mergeStock(reads);
    if (Object.keys(m.counts).length > 0) {
      setDone({ ...m, before: latest.current });
      if (m.limit != null) onLimit(m.limit);
      onChange((now) => (m.complete ? m.counts : { ...now, ...m.counts }));
    } else errs.push(...m.warnings);
    setErrors(errs);
    setReading(null);
  };

  const unseen = done && !done.complete ? Object.keys(stock).filter((k) => stock[k] > 0 && !(k in done.counts)) : [];
  return (
    <>
      <div className="bulk stock-shot">
        <ShotButtons reading={reading} label="食材のスクショから入れる（複数可）" text="スクショで入れる" onFiles={readFiles} onError={(m) => setErrors(m ? [m] : [])} />
      </div>
      {errors.length > 0 && (
        <div className="card warn-box">
          {errors.map((m, i) => <div key={i}>{m}</div>)}
          <button type="button" className="link" onClick={() => setErrors([])}>閉じる</button>
        </div>
      )}
      {done && (
        <div className="stock-done" role="status">
          <b>{Object.keys(done.counts).length}種類を読み取って入れました</b>
          <span className="ing-list">
            {Object.entries(done.counts).map(([k, n]) => <span key={k} className="ing" title={INGREDIENT_JA[k]}><IngIcon name={k} label={INGREDIENT_JA[k]} emoji={INGREDIENT_EMOJI[k]} />{n}</span>)}
          </span>
          {done.warnings.map((w, i) => <span key={i} className="warn">{w}</span>)}
          {done.complete && <span className="ok">画面の合計と一致しました。写っていない食材は0にしました。</span>}
          {unseen.length > 0 && <span className="muted">写っていなかった{unseen.map((k) => INGREDIENT_SHORT[k]).join('・')}は、前の数のままです。</span>}
          <span className="stock-acts">
            {unseen.length > 0 && <button type="button" className="link" onClick={() => onChange((now) => Object.fromEntries(Object.entries(now).filter(([k]) => !unseen.includes(k))))}>写っていない食材を0にする</button>}
            <button type="button" className="link" onClick={() => { const { before } = done; onChange(() => before); setDone(null); }}>元に戻す</button>
            <button type="button" className="link" onClick={() => setDone(null)}>閉じる</button>
          </span>
        </div>
      )}
    </>
  );
}
