import { describe, expect, it } from 'vitest';
import { edgeScroll, moveItem, nearestCell } from './reorder';

describe('moveItem', () => {
  const list = ['a', 'b', 'c', 'd'];
  it('前へも後ろへも動かせ、間のものは1つずつずれる', () => {
    expect(moveItem(list, 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  });
  it('同じ場所や範囲外なら何も変えない', () => {
    for (const [i, to] of [[1, 1], [-1, 0], [0, 4], [0, -1]]) expect(moveItem(list, i, to)).toBe(list);
  });
});

describe('nearestCell', () => {
  // 2列、最後の行は1つだけ
  const cells = [[0, 0], [50, 0], [0, 50]].map(([left, top]) => ({ left, top, width: 46, height: 46 }));
  it('マスの上ならその番号、最後の行の空いた所なら近いマス', () => {
    expect(nearestCell(cells, 60, 10)).toBe(1);
    expect(nearestCell(cells, 55, 90)).toBe(2);
    expect(nearestCell([], 0, 0)).toBe(-1);
  });
});

describe('edgeScroll', () => {
  it('端の近くだけ、端に近いほど速く送る', () => {
    expect(edgeScroll(400, 100, 700)).toBe(0);
    expect(edgeScroll(100, 100, 700)).toBe(-12);
    expect(edgeScroll(690, 100, 700)).toBeGreaterThan(edgeScroll(640, 100, 700));
  });
});
