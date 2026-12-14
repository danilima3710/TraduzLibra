# ADR-0015 — Ensinar sinais no app: login por convite e gravação de movimentos

- **Status:** Aceito (2026-12-12)
- **Data:** 2026-12-12
- **Requisitos:** R10 · R3, R7 · Épico [#13](https://github.com/danilima3710/TraduzLibra/issues/13)
- **Relacionados:** [ADR-0009](0009-dados-e-licencas.md) (gravações próprias), [ADR-0010](0010-avaliacao-por-pessoa-nao-vista.md) (avaliação), [ADR-0011](0011-privacidade-no-aparelho.md) (o que sai do aparelho), [ADR-0013](0013-escalar-o-vocabulario.md) (etapa A)

## Contexto

O app reconhece 20 sinais, escolhidos por existirem na MINDS-Libras e não por serem úteis numa conversa. O R10 pede vocabulário do dia a dia, e isso depende de gravar pessoas.

O modo de gravação atual (#51, `#gravar`) não serve para isso: segue um roteiro fixo com os 20 sinais, não tem login e o arquivo só sai por download, o que obriga o responsável a estar junto ou a receber arquivos por mensagem.

A proposta é uma tela em que **pessoas autorizadas** escolhem uma palavra, fazem o sinal e enviam. O que pesa na decisão:

- **Privacidade.** Hoje nenhum ponto do corpo vai para a rede, e o termo promete que os arquivos ficam no computador do responsável. Enviar gravações muda as duas coisas.
- **Qualidade.** Um sinal gravado errado, ou por uma pessoa só, piora o modelo.
- **Autorização de verdade.** O código do site é público. Esconder um botão não impede ninguém de enviar dados.
- **Custo zero** e pouco tempo por semana.

## Decisão

### 1. Guardar movimentos, não vídeo

São enviados só os **pontos** que o treino usa: 21 por mão, a lateralidade e 7 pontos da pose (nariz, ombros, cotovelos e pulsos), com o tempo de cada quadro. Nenhuma imagem é gravada nem enviada.

- Os outros pontos da pose, como olhos, boca e quadril, são descartados **no aparelho**, porque o modelo não os usa.
- Quem grava e quem revisa vê um **boneco animado** feito dos pontos. É exatamente o que o treino vai ver: se o boneco não mostra o sinal direito, a gravação não serve.
- **O que se perde:** não dá para extrair os pontos de novo com um detector melhor, nem conferir a expressão facial, que faz parte de muitos sinais. Quando o R11 entrar, será preciso gravar de novo.

### 2. Supabase para login, banco e arquivos, com o app falando direto com ele

| Opção | Prós | Contras |
| --- | --- | --- |
| **A. Supabase direto do app** (escolhida) | Login, Postgres e arquivos num serviço só; permissões no banco; não passa pelo backend que hiberna | Regras de acesso em SQL; projeto grátis pausa sem uso |
| **B. Spring Boot + Supabase** | Mais Java no portfólio; regras em código Java | Mais código; até 1 min para acordar; a chave que ignora as regras do banco ficaria no Render |
| **C. Spring Boot + Postgres do Render** | Um provedor só | O Postgres grátis do Render expira em 30 dias; login por conta própria |
| **D. Arquivos por download, como hoje** | Nada muda na privacidade | Não escala para quem grava de casa |

**Limites do plano grátis**, conferidos em 2026-12-12 ([preços](https://supabase.com/pricing), [pausa](https://supabase.com/docs/guides/platform/free-project-pausing), [regiões](https://supabase.com/docs/guides/platform/regions)):

- 500 MB de banco, 1 GB de arquivos, 5 GB de tráfego por mês. Uma tomada de 3 s ocupa cerca de 50 KB comprimida (estimativa com dados sintéticos e os 33 pontos da pose), então 50 palavras × 25 tomadas dão uns 60 MB.
- **Pausa depois de cerca de 7 dias com pouco uso.** Os dados ficam e o projeto pode ser religado no painel por até 1 ano. A tela mostra "fora do ar, avise o responsável"; não vamos criar pedidos falsos para evitar a pausa.
- **Sem backup automático.** A exportação para o `ml/` serve de cópia e deve ser feita depois de cada sessão de gravação.

O projeto fica na região **São Paulo** (`sa-east-1`).

### 3. Login com Google, só para convidados

- O administrador cadastra o e-mail e o papel. Um gancho do Supabase ([*before user created*](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook), disponível no plano grátis) recusa a criação de contas sem convite.
- Mesmo que uma conta seja criada, **sem papel no banco ela não lê nem grava nada**.
- **Link por e-mail fica para depois.** O servidor de e-mail incluído só entrega a membros da equipe do projeto e a 2 mensagens por hora ([documentação](https://supabase.com/docs/guides/auth/auth-smtp)); seria preciso um serviço de e-mail à parte. Entra se alguém convidado não tiver conta Google.

| Papel | Pode |
| --- | --- |
| **Gravador** | Gravar palavras abertas; ver, baixar e apagar as próprias gravações |
| **Revisor** (sabe Libras) | O mesmo, mais ver as gravações dos outros pelo código e aprovar ou recusar |
| **Administrador** | O mesmo, mais convidar, criar e fechar palavras, e exportar |

- As permissões ficam no Postgres (*Row Level Security*), em todas as tabelas e no armazenamento. Cada regra tem teste, inclusive os casos que devem ser negados.
- Ninguém aprova a própria gravação.
- O app só leva a chave pública do Supabase. A chave que ignora as regras nunca vai para o site nem para o repositório; só a exportação a usa, no computador do administrador.

### 4. Página separada, com CSP própria

A tela fica em **`/TraduzLibra/ensinar.html`**, outra página do mesmo build, e não numa guia do app.

- **A CSP da conversa não muda.** Só a página de ensinar libera o endereço do Supabase em `connect-src`. Para quem conversa, continua verificável que os pontos da câmera não têm para onde ir.
- A página de ensinar **não carrega o VLibras** nem outro script de terceiros além do que o MediaPipe exige.
- A sessão fica em `sessionStorage`, não em `localStorage`: todas as páginas do site têm a mesma origem, e o script do VLibras, na página da conversa, conseguiria ler um `localStorage` comum. Fechar a aba encerra a sessão naquele aparelho.

### 5. Fluxo

1. **Entrar** com Google. Na primeira vez, ler e aceitar o termo. A câmera só liga depois disso.
2. **Escolher a palavra** numa lista criada pelo administrador. Cada uma traz uma descrição do sinal, porque a Libras tem **variação regional**: dois sinais diferentes para a mesma palavra viram duas variantes, não exemplos misturados.
3. **Gravar** com contagem regressiva, começando e terminando com as mãos em repouso.
4. **Conferir** no boneco e enviar, ou refazer. Nada é enviado sem esse toque.
5. **Revisar:** um revisor aprova ou recusa com o motivo.
6. **Exportar e treinar** no computador, com `ml/`. Só tomadas aprovadas e com consentimento válido entram.
7. **Publicar** uma nova versão do modelo pelo contrato do ADR-0008, se ela passar na avaliação.

**Gravar não ensina o app na hora.** A tela diz isso, para ninguém esperar que a palavra funcione logo depois de enviar.

### 6. Dados

| Tabela | Conteúdo |
| --- | --- |
| `convites` | e-mail, papel |
| `pessoas` | conta, papel, código (P01, P02…) |
| `consentimentos` | pessoa, versão do termo, opções marcadas, data do aceite e da retirada |
| `palavras` | id, português, variante, descrição, aberta ou fechada |
| `tomadas` | palavra, código da pessoa, aparelho, situação (pendente, aprovada, recusada), motivo, arquivo |

Os pontos vão para um arquivo comprimido por tomada, num espaço privado. O formato é o `traduzlibra-gravacao` **v2**: uma palavra por tomada e a lista de pontos da pose incluídos. O `ml/` continua lendo o v1. A exportação leva o código da pessoa, nunca nome ou e-mail.

### 7. Quando uma palavra entra no modelo

- **Mínimo inicial:** 5 pessoas com 5 tomadas aprovadas cada, ao menos uma delas fluente em Libras. É um ponto de partida a calibrar; a MINDS-Libras tem 12 pessoas.
- **Todo gravador também grava alguns dos 20 sinais atuais, gestos comuns e repouso.** Sem isso, as palavras novas viriam só de pessoas e câmeras novas, e o modelo poderia aprender a reconhecer a *câmera* em vez do sinal.
- **Avaliação por pessoa não vista** (ADR-0010), com resultado por palavra. A nova versão não pode piorar os 20 sinais atuais nem a rejeição.
- Quem grava para o conjunto de teste do app (#54) não grava para o treino.

### 8. Consentimento e retirada

Movimentos ligados a uma conta são dados pessoais, e podem identificar alguém pelo jeito de se mover. O projeto os trata com o cuidado de **dados sensíveis** (LGPD). Isto não é parecer jurídico.

- **Novo termo** para esta tela, com versão, que troca "os arquivos ficam no computador do responsável" por onde ficam de fato: Supabase, em São Paulo, com cópia no computador do responsável. Também diz que o provedor é uma empresa estrangeira.
- **Opções separadas:** treinar (necessária para participar), medir e publicar os pontos. Só para maiores de 18 anos.
- O termo precisa ter **versão em Libras** (vídeo ou intérprete) antes de convidar pessoas surdas. O português escrito pode não ser a primeira língua delas.
- **Apagar na própria tela:** uma tomada ou tudo. A retirada apaga na hora os arquivos do Supabase; a cópia local é apagada na exportação seguinte, que é obrigatória antes de cada treino. Um modelo já publicado não é refeito, e as versões seguintes saem sem esses dados.

## Alternativas consideradas

- **Guardar o vídeo:** permitiria extrair pontos de novo e facilitaria a revisão, mas expõe o rosto e a casa da pessoa, ocupa muito mais e torna um vazamento bem mais grave.
- **Aprender na hora, comparando com as gravações:** é a busca por vetores da etapa B do ADR-0013. Depende de um modelo que ainda não existe. As gravações desta tela vão servir para ela também.
- **Enviar sem login, com revisão depois:** abre o armazenamento a qualquer um e impede ligar a gravação ao consentimento.
- **Login com GitHub:** quem sabe Libras dificilmente tem conta lá.

## Consequências

- (+) Pessoas de qualquer lugar podem contribuir, com consentimento registrado e revisão antes do treino.
- (+) Quem só conversa não percebe mudança: sem login, sem gravação e com a mesma CSP.
- (+) As mesmas gravações servem às etapas A e B do ADR-0013.
- (−) O projeto passa a guardar dados pessoais num servidor, com deveres de segurança, retirada e resposta a incidentes.
- (−) Mais um provedor, que pausa sem uso e não faz backup no plano grátis.
- (−) O login exige conta Google no começo.
- (−) Continua dependendo de pessoas: sem quem saiba Libras para descrever as variantes e revisar (#14), a tela recolhe dados que não podem ser usados.
- (−) O treino continua manual, no computador do administrador.

## Plano de implementação (issues no épico #13)

1. **Termo e privacidade:** termo novo, notas nos ADR-0009 e 0011, protocolo e tela "Sobre".
2. **Banco:** projeto no Supabase, tabelas, regras de acesso e testes das regras, com as migrações em `supabase/`.
3. **Login:** página `ensinar.html` com CSP própria, Google, convites, papéis e aceite do termo.
4. **Gravar:** lista de palavras, captura, boneco, envio, "minhas gravações" e apagar.
5. **Revisar e administrar:** fila de revisão, convites e palavras.
6. **`ml/`:** exportação, formato v2, retirada, treino com as palavras novas e relatório.

As etapas 1 a 5 podem ser testadas só com o dono do projeto. **Ninguém mais é convidado antes de o termo novo estar pronto.**

## Notas de implementação (2026-12-12, #79)

- **Os pontos ficam no banco, não no armazenamento de arquivos.** O Supabase não permite apagar arquivos por SQL, então uma retirada interrompida no meio deixaria gravações sem dono. No banco, apagar a gravação ou retirar o consentimento é uma transação só. O limite passa a ser o de 500 MB do banco, cerca de 10 mil tomadas de 50 KB.
- **Códigos a partir de P101.** P01 a P99 ficam para as sessões presenciais. Sem essa separação, duas pessoas com o mesmo código se misturariam na avaliação por pessoa.
- **Conta desativada** pelo administrador não grava nem revisa, mas ainda pode ver, apagar e retirar o que é seu.
- **Limite de 1.000 gravações por pessoa** e 1 MB por gravação, para uma conta só não encher o banco.

## Notas de implementação (2026-12-12, #81)

- **Formato v2** descrito em `web/src/teaching/takeFile.ts`: uma palavra por arquivo, 7 pontos da pose e a lista deles. O código da pessoa não vai dentro do arquivo; fica no banco.
- **Tempo fixo, sem botão de terminar.** A pessoa está a 1,5 m da tela, e andar até ela entraria na gravação. São 5 s de contagem, 4 s para um sinal (ajustável de 3 a 8), 5 s para um gesto e 10 s de repouso.
- **O app escolhe a ordem** (`plan.ts`): pede o que está mais longe da meta e não repete a última palavra enquanto houver outra. Os 5 sinais atuais saem do código da pessoa, e 4 códigos seguidos cobrem os 20.
- **O administrador pode digitar a palavra** na própria tela de gravação. Se ela já existe, usa a que existe; se não, é criada só no primeiro envio, já aberta para todos, para um erro de digitação não virar palavra. Ela continua na tela até completar as 5 repetições, sem intercalar. Variante, descrição e fechar palavras ficam para a #82.
- **Aviso de gravação ruim** antes de enviar: mãos ausentes, corpo fora do quadro ou menos de 10 quadros por segundo. É só um aviso; quem decide é a pessoa e, depois, o revisor.
- **Baixar, apagar e retirar** também valem para quem foi desativado ou não aceitou uma versão nova do termo.

## Notas de implementação (2026-12-14, #82)

- **Revisar** aparece para revisores e administradores. A fila traz as gravações pendentes dos outros, da mais antiga para a mais nova, com o código da pessoa, nunca o nome ou o e-mail. Os movimentos de cada uma só são baixados quando ela aparece. Recusar exige um dos quatro motivos do protocolo.
- **Administrar** aparece só para administradores: convites, pessoas (papel e acesso) e palavras (criar, abrir, fechar, variante e descrição). O e-mail aparece só aqui, pela função `listar_pessoas`.
- **O papel do convite só vale na primeira entrada.** Depois, quem muda o papel ou tira o acesso é a lista de pessoas. Remover o convite não tira o acesso de quem já entrou.
- **Só palavras novas sem gravações podem ser apagadas.** Os sinais atuais, os gestos e o repouso fazem parte do roteiro de todos; com gravações, o banco recusa e a saída é fechar a palavra.
- **Contagem por palavra:** pessoas com 5 gravações aprovadas, de 5 necessárias, mais aprovadas, pendentes e recusadas. É calculada na tela, lendo as gravações de mil em mil.
- **Aviso no convite** enquanto o termo não tiver o responsável e o contato preenchidos. O app do Google em modo de teste também exige que cada e-mail convidado seja adicionado como usuário de teste no Google Cloud.
