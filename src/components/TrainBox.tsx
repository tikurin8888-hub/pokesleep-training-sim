import { useRef } from 'react';
import type { Row } from '../lib/compute';
import { fmt } from '../lib/compute';
import { METHOD_INFO } from '../lib/calc';
import { moveItem } from '../lib/reorder';
import { useDragOrder } from '../lib/useDragOrder';
import { revealTile } from './DetailPanel';
import { Moon } from './Moon';

interface Props {
  rows: Row[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** ドラッグで to 番目（0から）へ移した */
  onReorder: (id: string, to: number) => void;
}

/** 育成リストのタイル。並び順=優先順位で、ドラッグで入れ替えられる */
export function TrainBox({ rows, selectedId, onSelect, onReorder }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const ids = rows.map((r) => r.entry.id);
  const { drag, ghostRef, onPointerDown, justDropped } = useDragOrder(boxRef, ids, onReorder);
  const shown = drag ? moveItem(ids, ids.indexOf(drag.id), drag.to) : ids;
  const held = drag && rows.find((r) => r.entry.id === drag.id);

  return (
    <>
      {rows.length > 1 && <p className="note drag-hint"><span className="for-touch">長押ししてから動かすと、優先順位を変えられます</span><span className="for-mouse">ドラッグで優先順位を変えられます</span></p>}
      <div ref={boxRef} className={'iv-box train-box' + (drag ? ' dragging' : '')} role="listbox" aria-label="育成ボックス（並び順=優先順位）">
        {rows.map((row) => {
          const e = row.entry;
          const on = e.id === selectedId;
          const at = shown.indexOf(e.id);
          const evo = row.evo.length > 0 ? row.evo[row.evo.length - 1].to.name : null;
          return (
            <button key={e.id} type="button" role="option" aria-selected={on} data-drag-id={e.id} style={drag ? { order: at } : undefined}
              className={'iv-tile' + (on ? ' on' : '') + (e.enabled ? '' : ' off') + (drag?.id === e.id ? ' held' : '')}
              title={`${at + 1}位 ${row.pokemon?.name ?? e.pokemon}${evo ? `→${evo}` : ''} Lv${e.currentLv}→${e.targetLv}${e.enabled ? '' : '（OFF）'}${e.memo ? `・${e.memo}` : ''}`}
              onPointerDown={(ev) => onPointerDown(ev, e.id)}
              onClick={(ev) => { if (justDropped()) return; onSelect(on ? null : e.id); if (!on) revealTile(ev.currentTarget); }}>
              <TileBody row={row} rank={at + 1} />
            </button>
          );
        })}
      </div>
      {held && drag && (
        <div ref={ghostRef} className="drag-ghost" aria-hidden="true" style={{ width: drag.width }}>
          <div className="iv-tile"><TileBody row={held} rank={drag.to + 1} /></div>
        </div>
      )}
    </>
  );
}

function TileBody({ row, rank }: { row: Row; rank: number }) {
  const e = row.entry;
  const short = row.alloc?.shortageAfter ?? row.candy.shortage;
  return (
    <>
      <span className="t-lv">{e.currentLv}→{e.targetLv}</span>
      <Moon type={row.pokemon?.type} ratio={row.candy.candy > 0 ? 1 - short / row.candy.candy : 1} badge={rank} />
      <span className="t-name">{row.pokemon?.name ?? e.pokemon}</span>
      <span className={'t-method m-' + e.method}>{METHOD_INFO[e.method].short}{e.enabled ? '' : '・OFF'}</span>
      <span className={'t-short' + (short > 0 ? ' warn' : ' ok')}>{short > 0 ? `あと${fmt(short)}` : '足りる'}</span>
      {e.memo && <span className="t-memo">{e.memo}</span>}
    </>
  );
}
