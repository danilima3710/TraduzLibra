# Protocolo para ensinar palavras novas

Como recolher, pela tela "Ensinar sinais" ([ADR-0015](../adr/0015-ensinar-sinais-no-app.md)), gravações que sirvam para treinar. O conjunto de teste da fase 3 tem [outro protocolo](protocolo.md), e **quem grava para ele não grava para o treino** (ADR-0010).

## Antes de abrir uma palavra

1. **Escolher com quem sabe Libras** (#14). Essa pessoa confirma qual é o sinal e como descrevê-lo.
2. **Conferir a variação regional.** Se a palavra tem sinais diferentes, cada um vira uma **variante**, com descrição e contagem próprias.
3. **Conferir se o app consegue ver a diferença.** O modelo só recebe mãos, braços e nariz. Se o que distingue dois sinais é a expressão do rosto, não abra os dois: o modelo não tem como separá-los (R11).
4. **Começar com poucas.** De 5 a 10 palavras por vez, para completar o mínimo de cada uma.

### Sugestão para o primeiro lote

Saudações e perguntas básicas, como pede o R10: **oi, obrigado, por favor, nome, água, ajuda, onde, quanto**. É só um ponto de partida; a lista final depende da revisão. "Onde" e "quanto" merecem atenção, porque em perguntas a expressão do rosto faz parte do sinal.

## Quem grava

- Foi convidado, tem 18 anos ou mais e aceitou o [termo](termo-ensinar-sinais.md).
- Conhece o sinal. A pessoa faz do jeito dela; não é para imitar um vídeo.
- Por palavra, **no mínimo 5 pessoas**, ao menos uma fluente em Libras.

## O que cada pessoa grava

| Parte | Quantidade | Por quê |
| --- | --- | --- |
| Cada palavra nova | 5 vezes | É o que o modelo vai aprender |
| 5 dos 20 sinais atuais | 3 vezes cada | Sem isso, o modelo poderia aprender a câmera da pessoa em vez do sinal |
| Gestos comuns (coçar o rosto, ajeitar o cabelo, acenar) | 5 trechos | Ensinam o que **não** é sinal |
| Repouso | 2 trechos de ~10 s | Idem |

O app varia os 5 sinais atuais entre as pessoas, para cobrir os 20.

## Como gravar

- **Enquadramento:** da cintura para cima, com cabeça e cotovelos aparecendo, a cerca de 1,5 m da câmera.
- **Luz** de frente ou de lado, nunca atrás da pessoa.
- **Cada gravação** começa e termina com as mãos em repouso.
- **Variar:** não faça as 5 repetições de uma palavra em seguida. Se puder, grave em dois dias ou em dois aparelhos.
- **Conferir no boneco.** Se a mão some ou treme muito, refaça.

## Revisão

Feita por quem sabe Libras, e nunca por quem gravou.

| Situação | O que fazer |
| --- | --- |
| Sinal certo e boneco legível | Aprovar |
| Outro sinal, ou sinal incompleto | Recusar: "sinal diferente" |
| Sinal certo de outra variante | Recusar: "outra variante", e avisar o administrador para criá-la |
| Mão sumida ou tremida em boa parte | Recusar: "captura ruim" |
| Não dá para ter certeza pelo boneco | Recusar: "não deu para conferir" |

## Antes de treinar

1. Exportar do Supabase, o que também apaga a cópia local do que foi retirado.
2. Conferir o mínimo: 5 pessoas com 5 gravações aprovadas por palavra.
3. Treinar e avaliar deixando uma pessoa de fora (ADR-0010).
4. Publicar só se os 20 sinais atuais e a rejeição não piorarem.

**Exportar também depois de cada rodada de gravação:** o plano grátis do Supabase não faz backup.
