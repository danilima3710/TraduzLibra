# backend — frase natural (R8)

Serviço Spring Boot que transforma sinais reconhecidos em uma frase em português. Decisões em [ADR-0014](../docs/adr/0014-frase-natural-com-modelo-de-linguagem.md).

- **Só aceita ids de sinais** do vocabulário publicado pelo app (`web/public/models/<versão>/model.json`, copiado no build), de 1 a 8. Texto livre é recusado.
- **Não recebe** vídeo, pontos do corpo, áudio nem identificador da pessoa, e não grava as sequências.
- **Com `ANTHROPIC_API_KEY` definida**, a frase vem do **Claude Haiku 5.5** (`FraseClaude`): esforço baixo, saída estruturada `{frase}` e instruções que proíbem acrescentar informação. Os exemplos das instruções são provisórios e esperam a revisão de quem sabe Libras ([#70](https://github.com/danilima3710/TraduzLibra/issues/70)).
- **Sem a chave**, a frase é **literal** (`FraseLiteral`): as palavras na ordem dos sinais. É o que roda nos testes e no CI.
- **Cache em memória** por sequência: a mesma lista de sinais não chama o modelo de novo.
- **Limites:** por IP, 20 frases por minuto e 300 por dia; no total, 3.000 por dia. Acima disso, a resposta é `429`. O teto de gasto mensal fica no console da Anthropic.
- **CORS:** só o site do app e `localhost:5173` e `localhost:4173`.
- **Logs:** registram só o tipo de erro, nunca os sinais.

## API

```
GET  /api/saude   → {"status": "ok"}       (o app chama ao ligar a câmera, para acordar o serviço)
POST /api/frase   {"modelVersion": "2026.12.1", "sinais": ["BANHEIRO", "MAÇÃ"]}
                  → {"frase": "Banheiro maçã.", "fonte": "literal"}
```

Pedido inválido, sinal fora do vocabulário ou versão desconhecida → `400 {"erro": "..."}`.
O modelo recusou, falhou ou respondeu fora do formato → `503 {"erro": "Frase indisponível"}`; o app mostra só os sinais.
Limite de pedidos → `429`.

## Configuração

| Variável ou propriedade | Padrão | Para quê |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | vazia (frase literal) | Chave da API. Só no servidor (Render), nunca no repositório |
| `PORT` | `8080` | Porta (o Render define) |
| `traduzlibra.cors.origens` | site do app e localhost | Origens liberadas no CORS |
| `traduzlibra.limite.por-minuto` / `por-dia` / `total-por-dia` | 20 / 300 / 3000 | Limites contra abuso |
| `traduzlibra.cache.frases` | 2000 | Frases guardadas em memória |

As propriedades podem ser trocadas por variável de ambiente, como `TRADUZLIBRA_LIMITE_POR_DIA=100`.

## Rodar

Precisa de Java 21. O Maven vem pelo wrapper.

```bash
cd backend
./mvnw test             # testes
./mvnw spring-boot:run  # http://localhost:8080
```

Imagem Docker (o contexto é a raiz do repositório, por causa do vocabulário):

```bash
docker build -f backend/Dockerfile -t traduzlibra-backend .
docker run -p 8080:8080 traduzlibra-backend
```

A porta vem de `PORT` (o Render define), com 8080 como padrão.

## Deploy no Render

O [`render.yaml`](../render.yaml), na raiz, descreve o serviço: Docker, plano Free, região Virginia, deploy automático da `main` quando `backend/` ou o vocabulário mudam, e checagem em `/api/saude`.

1. No [Render](https://render.com), entre com o GitHub e escolha **New → Blueprint**, com este repositório.
2. Quando o Render pedir `ANTHROPIC_API_KEY`, cole a chave. Ela fica só no Render.
3. Depois do primeiro deploy, copie o endereço do serviço (algo como `https://traduzlibra-backend.onrender.com`).
4. No GitHub, em **Settings → Secrets and variables → Actions → Variables**, crie `FRASE_API_URL` com esse endereço e rode o workflow `web` de novo. O app publicado passa a liberar o backend na CSP.

O plano Free hiberna após 15 min sem pedidos e leva até ~1 min para acordar. O app chama `/api/saude` ao ligar a câmera para acordá-lo.
