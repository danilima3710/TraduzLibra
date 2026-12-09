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
- **Sem analytics próprios** no P0. O widget VLibras traz PostHog com banner de consentimento próprio; a tela "Sobre" deve dizer isso.
- Câmera **desligada por padrão**; liga com um toque e mostra indicador visível enquanto ativa; desliga ao sair da tela.
- Tela **"Sobre / Privacidade"** (com ícones e texto curto) explica o que sai do aparelho:
  - **texto** enviado ao VLibras para sinalizar (ADR-0003);
  - **áudio**, quando o navegador usa servidor para reconhecer fala (ADR-0004).
- Logs de depuração do reconhecimento ficam só no console e trazem rótulos e tempos, nunca pontos ou imagens.

## Consequências

- (+) R7 é verificável por qualquer pessoa: aba de rede do navegador + revisão do código.
- (−) Sem telemetria, os erros reais de uso só aparecem nos testes guiados — aceitável para o P0.
- (−) A CSP precisa ser revisada a cada integração nova (VLibras, MediaPipe via CDN ou local, API do P1). Preferir servir MediaPipe e ONNX Runtime **do próprio site** para reduzir domínios liberados e preparar o uso offline.
