# Termo de consentimento: ensinar sinais pelo app

**Versão:** `ensinar-1` · **Data:** 2026-12-12

> Termo da tela "Ensinar sinais" ([ADR-0015](../adr/0015-ensinar-sinais-no-app.md)), aceito dentro do app antes de ligar a câmera. Para as sessões presenciais da fase 3, com arquivo baixado, vale o [outro termo](termo-de-consentimento.md). Este texto é um modelo de projeto pessoal e não substitui orientação jurídica.
>
> **Antes de convidar qualquer pessoa:** preencher o responsável e o contato (item 1) e, se a pessoa for surda, oferecer o termo em Libras, em vídeo ou com intérprete.

## Em poucas palavras

- Você faz sinais diante da câmera para o app aprender palavras novas.
- **Não guardamos vídeo nem foto,** só os movimentos, como um boneco de pontos.
- Os movimentos ficam num servidor em São Paulo e numa cópia no computador do responsável.
- Você pode parar e **apagar tudo quando quiser**, na própria tela.

## 1. Quem é o responsável

O **TraduzLibra** é um projeto aberto, pessoal e sem fins lucrativos, de um app que traduz entre a Libras e o português. O código está em https://github.com/danilima3710/TraduzLibra.

Responsável: `[preencher antes de convidar]` · Contato: `[preencher antes de convidar]`

## 2. O que você vai fazer

Escolher uma palavra da lista, fazer o sinal algumas vezes, conferir no boneco e enviar. Também pedimos alguns sinais que o app já conhece, gestos comuns e momentos de repouso, para comparação. Nada é enviado sem você tocar em "Enviar".

Para participar, é preciso ter **18 anos ou mais**.

## 3. O que é guardado

| Dado | Para quê | Quem vê |
| --- | --- | --- |
| **Movimentos:** 21 pontos de cada mão e 7 do corpo (nariz, ombros, cotovelos e pulsos), com o tempo de cada quadro | Ensinar e medir o app | Você, os revisores e o responsável |
| **Sobre a gravação:** palavra, data, celular ou computador, tamanho da imagem, resultado da revisão | Organizar e conferir | Você, os revisores e o responsável |
| **Seu código** (por exemplo, P03) | Identificar suas gravações sem usar seu nome | Você, os revisores e o responsável |
| **Sua conta:** e-mail, e o nome e a foto que o Google informar no login | Deixar entrar só quem foi convidado | Você e o responsável |
| **Suas escolhas neste termo,** com a versão e as datas | Provar e respeitar o que você autorizou | Você e o responsável |

**Não são guardados:** vídeo, foto, som, nem pontos dos olhos e da boca.

O jeito de se mover pode ajudar a identificar alguém. Por isso, tratamos os movimentos com o cuidado de dados sensíveis.

## 4. Para que servem

- **Treinar** novas versões do modelo que reconhece os sinais. O modelo é publicado com o código, como software aberto. Ele não contém as suas gravações nem a sua imagem.
- **Medir** se o app acerta, se você autorizar.
- **Publicar** os movimentos, sem nome, se você autorizar.

Eles não são vendidos nem usados para propaganda. Gravar **não ensina o app na hora**: uma pessoa revisa, e o modelo é treinado depois.

## 5. Onde ficam

- **No Supabase,** serviço de banco de dados de uma empresa estrangeira, em servidores em **São Paulo**. O acesso é só para contas convidadas.
- **No computador do responsável,** numa cópia usada para o treino, fora do repositório público. Essa cópia tem o seu código, nunca o seu nome ou e-mail.
- **O login é do Google,** que fica sabendo que você entrou nesta página.

Ficam guardados enquanto você não os apagar e o projeto estiver ativo. Se o projeto acabar, tudo é apagado.

Se houver um vazamento que possa afetar você, o responsável avisa pelo e-mail da sua conta.

## 6. Seus direitos

Participar é voluntário. Você pode, sem explicar o motivo:

- **parar** a qualquer momento;
- **ver e baixar** suas gravações;
- **apagar** uma gravação ou todas, na própria tela;
- **mudar suas escolhas** ou **retirar o consentimento**.

**O que acontece quando você apaga ou retira:**

1. No Supabase, as gravações são apagadas na hora.
2. Na cópia do responsável, são apagadas em até 30 dias, e sempre antes de um novo treino.
3. Um modelo já publicado não é refeito. As versões seguintes são treinadas sem elas.
4. O que você autorizou publicar, e já foi publicado, sai do projeto, mas não dá para recolher as cópias que outras pessoas baixaram.
5. Ao retirar o consentimento, sua conta também é apagada. Fica só o registro do seu código com as datas do aceite e da retirada.

Para qualquer dúvida ou pedido, fale com o responsável pelo contato do item 1.

## 7. Suas escolhas

- [ ] Tenho 18 anos ou mais. *(necessário)*
- [ ] Autorizo usar meus movimentos para **treinar** o modelo, que será publicado. *(necessário)*
- [ ] Autorizo usar meus movimentos para **medir** o app. *(opcional)*
- [ ] Autorizo **publicar** meus movimentos, sem nome, para outras pessoas reproduzirem os resultados. *(opcional)*

Nenhuma opção vem marcada.

## Regras para quem mantém o app

- O aceite guarda a **versão** (`ensinar-1`), as opções marcadas e a data.
- Mudou o que é guardado, para quê ou onde? A versão sobe, e cada pessoa precisa aceitar de novo antes de gravar. Corrigir a escrita não muda a versão.
- Sem um aceite válido da versão atual, a câmera não liga e o servidor recusa o envio.
