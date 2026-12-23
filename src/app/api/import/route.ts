import { parseMove, validateHistory, type Move } from "@/lib/reserve";
import { DEFAULT_SETTINGS } from "@/lib/finance";
import { json, rejectCrossSite, requireViewer } from "@/lib/guard";
import { parseEntry, parseSettings, replaceBook } from "@/lib/ledger";

function normalizeImportItem(item: unknown): unknown {
  if (!item || typeof item !== "object") return item;
  const record = item as Record<string, unknown>;
  const kind =
    record.kind ??
    (record.type === "receita" ? "income" : record.type === "despesa" ? "expense" : record.kind);
  const occurredOn = record.occurredOn ?? record.date;
  const amountCents =
    typeof record.amountCents === "number"
      ? record.amountCents
      : typeof record.amount === "number"
        ? Math.round(record.amount * 100)
        : record.amountCents;
  return { ...record, kind, occurredOn, amountCents, status: record.status ?? "pago" };
}

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const text = await request.text();
  if (text.length > 20_000_000) return json({ error: "O arquivo é grande demais." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: "Arquivo JSON inválido." }, 400);
  }
  if (
    !body ||
    typeof body !== "object" ||
    !Array.isArray((body as { transactions?: unknown }).transactions)
  ) {
    return json({ error: "Arquivo JSON inválido." }, 400);
  }
  const record = body as {
    transactions: unknown[];
    version?: unknown;
    reserveMoves?: unknown;
    budgets?: unknown;
    accumulateSettings?: unknown;
  };
  if (record.version != null && record.version !== 1 && record.version !== 2)
    return json({ error: "Versão do backup não suportada." }, 400);
  const moves: Move[] = [];
  if (record.version === 2 || record.reserveMoves !== undefined) {
    if (!Array.isArray(record.reserveMoves)) return json({ error: "Reserva ausente ou inválida." }, 400);
    for (const raw of record.reserveMoves) {
      const move = parseMove(raw);
      if (!move) return json({ error: "Movimentação da reserva inválida." }, 400);
      moves.push(move);
    }
    const error = validateHistory(moves);
    if (error) return json({ error }, 400);
  }
  const fingerprints = new Set<string>();
  const entries = [];
  for (const item of record.transactions) {
    const parsed = parseEntry(normalizeImportItem(item));
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const { fingerprint, sample } = item as { fingerprint?: string; sample?: boolean };
    if (fingerprint !== undefined) {
      if (
        typeof fingerprint !== "string" ||
        !/^[a-f0-9]{64}$/.test(fingerprint) ||
        fingerprints.has(fingerprint)
      )
        return json({ error: "Identificação bancária inválida ou repetida." }, 400);
      fingerprints.add(fingerprint);
    }
    const meta = item as Record<string, unknown>;
    const recordedBy = typeof meta.recordedBy === "string" ? meta.recordedBy.trim().slice(0, 40) : undefined;
    const source: import("@/lib/finance").FinanceEntry["source"] =
      meta.source === "Inter" ||
      meta.source === "Manual" ||
      meta.source === "Arquivo" ||
      meta.source === "API"
        ? meta.source
        : undefined;
    entries.push({ ...parsed.value, fingerprint, sample: sample === true, recordedBy, source });
  }
  const budgets: { category: string; limitCents: number }[] = [];
  if (record.budgets && typeof record.budgets === "object" && !Array.isArray(record.budgets)) {
    for (const [category, value] of Object.entries(record.budgets as Record<string, unknown>)) {
      const limitCents = typeof value === "number" ? Math.round(value * 100) : null;
      if (
        !category.trim() ||
        category.length > 40 ||
        limitCents == null ||
        !Number.isSafeInteger(limitCents) ||
        limitCents < 0 ||
        limitCents > 100_000_000_000
      ) {
        return json({ error: "Uma meta do backup é inválida." }, 400);
      }
      budgets.push({ category: category.trim(), limitCents });
    }
  }
  const settings = record.accumulateSettings
    ? parseSettings(record.accumulateSettings)
    : { ok: true as const, value: DEFAULT_SETTINGS };
  if (!settings.ok) return json({ error: settings.error }, 400);
  try {
    const result = await replaceBook(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      entries,
      budgets,
      settings.value,
      moves,
    );
    if ("error" in result) return json({ error: result.error }, result.status);
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível importar o backup." }, 500);
  }
}
