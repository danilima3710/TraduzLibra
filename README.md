# TraduzLibra

[![web](https://github.com/danilima3710/TraduzLibra/actions/workflows/web.yml/badge.svg)](https://github.com/danilima3710/TraduzLibra/actions/workflows/web.yml)
[![ml](https://github.com/danilima3710/TraduzLibra/actions/workflows/ml.yml/badge.svg)](https://github.com/danilima3710/TraduzLibra/actions/workflows/ml.yml)

App web para uma pessoa surda e uma pessoa ouvinte conversarem na mesma tela:

- **Português → Libras:** a pessoa ouvinte digita ou fala, e um avatar (VLibras) sinaliza.
- **Libras → português:** a câmera acompanha as mãos e o corpo da pessoa surda, no próprio aparelho, e os sinais reconhecidos viram palavras em português. *Hoje o app reconhece 20 sinais isolados; sinais em sequência são a fase 3.*

> Projeto de portfólio em desenvolvimento. **Não substitui intérpretes.**

**Demonstração:** https://danilima3710.github.io/TraduzLibra/

| Conversa: a frase digitada é sinalizada pelo avatar | Sobre e privacidade: o que fica e o que sai do aparelho |
| --- | --- |
| ![Tela de conversa com o avatar do VLibras sinalizando "Bom dia, tudo bem?"](docs/images/conversa-avatar.jpg) | ![Tela Sobre e privacidade](docs/images/sobre-privacidade.jpg) |

## O que já funciona (fases 1 e 2)

| | Requisito | Como funciona |
| --- | --- | --- |
| Texto → Libras | R1 | A frase vai para uma fila e o avatar VLibras sinaliza uma por vez, com o estado visível ("Carregando", "Sinalizando", "Avatar pronto", erro) |
| Fala → texto → Libras | R2 | O microfone usa o reconhecimento de fala do navegador (pt-BR). O texto aparece no campo para conferir antes de enviar; nada vai ao avatar sozinho |
| Tela de conversa | R6 | Os dois lados na mesma tela, por ícones, com estados que nunca dependem só da cor |
| Mãos na câmera | R3 | O MediaPipe encontra as mãos e o corpo a cada quadro e desenha o esqueleto das mãos. Medido no iPhone a 27,5 quadros/s (meta: 15) |
| Libras → texto | R3, R4, R5 | 20 sinais isolados da [MINDS-Libras](https://doi.org/10.5281/zenodo.2667329), reconhecidos no aparelho por um modelo temporal (Conv1d + GRU, ONNX Runtime Web). As palavras aparecem em lista, e dá para remover uma errada; um movimento que não bate com nenhum sinal vira "Não entendi". Com pessoas que não estavam no treino: 94,9% de acerto por vídeo e, janela a janela como no app, 89,8% certo, 3,7% palavra errada e 6,5% "não entendi" ([ml/README.md](ml/README.md)) |
| Privacidade | R7 | A imagem não sai do aparelho; uma Content-Security-Policy limita os destinos da rede, e há uma tela "Sobre e privacidade" |

### Sinais que o app reconhece hoje

São só estes 20, os da base de treino [MINDS-Libras](https://doi.org/10.5281/zenodo.2667329). Eles não foram escolhidos por serem os mais usados no dia a dia: cumprimentos como "oi", "obrigado" ou "tudo bem" **ainda não** estão na lista.

| | | | |
| --- | --- | --- | --- |
| acontecer | aluno | amarelo | América |
| aproveitar | bala | banco | banheiro |
| barulho | cinco | conhecer | espelho |
| esquina | filho | maçã | medo |
| ruim | sapo | vacina | vontade |

Para testar:

- faça **um sinal de cada vez**, com uma pausa entre eles, e deixe as mãos e os ombros dentro do quadro;
- um sinal fora da lista aparece como "Não entendi" ou, às vezes, como uma palavra errada da lista. Dá para remover uma palavra errada tocando nela;
- para ver como cada sinal é feito na base, os vídeos estão no [registro da MINDS-Libras no Zenodo](https://zenodo.org/records/2667329).

A lista vem do `model.json` do modelo publicado ([`web/public/models/`](web/public/models/)); um vocabulário maior está planejado no [ADR-0013](docs/adr/0013-escalar-o-vocabulario.md).

**Próximas fases** ([PRD](PRD%20Tradutor%20de%20Libras.md), [board](https://github.com/users/danilima3710/projects/1)):

- **Fase 3 (em andamento):** sequências de sinais sem pausa. O app tem um modo de gravação para medir com pessoas fora da base ([protocolo](docs/gravacao/protocolo.md)).
- **Fase 4:** conversa natural.

## Arquitetura

Tudo roda no navegador; não há servidor próprio ([ADR-0001](docs/adr/0001-app-web-sem-backend-no-p0.md)). O site é estático, publicado no GitHub Pages a cada merge na `main`.

```mermaid
flowchart TB
  subgraph Aparelho["Navegador (no aparelho)"]
    direction TB
    cam["Câmera"] --> mp["MediaPipe<br/>21 pontos por mão"]
    mp --> est["Máquina de estados<br/>do reconhecimento"]
    mp --> modelo["Modelo ONNX<br/>sinais → palavras"]
    modelo --> est
    est --> ui["Tela de conversa"]
    ui --> fila["Fila de frases"]
    mic["Microfone"] --> fala["Reconhecimento<br/>de fala do navegador"]
    fala --> ui
  end

  fila -- "texto da frase" --> vlibras["VLibras<br/>(Governo Federal)"]
  vlibras -- "avatar sinaliza" --> ui
  fala -. "áudio, conforme o navegador" .-> nuvem["Servidor de fala<br/>(Google / Microsoft)"]
  cdn["jsDelivr / Google Storage"] -- "WASM e modelos (só download)" --> mp
```

**A imagem da câmera nunca sai do aparelho.** Saem só o texto enviado ao VLibras e, se o microfone for usado, o áudio que o navegador manda para o próprio serviço de reconhecimento.

Cada decisão está registrada num ADR ([índice](docs/adr/README.md)):

| ADR | Decisão |
| --- | --- |
| [0003](docs/adr/0003-avatar-vlibras.md) | Avatar VLibras pelo widget oficial: frase enviada por um clique sintético e fila, porque cada envio interrompe a frase anterior |
| [0004](docs/adr/0004-fala-para-texto-web-speech.md) | Fala → texto com a Web Speech API, sempre editável antes de enviar |
| [0005](docs/adr/0005-reconhecimento-por-pontos-do-corpo.md) | Reconhecer sinais a partir de pontos do corpo (MediaPipe), não de pixels. Medido no iPhone e no PC |
| [0006](docs/adr/0006-modelo-temporal-e-runtime-onnx.md) | Modelo temporal pequeno (PyTorch → ONNX Runtime Web). Um modelo de teste do tamanho previsto roda em 6 ms no iPhone |
| [0011](docs/adr/0011-privacidade-no-aparelho.md) | Vídeo só no aparelho, garantido pela arquitetura e pela CSP |
| [0012](docs/adr/0012-interface-por-icones-e-estados.md) | Interface por ícones e máquina de estados visível |

### Código

```
web/
  src/
    avatar/        SignAvatar (interface), fila e integração com o VLibras
    speech/        fala → texto (Web Speech API)
    hands/         detector de mãos (MediaPipe), presença e desenho do esqueleto
    recognition/   câmera, normalização, modelo ONNX, decodificador e máquina de estados
    recording/     modo de gravação de sequências (só pontos, download local)
    ui/            telas e componentes
  spikes/          páginas de teste manual (VLibras, MediaPipe + ONNX)
  csp.ts           Content-Security-Policy inserida no build
  public/models/   modelo publicado (model.onnx + model.json, gerados pelo ml/)
ml/                Python: extração de pontos, treino, avaliação e exportação do modelo
docs/adr/          decisões de arquitetura
```

Cada integração externa (avatar, fala, detector de mãos) fica atrás de uma interface com uma versão falsa para os testes. A interface é testada sem rede, sem câmera e sem microfone.

## Navegadores

| Navegador | Texto → avatar | Fala → texto | Câmera e mãos | Observação |
| --- | --- | --- | --- | --- |
| Chrome / Edge (desktop) | Sim | Sim | Sim (60 quadros/s na GPU) | O áudio da fala é reconhecido em servidores do Google ou da Microsoft |
| Chrome (Android) | A testar | A testar | A testar | Alvo principal ([ADR-0001](docs/adr/0001-app-web-sem-backend-no-p0.md)) |
| Safari (iOS) | A testar | A testar | Sim (27,5 quadros/s no iPhone) | Medido no spike #2 ([ADR-0005](docs/adr/0005-reconhecimento-por-pontos-do-corpo.md)) |
| Firefox | Sim | Não | A testar | Sem reconhecimento de fala: o microfone não aparece e o campo de texto continua funcionando |

O microfone e a câmera só funcionam em HTTPS ou em `localhost`.

## Limites conhecidos

- **Qualidade da tradução para Libras:** é a do VLibras, uma tradução automática. Palavras fora do dicionário viram datilologia (soletradas letra a letra), e a gramática de Libras nem sempre é respeitada. Para conversas importantes, um intérprete continua sendo necessário.
- **Controle do avatar:** o widget não tem API pública. A frase é enviada por um clique sintético que depende de um detalhe interno do VLibras ([ADR-0003](docs/adr/0003-avatar-vlibras.md)), e não dá para mudar a velocidade nem interromper o sinal em andamento.
- **Primeira visita lenta:** o player do avatar pode levar mais de 30 s para carregar sem cache (cerca de 4 s depois), e, ao ligar a câmera pela primeira vez, o detector de mãos baixa cerca de 15 MB, mais o ONNX Runtime e o modelo de sinais (1,2 MB).
- **Avatar no celular:** a janela do avatar fica fixa no rodapé e cobre parte da tela até você rolar a página.
- **Sinais em Libras:** o app reconhece só 20 sinais ([lista](#sinais-que-o-app-reconhece-hoje)), um de cada vez, com uma pausa entre eles. Sinais em sequência, sem pausa, são a fase 3. A base de treino tem 12 pessoas, e o acerto cai com quem sinaliza de um jeito diferente delas (a pior pessoa nos testes ficou em 83%).
- **Dependência de serviços externos:** VLibras (tradução e avatar) e, para a fala, o serviço do navegador. O app ainda não funciona sem internet.
- **Testes:** Chrome Android ainda não foi testado, e ainda falta o teste com pessoas surdas ([#14](https://github.com/danilima3710/TraduzLibra/issues/14)).

## Privacidade

Detalhes na tela [Sobre e privacidade](https://danilima3710.github.io/TraduzLibra/#sobre) e no [ADR-0011](docs/adr/0011-privacidade-no-aparelho.md). O site publicado tem uma Content-Security-Policy ([`web/csp.ts`](web/csp.ts)) que só libera os domínios do VLibras e os de onde o MediaPipe é baixado. Ela também bloqueia a telemetria que o MediaPipe tenta enviar ao Google.

Para medir sequências com pessoas fora da base (fase 3), há um modo de gravação separado. Ele só liga depois de um [termo de consentimento](docs/gravacao/termo-de-consentimento.md), salva só pontos do corpo (nunca vídeo) e só por download local; veja o [protocolo](docs/gravacao/protocolo.md). Para ensinar palavras novas há a página [Ensinar sinais](https://danilima3710.github.io/TraduzLibra/ensinar.html), só para convidados: a pessoa grava, confere num boneco e envia só os movimentos. A decisão está no [ADR-0015](docs/adr/0015-ensinar-sinais-no-app.md), com [termo](docs/gravacao/termo-ensinar-sinais.md) e [protocolo](docs/gravacao/protocolo-palavras-novas.md) próprios.

A janela do avatar é do VLibras, e a política deste site não vale dentro dela: o aviso de coleta de dados anônimos que aparece ali é uma escolha que vale para o VLibras.

## Rodar localmente

Requer Node.js 26 ou mais recente.

```bash
cd web
npm install
npm run dev      # http://localhost:5173/TraduzLibra/ (sem CSP)
npm test         # vitest
npm run lint     # oxlint
npm run build    # gera web/dist, com a CSP
npm run preview  # serve o build em http://localhost:4173/TraduzLibra/
```

A metade de treino (`ml/`, Python com [uv](https://docs.astral.sh/uv/)) tem instruções próprias em [`ml/README.md`](ml/README.md). Não precisa de GPU.

A página de medição do spike #2 fica em `/TraduzLibra/spikes/mediapipe.html` (localmente ou [no site publicado](https://danilima3710.github.io/TraduzLibra/spikes/mediapipe.html)). Abra no celular, toque em **Iniciar**, deixe rodar cerca de 20 s com as mãos na frente da câmera e copie o resultado.

## Créditos

- **Avatar e tradução para Libras:** [VLibras](https://www.gov.br/governodigital/pt-br/vlibras), do Governo Federal, software livre sob [LGPL-3.0](https://www.gnu.org/licenses/lgpl-3.0.html). Usado sem modificações ([código-fonte](https://github.com/spbgovbr-vlibras)).
- **Detector de mãos e do corpo:** [MediaPipe](https://github.com/google-ai-edge/mediapipe), do Google, sob Apache-2.0.
- **Inferência do modelo:** [ONNX Runtime Web](https://github.com/microsoft/onnxruntime), sob MIT.
- **Dados de treino do reconhecimento de sinais:** [MINDS-Libras](https://doi.org/10.5281/zenodo.2667329), de S. G. M. Almeida, T. M. Rezende, G. T. B. Almeida, A. C. R. Toffolo e F. G. Guimarães (Zenodo, 2019), sob [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.pt_BR). O modelo em `web/public/models/` foi treinado com os pontos do corpo extraídos dos vídeos; nenhum vídeo é distribuído. O crédito também vai no `model.json` de cada versão.
