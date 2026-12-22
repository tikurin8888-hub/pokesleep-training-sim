import type { ReactNode } from 'react';
import type { PokemonType } from '../data/types';
import { TYPE_MARK } from '../data/typeMark';

interface Props {
  type: PokemonType | null | undefined;
  /** 輪の長さ（0〜1）。省略すると輪は出さない */
  ratio?: number;
  size?: number;
  /** 右上の小さい印（判定・順位など） */
  badge?: ReactNode;
  badgeClass?: string;
}

/** タイプ色の丸＋漢字1文字。まわりの輪で割合を表す */
export function Moon({ type, ratio = 0, size = 44, badge, badgeClass = '' }: Props) {
  const mark = type ? TYPE_MARK[type] : { kanji: '？', color: '#a3b6bd' };
  const c = size / 2;
  const r = c - 2;
  const len = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  return (
    <span className="moon" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={c} cy={c} r={r} fill="none" stroke="var(--track)" strokeWidth="3" />
        {p > 0 && (
          <circle cx={c} cy={c} r={r} fill="none" stroke={mark.color} strokeWidth="3" strokeLinecap="round"
            strokeDasharray={`${len * p} ${len}`} transform={`rotate(-90 ${c} ${c})`} />
        )}
        <circle cx={c} cy={c} r={c - 6} fill={mark.color} />
      </svg>
      <span className="moon-kanji" aria-hidden="true">{mark.kanji}</span>
      {badge != null && <span className={'moon-badge ' + badgeClass}>{badge}</span>}
    </span>
  );
}
