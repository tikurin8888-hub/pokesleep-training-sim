// クラウド同期の判断。画面や Firebase には触らないので、2台の端末の動きをテストで再現できる
import { emptyData, type AppData } from '../model';

/** 一覧でどれを開いているか、保存時刻など、中身ではないもの */
const VIEW_KEYS = ['collapsed', 'updatedAt'];
const contentOf = (d: AppData) => JSON.stringify(d, (k, v) => (VIEW_KEYS.includes(k) ? undefined : v));
/** 入力した中身が同じか（ポケモンを開いただけの違いは無視する） */
export const sameContent = (a: AppData, b: AppData) => a === b || contentOf(a) === contentOf(b);
const isEmpty = (d: AppData) => sameContent(d, emptyData());

/** クラウドのデータに切り替えるとき、この端末で開いているポケモンはそのままにする */
export function keepView(remote: AppData, local: AppData): AppData {
  const keep = <T extends { id: string; collapsed?: boolean }>(to: T[], from: T[]): T[] => {
    const open = new Set(from.filter((e) => !e.collapsed).map((e) => e.id));
    return to.map((e) => ({ ...e, collapsed: !open.has(e.id) }));
  };
  return { ...remote, entries: keep(remote.entries, local.entries), ivEntries: keep(remote.ivEntries, local.ivEntries) };
}

/** この端末が最後にクラウドとそろった版（updatedAt を版の番号として使う） */
export interface SyncMeta {
  base: number | null;
  /** 送ったが、届いたか確かめられていない版 */
  pushed: number | null;
}

export type SyncState = 'local' | 'syncing' | 'synced' | 'error';

export interface SyncIO {
  get: () => AppData;
  /** クラウドのデータに切り替える */
  replace: (d: AppData) => void;
  /** クラウドの版が expected のときだけ保存する。ほかの端末が先に保存していたら false */
  save: (d: AppData, expected: number | null) => Promise<boolean>;
  /** 一度も同期していなければ null */
  loadMeta: () => SyncMeta | null;
  storeMeta: (m: SyncMeta) => void;
  onState: (s: SyncState, error?: string) => void;
  /** 切り替える前の、この端末のデータを控えに残す。edited: この端末だけの変更があった */
  onReplaced: (old: AppData, edited: boolean) => void;
}

const SAVE_DELAY = 1200;
const RETRY_DELAY = 5000;
const ERROR_DELAY = 30000;

/**
 * 同期の本体。クラウドの今の版を確かめるまで保存せず、
 * 知らない版がクラウドにあるときは上書きしないでそちらに切り替える（この端末の分は控えに残す）
 */
export function createSync(io: SyncIO) {
  const stored = io.loadMeta();
  let meta: SyncMeta = stored ?? { base: null, pushed: null };
  let firstTime = !stored;
  let known = false;
  let running = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const setMeta = (m: SyncMeta) => { meta = m; io.storeMeta(m); };
  const schedule = (ms: number) => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void push(), ms);
  };

  async function push() {
    if (!known || running || stopped) return;
    clearTimeout(timer);
    const data = io.get();
    if (data.updatedAt === meta.base) { io.onState('synced'); return; }
    running = true;
    io.onState('syncing');
    setMeta({ ...meta, pushed: data.updatedAt });
    try {
      const ok = await io.save(data, meta.base);
      running = false;
      if (stopped) return;
      // 待つ間に別の版へ切り替わっていたら（pushed が消えている）、そちらの版のままにする
      if (ok && meta.pushed === data.updatedAt) setMeta({ base: data.updatedAt, pushed: null });
      if (io.get().updatedAt === meta.base) io.onState('synced');
      else schedule(ok ? SAVE_DELAY : RETRY_DELAY);
    } catch (e) {
      running = false;
      if (stopped) return;
      io.onState('error', String((e as Error)?.message ?? e));
      schedule(ERROR_DELAY);
    }
  }

  return {
    /** クラウドから届いた今のデータ。まだ何も保存されていなければ null */
    onRemote(remote: AppData | null) {
      if (stopped) return;
      known = true;
      const local = io.get();
      const first = firstTime;
      firstTime = false;
      if (!remote) {
        setMeta({ base: null, pushed: null });
        if (isEmpty(local)) io.onState('synced'); else void push();
        return;
      }
      const v = remote.updatedAt;
      if (v === local.updatedAt) { clearTimeout(timer); setMeta({ base: v, pushed: null }); io.onState('synced'); return; }
      // この端末のデータだけが消えた・読めなかったとき（一度も保存していない空のデータ）。空のデータを送ってクラウドを消さない
      const lost = local.updatedAt === 0 && isEmpty(local);
      if (!lost && (v === meta.base || v === meta.pushed)) {
        // クラウドは自分が知っている版のまま。この端末の続きを送る
        setMeta({ base: v, pushed: null });
        schedule(SAVE_DELAY);
        return;
      }
      // ほかの端末が保存した、知らない版
      if (local.updatedAt !== meta.base && !isEmpty(local) && !sameContent(local, remote)) {
        // 同期の記録がない端末では、古いだけのデータは「この端末の変更」とはみなさない
        io.onReplaced(local, !(first && local.updatedAt < v));
      }
      clearTimeout(timer);
      setMeta({ base: v, pushed: null });
      io.replace(keepView(remote, local));
      io.onState('synced');
    },
    /** この端末で中身が変わった */
    changed() {
      if (stopped) return;
      io.onState('syncing');
      schedule(SAVE_DELAY);
    },
    /** 通信が戻ったとき、アプリを離れるときなど、待たずに送る */
    flush() { void push(); },
    stop() { stopped = true; clearTimeout(timer); },
  };
}
