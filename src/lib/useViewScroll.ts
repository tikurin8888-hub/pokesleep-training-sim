import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

// 画面（タブと、その中の表示）ごとにスクロール位置を覚える。ページのスクロールは1つなので、
// 今見ている画面の位置を動くたびに書きとめ、画面が変わったら、その画面の前の位置へ戻す。

/** 戻したい位置まで中身が伸びるのを待つ時間（計算中で、まだ短い画面のため） */
const WAIT = 3000;

const positions = new Map<string, number>();
let current: string | null = null;
/** まだ戻しきれていない画面の、待つのをやめる関数。待つ間の位置は書きとめない */
let stopWaiting: (() => void) | null = null;
let started = false;

function restore(y: number) {
  const reached = () => { window.scrollTo(0, y); return Math.abs(window.scrollY - y) < 2; };
  if (reached()) return;
  const seen = new ResizeObserver(() => { if (reached()) stopWaiting?.(); });
  // 自分で動かし始めたら、そこから先は動かさない
  const touched = () => stopWaiting?.();
  const events = ['touchstart', 'wheel', 'keydown', 'pointerdown'] as const;
  const t = window.setTimeout(touched, WAIT);
  stopWaiting = () => {
    stopWaiting = null;
    seen.disconnect();
    window.clearTimeout(t);
    events.forEach((x) => window.removeEventListener(x, touched));
  };
  events.forEach((x) => window.addEventListener(x, touched, { passive: true }));
  seen.observe(document.body);
}

/** 今見ている画面の名前を伝える。名前が変わると、その画面を前に見ていた位置に戻る（初めてなら一番上） */
export function useScrollMemory(key: string | null) {
  useLayoutEffect(() => {
    if (!key) return;
    current = key;
    // 開いた直後の1枚目は、ブラウザの位置のままにする
    if (started) restore(positions.get(key) ?? 0);
    started = true;
    return () => { stopWaiting?.(); current = null; };
  }, [key]);
}

/** スクロールを見張る。アプリで1回だけ使う */
export function useScrollWatch() {
  useEffect(() => {
    const save = () => { if (current && !stopWaiting) positions.set(current, window.scrollY); };
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, []);
}

const kept = new Map<string, unknown>();
/** タブを移っても、開き直すまで覚えておく表示の選択 */
export function useKept<T>(name: string, initial: T) {
  const [value, setValue] = useState<T>(() => (kept.has(name) ? kept.get(name) as T : initial));
  const set = useCallback((v: T) => { kept.set(name, v); setValue(v); }, [name]);
  return [value, set] as const;
}
/** 次に開くときの表示を決めておく */
export const keep = (name: string, v: unknown) => { kept.set(name, v); };
