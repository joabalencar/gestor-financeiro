import { json, rejectCrossSite, requireViewer } from "@/lib/guard";
import { clearSamples } from "@/lib/ledger";

export async function DELETE(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    await clearSamples({
      owner: viewer.sub,
      stage: viewer.stage,
      name: viewer.name,
      simulated: viewer.simulated,
    });
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível apagar os exemplos." }, 500);
  }
}
