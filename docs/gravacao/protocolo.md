# Protocolo de gravação de sequências

> Para ensinar **palavras novas** pelo app, veja o [outro protocolo](protocolo-palavras-novas.md).

Fase 3 (#12): o conjunto de teste do app ([ADR-0010](../adr/0010-avaliacao-por-pessoa-nao-vista.md)), com pessoas fora da MINDS-Libras, sinalizando sequências sem pausa ([ADR-0007](../adr/0007-fluidez-janelas-e-rejeicao.md)). O que se grava são **só pontos do corpo**, nunca vídeo ([ADR-0011](../adr/0011-privacidade-no-aparelho.md)).

## Antes

1. **Termo:** a pessoa lê e assina o [termo de consentimento](termo-de-consentimento.md). Sem o termo, não há gravação. Anote o código (P01, P02…) e as opções marcadas.
2. **Quem pode participar:** pessoas que sabem os 20 sinais da MINDS-Libras e **não estão na base**. De preferência, pessoas fluentes em Libras; se não for o caso, anote no registro.
3. **Treino dos sinais:** mostre os 20 sinais (vídeos da MINDS-Libras ou alguém fluente). A pessoa sinaliza do jeito dela: o objetivo é o sinal real, não imitar o vídeo.

## Ambiente

- **Enquadramento:** da cintura para cima, com cotovelos e cabeça dentro do quadro, e a pessoa centralizada a cerca de 1,5 m da câmera.
- **Luz:** de frente ou de lado, nunca atrás da pessoa (janela). Fundo comum: não precisa ser liso, porque o app de verdade não tem fundo liso.
- **Aparelhos:** pelo menos uma sessão com **webcam de computador** e uma com **celular** (câmera frontal), por pessoa.
- **Roupa:** qualquer uma, mas anote se as mangas são escuras e compridas (o detector perde mais as mãos, veja `ml/reports/minds-libras-pontos.md`).

## Roteiro (cerca de 30 min por pessoa)

O modo de gravação do app (#51) fica em **`/TraduzLibra/#gravar`** (fora da navegação). Ele pede o código da pessoa, o aparelho e as opções do termo antes de ligar a câmera, sorteia o roteiro e mostra um item por vez: **Começar** e **Terminar** marcam cada tomada, e **Baixar arquivo** salva o `.json` no aparelho. Cada pessoa grava:

| Bloco | O que é | Quantidade |
| --- | --- | --- |
| A. Com pausa | 3 a 5 sinais, baixando as mãos entre um e outro | 10 sequências |
| B. Sem pausa | 3 a 5 sinais emendados, do jeito natural de conversar | 20 sequências |
| C. Fora do vocabulário | gestos que não são sinais: coçar o rosto, ajeitar o cabelo, acenar, mexer no celular | 5 trechos de ~5 s |
| D. Repouso | mãos paradas, falando ou olhando para o lado | 2 trechos de ~10 s |

- Um mesmo sinal **não se repete** dentro de uma sequência.
- Cada sequência começa e termina com as mãos em repouso. A pessoa toca em "começar" e "terminar" (ou o responsável faz isso por ela).
- Se errar, regrave a sequência. O app guarda as duas, marcando a anterior como descartada.

## Depois

1. **Revisão:** alguém fluente em Libras confere uma amostra das sequências (pelo menos 10 por pessoa), com o roteiro ao lado, olhando a pessoa sinalizar ao vivo ou a reprodução dos pontos. Anote as sequências em que o sinal feito não é o pedido.
2. **Arquivos:** o modo de gravação baixa um arquivo `.json` por sessão. Guarde em `ml/data/gravacoes/<código>/` (por exemplo, `ml/data/gravacoes/P03/2027-01-15-webcam.json`). A pasta `ml/data/` fica fora do git.
3. **Registro:** em `ml/data/gravacoes/registro.csv` (também fora do git), uma linha por sessão, com:
   - código, data, aparelho;
   - opções do termo (medir, treinar, publicar);
   - fluência em Libras, observações (luz, roupa) e resultado da revisão.
4. **Termo assinado e nomes:** ficam separados dos pontos, fora do computador do projeto se possível, por exemplo numa pasta física ou num armazenamento pessoal.

## Retirada

Se uma pessoa pedir para sair:

1. apague a pasta dela em `ml/data/gravacoes/`;
2. tire a linha dela do registro;
3. anote a data do pedido.

Uma versão do modelo já publicada não é refeita. As seguintes são treinadas sem esses dados (o `model.json` traz o commit e o relatório de cada versão).

## Uso dos dados

| Opção marcada no termo | Pode entrar em |
| --- | --- |
| Medir | relatórios de avaliação (números agregados) |
| Treinar | treino de novas versões do modelo publicado |
| Publicar | um conjunto aberto de pontos, sem nome (só depois de rever as licenças e o ADR-0009) |

**Por padrão:** só medir. Gravações próprias nunca entram no treino de uma rodada de avaliação em que a mesma pessoa é testada (ADR-0010).
