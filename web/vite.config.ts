/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { buildCsp, cspDirectives, injectCspMeta } from './csp.ts'

/** CSP em `<meta>` em todas as páginas do build (ADR-0011). Fora do dev, que usa scripts inline. */
const csp = (fraseApiUrl?: string): Plugin => ({
  name: 'traduzlibra-csp',
  apply: 'build',
  transformIndexHtml: (html) => injectCspMeta(html, buildCsp(cspDirectives(fraseApiUrl))),
})

// O site é publicado em https://danilima3710.github.io/TraduzLibra/ (ADR-0001),
// então todos os caminhos partem de /TraduzLibra/.
export default defineConfig(({ mode }) => ({
  base: '/TraduzLibra/',
  // VITE_FRASE_API_URL: endereço do backend da frase natural (ADR-0014). Sem ele, o app não envia nada.
  plugins: [react(), csp(loadEnv(mode, process.cwd(), 'VITE_').VITE_FRASE_API_URL)],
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
}))
