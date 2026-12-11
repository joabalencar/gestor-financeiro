# Gestor Financeiro Pessoal

Planilha mensal de entradas e saídas, com saldo do mês e saldo positivo acumulado de um mês para o outro.

## Como usar

1. Escolha o mês no topo, ou **Todos os períodos** para ver a planilha inteira.
2. Lance uma receita ou despesa: descrição, valor em reais (`1.850,00`), data, categoria e status. **Repetir nos próximos meses** cria cópias futuras, que começam pendentes.
3. Os cartões mostram entradas, saídas, saldo do mês, o que veio dos meses anteriores e o **saldo positivo acumulado**.
4. **Ativar acúmulo automático entre meses** liga o transporte. A regra pode guardar só meses positivos (reserva) ou levar o saldo líquido, inclusive negativo. Dá para contar todos os lançamentos ou só os pagos.
5. À direita: evolução (barras do mês e linha do acumulado), despesas por categoria e tetos mensais. Verde fica abaixo de 80%, amarelo até 100%, vermelho acima. Zero no teto remove a meta.
6. Na planilha, busque, filtre e ordene. Um clique no status alterna pago e pendente.
7. **Exportar CSV** baixa o período filtrado (ponto e vírgula, para o Excel). **Exportar JSON** e **Importar JSON** guardam lançamentos, metas e a regra de acúmulo. **Limpar / Resetar** zera tudo ou restaura o exemplo de outubro a dezembro de 2026.

Cada pessoa vê só a própria conta. Sem publicar, os dados ficam em `.pglite/` e o primeiro acesso mostra o exemplo. **Zerar planilha** apaga e não traz o exemplo de volta sozinho.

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
