import type { Settings } from '../model';
import { fmt } from '../lib/compute';
import { NumberInput } from './NumberInput';

interface Props {
  settings: Settings;
  /** リストのONのポケモンが、アメブで使うアメ */
  candy: number;
  left: number | null;
  onSettings: (patch: Partial<Settings>) => void;
}

/** アメブの上限から、ほかのポケモンに使える数を出す */
export function BoostLimit({ settings: s, candy, left, onSettings }: Props) {
  const used = s.boostUsed ?? 0;
  return (
    <div className="card boost-limit">
      <h3>アメブの残り個数</h3>
      <div className="boost-inputs">
        <NumberInput label="上限（期間の合計）" value={s.boostLimit ?? null} allowEmpty placeholder="例: 1000" max={99999} step={100} onChange={(v) => onSettings({ boostLimit: v })} />
        <NumberInput label="もう使った数" value={used} max={99999} step={10} onChange={(v) => onSettings({ boostUsed: v ?? 0 })} />
      </div>
      {left != null && (
        <p className="boost-sum">{fmt(s.boostLimit!)} − 使った {fmt(used)} − リスト {fmt(candy)} ＝ <b className={left < 0 ? 'warn' : 'ok'}>{left < 0 ? `${fmt(-left)}個 超過` : `残り ${fmt(left)}個`}</b></p>
      )}
      <p className="note">リストは、ONで「アメブ」を選んだポケモンの分です。進化に使うアメは数えません。上限を入れておくと、「育成した」で使った数が自動で増えます。次のアメブでは0に戻してください。</p>
    </div>
  );
}
