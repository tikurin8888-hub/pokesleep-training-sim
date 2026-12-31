import { useEffect, useMemo, useReducer, useRef } from 'react';
import type { ExpectSettings, IvEntry, SelectSettings } from '../model';
import { canJudge, judgeKey, judgeSteps, judgedOf, settingsKey, type Judged } from './judge';

export interface JudgeState {
  /** 判定。直した直後は、計算し直すあいだ前の判定のまま（並び順や表示が飛ばないように） */
  judged: Judged | undefined;
  /** 今の入力内容で計算したものか */
  fresh: boolean;
  /** 期待値データがなく判定できない */
  failed: boolean;
}

/** 一度に続けて計算する時間と、画面を描き直す間隔（ms） */
const SLICE = 30;
const REDRAW = 300;

/** 個体ごとに前提を変えるときは、s を関数で渡す（同じ前提なら同じオブジェクトを返すこと）。
 *  全個体の判定。覚えていないものだけを、画面を止めないよう少しずつ計算する */
export function useJudged(entries: IvEntry[], s: ExpectSettings | ((e: IvEntry) => ExpectSettings), sel: SelectSettings): Map<string, JudgeState> {
  const [version, redraw] = useReducer((n: number) => n + 1, 0);
  /** 個体ごとの、最後に出した判定 */
  const last = useRef(new Map<string, Judged>());
  /** 計算の途中で例外が出たもの */
  const broken = useRef(new Set<string>());

  const keyed = useMemo(() => {
    const settings = new Map<ExpectSettings, string>();
    return entries.map((entry) => {
      const own = typeof s === 'function' ? s(entry) : s;
      if (!settings.has(own)) settings.set(own, settingsKey(own, sel));
      return { entry, s: own, key: judgeKey(entry, settings.get(own)!) };
    });
  }, [entries, s, sel]);

  const states = useMemo(() => new Map(keyed.map(({ entry, key }): [string, JudgeState] => {
    const failed = !canJudge(entry) || broken.current.has(key);
    const hit = failed ? undefined : judgedOf(key);
    return [entry.id, { judged: failed ? undefined : hit ?? last.current.get(entry.id), fresh: failed || !!hit, failed }];
  })), [keyed, version]); // eslint-disable-line react-hooks/exhaustive-deps -- version は計算が進んだ合図

  useEffect(() => {
    for (const [id, st] of states) if (st.judged) last.current.set(id, st.judged);
  }, [states]);

  // 並べ替えや開閉では計算し直さないよう、中身（キー）が変わったときだけ動かす
  const live = useRef({ keyed, sel });
  live.current = { keyed, sel };
  const work = keyed.map((x) => x.key).join('\n');
  useEffect(() => {
    const { keyed: all, sel: select } = live.current;
    const queue = all.filter(({ entry, key }) => canJudge(entry) && !broken.current.has(key) && !judgedOf(key));
    if (queue.length === 0) return;
    // 開いている個体を先に
    queue.sort((a, b) => Number(!!a.entry.collapsed) - Number(!!b.entry.collapsed));
    let timer = 0;
    let i = 0;
    let gen: ReturnType<typeof judgeSteps> | null = null;
    let drawn = performance.now();
    const tick = () => {
      const until = performance.now() + SLICE;
      while (i < queue.length && performance.now() < until) {
        const { entry, key, s: expect } = queue[i];
        try {
          gen ??= judgeSteps(entry, key, expect, select);
          if (!gen.next().done) continue;
        } catch {
          broken.current.add(key);
        }
        gen = null;
        i++;
      }
      const end = i >= queue.length;
      if (end || performance.now() - drawn > REDRAW) { drawn = performance.now(); redraw(); }
      if (!end) timer = window.setTimeout(tick, 0);
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [work]);

  return states;
}
