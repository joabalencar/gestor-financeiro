import { json, readJson, rejectCrossSite, requireViewer } from "@/lib/guard";
import { parseMove } from "@/lib/reserve";
import { addMove, removeMove } from "@/lib/reserve-store";

async function change(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const scope = { owner: viewer.sub, stage: viewer.stage };
  const body = await readJson(request);
  if (body instanceof Response) return body;
  try {
    let error: string | null;
    if (request.method === "DELETE") {
      const id = (body as { id?: unknown } | null)?.id;
      if (typeof id !== "string") return json({ error: "Identificador inválido." }, 400);
      error = await removeMove(scope, id);
    } else {
      const move = parseMove(body);
      if (!move) return json({ error: "Use um valor positivo e uma data até hoje." }, 400);
      error = await addMove(scope, move);
    }
    return error ? json({ error }, 409) : json({ ok: true });
  } catch {
    return json({ error: "Não foi possível atualizar a reserva." }, 500);
  }
}
export { change as POST, change as DELETE };
