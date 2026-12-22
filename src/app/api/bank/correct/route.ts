import { json, readJson, rejectCrossSite, requireViewer } from "@/lib/guard";
import { correctOlderImports } from "@/lib/bank";
export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const ids = await readJson(request);
  if (ids instanceof Response) return ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some((id) => typeof id !== "string"))
    return json({ error: "Selecione de 1 a 100 registros." }, 400);
  const ok = await correctOlderImports({ owner: viewer.sub, stage: viewer.stage }, ids);
  return ok ? json({ ok }) : json({ error: "O histórico mudou. Revise os registros." }, 409);
}
