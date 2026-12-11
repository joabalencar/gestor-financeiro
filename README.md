# Livro-caixa

Um caderno do mês: o que entrou, o que saiu, o saldo e um teto opcional por categoria.

## Como usar

1. Escolha o mês no topo.
2. Em **Nova linha**, lance uma entrada (salário, freelance) ou uma saída (aluguel, mercado). O valor aceita vírgula: `1.850,00`.
3. O resumo mostra o que entrou, o que saiu, o saldo do mês e o acumulado até ali.
4. Em **Por categoria**, defina um teto. Zero remove o teto.
5. Edite ou apague uma linha. **Baixar planilha** gera um CSV do mês, pronto para abrir no Excel.

Cada pessoa vê só o próprio livro. Nesta máquina, sem publicar, os dados ficam em `.pglite/` e o primeiro acesso mostra lançamentos de exemplo — apague com **Apagar exemplos**.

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
