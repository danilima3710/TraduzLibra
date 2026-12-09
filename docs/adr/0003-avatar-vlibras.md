# ADR-0003 — Português → Libras pelo widget VLibras, atrás de um adaptador

- **Status:** Aceito (com spike obrigatório na semana 1)
- **Data:** 2026-12-08
- **Requisitos:** R1, R2 · Não objetivo "avatar próprio"

## Contexto

O PRD descarta construir um avatar. O [VLibras](https://github.com/spbgovbr-vlibras/vlibras-web-browsers) é gratuito, licenciado em LGPL-3.0 e traduz conteúdo em português da página. O fluxo padrão do widget, porém, é a pessoa clicar no texto para traduzir; o app precisa que **cada fala seja enviada ao avatar automaticamente**. O PRD indica que isso é possível, mas a integração ainda não foi provada — é o maior risco técnico da fase 1.

## Decisão

1. Usar o **widget VLibras carregado do endereço oficial** (sem copiar nem modificar o código). Isso mantém o cumprimento da LGPL simples: só é preciso dar crédito e link para o código-fonte no README e na tela "Sobre".
2. Isolar o avatar atrás de uma interface no app:

   ```ts
   interface SignAvatar {
     load(): Promise<void>;
     translate(text: string): Promise<void>;   // sinaliza a frase
     onStateChange(cb: (s: "loading" | "ready" | "signing" | "error") => void): void;
   }
   ```

   A implementação `VLibrasAvatar` é a única parte do código que conhece o widget.
3. **Spike na semana 1** (time-box de 5 horas) para provar o disparo automático. Ordem de tentativas:
   1. API pública/eventos expostos pelo player do widget;
   2. elemento oculto com o texto e acionamento programático do fluxo de tradução do widget;
   3. se nada funcionar: o app mostra o texto num bloco destacado e a pessoa toca nele para traduzir (um toque, sem leitura de menus) — fica documentado como limite.
4. O texto enviado ao VLibras vai para o serviço do governo; isso é aceitável porque R7 trata do **vídeo**, e é informado na tela "Sobre" (ADR-0011).

## Alternativas consideradas

- **Avatar próprio (3D + gramática):** fora de escopo pelo PRD.
- **Hand Talk ou outro avatar comercial:** licença e custo incertos para um projeto aberto.
- **Copiar o código do VLibras para dentro do repositório:** aumenta obrigações da LGPL e o trabalho de manter a cópia atualizada.

## Consequências

- (+) Entrega o sentido português → Libras em semanas, liberando tempo para o reconhecimento.
- (+) Se o VLibras mudar ou sair do ar, só `VLibrasAvatar` é trocado.
- (−) Depende de internet e de um serviço de terceiros; o sentido português → Libras não funcionará offline (limita R12).
- (−) A qualidade da tradução não é controlada pelo projeto e deve aparecer na seção de limites do README.
- O resultado do spike é registrado neste ADR (seção abaixo) antes de seguir a fase 1.

## Resultado do spike

_A preencher na semana 1: abordagem que funcionou, navegadores testados, atraso entre envio e início da sinalização._
