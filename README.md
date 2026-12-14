# Gestor Financeiro Pessoal

Planilha mensal de entradas e saídas, com saldo do mês e saldo positivo acumulado de um mês para o outro.

## Como usar

1. Escolha o mês no topo, ou **Todos os períodos** para ver a planilha inteira.
2. Lance uma receita ou despesa: descrição, valor em reais (`1.850,00`), data, categoria e status. **Repetir nos próximos meses** cria cópias futuras, que começam pendentes.
3. Os cartões mostram entradas, saídas, saldo do mês, o que veio dos meses anteriores e o **saldo positivo acumulado**.
4. **Ativar acúmulo automático entre meses** liga o transporte. A regra pode guardar só meses positivos (reserva) ou levar o saldo líquido, inclusive negativo. Dá para contar todos os lançamentos ou só os pagos.
5. À direita: evolução (barras do resultado e linha do acumulado), divisão por categoria e orçamento com teto mensal. Até 80% do teto está dentro do previsto, de 80% a 100% pede atenção, acima disso está excedido. Zero no teto remove a meta.
6. Na planilha, busque, filtre e ordene. Um clique no status alterna pago e pendente.
7. **Exportar** baixa a planilha do período (CSV, para o Excel) ou o backup completo (JSON). Em **Dados**, importe um backup, restaure o exemplo de outubro a dezembro de 2026 ou zere a planilha.
8. **Importar extrato do banco** lê OFX ou CSV (Nubank, Inter, Itaú, Banco do Brasil, Bradesco, Caixa e outros). A categoria é sugerida pela descrição e o que já entrou não é lançado de novo. A aba **API** gera uma chave para `POST /api/bank/ingest`: valor positivo é receita, negativo é despesa, e o campo `id` evita duplicata. O banco não libera a senha da conta para este app.
9. **Baixar** salva `GestorFinanceiro.apk` na pasta Downloads do celular. No Android, abra o arquivo para instalar. Para mandar a outro celular, compartilhe esse arquivo. O iPhone não instala APK.

Na Vercel, os dois celulares entram na mesma **conta da família**. Quem cria a conta recebe um código no topo e manda para a outra pessoa. Cada um usa o próprio nome e a própria senha, e os dois veem os mesmos lançamentos. O extrato continua sendo importado por quem tem o arquivo do banco; o outro celular só acompanha. Sem publicar, os dados ficam em `.pglite/` e o primeiro acesso mostra o exemplo. **Zerar planilha** apaga e não traz o exemplo de volta sozinho.

## Rodar localmente

```bash
npm install
npm run dev
```

Abra o endereço que o terminal mostrar. Para a versão de produção:

```bash
npm run build
npm start
```

O build aplica as migrações quando `DATABASE_URL` existe. Sem essa variável, o app usa um Postgres local em arquivo (PGlite).
