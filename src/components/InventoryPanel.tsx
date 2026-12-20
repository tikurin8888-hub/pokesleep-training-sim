import { useState } from 'react';
import type { Inventory, Settings } from '../model';
import { ALL_TYPES, TYPE_COLOR, TYPE_LABEL, type PokemonType } from '../data/types';
import { CANDY_VALUE, SIZES, type CandyCounts } from '../lib/calc';
import { NumberInput } from './NumberInput';

interface Props {
  inventory: Inventory;
  remaining: Inventory;
  settings: Settings;
  onInventory: (inv: Inventory) => void;
  onSettings: (patch: Partial<Settings>) => void;
}

const total = (c: CandyCounts | undefined, v: Record<'S' | 'M' | 'L', number>) => (c ? c.S * v.S + c.M * v.M + c.L * v.L : 0);

export function InventoryPanel({ inventory, remaining, settings, onInventory, onSettings }: Props) {
  const [showAllTypes, setShowAllTypes] = useState(false);
  const typesWithStock = ALL_TYPES.filter((t) => total(inventory.type[t], CANDY_VALUE.type) > 0);
  const visibleTypes = showAllTypes ? ALL_TYPES : typesWithStock;

  const setUni = (s: 'S' | 'M' | 'L', v: number) => onInventory({ ...inventory, universal: { ...inventory.universal, [s]: v } });
  const setType = (t: PokemonType, s: 'S' | 'M' | 'L', v: number) => {
    const cur = inventory.type[t] ?? { S: 0, M: 0, L: 0 };
    onInventory({ ...inventory, type: { ...inventory.type, [t]: { ...cur, [s]: v } } });
  };

  return (
    <div className="card inventory">
      <div className="inv-block">
        <label className="check">
          <input type="checkbox" checked={settings.useUniversal} onChange={(e) => onSettings({ useUniversal: e.target.checked })} />
          <b>万能アメを使う</b>
          <small>（S=3個・M=20個・L=100個分）</small>
        </label>
        <div className="inv-row">
          {SIZES.map((s) => (
            <div key={s} className="inv-cell">
              <NumberInput label={`万能アメ${s}`} value={inventory.universal[s]} max={9999} onChange={(v) => setUni(s, v ?? 0)} />
              {settings.useUniversal && <small className="left">残り {remaining.universal[s]}</small>}
            </div>
          ))}
        </div>
      </div>

      <div className="inv-block">
        <label className="check">
          <input type="checkbox" checked={settings.useTypeCandy} onChange={(e) => onSettings({ useTypeCandy: e.target.checked })} />
          <b>タイプアメを使う</b>
          <small>（S=4個・M=25個・L=125個分／同じタイプのポケモンに優先して使用）</small>
        </label>
        {visibleTypes.map((t) => (
          <div key={t} className="type-inv">
            <span className="type-badge" style={{ background: TYPE_COLOR[t] }}>{TYPE_LABEL[t]}</span>
            <div className="inv-row">
              {SIZES.map((s) => (
                <div key={s} className="inv-cell">
                  <NumberInput label={s} value={inventory.type[t]?.[s] ?? 0} max={9999} onChange={(v) => setType(t, s, v ?? 0)} />
                  {settings.useTypeCandy && <small className="left">残り {remaining.type[t]?.[s] ?? 0}</small>}
                </div>
              ))}
            </div>
          </div>
        ))}
        <button type="button" className="link" onClick={() => setShowAllTypes(!showAllTypes)}>
          {showAllTypes ? '在庫のあるタイプだけ表示' : '＋ タイプアメを入力（全18タイプを表示）'}
        </button>
      </div>
    </div>
  );
}
