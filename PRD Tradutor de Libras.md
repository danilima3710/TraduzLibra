# PRD Tradutor de Libras

Dec 8, 2026 · @Daniel

## Problema

Pessoas surdas que usam Libras têm dificuldade de conversar com quem não conhece a língua, principalmente sem um intérprete por perto. A barreira existe nos dois sentidos, e texto escrito não resolve para quem não lê português com segurança.

Este é um projeto de portfólio, construído por uma pessoa com apoio de IA e publicado no GitHub. O produto é um app que traduz Libras para português e português para Libras em uma mesma conversa.

## Objetivos e não objetivos

O sucesso da primeira versão é uma conversa curta nos dois sentidos, com vocabulário limitado e sem pausas forçadas.

**Objetivos**

1. A pessoa ouvinte fala ou digita e a pessoa surda vê os sinais em um avatar.
2. A pessoa surda sinaliza diante da câmera e a ouvinte recebe texto e voz.
3. O reconhecimento acompanha sinais em sequência, sem botão a cada sinal.
4. O repositório mostra a arquitetura, as decisões e os resultados medidos, inclusive os limites.

**Não objetivos**

- **Tradução livre de qualquer assunto:** exige muito mais dados do que um projeto individual consegue reunir.
- **Substituir intérpretes:** não usar em consultas, audiências ou outras situações em que um erro causa dano.
- **Avatar próprio:** o VLibras já cobre o sentido português para Libras.
- **Apps nativos nas lojas:** a versão web roda no celular e no computador.
- **Variações regionais:** a primeira versão segue os sinais presentes na base de treino.

## Histórias de usuário

**Pessoa surda**

- Quero sinalizar naturalmente para a câmera, para que a outra pessoa me entenda.
- Quero ver em Libras o que a outra pessoa disse, para não depender de leitura.
- Quero usar o app por ícones e cores, para não precisar ler menus.
- Quero saber quando o app não entendeu um sinal, para repetir em vez de ser mal interpretado.

**Pessoa ouvinte**

- Quero falar ou digitar e ter a fala mostrada em Libras, para responder sem saber a língua.
- Quero ouvir e ler o que foi sinalizado, para acompanhar a conversa.

**Quem avalia o portfólio**

- Quero uma demonstração que rode no navegador e um README claro, para entender o projeto em poucos minutos.

## Requisitos e critérios de aceite

Os itens P0 formam a primeira versão publicável; P1 e P2 vêm depois.

| ID | Prioridade | Requisito | Critério de aceite |
| --- | --- | --- | --- |
| R1 | P0 | Texto em português para Libras | Dada uma frase digitada, quando a pessoa a envia, o avatar a sinaliza |
| R2 | P0 | Fala em português para Libras | Dado o microfone liberado, a fala vira texto editável e segue para o avatar |
| R3 | P0 | Reconhecer 20 sinais pela câmera | Sinais da base de treino aparecem como texto, inclusive feitos por quem não está na base |
| R4 | P0 | Fluidez | Três ou mais sinais seguidos são reconhecidos em ordem, sem botão nem pausa proposital |
| R5 | P0 | Rejeitar o que não conhece | Movimento ou sinal fora do vocabulário gera um aviso visual, não uma palavra chutada |
| R6 | P0 | Interface visual | As ações principais funcionam por ícones, sem depender de leitura |
| R7 | P0 | Privacidade | O vídeo é processado no aparelho e não é gravado nem enviado |
| R8 | P1 | Montar frases em português | Os sinais reconhecidos viram uma frase natural, sem acrescentar informação |
| R9 | P1 | Falar a tradução | A frase pode ser ouvida em voz sintetizada |
| R10 | P1 | Vocabulário do dia a dia | Saudações e perguntas básicas são gravadas, com consentimento, e revisadas por quem sabe Libras |
| R11 | P2 | Gramática e expressão facial | Perguntas e negações marcadas no rosto mudam a frase gerada |
| R12 | P2 | Uso sem internet | O reconhecimento funciona após o primeiro carregamento |

## Abordagem técnica

A IA própria fica só no reconhecimento de sinais; o caminho inverso usa ferramentas prontas.

&#91;embedded content: arquitetura proposta · dois sentidos\]

- **Front-end:** web com React e TypeScript.
- **Treino:** Python, com o modelo exportado para rodar no navegador (ONNX ou TensorFlow.js).
- **Fluidez:** o modelo analisa trechos sobrepostos do vídeo e tem uma classe "nenhum sinal" para as transições.
- **Backend:** dispensável no P0. Spring Boot entra no P1, para chamar o modelo de linguagem sem expor a chave.
- **VLibras:** o [código do widget](https://github.com/spbgovbr-vlibras/vlibras-web-browsers) é LGPL-3.0 e traduz conteúdo em português da página. O uso é gratuito e a tradução de cada fala pode ser disparada automaticamente.

**Dados de treino** (licenças conferidas em fontes secundárias; confirmar na página original antes de usar)

| Base | Conteúdo | Licença | Uso no projeto |
| --- | --- | --- | --- |
| [MINDS-Libras](https://zenodo.org/records/2667329) | 20 sinais isolados, [1.155 vídeos de 12 pessoas](https://arxiv.org/pdf/2510.24887) | [CC BY 4.0](https://github.com/juleshenry/marionet/issues/46) | Base do P0 |
| [LIBRAS-EQT-UECE](https://zenodo.org/records/21398895) | Sinais isolados e contínuos | [CC BY-NC 4.0, sem uso comercial](https://github.com/danyellallk/SINAL-LIBRAS) | Estudar para a fluidez |
| V-LIBRASIL | 1.364 termos, 3 pessoas | [Pesquisa e ensino, sem redistribuição](https://github.com/juleshenry/marionet/issues/46) | Não usar sem permissão |

## Métricas de sucesso

A métrica principal é o acerto com pessoas que o modelo nunca viu. As metas são propostas iniciais, a revisar após o primeiro treino.

| Métrica | Meta | Como medir |
| --- | --- | --- |
| Acerto em sinais isolados | 85% ou mais | Deixar uma pessoa de fora por rodada de treino |
| Acerto em sequências de 3 a 5 sinais | 70% ou mais dos sinais, na ordem | Vídeos gravados à parte, sem pausas |
| Atraso após o fim do sinal | Menos de 1,5 s | Cronometrar no celular e no notebook de teste |
| Conversa curta completa | 4 de 5 tentativas | Roteiro com uma pessoa que sabe Libras |
| Portfólio | Demonstração online, README, vídeo e decisões registradas | Revisão do repositório |

Como referência, um [estudo com a MINDS-Libras](https://arxiv.org/pdf/2510.24887) chegou a cerca de 94% em sinais isolados, em ambiente controlado. Com webcam comum, espere menos.

## Fases, riscos e definições

Começar pelo sentido português para Libras entrega algo demonstrável antes do trabalho pesado de IA.

1. **Português para Libras (cerca de 4 semanas):** texto, fala, disparo automático no avatar (R1, R2, R6).
2. **Sinais isolados (cerca de 10 semanas):** treino com a MINDS-Libras e câmera no navegador (R3, R5, R7).
3. **Fluidez (cerca de 12 semanas):** sequências sem pausas e medição com pessoas novas (R4).
4. **Conversa natural (cerca de 8 semanas):** frases, voz e vocabulário do dia a dia (R8 a R10).

Com 5 horas por semana, são cerca de 34 semanas (170 horas). É uma estimativa inicial, a revisar ao fim de cada fase.

**Riscos**

- **Vocabulário pouco útil:** os 20 sinais da base servem para provar a técnica, não para uma conversa cotidiana.
- **Fluidez abaixo da meta:** sinais emendados mudam de forma na transição. Gravar sequências próprias para treino.
- **Modelo de linguagem inventar sentido:** mostrar os sinais reconhecidos ao lado da frase.
- **Projeto sem validação real:** envolver quem sabe Libras na revisão e nos testes já na fase 2.

**Definições**

- **Avatar:** o VLibras pode disparar a tradução automaticamente. Montar essa integração na primeira semana.
- **Validação:** há quem saiba Libras para revisar os sinais e testar o app.
- **Dedicação:** cerca de 5 horas por semana.
