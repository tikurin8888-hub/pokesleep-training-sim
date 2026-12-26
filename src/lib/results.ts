// 時間のかかる計算の結果を、この端末に覚えておく置き場。
// 次に開いたとき、内容も設定も変わっていないものは計算し直さない。
// 消えても計算し直せば同じになるので、クラウドには送らず、読み書きに失敗しても困らないように作る。

/** 計算のプログラムやポケモンのデータを変えると変わる番号（vite.config.ts で作る）。古い結果を使わないため */
declare const __CALC_ID__: string;

const DB = 'pokesleep-training-sim:results';
const STORE = 'results';
const KEY = 'all';
/** 使っていない古い結果も、この数までは残す（入力を戻したときにすぐ出せる） */
const KEEP = 500;
/** 端末の読み込みがこれより遅ければ、待たずに計算する */
const TIMEOUT = 500;

interface Saved { calc: string; items: Map<string, unknown> }

/** 使った順に並ぶ */
let items = new Map<string, unknown>();
const used = new Set<string>();

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function read(): Promise<void> {
  const db = await open();
  const saved = await new Promise<Saved | undefined>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(KEY);
    req.onsuccess = () => resolve(req.result as Saved | undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  // 読み込みを待つ間に計算したものがあれば、そちらを後（新しいほう）に置く
  if (saved?.calc === __CALC_ID__) items = new Map([...saved.items, ...items]);
}

let loading: Promise<void> | null = null;
/** 覚えてある結果を読み込む。何度呼んでも1回だけ。失敗しても待たせない */
export const loadResults = (): Promise<void> => (loading ??= typeof indexedDB === 'undefined'
  ? Promise.resolve()
  : Promise.race([read().catch(() => {}), new Promise<void>((r) => { setTimeout(r, TIMEOUT); })]));

let timer: ReturnType<typeof setTimeout> | undefined;
async function write() {
  clearTimeout(timer);
  timer = undefined;
  for (const key of items.keys()) {
    if (items.size <= KEEP) break;
    if (!used.has(key)) items.delete(key);
  }
  try {
    const db = await open();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ calc: __CALC_ID__, items } satisfies Saved, KEY);
    tx.oncomplete = tx.onabort = () => db.close();
  } catch { /* 覚えられなくても、次に開いたとき計算するだけ */ }
}

export function getResult<T>(key: string): T | undefined {
  const v = items.get(key) as T | undefined;
  if (v !== undefined) used.add(key);
  return v;
}

export function setResult(key: string, value: unknown) {
  items.delete(key);
  items.set(key, value);
  used.add(key);
  if (typeof indexedDB !== 'undefined') timer ??= setTimeout(write, 1000);
}

// すぐ閉じても残るように、画面を離れるときに書く
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) void write(); });
}

/** 長い設定を短い目印にする（53ビット。cyrb53） */
export function hash(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
