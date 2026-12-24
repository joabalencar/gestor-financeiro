import { sql, withBookLock } from "./db";
import { todayIso, validDate } from "./months";
import { importMovements } from "./bank";
import { loadBook } from "./ledger";
import { reconcile } from "./reconcile";
import { type BankMovement, type Config, type LiveResult, downloadInter, SyncError } from "./pluggy";
import { ACCOUNT, flow, PIG, pocketDelta } from "./pocket";
import { categoriesFor } from "./categories";

const PLUGGY_OPENING = "Saldo inicial da conta • Inter (Pluggy)";

type Feed = {
  active: boolean;
  share: boolean;
  source: string;
  since: string;
  last: Date | null;
  revision: number;
  balance: string | null;
  account: string | null;
  warning: string | null;
  passport_at: Date | null;
  checked_at: Date | null;
  bank_at: Date | null;
  bank_amount: string | null;
  live_attempt: Date | null;
  live_count: number;
  live_result: LiveResult["state"] | "unsupported" | "invalid" | null;
};
type Saved = { payload: BankMovement; state: "private" | "published" | "ignored" | "review" };
type Scope = { owner: string; stage: string; name: string; simulated: boolean; source: "Inter" };
export async function target(member: string): Promise<Scope> {
  const [match] = await sql<{ household_id: string; name: string }>(
    "select household_id,name from members where id=$1",
    [member],
  );
  if (!match) throw new SyncError("Confira o perfil do titular na Vercel.");
  return {
    owner: "home:" + match.household_id,
    stage: "production",
    name: match.name,
    simulated: false,
    source: "Inter",
  };
}
const columns = `active,share,source,since_date::text as since,last_sync as last,revision,balance,
  account_hash as account,warning,passport_at,checked_at,bank_at,bank_amount,live_attempt,live_count,live_result`;
const feedQuery = `select ${columns} from inter_feed where member_id=$1`;
async function readFeed(member: string) {
  const [f] = await sql<Feed>(feedQuery, [member]);
  return f;
}
async function feed(c: Config) {
  let f = await readFeed(c.member);
  if (!f || f.source === c.source) return f;
  if (f.last || f.account) throw new SyncError("A conexão mudou. Confira o Item ID antes de sincronizar.");
  const [rebound] = await sql<Feed>(
    `update inter_feed
     set source=$2,warning=null,revision=revision+1,checked_at=null
     where member_id=$1 and source=$3 and last_sync is null and account_hash is null
       and not exists (select 1 from inter_transactions where member_id=$1)
     returning ${columns}`,
    [c.member, c.source, f.source],
  );
  if (rebound) return rebound;
  f = await readFeed(c.member);
  if (f?.source === c.source) return f;
  throw new SyncError("A conexão mudou. Confira o Item ID antes de sincronizar.");
}
// The date of a server check is never presented as the date of a bank update.
function snapshot(f: Feed) {
  const direct = f.bank_at && f.bank_amount !== null;
  const value = direct ? f.bank_amount : f.balance;
  return {
    active: f.active,
    balance: value === null ? null : Number(value),
    last: f.last,
    bankAt: direct ? f.bank_at : null,
    passportAt: f.passport_at,
    liveResult: f.live_result,
    checkDue: f.active && (!f.checked_at || Date.now() - +f.checked_at >= 5 * 60_000),
  };
}
export async function currentBalance(c: Config) {
  const f = await readFeed(c.member);
  if (!f || f.source !== c.source) return { ready: true, balance: null };
  return { ready: true, ...snapshot(f), warning: !!f.warning };
}

export async function status(c: Config) {
  const f = await feed(c);
  if (!f) return { ready: true, active: false };
  const list = await sql<Saved>(
    `select payload,state from inter_transactions where member_id=$1 order by (state='review') desc,posted desc,remote_key limit 200`,
    [c.member],
  );
  return {
    ready: true,
    ...snapshot(f),
    share: f.share,
    since: f.since,
    warning: f.warning,
    list: list.map(({ payload: r, state }) => ({
      remote: r.remote,
      description: r.description,
      occurredOn: r.occurredOn,
      amountCents: r.amountCents,
      kind: r.kind,
      category: r.category,
      state,
    })),
  };
}
export async function configure(c: Config, since: string, share: boolean, active: boolean) {
  const scope = await target(c.member);
  return withBookLock(scope, async () => {
    const old = await feed(c);
    if (!old && (!active || !validDate(since) || since > todayIso()))
      throw new SyncError("Escolha uma data inicial válida.");
    if (old)
      await sql("update inter_feed set active=$2,share=$3,revision=revision+1 where member_id=$1", [
        c.member,
        active,
        active && share,
      ]);
    else
      await sql("insert into inter_feed(member_id,source,since_date,active,share) values($1,$2,$3,true,$4)", [
        c.member,
        c.source,
        since,
        share,
      ]);
  });
}
export async function decide(c: Config, key: string, category: string, include: boolean) {
  const scope = await target(c.member);
  return withBookLock(scope, async () => {
    const f = await feed(c);
    const [row] = await sql<Saved>(
      "select payload,state from inter_transactions where member_id=$1 and remote_key=$2",
      [c.member, key],
    );
    if (!f?.share || row?.state !== "review") throw new SyncError("Atualize a lista antes de revisar.");
    if (include) {
      if (!categoriesFor(row.payload.kind).includes(category)) throw new SyncError("Categoria inválida.");
      const result = await importMovements(scope, [{ ...row.payload, category, matchId: undefined }]);
      if (result.error) throw new SyncError(result.error);
    }
    await sql(
      "update inter_transactions set state=$3,payload=$4::jsonb where member_id=$1 and remote_key=$2",
      [
        c.member,
        key,
        include ? "published" : "ignored",
        JSON.stringify({ ...row.payload, category: include ? category : row.payload.category }),
      ],
    );
  });
}
type Trigger = "manual" | "auto" | "daily" | "passport";
const minute = 60_000;

function liveBudget(f: Feed, trigger: Trigger) {
  if (trigger === "passport") return 0;
  const previous = f.live_attempt;
  if (!previous) return 1;
  const count = todayIso(previous) === todayIso() ? f.live_count : 0;
  if (count >= 6) return 0;
  const elapsed = Date.now() - +previous;
  // Allow one check after upgrading the legacy generic error parser.
  if (f.live_result === "unsupported" || f.live_result === "invalid")
    return elapsed >= 15 * minute ? count + 1 : 0;
  if (
    f.live_result &&
    [
      "consent",
      "permission",
      "missing",
      "parameters",
      "badRequest",
      "bankRejected",
      "connector",
      "plan",
      "denied",
    ].includes(f.live_result) &&
    (trigger !== "manual" || elapsed < 24 * 60 * minute)
  )
    return 0;
  if (f.live_result === "limited" && elapsed < 24 * 60 * minute) return 0;
  const interval = trigger !== "manual" ? 360 : f.live_result === "ok" ? 2 : 15;
  return elapsed >= interval * minute ? count + 1 : 0;
}

async function refreshBalance(c: Config, f: Feed, count: number, readLive: () => Promise<LiveResult>) {
  // Atomically reserve one call across tabs and server instances. Never hold a
  // database lock during network I/O. Ignore any result after a pause or rebind.
  const [ticket] = await sql<{ attempt: Date }>(
    `update inter_feed set live_attempt=date_trunc('milliseconds',now()),live_count=$4,
       live_result=case when live_result in ('unsupported','invalid') then 'unavailable' else live_result end
       where member_id=$1 and source=$2 and active and revision=$3
       and live_attempt is not distinct from $5::timestamptz returning live_attempt as attempt`,
    [c.member, c.source, f.revision + 1, count, f.live_attempt],
  );
  if (!ticket) return;
  const result = await readLive();
  const at = result.state === "ok" ? result.at : null;
  const [saved] = await sql<{ live_result: string }>(
    `update inter_feed set
      live_result=case when $5='ok' and $6::timestamptz < bank_at then 'stale' else $5 end,
      bank_at=case when $6::timestamptz >= coalesce(bank_at,'-infinity') then $6 else bank_at end,
      bank_amount=case when $6::timestamptz >= coalesce(bank_at,'-infinity') then $7 else bank_amount end
     where member_id=$1 and source=$2 and active and revision=$3 and live_attempt=$4
     returning live_result`,
    [
      c.member,
      c.source,
      f.revision + 1,
      ticket.attempt,
      result.state,
      at,
      result.state === "ok" ? result.cents : null,
    ],
  );
  if (saved) console.info("[Inter] Consulta de saldo:", saved.live_result);
}

export async function sync(c: Config, send: typeof fetch = fetch, trigger: Trigger = "manual") {
  const f = await feed(c);
  if (!f?.active) return { inactive: true };
  if (trigger === "auto" && !snapshot(f).checkDue) return { skipped: true };
  const [claim] = await sql(
    `update inter_feed set checked_at=now() where member_id=$1 and active and source=$2 and revision=$3
     and ($4::boolean or checked_at is null or checked_at <= now()-interval '5 minutes') returning revision`,
    [c.member, c.source, f.revision, trigger !== "auto"],
  );
  if (!claim) return { skipped: true };
  const budget = liveBudget(f, trigger);
  const scope = await target(c.member);
  const today = todayIso();
  const [opening] = f.share
    ? await sql<{ present: boolean; withheld: boolean }>(
        `select
           exists(select 1 from entries where owner=$1 and stage=$2 and category=$3) as present,
           exists(select 1 from inter_transactions where member_id=$4 and state<>'published') as withheld`,
        [scope.owner, scope.stage, ACCOUNT, c.member],
      )
    : [{ present: true, withheld: false }];
  const needsOpening = f.share && !opening.present && !opening.withheld;
  const from = needsOpening
    ? f.since
    : f.last
      ? [f.since, todayIso(new Date(new Date(f.last).getTime() - 14 * 86400000))].sort()[1]
      : f.since;
  try {
    const checkOnly =
      trigger === "auto" &&
      (!budget || f.live_result === "indirect") &&
      f.live_result !== "invalid" &&
      f.live_result !== "unsupported" &&
      !f.warning &&
      f.last &&
      Date.now() - +f.last < 3600000;
    const bank = await downloadInter(c, from, today, send, checkOnly ? f.passport_at : null);
    if (!bank) return { skipped: true };
    if (f.account && f.account !== bank.account)
      throw new SyncError("A conta recebida mudou. A sincronização foi interrompida.");
    const saved = await withBookLock(scope, async () => {
      const live = await feed(c);
      if (!live?.active || live.revision !== f.revision) return { inactive: true };
      const book = live.share ? await loadBook(scope) : { entries: [] };
      const records = await sql<Saved>(
        "select payload,state from inter_transactions where member_id=$1 and remote_key=any($2::text[])",
        [c.member, bank.rows.map((r) => r.remote)],
      );
      const existing = new Map(records.map((s) => [s.payload.remote, s]));
      const known = new Set(book.entries.map((e) => e.fingerprint));
      const fresh = bank.rows.filter((r) => !existing.has(r.remote));
      const suggestions = reconcile(
        fresh.map((r) => ({ ...r, duplicate: known.has(r.fingerprint) })),
        book.entries,
      );
      const save: Saved[] = [];
      const batch: BankMovement[] = [];
      for (const [i, r] of fresh.entries()) {
        const hint = suggestions[i];
        const payload = { ...r, category: hint.category };
        let state: Saved["state"] = "private";
        if (live.share) {
          const collision = book.entries.some(
            (e) =>
              e.status === "pago" &&
              e.kind === r.kind &&
              e.amountCents === r.amountCents &&
              e.occurredOn === r.occurredOn,
          );
          const ambiguous =
            (hint.options.length > 0 && !hint.matchId) ||
            collision ||
            hint.suspect ||
            (r.category !== PIG && /resgate|aplica[cç][aã]o|\bcdb\b/i.test(r.description));
          if (hint.duplicate) state = "published";
          else if (ambiguous) state = "review";
          else {
            state = "published";
            batch.push({ ...payload, matchId: hint.matchId });
          }
        }
        save.push({ payload, state });
      }
      const changed = bank.rows.some((r) => {
        const prior = existing.get(r.remote)?.payload;
        return (
          prior &&
          (prior.amountCents !== r.amountCents || prior.occurredOn !== r.occurredOn || prior.kind !== r.kind)
        );
      });
      const bankDelta = bank.rows.reduce((total, row) => total + flow(row) - pocketDelta(row), 0);
      // A direct read also updates Pluggy's cached balance. Do not infer an
      // opening from that balance until the statement has caught up.
      const caughtUp = !live.bank_at || (bank.passportAt && bank.passportAt >= live.bank_at);
      const automaticOpening =
        needsOpening && caughtUp
          ? { start: f.since, end: today, opening: bank.balance - bankDelta }
          : undefined;
      const result =
        batch.length || automaticOpening
          ? await importMovements(scope, batch, automaticOpening, PLUGGY_OPENING)
          : { imported: 0, error: undefined, adjusted: false };
      if (result.error) throw new SyncError(result.error);
      if (save.length)
        await sql(
          `insert into inter_transactions(member_id,remote_key,posted,payload,state)
 select $1,x.payload->>'remote',(x.payload->>'occurredOn')::date,x.payload,x.state from jsonb_to_recordset($2::jsonb) as x(payload jsonb,state text)`,
          [c.member, JSON.stringify(save)],
        );
      const newerSnapshot =
        !!live.bank_at &&
        (bank.passportAt
          ? bank.passportAt > live.bank_at
          : fresh.length > 0 || Date.now() - +live.bank_at > 24 * 60 * minute);
      await sql(
        `update inter_feed set account_hash=$2,balance=$3,last_sync=now(),revision=revision+1,warning=$4,
         passport_at=$5,bank_at=case when $6 then null else bank_at end,
         bank_amount=case when $6 then null else bank_amount end,
         live_result=case when $7 then 'indirect' when live_result='indirect' then null else live_result end
         where member_id=$1`,
        [
          c.member,
          bank.account,
          bank.balance,
          changed
            ? "O banco alterou lançamentos já recebidos. Confira o extrato antes de corrigir a planilha."
            : null,
          bank.passportAt,
          newerSnapshot,
          !bank.readLive,
        ],
      );
      return {
        imported: result.imported,
        received: save.length,
        adjusted: result.adjusted,
        limitedByApp: trigger === "manual" && !!bank.readLive && !budget && f.live_result === "ok",
        passportOnly: !bank.readLive || !budget,
        passportChanged:
          fresh.length > 0 ||
          Number(f.balance) !== bank.balance ||
          (bank.passportAt?.getTime() ?? 0) > (f.passport_at?.getTime() ?? 0),
      };
    });
    if (!saved.inactive && !bank.readLive && f.live_result !== "indirect")
      console.info("[Inter] Consulta de saldo: indirect");
    if (budget && !saved.inactive && bank.readLive) {
      // The statement has already committed. A missing optional balance must
      // not erase it, replay entries, or report that the import failed.
      await refreshBalance(c, f, budget, bank.readLive).catch(() => {
        console.warn("[Inter] Falha ao registrar a consulta de saldo.");
      });
    }
    return saved;
  } catch (err) {
    const message =
      err instanceof SyncError ? err.message : "Falha na sincronização. Tente novamente mais tarde.";
    await sql("update inter_feed set warning=$3 where member_id=$1 and revision=$2", [
      c.member,
      f.revision,
      message,
    ]);
    throw new SyncError(message);
  }
}
