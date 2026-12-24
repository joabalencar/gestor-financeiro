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
const { sync, configure, status, target, decide, currentBalance } = await import("../src/lib/inter-sync.ts");
const { sql } = await import("../src/lib/db.ts");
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
  if (url.pathname === "/accounts/a/balance") return new Response(null, { status: 403 });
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
      results: [{ id: "a", currencyCode: "BRL", balance: 900, subtype: "CHECKING_ACCOUNT", type: "BANK" }],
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
assert.equal(
  (await loadBook(openingScope)).entries.filter((e) => e.description.includes("Inter (Pluggy)")).length,
  1,
);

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

const live = { ...c, member: (await newSession()).memberId };
const liveScope = await target(live.member);
let liveCalls = 0;
let connector = { isOpenFinance: true };
let traffic = 0;
let stamp = new Date(Date.now() - 3_600_000);
const direct = { balance: 0, currencyCode: "BRL", updateDateTime: new Date().toISOString() };
let result = () => Response.json(direct);
const realTimeMock = async (url, init) => {
  traffic++;
  const path = new URL(url).pathname;
  if (path === "/items/test")
    return Response.json({
      status: "UPDATED",
      lastUpdatedAt: stamp.toISOString(),
      id: live.itemId,
      connector,
    });
  if (path === "/accounts/a/balance") {
    liveCalls++;
    assert.equal(url, "https://api.pluggy.ai/accounts/a/balance");
    assert.equal(init.headers["X-API-KEY"], "test");
    assert.equal(init.headers["Content-Type"], "application/json");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    return result();
  }
  return mock(url, init);
};
const age = async (minutes, count = 1) =>
  sql(
    "update inter_feed set live_attempt=date_trunc('milliseconds',now()-($2::int * interval '1 minute')),live_count=$3,checked_at=null where member_id=$1",
    [live.member, minutes, count],
  );
await configure(live, day, true, true);
await Promise.all([sync(live, realTimeMock, "auto"), sync(live, realTimeMock, "auto")]);
assert.equal(liveCalls, 1);
const details = await currentBalance(live);
assert.equal(details.balance, 0);
assert.equal(details.liveResult, "ok");
assert.equal(details.bankAt.toISOString(), direct.updateDateTime);
assert.equal(details.passportAt.toISOString(), stamp.toISOString());
assert.equal(JSON.stringify(details).includes("apiKey"), false);
assert.equal((await currentBalance({ ...live, source: "other" })).balance, null);
const original = await loadBook(liveScope);
assert.equal(summarize(original.entries, [], "ALL").account, 80000);
const prev = traffic;
await sync(live, realTimeMock, "auto");
assert.equal(traffic, prev);
await sync(live, realTimeMock);
assert.equal(liveCalls, 1);
assert.deepEqual((await loadBook(liveScope)).entries, original.entries);
await age(3);
direct.balance = -23.45;
direct.updateDateTime = new Date().toISOString();
await sync(live, realTimeMock);
assert.equal((await status(live)).balance, -2345);
assert.equal(liveCalls, 2);
assert.deepEqual((await loadBook(liveScope)).entries, original.entries);
await sql(
  "update inter_feed set live_count=6,live_attempt=date_trunc('milliseconds',now()) where member_id=$1",
  [live.member],
);
assert.equal((await sync(live, realTimeMock)).limitedByApp, true);
assert.equal(liveCalls, 2);
for (const [response, code] of [
  [() => Response.json({ ...direct, currencyCode: "USD" }), "unavailable"],
  [() => Response.json({ ...direct, balance: "800" }), "unavailable"],
  [() => Response.json({ ...direct, updateDateTime: "invalid" }), "unavailable"],
  [() => Response.json({ ...direct, updateDateTime: stamp.toISOString() }), "stale"],
  [
    () => {
      throw new Error("timeout");
    },
    "unavailable",
  ],
  [() => new Response(null, { status: 429 }), "limited"],
  [() => Response.json({ code: "BALANCE_CONSENT_ERROR" }, { status: 403 }), "consent"],
  [() => Response.json({ code: "FORBIDDEN_INSUFFICIENT_PERMISSIONS" }, { status: 403 }), "permission"],
  [() => Response.json({ code: "UNSUPPORTED_CONNECTOR" }, { status: 400 }), "connector"],
  [() => new Response(null, { status: 404 }), "missing"],
  [() => new Response(null, { status: 422 }), "badRequest"],
  [
    () =>
      Response.json(
        { code: 400, codeDescription: "BALANCE_INVALID_REQUEST", message: "private" },
        { status: 400 },
      ),
    "bankRejected",
  ],
  [() => Response.json({ code: 400, codeDescription: "INVALID_PARAMETERS" }, { status: 400 }), "parameters"],
  [
    () =>
      Response.json(
        { code: 400, codeDescription: "CLIENT_PLAN_REAL_CONNECTORS_NOT_ALLOWED" },
        { status: 400 },
      ),
    "plan",
  ],
  [() => Response.json({ code: 403, codeDescription: "BALANCE_CONSENT_ERROR" }, { status: 403 }), "consent"],
  [() => Response.json({ code: 400, codeDescription: "UNRECOGNIZED" }, { status: 400 }), "badRequest"],
  [() => new Response(null, { status: 403 }), "denied"],
]) {
  await age(1500);
  result = response;
  await sync(live, realTimeMock);
  const current = await status(live);
  assert.equal(current.liveResult, code);
  assert.equal(current.balance, -2345);
  assert.deepEqual((await loadBook(liveScope)).entries, original.entries);
  const lastCount = liveCalls;
  await sync(live, realTimeMock);
  assert.equal(liveCalls, lastCount);
}
await age(60);
await sql("update inter_feed set live_result='unsupported' where member_id=$1", [live.member]);
const beforeRetry = liveCalls;
await sync(live, realTimeMock, "auto");
assert.equal(liveCalls, beforeRetry + 1);
assert.equal((await status(live)).liveResult, "denied");
await age(60);
await sql("update inter_feed set live_result='invalid' where member_id=$1", [live.member]);
result = () => Response.json({ code: 400, codeDescription: "BALANCE_INVALID_REQUEST" }, { status: 400 });
await sync(live, realTimeMock, "auto");
assert.equal(liveCalls, beforeRetry + 2);
assert.equal((await status(live)).liveResult, "bankRejected");
const blocked = liveCalls;
await age(1500);
stamp = new Date();
rows.push(tx("6", 29, "Compra nova"));
await sync(live, realTimeMock, "auto");
assert.equal(liveCalls, blocked);
assert.equal((await status(live)).balance, 80000);
assert.equal((await currentBalance(live)).bankAt, null);
assert.equal((await loadBook(liveScope)).entries.length, original.entries.length + 1);
await age(1500);
connector = { isOpenFinance: false };
const beforeProxy = await sync(live, realTimeMock);
assert.equal(beforeProxy.passportOnly, true);
assert.equal(liveCalls, blocked);
assert.equal((await status(live)).liveResult, "indirect");
connector = { isOpenFinance: true };
stamp = new Date(stamp.getTime() + 100);
const onReturn = await sync(live, realTimeMock, "passport");
assert.equal(onReturn.passportOnly, true);
assert.equal(onReturn.passportChanged, true);
assert.equal((await sync(live, realTimeMock, "passport")).passportChanged, false);
assert.equal(liveCalls, blocked);
assert.equal((await loadBook(liveScope)).entries.length, original.entries.length + 1);
await age(1500);
result = async () => {
  await configure(live, day, false, false);
  return Response.json(direct);
};
await sync(live, realTimeMock);
assert.equal(liveCalls, blocked + 1);
assert.equal((await status(live)).active, false);
assert.equal((await status(live)).balance, 80000);
const pausedTraffic = traffic;
await sync(live, realTimeMock, "auto");
assert.equal(traffic, pausedTraffic);
console.log("Inter OK: saldo isolado, atualização automática, limites, conta, falhas e pausa concorrente.");
console.log(
  "Pluggy OK: autenticação, privacidade, autorização, paginação, pendências, duplicatas, Porquinho e pausa.",
);
process.exit(0);
