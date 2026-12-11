import { json, readJson, rejectCrossSite, requireViewer } from "@/lib/guard";
import { parseSettings, saveSettings } from "@/lib/ledger";

export async function PUT(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const parsed = parseSettings(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  try {
    await saveSettings(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      parsed.value,
    );
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível salvar a regra de acúmulo." }, 500);
  }
}
