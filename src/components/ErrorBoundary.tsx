import { Component, type ReactNode } from 'react';
import { LOCAL_KEY } from '../lib/storage';
import { localDate } from '../lib/localDate';

/** この端末に保存してあるデータを、そのままファイルに書き出す */
function exportRaw() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([localStorage.getItem(LOCAL_KEY) ?? ''], { type: 'application/json' }));
  a.download = `pokesleep-backup-${localDate()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** 途中でエラーが起きても画面を真っ白にせず、読み込み直しとデータの書き出しを出す */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card box-hint" role="alert">
        <p><b>この画面を表示できませんでした。</b></p>
        <p className="muted">データは消えていません。アプリが新しくなった直後や通信が切れたときは、読み込み直すと直ります。</p>
        <div className="row-btns">
          <button type="button" className="btn" onClick={() => window.location.reload()}>読み込み直す</button>
          <button type="button" className="btn ghost" onClick={exportRaw}>データを書き出す</button>
        </div>
        <p className="muted small-note">{this.state.error.message}</p>
      </div>
    );
  }
}
