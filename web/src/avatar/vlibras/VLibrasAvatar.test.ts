import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VLIBRAS_IGNORE_CLICK_FLAG, VLibrasAvatar } from './VLibrasAvatar'

const ORIGIN = 'https://vlibras.gov.br'
const PATH = `${ORIGIN}/app`

/** Simula uma mensagem do player Unity chegando à página. */
function unity(event: string, data?: unknown, origin = ORIGIN) {
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'unity_event', event, data }, origin }))
}
const playing = () => unity('on_playing_state_change', ['True', 'False', 'False', 'True', 'True'])
const stopped = () => unity('on_playing_state_change', ['False', 'False', 'False', 'False', 'True'])

/** Simula o script do VLibras: expõe VLibras.Widget e VLibrasWidget.open. */
function fakeWidget() {
  const Widget = vi.fn()
  const open = vi.fn()
  const loadScript = vi.fn(async () => {
    Object.assign(window, { VLibras: { Widget }, VLibrasWidget: { open } })
  })
  return { Widget, open, loadScript }
}

/** Clique que o widget vai receber na captura do body, para inspecionar o que chegou. */
function captureBodyClicks() {
  const clicks: MouseEvent[] = []
  const listener = (e: MouseEvent) => clicks.push(e)
  document.body.addEventListener('click', listener, true)
  return { clicks, stop: () => document.body.removeEventListener('click', listener, true) }
}

async function loadedAvatar(options: ConstructorParameters<typeof VLibrasAvatar>[0] = {}) {
  const widget = fakeWidget()
  const avatar = new VLibrasAvatar({ path: PATH, loadScript: widget.loadScript, ...options })
  const loading = avatar.load()
  await vi.advanceTimersByTimeAsync(0)
  unity('on_load_player')
  await loading
  return { avatar, widget }
}

describe('VLibrasAvatar', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    Reflect.deleteProperty(window, 'VLibras')
    Reflect.deleteProperty(window, 'VLibrasWidget')
  })

  describe('load()', () => {
    it('carrega o script oficial, cria o widget, abre e espera o player', async () => {
      const widget = fakeWidget()
      const avatar = new VLibrasAvatar({ path: `${PATH}/`, loadScript: widget.loadScript })

      const loading = avatar.load()
      await vi.advanceTimersByTimeAsync(0)

      expect(widget.loadScript).toHaveBeenCalledWith(`${PATH}/vlibras-plugin.js`)
      expect(widget.Widget).toHaveBeenCalledWith(PATH)
      expect(widget.open).toHaveBeenCalledWith(true)
      expect(avatar.state).toBe('loading')

      unity('on_load_player')
      await loading
      expect(avatar.state).toBe('ready')
    })

    it('ignora mensagens de outra origem', async () => {
      const widget = fakeWidget()
      const avatar = new VLibrasAvatar({ path: PATH, loadScript: widget.loadScript, loadTimeoutMs: 1000 })
      const loading = avatar.load()
      const assertion = expect(loading).rejects.toThrow('não respondeu')
      await vi.advanceTimersByTimeAsync(0)

      unity('on_load_player', undefined, 'https://outro-site.example')
      await vi.advanceTimersByTimeAsync(1000)

      await assertion
      expect(avatar.state).toBe('error')
    })

    it('falha se o script não expõe o widget', async () => {
      const avatar = new VLibrasAvatar({ path: PATH, loadScript: async () => {} })
      await expect(avatar.load()).rejects.toThrow('VLibras.Widget')
      expect(avatar.state).toBe('error')
    })

    it('falha se o script não carrega', async () => {
      const avatar = new VLibrasAvatar({
        path: PATH,
        loadScript: () => Promise.reject(new Error('rede fora')),
      })
      await expect(avatar.load()).rejects.toThrow('rede fora')
      expect(avatar.state).toBe('error')
    })

    it('aplica widgetStyles no shadow root do widget quando ele aparece', async () => {
      const widget = fakeWidget()
      const avatar = new VLibrasAvatar({ path: PATH, loadScript: widget.loadScript, widgetStyles: '#x{}' })
      const loading = avatar.load()
      await vi.advanceTimersByTimeAsync(0)

      // O widget cria o host depois de carregar o próprio módulo.
      const host = document.createElement('div')
      host.id = 'vlibras-app-root'
      const root = host.attachShadow({ mode: 'open' })
      document.body.appendChild(host)
      await vi.advanceTimersByTimeAsync(0)

      unity('on_load_player')
      await loading

      const styles = root.querySelectorAll('style[data-traduzlibra]')
      expect(styles).toHaveLength(1)
      expect(styles[0].textContent).toBe('#x{}')
    })
  })

  describe('translate()', () => {
    it('coloca a frase na legenda e dispara um clique que o widget não ignora', async () => {
      const { avatar } = await loadedAvatar()
      const body = captureBodyClicks()

      void avatar.translate('Bom dia')

      const caption = document.querySelector<HTMLElement>('[data-traduzlibra-avatar-caption]')
      expect(caption?.textContent).toBe('Bom dia')
      expect(caption?.getAttribute('aria-hidden')).toBe('true')
      expect(body.clicks).toHaveLength(1)
      expect(body.clicks[0].target).toBe(caption)
      expect(VLIBRAS_IGNORE_CLICK_FLAG in body.clicks[0]).toBe(false)
      body.stop()
    })

    it('resolve "signed" só no "parado" que vem depois de "tocando"', async () => {
      const { avatar } = await loadedAvatar()
      let result: string | undefined
      void avatar.translate('Bom dia').then((r) => (result = r))

      stopped() // o widget para o que estava tocando
      await vi.advanceTimersByTimeAsync(0)
      expect(result).toBeUndefined()
      expect(avatar.state).toBe('signing')

      playing()
      await vi.advanceTimersByTimeAsync(0)
      expect(result).toBeUndefined()

      stopped()
      await vi.advanceTimersByTimeAsync(0)
      expect(result).toBe('signed')
      expect(avatar.state).toBe('ready')
    })

    it('só envia a próxima frase quando a atual termina', async () => {
      const { avatar } = await loadedAvatar()
      const body = captureBodyClicks()

      const first = avatar.translate('Oi')
      const second = avatar.translate('Tchau')
      const caption = () => document.querySelector('[data-traduzlibra-avatar-caption]')?.textContent

      expect(body.clicks).toHaveLength(1)
      expect(caption()).toBe('Oi')

      playing()
      stopped()
      await expect(first).resolves.toBe('signed')

      expect(body.clicks).toHaveLength(2)
      expect(caption()).toBe('Tchau')

      playing()
      stopped()
      await expect(second).resolves.toBe('signed')
      body.stop()
    })

    it('resolve "failed" se a sinalização não começa a tempo, e segue a fila', async () => {
      const { avatar } = await loadedAvatar({ startTimeoutMs: 5000 })
      const first = avatar.translate('Oi')
      const second = avatar.translate('Tchau')

      await vi.advanceTimersByTimeAsync(5000)
      await expect(first).resolves.toBe('failed')

      playing()
      stopped()
      await expect(second).resolves.toBe('signed')
    })

    it('resolve "failed" se a sinalização não termina a tempo', async () => {
      const { avatar } = await loadedAvatar({ signTimeoutMs: 60_000 })
      const result = avatar.translate('Oi')
      playing()
      await vi.advanceTimersByTimeAsync(60_000)
      await expect(result).resolves.toBe('failed')
    })

    it('cancel() encerra a frase atual sem esperar o player', async () => {
      const { avatar } = await loadedAvatar()
      const result = avatar.translate('Oi')
      playing()
      avatar.cancel()
      await expect(result).resolves.toBe('cancelled')
      expect(avatar.state).toBe('ready')
    })
  })

  describe('proteção dos cliques do app', () => {
    it('marca os cliques do app para o widget ignorar', async () => {
      await loadedAvatar()
      const button = document.createElement('button')
      button.textContent = 'Enviar'
      document.body.appendChild(button)
      const body = captureBodyClicks()

      button.click()

      expect(body.clicks).toHaveLength(1)
      expect(VLIBRAS_IGNORE_CLICK_FLAG in body.clicks[0]).toBe(true)
      body.stop()
    })

    it('não quebra se o clique já vier marcado pelo próprio widget', async () => {
      await loadedAvatar()
      const event = new MouseEvent('click', { bubbles: true })
      Object.defineProperty(event, VLIBRAS_IGNORE_CLICK_FLAG, { value: true })
      expect(() => document.body.dispatchEvent(event)).not.toThrow()
    })
  })
})
