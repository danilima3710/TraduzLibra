# ADR-0006 — Modelo temporal leve em PyTorch, exportado para ONNX Runtime Web

- **Status:** Aceito: o modelo do tamanho previsto roda em 6 ms no iPhone (spike [#2](https://github.com/danilima3710/TraduzLibra/issues/2))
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

## Resultado do spike #2 (parcial)

**Modelo fictício:** tem a arquitetura prevista acima e pesos aleatórios. É gerado em memória por `web/spikes/dummyOnnx.ts`, sem Python. A entrada é [1, 30, 150]: 30 quadros (2 s a 15 quadros/s) × 150 números por quadro. As camadas são:

- Conv1d 150→128 e Conv1d 128→128 (k=5);
- GRU bidirecional com 384 unidades;
- camada linear para 21 classes.

No total são **1,38 M parâmetros e 5,3 MB**, dentro do alvo (< 2 M, < 10 MB). Roda no ONNX Runtime Web 1.31.1, backend WASM, sem threads: o GitHub Pages não tem isolamento de origem.

| Aparelho | Inferência a cada 200 ms, p50 / p95 | Criar a sessão |
| --- | --- | --- |
| PC Windows, 6 núcleos, Chrome 156 | 4,2 / 6,1 ms | 349 ms na primeira vez (24 ms com cache) |
| iPhone, iOS 18.7, Safari 27.2, 4 núcleos (junto com mãos + pose) | **6 / 8 ms** | 196 ms |
| Android intermediário, Chrome | **a medir** | |

**Conclusões:**

- **Alvo de tempo:** a inferência fica bem abaixo dos 30 ms por janela no PC e no iPhone (p95 de 8 ms), mesmo dividindo o processador com mãos + pose. Há folga para um modelo maior ou para rodar mais vezes por segundo, se a fluidez (ADR-0007) pedir.
- **Quantização INT8:** não é necessária para o tamanho previsto.
- **GRU no ONNX:** os operadores usados (Conv, GRU, Transpose, Reshape, MatMul) funcionam no backend WASM.
- **Peso no site:** o build copia o WASM do ONNX Runtime (14,8 MB) para `dist/`, mas o spike busca do jsDelivr, com a versão fixada em `web/src/hands/assets.ts`. Quando o modelo real entrar no app, decidir entre servir localmente ou pela CDN.
