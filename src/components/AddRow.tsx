import { useEffect, useRef, useState, type ReactNode } from 'react';
import { newIvEntry, type IvEntry } from '../model';
import { pastedImages, readClipboardImages } from '../lib/clipboard';
import { explainError, readScreenshot, toIvEntry } from '../lib/screenshot';
import { Icon } from './Icon';
import { PokemonPicker } from './PokemonPicker';

interface Props {
  onPick: (key: string) => void;
  /** 読み取れた1匹。total は一度に選んだ枚数 */
  onShot: (iv: IvEntry, total: number) => void;
  onShotsDone?: () => void;
  children?: ReactNode;
}

/** ポケモンを名前かスクショ（写真を選ぶ・コピーした画像を貼り付ける）で追加する欄 */
export function AddRow({ onPick, onShot, onShotsDone, children }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<{ done: number; total: number; stage?: string } | null>(null);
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
  const pasteFromButton = async () => {
    setErrors([]);
    let files: File[];
    try { files = await readClipboardImages(); } catch (err) { setErrors([(err as Error).message]); return; }
    readFiles(files);
  };
  // PCでは Ctrl+V でも貼り付けられる（文字の貼り付けはそのまま通す）
  useEffect(() => {
    const onPaste = (ev: ClipboardEvent) => {
      const files = pastedImages(ev.clipboardData);
      if (files.length === 0 || reading) return;
      ev.preventDefault();
      readFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });

  return (
    <>
      <div className="bulk add-row">
        <PokemonPicker onPick={onPick} />
        <button type="button" className="shot-btn" disabled={!!reading} aria-label={reading ? undefined : 'スクショから追加（複数可）'} onClick={() => fileRef.current?.click()}>
          <Icon name="camera" />{reading ? `読み取り中… ${reading.done}/${reading.total}${reading.stage ? `（${reading.stage}）` : ''}` : <span>スクショ<span className="long">から追加（複数可）</span></span>}
        </button>
        {!reading && (
          <button type="button" className="shot-btn" aria-label="コピーしたスクショを貼り付け" title="コピーしたスクショを貼り付け（Ctrl+V でも可）" onClick={pasteFromButton}>
            <Icon name="paste" /><span>貼り付け</span>
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden
          onChange={(ev) => { const fs = Array.from(ev.target.files ?? []); ev.target.value = ''; readFiles(fs); }} />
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
