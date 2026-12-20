import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages: https://tikurin8888-hub.github.io/pokesleep-training-sim/
export default defineConfig({
  base: '/pokesleep-training-sim/',
  plugins: [react()],
})
