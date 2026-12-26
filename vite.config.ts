import { createHash } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** 計算のプログラムとデータの中身から作る番号。変わると、端末に覚えてある計算結果（src/lib/results.ts）を使わない */
function calcId() {
  const hash = createHash('sha256')
  const files = globSync(['src/model.ts', 'src/lib/**/*.ts', 'src/data/**/*.ts', 'src/vendor/**/*.{ts,json}'])
  for (const f of files.filter((x) => !x.endsWith('.test.ts')).sort()) hash.update(f).update(readFileSync(f))
  return hash.digest('hex').slice(0, 12)
}

// GitHub Pages: https://tikurin8888-hub.github.io/pokesleep-training-sim/
export default defineConfig({
  base: '/pokesleep-training-sim/',
  plugins: [react()],
  define: { __CALC_ID__: JSON.stringify(calcId()) },
})
