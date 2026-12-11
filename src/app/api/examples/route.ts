import { json, rejectCrossSite, requireViewer } from "@/lib/guard";
import { restoreExamples } from "@/lib/ledger";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    await restoreExamples({ owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated });
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível restaurar os exemplos." }, 500);
  }
}
