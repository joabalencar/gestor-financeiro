import { register } from "node:module";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
register("./ts-resolve.mjs", import.meta.url);
process.env.DATABASE_URL = "";
process.env.npm_lifecycle_event = "build";
const { loadBook, createEntry, replaceBook } = await import("../src/lib/ledger.ts");
const { importMovements } = await import("../src/lib/bank.ts");
const { interPdf } = await import("../src/lib/inter-pdf.ts");
const { parseStatement } = await import("../src/lib/statement.ts");
const { summarize } = await import("../src/lib/reserve.ts");
const { ACCOUNT } = await import("../src/lib/pocket.ts");
const { reconcile } = await import("../src/lib/reconcile.ts");
const { openingPlan } = await import("../src/lib/opening.ts");
const scope = (id) => ({ owner: "home:" + id, stage: "preview", name: "Teste", simulated: true });
async function read(path, period, opening, closing, lines) {
  const pdf = path
    ? await interPdf(readFileSync(path))
    : { start: period[0], end: period[1], opening, closing, text: "Data;Descrição;Valor\n" + lines };
  const data = parseStatement(pdf.text).rows;
  return { pdf, data };
}
const latest = await read(
  process.argv[2],
  ["2026-12-01", "2026-12-21"],
  5000,
  2000,
  "01/12/2026;Compra;-20,00\n21/12/2026;Compra;-10,00",
);
const old = await read(
  process.argv[3],
  ["2026-11-30", "2026-12-11"],
  0,
  3000,
  "30/11/2026;Salário;50,00\n01/12/2026;Compra;-20,00",
);
async function apply(s, { pdf, data }) {
  const { entries, reserveMoves } = await loadBook(s);
  const known = new Set(entries.map((r) => r.fingerprint));
  const chosen = reconcile(
    data.map((r) => ({ ...r, duplicate: known.has(r.fingerprint) })),
    entries,
  ).filter((r) => r.selected);
  const plan = openingPlan(pdf, entries, reserveMoves, chosen);
  const result = await importMovements(s, chosen, pdf);
  assert.ok(!result.error, result.error);
  console.log(s.owner, plan.action, result.imported);
}
async function check(s) {
  const b = await loadBook(s);
  const g = summarize(b.entries, b.reserveMoves, "2026-12");
  assert.equal(g.account, latest.pdf.closing);
  assert.ok(b.entries.filter((e) => e.category === ACCOUNT).length <= 1);
  const expected = summarize(
    latest.data.map((r) => ({ ...r, status: "pago" })),
    [],
    "2026-12",
  );
  assert.equal(g.income, expected.income);
  assert.equal(g.paid, expected.paid);
  console.log({ account: g.account, income: g.income, paid: g.paid, net: g.net, pig: g.pig });
}
const a = scope("repair");
await importMovements(a, latest.data);
await apply(a, latest);
await apply(a, latest);
await check(a);
const b = await loadBook(a);
const restore = scope("backup");
await replaceBook(restore, b.entries, b.budgets, b.settings, b.reserveMoves);
await apply(restore, latest);
await check(restore);
const manual = scope("manual");
await createEntry(manual, {
  category: ACCOUNT,
  amountCents: latest.pdf.opening,
  kind: "income",
  status: "pago",
  occurredOn: latest.pdf.start,
  description: ACCOUNT,
});
await apply(manual, latest);
await check(manual);
for (const [name, first, second] of [
  ["later", latest, old],
  ["earlier", old, latest],
]) {
  const s = scope(name);
  await apply(s, first);
  await apply(s, second);
  await apply(s, first);
  await check(s);
}
const s = scope("race");
await Promise.all([importMovements(s, latest.data, latest.pdf), importMovements(s, latest.data, latest.pdf)]);
await check(s);
console.log("Abertura OK");
process.exit(0);
