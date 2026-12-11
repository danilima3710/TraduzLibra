/**
 * Máquina de estados do reconhecimento de sinais (ADR-0012), como redutor puro.
 *
 * Quem produz os eventos: a câmera (`camera/*`) e, a partir da fase 2, o MediaPipe e o
 * decodificador do modelo (`hands/*`, `sign/*`, ADR-0005 e ADR-0007). Por ser pura, a
 * interface pode ser testada e desenvolvida antes de o modelo existir.
 */

export type RecognitionStatus =
  | 'off' // câmera desligada (padrão, R7)
  | 'starting' // pedindo acesso à câmera
  | 'no-hands' // câmera ligada, sem mãos no quadro
  | 'ready' // mãos visíveis, nenhum sinal
  | 'recognizing' // uma classe subindo de confiança
  | 'recognized' // o decodificador emitiu um sinal
  | 'not-understood' // movimento sem classe acima do limiar (R5)
  | 'error' // a câmera não abriu

export type CameraError = 'not-allowed' | 'not-found' | 'unknown'

export interface RecognizedSign {
  id: number
  /** Palavra em português, como aparece no cartão. */
  label: string
  /** Id do sinal no contrato do modelo (ex.: "BANHEIRO"); é o que vai para o backend da frase. */
  code?: string
}

export interface RecognitionState {
  status: RecognitionStatus
  /** Sinais reconhecidos, em ordem. A pessoa pode remover um errado. */
  signs: RecognizedSign[]
  /** Sinal que está subindo de confiança, se houver. */
  candidate: string | null
  error: CameraError | null
  nextId: number
}

export type RecognitionEvent =
  | { type: 'camera/start' }
  | { type: 'camera/started' }
  | { type: 'camera/failed'; error: CameraError }
  | { type: 'camera/stop' }
  | { type: 'hands/lost' }
  | { type: 'hands/found' }
  | { type: 'sign/candidate'; label: string }
  | { type: 'sign/recognized'; label: string; code?: string }
  | { type: 'sign/rejected' }
  | { type: 'sign/none' }
  | { type: 'signs/remove'; id: number }
  | { type: 'signs/clear' }

export const initialRecognitionState: RecognitionState = {
  status: 'off',
  signs: [],
  candidate: null,
  error: null,
  nextId: 1,
}

/** Estados em que a câmera está entregando imagem e os eventos do reconhecedor valem. */
const LIVE: ReadonlySet<RecognitionStatus> = new Set(['no-hands', 'ready', 'recognizing', 'recognized', 'not-understood'])

export function isCameraLive(status: RecognitionStatus): boolean {
  return LIVE.has(status) || status === 'starting'
}

export function recognitionReducer(state: RecognitionState, event: RecognitionEvent): RecognitionState {
  switch (event.type) {
    case 'camera/start':
      return state.status === 'off' || state.status === 'error'
        ? { ...state, status: 'starting', error: null, candidate: null }
        : state

    case 'camera/started':
      // Sem reconhecedor ligado ainda, "pronto" é o estado neutro; o MediaPipe avisa se faltarem mãos.
      return state.status === 'starting' ? { ...state, status: 'ready' } : state

    case 'camera/failed':
      return state.status === 'starting' ? { ...state, status: 'error', error: event.error } : state

    case 'camera/stop':
      return { ...state, status: 'off', candidate: null, error: null }

    case 'signs/remove':
      return { ...state, signs: state.signs.filter((s) => s.id !== event.id) }

    case 'signs/clear':
      return { ...state, signs: [] }
  }

  // Daqui para baixo, só com a câmera entregando imagem.
  if (!LIVE.has(state.status)) return state

  switch (event.type) {
    case 'hands/lost':
      return { ...state, status: 'no-hands', candidate: null }

    case 'hands/found':
      return state.status === 'no-hands' ? { ...state, status: 'ready' } : state

    case 'sign/candidate':
      return { ...state, status: 'recognizing', candidate: event.label }

    case 'sign/recognized':
      return {
        ...state,
        status: 'recognized',
        candidate: null,
        signs: [...state.signs, { id: state.nextId, label: event.label, code: event.code }],
        nextId: state.nextId + 1,
      }

    case 'sign/rejected':
      return { ...state, status: 'not-understood', candidate: null }

    case 'sign/none':
      return state.status === 'no-hands' ? state : { ...state, status: 'ready', candidate: null }
  }
}
