# TraduzLibra

App web que traduz **Libras → português** (câmera, reconhecimento no próprio aparelho) e **português → Libras** (texto ou fala sinalizados por avatar VLibras) na mesma conversa.

> Projeto de portfólio em desenvolvimento. Não substitui intérpretes.

- [PRD](PRD%20Tradutor%20de%20Libras.md): problema, objetivos, requisitos e métricas
- [ADRs](docs/adr/README.md): decisões de arquitetura

## Demonstração

https://danilima3710.github.io/TraduzLibra/ (publicada a cada merge na `main`)

O que fica e o que sai do aparelho está em [Sobre e privacidade](https://danilima3710.github.io/TraduzLibra/#sobre) e no [ADR-0011](docs/adr/0011-privacidade-no-aparelho.md). O site publicado tem uma Content-Security-Policy que só libera os domínios do VLibras e do MediaPipe ([`web/csp.ts`](web/csp.ts)).

Medição de desempenho da câmera (spike #2): https://danilima3710.github.io/TraduzLibra/spikes/mediapipe.html. Abra no celular, toque em **Iniciar**, deixe rodar cerca de 20 s com as mãos na frente da câmera e copie o resultado.

## Navegadores

| Navegador | Texto → avatar | Fala → texto | Câmera e mãos | Observação |
| --- | --- | --- | --- | --- |
| Chrome / Edge (desktop) | Sim | Sim | Sim (60 quadros/s na GPU) | O áudio da fala é reconhecido em servidores do Google |
| Chrome (Android) | A testar | A testar | A testar | Alvo do P0 ([ADR-0001](docs/adr/0001-app-web-sem-backend-no-p0.md)) |
| Safari (iOS) | A testar | A testar | Sim (27,5 quadros/s no iPhone) | Medido no spike #2 ([ADR-0005](docs/adr/0005-reconhecimento-por-pontos-do-corpo.md)) |
| Firefox | Sim | Não | A testar | Sem reconhecimento de fala: o ícone do microfone não aparece e o campo de texto continua funcionando |

O microfone e a câmera só funcionam em HTTPS ou em `localhost`. Ao ligar a câmera, o app baixa o detector de mãos (MediaPipe, cerca de 15 MB na primeira vez); a imagem não sai do aparelho.

## Rodar localmente

Requer Node.js 26 ou mais recente.

```bash
cd web
npm install
npm run dev      # servidor local em http://localhost:5173/TraduzLibra/
npm run lint     # oxlint
npm test         # vitest
npm run build    # gera web/dist
```

## Status

Fase 1 (português → Libras) em andamento. O progresso está no [board do projeto](https://github.com/users/danilima3710/projects/1).
