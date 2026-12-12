# ADR-0011 — Vídeo só no aparelho, garantido por arquitetura e CSP

- **Status:** Aceito
- **Data:** 2026-12-08
- **Requisitos:** R7

## Contexto

R7: o vídeo é processado no aparelho e não é gravado nem enviado. Uma promessa só no texto não basta para um projeto público; a garantia deve ser verificável no código.

## Decisão

- **Fluxo de dados da câmera:** `getUserMedia` → elemento `<video>` não persistido → MediaPipe → pontos → modelo → rótulos. Nenhum quadro, nenhum ponto do corpo é enviado pela rede ou salvo (`localStorage`, IndexedDB, download).
- **Content-Security-Policy** restrita, com `connect-src` limitado à própria origem e aos domínios do VLibras (e, no P1, à API própria). Em GitHub Pages a CSP vai em `<meta http-equiv>`; se for preciso cabeçalho real, migrar para Vercel/Netlify (ADR-0001).
  Domínios do VLibras medidos no spike #1: `vlibras.gov.br` (`script-src`, `frame-src`), `traducao2.vlibras.gov.br` (`connect-src`) e `cdn.jsdelivr.net` (carregado pelo widget).
  Domínios do MediaPipe medidos no spike #2:
  - `cdn.jsdelivr.net`: WASM do MediaPipe e do ONNX Runtime (`script-src`, `connect-src`);
  - `storage.googleapis.com`: modelos `.task` (`connect-src`);
  - o WASM exige `'wasm-unsafe-eval'` no `script-src`.

  Só arquivos são baixados; nenhum dado da câmera sai do aparelho.

  **Implementado na #9** (`web/csp.ts`, inserida no build por um plugin do Vite; o `npm run dev` fica sem CSP, porque usa scripts inline). Achados ao validar o build com a CSP:
  - **Arquivos do widget:** o VLibras também busca ícones e fontes no `cdn.jsdelivr.net` (`img-src`, `font-src`, `style-src`), conforme a versão publicada.
  - **PostHog:** o script do widget que roda nesta página cita `us.i.posthog.com`, que não está liberado; se o envio partir daqui, é bloqueado. **Correção na #10:** o aviso de consentimento ("Podemos coletar dados anônimos de uso…") aparece dentro do iframe do player (`vlibras.gov.br`), e a nossa CSP não vale dentro dele. Por isso a tela Sobre não promete bloqueio: diz que a escolha no aviso vale para o VLibras. Na validação, o PostHog não tentou enviar pela nossa página.
  - **Telemetria do MediaPipe:** o MediaPipe tenta enviar estatísticas de uso para `odml.pa.googleapis.com/v1/log`. Isso foi visto ao fechar o detector, na página do spike, e a CSP bloqueou. O detector continua funcionando.
  - **Validação:** com a CSP ativa, o avatar carregou e sinalizou e o detector de mãos rodou, sem nenhuma outra violação.
- **Sem analytics próprios** no P0. O widget VLibras traz PostHog com banner de consentimento próprio; a tela "Sobre" deve dizer isso.
- Câmera **desligada por padrão**; liga com um toque e mostra indicador visível enquanto ativa; desliga ao sair da tela.
- Tela **"Sobre / Privacidade"** (com ícones e texto curto; `#sobre`, implementada na #9) explica o que sai do aparelho:
  - **texto** enviado ao VLibras para sinalizar (ADR-0003);
  - **áudio**, quando o navegador usa servidor para reconhecer fala (ADR-0004).
- Logs de depuração do reconhecimento ficam só no console e trazem rótulos e tempos, nunca pontos ou imagens.

## Consequências

- (+) R7 é verificável por qualquer pessoa: aba de rede do navegador + revisão do código.
- (−) Sem telemetria, os erros reais de uso só aparecem nos testes guiados — aceitável para o P0.
- (−) A CSP precisa ser revisada a cada integração nova (VLibras, MediaPipe via CDN ou local, API do P1). Preferir servir MediaPipe e ONNX Runtime **do próprio site** para reduzir domínios liberados e preparar o uso offline.

## Notas (2026-12-11, #50): modo de gravação

A fase 3 precisa gravar sequências de pessoas fora da base (ADR-0010). Para isso, o app ganha um **modo de gravação** (#51) que é uma exceção controlada à regra "nenhum ponto é salvo":

- **Tela separada,** fora do fluxo de conversa. Ela não aparece na navegação principal e só é aberta pelo responsável pela gravação.
- **Termo antes:** a câmera só liga depois de confirmar que o [termo de consentimento](../gravacao/termo-de-consentimento.md) foi assinado.
- **Só pontos, nunca vídeo:** são salvos os mesmos pontos que o reconhecimento já usa (mãos, lateralidade e pose), com o tempo de cada quadro.
- **Só por download local:** o arquivo sai pelo botão de baixar do navegador. Nada vai para a rede, e a CSP continua igual.

O fluxo de conversa segue sem salvar nada. Protocolo completo em [`docs/gravacao/protocolo.md`](../gravacao/protocolo.md).

## Notas (2026-12-11, #68)

A frase natural ([ADR-0014](0014-frase-natural-com-modelo-de-linguagem.md)) acrescenta um destino em `connect-src`: o backend do TraduzLibra, só quando o build recebe `VITE_FRASE_API_URL` (HTTPS obrigatório). Ele recebe apenas os ids dos sinais reconhecidos; vídeo e pontos do corpo continuam sem ter para onde ir. A tela "Sobre" mostra o item "Sinais enviados para formar a frase" só nesse caso.

## Notas (2026-12-12, #78): ensinar sinais

O [ADR-0015](0015-ensinar-sinais-no-app.md) abre a primeira exceção à regra "nenhum ponto do corpo vai para a rede". Ela vale só para a página de ensinar (`ensinar.html`):

- **Quem:** só pessoas convidadas, com login e [termo](../gravacao/termo-ensinar-sinais.md) aceito.
- **O quê:** só pontos das mãos e 7 pontos do corpo, enviados por um toque da pessoa. Vídeo continua sem ser gravado nem enviado.
- **Para onde:** o Supabase do projeto, liberado em `connect-src` **só na CSP dessa página**.

**A página da conversa não muda:** a CSP dela não libera o Supabase, e os pontos da câmera continuam sem ter para onde ir. O modo `#gravar` também segue igual, só com download local.

A tela "Sobre" mostra o item "Movimentos, só de quem ensina sinais" quando o build recebe `VITE_SUPABASE_URL`, isto é, quando a página de ensinar existir (#80).
