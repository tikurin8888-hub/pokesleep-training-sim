import { useState } from 'react';
import type { IvEntry } from '../model';
import { TYPE_COLOR, TYPE_LABEL } from '../data/types';
import { POKEMON } from '../data/pokemon';
import { evolutionTargets } from '../data/evolution';
import { MAX_LEVEL } from '../lib/calc';
import {
  INGREDIENT_JA, INGREDIENT_TYPES, RIBBON_LABELS, NATURE_LIST, SUBSKILL_LEVELS, SUBSKILL_LIST,
  jaName, maxSkillLevel, pokemonInfo, type IvResult, type LevelResult,
} from '../lib/expect';
import { NumberInput } from './NumberInput';

interface Props {
  result: IvResult;
  onChange: (patch: Partial<IvEntry>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  /** 育成リストに入っているか */
  inTraining: boolean;
  onSendToTraining: () => void;
}

export const f0 = (n: number) => Math.round(n).toLocaleString('ja-JP');
export const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 食材構成の選択肢（例: AAB → リンゴ/リンゴ/トマト） */
function ingredientOptions(key: string) {
  const p = pokemonInfo(key);
  if (!p) return INGREDIENT_TYPES.map((t) => ({ value: t, label: t }));
  const nameOf = (c: string) => {
    const ing = c === 'A' ? p.ing1 : c === 'B' ? p.ing2 : p.ing3;
    return ing ? INGREDIENT_JA[ing.name] ?? ing.name : null;
  };
  return INGREDIENT_TYPES
    .filter((t) => p.ing3 || !t.includes('C'))
    .map((t) => ({ value: t, label: `${t}：${t.split('').map(nameOf).join(' / ')}` }));
}

function LevelBlock({ title, r, evolved }: { title: string; r: LevelResult; evolved?: boolean }) {
  const { unit, convertible } = r;
  return (
    <div className="iv-level">
      <div className="iv-level-head">
        <b>{title} Lv{r.level}</b>
        {evolved && <span className="chip">{r.name}</span>}
        <span className="muted">スキルLv{r.skillLevel}</span>
        <span className="iv-total">総合 <b>{f0(r.total)}</b></span>
      </div>
      <div className="iv-kvs">
        <div className="kv"><span>おてつだい</span><b>{f1(r.helpCount)}回</b></div>
        <div className="kv"><span>きのみ</span><b>{f1(r.berryCount)}個</b><small>{f0(r.berryEnergy)}</small></div>
        <div className="kv wide"><span>食材</span><b>
          {r.ingredients.length === 0 ? 'なし' : r.ingredients.map((x) => (
            <span key={x.name} className="chip">{x.label} {f1(x.count)}</span>
          ))}
        </b><small>{f0(r.ingEnergy)}</small></div>
        <div className="kv wide"><span>スキル</span><b>{f1(r.skillCount)}回</b>{evolved && <small>{r.skillLabel}</small>}
          {unit && <small>効果 {unit === '%' ? f1(r.skillValue) : f0(r.skillValue)}{unit === '%' ? '%' : ` ${unit}`}</small>}
          {convertible ? <small>→ エナジー {f0(r.skillEnergy)}</small> : <small>（エナジーには含めない）</small>}
        </div>
      </div>
    </div>
  );
}

export function IvCard({ result, onChange, onRemove, onDuplicate, inTraining, onSendToTraining }: Props) {
  const e = result.entry;
  const p = pokemonInfo(e.pokemon);
  const [editSpecies, setEditSpecies] = useState(false);
  const maxSkill = maxSkillLevel(e.pokemon);
  const pd = POKEMON.find((x) => x.key === e.pokemon);
  const evoTargets = pd ? evolutionTargets(pd).filter((t) => pokemonInfo(t.target.key)) : [];
  const typeName = result.type ? TYPE_LABEL[result.type] : '';

  if (e.collapsed) {
    const c = result.current;
    const t = result.target;
    return (
      <div className="card entry compact">
        <button type="button" className="compact-body" onClick={() => onChange({ collapsed: false })} title="タップで詳細を開く">
          <span className="compact-line1">
            {result.type && <span className="type-dot" style={{ background: TYPE_COLOR[result.type] }} />}
            <strong>{result.name}</strong>
            <span className="muted small-note">{result.specialty}</span>
            {e.check && <span className="warn small-note">要確認</span>}
            {inTraining && <span className="method-chip m-normal">育成中</span>}
          </span>
          <span className="compact-line2">
            {c && t ? (
              <>
                <span>Lv{c.level} 総合 <b>{f0(c.total)}</b></span>
                <span>Lv{t.level}{t.pokemon !== e.pokemon ? `（${t.name}）` : ''} 総合 <b>{f0(t.total)}</b></span>
              </>
            ) : <span className="warn">{result.error}</span>}
            {e.memo && <span>{e.memo}</span>}
          </span>
        </button>
        <div className="entry-tools">
          <button type="button" className="icon" onClick={onDuplicate} aria-label="複製" title="複製">⧉</button>
          <button type="button" className="icon danger" onClick={onRemove} aria-label="削除" title="削除">✕</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card entry">
      <div className="entry-head">
        <div className="entry-name">
          <strong>{result.name}</strong>
          {result.type && <span className="type-badge" style={{ background: TYPE_COLOR[result.type] }}>{typeName}</span>}
          {result.specialty && <span className="muted small-note">{result.specialty}タイプ</span>}
        </div>
        <div className="entry-tools">
          <button type="button" className="icon" onClick={() => setEditSpecies((v) => !v)} aria-label="ポケモンを変更" title="ポケモンを変更">✎</button>
          <button type="button" className="icon" onClick={onDuplicate} aria-label="複製" title="複製">⧉</button>
          <button type="button" className="icon danger" onClick={onRemove} aria-label="削除" title="削除">✕</button>
          <button type="button" className="icon" onClick={() => onChange({ collapsed: true })} aria-label="たたむ" title="たたむ">⌃</button>
        </div>
      </div>

      {editSpecies && !e.check && (
        <div className="check-box">
          <label className="sel">
            <span className="num-label">ポケモンを変更（性格・サブスキルなどはそのまま）</span>
            <select value={e.pokemon} onChange={(ev) => onChange({ pokemon: ev.target.value, ingredient: 'AAA', evolveTo: null })}>
              {POKEMON.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
            </select>
          </label>
          <button type="button" className="btn" onClick={() => setEditSpecies(false)}>閉じる</button>
        </div>
      )}

      {e.check && (
        <div className="check-box">
          <b>📷 スクショから読み取りました。内容を確認してください。</b>
          {e.check.length > 0 && <ul>{e.check.map((c, i) => <li key={i}>{c}</li>)}</ul>}
          <label className="sel">
            <span className="num-label">ポケモン（違う場合は選び直し）</span>
            <select value={e.pokemon} onChange={(ev) => onChange({ pokemon: ev.target.value, ingredient: 'AAA', evolveTo: null })}>
              {POKEMON.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
            </select>
          </label>
          <button type="button" className="btn" onClick={() => onChange({ check: undefined })}>確認OK</button>
        </div>
      )}

      <div className="entry-grid">
        <NumberInput label="現在Lv" value={e.currentLv} min={1} max={MAX_LEVEL}
          onChange={(v) => onChange({ currentLv: v ?? 1, targetLv: Math.max(e.targetLv, v ?? 1) })} />
        <NumberInput label="目標Lv" value={e.targetLv} min={1} max={MAX_LEVEL} onChange={(v) => onChange({ targetLv: Math.max(v ?? 1, e.currentLv) })} />
        <NumberInput label={`メインスキルLv（現在・最大${maxSkill}）`} value={e.skillLevel} min={1} max={maxSkill} onChange={(v) => onChange({ skillLevel: v ?? 1 })} />
        <label className="sel">
          <span className="num-label">メインスキル</span>
          <span className="sel-static">{result.skillLabel || '-'}</span>
        </label>
        <label className="sel wide2">
          <span className="num-label">性格</span>
          <select value={e.nature} onChange={(ev) => onChange({ nature: ev.target.value })}>
            {NATURE_LIST.map((n) => <option key={n.key} value={n.key}>{n.label}</option>)}
          </select>
        </label>
        <label className="sel wide2">
          <span className="num-label">おやすみリボン（一緒に眠った時間）</span>
          <select value={e.ribbon ?? 0} onChange={(ev) => onChange({ ribbon: Number(ev.target.value) })}>
            {RIBBON_LABELS.map((l, i) => <option key={i} value={i}>{l}</option>)}
          </select>
        </label>
        {evoTargets.length > 0 && (
          <label className="sel wide2">
            <span className="num-label">目標Lvでの姿（進化させて計算）</span>
            <select value={e.evolveTo ?? ''} onChange={(ev) => onChange({ evolveTo: ev.target.value || null })}>
              <option value="">進化させない（{jaName(e.pokemon)}のまま）</option>
              {evoTargets.map((t) => <option key={t.target.key} value={t.target.key}>{t.target.name}に進化</option>)}
            </select>
            {e.evolveTo && (
              <button type="button" className="btn small" onClick={() => {
                // 実際に進化させた: 種族を進化先に変え、メインスキルLvを進化回数ぶん上げる
                const steps = evoTargets.find((t) => t.target.key === e.evolveTo)?.steps.length ?? 1;
                onChange({ pokemon: e.evolveTo!, evolveTo: null, skillLevel: Math.min(maxSkillLevel(e.evolveTo!), e.skillLevel + steps) });
              }}>✓ 進化させた（この個体を{jaName(e.evolveTo)}にする）</button>
            )}
          </label>
        )}
        <label className="sel wide2">
          <span className="num-label">食材（Lv1 / 30 / 60）</span>
          <select value={e.ingredient} onChange={(ev) => onChange({ ingredient: ev.target.value })} disabled={!p}>
            {ingredientOptions(e.pokemon).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>

      <div className="sub-grid">
        {SUBSKILL_LEVELS.map((lv, i) => {
          const v = e.subSkills[i] ?? '';
          const color = SUBSKILL_LIST.find((s) => s.key === v)?.color;
          return (
            <label key={lv} className={'sel sub' + (color ? ' sub-' + color : '')}>
              <span className="num-label">サブスキル Lv{lv}{e.targetLv < lv ? '（未解放）' : ''}</span>
              <select value={v} onChange={(ev) => {
                const next = [...e.subSkills];
                while (next.length < 5) next.push(null);
                next[i] = ev.target.value || null;
                onChange({ subSkills: next });
              }}>
                <option value="">（なし）</option>
                {([['gold', '金スキル'], ['blue', '青スキル'], ['white', '白スキル']] as const).map(([c, label]) => (
                  <optgroup key={c} label={`―――― ${label} ――――`}>
                    {SUBSKILL_LIST.filter((s) => s.color === c && (s.key === v || !e.subSkills.some((x, j) => j !== i && x === s.key)))
                      .map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </optgroup>
                ))}
              </select>
              {v && e.subSkills.some((x, j) => j !== i && x === v) && <span className="warn small-note">同じサブスキルが他の枠にもあります</span>}
            </label>
          );
        })}
      </div>

      {result.ok && result.current && result.target ? (
        <div className="entry-result iv-result">
          <LevelBlock title="現在" r={result.current} />
          {result.target !== result.current && <LevelBlock title="目標" r={result.target} evolved={result.target.pokemon !== e.pokemon} />}
        </div>
      ) : (
        <div className="entry-result warn">{result.error}</div>
      )}

      <input className="memo" placeholder="メモ" value={e.memo} onChange={(ev) => onChange({ memo: ev.target.value })} />
      <div className="send-row">
        {inTraining && <span className="muted small-note">育成リストに入っています</span>}
        <button type="button" className="btn ghost send-btn" onClick={onSendToTraining}>{inTraining ? 'もう一度 育成リストへ送る' : '→ 育成リストへ送る'}</button>
      </div>
      <button type="button" className="collapse-btn" onClick={() => onChange({ collapsed: true })}>入力を閉じて1行表示にする ⌃</button>
    </div>
  );
}
