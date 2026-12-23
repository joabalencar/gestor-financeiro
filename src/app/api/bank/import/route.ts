import { validOpening } from "@/lib/opening";
import { importMovements } from "@/lib/bank";
import { json, rejectCrossSite, requireViewer } from "@/lib/guard";
import { movementFromParts, type ParsedMovement } from "@/lib/statement";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const text = await request.text();
  if (text.length > 1_500_000) return json({ error: "Pedido grande demais." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: "Não entendi os lançamentos." }, 400);
  }
  const source = body && typeof body === "object" ? (body as { rows?: unknown }).rows : null;
  const pdf = (body as { pdf?: unknown } | null)?.pdf;
  if (pdf !== undefined && !validOpening(pdf))
    return json({ error: "Período ou saldo inicial inválido." }, 400);
  if (!Array.isArray(source) || (!pdf && source.length === 0))
    return json({ error: "Nenhum lançamento selecionado." }, 400);
  if (source.length > (pdf ? 2000 : 500))
    return json({ error: "Divida o extrato em períodos menores." }, 400);
  const rows: ParsedMovement[] = [];
  for (const item of source) {
    if (!item || typeof item !== "object") return json({ error: "Há um lançamento inválido." }, 400);
    const record = item as Record<string, unknown>;
    if (
      typeof record.occurredOn !== "string" ||
      typeof record.description !== "string" ||
      typeof record.amountCents !== "number"
    ) {
      return json({ error: "Há um lançamento inválido." }, 400);
    }
    const signed =
      record.kind === "expense" ? -record.amountCents : record.kind === "income" ? record.amountCents : null;
    if (signed == null) return json({ error: "Há um lançamento inválido." }, 400);
    const row = movementFromParts({
      occurredOn: record.occurredOn,
      description: record.description,
      signedCents: signed,
      category: typeof record.category === "string" ? record.category : undefined,
      fitId: typeof record.externalId === "string" ? record.externalId : undefined,
    });
    if (!row || (pdf && (row.occurredOn < pdf.start || row.occurredOn > pdf.end)))
      return json({ error: "Há um lançamento com data ou valor inválido." }, 400);
    if (typeof record.matchId === "string" && record.matchId) row.matchId = record.matchId;
    rows.push(row);
  }
  try {
    const result = await importMovements(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, source: "Arquivo" },
      rows,
      pdf,
    );
    return json(result, result.error ? 409 : 200);
  } catch {
    return json({ error: "Não foi possível lançar o extrato." }, 500);
  }
}
