import { useState, type ReactNode } from 'react';
import { newIvEntry, type IvEntry } from '../model';
import { explainError, readScreenshot, toIvEntry } from '../lib/screenshot';
import { PokemonPicker } from './PokemonPicker';
import { ShotButtons, type Reading } from './ShotButtons';

interface Props {
  onPick: (key: string) => void;
  /** 読み取れた1匹。total は一度に選んだ枚数 */
  onShot: (iv: IvEntry, total: number) => void;
  onShotsDone?: () => void;
  children?: ReactNode;
}

/** ポケモンを名前かスクショ（写真を選ぶ・コピーした画像を貼り付ける）で追加する欄 */
export function AddRow({ onPick, onShot, onShotsDone, children }: Props) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const readFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setErrors([]);
    setReading({ done: 0, total: files.length });
    const errs: string[] = [];
    for (let i = 0; i < files.length; i++) {
      try {
        const r = await readScreenshot(files[i], (stage) => setReading({ done: i, total: files.length, stage }));
        if (!r.speciesName && !(r.mainSkill && r.nature)) {
          errs.push(`${files[i].name}: ポケモンの詳細画面として読み取れませんでした`);
        } else {
          const { entry, warnings } = toIvEntry(r);
          onShot(newIvEntry(entry.pokemon, { ...entry, check: warnings }), files.length);
        }
      } catch (err) {
        errs.push(`${files[i].name}: ${explainError(err)}`);
        if (/無料枠|有効になっていない|未設定|App Check/.test(errs[errs.length - 1])) break;
      }
      setReading({ done: i + 1, total: files.length });
    }
    setErrors(errs);
    setReading(null);
    onShotsDone?.();
  };

  return (
    <>
      <div className="bulk add-row">
        <PokemonPicker onPick={onPick} />
        <ShotButtons reading={reading} label="スクショから追加（複数可）" text={<>スクショ<span className="long">から追加（複数可）</span></>}
          onFiles={readFiles} onError={(m) => setErrors(m ? [m] : [])} />
        {children}
      </div>
      {errors.length > 0 && (
        <div className="card warn-box">
          {errors.map((m, i) => <div key={i}>{m}</div>)}
          <button type="button" className="link" onClick={() => setErrors([])}>閉じる</button>
        </div>
      )}
    </>
  );
}
