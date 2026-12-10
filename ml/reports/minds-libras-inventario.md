# Inventário da MINDS-Libras

Gerado em 2026-12-10 com `uv run python -m traduzlibra_ml.minds inventario --remoto`, que lê só o índice de cada zip no Zenodo (por requisições parciais, sem baixar os vídeos). Depois da extração, `inventario` sem `--remoto` contou os arquivos locais em `ml/data/minds-libras/videos/` e deu o mesmo resultado (conferido em 2026-12-10).

- **Origem:** https://zenodo.org/records/2667329, CC BY 4.0 ([`ml/data/LICENSES.md`](../data/LICENSES.md)).
- **Arquivos:** 12 zips, um por pessoa, 64,8 GB no total. Cada zip traz a pasta `SinalizadorNN/Canon/` e lixo do macOS (`__MACOSX`, `.DS_Store`), que o script ignora.
- **Nome dos vídeos:** `NN<Sinal>SinalizadorPP-R.mp4` (NN = número do sinal, 01 a 20; PP = pessoa; R = repetição).
- **Formato** (conferido com OpenCV em 40 vídeos sorteados): MP4 H.264, 1920×1080, fundo chroma key. A taxa média de quadros varia de 30,05 a 30,31 por vídeo, então o tempo deve vir do carimbo de cada quadro, não de um 30 fixo (#27). Duração de 3,2 a 7,3 s (mediana 4,9 s).
- **Faltas e extras:** batem exatamente com o aviso do registro. Os nomes dos arquivos batem com o número do sinal em todos os vídeos.

**1158 vídeos**, 12 pessoas, 20 sinais, 64,8 GB de vídeo.

| Pessoa | Vídeos | Sinais faltando | Repetições extras |
| --- | --- | --- | --- |
| 01 | 100 | — | — |
| 02 | 100 | — | — |
| 03 | 85 | Aluno, América, Cinco | — |
| 04 | 95 | Filho | — |
| 05 | 100 | — | — |
| 06 | 100 | — | — |
| 07 | 103 | — | Barulho (+2), Filho (+1) |
| 08 | 100 | — | — |
| 09 | 75 | Amarelo, Banheiro, Conhecer, Esquina, Medo | — |
| 10 | 100 | — | — |
| 11 | 100 | — | — |
| 12 | 100 | — | — |

| Sinal | Vídeos | Pessoas |
| --- | --- | --- |
| 01 Acontecer | 60 | 12 |
| 02 Aluno | 55 | 11 |
| 03 Amarelo | 55 | 11 |
| 04 América | 55 | 11 |
| 05 Aproveitar | 60 | 12 |
| 06 Bala | 60 | 12 |
| 07 Banco | 60 | 12 |
| 08 Banheiro | 55 | 11 |
| 09 Barulho | 62 | 12 |
| 10 Cinco | 55 | 11 |
| 11 Conhecer | 55 | 11 |
| 12 Espelho | 60 | 12 |
| 13 Esquina | 55 | 11 |
| 14 Filho | 56 | 11 |
| 15 Maçã | 60 | 12 |
| 16 Medo | 55 | 11 |
| 17 Ruim | 60 | 12 |
| 18 Sapo | 60 | 12 |
| 19 Vacina | 60 | 12 |
| 20 Vontade | 60 | 12 |

## O que isso significa para o treino

- **Avaliação deixando uma pessoa de fora (ADR-0010):** as pessoas 3 e 9 não têm todos os sinais. Na rodada em que a pessoa 9 é o teste, 5 sinais não são avaliados. O relatório precisa dar o acerto **por sinal avaliado** e marcar essas lacunas, em vez de comparar a média dessas rodadas com as outras sem ressalva.
- **Equilíbrio:** cada sinal tem de 55 a 62 vídeos, o que é bem equilibrado; não precisa reamostrar classes.
- **Classe "nenhum sinal":** não existe na base. Vai sair dos trechos parados no começo e no fim de cada vídeo e de movimentos fora do vocabulário (#29).
