import { useCallback, useSyncExternalStore } from 'react'
import type { AvatarState, SignAvatar } from './SignAvatar'

/** Estado atual do avatar, atualizado a cada mudança. */
export function useAvatarState(avatar: SignAvatar): AvatarState {
  const subscribe = useCallback((onChange: () => void) => avatar.onStateChange(onChange), [avatar])
  return useSyncExternalStore(subscribe, () => avatar.state)
}
