import { useMemo, useRef, useState } from 'react';
import { type AppData, type Entry, type ExpectSettings, type IvEntry, type SelectSettings } from '../model';
import { MAX_LEVEL, TRIAL_MAX_LEVEL, levelChoices } from '../lib/calc';
import { candyFamily, fmt, POKEMON_BY_KEY, previewTraining, type ExpMode, type TrainingDraft } from '../lib/compute';
import { SUBSKILL_JA, SUBSKILL_LEVELS, computeIv, jaName, lastSlotGain, maxSkillLevel, type IvResult, type SlotGain } from '../lib/expect';
import type { Judged } from '../lib/judge';
import { favExpect, skillLvMatters } from '../lib/rank';
import { useJudged } from '../lib/useJudged';
import { TYPE_LABEL } from '../data/types';
import { CandyPlan } from './EntryCard';
import { Icon } from './Icon';
import { IvCheckBox, IvInputPane, IvResultPane, IvTraits, f0, f1 } from './IvCard';
import { ItemAdvice } from './ItemAdvice';
import { GRADE, JudgeDetail, scoreText, type Conditions } from './Judge';
import { Moon } from './Moon';
import { NumberInput } from './NumberInput';

type View = 'judge' | 'expect' | 'candy';
/** 最後に見ていた内訳。隣のポケモンへ移っても同じ内訳のままにする */
let lastView: View = 'judge';
/** キャンチケのON・OFFも、隣のポケモンへ移っても同じままにする（保存はしない） */
let lastTicket = false;

interface Props {
  data: AppData;
  result: IvResult;
  /** 目標Lvでの判定と、種・ミントの助言（まだ計算していなければ undefined） */
  judged: Judged | undefined;
  /** judged が今の入力内容で計算したものか */
  fresh: boolean;
  /** 期待値データがなく判定できない */
  failed: boolean;
  setSel: (p: Partial<SelectSettings>) => void;
  onChange: (p: Partial<IvEntry>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onClose: () => void;
  expMode: ExpMode;
  /** 育成リストの1匹を直す */
  onPatchEntry: (id: string, p: Partial<Entry>) => void;
  onSendToTraining: (iv: IvEntry, draft: TrainingDraft) => void;
  onOpenPlan: () => void;
  /** 厳選中の個体をボックスに登録する。見送りは onRemove */
  onRegister?: () => void;
  /** 開いたときに見せるLv（未実装のLvで順位を見ているとき） */
  initialLv?: number;
}

const LAST_SLOT_LV = SUBSKILL_LEVELS[SUBSKILL_LEVELS.length - 1];

/** 5枠目が開いたことによる伸び。総合に入らないスキルは、回数とスキルLvで出す */
function slotGainText(g: SlotGain, convertible: boolean): string {
  const signed = (n: number, text: string) => (n < 0 ? '−' : '+') + text;
  const parts: string[] = [];
  if (Math.round(Math.abs(g.total)) > 0) parts.push(`総合 ${signed(g.total, f0(Math.abs(g.total)))}（${signed(g.total, f1(Math.abs(g.totalPct)))}%）`);
  if (g.skillLevel > 0) parts.push(`スキルLv +${g.skillLevel}`);
  if (!convertible && Math.abs(g.skillCount) >= 0.05) parts.push(`スキル ${signed(g.skillCount, f1(Math.abs(g.skillCount)))}回`);
  return parts.join('・') || '1日の期待値は変わりません';
}

/** 1匹の画面: Lvを1か所で変えると、判定・期待値・育成のアメが同時に変わる */
export function IvSheet({ data, result, judged, fresh, failed, setSel, onChange, onRemove, onDuplicate, onClose, expMode, onPatchEntry, onSendToTraining, onOpenPlan, onRegister, initialLv }: Props) {
  const e = result.entry;
  const [view, setView] = useState<View>(lastView);
  // スマホだけ「入力」と内訳を切り替える（PCは両方出す）。まだサブスキルを入れていない個体は入力から
  const [editing, setEditing] = useState(() => !!e.check || e.subSkills.every((x) => !x));
  /** お試しのLv。保存データは変えない */
  const [trial, setTrial] = useState<number | null>(editing ? null : initialLv ?? null);
  /** 入力を終えたら戻す予測のLv */
  const resumeLv = useRef<number | null>(initialLv ?? null);
  const [otherLv, setOtherLv] = useState(false);
  const [draft, setDraft] = useState<TrainingDraft>({});
  const [ticket, setTicket] = useState(lastTicket);
  /** この画面の計算に使う前提。キャンチケONは、ここで見るときだけの条件 */
  const expect = useMemo<ExpectSettings>(() => (ticket ? { ...data.expect, campTicket: true } : data.expect), [ticket, data.expect]);

  const trialLv = trial !== null && trial !== e.targetLv ? trial : null;
  const lv = trialLv ?? e.targetLv;
  /** ゲームで未実装のLv。期待値と判定だけを予測で出し、アメは計算しない */
  const future = lv > MAX_LEVEL;
  const choices = levelChoices(e.currentLv, e.targetLv);
  const shown = useMemo<IvEntry>(() => (trialLv === null ? e : { ...e, targetLv: trialLv }), [e, trialLv]);
  const shownResult = useMemo(() => (trialLv === null && !ticket ? result : computeIv(shown, expect)), [trialLv, ticket, result, shown, expect]);

  const slotGain = useMemo(() => (future ? lastSlotGain(shown, expect) : null), [future, shown, expect]);

  /** 保存してある目標Lv・前提とは違う条件で見ている（判定を別に計算する） */
  const other = trialLv !== null || ticket;
  const trialEntries = useMemo(() => (other ? [shown] : []), [other, shown]);
  const trialState = useJudged(trialEntries, expect, data.select).get(e.id);
  const trialJudged = trialState?.fresh ? trialState.judged : undefined;
  const busy = other ? !trialState?.fresh : !fresh;
  // 計算が終わるまでは、目標Lvの判定を薄く出しておく。助言も同じ計算から出して、判定と食い違わないようにする
  const shownJudged = other && trialJudged ? trialJudged : judged;
  const shownEv = shownJudged?.ev;

  /** 好物かどうかと、たねでスキルLvを最大まで上げるかで、判定がどう変わるか */
  const nowSkillLv = shownResult.target?.skillLevel ?? 0;
  const topSkillLv = maxSkillLevel(e.evolveTo || e.pokemon);
  const wantConds = !failed && view === 'judge' && nowSkillLv > 0;
  const canRaise = nowSkillLv < topSkillLv;
  const raises = canRaise && skillLvMatters(e);
  const conds = useMemo(() => (wantConds ? [true, false].flatMap((fav) => (raises ? [false, true] : [false]).map((max) => ({ id: `${fav}|${max}`, fav, max }))) : []), [wantConds, raises]);
  const condEntries = useMemo(() => conds.map((c): IvEntry => ({ ...shown, id: c.id, ...(c.max ? { skillMax: true } : {}) })), [conds, shown]);
  const condExpect = useMemo(() => {
    const by = new Map([true, false].map((fav) => [String(fav), favExpect(shown, expect, fav)]));
    return (x: IvEntry) => by.get(x.id.split('|')[0])!;
  }, [shown, expect]);
  const condStates = useJudged(condEntries, condExpect, data.select);
  const conditions: Conditions | null = conds.length === 0 ? null : {
    skillLvs: raises ? [nowSkillLv, topSkillLv] : [nowSkillLv],
    flat: canRaise && !raises,
    rows: [true, false].map((fav) => ({
      fav,
      cells: conds.filter((c) => c.fav === fav).map((c) => {
        const st = condStates.get(c.id);
        return { ev: st?.fresh ? st.judged?.ev : undefined, now: !c.max && favExpect(shown, expect, fav) === expect };
      }),
    })),
  };

  const row = useMemo(() => (future ? null : previewTraining(data, e, lv, draft)), [future, data, e, lv, draft]);
  const linkedIdx = data.entries.findIndex((t) => t.fromIv === e.id);
  const linked = data.entries[linkedIdx];
  const family = [...new Set(data.entries
    .filter((t) => t.id !== linked?.id && candyFamily(t.pokemon) === candyFamily(e.pokemon))
    .map((t) => POKEMON_BY_KEY.get(t.pokemon)?.name ?? ''))];
  const shortage = row ? row.alloc?.shortageAfter ?? row.candy.shortage : 0;

  const stopEditing = () => { if (editing && resumeLv.current !== null) setTrial(resumeLv.current); setEditing(false); };
  const choose = (v: View) => { lastView = v; setView(v); stopEditing(); };
  const edit = () => {
    if (editing) { stopEditing(); return; }
    resumeLv.current = future ? lv : null;
    setTrial(null);
    setEditing(true);
  };
  const saveTarget = () => { onChange({ targetLv: lv }); setTrial(null); setOtherLv(false); };
  const send = () => { onSendToTraining(shown, draft); setTrial(null); setDraft({}); };

  const total = shownResult.target?.total;
  const values: { key: View; label: string; value: string }[] = [
    { key: 'judge', label: '判定', value: failed ? 'データなし' : !shownEv || busy ? '計算中…' : `${GRADE[shownEv.grade].short} ${scoreText(shownEv)}` },
    { key: 'expect', label: '期待値', value: total === undefined ? '—' : f0(total) },
    { key: 'candy', label: '育成のアメ', value: future ? '—' : !row ? 'なし' : shortage > 0 ? `あと${fmt(shortage)}` : '足りる' },
  ];

  return (
    <div className={'card entry iv-sheet' + (editing ? ' editing' : '')} data-view={view}>
      <div className="entry-head">
        <Moon type={result.type} size={40} />
        <div className="who">
          <strong>{result.name}{e.evolveTo && <span className="evo-to">→ {jaName(e.evolveTo)}</span>}</strong>
          <span className="muted">{[e.memo, result.specialty, result.type ? TYPE_LABEL[result.type] : ''].filter(Boolean).join('・')}</span>
        </div>
        <button type="button" className={'btn edit-btn' + (editing ? '' : ' ghost')} aria-pressed={editing} onClick={edit}><Icon name={editing ? 'check' : 'edit'} />{editing ? '入力を終える' : '入力'}</button>
        <button type="button" className="icon" onClick={onClose} aria-label="閉じる" title="閉じる"><Icon name="close" /></button>
      </div>
      <IvTraits entry={e} lv={lv} />
      <IvCheckBox result={result} onChange={onChange} />
      {onRegister && (
        <div className="decide-row">
          <button type="button" className="btn ghost" onClick={onRemove}>見送る</button>
          <button type="button" className="btn" onClick={onRegister}><Icon name="box" />ボックスに登録</button>
        </div>
      )}

      <div className="sheet-top">
        <div className={'trial' + (trialLv !== null ? ' on' : '')}>
          <div className="lv-chips" role="group" aria-label="Lvを選んで見る">
            {choices.map((x) => (
              <button key={x} type="button" className={lv === x ? 'on' : ''} aria-pressed={lv === x} title={x > MAX_LEVEL ? 'ゲームでは未実装（予測）' : undefined} onClick={() => setTrial(x)}>
                <small>{x > MAX_LEVEL ? '予測' : x === e.currentLv ? '現在' : x === e.targetLv ? '目標' : 'Lv'}</small><b>{x}</b>
              </button>
            ))}
            <button type="button" className={'other' + (choices.includes(lv) ? '' : ' on')} aria-expanded={otherLv} onClick={() => setOtherLv((v) => !v)}>ほか</button>
          </div>
          {otherLv && <NumberInput className="other-lv" label="ほかのLv" value={lv} min={1} max={TRIAL_MAX_LEVEL} onChange={(v) => setTrial(v)} />}
          {trialLv !== null && (
            <div className="trial-note">
              <span>{future ? `予測（Lv${lv}はゲームで未実装・保存なし）` : 'お試し中（保存なし）'}</span>
              {!future && trialLv > e.currentLv && <button type="button" className="link" onClick={saveTarget}>目標をLv{trialLv}にする</button>}
            </div>
          )}
          {lv >= LAST_SLOT_LV && future && (
            <div className="future-note">
              {slotGain
                ? <p>5枠目 <b>{SUBSKILL_JA[slotGain.sub] ?? slotGain.sub}</b>：{slotGainText(slotGain, !!shownResult.target?.convertible)}</p>
                : <p className="warn">5枠目が未入力です。「入力」で入れると伸びが出ます。</p>}
            </div>
          )}
        </div>
        {!failed && (
          <div className={'ticket' + (ticket ? ' on' : '')}>
            <button type="button" role="switch" aria-checked={ticket} onClick={() => { lastTicket = !ticket; setTicket(!ticket); }}>
              <span className="ticket-name">キャンチケ<small>おてつだいの速さ・所持数 1.2倍</small></span>
              <span className="ticket-state">{ticket ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        )}
        <div className="three" role="group" aria-label="内訳の切り替え">
          {values.map((x) => (
            <button key={x.key} type="button" className={'v-' + x.key} aria-pressed={view === x.key && !editing} data-view-on={view === x.key} onClick={() => choose(x.key)}>
              <small>{x.label}</small><b>{x.value}</b>
            </button>
          ))}
        </div>
      </div>

      <div className="sheet-view">
        {view === 'judge' && (failed
          ? <p className="muted">このポケモンの期待値データがまだないため、判定できません。</p>
          : shownEv ? <JudgeDetail ev={shownEv} conditions={conditions} busy={busy} sel={data.select} setSel={setSel}
              items={shownJudged && <ItemAdvice advice={shownJudged} specialty={shownEv.specialty} currentLv={e.currentLv} />} /> : <p className="muted">計算中…</p>)}
        {view === 'expect' && <IvResultPane result={shownResult} trial={trialLv !== null} />}
        {view === 'candy' && (
          <>
            {row
              ? <CandyPlan compact row={row} expMode={expMode} incenseOnGsd={data.settings.incenseOnGsd} napTickets={data.settings.napTickets} familyNames={family}
                  onChange={(p) => (linked ? onPatchEntry(linked.id, p) : setDraft((d) => ({ ...d, ...p })))} />
              : future ? <p className="muted">Lv{MAX_LEVEL}より上は必要なEXPが分からないため、アメは計算できません。</p>
              : <p className="muted">Lv{lv}は今のLv以下なので、アメはいりません。</p>}
            <div className="send-row">
              {linked ? (
                <>
                  <span className="muted small-note">育成リストの{linkedIdx + 1}番目{linked.enabled ? '' : '（OFF）'}</span>
                  <button type="button" className="btn ghost send-btn" onClick={onOpenPlan}>育成計画で見る</button>
                </>
              ) : row && (
                <button type="button" className="btn send-btn" onClick={send}>{trialLv !== null ? `目標をLv${trialLv}にして` : ''}{onRegister ? '登録し、' : ''}育成リストへ送る</button>
              )}
            </div>
          </>
        )}
      </div>

      <div className="sheet-input">
        <IvInputPane result={result} onRemove={onRemove} onDuplicate={onDuplicate}
          onChange={(p) => { if ('targetLv' in p || 'currentLv' in p) setTrial(null); onChange(p); }} />
      </div>
    </div>
  );
}
