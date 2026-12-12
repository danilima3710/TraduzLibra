/**
 * Uma gravação de palavra (ADR-0015). Só pontos do corpo, nunca imagem.
 *
 * Formato `traduzlibra-gravacao` v2, guardado em gzip:
 * - `word` (id em `palavras`), `device`, `appVersion`, `durationMs`;
 * - `poseIndices`: quais pontos do MediaPipe Pose estão em `pose`, na ordem;
 * - `frames[]`: `t` (ms desde o começo), `w` e `h` (tamanho da imagem), `hands` (21 pontos
 *   [x, y, z] por mão), `handedness` (mesma ordem) e `pose` (7 pontos, ou null se não achou a
 *   pessoa). Números com 4 casas decimais, sem espelhar.
 *
 * O v1, com o roteiro inteiro num arquivo, continua em `recording/Recorder.ts`.
 */
import type { HandFrame, Point } from '../hands/HandTracker'
import { POSE_INDICES } from '../recognition/normalize'
import { FORMAT, type Device, type RecordedFrame } from '../recording/Recorder'

export interface TakeFile {
  format: typeof FORMAT
  version: 2
  word: string
  device: Device
  appVersion: string
  durationMs: number
  poseIndices: number[]
  frames: RecordedFrame[]
}

const round = (v: number) => Math.round(v * 1e4) / 1e4
const xyz = (p: Point) => [round(p.x), round(p.y), round(p.z)]

export class TakeRecorder {
  readonly #startMs: number
  readonly #frames: RecordedFrame[] = []

  constructor(startMs: number) {
    this.#startMs = startMs
  }

  push(frame: HandFrame, timestampMs: number, width: number, height: number): void {
    this.#frames.push({
      t: round(timestampMs - this.#startMs),
      w: width,
      h: height,
      hands: frame.hands.map((hand) => hand.map(xyz)),
      handedness: [...(frame.handedness ?? [])],
      pose: frame.pose ? POSE_INDICES.map((i) => xyz(frame.pose![i])) : null,
    })
  }

  finish(info: { word: string; device: Device; appVersion: string }): TakeFile {
    return {
      format: FORMAT,
      version: 2,
      ...info,
      durationMs: Math.max(1, Math.round(this.#frames.at(-1)?.t ?? 0)),
      poseIndices: [...POSE_INDICES],
      frames: this.#frames,
    }
  }
}

/** O que atrapalha a gravação, em palavras simples; vazio se parece boa. */
export function takeProblems(take: TakeFile, expectHands: boolean): string[] {
  const n = take.frames.length
  if (n < 2) return ['A câmera não entregou imagens.']
  const problems: string[] = []
  if (expectHands && take.frames.filter((f) => f.hands.length > 0).length < n * 0.25) {
    problems.push('Suas mãos quase não apareceram.')
  }
  if (take.frames.filter((f) => f.pose).length < n * 0.75) {
    problems.push('Seu corpo saiu do quadro. Apareça da cintura para cima.')
  }
  if ((n * 1000) / take.durationMs < 10) {
    problems.push('O aparelho está lento e gravou poucos quadros. Feche outros programas.')
  }
  return problems
}

export async function encodeTake(take: TakeFile): Promise<string> {
  const stream = new Response(JSON.stringify(take)).body!.pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** O JSON da gravação. O Postgres quebra o base64 em linhas; `atob` ignora as quebras. */
export async function decodeTake(base64: string): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const stream = new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}
