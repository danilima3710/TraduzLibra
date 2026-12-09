# ADR-0002 — Monorepo com `web/`, `ml/` e `docs/`

- **Status:** Aceito (2026-12-09, com as notas de implementação no fim)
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

## Notas de implementação (2026-12-09)

O que mudou em relação ao desenho acima, depois da fase 1 e da preparação do `ml/` (#25):

- **`web/src/hands/`** separado de `recognition/`: o detector de mãos (MediaPipe) é uma integração externa com interface própria e versão falsa para testes; `recognition/` ficou com a câmera e a máquina de estados.
- **Python:** `uv` com Python 3.12 fixado em `ml/.python-version` e `ml/uv.lock` commitado. O PyTorch vem do índice só de CPU, porque o modelo é pequeno (ADR-0006) e a versão padrão no Linux traz cerca de 2 GB de CUDA.
- **CI:** dois workflows, `web.yml` e `ml.yml`, cada um disparado só pelos arquivos da sua metade. O `ml.yml` roda lint e testes, nunca o treino. Ele também roda quando muda `web/src/hands/assets.ts`, porque `ml/tests/test_assets.py` confere que treino e app usam a mesma versão e os mesmos modelos do MediaPipe (ADR-0005).
- **PRD:** continua na raiz (`PRD Tradutor de Libras.md`), e o README aponta para ele.