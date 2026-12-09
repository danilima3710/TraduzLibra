# TraduzLibra

App web que traduz **Libras → português** (câmera, reconhecimento no próprio aparelho) e **português → Libras** (texto ou fala sinalizados por avatar VLibras) na mesma conversa.

> Projeto de portfólio em desenvolvimento. Não substitui intérpretes.

- [PRD](PRD%20Tradutor%20de%20Libras.md): problema, objetivos, requisitos e métricas
- [ADRs](docs/adr/README.md): decisões de arquitetura

## Demonstração

https://danilima3710.github.io/TraduzLibra/ (publicada a cada merge na `main`)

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
