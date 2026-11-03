import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': `${root}src/renderer/src`,
      '@renderer': `${root}src/renderer/src`,
      '@shared': `${root}src/shared`,
      '@main': `${root}src/main`
    }
  },
  test: {
    // Node is enough for the Stage 0 tests. Renderer tests that need a DOM will request
    // jsdom explicitly in the stage that writes them.
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx']
  }
})
