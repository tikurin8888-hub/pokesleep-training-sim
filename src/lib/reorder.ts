/** i 番目を to 番目へ移す。間のものは1つずつずれる。範囲外や同じ場所なら元の配列をそのまま返す */
export function moveItem<T>(list: T[], i: number, to: number): T[] {
  if (i < 0 || i >= list.length || to < 0 || to >= list.length || to === i) return list;
  const c = [...list];
  const [x] = c.splice(i, 1);
  c.splice(to, 0, x);
  return c;
}

/** 指の位置に一番近いマスの番号。すき間や、最後の行の空いた所でも決まる */
export function nearestCell(cells: { left: number; top: number; width: number; height: number }[], x: number, y: number): number {
  let best = -1;
  let min = Infinity;
  cells.forEach((c, i) => {
    const d = Math.hypot(x - (c.left + c.width / 2), y - (c.top + c.height / 2));
    if (d < min) { min = d; best = i; }
  });
  return best;
}

/** 画面の端（edge px 以内）に指があるとき、1コマで何px送るか。端に近いほど速い。上が負 */
export function edgeScroll(y: number, top: number, bottom: number, edge = 70, max = 12): number {
  if (y < top + edge) return -Math.ceil(Math.min(1, (top + edge - y) / edge) * max);
  if (y > bottom - edge) return Math.ceil(Math.min(1, (y - bottom + edge) / edge) * max);
  return 0;
}
