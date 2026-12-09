/**
 * Spike #2 (ADR-0005, ADR-0006): MediaPipe Hand + Pose Landmarker e um modelo ONNX
 * fictício do tamanho previsto, medidos no próprio aparelho.
 */
import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import * as ort from 'onnxruntime-web/wasm'
import { HAND_MODEL_URL, MEDIAPIPE_WASM_URL, ONNXRUNTIME_WASM_URL, POSE_MODEL_URL } from '../src/hands/assets'
import { drawHands } from '../src/hands/drawHands'
import { buildDummyModel } from './dummyOnnx'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const video = $<HTMLVideoElement>('video')
const synthetic = $<HTMLCanvasElement>('synthetic')
const overlay = $<HTMLCanvasElement>('overlay')
const stateEl = $<HTMLParagraphElement>('state')
const statsEl = $<HTMLTableSectionElement>('stats')
const reportEl = $<HTMLTextAreaElement>('report')
const startBtn = $<HTMLButtonElement>('start')
const stopBtn = $<HTMLButtonElement>('stop')

/** Pontos da parte de cima do corpo usados pelo ADR-0005: nariz, olhos, ombros, cotovelos, pulsos. */
const UPPER_BODY = [0, 2, 5, 11, 12, 13, 14, 15, 16]
const ONNX_EVERY_MS = 200
const TARGET_FPS = 15

// ---------- medições ----------

class Samples {
  #values: number[] = []
  constructor(readonly max = 300) {}
  add(v: number) {
    this.#values.push(v)
    if (this.#values.length > this.max) this.#values.shift()
  }
  get count() {
    return this.#values.length
  }
  pct(p: number) {
    if (!this.#values.length) return NaN
    const sorted = [...this.#values].sort((a, b) => a - b)
    return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]
  }
  clear() {
    this.#values = []
  }
}

const m = {
  hand: new Samples(),
  pose: new Samples(),
  frame: new Samples(), // tempo total por quadro (mãos + pose + desenho)
  onnx: new Samples(),
  processedFps: 0,
  sourceFps: 0,
  handsSeen: 0,
  framesProcessed: 0,
}

const fmt = (ms: number) => (Number.isNaN(ms) ? '–' : `${ms.toFixed(1)} ms`)

// ---------- execução ----------

let running = false
let stopLoop = () => {}
let hand: HandLandmarker | null = null
let pose: PoseLandmarker | null = null
let session: ort.InferenceSession | null = null
let modelInfo = { parameters: 0, mb: 0 }
let delegateUsed = ''
let loadMs = { mediapipe: 0, onnx: 0 }

async function createLandmarkers(delegate: 'GPU' | 'CPU', withPose: boolean) {
  const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)
  const make = async (d: 'GPU' | 'CPU') => {
    const h = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: d },
      runningMode: 'VIDEO',
      numHands: 2,
    })
    const p = withPose
      ? await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: d },
          runningMode: 'VIDEO',
          numPoses: 1,
        })
      : null
    return { h, p }
  }
  try {
    const r = await make(delegate)
    delegateUsed = delegate
    return r
  } catch (error) {
    if (delegate === 'CPU') throw error
    console.warn('GPU falhou, usando CPU', error)
    const r = await make('CPU')
    delegateUsed = 'CPU (GPU falhou)'
    return r
  }
}

async function createSession() {
  ort.env.wasm.wasmPaths = ONNXRUNTIME_WASM_URL
  // Sem isolamento de origem (GitHub Pages) não há threads; fixar evita o aviso.
  ort.env.wasm.numThreads = 1
  const model = buildDummyModel()
  modelInfo = { parameters: model.parameters, mb: model.bytes.length / 1024 / 1024 }
  const s = await ort.InferenceSession.create(model.bytes, { executionProviders: ['wasm'] })
  const input = new ort.Tensor('float32', new Float32Array(model.inputDims.reduce((a, b) => a * b)), model.inputDims)
  return { s, input, inputName: model.inputName }
}

function drawSynthetic(t: number) {
  const ctx = synthetic.getContext('2d')!
  ctx.fillStyle = '#334'
  ctx.fillRect(0, 0, 640, 480)
  ctx.fillStyle = '#c97'
  ctx.beginPath()
  ctx.arc(320 + Math.sin(t / 500) * 150, 240 + Math.cos(t / 700) * 100, 60, 0, Math.PI * 2)
  ctx.fill()
}

function drawPose(points: { x: number; y: number }[] | undefined, w: number, h: number) {
  if (!points) return
  const ctx = overlay.getContext('2d')!
  ctx.fillStyle = '#f59e0b'
  for (const i of UPPER_BODY) {
    const p = points[i]
    if (!p) continue
    ctx.beginPath()
    ctx.arc(p.x * w, p.y * h, 6, 0, Math.PI * 2)
    ctx.fill()
  }
}

async function start() {
  const source = ($<HTMLSelectElement>('source').value as 'camera' | 'synthetic')
  const delegate = $<HTMLSelectElement>('delegate').value as 'GPU' | 'CPU'
  const withPose = $<HTMLInputElement>('pose').checked
  const withOnnx = $<HTMLInputElement>('onnx').checked

  startBtn.disabled = true
  for (const s of [m.hand, m.pose, m.frame, m.onnx]) s.clear()
  m.handsSeen = 0
  m.framesProcessed = 0

  try {
    let stream: MediaStream | null = null
    if (source === 'camera') {
      stateEl.textContent = 'Abrindo a câmera…'
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      video.srcObject = stream
      await video.play()
    }
    video.hidden = source !== 'camera'
    synthetic.hidden = source !== 'synthetic'

    stateEl.textContent = 'Baixando o MediaPipe…'
    let t0 = performance.now()
    ;({ h: hand, p: pose } = await createLandmarkers(delegate, withPose))
    loadMs.mediapipe = performance.now() - t0

    let onnx: Awaited<ReturnType<typeof createSession>> | null = null
    if (withOnnx) {
      stateEl.textContent = 'Preparando o modelo ONNX…'
      t0 = performance.now()
      onnx = await createSession()
      session = onnx.s
      loadMs.onnx = performance.now() - t0
    }

    running = true
    stopBtn.disabled = false
    stateEl.textContent = 'Medindo… (deixe rodar ao menos 20 s, com as mãos na frente da câmera)'

    // Quadros entregues pela fonte, para comparar com os processados.
    let sourceFrames = 0
    let processed = 0
    let windowStart = performance.now()
    let lastTs = 0
    let cancel = () => {}

    const tick = () => {
      if (!running) return
      const now = performance.now()
      const ts = Math.max(now, lastTs + 1)
      lastTs = ts
      sourceFrames++

      const src: HTMLVideoElement | HTMLCanvasElement = source === 'camera' ? video : synthetic
      if (source === 'synthetic') drawSynthetic(now)
      const w = source === 'camera' ? video.videoWidth : 640
      const h = source === 'camera' ? video.videoHeight : 480

      if (w > 0) {
        const f0 = performance.now()
        const handResult = hand!.detectForVideo(src, ts)
        const f1 = performance.now()
        m.hand.add(f1 - f0)
        const hands = handResult.landmarks
        if (hands.length) m.handsSeen++

        drawHands(overlay, { hands }, w, h)

        if (pose) {
          const p0 = performance.now()
          const poseResult = pose.detectForVideo(src, ts)
          m.pose.add(performance.now() - p0)
          drawPose(poseResult.landmarks[0], w, h)
        }
        m.frame.add(performance.now() - f0)
        processed++
        m.framesProcessed++
      }

      if (now - windowStart >= 1000) {
        m.processedFps = (processed * 1000) / (now - windowStart)
        m.sourceFps = (sourceFrames * 1000) / (now - windowStart)
        processed = 0
        sourceFrames = 0
        windowStart = now
        render()
      }

      if (source === 'camera' && 'requestVideoFrameCallback' in video) {
        const id = video.requestVideoFrameCallback(tick)
        cancel = () => video.cancelVideoFrameCallback(id)
      } else {
        const id = requestAnimationFrame(tick)
        cancel = () => cancelAnimationFrame(id)
      }
    }

    let onnxTimer: ReturnType<typeof setTimeout> | undefined
    const runOnnx = async () => {
      if (!running || !onnx) return
      const o0 = performance.now()
      await onnx.s.run({ [onnx.inputName]: onnx.input })
      m.onnx.add(performance.now() - o0)
      onnxTimer = setTimeout(runOnnx, ONNX_EVERY_MS)
    }

    tick()
    if (onnx) onnxTimer = setTimeout(runOnnx, ONNX_EVERY_MS)

    stopLoop = () => {
      cancel()
      clearTimeout(onnxTimer)
      for (const t of stream?.getTracks() ?? []) t.stop()
      video.srcObject = null
    }
  } catch (error) {
    stateEl.textContent = `Falhou: ${error instanceof Error ? error.message : String(error)}`
    console.error(error)
    await stop()
  }
}

async function stop() {
  running = false
  stopLoop()
  stopLoop = () => {}
  hand?.close()
  pose?.close()
  await session?.release()
  hand = pose = null
  session = null
  startBtn.disabled = false
  stopBtn.disabled = true
  render()
  if (stateEl.textContent?.startsWith('Medindo')) stateEl.textContent = 'Parado. Copie o resultado abaixo.'
}

// ---------- relatório ----------

function render() {
  const fpsOk = m.processedFps >= TARGET_FPS
  const rows: [string, string, string?][] = [
    ['Quadros processados/s', m.processedFps.toFixed(1), m.framesProcessed ? (fpsOk ? 'ok' : 'bad') : undefined],
    ['Quadros da fonte/s', m.sourceFps.toFixed(1)],
    ['Mãos: p50 / p95', `${fmt(m.hand.pct(50))} / ${fmt(m.hand.pct(95))}`],
    ['Pose: p50 / p95', `${fmt(m.pose.pct(50))} / ${fmt(m.pose.pct(95))}`],
    ['Quadro inteiro: p50 / p95', `${fmt(m.frame.pct(50))} / ${fmt(m.frame.pct(95))}`],
    ['ONNX a cada 200 ms: p50 / p95', `${fmt(m.onnx.pct(50))} / ${fmt(m.onnx.pct(95))}`, m.onnx.count ? (m.onnx.pct(95) < 30 ? 'ok' : 'bad') : undefined],
    ['Quadros com mãos', m.framesProcessed ? `${Math.round((m.handsSeen / m.framesProcessed) * 100)}%` : '–'],
    ['MediaPipe', delegateUsed || '–'],
    ['Modelo ONNX', modelInfo.parameters ? `${(modelInfo.parameters / 1e6).toFixed(2)} M parâmetros, ${modelInfo.mb.toFixed(1)} MB` : '–'],
    ['Carregamento', `MediaPipe ${fmt(loadMs.mediapipe)}, ONNX ${fmt(loadMs.onnx)}`],
  ]
  statsEl.replaceChildren(
    ...rows.map(([k, v, cls]) => {
      const tr = document.createElement('tr')
      const th = document.createElement('th')
      th.textContent = k
      const td = document.createElement('td')
      td.textContent = v
      if (cls) td.className = cls
      tr.append(th, td)
      return tr
    }),
  )

  reportEl.value = [
    `Spike #2 — ${new Date().toISOString()}`,
    `Aparelho: ${navigator.userAgent}`,
    `Tela: ${screen.width}×${screen.height} @${devicePixelRatio}x, vídeo ${video.videoWidth || 640}×${video.videoHeight || 480}`,
    `Fonte: ${$<HTMLSelectElement>('source').value}, núcleos: ${navigator.hardwareConcurrency ?? '?'}`,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    `Amostras: ${m.hand.count} quadros, ${m.onnx.count} inferências ONNX`,
  ].join('\n')
}

startBtn.addEventListener('click', () => void start())
stopBtn.addEventListener('click', () => void stop())
$<HTMLButtonElement>('copy').addEventListener('click', () => {
  reportEl.select()
  void navigator.clipboard?.writeText(reportEl.value)
})
render()
