import type { ReactNode } from 'react';
import type { ExpectSettings, PassLine, SelectSettings } from '../model';
import { TYPE_LABEL } from '../data/types';
import { DISH_CATEGORY_JA, type DishCategory } from '../data/recipes';
import { INGREDIENT_EMOJI, INGREDIENT_JA, SUBSKILL_SHORT } from '../data/expectLabels';
import { FIELDS, NATURE_LIST, favoriteBerries } from '../lib/expect';
import {
  MEALS_PER_DAY, dishFor, dishesFor, lineFor, lineMeals,
  type Evaluation, type Grade, type Ideal, type IngScore,
} from '../lib/select';
import { IngIcon, f0, f1 } from './IvCard';
import { NumberInput } from './NumberInput';

export const GRADE: Record<Grade, { mark: string; short: string; title: string; hint: string }> = {
  stop: { mark: '終', short: '終了', title: '厳選は終了', hint: 'この子で決まり' },
  settle: { mark: '妥', short: '妥協', title: '妥協してもよい', hint: '今はこの子で。良い子が来たら交代' },
  go: { mark: '続', short: '続行', title: '厳選を続行', hint: 'もっと良い子を探す' },
};
export const ROLE_JA = { ing: '食材', berry: 'きのみ', skill: 'スキル', burst: 'きのみ＋スキル', energy: 'スキル最大の総合' } as const;
/** 「〜として」「〜に合う」の前に付ける言い方 */
export const ROLE_AS = { ing: '食材役', berry: 'きのみ役', skill: 'スキル役', burst: 'きのみ＋スキル役', energy: 'スキルLv最大の戦力' } as const;
export const FAV_LABEL = { true: '好物', false: '好物でない' } as const;
/** 役割で比べる値の名前 */
const ROLE_VALUE = { ing: '食材の数', berry: 'きのみのエナジー', skill: 'スキル回数', burst: 'きのみ＋スキルのエナジー', energy: 'スキルLv最大での総エナジー' } as const;
/** スキル得意が、回数以外の比べ方で珍しいときの名前 */
const SKILL_BY = { count: ROLE_VALUE.skill, team: 'おてつだいボーナスの分を足したスキル回数', effect: 'スキルの効果量（回数×スキルLv）' } as const;
/** 「約75匹に1匹」。細かい数字は誤差なので丸める */
export const fOneIn = (n: number) => (!Number.isFinite(n) ? 'ほぼいない' : n < 1.5 ? 'ほとんどの子' : `約${n < 20 ? Math.round(n) : n < 200 ? Math.round(n / 5) * 5 : Math.round(n / 50) * 50}匹に1匹`);
/** 切り上げると「上位0%」にならない */
export const fTop = (p: number) => (p < 1 ? '1%以内' : `${Math.round(p)}%`);
/** 基準未満なのに四捨五入で基準ちょうどに見えないよう切り捨てる */
export const fPct = (p: number) => `${Math.floor(p + 1e-6)}%`;
/** 食数は切り捨て（ラインに届いていないのに届いて見えないように） */
const fMeals = (m: number) => (Math.floor(m * 10 + 1e-6) / 10).toFixed(1);
const lineText = (l: PassLine) => (l.unit === 'pct' ? `${l.value}%（${f1(lineMeals(l))}食分）` : `${l.value}食分`);

/** 役割での神個体比（食材得意は主な食材、ほかは得意分野） */
export const godOf = (ev: Evaluation) => (ev.main && ev.specialty === 'ing' ? ev.main.god : ev.roleGod ?? 0);

/** 判定の短い数字（食材得意は食数、スキル得意は1日の回数、きのみ得意・きのみバースト持ち・エナジーチャージ持ちは神個体比） */
export const scoreText = (ev: Evaluation) => (ev.main && ev.specialty === 'ing' ? `${fMeals(ev.main.meals)}食分`
  : ev.specialty === 'skill' ? `スキル${f1(ev.roleNow)}回`
    : `${ev.specialty === 'burst' || ev.specialty === 'energy' ? '神個体' : ROLE_JA[ev.specialty]}${fPct(godOf(ev))}`); // burst・energy の役割名は長くて枠に入らない

/** タイルに出す数字。食材得意は食材のアイコンも付ける */
export function TileScore({ ev }: { ev: Evaluation }) {
  const { main } = ev;
  return (
    <span className="t-total">
      {main && ev.specialty === 'ing'
        ? <><IngIcon name={main.name} label={main.label} emoji={main.icon} />{fMeals(main.meals)}食分</>
        : scoreText(ev)}
    </span>
  );
}

/** 1日に作れる食数の棒。縦線が合格ライン、点線が神個体 */
function MealBar({ meals, line, ideal }: { meals: number; line: number; ideal: number }) {
  const max = Math.max(meals, line, ideal, 0.1) * 1.04;
  const at = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="meal-bar" role="img" aria-label={`${fMeals(meals)}食分、合格ライン${fMeals(line)}食分、神個体${fMeals(ideal)}食分`}>
      <div className="meal-track">
        <span className={'meal-fill' + (meals >= line ? '' : ' under')} style={{ width: at(meals) }} />
        <span className="meal-line" style={{ left: at(line) }} />
        <span className="meal-ideal" style={{ left: at(ideal) }} />
      </div>
      <div className="meal-key"><span>｜ 合格ライン {fMeals(line)}</span><span>┆ 神個体 {fMeals(ideal)}</span></div>
    </div>
  );
}

const NATURE_LABEL = Object.fromEntries(NATURE_LIST.map((n) => [n.key, n.label]));
const idealText = (i: Ideal, comp: boolean) =>
  [NATURE_LABEL[i.nature] ?? i.nature, i.subSkills.map((x) => SUBSKILL_SHORT[x] ?? x).join('・'), comp ? `食材構成${i.ingredient}` : ''].filter(Boolean).join('／');

function reason(ev: Evaluation, sel: SelectSettings): string {
  const byTotal = (ev.totalOneIn ?? 0) > ev.roleOneIn;
  const what = byTotal ? '総合力' : ev.skillBy ? SKILL_BY[ev.skillBy] : ROLE_VALUE[ev.specialty];
  const rarest = Math.max(ev.roleOneIn, ev.totalOneIn ?? 0);
  const chance = Number.isFinite(rarest)
    ? `${what}が今より1割以上良い子は、${fOneIn(rarest)}です。`
    : `${what}が今より1割以上良い子は、ほぼいません。`;
  if (ev.grade === 'stop') return `${chance}${rarest > sel.stopBeyond ? 'これ以上の厳選は効果が薄いです。' : '仲間にしにくいポケモンなので、ここで終えて十分です。'}`;
  if (ev.grade === 'go') return `${chance}もっと良い子にすぐ会えそうです。`;
  if (!ev.byEnough) return `${chance}粘れば会えますが、当面はこの子で十分です。`;
  const m = ev.main;
  return ev.byEnough === 'dish' && m
    ? `${chance}ただし${m.label}が${m.dish!.name}の${fMeals(m.meals)}食分集まり、合格ラインに届いています。`
    : `${chance}ただし総合力は上位${fTop(ev.topPct)}で、十分な戦力です。`;
}

/** 好物かどうか・スキルLvを変えた場合の判定。ev は計算中なら undefined */
export interface Conditions {
  /** 列。スキルLvを上げても判定が変わらなければ1つだけ */
  skillLvs: number[];
  /** スキルLvを上げる余地はあるが、上げても判定が変わらないスキル */
  flat: boolean;
  rows: { fav: boolean; cells: { ev?: Evaluation; now: boolean }[] }[];
}

function ConditionNote({ c }: { c: Conditions }) {
  return (
    <div className="cond">
      <h3>条件を変えると <small>判定と総合力の順位</small></h3>
      <table className="cond-table">
        <thead><tr><th />{c.skillLvs.map((x, i) => <th key={x} scope="col">スキルLv{x}{i > 0 && '（最大）'}</th>)}</tr></thead>
        <tbody>
          {c.rows.map((r) => (
            <tr key={String(r.fav)}>
              <th scope="row">{FAV_LABEL[String(r.fav) as 'true' | 'false']}</th>
              {r.cells.map(({ ev, now }, i) => (
                <td key={i} className={now ? 'now' : undefined}>{ev ? <><b className={'g-' + ev.grade}>{GRADE[ev.grade].short}</b> <small>上位{fTop(ev.topPct)}</small></> : <small>計算中…</small>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">枠が今の条件です。{c.flat && 'このスキルは、Lvを上げても判定は変わりません。'}</p>
    </div>
  );
}

/** 育てる価値の判定と、その内訳 */
export function JudgeDetail({ ev, conditions, busy, sel, setSel, items }: { ev: Evaluation; conditions: Conditions | null; /** 種・ミントの助言 */ items?: ReactNode; busy: boolean; sel: SelectSettings; setSel: (p: Partial<SelectSettings>) => void }) {
  const r = ev.result;
  const reference = ev.specialty !== 'ing';
  const roleText = (v: number) => (ev.specialty === 'skill' ? `${f1(v)}回` : f0(v));
  const ings = (
    <>
      <h3>{reference ? '食材（参考）' : '料理に対して'} <small>{reference ? '判定には使いません・' : ''}1日{MEALS_PER_DAY}食＝100%</small></h3>
      {ev.ings.map((x) => <IngBlock key={x.name} x={x} sel={sel} setSel={setSel} reference={reference} />)}
    </>
  );
  return (
    <div className={'pick-card' + (busy ? ' trial-busy' : '')}>
      <p className={'pick-verdict g-' + ev.grade}><b>{GRADE[ev.grade].title}</b>{reason(ev, sel)}</p>
      <dl className="pick-dl">
        <div><dt>{ROLE_JA[ev.specialty]}で1割良い子</dt><dd>{fOneIn(ev.roleOneIn)}</dd></div>
        <div><dt>総合で1割良い子</dt><dd>{ev.totalOneIn === null ? '比べない' : fOneIn(ev.totalOneIn)}</dd></div>
      </dl>
      {ev.missingSubs && <p className="warn small-note">Lv{r.level}までに開くサブスキルに未入力があります。「なし」として計算しているため、低めに出ます。</p>}
      {conditions && <ConditionNote c={conditions} />}
      {items}

      {ev.specialty === 'ing' && ings}
      {ev.roleIdeal && (
        <>
          <h3>{ROLE_AS[ev.specialty]}として</h3>
          <dl className="pick-dl">
            <div><dt>{ROLE_VALUE[ev.specialty]}</dt><dd>{roleText(ev.roleNow)}</dd></div>
            <div><dt>神個体</dt><dd>{roleText(ev.roleIdeal.value)}</dd></div>
            <div><dt>神個体比</dt><dd><b>{fPct(ev.roleGod!)}</b></dd></div>
          </dl>
          <p className="note">神個体：{idealText(ev.roleIdeal, false)}</p>
        </>
      )}

      <h3>総合力 <small>きのみ・食材・スキルのエナジー合計</small></h3>
      <dl className="pick-dl">
        <div><dt>この個体</dt><dd>{f0(ev.power)}</dd></div>
        <div><dt>真ん中の個体</dt><dd>{f0(ev.median)}</dd></div>
        <div><dt>上位10%の個体</dt><dd>{f0(ev.top10)}</dd></div>
        <div><dt>順位</dt><dd><b>上位{fTop(ev.topPct)}</b></dd></div>
      </dl>
      <p className="note">内訳：きのみ {f0(r.berryEnergy)}・食材 {f0(r.ingEnergy)}・{r.convertible ? `スキル ${f0(r.skillEnergy)}` : `スキル（${r.skillLabel}）はエナジーに換算できないため含みません。補助役としての価値は別に見てください`}{ev.teamGain > 0 && `・おてつだいボーナスで仲間4匹が速くなる分 ${f0(ev.teamGain)}`}</p>
      {reference && ings}
    </div>
  );
}

function IngBlock({ x, sel, setSel, reference }: { x: IngScore; reference: boolean; sel: SelectSettings; setSel: (p: Partial<SelectSettings>) => void }) {
  const ok = x.passed;
  const idealMeals = x.need > 0 ? x.ideal.value / x.need : 0;
  return (
    <div className="pick-ing">
      <div className="pick-ing-head">
        <IngIcon name={x.name} label={x.label} emoji={x.icon} /> {x.label} <b>{f1(x.count)}個/日</b>
        {!reference && <span className={ok ? 'ok' : 'warn'}>{ok ? '合格ライン以上' : '合格ライン未満'}</span>}
      </div>
      {!reference && <MealBar meals={x.meals} line={x.line} ideal={idealMeals} />}
      <dl className="pick-dl">
        <div><dt>この個体</dt><dd><b>{fMeals(x.meals)}食分</b><small>{fPct((x.meals / MEALS_PER_DAY) * 100)}</small></dd></div>
        <div><dt>神個体</dt><dd>{fMeals(idealMeals)}食分<small>{f1(x.ideal.value)}個</small></dd></div>
        <div><dt>神個体比</dt><dd><b>{fPct(x.god)}</b></dd></div>
      </dl>
      <DishLine ing={x.name} sel={sel} setSel={setSel} hideLine={reference} />
      <p className="note">神個体：{idealText(x.ideal, true)}</p>
    </div>
  );
}

/** 食材1つぶんの「一番使う料理」と合格ライン */
function DishLine({ ing, sel, setSel, hideLine }: { ing: string; hideLine?: boolean; sel: SelectSettings; setSel: (p: Partial<SelectSettings>) => void }) {
  const dishes = dishesFor(ing);
  const line = lineFor(ing, sel);
  const own = !!sel.lines[ing];
  const label = INGREDIENT_JA[ing] ?? ing;
  const setLine = (l: PassLine) => setSel({ lines: { ...sel.lines, [ing]: l } });
  const reset = () => {
    const lines = { ...sel.lines };
    delete lines[ing];
    setSel({ lines });
  };
  return (
    <div className="dish-line">
      <label className="sel dish-sel">
        <span className="num-label">作る料理（1食に使う数）</span>
        <select value={dishFor(ing, sel)?.key ?? ''} onChange={(ev) => setSel({ dishes: { ...sel.dishes, [ing]: ev.target.value } })}>
          {(Object.keys(DISH_CATEGORY_JA) as DishCategory[]).map((c) => {
            const list = dishes.filter((d) => d.category === c);
            return list.length > 0 && (
              <optgroup key={c} label={DISH_CATEGORY_JA[c]}>
                {list.map((d) => <option key={d.key} value={d.key}>{d.name}（{d.ingredients[ing as keyof typeof d.ingredients]}個）</option>)}
              </optgroup>
            );
          })}
        </select>
      </label>
      {!hideLine && <LineInput label={`合格ライン${own ? '' : '（共通）'}`} name={label} line={line} onChange={setLine} />}
      {own && !hideLine && <button type="button" className="link" onClick={reset}>共通に戻す</button>}
    </div>
  );
}

function LineInput({ label, name, line, onChange }: { label: string; name: string; line: PassLine; onChange: (l: PassLine) => void }) {
  const pct = line.unit === 'pct';
  return (
    <div className="line-input">
      <NumberInput label={label} value={line.value} min={pct ? 5 : 1} max={pct ? 300 : 9} step={pct ? 5 : 1} onChange={(v) => onChange({ ...line, value: v ?? (pct ? 80 : 2) })} />
      <select aria-label={`${name}の合格ラインの単位`} value={line.unit}
        onChange={(ev) => onChange(ev.target.value === 'pct'
          ? { unit: 'pct', value: Math.round((lineMeals(line) / MEALS_PER_DAY) * 100) }
          : { unit: 'meal', value: Math.max(1, Math.round(lineMeals(line))) })}>
        <option value="pct">%</option>
        <option value="meal">食分</option>
      </select>
    </div>
  );
}

export function JudgeSettings({ sel, setSel, used, expect }: { sel: SelectSettings; setSel: (p: Partial<SelectSettings>) => void; used: string[]; expect: ExpectSettings }) {
  const all = Object.keys(INGREDIENT_JA);
  const rest = all.filter((x) => !used.includes(x));
  const favs = favoriteBerries(expect);
  const row = (ing: string) => (
    <div key={ing} className="pick-ing">
      <div className="pick-ing-head"><IngIcon name={ing} label={INGREDIENT_JA[ing]} emoji={INGREDIENT_EMOJI[ing] ?? ''} /> {INGREDIENT_JA[ing]}</div>
      <DishLine ing={ing} sel={sel} setSel={setSel} />
    </div>
  );
  return (
    <>
      <h2>判定の基準</h2>
      <div className="card settings">
        <NumberInput label="1割以上良い子が、この匹数に1匹までなら「続行」" value={sel.goWithin} min={2} max={sel.stopBeyond} step={5} onChange={(v) => setSel({ goWithin: v ?? 30 })} />
        <NumberInput label="1割以上良い子が、この匹数に1匹より珍しければ「終了」" value={sel.stopBeyond} min={sel.goWithin} max={1000} step={10} onChange={(v) => setSel({ stopBeyond: v ?? 150 })} />
        <p className="note">その間は「妥協」です。役割（食材・きのみ・スキル）と総合力のうち、良い子に会いにくいほうで決めます。</p>
        <NumberInput label="スキル得意：スキル回数（エナジーチャージ持ちはスキルLv最大の総エナジー）が1割以上多い子が、この匹数に1匹までなら「続行」" value={sel.goWithinSkill} min={2} max={sel.goWithin} onChange={(v) => setSel({ goWithinSkill: v ?? 10 })} />
        <NumberInput label="仲間にしにくいポケモン（FP16以上）の「終了」の匹数" value={sel.stopFp16} min={2} max={1000} step={10} onChange={(v) => setSel({ stopFp16: v ?? 100 })} />
        <NumberInput label="伝説など（FP30）の「終了」の匹数" value={sel.stopFp30} min={2} max={1000} step={10} onChange={(v) => setSel({ stopFp30: v ?? 40 })} />
        <p className="note">FPは、仲間にするのに必要なフレンドポイントです。進化前の姿で見ます。共通の「終了」の匹数のほうが小さければ、そちらを使います。</p>
        <LineInput label="食材得意：料理の合格ライン（共通）" name="共通" line={sel.defaultLine} onChange={(l) => setSel({ defaultLine: l })} />
        <p className="note">今の共通ラインは {lineText(sel.defaultLine)} です。1日3食分で100%と数えます。合格ラインに届いた子は「続行」にせず「妥協」にします。</p>
        <NumberInput label="総合力が上位この%以内なら「続行」にしない" value={sel.topPct} min={1} max={50} onChange={(v) => setSel({ topPct: v ?? 10 })} />
      </div>
      <h2>食材ごとの料理と合格ライン <small>初期値はその食材を一番多く使う料理</small></h2>
      <div className="card">
        {used.length > 0 ? all.filter((x) => used.includes(x)).map(row) : <p className="muted">登録した食材得意の個体が集める食材がここに出ます。</p>}
        {rest.length > 0 && <details><summary>ほかの食材（{rest.length}種）</summary>{rest.map(row)}</details>}
      </div>
      <h2>計算の前提</h2>
      <div className="card">
        <p className="note">
          フィールドは{FIELDS.find((f) => f.index === expect.fieldIndex)?.name}{favs.length ? `（${favs.map((t) => TYPE_LABEL[t]).join('・')}）` : ''}、ボーナス{expect.fieldBonus}%、睡眠{expect.sleepHours}時間です。上の「期待値の前提」の設定を使います。
          総合力だけは、料理換算の設定がOFFでも食材を料理に使う前提で計算します（レシピLv{expect.recipeLevel}・ボーナス{expect.recipeBonus}%・使用率{expect.recipeUsage}%）。
        </p>
        <p className="note">
          おてつだいボーナスを持つ子は、仲間4匹が速くなる分も総合力に足します（比べる相手も同じ）。仲間は、同じLvの進化しきったポケモン全員の平均4匹分とします。神個体比には足しません。エナジーチャージ・きのみバースト以外のスキル得意は、スキル回数にも「補正なしの子の26%」を足して比べます（5%×仲間4匹×仲間の平均1.3倍）。実際の仲間で比べるときは、ボックスの「入れ替え」を使ってください。
        </p>
        <p className="note">
          きのみバースト持ちのスキル得意は、スキル回数でなく、きのみとスキルのエナジーの合計を役割として見ます（きのみの数Sも評価に入ります）。
          エナジーチャージ持ちのスキル得意（オンバーン・エーフィなど）は、たねでスキルLvを最大まで上げたときの、1日の総エナジー（きのみ＋食材＋スキル）を役割として見ます。総合力のほうは、今のスキルLvで見ます。
          それ以外のスキル得意は、スキル回数・おてつだいボーナスの分を足した回数・効果量（回数×スキルLv）のうち、良い子に一番会いにくいもので見ます。
          神個体は、同じポケモン・同じLvで、その役割の数が一番多くなる性格・サブスキル・食材構成の個体です。
          総合力の順位と「何匹に1匹」は、性格・サブスキル・食材構成をランダムに決めた同じポケモン2,000匹との比較なので、1%ほどの誤差があります。「何匹に1匹」も同じ2,000匹から数えるため、珍しいほど誤差が大きくなります。サブスキルの出やすさは攻略・検証Wikiの検証値（1種類あたり 金2.3%・青5.7%・白12.5%）です。リボンと、スキルの種などで上げたスキルLvは、比べる相手にも同じだけ反映します。
        </p>
        <p className="note">料理の食材数は <a href="https://github.com/SleepAPI/sleepapi" target="_blank" rel="noreferrer">SleepAPI</a>（Apache License 2.0）のデータです。</p>
      </div>
    </>
  );
}
