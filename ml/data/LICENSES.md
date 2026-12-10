# Licenças das bases de dados

Exigido pelo [ADR-0009](../../docs/adr/0009-dados-e-licencas.md): antes de baixar uma base, confirmar a licença **na página original** e registrar aqui. Os vídeos e os pontos extraídos ficam nesta pasta e **não entram no git**.

## MINDS-Libras

| | |
| --- | --- |
| Página original | https://zenodo.org/records/2667329 |
| DOI | [10.5281/zenodo.2667329](https://doi.org/10.5281/zenodo.2667329) (única versão, publicada em 2019-07-02) |
| Licença | **Creative Commons Attribution 4.0 International (CC BY 4.0)**, conforme o campo `license` do registro (`cc-by-4.0`) |
| Conferida em | 2026-12-10, pela página e pela API do Zenodo (`uv run python -m traduzlibra_ml.minds conferir`) |
| Autoria | Sílvia G. M. Almeida, Tamires M. Rezende, Gabriela T. B. Almeida, Andreia C. R. Toffolo, Frederico G. Guimarães |
| Uso no projeto | Única base de treino do modelo publicado (fase 2) |

**O que a CC BY 4.0 permite e exige:** permite copiar, redistribuir e criar obras derivadas, inclusive com fins comerciais. Isso cobre os pesos do modelo publicados no GitHub Pages. Exige crédito adequado aos autores, link para a licença e indicação de que houve modificação.

**Como o projeto dá o crédito:** no README, na tela "Sobre e privacidade" e no campo `trainedOn` do `model.json` (ADR-0008). Texto de crédito:

> Modelo treinado com a base MINDS-Libras (Almeida, Rezende, Almeida, Toffolo e Guimarães, 2019; https://doi.org/10.5281/zenodo.2667329), licença CC BY 4.0. Os vídeos foram convertidos em pontos das mãos e do corpo; nenhum vídeo é redistribuído.

**Cuidados:**
- Os vídeos mostram o rosto das pessoas que sinalizam. Nenhum quadro de vídeo entra em material público do projeto (README, relatórios, capturas de tela). Nos relatórios, só pontos e números.
- O registro não tem arquivo de licença separado nem termos adicionais. Se o Zenodo mudar, o `conferir` falha e esta página precisa ser revista.
