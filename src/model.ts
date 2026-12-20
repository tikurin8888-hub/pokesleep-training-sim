import type { PokemonType } from './data/types';

export type Nature = 'up' | 'none' | 'down';
/** 通常アメ / ミニアメブースト / アメブースト */
export type Method = 'normal' | 'mini' | 'boost';

export interface Entry {
  id: string;
  /** PokemonData.key */
  pokemon: string;
  currentLv: number;
  targetLv: number;
  /** 次のレベルまでの残りEXP（ゲーム画面の表示値）。空なら「ちょうど今のLvになったところ」とみなす */
  expToNext: number | null;
  nature: Nature;
  ownCandy: number;
  method: Method;
  enabled: boolean;
  memo: string;
  /** 進化させる（進化に必要なアメも加算） */
  evolve?: boolean;
  /** 進化先（PokemonData.key）。null なら既定（最終進化） */
  evolveTo?: string | null;
  /** 進化アメの手入力（null なら自動） */
  evolveCandy?: number | null;
  /** 一覧で折りたたみ表示にする */
  collapsed?: boolean;
}

export interface Inventory {
  universal: { S: number; M: number; L: number };
  type: Partial<Record<PokemonType, { S: number; M: number; L: number }>>;
}

export interface Settings {
  useUniversal: boolean;
  useTypeCandy: boolean;
  ownedShards: number;
  /** 睡眠EXPボーナス持ちの数（0〜5） */
  sleepExpBonus: number;
  /** 通常睡眠の計算で、せいちょうのおこうをGSDの3日間だけ使う */
  incenseOnGsd: boolean;
  /** おひるね島で使うチケット枚数（1枚=7日間EXP4倍） */
  napTickets: number;
}

export interface AppData {
  version: 1;
  entries: Entry[];
  inventory: Inventory;
  settings: Settings;
  updatedAt: number;
}

export const defaultSettings = (): Settings => ({
  useUniversal: false,
  useTypeCandy: false,
  ownedShards: 0,
  sleepExpBonus: 0,
  incenseOnGsd: false,
  napTickets: 1,
});

export const emptyData = (): AppData => ({
  version: 1,
  entries: [],
  inventory: { universal: { S: 0, M: 0, L: 0 }, type: {} },
  settings: defaultSettings(),
  updatedAt: 0,
});

export const newEntry = (pokemon: string): Entry => ({
  id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
  pokemon,
  currentLv: 10,
  targetLv: 30,
  expToNext: null,
  nature: 'none',
  ownCandy: 0,
  method: 'normal',
  enabled: true,
  memo: '',
});
