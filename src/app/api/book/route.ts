import { json, rejectCrossSite, requireViewer } from "@/lib/guard";
import { clearBook, loadBook } from "@/lib/ledger";

function scopeOf(viewer: { sub: string; stage: "production" | "preview"; name: string; simulated: boolean }) {
  return { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated };
}

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    return json(await loadBook(scopeOf(viewer)));
  } catch {
    return json({ error: "Não foi possível abrir a planilha." }, 500);
  }
}

export async function DELETE(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    await clearBook(scopeOf(viewer));
    return json({ ok: true });
  } catch {
    return json({ error: "Não foi possível zerar a planilha." }, 500);
  }
}
