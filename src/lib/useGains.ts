import { useEffect, useMemo, useState } from 'react';
import type { AppData } from '../model';

export interface Gain { from: number; to: number }

/**
 * 育成リストの1匹ごとの、1日の総合エナジー（現在Lv→目標Lv）。ボックスの個体とつながっているものだけ。
 * 期待値の計算は大きいので、必要になってから読み込む。
 */
export function useGains(data: AppData): Map<string, Gain> {
  const [lib, setLib] = useState<typeof import('./expect') | null>(null);
  const needed = data.entries.some((e) => e.fromIv);
  useEffect(() => {
    if (!needed || lib) return;
    let live = true;
    import('./expect').then((m) => { if (live) setLib(m); }).catch(() => {});
    return () => { live = false; };
  }, [needed, lib]);
  const { entries, ivEntries, expect } = data;
  return useMemo(() => {
    const out = new Map<string, Gain>();
    if (!lib) return out;
    for (const e of entries) {
      const iv = e.fromIv && ivEntries.find((x) => x.id === e.fromIv);
      if (!iv) continue;
      const r = lib.computeIv({ ...iv, targetLv: e.targetLv }, expect);
      if (r.current && r.target) out.set(e.id, { from: r.current.total, to: r.target.total });
    }
    return out;
  }, [lib, entries, ivEntries, expect]);
}

/** 「+4,900」 */
export const gainText = (g: Gain) => {
  const d = Math.round(g.to - g.from);
  return `${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString('ja-JP')}`;
};
