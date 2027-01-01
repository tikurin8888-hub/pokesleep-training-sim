import { POKEMON } from '../data/pokemon';
import type { PokemonData } from '../data/types';
import { entryFromIv, syncEntriesFromIv, syncIvFromEntry, type AppData, type Entry, type Inventory, type IvEntry, type Settings } from '../model';
import { defaultEvolutionTarget, evolutionPath, type EvoStep } from '../data/evolution';
import { addExp, allocate, calcCandy, napDays, sleepDays, type Allocation, type CandyResult, type SleepResult } from './calc';

export const POKEMON_BY_KEY = new Map(POKEMON.map((p) => [p.key, p]));

/** ボックスの「Lv順」の並び: Lvの高い順、同じLvなら図鑑番号順 */
export const byLevel = (a: Pick<Entry, 'pokemon' | 'currentLv'>, b: Pick<Entry, 'pokemon' | 'currentLv'>) => {
  const dex = (key: string) => POKEMON_BY_KEY.get(key)?.id ?? 9999;
  return b.currentLv - a.currentLv || dex(a.pokemon) - dex(b.pokemon);
};

/** 育成リストを、ボックスの「Lv順」と同じ並びにする。種類もLvも同じ子はボックスの登録順、ボックスにいない子はその後ろ */
export function inBoxOrder(entries: Entry[], ivs: IvEntry[]): Entry[] {
  const at = new Map(ivs.map((iv, i) => [iv.id, i]));
  const pos = (e: Entry) => (e.fromIv ? at.get(e.fromIv) : undefined) ?? ivs.length;
  return [...entries].sort((a, b) => byLevel(a, b) || pos(a) - pos(b));
}

/** アメを共有する進化系統（ヨーギラス・サナギラス・バンギラスは同じ） */
export const candyFamily = (key: string) => {
  const p = POKEMON_BY_KEY.get(key);
  return p ? String(p.ancestor ?? p.id) : key;
};

export type ExpMode = 'sleep' | 'incense' | 'nap' | 'napTicket' | 'napFull';
export const EXP_MODE_LABEL: Record<ExpMode, string> = {
  sleep: '通常睡眠',
  incense: 'おこう',
  nap: 'おひるね島',
  napTicket: '島＋チケット',
  napFull: '島＋チケフル',
};

export interface Row {
  entry: Entry;
  pokemon: PokemonData | undefined;
  candy: CandyResult;
  /** 進化させる場合の道のり（進化しないなら空） */
  evo: EvoStep[];
  alloc: Allocation | undefined;
  sleep: SleepResult;
  incense: SleepResult;
  nap: number;
  napTicket: number;
  /** ずっとチケットを使った場合の日数 */
  napFull: number;
}

export interface Totals {
  count: number;
  candy: number;
  own: number;
  shortage: number;
  gained: number;
  shortageAfter: number;
  shards: number;
  shardDiff: number;
  /** アメブで使うアメ。進化に使うアメは上限に数えないので含めない */
  boostCandy: number;
}

/** アメブの上限から、もう使った分とリストのONの分を引いた残り。上限が未設定なら null */
export const boostLeft = (s: Settings, t: Totals): number | null =>
  s.boostLimit == null ? null : s.boostLimit - (s.boostUsed ?? 0) - t.boostCandy;

export interface Computed {
  rows: Row[];
  totals: Totals;
  remaining: Inventory;
}

export function compute(data: AppData): Computed {
  const base = data.entries.map((entry) => {
    const pokemon = POKEMON_BY_KEY.get(entry.pokemon);
    const evo = entry.evolve && pokemon ? evolutionPath(pokemon, entry.evolveTo ?? defaultEvolutionTarget(pokemon)) : [];
    const evoCandy = evo.length ? entry.evolveCandy ?? evo.reduce((a, s) => a + s.candy, 0) : 0;
    return { entry, pokemon, evo, candy: calcCandy(entry, pokemon, evoCandy) };
  });
  // 同じ系統の手持ちアメは共通の1つの山。オンのポケモンがリストの上から順に使う
  const pool = new Map<string, number>();
  for (const b of base) {
    if (!b.entry.enabled || !b.candy.valid) continue;
    const fam = candyFamily(b.entry.pokemon);
    const left = pool.get(fam) ?? Math.max(0, b.entry.ownCandy || 0);
    const use = Math.min(left, b.candy.candy);
    pool.set(fam, left - use);
    b.candy = { ...b.candy, ownUsed: use, shortage: b.candy.candy - use };
  }
  const { byId, remaining } = allocate(
    base.map((b) => ({ id: b.entry.id, type: b.pokemon?.type, shortage: b.candy.shortage, enabled: b.entry.enabled })),
    data.inventory,
    data.settings,
  );
  const s = data.settings;
  const rows: Row[] = base.map((b) => {
    const exp = b.candy.exp;
    const n = b.entry.nature;
    return {
      ...b,
      alloc: byId[b.entry.id],
      sleep: sleepDays(exp, n, s, s.incenseOnGsd ? 'gsd' : 'none'),
      incense: sleepDays(exp, n, s, 'everyday'),
      nap: napDays(exp, n, 0),
      napTicket: napDays(exp, n, s.napTickets),
      napFull: napDays(exp, n, Infinity),
    };
  });
  const on = rows.filter((r) => r.entry.enabled && r.candy.valid);
  const sum = (f: (r: Row) => number) => on.reduce((a, r) => a + f(r), 0);
  const shards = sum((r) => r.candy.shards);
  const totals: Totals = {
    count: on.length,
    candy: sum((r) => r.candy.candy),
    own: sum((r) => r.candy.ownUsed ?? Math.min(r.entry.ownCandy, r.candy.candy)),
    shortage: sum((r) => r.candy.shortage),
    gained: sum((r) => Math.min(r.alloc?.gained ?? 0, r.candy.shortage)),
    shortageAfter: sum((r) => r.alloc?.shortageAfter ?? r.candy.shortage),
    shards,
    shardDiff: s.ownedShards - shards,
    boostCandy: sum((r) => (r.entry.method === 'boost' ? r.candy.levelCandy : 0)),
  };
  return { rows, totals, remaining };
}

export function expModeText(r: Row, mode: ExpMode): string {
  if (!r.candy.valid) return '-';
  if (r.candy.exp <= 0) return '0日';
  switch (mode) {
    case 'sleep':
      return `${r.sleep.days}日${r.sleep.withGsd ? '(GSD込)' : ''}`;
    case 'incense':
      return `${r.incense.days}日${r.incense.withGsd ? '(GSD込)' : ''}`;
    case 'nap':
      return `${fmtDays(r.nap)}`;
    case 'napTicket':
      return `${fmtDays(r.napTicket)}`;
    case 'napFull':
      return `${fmtDays(r.napFull)}・${fullTickets(r.napFull)}枚`;
  }
}

export function fmtDays(d: number) {
  if (!isFinite(d)) return '-';
  return `${Math.round(d * 10) / 10}日`;
}

export const fmt = (n: number) => n.toLocaleString('ja-JP');

/** ずっとチケットを使うときに必要な枚数（1枚=7日） */
export const fullTickets = (days: number) => (isFinite(days) ? Math.max(1, Math.ceil(days / 7 - 1e-9)) : 0);

/** 育成リストに入れる前に決めておける項目 */
export type TrainingDraft = Partial<Pick<Entry, 'method' | 'expToNext' | 'ownCandy'>>;

/** 個体を育成リストに入れる。手持ちアメは同じ系統で共通にし、入れたものを選んだ状態にする */
export function sendIvToTraining(d: AppData, iv: IvEntry, draft: TrainingDraft = {}): AppData {
  const made = { ...entryFromIv(iv), ...draft };
  const fam = candyFamily(made.pokemon);
  const ownCandy = draft.ownCandy ?? d.entries.find((t) => candyFamily(t.pokemon) === fam)?.ownCandy ?? made.ownCandy;
  const rest = d.entries.map((t) => ({ ...t, collapsed: true, ...(candyFamily(t.pokemon) === fam ? { ownCandy } : {}) }));
  const entry = { ...made, ownCandy };
  return { ...d, entries: d.settings.addToTop ? [entry, ...rest] : [...rest, entry] };
}

/** 個体をまとめて育成リストに入れる（ids の順がそのまま優先順位）。すでに入っている個体は飛ばす。2匹以上なら詳細は開かない */
export function sendIvsToTraining(d: AppData, ids: string[]): AppData {
  const ivs = ids
    .filter((id) => !d.entries.some((e) => e.fromIv === id))
    .flatMap((id) => d.ivEntries.find((iv) => iv.id === id) ?? []);
  // 先頭に入れる設定では後ろから入れて、選んだ並びを保つ
  const next = (d.settings.addToTop ? [...ivs].reverse() : ivs).reduce((acc, iv) => sendIvToTraining(acc, iv), d);
  return ivs.length > 1 ? { ...next, entries: next.entries.map((e) => ({ ...e, collapsed: true })) } : next;
}

/**
 * ボックスの個体を Lv まで育てるときのアメ計算。保存データは変えない。
 * 育成リストにいればその設定で、いなければ「入れたとしたら」で計算する。今のLv以下なら null。
 */
export function previewTraining(d: AppData, iv: IvEntry, lv: number, draft?: TrainingDraft): Row | null {
  if (lv <= iv.currentLv) return null;
  const linked = d.entries.find((e) => e.fromIv === iv.id);
  const next = linked
    ? { ...d, entries: d.entries.map((e) => (e.id === linked.id ? { ...e, targetLv: lv } : e)) }
    : sendIvToTraining(d, { ...iv, targetLv: lv }, draft);
  return compute(next).rows.find((r) => r.entry.fromIv === iv.id) ?? null;
}

/** 育成リストの1匹を直す。手持ちアメは同じ系統（例: ヨーギラスとバンギラス）で共通にし、Lvなどはボックスの個体にも反映する */
export function patchTraining(d: AppData, id: string, patch: Partial<Entry>): AppData {
  const target = d.entries.find((e) => e.id === id);
  if (!target) return d;
  const changed = { ...target, ...patch };
  const fam = patch.ownCandy !== undefined ? candyFamily(target.pokemon) : null;
  const entries = d.entries.map((e) => (e.id === id ? changed : fam && candyFamily(e.pokemon) === fam ? { ...e, ownCandy: patch.ownCandy! } : e));
  if (!changed.fromIv || !('currentLv' in patch || 'targetLv' in patch || 'pokemon' in patch)) return { ...d, entries };
  const ivEntries = syncIvFromEntry(d.ivEntries, changed);
  const iv = ivEntries.find((x) => x.id === changed.fromIv);
  const before = d.ivEntries.find((x) => x.id === changed.fromIv);
  if (!iv || !before) return { ...d, entries };
  // 複製して同じ個体につながっている、ほかの行のLvもそろえる（目標Lvは行ごとに違ってよい）
  const others = new Map(syncEntriesFromIv(entries.filter((e) => e.id !== id), iv, { ...before, targetLv: iv.targetLv }).map((e) => [e.id, e]));
  return { ...d, ivEntries, entries: entries.map((e) => others.get(e.id) ?? e) };
}

/** おひるね島や睡眠でもらったEXPを足す。同じ個体につながっている行とボックスのLvにも反映する */
export function applyExp(d: AppData, id: string, gained: number): AppData {
  const e = d.entries.find((x) => x.id === id);
  const p = e && POKEMON_BY_KEY.get(e.pokemon);
  if (!e || !p || !(gained > 0)) return d;
  const { lv, expToNext } = addExp(e, gained, p.exp);
  const grow = (x: Entry): Entry => ({ ...x, currentLv: lv, targetLv: Math.max(x.targetLv, lv), expToNext });
  return {
    ...d,
    entries: d.entries.map((x) => (x.id === id || (e.fromIv && x.fromIv === e.fromIv) ? grow(x) : x)),
    ivEntries: syncIvFromEntry(d.ivEntries, grow(e)),
  };
}
