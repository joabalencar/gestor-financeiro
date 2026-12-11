import { json, requireViewer } from "@/lib/guard";
import { loadMonth } from "@/lib/ledger";
import { isMonthKey } from "@/lib/months";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!isMonthKey(month)) return json({ error: "Mês inválido." }, 400);
  try {
    const view = await loadMonth(
      { owner: viewer.sub, stage: viewer.stage, name: viewer.name, simulated: viewer.simulated },
      month,
    );
    return json(view);
  } catch {
    return json({ error: "Não foi possível abrir o mês." }, 500);
  }
}
