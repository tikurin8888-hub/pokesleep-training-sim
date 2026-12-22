import { useState, type ReactNode } from 'react';

/**
 * 選んだポケモンの詳細。PCでは右側の列、スマホでは下から出るシートになる。
 * スマホではつまみを押すと高さが切り替わる。
 */
export function DetailPanel({ open, active, label, hint, children }: { open: boolean; active: boolean; label: string; hint: string; children?: ReactNode }) {
  const [tall, setTall] = useState(false);
  return (
    <aside className={'col-detail' + (open ? ' open' : '') + (active ? ' active' : '') + (tall ? ' tall' : '')} aria-label={label}>
      {open ? (
        <>
          <button type="button" className="grip" aria-expanded={tall} aria-label={tall ? '詳細を低くする' : '詳細を広げる'} onClick={() => setTall((v) => !v)}><span /></button>
          <div className="detail-body">{children}</div>
        </>
      ) : <p className="muted box-hint">{hint}</p>}
    </aside>
  );
}

/** タップしたタイルが、下から出るシートに隠れない位置まで動かす */
export function revealTile(el: HTMLElement) {
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(() => el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest' }), 50);
}
