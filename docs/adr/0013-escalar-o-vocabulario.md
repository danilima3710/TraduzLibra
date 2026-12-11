# ADR-0013 — Escalar o vocabulário: de 20 para centenas e milhares de sinais

- **Status:** Proposto
- **Data:** 2026-12-11
- **Requisitos:** R3, R4, R5, R10, R11 · Métricas de sucesso · Objetivo 4

## Contexto

O P0 reconhece os 20 sinais da MINDS-Libras ([ADR-0009](0009-dados-e-licencas.md)) com um classificador temporal ([ADR-0006](0006-modelo-temporal-e-runtime-onnx.md)). Uma conversa de verdade precisa de centenas de sinais e, depois, de milhares. A pergunta é o que muda quando o vocabulário cresce, e o que fazer para a validação continuar rápida.

O app **não compara o vídeo da câmera com vídeos guardados**. Cada janela passa uma vez pela rede, que devolve uma probabilidade por sinal. Ir de 20 para 1.000 sinais só aumenta a última camada (hoje 192 × 21 pesos; com 1.000 sinais, 192 × 1.000), e a inferência continua em milissegundos. O custo no aparelho quase não depende do tamanho do vocabulário.

O que fica difícil é outra coisa:

1. **Dados.** Cada sinal precisa de exemplos de várias pessoas. A MINDS-Libras tem 20 sinais × 12 pessoas; manter esse padrão para 1.000 sinais exigiria dezenas de milhares de vídeos. É o maior gargalo.
2. **Sinais parecidos.** Com 20 sinais, quase todos diferem em vários aspectos. Com 1.000, aparecem pares que mudam só na configuração da mão, no lugar do corpo ou no rosto, que hoje nem entra no modelo (R11).
3. **Rejeição (R5).** Quanto mais sinais, mais fácil confundir um gesto qualquer com algum deles.
4. **Custo da avaliação.** A avaliação deixando uma pessoa de fora ([ADR-0010](0010-avaliacao-por-pessoa-nao-vista.md)) leva cerca de 1 h 20 min na CPU com 20 sinais e 1.158 vídeos. Com milhares de sinais, seriam dias por experimento.
5. **Frases (R4).** Sinais emendados mudam de forma na transição; um classificador de sinais isolados não aprende isso sozinho ([ADR-0007](0007-fluidez-janelas-e-rejeicao.md), medição em [#44](https://github.com/danilima3710/TraduzLibra/issues/44)).

## Decisão

Crescer em **três etapas**, cada uma com um gatilho para passar à seguinte. O que vale para todas: entrada por pontos do corpo ([ADR-0005](0005-reconhecimento-por-pontos-do-corpo.md)), tudo no aparelho ([ADR-0011](0011-privacidade-no-aparelho.md)), uma passada pela rede por janela e o orçamento do ADR-0006 (< 10 MB, < 30 ms por janela no celular de teste; quantização INT8 se precisar).

### Etapa A — classificador maior (até ~200 sinais)

- Mesmo desenho de hoje: o modelo devolve uma probabilidade por sinal, com a classe "nenhum sinal" e o decodificador do ADR-0007. O contrato ([ADR-0008](0008-contrato-modelo-web.md)) não muda.
- **Mais dados:** bases públicas de Libras com mais sinais, como a V-LIBRASIL, depois de conferir tamanho, número de pessoas por sinal e licença (ADR-0009); e o vocabulário do dia a dia gravado com consentimento (R10).
- **Modelo:** comparar a rede atual (Conv1d + GRU) com uma rede de grafo sobre o esqueleto (família ST-GCN), que trata mãos, braços e ombros como pontos ligados, e com um Transformer pequeno. Fica a que ganhar na avaliação por pessoa não vista, dentro do orçamento.
- **Uma mão ou duas** entra como informação explícita (quais mãos se movem na janela), a primeira separação grosseira entre sinais.

### Etapa B — parâmetros da Libras e busca por vetores (centenas a milhares)

**Gatilho:** mais de ~200 sinais, ou poucos exemplos por sinal para treinar um classificador direto, ou sinais novos chegando mais rápido do que dá para retreinar.

- **Parâmetros fonológicos.** O modelo aprende os parâmetros da Libras: configuração de mão, ponto de articulação, movimento, orientação da palma e expressões não manuais (rosto, R11). Eles são poucas dezenas cada um e se repetem entre os sinais: a mesma configuração de mão aparece em centenas de palavras. Isso exige menos exemplos por palavra e explica os erros ("acertou o movimento, errou a configuração de mão").
- **Vetor por sinal.** Além dos parâmetros, o modelo transforma cada trecho de sinal num vetor (por exemplo, 128 números). Reconhecer vira **buscar o vetor mais próximo** num índice com os vetores de referência de cada palavra.
  - O índice roda no navegador: 10.000 sinais × 128 números são 5 MB em float32 (1,3 MB em INT8), e comparar com todos leva cerca de 1 ms. Não precisa de servidor nem de biblioteca de busca.
  - **Palavra nova sem retreinar:** basta guardar alguns vetores dela, gravados por pessoas diferentes. O retreino passa a ser periódico.
  - **Rejeição (R5):** distância grande até o vizinho mais próximo vira "não entendi".
- **Dicionário de sinais:** cada palavra com seus parâmetros, anotados e revisados por quem sabe Libras. Serve para treinar os parâmetros, conferir os vetores e filtrar candidatos.
- **Contrato v2:** `model.onnx` passa a devolver o vetor e os parâmetros, e o índice de vocabulário vira um arquivo versionado à parte. O app aceita os dois esquemas durante a troca (ADR-0008).

### Etapa C — frases (reconhecimento contínuo)

**Gatilho:** frases gravadas e anotadas em quantidade, com consentimento e revisão de quem sabe Libras.

- O modelo lê a sequência inteira e devolve os sinais em ordem (treino com **CTC**), sem depender de uma janela por sinal.
- Um **modelo de língua de glosas** (n-gramas, ou um grafo de quais sinais costumam vir depois de quais) desempata sinais parecidos pelo contexto, numa busca em feixe (*beam search*). É diferente do modelo de linguagem do P1 (R8), que transforma os sinais em português.
- Sequências montadas a partir de sinais isolados, como as de #44, servem de pré-treino e de comparação, não de substituto para frases reais.

### Avaliação que cabe no tempo

A regra do ADR-0010 continua: **nenhuma pessoa de teste entra no treino nem nas escolhas**. Muda o jeito de fazer, para caber em horas, não em dias:

- **Grupos fixos de pessoas.** No dia a dia, as pessoas são divididas em 4 grupos fixos, e cada rodada deixa um grupo de fora (4 rodadas em vez de uma por pessoa). A avaliação completa deixando uma pessoa de fora fica para as versões que vão para o app, enquanto a base tiver poucas pessoas.
- **Dois níveis.** Uma rodada rápida e fixa a cada experimento; a avaliação completa só para candidatos ao app.
- **Treinar uma vez, medir muitas.** Guardar os pesos e as probabilidades de cada rodada (como `data/fluidez/` em #44). Mudar o decodificador, o limiar ou o índice de vetores leva segundos, sem treinar de novo.
- **Pontos, não vídeo.** O treino já lê os pontos extraídos (59 MB), não os vídeos (65 GB). Com mais bases, extrair uma vez e guardar continua sendo a regra.
- **Medidas que mostram onde faltam dados:** acerto top-1 e top-5, acerto por sinal e por parâmetro, pares mais confundidos e a troca entre "palavra errada" e "não entendi" (R5).
- **GPU** quando um treino completo passar de algumas horas na CPU. Hoje não precisa (ADR-0006).
- O **conjunto de teste do app** (ADR-0010), com gravações fora das bases, continua sendo o juiz final, inclusive para frases.

## Alternativas consideradas

- **Comparar o vídeo com vídeos guardados** (alinhamento quadro a quadro, como DTW): o custo cresce com o vocabulário e o resultado muda muito de uma pessoa para outra. A busca por vetores da etapa B fica com a vantagem (incluir palavras sem retreinar) sem esse custo.
- **Só aumentar o classificador da etapa A até milhares de sinais:** exige muitos exemplos de cada palavra e um retreino a cada palavra nova. Vale até o gatilho da etapa B.
- **Reconhecer por pixels** ou **processar num servidor:** descartados pelos ADR-0005, 0001 e 0011 (privacidade, custo e dados).
- **Pular direto para frases (etapa C):** sem frases anotadas, o modelo não teria com o que aprender as transições.

## Consequências

- (+) O app continua leve: o custo por janela quase não depende do vocabulário, e o índice de vetores cabe no navegador.
- (+) Os parâmetros fonológicos e o dicionário aproveitam o que se repete entre os sinais, reduzem os dados por palavra e tornam os erros explicáveis.
- (+) A avaliação por grupos e o cache de rodadas mantêm os experimentos em horas, sem abrir mão de testar com pessoas não vistas.
- (−) As etapas B e C dependem de anotação por quem sabe Libras (dicionário, parâmetros e frases), que o projeto ainda não tem ([#14](https://github.com/danilima3710/TraduzLibra/issues/14)).
- (−) As expressões não manuais exigem os pontos do rosto, que mudam a extração, o contrato e a política de privacidade (R11, ADR-0011).
- (−) Grupos fixos de pessoas dão uma estimativa com mais variação que a avaliação por pessoa; por isso a completa continua obrigatória antes de publicar.
- (−) Cada base nova traz a sua licença e o seu consentimento; nenhuma entra sem passar pelo ADR-0009.
