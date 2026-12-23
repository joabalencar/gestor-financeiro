import { ACCOUNT } from "./pocket";
import { AUTO_NAME, openingPlan, type Opening } from "./opening";
import { readMoves } from "./reserve-store";
import type { FinanceEntry } from "./finance";
import { special } from "./pocket";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql, withBookLock } from "@/lib/db";
import { isMonthKey, monthBounds } from "@/lib/months";
import { movementFromParts, parseDate, parseSignedCents, type ParsedMovement } from "@/lib/statement";

const MAX_PER_MONTH = 2_000;

type Scope = { owner: string; stage: string; name?: string; source?: "Inter" | "Arquivo" };

export async function knownFingerprints(scope: Scope, fingerprints: string[]): Promise<Set<string>> {
  const known = new Set<string>();
  for (let offset = 0; offset < fingerprints.length; offset += 200) {
    const chunk = fingerprints.slice(offset, offset + 200);
    const params: unknown[] = [scope.owner, scope.stage, ...chunk];
    const marks = chunk.map((_, index) => `$${index + 3}`).join(", ");
    const rows = await sql<{ fingerprint: string }>(
      `select fingerprint from bank_keys where owner = $1 and stage = $2 and fingerprint in (${marks})`,
      params,
    );
    for (const row of rows) known.add(row.fingerprint);
  }
  return known;
}

export async function importMovements(
  scope: Scope,
  rows: ParsedMovement[],
  pdf?: Opening,
  openingName = AUTO_NAME,
): Promise<{ imported: number; skipped: number; error?: string; adjusted?: boolean }> {
  return withBookLock(scope, async () => {
    let skipped = 0;
    const seen = await knownFingerprints(
      scope,
      rows.map((row) => row.fingerprint),
    );
    const counts = new Map<string, number>();
    const batch: ParsedMovement[] = [];
    for (const row of rows) {
      if (seen.has(row.fingerprint)) {
        skipped++;
        continue;
      }
      seen.add(row.fingerprint);
      if (row.matchId) {
        if (batch.some((e) => e.matchId === row.matchId))
          return { imported: 0, skipped, error: "Um lançamento foi escolhido duas vezes." };
        const found = await sql(
          `select id from entries e where owner=$1 and stage=$2 and id=$3 and kind=$4 and amount_cents=$5 and not sample and abs(occurred_on-$6::date)<=7 and not exists(select 1 from bank_keys k where k.entry_id=e.id and k.owner=e.owner and k.stage=e.stage) for update`,
          [scope.owner, scope.stage, row.matchId, row.kind, row.amountCents, row.occurredOn],
        );
        if (!found.length)
          return { imported: 0, skipped, error: "Conciliação desatualizada. Reabra o extrato." };
        batch.push(row);
        continue;
      }
      const month = row.occurredOn.slice(0, 7);
      const used = counts.get(month) ?? (await monthCount(scope, month));
      if (used >= MAX_PER_MONTH)
        return { imported: 0, skipped, error: "Um mês excede 2.000 lançamentos. Revise a seleção." };
      counts.set(month, used + 1);
      batch.push(row);
    }
    let adjusted = false;
    if (pdf) {
      const entries = await sql<FinanceEntry>(
        `select e.id,kind,description,category,status,amount_cents as "amountCents",occurred_on::text as "occurredOn",k.fingerprint from entries e left join bank_keys k on k.owner=e.owner and k.stage=e.stage and k.entry_id=e.id where e.owner=$1 and e.stage=$2 and (occurred_on<=$3::date or category=$4)`,
        [scope.owner, scope.stage, pdf.end, ACCOUNT],
      );
      const plan = openingPlan(
        pdf,
        entries.map((e) => ({ ...e, amountCents: Number(e.amountCents) })),
        await readMoves(scope),
        batch,
      );
      if (plan.action === "block")
        return {
          imported: 0,
          skipped,
          error:
            "Há um saldo inicial posterior. Confira a abertura e as movimentações anteriores antes de continuar.",
        };
      if (plan.remove) {
        await sql("delete from bank_keys where owner=$1 and stage=$2 and entry_id=$3", [
          scope.owner,
          scope.stage,
          plan.remove,
        ]);
        await sql("delete from entries where owner=$1 and stage=$2 and id=$3", [
          scope.owner,
          scope.stage,
          plan.remove,
        ]);
        adjusted = true;
      }
      if (plan.write) {
        const id = crypto.randomUUID();
        await sql(
          `insert into entries(id,owner,stage,kind,description,category,amount_cents,occurred_on,status,sample,recorded_by,entry_source) values($1,$2,$3,$4,$5,$6,$7,$8::date,'pago',false,$9,$10)`,
          [
            id,
            scope.owner,
            scope.stage,
            pdf.opening < 0 ? "expense" : "income",
            openingName,
            ACCOUNT,
            Math.abs(pdf.opening),
            pdf.start,
            scope.name || null,
            scope.source ?? "Arquivo",
          ],
        );
        const key = createHash("sha256")
          .update("inter-opening:" + openingName + ":" + pdf.start + ":" + pdf.opening)
          .digest("hex");
        await sql("insert into bank_keys(owner,stage,fingerprint,entry_id) values($1,$2,$3,$4)", [
          scope.owner,
          scope.stage,
          key,
          id,
        ]);
        adjusted = true;
      }
    }
    let imported = 0;
    for (const row of batch) {
      const id = row.matchId || crypto.randomUUID();
      if (row.matchId) {
        await sql(
          "update entries set status='pago',occurred_on=$4::date, recorded_by=coalesce(recorded_by,$5),entry_source=$6 where owner=$1 and stage=$2 and id=$3",
          [scope.owner, scope.stage, id, row.occurredOn, scope.name || null, scope.source ?? "API"],
        );
      } else
        await sql(
          `insert into entries (id, owner, stage, kind, description, category, amount_cents, occurred_on, status, sample, recorded_by,entry_source)
       values ($1, $2, $3, $4, $5, $6, $7, $8::date, 'pago', false,$9,$10)`,
          [
            id,
            scope.owner,
            scope.stage,
            row.kind,
            row.description,
            row.category,
            row.amountCents,
            row.occurredOn,
            scope.name || null,
            scope.source ?? "API",
          ],
        );
      const stored = await sql<{ fingerprint: string }>(
        `insert into bank_keys (owner, stage, fingerprint, entry_id)
       values ($1, $2, $3, $4)
       on conflict (owner, stage, fingerprint) do nothing
       returning fingerprint`,
        [scope.owner, scope.stage, row.fingerprint, id],
      );
      if (stored.length === 0) {
        if (row.matchId) throw Error("Conflito de conciliação");
        await sql(`delete from entries where id = $1 and owner = $2 and stage = $3`, [
          id,
          scope.owner,
          scope.stage,
        ]);
        skipped += 1;
        seen.add(row.fingerprint);
        continue;
      }
      seen.add(row.fingerprint);
      imported += 1;
    }
    return { imported, skipped, adjusted };
  });
}

export function movementsFromIngest(
  body: unknown,
): { ok: true; rows: ParsedMovement[] } | { ok: false; error: string } {
  if (!body || typeof body !== "object")
    return { ok: false, error: "Envie um JSON com a lista transactions." };
  const transactions = (body as { transactions?: unknown }).transactions;
  if (!Array.isArray(transactions) || transactions.length === 0) {
    return { ok: false, error: "A lista transactions está vazia." };
  }
  if (transactions.length > 500) return { ok: false, error: "Envie no máximo 500 lançamentos por pedido." };
  const rows: ParsedMovement[] = [];
  for (const item of transactions) {
    if (!item || typeof item !== "object")
      return { ok: false, error: "Cada lançamento precisa de data, descrição e valor." };
    const record = item as Record<string, unknown>;
    const occurredOn = typeof record.date === "string" ? parseDate(record.date) : null;
    const description = typeof record.description === "string" ? record.description : "";
    const signed = signedFromAmount(record.amount);
    if (!occurredOn || signed == null || description.trim().length < 1) {
      return { ok: false, error: "Cada lançamento precisa de data, descrição e valor." };
    }
    const externalId = typeof record.id === "string" ? record.id.trim().slice(0, 80) : "";
    const row = movementFromParts({
      occurredOn,
      description,
      signedCents: signed,
      fitId: externalId || undefined,
      category: typeof record.category === "string" ? record.category : undefined,
    });
    if (!row) return { ok: false, error: "Há um lançamento com data ou valor inválido." };
    rows.push(row);
  }
  return { ok: true, rows };
}

export async function tokenStatus(scope: Scope): Promise<{ configured: boolean; prefix: string | null }> {
  const rows = await sql<{ prefix: string }>(
    `select prefix from ingest_tokens where owner = $1 and stage = $2`,
    [scope.owner, scope.stage],
  );
  if (rows.length === 0) return { configured: false, prefix: null };
  return { configured: true, prefix: rows[0].prefix };
}

export async function rotateToken(scope: Scope): Promise<string> {
  const secret = `gf_${randomBytes(24).toString("base64url")}`;
  const tokenHash = hashToken(secret);
  const prefix = secret.slice(0, 7);
  await sql(
    `insert into ingest_tokens (owner, stage, token_hash, prefix)
     values ($1, $2, $3, $4)
     on conflict (owner, stage) do update set token_hash = excluded.token_hash, prefix = excluded.prefix, created_at = now()`,
    [scope.owner, scope.stage, tokenHash, prefix],
  );
  return secret;
}

export async function scopeForToken(secret: string): Promise<Scope | null> {
  if (!secret.startsWith("gf_") || secret.length < 20 || secret.length > 80) return null;
  const tokenHash = hashToken(secret);
  const rows = await sql<{ owner: string; stage: string; token_hash: string }>(
    `select owner, stage, token_hash from ingest_tokens where token_hash = $1`,
    [tokenHash],
  );
  const row = rows[0];
  if (!row) return null;
  const left = Buffer.from(row.token_hash);
  const right = Buffer.from(tokenHash);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  return { owner: row.owner, stage: row.stage };
}

function hashToken(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function signedFromAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return parseSignedCents(value.toFixed(2));
  if (typeof value === "string") return parseSignedCents(value);
  return null;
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

export function correctOlderImports(scope: Scope, ids: string[]) {
  return withBookLock(scope, async () => {
    const rows = await sql<{ id: string; description: string; category: string; kind: string }>(
      `select id,description,category,kind from entries e where owner=$1 and stage=$2 and id=any($3::text[]) and exists(select 1 from bank_keys k where k.owner=e.owner and k.stage=e.stage and k.entry_id=e.id) for update`,
      [scope.owner, scope.stage, ids],
    );
    const fixes = rows.map((e) => ({ ...e, target: special(e.description, e.kind) }));
    if (
      fixes.length !== ids.length ||
      fixes.some((e) => !e.target || !["Investimentos", "Outros"].includes(e.category))
    )
      return false;
    for (const e of fixes)
      await sql("update entries set category=$4 where owner=$1 and stage=$2 and id=$3", [
        scope.owner,
        scope.stage,
        e.id,
        e.target,
      ]);
    return true;
  });
}
