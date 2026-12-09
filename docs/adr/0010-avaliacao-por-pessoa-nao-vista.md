# ADR-0010 — Avaliação deixando uma pessoa de fora, com resultados no repositório

- **Status:** Aceito
- **Data:** 2026-12-08
- **Requisitos:** Métricas de sucesso · Objetivo 4

## Contexto

A métrica principal do PRD é o acerto com pessoas que o modelo nunca viu. Dividir os vídeos aleatoriamente deixaria a mesma pessoa no treino e no teste e inflaria o resultado — o estudo de referência (~94%) foi em ambiente controlado.

## Decisão

- **Validação cruzada leave-one-signer-out:** 12 rodadas na MINDS-Libras, cada uma deixando uma pessoa inteira de fora. Reportar média, desvio e o pior caso por pessoa.
- A escolha de hiperparâmetros e do limiar de rejeição (ADR-0007) usa **só** as pessoas de treino de cada rodada (validação interna), nunca a pessoa de teste.
- **Conjunto de teste do app**, separado da base: vídeos gravados com webcam e celular comuns, por pessoas fora da base, incluindo sequências de 3 a 5 sinais sem pausa e movimentos fora do vocabulário.
- Métricas e como medir:

| Métrica | Meta (PRD) | Implementação |
| --- | --- | --- |
| Acerto em sinais isolados | ≥ 85% | LOSO na MINDS-Libras + conjunto do app |
| Sequências de 3–5 sinais | ≥ 70% dos sinais, na ordem | Distância de edição entre sequência emitida e esperada, no conjunto do app |
| Rejeição | — (acompanhar) | Taxa de "palavra errada" vs. "não entendi" em movimentos fora do vocabulário |
| Atraso após o fim do sinal | < 1,5 s | Log de tempo no app (fim do sinal marcado no vídeo × emissão) no celular e no notebook de teste |
| Conversa curta | 4 de 5 | Roteiro manual com pessoa que sabe Libras; anotações no relatório |

- Cada modelo publicado tem um relatório em `ml/reports/<versão>.md` com: dados usados, configuração, métricas acima, matriz de confusão e **limites observados**. O README resume a versão atual.
- Seeds e versões de bibliotecas fixadas para reprodutibilidade.

## Consequências

- (+) Números honestos e comparáveis entre versões — é o que diferencia o portfólio.
- (−) 12 rodadas custam 12× o tempo de treino; manter o modelo pequeno (ADR-0006) é o que torna isso viável.
- (−) O conjunto de teste do app depende de gravações próprias com consentimento (ADR-0009).
