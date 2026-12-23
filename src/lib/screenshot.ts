// スクショ（ポケモンの個体詳細画面）を Gemini（Firebase AI Logic）で読み取り、個体データにする
import type { IvEntry } from '../model';
import { POKEMON } from '../data/pokemon';
import { INGREDIENT_JA, NATURE_JA, SKILL_JA, SUBSKILL_JA } from '../data/expectLabels';
import { defaultSkillLevel, maxSkillLevel, pokemonInfo } from './expect';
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
  confidence: string;
}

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

/** 読めた食材のうち、その種族が持つ食材の数 */
const ingredientHits = (key: string, ingredientsJa: string[]) => {
  const info = pokemonInfo(key);
  const own = [info?.ing1?.name, info?.ing2?.name, info?.ing3?.name].map((x) => (x ? norm(INGREDIENT_JA[x] ?? '') : ''));
  return new Set(ingredientsJa.map(norm).filter((x) => x && own.includes(x))).size;
};

/** 種族名が当てにならないとき、メインスキルと食材から候補を出す（合う順、最大6匹） */
export function suggestSpecies(skillJa: string, ingredientsJa: string[]): string[] {
  const read = new Set(ingredientsJa.map(norm).filter(Boolean)).size;
  const skill = norm(skillJa);
  return POKEMON
    .map((p) => {
      const info = pokemonInfo(p.key);
      const skillHit = !!info && !!skill && norm(SKILL_JA[info.skill] ?? '') === skill;
      return { key: p.key, skillHit, hits: ingredientHits(p.key, ingredientsJa), evo: p.evoLeft };
    })
    // 食材が1つも合わないものは除く。スキルが違うものは、食材が2種類以上合うときだけ残す
    .filter((x) => read > 0 && x.hits > 0 && (x.skillHit || x.hits >= 2))
    .sort((a, b) => (b.hits * 2 + (b.skillHit ? 2 : 0)) - (a.hits * 2 + (a.skillHit ? 2 : 0)) || a.evo - b.evo)
    .slice(0, 6)
    .map((x) => x.key);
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

/** 読み取り結果 → 個体データ（と確認が必要な点） */
export function toIvEntry(r: ScreenshotRead): { entry: Partial<IvEntry> & { pokemon: string }; warnings: string[] } {
  const warnings: string[] = [];
  const key = matchSpecies(r.speciesName, r.mainSkill, r.ingredients);
  const read = r.ingredients.filter((x) => x.trim());
  // 種族が分からない、または読めた食材をどれも持たない種族のときは、スキルと食材から候補を出す
  const doubtful = !key || (read.length >= 2 && ingredientHits(key, read) === 0);
  const candidates = doubtful ? suggestSpecies(r.mainSkill, r.ingredients) : [];
  const pokemon = key ?? candidates[0] ?? POKEMON[0].key;
  if (!key) warnings.push(`ポケモン「${r.speciesName || '?'}」が特定できませんでした。${candidates.length ? '候補から選ぶか、' : ''}名前で検索して選んでください`);
  else if (doubtful) warnings.push('食材がこのポケモンと合いません。ポケモンが違うかもしれません');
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
      shot: { candidates, ingredients: r.ingredients, counts: r.ingredientCounts ?? [], skillLevel: r.skillLevel },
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
- speciesName: ポケモンの種族名（日本語）。名前欄がニックネームの場合は、画像のポケモンの見た目・きのみ・メインスキル・食材から種族を判断する。どちらの場合も、必ず次の一覧の表記で答え、迷うときは最も近いものを入れて confidence を low にする: ${POKEMON.map((p) => p.name).join('、')}
- nickname: 名前欄に表示されている文字（そのまま）
- level: レベル（数字）
- mainSkill: メインスキル名（例: エナジーチャージS）
- skillLevel: メインスキルのレベル（数字。読めなければ0）
- nature: せいかく（例: いじっぱり）
- subSkills: サブスキル名を解放レベルの低い順（Lv10, 25, 50, 75/70, 100/80 の枠の順）に5つ。未解放（グレー表示や鍵）でも名前が見えていれば入れる。見えない枠は空文字
- ingredients: 食材名を左から順に3つ（Lv1, Lv30, Lv60 の枠）。画面には名前が出ずアイコンだけなので、アイコンの見た目から次の一覧で選ぶ: ${Object.values(INGREDIENT_JA).join('、')}。一部が隠れていても分かれば入れる。分からなければ空文字
- ingredientCounts: 各食材アイコン右下の個数（x2 なら 2）を左から3つ。読めなければ0
- confidence: 読み取りの確かさ high / medium / low
該当する画面でなければ speciesName を空文字にしてください。`;

let appCheckInstance: import('firebase/app-check').AppCheck | null = null;
let modelCache: { name: string; model: import('firebase/ai').GenerativeModel }[] | null = null;

/** 一定時間で打ち切る */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label}が${Math.round(ms / 1000)}秒たっても終わりませんでした（timeout）`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

type Stage = (text: string) => void;

async function getModels(onStage?: Stage) {
  if (modelCache) return modelCache;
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
  const S = ai.Schema;
  const schema = S.object({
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
      confidence: S.enumString({ enum: ['high', 'medium', 'low'] }),
    },
  });
  modelCache = MODELS.map((name) => ({
    name,
    model: ai.getGenerativeModel(instance, {
      model: name,
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 },
    }, { timeout: 60000 }),
  }));
  return modelCache;
}

/** 1枚読み取る */
export async function readScreenshot(file: File, onStage?: Stage): Promise<ScreenshotRead> {
  onStage?.('画像を縮小中');
  const data = await toJpegBase64(file);
  // 前回うまくいったモデルを先に試す（遅い・使えないモデルで待たされないように）
  const LAST_KEY = 'screenshot-last-model';
  const last = (() => { try { return localStorage.getItem(LAST_KEY); } catch { return null; } })();
  const models = [...(await getModels(onStage))].sort((a, b) => (b.name === last ? 1 : 0) - (a.name === last ? 1 : 0));
  const errors: string[] = [];
  for (const m of models) {
    try {
      onStage?.(`${m.name} で読み取り中`);
      const res = await withTimeout(m.model.generateContent([PROMPT(), { type: 'inlineData', inlineData: { mimeType: 'image/jpeg', data } }]), 65000, '読み取り');
      const json = JSON.parse(res.response.text()) as Partial<ScreenshotRead>;
      try { localStorage.setItem(LAST_KEY, m.name); } catch { /* 保存できなくても読み取りは続ける */ }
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
        confidence: json.confidence ?? 'medium',
      };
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
