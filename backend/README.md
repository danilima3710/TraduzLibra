# backend — frase natural (R8)

Serviço Spring Boot que transforma sinais reconhecidos em uma frase em português. Decisões em [ADR-0014](../docs/adr/0014-frase-natural-com-modelo-de-linguagem.md).

- **Só aceita ids de sinais** do vocabulário publicado pelo app (`web/public/models/<versão>/model.json`, copiado no build), de 1 a 8. Texto livre é recusado.
- **Não recebe** vídeo, pontos do corpo, áudio nem identificador da pessoa, e não grava as sequências.
- Por enquanto, a frase é **literal** (`FraseLiteral`): as palavras na ordem dos sinais. O modelo de linguagem entra na [#67](https://github.com/danilima3710/TraduzLibra/issues/67).

## API

```
GET  /api/saude   → {"status": "ok"}       (o app chama ao ligar a câmera, para acordar o serviço)
POST /api/frase   {"modelVersion": "2026.12.1", "sinais": ["BANHEIRO", "MAÇÃ"]}
                  → {"frase": "Banheiro maçã.", "fonte": "literal"}
```

Pedido inválido, sinal fora do vocabulário ou versão desconhecida → `400 {"erro": "..."}`.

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
