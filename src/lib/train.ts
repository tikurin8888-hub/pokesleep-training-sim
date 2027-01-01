// 「育成した」: ゲームで育てた結果を、Lv・進化と、アメ・かけらの在庫にまとめて反映する
import { syncEntriesFromIv, type AppData, type Entry } from '../model';
import { defaultEvolutionTarget } from '../data/evolution';
import { MAX_LEVEL, SIZES, expBetween, type CandyCounts } from './calc';
import { POKEMON_BY_KEY, candyFamily, compute, type Row } from './compute';
import { maxSkillLevel } from './expect';

export interface Trained {
  /** 上げた後のLv */
  lv: number;
  /** 進化もさせた */
  evolved: boolean;
  /** アメとかけらを使った（睡眠だけで上がったときは false） */
  usedCandy: boolean;
}

const evolveTarget = (e: Entry) => {
  const p = POKEMON_BY_KEY.get(e.pokemon);
  return e.evolve && p ? e.evolveTo ?? defaultEvolutionTarget(p) : null;
};

/** その1匹だけを lv まで育てたときに使うアメとかけら。在庫は優先順位に関係なく全部使える前提 */
export function trainCost(d: AppData, id: string, t: Pick<Trained, 'lv' | 'evolved'>): Row | null {
  const e = d.entries.find((x) => x.id === id);
  if (!e) return null;
  const row = compute({ ...d, entries: [{ ...e, enabled: true, targetLv: t.lv, evolve: !!e.evolve && t.evolved }] }).rows[0];
  return row.candy.valid ? row : null;
}
export const shortOf = (r: Row) => r.alloc?.shortageAfter ?? r.candy.shortage;

/** 最初に出しておくLv: 在庫で届く一番高いLv。1つも上げられなければ目標Lv */
export function reachableLv(d: AppData, e: Entry): number {
  for (let lv = e.targetLv; lv > e.currentLv; lv--) {
    const r = trainCost(d, e.id, { lv, evolved: lv === e.targetLv });
    if (r && shortOf(r) === 0) return lv;
  }
  return e.targetLv;
}

const minus = (a: CandyCounts, b: CandyCounts): CandyCounts => {
  const out = { ...a };
  for (const s of SIZES) out[s] = Math.max(0, a[s] - b[s]);
  return out;
};

/** 「育成した」で、アメブの使った数に足すか（上限を入れているときだけ） */
export const countsAsBoost = (d: AppData, e: Entry) => e.method === 'boost' && d.settings.boostLimit != null;

/** 結果を反映したデータ。目標まで終わった子は育成リストから外す（ボックスには残る） */
export function applyTraining(d: AppData, id: string, t: Trained): AppData {
  const e = d.entries.find((x) => x.id === id);
  const cost = trainCost(d, id, t);
  if (!e || !cost) return d;
  const to = t.evolved ? evolveTarget(e) : null;
  const p = POKEMON_BY_KEY.get(to ?? e.pokemon)!;

  // ---- 在庫
  let { inventory, settings } = d;
  let ownCandy = e.ownCandy;
  if (t.usedCandy) {
    const a = cost.alloc;
    // 万能アメなどの余りは、そのポケモンのアメとして残る
    ownCandy = Math.max(0, e.ownCandy - (cost.candy.ownUsed ?? 0)) + (a?.waste ?? 0);
    settings = { ...settings, ownedShards: Math.max(0, settings.ownedShards - cost.candy.shards) };
    if (countsAsBoost(d, e)) settings.boostUsed = (settings.boostUsed ?? 0) + cost.candy.levelCandy;
    if (a) {
      const type = cost.pokemon!.type;
      const stock = inventory.type[type];
      inventory = {
        universal: minus(inventory.universal, a.universal),
        type: stock ? { ...inventory.type, [type]: minus(stock, a.type) } : inventory.type,
      };
    }
  }

  // ---- 育成リスト
  // 次Lvまでの残りEXP: 上げたら、アメの余りのEXPだけ進んでいる。上げていなければそのまま
  const up = t.lv > e.currentLv;
  const over = t.usedCandy ? cost.candy.expOver : 0;
  const expToNext = !up ? e.expToNext : over > 0 && t.lv < MAX_LEVEL ? Math.max(1, expBetween(t.lv, t.lv + 1, p.exp) - over) : null;
  const next: Entry = {
    ...e,
    pokemon: p.key,
    currentLv: t.lv,
    targetLv: Math.max(e.targetLv, t.lv),
    expToNext,
    ...(to ? { evolve: false, evolveTo: null, evolveCandy: null } : {}),
  };
  const finished = next.currentLv >= next.targetLv && !next.evolve;
  const fam = candyFamily(e.pokemon);
  let entries: Entry[] = d.entries
    .filter((x) => x.id !== id || !finished)
    .map((x) => ({ ...(x.id === id ? next : x), collapsed: true, ...(candyFamily(x.pokemon) === fam ? { ownCandy } : {}) }));

  // ---- ボックスの個体
  let { ivEntries } = d;
  const iv = e.fromIv && ivEntries.find((x) => x.id === e.fromIv);
  if (iv) {
    const changed = {
      ...iv,
      pokemon: p.key,
      currentLv: next.currentLv,
      targetLv: next.targetLv,
      // 進化1回ごとに、メインスキルLvが1上がる
      ...(to ? { evolveTo: null, skillLevel: Math.min(maxSkillLevel(p.key), iv.skillLevel + cost.evo.length) } : {}),
    };
    ivEntries = ivEntries.map((x) => (x.id === iv.id ? changed : x));
    // 複製などで同じ個体につながっている、ほかの行にも反映する
    const others = new Map(syncEntriesFromIv(entries.filter((x) => x.id !== id), changed, iv).map((x) => [x.id, x]));
    entries = entries.map((x) => others.get(x.id) ?? x);
  }
  return { ...d, entries, ivEntries, inventory, settings };
}
