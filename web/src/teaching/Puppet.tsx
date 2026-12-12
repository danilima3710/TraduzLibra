import { useEffect, useRef } from 'react'
import { drawPuppet } from './drawPuppet'
import type { TakeFile } from './takeFile'

/** Toca a gravação uma vez, como boneco. É tudo o que será enviado: não há imagem. */
export function Puppet({ take, playing, onEnd }: { take: TakeFile; playing: boolean; onEnd: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const position = useRef(0)
  const onEndRef = useRef(onEnd)
  useEffect(() => {
    onEndRef.current = onEnd
  }, [onEnd])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !playing) return
    let id = 0
    let startedAt: number | null = null
    const from = position.current
    const tick = (time: number) => {
      startedAt ??= time
      const t = from + time - startedAt
      position.current = t
      const frame = take.frames.findLast((f) => f.t <= t) ?? take.frames[0]
      if (frame) drawPuppet(canvas, frame)
      if (t >= take.durationMs) {
        position.current = 0
        onEndRef.current()
        return
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [take, playing])

  return (
    <canvas ref={canvasRef} className="puppet" role="img" aria-label="Boneco repetindo os movimentos gravados" />
  )
}
