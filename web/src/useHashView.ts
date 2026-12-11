import { useSyncExternalStore } from 'react'

export type View = 'conversation' | 'about' | 'record'

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

const VIEWS: Record<string, View> = { '#sobre': 'about', '#gravar': 'record' }

const read = (): View => VIEWS[window.location.hash] ?? 'conversation'

/** Tela atual pelo hash (`#sobre`, `#gravar`), para o link ser compartilhável e o "voltar" do navegador funcionar. */
export function useHashView(): View {
  return useSyncExternalStore(subscribe, read, () => 'conversation')
}
