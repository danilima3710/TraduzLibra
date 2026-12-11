/**
 * Guarda os pontos de cada tomada do roteiro (#51). Só pontos do corpo, nunca imagem
 * (ADR-0011); o arquivo sai só pelo download do navegador.
 *
 * Formato `traduzlibra-gravacao` v1 (lido por `ml/`, #52):
 * - `person`, `device`, `consent`, `seed`, `createdAt`, `appVersion`;
 * - `takes[]`: uma por tentativa, com o item do roteiro (`item`, `block`, `signs`), `status`
 *   ("ok" ou "descartada"), começo e fim em ms e os quadros.
 * - Cada quadro: `t` (ms desde o começo da tomada), `w` e `h` (tamanho da imagem), `hands`
 *   (21 pontos [x, y, z] por mão), `handedness` (mesma ordem) e `pose` (33 pontos ou null).
 *   Números com 4 casas decimais.
 */
import type { HandFrame, Point } from '../hands/HandTracker'
import type { ScriptItem } from './script'

export const FORMAT = 'traduzlibra-gravacao'
export const FORMAT_VERSION = 1

export type Device = 'webcam' | 'celular'

export interface Consent {
  measure: boolean
  train: boolean
  publish: boolean
}

export interface SessionInfo {
  person: string
  device: Device
  consent: Consent
  seed: number
  appVersion: string
}

export interface RecordedFrame {
  t: number
  w: number
  h: number
  hands: number[][][]
  handedness: string[]
  pose: number[][] | null
}

export interface Take {
  item: number
  block: ScriptItem['block']
  signs: string[]
  status: 'ok' | 'descartada'
  startMs: number
  endMs: number
  frames: RecordedFrame[]
}

export interface RecordingFile extends SessionInfo {
  format: typeof FORMAT
  version: typeof FORMAT_VERSION
  createdAt: string
  takes: Take[]
}

const round = (v: number) => Math.round(v * 1e4) / 1e4
const points = (list: Point[]) => list.map((p) => [round(p.x), round(p.y), round(p.z)])

/** Código da pessoa: P seguido de 2 ou 3 dígitos (nunca o nome). */
export const PERSON_CODE = /^P\d{2,3}$/

export class Recorder {
  readonly info: SessionInfo
  readonly createdAt: string
  readonly takes: Take[] = []
  #current: Take | null = null

  constructor(info: SessionInfo, createdAt: Date = new Date()) {
    if (!PERSON_CODE.test(info.person)) throw new Error('código da pessoa inválido')
    if (!info.consent.measure) throw new Error('sem consentimento para medir')
    this.info = info
    this.createdAt = createdAt.toISOString()
  }

  get recording(): boolean {
    return this.#current !== null
  }

  /** Começa a gravar uma tomada do item. */
  start(item: ScriptItem, timestampMs: number): void {
    if (this.#current) throw new Error('já está gravando')
    this.#current = {
      item: item.id,
      block: item.block,
      signs: [...item.signs],
      status: 'ok',
      startMs: timestampMs,
      endMs: timestampMs,
      frames: [],
    }
  }

  /** Um quadro do MediaPipe; ignorado fora de uma tomada. */
  push(frame: HandFrame, timestampMs: number, width: number, height: number): void {
    const take = this.#current
    if (!take) return
    take.frames.push({
      t: round(timestampMs - take.startMs),
      w: width,
      h: height,
      hands: frame.hands.map(points),
      handedness: frame.handedness ? [...frame.handedness] : [],
      pose: frame.pose ? points(frame.pose) : null,
    })
  }

  /** Termina a tomada. Uma tomada anterior do mesmo item vira "descartada". */
  finish(timestampMs: number): Take {
    const take = this.#current
    if (!take) throw new Error('não está gravando')
    take.endMs = timestampMs
    for (const old of this.takes) if (old.item === take.item && old.status === 'ok') old.status = 'descartada'
    this.takes.push(take)
    this.#current = null
    return take
  }

  /** Abandona a tomada em andamento sem guardar. */
  cancel(): void {
    this.#current = null
  }

  /** Itens com uma tomada válida. */
  done(): Set<number> {
    return new Set(this.takes.filter((t) => t.status === 'ok').map((t) => t.item))
  }

  toFile(): RecordingFile {
    return { format: FORMAT, version: FORMAT_VERSION, ...this.info, createdAt: this.createdAt, takes: this.takes }
  }

  fileName(): string {
    return `${this.info.person}-${this.createdAt.slice(0, 10)}-${this.info.device}.json`
  }
}
