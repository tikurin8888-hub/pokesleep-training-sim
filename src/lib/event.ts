// イベント期間中のバフ。編成（おすすめ・入れ替え比較）の計算だけに使う
import { useEffect, useState } from 'react';
import type { EventPlan, WeekEvent } from '../model';
import { ALL_TYPES, TYPE_LABEL, type PokemonType } from '../data/types';
import { INGREDIENT_JA } from '../data/expectLabels';
import bundled from '../vendor/nitoyon/data/event.json';

export interface ScheduledEvent extends WeekEvent { name: string; start: string; end: string }

const SPECIALTY_LABEL = { Berries: 'きのみとくい', Ingredients: '食材とくい', Skills: 'スキルとくい' } as const;
/** 手動で選べる対象 */
export const EVENT_TARGETS: { key: string; label: string }[] = [
  { key: 'all', label: '全員' },
  ...Object.entries(SPECIALTY_LABEL).map(([key, label]) => ({ key, label })),
  ...ALL_TYPES.map((t) => ({ key: t as string, label: `${TYPE_LABEL[t]}タイプ` })),
];

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** 1つでも形が合わないイベントは捨てる（出典の形が変わっても計算を壊さない） */
export function readEvents(json: unknown): ScheduledEvent[] {
  const list = isObject(json) && Array.isArray(json.bonus) ? json.bonus : [];
  return list.flatMap((e) => {
    if (!isObject(e) || typeof e.name !== 'string' || !isObject(e.target) || !isObject(e.effects)) return [];
    if (typeof e.start !== 'string' || typeof e.end !== 'string' || !(new Date(e.start) < new Date(e.end))) return [];
    if (!Object.values(e.effects).every((v) => typeof v === 'number' || typeof v === 'string' || Array.isArray(v))) return [];
    const { type, specialty } = e.target;
    const types = typeof type === 'string' ? [type] : type;
    if (types !== undefined && !(Array.isArray(types) && types.every((t) => t in TYPE_LABEL))) return [];
    if (specialty !== undefined && !(typeof specialty === 'string' && specialty in SPECIALTY_LABEL)) return [];
    return [{ name: e.name, start: e.start, end: e.end, target: { ...(types ? { type: types } : {}), ...(specialty ? { specialty } : {}) }, effects: e.effects } as ScheduledEvent];
  });
}

/** 開催中のイベント。重なっていれば後から始まったほう */
export const activeEvent = (list: ScheduledEvent[], now: Date): ScheduledEvent | undefined =>
  list.filter((e) => new Date(e.start) <= now && now < new Date(e.end)).sort((a, b) => (a.start < b.start ? 1 : -1))[0];

/** 選び方に合わせて、計算に使うイベント。なければ undefined */
export function eventOf(plan: EventPlan, active: ScheduledEvent | undefined): WeekEvent | undefined {
  if (plan.mode === 'off') return undefined;
  if (plan.mode === 'auto') return active && { target: active.target, effects: active.effects };
  const { skillTrigger, skillLevel, ingredient, berry, dish, target } = plan;
  const to = target === 'all' ? {} : target in SPECIALTY_LABEL ? { specialty: target as keyof typeof SPECIALTY_LABEL } : { type: [target as PokemonType] };
  return { target: to, effects: { skillTrigger, skillLevel, ingredient, berry, dish } as WeekEvent['effects'] };
}

/** 「全員 スキル確率1.25倍・スキルLv+1」。編成の計算に関係するものだけ。なければ空 */
export function eventText({ target, effects: x }: WeekEvent): string {
  const forTarget = [
    (x.skillTrigger ?? 1) > 1 && `スキル確率${x.skillTrigger}倍`,
    x.skillLevel && `スキルLv+${x.skillLevel}`,
    x.ingredient && `食材+${x.ingredient}個`,
    x.extraIng && `${INGREDIENT_JA[x.extraIng] ?? '食材'}の追加`,
    x.berry && `きのみ+${x.berry}個`,
    (x.carryLimitMul ?? 1) > 1 && `最大所持数${x.carryLimitMul}倍`,
    x.carryLimitAdd && `最大所持数+${x.carryLimitAdd}`,
  ].filter(Boolean);
  const forAll = [
    (x.dish ?? 1) > 1 && `料理のエナジー${x.dish}倍`,
    (x.berryBurst ?? 1) > 1 && `きのみバースト${x.berryBurst}倍`,
    x.globalCarryLimitAdd && `最大所持数+${x.globalCarryLimitAdd}`,
    x.bigBerry && 'おおきなきのみ',
  ].filter(Boolean);
  const who = [target.type?.map((t) => TYPE_LABEL[t]).join('・').concat('タイプ'), target.specialty && SPECIALTY_LABEL[target.specialty as keyof typeof SPECIALTY_LABEL]].filter(Boolean).join('の') || '全員';
  return [forTarget.length > 0 && `${who} ${forTarget.join('・')}`, forAll.length > 0 && `全員 ${forAll.join('・')}`].filter(Boolean).join('、');
}

const SOURCE = 'https://raw.githubusercontent.com/nitoyon/pokesleep-tool/main/src/data/event.json';
const CACHE_KEY = 'pokesleep-training-sim:events';
const HOURS = 12;

const merge = (fresh: ScheduledEvent[]) => {
  const own = readEvents(bundled).filter((e) => !fresh.some((x) => x.name === e.name));
  return [...fresh, ...own];
};
function loadCache(): { at: number; list: ScheduledEvent[] } {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; bonus: unknown } | null;
    if (c) return { at: Number(c.at) || 0, list: readEvents(c) };
  } catch { /* 壊れていれば取り直す */ }
  return { at: 0, list: [] };
}

/** イベントの一覧。アプリに入れてあるものに、出典の最新のデータを足す（取れなければ手元のまま） */
export function useEvents(): ScheduledEvent[] {
  const [cache, setCache] = useState(loadCache);
  const [list, setList] = useState(() => merge(cache.list));
  useEffect(() => {
    if (Date.now() - cache.at < HOURS * 3600_000) return;
    let live = true;
    fetch(SOURCE).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((json) => {
      const fresh = readEvents(json);
      if (!live || fresh.length === 0) return;
      const at = Date.now();
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at, bonus: fresh })); } catch { /* 覚えられなくても使える */ }
      setCache({ at, list: fresh });
      setList(merge(fresh));
    }).catch(() => { /* オフラインなど。手元のデータで続ける */ });
    return () => { live = false; };
  }, [cache.at]);
  return list;
}
