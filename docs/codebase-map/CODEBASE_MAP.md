---
last_mapped: 2026-12-11T18:10:00Z
total_files: 151
total_tokens: 244000
---

# Codebase Map — TraduzLibra

## System Overview

App web para uma pessoa surda e uma ouvinte conversarem na mesma tela: **português → Libras** (texto ou fala → avatar VLibras) e **Libras → português** (câmera → pontos do corpo → modelo temporal → palavras). Tudo roda no navegador; não há servidor próprio ([ADR-0001](../adr/0001-app-web-sem-backend-no-p0.md)). O site é estático, publicado no GitHub Pages em `/TraduzLibra/` a cada merge na `main`.

O repositório é um monorepo ([ADR-0002](../adr/0002-estrutura-do-repositorio.md)) com duas metades que se falam por um contrato versionado ([ADR-0008](../adr/0008-contrato-modelo-web.md)):

- **`web/`** — React 19 + TypeScript + Vite. Usa MediaPipe Tasks Vision (mãos + pose), ONNX Runtime Web (modelo de sinais), Web Speech API (fala) e o widget VLibras (avatar).
- **`ml/`** — Python 3.12 com uv. Baixa a base MINDS-Libras, extrai os pontos, treina (PyTorch, Conv1d + GRU), avalia deixando uma pessoa de fora e exporta `model.onnx` + `model.json` para `web/public/models/<versão>/`.

```mermaid
flowchart LR
  subgraph Navegador["Navegador (no aparelho)"]
    direction LR
    TXT["Teclado"] --> ED["TextToSign<br/>texto editável"]
    MIC["Microfone"] --> STT["WebSpeechToText"] --> ED
    ED --> AV["QueuedSignAvatar<br/>fila de frases"] --> VL["VLibrasAvatar<br/>widget oficial"]

    CAM["useCamera"] --> MP["MediaPipeHandTracker<br/>mãos + pose"]
    MP --> HT["useHandTracking<br/>presença + desenho"]
    HT --> SR["SignRecognizer<br/>reamostra, normaliza, janelas"]
    SR --> CL["OnnxSignClassifier"]
    CL --> SR
    SR --> DEC["SignDecoder"]
    DEC --> RM["recognitionMachine<br/>redutor puro"]
    HT --> RM
    RM --> UI["SignerPanel"]
    HT --> REC["Recorder<br/>modo #gravar"]
    REC --> DL["download local"]
  end

  VL -. "texto da frase" .-> SVL[("VLibras<br/>gov.br")]
  STT -. "áudio, conforme o navegador" .-> SSTT[("Serviço de fala<br/>do navegador")]
  CDN[("jsDelivr / Google Storage")] -- "WASM e .task" --> MP

  subgraph ML["ml/ (Python, fora do app)"]
    DS[("MINDS-Libras")] --> LM["landmarks"] --> TR["temporal<br/>treino + avaliação"] --> EX["export"]
  end
  EX -- "model.onnx + model.json<br/>+ fixture de paridade" --> CL
  DL -. "arquivo traduzlibra-gravacao" .-> GR["gravacoes<br/>medição fase 3"]
```

**A imagem da câmera nunca sai do aparelho** ([ADR-0011](../adr/0011-privacidade-no-aparelho.md)). Saem só o texto enviado ao VLibras e, se o microfone for usado, o áudio que o navegador manda ao próprio serviço de reconhecimento. A CSP em `web/csp.ts` garante isso no site publicado.

**Fases** ([PRD](../../PRD%20Tradutor%20de%20Libras.md)): fase 1 (texto/fala → avatar, mãos na câmera) pronta; fase 2 (20 sinais isolados) com modelo `2026.12.1` no app; fase 3 (sequências sem pausa) em andamento — modo de gravação no app (#51) e medição das gravações em `ml/` (#52).

## Directory Structure

```
.
├── PRD Tradutor de Libras.md     requisitos (R1–R12) e fases
├── README.md                     visão geral, navegadores, limites, como rodar
├── .github/workflows/
│   ├── web.yml                   lint + testes + build; deploy no GitHub Pages na main
│   └── ml.yml                    ruff + pytest (o treino não roda no CI)
├── .claude/
│   ├── launch.json               dev server (5173) e preview (4173)
│   └── skills/atualizar-codebase-map/   esta skill
├── docs/
│   ├── adr/                      0001–0013: decisões de arquitetura (índice em README.md)
│   ├── gravacao/                 protocolo e termo de consentimento da fase 3
│   ├── images/                   capturas usadas no README e nos PRs
│   └── codebase-map/             este mapa (md, por domínio, html)
├── web/
│   ├── index.html, csp.ts, vite.config.ts
│   ├── public/models/<versão>/   model.onnx + model.json (gerados por ml/export)
│   ├── spikes/                   páginas de teste manual (VLibras, MediaPipe + ONNX)
│   └── src/
│       ├── main.tsx              cria as implementações reais e injeta no App
│       ├── App.tsx               telas (#, #sobre, #gravar) e guias da conversa
│       ├── useHashView.ts        roteamento por hash
│       ├── avatar/               SignAvatar, fila, VLibras, Fake
│       ├── speech/               SpeechToText, Web Speech API, Fake, useDictation
│       ├── hands/                HandTracker, MediaPipe, presença, desenho, assets
│       ├── recognition/          câmera, máquina de estados, normalização, contrato, classificador, decodificador
│       ├── recording/            gravação de sequências (formato, roteiro, download)
│       └── ui/                   painéis, Sobre, ícones
└── ml/
    ├── pyproject.toml, uv.lock   Python 3.12, torch CPU, mediapipe==1.3.0
    ├── src/traduzlibra_ml/       um módulo por etapa (CLI via python -m)
    ├── tests/                    pytest
    ├── reports/                  relatórios de avaliação (versionados)
    └── data/                     vídeos, pontos, modelos (fora do git)
```

## Module Guide

### web/src/avatar — Português → Libras

`SignAvatar` é a interface que o resto do app conhece: `load()`, `translate(text) → 'signed' | 'cancelled' | 'failed'` (nunca rejeita), `cancel()`, `onStateChange()`; estados `idle | loading | ready | signing | error`. `QueuedSignAvatar` (abstrata) implementa fila e máquina de estados — uma frase por vez, porque enviar ao VLibras interrompe a anterior (spike #1, [ADR-0003](../adr/0003-avatar-vlibras.md)). `VLibrasAvatar` injeta o widget oficial, põe a frase num elemento e dispara um **clique sintético**; início e fim vêm dos eventos `postMessage` do player Unity (`unityEvents.ts`). `FakeSignAvatar` serve para testes. `useAvatarState` expõe o estado via `useSyncExternalStore`.

### web/src/speech — Fala → texto

`SpeechToText` (interface: `supported`, `start(handlers)`, `stop()`), `WebSpeechToText` (Web Speech API pt-BR, com tipos próprios porque ainda é `webkitSpeechRecognition`), `FakeSpeechToText` e `useDictation`, que acrescenta o ditado ao texto do campo sem enviar nada sozinho ([ADR-0004](../adr/0004-fala-para-texto-web-speech.md)). No Firefox `supported` é falso e o microfone some.

### web/src/hands — Detector de mãos e pose

`HandTracker` (interface: `load`, `detect(source, timestampMs) → HandFrame`, `close`). `MediaPipeHandTracker` importa `@mediapipe/tasks-vision` sob demanda, tenta GPU e cai para CPU, e roda o Pose Landmarker quando `withPose` ([ADR-0005](../adr/0005-reconhecimento-por-pontos-do-corpo.md)). `assets.ts` fixa versões e URLs do WASM e dos `.task` (conferidas por `assets.test.ts` e por `ml/tests/test_assets.py`). `HandPresence` aplica histerese (2 quadros para "achou", 500 ms para "perdeu"). `useHandTracking` agenda por `requestVideoFrameCallback`, desenha o esqueleto (`drawHands.ts`), despacha `hands/found|lost` e repassa cada quadro a `onFrame`.

### web/src/recognition — Libras → português

- `recognitionMachine.ts`: redutor puro com estados `off → starting → ready/no-hands → recognizing → recognized/not-understood`, mais `error` ([ADR-0012](../adr/0012-interface-por-icones-e-estados.md)).
- `useCamera.ts`: liga/desliga a câmera frontal; descarta pedidos antigos por número de requisição.
- `normalize.ts`: `shoulder-center-width-v1`, **cópia fiel** de `ml/.../normalize.py` — 150 números por quadro.
- `contract.ts`: `MODEL_VERSION` e validação do `model.json`; recusa modelos incompatíveis com `UnsupportedModelError`.
- `SignClassifier.ts`: `OnnxSignClassifier` (ONNX Runtime Web, backend WASM, 1 thread) carregado só ao ligar a câmera.
- `SignRecognizer.ts`: reamostra a 15 fps, mantém a janela, classifica a cada `strideFrames` (pula se a anterior ainda roda) e traduz eventos do decodificador para a máquina de estados.
- `decoder.ts`: **cópia fiel** de `ml/.../decoder.py` (média, líder, limiar, `minConsecutive`, rejeição).
- `useSignRecognition.ts`: cria um `SignRecognizer` novo a cada vez que a câmera liga.
- `parity.test.ts` + `fixtures/parity-<versão>.json`: refaz em TS o que o Python calculou e compara.

### web/src/recording — Gravação de sequências (fase 3)

`script.ts` sorteia, por semente, o roteiro do [protocolo](../gravacao/protocolo.md): sequências de 3 a 5 dos 20 sinais, com e sem pausa, gestos fora do vocabulário e repouso. `Recorder.ts` guarda só pontos (formato `traduzlibra-gravacao` v1: sessão, consentimento, tomadas com quadros `t/w/h/hands/handedness/pose`, 4 casas decimais). `download.ts` é a única saída: download pelo navegador.

### web/src/ui e App — Telas

`App.tsx` recebe as dependências por props (injetadas em `main.tsx`) e escolhe a tela por hash (`useHashView`): conversa (`#`), `#sobre`, `#gravar` (fora da navegação). A conversa tem duas guias (padrão de abas WAI-ARIA, ativação manual): `SignerPanel` (câmera; desmontado ao sair, o que desliga a câmera) e `TextToSign` (avatar; baixado só na primeira abertura e mantido montado). `RecordingPanel` só liga a câmera depois do termo de consentimento. `About` é a tela de privacidade; `icons.tsx` reúne os SVGs.

### web — build, CSP e spikes

`vite.config.ts`: `base: '/TraduzLibra/'`, plugin que injeta a CSP de `csp.ts` como `<meta>` **só no build**, e entrada extra `spikes/mediapipe.html` (publicada para medir no celular). `csp.ts` lista cada domínio liberado com o motivo; domínio novo precisa entrar ali e no ADR-0011. Testes com Vitest + jsdom; lint com oxlint `--deny-warnings`; Node ≥ 26.

### ml/src/traduzlibra_ml — Treino e avaliação

| Módulo | Papel |
|---|---|
| `minds.py` | Manifesto, inventário e download da MINDS-Libras (Zenodo, MD5, retomada) |
| `landmarks.py` | Extrai mãos + pose dos vídeos a 15 fps com os mesmos `.task` do app; grava só pontos crus |
| `normalize.py` | `shoulder-center-width-v1` — referência da versão TS |
| `dataset.py` | Carrega os pontos já normalizados, um exemplo por vídeo |
| `evaluate.py` | Avaliação deixando uma pessoa de fora (12 rodadas, [ADR-0010](../adr/0010-avaliacao-por-pessoa-nao-vista.md)) |
| `baseline.py` | Linha de base: resumo do vídeo + regressão logística |
| `temporal.py` | Modelo Conv1d + GRU com classe "nenhum sinal", janela de 20 quadros, calibração do limiar |
| `decoder.py` | Decodificador temporal — referência da versão TS |
| `fluidez.py` | Mede atraso e sequências emendadas por tamanho de janela |
| `export.py` | Gera `model.onnx`, `model.json` e a fixture de paridade do `web/` |
| `gravacoes.py` | Lê arquivos do modo `#gravar` e mede o modelo publicado em sequências (#52) |
| `assets.py`, `paths.py`, `doctor.py` | `.task` do MediaPipe, caminhos de `ml/data`, diagnóstico do ambiente |

## Data Flow

### Reconhecimento de sinais (Libras → português)

```mermaid
sequenceDiagram
  participant U as SignerPanel
  participant C as useCamera
  participant H as useHandTracking
  participant T as MediaPipeHandTracker
  participant R as SignRecognizer
  participant O as OnnxSignClassifier
  participant D as SignDecoder
  participant M as recognitionMachine
  U->>C: start()
  C->>M: camera/start, camera/started
  U->>O: load() (model.json + model.onnx)
  loop cada quadro de vídeo
    H->>T: detect(video, t)
    T-->>H: HandFrame (mãos + pose)
    H->>M: hands/found | hands/lost
    H->>R: push(frame, t, w, h)
    R->>R: reamostra 15 fps, normaliza (150), janela de 20
    alt a cada 3 quadros
      R->>O: classify(janela)
      O-->>R: probabilidades
      R->>D: step(probs)
      D-->>R: candidate | recognized | rejected
      R->>M: sign/candidate | sign/recognized | sign/rejected | sign/none
    end
  end
  M-->>U: status, candidato, sinais reconhecidos
```

### Português → Libras

`TextToSign` → `avatar.translate(frase)` → fila do `QueuedSignAvatar` → `VLibrasAvatar.signOne` (clique sintético no elemento da frase) → widget envia o texto a `traducao2.vlibras.gov.br` → player Unity sinaliza e avisa por `postMessage` (`on_playing_state_change`) → a promessa resolve → próxima frase.

### Treino → app

`minds baixar` → `landmarks extrair` (pontos crus em `ml/data`) → `temporal treinar` (checkpoint `.pt`) → `export --versao X` → `web/public/models/X/` + `web/src/recognition/fixtures/parity-X.json` → trocar `MODEL_VERSION` em `contract.ts` → `parity.test.ts` confere TS = Python.

### Gravação (fase 3)

`#gravar` → termo de consentimento → roteiro sorteado por semente → `Recorder` guarda quadros por tomada → download do JSON → `ml/data/gravacoes/` → `gravacoes medir` roda o modelo publicado e escreve o relatório.

## Conventions

- **Interface + implementação real + Fake** para toda integração externa (avatar, fala, mãos, classificador). `main.tsx` injeta as reais; testes injetam as falsas, sem rede, câmera ou microfone.
- **Carregamento sob demanda:** MediaPipe, ONNX Runtime e o modelo só baixam quando a câmera liga; o avatar, quando a guia de português abre. `load()` é idempotente e permite nova tentativa após erro.
- **Estados explícitos e visíveis**, nunca só pela cor (ADR-0012). Lógica de estado em redutores puros.
- **Python é a referência, TypeScript copia** (normalização, decodificador, reamostragem), com testes de paridade gerados pelo `export`.
- **Comentários e identificadores em português**; cada arquivo abre com um comentário dizendo o papel e o ADR/issue.
- **Decisões em ADRs** (`docs/adr/`); uma decisão aceita não é editada, é substituída por outra.
- Testes ao lado do código (`*.test.ts(x)`) no `web/`; `ml/tests/` no Python. CLIs do `ml/` em `python -m traduzlibra_ml.<módulo> <subcomando>` com nomes em português (`baixar`, `extrair`, `treinar`, `medir`).

## Gotchas

1. **Paridade treino/app:** mudar `normalize.py`, `decoder.py` ou a reamostragem exige mudar o TS e regenerar a fixture pelo `export`. Mudar a versão do MediaPipe exige mudar `pyproject.toml`, `package.json` e `assets.ts` juntos.
2. **VLibras não tem API pública:** o envio depende do clique sintético e da flag interna `__vlibrasSyntheticClick`; o CSS do rodapé no celular depende de `#vlibras-app.top-1/2`. Se o widget mudar, quebra em silêncio.
3. **CSP só no build:** `npm run dev` roda sem CSP. Teste mudanças de rede com `npm run build && npm run preview`.
4. **ONNX Runtime sem threads:** o GitHub Pages não tem isolamento de origem, então `numThreads = 1`.
5. **`timestampMs` precisa crescer** a cada `detect` do MediaPipe em modo VIDEO.
6. **Trocar de modelo** é trocar `MODEL_VERSION` e a pasta em `public/models`; o app recusa `model.json` com esquema, normalização ou pontos diferentes.
7. **`ml/data/` fica fora do git** (64,8 GB de vídeos); o treino não roda no CI.
8. **Windows + uv:** se `uv sync` falhar com "Missing expected target directory", crie o venv apontando para o Python do uv (ver `ml/README.md`).

## Navigation Guide

| Para… | Comece em |
|---|---|
| Entender uma decisão | `docs/adr/README.md` |
| Mudar a tela de conversa | `web/src/App.tsx`, `web/src/ui/` |
| Mexer no avatar | `web/src/avatar/vlibras/VLibrasAvatar.ts` |
| Mudar o reconhecimento em tempo real | `web/src/recognition/SignRecognizer.ts`, `decoder.ts` |
| Publicar um modelo novo | `ml/src/traduzlibra_ml/export.py`, depois `web/src/recognition/contract.ts` |
| Liberar um domínio de rede | `web/csp.ts` + ADR-0011 |
| Treinar ou avaliar | `ml/README.md`, `ml/src/traduzlibra_ml/temporal.py` |
| Medir gravações da fase 3 | `ml/src/traduzlibra_ml/gravacoes.py`, `docs/gravacao/protocolo.md` |
| Rodar localmente | `README.md` › Rodar localmente; `.claude/launch.json` |
