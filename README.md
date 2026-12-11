# Gestor Financeiro Pessoal

A planilha do mês e o saldo que vai sobrando ao longo dos meses.

## Como usar

1. Em **Planilha do mês**, escolha o mês e lance entradas e saídas em **Nova linha**. O valor aceita vírgula: `1.850,00`.
2. O resumo mostra o que entrou, o que saiu, o saldo daquele mês e o saldo acumulado até ali.
3. Em **Saldo acumulado**, veja o resultado de cada mês somando no saldo positivo que vem dos meses anteriores.
4. Em **Por categoria**, defina um teto. Zero remove o teto.
5. Edite ou apague uma linha. **Baixar planilha** gera um CSV do mês, pronto para abrir no Excel.

Cada pessoa vê só a própria conta. Nesta máquina, sem publicar, os dados ficam em `.pglite/` e o primeiro acesso mostra lançamentos de exemplo — apague com **Apagar exemplos**.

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
