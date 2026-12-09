/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { injectCspMeta } from './csp.ts'

/** CSP em `<meta>` em todas as páginas do build (ADR-0011). Fora do dev, que usa scripts inline. */
const csp = (): Plugin => ({
  name: 'traduzlibra-csp',
  apply: 'build',
  transformIndexHtml: (html) => injectCspMeta(html),
})

// O site é publicado em https://danilima3710.github.io/TraduzLibra/ (ADR-0001),
// então todos os caminhos partem de /TraduzLibra/.
export default defineConfig({
  base: '/TraduzLibra/',
  plugins: [react(), csp()],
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
