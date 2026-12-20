// Firebase の Web アプリ設定（Firebase コンソール →「プロジェクトの設定」→「マイアプリ」）。
// ※この値は公開されても問題ない設計（データは Firestore のセキュリティルールで本人のみ読み書き可）。
export const firebaseConfig: Record<string, string> | null = {
  apiKey: 'AIzaSyBTctzttEJ5MN8fRxndROf8T73H1GLMbGE',
  authDomain: 'pokesleep-training-sim.firebaseapp.com',
  projectId: 'pokesleep-training-sim',
  storageBucket: 'pokesleep-training-sim.firebasestorage.app',
  messagingSenderId: '77672803568',
  appId: '1:77672803568:web:9c8e46d4670f182bc4e635',
};

// App Check（Fraud Defense / reCAPTCHA Enterprise）のサイトキー。スクショ読み取り（Firebase AI Logic）で使う。公開されても問題ない値。
// 空のときはスクショ読み取りが App Check で断られる。
export const appCheckSiteKey = '6LfNSkwuAAAAANFsxrIu8oqD7qys7R0QYkeKKEeR';
