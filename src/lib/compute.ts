import { POKEMON } from '../data/pokemon';
import type { PokemonData } from '../data/types';
import { entryFromIv, type AppData, type Entry, type Inventory, type IvEntry } from '../model';
import { defaultEvolutionTarget, evolutionPath, type EvoStep } from '../data/evolution';
import { allocate, calcCandy, napDays, sleepDays, type Allocation, type CandyResult, type SleepResult } from './calc';

export const POKEMON_BY_KEY = new Map(POKEMON.map((p) => [p.key, p]));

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
}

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

/** 個体を育成リストに入れる。同じ系統の手持ちアメを引き継ぎ、入れたものを選んだ状態にする */
export function sendIvToTraining(d: AppData, iv: IvEntry): AppData {
  const made = entryFromIv(iv);
  const same = d.entries.find((t) => candyFamily(t.pokemon) === candyFamily(made.pokemon));
  const entry = same ? { ...made, ownCandy: same.ownCandy } : made;
  const rest = d.entries.map((t) => ({ ...t, collapsed: true }));
  return { ...d, entries: d.settings.addToTop ? [entry, ...rest] : [...rest, entry] };
}
