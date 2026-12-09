# ADR-0004 — Fala → texto com Web Speech API e texto editável

- **Status:** Aceito: implementado na [#7](https://github.com/danilima3710/TraduzLibra/issues/7) (`web/src/speech/`). A fala real ainda precisa ser testada num navegador com microfone; ver o README.
- **Data:** 2026-12-08
- **Requisitos:** R2

## Contexto

R2 pede que a fala da pessoa ouvinte vire texto editável e siga para o avatar. Sem backend no P0 (ADR-0001), a transcrição precisa acontecer no navegador ou em um serviço que o navegador já oferece.

## Decisão

- Usar a **Web Speech API** (`SpeechRecognition` / `webkitSpeechRecognition`) com `lang = "pt-BR"` e resultados parciais (`interimResults`) para mostrar o texto enquanto a pessoa fala.
- Ao terminar a fala, o texto fica **num campo editável**; a pessoa confirma com o ícone de enviar, e o texto segue para `SignAvatar.translate` (ADR-0003). Um modo "enviar automaticamente após X s de silêncio" pode ser ativado depois, mas não é o padrão — evita mandar ao avatar uma transcrição errada.
- Encapsular atrás de `SpeechToText` (`start`, `stop`, `onPartial`, `onFinal`, `isSupported`).
- **Sem suporte no navegador** (ex.: Firefox): o ícone de microfone some e o campo de texto continua funcionando (R1 cobre o caso).

## Alternativas consideradas

- **Whisper no navegador (transformers.js / whisper.cpp WASM):** totalmente local, mas download de dezenas a centenas de MB e latência alta no celular. Fica como opção para R12.
- **Serviço de nuvem (Google, Azure) via backend:** exige backend e chave no P0.

## Consequências

- (+) Zero download, boa qualidade em pt-BR no Chrome, implementação de poucas horas.
- (−) No Chrome o áudio é processado em servidores do Google: precisa constar na tela "Sobre" (ADR-0011). Não fere R7, que trata do vídeo.
- (−) Suporte desigual entre navegadores; Safari iOS deve ser testado e o resultado registrado no README.
