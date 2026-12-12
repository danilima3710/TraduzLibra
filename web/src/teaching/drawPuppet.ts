import { drawHands } from '../hands/drawHands'
import type { RecordedFrame } from '../recording/Recorder'

// Posições em `pose`: nariz, ombros, cotovelos e pulsos (takeFile.ts).
const BODY: ReadonlyArray<readonly [number, number]> = [[1, 2], [1, 3], [3, 5], [2, 4], [4, 6]]

export function drawPuppet(canvas: HTMLCanvasElement, frame: RecordedFrame): void {
  const { w, h, pose } = frame
  drawHands(canvas, { hands: frame.hands.map((hand) => hand.map(([x, y, z]) => ({ x, y, z }))) }, w, h)
  const ctx = canvas.getContext('2d')
  if (!ctx || !pose) return
  const at = (i: number) => [pose[i][0] * w, pose[i][1] * h] as const

  ctx.save()
  ctx.globalCompositeOperation = 'destination-over' // o corpo fica atrás das mãos
  ctx.strokeStyle = '#c9cee0'
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(w, h) / 80
  ctx.beginPath()
  for (const [a, b] of BODY) {
    ctx.moveTo(...at(a))
    ctx.lineTo(...at(b))
  }
  ctx.stroke()
  const [lx, ly] = at(1)
  const [rx, ry] = at(2)
  ctx.beginPath()
  ctx.arc(...at(0), Math.hypot(lx - rx, ly - ry) * 0.3, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}
