import { createHash } from "node:crypto";
import { todayIso, validDate } from "./months";
import { movementFromParts, type ParsedMovement } from "./statement";
import { special } from "./pocket";

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export class SyncError extends Error {}
export function credentials() {
  const clientId = process.env.PLUGGY_CLIENT_ID?.trim(),
    clientSecret = process.env.PLUGGY_CLIENT_SECRET?.trim(),
    itemId = process.env.PLUGGY_ITEM_ID?.trim(),
    member = process.env.PLUGGY_MEMBER_ID?.trim();
  if (
    !clientId ||
    !clientSecret ||
    !member ||
    !itemId ||
    (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production")
  )
    return null;
  return { clientId, clientSecret, member, itemId, source: digest(clientId + ":" + itemId) };
}
export type Config = NonNullable<ReturnType<typeof credentials>>;
export type BankMovement = ParsedMovement & { remote: string };
type Tx = {
  id: string;
  accountId?: string;
  date: string;
  status: string;
  description: string;
  descriptionRaw?: string;
  amount: number;
  amountInAccountCurrency?: number;
  type: string;
  currencyCode: string;
  operationType?: string;
};
type Account = {
  id: string;
  itemId?: string;
  type: string;
  subtype: string;
  balance: number;
  currencyCode: string;
};
const invalid = "A Pluggy retornou dados incompletos. Nenhum lançamento foi gravado.";
function postedDay(date: string) {
  if (typeof date !== "string" || !Number.isFinite(Date.parse(date))) throw new SyncError(invalid);
  // Date-only and midnight UTC represent the bank's calendar date.
  const day =
    date.length === 10 || /T00:00:00(\.0+)?Z$/.test(date) ? date.slice(0, 10) : todayIso(new Date(date));
  if (!validDate(day)) throw new SyncError(invalid);
  return day;
}
function convert(t: Tx, account: string): BankMovement {
  const value = t.currencyCode === "BRL" ? t.amount : t.amountInAccountCurrency;
  if (
    !t.id ||
    !Number.isFinite(value) ||
    !value ||
    !["CREDIT", "DEBIT"].includes(t.type) ||
    (t.accountId && t.accountId !== account)
  )
    throw new SyncError(invalid);
  const kind = t.type === "DEBIT" ? "expense" : "income";
  const info = [t.descriptionRaw, t.description].filter(Boolean).join(" ");
  const desc = t.descriptionRaw?.trim() || t.description?.trim();
  if (!desc) throw new SyncError(invalid);
  const remote = digest(account + ":" + t.id);
  const category =
    special(info, kind) ??
    (kind === "income" && ["PORTABILIDADE_SALARIO", "FOLHA_PAGAMENTO"].includes(t.operationType ?? "")
      ? "Salário"
      : undefined);
  const row = movementFromParts({
    occurredOn: postedDay(t.date),
    signedCents: (kind === "expense" ? -1 : 1) * Math.round(Math.abs(value) * 100),
    description: desc,
    category,
    fitId: "pluggy-" + remote,
  });
  if (!row) throw new SyncError(invalid);
  return { ...row, remote };
}
function timestamp(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms > 0 && ms <= Date.now() + 60_000 ? new Date(ms) : null;
}

// Separate from the statement snapshot. A live read can refresh the account
// before the matching statement entries have arrived at Passport.
export type LiveResult =
  | { state: "ok"; at: Date; cents: number }
  | {
      state:
        | "limited"
        | "unavailable"
        | "stale"
        | "consent"
        | "permission"
        | "missing"
        | "invalid"
        | "connector"
        | "plan"
        | "denied";
    };

async function liveBalance(id: string, apiKey: string, send: typeof fetch): Promise<LiveResult> {
  try {
    const res = await send("https://api.pluggy.ai/accounts/" + encodeURIComponent(id) + "/balance", {
      cache: "no-store",
      headers: { "X-API-KEY": apiKey },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (res.status !== 200) {
      const error = await res.json().catch(() => null);
      const code = typeof error?.code === "string" ? error.code : "";
      const state =
        res.status === 429 || code === "BALANCE_OPEN_FINANCE_RATE_LIMIT"
          ? "limited"
          : code === "BALANCE_CONSENT_ERROR"
            ? "consent"
            : code === "FORBIDDEN_INSUFFICIENT_PERMISSIONS"
              ? "permission"
              : code === "CLIENT_PLAN_REAL_CONNECTORS_NOT_ALLOWED"
                ? "plan"
                : [
                      "UNSUPPORTED_CONNECTOR",
                      "OPEN_FINANCE_REQUIRED",
                      "NOT_SUPPORTED",
                      "UNSUPPORTED_OPERATION",
                    ].includes(code)
                  ? "connector"
                  : res.status === 404
                    ? "missing"
                    : res.status === 403
                      ? "denied"
                      : [400, 405, 422].includes(res.status)
                        ? "invalid"
                        : "unavailable";
      // Do not log the response, URL, account identifier or credentials.
      console.info("[Inter] HTTP", res.status, state);
      return { state };
    }
    const data = await res.json();
    const at = timestamp(data?.updateDateTime);
    if (
      !at ||
      !Number.isFinite(data.balance) ||
      data.currencyCode !== "BRL" ||
      (data.accountId && data.accountId !== id)
    )
      return { state: "unavailable" };
    const cents = Math.round(data.balance * 100);
    if (!Number.isSafeInteger(cents)) return { state: "unavailable" };
    if (Date.now() - at.getTime() > 15 * 60_000) return { state: "stale" };
    return { state: "ok", at, cents };
  } catch {
    return { state: "unavailable" };
  }
}

export async function downloadInter(
  config: Config,
  from: string,
  through: string,
  send: typeof fetch = fetch,
  unchangedSince?: Date | null,
) {
  const signal = AbortSignal.timeout(30000);
  async function request<T>(path: string, apiKey?: string): Promise<T> {
    const res = await send("https://api.pluggy.ai" + path, {
      cache: "no-store",
      redirect: "error",
      signal,
      ...(apiKey
        ? { headers: { "X-API-KEY": apiKey } }
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ clientId: config.clientId, clientSecret: config.clientSecret }),
          }),
    });
    if (!res.ok) {
      const resource = path.split("?")[0].replace(/^\/items\/[^/]+$/, "/items/:id");
      console.error("[Pluggy] request failed", { resource, status: res.status });
      throw new SyncError(
        [401, 403, 404].includes(res.status)
          ? "Confira as credenciais e a autorização do Inter no Pluggy Passport."
          : res.status === 429
            ? "Limite da Pluggy atingido. Tente mais tarde."
            : "A Pluggy não respondeu como esperado. Tente novamente.",
      );
    }
    return (await res.json()) as T;
  }
  const { apiKey } = await request<{ apiKey: string }>("/auth");
  if (!apiKey) throw new SyncError(invalid);
  // Passport's configured Item ID is the authorized connection. Connector names
  // can vary in Pluggy responses, so scope every subsequent request to that Item ID.
  const item = await request<{ id?: string; status: string; lastUpdatedAt?: string }>(
    "/items/" + encodeURIComponent(config.itemId),
    apiKey,
  );
  if (item.id && item.id !== config.itemId) throw new SyncError(invalid);
  if (item.status !== "UPDATED")
    throw new SyncError(
      "Conexão ainda não atualizada. Verifique o consentimento e o estado do Inter no Passport.",
    );
  const passportAt = timestamp(item.lastUpdatedAt);
  if (unchangedSince && passportAt && +passportAt === +unchangedSince) return null;
  const accounts = await request<{ results: Account[] }>(
    "/accounts?itemId=" + encodeURIComponent(config.itemId),
    apiKey,
  );
  const bank = accounts.results.filter(
    (a) =>
      a.type === "BANK" &&
      a.currencyCode === "BRL" &&
      a.subtype === "CHECKING_ACCOUNT" &&
      (!a.itemId || a.itemId === config.itemId),
  );
  if (
    bank.length !== 1 ||
    !/^[a-zA-Z0-9_-]+$/.test(bank[0].id || "") ||
    !Number.isFinite(bank[0].balance) ||
    !Number.isSafeInteger(Math.round(bank[0].balance * 100))
  )
    throw new SyncError(
      "É necessária uma única conta corrente Inter em reais. Confira as contas autorizadas.",
    );
  const account = bank[0];
  const records = new Map<string, BankMovement>();
  const query = new URLSearchParams({ accountId: account.id, dateFrom: from, dateTo: through });
  for (let i = 0; i < 20; i++) {
    const page = await request<{ results: Tx[]; next: string | null }>("/v2/transactions?" + query, apiKey);
    if (!Array.isArray(page.results)) throw new SyncError(invalid);
    for (const t of page.results) {
      if (t.status === "PENDING" || t.amount === 0) continue;
      if (t.status !== "POSTED") throw new SyncError(invalid);
      const row = convert(t, account.id);
      if (row.occurredOn >= from && row.occurredOn <= through) records.set(row.remote, row);
    }
    if (!page.next)
      return {
        balance: Math.round(account.balance * 100),
        passportAt,
        readLive: () => liveBalance(account.id, apiKey, send),
        account: digest(account.id),
        rows: [...records.values()].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn)),
      };
    const after = new URLSearchParams(page.next).get("after");
    if (!after) throw new SyncError(invalid);
    query.set("after", after);
  }
  throw new SyncError("Volume de movimentações acima do limite. Reduza o período inicial.");
}
