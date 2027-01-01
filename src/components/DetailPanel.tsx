import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Icon } from './Icon';

type Item = { id: string; name: string };
type Props = {
  open: boolean; active: boolean; label: string; hint: string;
  /** リストの表示順。前後ボタンで隣のポケモンへ移る */
  items: Item[]; currentId: string | null; onSelect: (id: string | null) => void;
  startTall?: boolean;
  children?: ReactNode;
};

/** つまみをこの距離以上動かしたらスワイプとみなす（px） */
const SWIPE = 30;
/** シートの外で指をこの距離以上動かしたらスクロールとみなす（px） */
const SCROLL = 8;

/** 最後のシートの高さ。タブを移って同じポケモンを開いたままにするとき、高さも引き継ぐ */
let lastTall = false;

/**
 * 選んだポケモンの詳細。PCでは右側の列、スマホでは下から出るシートになる。
 * スマホでは選ぶと広く開き、つまみを押すか下へスワイプすると低くなってリストが見える。
 * シートの外を触るか、外でスクロールすると閉じる（下のタブだけはそのまま切り替わる）。別のポケモンへは前後ボタンで移る。
 */
export function DetailPanel({ open, active, label, hint, items, currentId, onSelect, startTall = false, children }: Props) {
  const [tall, setTall] = useState(startTall || lastTall);
  useEffect(() => { lastTall = tall; }, [tall]);
  // 新しく選んだときは広く開く。前後ボタンで移ったときと、前回の選択が残っていたときは高さを変えない
  const [shownId, setShownId] = useState(currentId);
  if (shownId !== currentId) {
    setShownId(currentId);
    setTall(currentId !== null);
  }
  /** 入力途中の数字を確定してから移る・閉じる */
  const settle = () => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); };
  const close = () => { settle(); onSelect(null); };
  const step = (id: string) => { settle(); setShownId(id); onSelect(id); };
  // 別のポケモンに変わったら一番上から見せる。スクロールするのはPCでは列全体、スマホでは中身だけ
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    panelRef.current?.scrollTo(0, 0);
    bodyRef.current?.scrollTo(0, 0);
  }, [currentId]);
  const startY = useRef<number | null>(null);
  const swiped = useRef(false);
  const idx = items.findIndex((x) => x.id === currentId);
  const prev = idx > 0 ? items[idx - 1] : null;
  const next = idx >= 0 && idx < items.length - 1 ? items[idx + 1] : null;

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    startY.current = e.clientY;
    swiped.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const up = (e: PointerEvent<HTMLButtonElement>) => {
    const dy = startY.current === null ? 0 : e.clientY - startY.current;
    startY.current = null;
    if (Math.abs(dy) < SWIPE) return;
    swiped.current = true; // 直後の click で元に戻さない
    if (dy < 0) setTall(true);
    else if (tall) setTall(false);
    else close();
  };
  // 開いた直後の自動スクロールや、シートの中のスクロールでは閉じないよう、ページの scroll ではなく外側での指の動きを見る
  const outsideY = useRef<number | null>(null);
  const outsideMove = (y: number) => {
    if (outsideY.current === null || Math.abs(y - outsideY.current) < SCROLL) return;
    outsideY.current = null;
    close();
  };
  const toggle = () => {
    if (swiped.current) swiped.current = false;
    else setTall((v) => !v);
  };

  return (
    <>
    {open && active && (
      <div className="sheet-backdrop" aria-hidden="true" onClick={close} onWheel={close}
        onTouchStart={(e) => { outsideY.current = e.touches[0].clientY; }} onTouchMove={(e) => outsideMove(e.touches[0].clientY)} />
    )}
    <aside ref={panelRef} className={'col-detail' + (open ? ' open' : '') + (active ? ' active' : '') + (tall ? ' tall' : '')} aria-label={label}>
      {open ? (
        <>
          <div className="sheet-bar">
            <button type="button" className="step" disabled={!prev} aria-label={prev ? `前のポケモン（${prev.name}）` : '前のポケモン'} onClick={() => prev && step(prev.id)}>
              <Icon name="prev" /><span>{prev?.name}</span>
            </button>
            <button type="button" className="grip" aria-expanded={tall} aria-label={tall ? '詳細を低くする' : '詳細を広げる'}
              onPointerDown={down} onPointerUp={up} onPointerCancel={() => { startY.current = null; }} onClick={toggle}><span /></button>
            <button type="button" className="step next" disabled={!next} aria-label={next ? `次のポケモン（${next.name}）` : '次のポケモン'} onClick={() => next && step(next.id)}>
              <span>{next?.name}</span><Icon name="next" />
            </button>
          </div>
          <div className="detail-body" ref={bodyRef}>{children}</div>
        </>
      ) : <p className="muted box-hint">{hint}</p>}
    </aside>
    </>
  );
}

/** タップしたタイルが、下から出るシートに隠れない位置まで動かす。シートの上は1行分もないので、タイルの上端を見出しの下にそろえる */
export function revealTile(el: HTMLElement) {
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sheet = window.matchMedia('(max-width: 999px)').matches;
  setTimeout(() => el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: sheet ? 'start' : 'nearest' }), 50);
}
