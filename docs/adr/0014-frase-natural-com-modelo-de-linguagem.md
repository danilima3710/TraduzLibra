# ADR-0014 — Frase natural: backend Spring Boot com modelo de linguagem

- **Status:** Aceito (2026-12-11)
- **Data:** 2026-12-11
- **Requisitos:** R8 · R6, R7 · Épico [#13](https://github.com/danilima3710/TraduzLibra/issues/13)
- **Relacionados:** [ADR-0001](0001-app-web-sem-backend-no-p0.md) (backend só no P1), [ADR-0011](0011-privacidade-no-aparelho.md) (o que sai do aparelho), [ADR-0013](0013-escalar-o-vocabulario.md) (etapa C, glosas)

## Contexto

Hoje o app mostra os sinais reconhecidos como cartões soltos, na ordem em que vieram: "banheiro · onde". O R8 pede que eles virem uma frase em português ("Onde fica o banheiro?") **sem acrescentar informação**. A Libras tem gramática própria (ordem, tempo marcado no contexto, sem artigos nem preposições), então juntar as palavras não basta.

O que pesa na escolha:

- **Entrada pequena e fechada.** São de 1 a ~8 sinais, todos de um vocabulário conhecido (hoje 20, no `model.json`). Não há texto livre da pessoa.
- **Risco principal: inventar.** Um modelo de linguagem tende a completar ("Eu queria saber onde fica o banheiro, por favor"). Numa conversa real, isso põe palavras na boca da pessoa surda.
- **Privacidade (R7).** O vídeo e os pontos do corpo continuam no aparelho. O que sairia é só a lista de sinais reconhecidos.
- **Demonstração pública.** O link fica aberto no portfólio. Quem chama a API paga por chamada, então é preciso limitar abuso e custo.
- **Tempo do projeto.** Uma pessoa, poucas horas por semana. O PRD já previa Spring Boot no P1 também como vitrine de backend Java.

## Opções consideradas

| Opção | Como funciona | Qualidade da frase | Custo | Privacidade | Esforço |
| --- | --- | --- | --- | --- | --- |
| **A. Regras no navegador** | Modelos de frase por padrão ("X onde" → "Onde fica X?"), dicionário de flexões | Boa só nos padrões previstos; quebra fora deles | Zero | Nada sai | Médio, cresce com o vocabulário |
| **B. Modelo de linguagem no navegador** | Modelo pequeno (0,5 a 1,5 B parâmetros) com WebGPU/WASM | Fraca em português nesse tamanho; tende a inventar | Zero por chamada | Nada sai | Alto; download de centenas de MB, lento no celular |
| **C. Backend Spring Boot + API de modelo de linguagem** | O app manda os ids dos sinais; o backend monta o pedido e devolve a frase | Boa, inclusive fora dos padrões | Por chamada (estimativa abaixo) + hospedagem | Sai a lista de sinais | Médio; backend novo, deploy, segredos |
| **D. Função serverless (Cloudflare Workers, Vercel) + API** | Igual à C, sem servidor Java | Igual à C | Parecido, às vezes menor | Igual à C | Baixo, mas foge da vitrine Spring Boot do PRD |

## Decisão

**Opção C, com a A como base garantida.**

### O que o app faz

- Os **cartões com os sinais crus ficam sempre visíveis**. A frase aparece acima deles, marcada como sugestão ("Frase sugerida"), e pode ser descartada com um toque. Quem lê vê os sinais e a frase lado a lado e pode conferir.
- A frase é pedida quando a pessoa **para de sinalizar** (mãos em repouso por ~1,5 s) ou toca em "Formar frase". Não a cada sinal: evita chamadas e frases que mudam enquanto se lê.
- **Se o backend falhar ou demorar** (mais de ~3 s, sem rede, cota esgotada), o app mostra só os sinais, como hoje, ou a frase da regra simples (opção A) quando houver uma. A conversa nunca para por causa do backend.
- A voz (R9, #62) fala a frase quando ela existe; senão, os sinais.
- Um interruptor "Formar frases" permite usar o app sem nada sair do aparelho além do que já sai hoje.

### O que o backend faz

- **Spring Boot 3, Java 21**, em `backend/` no mesmo repositório (ADR-0002), com um único endpoint:

  ```
  POST /api/frase
  { "modelVersion": "2026.12.1", "sinais": ["BANHEIRO", "ONDE"] }
  → { "frase": "Onde fica o banheiro?", "fonte": "modelo" }
  ```

- **Só aceita ids de sinais do vocabulário publicado** (lidos do `model.json` da versão informada), de 1 a 8 itens. Texto livre é recusado. Isso fecha a porta para usar o backend como chat gratuito e para *prompt injection*: o que chega ao modelo de linguagem é sempre uma lista de palavras conhecidas.
- Monta o pedido com instruções fixas: usar só o sentido dos sinais dados, sem acrescentar fatos, pessoas, tempo ou cortesias que não estejam neles; em caso de dúvida, frase mais literal. Inclui uns 10 exemplos revisados por quem sabe Libras.
- Pede a resposta em **saída estruturada** (`{ "frase": string }`) para não precisar interpretar texto solto.
- **Cache em memória** por sequência de sinais: a mesma lista devolve a mesma frase sem nova chamada. Com vocabulário pequeno, muitas sequências se repetem.
- **A chave da API fica só no backend**, em variável de ambiente do provedor de hospedagem; nunca no repositório nem no front.

### Modelo de linguagem

- **Claude Haiku 5.5** (`claude-haiku-5-5`), pela API da Anthropic com o SDK Java oficial. A tarefa é curta e bem delimitada; um modelo pequeno basta, com esforço `low` para não gastar com raciocínio longo.
- O provedor fica atrás de uma interface (`FraseGenerator`), como `SignAvatar` e `SpeechToText` no front. Trocar de modelo ou de provedor não muda o app.

**Custo estimado por frase** (preços de tabela de nov/2026: US$ 0,10 por milhão de tokens de entrada e US$ 0,50 por milhão de saída):

| | Tokens | Custo |
| --- | --- | --- |
| Entrada (instruções + exemplos + sinais) | ~800 | US$ 0,00008 |
| Saída (frase + raciocínio curto) | ~200 | US$ 0,00010 |
| **Por frase** | | **~US$ 0,0002** (cerca de 5.000 frases por dólar) |

O pedido é curto demais para o cache de prompt da API valer a pena; o cache por sequência no backend economiza mais.

### Limites contra abuso e custo

- **CORS** liberado só para `https://danilima3710.github.io` (e `localhost` em desenvolvimento).
- **Limite por IP:** ~20 frases por minuto e ~300 por dia, em memória (Bucket4j ou equivalente). Basta para conversar e trava robôs.
- **Teto de gasto mensal** configurado no console do provedor da API (por exemplo, US$ 5). Ao bater o teto, a API recusa e o app cai no modo sem frase.
- **Sem login** no P1. Se o abuso aparecer mesmo assim, o próximo passo é um token anônimo emitido pela página, não uma conta.

### Hospedagem

**Render, plano Free**, com o backend num contêiner Docker. Não pede cartão e dá 750 horas por mês; o serviço parado não gasta horas ([render.com/docs/free](https://render.com/docs/free), conferido em 2026-12-11).

- **Hiberna após 15 min sem pedidos** e leva até ~1 min para acordar, somado à subida do Java. Para esconder isso:
  - o app manda um `GET /api/saude` quando a câmera liga, para o backend acordar enquanto a pessoa começa a sinalizar;
  - até a resposta chegar, mostra só os sinais.
- **Disco temporário:** nada é gravado em disco, e o cache em memória se perde ao dormir, o que é aceitável.
- **Descartados:**
  - **Vercel:** não tem runtime Java nas funções e exigiria reescrever o backend em TypeScript;
  - **Google Cloud Run:** acorda mais rápido, mas exige conta de faturamento com cartão. Fica como plano B se a espera no Render incomodar, junto com a imagem nativa GraalVM, que sobe em menos de 1 s.

### Privacidade e segurança

- **Sai do aparelho:** a lista de ids de sinais e a versão do modelo. Nada de vídeo, pontos do corpo, áudio ou identificador da pessoa. O backend **não grava** as sequências; os logs guardam só contagem, tempo e erro.
- O provedor do modelo de linguagem recebe a mesma lista de sinais. A política de retenção de dados dele entra na tela "Sobre".
- A CSP do front ganha o domínio do backend em `connect-src`, e só ele (ADR-0011 continua valendo: nada da câmera tem para onde ir).
- A tela "Sobre" ganha o item "Sinais enviados para formar a frase".

### Como medir

- **Conjunto de teste:** ~50 sequências de sinais, cada uma com uma ou mais frases aceitas, escritas ou revisadas por quem sabe Libras (#14, #32). Fica versionado em `backend/src/test/resources/`.
- **Medidas:** frase aceita pelo revisor; **frase que acrescenta informação** (a mais grave, meta 0%); tempo de resposta (meta < 1,5 s no p90 com o serviço acordado).
- A troca de modelo, de instruções ou de exemplos só entra se não piorar essas medidas.

## Consequências

- (+) O R8 sai com frase boa desde o começo e sem pesar no celular.
- (+) Os sinais crus ao lado da frase e a queda para "só sinais" mantêm a pessoa surda no controle do que é dito.
- (+) Aceitar só ids conhecidos limita custo, abuso e *prompt injection* de uma vez.
- (+) Backend Spring Boot no portfólio, como previsto no PRD.
- (−) Primeira vez que algo derivado da sinalização sai do aparelho; precisa estar claro na tela "Sobre" e ter o interruptor.
- (−) Custo e operação contínuos (pequenos), mais um deploy, segredos e monitoramento.
- (−) Dependência de um provedor externo; mitigada pela interface `FraseGenerator` e pela queda para "só sinais".
- (−) A qualidade depende dos exemplos revisados por quem sabe Libras, que ainda não temos (#14).

## Plano de implementação (issues a abrir, se aceito)

1. `backend/`: Spring Boot com `POST /api/frase`, validação contra o vocabulário, `FraseGenerator` falso e testes; CI próprio (`backend/**`).
2. Integração com o modelo de linguagem, saída estruturada, cache por sequência, limites e teto de gasto.
3. Deploy no Render, `/api/saude` para acordar, CORS, CSP e tela "Sobre".
4. Front: frase sugerida acima dos cartões, queda para só sinais, interruptor e voz da frase.
5. Conjunto de teste de frases com revisão de quem sabe Libras e relatório da medição.

## Revisão (2026-12-11)

Aceito pelo dono do projeto:
- **Abordagem:** opção C, backend Spring Boot.
- **Modelo de linguagem:** Claude Haiku 5.5, com teto de gasto de US$ 5/mês na API. A API é paga por uso, com créditos comprados antes; a hospedagem é gratuita.
- **Hospedagem:** Render, plano Free.
- **Interruptor "Formar frases":** começa **ligado**, com um aviso na primeira vez que a frase aparece dizendo o que sai do aparelho e como desligar. Pode ser revisto no teste com quem sabe Libras.
