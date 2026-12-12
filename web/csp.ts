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
 * - backend da frase natural (ADR-0014): só quando o build recebe `VITE_FRASE_API_URL`; recebe
 *   apenas os ids dos sinais reconhecidos.
 *
 * Nada da câmera é enviado: `connect-src` não libera nenhum outro destino.
 * Qualquer domínio novo precisa entrar aqui e no ADR-0011.
 */

const VLIBRAS = 'https://vlibras.gov.br'
const VLIBRAS_TRANSLATE = 'https://traducao2.vlibras.gov.br'
const JSDELIVR = 'https://cdn.jsdelivr.net'
const MEDIAPIPE_MODELS = 'https://storage.googleapis.com'

/**
 * Origem de um serviço próprio (frase natural, Supabase), validada: HTTPS, ou HTTP só em localhost.
 * Vazio ou ausente → nenhum backend liberado.
 */
export function backendOrigin(url: string | undefined): string | null {
  if (!url) return null
  const parsed = new URL(url)
  const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  if (parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) {
    throw new Error(`o endereço do serviço precisa ser HTTPS: ${url}`)
  }
  return parsed.origin
}

/** Diretivas da CSP; com `fraseApiUrl`, a origem do backend entra só em `connect-src`. */
export function cspDirectives(fraseApiUrl?: string): Record<string, string[]> {
  const backend = backendOrigin(fraseApiUrl)
  if (!backend) return CSP_DIRECTIVES
  return { ...CSP_DIRECTIVES, 'connect-src': [...CSP_DIRECTIVES['connect-src'], backend] }
}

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

/**
 * Diretivas da página `ensinar.html` (ADR-0015), separadas das do app: só ela libera o Supabase,
 * e ela não carrega o VLibras. O login do Google é uma navegação, não passa por `connect-src`.
 */
export function teachingCspDirectives(supabaseUrl?: string): Record<string, string[]> {
  const supabase = backendOrigin(supabaseUrl)
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'", JSDELIVR],
    'style-src': ["'self'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'connect-src': ["'self'", JSDELIVR, MEDIAPIPE_MODELS, ...(supabase ? [supabase] : [])],
    'frame-src': ["'none'"],
    'worker-src': ["'self'", 'blob:'],
    'media-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'none'"],
  }
}

/** A política de cada página do build. `path` é o do Vite, como `/ensinar.html`. */
export function pageCsp(path: string, env: { fraseApiUrl?: string; supabaseUrl?: string }): string {
  return buildCsp(
    path.endsWith('/ensinar.html') ? teachingCspDirectives(env.supabaseUrl) : cspDirectives(env.fraseApiUrl),
  )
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
