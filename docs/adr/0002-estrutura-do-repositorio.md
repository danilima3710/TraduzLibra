# ADR-0002 — Monorepo com `web/`, `ml/` e `docs/`

- **Status:** Proposto
- **Data:** 2026-12-08
- **Requisitos:** Objetivo 4 (o repositório mostra arquitetura, decisões e resultados)

## Contexto

O produto tem duas metades com ferramentas diferentes — app em TypeScript e treino em Python — ligadas por um único artefato: o modelo exportado. Quem avalia o portfólio precisa achar tudo num lugar só.

## Decisão

Um único repositório no GitHub:

```
TraduzLibra/
├─ web/                 # React + TS + Vite (app)
│  ├─ src/
│  │  ├─ avatar/        # adaptador SignAvatar + implementação VLibras (ADR-0003)
│  │  ├─ speech/        # fala → texto (ADR-0004)
│  │  ├─ recognition/   # câmera, MediaPipe, buffer, ONNX, decodificador (ADR-0005..0007)
│  │  └─ ui/            # telas, ícones, estados (ADR-0012)
│  └─ public/models/<versão>/   # model.onnx + model.json (ADR-0008)
├─ ml/                  # Python: extração de pontos, treino, avaliação, exportação
│  ├─ data/             # NÃO versionado; preenchido por scripts de download
│  ├─ src/
│  ├─ configs/          # hiperparâmetros por experimento
│  └─ reports/          # resultados de avaliação versionados (ADR-0010)
├─ docs/
│  ├─ adr/
│  └─ PRD.md
└─ README.md            # demo, vídeo, arquitetura, resultados e limites
```

- **Python:** gerenciado com `uv` (ou `pip` + `requirements.txt` travado), versão fixada.
- **Web:** `pnpm` ou `npm`, com lockfile commitado.
- **CI (GitHub Actions):** lint + testes + build do `web/`; deploy no GitHub Pages a cada merge na `main`. O treino **não** roda no CI (precisa da base e de GPU/tempo).
- **Dados brutos e vídeos nunca entram no git.** Modelos exportados pequenos (alvo < 10 MB) entram em `web/public/models/`; se crescerem, vão para GitHub Releases.
- O PRD atual é movido para `docs/PRD.md`.

## Alternativas consideradas

- **Dois repositórios:** separa bem as ferramentas, mas espalha a história do projeto e complica a sincronização do modelo.
- **Git LFS para modelos:** desnecessário enquanto o modelo for pequeno; adiciona atrito para quem clona.

## Consequências

- (+) Uma pessoa clona e entende o projeto inteiro.
- (+) A versão do modelo usada pelo app fica rastreável a um commit e a um relatório de avaliação.
- (−) Dois toolchains no mesmo repositório; o README precisa explicar como rodar cada metade.
