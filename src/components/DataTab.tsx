import { useEffect, useMemo, useRef, useState } from 'react';
import { boxOf, type AppData } from '../model';
import { localDate } from '../lib/localDate';
import { cloudAvailable, loadCloudBackups, loadLocalBackups, normalize, type Backup, type CloudUser } from '../lib/storage';

interface Props {
  data: AppData;
  user: CloudUser | null;
  /** 今のデータを控えに残してから置き換える */
  onReplace: (d: AppData, reason: string) => void;
}

const countText = (d: AppData) => {
  const box = boxOf(d.ivEntries).length;
  return `ボックス${box}匹・厳選${d.ivEntries.length - box}匹・育成${d.entries.length}匹`;
};
const dateText = (t: number) => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

export function DataTab({ data, user, onReplace }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pokesleep-backup-${localDate()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  const importJson = async (f: File) => {
    let d: AppData;
    try {
      const raw = JSON.parse(await f.text());
      if (!Array.isArray(raw?.entries) && !Array.isArray(raw?.ivEntries)) throw new Error('このアプリのデータではない');
      d = normalize(raw);
    } catch {
      alert('読み込めないファイルです');
      return;
    }
    if (confirm(`${countText(d)}のデータで、今のデータ（${countText(data)}）を置き換えますか？`)) onReplace(d, 'ファイルを読み込む前');
  };

  // ---- 前の状態の控え（この端末とクラウド）
  const [cloud, setCloud] = useState<Backup[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    setCloud([]);
    setError('');
    if (!user) return;
    let live = true;
    loadCloudBackups(user.uid).then((x) => { if (live) setCloud(x); }).catch(() => { if (live) setError('クラウドの控えを読み込めませんでした。'); });
    return () => { live = false; };
  }, [user]);
  // 戻すたびに控えが増えるので、データが変わったら読み直す
  const local = useMemo(() => loadLocalBackups(), [data]);
  const backups = [...local, ...cloud].sort((a, b) => b.savedAt - a.savedAt);
  const restore = (b: Backup) => {
    if (confirm(`${dateText(b.savedAt)}の控え（${countText(b.data)}）に戻しますか？
今のデータ（${countText(data)}）も控えに残します。`)) onReplace(b.data, '前の状態に戻す前');
  };
  return (
    <main className="data-tab">
      <section className="card">
        <h2>クラウド保存</h2>
        {cloudAvailable ? (
          user ? <p>{user.email} でログイン中。変更は自動でクラウドに保存され、他の端末にも反映されます。</p>
            : <p>右上の「Googleでログイン」でクラウド保存がはじまります（バックアップ・端末間同期）。</p>
        ) : (
          <p>Firebase の設定がまだ入っていないため、データはこのブラウザにだけ保存されています。</p>
        )}
      </section>
      <section className="card">
        <h2>前の状態に戻す</h2>
        <p>{user ? 'その日の最初に保存するとき、前の内容をクラウドに控えます（7つまで）。' : 'ログインすると、1日1つ、前の内容をクラウドに控えます。'}データを置き換えたときの控えは、この端末に5つまで残します。</p>
        {error && <p className="warn">{error}</p>}
        {backups.length > 0 ? (
          <ul className="backup-list">
            {backups.map((b) => (
              <li key={b.id}>
                <span><b>{dateText(b.savedAt)}</b> <small className="muted">{b.reason}</small><br /><small>{countText(b.data)}</small></span>
                <button type="button" className="btn ghost" onClick={() => restore(b)}>戻す</button>
              </li>
            ))}
          </ul>
        ) : <p className="muted">控えはまだありません。</p>}
      </section>
      <section className="card">
        <h2>スクショ読み取りの準備（最初に1回だけ）</h2>
        <p>ボックスのスクショ読み取りは、Firebase の AI Logic（Gemini Developer API の無料枠）を使います。支払い方法を登録しない限り料金はかかりません。</p>
        <ol className="steps">
          <li><a href="https://console.firebase.google.com/project/pokesleep-training-sim/ailogic" target="_blank" rel="noreferrer">Firebase コンソールの AI Logic</a> を開く（左メニューの「AI」→「AI Logic」）</li>
          <li>「始める（Get started）」を押し、<b>Gemini Developer API</b> を選んで有効にする（請求先の登録は不要）</li>
          <li>このアプリに戻ってスクショを選ぶ</li>
        </ol>
      </section>
      <section className="card">
        <h2>ファイルでバックアップ</h2>
        <p>ログインしなくても、JSONファイルで書き出し・読み込みができます。</p>
        <div className="row-btns">
          <button type="button" className="btn" onClick={exportJson}>書き出す</button>
          <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>読み込む</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; /* 同じファイルをもう一度選べるように */ if (f) void importJson(f); }} />
        </div>
      </section>
    </main>
  );
}
