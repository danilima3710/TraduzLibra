import { useSyncExternalStore } from 'react'

export type View = 'conversation' | 'about'

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const read = (): View => (window.location.hash === '#sobre' ? 'about' : 'conversation')

/** Tela atual pelo hash (`#sobre`), para o link ser compartilhável e o "voltar" do navegador funcionar. */
export function useHashView(): View {
  return useSyncExternalStore(subscribe, read, () => 'conversation')
}
