import { register } from "node:module";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
register("./ts-resolve.mjs", import.meta.url);
process.env.DATABASE_URL = "";
process.env.npm_lifecycle_event = "build";
const { parseStatement } = await import("../src/lib/statement.ts");
const { PIG, REFUND, YIELD, START } = await import("../src/lib/pocket.ts");
const { summarize } = await import("../src/lib/reserve.ts");
const { loadBook, createEntry, replaceBook, loadMonth } = await import("../src/lib/ledger.ts");
const { correctOlderImports, importMovements } = await import("../src/lib/bank.ts");
const { reconcile } = await import("../src/lib/reconcile.ts");
const { addMove } = await import("../src/lib/reserve-store.ts");
const { interPdf } = await import("../src/lib/inter-pdf.ts");
const scope = { owner: "home:test", stage: "preview", name: "Teste", simulated: true };
const csv = `Data;Descrição;Valor
01/01/2026;Salario recebido - Portabilidade;1000,00
02/01/2026;Aplicacao: CDB Porq Obj BANCO INTER S A;-900,00
03/01/2026;Resgate: CDB Porq Obj BANCO INTER S A;300,00
03/01/2026;Energia;-220,00
04/01/2026;Pix enviado devolvido;20,00`;
const rows = parseStatement(csv).rows;
assert.deepEqual(
  rows.map((e) => e.category),
  ["Salário", PIG, PIG, "Outros", REFUND],
);
assert.equal(
  parseStatement("<OFX><STMTTRN><DTPOSTED>20260102<TRNAMT>-300.00<MEMO>Aplicação CDB Porq Obj</STMTTRN>")
    .rows[0].category,
  PIG,
);
const repeated = parseStatement(csv + "\n03/01/2026;Energia;-220,00").rows;
assert.notEqual(repeated.at(-1).fingerprint, repeated[3].fingerprint);
await createEntry(scope, { ...rows[3], category: "Contas Fixas", status: "pendente" }, 3);
const book = () => loadBook(scope);
const list = reconcile(
  rows.map((e) => ({ ...e, duplicate: false })),
  (await book()).entries,
);
assert.ok(list[3].matchId);
assert.equal((await importMovements(scope, list)).imported, 5);
assert.equal((await importMovements(scope, list)).skipped, 5);
let b = await book();
assert.equal(b.entries.length, 7);
assert.equal(b.entries.filter((e) => e.status === "pendente").length, 2);
const totals = () => summarize(b.entries, b.reserveMoves, "2026-02");
assert.deepEqual([totals().net, totals().pig, totals().account, totals().free], [80000, 60000, 20000, 58000]);
assert.equal((await loadMonth(scope, "2026-01")).year[0].expenseCents, 20000);
assert.equal(
  (
    await createEntry(
      scope,
      { ...rows[0], occurredOn: "2026-01-31", amountCents: 100, category: YIELD, status: "pago" },
      1,
      60000,
    )
  ).error,
  undefined,
);
assert.equal(
  (
    await createEntry(
      scope,
      { ...rows[0], occurredOn: "2026-01-31", amountCents: 100, category: YIELD, status: "pago" },
      1,
      60000,
    )
  ).status,
  409,
);
await createEntry(scope, { ...rows[0], amountCents: 1000, category: START, status: "pago" });
assert.equal(await addMove(scope, { kind: "deposit", amountCents: 500, occurredOn: "2026-02-01" }), null);
b = await book();
assert.deepEqual(
  [totals().net, totals().pig, totals().account, totals().reserve],
  [80600, 61100, 19500, 500],
);
const other = { ...scope, owner: "home:other" };
assert.equal((await loadBook(other)).entries.length, 0);
await replaceBook(other, b.entries, b.budgets, b.settings, b.reserveMoves);
const restored = await loadBook(other);
assert.deepEqual(summarize(restored.entries, restored.reserveMoves, "2026-02"), totals());
assert.equal((await importMovements(other, rows)).skipped, 5);
if (process.argv[2]) {
  const pdf = await interPdf(readFileSync(process.argv[2]));
  const data = parseStatement(pdf.text).rows;
  assert.equal(pdf.count, data.length);
  const test = { ...scope, owner: "home:pdf" };
  assert.equal((await importMovements(test, data)).imported, pdf.count);
  assert.equal((await importMovements(test, data)).skipped, pdf.count);
  const entries = (await loadBook(test)).entries;
  const g = summarize(entries, [], "ALL");
  assert.equal(pdf.opening + g.account, pdf.closing);
  console.log({
    count: pdf.count,
    pigCount: data.filter((e) => e.category === PIG).length,
    account: g.account,
    pig: g.pig,
    refunds: g.refunds,
    income: g.income,
    paid: g.paid,
  });
}
console.log("Conciliação, saldos, reserva, isolamento e restauração OK");
const legacy = { ...scope, owner: "home:legacy" };
await importMovements(legacy, [{ ...rows[1], category: "Investimentos" }]);
const id = (await loadBook(legacy)).entries[0].id;
assert.equal(await correctOlderImports(other, [id]), false);
assert.equal(await correctOlderImports(legacy, [id]), true);
assert.equal((await loadBook(legacy)).entries[0].category, PIG);
console.log("Correção de histórico OK");
process.exit(0);
