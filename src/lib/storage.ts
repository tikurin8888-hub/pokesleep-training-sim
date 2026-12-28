import { emptyData, defaultSettings, defaultExpectSettings, defaultSelectSettings, defaultCookPlan, defaultSwapPlan, defaultBestPlan, defaultEventPlan, type AppData } from '../model';
import { firebaseConfig } from '../firebase-config';
import type { SyncMeta } from './sync';

const LOCAL_KEY = 'pokesleep-training-sim:v1';

export function loadLocal(): AppData {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return emptyData();
    return normalize(JSON.parse(raw));
  } catch {
    return emptyData();
  }
}

export function saveLocal(data: AppData) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
}

export function normalize(d: Partial<AppData> | null | undefined): AppData {
  const base = emptyData();
  if (!d) return base;
  return {
    version: 1,
    entries: Array.isArray(d.entries) ? d.entries : [],
    ivEntries: Array.isArray(d.ivEntries) ? d.ivEntries : [],
    expect: (() => {
      const ex = { ...defaultExpectSettings(), ...(d.expect ?? {}) };
      if (!(ex.tapMinutes > 0)) ex.tapMinutes = 180; // 「タップしない」は廃止
      return ex;
    })(),
    select: { ...defaultSelectSettings(), ...(d.select ?? {}) },
    cook: { ...defaultCookPlan(), ...(d.cook ?? {}) },
    swap: { ...defaultSwapPlan(), ...(d.swap ?? {}) },
    best: { ...defaultBestPlan(), ...(d.best ?? {}), event: { ...defaultEventPlan(), ...(d.best?.event ?? {}) } },
    inventory: {
      universal: { ...base.inventory.universal, ...(d.inventory?.universal ?? {}) },
      type: { ...(d.inventory?.type ?? {}) },
    },
    settings: { ...defaultSettings(), ...(d.settings ?? {}) },
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
  };
}

// ---------------------------------------------------------------- 前の状態の控え（この端末）

export interface Backup { id: string; savedAt: number; reason: string; data: AppData }

const BACKUP_KEY = 'pokesleep-training-sim:backups';
const MAX_LOCAL_BACKUPS = 5;

export function loadLocalBackups(): Backup[] {
  try {
    const list = JSON.parse(localStorage.getItem(BACKUP_KEY) ?? '[]') as Backup[];
    return list.map((b) => ({ ...b, data: normalize(b.data) }));
  } catch {
    return [];
  }
}

/** 今のデータを置き換える前に、この端末に控えを残す。容量が足りなければ古い控えから減らす */
export function addLocalBackup(data: AppData, reason: string) {
  const savedAt = Date.now();
  let list = [{ id: `local-${savedAt}`, savedAt, reason, data }, ...loadLocalBackups()].slice(0, MAX_LOCAL_BACKUPS);
  while (list.length > 0) {
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(list)); return; } catch { list = list.slice(0, -1); }
  }
}

// ---- 最後にクラウドとそろった版（ログインした人ごと）

const SYNC_KEY = 'pokesleep-training-sim:sync';

export function loadSyncMeta(uid: string): SyncMeta | null {
  try {
    const m = JSON.parse(localStorage.getItem(SYNC_KEY) ?? 'null') as (SyncMeta & { uid: string }) | null;
    return m?.uid === uid ? { base: m.base, pushed: m.pushed } : null;
  } catch {
    return null;
  }
}
export const storeSyncMeta = (uid: string, m: SyncMeta) => localStorage.setItem(SYNC_KEY, JSON.stringify({ uid, ...m }));

// ---------------------------------------------------------------- クラウド（Firebase）

export const cloudAvailable = firebaseConfig != null;

export interface CloudUser {
  uid: string;
  name: string | null;
  email: string | null;
  photo: string | null;
}

type FB = {
  app: import('firebase/app').FirebaseApp;
  auth: import('firebase/auth').Auth;
  db: import('firebase/firestore').Firestore;
  authMod: typeof import('firebase/auth');
  fsMod: typeof import('firebase/firestore');
};

let fbPromise: Promise<FB> | null = null;

function fb(): Promise<FB> {
  if (!firebaseConfig) return Promise.reject(new Error('Firebase が未設定です'));
  if (!fbPromise) {
    fbPromise = (async () => {
      const [{ initializeApp }, authMod, fsMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);
      const app = initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      return { app, auth, db, authMod, fsMod };
    })();
  }
  return fbPromise;
}

/** 初期化済みの FirebaseApp（スクショ読み取りなどで使う） */
export async function firebaseApp() {
  return (await fb()).app;
}

export async function watchUser(cb: (u: CloudUser | null) => void): Promise<() => void> {
  const { auth, authMod } = await fb();
  // スマホでポップアップがブロックされた場合のリダイレクト結果を受け取る
  authMod.getRedirectResult(auth).catch(() => {});
  return authMod.onAuthStateChanged(auth, (u) =>
    cb(u ? { uid: u.uid, name: u.displayName, email: u.email, photo: u.photoURL } : null),
  );
}

export async function signIn() {
  const { auth, authMod } = await fb();
  const provider = new authMod.GoogleAuthProvider();
  try {
    await authMod.signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (code.includes('popup-blocked') || code.includes('operation-not-supported')) {
      await authMod.signInWithRedirect(auth, provider);
    } else if (!code.includes('popup-closed') && !code.includes('cancelled-popup')) {
      throw e;
    }
  }
}

export async function signOutCloud() {
  const { auth, authMod } = await fb();
  await authMod.signOut(auth);
}

/** users/{uid}/app/training に1ドキュメントで保存 */
async function docRef(uid: string) {
  const { db, fsMod } = await fb();
  return { ref: fsMod.doc(db, 'users', uid, 'app', 'training'), fsMod };
}

/** サーバーにある今のデータを知らせる。通信できない間の「データなし」は知らせない */
export async function watchCloud(uid: string, cb: (d: AppData | null) => void, onError: (e: Error) => void): Promise<() => void> {
  const { ref, fsMod } = await docRef(uid);
  return fsMod.onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
    if (snap.metadata.fromCache) return;
    if (!snap.exists()) return cb(null);
    let data: AppData;
    try {
      data = normalize(JSON.parse((snap.data() as CloudDoc).json));
    } catch {
      // 読めないデータを「なし」と扱うと上書きしてしまうので、止めて知らせる
      return onError(new Error('クラウドのデータを読み込めませんでした'));
    }
    cb(data);
  }, onError);
}

interface CloudDoc { json: string; updatedAt: number; backupAt?: number; backupNo?: number }

/** クラウドの控えは1日1つ、7つまで */
const CLOUD_BACKUPS = 7;
const BACKUP_EVERY = 20 * 60 * 60 * 1000;

/** クラウドの版が expected のときだけ保存する。違えば何もせず false。その日の最初の保存では、前の内容を控えに残す */
export async function saveCloud(uid: string, data: AppData, expected: number | null): Promise<boolean> {
  const { ref, fsMod } = await docRef(uid);
  const run = (withBackup: boolean) => fsMod.runTransaction(ref.firestore, async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists() ? (snap.data() as CloudDoc) : null;
    if ((cur?.updatedAt ?? null) !== expected) return false;
    const now = Date.now();
    let { backupAt = 0, backupNo = -1 } = cur ?? {};
    if (withBackup && cur && now - backupAt > BACKUP_EVERY) {
      backupAt = now;
      backupNo = (backupNo + 1) % CLOUD_BACKUPS;
      tx.set(fsMod.doc(ref.firestore, 'users', uid, 'backups', String(backupNo)), { json: cur.json, savedAt: now });
    }
    tx.set(ref, { json: JSON.stringify(data), updatedAt: data.updatedAt, backupAt, backupNo });
    return true;
  });
  try {
    return await run(true);
  } catch (e) {
    // 控えの場所に書けない設定でも、本体の保存は続ける
    if ((e as { code?: string }).code === 'permission-denied') return run(false);
    throw e;
  }
}

export async function loadCloudBackups(uid: string): Promise<Backup[]> {
  const { db, fsMod } = await fb();
  const snap = await fsMod.getDocs(fsMod.collection(db, 'users', uid, 'backups'));
  return snap.docs.flatMap((d) => {
    const raw = d.data() as { json: string; savedAt: number };
    try { return [{ id: `cloud-${d.id}`, savedAt: raw.savedAt, reason: 'クラウドの控え', data: normalize(JSON.parse(raw.json)) }]; } catch { return []; }
  });
}
