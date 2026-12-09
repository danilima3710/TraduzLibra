import { describe, expect, it } from 'vitest'
import { CSP_DIRECTIVES, buildCsp, injectCspMeta } from '../csp'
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
