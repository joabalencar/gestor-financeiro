# Gestor Financeiro Pessoal

Painel de finanças pessoais e familiares em reais. A interface adapta-se ao celular e ao computador.

## Conta corrente e Meu Porquinho

1. Depois de atualizar a versão web, abra **Início → Conferir saldos**. Use **Revisar importações antigas** se houver aplicações, resgates ou devoluções reconhecidos em categorias antigas. Selecione somente os registros a corrigir. A confirmação muda a categoria sem recriar o lançamento. Outras classificações podem ser editadas em Lançamentos.
2. O PDF do Inter calcula a abertura da conta a partir do saldo após a primeira movimentação e do valor dessa operação. A prévia informa se o valor será registrado ao confirmar. Se você já importou o PDF e faltou a abertura, selecione o mesmo arquivo e use **Atualizar apenas saldo inicial**. Não apague lançamentos. Um saldo já informado ou coberto pelo histórico não é somado novamente. Divergências com histórico anterior exigem conferência. Se importar um período mais antigo, o Gestor só substitui a abertura automática posterior quando o histórico até aquela data confere. Aberturas manuais são preservadas. O cálculo usa o saldo da conta compartilhada da família, sem separar bancos. Para CSV, OFX e saldo anterior do Porquinho, use **Conferir saldos** se necessário.
3. No perfil, escolha **Importar extrato do banco**. O PDF textual sem senha do Inter é lido no aparelho e as linhas extraídas vão para o servidor do Gestor. O leitor confere os saldos por operação e por dia no modelo testado. PDFs digitalizados ou com outro layout podem exigir OFX ou CSV. O saldo impresso na prévia corresponde ao arquivo completo, mesmo se você desmarcar linhas.
4. Confira a seleção. Para movimentos de mesmo valor e direção, com até sete dias de diferença, pode haver sugestões de conciliação. Ao confirmar um vínculo, o Gestor mantém a descrição e a categoria já cadastradas, usa a data bancária e marca a parcela como paga. As demais parcelas ficam intactas. Confira transferências Pix, descrições ambíguas e possíveis duplicidades ao alternar formatos. A sugestão por histórico usa categorias consistentes de descrições equivalentes.
5. **Disponível** soma a conta registrada e o Porquinho até o fim do período escolhido. **Livre após contas** desconta despesas pendentes até esse período. A previsão também soma as entradas esperadas no período. Aplicações e resgates aparecem em azul e não alteram o total. Estornos reduzem a despesa líquida no período do crédito. O orçamento por categoria exibe gastos brutos sem atribuir estornos a lojas por suposição.
6. Para atualizar rendimentos, confira as aplicações e os resgates, depois informe o valor líquido do banco em **Conferir saldos**. Confirme como rendimento apenas a diferença positiva identificada como juros. Use a correção de saldo para outras diferenças confirmadas. Os valores dependem dos registros da família e não há consulta automática ao banco.
7. A reserva manual anterior continua separada do dinheiro de uso mensal. Se usava essa reserva para acompanhar o mesmo Porquinho, revise o histórico antes de duplicar qualquer movimentação.

## Atualizar a instalação existente

1. Na versão antiga, baixe o backup JSON. Se usar Postgres, faça também uma cópia do banco antes da atualização. A versão anterior exportava no máximo os 4.000 registros mais recentes.
2. Descompacte o projeto. Mantenha o banco e a configuração da instalação existente. Para dados locais, preserve a pasta oculta `.pglite` e os arquivos de ambiente. O ZIP contém o código, sem dados de uso.
3. Na Vercel, publique o conteúdo de `gestor-financeiro` no mesmo projeto, mantendo o domínio e as variáveis de banco. O comando de build é `npm run build`. Ele compila e executa `scripts/migrate.mjs` se `DATABASE_URL` estiver configurada. Quando existir, `DATABASE_URL_UNPOOLED` é usada para as migrações. A nova migração `006_reserve.sql` cria a tabela de movimentações e amplia as colunas monetárias. Os lançamentos e usuários existentes são preservados.
4. Abra o app. Se os lançamentos já aparecem, não é necessário restaurar o backup. A restauração substitui a planilha.
5. Se você possui outra reserva, abra **Início → Movimentar → Saldo inicial** e confirme quanto já estava guardado. A reserva começa em zero porque o acumulado antigo era uma projeção. Se houver meses anteriores positivos, é possível preencher o campo com a soma dos resultados positivos realizados, sem exemplos nem pendências. Confira esse valor antes de confirmar.

O APK fornecido com o projeto foi mantido. Ele abre o endereço da Vercel configurado na versão original. Para o mesmo APK exibir a atualização, a nova versão web deve estar publicada nesse endereço. O ZIP não contém um projeto Android para recompilar o APK.

## Uso

- **Início** mostra a reserva até o fim do período selecionado, os valores pagos e recebidos, o saldo realizado e a previsão com pendências. O ícone de olho oculta os valores do painel.
- **Movimentar** permite guardar parte do saldo realizado ou usar a reserva. Um depósito diminui o saldo acumulado em conta e aumenta a reserva. Um resgate faz o inverso. Essas transferências internas não contam como receita, despesa ou consumo do orçamento. Acesse o histórico para desfazer uma movimentação. O servidor bloqueia operações que deixariam o saldo da reserva negativo, inclusive em datas posteriores.
- **Novo lançamento** ou o botão central **+** no celular cadastra receitas e despesas. A recorrência vai de 2 a 12 meses, incluindo o primeiro. As cópias futuras começam pendentes. A previsão pode ficar negativa sem consumir a reserva. Marcar uma conta como paga altera o resultado realizado do mês. Para cobri-la com dinheiro guardado, use **Movimentar → Usar reserva**.
- **Extrato** no celular e **Lançamentos** no computador dão acesso à pesquisa, aos filtros, à ordenação por data ou valor e aos totais filtrados. Toque no status para alterná-lo ou abra a linha para editar e excluir.
- **Evolução** mostra o fluxo diário e o histórico mensal. As opções de acúmulo automático, meses positivos, saldo líquido contínuo e seleção de status continuam disponíveis para o relatório de receitas e despesas. Essas regras não movimentam a reserva. Toque no nome do mês para abri-lo.
- **Orçamento** permite definir o teto mensal de cada categoria e comparar valores pagos e pendentes. Use zero para remover o teto. Em Todos os períodos, o teto mensal é multiplicado pela quantidade de meses do histórico. A aba **Por categoria** mostra a composição das despesas.
- **Período** permite avançar e voltar pelas setas. Toque no nome do mês para escolher mês, ano ou todos os períodos.

## Dados e família

Toque no perfil, no canto superior direito, para acessar o código da família, a atualização dos dados, a saída da conta e as ferramentas de importação e exportação. Cada membro usa o mesmo código e o próprio nome e senha. Os dados são compartilhados.

- A importação bancária lê PDF do Inter, OFX e CSV, sugere categorias e permite revisar os movimentos. Na aba **API**, gere uma chave para `POST /api/bank/ingest`. Envie a chave como Bearer. O sinal indica a direção bancária. O Gestor reconhece aplicações, resgates do Porquinho e estornos pela descrição. Envie um identificador estável em `id`.
- O CSV exporta os lançamentos do período ou o resultado dos filtros na tela de lançamentos. Para conservar as movimentações da reserva, baixe o backup completo em JSON.
- O JSON da versão 2 inclui lançamentos, identificadores de deduplicação bancária, limites, configurações e reserva. Backups antigos são aceitos e não incluem reserva nem identificadores bancários. A importação substitui os dados da planilha, preservando usuários e credenciais.
- É possível remover apenas os exemplos, restaurar a demonstração de outubro a dezembro de 2026 ou zerar toda a planilha. As duas últimas ações substituem ou apagam também a reserva.

## Execução local

Use Node.js com npm. Na pasta que contém `package.json`, instale as dependências e execute o servidor de desenvolvimento.

```bash
npm ci
npm run dev
```

Sem `DATABASE_URL`, a execução local usa PGlite em `.pglite`. Com Postgres externo, configure as variáveis e execute `node scripts/migrate.mjs` antes do primeiro acesso em desenvolvimento. Para produção, use o comando abaixo e inicie o processo após a compilação.

```bash
npm run build
npm start
```


## Verificação

Com Node 24 e as dependências instaladas, execute `node scripts/check-statement.mjs` e `node scripts/check-pocket.mjs`. O segundo teste usa um banco temporário em memória e aceita o caminho de um PDF textual do Inter como argumento opcional. Os comandos npm de desenvolvimento e compilação preparam o leitor PDF.js. A produção usa Webpack e fontes locais.

Para verificar a abertura, execute `node scripts/check-opening.mjs`. O teste cobre reimportação, correção sem novos movimentos, abertura manual, backup, concorrência e períodos sobrepostos nas duas ordens.

## Inter via Pluggy Passport

No perfil do titular, abra **Importar extrato do banco → Inter · Pluggy**. Use **Copiar configuração da Vercel** e cole o modelo no editor de variáveis da Vercel, no ambiente Production. A cópia contém o identificador do membro e uma chave aleatória para o agendamento. Mantenha esses dados em sigilo. Configure as cinco variáveis somente no servidor.

- PLUGGY_MEMBER_ID identifica o titular pelo perfil do Gestor. Não use o código da família.
- CRON_SECRET é a chave gerada para autenticar a Vercel. Use pelo menos 24 caracteres aleatórios.
- PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET vêm do acesso pessoal via API do Passport.
- PLUGGY_ITEM_ID identifica a conexão Inter marcada como disponível na API.

Salve e publique novamente. Entre no mesmo perfil, escolha a data de início e ative. A consulta diária continua na janela das 8h de Brasília. Com a conexão ativa, a tela do titular também verifica o Passport ao abrir, ao voltar ao app e durante o uso, com intervalo de pelo menos cinco minutos entre verificações automáticas. Se o Passport informar a mesma atualização, uma verificação pode dispensar a leitura completa do extrato. Esse fluxo funciona sem cadastrar webhook e sem instalar outro aplicativo. Se a autorização expirar, confira o Passport.

**Atualizar** no Início e **Sincronizar agora** na aba Inter buscam o extrato que o Passport já recebeu. O servidor tenta ainda a [consulta direta do saldo](https://docs.pluggy.ai/pt/docs/products/real-time-balance) com a credencial pessoal já configurada. A consulta só é aproveitada quando há uma resposta válida em reais com horário recente do banco. A hora do Inter, a atualização do Passport e a leitura do extrato pelo app são distintas. O saldo pode chegar antes do Pix correspondente. A diferença não cria receita, despesa nem ajuste na planilha.

Para preservar a cota compartilhada, o Gestor permite até seis tentativas diretas por dia, pelo horário de Brasília. Aguarda pelo menos seis horas entre tentativas automáticas, dois minutos entre consultas manuais bem-sucedidas e quinze minutos após uma falha temporária. Se o banco atingir o limite, aguarda 24 horas. Se a conexão recusar a consulta direta, as tentativas automáticas param e uma nova tentativa manual só é feita após 24 horas. O Passport continua disponível. A migração 009 adiciona apenas campos privados de acompanhamento à integração existente. As chaves permanecem no servidor.

A primeira consulta lê os lançamentos efetivados a partir da data selecionada. As próximas incluem os últimos 14 dias anteriores ao último sucesso. O saldo atual da conta corrente informado pela Pluggy aparece no Início e na aba do Inter, separado do Porquinho, e não sobrescreve o saldo calculado pela planilha. Use o PDF anterior para conferir a abertura. Correções e exclusões retroativas no banco exigem revisão manual. Uma única conta corrente Inter em reais é aceita.

O modo privado é o padrão. Apenas o perfil vinculado vê o extrato no painel, que mostra até 200 linhas. Os registros privados ficam no banco do projeto e fora do backup familiar. Para enviar novos lançamentos à planilha compartilhada, confirme antes que seu plano permite esse uso. Pausar interrompe novas consultas e permite alterar o modo. Registros privados já recebidos permanecem privados. A restauração ou limpeza da planilha pausa a integração e não remove o extrato pessoal. Para revogar o acesso, desmarque a conexão no Passport e remova as variáveis do projeto.

Quando o conector se identifica como incompatível com Open Finance, o Gestor lê os dados disponíveis no Passport sem gastar cota tentando consultar o banco diretamente. A aba Inter informa a razão, quando conhecida. O botão **Abrir Passport** leva à página oficial sem transmitir dados da conta no endereço. Se atualizar a conexão Inter lá e voltar ao Gestor na mesma aba em até 30 minutos, o app consulta o Passport novamente, sem esperar o intervalo de cinco minutos. Se a atualização ainda estiver em andamento, o botão **Atualizar** permite conferir depois.

Teste com dados simulados e banco em memória pelo comando `node scripts/check-pluggy.mjs`.
