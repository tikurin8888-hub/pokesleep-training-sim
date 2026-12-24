// スクショ（ポケモンの個体詳細画面）を Gemini（Firebase AI Logic）で読み取り、個体データにする
import { newIvEntry, type IvEntry } from '../model';
import { POKEMON } from '../data/pokemon';
import { INGREDIENT_JA, INGREDIENT_LOOK, NATURE_JA, SKILL_JA, SUBSKILL_JA } from '../data/expectLabels';
import { buildIv, defaultSkillLevel, maxSkillLevel, pokemonInfo } from './expect';
import { MAX_LEVEL } from './calc';
import { normName as norm } from './search';

/** Gemini が返す読み取り結果 */
export interface ScreenshotRead {
  speciesName: string;
  nickname: string;
  level: number;
  mainSkill: string;
  skillLevel: number;
  nature: string;
  subSkills: string[];
  ingredients: string[];
  /** 食材アイコン右下の個数（x2 など。Lv1/30/60の順、読めなければ0） */
  ingredientCounts?: number[];
  /** おてつだい時間（例: 38分16秒） */
  helpTime?: string;
  confidence: string;
}

/** 手持ちの食材の画面を読み取った結果 */
export interface StockRead {
  items: { name: string; count: number }[];
  /** 画面に出ている手持ちの合計（なければ0） */
  total: number;
  /** バッグの上限（なければ0） */
  limit: number;
  confidence: string;
}

/** 手持ち食材の入力の上限 */
export const MAX_STOCK = 9999;

/** 試すモデル（上から順に。見つからない・上限のときは次へ） */
const MODELS = ['gemini-flash-latest', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-lite-latest'];

const byJa = (table: Record<string, string>, ja: string) => {
  const n = norm(ja);
  if (!n) return null;
  const hit = Object.entries(table).find(([, v]) => norm(v) === n);
  return hit ? hit[0] : null;
};

/** 種族名（日本語）→ PokemonData.key。スキル・食材が合う候補を優先 */
export function matchSpecies(name: string, skillJa?: string, ingredientsJa?: string[]): string | null {
  const n = norm(name);
  if (!n) return null;
  let cands = POKEMON.filter((p) => norm(p.name) === n);
  if (cands.length === 0) cands = POKEMON.filter((p) => norm(p.name).startsWith(n) || n.startsWith(norm(p.name).replace(/\(.*/, '')));
  if (cands.length <= 1) return cands[0]?.key ?? null;
  const score = (key: string) => {
    const info = pokemonInfo(key);
    if (!info) return 0;
    let sc = 0;
    if (skillJa && norm(SKILL_JA[info.skill] ?? '') === norm(skillJa)) sc += 2;
    const ings = [info.ing1?.name, info.ing2?.name, info.ing3?.name].filter(Boolean).map((x) => norm(INGREDIENT_JA[x!] ?? ''));
    for (const i of ingredientsJa ?? []) if (ings.includes(norm(i))) sc += 1;
    if (norm(POKEMON.find((p) => p.key === key)?.name ?? '') === n) sc += 1;
    return sc;
  };
  return [...cands].sort((a, b) => score(b.key) - score(a.key))[0].key;
}

/** 「38分16秒ごと」→ 2296。読めなければ 0 */
export function parseHelpSeconds(text: string | undefined): number {
  const m = (text ?? '').normalize('NFKC').match(/(?:(\d+)\s*時間)?\s*(\d+)\s*分\s*(?:(\d+)\s*秒)?/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0) : 0;
}

/** 1文字の違い・抜けを1と数えた、名前の違いの大きさ */
function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** 読み取った内容でその種族のおてつだい時間を計算し、画面の値と合うか（リボンの段階は不明なので全部試す） */
function helpTimeHit(key: string, r: ScreenshotRead, seconds: number): boolean {
  if (!seconds || r.level < 1) return false;
  const nature = byJa(NATURE_JA, r.nature) ?? 'Serious';
  const subSkills = [0, 1, 2, 3, 4].map((i) => byJa(SUBSKILL_JA, r.subSkills[i] ?? ''));
  return [0, 1, 2, 3, 4].some((ribbon) => {
    const iv = buildIv(newIvEntry(key, { currentLv: Math.min(MAX_LEVEL, r.level), nature, subSkills, ribbon }));
    const t = iv.frequencyWithHelpingBonus(iv.hasHelpingBonusInActiveSubSkills ? 1 : 0);
    return t > 0 && Math.abs(t - seconds) <= 2;
  });
}

/**
 * 画面の内容（メインスキル・食材と個数・おてつだい時間・名前）が、各種族とどれだけ合うかを点数にして高い順に返す。
 * おてつだい時間は種族ごとの差が大きいので重くする
 */
export function rankSpecies(r: ScreenshotRead): { key: string; score: number }[] {
  const skill = norm(r.mainSkill);
  const named = matchSpecies(r.speciesName, r.mainSkill, r.ingredients);
  const names = [norm(r.speciesName), norm(r.nickname)].filter((x) => x.length >= 4);
  const seconds = parseHelpSeconds(r.helpTime);
  const scored = POKEMON.flatMap((p) => {
    const info = pokemonInfo(p.key);
    if (!info || !info.frequency) return [];
    let score = 0;
    if (skill && norm(SKILL_JA[info.skill] ?? '') === skill) score += 3;
    const slots = [
      [[info.ing1.name, info.ing1.c1]],
      [[info.ing1.name, info.ing1.c2], [info.ing2.name, info.ing2.c2]],
      [[info.ing1.name, info.ing1.c3], [info.ing2.name, info.ing2.c3], ...(info.ing3 ? [[info.ing3.name, info.ing3.c3]] : [])],
    ];
    slots.forEach((options, i) => {
      const ja = norm(r.ingredients[i] ?? '');
      const count = Number(r.ingredientCounts?.[i]) || 0;
      score += Math.max(...options.map(([name, c]) => (ja && norm(INGREDIENT_JA[name] ?? '') === ja ? 2 : 0) + (count > 0 && c === count ? 1 : 0)));
    });
    if (helpTimeHit(p.key, r, seconds)) score += 6;
    if (p.key === named) score += 3;
    else if (names.some((x) => editDistance(x, norm(p.name)) <= 2)) score += 2;
    return [{ key: p.key, score, evoLeft: p.evoLeft }];
  });
  return scored.sort((a, b) => b.score - a.score || a.evoLeft - b.evoLeft).map(({ key, score }) => ({ key, score }));
}

/** 食材名（Lv1/30/60の順）→ 'AAB' などの食材構成 */
export function matchIngredientType(key: string, ingredientsJa: string[], counts: number[] = []): string | null {
  const info = pokemonInfo(key);
  if (!info) return null;
  const letter = (ja: string) => {
    const n = norm(ja);
    if (!n) return null;
    if (info.ing1 && norm(INGREDIENT_JA[info.ing1.name] ?? '') === n) return 'A';
    if (info.ing2 && norm(INGREDIENT_JA[info.ing2.name] ?? '') === n) return 'B';
    if (info.ing3 && norm(INGREDIENT_JA[info.ing3.name] ?? '') === n) return 'C';
    return null;
  };
  const l = [0, 1, 2].map((i) => letter(ingredientsJa[i] ?? ''));
  // 名前が読めない枠は、個数から候補が1つに決まれば採用（例: Lv30枠で x4 → c2 が4の食材）
  const byCount = (slot: 1 | 2, n: number) => {
    if (!n) return null;
    const field = slot === 1 ? 'c2' : 'c3';
    const cands = (slot === 1 ? (['A', 'B'] as const) : (['A', 'B', 'C'] as const)).filter((x) => {
      const ing = x === 'A' ? info.ing1 : x === 'B' ? info.ing2 : info.ing3;
      return (ing as Record<string, unknown> | undefined)?.[field] === n;
    });
    return cands.length === 1 ? cands[0] : null;
  };
  if (!l[1]) l[1] = byCount(1, Number(counts[1]) || 0);
  if (!l[2]) l[2] = byCount(2, Number(counts[2]) || 0);
  const s1 = 'A';
  const s2 = l[1] === 'A' || l[1] === 'B' ? l[1] : null;
  const s3 = l[2] === 'A' || l[2] === 'B' || l[2] === 'C' ? l[2] : null;
  if (!s2 && !s3) return null;
  return s1 + (s2 ?? 'A') + (s3 ?? 'A');
}

export interface StockMerge {
  /** 読み取れた食材と個数 */
  counts: Record<string, number>;
  /** 画面の合計と一致した。写っていない食材は持っていないと分かる */
  complete: boolean;
  /** バッグの上限。読めなければ null */
  limit: number | null;
  warnings: string[];
}

/** 食材画面の読み取り結果（スクロールして撮った複数枚でもよい）を、食材ごとの個数にまとめる */
export function mergeStock(reads: StockRead[]): StockMerge {
  const counts: Record<string, number> = {};
  const unclear = new Set<string>();
  const warnings: string[] = [];
  for (const r of reads) {
    for (const { name, count } of r.items) {
      const key = byJa(INGREDIENT_JA, name);
      const n = Math.max(0, Math.min(MAX_STOCK, Math.round(count)));
      if (!key) { warnings.push(`「${name || '?'}」${n}個は、どの食材か分かりませんでした`); continue; }
      // 重なって写った同じ食材は数が同じはず。違うときは読み違いの疑い
      if (key in counts && counts[key] !== n) unclear.add(key);
      counts[key] = n;
    }
  }
  if (unclear.size > 0) warnings.push(`${[...unclear].map((k) => INGREDIENT_JA[k]).join('・')}は、違う数が2回読めました。個数を確認してください`);
  if (reads.some((r) => r.confidence === 'low')) warnings.push('画像が読み取りにくかったため、個数を確認してください');
  const total = Math.max(0, ...reads.map((r) => r.total));
  const sum = Object.values(counts).reduce((a, x) => a + x, 0);
  if (total > 0 && sum !== total) warnings.push(`画面の合計は${total}個、読み取れたのは${sum}個です。写っていない食材か、読み違いがあるかもしれません`);
  const limit = Math.max(0, ...reads.map((r) => r.limit));
  return { counts, complete: total > 0 && sum === total && warnings.length === 0, limit: limit > 0 && limit >= total ? limit : null, warnings };
}

/** 候補として扱う最低点と、名前より数値を優先する点差 */
const MIN_SCORE = 5;
const OVERRULE_MARGIN = 3;

/** 読み取り結果 → 個体データ（と確認が必要な点） */
export function toIvEntry(r: ScreenshotRead): { entry: Partial<IvEntry> & { pokemon: string }; warnings: string[] } {
  const warnings: string[] = [];
  const named = matchSpecies(r.speciesName, r.mainSkill, r.ingredients);
  const ranked = rankSpecies(r);
  const best = ranked[0]?.score >= MIN_SCORE ? ranked[0] : undefined;
  const namedScore = ranked.find((x) => x.key === named)?.score ?? 0;
  // 名前から分かった種族でも、画面の数値が別の種族のほうにはっきり合うなら、そちらを選ぶ（ニックネームに引きずられた読み違い対策）
  const overruled = !!named && !!best && best.key !== named && best.score - namedScore >= OVERRULE_MARGIN;
  const key = named && !overruled ? named : best?.key ?? null;
  const pokemon = key ?? POKEMON[0].key;
  const candidates = named && !overruled ? [] : [...new Set([...ranked.slice(0, 5).filter((x) => x.score >= MIN_SCORE).map((x) => x.key), ...(named ? [named] : [])])];
  const ja = POKEMON.find((p) => p.key === pokemon)?.name;
  if (!key) warnings.push(`ポケモン「${r.speciesName || '?'}」が特定できませんでした。名前で検索して選んでください`);
  else if (!named || overruled) warnings.push(`スキル・食材・おてつだい時間などから「${ja}」と判断しました（AIが読んだ種族名は「${r.speciesName || 'なし'}」）`);
  const level = Math.max(1, Math.min(MAX_LEVEL, Math.round(r.level) || 1));
  const nature = byJa(NATURE_JA, r.nature);
  if (!nature) warnings.push(`性格「${r.nature || '?'}」が読み取れませんでした`);
  const subSkills: (string | null)[] = [0, 1, 2, 3, 4].map((i) => {
    const ja = r.subSkills[i] ?? '';
    if (!ja.trim()) return null;
    const k = byJa(SUBSKILL_JA, ja);
    if (!k) warnings.push(`サブスキル「${ja}」が読み取れませんでした`);
    return k;
  });
  const ingredient = matchIngredientType(pokemon, r.ingredients, r.ingredientCounts);
  if (key && !ingredient) warnings.push('食材構成が読み取れなかったので AAA にしています');
  const maxSkill = maxSkillLevel(pokemon);
  const skillLevel = r.skillLevel >= 1 ? Math.min(maxSkill, Math.round(r.skillLevel)) : defaultSkillLevel(pokemon);
  if (r.confidence === 'low') warnings.push('画像が読み取りにくかったため、内容を確認してください');
  const memo = r.nickname && norm(r.nickname) !== norm(POKEMON.find((p) => p.key === pokemon)?.name ?? '') ? r.nickname : '';
  return {
    entry: {
      pokemon,
      currentLv: level,
      targetLv: Math.max(level, 30),
      nature: nature ?? 'Serious',
      subSkills,
      skillLevel,
      ingredient: ingredient ?? 'AAA',
      memo,
      shot: { candidates, ingredients: r.ingredients, counts: r.ingredientCounts ?? [], skillLevel: r.skillLevel, summary: `名前欄「${r.nickname || '?'}」・種族名「${r.speciesName || '?'}」・${r.mainSkill || 'スキル?'}・食材 ${[0, 1, 2].map((i) => `${r.ingredients[i] || '?'}x${r.ingredientCounts?.[i] || '?'}`).join(' / ')}・おてつだい時間 ${r.helpTime || '?'}` },
    },
    warnings,
  };
}

/** 種族を選び直したとき、読み取った食材・スキルLvをその種族に合わせて付け直す */
export function repickSpecies(e: Pick<IvEntry, 'shot'>, key: string): Partial<IvEntry> {
  const base = { pokemon: key, evolveTo: null };
  if (!e.shot) return { ...base, ingredient: 'AAA' };
  const { ingredients, counts, skillLevel } = e.shot;
  return {
    ...base,
    ingredient: matchIngredientType(key, ingredients, counts) ?? 'AAA',
    skillLevel: skillLevel >= 1 ? Math.min(maxSkillLevel(key), Math.round(skillLevel)) : defaultSkillLevel(key),
  };
}

/** 画像を長辺1600pxまで縮小して base64(JPEG) にする */
async function toJpegBase64(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
}

const PROMPT = () => `これはスマホゲーム「Pokémon Sleep（ポケモンスリープ）」のポケモンの個体詳細画面のスクリーンショットです。次の項目を読み取ってJSONで返してください。
- speciesName: ポケモンの種族名（日本語）。名前欄の文字はプレイヤーが自由に付けたニックネームのことが多く、別のポケモンの名前に似ていても種族名とは限らない。名前欄が下の一覧と完全に一致しない場合は、名前に頼らず画像のポケモンの見た目・きのみ・メインスキル・食材から種族を判断する。どちらの場合も、必ず次の一覧の表記で答え、迷うときは最も近いものを入れて confidence を low にする: ${POKEMON.map((p) => p.name).join('、')}
- nickname: 名前欄に表示されている文字（そのまま）
- level: レベル（数字）
- mainSkill: メインスキル名（例: エナジーチャージS）
- skillLevel: メインスキルのレベル（数字。読めなければ0）
- nature: せいかく（例: いじっぱり）
- subSkills: サブスキル名を解放レベルの低い順（Lv10, 25, 50, 75/70, 100/80 の枠の順）に5つ。未解放（グレー表示や鍵）でも名前が見えていれば入れる。見えない枠は空文字
- ingredients: 食材名を左から順に3つ（Lv1, Lv30, Lv60 の枠）。画面には名前が出ずアイコンだけなので、アイコンの見た目から次の一覧で選ぶ: ${Object.values(INGREDIENT_JA).join('、')}。一部が隠れていても分かれば入れる。分からなければ空文字
- ingredientCounts: 各食材アイコン右下の個数（x2 なら 2）を左から3つ。読めなければ0
- helpTime: 「おてつだい時間」の値（例: 38分16秒）。見えなければ空文字
- confidence: 読み取りの確かさ high / medium / low
該当する画面でなければ speciesName を空文字にしてください。`;

const STOCK_PROMPT = () => `これはスマホゲーム「Pokémon Sleep（ポケモンスリープ）」の「バッグ - 食材」画面のスクリーンショットです。食材が4列に並び、それぞれ アイコン・個数（右下の x110 など）・食材名（アイコンの下。2行に折り返すこともある）が出ています。次の項目を読み取ってJSONで返してください。
- items: 写っている食材の一覧。左上から右へ、上の段から順に、1つも飛ばさず1回ずつ
  - name: 食材名。必ず次の一覧の表記で答える: ${Object.entries(INGREDIENT_JA).map(([k, v]) => `${v}（${INGREDIENT_LOOK[k]}）`).join('、')}。かっこの中はアイコンの見た目の説明で、name には入れない。名前の文字が隠れているときは見た目から選ぶ
  - count: その食材の個数（x110 なら 110）。すぐ上のアイコンの右下にある数を使い、となりの食材の数と取り違えない
- total: 見出しの横にある「790/800」のような表示の、左の数（持っている合計）。見えなければ0
- limit: 同じ表示の、右の数（バッグの上限）。見えなければ0
- confidence: 読み取りの確かさ high / medium / low
端で切れて数が読めない食材は入れないでください。料理の画面などで「使う数/持っている数」と2つ並ぶときは、持っている数を count にしてください。食材の画面でなければ items を空にしてください。`;

const STOCK_SHOT: ShotKind = {
  prompt: STOCK_PROMPT,
  schema: (S) => S.object({
    properties: {
      items: S.array({ items: S.object({ properties: { name: S.string(), count: S.integer() } }) }),
      total: S.integer(),
      limit: S.integer(),
      confidence: S.enumString({ enum: ['high', 'medium', 'low'] }),
    },
  }),
};

let appCheckInstance: import('firebase/app-check').AppCheck | null = null;
type AiModule = typeof import('firebase/ai');
/** 読み取る画面の種類ごとの、指示文と返してもらう形 */
interface ShotKind { prompt: () => string; schema: (S: AiModule['Schema']) => import('firebase/ai').ObjectSchema }
const modelCache = new Map<ShotKind, { name: string; model: import('firebase/ai').GenerativeModel }[]>();

const POKEMON_SHOT: ShotKind = {
  prompt: PROMPT,
  schema: (S) => S.object({
    properties: {
      speciesName: S.string(),
      nickname: S.string(),
      level: S.integer(),
      mainSkill: S.string(),
      skillLevel: S.integer(),
      nature: S.string(),
      subSkills: S.array({ items: S.string() }),
      ingredients: S.array({ items: S.string() }),
      ingredientCounts: S.array({ items: S.integer() }),
      helpTime: S.string(),
      confidence: S.enumString({ enum: ['high', 'medium', 'low'] }),
    },
  }),
};

/** 一定時間で打ち切る */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label}が${Math.round(ms / 1000)}秒たっても終わりませんでした（timeout）`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

type Stage = (text: string) => void;

async function getModels(kind: ShotKind, onStage?: Stage) {
  const cached = modelCache.get(kind);
  if (cached) return cached;
  onStage?.('準備中');
  const [{ firebaseApp }, ai, appCheck, { appCheckSiteKey }] = await Promise.all([
    import('./storage'), import('firebase/ai'), import('firebase/app-check'), import('../firebase-config'),
  ]);
  const app = await firebaseApp();
  if (!appCheckSiteKey) throw new Error('App Check のサイトキーが未設定です');
  // 不正利用対策（App Check / Fraud Defense = reCAPTCHA Enterprise）。AI Logic はこのトークンが無いと断られる
  const check = appCheckInstance ??= appCheck.initializeAppCheck(app, { provider: new appCheck.ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
  // 先にトークンを取り、失敗したら原因が分かるエラーにする
  onStage?.('App Check 確認中');
  try {
    await withTimeout(appCheck.getToken(check), 20000, 'App Check の確認');
  } catch (err) {
    throw new Error('App Check トークン取得に失敗: ' + String((err as Error)?.message ?? err));
  }
  const instance = ai.getAI(app, { backend: new ai.GoogleAIBackend() });
  const schema = kind.schema(ai.Schema);
  const models = MODELS.map((name) => ({
    name,
    model: ai.getGenerativeModel(instance, {
      model: name,
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 },
    }, { timeout: 60000 }),
  }));
  modelCache.set(kind, models);
  return models;
}

/** 1枚を読み取り、JSON にして返す */
async function readShot<T>(kind: ShotKind, file: File, onStage?: Stage): Promise<Partial<T>> {
  onStage?.('画像を縮小中');
  const data = await toJpegBase64(file);
  // 前回うまくいったモデルを先に試す（遅い・使えないモデルで待たされないように）
  const LAST_KEY = 'screenshot-last-model';
  const last = (() => { try { return localStorage.getItem(LAST_KEY); } catch { return null; } })();
  const models = [...(await getModels(kind, onStage))].sort((a, b) => (b.name === last ? 1 : 0) - (a.name === last ? 1 : 0));
  const errors: string[] = [];
  for (const m of models) {
    try {
      onStage?.(`${m.name} で読み取り中`);
      const res = await withTimeout(m.model.generateContent([kind.prompt(), { type: 'inlineData', inlineData: { mimeType: 'image/jpeg', data } }]), 65000, '読み取り');
      const json = JSON.parse(res.response.text()) as Partial<T>;
      try { localStorage.setItem(LAST_KEY, m.name); } catch { /* 保存できなくても読み取りは続ける */ }
      return json;
    } catch (e) {
      const msg = String((e as Error)?.message ?? e)
        .replace(/Error fetching from https:\/\/\S+?\/models\/[^:]+:generateContent:?/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      errors.push(`${m.name}: ${msg.slice(0, 160)}`);
      // App Check や API 無効はモデルを変えても同じなので打ち切る
      if (/app.?check|recaptcha|api-not-enabled|SERVICE_DISABLED|has not been used/i.test(msg)) break;
    }
  }
  throw new Error(errors.join(' ／ '));
}

/** 個体の詳細画面を1枚読み取る */
export async function readScreenshot(file: File, onStage?: Stage): Promise<ScreenshotRead> {
  const json = await readShot<ScreenshotRead>(POKEMON_SHOT, file, onStage);
  return {
    speciesName: json.speciesName ?? '',
    nickname: json.nickname ?? '',
    level: Number(json.level) || 0,
    mainSkill: json.mainSkill ?? '',
    skillLevel: Number(json.skillLevel) || 0,
    nature: json.nature ?? '',
    subSkills: json.subSkills ?? [],
    ingredients: json.ingredients ?? [],
    ingredientCounts: (json.ingredientCounts ?? []).map((n) => Number(n) || 0),
    helpTime: json.helpTime ?? '',
    confidence: json.confidence ?? 'medium',
  };
}

/** 手持ちの食材の画面を1枚読み取る */
export async function readStockShot(file: File, onStage?: Stage): Promise<StockRead> {
  const json = await readShot<StockRead>(STOCK_SHOT, file, onStage);
  return {
    items: (json.items ?? []).map((x) => ({ name: x?.name ?? '', count: Number(x?.count) || 0 })),
    total: Number(json.total) || 0,
    limit: Number(json.limit) || 0,
    confidence: json.confidence ?? 'medium',
  };
}

/** エラーを日本語の説明にする */
export function explainError(e: unknown): string {
  const msg = String((e as Error)?.message ?? e);
  const detail = `（詳細: ${msg.replace(/\s+/g, ' ').slice(0, 700)}）`;
  if (/App Check のサイトキーが未設定/.test(msg)) return 'App Check（reCAPTCHA）の設定がまだのため読み取りできません。';
  if (/app.?check|recaptcha/i.test(msg))
    return 'App Check（不正利用対策）の確認に失敗しました。Firebase の App Check 設定と、Google Cloud の reCAPTCHA Enterprise API が有効か確認してください。' + detail;
  if (/429|quota|exhausted/i.test(msg)) return '今日の無料枠の上限に達したようです。時間をおいて試してください。' + detail;
  if (/api-not-enabled|SERVICE_DISABLED|has not been used/i.test(msg))
    return '必要な API が有効になっていないようです。' + detail;
  if (/Firebase が未設定/.test(msg)) return 'Firebase が未設定のため読み取りできません。';
  return '読み取りに失敗しました' + detail;
}
