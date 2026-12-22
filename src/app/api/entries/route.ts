import { json, readJson, rejectCrossSite, requireViewer } from "@/lib/guard";
import { createEntry, parseEntry } from "@/lib/ledger";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const parsed = parseEntry(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const repeatCount =
    body && typeof body === "object" ? (body as { repeatCount?: unknown }).repeatCount : undefined;
  const repeat = repeatCount == null ? 1 : repeatCount;
  if (typeof repeat !== "number" || !Number.isInteger(repeat) || repeat < 1 || repeat > 12) {
    return json({ error: "A repetição vai de 1 a 12 meses." }, 400);
  }
  try {
    const result = await createEntry(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      parsed.value,
      repeat,
      (body as { expectedPig?: number }).expectedPig,
    );
    if ("error" in result) return json({ error: result.error }, result.status);
    return json({ id: result.id }, 201);
  } catch {
    return json({ error: "Não foi possível lançar." }, 500);
  }
}
