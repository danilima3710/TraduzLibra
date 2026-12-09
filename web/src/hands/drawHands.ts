import { HAND_CONNECTIONS, type HandFrame } from './HandTracker'

const COLORS = ['#22c55e', '#38bdf8'] // uma cor por mão

/**
 * Desenha o esqueleto das mãos num canvas do mesmo tamanho do vídeo. O canvas é
 * espelhado pelo CSS junto com o vídeo, então os pontos entram sem conversão.
 */
export function drawHands(canvas: HTMLCanvasElement, frame: HandFrame, width: number, height: number): void {
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, width, height)
  const scale = Math.max(width, height) / 640
  ctx.lineCap = 'round'

  frame.hands.forEach((hand, i) => {
    const color = COLORS[i % COLORS.length]
    ctx.strokeStyle = color
    ctx.lineWidth = 4 * scale
    ctx.beginPath()
    for (const [a, b] of HAND_CONNECTIONS) {
      const p = hand[a]
      const q = hand[b]
      if (!p || !q) continue
      ctx.moveTo(p.x * width, p.y * height)
      ctx.lineTo(q.x * width, q.y * height)
    }
    ctx.stroke()

    ctx.fillStyle = '#ffffff'
    for (const p of hand) {
      ctx.beginPath()
      ctx.arc(p.x * width, p.y * height, 4 * scale, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

export function clearCanvas(canvas: HTMLCanvasElement | null): void {
  canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
}
