/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// O site é publicado em https://danilima3710.github.io/TraduzLibra/ (ADR-0001),
// então todos os caminhos partem de /TraduzLibra/.
export default defineConfig({
  base: '/TraduzLibra/',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    css: false,
  },
})
