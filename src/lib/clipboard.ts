// コピーした画像（スクショ）をクリップボードから取り出す

const toFile = (blob: Blob, i: number, total: number) =>
  new File([blob], total > 1 ? `貼り付けた画像${i + 1}` : '貼り付けた画像', { type: blob.type });

/** 貼り付け操作（Ctrl+V など）に含まれる画像 */
export function pastedImages(data: DataTransfer | null): File[] {
  const images = Array.from(data?.files ?? []).filter((f) => f.type.startsWith('image/'));
  return images.map((f, i) => toFile(f, i, images.length));
}

/** クリップボードの画像を読む。使えないとき・画像がないときは、利用者に見せる文言のエラーを投げる */
export async function readClipboardImages(clipboard: Pick<Clipboard, 'read'> | undefined = navigator.clipboard): Promise<File[]> {
  if (!clipboard?.read) throw new Error('このブラウザではボタンから貼り付けできません。PCなら Ctrl+V（Macは ⌘V）で貼り付けられます。');
  let blobs: Blob[];
  try {
    const items = await clipboard.read();
    blobs = (await Promise.all(items.map((item) => {
      const type = item.types.find((t) => t.startsWith('image/'));
      return type ? item.getType(type) : null;
    }))).filter((b) => b !== null);
  } catch (err) {
    if (err instanceof Error && err.name === 'NotAllowedError') {
      throw new Error('貼り付けが許可されませんでした。もう一度「貼り付け」を押し、確認が出たら「ペースト」か「許可」を選んでください。', { cause: err });
    }
    throw new Error('コピーした画像を読み取れませんでした。もう一度コピーしてから試してください。', { cause: err });
  }
  if (blobs.length === 0) throw new Error('コピーした画像がありません。スクショをコピーしてから「貼り付け」を押してください。');
  return blobs.map((b, i) => toFile(b, i, blobs.length));
}
