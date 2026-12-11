import { describe, expect, it, vi } from 'vitest'
import { pickVoice, WebTextToSpeech, type Synthesis } from './WebTextToSpeech'

const voice = (lang: string, localService: boolean, name = lang) =>
  ({ lang, localService, name }) as SpeechSynthesisVoice

function synth(voices: SpeechSynthesisVoice[] = []) {
  return { speak: vi.fn(), cancel: vi.fn(), getVoices: () => voices } satisfies Synthesis
}

const make = (text: string) => ({ text }) as SpeechSynthesisUtterance

describe('WebTextToSpeech', () => {
  it('escolhe uma voz pt-BR do aparelho, depois qualquer pt-BR, depois português', () => {
    const remote = voice('pt-BR', false, 'Google')
    const local = voice('pt-BR', true, 'Maria')
    expect(pickVoice([voice('en-US', true), remote, local])).toBe(local)
    expect(pickVoice([voice('en-US', true), remote])).toBe(remote)
    expect(pickVoice([voice('pt-PT', true)])?.lang).toBe('pt-PT')
    expect(pickVoice([voice('pt_BR', true)])?.lang).toBe('pt_BR')
    expect(pickVoice([voice('en-US', true)])).toBeNull()
  })

  it('fala em pt-BR com a voz escolhida e ignora texto vazio', () => {
    const s = synth([voice('pt-BR', true)])
    const tts = new WebTextToSpeech(s, make)
    tts.speak('  banco ')
    tts.speak('   ')
    expect(s.speak).toHaveBeenCalledTimes(1)
    const u = s.speak.mock.calls[0][0]
    expect(u).toMatchObject({ text: 'banco', lang: 'pt-BR' })
    expect(u.voice?.lang).toBe('pt-BR')
  })

  it('sem síntese no navegador, não faz nada', () => {
    const tts = new WebTextToSpeech(null, make)
    expect(tts.supported).toBe(false)
    expect(() => tts.speak('banco')).not.toThrow()
  })
})
