import { useEffect, useMemo, useReducer, useRef } from 'react';
import type { ExpectSettings, SelectSettings } from '../model';
import { goalKey, goalSteps, goalsOf, type GoalAsk, type Goals } from './adopt';

/** 一度に続けて計算する時間と、画面を描き直す間隔（ms） */
const SLICE = 30;
const REDRAW = 300;

/** 妥協・終了ラインを、画面を止めないよう少しずつ計算する。まだなら undefined、計算できなければ null */
export function useGoals(asks: GoalAsk[], s: ExpectSettings, sel: SelectSettings): (a: GoalAsk) => Goals | null | undefined {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const broken = useRef(new Set<string>());
  const queue = useMemo(() => asks.map((a) => ({ a, key: goalKey(a, s, sel) })), [asks, s, sel]);
  const live = useRef({ queue, s, sel });
  live.current = { queue, s, sel };
  const work = queue.map((x) => x.key).join('\n');
  useEffect(() => {
    const now = live.current;
    const todo = now.queue.filter(({ key }) => !goalsOf(key) && !broken.current.has(key));
    if (todo.length === 0) return;
    let i = 0, timer = 0, drawn = performance.now();
    let gen: ReturnType<typeof goalSteps> | null = null;
    const tick = () => {
      const until = performance.now() + SLICE;
      while (i < todo.length && performance.now() < until) {
        try {
          gen ??= goalSteps(todo[i].a, todo[i].key, now.s, now.sel);
          if (!gen.next().done) continue;
        } catch { broken.current.add(todo[i].key); }
        gen = null;
        i++;
      }
      const end = i >= todo.length;
      if (end || performance.now() - drawn > REDRAW) { drawn = performance.now(); redraw(); }
      if (!end) timer = window.setTimeout(tick, 0);
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [work]);
  return (a) => { const key = goalKey(a, s, sel); return broken.current.has(key) ? null : goalsOf(key); };
}
