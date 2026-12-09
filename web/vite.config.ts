/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// O site é publicado em https://danilima3710.github.io/TraduzLibra/ (ADR-0001),
// então todos os caminhos partem de /TraduzLibra/.
export default defineConfig({
  base: '/TraduzLibra/',
  plugins: [react()],
  build: {
    rollupOptions: {
      // A página do spike #2 é publicada junto para medir no celular (precisa de HTTPS para a câmera).
      input: {
        main: 'index.html',
        mediapipe: 'spikes/mediapipe.html',
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    css: false,
  },
})
