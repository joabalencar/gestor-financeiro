import { register } from "node:module";
import assert from "node:assert/strict";
register("./ts-resolve.mjs", import.meta.url);
for (const k of [
  "DATABASE_URL",
  "POSTGRES_URL",
  "POSTGRES_PRISMA_URL",
  "DATABASE_URL_UNPOOLED",
  "POSTGRES_URL_NON_POOLING",
])
  delete process.env[k];
process.env.npm_lifecycle_event = "build";
const { sync, configure, status, target, decide } = await import("../src/lib/inter-sync.ts");
const { createHousehold, readSession } = await import("../src/lib/household.ts");
const { loadBook, clearBook } = await import("../src/lib/ledger.ts");
const { summarize } = await import("../src/lib/reserve.ts");
const { todayIso } = await import("../src/lib/months.ts");
const { importMovements } = await import("../src/lib/bank.ts");
const { movementFromParts } = await import("../src/lib/statement.ts");
const { GET } = await import("../src/app/api/pluggy/cron/route.ts");
const newSession = async () => {
  const { token } = await createHousehold({ name: "Teste", password: crypto.randomUUID() });
  return readSession(new Request("https://example.test", { headers: { cookie: "gf_session=" + token } }));
};
const member = (await newSession()).memberId;
const c = { clientId: "test", clientSecret: "test", itemId: "test", member, source: "test" };
const scope = await target(member);
const day = todayIso();
const tx = (id, amount, description) => ({
  id,
  amount,
  type: amount > 0 ? "CREDIT" : "DEBIT",
  description,
  date: day + "T00:00:00.000Z",
  status: "POSTED",
  currencyCode: "BRL",
});
const rows = [
  tx("1", 1200, "Salario recebido"),
  tx("2", -400, "Aplicacao CDB Porq Obj"),
  { ...tx("3", -100, "Compra"), status: "PENDING" },
];
const mock = async (uri, init) => {
  const url = new URL(uri);
  assert.equal(url.origin, "https://api.pluggy.ai");
  if (url.pathname === "/auth") return Response.json({ apiKey: "test" });
  assert.equal(init.headers["X-API-KEY"], "test");
  if (url.pathname === "/items/test")
    return Response.json({ status: "UPDATED", connector: { name: "Banco Inter" } });
  if (url.pathname === "/accounts")
    return Response.json({
      results: [
        { type: "CREDIT" },
        { id: "a", currencyCode: "BRL", balance: 800, subtype: "CHECKING_ACCOUNT", type: "BANK" },
      ],
    });
  assert.equal(url.pathname, "/v2/transactions");
  assert.equal(url.searchParams.get("accountId"), "a");
  return Response.json(
    url.searchParams.get("after") === "x"
      ? { results: rows.slice(1), next: null }
      : { results: rows.slice(0, 1), next: "?accountId=a&after=x" },
  );
};
assert.equal((await GET(new Request("https://example.test"))).status, 401);
await configure(c, day, false, true);
await sync(c, mock);
assert.equal((await status(c)).balance, 80000);
assert.equal((await status(c)).list.length, 2);
assert.equal((await loadBook(scope)).entries.length, 0);
const other = { ...c, member: (await newSession()).memberId };
assert.equal((await status(other)).list, undefined);

const openingMember = (await newSession()).memberId;
const openingConfig = { ...c, member: openingMember };
const openingScope = await target(openingMember);
const openingMock = async (uri, init) => {
  const url = new URL(uri);
  if (url.pathname === "/accounts")
    return Response.json({
      results: [
        { id: "a", currencyCode: "BRL", balance: 900, subtype: "CHECKING_ACCOUNT", type: "BANK" },
      ],
    });
  return mock(uri, init);
};
await configure(openingConfig, day, true, true);
assert.equal((await sync(openingConfig, openingMock)).adjusted, true);
const opened = await loadBook(openingScope);
assert.equal(summarize(opened.entries, [], "ALL").account, 90000);
assert.equal(summarize(opened.entries, [], "ALL").income, 120000);
assert.equal(opened.entries.filter((e) => e.description.includes("Inter (Pluggy)")).length, 1);
assert.equal((await sync(openingConfig, openingMock)).adjusted, false);
assert.equal((await loadBook(openingScope)).entries.filter((e) => e.description.includes("Inter (Pluggy)")).length, 1);

await configure(c, day, true, true);
await importMovements(scope, [
  movementFromParts({ occurredOn: day, signedCents: -1500, description: "Item do extrato" }),
]);
rows.push(tx("4", 40, "Resgate CDB Porq Obj"), tx("5", -15, "Descrição diferente"));
assert.equal((await sync(c, mock)).imported, 1);
assert.equal((await sync(c, mock)).imported, 0);
const review = (await status(c)).list.find((e) => e.state === "review");
assert.ok(review);
await decide(c, review.remote, "Outros", false);
const b = await loadBook(scope);
assert.equal(b.entries.length, 2);
assert.equal(summarize(b.entries, [], "ALL").income, 0);
await assert.rejects(() => sync(c, async () => new Response(null, { status: 401 })));
assert.ok((await status(c)).warning);
await clearBook(scope);
assert.ok((await sync(c, mock)).inactive);
console.log(
  "Pluggy OK: autenticação, privacidade, autorização, paginação, pendências, duplicatas, Porquinho e pausa.",
);
process.exit(0);
