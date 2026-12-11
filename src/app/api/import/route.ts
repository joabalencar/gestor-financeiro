import { DEFAULT_SETTINGS } from "@/lib/finance";
import { json, rejectCrossSite, requireViewer } from "@/lib/guard";
import { parseEntry, parseSettings, replaceBook } from "@/lib/ledger";

function normalizeImportItem(item: unknown): unknown {
  if (!item || typeof item !== "object") return item;
  const record = item as Record<string, unknown>;
  const kind = record.kind ?? (record.type === "receita" ? "income" : record.type === "despesa" ? "expense" : record.kind);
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
  if (text.length > 1_500_000) return json({ error: "O arquivo é grande demais." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: "Arquivo JSON inválido." }, 400);
  }
  if (!body || typeof body !== "object" || !Array.isArray((body as { transactions?: unknown }).transactions)) {
    return json({ error: "Arquivo JSON inválido." }, 400);
  }
  const record = body as { transactions: unknown[]; budgets?: unknown; accumulateSettings?: unknown };
  const entries = [];
  for (const item of record.transactions) {
    const parsed = parseEntry(normalizeImportItem(item));
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    entries.push(parsed.value);
  }
  const budgets: { category: string; limitCents: number }[] = [];
  if (record.budgets && typeof record.budgets === "object" && !Array.isArray(record.budgets)) {
    for (const [category, value] of Object.entries(record.budgets as Record<string, unknown>)) {
      const limitCents = typeof value === "number" ? Math.round(value * 100) : null;
      if (!category.trim() || category.length > 40 || limitCents == null || limitCents < 0) {
        return json({ error: "Uma meta do backup é inválida." }, 400);
      }
      budgets.push({ category: category.trim(), limitCents });
    }
  }
  const settings = record.accumulateSettings ? parseSettings(record.accumulateSettings) : { ok: true as const, value: DEFAULT_SETTINGS };
  if (!settings.ok) return json({ error: settings.error }, 400);
  try {
    const result = await replaceBook(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      entries,
      budgets,
      settings.value,
    );
    if ("error" in result) return json({ error: result.error }, result.status);
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível importar o backup." }, 500);
  }
}
