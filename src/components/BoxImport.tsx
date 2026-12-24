import { useState } from 'react';
import { boxOf, type AppData } from '../model';
import { POKEMON } from '../data/pokemon';
import { TYPE_COLOR } from '../data/types';

/** ボックスの個体を選んで、まとめて育成リストに入れる。すでに入っている個体は選べない */
export function BoxImport({ data, onImport }: { data: AppData; onImport: (ids: string[]) => void }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const linked = new Set(data.entries.map((e) => e.fromIv));
  const box = boxOf(data.ivEntries);
  const free = box.filter((iv) => !linked.has(iv.id));
  const done = box.filter((iv) => linked.has(iv.id));
  // 選んだあとに同期などで消えた・取り込まれた個体は数えない
  const ids = free.filter((iv) => picked.has(iv.id)).map((iv) => iv.id);
  const toggle = (id: string) => setPicked((s) => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="card import-list">
      <p className="note">取り込みたいポケモンを選んでください（複数可）。上にいるものほど優先順位が高くなります。ポケモン・Lv・メモ・性格のEXP補正をコピーします。</p>
      {free.length === 0 ? <p className="muted">ボックスのポケモンは全部取り込み済みです。</p> : (
        <div className="bulk">
          <button type="button" disabled={ids.length === free.length} onClick={() => setPicked(new Set(free.map((iv) => iv.id)))}>全部選ぶ</button>
          <button type="button" disabled={ids.length === 0} onClick={() => setPicked(new Set())}>選択を外す</button>
        </div>
      )}
      <ul>
        {[...free, ...done].map((iv) => {
          const p = POKEMON.find((x) => x.key === iv.pokemon);
          const already = linked.has(iv.id);
          return (
            <li key={iv.id}>
              <label className={'import-row' + (already ? ' done' : '')}>
                <input type="checkbox" checked={already || picked.has(iv.id)} disabled={already} onChange={() => toggle(iv.id)} />
                {p && <span className="type-dot" style={{ background: TYPE_COLOR[p.type] }} />}
                <span className="grow">{p?.name ?? iv.pokemon} <small className="muted">Lv{iv.currentLv}→{iv.targetLv}{iv.memo ? `・${iv.memo}` : ''}</small></span>
                {already && <small className="muted">取り込み済み</small>}
              </label>
            </li>
          );
        })}
      </ul>
      {free.length > 0 && (
        <div className="import-go">
          <button type="button" className="btn" disabled={ids.length === 0} onClick={() => onImport(ids)}>
            {ids.length > 0 ? `${ids.length}匹を取り込む` : 'ポケモンを選んでください'}
          </button>
        </div>
      )}
    </div>
  );
}
