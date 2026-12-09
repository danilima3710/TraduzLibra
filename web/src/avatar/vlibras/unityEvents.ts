/**
 * Eventos que o player Unity do VLibras envia à página por `postMessage`
 * (`UNITY_EVENTS` em src/player/constants/unity.ts do vlibras-web-browsers).
 */
export const UNITY_EVENT = {
  LOADED: 'on_load_player',
  PLAYING_STATE: 'on_playing_state_change',
} as const

export interface UnityEvent {
  event: string
  data: unknown
}

/** Devolve o evento se a mensagem veio do player VLibras (`origin` esperado), senão `null`. */
export function parseUnityEvent(message: MessageEvent, origin: string): UnityEvent | null {
  if (message.origin !== origin) return null

  const data: unknown = message.data
  if (!data || typeof data !== 'object') return null

  const { type, event, data: payload } = data as Record<string, unknown>
  if (type !== 'unity_event' || typeof event !== 'string') return null

  return { event, data: payload }
}

/** `on_playing_state_change` traz `["True"|"False", ...]`; o primeiro valor diz se está tocando. */
export function isPlaying(data: unknown): boolean {
  return Array.isArray(data) && String(data[0]).toLowerCase() === 'true'
}
