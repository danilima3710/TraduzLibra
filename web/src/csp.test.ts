import { describe, expect, it } from 'vitest'
import { CSP_DIRECTIVES, backendOrigin, buildCsp, cspDirectives, injectCspMeta, pageCsp, teachingCspDirectives } from '../csp'
import { HAND_MODEL_URL, MEDIAPIPE_WASM_URL, ONNXRUNTIME_WASM_URL, POSE_MODEL_URL } from './hands/assets'
import { VLIBRAS_DEFAULT_PATH } from './avatar'

const origin = (url: string) => new URL(url).origin

describe('CSP (ADR-0011)', () => {
  it('connect-src só libera a própria origem, o VLibras e os arquivos do MediaPipe', () => {
    expect(CSP_DIRECTIVES['connect-src']).toEqual([
      "'self'",
      'https://vlibras.gov.br',
      'https://traducao2.vlibras.gov.br',
      'https://cdn.jsdelivr.net',
      'https://storage.googleapis.com',
    ])
  })

  it('libera os endereços que o app de fato usa', () => {
    const connect = CSP_DIRECTIVES['connect-src']
    for (const url of [HAND_MODEL_URL, POSE_MODEL_URL, MEDIAPIPE_WASM_URL, ONNXRUNTIME_WASM_URL]) {
      expect(connect).toContain(origin(url))
    }
    expect(CSP_DIRECTIVES['script-src']).toContain(origin(VLIBRAS_DEFAULT_PATH))
    expect(CSP_DIRECTIVES['frame-src']).toContain(origin(VLIBRAS_DEFAULT_PATH))
  })

  it('backend da frase (ADR-0014): só a origem dele, só em connect-src e só se configurado', () => {
    expect(cspDirectives(undefined)).toBe(CSP_DIRECTIVES)
    expect(cspDirectives('')).toBe(CSP_DIRECTIVES)
    const com = cspDirectives('https://traduzlibra-backend.onrender.com/api/')
    expect(com['connect-src']).toEqual([...CSP_DIRECTIVES['connect-src'], 'https://traduzlibra-backend.onrender.com'])
    expect(com['script-src']).toEqual(CSP_DIRECTIVES['script-src'])
    expect(backendOrigin('http://localhost:8080')).toBe('http://localhost:8080')
    expect(() => backendOrigin('http://traduzlibra-backend.onrender.com')).toThrow(/HTTPS/)
  })

  it('ensinar (ADR-0015): só a página ensinar.html libera o Supabase, e sem o VLibras', () => {
    const env = { fraseApiUrl: 'https://frase.exemplo.test', supabaseUrl: 'https://projeto.supabase.co' }
    expect(pageCsp('/index.html', env)).toBe(buildCsp(cspDirectives(env.fraseApiUrl)))
    expect(pageCsp('/index.html', env)).not.toContain('supabase')
    expect(pageCsp('/spikes/mediapipe.html', env)).not.toContain('supabase')

    const teach = teachingCspDirectives(env.supabaseUrl)
    expect(teach['connect-src']).toContain('https://projeto.supabase.co')
    expect(teach['script-src']).not.toContain('https://projeto.supabase.co')
    expect(pageCsp('/ensinar.html', env)).not.toMatch(/vlibras|frase/)
    expect(pageCsp('/ensinar.html', env)).not.toMatch(/'unsafe-(eval|inline)'/)
    for (const url of [HAND_MODEL_URL, POSE_MODEL_URL, MEDIAPIPE_WASM_URL]) {
      expect(teach['connect-src']).toContain(origin(url))
    }
    expect(pageCsp('/ensinar.html', {})).not.toContain('supabase')
  })

  it('não permite eval de JS nem plugins', () => {
    expect(CSP_DIRECTIVES['script-src']).not.toContain("'unsafe-eval'")
    expect(CSP_DIRECTIVES['script-src']).not.toContain("'unsafe-inline'")
    expect(CSP_DIRECTIVES['object-src']).toEqual(["'none'"])
  })

  it('insere a meta logo depois do charset', () => {
    const html = '<head>\n    <meta charset="UTF-8" />\n    <title>x</title>\n</head>'
    const out = injectCspMeta(html, "default-src 'self'")
    expect(out).toContain(
      '<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src \'self\'" />',
    )
    expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('<title>'))
  })

  it('falha alto se não houver onde inserir', () => {
    expect(() => injectCspMeta('<head></head>')).toThrow('sem <meta charset>')
  })

  it('monta a política em uma linha', () => {
    expect(buildCsp({ 'default-src': ["'self'"], 'img-src': ["'self'", 'data:'] })).toBe(
      "default-src 'self'; img-src 'self' data:",
    )
  })
})
