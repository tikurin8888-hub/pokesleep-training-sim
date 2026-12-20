// Firebase の Web アプリ設定。Firebase コンソール →「プロジェクトの設定」→「マイアプリ」の firebaseConfig をそのまま貼る。
// null のままだとログイン機能は無効で、データはこの端末（ブラウザ）だけに保存される。
// ※この値は公開されても問題ない設計（データは Firestore のセキュリティルールで本人のみ読み書き可）。
export const firebaseConfig: Record<string, string> | null = null;
