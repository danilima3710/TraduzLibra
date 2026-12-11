---
last_mapped: 2026-12-11T18:10:00Z
part_of: docs/codebase-map/por-dominio/INDEX.md
summary: Fala → texto — interface SpeechToText, Web Speech API, Fake e o hook useDictation.
---

# web/src/speech — Fala → texto

Decisão: [ADR-0004](../../adr/0004-fala-para-texto-web-speech.md) (Web Speech API, texto sempre editável antes de enviar). Requisito R2.

| Arquivo | Papel |
|---|---|
| `SpeechToText.ts` | Interface: `supported`, `start(handlers)`, `stop()`. Handlers `onPartial`, `onFinal`, `onError(kind)`, `onEnd` (sempre chamado). `SpeechErrorKind = not-allowed \| no-speech \| audio-capture \| network \| unknown` |
| `WebSpeechToText.ts` | Usa `SpeechRecognition` ou `webkitSpeechRecognition`, `lang` pt-BR, resultados parciais. Declara tipos mínimos próprios (a API não está no `lib.dom`) |
| `FakeSpeechToText.ts` | Versão falsa para testes |
| `useDictation.ts` | Acrescenta o ditado ao texto que já estava no campo; o parcial é trocado pelo final. Para de ouvir ao desmontar. Nunca envia sozinho |
| `index.ts` | Reexporta |

## Gotchas

- Firefox não tem reconhecimento: `supported = false` e o botão do microfone não aparece.
- O áudio pode ir aos servidores do Google ou da Microsoft, conforme o navegador — único caso, além do texto ao VLibras, em que algo sai do aparelho.
- `TextToSign` passa `active={false}` quando a guia fica escondida, para parar de ouvir.

Testes: `WebSpeechToText.test.ts`.
