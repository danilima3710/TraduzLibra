# ADR-0012 — Interface por ícones e uma máquina de estados visível

- **Status:** Aceito: implementado na [#8](https://github.com/danilima3710/TraduzLibra/issues/8) (`web/src/recognition/recognitionMachine.ts`, `web/src/ui/SignerPanel.tsx`). Os eventos do reconhecedor chegam na fase 2.
- **Nota de layout (#8):** a janela do VLibras é fixa e fica fora do fluxo da página. No desktop, o app reserva uma coluna de 300 px à direita. No celular, um CSS injetado no widget o leva para o rodapé, e o app reserva 373 px embaixo. Esse CSS depende de `#vlibras-app` e da classe `top-1/2`, que não são API pública; se mudarem, o widget volta à posição padrão (no meio da tela).
- **Data:** 2026-12-08
- **Requisitos:** R5, R6 · Histórias da pessoa surda

## Contexto

A pessoa surda quer usar o app por ícones e cores, sem ler menus, e saber quando um sinal não foi entendido. A pessoa ouvinte precisa acompanhar o que foi sinalizado. As duas compartilham a mesma tela durante a conversa.

## Decisão

- **Tela única de conversa**, dividida em duas áreas: câmera + sinais reconhecidos (pessoa surda) e avatar + entrada de texto/fala (pessoa ouvinte). Em celular na vertical, as áreas se empilham; um ícone alterna quem está "com a vez".
- **Ações principais só por ícone**, cada uma com rótulo acessível (`aria-label`) e texto curto opcional: câmera on/off, microfone, enviar, repetir sinalização do avatar, limpar, sobre/privacidade.
- **Máquina de estados do reconhecimento**, cada estado com cor + ícone + forma (nunca só cor, por daltonismo):

| Estado | Quando | Sinal visual |
| --- | --- | --- |
| Câmera desligada | padrão | ícone de câmera cortada, cinza |
| Sem mãos no quadro | MediaPipe não detecta mãos/pose | contorno do enquadramento piscando, ícone de mão |
| Pronto | mãos visíveis, "nenhum sinal" | borda neutra |
| Reconhecendo | uma classe subindo de confiança | borda animada |
| Sinal reconhecido | decodificador emitiu (ADR-0007) | cartão com a palavra entra na fila, verde |
| Não entendi | movimento sem classe acima do limiar (R5) | ícone "?" + borda âmbar; vibração no celular |

- A máquina de estados é implementada como **redutor puro** (ex.: `useReducer` ou XState), testada com sequências de eventos simulados — sem câmera.
- Sinais reconhecidos aparecem como **cartões em ordem**; um toque remove um cartão errado. No P1 (R8/R9) a frase gerada aparece ao lado dos cartões, nunca no lugar deles.
- Contraste AA, alvos de toque ≥ 44 px, nada de informação só em som.
- **Validação com quem sabe Libras** a partir da fase 2, como o PRD define.

## Alternativas consideradas

- **Duas telas/modos separados (falar vs. sinalizar):** mais simples de construir, mas quebra a sensação de conversa e exige navegação por menus.
- **Indicadores só por cor:** inacessível para daltônicos e ambíguo.

## Consequências

- (+) R5 e R6 ganham critérios testáveis (cada estado tem gatilho e aparência definidos).
- (+) O redutor isolado permite testar a interface antes de o modelo existir, com eventos falsos.
- (−) Ícones precisam ser testados com pessoas surdas; o conjunto inicial pode mudar após a fase 2.
