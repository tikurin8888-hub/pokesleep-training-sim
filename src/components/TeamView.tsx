import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useKept } from '../lib/useViewScroll';
import { ivSnapshot, type AppData, type BestPlan, type ExpectSettings, type IvEntry, type SwapPlan } from '../model';
import type { PokemonType } from '../data/types';
import { favoriteBerries, isSkillConvertible, jaName, pokemonInfo } from '../lib/expect';
import { PARTY_SIZE } from '../lib/party';
import { dailyNeeds, searchBestTeam, type BestTeam } from '../lib/team';
import { getResult, hash, setResult } from '../lib/results';
import { DISHES } from '../data/recipes';
import { INGREDIENT_JA, INGREDIENT_SHORT } from '../data/expectLabels';
import { DishTiles, Ing, toggled } from './DishTiles';
import { EventInput, useTeamSettings } from './EventInput';
import { Icon } from './Icon';
import { f0, f1 } from './IvCard';
import { NumberInput } from './NumberInput';
import { Moon } from './Moon';
import { FieldInputs } from './SettingsTab';
import { SwapView } from './SwapView';

interface Props {
  data: AppData;
  box: IvEntry[];
  update: (fn: (d: AppData) => AppData) => void;
  setS: (p: Partial<ExpectSettings>) => void;
  /** スマホで「編成」を開いているか（PCでは、いつも横に出ている） */
  active: boolean;
}

/** 編成: 今週のおすすめと、2匹の入れ替え比較 */
export function TeamView(props: Props) {
  const [mode, setMode] = useKept<'best' | 'swap'>('team', 'best');
  const { update } = props;
  return (
    <>
      <div className="seg small team-mode">
        <button type="button" className={mode === 'best' ? 'on' : ''} aria-pressed={mode === 'best'} onClick={() => setMode('best')}>今週のおすすめ</button>
        <button type="button" className={mode === 'swap' ? 'on' : ''} aria-pressed={mode === 'swap'} onClick={() => setMode('swap')}>入れ替え比較</button>
      </div>
      {mode === 'best'
        ? <BestView {...props} onCompare={(p) => { update((d) => ({ ...d, swap: { ...d.swap, ...p } })); setMode('swap'); }} />
        : <SwapView {...props} />}
    </>
  );
}

/** 一覧の横に編成も出る幅（index.css と同じ） */
const WIDE = '(min-width: 1000px)';
const watchWide = (cb: () => void) => { const m = window.matchMedia(WIDE); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };

interface Found { key: string; team: BestTeam | null; failed?: boolean }

const HEAL_SKILL = /^(Energy for Everyone|Energizing Cheer|Charge Energy)/;
const optionText = (e: IvEntry) => `${jaName(e.pokemon)} Lv${e.currentLv}${e.memo ? `・${e.memo}` : ''}`;

/** 好きなきのみと作る料理を選ぶと、食材がそろう中で1日のエナジーが一番高い5匹をボックスから出す */
function BestView({ data, box, update, setS, active, onCompare }: Props & { onCompare: (p: Partial<SwapPlan>) => void }) {
  const { s, active: event } = useTeamSettings(data);
  const plan = data.best;
  const set = (p: Partial<BestPlan>) => update((d) => ({ ...d, best: { ...d.best, ...p } }));
  const byId = useMemo(() => new Map(box.map((e) => [e.id, e])), [box]);
  const fixed = plan.fixed.filter((id) => byId.has(id));
  const excluded = plan.excluded.filter((id) => byId.has(id));

  const dishes = useMemo(() => data.cook.dishes.filter((x) => DISHES.some((d) => d.key === x.key)), [data.cook.dishes]);
  const needs = useMemo(() => (plan.cook ? dailyNeeds(dishes) : []), [plan.cook, dishes]);
  const noDish = plan.cook && dishes.length === 0;

  // 中身が同じなら、前に探した編成をそのまま出す
  const key = useMemo(() => 'team|' + hash(JSON.stringify([box.map((e) => [e.id, ivSnapshot(e)]), { ...plan, event: undefined }, { ...s, sortBy: '', sortLevel: '' }, needs])), [box, plan, s, needs]);
  const wide = useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches);
  const shown = active || wide;
  const live = useRef({ box, plan, s, needs });
  live.current = { box, plan, s, needs };
  const [done, setDone] = useState<Found | null>(null);
  const found = getResult<Found>(key) ?? done;
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (noDish || getResult(key) || !shown) return;
    const input = live.current;
    const finish = (team: BestTeam | null) => { const next = { key, team }; setResult(key, next); setDone(next); };
    // 計算が長くても操作できるように、少しずつ進める
    const run = searchBestTeam(input.box, { ...input.plan, fixed: input.plan.fixed.filter((id) => input.box.some((e) => e.id === id)) }, input.s, input.needs);
    let t = window.setTimeout(function step() {
      try {
        const until = performance.now() + 30;
        for (;;) {
          const r = run.next();
          if (r.done) { finish(r.value); return; }
          if (performance.now() > until) break;
        }
      } catch { setDone({ key, team: null, failed: true }); return; }
      t = window.setTimeout(step, 0);
    }, 200);
    return () => window.clearTimeout(t);
  }, [key, noDish, shown]);
  const busy = found?.key !== key;
  const [openDishes, setOpenDishes] = useState(noDish);
  const setMeals = (key: string, meals: number) => update((d) => ({ ...d, cook: { ...d.cook, dishes: d.cook.dishes.map((x) => (x.key === key ? { ...x, meals } : x)) } }));
  const toggleDish = (key: string) => update((d) => ({ ...d, cook: { ...d.cook, dishes: toggled(d.cook.dishes, key) } }));
  const team = found?.team ?? null;

  const favs = favoriteBerries(s);
  const lvOf = (e: IvEntry) => (plan.level === 'target' ? e.targetLv : e.currentLv);
  const keyOf = (e: IvEntry) => (plan.level === 'target' && e.evolveTo) || e.pokemon;
  const typeOf = (e: IvEntry) => pokemonInfo(keyOf(e))?.type as PokemonType | undefined;
  const picked = open && team?.members.some((m) => m.id === open) ? byId.get(open) : undefined;
  const uncounted = (team?.members ?? []).flatMap((m) => byId.get(m.id) ?? []).filter((e) => {
    const skill = pokemonInfo(keyOf(e))?.skill ?? '';
    // げんき回復は、仲間のエナジーが増える分として数えている
    return !isSkillConvertible(skill) && !HEAL_SKILL.test(skill);
  });
  const chips = (title: string, key: 'fixed' | 'excluded', list: string[]) => list.length > 0 && (
    <div className="cook-chips">
      <span className="muted small-note">{title}</span>
      {list.map((id) => <button key={id} type="button" className="chip" aria-label={`${optionText(byId.get(id)!)}を「${title}」から外す`} onClick={() => set({ [key]: list.filter((x) => x !== id) })}>{jaName(byId.get(id)!.pokemon)} Lv{byId.get(id)!.currentLv}<Icon name="close" size={14} /></button>)}
    </div>
  );

  if (box.length === 0) return <p className="muted">ボックスにポケモンを登録すると、今週のおすすめ編成が出ます。</p>;
  return (
    <div className="swap">
      <div className="card">
        <div className="seg small">
          <button type="button" className={plan.cook ? 'on' : ''} aria-pressed={plan.cook} onClick={() => set({ cook: true })}>料理の食材を優先</button>
          <button type="button" className={plan.cook ? '' : 'on'} aria-pressed={!plan.cook} onClick={() => set({ cook: false })}>エナジーだけで選ぶ</button>
        </div>
        {plan.cook && (
          <div className="team-dishes">
            <span className="num-label">作る料理{dishes.length > 1 && '（食数の割合で食材を混ぜます）'}</span>
            {dishes.length > 0 && (
              <ul className="cook-dishes">
                {dishes.map((x) => {
                  const name = DISHES.find((d) => d.key === x.key)!.name;
                  return (
                    <li key={x.key}>
                      <b>{name}</b>
                      {dishes.length > 1 && <><NumberInput ariaLabel={`${name}の食数`} value={x.meals} min={1} max={99} onChange={(v) => setMeals(x.key, v ?? 1)} /><span>食</span></>}
                      <button type="button" className="icon" aria-label={`${name}を外す`} onClick={() => toggleDish(x.key)}><Icon name="close" /></button>
                    </li>
                  );
                })}
              </ul>
            )}
            <details open={openDishes} onToggle={(ev) => setOpenDishes(ev.currentTarget.open)}>
              <summary>{dishes.length > 0 ? '料理を変える・足す' : '料理を選ぶ'}</summary>
              <DishTiles dishes={dishes} stock={data.cook.stock} onToggle={toggleDish} />
            </details>
          </div>
        )}
        <div className="settings team-field"><FieldInputs s={s} setS={setS} /></div>
        <p className="note">「設定」タブと同じ値です。ここで変えると、ほかの画面の期待値も変わります。</p>
        <EventInput plan={plan.event} active={event} onChange={(p) => set({ event: { ...plan.event, ...p } })} />
        <div className="seg small swap-gap">
          <button type="button" className={plan.level === 'current' ? 'on' : ''} aria-pressed={plan.level === 'current'} onClick={() => set({ level: 'current' })}>今のLvで計算</button>
          <button type="button" className={plan.level === 'target' ? 'on' : ''} aria-pressed={plan.level === 'target'} onClick={() => set({ level: 'target' })}>育てた後（目標Lv）</button>
        </div>
      </div>

      {noDish ? <p className="muted box-hint">上で作る料理を選ぶと、食材がそろう5匹がここに出ます。</p>
        : !found || (busy && !team) ? <p className="muted box-hint">計算中…</p>
        : !team ? <p className="warn box-hint">{found.failed ? 'データが足りず計算できません。' : '候補の子がいません。「使わない」にした子を戻してください。'}</p>
        : (
          <div className={busy ? 'trial-busy' : ''}>
            <div className="card cook-phase">
              {team.needs.length > 0 && <NeedRows needs={team.needs} />}
              <div className={'cook-hero' + (team.needs.length > 0 ? ' small' : '')}><span>5匹の1日の{team.needs.length === 0 && <br />}総合エナジー</span><b>{f0(team.total)}</b></div>
              <div className="cook-five">
                {team.members.map((m) => {
                  const e = byId.get(m.id);
                  if (!e) return null;
                  const on = open === m.id;
                  const type = typeOf(e);
                  return (
                    <button key={m.id} type="button" className={'iv-tile' + (on ? ' on' : '')} aria-expanded={on} onClick={() => setOpen(on ? null : m.id)}>
                      <span className="t-lv">Lv{lvOf(e)}</span>
                      <Moon type={type} size={44} />
                      <span className="t-name">{jaName(keyOf(e))}</span>
                      <span className="t-total">{m.ings[0] ? <><Ing name={m.ings[0].ing} />{f1(m.ings[0].count)}</> : f0(m.energy)}</span>
                      {type && favs.includes(type) && <span className="t-train">好物</span>}
                    </button>
                  );
                })}
              </div>
              {picked ? (
                <div className="cook-pick">
                  <p><b>{jaName(keyOf(picked))}</b> Lv{lvOf(picked)}{picked.memo && `・${picked.memo}`}{fixed.includes(picked.id) && '（必ず入れる）'}</p>
                  <PickedInfo member={team.members.find((m) => m.id === picked.id)!} />
                  <div>
                    <button type="button" className="btn ghost small" onClick={() => set({ fixed: fixed.includes(picked.id) ? fixed.filter((x) => x !== picked.id) : [...fixed, picked.id] })}>{fixed.includes(picked.id) ? '「必ず入れる」をやめる' : '必ず入れる'}</button>
                    {!fixed.includes(picked.id) && <button type="button" className="btn ghost small" onClick={() => { setOpen(null); set({ excluded: [...excluded, picked.id] }); }}>使わない</button>}
                  </div>
                </div>
              ) : <p className="note">{team.needs.length > 0 && 'アイコンの下は、一番多く集める食材と1日の数です（集めない子はエナジー）。'}ポケモンを押すと、「必ず入れる」「使わない」を選べます。</p>}
            </div>

            {team.bench.length > 0 && (
              <div className="card">
                <span className="num-label">次に良い子（押すと、入れ替えてくわしく比べます）</span>
                <ul className="bench">
                  {team.bench.map((b) => {
                    const e = byId.get(b.id), out = byId.get(b.out);
                    if (!e || !out) return null;
                    return (
                      <li key={b.id}>
                        <button type="button" onClick={() => onCompare({ now: b.out, next: b.id, mates: team.members.map((m) => m.id).filter((id) => id !== b.out), level: plan.level })}>
                          <Moon type={typeOf(e)} size={32} />
                          <span><b>{jaName(keyOf(e))}</b> Lv{lvOf(e)}<br /><small className="muted">{jaName(keyOf(out))}と交代{b.lacks.length > 0 && <span className="warn">・{b.lacks.map((k) => INGREDIENT_SHORT[k]).join('と')}が減って足りない</span>}</small></span>
                          <b className={Math.round(b.diff) < 0 ? 'warn' : ''}>{Math.round(b.diff) < 0 ? `−${f0(-b.diff)}` : Math.round(b.diff) > 0 ? `+${f0(b.diff)}` : '±0'}</b>
                          <Icon name="next" size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <details className="card cook-more">
              <summary>条件を変える{fixed.length + excluded.length > 0 && `（必ず入れる${fixed.length}・使わない${excluded.length}）`}</summary>
              <label className="sel">
                <span className="num-label">必ず入れる子（{fixed.length}/{PARTY_SIZE}）</span>
                <select value="" disabled={fixed.length >= PARTY_SIZE} onChange={(ev) => { const id = ev.target.value; if (id) set({ fixed: [...fixed, id], excluded: excluded.filter((x) => x !== id) }); }}>
                  <option value="">料理やげんき回復の子などを選ぶ</option>
                  {[...box].sort((a, b) => b.currentLv - a.currentLv).filter((e) => !fixed.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{optionText(e)}</option>)}
                </select>
              </label>
              {chips('必ず入れる', 'fixed', fixed)}
              {chips('使わない', 'excluded', excluded)}
              <p className="note cook-gap">
                {plan.cook && '1日3食分の食材がそろうことを先に、次にエナジーの高さで選びます。料理が2つ以上なら、食数の割合で混ぜて1日に必要な数を出します。手持ちの食材と、食材ゲットなどのスキルで集まる食材は数えていません。'}
                エナジーは、きのみ・食材・エナジーに直結するスキルの合計です。げんき回復・おてつだいボーナス・きのみバーストは、いっしょに入る仲間に合わせて計算します。
                鍋の容量や料理の大成功など、エナジーに直せないスキルは数えていません。食材の値は「設定」タブの料理換算に従います。
              </p>
            </details>
            {uncounted.length > 0 && <p className="note">{[...new Set(uncounted.map((e) => jaName(keyOf(e))))].join('・')}は、スキルの分を数えずに選ばれています。</p>}
          </div>
        )}
    </div>
  );
}

/** 1日3食に必要な食材と、5匹が集める数 */
function NeedRows({ needs }: { needs: BestTeam['needs'] }) {
  const short = needs.filter((n) => n.rate < n.need - 1e-6);
  return (
    <div className="need-rows">
      <p className={short.length > 0 ? 'warn' : 'ok'}><b>{short.length === 0 ? '1日3食分の食材がそろいます' : `${short.map((n) => INGREDIENT_SHORT[n.ing]).join('・')}が3食分に足りません`}</b></p>
      {short.length > 0 && <p className="note">今のボックスで、3食分に一番近い5匹です。</p>}
      <ul className="cook-rows">
        {needs.map((n) => {
          const ok = n.rate >= n.need - 1e-6;
          return (
            <li key={n.ing} title={INGREDIENT_JA[n.ing]}>
              <span className="stock-name"><Ing name={n.ing} />{INGREDIENT_SHORT[n.ing]}</span>
              <span className="cook-bar"><i className={ok ? '' : 'slow'} style={{ width: `${Math.min(1, n.rate / n.need) * 100}%` }} /></span>
              <b className={ok ? 'ok' : 'warn'}>{f1(n.rate)}<small className="muted">/{f1(n.need)}個</small></b>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PickedInfo({ member }: { member: BestTeam['members'][number] }) {
  return <p className="muted">1日のエナジー {f0(member.energy)}{member.ings.length > 0 && `・集める数: ${member.ings.map((x) => `${INGREDIENT_SHORT[x.ing]}${f1(x.count)}`).join('、')}`}</p>;
}
