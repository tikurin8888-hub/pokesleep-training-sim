import type { AppData, ExpectSettings, SelectSettings } from '../model';
import { TYPE_COLOR, TYPE_LABEL, type PokemonType } from '../data/types';
import { E4E_ENERGIES, FIELDS, RECIPE_BONUSES, computeIv, favoriteBerries, favoriteSelectable, isExpert, pokemonInfo } from '../lib/expect';
import { JudgeSettings } from './Judge';
import { NumberInput } from './NumberInput';

const TYPES = Object.keys(TYPE_LABEL) as PokemonType[];
const TAP_OPTIONS = [30, 60, 90, 120, 180, 240, 300, 360];

/** フィールドと好きなきのみ（設定タブと入れ替え比較で同じ値を使う） */
export function FieldInputs({ s, setS }: { s: ExpectSettings; setS: (p: Partial<ExpectSettings>) => void }) {
  const favs = favoriteBerries(s);
  const selectable = favoriteSelectable(s.fieldIndex);
  return (
    <>
      <label className="sel">
        <span className="num-label">フィールド</span>
        <select value={s.fieldIndex} onChange={(ev) => setS({ fieldIndex: Number(ev.target.value) })}>
          {FIELDS.map((f) => <option key={f.index} value={f.index}>{f.name}</option>)}
        </select>
      </label>
      <div>
        <span className="num-label">好きなきのみ{isExpert(s.fieldIndex) ? '（1つ目がメインきのみ）' : ''}</span>
        {selectable ? (
          <div className="fav-row">
            {[0, 1, 2].map((i) => (
              <select key={i} value={s.favoriteType[i] ?? 'normal'} onChange={(ev) => {
                const next = [...s.favoriteType];
                next[i] = ev.target.value as PokemonType;
                setS({ favoriteType: next });
              }}>
                {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
            ))}
          </div>
        ) : (
          <div className="fav-row">
            {favs.map((t) => <span key={t} className="type-badge" style={{ background: TYPE_COLOR[t] }}>{TYPE_LABEL[t]}</span>)}
            <small className="muted">{favs.length ? '（フィールドで決まり）' : 'なし'}</small>
          </div>
        )}
      </div>
      {isExpert(s.fieldIndex) && (
        <div>
          <span className="num-label">EXの効果</span>
          <div className="seg small">
            {([['berry', 'きのみ'], ['ing', '食材'], ['skill', 'スキル']] as const).map(([k, l]) => (
              <button key={k} type="button" className={s.expertEffect === k ? 'on' : ''} onClick={() => setS({ expertEffect: k })}>{l}</button>
            ))}
          </div>
        </div>
      )}
      <NumberInput label="フィールドボーナス（%）" value={s.fieldBonus} min={0} max={100} step={5} onChange={(v) => setS({ fieldBonus: v ?? 0 })} />
    </>
  );
}

/** 期待値の前提と、判定の基準（料理・合格ライン） */
export function SettingsTab({ data, update }: { data: AppData; update: (fn: (d: AppData) => AppData) => void }) {
  const s = data.expect;
  const setS = (p: Partial<ExpectSettings>) => update((d) => ({ ...d, expect: { ...d.expect, ...p } }));
  const setSel = (p: Partial<SelectSettings>) => update((d) => ({ ...d, select: { ...d.select, ...p } }));
  // 登録した食材得意の個体が、目標Lvで集める食材
  const used = [...new Set(data.ivEntries
    .filter((e) => pokemonInfo(e.evolveTo || e.pokemon)?.specialty === 'Ingredients')
    .flatMap((e) => computeIv(e, s).target?.ingredients.map((x) => x.name as string) ?? []))];
  return (
    <main className="settings-tab">
      <h2>期待値の前提 <small>全個体に共通</small></h2>
      <div className="card settings">
        <FieldInputs s={s} setS={setS} />
        <label className="sel">
          <span className="num-label">睡眠時間（睡眠スコア {Math.round(Math.min(100, (s.sleepHours / 8.5) * 100))}）</span>
          <select value={s.sleepHours} onChange={(ev) => setS({ sleepHours: Number(ev.target.value) })}>
            {Array.from({ length: 12 }, (_, i) => 8.5 - i * 0.5).map((h) => <option key={h} value={h}>{h}時間</option>)}
          </select>
        </label>
        <label className="sel">
          <span className="num-label">起きている間にタップする間隔</span>
          <select value={s.tapMinutes} onChange={(ev) => setS({ tapMinutes: Number(ev.target.value) })}>
            {TAP_OPTIONS.map((m) => <option key={m} value={m}>{m === 0 ? 'タップしない' : m < 60 ? `${m}分ごと` : `${m / 60}時間ごと`}</option>)}
          </select>
        </label>
        <div className="opt-block">
          <label className="check"><input type="checkbox" checked={s.useRecipe} onChange={(ev) => setS({ useRecipe: ev.target.checked })} />食材を料理に使う前提で換算する</label>
          {s.useRecipe && (
            <div className="opt-grid">
              <NumberInput label="レシピLv（平均）" value={s.recipeLevel} min={1} max={70} onChange={(v) => setS({ recipeLevel: v ?? 30 })} />
              <label className="sel">
                <span className="num-label">レシピボーナス</span>
                <select value={s.recipeBonus} onChange={(ev) => setS({ recipeBonus: Number(ev.target.value) })}>
                  {RECIPE_BONUSES.map((b) => <option key={b} value={b}>{b}%</option>)}
                </select>
              </label>
              <NumberInput label="料理に使う割合（%）" value={s.recipeUsage} min={0} max={100} step={10} onChange={(v) => setS({ recipeUsage: v ?? 80 })} />
            </div>
          )}
        </div>
        <div className="opt-block">
          <span className="num-label">チームからのげんき回復（げんきオール等）</span>
          <div className="opt-grid">
            <NumberInput label="1日の回数（0で回復なし）" value={s.e4eCount} min={0} max={10} onChange={(v) => setS({ e4eCount: v ?? 0 })} />
            <label className="sel">
              <span className="num-label">1回の回復量</span>
              <select value={s.e4eEnergy} onChange={(ev) => setS({ e4eEnergy: Number(ev.target.value) })}>
                {E4E_ENERGIES.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
          </div>
        </div>
        <button type="button" className="link" onClick={() => setS({ useRecipe: true, recipeLevel: 30, recipeBonus: 25, recipeUsage: 80, e4eCount: 3, e4eEnergy: 18, tapMinutes: 180, helpBonusCount: 0 })}>
          料理・げんき回復・タップ・おてボを nitoyon さんの初期設定にそろえる
        </button>
        <NumberInput label="他メンバーのおてつだいボーナス数（0〜4）" value={s.helpBonusCount} min={0} max={4} onChange={(v) => setS({ helpBonusCount: v ?? 0 })} />
        <p className="note">
          1日（24時間）あたりの期待値です。げんきは睡眠での回復と、上で入れたチームからの回復で計算します。
          料理換算がOFFのときは、食材そのもののエナジー（フィールドボーナス込み）で換算します。ONのときは、決めた割合を料理に使い（レシピボーナス・レシピLvの補正つき）、残りは食材そのものとして換算します。
          メインスキルは、エナジーチャージ・食材ゲット・食材セレクト・きのみバーストなどエナジーに直結するものだけ総合に加算し、げんき回復・ゆめのかけら・料理系などは回数と効果量の表示だけです。
          本人のおてつだいボーナスは本人の速度にだけ反映します（厳選の判定の総合力には、仲間が速くなる分も足します）。
          計算方法は <a href="https://github.com/nitoyon/pokesleep-tool" target="_blank" rel="noreferrer">nitoyon/pokesleep-tool</a> を利用しています。
        </p>
      </div>
      <JudgeSettings sel={data.select} setSel={setSel} used={used} expect={s} />
    </main>
  );
}
