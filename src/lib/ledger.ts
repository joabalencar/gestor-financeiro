import { isPublishedApp, sql } from "@/lib/db";
import { currentMonthKey, isMonthKey, monthBounds, monthsBetween, shiftMonth } from "@/lib/months";

const MAX_CENTS = 100_000_000_000;
const MAX_PER_MONTH = 2_000;

export type Kind = "income" | "expense";

export type EntryInput = {
  kind: Kind;
  description: string;
  category: string;
  occurredOn: string;
  amountCents: number;
};

export type EntryRow = EntryInput & { id: string; sample: boolean };

export type MonthView = {
  month: string;
  viewerName: string;
  simulated: boolean;
  entries: EntryRow[];
  budgets: { category: string; limitCents: number; sample: boolean }[];
  year: { month: string; incomeCents: number; expenseCents: number }[];
  history: HistoryPoint[];
  carriedCents: number;
  hasSamples: boolean;
};

export type HistoryPoint = {
  month: string;
  incomeCents: number;
  expenseCents: number;
  resultCents: number;
  balanceCents: number;
};

type Scope = { owner: string; stage: string; name: string; simulated: boolean };

export function parseEntry(body: unknown): { ok: true; value: EntryInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Dados inválidos." };
  const record = body as Record<string, unknown>;
  const kind = record.kind === "income" || record.kind === "expense" ? record.kind : null;
  if (!kind) return { ok: false, error: "Escolha se é entrada ou saída." };
  const description = typeof record.description === "string" ? record.description.trim() : "";
  if (description.length < 1 || description.length > 80) {
    return { ok: false, error: "Descreva o lançamento em até 80 caracteres." };
  }
  const category = typeof record.category === "string" ? record.category.trim() : "";
  if (category.length < 1 || category.length > 40) {
    return { ok: false, error: "Informe uma categoria de até 40 caracteres." };
  }
  const occurredOn = typeof record.occurredOn === "string" ? record.occurredOn : "";
  if (!isRealDate(occurredOn)) return { ok: false, error: "Informe uma data válida." };
  const amountCents = record.amountCents;
  if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents <= 0 || amountCents > MAX_CENTS) {
    return { ok: false, error: "Informe um valor maior que zero." };
  }
  return { ok: true, value: { kind, description, category, occurredOn, amountCents } };
}

export function parseBudget(body: unknown): { ok: true; value: { category: string; limitCents: number; month: string } } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Dados inválidos." };
  const record = body as Record<string, unknown>;
  const month = typeof record.month === "string" ? record.month : "";
  if (!isMonthKey(month)) return { ok: false, error: "Mês inválido." };
  const category = typeof record.category === "string" ? record.category.trim() : "";
  if (category.length < 1 || category.length > 40) {
    return { ok: false, error: "Informe uma categoria de até 40 caracteres." };
  }
  const limitCents = record.limitCents;
  if (typeof limitCents !== "number" || !Number.isInteger(limitCents) || limitCents < 0 || limitCents > MAX_CENTS) {
    return { ok: false, error: "Informe um teto válido." };
  }
  return { ok: true, value: { category, limitCents, month } };
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 2000 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export async function loadMonth(scope: Scope, month: string): Promise<MonthView> {
  if (!isPublishedApp()) await ensureSamples(scope);
  const bounds = monthBounds(month);
  const [entries, budgets, yearRows, historyRows, carriedRows, sampleRows] = await Promise.all([
    sql<EntryRow>(
      `select id, kind, description, category, amount_cents as "amountCents", occurred_on::text as "occurredOn", sample
       from entries
       where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date
       order by occurred_on desc, created_at desc`,
      [scope.owner, scope.stage, bounds.start, bounds.end],
    ),
    sql<{ category: string; limitCents: number; sample: boolean }>(
      `select category, limit_cents as "limitCents", sample
       from budgets
       where owner = $1 and stage = $2 and year_month = $3
       order by category`,
      [scope.owner, scope.stage, month],
    ),
    sql<{ month: string; incomeCents: number; expenseCents: number }>(
      `select to_char(occurred_on, 'YYYY-MM') as month,
              coalesce(sum(amount_cents) filter (where kind = 'income'), 0)::int as "incomeCents",
              coalesce(sum(amount_cents) filter (where kind = 'expense'), 0)::int as "expenseCents"
       from entries
       where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date
       group by 1`,
      [scope.owner, scope.stage, bounds.yearStart, bounds.yearEnd],
    ),
    sql<{ month: string; incomeCents: number; expenseCents: number }>(
      `select to_char(occurred_on, 'YYYY-MM') as month,
              coalesce(sum(amount_cents) filter (where kind = 'income'), 0)::int as "incomeCents",
              coalesce(sum(amount_cents) filter (where kind = 'expense'), 0)::int as "expenseCents"
       from entries
       where owner = $1 and stage = $2 and occurred_on < $3::date
       group by 1
       order by 1`,
      [scope.owner, scope.stage, bounds.end],
    ),
    sql<{ balance: number }>(
      `select coalesce(sum(case when kind = 'income' then amount_cents else -amount_cents end), 0)::int as balance
       from entries
       where owner = $1 and stage = $2 and occurred_on < $3::date`,
      [scope.owner, scope.stage, bounds.start],
    ),
    sql<{ n: number }>(
      `select count(*)::int as n from entries where owner = $1 and stage = $2 and sample
       union all
       select count(*)::int as n from budgets where owner = $1 and stage = $2 and sample`,
      [scope.owner, scope.stage],
    ),
  ]);

  const yearNumber = Number(month.slice(0, 4));
  const byMonth = new Map(yearRows.map((row) => [row.month, row]));
  const year = Array.from({ length: 12 }, (_, index) => {
    const key = `${yearNumber}-${String(index + 1).padStart(2, "0")}`;
    const row = byMonth.get(key);
    return {
      month: key,
      incomeCents: Number(row?.incomeCents ?? 0),
      expenseCents: Number(row?.expenseCents ?? 0),
    };
  });

  return {
    month,
    viewerName: scope.name,
    simulated: scope.simulated,
    entries: entries.map(normalizeEntry),
    budgets: budgets.map((budget) => ({
      category: budget.category,
      limitCents: Number(budget.limitCents),
      sample: Boolean(budget.sample),
    })),
    year,
    history: buildHistory(historyRows, month),
    carriedCents: Number(carriedRows[0]?.balance ?? 0),
    hasSamples: sampleRows.some((row) => Number(row.n) > 0),
  };
}

function buildHistory(
  rows: { month: string; incomeCents: number; expenseCents: number }[],
  through: string,
): HistoryPoint[] {
  const present = rows
    .map((row) => ({
      month: String(row.month),
      incomeCents: Number(row.incomeCents),
      expenseCents: Number(row.expenseCents),
    }))
    .filter((row) => row.month <= through)
    .sort((a, b) => a.month.localeCompare(b.month));
  if (present.length === 0) return [];
  const first = present[0].month;
  const span = monthsBetween(first, through);
  const keys = span.length <= 36 ? span : present.map((row) => row.month);
  const byMonth = new Map(present.map((row) => [row.month, row]));
  let balance = 0;
  return keys.map((key) => {
    const row = byMonth.get(key);
    const incomeCents = row?.incomeCents ?? 0;
    const expenseCents = row?.expenseCents ?? 0;
    const resultCents = incomeCents - expenseCents;
    balance += resultCents;
    return { month: key, incomeCents, expenseCents, resultCents, balanceCents: balance };
  });
}

function normalizeEntry(entry: EntryRow): EntryRow {
  return {
    ...entry,
    amountCents: Number(entry.amountCents),
    sample: Boolean(entry.sample),
    occurredOn: String(entry.occurredOn).slice(0, 10),
  };
}

export async function createEntry(scope: Scope, input: EntryInput): Promise<{ error: string; status: number } | { id: string }> {
  const room = await monthCount(scope, input.occurredOn.slice(0, 7));
  if (room >= MAX_PER_MONTH) {
    return { error: "Este mês já tem lançamentos demais.", status: 400 };
  }
  const id = crypto.randomUUID();
  await sql(
    `insert into entries (id, owner, stage, kind, description, category, amount_cents, occurred_on, sample)
     values ($1, $2, $3, $4, $5, $6, $7, $8::date, false)`,
    [id, scope.owner, scope.stage, input.kind, input.description, input.category, input.amountCents, input.occurredOn],
  );
  return { id };
}

export async function updateEntry(
  scope: Scope,
  id: string,
  input: EntryInput,
): Promise<{ error: string; status: number } | { ok: true }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Lançamento não encontrado.", status: 404 };
  const existing = await sql<{ occurredOn: string }>(
    `select occurred_on::text as "occurredOn" from entries where id = $1 and owner = $2 and stage = $3`,
    [id, scope.owner, scope.stage],
  );
  if (existing.length === 0) return { error: "Lançamento não encontrado.", status: 404 };
  const nextMonth = input.occurredOn.slice(0, 7);
  const previousMonth = String(existing[0].occurredOn).slice(0, 7);
  if (nextMonth !== previousMonth) {
    const room = await monthCount(scope, nextMonth);
    if (room >= MAX_PER_MONTH) return { error: "O mês de destino já está cheio.", status: 400 };
  }
  await sql(
    `update entries
     set kind = $4, description = $5, category = $6, amount_cents = $7, occurred_on = $8::date, sample = false
     where id = $1 and owner = $2 and stage = $3`,
    [id, scope.owner, scope.stage, input.kind, input.description, input.category, input.amountCents, input.occurredOn],
  );
  return { ok: true };
}

export async function deleteEntry(scope: Scope, id: string): Promise<{ error: string; status: number } | { ok: true }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Lançamento não encontrado.", status: 404 };
  const rows = await sql<{ id: string }>(
    `delete from entries where id = $1 and owner = $2 and stage = $3 returning id`,
    [id, scope.owner, scope.stage],
  );
  if (rows.length === 0) return { error: "Lançamento não encontrado.", status: 404 };
  return { ok: true };
}

export async function saveBudget(
  scope: Scope,
  input: { category: string; limitCents: number; month: string },
): Promise<void> {
  if (input.limitCents === 0) {
    await sql(`delete from budgets where owner = $1 and stage = $2 and category = $3 and year_month = $4`, [
      scope.owner,
      scope.stage,
      input.category,
      input.month,
    ]);
    return;
  }
  await sql(
    `insert into budgets (owner, stage, category, year_month, limit_cents, sample)
     values ($1, $2, $3, $4, $5, false)
     on conflict (owner, stage, category, year_month)
     do update set limit_cents = excluded.limit_cents, sample = false`,
    [scope.owner, scope.stage, input.category, input.month, input.limitCents],
  );
}

export async function clearSamples(scope: Scope): Promise<void> {
  await sql(`delete from entries where owner = $1 and stage = $2 and sample`, [scope.owner, scope.stage]);
  await sql(`delete from budgets where owner = $1 and stage = $2 and sample`, [scope.owner, scope.stage]);
  await sql(
    `insert into ledger_flags (owner, stage, seeded) values ($1, $2, true)
     on conflict (owner, stage) do update set seeded = true`,
    [scope.owner, scope.stage],
  );
}

async function monthCount(scope: Scope, month: string): Promise<number> {
  if (!isMonthKey(month)) return MAX_PER_MONTH;
  const bounds = monthBounds(month);
  const rows = await sql<{ n: number }>(
    `select count(*)::int as n from entries
     where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date`,
    [scope.owner, scope.stage, bounds.start, bounds.end],
  );
  return Number(rows[0]?.n ?? 0);
}

async function ensureSamples(scope: Scope): Promise<void> {
  const claimed = await sql<{ owner: string }>(
    `insert into ledger_flags (owner, stage, seeded) values ($1, $2, true)
     on conflict (owner, stage) do nothing
     returning owner`,
    [scope.owner, scope.stage],
  );
  if (claimed.length === 0) return;
  const existing = await sql<{ n: number }>(
    `select count(*)::int as n from entries where owner = $1 and stage = $2`,
    [scope.owner, scope.stage],
  );
  if (Number(existing[0]?.n ?? 0) > 0) return;
  const month = currentMonthKey();
  const previous = shiftMonth(month, -1);
  const rows: Array<[Kind, string, string, number, string]> = [
    ["income", "Salário", "Salário", 640000, `${month}-01`],
    ["income", "Projeto do site", "Freelance", 120000, `${month}-05`],
    ["expense", "Aluguel", "Moradia", 185000, `${month}-02`],
    ["expense", "Feira e mercado", "Alimentação", 64230, `${month}-04`],
    ["expense", "Padaria e hortifruti", "Alimentação", 21890, `${month}-09`],
    ["expense", "Ônibus e metrô", "Transporte", 18600, `${month}-06`],
    ["expense", "Internet", "Contas", 11990, `${month}-03`],
    ["expense", "Academia", "Saúde", 12990, `${month}-07`],
    ["expense", "Cinema", "Lazer", 6400, `${month}-08`],
    ["income", "Salário", "Salário", 640000, `${previous}-01`],
    ["expense", "Aluguel", "Moradia", 185000, `${previous}-02`],
    ["expense", "Supermercado", "Alimentação", 71040, `${previous}-12`],
  ];
  for (const [kind, description, category, amountCents, occurredOn] of rows) {
    await sql(
      `insert into entries (id, owner, stage, kind, description, category, amount_cents, occurred_on, sample)
       values ($1, $2, $3, $4, $5, $6, $7, $8::date, true)`,
      [crypto.randomUUID(), scope.owner, scope.stage, kind, description, category, amountCents, occurredOn],
    );
  }
  const budgets: Array<[string, number]> = [
    ["Moradia", 200000],
    ["Alimentação", 90000],
    ["Transporte", 25000],
    ["Contas", 20000],
    ["Lazer", 15000],
  ];
  for (const [category, limitCents] of budgets) {
    await sql(
      `insert into budgets (owner, stage, category, year_month, limit_cents, sample)
       values ($1, $2, $3, $4, $5, true)
       on conflict (owner, stage, category, year_month) do nothing`,
      [scope.owner, scope.stage, category, month, limitCents],
    );
  }
}
