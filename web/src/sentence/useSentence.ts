import { useCallback, useEffect, useRef, useState } from 'react'
import type { RecognizedSign } from '../recognition/recognitionMachine'
import { MAX_SIGNS_PER_SENTENCE, type SentenceApi } from './SentenceApi'

/** Mãos paradas por este tempo depois do último sinal → pede a frase (ADR-0014). */
export const SENTENCE_PAUSE_MS = 1500

export interface Sentence {
  text: string
  /** Ids dos cartões que a frase cobre; se a lista mudar, a frase deixa de valer. */
  signIds: number[]
}

interface Options {
  api?: SentenceApi
  signs: readonly RecognizedSign[]
  /** Interruptor "Formar frases". */
  enabled: boolean
  /** Câmera ligada: acorda o backend ao ligar. */
  live: boolean
  /** Um sinal está sendo feito agora: adia o pedido. */
  busy: boolean
}

const sameIds = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * Frase sugerida para os sinais na tela (R8). Pede depois de uma pausa ou quando a pessoa toca
 * em "Formar frase"; qualquer mudança nos cartões cancela o pedido e esconde a frase antiga.
 * Sem resposta, a frase simplesmente não aparece: os cartões continuam valendo.
 */
export function useSentence({ api, signs, enabled, live, busy }: Options) {
  const [sentence, setSentence] = useState<Sentence | null>(null)
  /** Chave dos cartões do pedido em andamento; `loading` vale só para os cartões atuais. */
  const [loadingKey, setLoadingKey] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<number[] | null>(null)
  const inFlight = useRef<AbortController | null>(null)

  const usable = signs.filter((s) => s.code).slice(-MAX_SIGNS_PER_SENTENCE)
  const ids = usable.map((s) => s.id)
  const key = ids.join(',')

  // Acorda o backend quando a câmera liga, para ele estar pronto no primeiro pedido.
  useEffect(() => {
    if (live && enabled) api?.wake()
  }, [live, enabled, api])

  const request = useCallback(() => {
    if (!api || !enabled || usable.length === 0) return
    inFlight.current?.abort()
    const controller = new AbortController()
    inFlight.current = controller
    const forIds = usable.map((s) => s.id)
    setLoadingKey(forIds.join(','))
    setDismissed(null)
    api
      .sentence(
        usable.map((s) => s.code as string),
        controller.signal,
      )
      .then((text) => {
        if (!controller.signal.aborted) setSentence({ text, signIds: forIds })
      })
      .catch(() => {})
      .finally(() => {
        if (inFlight.current === controller) {
          inFlight.current = null
          setLoadingKey(null)
        }
      })
    // `usable` muda junto com `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, enabled, key])

  // Cartões mudaram: cancela o pedido em andamento.
  useEffect(() => {
    inFlight.current?.abort()
  }, [key])

  // Pausa depois do último sinal → pede a frase.
  useEffect(() => {
    if (!api || !enabled || busy || ids.length === 0) return
    if (sentence && sameIds(sentence.signIds, ids)) return
    const timer = setTimeout(request, SENTENCE_PAUSE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, enabled, busy, key, request])

  // Desligar o interruptor ou a câmera cancela tudo.
  useEffect(() => {
    if (enabled) return
    inFlight.current?.abort()
  }, [enabled])
  useEffect(() => () => inFlight.current?.abort(), [])

  const current =
    enabled && sentence && sameIds(sentence.signIds, ids) && !(dismissed && sameIds(dismissed, ids)) ? sentence : null

  return {
    sentence: current,
    loading: enabled && loadingKey === key,
    request,
    dismiss: () => setDismissed(ids),
    canRequest: Boolean(api) && enabled && usable.length > 0,
  }
}
