import { useCallback, useEffect, useRef, useState } from 'react'
import type { SpeechErrorKind, SpeechToText } from './SpeechToText'

function join(a: string, b: string): string {
  return [a, b].filter(Boolean).join(' ')
}

/**
 * Ditado para um campo de texto: o que a pessoa fala é acrescentado ao texto que já
 * estava no campo. O parcial aparece enquanto ela fala e é trocado pelo trecho final.
 * O texto continua editável; nada é enviado sozinho (ADR-0004).
 */
export function useDictation(engine: SpeechToText | undefined, setText: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<SpeechErrorKind | null>(null)
  const confirmed = useRef('')

  // Para de ouvir se o componente sair da tela.
  useEffect(() => () => engine?.stop(), [engine])

  const start = useCallback(
    (currentText: string) => {
      if (!engine?.supported) return
      confirmed.current = currentText.trim()
      setError(null)
      setListening(true)

      engine.start({
        onPartial: (partial) => setText(join(confirmed.current, partial)),
        onFinal: (final) => {
          confirmed.current = join(confirmed.current, final)
          setText(confirmed.current)
        },
        onError: (kind) => setError(kind),
        onEnd: () => setListening(false),
      })
    },
    [engine, setText],
  )

  const stop = useCallback(() => engine?.stop(), [engine])

  return { supported: engine?.supported ?? false, listening, error, start, stop }
}
