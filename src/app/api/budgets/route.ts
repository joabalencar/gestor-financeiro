import { json, readJson, rejectCrossSite, requireViewer } from "@/lib/guard";
import { parseBudget, saveBudget } from "@/lib/ledger";

export async function PUT(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const parsed = parseBudget(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  try {
    await saveBudget(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      parsed.value,
    );
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível salvar o teto." }, 500);
  }
}
