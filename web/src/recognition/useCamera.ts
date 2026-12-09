import { useCallback, useEffect, useRef, type Dispatch } from 'react'
import type { CameraError, RecognitionEvent } from './recognitionMachine'

/** O que o hook usa de `navigator.mediaDevices`; injetável nos testes. */
export type CameraDevices = Pick<MediaDevices, 'getUserMedia'>

function toCameraError(error: unknown): CameraError {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'not-allowed'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'not-found'
  return 'unknown'
}

function stopStream(stream: MediaStream | null) {
  for (const track of stream?.getTracks() ?? []) track.stop()
}

/**
 * Liga e desliga a câmera frontal. A imagem fica só no `<video>` do aparelho:
 * não é gravada nem enviada (R7, ADR-0011).
 */
export function useCamera(dispatch: Dispatch<RecognitionEvent>, devices: CameraDevices | undefined) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  // Cada pedido de câmera tem um número; um pedido antigo que chegar depois de "desligar" é descartado.
  const request = useRef(0)

  const start = useCallback(async () => {
    const id = ++request.current
    dispatch({ type: 'camera/start' })

    try {
      if (!devices?.getUserMedia) throw new DOMException('Sem câmera', 'NotFoundError')
      const media = await devices.getUserMedia({ video: { facingMode: 'user' }, audio: false })

      if (id !== request.current) {
        stopStream(media)
        return
      }
      stream.current = media
      if (videoRef.current) videoRef.current.srcObject = media
      dispatch({ type: 'camera/started' })
    } catch (error) {
      if (id === request.current) dispatch({ type: 'camera/failed', error: toCameraError(error) })
    }
  }, [devices, dispatch])

  const stop = useCallback(() => {
    request.current++
    stopStream(stream.current)
    stream.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    dispatch({ type: 'camera/stop' })
  }, [dispatch])

  // Desliga a câmera se o painel sair da tela.
  useEffect(
    () => () => {
      request.current++
      stopStream(stream.current)
    },
    [],
  )

  return { videoRef, start, stop }
}
