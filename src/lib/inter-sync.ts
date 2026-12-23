import { sql, withBookLock } from "./db";
import { todayIso, validDate } from "./months";
import { importMovements } from "./bank";
import { loadBook } from "./ledger";
import { reconcile } from "./reconcile";
import { type BankMovement, type Config, downloadInter, SyncError } from "./pluggy";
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
const feedQuery =
  "select active,share,source,since_date::text as since,last_sync as last,revision,balance,account_hash as account,warning from inter_feed where member_id=$1";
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
     set source=$2,warning=null,revision=revision+1
     where member_id=$1 and source=$3 and last_sync is null and account_hash is null
       and not exists (select 1 from inter_transactions where member_id=$1)
     returning active,share,source,since_date::text as since,last_sync as last,revision,balance,account_hash as account,warning`,
    [c.member, c.source, f.source],
  );
  if (rebound) return rebound;
  f = await readFeed(c.member);
  if (f?.source === c.source) return f;
  throw new SyncError("A conexão mudou. Confira o Item ID antes de sincronizar.");
}
export async function currentBalance(c: Config) {
  const f = await readFeed(c.member);
  if (!f || f.source !== c.source || !f.last || f.balance === null) return { ready: true, balance: null };
  return { ready: true, active: f.active, balance: Number(f.balance), last: f.last, warning: !!f.warning };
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
    active: f.active,
    share: f.share,
    since: f.since,
    last: f.last,
    balance: f.balance === null ? null : Number(f.balance),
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
export async function sync(c: Config, send: typeof fetch = fetch) {
  const f = await feed(c);
  if (!f?.active) return { inactive: true };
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
    const bank = await downloadInter(c, from, today, send);
    if (f.account && f.account !== bank.account)
      throw new SyncError("A conta recebida mudou. A sincronização foi interrompida.");
    return await withBookLock(scope, async () => {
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
      const automaticOpening = needsOpening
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
      await sql(
        "update inter_feed set account_hash=$2,balance=$3,last_sync=now(),revision=revision+1,warning=$4 where member_id=$1",
        [
          c.member,
          bank.account,
          bank.balance,
          changed
            ? "O banco alterou lançamentos já recebidos. Confira o extrato antes de corrigir a planilha."
            : null,
        ],
      );
      return { imported: result.imported, received: save.length, adjusted: result.adjusted };
    });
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
