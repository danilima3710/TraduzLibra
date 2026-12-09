# ADR-0007 — Janelas sobrepostas, classe "nenhum sinal" e limiar de rejeição

- **Status:** Aceito (abordagem do PRD); parâmetros numéricos propostos, a calibrar
- **Data:** 2026-12-08
- **Requisitos:** R4 (fluidez), R5 (rejeitar o que não conhece) · Métrica "atraso < 1,5 s"

## Contexto

R4 exige reconhecer três ou mais sinais seguidos, em ordem, sem botão e sem pausa proposital. R5 exige avisar quando o movimento não é conhecido em vez de chutar uma palavra. A MINDS-Libras tem sinais isolados; as transições entre sinais não estão na base.

## Decisão

**1. Janelas deslizantes sobrepostas**
- Buffer circular de pontos (ADR-0005) a ~15 quadros/s.
- A cada **passo de ~200 ms**, o modelo classifica a **janela dos últimos ~1,2 s** (tamanho inicial; ajustar à duração média dos sinais na base).

**2. Classe "nenhum sinal"**
- Treinada com trechos de repouso, início/fim dos vídeos, transições, gestos comuns (coçar o rosto, ajeitar cabelo) e, na fase 3, transições entre sinais em sequências gravadas pelo projeto.

**3. Decodificador temporal** (determinístico, no app, testado com sequências gravadas)
- Média móvel das probabilidades nas últimas *k* janelas.
- Um sinal é **emitido** quando a mesma classe fica acima do limiar de confiança por *n* janelas seguidas.
- Depois de emitido, o mesmo sinal **só é emitido de novo** após passar por "nenhum sinal" ou por outra classe (evita repetir "OBRIGADO OBRIGADO").
- O fim de um sinal é detectado quando "nenhum sinal" volta a dominar — é daí que se mede o atraso (< 1,5 s).

**4. Rejeição (R5)**
- Se há movimento das mãos mas nenhuma classe passa do limiar → estado **"não entendi"** com aviso visual (ADR-0012), sem palavra.
- Limiar escolhido na validação com pessoas não vistas (ADR-0010) para manter **baixa taxa de palavra errada**, aceitando mais "não entendi". Preferir não responder a responder errado.
- Avaliar também com vídeos de sinais **fora** dos 20 (de outras bases, só para teste e respeitando licenças — ADR-0009).

Os parâmetros (janela, passo, *k*, *n*, limiar) ficam no `model.json` (ADR-0008), não no código.

## Alternativas consideradas

- **Botão ou pausa entre sinais:** contraria R4.
- **CTC / modelos de reconhecimento contínuo:** exigem sequências anotadas em quantidade que o projeto não tem; reavaliar se a fase 3 não atingir a meta.
- **Detector de segmentação separado (início/fim do sinal):** mais uma rede para treinar; a classe "nenhum sinal" cumpre o papel no P0.

## Consequências

- (+) Usa só dados de sinais isolados para começar; sequências próprias entram como melhoria.
- (+) Parâmetros ajustáveis sem retreinar.
- (−) Sinais emendados mudam de forma na transição (risco do PRD); a fase 3 depende de **gravar sequências próprias** com consentimento.
- (−) Latência mínima ≈ tamanho da janela + *n* passos; precisa caber em 1,5 s após o fim do sinal.
