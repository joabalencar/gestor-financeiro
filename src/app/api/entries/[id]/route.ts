import { json, readJson, rejectCrossSite, requireViewer } from "@/lib/guard";
import { deleteEntry, parseEntry, updateEntry, updateStatus } from "@/lib/ledger";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const { id } = await context.params;
  try {
    if (
      body &&
      typeof body === "object" &&
      Object.keys(body).length === 1 &&
      "status" in body &&
      (body.status === "pago" || body.status === "pendente")
    ) {
      const found = await updateStatus({ owner: viewer.sub, stage: viewer.stage }, id, body.status);
      return found ? json({ ok: true }) : json({ error: "Lançamento não encontrado." }, 404);
    }
    const parsed = parseEntry(body);
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const result = await updateEntry(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      id,
      parsed.value,
    );
    if ("error" in result) return json({ error: result.error }, result.status);
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível atualizar." }, 500);
  }
}

export async function DELETE(request: Request, context: Context) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const { id } = await context.params;
  try {
    const result = await deleteEntry(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      id,
    );
    if ("error" in result) return json({ error: result.error }, result.status);
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível apagar." }, 500);
  }
}
