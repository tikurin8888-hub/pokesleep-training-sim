import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'

// 開いたままの間にアプリが新しくなると、古い画面の部品はもう置かれていない。読み込み直して新しい版にする
const RELOADED = 'pokesleep-training-sim:reloaded'
window.addEventListener('vite:preloadError', () => {
  try {
    const last = Number(sessionStorage.getItem(RELOADED)) || 0
    // 通信がないときや、読み込み直しても直らないときは、くり返さない
    if (!navigator.onLine || Date.now() - last < 10 * 60_000) return
    sessionStorage.setItem(RELOADED, String(Date.now()))
    window.location.reload()
  } catch { /* 覚えられない端末では、画面の「読み込み直す」に任せる */ }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
