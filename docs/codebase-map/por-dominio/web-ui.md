---
last_mapped: 2026-12-11T18:10:00Z
part_of: docs/codebase-map/por-dominio/INDEX.md
summary: Telas — main.tsx (injeção de dependências), App.tsx (hash e guias), painéis, Sobre, ícones e páginas de spike.
---

# web/src/ui, App e spikes — Telas

Decisões: [ADR-0012](../../adr/0012-interface-por-icones-e-estados.md) (ícones e estados), [ADR-0011](../../adr/0011-privacidade-no-aparelho.md) (câmera desliga ao sair).

| Arquivo | Papel |
|---|---|
| `main.tsx` | Cria `VLibrasAvatar` (com rodapé no celular), `WebSpeechToText`, `MediaPipeHandTracker({ withPose: true })`, `OnnxSignClassifier` e passa ao `App` com `navigator.mediaDevices` |
| `App.tsx` | Telas por hash: conversa, `#sobre`, `#gravar`. Guias `signer` (Libras → português) e `speaker` (português → Libras), padrão WAI-ARIA com ativação manual (setas só movem o foco). Foco vai ao título ao trocar de tela |
| `useHashView.ts` | `useSyncExternalStore` sobre `hashchange` |
| `ui/SignerPanel.tsx` | Câmera + `useHandTracking` + `useSignRecognition` + `recognitionReducer`; mostra estado, candidato e lista de sinais (remover um, limpar) |
| `ui/TextToSign.tsx` | Campo de texto, microfone (`useDictation`), envio ao avatar, estado do avatar, repetir |
| `ui/RecordingPanel.tsx` | Modo de gravação ([web-gravacao.md](web-gravacao.md)) |
| `ui/About.tsx` | Sobre e privacidade |
| `ui/icons.tsx` | Ícones SVG |
| `index.css` | Layout; reserva o lugar do avatar (coluna no desktop, rodapé no celular) |
| `web/spikes/` | `vlibras.html`, `avatar.html`, `mediapipe.html` + `mediapipe.ts`, `dummyOnnx.ts`: testes manuais; `mediapipe.html` é publicado |

## Ciclo de vida

- Guia de Libras abre primeiro, com a câmera desligada. Sair dela **desmonta** o `SignerPanel`, o que desliga a câmera.
- O avatar só é baixado na primeira abertura da guia de português; depois ela fica montada para não perder a última frase.
- A janela do VLibras é escondida por `data-avatar-hidden` no `<html>` fora da guia de português.

Testes: `App.test.tsx`, `ui/*.test.tsx`.
