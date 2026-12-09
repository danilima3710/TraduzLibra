import { describe, expect, it, vi } from 'vitest'
import type { SpeechHandlers } from './SpeechToText'
import { WebSpeechToText, type Recognition } from './WebSpeechToText'

/** Reconhecedor falso no formato da Web Speech API; guarda a última instância criada. */
class FakeRecognition implements Recognition {
  static last: FakeRecognition | null = null
  lang = ''
  interimResults = false
  continuous = true
  maxAlternatives = 0
  onresult: Recognition['onresult'] = null
  onerror: Recognition['onerror'] = null
  onend: Recognition['onend'] = null
  start = vi.fn()
  stop = vi.fn(() => this.onend?.())
  abort = vi.fn()

  constructor() {
    FakeRecognition.last = this
  }

  /** Simula um evento `result` com trechos [texto, final?]. */
  emit(resultIndex: number, results: Array<[string, boolean]>) {
    const list = results.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }))
    this.onresult?.({ resultIndex, results: list })
  }
}

function handlers() {
  return {
    onPartial: vi.fn<SpeechHandlers['onPartial']>(),
    onFinal: vi.fn<SpeechHandlers['onFinal']>(),
    onError: vi.fn<SpeechHandlers['onError']>(),
    onEnd: vi.fn<SpeechHandlers['onEnd']>(),
  }
}

const windowWith = (props: object) => props as unknown as Window

describe('WebSpeechToText', () => {
  it('não tem suporte quando o navegador não oferece reconhecimento', () => {
    const speech = new WebSpeechToText(windowWith({}))
    expect(speech.supported).toBe(false)

    const h = handlers()
    speech.start(h)
    expect(h.onError).toHaveBeenCalledWith('unknown')
    expect(h.onEnd).toHaveBeenCalled()
  })

  it('usa o prefixo webkit e configura pt-BR com parciais', () => {
    const speech = new WebSpeechToText(windowWith({ webkitSpeechRecognition: FakeRecognition }))
    expect(speech.supported).toBe(true)

    speech.start(handlers())
    const r = FakeRecognition.last!
    expect(r.lang).toBe('pt-BR')
    expect(r.interimResults).toBe(true)
    expect(r.continuous).toBe(false)
    expect(r.start).toHaveBeenCalled()
  })

  it('entrega parciais e trechos finais', () => {
    const speech = new WebSpeechToText(windowWith({ SpeechRecognition: FakeRecognition }))
    const h = handlers()
    speech.start(h)
    const r = FakeRecognition.last!

    r.emit(0, [['onde fica', false]])
    expect(h.onPartial).toHaveBeenLastCalledWith('onde fica')

    r.emit(0, [[' onde fica a farmácia ', true]])
    expect(h.onFinal).toHaveBeenCalledWith('onde fica a farmácia')

    r.emit(1, [['onde fica a farmácia', true], ['e o', false], ['banco', false]])
    expect(h.onPartial).toHaveBeenLastCalledWith('e o banco')
    expect(h.onFinal).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['not-allowed', 'not-allowed'],
    ['service-not-allowed', 'not-allowed'],
    ['no-speech', 'no-speech'],
    ['audio-capture', 'audio-capture'],
    ['network', 'network'],
    ['aborted', 'unknown'],
  ])('traduz o erro "%s" para "%s"', (raw, kind) => {
    const speech = new WebSpeechToText(windowWith({ SpeechRecognition: FakeRecognition }))
    const h = handlers()
    speech.start(h)
    FakeRecognition.last!.onerror?.({ error: raw })
    expect(h.onError).toHaveBeenCalledWith(kind)
  })

  it('stop() encerra a sessão e chama onEnd', () => {
    const speech = new WebSpeechToText(windowWith({ SpeechRecognition: FakeRecognition }))
    const h = handlers()
    speech.start(h)
    speech.stop()
    expect(FakeRecognition.last!.stop).toHaveBeenCalled()
    expect(h.onEnd).toHaveBeenCalled()
  })

  it('start() de novo descarta a sessão anterior', () => {
    const speech = new WebSpeechToText(windowWith({ SpeechRecognition: FakeRecognition }))
    speech.start(handlers())
    const first = FakeRecognition.last!
    speech.start(handlers())
    expect(first.abort).toHaveBeenCalled()
    expect(FakeRecognition.last).not.toBe(first)
  })

  it('trata falha ao iniciar (ex.: já em uso)', () => {
    class Throwing extends FakeRecognition {
      start = vi.fn(() => {
        throw new Error('InvalidStateError')
      })
    }
    const speech = new WebSpeechToText(windowWith({ SpeechRecognition: Throwing }))
    const h = handlers()
    speech.start(h)
    expect(h.onError).toHaveBeenCalledWith('unknown')
    expect(h.onEnd).toHaveBeenCalled()
  })
})
