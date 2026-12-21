# Gestor Financeiro Pessoal

Painel de finanças pessoais e familiares em reais. A interface adapta-se ao celular e ao computador.

## Atualizar a instalação existente

1. Na versão antiga, baixe o backup JSON. Se usar Postgres, faça também uma cópia do banco antes da atualização. A versão anterior exportava no máximo os 4.000 registros mais recentes.
2. Descompacte o projeto. Mantenha o banco e a configuração da instalação existente. Para dados locais, preserve a pasta oculta `.pglite` e os arquivos de ambiente. O ZIP contém o código, sem dados de uso.
3. Na Vercel, publique o conteúdo de `gestor-financeiro` no mesmo projeto, mantendo o domínio e as variáveis de banco. O comando de build é `npm run build`. Ele compila e executa `scripts/migrate.mjs` se `DATABASE_URL` estiver configurada. Quando existir, `DATABASE_URL_UNPOOLED` é usada para as migrações. A nova migração `006_reserve.sql` cria a tabela de movimentações e amplia as colunas monetárias. Os lançamentos e usuários existentes são preservados.
4. Abra o app. Se os lançamentos já aparecem, não é necessário restaurar o backup. A restauração substitui a planilha.
5. Na primeira utilização, abra **Início → Movimentar → Saldo inicial** e confirme quanto já estava guardado. A reserva começa em zero porque o acumulado antigo era uma projeção. Se houver meses anteriores positivos, é possível preencher o campo com a soma dos resultados positivos realizados, sem exemplos nem pendências. Confira esse valor antes de confirmar.

O APK fornecido com o projeto foi mantido. Ele abre o endereço da Vercel configurado na versão original. Para o mesmo APK exibir a atualização, a nova versão web deve estar publicada nesse endereço. O ZIP não contém um projeto Android para recompilar o APK.

## Uso

- **Início** mostra a reserva até o fim do período selecionado, os valores pagos e recebidos, o saldo realizado e a previsão com pendências. O ícone de olho oculta os valores do painel.
- **Movimentar** permite guardar parte do saldo realizado ou usar a reserva. Um depósito diminui o saldo disponível do mês e aumenta a reserva. Um resgate faz o inverso. Essas transferências internas não contam como receita, despesa ou consumo do orçamento. Acesse o histórico para desfazer uma movimentação. O servidor bloqueia operações que deixariam o saldo da reserva negativo, inclusive em datas posteriores.
- **Novo lançamento** ou o botão central **+** no celular cadastra receitas e despesas. A recorrência vai de 2 a 12 meses, incluindo o primeiro. As cópias futuras começam pendentes. A previsão pode ficar negativa sem consumir a reserva. Marcar uma conta como paga altera o resultado realizado do mês. Para cobri-la com dinheiro guardado, use **Movimentar → Usar reserva**.
- **Extrato** no celular e **Lançamentos** no computador dão acesso à pesquisa, aos filtros, à ordenação por data ou valor e aos totais filtrados. Toque no status para alterná-lo ou abra a linha para editar e excluir.
- **Evolução** mostra o fluxo diário e o histórico mensal. As opções de acúmulo automático, meses positivos, saldo líquido contínuo e seleção de status continuam disponíveis para o relatório de receitas e despesas. Essas regras não movimentam a reserva. Toque no nome do mês para abri-lo.
- **Orçamento** permite definir o teto mensal de cada categoria e comparar valores pagos e pendentes. Use zero para remover o teto. Em Todos os períodos, o teto mensal é multiplicado pela quantidade de meses do histórico. A aba **Por categoria** mostra a composição das despesas.
- **Período** permite avançar e voltar pelas setas. Toque no nome do mês para escolher mês, ano ou todos os períodos.

## Dados e família

Toque no perfil, no canto superior direito, para acessar o código da família, a atualização dos dados, a saída da conta e as ferramentas de importação e exportação. Cada membro usa o mesmo código e o próprio nome e senha. Os dados são compartilhados.

- A importação bancária lê OFX e CSV, sugere categorias e permite revisar os movimentos. Na aba **API**, gere uma chave para `POST /api/bank/ingest`. Envie a chave como Bearer. Valores positivos são receitas e negativos são despesas. Envie um identificador estável em `id`.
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
