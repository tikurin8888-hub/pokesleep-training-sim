import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/**
 * スマホ・狭い画面の「表示切替」（リスト／結果など）で、表示ごとにスクロール位置を覚える。
 * 切り替えると前回その表示を見ていた位置に戻る（初めてなら一番上）。
 */
export function useViewScroll<V extends string>(initial: V) {
  const [view, setViewState] = useState<V>(initial);
  const current = useRef<V>(initial);
  const saved = useRef<Partial<Record<V, number>>>({});
  const pending = useRef<number | null>(null);

  const setView = useCallback((v: V) => {
    if (v === current.current) return;
    saved.current[current.current] = window.scrollY;
    pending.current = saved.current[v] ?? 0;
    current.current = v;
    setViewState(v);
  }, []);

  useLayoutEffect(() => {
    if (pending.current === null) return;
    window.scrollTo(0, pending.current);
    pending.current = null;
  }, [view]);

  return [view, setView] as const;
}
