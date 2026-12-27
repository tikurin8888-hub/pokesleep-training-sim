import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { edgeScroll, moveItem, nearestCell } from './reorder';

/** 指で押し続けてこの時間（ms）たつと、つかんだとみなす */
const HOLD = 350;
/** つかむ前に指がこれ以上動いたらスクロール、マウスがこれ以上動いたらドラッグとみなす（px） */
const SLOP = 8;

interface Drag { id: string; to: number; width: number }
interface Press { id: string; pointerId: number; touch: boolean; x: number; y: number; dx: number; dy: number; timer: number }

/**
 * タイルの並べ替え。マウスはそのままドラッグ、指は長押しでつかんでから動かす（すぐ動かせばスクロール、すぐ離せばタップ）。
 * つかんでいる間は並びを order で見せるだけで、離したときに1回だけ onDrop を呼ぶ。
 * DOMの並びを変えると指の追跡が切れるので、呼び出し側は CSS の order で並べること。
 */
export function useDragOrder(boxRef: RefObject<HTMLElement | null>, ids: string[], onDrop: (id: string, to: number) => void) {
  const [drag, setDragState] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const press = useRef<Press | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const droppedAt = useRef(-Infinity);
  const latest = useRef({ ids, onDrop });
  useLayoutEffect(() => { latest.current = { ids, onDrop }; });

  const setDrag = useCallback((d: Drag | null) => { dragRef.current = d; setDragState(d); }, []);

  const placeGhost = useCallback(() => {
    const p = press.current;
    if (p && ghostRef.current) ghostRef.current.style.transform = `translate(${p.x - p.dx}px, ${p.y - p.dy}px)`;
  }, []);
  useLayoutEffect(placeGhost, [drag, placeGhost]);

  /** 指の下のマスへ移す */
  const follow = useCallback(() => {
    const p = press.current;
    const d = dragRef.current;
    const box = boxRef.current;
    if (!p || !d || !box) return;
    placeGhost();
    const list = latest.current.ids;
    const shown = moveItem(list, list.indexOf(d.id), d.to);
    const tiles = new Map([...box.querySelectorAll<HTMLElement>('[data-drag-id]')].map((el) => [el.dataset.dragId, el]));
    const to = nearestCell(shown.map((id) => tiles.get(id)!.getBoundingClientRect()), p.x, p.y);
    if (to >= 0 && to !== d.to) setDrag({ ...d, to });
  }, [boxRef, placeGhost, setDrag]);

  const finish = useCallback((drop: boolean) => {
    const p = press.current;
    const d = dragRef.current;
    press.current = null;
    if (p) clearTimeout(p.timer);
    if (!d) return;
    droppedAt.current = performance.now();
    setDrag(null);
    if (drop && latest.current.ids.indexOf(d.id) !== d.to) latest.current.onDrop(d.id, d.to);
  }, [setDrag]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>, id: string) => {
    droppedAt.current = -Infinity;
    if (press.current || !e.isPrimary || e.button !== 0 || ids.length < 2) return;
    const r = e.currentTarget.getBoundingClientRect();
    const touch = e.pointerType !== 'mouse';
    press.current = {
      id, pointerId: e.pointerId, touch, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top,
      timer: touch ? window.setTimeout(() => setDrag({ id, to: latest.current.ids.indexOf(id), width: r.width }), HOLD) : 0,
    };
  };

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let start = { x: 0, y: 0 };
    const down = (e: PointerEvent) => { if (e.isPrimary) start = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      const p = press.current;
      if (!p || e.pointerId !== p.pointerId) return;
      if (!dragRef.current) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < SLOP) return;
        if (p.touch) { finish(false); return; }
        const tile = box.querySelector<HTMLElement>(`[data-drag-id="${CSS.escape(p.id)}"]`);
        if (!tile) { finish(false); return; }
        setDrag({ id: p.id, to: latest.current.ids.indexOf(p.id), width: tile.offsetWidth });
      }
      p.x = e.clientX;
      p.y = e.clientY;
      follow();
    };
    const up = (e: PointerEvent) => { if (e.pointerId === press.current?.pointerId) finish(true); };
    const cancel = (e: PointerEvent) => { if (e.pointerId === press.current?.pointerId) finish(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && dragRef.current) finish(false); };
    // つかんだ後は画面をスクロールさせない。passive だと止められないので React の onTouchMove は使えない
    const touchMove = (e: TouchEvent) => { if (dragRef.current && e.cancelable) e.preventDefault(); };
    // 長押しで出るメニューを止める（マウスの右クリックはそのまま）
    const menu = (e: Event) => { if (press.current?.touch) e.preventDefault(); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    box.addEventListener('touchmove', touchMove, { passive: false });
    box.addEventListener('contextmenu', menu);
    return () => {
      finish(false);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
      box.removeEventListener('touchmove', touchMove);
      box.removeEventListener('contextmenu', menu);
    };
  }, [boxRef, finish, follow, setDrag]);

  // 端へ持っていくと画面を送る。見出しと下のタブに隠れる所は端に含めない
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const phone = window.matchMedia('(max-width: 999px)').matches;
    let raf = 0;
    const tick = () => {
      const p = press.current;
      const by = p ? edgeScroll(p.y, phone ? 96 : 0, window.innerHeight - (phone ? 64 : 0)) : 0;
      if (by) { window.scrollBy(0, by); follow(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragging, follow]);

  return {
    drag, ghostRef, onPointerDown,
    /** 離した直後に出る click（詳細を開く）を無視するため */
    justDropped: () => performance.now() - droppedAt.current < 400,
  };
}
