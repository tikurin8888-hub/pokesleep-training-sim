import { toPng } from 'html-to-image';
import { localDate } from './localDate';

/** 要素をPNGにして保存（スマホは共有シート、PCはダウンロード） */
export async function saveNodeAsPng(node: HTMLElement, prefix = 'pokesleep') {
  // capturing 中は端末の標準フォントで描く（Webフォントを画像に埋め込むと重いため）
  node.classList.add('capturing');
  try {
    const url = await toPng(node, { pixelRatio: 2, backgroundColor: '#172730', skipFonts: true });
    const name = `${prefix}-${localDate()}.png`;
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], name, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (/iPhone|iPad|Android/i.test(navigator.userAgent) && nav.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] }).catch(() => {});
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
    }
  } finally {
    node.classList.remove('capturing');
  }
}
