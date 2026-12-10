import { useCallback, useEffect, useRef, useState, type Dispatch } from 'react'
import type { HandFrame } from '../hands/HandTracker'
import type { RecognitionEvent } from './recognitionMachine'
import type { SignClassifier } from './SignClassifier'
import { SignRecognizer } from './SignRecognizer'

export type ModelStatus = 'idle' | 'loading' | 'running' | 'error'

interface Options {
  classifier: SignClassifier | undefined
  /** Câmera ligada e entregando quadros. */
  active: boolean
  dispatch: Dispatch<RecognitionEvent>
}

/**
 * Carrega o modelo ao ligar a câmera e devolve `onFrame`, que o `useHandTracking` chama a cada
 * quadro. Uma sequência nova (normalização, janelas, decodificador) a cada vez que a câmera liga.
 */
export function useSignRecognition({ classifier, active, dispatch }: Options) {
  const recognizer = useRef<SignRecognizer | null>(null)
  const [loadResult, setLoadResult] = useState<'running' | 'error' | null>(null)
  const [inferenceMs, setInferenceMs] = useState(0)

  useEffect(() => {
    if (!classifier || !active) return
    let cancelled = false
    classifier.load().then(
      (contract) => {
        if (cancelled) return
        recognizer.current = new SignRecognizer(contract, classifier, dispatch)
        setLoadResult('running')
      },
      (error: unknown) => {
        if (cancelled) return
        console.error('Modelo de sinais não carregou', error)
        setLoadResult('error')
      },
    )
    return () => {
      cancelled = true
      recognizer.current = null
      setLoadResult(null)
      setInferenceMs(0)
    }
  }, [classifier, active, dispatch])

  const onFrame = useCallback((frame: HandFrame, timestampMs: number, width: number, height: number) => {
    const r = recognizer.current
    if (!r) return
    const done = r.push(
      { hands: frame.hands, handedness: frame.handedness ?? [], pose: frame.pose ?? null },
      timestampMs,
      width,
      height,
    )
    done?.then(
      () => setInferenceMs(Math.round(r.stats.lastInferenceMs)),
      (error: unknown) => console.error('Falha ao classificar a janela', error),
    )
  }, [])

  const status: ModelStatus = !classifier || !active ? 'idle' : (loadResult ?? 'loading')
  return { status, onFrame, inferenceMs }
}
