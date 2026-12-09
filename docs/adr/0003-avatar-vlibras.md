# ADR-0003 — Português → Libras pelo widget VLibras, atrás de um adaptador

- **Status:** Aceito — abordagem 2 validada no spike ([#1](https://github.com/danilima3710/TraduzLibra/issues/1), 2026-12-08)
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

Feito em 2026-12-08 com o widget oficial de produção (`https://vlibras.gov.br/app`, versão 7.x, código em Preact dentro de shadow DOM). Página de teste: [`web/spikes/vlibras.html`](../../web/spikes/vlibras.html).

**O que o código do widget mostra**
- Não existe API pública de `translate(text)`. O carregador expõe só `window.VLibrasWidget.open(auto)` e `toggle()`.
- Quando está aberto, o widget registra um listener de clique **em fase de captura no `document.body`**. Ao receber um clique num elemento com texto, ele chama o serviço de tradução, recebe a glosa e manda o player tocar.
- O player é um Unity WebGL num `iframe` de `vlibras.gov.br`. Ele avisa o estado por `postMessage` para a página (`{ type: "unity_event", event, data }`), com os eventos `on_load_player`, `on_playing_state_change`, `counter_gloss` e `finish_welcome`.
- O antigo `vlibras-player-webjs` exige build próprio e hospedar os arquivos Unity. Foi descartado.

**Abordagem que funcionou: a 2 (clique sintético)**
1. Carregar `vlibras-plugin.js`, criar `new VLibras.Widget(path)` e chamar `VLibrasWidget.open(true)`. Funciona sem gesto do usuário.
2. Para sinalizar: escrever a frase num elemento visível da página (a "legenda" da fala) e disparar nele `new MouseEvent("click", { bubbles: true, cancelable: true })`.
3. Saber quando começou e terminou: ouvir no `window` os `unity_event` do tipo `on_playing_state_change`. O primeiro valor do array é `"True"` enquanto toca.

**Medições** (Chromium do painel do Claude Code, desktop e emulação 375×812)

| Medida | Resultado |
| --- | --- |
| Carregar o player depois de `open()` | ≈ 4 s, incluindo a animação de boas-vindas, que pode ser interrompida pelo primeiro envio |
| Serviço de tradução (`traducao2.vlibras.gov.br/translate`) | 27 a 121 ms |
| Do envio ao início da sinalização | 35 a 185 ms |
| Duração de uma frase curta, como "Onde fica o banheiro?", em 1x | 11 a 13 s |
| Três frases em fila | 36 s no total, em ordem e sem cliques do usuário |

**Achados que mudam a implementação**
- **Cada envio interrompe a frase em andamento**, porque o widget chama `stop()`. O `VLibrasAvatar` precisa de **fila**: só envia a próxima frase quando o estado volta a "parado" **depois** de ter tocado. O "parado" emitido pelo próprio `stop()` deve ser ignorado.
- **O widget engole os cliques do app enquanto está aberto.** Verificado: um botão comum não recebe o clique e o texto dele é traduzido. A proteção que funcionou foi um listener em captura no `window`, que roda antes do widget e marca os cliques nos controles do app com a flag interna `__vlibrasSyntheticClick`, que o widget ignora. Essa flag não é API pública: se uma versão nova do widget mudar o nome, os botões do app param de funcionar. Por isso precisa de um teste de fumaça (abaixo).
- **Ritmo:** cerca de 1 s por sinal em 1x. Uma conversa precisa de controle de velocidade, que o widget já oferece e o app pode deixar para o usuário.
- **Celular:** a janela flutuante do avatar cobre o campo de texto e o botão de enviar. O layout precisa reservar espaço para ela (ADR-0012).
- **Domínios acessados pela página:** `vlibras.gov.br` (script e iframe), `traducao2.vlibras.gov.br` (tradução) e `cdn.jsdelivr.net` (carregado pelo widget). Entram na política de segurança do ADR-0011. O dicionário de sinais é baixado dentro do iframe.
- O widget inclui o PostHog, uma ferramenta de analytics, controlado por um banner de consentimento próprio. Isso precisa constar na tela "Sobre" (ADR-0011). O banner aparece dentro do iframe do player.
- **Tempo de carregamento (#10):** na primeira visita, sem cache, o player levou mais de 30 s para avisar `on_load_player`; com cache, cerca de 4 s. O limite padrão passou de 30 s para 90 s. Uma nova tentativa depois de esgotar o tempo criaria um segundo widget, então o limite precisa cobrir a primeira carga.

**Não testado:** aparelho Android real e Safari iOS. Fica como verificação manual antes de fechar a fase 1.

**Interface implementada** (#5, [`web/src/avatar/`](../../web/src/avatar/))

```ts
type AvatarState = "idle" | "loading" | "ready" | "signing" | "error";
type SignResult = "signed" | "cancelled" | "failed";

interface SignAvatar {
  readonly state: AvatarState;
  load(): Promise<void>;                         // open() + espera on_load_player; repete após erro
  translate(text: string): Promise<SignResult>;  // fila; resolve quando ESTA frase termina; nunca rejeita
  cancel(): void;                                // esvazia a fila; a frase atual resolve "cancelled"
  onStateChange(cb: (s: AvatarState) => void): () => void;
}
```

- A fila e a máquina de estados ficam em `QueuedSignAvatar`, uma classe compartilhada por `VLibrasAvatar` e `FakeSignAvatar`, que é a versão sem rede para testes e para desenvolver a interface.
- **`setSpeed` ficou de fora.** O widget só muda a velocidade pelo próprio menu. Controlar por código exigiria mandar mensagens direto ao iframe do player, mais um detalhe interno. Por enquanto, a pessoa ajusta no menu do avatar.
- **Limite de `cancel()`:** o app para de esperar na hora, mas o avatar termina o gesto atual, a menos que uma frase nova seja enviada, porque ela interrompe a anterior. Parar o player exigiria o mesmo canal interno do iframe.
- A frase vai para uma legenda própria do adaptador: um `<p>` fora da tela, com `aria-hidden`. Validado contra o widget de produção em `web/spikes/avatar.html`. A interface mostra a frase do jeito que quiser, sem depender desse elemento.

**Riscos aceitos e mitigação**
- A integração depende de detalhes internos do widget: a captura de clique, a flag e o formato do `postMessage`. Mitigação: um teste E2E de fumaça (Playwright) contra o widget de produção, rodando agendado no CI e não em todo PR, que confirma que um envio gera `on_playing_state_change` "True" e que um botão do app continua clicável.
- Se quebrar, o plano B continua valendo: a pessoa toca na legenda para traduzir.
