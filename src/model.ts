import type { PokemonType } from './data/types';
import { MAX_LEVEL } from './lib/calc';
import type { BonusEffects, TargetPokemon } from './vendor/nitoyon/data/events';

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
  /** 個体期待値タブから取り込んだときの個体ID */
  fromIv?: string;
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
  /** 新しく追加したポケモンをリストの一番上（優先順位1位）に入れる */
  addToTop?: boolean;
  /** 今回のアメブで使えるアメの上限（2日間なら2日分の合計）。未設定なら残りを出さない */
  boostLimit?: number | null;
  /** 今回のアメブで、もう使ったアメ */
  boostUsed?: number;
}

/** 個体の「登録時の内容」として残す項目 */
export interface IvSnapshot {
  pokemon: string;
  currentLv: number;
  targetLv: number;
  skillLevel: number;
  nature: string;
  subSkills: (string | null)[];
  ingredient: string;
  ribbon?: number;
  evolveTo?: string | null;
}
export const ivSnapshot = (e: IvEntry): IvSnapshot => ({
  pokemon: e.pokemon, currentLv: e.currentLv, targetLv: e.targetLv, skillLevel: e.skillLevel, nature: e.nature,
  subSkills: [...e.subSkills], ingredient: e.ingredient, ribbon: e.ribbon ?? 0, evolveTo: e.evolveTo ?? null,
});
export const sameSnapshot = (a: IvSnapshot, b: IvSnapshot) => JSON.stringify(a) === JSON.stringify(b);

/** 個体期待値タブの1匹 */
export interface IvEntry {
  id: string;
  /** PokemonData.key（英名） */
  pokemon: string;
  currentLv: number;
  targetLv: number;
  /** 性格（英名 例: 'Serious'） */
  nature: string;
  /** サブスキル（Lv10/25/50/70/80 の5枠、英名。未設定は null） */
  subSkills: (string | null)[];
  /** 現在Lvでのメインスキルレベル（ゲーム画面の値） */
  skillLevel: number;
  /** 食材構成（'AAA' 〜 'ABC'） */
  ingredient: string;
  memo: string;
  collapsed?: boolean;
  /** おやすみリボン（一緒に眠った時間 0:200h未満 1:200〜500h 2:500〜1000h 3:1000〜2000h 4:2000h以上） */
  ribbon?: number;
  /** 目標Lvで、スキルLvをたねで最大まで上げた姿として計算する。判定を見比べるときだけ付け、保存はしない */
  skillMax?: boolean;
  /** 比較リストに表示しない */
  hidden?: boolean;
  /** 厳選中（捕まえたばかりで、まだボックスに登録していない） */
  candidate?: boolean;
  /** スクショ読み取りで確認が必要な点（確認したら消す） */
  check?: string[];
  /** スクショから読めた内容。種族を選び直したときに、候補と食材構成・スキルLvの再計算に使う（確認したら消す） */
  shot?: { candidates: string[]; ingredients: string[]; counts: number[]; skillLevel: number; summary?: string };
  /** 登録した時点の内容（「登録時に戻す」用）。未登録なら undefined */
  base?: IvSnapshot;
  /** 目標Lvで進化後の姿として計算する（PokemonData.key）。未設定ならそのまま */
  evolveTo?: string | null;
}

/** イベントのバフ。target が空なら全員が対象 */
export interface WeekEvent { target: Partial<TargetPokemon>; effects: Partial<BonusEffects> }

/** 個体期待値タブの共通設定 */
export interface ExpectSettings {
  /** フィールド番号（0:ワカクサ本島 … 8:シアンの砂浜EX） */
  fieldIndex: number;
  /** フィールドボーナス(%) */
  fieldBonus: number;
  /** ワカクサ本島で選ぶ好きなきのみ（3つ。EXは1つ目がメインきのみ） */
  favoriteType: PokemonType[];
  /** EX フィールドの効果 */
  expertEffect: 'berry' | 'ing' | 'skill';
  /** 睡眠時間（時間、最大8.5） */
  sleepHours: number;
  /** 起きている間にタップする間隔（分）。0 はタップしない */
  tapMinutes: number;
  /** 他メンバーのおてつだいボーナス数（0〜4） */
  helpBonusCount: number;
  /** 食材を料理に使う前提で換算する */
  useRecipe: boolean;
  /** レシピLv（平均） */
  recipeLevel: number;
  /** レシピボーナス(%) */
  recipeBonus: number;
  /** 食材のうち料理に使う割合(%) */
  recipeUsage: number;
  /** チームのげんきオール等で回復する回数（1日） */
  e4eCount: number;
  /** 1回あたりの回復量 */
  e4eEnergy: number;
  /** いいキャンプチケットを使っている（おてつだいの速さと最大所持数が1.2倍）。1匹の画面で試すときだけ付け、保存はしない */
  campTicket?: boolean;
  /** イベントのバフ。編成の計算をするときだけ付け、保存はしない */
  event?: WeekEvent;
  /** 並べ替え */
  sortBy: 'none' | 'total' | 'berry' | 'ing' | 'skill';
  /** 並べ替えに使うレベル */
  sortLevel: 'current' | 'target';
}

export const defaultExpectSettings = (): ExpectSettings => ({
  fieldIndex: 0,
  fieldBonus: 0,
  favoriteType: ['normal', 'fire', 'water'],
  expertEffect: 'berry',
  sleepHours: 8.5,
  tapMinutes: 180,
  helpBonusCount: 0,
  useRecipe: false,
  recipeLevel: 30,
  recipeBonus: 25,
  recipeUsage: 80,
  e4eCount: 0,
  e4eEnergy: 18,
  sortBy: 'total',
  sortLevel: 'target',
});

/** 判定の合格ライン（食数、または1日3食に対する%） */
export interface PassLine { value: number; unit: 'meal' | 'pct' }

/** 判定の設定 */
export interface SelectSettings {
  /** 食材ごとの「一番使う料理」（recipes.ts の key）。未設定ならその食材を一番多く使う料理 */
  dishes: Record<string, string>;
  /** 食材ごとの合格ライン。未設定なら defaultLine */
  lines: Record<string, PassLine>;
  defaultLine: PassLine;
  /** 1割以上良い子が、この匹数に1匹より会いやすければ「続行」 */
  goWithin: number;
  /** 1割以上良い子が、この匹数に1匹より珍しければ「終了」 */
  stopBeyond: number;
  /** スキル得意のスキル回数だけは、goWithin の代わりにこちらで「続行」を決める */
  goWithinSkill: number;
  /** 仲間にしにくいポケモン（フレンドポイント16以上・30以上）の stopBeyond */
  stopFp16: number;
  stopFp30: number;
  /** 総合力が上位この%以内なら「続行」にせず「妥協」にする */
  topPct: number;
  sortBy: 'grade' | 'box';
  /** 厳選で、捕まえた個体どうしを比べるLv */
  rankLv: number;
  /** 厳選で、全員のスキルLvを最大まで上げた姿で比べる */
  rankSkillMax?: boolean;
  /** 厳選で、きのみを全員好物（true）か、全員好物でない（false）としてそろえる。なければ「設定」のフィールドのまま */
  rankFav?: boolean;
  /** 厳選で、食材得意を食材ごとに分けず、同じ系統の全員で1つの順位にする */
  rankMixed?: boolean;
  /** 採用優先の合格ライン（%）。なければ70 */
  adoptPct?: number;
}

export const defaultSelectSettings = (): SelectSettings => ({
  dishes: {},
  lines: {},
  defaultLine: { value: 80, unit: 'pct' },
  goWithin: 30,
  stopBeyond: 150,
  goWithinSkill: 10,
  stopFp16: 100,
  stopFp30: 40,
  topPct: 10,
  sortBy: 'grade',
  rankLv: 60,
});

/** 料理タブ: 作りたい料理と手持ち食材から、集める5匹を探す */
export interface CookPlan {
  /** 作りたい料理（recipes.ts の key）と食数 */
  dishes: { key: string; meals: number }[];
  /** 手持ちの食材 */
  stock: Record<string, number>;
  /** バッグに入る食材の上限。null なら考えない */
  bagLimit: number | null;
  /** 途中で入れ替えて、6匹以上で集めてもよい */
  rotate: boolean;
  /** 必ず入れる個体・使わない個体（IvEntry.id） */
  fixed: string[];
  excluded: string[];
  /** 今のLvで計算するか、目標Lv（進化後）で計算するか */
  level: 'current' | 'target';
  /**
   * 来週の備蓄。dishes は作りたい料理（recipes.ts の key）、split は料理ごとの食数。
   * meals は食数を全部の料理で共通にしていたころの値で、split にない料理にだけ使う
   */
  prep: { dishes: string[]; meals: number | null; split: Record<string, number> };
  /** 今の鍋の容量と、鍋拡張（料理パワーアップ）1回で増える数。null なら未入力 */
  pot: number | null;
  potUp: number | null;
  /** いいキャンプチケットを使う（鍋1.5倍）。イベントの鍋容量の倍率（なければ1） */
  potTicket: boolean;
  potEvent: number;
}

export const defaultCookPlan = (): CookPlan => ({ dishes: [], stock: {}, bagLimit: null, rotate: true, fixed: [], excluded: [], level: 'current', prep: { dishes: [], meals: null, split: {} }, pot: null, potUp: null, potTicket: false, potEvent: 1 });

/** 入れ替え比較: 残り4匹を同じにして、2匹のどちらを入れるとチームが強いかを比べる */
export interface SwapPlan {
  /** 今使っている子と、代わりに入れたい子（IvEntry.id） */
  now: string | null;
  next: string | null;
  /** いっしょに使う子（4匹まで） */
  mates: string[];
  /** 代わりに入れたい子のほかを、今のLvで計算するか、目標Lv（進化後）で計算するか */
  level: 'current' | 'target';
}

export const defaultSwapPlan = (): SwapPlan => ({ now: null, next: null, mates: [], level: 'current' });

/** 編成で使うイベントのバフの選び方。mode 以外は「自分で選ぶ」のときの値 */
export interface EventPlan {
  /** auto: 開催中のイベントを使う */
  mode: 'auto' | 'manual' | 'off';
  /** 'all'、とくい（'Skills' など）、またはタイプ */
  target: string;
  skillTrigger: number;
  skillLevel: number;
  ingredient: number;
  berry: number;
  dish: number;
}

export const defaultEventPlan = (): EventPlan => ({ mode: 'auto', target: 'all', skillTrigger: 1.25, skillLevel: 0, ingredient: 0, berry: 0, dish: 1 });

/** 今週のおすすめ編成: 好きなきのみに合わせて、1日のエナジーが高い5匹を探す */
export interface BestPlan {
  /** 作る料理（CookPlan.dishes）の1日3食分の食材がそろうことを、エナジーより優先する */
  cook: boolean;
  /** 必ず入れる個体・使わない個体（IvEntry.id） */
  fixed: string[];
  excluded: string[];
  /** 今のLvで計算するか、目標Lv（進化後）で計算するか */
  level: 'current' | 'target';
  /** イベントのバフ。入れ替え比較でも使う */
  event: EventPlan;
}

export const defaultBestPlan = (): BestPlan => ({ cook: true, fixed: [], excluded: [], level: 'current', event: defaultEventPlan() });

export const newIvEntry = (pokemon: string, from?: Partial<IvEntry>): IvEntry => ({
  id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
  pokemon,
  currentLv: 10,
  targetLv: 30,
  nature: 'Serious',
  subSkills: [null, null, null, null, null],
  skillLevel: 1,
  ingredient: 'AAA',
  memo: '',
  ...from,
});

export interface AppData {
  version: 1;
  entries: Entry[];
  /** 個体期待値タブの個体リスト */
  ivEntries: IvEntry[];
  expect: ExpectSettings;
  select: SelectSettings;
  cook: CookPlan;
  swap: SwapPlan;
  best: BestPlan;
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
  ivEntries: [],
  expect: defaultExpectSettings(),
  select: defaultSelectSettings(),
  cook: defaultCookPlan(),
  swap: defaultSwapPlan(),
  best: defaultBestPlan(),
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

/** id の1匹だけを開いた状態にする。変わらない個体は同じオブジェクトのまま（描き直しを減らすため） */
export const openOnly = <T extends { id: string; collapsed?: boolean }>(list: T[], id: string | null): T[] =>
  list.map((e) => (e.collapsed === (e.id !== id) ? e : { ...e, collapsed: e.id !== id }));

/** ボックスに登録済みの個体（厳選中のものを除く） */
export const boxOf = (ivs: IvEntry[]) => ivs.filter((e) => !e.candidate);

/** 厳選中の個体をボックスに登録する。今の内容を「登録時の内容」として残す */
export const registerIv = (e: IvEntry): IvEntry => {
  const { candidate: _, ...rest } = e;
  return { ...rest, base: ivSnapshot(e) };
};

/** 性格（英名）→ EXP補正（せいかくのEXP獲得量↑↓） */
const EXP_UP = ['Timid', 'Hasty', 'Jolly', 'Naive'];
const EXP_DOWN = ['Relaxed', 'Brave', 'Sassy', 'Quiet'];
export const expNatureOf = (nature: string): Nature => (EXP_UP.includes(nature) ? 'up' : EXP_DOWN.includes(nature) ? 'down' : 'none');

/** 育成リストでの目標Lv。今のLvより上にするが、上限は超えない */
const aimLv = (target: number, current: number) => Math.min(MAX_LEVEL, Math.max(target, current + 1));

/** 個体期待値の個体 → 育成リストの1匹 */
export const entryFromIv = (iv: IvEntry): Entry => ({
  ...newEntry(iv.pokemon),
  currentLv: iv.currentLv,
  targetLv: aimLv(iv.targetLv, iv.currentLv),
  nature: expNatureOf(iv.nature),
  memo: iv.memo,
  ...(iv.evolveTo ? { evolve: true, evolveTo: iv.evolveTo } : {}),
  fromIv: iv.id,
});

/**
 * 個体期待値の個体を直したとき、そこから取り込んだ育成リストの1匹（Entry.fromIv）にも反映する。
 * 対象: ポケモン・現在Lv・目標Lv・性格のEXP補正・進化先。
 * before は直す前の個体。目標Lvと進化は育成リストの側でも変えられるので、個体で変えていなければ育成リストの値を残す。
 */
export function syncEntriesFromIv(entries: Entry[], iv: IvEntry, before: IvEntry): Entry[] {
  const evolve = iv.pokemon !== before.pokemon || (iv.evolveTo ?? null) !== (before.evolveTo ?? null);
  return entries.map((e) => {
    if (e.fromIv !== iv.id) return e;
    const lvChanged = e.currentLv !== iv.currentLv;
    return {
      ...e,
      pokemon: iv.pokemon,
      currentLv: iv.currentLv,
      targetLv: aimLv(iv.targetLv !== before.targetLv ? iv.targetLv : e.targetLv, iv.currentLv),
      // Lvが変わったら「次Lvまで残りEXP」は前のLvの値なので空に戻す
      expToNext: lvChanged ? null : e.expToNext,
      nature: expNatureOf(iv.nature),
      ...(evolve ? { evolve: !!iv.evolveTo, evolveTo: iv.evolveTo ?? null, evolveCandy: null } : {}),
    };
  });
}

/** 育成リストで現在Lv・目標Lv・ポケモンを直したとき、元の個体にも反映する */
export function syncIvFromEntry(ivs: IvEntry[], e: Entry): IvEntry[] {
  if (!e.fromIv) return ivs;
  return ivs.map((iv) => (iv.id !== e.fromIv ? iv : {
    ...iv,
    pokemon: e.pokemon,
    currentLv: e.currentLv,
    targetLv: Math.max(e.targetLv, e.currentLv),
    ...(e.pokemon !== iv.pokemon ? { evolveTo: null } : {}),
  }));
}

/** データを変えて、「元に戻す」付きのお知らせを出す */
export type Act = (fn: (d: AppData) => AppData, text: string) => void;
