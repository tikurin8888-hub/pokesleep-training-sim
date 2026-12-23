import { useState } from 'react';
import { ivSnapshot, sameSnapshot, type IvEntry } from '../model';
import { TYPE_LABEL } from '../data/types';
import { POKEMON } from '../data/pokemon';
import { repickSpecies } from '../lib/screenshot';
import { evolutionTargets } from '../data/evolution';
import { MAX_LEVEL } from '../lib/calc';
import {
  INGREDIENT_JA, INGREDIENT_TYPES, RIBBON_LABELS, NATURE_LIST, SUBSKILL_LEVELS, SUBSKILL_LIST,
  jaName, maxSkillLevel, pokemonInfo, type IvResult, type LevelResult,
} from '../lib/expect';
import { INGREDIENT_EMOJI } from '../data/expectLabels';
import { Icon } from './Icon';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';
import { PokemonPicker } from './PokemonPicker';

interface Props {
  result: IvResult;
  /** 「個体を直す」で来たときは入力欄から見せる */
  startInput?: boolean;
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
  if (!p) return INGREDIENT_TYPES.map((t) => ({ value: t, label: t, ings: [] as { name: string; label: string }[] }));
  const ingOf = (c: string) => {
    const ing = c === 'A' ? p.ing1 : c === 'B' ? p.ing2 : p.ing3;
    return ing ? { name: ing.name as string, label: INGREDIENT_JA[ing.name] ?? ing.name } : { name: '', label: '?' };
  };
  return INGREDIENT_TYPES
    .filter((t) => p.ing3 || !t.includes('C'))
    .map((t) => {
      const ings = t.split('').map(ingOf);
      return { value: t, label: `${t}：${ings.map((x) => x.label).join(' / ')}`, ings };
    });
}

/** 食材アイコン（public/ingredients の画像。読めなければ絵文字） */
export function IngIcon({ name, label, emoji }: { name: string; label: string; emoji: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="ing-icon" aria-label={label}>{emoji || label}</span>;
  return <img className="ing-img" src={`${import.meta.env.BASE_URL}ingredients/${name}.png`} alt={label} width={18} height={18} loading="lazy" onError={() => setFailed(true)} />;
}

/** 食材を「アイコン＋個数」で並べる（名前は長押し・ホバーで表示） */
export function IngList({ items }: { items: LevelResult['ingredients'] }) {
  return (
    <span className="ing-list">
      {items.map((x) => (
        <span key={x.name} className="ing" title={x.label}><IngIcon name={x.name} label={x.label} emoji={x.icon} />{f1(x.count)}</span>
      ))}
    </span>
  );
}

/** 秒 → 「50分33秒」 */
export const fSec = (sec: number) => {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), ss = t % 60;
  return (h ? `${h}時間` : '') + (h || m ? `${m}分` : '') + `${ss}秒`;
};

const sign = (d: number, f: (n: number) => string) => (f(Math.abs(d)) === f(0) ? '±0' : d > 0 ? '+' + f(d) : d < 0 ? '−' + f(-d) : '±0');

/** 現在Lvと目標Lvを1つの表で並べる（スマホでも横に収まるように） */
function IvCompare({ cur, tgt, pokemon }: { cur: LevelResult; tgt: LevelResult | null; pokemon: string }) {
  const evolved = !!tgt && tgt.pokemon !== pokemon;
  const cols = tgt ? [cur, tgt] : [cur];
  const skillSub = (r: LevelResult) =>
    r.convertible ? f0(r.skillEnergy) : r.unit ? `${r.unit === '%' ? f1(r.skillValue) : f0(r.skillValue)}${r.unit === '%' ? '%' : r.unit}` : '';
  const row = (label: string, main: (r: LevelResult) => string, num: (r: LevelResult) => number, small?: (r: LevelResult) => React.ReactNode, strong?: boolean, fmtD: (n: number) => string = f0) => (
    <tr className={strong ? 'total' : ''}>
      <th>{label}</th>
      {cols.map((r, i) => <td key={i}>{strong ? <b>{main(r)}</b> : main(r)}{small && small(r) && <small>{small(r)}</small>}</td>)}
      {tgt && <td className="diff">{sign(num(tgt) - num(cur), fmtD)}</td>}
    </tr>
  );
  return (
    <table className="iv-compare">
      <thead>
        <tr>
          <th />
          <th>現在 Lv{cur.level}<small>スキルLv{cur.skillLevel}</small></th>
          {tgt && <th>目標 Lv{tgt.level}{evolved && <small className="evo">{tgt.name}</small>}<small>スキルLv{tgt.skillLevel}</small></th>}
          {tgt && <th>差</th>}
        </tr>
      </thead>
      <tbody>
        {row('総合', (r) => f0(r.total), (r) => r.total, undefined, true)}
        {row('きのみ', (r) => f0(r.berryEnergy), (r) => r.berryEnergy, (r) => `${f1(r.berryCount)}個`)}
        {row('食材', (r) => f0(r.ingEnergy), (r) => r.ingEnergy, (r) => (r.ingredients.length ? <IngList items={r.ingredients} /> : ''))}
        {row('スキル', (r) => `${f1(r.skillCount)}回`, (r) => r.skillCount, skillSub, false, f1)}
        {row('おてつだい', (r) => `${f1(r.helpCount)}回`, (r) => r.helpCount, undefined, false, f1)}
        {row('おてつだい時間', (r) => fSec(r.helpSeconds), (r) => r.helpSeconds, undefined, false, fSec)}
        {row('最大所持数', (r) => `${r.carryLimit}個`, (r) => r.carryLimit)}
      </tbody>
      {!cur.convertible && <caption>{cur.skillLabel}はエナジーに含めていません</caption>}
    </table>
  );
}

/** スマホ用の大きな数字（詳しい表はこの下に出る） */
function IvHero({ cur, tgt }: { cur: LevelResult; tgt: LevelResult | null }) {
  const r = tgt ?? cur;
  return (
    <div className="iv-hero">
      <div className="hero-total">
        <span className="muted">総合</span>
        {tgt && <><span className="hero-from">{f0(cur.total)}</span><span className="muted">→</span></>}
        <b>{f0(r.total)}</b>
        {tgt && <span className="ok hero-diff">{sign(tgt.total - cur.total, f0)}</span>}
      </div>
      <dl className="pick-dl">
        <div><dt>きのみ</dt><dd><b>{f0(r.berryEnergy)}</b><small>{f1(r.berryCount)}個</small></dd></div>
        <div><dt>食材</dt><dd><b>{f0(r.ingEnergy)}</b><small><IngList items={r.ingredients} /></small></dd></div>
        <div><dt>スキル</dt><dd><b>{f1(r.skillCount)}回</b><small>{r.convertible ? f0(r.skillEnergy) : '換算なし'}</small></dd></div>
      </dl>
    </div>
  );
}

type Pane = 'result' | 'input';
/** 最後に選んだ表示。隣のポケモンへ移っても同じ表示のままにする */
let lastPane: Pane = 'result';

export function IvCard({ result, startInput, onChange, onRemove, onDuplicate, inTraining, onSendToTraining }: Props) {
  const e = result.entry;
  const p = pokemonInfo(e.pokemon);
  // スマホだけ「結果／入力」を切り替える（PCは両方出す）。まだサブスキルを入れていない個体は入力から
  const [pane, setPane] = useState<Pane>(() => (startInput || e.check || e.subSkills.every((x) => !x) ? 'input' : lastPane));
  const choosePane = (p: Pane) => { lastPane = p; setPane(p); };
  const [editSpecies, setEditSpecies] = useState(false);
  const maxSkill = maxSkillLevel(e.pokemon);
  const pd = POKEMON.find((x) => x.key === e.pokemon);
  const evoTargets = pd ? evolutionTargets(pd).filter((t) => pokemonInfo(t.target.key)) : [];
  const typeName = result.type ? TYPE_LABEL[result.type] : '';
  const changed = !!e.base && !sameSnapshot(e.base, ivSnapshot(e));

  return (
    <div className="card entry">
      <div className="entry-head">
        <Moon type={result.type} size={40} />
        <div className="who">
          <strong>{result.name}</strong>
          <span className="muted">{[e.memo, result.specialty, typeName].filter(Boolean).join('・')}</span>
        </div>
        <div className="entry-tools">
          <button type="button" className="icon" onClick={() => setEditSpecies((v) => !v)} aria-label="ポケモンを変更" title="ポケモンを変更"><Icon name="edit" /></button>
          <button type="button" className="icon" onClick={onDuplicate} aria-label="複製" title="複製"><Icon name="copy" /></button>
          <button type="button" className="icon danger" onClick={onRemove} aria-label="削除" title="削除"><Icon name="trash" /></button>
          <button type="button" className="icon" onClick={() => onChange({ collapsed: true })} aria-label="閉じる" title="閉じる"><Icon name="close" /></button>
        </div>
      </div>

      {editSpecies && !e.check && (
        <div className="check-box">
          <span className="num-label">ポケモンを変更（性格・サブスキルなどはそのまま）</span>
          <PokemonPicker inline placeholder="名前で検索（例: くわがのん）" onPick={(key) => { onChange(repickSpecies(e, key)); setEditSpecies(false); }} />
          <button type="button" className="btn" onClick={() => setEditSpecies(false)}>閉じる</button>
        </div>
      )}

      {e.check && (
        <div className="check-box">
          <b>スクショから読み取りました。内容を確認してください。</b>
          {e.check.length > 0 && <ul>{e.check.map((c, i) => <li key={i}>{c}</li>)}</ul>}
          <span className="num-label">ポケモン: <b>{result.name}</b>（違う場合は選び直し）</span>
          {!!e.shot?.candidates.length && (
            <div className="cand-row" role="group" aria-label="スキルと食材から見た候補">
              {e.shot.candidates.map((k) => (
                <button key={k} type="button" className={k === e.pokemon ? 'on' : ''} aria-pressed={k === e.pokemon} onClick={() => onChange(repickSpecies(e, k))}>{jaName(k)}</button>
              ))}
            </div>
          )}
          <PokemonPicker inline placeholder="名前で検索（例: くわがのん）" onPick={(key) => onChange(repickSpecies(e, key))} />
          {e.shot?.summary && <details><summary>AIが読み取った内容</summary><span className="muted">{e.shot.summary}</span></details>}
          <button type="button" className="btn" onClick={() => onChange({ check: undefined, shot: undefined, base: ivSnapshot(e) })}>確認OK</button>
        </div>
      )}

      <div className="seg pane-seg">
        <button type="button" className={pane === 'result' ? 'on' : ''} aria-pressed={pane === 'result'} onClick={() => choosePane('result')}>結果</button>
        <button type="button" className={pane === 'input' ? 'on' : ''} aria-pressed={pane === 'input'} onClick={() => choosePane('input')}>入力</button>
      </div>

      <div className={'pane' + (pane === 'result' ? ' active' : '')}>
      {result.ok && result.current && <IvHero cur={result.current} tgt={result.target !== result.current ? result.target : null} />}
      {result.ok && result.current ? (
        <IvCompare cur={result.current} tgt={result.target !== result.current ? result.target : null} pokemon={e.pokemon} />
      ) : (
        <div className="entry-result warn">{result.error}</div>
      )}

      <div className="base-row">
        {!e.base ? (
          <>
            <span className="muted small-note">今の内容を「登録時の内容」として残すと、あとで試しに変えても戻せます</span>
            <button type="button" className="btn small" onClick={() => onChange({ base: ivSnapshot(e) })}>この内容で登録</button>
          </>
        ) : changed ? (
          <>
            <span className="small-note">登録時から変更中（登録時 Lv{e.base.currentLv}・スキルLv{e.base.skillLevel}）</span>
            <button type="button" className="btn small ghost" onClick={() => onChange({ ...e.base!, subSkills: [...e.base!.subSkills] })}>↺ 登録時に戻す</button>
            <button type="button" className="btn small" onClick={() => onChange({ base: ivSnapshot(e) })}>今の内容で登録し直す</button>
          </>
        ) : (
          <span className="muted small-note">✓ 登録時の内容のままです</span>
        )}
      </div>

      </div>

      <div className={'pane' + (pane === 'input' ? ' active' : '')}>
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
        <div className="sel wide-all">
          <span className="num-label">食材（Lv1 / 30 / 60）</span>
          <div className="ing-choices" role="radiogroup" aria-label="食材">
            {ingredientOptions(e.pokemon).map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={e.ingredient === o.value}
                className={'ing-choice' + (e.ingredient === o.value ? ' on' : '')} title={o.label} disabled={!p}
                onClick={() => onChange({ ingredient: o.value })}>
                <small>{o.value}</small>
                {o.ings.map((x, i) => <IngIcon key={i} name={x.name} label={x.label} emoji={INGREDIENT_EMOJI[x.name] ?? ''} />)}
              </button>
            ))}
          </div>
        </div>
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

      <input className="memo" placeholder="メモ" value={e.memo} onChange={(ev) => onChange({ memo: ev.target.value })} />
      <div className="send-row">
        {inTraining && <span className="muted small-note">育成リストに入っています</span>}
        <button type="button" className="btn ghost send-btn" onClick={onSendToTraining}>{inTraining ? 'もう一度 育成リストへ送る' : '→ 育成リストへ送る'}</button>
      </div>
      </div>
    </div>
  );
}
