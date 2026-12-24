import { useEffect, useRef, type ReactNode } from 'react';
import { pastedImages, readClipboardImages } from '../lib/clipboard';
import { Icon } from './Icon';

export interface Reading { done: number; total: number; stage?: string }

interface Props {
  reading: Reading | null;
  /** 読み上げ用の説明と、ボタンの文字 */
  label: string;
  text: ReactNode;
  onFiles: (files: File[]) => void;
  /** 貼り付けられなかったときの説明。空なら前の説明を消す */
  onError: (message: string) => void;
}

/** スクショを写真から選ぶボタンと、コピーした画像を貼り付けるボタン（Ctrl+V も可） */
export function ShotButtons({ reading, label, text, onFiles, onError }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const pasteFromButton = async () => {
    onError('');
    let files: File[];
    try { files = await readClipboardImages(); } catch (err) { onError((err as Error).message); return; }
    onFiles(files);
  };
  // PCでは Ctrl+V でも貼り付けられる（文字の貼り付けはそのまま通す）
  useEffect(() => {
    const onPaste = (ev: ClipboardEvent) => {
      const files = pastedImages(ev.clipboardData);
      if (files.length === 0 || reading) return;
      ev.preventDefault();
      onFiles(files);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });
  return (
    <>
      <button type="button" className="shot-btn" disabled={!!reading} aria-label={reading ? undefined : label} onClick={() => fileRef.current?.click()}>
        <Icon name="camera" />{reading ? `読み取り中… ${reading.done}/${reading.total}${reading.stage ? `（${reading.stage}）` : ''}` : <span>{text}</span>}
      </button>
      {!reading && (
        <button type="button" className="shot-btn" aria-label="コピーしたスクショを貼り付け" title="コピーしたスクショを貼り付け（Ctrl+V でも可）" onClick={pasteFromButton}>
          <Icon name="paste" /><span>貼り付け</span>
        </button>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden
        onChange={(ev) => { const fs = Array.from(ev.target.files ?? []); ev.target.value = ''; onFiles(fs); }} />
    </>
  );
}
