# ADR-0006 — Modelo temporal leve em PyTorch, exportado para ONNX Runtime Web

- **Status:** Proposto
- **Data:** 2026-12-08
- **Requisitos:** R3, R4, R7, R12 · Métrica "atraso < 1,5 s"

## Contexto

O PRD deixa em aberto ONNX ou TensorFlow.js. A entrada é uma sequência de pontos do corpo (ADR-0005) e a saída, uma distribuição sobre os 20 sinais + "nenhum sinal". O modelo roda várias vezes por segundo no navegador do celular.

## Decisão

- **Treino em Python com PyTorch.**
- **Arquitetura base:** pilha de convoluções 1D temporais + GRU bidirecional pequena (ou Transformer encoder de 2–4 camadas), com dropout e aumentos de dados nos pontos. Alvo: **< 2 M parâmetros, < 10 MB**, inferência **< 30 ms por janela** no celular de teste.
- **Exportação para ONNX** (`torch.onnx.export`, opset fixado) e execução com **ONNX Runtime Web** (backend WASM por padrão; WebGPU quando disponível).
- **Linha de base obrigatória antes da rede:** classificador simples (ex.: regressão logística ou k-NN sobre estatísticas da janela). Todo resultado da rede é comparado a ela no relatório.
- Quantização INT8 só se o tamanho ou a latência estourarem o alvo, e sempre reavaliando o acerto.

## Alternativas consideradas

- **TensorFlow/Keras + TensorFlow.js:** caminho igualmente viável; descartado para ficar com PyTorch, que tem mais exemplos recentes de reconhecimento de sinais por pontos, e com ONNX, que é um formato neutro.
- **Modelos grandes pré-treinados (ex.: transformers de vídeo):** incompatíveis com ADR-0005 e com o celular.
- **Inferência no servidor:** fere R7 e ADR-0001.

## Consequências

- (+) Formato neutro: o mesmo `model.onnx` pode rodar no navegador, em Python (para testes de paridade) e num futuro app.
- (+) Modelo pequeno permite cachear tudo localmente — base para R12 (PWA).
- (−) O ONNX Runtime Web adiciona alguns MB de WASM ao primeiro carregamento; carregar sob demanda ao abrir a câmera.
- (−) Nem todo operador exportado é suportado no backend WASM/WebGPU; o CI do `ml/` deve validar o `.onnx` com `onnxruntime` e um teste de fumaça no navegador antes de publicar.
