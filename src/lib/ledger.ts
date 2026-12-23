import { readMoves, insertMoves } from "@/lib/reserve-store";
import type { Move, SavedMove } from "@/lib/reserve";
import { isPublishedApp, sql, withBookLock } from "@/lib/db";
import {
  EXAMPLE_BUDGETS,
  EXAMPLE_ENTRIES,
  addMonthsIso,
  type AccumulateMode,
  type AccumulateScope,
  type AccumulateSettings,
  type FinanceEntry,
  type TxStatus,
  DEFAULT_SETTINGS,
} from "@/lib/finance";
import { isMonthKey, monthBounds, monthsBetween, validDate } from "@/lib/months";

const MAX_CENTS = 100_000_000_000;
const MAX_PER_MONTH = 2_000;

export type Kind = "income" | "expense";

import { START, ACCOUNT, pocketDelta } from "./pocket";
export type EntryInput = {
  kind: Kind;
  description: string;
  category: string;
  occurredOn: string;
  amountCents: number;
  status: TxStatus;
};

export type EntryRow = FinanceEntry;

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
  if (!validDate(occurredOn)) return { ok: false, error: "Informe uma data válida." };
  const amountCents = record.amountCents;
  if (
    typeof amountCents !== "number" ||
    !Number.isInteger(amountCents) ||
    amountCents <= 0 ||
    amountCents > MAX_CENTS
  ) {
    return { ok: false, error: "Informe um valor maior que zero." };
  }
  const status = record.status === "pendente" ? "pendente" : record.status === "pago" ? "pago" : null;
  if (!status) return { ok: false, error: "Escolha se está pago ou pendente." };
  return { ok: true, value: { kind, description, category, occurredOn, amountCents, status } };
}

export function parseBudget(
  body: unknown,
):
  | { ok: true; value: { category: string; limitCents: number; month: string } }
  | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Dados inválidos." };
  const record = body as Record<string, unknown>;
  const month = typeof record.month === "string" ? record.month : "mensal";
  if (month !== "mensal" && !isMonthKey(month)) return { ok: false, error: "Mês inválido." };
  const category = typeof record.category === "string" ? record.category.trim() : "";
  if (category.length < 1 || category.length > 40) {
    return { ok: false, error: "Informe uma categoria de até 40 caracteres." };
  }
  const limitCents = record.limitCents;
  if (
    typeof limitCents !== "number" ||
    !Number.isInteger(limitCents) ||
    limitCents < 0 ||
    limitCents > MAX_CENTS
  ) {
    return { ok: false, error: "Informe um teto válido." };
  }
  return { ok: true, value: { category, limitCents, month } };
}

function seedLocally(): boolean {
  return !isPublishedApp() && (process.env.VERCEL ?? "").trim() === "";
}

export async function loadMonth(scope: Scope, month: string): Promise<MonthView> {
  if (seedLocally()) await ensureSamples(scope);
  const bounds = monthBounds(month);
  const [entries, budgets, yearRows, historyRows, carriedRows, sampleRows] = await Promise.all([
    sql<EntryRow>(
      `select id, kind, description, category, status, amount_cents as "amountCents", occurred_on::text as "occurredOn", sample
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
              coalesce(sum(amount_cents) filter (where kind = 'income' and category not in ('Estorno / devolução','Meu Porquinho','Correção do Porquinho','Saldo inicial da conta','Saldo inicial do Porquinho')), 0) as "incomeCents",
              coalesce(sum(case when kind='expense' then amount_cents else -amount_cents end) filter (where (kind='expense' and category not in ('Meu Porquinho','Correção do Porquinho')) or category='Estorno / devolução'), 0) as "expenseCents"
       from entries
       where owner = $1 and stage = $2 and occurred_on >= $3::date and occurred_on < $4::date
       group by 1`,
      [scope.owner, scope.stage, bounds.yearStart, bounds.yearEnd],
    ),
    sql<{ month: string; incomeCents: number; expenseCents: number }>(
      `select to_char(occurred_on, 'YYYY-MM') as month,
              coalesce(sum(amount_cents) filter (where kind = 'income' and category not in ('Estorno / devolução','Meu Porquinho','Correção do Porquinho','Saldo inicial da conta','Saldo inicial do Porquinho')), 0) as "incomeCents",
              coalesce(sum(case when kind='expense' then amount_cents else -amount_cents end) filter (where (kind='expense' and category not in ('Meu Porquinho','Correção do Porquinho')) or category='Estorno / devolução'), 0) as "expenseCents"
       from entries
       where owner = $1 and stage = $2 and occurred_on < $3::date
       group by 1
       order by 1`,
      [scope.owner, scope.stage, bounds.end],
    ),
    sql<{ balance: number }>(
      `select coalesce(sum(case when category='Meu Porquinho' then 0 when kind = 'income' then amount_cents else -amount_cents end), 0) as balance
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
    status: entry.status === "pendente" ? "pendente" : "pago",
    sample: Boolean(entry.sample),
    fingerprint: entry.fingerprint ?? undefined,
    recordedBy: entry.recordedBy || undefined,
    source: entry.source || undefined,
    occurredOn: String(entry.occurredOn).slice(0, 10),
  };
}

export async function createEntry(
  scope: Scope,
  input: EntryInput,
  repeatCount = 1,
  expectedPig?: number,
): Promise<{ error: string; status: number } | { id: string }> {
  return withBookLock(scope, async () => {
    if (input.category === START || input.category === ACCOUNT) {
      const previous = await sql(
        "select id from entries where owner=$1 and stage=$2 and category=$3 limit 1",
        [scope.owner, scope.stage, input.category],
      );
      if (previous.length || repeatCount !== 1)
        return { error: "Já existe um saldo inicial. Confira o histórico.", status: 409 };
    }
    if (expectedPig !== undefined) {
      const existing = await sql<EntryRow>(
        `select kind,category,amount_cents as "amountCents" from entries where owner=$1 and stage=$2 and status='pago' and occurred_on<=$3`,
        [scope.owner, scope.stage, input.occurredOn],
      );
      if (
        existing.reduce((n, e) => n + pocketDelta({ ...e, amountCents: Number(e.amountCents) }), 0) !==
        expectedPig
      )
        return { error: "Saldo alterado. Confira os valores atualizados.", status: 409 };
    }
    const repeat = Number.isInteger(repeatCount) ? Math.min(12, Math.max(1, repeatCount)) : 1;
    const batch: { id: string; occurredOn: string; description: string }[] = [];
    for (let index = 0; index < repeat; index += 1) {
      const occurredOn = index === 0 ? input.occurredOn : addMonthsIso(input.occurredOn, index);
      const description = repeat > 1 ? `${input.description} (${index + 1}/${repeat})` : input.description;
      if (description.length > 80)
        return { error: "A descrição fica longa demais quando se repete.", status: 400 };
      if (!validDate(occurredOn)) return { error: "A repetição ultrapassa dezembro de 2100.", status: 400 };
      const room = await monthCount(scope, occurredOn.slice(0, 7));
      if (room >= MAX_PER_MONTH) return { error: "Um dos meses da repetição já está cheio.", status: 400 };
      batch.push({ id: crypto.randomUUID(), occurredOn, description });
    }
    for (const [index, { id, occurredOn, description }] of batch.entries()) {
      await sql(
        `insert into entries (id, owner, stage, kind, description, category, amount_cents, occurred_on, status, sample, recorded_by, entry_source)
         values ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, false, $10, 'Manual')`,
        [
          id,
          scope.owner,
          scope.stage,
          input.kind,
          description,
          input.category,
          input.amountCents,
          occurredOn,
          index === 0 ? input.status : "pendente",
          scope.name || null,
        ],
      );
    }
    return { id: batch[0].id };
  });
}

export function updateStatus(scope: Pick<Scope, "owner" | "stage">, id: string, status: TxStatus) {
  return withBookLock(scope, async () => {
    const rows = await sql(
      "update entries set status=$4, sample=false where id=$1 and owner=$2 and stage=$3 returning id",
      [id, scope.owner, scope.stage, status],
    );
    return rows.length > 0;
  });
}

export async function updateEntry(
  scope: Scope,
  id: string,
  input: EntryInput,
): Promise<{ error: string; status: number } | { ok: true }> {
  return withBookLock(scope, async () => {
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
       set kind = $4, description = $5, category = $6, amount_cents = $7, occurred_on = $8::date, status = $9, sample = false
       where id = $1 and owner = $2 and stage = $3`,
      [
        id,
        scope.owner,
        scope.stage,
        input.kind,
        input.description,
        input.category,
        input.amountCents,
        input.occurredOn,
        input.status,
      ],
    );
    return { ok: true };
  });
}

export async function deleteEntry(
  scope: Scope,
  id: string,
): Promise<{ error: string; status: number } | { ok: true }> {
  return withBookLock(scope, async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Lançamento não encontrado.", status: 404 };
    const rows = await sql<{ id: string }>(
      `delete from entries where id = $1 and owner = $2 and stage = $3 returning id`,
      [id, scope.owner, scope.stage],
    );
    await sql(`delete from bank_keys where owner = $1 and stage = $2 and entry_id = $3`, [
      scope.owner,
      scope.stage,
      id,
    ]);
    if (rows.length === 0) return { error: "Lançamento não encontrado.", status: 404 };
    return { ok: true };
  });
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
  return withBookLock(scope, async () => {
    await sql(`delete from entries where owner = $1 and stage = $2 and sample`, [scope.owner, scope.stage]);
    await sql(`delete from budgets where owner = $1 and stage = $2 and sample`, [scope.owner, scope.stage]);
    await sql(
      `insert into ledger_flags (owner, stage, seeded) values ($1, $2, true)
       on conflict (owner, stage) do update set seeded = true`,
      [scope.owner, scope.stage],
    );
  });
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

const STANDING_MONTH = "mensal";

export type BookView = {
  viewerName: string;
  simulated: boolean;
  hasSamples: boolean;
  entries: FinanceEntry[];
  budgets: { category: string; limitCents: number }[];
  settings: AccumulateSettings;
  reserveMoves: SavedMove[];
};

export async function loadBook(scope: Scope): Promise<BookView> {
  if (seedLocally()) await ensureSamples(scope);
  const [entries, budgets, settingsRows, sampleRows, reserveMoves] = await Promise.all([
    sql<EntryRow>(
      `select id, kind, description, category, status, amount_cents as "amountCents", occurred_on::text as "occurredOn", sample, k.fingerprint,
          e.recorded_by as "recordedBy", e.entry_source as source
       from entries e left join bank_keys k on k.owner=e.owner and k.stage=e.stage and k.entry_id=e.id
       where e.owner = $1 and e.stage = $2
       order by occurred_on desc, created_at desc, e.id`,
      [scope.owner, scope.stage],
    ),
    sql<{ category: string; limitCents: number }>(
      `select category, limit_cents as "limitCents"
       from budgets
       where owner = $1 and stage = $2 and year_month = $3
       order by category`,
      [scope.owner, scope.stage, STANDING_MONTH],
    ),
    sql<{ enabled: boolean; mode: string; scope: string }>(
      `select enabled, mode, scope from accumulate_settings where owner = $1 and stage = $2`,
      [scope.owner, scope.stage],
    ),
    sql<{ n: number }>(`select count(*)::int as n from entries where owner = $1 and stage = $2 and sample`, [
      scope.owner,
      scope.stage,
    ]),
    readMoves(scope),
  ]);
  const saved = settingsRows[0];
  return {
    viewerName: scope.name,
    simulated: scope.simulated,
    reserveMoves,
    hasSamples: Number(sampleRows[0]?.n ?? 0) > 0,
    entries: entries.map(normalizeEntry),
    budgets: budgets.map((budget) => ({
      category: budget.category,
      limitCents: Number(budget.limitCents),
    })),
    settings: {
      enabled: saved ? Boolean(saved.enabled) : DEFAULT_SETTINGS.enabled,
      mode: saved?.mode === "continuous_net" ? "continuous_net" : "positive_only",
      scope: saved?.scope === "paid_only" ? "paid_only" : "all",
    },
  };
}

export function parseSettings(
  body: unknown,
): { ok: true; value: AccumulateSettings } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "Dados inválidos." };
  const record = body as Record<string, unknown>;
  const mode: AccumulateMode | null =
    record.mode === "positive_only" || record.mode === "continuous_net" ? record.mode : null;
  const scope: AccumulateScope | null =
    record.scope === "all" || record.scope === "paid_only" ? record.scope : null;
  if (typeof record.enabled !== "boolean" || !mode || !scope)
    return { ok: false, error: "Configuração inválida." };
  return { ok: true, value: { enabled: record.enabled, mode, scope } };
}

export async function saveSettings(scope: Scope, settings: AccumulateSettings): Promise<void> {
  await sql(
    `insert into accumulate_settings (owner, stage, enabled, mode, scope)
     values ($1, $2, $3, $4, $5)
     on conflict (owner, stage) do update set enabled = excluded.enabled, mode = excluded.mode, scope = excluded.scope`,
    [scope.owner, scope.stage, settings.enabled, settings.mode, settings.scope],
  );
}

async function pauseInter(scope: Scope) {
  if (scope.stage === "production" && scope.owner.startsWith("home:")) {
    await sql(
      "update inter_feed set active=false,share=false,revision=revision+1 where member_id in (select id from members where household_id=$1)",
      [scope.owner.slice(5)],
    );
  }
}

export async function clearBook(scope: Scope): Promise<void> {
  return withBookLock(scope, async () => {
    await pauseInter(scope);
    await sql("delete from reserve_moves where owner=$1 and stage=$2", [scope.owner, scope.stage]);
    await sql(`delete from entries where owner = $1 and stage = $2`, [scope.owner, scope.stage]);
    await sql(`delete from budgets where owner = $1 and stage = $2`, [scope.owner, scope.stage]);
    await sql(`delete from bank_keys where owner = $1 and stage = $2`, [scope.owner, scope.stage]);
    await markSeeded(scope);
  });
}

export async function restoreExamples(scope: Scope): Promise<void> {
  return withBookLock(scope, async () => {
    await pauseInter(scope);
    await sql("delete from reserve_moves where owner=$1 and stage=$2", [scope.owner, scope.stage]);
    await sql(`delete from entries where owner = $1 and stage = $2`, [scope.owner, scope.stage]);
    await sql(`delete from bank_keys where owner = $1 and stage = $2`, [scope.owner, scope.stage]);
    await sql(`delete from budgets where owner = $1 and stage = $2 and year_month = $3`, [
      scope.owner,
      scope.stage,
      STANDING_MONTH,
    ]);
    await insertExamples(scope);
    await saveSettings(scope, DEFAULT_SETTINGS);
    await markSeeded(scope);
  });
}

export async function replaceBook(
  scope: Scope,
  entries: (EntryInput & Partial<Pick<FinanceEntry, "fingerprint" | "sample" | "recordedBy" | "source">>)[],
  budgets: { category: string; limitCents: number }[],
  settings: AccumulateSettings,
  moves: Move[],
): Promise<{ error: string; status: number } | { ok: true }> {
  return withBookLock(scope, async () => {
    await pauseInter(scope);
    await sql("delete from reserve_moves where owner=$1 and stage=$2", [scope.owner, scope.stage]);
    await sql(`delete from entries where owner = $1 and stage = $2`, [scope.owner, scope.stage]);
    await sql(`delete from bank_keys where owner = $1 and stage = $2`, [scope.owner, scope.stage]);
    for (let offset = 0; offset < entries.length; offset += 500) {
      const batch = entries.slice(offset, offset + 500).map((row) => ({ ...row, id: crypto.randomUUID() }));
      const params = [scope.owner, scope.stage, JSON.stringify(batch)];
      await sql(
        `insert into entries(id,owner,stage,kind,description,category,amount_cents,occurred_on,status,sample,recorded_by,entry_source)
         select x.id,$1,$2,x.kind,x.description,x.category,x."amountCents",x."occurredOn",x.status,coalesce(x.sample,false),x."recordedBy",x.source
         from jsonb_to_recordset($3::jsonb) as x(id text,kind text,description text,category text,"amountCents" bigint,"occurredOn" date,status text,sample boolean,"recordedBy" text,source text)`,
        params,
      );
      await sql(
        `insert into bank_keys(owner,stage,fingerprint,entry_id)
         select $1,$2,x.fingerprint,x.id from jsonb_to_recordset($3::jsonb) as x(id text,fingerprint text)
         where x.fingerprint is not null`,
        params,
      );
    }
    await insertMoves(scope, moves);
    await sql(`delete from budgets where owner = $1 and stage = $2 and year_month = $3`, [
      scope.owner,
      scope.stage,
      STANDING_MONTH,
    ]);
    for (const budget of budgets) {
      if (budget.limitCents <= 0) continue;
      await saveBudget(scope, { ...budget, month: STANDING_MONTH });
    }
    await saveSettings(scope, settings);
    await markSeeded(scope);
    return { ok: true };
  });
}

async function ensureSamples(scope: Scope): Promise<void> {
  if (scope.owner.startsWith("home:")) {
    await markSeeded(scope);
    return;
  }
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
  await insertExamples(scope);
}

async function insertExamples(scope: Scope): Promise<void> {
  for (const entry of EXAMPLE_ENTRIES) {
    await sql(
      `insert into entries (id, owner, stage, kind, description, category, amount_cents, occurred_on, status, sample)
       values ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, true)`,
      [
        crypto.randomUUID(),
        scope.owner,
        scope.stage,
        entry.kind,
        entry.description,
        entry.category,
        entry.amountCents,
        entry.occurredOn,
        entry.status,
      ],
    );
  }
  for (const [category, limitCents] of Object.entries(EXAMPLE_BUDGETS)) {
    await sql(
      `insert into budgets (owner, stage, category, year_month, limit_cents, sample)
       values ($1, $2, $3, $4, $5, true)
       on conflict (owner, stage, category, year_month) do nothing`,
      [scope.owner, scope.stage, category, STANDING_MONTH, limitCents],
    );
  }
}

async function markSeeded(scope: Scope): Promise<void> {
  await sql(
    `insert into ledger_flags (owner, stage, seeded) values ($1, $2, true)
     on conflict (owner, stage) do update set seeded = true`,
    [scope.owner, scope.stage],
  );
}
