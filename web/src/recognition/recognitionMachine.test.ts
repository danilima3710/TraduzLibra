import { describe, expect, it } from 'vitest'
import {
  initialRecognitionState,
  recognitionReducer,
  type RecognitionEvent,
  type RecognitionState,
} from './recognitionMachine'

const run = (events: RecognitionEvent[], from: RecognitionState = initialRecognitionState) =>
  events.reduce(recognitionReducer, from)

const live = () => run([{ type: 'camera/start' }, { type: 'camera/started' }])

describe('recognitionReducer', () => {
  it('começa com a câmera desligada e sem sinais', () => {
    expect(initialRecognitionState.status).toBe('off')
    expect(initialRecognitionState.signs).toEqual([])
  })

  describe('câmera', () => {
    it('off → starting → ready', () => {
      const starting = run([{ type: 'camera/start' }])
      expect(starting.status).toBe('starting')
      expect(recognitionReducer(starting, { type: 'camera/started' }).status).toBe('ready')
    })

    it('falha ao abrir vai para error com o motivo, e dá para tentar de novo', () => {
      const failed = run([{ type: 'camera/start' }, { type: 'camera/failed', error: 'not-allowed' }])
      expect(failed).toMatchObject({ status: 'error', error: 'not-allowed' })

      const retry = recognitionReducer(failed, { type: 'camera/start' })
      expect(retry).toMatchObject({ status: 'starting', error: null })
    })

    it('desligar volta para off e mantém os sinais', () => {
      const state = run([{ type: 'sign/recognized', label: 'OI' }, { type: 'camera/stop' }], live())
      expect(state.status).toBe('off')
      expect(state.signs.map((s) => s.label)).toEqual(['OI'])
    })

    it('ignora "started" e "failed" fora de starting', () => {
      expect(run([{ type: 'camera/started' }]).status).toBe('off')
      expect(run([{ type: 'camera/failed', error: 'unknown' }]).status).toBe('off')
    })

    it('ignora "start" se já está ligada', () => {
      const state = live()
      expect(recognitionReducer(state, { type: 'camera/start' })).toBe(state)
    })
  })

  describe('reconhecimento', () => {
    it('ignora eventos do reconhecedor com a câmera desligada', () => {
      const state = run([{ type: 'sign/recognized', label: 'OI' }, { type: 'hands/lost' }])
      expect(state).toEqual(initialRecognitionState)
    })

    it('sem mãos → mãos encontradas → pronto', () => {
      const noHands = run([{ type: 'hands/lost' }], live())
      expect(noHands.status).toBe('no-hands')
      expect(recognitionReducer(noHands, { type: 'hands/found' }).status).toBe('ready')
    })

    it('candidato → reconhecido adiciona um cartão em ordem', () => {
      const state = run(
        [
          { type: 'sign/candidate', label: 'OI' },
          { type: 'sign/recognized', label: 'OI' },
          { type: 'sign/none' },
          { type: 'sign/candidate', label: 'OBRIGADO' },
          { type: 'sign/recognized', label: 'OBRIGADO' },
        ],
        live(),
      )
      expect(state.status).toBe('recognized')
      expect(state.candidate).toBeNull()
      expect(state.signs).toEqual([
        { id: 1, label: 'OI' },
        { id: 2, label: 'OBRIGADO' },
      ])
    })

    it('mostra o candidato enquanto reconhece', () => {
      const state = run([{ type: 'sign/candidate', label: 'CASA' }], live())
      expect(state).toMatchObject({ status: 'recognizing', candidate: 'CASA' })
    })

    it('R5: rejeitado vai para "não entendi" sem acrescentar palavra', () => {
      const state = run([{ type: 'sign/candidate', label: 'CASA' }, { type: 'sign/rejected' }], live())
      expect(state).toMatchObject({ status: 'not-understood', candidate: null, signs: [] })
    })

    it('"nenhum sinal" volta para pronto, mas não tira de "sem mãos"', () => {
      expect(run([{ type: 'sign/rejected' }, { type: 'sign/none' }], live()).status).toBe('ready')
      expect(run([{ type: 'hands/lost' }, { type: 'sign/none' }], live()).status).toBe('no-hands')
    })

    it('perder as mãos descarta o candidato', () => {
      const state = run([{ type: 'sign/candidate', label: 'OI' }, { type: 'hands/lost' }], live())
      expect(state).toMatchObject({ status: 'no-hands', candidate: null })
    })
  })

  describe('cartões', () => {
    it('remove um sinal errado e limpa todos', () => {
      const withSigns = run(
        [
          { type: 'sign/recognized', label: 'OI' },
          { type: 'sign/recognized', label: 'CASA' },
          { type: 'sign/recognized', label: 'TCHAU' },
        ],
        live(),
      )
      const removed = recognitionReducer(withSigns, { type: 'signs/remove', id: 2 })
      expect(removed.signs.map((s) => s.label)).toEqual(['OI', 'TCHAU'])

      expect(recognitionReducer(removed, { type: 'signs/clear' }).signs).toEqual([])
    })

    it('os ids continuam únicos depois de remover', () => {
      const state = run(
        [{ type: 'sign/recognized', label: 'A' }, { type: 'signs/remove', id: 1 }, { type: 'sign/recognized', label: 'B' }],
        live(),
      )
      expect(state.signs).toEqual([{ id: 2, label: 'B' }])
    })
  })
})
