# Registros de decisão de arquitetura (ADR) — TraduzLibra

Decisões que sustentam a primeira versão publicável (P0) descrita no [PRD](../../PRD%20Tradutor%20de%20Libras.md), com os pontos que já preparam P1 e P2.

Cada ADR registra uma decisão: contexto, o que foi decidido, alternativas descartadas e consequências. Uma decisão aceita não é editada; quando mudar, cria-se um novo ADR que a substitui e o antigo passa a "Substituído por ADR-XXXX".

**Status possíveis:** Proposto · Aceito · Substituído · Descartado.
"Aceito" = já definido no PRD. "Proposto" = escolha técnica nova, a confirmar na revisão ou no spike indicado.

| ADR | Decisão | Requisitos | Status |
| --- | --- | --- | --- |
| [0001](0001-app-web-sem-backend-no-p0.md) | App web estático, sem backend no P0 | R6, R7 | Aceito |
| [0002](0002-estrutura-do-repositorio.md) | Monorepo com `web/`, `ml/` e `docs/` | Objetivo 4 | Aceito |
| [0003](0003-avatar-vlibras.md) | Português → Libras pelo widget VLibras, atrás de um adaptador | R1 | Aceito (spike #1 concluído) |
| [0004](0004-fala-para-texto-web-speech.md) | Fala → texto com Web Speech API e texto editável | R2 | Aceito (#7) |
| [0005](0005-reconhecimento-por-pontos-do-corpo.md) | Reconhecer sinais a partir de pontos do corpo (MediaPipe), não de pixels | R3, R7 | Aceito (#2) |
| [0006](0006-modelo-temporal-e-runtime-onnx.md) | Modelo temporal leve em PyTorch, exportado para ONNX Runtime Web | R3, R7, R12 | Aceito (#2) |
| [0007](0007-fluidez-janelas-e-rejeicao.md) | Janelas sobrepostas, classe "nenhum sinal" e limiar de rejeição | R4, R5 | Aceito (parâmetros propostos) |
| [0008](0008-contrato-modelo-web.md) | Contrato versionado entre o treino e o app (`model.onnx` + `model.json`) | R3, R4, R5 | Aceito |
| [0009](0009-dados-e-licencas.md) | MINDS-Libras como única base de treino no P0 | R3, R10 | Aceito |
| [0010](0010-avaliacao-por-pessoa-nao-vista.md) | Avaliação deixando uma pessoa de fora, com resultados no repositório | Métricas, Objetivo 4 | Aceito |
| [0011](0011-privacidade-no-aparelho.md) | Vídeo só no aparelho, garantido por arquitetura e CSP | R7 | Aceito |
| [0012](0012-interface-por-icones-e-estados.md) | Interface por ícones e uma máquina de estados visível | R5, R6 | Aceito (#8) |
| [0013](0013-escalar-o-vocabulario.md) | Escalar o vocabulário em etapas: classificador maior, parâmetros da Libras com busca por vetores, frases | R3, R4, R5, R10, R11 | Proposto |
| [0014](0014-frase-natural-com-modelo-de-linguagem.md) | Frase natural por backend Spring Boot com modelo de linguagem, sinais crus sempre visíveis (Render + Claude Haiku 5.5) | R8, R7 | Aceito |
| [0015](0015-ensinar-sinais-no-app.md) | Ensinar sinais no app: login por convite e gravação só dos movimentos, em página separada (Supabase) | R10, R3, R7 | Aceito |

## Visão geral

```mermaid
flowchart LR
  subgraph Navegador["Navegador (celular ou notebook)"]
    direction LR
    MIC[Microfone] --> STT[Web Speech API<br/>pt-BR]
    TXT[Teclado] --> ED[Texto editável]
    STT --> ED
    ED --> ADP[Adaptador SignAvatar] --> VL[Widget VLibras<br/>avatar]

    CAM[Câmera] --> MP[MediaPipe<br/>mãos + pose]
    MP -->|pontos, não vídeo| BUF[Buffer de janelas<br/>sobrepostas]
    BUF --> ORT[ONNX Runtime Web<br/>modelo temporal]
    ORT --> DEC[Decodificador<br/>suavização + rejeição]
    DEC --> OUT[Sinais reconhecidos<br/>texto]
  end

  VL -. texto da fala .-> SRVVL[(Serviço VLibras)]
  STT -. áudio, se o navegador usar servidor .-> SRVSTT[(Serviço de voz do navegador)]

  subgraph Offline["Fora do app (Python)"]
    DS[(MINDS-Libras)] --> EXT[Extração de pontos] --> TR[Treino + avaliação<br/>pessoa não vista] --> EXP[model.onnx + model.json]
  end
  EXP --> ORT
```

O vídeo nunca sai do aparelho. Só texto (para o VLibras) e, conforme o navegador, áudio (para o reconhecimento de fala) saem — ver [ADR-0011](0011-privacidade-no-aparelho.md).

## Ordem sugerida de implementação

1. **Semana 1 — spikes que podem derrubar decisões:** disparo automático do VLibras ([0003](0003-avatar-vlibras.md)) e MediaPipe + ONNX no celular de teste medindo FPS ([0005](0005-reconhecimento-por-pontos-do-corpo.md), [0006](0006-modelo-temporal-e-runtime-onnx.md)).
2. **Fase 1:** esqueleto do `web/` ([0001](0001-app-web-sem-backend-no-p0.md), [0002](0002-estrutura-do-repositorio.md)), texto e fala para o avatar ([0004](0004-fala-para-texto-web-speech.md)), interface por ícones ([0012](0012-interface-por-icones-e-estados.md)).
3. **Fase 2:** pipeline `ml/` com extração de pontos, treino e avaliação ([0009](0009-dados-e-licencas.md), [0010](0010-avaliacao-por-pessoa-nao-vista.md)); integração pelo contrato ([0008](0008-contrato-modelo-web.md)).
4. **Fase 3:** fluidez e rejeição calibradas com sequências gravadas ([0007](0007-fluidez-janelas-e-rejeicao.md)).

## Decisões em aberto (viram ADRs quando chegar a hora)

- **P1 — frase natural (R8):** decidida no [ADR-0014](0014-frase-natural-com-modelo-de-linguagem.md); implementação no épico [#13](https://github.com/danilima3710/TraduzLibra/issues/13).
- **P1 — voz sintetizada (R9):** resolvida com `speechSynthesis` do navegador, sem serviço externo ([#62](https://github.com/danilima3710/TraduzLibra/issues/62)); não precisou de ADR.
- **P1 — vocabulário do dia a dia (R10):** gravação por pessoas convidadas decidida no [ADR-0015](0015-ensinar-sinais-no-app.md); implementação no épico [#13](https://github.com/danilima3710/TraduzLibra/issues/13).
- **P2 — expressão facial (R11):** inclusão dos pontos do rosto no modelo.
- **P2 — uso offline (R12):** PWA com cache do modelo e do MediaPipe; o VLibras continua exigindo internet.
