import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData, entryFromIv, newIvEntry } from '../model';
import { LOCAL_KEY, addLocalBackup, loadLocal, loadLocalBackups, newerFromOtherTab, normalize, saveLocal } from './storage';

/** 容量（文字数）に限りのある localStorage */
class Store {
  map = new Map<string, string>();
  limit = Infinity;
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) {
    const rest = [...this.map].reduce((a, [key, x]) => a + (key === k ? 0 : x.length), 0);
    if (rest + v.length > this.limit) throw new Error('QuotaExceededError');
    this.map.set(k, v);
  }
  removeItem(k: string) { this.map.delete(k); }
}
let store: Store;
beforeEach(() => { store = new Store(); vi.stubGlobal('localStorage', store); });
afterEach(() => { vi.unstubAllGlobals(); });

const sample = () => ({ ...emptyData(), ivEntries: [newIvEntry('Pikachu', { currentLv: 20 })], updatedAt: 5 });

describe('この端末への保存', () => {
  it('空きが足りなければ、控えを減らして今のデータを保存する', () => {
    const d = sample();
    addLocalBackup(d, 'a'); addLocalBackup(d, 'b');
    store.limit = [...store.map.values()].join('').length + 10;
    expect(saveLocal(d)).toBe(true);
    expect(loadLocal()).toEqual(d);
    expect(loadLocalBackups().length).toBeLessThan(2);
  });
  it('控えを減らしても足りなければ false を返し、例外は出さない', () => {
    store.limit = 10;
    expect(saveLocal(sample())).toBe(false);
  });
  it('読めないデータは、消さずに別の場所へ残す', () => {
    store.setItem(LOCAL_KEY, '{"entries":[');
    expect(loadLocal()).toEqual(emptyData());
    saveLocal(sample());
    expect([...store.map.values()]).toContain('{"entries":[');
  });
});

describe('normalize', () => {
  it('正しいデータはそのまま', () => {
    const d = sample();
    d.entries = [entryFromIv(d.ivEntries[0])];
    expect(normalize(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it('壊れた行は捨て、欠けた数字や配列は補う', () => {
    const iv = { ...newIvEntry('Pikachu'), currentLv: null, subSkills: undefined };
    const d = normalize({ ivEntries: [null, 'x', { id: 1 }, iv], entries: [{ ...entryFromIv(newIvEntry('Pikachu')), ownCandy: null }] } as never);
    expect(d.ivEntries).toHaveLength(1);
    expect(d.ivEntries[0]).toMatchObject({ currentLv: 1, targetLv: 30, subSkills: [null, null, null, null, null] });
    expect(d.entries[0].ownCandy).toBe(0);
  });
});

describe('同じブラウザの別の画面', () => {
  const now = { ...emptyData(), updatedAt: 4 };
  it('新しいデータだけを受け取る', () => {
    const newValue = JSON.stringify(sample());
    expect(newerFromOtherTab({ key: LOCAL_KEY, newValue }, now)?.ivEntries).toHaveLength(1);
    expect(newerFromOtherTab({ key: LOCAL_KEY, newValue }, { ...now, updatedAt: 5 })).toBeNull();
    expect(newerFromOtherTab({ key: 'ほか', newValue }, now)).toBeNull();
    expect(newerFromOtherTab({ key: LOCAL_KEY, newValue: null }, now)).toBeNull();
  });
});
