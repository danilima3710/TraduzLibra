---
last_mapped: 2026-12-11T18:10:00Z
part_of: docs/codebase-map/por-dominio/INDEX.md
summary: Português → Libras — interface SignAvatar, fila QueuedSignAvatar, integração com o widget VLibras e o Fake de testes.
---

# web/src/avatar — Português → Libras

Decisão: [ADR-0003](../../adr/0003-avatar-vlibras.md) (widget oficial, adaptador, fila).

| Arquivo | Papel |
|---|---|
| `SignAvatar.ts` | Interface: `state`, `load()`, `translate(text): Promise<SignResult>`, `cancel()`, `onStateChange()`. `AvatarState = idle \| loading \| ready \| signing \| error`; `SignResult = signed \| cancelled \| failed` |
| `QueuedSignAvatar.ts` | Classe abstrata com fila e estados. Subclasses implementam `loadAvatar()` e `signOne(text, signal)`. `translate` nunca rejeita; texto vazio → `failed`; frases antes do `load` esperam na fila; `cancel()` esvazia a fila e aborta a atual |
| `vlibras/VLibrasAvatar.ts` | Injeta o script do widget (`https://vlibras.gov.br/app`), põe a frase num elemento de legenda e dispara um clique sintético. Timeouts: carregar 90 s (primeira visita > 30 s), iniciar e sinalizar configuráveis. `VLIBRAS_DOCK_BOTTOM_ON_MOBILE` leva a janela ao rodapé no celular |
| `vlibras/unityEvents.ts` | `parseUnityEvent(message, origin)` filtra `postMessage` do player (`type: 'unity_event'`); `on_load_player`, `on_playing_state_change` (`isPlaying`) |
| `FakeSignAvatar.ts` | Avatar falso para testes e para a interface sem rede |
| `useAvatarState.ts` | Hook com `useSyncExternalStore` |
| `index.ts` | Reexporta a API pública do módulo |

## Fluxo de uma frase

`TextToSign` → `translate` → fila → `#drain` (estado `signing`) → `VLibrasAvatar.signOne` → clique sintético → player Unity avisa início/fim → resolve → próxima frase → estado `ready`.

## Gotchas

- Sem API pública: o clique depende da flag interna `__vlibrasSyntheticClick` (`VLIBRAS_IGNORE_CLICK_FLAG`) e o CSS do rodapé de `#vlibras-app.top-1/2`. Se o widget mudar, quebra sem erro.
- Não dá para mudar a velocidade nem interromper o sinal em andamento.
- O widget é único por página: `main.tsx` cria um só `VLibrasAvatar`. A janela fica fora do React; `App.tsx` a esconde com o atributo `data-avatar-hidden` no `<html>`.
- A política CSP do site não vale dentro do iframe do VLibras.

Testes: `FakeSignAvatar.test.ts`, `vlibras/VLibrasAvatar.test.ts`.
