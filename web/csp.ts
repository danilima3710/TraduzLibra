/**
 * Content-Security-Policy do site (ADR-0011, #9).
 *
 * No GitHub Pages não há cabeçalhos próprios, então a política vai numa `<meta>` inserida
 * no build (não no `npm run dev`, que depende de scripts inline do Vite).
 *
 * Cada domínio liberado está aqui por um motivo medido nos spikes #1 e #2:
 * - vlibras.gov.br: script, estilos, fontes, imagens e o iframe do avatar;
 * - traducao2.vlibras.gov.br: tradução do texto para glosa (o texto sai do aparelho);
 * - cdn.jsdelivr.net: parte do widget VLibras (script, ícones, fontes) e o WASM do MediaPipe e do ONNX Runtime;
 * - storage.googleapis.com: modelos do MediaPipe (.task).
 *
 * Nada da câmera é enviado: `connect-src` não libera nenhum outro destino.
 * Qualquer domínio novo precisa entrar aqui e no ADR-0011.
 */

const VLIBRAS = 'https://vlibras.gov.br'
const VLIBRAS_TRANSLATE = 'https://traducao2.vlibras.gov.br'
const JSDELIVR = 'https://cdn.jsdelivr.net'
const MEDIAPIPE_MODELS = 'https://storage.googleapis.com'

export const CSP_DIRECTIVES: Record<string, string[]> = {
  'default-src': ["'self'"],
  // 'wasm-unsafe-eval' só permite compilar WebAssembly (MediaPipe, ONNX); eval de JS continua bloqueado.
  'script-src': ["'self'", "'wasm-unsafe-eval'", VLIBRAS, JSDELIVR],
  // O widget VLibras injeta estilos inline no shadow root. Os arquivos dele (ícones, fontes)
  // vêm de vlibras.gov.br ou do jsDelivr, conforme a versão publicada.
  'style-src': ["'self'", "'unsafe-inline'", VLIBRAS, JSDELIVR],
  'font-src': ["'self'", VLIBRAS, JSDELIVR],
  'img-src': ["'self'", 'data:', 'blob:', VLIBRAS, JSDELIVR],
  'connect-src': ["'self'", VLIBRAS, VLIBRAS_TRANSLATE, JSDELIVR, MEDIAPIPE_MODELS],
  'frame-src': [VLIBRAS],
  'worker-src': ["'self'", 'blob:'],
  'media-src': ["'self'", 'blob:'],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'none'"],
}

export function buildCsp(directives: Record<string, string[]> = CSP_DIRECTIVES): string {
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ')
}

/** Insere a `<meta>` logo depois de `<meta charset>`, para valer antes de qualquer script. */
export function injectCspMeta(html: string, csp: string = buildCsp()): string {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}" />`
  const charset = /<meta charset="[^"]*"\s*\/?>/i
  if (!charset.test(html)) throw new Error('index.html sem <meta charset>: não há onde inserir a CSP')
  return html.replace(charset, (m) => `${m}\n    ${meta}`)
}
