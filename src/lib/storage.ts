import { emptyData, defaultSettings, defaultExpectSettings, defaultSelectSettings, defaultCookPlan, defaultSwapPlan, type AppData } from '../model';
import { firebaseConfig } from '../firebase-config';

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
    inventory: {
      universal: { ...base.inventory.universal, ...(d.inventory?.universal ?? {}) },
      type: { ...(d.inventory?.type ?? {}) },
    },
    settings: { ...defaultSettings(), ...(d.settings ?? {}) },
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
  };
}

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

export async function watchCloud(uid: string, cb: (d: AppData | null) => void): Promise<() => void> {
  const { ref, fsMod } = await docRef(uid);
  return fsMod.onSnapshot(ref, (snap) => {
    if (!snap.exists()) return cb(null);
    const raw = snap.data() as { json?: string };
    try {
      cb(normalize(JSON.parse(raw.json ?? 'null')));
    } catch {
      cb(null);
    }
  });
}

export async function saveCloud(uid: string, data: AppData) {
  const { ref, fsMod } = await docRef(uid);
  await fsMod.setDoc(ref, { json: JSON.stringify(data), updatedAt: data.updatedAt });
}
