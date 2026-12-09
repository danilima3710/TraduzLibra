# ADR-0001 — App web estático, sem backend no P0

- **Status:** Aceito
- **Data:** 2026-12-08
- **Requisitos:** R6, R7 · Não objetivo "apps nativos"

## Contexto

O P0 precisa rodar no celular e no computador, ser demonstrável por quem avalia o portfólio em poucos minutos e manter o vídeo no aparelho. O projeto tem uma pessoa e cerca de 5 horas por semana: cada peça de infraestrutura a mais é tempo tirado do reconhecimento de sinais. Nenhum requisito P0 precisa de segredo guardado em servidor.

## Decisão

- Front-end em **React + TypeScript**, empacotado com **Vite**, servido como **site estático** (GitHub Pages; Vercel ou Netlify como alternativa se for preciso cabeçalho HTTP customizado — ver ADR-0011).
- **Nenhum backend no P0.** Toda inferência roda no navegador.
- **HTTPS obrigatório** — câmera e microfone só são liberados em contexto seguro.
- Navegadores-alvo do P0: **Chrome/Edge desktop e Chrome Android**. Safari iOS é "melhor esforço" e documentado como limitação.
- O backend **Spring Boot** entra só no P1 (R8), exclusivamente para chamar o modelo de linguagem sem expor a chave. Ele não recebe vídeo nem pontos do corpo.

## Alternativas consideradas

- **Backend desde o início (inferência no servidor):** facilitaria modelos maiores, mas quebra R7, cria custo de hospedagem e latência de rede.
- **App nativo / React Native:** fora do escopo pelo PRD; dificulta a demonstração para quem avalia.
- **Next.js:** SSR não traz ganho para um app que é essencialmente uma tela de câmera; Vite é mais simples.

## Consequências

- (+) Deploy gratuito, demonstração por link, zero custo operacional no P0.
- (+) R7 fica garantido pela própria arquitetura: não existe para onde mandar o vídeo.
- (−) O modelo precisa caber no navegador (tamanho e latência) — restringe ADR-0006.
- (−) Desempenho depende do aparelho; as métricas de atraso devem ser medidas em um celular e um notebook definidos (ADR-0010).
- Quando o P1 chegar, o front continua estático e passa a chamar uma API; nada do P0 precisa ser refeito.
