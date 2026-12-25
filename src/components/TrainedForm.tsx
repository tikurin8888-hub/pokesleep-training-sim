import { useMemo, useState } from 'react';
import type { AppData, Entry } from '../model';
import { defaultEvolutionTarget } from '../data/evolution';
import { MAX_LEVEL, SIZES, type CandyCounts } from '../lib/calc';
import { POKEMON_BY_KEY, fmt } from '../lib/compute';
import { applyTraining, countsAsBoost, reachableLv, shortOf, trainCost } from '../lib/train';
import { NumberInput } from './NumberInput';

interface Props {
  data: AppData;
  entry: Entry;
  onApply: (next: AppData, text: string) => void;
  onClose: () => void;
}

const parts = (c: CandyCounts, name: string) => [...SIZES].reverse().filter((s) => c[s] > 0).map((s) => `${name}${s} ${c[s]}個`);

/** ゲームで上げたLvを確かめて、Lv・進化・アメ・かけらをまとめて直す */
export function TrainedForm({ data, entry: e, onApply, onClose }: Props) {
  const [first] = useState(() => reachableLv(data, e));
  const [lv, setLv] = useState(first);
  const [usedCandy, setUsedCandy] = useState(true);
  const [evolved, setEvolved] = useState(!!e.evolve && first === e.targetLv);
  const cost = useMemo(() => trainCost(data, e.id, { lv, evolved }), [data, e.id, lv, evolved]);
  if (!cost) return null;

  const short = shortOf(cost);
  const { ownedShards, useUniversal, useTypeCandy } = data.settings;
  const from = POKEMON_BY_KEY.get(e.pokemon);
  const evoKey = e.evolve && from ? e.evolveTo ?? defaultEvolutionTarget(from) : null;
  const evoName = evoKey ? POKEMON_BY_KEY.get(evoKey)?.name : undefined;
  const used = [
    ...((cost.candy.ownUsed ?? 0) > 0 ? [`手持ちアメ ${fmt(cost.candy.ownUsed!)}個`] : []),
    ...(cost.alloc ? [...parts(cost.alloc.type, 'タイプアメ'), ...parts(cost.alloc.universal, '万能アメ')] : []),
    ...(cost.candy.shards > 0 && ownedShards > 0 ? [`かけら ${fmt(Math.min(ownedShards, cost.candy.shards))}`] : []),
  ];
  const nothing = lv === e.currentLv && !evolved;
  const done = lv >= e.targetLv && (!e.evolve || evolved);
  const name = from?.name ?? e.pokemon;

  return (
    <div className="trained">
      <NumberInput label="上げた後のLv" value={lv} min={e.currentLv} max={MAX_LEVEL} onChange={(v) => setLv(v ?? e.currentLv)} />
      {e.evolve && <label className="check"><input type="checkbox" checked={evolved} onChange={(ev) => setEvolved(ev.target.checked)} />進化もさせた{evoName && `（${evoName}）`}</label>}
      <label className="check"><input type="checkbox" checked={usedCandy} onChange={(ev) => setUsedCandy(ev.target.checked)} />アメとかけらを使った<small className="muted">（睡眠で上がったときは外す）</small></label>
      {usedCandy && !nothing && (
        <>
          <p className="note">在庫から減らす数: {used.length > 0 ? used.join('、') : 'なし'}{cost.alloc && cost.alloc.waste > 0 ? `（余り${cost.alloc.waste}個は手持ちアメに足します）` : ''}</p>
          {countsAsBoost(data, e) && cost.candy.levelCandy > 0 && <p className="note">アメブの「使った数」に{fmt(cost.candy.levelCandy)}個足します。</p>}
          {short > 0 && <p className="note warn">入力してある在庫では、アメが{fmt(short)}個足りません。{!useUniversal || !useTypeCandy ? '「アメ在庫」でオフにしている万能アメ・タイプアメは減らしません。' : ''}</p>}
          {ownedShards > 0 && ownedShards < cost.candy.shards && <p className="note warn">入力してあるかけらより{fmt(cost.candy.shards - ownedShards)}多く使う計算です。</p>}
        </>
      )}
      <p className="note">{done ? `目標に届くので、育成リストから外します。${e.fromIv ? 'ボックスのLvも変わります。' : ''}` : e.fromIv ? 'ボックスのLvも変わります。' : ''}</p>
      <div className="trained-btns">
        <button type="button" className="btn" disabled={nothing} onClick={() => onApply(
          applyTraining(data, e.id, { lv, evolved, usedCandy }),
          `${name}をLv${lv}${evolved && evoName ? `・${evoName}` : ''}にしました${done ? '（育成リストから外しました）' : ''}`,
        )}>反映する</button>
        <button type="button" className="btn ghost" onClick={onClose}>やめる</button>
      </div>
    </div>
  );
}
