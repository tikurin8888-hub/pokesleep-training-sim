/** 入力された文字から数字を取り出す（全角や「1,803」も読む）。数字がなければ null */
export function readNumber(text: string): number | null {
  const m = text.normalize('NFKC').replace(/[,\s]/g, '').match(/-?\d+/);
  return m ? parseInt(m[0], 10) : null;
}
