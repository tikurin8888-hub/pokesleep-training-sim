import { describe, expect, it } from 'vitest';
import { pastedImages, readClipboardImages } from './clipboard';

const item = (...types: string[]) => ({ types, getType: async (type: string) => new Blob(['x'], { type }) }) as unknown as ClipboardItem;
const clip = (...items: ClipboardItem[]) => ({ read: async () => items });

describe('コピーした画像の貼り付け', () => {
  it('画像だけを取り出す', async () => {
    const files = await readClipboardImages(clip(item('text/html', 'image/png')));
    expect(files.map((f) => [f.name, f.type])).toEqual([['貼り付けた画像', 'image/png']]);
  });
  it('複数枚なら番号を付ける', async () => {
    const files = await readClipboardImages(clip(item('image/png'), item('text/plain'), item('image/jpeg')));
    expect(files.map((f) => f.name)).toEqual(['貼り付けた画像1', '貼り付けた画像2']);
  });
  it('画像がない・許可されない・使えないときは理由を伝える', async () => {
    await expect(readClipboardImages(clip(item('text/plain')))).rejects.toThrow('コピーした画像がありません');
    await expect(readClipboardImages({ read: async () => { throw new DOMException('x', 'NotAllowedError'); } })).rejects.toThrow('許可されませんでした');
    await expect(readClipboardImages({} as Clipboard)).rejects.toThrow('ボタンから貼り付けできません');
  });
  it('文字の貼り付けは対象にしない', () => {
    expect(pastedImages(null)).toEqual([]);
    expect(pastedImages({ files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } as unknown as DataTransfer)).toEqual([]);
  });
});
