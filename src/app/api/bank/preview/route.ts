import { knownFingerprints } from "@/lib/bank";
import { json, rejectCrossSite, requireViewer } from "@/lib/guard";
import { parseStatement } from "@/lib/statement";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = await readPayload(request);
  if (body instanceof Response) return body;
  const text =
    body && typeof body === "object" && typeof (body as { text?: unknown }).text === "string"
      ? (body as { text: string }).text
      : "";
  const parsed = parseStatement(text);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  try {
    const known = await knownFingerprints(
      { owner: viewer.sub, stage: viewer.stage },
      parsed.rows.map((row) => row.fingerprint),
    );
    const rows = parsed.rows.map((row) => {
      const duplicate = known.has(row.fingerprint);
      known.add(row.fingerprint);
      return { ...row, duplicate };
    });
    return json({
      rows,
      fresh: rows.filter((row) => !row.duplicate).length,
      duplicates: rows.filter((row) => row.duplicate).length,
    });
  } catch {
    return json({ error: "Não foi possível ler o extrato." }, 500);
  }
}

async function readPayload(request: Request): Promise<unknown | Response> {
  const text = await request.text();
  if (text.length > 1_500_000) return json({ error: "O extrato é grande demais." }, 413);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return json({ error: "Não entendi o arquivo enviado." }, 400);
  }
}
