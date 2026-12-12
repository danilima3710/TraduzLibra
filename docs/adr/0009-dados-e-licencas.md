# ADR-0009 — MINDS-Libras como única base de treino no P0

- **Status:** Aceito (licença da MINDS-Libras confirmada em 2026-12-10)
- **Data:** 2026-12-08
- **Requisitos:** R3, R10 · Risco "vocabulário pouco útil"

## Contexto

O PRD lista três bases com licenças diferentes, conferidas apenas em fontes secundárias. O modelo treinado será publicado no GitHub e servido na demonstração — portanto os pesos são, na prática, redistribuídos.

## Decisão

| Base | Uso decidido |
| --- | --- |
| **MINDS-Libras** (CC BY 4.0) | Única base de treino do modelo publicado no P0. Crédito no README, na tela "Sobre" e no `model.json`. |
| **LIBRAS-EQT-UECE** (CC BY-NC 4.0) | Só estudo e, se a licença permitir, **teste** de fluidez e de rejeição. Não entra nos pesos publicados. |
| **V-LIBRASIL** (pesquisa/ensino, sem redistribuição) | Não usar sem permissão escrita dos autores. |
| **Gravações próprias** (fase 3 e R10) | Só com termo de consentimento assinado, guardadas fora do repositório; revisão por quem sabe Libras. |

Regras operacionais:
- Antes de baixar qualquer base, **confirmar a licença na página original** (Zenodo) e registrar link + data em `ml/data/LICENSES.md`.
- Vídeos e pontos extraídos **não são commitados**; o repositório traz só scripts de download e extração.
- Termo de consentimento das gravações próprias: finalidade (treino de um projeto aberto), possibilidade de retirada, e se os vídeos podem ou não ser publicados. Rostos nunca aparecem em material público sem autorização específica.

## Alternativas consideradas

- **Juntar todas as bases para ganhar volume:** mistura licenças incompatíveis com redistribuição dos pesos.
- **Gravar o próprio vocabulário desde o início:** mais útil para conversa, mas atrasa a prova técnica; fica para R10.

## Consequências

- (+) O modelo publicado tem origem limpa e auditável.
- (−) Os 20 sinais da MINDS-Libras provam a técnica, mas não sustentam uma conversa cotidiana — o README deve dizer isso claramente, e o roteiro de "conversa curta" das métricas precisa ser montado com esses sinais.
- (−) R10 depende de recrutar e gravar pessoas, o que exige tempo além das 5 h/semana; planejar na fase 2, como o PRD recomenda.

## Notas (2026-12-10, #26)

**Licença confirmada** na página original (https://zenodo.org/records/2667329): CC BY 4.0, única versão do registro. Detalhes e texto de crédito em [`ml/data/LICENSES.md`](../../ml/data/LICENSES.md); o comando `uv run python -m traduzlibra_ml.minds conferir` compara licença, tamanhos e MD5 com o Zenodo.

**A base é maior do que o PRD indicava:** 64,8 GB em 12 zips (um por pessoa), com 1.158 vídeos 1080p a 30 quadros/s. O download fica fora do git e o script apaga cada zip depois de extrair. Inventário completo em [`ml/reports/minds-libras-inventario.md`](../../ml/reports/minds-libras-inventario.md).

**Os 20 sinais e a "conversa curta" (#14):**

| Utilidade numa conversa | Sinais |
| --- | --- |
| Dá para montar frases curtas | Acontecer, Aluno, Banheiro, Conhecer, Filho, Medo, Ruim, Vontade, Aproveitar, Barulho, Cinco |
| Objetos ou lugares, úteis só em contexto | Banco, Bala, Maçã, Vacina, Esquina, Amarelo, Espelho |
| Pouco úteis para conversa | Sapo, América |

Isso confirma a consequência já registrada: a base prova a técnica, mas não sustenta uma conversa cotidiana. O roteiro de teste da #32 será montado com perguntas e respostas curtas (por exemplo, "Onde fica o banheiro?" → Banheiro + Esquina; "Tem medo de vacina?" → Medo + Vacina), sinal a sinal, e o README precisa dizer claramente que o vocabulário é de demonstração.

## Notas (2026-12-11, #50): gravações próprias

- **Termo e protocolo:** em [`docs/gravacao/`](../gravacao/).
- **O que se grava:** só pontos do corpo, sem vídeo (ADR-0011).
- **Onde fica:** `ml/data/gravacoes/<código>/`, fora do git. Nomes e termos assinados ficam separados dos pontos.
- **Uso:** o termo tem três opções independentes (medir, treinar, publicar), e o padrão é só medir. Um arquivo só entra no treino do modelo publicado se a pessoa marcou "treinar".

## Notas (2026-12-12, #78): palavras novas pelo app

O [ADR-0015](0015-ensinar-sinais-no-app.md) cria uma segunda origem de gravações próprias, com regras diferentes das anteriores:

- **Termo e protocolo próprios:** [`termo-ensinar-sinais.md`](../gravacao/termo-ensinar-sinais.md), aceito dentro do app e com versão, e [`protocolo-palavras-novas.md`](../gravacao/protocolo-palavras-novas.md).
- **Finalidade:** aqui o treino é obrigatório para participar; medir e publicar são opcionais. Nas sessões presenciais continua o contrário: o padrão é só medir.
- **Onde fica:** Supabase, em São Paulo, e uma cópia em `ml/data/`, fora do git, só com o código da pessoa.
- **Publicar** os pontos continua dependendo de rever este ADR, mesmo quando a pessoa autorizou.
