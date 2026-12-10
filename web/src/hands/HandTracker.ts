/** Um ponto normalizado: x e y de 0 a 1 em relação ao quadro; z relativo ao pulso. */
export interface Point {
  x: number
  y: number
  z: number
}

export interface HandFrame {
  /** Uma lista de 21 pontos por mão encontrada (0, 1 ou 2 mãos). */
  hands: Point[][]
  /** "Left" ou "Right" segundo o MediaPipe, na mesma ordem de `hands`. */
  handedness?: string[]
  /** 33 pontos do Pose Landmarker, quando a pose está ligada; null se não achou a pessoa. */
  pose?: Point[] | null
}

export type TrackerSource = HTMLVideoElement | HTMLCanvasElement

/**
 * Extrai os pontos das mãos de um quadro (ADR-0005). A imagem não sai do aparelho.
 * O app depende só desta interface; os testes usam uma versão falsa.
 */
export interface HandTracker {
  /** Baixa o WASM e o modelo. Pode ser chamado mais de uma vez. */
  load(): Promise<void>
  /** Processa um quadro. `timestampMs` precisa crescer a cada chamada. */
  detect(source: TrackerSource, timestampMs: number): HandFrame
  close(): void
}

/** Ligações entre os 21 pontos da mão (mesma numeração do MediaPipe), para desenhar o esqueleto. */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4], // polegar
  [0, 5], [5, 6], [6, 7], [7, 8], // indicador
  [5, 9], [9, 10], [10, 11], [11, 12], // médio
  [9, 13], [13, 14], [14, 15], [15, 16], // anelar
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20], // mínimo e palma
]
