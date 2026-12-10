import { useEffect, useRef, useState, type Dispatch, type RefObject } from 'react'
import type { RecognitionEvent } from '../recognition/recognitionMachine'
import { clearCanvas, drawHands } from './drawHands'
import { HandPresence } from './HandPresence'
import type { HandFrame, HandTracker } from './HandTracker'

export type TrackingStatus = 'idle' | 'loading' | 'running' | 'error'

/** Agenda a próxima chamada; devolve a função que cancela. Injetável nos testes. */
export type FrameScheduler = (video: HTMLVideoElement, callback: () => void) => () => void

/** `requestVideoFrameCallback` roda uma vez por quadro novo da câmera; sem ele, `requestAnimationFrame`. */
export const defaultScheduler: FrameScheduler = (video, callback) => {
  if ('requestVideoFrameCallback' in video) {
    const id = video.requestVideoFrameCallback(callback)
    return () => video.cancelVideoFrameCallback(id)
  }
  const id = requestAnimationFrame(callback)
  return () => cancelAnimationFrame(id)
}

const defaultNow = () => performance.now()

interface Options {
  tracker: HandTracker | undefined
  active: boolean
  videoRef: RefObject<HTMLVideoElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  dispatch: Dispatch<RecognitionEvent>
  schedule?: FrameScheduler
  now?: () => number
  /** Recebe cada quadro processado (para o reconhecimento de sinais). */
  onFrame?: (frame: HandFrame, timestampMs: number, width: number, height: number) => void
}

/**
 * Enquanto a câmera estiver ligada: processa cada quadro, desenha as mãos e avisa a
 * máquina de estados quando elas entram ou saem do quadro (ADR-0005, ADR-0012).
 */
export function useHandTracking({
  tracker,
  active,
  videoRef,
  canvasRef,
  dispatch,
  schedule = defaultScheduler,
  now = defaultNow,
  onFrame,
}: Options) {
  // Resultado do carregamento desta ativação; enquanto for null, está carregando.
  const [loadResult, setLoadResult] = useState<'running' | 'error' | null>(null)
  const [fps, setFps] = useState(0)
  // null enquanto ainda não dá para dizer (início, ou mão piscando no quadro).
  const [handsVisible, setHandsVisible] = useState<boolean | null>(null)
  // Guardado numa ref para trocar o callback sem reiniciar o detector.
  const onFrameRef = useRef(onFrame)
  useEffect(() => {
    onFrameRef.current = onFrame
  }, [onFrame])

  useEffect(() => {
    if (!tracker || !active) return

    const canvas = canvasRef.current
    let cancelled = false
    let cancelFrame = () => {}
    const presence = new HandPresence()
    let lastTs = 0
    let frames = 0
    let windowStart = now()

    const loop = () => {
      if (cancelled) return
      const video = videoRef.current
      if (!video) return

      if (video.readyState >= 2 && video.videoWidth > 0) {
        // O MediaPipe exige carimbos de tempo crescentes.
        const ts = Math.max(now(), lastTs + 1)
        lastTs = ts
        const frame = tracker.detect(video, ts)
        if (canvas) drawHands(canvas, frame, video.videoWidth, video.videoHeight)
        onFrameRef.current?.(frame, ts, video.videoWidth, video.videoHeight)

        const change = presence.update(frame.hands.length, ts)
        if (change === 'found') {
          setHandsVisible(true)
          dispatch({ type: 'hands/found' })
        }
        if (change === 'lost') {
          setHandsVisible(false)
          dispatch({ type: 'hands/lost' })
        }

        frames++
        if (ts - windowStart >= 1000) {
          setFps(Math.round((frames * 1000) / (ts - windowStart)))
          frames = 0
          windowStart = ts
        }
      }
      cancelFrame = schedule(video, loop)
    }

    tracker.load().then(
      () => {
        if (cancelled) return
        setLoadResult('running')
        loop()
      },
      () => {
        if (!cancelled) setLoadResult('error')
      },
    )

    return () => {
      cancelled = true
      cancelFrame()
      clearCanvas(canvas)
      setLoadResult(null)
      setFps(0)
      setHandsVisible(null)
    }
  }, [tracker, active, videoRef, canvasRef, dispatch, schedule, now])

  const status: TrackingStatus = !tracker || !active ? 'idle' : (loadResult ?? 'loading')
  return { status, fps, handsVisible }
}
